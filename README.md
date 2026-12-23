# Bengaluru Urban Crowdsourced Waterlogging Severity & GIS Risk Mapping

**Group `24MP40` — Department of Computer Science & Engineering, Bangalore Institute of Technology (BIT)**

An integrated crowdsourced urban flood monitoring and GIS road-risk platform for **Bengaluru Urban**. Citizens submit geo-tagged street photographs; a two-stage deep learning pipeline filters irrelevant uploads, classifies visible flood severity (`L0`–`L3`), and generates Grad-CAM overlays. Terrain hydrology (`Slope`, `TWI`) derived from Copernicus DEM data is snapped to Bengaluru OpenStreetMap (OSM) road segments and fused with live Open-Meteo rainfall and historical recurrence using a Saaty Analytic Hierarchy Process (AHP) risk model.

---

## System Architecture

```text
Citizen Photo + GPS ──▶ FastAPI (/api/incidents)
                             │
                             ├─▶ Stage 1: Relevance Filter (MobileNetV2 ONNX) ──▶ HTTP 422 if NonStreet
                             └─▶ Stage 2: CBAM-ResNet50 ONNX (L0–L3, S_vis, Grad-CAM)
                                      │
Copernicus DEM (576 px) ──▶ D8 Flow, Slope, TWI ──▶ 25m Snap to 50 OSM LineStrings (SQLite R-Tree)
                                      │
Open-Meteo REST API ──────▶ P_rain (mm/hr + 3h) ────┴─▶ Saaty AHP Risk Engine (R in [0, 1])
                                                              │
React 18 + Leaflet.js Dashboard ◀─────────────────────────────┘
  ├── Interactive road risk choropleth & incident markers (1h / 6h / 24h, L0–L3 filters)
  ├── Grad-CAM explainability inspection modal & ML mode telemetry badge (/api/health)
  ├── 500 m commuter geo-proximity advisory & two-wheeler/sedan guidance
  └── BBMP de-watering dispatch queue, live weather refresh, CSV & GeoJSON export
```

### Repository Layout

- `backend/app/ml/` — Two-stage ONNX/Keras inference (`pipeline.py`, `relevance_filter.py`, `cbam_resnet50.py`, `gradcam.py`), with deterministic `heuristic_fallback` when local weights are absent.
- `backend/app/gis/` — Hydrological DEM sink-fill, D8 flow accumulation, Slope & TWI (`dem_processor.py`), and 25 m road snapping (`osm_snapper.py`).
- `backend/app/risk/` — Saaty AHP scoring and consistency validation (`ahp.py`) plus Open-Meteo client (`weather_client.py`).
- `backend/app/db/` — SQLite schema (`schema.sql`), R-Tree spatial indexing (`database.py`), and repository queries (`repository.py`).
- `backend/app/api/routes.py` — FastAPI REST endpoints under `/api`.
- `backend/scripts/` — `ingest_bengaluru_gis.py`, `seed_demo_data.py`, `prepare_colab_dataset.py`, `train_cbam_resnet50.py`, `evaluate_onnx_models.py`.
- `frontend/src/` — React 18 + Vite + Leaflet.js dashboard (`App.jsx`, `api/client.js`, `components/`).
- `notebooks/train_cbam_resnet50_colab.ipynb` — Google Colab T4 GPU training & `tf2onnx` export notebook.
- `spec/SPEC-v1.md` & `docs/superpowers/reports/model_evaluation.md` — Specification and held-out ONNX evaluation report.

---

## Saaty AHP Risk Equation & GIS Ingestion

Road-segment flood risk $R \in [0.0, 1.0]$ is computed in `backend/app/risk/ahp.py` with every normalized factor clamped to $[0.0, 1.0]$:

$$R = 0.40 \cdot S_{\text{vis}} + 0.25 \cdot P_{\text{rain}} + 0.15 \cdot \text{TWI}_{\text{norm}} + 0.10 \cdot (1 - \text{Slope}_{\text{norm}}) + 0.10 \cdot H_{\text{hist}}$$

- **Saaty Pairwise Consistency:** $\lambda_{\max} \approx 5.036$, $\text{CI} \approx 0.0091$, and Consistency Ratio **$\text{CR} = 0.0081 < 0.10$**.
- **Risk Tiers:**
  - `Low`: $0.00 \le R < 0.35$
  - `Moderate`: $0.35 \le R < 0.65$
  - `Severe / High`: $R \ge 0.65$
- **Visual Severity Score:** $S_{\text{vis}} = 0.00 \cdot P_0 + 0.33 \cdot P_1 + 0.67 \cdot P_2 + 1.00 \cdot P_3$ over `L0` (Dry), `L1` (`<15 cm`), `L2` (`15–30 cm`), and `L3` (`>30 cm`).
- **Bengaluru GIS Assets (`data/`):** `backend/scripts/ingest_bengaluru_gis.py` ingests **`50` OSM `LineString` road segments** (`data/bengaluru_osm_sample.geojson`) and **`576` Copernicus/Open-Meteo DEM pixels** (`24 × 24` grid in `data/bengaluru_dem.npz`), derives $\text{TWI} = \ln(a / \tan(\max(\beta, \epsilon)))$ and Slope, and snaps metrics to road segments using a `25 m` spatial buffer with nearest-pixel fallback.

