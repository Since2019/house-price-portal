# This module only defines data shapes (schemas); it contains no computation.
# Where it sits in the system: main.py uses these classes to validate JSON in
# both directions -- a request that does not match the shape gets a 422, and
# a response that does not match raises an error. Reading this file first
# tells you exactly what each endpoint accepts and returns.
# Each class extends BaseModel (Pydantic's base class): class attributes are
# the JSON fields, type annotations are the field types, and Field(...) adds
# validation constraints.
"""Request/response schemas for the housing price model API.

The seven features below are exactly the columns of the provided dataset
(data/house_price_dataset.csv, 50 labelled rows). Validation ranges are
deliberately wider than the training data so the API can score plausible
properties outside the sample, but still rejects nonsense input.
"""

# BaseModel and Field come from Pydantic: BaseModel is the parent class of
# every schema, Field adds per-field constraints (gt = greater than,
# ge = greater than or equal, le = less than or equal).
from pydantic import BaseModel, Field


# Request body: the seven features of one property. Example JSON shape:
# {"square_footage": 1850, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1998,
#  "lot_size": 7500, "distance_to_city_center": 5.6, "school_rating": 8.2}
# The "..." in Field(...) marks the field as required. Ranges are deliberately
# wider than the training data so plausible new properties can still be
# scored, while nonsense input (negative area, school rating of 99) is
# rejected. `examples` only feeds the Swagger documentation.
class PropertyFeatures(BaseModel):
    square_footage: float = Field(..., gt=0, le=20000, examples=[1850])
    bedrooms: int = Field(..., ge=0, le=20, examples=[3])
    bathrooms: float = Field(..., gt=0, le=20, examples=[2.0])
    year_built: int = Field(..., ge=1800, le=2100, examples=[1998])
    lot_size: float = Field(..., gt=0, le=200000, examples=[7500])
    distance_to_city_center: float = Field(..., ge=0, le=200, examples=[5.6])
    school_rating: float = Field(..., ge=0, le=10, examples=[8.2])


# Batch prediction request: {"instances": [PropertyFeatures, ...]}.
# list[PropertyFeatures] validates each element against the shape above;
# the 1-500 limit caps how much work one request can demand.
class BatchPredictRequest(BaseModel):
    instances: list[PropertyFeatures] = Field(..., min_length=1, max_length=500)


# Part of the response: one feature's contribution to the price.
# contribution = coefficient x value, in dollars; the frontend renders these
# as a contribution chart. Coefficients are not causal effects (collinearity,
# see model.py).
class FeatureContribution(BaseModel):
    feature: str
    value: float
    coefficient: float
    contribution: float  # coefficient * value, in price units


# Single-property prediction response shape:
# {"predicted_price": 250880.0, "currency": "USD",
#  "contributions": [FeatureContribution x 7], "intercept": <intercept>}
# Formula: predicted_price ~= intercept + sum of the 7 contributions.
class PredictionResponse(BaseModel):
    predicted_price: float
    currency: str = "USD"
    contributions: list[FeatureContribution]
    intercept: float


# Batch prediction response: predictions line up with the request instances
# one-to-one and in the same order; count is the number of properties.
class BatchPredictionResponse(BaseModel):
    predictions: list[PredictionResponse]
    count: int


# GET /model-info response: model type, feature names, intercept, per-feature
# coefficients, an evaluation metrics dict (test_mae/test_rmse/test_r2/
# cv_r2_mean/test_rows), the training row count, and a collinearity caveat
# in `notes`.
class ModelInfoResponse(BaseModel):
    model_type: str
    features: list[str]
    intercept: float
    coefficients: dict[str, float]
    metrics: dict[str, float]
    training_rows: int
    notes: str
