# Spec: Crowdsourced Waterlogging Severity Classification & GIS Risk Mapping — V1

## Objective
Build an integrated crowdsourced urban waterlogging monitoring and GIS risk-mapping platform for **Bengaluru Urban**. Citizens upload street-level photographs with GPS coordinates and timestamps; a two-stage deep learning pipeline filters irrelevant uploads, classifies visible flood severity (`L0` Dry to `L3` Severe >30cm), and generates Grad-CAM explainability overlays. A GIS terrain module derives Slope and Topographic Wetness Index (TWI) from DEM data snapped to OpenStreetMap road segments. A Saaty Analytic Hierarchy Process (AHP) engine fuses visual severity, live Open-Meteo rainfall, TWI, Slope, and historical incidents into segment-level relative risk scores displayed on an interactive Leaflet.js dashboard for commuters and BBMP/ward officials.

## Tech Stack
- **Frontend:** React 18+ (Vite), Leaflet.js (`leaflet` / `react-leaflet`), CSS Modules or Tailwind CSS
- **Backend & GIS API:** Python (`C:\Python314\python.exe` or standard `python.org` 3.11/3.12), FastAPI, Uvicorn, Pydantic v2
- **Deep Learning & Training Split:**
  - **Week 1 Local Inference & Contracts:** Pillow, NumPy, OpenCV-headless (`tensorflow` optional locally; `heuristic_fallback` + Grad-CAM overlay generation when `.keras` weights or TF wheels are absent on local Python 3.14).
  - **Week 2 Model Training (Google Colab):** TensorFlow 2.x (Keras) — Stage-1 binary relevance filter + Stage-2 CBAM-ResNet50 with Weighted Focal Loss + Grad-CAM trained on Colab T4 GPU (16 GB VRAM), exporting `.keras` / ONNX weights back into `models/weights/`. (Local Windows has RTX 3050 4 GB VRAM and TF 2.11+ dropped native Windows CUDA GPU outside WSL2.)
- **GIS & Spatial Storage:** SQLite + SpatiaLite (`mod_spatialite` / `shapely` fallback if system extension absent) with R-Tree indexing; QGIS / Python (`numpy`, `shapely`, optional `rasterio`) for offline DEM/OSM preparation
- **External Weather Data:** Open-Meteo REST API (current precipitation mm/hr + 3-hour moving rainfall accumulation)
- **Testing:** `pytest` + `httpx` (backend/ML/AHP), `vitest` + `@testing-library/react` (frontend)

## Commands
```powershell
# Backend virtual environment & dependencies (use C:\Python314\python.exe; avoid WindowsApps Store alias)
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt

# Optional (only on Python 3.11/3.12 outside WindowsApps when running local TF weights):
# pip install -r backend\requirements-ml.txt

# Run backend tests
.\.venv\Scripts\python.exe -m pytest backend\tests -v

# Run backend dev server
.\.venv\Scripts\uvicorn.exe backend.app.main:app --reload --port 8000

# Frontend dependencies, tests, lint & build
cd frontend
npm install
npm test -- --run
npm run lint
npm run build
npm run dev
```

