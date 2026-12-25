"""Tests mock the ML service so they run without the model container."""

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

SAMPLE = {
    "label": "Test house",
    "property": {
        "square_footage": 1850,
        "bedrooms": 3,
        "bathrooms": 2,
        "year_built": 1998,
        "lot_size": 7500,
        "distance_to_city_center": 5.6,
        "school_rating": 8.2,
    },
}

FAKE_PREDICTION = {
    "predicted_price": 260000.0,
    "currency": "USD",
    "contributions": [],
    "intercept": -299786.61,
}


def test_create_estimate():
    with patch("app.main._call_ml", new=AsyncMock(return_value=FAKE_PREDICTION)):
        r = client.post("/api/estimates", json=SAMPLE)
    assert r.status_code == 200
    assert r.json()["predicted_price"] == 260000.0
    assert r.json()["label"] == "Test house"


def test_validation_error():
    bad = {"label": "x", "property": dict(SAMPLE["property"], bedrooms=-1)}
    assert client.post("/api/estimates", json=bad).status_code == 422
