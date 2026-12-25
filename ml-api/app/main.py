# Entry point for the ml-api service: this module only routes HTTP requests
# to the model; it does no training or computation itself.
# Where it sits in the system: the Python backend (:8001) and the Java
# backend (:8080) both call it (:8000); the portal never calls it directly.
# Data flow: requests arrive as JSON, FastAPI validates them against the
# schemas in schemas.py and converts them to Python objects; handlers return
# dicts, which FastAPI validates against response_model and serializes back
# to JSON.
"""Task 1: Housing Price Prediction Model API (FastAPI + scikit-learn).

Endpoints required by the brief:
  GET  /health      simple health check
  POST /predict     single property  -> predicted price
  POST /predict/batch  many properties -> predicted prices
  GET  /model-info  coefficients + performance metrics

Interactive docs (Swagger/OpenAPI) are served at /docs.
"""

# FastAPI and CORSMiddleware are imported from the framework, not defined here.
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Relative imports: "." is the current app package. The model class lives in
# model.py; request/response shapes are defined in schemas.py.
from .model import HousingPriceModel
from .schemas import (
    BatchPredictRequest,
    BatchPredictionResponse,
    ModelInfoResponse,
    PredictionResponse,
    PropertyFeatures,
)

# `app` is the FastAPI application object; it is what uvicorn looks for at
# startup. title/description/version are shown on the Swagger page at /docs.
app = FastAPI(
    title="Housing Price Prediction API",
    description="Linear regression model over the provided housing dataset.",
    version="1.0.0",
)
# Middleware runs on every request before the handler. CORS (Cross-Origin
# Resource Sharing) is opened to all origins so local services on different
# ports can call each other during development.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# The model is constructed once at module load: reading the CSV, training,
# and computing metrics all happen inside HousingPriceModel.__init__ (see
# model.py). Every request then shares this one trained model; nothing is
# retrained per request.
model = HousingPriceModel()


# The @app.get decorator registers the function below as the handler for
# GET /health. The function name is arbitrary; the framework routes by path.
@app.get("/health", tags=["ops"])
def health() -> dict:
    # Returning a dict produces the JSON response:
    # {"status": "ok", "model_loaded": true, "training_rows": 50}
    return {"status": "ok", "model_loaded": True, "training_rows": model.training_rows}


# response_model=PredictionResponse makes the framework validate and filter
# the returned dict: extra fields are dropped and a wrong shape raises an
# error instead of sending bad data to the caller.
@app.post("/predict", response_model=PredictionResponse, tags=["prediction"])
def predict(features: PropertyFeatures) -> dict:
    """Predict the price of a single property."""
    # `features` is injected by the framework: the request JSON
    # {"square_footage": 1850, "bedrooms": 3, ...} has already been validated
    # and converted to a PropertyFeatures object. If validation fails, the
    # framework returns 422 and this function never runs.
    # model_dump() converts the object back to a plain dict for the model.
    return model.predict_one(features.model_dump())


@app.post("/predict/batch", response_model=BatchPredictionResponse, tags=["prediction"])
def predict_batch(request: BatchPredictRequest) -> dict:
    """Predict prices for a batch of properties."""
    # `request` is likewise framework-injected, shaped as
    # {"instances": [{7 fields}, {7 fields}, ...]}. The list comprehension
    # runs single-property prediction for each item, preserving input order.
    predictions = [model.predict_one(item.model_dump()) for item in request.instances]
    # Response shape:
    # {"predictions": [{predicted_price, currency, contributions, intercept}, ...],
    #  "count": n}
    return {"predictions": predictions, "count": len(predictions)}


@app.get("/model-info", response_model=ModelInfoResponse, tags=["model"])
def model_info() -> dict:
    """Return model coefficients and held-out performance metrics."""
    # Pass through the dict from model.info(): model type, coefficients,
    # held-out metrics, and the collinearity caveat.
    return model.info()