## Project Structure
```text
spec/
  capability-map.md          # Module boundaries and dependency build order
  SPEC-v1.md                 # This specification
docs/superpowers/plans/      # Implementation plans
backend/
  requirements.txt
  app/
    main.py                  # FastAPI entrypoint, CORS, static upload/gradcam serving
    config.py                # Paths, AHP weights, thresholds, Open-Meteo URL
    db/
      schema.sql             # users, incidents, road_segments, terrain_metrics, weather_logs
      database.py            # SpatiaLite/SQLite connection & R-Tree / spatial helpers
      repository.py          # CRUD + 25m/500m proximity and timeframe queries
    ml/
      relevance_filter.py    # Stage 1: Valid outdoor street vs non-flood/selfie/indoor
      cbam_resnet50.py       # Stage 2: ResNet50 + CBAM (CAM + SAM) + Weighted Focal Loss
      gradcam.py             # Grad-CAM heatmap generation & overlay export
      pipeline.py            # Unified inference wrapper (trained weights or safe dev stub)
    gis/
      dem_processor.py       # Sink fill, D8 flow accumulation, Slope (beta), TWI = ln(a/tan(beta))
      osm_snapper.py         # 25m spatial buffer join from raster metrics to road LineStrings
    risk/
      weather_client.py      # Open-Meteo REST client (precip mm/hr + 3h accumulation)
      ahp.py                 # Saaty AHP fusion R and consistency check (CR < 0.10)
    api/
      routes.py              # /api/incidents, /api/map/geojson, /api/advisory, /api/municipal/*
  scripts/
    seed_demo_data.py        # Seeds Bengaluru sample road segments, terrain metrics, incidents
  tests/                     # pytest unit & API integration tests
frontend/
  package.json
  src/
    api/client.js            # Typed API wrappers
    components/
      FloodMap.jsx           # Leaflet.js map: incident markers + road risk choropleth
      ReportModal.jsx        # Photo upload + browser GPS / map pin picker
      GradCamModal.jsx       # Explainability modal showing original vs Grad-CAM overlay
      CommuterAdvisory.jsx   # 500m geo-proximity warning + two-wheeler/sedan alerts
      MunicipalPanel.jsx     # BBMP hotspot queue, recurrence stats, GeoJSON/CSV export
    tests/                   # Vitest component tests
data/                        # Local SpatiaLite DB, sample DEM/OSM fixtures, uploads/
models/weights/              # Saved TensorFlow weights (gitignored)
```

## Domain Rules & Mathematical Contracts
1. **Severity Classification (`dl-severity`):**
   - Stage 1 rejects invalid/non-street uploads (`selfie`, `indoor`, corrupt image) before Stage 2 runs (`HTTP 422` with clear reason).
   - Stage 2 predicts 4 classes (`L0: Dry`, `L1: Low <15cm`, `L2: Moderate 15-30cm`, `L3: Severe >30cm`) and a normalized continuous visual score $S_{\text{vis}} \in [0.0, 1.0]$.
   - Every accepted classification generates a Grad-CAM heatmap image path associated with the incident.
2. **GIS Terrain Metrics (`gis-hydrology`):**
   - Topographic Wetness Index: $\text{TWI} = \ln(a / \tan(\max(\beta, \epsilon)))$ with $\epsilon > 0$ guard against division by zero on flat pixels.
   - OSM road snapping joins terrain metrics to `road_segments` within a `25m` spatial buffer (nearest segment fallback recorded).
3. **AHP Risk Fusion (`ahp-risk-engine`):**
   - Formula: $R = 0.40 \cdot S_{\text{vis}} + 0.25 \cdot P_{\text{rain}} + 0.15 \cdot \text{TWI}_{\text{norm}} + 0.10 \cdot (1 - \text{Slope}_{\text{norm}}) + 0.10 \cdot H_{\text{hist}}$, with every normalized factor clamped to $[0.0, 1.0]$ so $R \in [0.0, 1.0]$.
   - Consistency Ratio verification helper checks Saaty pairwise matrix ($\lambda_{\max} \approx 5.036$, $\text{CI} \approx 0.0091$, $\text{CR} \approx 0.0081 < 0.10$).
   - Risk Levels:
     - `Low`: $0.00 \le R < 0.35$
     - `Moderate`: $0.35 \le R < 0.65$
     - `Severe / High`: $R \ge 0.65$
4. **Database Schema (`spatial-db`):**
   - Core tables: `users`, `incidents`, `road_segments`, `terrain_metrics`, `weather_logs`.
   - `road_segments` indexed via spatial R-Tree on bounding box / geometry.

