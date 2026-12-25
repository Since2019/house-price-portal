# Backend for App 1, the Property Value Estimator. The whole service is this
# one file: schema definitions plus endpoints.
# Where it sits in the system: between the Next.js portal (:3000) and the
# ml-api service (:8000), listening on :8001. It does not price anything
# itself; it validates form submissions, forwards them to ml-api, and shapes
# the result for the frontend (adding a label and a timestamp).
# Data flow: in -- {"label": "Sample 1", "property": {7 fields}};
# out -- {"label": ..., "property": {...}, "predicted_price": ...,
#         "contributions": [...], "intercept": ..., "estimated_at": <timestamp>}.
"""App 1 backend (Python): Property Value Estimator service.

Sits between the Next.js portal and the ML model container from Task 1.
It validates form submissions, forwards them to the model service, and
returns an estimate shaped for the UI (price + per-feature contributions
for the chart). Keeping this as its own service means the model container
stays a pure prediction API and the portal never talks to it directly.
"""

from __future__ import annotations

# os reads environment variables; datetime timestamps each estimate.
import os
from datetime import datetime, timezone

# httpx is the HTTP client used to call ml-api; FastAPI/HTTPException are
# framework classes; BaseModel/Field are Pydantic schema definitions, the
# same mechanism as ml-api/schemas.py.
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# ML_API_URL comes from the environment: under Docker Compose it is injected
# as http://ml-api:8000 (the container name doubles as the hostname); for a
# bare local run it defaults to http://localhost:8000. rstrip("/") removes
# any trailing slash so joining paths cannot produce a double slash.
ML_API_URL = os.environ.get("ML_API_URL", "http://localhost:8000").rstrip("/")

