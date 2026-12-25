# The brain of the ml-api service: at startup it reads the 50 labelled CSV
# rows and trains a linear regression model; afterwards each request is a
# single inference.
# Where it sits in the system: main.py constructs one HousingPriceModel at
# module load, and every /predict request calls its predict_one() method.
# Data flow: in -- a CSV file (training) or a dict of 7 features (prediction);
# out -- a dict with price, contributions, and intercept.
# Key caveat: the data is synthetic and the features are highly collinear.
# Predictions are accurate, but individual coefficients must not be read as
# causal effects.
"""Train and serve a simple linear regression housing price model.

The dataset is tiny (50 labelled rows) and clearly synthetic: every feature
is correlated with price at |r| > 0.92, so features are heavily collinear
with each other. A plain LinearRegression still predicts very well
(held-out R^2 ~= 0.98), but individual coefficients should not be read as
causal effects -- e.g. distance_to_city_center gets a positive coefficient
because in this sample larger, newer, pricier houses happen to sit further
out. That caveat is surfaced in /model-info rather than hidden.
"""

# Defer evaluation of type annotations so modern dict/list syntax in
# annotations cannot fail at runtime.
from __future__ import annotations

# Standard library: os reads environment variables, Path builds file paths.
import os
from pathlib import Path

# numpy/pandas handle the data; sklearn (scikit-learn) is the ML library.
# LinearRegression is the model class; the rest are evaluation metrics and
# data-splitting utilities.
import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, cross_val_score, train_test_split

# FEATURES and TARGET are module constants: the 7 feature column names plus
# the target column (the label). Order matters -- training and prediction
# must use the same order or coefficients will not line up with features.
# The id column is excluded: it is only a row number, not a property
# attribute, and feeding it in would teach the model a spurious pattern.
FEATURES = [
    "square_footage",
    "bedrooms",
    "bathrooms",
    "year_built",
    "lot_size",
    "distance_to_city_center",
    "school_rating",
]
TARGET = "price"


# Locate the training CSV. Priority: DATASET_PATH environment variable >
# the repo's data/ directory (local run) > /data/ (Docker mount) > the copy
# bundled next to this file. This lets local and container runs share the
# same code with no changes.
def _dataset_path() -> Path:
    # `env` comes from the operating system environment; None if unset.
    env = os.environ.get("DATASET_PATH")
    if env:
        return Path(env)
    # Local run: <repo>/data/... ; Docker: /data/... (mounted) or bundled copy.
    # __file__ is a built-in variable holding this file's path;
    # parents[2] walks two directories up.
    for candidate in (
        Path(__file__).resolve().parents[2] / "data" / "house_price_dataset.csv",
        Path("/data/house_price_dataset.csv"),
        Path(__file__).resolve().parent / "house_price_dataset.csv",
    ):
        if candidate.exists():
            return candidate
    # Fail fast at startup if the data is nowhere to be found; serving
    # predictions without training data would be far worse.
    raise FileNotFoundError("house_price_dataset.csv not found; set DATASET_PATH")