## Code Style
```python
from dataclasses import dataclass

@dataclass(frozen=True)
class AhpInputs:
    visual_score: float
    rain_norm: float
    twi_norm: float
    slope_norm: float
    history_norm: float

def compute_ahp_risk(inputs: AhpInputs) -> tuple[float, str]:
    """Compute Saaty AHP relative waterlogging risk score R and tier label."""
    score = (
        0.40 * clamp01(inputs.visual_score)
        + 0.25 * clamp01(inputs.rain_norm)
        + 0.15 * clamp01(inputs.twi_norm)
        + 0.10 * (1.0 - clamp01(inputs.slope_norm))
        + 0.10 * clamp01(inputs.history_norm)
    )
    return round(score, 4), classify_risk_tier(score)
```
- Python: PEP 8, type hints on all public functions, docstrings on modules/public classes/functions, small single-purpose functions.
- JavaScript/React: Functional components, hooks, clean `fetch` wrappers in `src/api/client.js`, no inline business logic inside Leaflet map callbacks.

## Testing Strategy
- **Unit tests (`pytest`):** AHP weight sum, clamping, boundary thresholds (`0.349`, `0.35`, `0.649`, `0.65`), Saaty CR calculation, TWI zero-slope guard, CBAM block tensor shapes & focal loss output, Stage-1 gate rejection, SQLite/SpatiaLite R-Tree proximity query.
- **API integration tests (`pytest` + `TestClient`):** Multipart upload -> Stage-1 reject vs Stage-2 accept -> Open-Meteo mocked response -> AHP segment update -> GeoJSON output & CSV/JSON municipal export.
- **Frontend tests (`vitest`):** Severity filter toggle (`1h`/`6h`/`24h`), upload form validation, Grad-CAM modal rendering, commuter 500m proximity banner.

## Boundaries
- **Always:** Validate uploaded file MIME/magic bytes and GPS bounds (`lat` in `[-90, 90]`, `lon` in `[-180, 180]`); keep `ponytail:` comments on intentional V1 simplifications; run `pytest` and `vitest` before claiming completion.
- **Ask first:** Switching database engine away from SpatiaLite to PostgreSQL/PostGIS; adding authentication providers or paid external APIs; modifying AHP weights.
- **Never:** Commit model weights (`.h5`/`.keras`/`.pt`), raw datasets, or secrets; claim exact physical flood depth in centimeters as validated ground truth; silently swallow Open-Meteo network failures without logging and using deterministic fallback.

## Success Criteria
1. Uploading an invalid/non-street image returns `422` and does not insert into `incidents`.
2. Uploading a valid waterlogged street image runs Stage-2 classification (`L0`–`L3` + $S_{\text{vis}}$), generates a viewable Grad-CAM overlay image, snaps to the nearest Bengaluru `road_segment` within 25m (or nearest fallback), fetches/caches weather data, computes updated AHP risk $R$, and persists all records.
3. `GET /api/map/geojson` supports timeframe (`1h`, `6h`, `24h`) and severity filters and returns valid GeoJSON `FeatureCollection`s for incidents and color-coded road segments.
4. `GET /api/advisory/nearby?lat=...&lon=...` detects Severe/High risk incidents/segments within `500m` and returns commuter warning messages.
5. `GET /api/municipal/hotspots` returns prioritized de-watering queue + exportable GeoJSON/CSV report.
6. Frontend renders Leaflet map, upload modal, Grad-CAM modal, commuter advisory, and municipal panel without runtime errors, and all backend + frontend test suites pass.

## Out of Scope (Deferred to V2)
- **Automated real-time turn-by-turn route optimization** (explicitly excluded in Synopsis Page 11; V1 provides visual high-risk road highlights and 500m proximity alerts only).
- **PostgreSQL + PostGIS cluster deployment & Docker orchestration** (deferred until hosting beyond local single-node dev; SpatiaLite schema keeps SQL portable).
- **Full-city Bengaluru training dataset collection & GPU training run** (V1 builds the complete trainable CBAM-ResNet50 architecture, training script, and Grad-CAM pipeline plus a deterministic lightweight inference fallback when trained `.keras` weights are not yet supplied).
- **Push notifications / SMS gateway** (V1 provides in-app geo-proximity alerts).

## Open Questions
- None blocking V1 scaffolding — confirm whether you already have a labeled flood image dataset locally or want a training script ready for Roboflow/Kaggle flood datasets alongside a dev inference fallback until training runs.