# `app` is the FastAPI application object. The CORS middleware allows all
# origins because the portal runs on :3000 and this service on :8001, and
# browsers require explicit permission for cross-port requests.
app = FastAPI(title="Property Value Estimator API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# The seven property features, with the same shape and constraints as
# ml-api's PropertyFeatures. Why define it in both services? Services
# communicate through a JSON contract, not shared code, so each validates
# its own input; a bad submission from the frontend is rejected here (422)
# without ever reaching ml-api.
class PropertyFeatures(BaseModel):
    square_footage: float = Field(..., gt=0, le=20000)
    bedrooms: int = Field(..., ge=0, le=20)
    bathrooms: float = Field(..., gt=0, le=20)
    year_built: int = Field(..., ge=1800, le=2100)
    lot_size: float = Field(..., gt=0, le=200000)
    distance_to_city_center: float = Field(..., ge=0, le=200)
    school_rating: float = Field(..., ge=0, le=10)


# Single-estimate request: `label` is a display name for the property in the
# frontend history list and may be omitted; `property` is the nested feature
# object. Shape: {"label": "Sample 1", "property": {"square_footage": 1850, ...}}
class EstimateRequest(BaseModel):
    label: str = Field(default="Property", max_length=80)
    property: PropertyFeatures


# Batch-estimate request: {"items": [EstimateRequest, ...]}, 1-50 properties
# (the "predict all 10 samples" action uses this; the cap prevents abuse).
class BatchEstimateRequest(BaseModel):
    items: list[EstimateRequest] = Field(..., min_length=1, max_length=50)


# Internal helper (leading underscore = not part of the public API): every
# call to ml-api goes through here so error handling is written once.
# `path` and `payload` are parameters supplied by the endpoint functions
# below. async/await means waiting for ml-api does not block the service;
# other requests are handled meanwhile. payload=None means GET, a value
# means POST.
async def _call_ml(path: str, payload: dict | None = None) -> dict:
    try:
        # trust_env=False: the ML service is a sibling container/localhost,
        # never route it through a proxy from the environment.
        # In other words, calls to a same-host/same-network ml-api must not
        # go through a system proxy, which would only confuse routing.
        # timeout=10: if ml-api has not answered in 10 seconds, treat it as
        # down instead of waiting forever.
        async with httpx.AsyncClient(timeout=10.0, trust_env=False) as client:
            if payload is None:
                response = await client.get(f"{ML_API_URL}{path}")
            else:
                response = await client.post(f"{ML_API_URL}{path}", json=payload)
            # Any non-2xx status raises and lands in the except block below.
            response.raise_for_status()
            # Parse ml-api's JSON response into a dict.
            return response.json()
    except httpx.HTTPError as exc:
        # Translate the network-level failure into HTTP 502 (Bad Gateway):
        # it tells the frontend "my downstream model service failed" instead
        # of faking success or returning an ambiguous 500. `from exc` keeps
        # the original exception chained for the logs.
        raise HTTPException(
            status_code=502,
            detail=f"ML model service unavailable at {ML_API_URL}: {exc}",
        ) from exc


# Health check: reports not only that this service is up, but also whether
# ml-api is reachable.
# Response: {"status": "ok", "ml_service_reachable": true/false,
#            "ml_api_url": "..."}
@app.get("/health", tags=["ops"])
async def health() -> dict:
    ml_ok = True
    try:
        await _call_ml("/health")
    except HTTPException:
        # ml-api being unreachable does not mean this service is dead, so
        # only flip the flag and still return normally.
        ml_ok = False
    return {"status": "ok", "ml_service_reachable": ml_ok, "ml_api_url": ML_API_URL}


# Proxy ml-api's /model-info so the frontend only needs this service's
# address and never has to know where ml-api lives. Response shape: see
# ml-api's ModelInfoResponse.
@app.get("/api/model-info", tags=["model"])
async def model_info() -> dict:
    return await _call_ml("/model-info")


@app.post("/api/estimates", tags=["estimates"])
async def create_estimate(request: EstimateRequest) -> dict:
    """Validate one property, score it with the model, return the estimate."""
    # `request` is framework-injected: the request JSON already validated as
    # an EstimateRequest. Only the property part (7 fields) goes to ml-api;
    # the label is a frontend concern and never enters the model.
    # `prediction` is the dict ml-api returns, including predicted_price.
    prediction = await _call_ml("/predict", request.property.model_dump())
    # Assemble the frontend-facing shape: echo label and property back (the
    # history list and comparison view need them), add price, contributions,
    # intercept, and the estimate time as a UTC ISO-format string.
    return {
        "label": request.label,
        "property": request.property.model_dump(),
        "predicted_price": prediction["predicted_price"],
        "currency": prediction.get("currency", "USD"),
        "contributions": prediction["contributions"],
        "intercept": prediction["intercept"],
        "estimated_at": datetime.now(timezone.utc).isoformat(),
    }


@app.post("/api/estimates/batch", tags=["estimates"])
async def create_estimates_batch(request: BatchEstimateRequest) -> dict:
    """Score several properties at once (comparison view / sample set)."""
    # Extract each item's property and build the shape ml-api's batch
    # endpoint expects: {"instances": [{7 fields}, {7 fields}, ...]}.
    # Labels stay local for now.
    payload = {"instances": [item.property.model_dump() for item in request.items]}
    result = await _call_ml("/predict/batch", payload)
    # zip pairs the local items with ml-api's predictions in order, so each
    # label can be stitched back onto its estimate -- which is why the batch
    # endpoint must preserve ordering.
    estimates = [
        {
            "label": item.label,
            "property": item.property.model_dump(),
            "predicted_price": pred["predicted_price"],
            "currency": pred.get("currency", "USD"),
            "contributions": pred["contributions"],
            "intercept": pred["intercept"],
            "estimated_at": datetime.now(timezone.utc).isoformat(),
        }
        for item, pred in zip(request.items, result["predictions"])
    ]
    # Response {"estimates": [...], "count": n}, in the same order as the
    # request items.
    return {"estimates": estimates, "count": len(estimates)}
