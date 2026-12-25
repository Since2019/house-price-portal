# Housing Price Portal — Full-Stack Interview Tasks

Implementation of both interview tasks:

- **Task 1** — Housing price prediction model API (Python 3.12, FastAPI, scikit-learn, Docker, Swagger/OpenAPI).
- **Task 2** — Multi-application Next.js portal hosting two apps with different backends
  (Python/FastAPI estimator + Java 21 / Spring Boot 3.4.4 market analysis), both integrating the Task 1 model container.

## Architecture

```
                        ┌────────────────────────────┐
   Browser ───────────► │  Next.js portal  :3000     │
                        │  /  /estimator  /market    │
                        └──────┬──────────────┬──────┘
              App 1 (Python)   │              │   App 2 (Java)
                        ┌──────▼───────┐ ┌────▼──────────────┐
                        │ python-      │ │ java-backend      │
                        │ backend:8001 │ │ Spring Boot :8080 │
                        │ FastAPI      │ │ stats/filters/    │
                        │ validation + │ │ what-if/export,   │
                        │ estimates    │ │ cached aggregates │
                        └──────┬───────┘ └────┬──────────────┘
                               │              │
                        ┌──────▼──────────────▼──────┐
                        │  ml-api :8000 (Task 1)     │
                        │  FastAPI + scikit-learn    │
                        │  /health /predict          │
                        │  /predict/batch            │
                        │  /model-info   /docs       │
                        └────────────────────────────┘
```

## Run everything (recommended)

Requires Docker with Compose:

```bash
docker compose up --build
```

Then open:

| What | URL |
|---|---|
| Portal | http://localhost:3000 |
| Estimator (App 1) | http://localhost:3000/estimator |
| Market analysis (App 2) | http://localhost:3000/market |
| Model API Swagger UI | http://localhost:8000/docs |
| Python backend docs | http://localhost:8001/docs |
| Java backend health | http://localhost:8080/api/market/health |

Stop with `docker compose down`.

## Run services individually (no Docker)

```bash
# 1) ML model API  (Python 3.12+)
cd ml-api && pip install -r requirements.txt
uvicorn app.main:app --port 8000

# 2) Python estimator backend
cd python-backend && pip install -r requirements.txt
ML_API_URL=http://localhost:8000 uvicorn app.main:app --port 8001

# 3) Java market backend  (JDK 21 + Maven)
cd java-backend && mvn spring-boot:run
#    (ML_API_URL env var defaults to http://localhost:8000)

# 4) Next.js portal  (Node 20+)
cd portal && npm install && npm run dev
```

On Windows PowerShell, set env vars with `$env:ML_API_URL="http://localhost:8000"` before the command.

## Dataset note (important)

The provided workbook's sheet names are swapped relative to their contents:

- Sheet **"Test Data For Prediction"** actually contains the **50 labelled rows** (with `price`) → used for training (`data/house_price_dataset.csv`).
- Sheet **"House Price Dataset"** contains **10 unlabelled rows** → the properties to predict (`data/prediction_inputs.csv`, also preloaded as samples in the estimator UI).

The workbook's contents are kept as the two CSV extracts above (`data/house_price_dataset.csv` and `data/prediction_inputs.csv`), which are what the services load.

## The model

- `LinearRegression` (scikit-learn) on the 7 dataset features, refit on all 50 rows for serving.
- Honest evaluation: 80/20 split (`random_state=42`) + 5-fold cross-validation.
  - Held-out **R² = 0.981**, **MAE ≈ $7,916**, **RMSE ≈ $10,277**; CV R² ≈ 0.982.
- Caveat worth stating in the interview: the sample is small and synthetic — every feature correlates
  with price at |r| > 0.92, so features are highly collinear. Predictions are accurate, but individual
  coefficients are **not** causal effects (e.g. distance gets a positive coefficient because pricier
  houses in this sample happen to be further out). `/model-info` says this explicitly.