---

## Measured ONNX Model Performance

Evaluated on a grouped stratified 20% held-out validation split (`seed=42`, STURM vehicle-ID grouped to prevent leakage; input tensor `(224, 224, 3)` `float32` RGB in `[0.0, 1.0]`). Full per-class breakdown and confusion matrix are recorded in [`docs/superpowers/reports/model_evaluation.md`](docs/superpowers/reports/model_evaluation.md).

### Stage-1 Relevance Filter (`stage1_relevance.onnx`)

| Metric | Value |
|---|---:|
| Validation Samples | 1,257 (`857` Valid_Street, `400` NonStreet) |
| Accuracy | **97.61%** (`0.9761`) |
| Precision (`Valid_Street`) | `0.9964` |
| Recall (`Valid_Street`) | `0.9685` |
| F1 Score (`Valid_Street`) | `0.9822` |
| Confusion Counts (`TP / FP / TN / FN`) | `830 / 3 / 397 / 27` |
| CPU ONNX Runtime | `13.91 ms/img` |

### Stage-2 CBAM-ResNet50 Severity Classifier (`stage2_cbam_resnet50.onnx`)

| Metric | Value |
|---|---:|
| Validation Samples | 858 (of 4,288 total; 3,430 train) |
| Overall Accuracy | **77.39%** (`0.7739`) |
| Macro-F1 | **0.7541** |
| Macro-Precision / Macro-Recall | `0.7514` / `0.7621` |
| Weighted-F1 | `0.7774` |
| Per-Class F1 (`L0` / `L1` / `L2` / `L3`) | `0.8690` / `0.5804` / `0.7014` / `0.8656` |
| CPU ONNX Runtime | `39.09 ms/img` |

---

## Local Setup & Test Commands

### 1. Backend (Python 3.14 / FastAPI / ONNX Runtime)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
# Optional for ONNX inference (or place trained .onnx weights in models\weights\):
pip install onnxruntime

# Ingest Bengaluru OSM segments + DEM terrain metrics and seed demo incidents
.\.venv\Scripts\python.exe -m backend.scripts.ingest_bengaluru_gis
.\.venv\Scripts\python.exe -m backend.scripts.seed_demo_data

# Run backend unit & API integration tests
.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v

# Start FastAPI server
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --port 8000
```

*(Note: `backend\requirements-ml.txt` is only needed on Python 3.11/3.12 when loading `.keras` weights directly with TensorFlow.)*

### 2. Frontend (React 18 + Vite + Vitest)

```powershell
cd frontend
npm install
npm test -- --run
npm run build
npm run dev
```

Vite proxies `/api`, `/uploads`, and `/gradcam` requests to the local FastAPI server on port `8000`.

### Core API Endpoints

- `GET /api/health` — Liveness & active inference mode (`cbam_onnx`, `cbam_resnet50`, or `heuristic_fallback`).
- `POST /api/incidents` — Multipart street photo + `(lat, lon)` upload; runs Stage-1 filter (`422` on reject), Stage-2 severity + Grad-CAM, Open-Meteo rainfall lookup, and AHP segment update.
- `GET /api/map/geojson?hours=24&severity=all` — GeoJSON `FeatureCollection`s for incidents and color-coded road segments.
- `GET /api/advisory/nearby?lat=...&lon=...&radius_m=500` — 500 m commuter proximity alerts and vehicle guidance.
- `GET /api/municipal/hotspots?format=json|csv` — Prioritized BBMP de-watering dispatch queue.
- `POST /api/risk/refresh-weather` — Grid-clustered Open-Meteo rainfall refresh across stored road segments.

---

## Google Colab Retraining & ONNX Evaluation Workflow

1. **Prepare Dataset:** Organize street imagery into `Invalid/NonStreet`, `L0_Dry`, `L1_Low`, `L2_Mod`, `L3_Severe` (using `backend/scripts/prepare_colab_dataset.py` if bundling from local sources) and upload `waterlogging_dataset.zip` to `MyDrive/GIS_Mapping/`.
2. **Train & Export on Colab T4 GPU:** Open `notebooks/train_cbam_resnet50_colab.ipynb` in Google Colab with **Runtime → T4 GPU** and run Cells 1–7 in order. Cell 7 exports `.keras` and opset-15 `.onnx` weights plus `model_metadata.json` to `MyDrive/GIS_Mapping/models/weights/` and checks Keras vs. `onnxruntime` numerical parity.
3. **Place Weights Locally:** Download `stage1_relevance.onnx`, `stage2_cbam_resnet50.onnx`, and `model_metadata.json` into `models/weights/` (gitignored; never commit binaries). See [`models/README.md`](models/README.md) for the exact tensor contract.
4. **Re-Evaluate Locally:**
   ```powershell
   .\.venv\Scripts\python.exe -m backend.scripts.evaluate_onnx_models --dataset-root "<path-to-waterlogging_dataset>"
   ```