class HousingPriceModel:
    # Constructor: triggered by HousingPriceModel() in main.py. Loading data,
    # evaluating, and training all happen here, once; afterwards the object
    # only serves predictions.
    def __init__(self) -> None:
        # `df` is the DataFrame pandas builds from the CSV: 50 rows x 9 columns.
        df = pd.read_csv(_dataset_path())
        # Check for missing columns up front: the list comprehension picks out
        # required columns absent from the CSV, so we fail with a clear error
        # instead of a cryptic training failure later.
        missing = [c for c in FEATURES + [TARGET] if c not in df.columns]
        if missing:
            raise ValueError(f"Dataset is missing columns: {missing}")
        # Drop rows with empty feature or price values so gaps cannot
        # contaminate training.
        df = df.dropna(subset=FEATURES + [TARGET])
        # x is the feature table (50x7), y is the price column (50 values).
        # Lowercase x/y is the usual machine-learning convention.
        x, y = df[FEATURES], df[TARGET]
        # Instance attributes (self.*) stay on the object so predict_one()
        # and info() can read them later.
        self.training_rows = len(df)

        # Honest held-out metrics: fit on 80%, score the unseen 20%.
        # Held-out evaluation: 40 rows train, 10 rows are the exam the model
        # has never seen, so the score is honest. random_state=42 fixes the
        # random seed so the split -- and the metrics -- are reproducible.
        x_train, x_test, y_train, y_test = train_test_split(
            x, y, test_size=0.2, random_state=42
        )
        # `probe` is a throwaway model used only for the exam. fit() learns
        # coefficients from training data; predict() applies them.
        probe = LinearRegression().fit(x_train, y_train)
        test_pred = probe.predict(x_test)
        # Cross-validation: the 50 rows take turns as the exam set over
        # 5 folds, which is steadier than a single split; report mean R^2.
        cv_r2 = cross_val_score(
            LinearRegression(), x, y,
            cv=KFold(n_splits=5, shuffle=True, random_state=42), scoring="r2",
        )
        # Metric meanings: MAE is mean absolute error (average miss in
        # dollars), RMSE is root mean squared error (penalizes large misses
        # more heavily), R^2 is the coefficient of determination (1 is
        # perfect; 0.98 means 98% of price variation is explained).
        # float() converts numpy numbers to plain floats for JSON.
        self.metrics = {
            "test_mae": round(float(mean_absolute_error(y_test, test_pred)), 2),
            "test_rmse": round(float(np.sqrt(mean_squared_error(y_test, test_pred))), 2),
            "test_r2": round(float(r2_score(y_test, test_pred)), 4),
            "cv_r2_mean": round(float(cv_r2.mean()), 4),
            "test_rows": float(len(x_test)),
        }

        # Final model served by the API is refit on all rows.
        # The exam has shown the approach works, so the served model trains
        # on all 50 rows; the extra 10 rows can only help.
        self.model = LinearRegression().fit(x, y)
        # intercept_ and coef_ are attributes sklearn attaches after training
        # (the trailing underscore is sklearn's convention for learned
        # values). Formula: price = intercept + sum(coefficient x feature).
        self.intercept = float(self.model.intercept_)
        # zip pairs feature names with coefficients into
        # {"square_footage": coefficient, ...}.
        self.coefficients = {
            name: float(coef) for name, coef in zip(FEATURES, self.model.coef_)
        }

    # Predict one property. `features` is a parameter passed in from main.py:
    # a dict shaped {"square_footage": 1850, "bedrooms": 3, ...} with 7 keys.
    def predict_one(self, features: dict) -> dict:
        # Build a one-row table in FEATURES order before handing it to the
        # model; any other order would mismatch coefficients to features.
        # The dict comprehension picks exactly these 7 keys, ignoring extras.
        row = pd.DataFrame([{name: features[name] for name in FEATURES}])
        # predict returns an array (one prediction per row); [0] is the
        # first and only row.
        price = float(self.model.predict(row)[0])
        # Break the price down per feature: contribution = coefficient x
        # value, for the frontend chart. Large-valued features such as
        # year_built produce large contributions offset by a large negative
        # intercept; that cancellation is normal for linear models, not a
        # calculation error.
        contributions = [
            {
                "feature": name,
                "value": float(features[name]),
                "coefficient": round(self.coefficients[name], 4),
                "contribution": round(self.coefficients[name] * float(features[name]), 2),
            }
            for name in FEATURES
        ]
        # The returned dict matches schemas.PredictionResponse; main.py
        # validates it once more before sending.
        return {
            "predicted_price": round(price, 2),
            "currency": "USD",
            "contributions": contributions,
            "intercept": round(self.intercept, 2),
        }

    # Assemble the GET /model-info response: lay out the model's details in
    # full, including the collinearity caveat, so callers can judge for
    # themselves how far to trust the coefficients.
    def info(self) -> dict:
        return {
            "model_type": "LinearRegression (scikit-learn)",
            "features": FEATURES,
            "intercept": round(self.intercept, 4),
            "coefficients": {k: round(v, 4) for k, v in self.coefficients.items()},
            "metrics": self.metrics,
            "training_rows": self.training_rows,
            "notes": (
                "Trained on the 50 labelled rows of the provided workbook. "
                "Features are highly collinear in this synthetic sample, so "
                "coefficients are not causal effects; judge the model by its "
                "held-out metrics."
            ),
        }