- The 10 sample properties predict between roughly **$152k and $411k**; use
  "Predict all 10 samples" in the estimator to see them all.

## API reference

### ml-api (Task 1) — http://localhost:8000

```bash
curl localhost:8000/health
curl localhost:8000/model-info
curl -X POST localhost:8000/predict -H 'Content-Type: application/json' -d '{
  "square_footage": 1850, "bedrooms": 3, "bathrooms": 2, "year_built": 1998,
  "lot_size": 7500, "distance_to_city_center": 5.6, "school_rating": 8.2}'
curl -X POST localhost:8000/predict/batch -H 'Content-Type: application/json' \
  -d '{"instances": [ { ...property... }, { ...property... } ]}'
```

`/predict` returns the price plus per-feature contributions (`coefficient × value`) and the intercept,
which is what the estimator chart renders.

### python-backend (App 1) — http://localhost:8001

- `GET /health` — includes whether the ML service is reachable.
- `GET /api/model-info` — proxied model info.
- `POST /api/estimates` — `{label, property}` → validated estimate.
- `POST /api/estimates/batch` — `{items: [{label, property}, …]}`.

### java-backend (App 2) — http://localhost:8080

- `GET /api/market/health`
- `GET /api/market/stats?minBedrooms=3&maxPrice=300000&minSchoolRating=8&maxDistance=5&minYearBuilt=2000`
  — count, average/median/min/max price, avg $/sqft, breakdowns by bedrooms, school band, decade. **Cached.**
- `GET /api/market/properties?…&sortBy=price&direction=desc` — filtered, sorted rows. **Cached.**
- `POST /api/market/what-if` — `{base, scenario}` → both model prices, delta and delta %.
- `GET /api/market/export.csv?…` — CSV download of the filtered segment.

## Requirement checklist

**Task 1**
- [x] `/predict` single **and** batch (`/predict/batch`)
- [x] `/model-info` coefficients + performance metrics
- [x] `/health`
- [x] Python 3.12 + FastAPI + scikit-learn, `Dockerfile`, Swagger at `/docs`

**Task 2**
- [x] Unified navigation/layout, App Router, shared design system, layout-level `loading.tsx` / `error.tsx`
- [x] App 1: full form (all model fields), client-side validation with messages, results as table **and**
      chart, history (localStorage), side-by-side comparison; Python backend validates and calls the model container
- [x] App 2: dashboard visualisations (KPI cards, bar charts, scatter), segment filters, what-if tool,
      CSV + PDF (print) export, sortable/filterable responsive table; Java REST API with aggregate
      statistics, ML integration and response caching
- [x] Server Components for initial data (home + market), client components for interaction,
      custom hook (`useEstimateHistory`), Tailwind responsive layout, labelled/accessible controls

## Tests

```bash
cd ml-api         && python -m pytest tests -q   # 5 tests
cd python-backend && python -m pytest tests -q   # 2 tests (ML service mocked)
cd java-backend   && mvn test                    # 4 tests
cd portal         && npm run build               # type-check + production build
```

## Interview demo script (≈5 minutes)

1. `docker compose up --build`, open the portal home page — point at the model card (R², MAE) and the
   two-app architecture.
2. **Swagger** (`localhost:8000/docs`): run `/health`, then `/predict` with the example body, then
   `/model-info` and explain the collinearity caveat before they ask.
3. **Estimator**: load Sample 1 → Estimate (≈ $250,880) → show the contribution table/chart →
   "Predict all 10 samples" → tick several history rows → comparison view.
4. **Market**: filter `min bedrooms = 4` (15 properties, avg $374k) → sort the table by price →
   run the what-if (bigger + extra half-bath + better school) → export CSV.
5. Close on trade-offs: why a separate model container, why the Python service is a thin validating
   layer, why Java aggregates are cached, and what you'd do with real data (more rows, feature
   engineering, regularisation, drift monitoring, auth, CI).

## Push to GitHub

```bash
git init && git add . && git commit -m "Housing price portal: ML API + Next.js/Python/Java"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```
