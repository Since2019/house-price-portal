from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

SAMPLE = {
    "square_footage": 1850,
    "bedrooms": 3,
    "bathrooms": 2,
    "year_built": 1998,
    "lot_size": 7500,
    "distance_to_city_center": 5.6,
    "school_rating": 8.2,
}


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_predict_single():
    r = client.post("/predict", json=SAMPLE)
    assert r.status_code == 200
    body = r.json()
    # Actual price of this row in the dataset is 265,000; model should be close.
    assert abs(body["predicted_price"] - 265000) < 40000
    assert len(body["contributions"]) == 7


def test_predict_batch():
    r = client.post("/predict/batch", json={"instances": [SAMPLE, SAMPLE]})
    assert r.status_code == 200
    assert r.json()["count"] == 2


def test_predict_rejects_invalid():
    bad = dict(SAMPLE, school_rating=42)
    assert client.post("/predict", json=bad).status_code == 422


def test_model_info():
    r = client.get("/model-info")
    assert r.status_code == 200
    body = r.json()
    assert body["training_rows"] == 50
    assert set(body["coefficients"]) == set(body["features"])
    assert body["metrics"]["test_r2"] > 0.9
