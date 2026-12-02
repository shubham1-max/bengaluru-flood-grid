# Crowdsourced Waterlogging & GIS Risk Mapping V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and verify the V1 crowdsourced waterlogging severity classification, GIS terrain hydrology, Saaty AHP risk fusion, FastAPI backend, and React + Leaflet.js dashboard for Bengaluru Urban.

**Architecture:** A single Python 3.11 FastAPI service (`backend/app`) handles citizen photo ingestion, two-stage TensorFlow CBAM-ResNet50 severity inference with Grad-CAM explainability, Open-Meteo rainfall fetching, Saaty AHP risk scoring, and SpatiaLite/SQLite spatial persistence. An offline GIS preprocessing module computes Slope and TWI from DEM data snapped within 25m to OSM road LineStrings, and a React + Vite + Leaflet.js frontend visualizes incidents, road risk choropleths, 500m commuter proximity alerts, and BBMP dispatch hotspots.

**Tech Stack:** Python 3.14 (`C:\Python314\python.exe`) or `python.org` 3.11/3.12, FastAPI, Uvicorn, Pydantic v2, OpenCV-headless, Pillow, NumPy, SQLite/SpatiaLite + R-Tree, Shapely, pytest, httpx, React 18+, Vite, Leaflet.js, Vitest. Optional/Colab ML: TensorFlow 2.x (Keras).

**Spec:** [spec/SPEC-v1.md](../../../spec/SPEC-v1.md) (see also [spec/capability-map.md](../../../spec/capability-map.md))

## Global Constraints
- Local runtime: `C:\Python314\python.exe` (`python -m venv .venv`) and Node `24+`; avoid the Microsoft Store `WindowsApps` Python 3.11 alias (`Access is denied` under sandboxed runners).
- Spatial DB tables required: `users`, `incidents`, `road_segments`, `terrain_metrics`, `weather_logs` with spatial R-Tree indexing on `road_segments`.
- Severity classes: `L0` (Dry), `L1` (Low `<15cm`), `L2` (Moderate `15-30cm`), `L3` (Severe `>30cm`) + continuous visual score $S_{\text{vis}} \in [0.0, 1.0]$.
- AHP Risk Equation: $R = 0.40 \cdot S_{\text{vis}} + 0.25 \cdot P_{\text{rain}} + 0.15 \cdot \text{TWI}_{\text{norm}} + 0.10 \cdot (1 - \text{Slope}_{\text{norm}}) + 0.10 \cdot H_{\text{hist}}$, clamped to $[0.0, 1.0]$; risk tiers `Low` (`< 0.35`), `Moderate` (`0.35 <= R < 0.65`), `Severe / High` (`>= 0.65`).
- Boundaries: Never commit `.h5`/`.keras`/`.pt` weights, raw datasets, or secrets; validate uploaded image bytes and GPS bounds (`lat` in `[-90, 90]`, `lon` in `[-180, 180]`); mark intentional V1 shortcuts with `ponytail:` comments.
- Out of scope: Automated turn-by-turn route optimization, PostgreSQL/Docker cluster, multi-GPU training runs.

## Google Colab Assessment (Week 1 vs. Training Phase)
- **Week 1 Verdict: NOT required to unblock coding.** All Week 1 deliverables — Spatial DB, GIS hydrology (`Slope`, `TWI`, 25m OSM snapping), Open-Meteo + AHP engine, FastAPI API, React + Leaflet dashboard, and the DL inference/Grad-CAM contract — run and pass tests 100% locally inside `.worktrees/v1-implementation` using `heuristic_fallback`.
- **When to Start Colab Training:** **Start dataset upload anytime; launch Colab training right after Day 4 (`Task 2: dl-severity`) completes** (running in parallel while Days 5–6 build the FastAPI API and Leaflet UI). Finishing Day 4 first locks the exact `onnxruntime` input/output contract (`(batch, 224, 224, 3)` `[0.0, 1.0]` RGB, `L0..L3`, `model_metadata.json`) and gives you `backend/tests/test_dl_severity.py` to smoke-test downloaded `.onnx` weights immediately before Day 7 E2E verification.
- **Hardware Rationale:** Local Windows has `NVIDIA GeForce RTX 3050 Laptop GPU` (`4096 MiB` VRAM, Driver `581.57`) and `Python 3.14.0`. Native TensorFlow (`> 2.10`) dropped Windows CUDA GPU support outside WSL2, and 4 GB VRAM is tight for ResNet50 + CBAM training batches. Train on **Google Colab (free T4 16 GB GPU)** via `notebooks/train_cbam_resnet50_colab.ipynb`, export `.onnx` + `.keras` to `models/weights/`, and run local inference on Python 3.14 with `onnxruntime`.

## Curated Public Datasets & Classification Mapping (for `MyDrive/GIS_Mapping/dataset/`)
1. **Primary Street Flood-Depth Set (`L0`–`L3`):** **STURM-FloodDepth Flooded Cars** (`https://zenodo.org/records/14833532` — `flooded_cars.zip`, 3,367 images across Levels 0–4):
   - `Level 0` → `L0_Dry/`
   - `Level 1` → `L1_Low/` (`<15cm`)
   - `Level 2` → `L2_Mod/` (`15–30cm`)
   - `Level 3` & `Level 4` → `L3_Severe/` (`>30cm`)
2. **Multi-Object Reference Supplement (Pedestrians, Bikes, Cars, Buses):** **Flood Dataset-1 (IIT Guwahati)** (`https://data.mendeley.com/datasets/px48m7vwvf/3` — `FloodDET.zip`, MS COCO JSON):
   - Category IDs `1–44` encode 11 submersion levels (`(category_id - 1) % 11` gives `0..10`). Map each image by its **maximum** object submersion level: non-flooded / `0` → `L0_Dry/`, `1–2` → `L1_Low/`, `3–4` → `L2_Mod/`, `5–10` → `L3_Severe/`.
3. **Wide-Angle Dry/Flooded Street Supplement:** **AlleyFloodnet** (`https://www.kaggle.com/datasets/seonyseony/alleyfloodnet`) or **Roadway Flooding Dataset** (`https://data.mendeley.com/datasets/t395bwcvbw/1`):
   - `non-flooding` → `L0_Dry/` (adds wide street backgrounds beyond car crops). Keep unbinned `flooding` images out of depth classes unless manually sorted into `L1_Low`/`L2_Mod`/`L3_Severe`.
4. **Stage-1 Negatives (`Invalid/NonStreet`):** **IndoorOutdoorNet-20K** (`https://huggingface.co/datasets/prithivMLmods/IndoorOutdoorNet-20K`) or **Indoor Scene Classification** (`https://huggingface.co/datasets/keremberke/indoor-scene-classification`):
   - Sample ~`1,500–2,500` `Indoor` images into `Invalid/NonStreet/` (roughly balanced 1:1–1:2 against total valid street images across `L0`–`L3`).

### Google Drive & Colab Setup Procedure
1. Create a local staging folder `dataset/` with 5 subfolders (`Invalid/NonStreet/`, `L0_Dry/`, `L1_Low/`, `L2_Mod/`, `L3_Severe/`), sort images per the rules above, and zip into `dataset.zip` (single-file upload avoids slow Drive web UI drops on 5,000+ JPGs).
2. In Google Drive create `MyDrive/GIS_Mapping/`, upload `dataset.zip` (or unzipped `dataset/` folder) and `notebooks/train_cbam_resnet50_colab.ipynb`.
3. Open `train_cbam_resnet50_colab.ipynb` in Google Colab → **Runtime → Change runtime type → T4 GPU**.
4. In Cell 2, set `GENERATE_SYNTHETIC_SMOKE_DATA = False` (if using real data); if using `dataset.zip`, unzip to `/content/dataset` and set `DATASET_ROOT = Path("/content/dataset")` for fast local SSD reads while keeping `OUTPUT_DIR = Path("/content/drive/MyDrive/GIS_Mapping/models/weights")`.
5. Run Cells 1–7 in order (`tf2onnx` + `onnxruntime` parity check), then download the 5 exported files from `MyDrive/GIS_Mapping/models/weights/` into `.worktrees/v1-implementation/models/weights/` and verify with `.\.venv\Scripts\python.exe -m unittest backend\tests\test_dl_severity.py -v`.

## Week 1 Complete Execution Plan (Days 1–7)

| Day | Focus & Task | Owner (Suggested 4-Way Split) | Deliverable & Exit Check |
|---|---|---|---|
| **Day 1** | **Task 1 (`spatial-db`)** | Member 1 (Backend/DB) | Create `.venv` from `C:\Python314\python.exe`, install `backend/requirements.txt`, implement `schema.sql`, `database.py`, `repository.py`. Exit: `pytest backend/tests/test_spatial_db.py -v` (3 pass). |
| **Day 2** | **Task 3 (`gis-hydrology`)** + Bengaluru data prep | Member 2 (GIS/DEM) | Implement Planchon-Darboux sink fill, D8 flow acc., `Slope`, `TWI`, and 25m OSM road snapping; collect Bengaluru Urban study boundary + sample DEM/OSM extract. Exit: `pytest backend/tests/test_gis_hydrology.py -v` (3 pass). |
| **Day 3** | **Task 4 (`ahp-risk-engine`)** | Member 3 (ML/AHP) | Implement `weather_client.py` (Open-Meteo + timeout fallback) and `ahp.py` (`R` formula + Saaty CR < 0.10 check). Exit: `pytest backend/tests/test_ahp_risk.py -v` (3 pass). |
| **Day 4** | **Task 2 (`dl-severity`)** + Colab prep | Member 3 (ML/AHP) | Implement `relevance_filter.py`, `cbam_resnet50.py` (CAM+SAM+Focal Loss), `gradcam.py`, `pipeline.py` (`heuristic_fallback` when weights absent), and `train_cbam_resnet50.py` + `notebooks/train_cbam_colab.ipynb` prep; organize Week 2 dataset taxonomy (`L0..L3` + `Invalid`). Exit: `pytest backend/tests/test_dl_severity.py -v` passes. |
| **Day 5** | **Task 5 (`api-ingestion`)** | Member 1 (Backend/DB) | Implement FastAPI `/api/incidents`, `/api/map/geojson`, `/api/advisory/nearby`, `/api/municipal/hotspots`, and `seed_demo_data.py` (12 Bengaluru segments). Exit: `pytest backend/tests -v` all green. |
| **Day 6** | **Task 6 (`web-dashboard` Part 1)** | Member 4 (Frontend) | Scaffold Vite + React + Leaflet.js (`FloodMap.jsx`, `ReportModal.jsx`, timeframe `1h`/`6h`/`24h` + severity filters, `client.js`). Exit: Vitest map/filter tests pass. |
| **Day 7** | **Task 6 (`web-dashboard` Part 2)** & E2E Demo | All (Member 4 leads UI) | Implement `GradCamModal.jsx`, `CommuterAdvisory.jsx` (500m warning), `MunicipalPanel.jsx` (BBMP queue + CSV/GeoJSON export). Run full Week 1 check: `pytest backend/tests -v`, `npm test -- --run`, `npm run build`, and live upload smoke check. |

## Review Focus
1. **Invalid / corrupt / spoofed uploads:** Uploading zero-byte files, non-image bytes renamed `.jpg`, or indoor/selfie photos must return HTTP `422` without inserting into `incidents` (Tasks 2, 5).
2. **Flat DEM zero-slope pixels & bad GPS:** Zero-slope DEM pixels ($\tan\beta = 0$) must never produce `NaN`/`inf` TWI, and out-of-range GPS coordinates must return HTTP `422` (Tasks 3, 5).
3. **Open-Meteo outage / timeout:** Network timeouts, HTTP 5xx, or malformed JSON from Open-Meteo must fall back gracefully to cached `weather_logs` or `0.0` rain with `weather_source="fallback"` instead of failing submission (Tasks 4, 5).
4. **Incident >25m outside mapped road segments:** Coordinates outside the 25m road buffer must report `snapped=False` and either match nearest segment within `1000m` or leave `road_segment_id=None` without silent data corruption (Tasks 1, 3).
5. **Missing trained TensorFlow weights on fresh dev/CI clone:** When `.keras` weights do not exist on disk, `pipeline.py` must run a deterministic heuristic fallback + Grad-CAM overlay tagged `model_mode="heuristic_fallback"` so the end-to-end app remains runnable and testable (Tasks 2, 5).

---

### Task 1: Backend Environment & `spatial-db` Schema + Spatial Repository

**Files:**
- Create: `backend/requirements.txt`
- Create: `backend/app/__init__.py`
- Create: `backend/app/config.py`
- Create: `backend/app/db/__init__.py`
- Create: `backend/app/db/schema.sql`
- Create: `backend/app/db/database.py`
- Create: `backend/app/db/repository.py`
- Create: `backend/tests/__init__.py`
- Create: `backend/tests/test_spatial_db.py`

**Interfaces:**
- Consumes: `config.Settings` (`db_path`, `upload_dir`, `gradcam_dir`, `weights_dir`)
- Produces:
  - `database.init_db(db_path: Path) -> sqlite3.Connection` (loads `mod_spatialite` if available, else enables SQLite R-Tree fallback)
  - `repository.upsert_road_segment(conn, segment_id: str, name: str, coords: list[tuple[float, float]], twi_norm: float, slope_norm: float) -> None`
  - `repository.find_nearest_segment(conn, lat: float, lon: float, max_distance_m: float = 1000.0) -> tuple[str | None, float | None, bool]` returning `(segment_id, distance_m, within_25m)`
  - `repository.insert_incident(conn, incident: IncidentCreate) -> int`
  - `repository.list_incidents(conn, hours: int = 24, severity: str | None = None) -> list[dict]`
  - `repository.get_segment_history_count(conn, segment_id: str, days: int = 30) -> int`

- [ ] **Step 1: Write the failing test**

In `backend/tests/test_spatial_db.py`, test:
- `test_schema_creates_all_five_tables(tmp_path)`: initializes DB and asserts `users`, `incidents`, `road_segments`, `terrain_metrics`, `weather_logs` exist in `sqlite_master`.
- `test_rtree_nearest_segment_within_25m_and_outside(tmp_path)`: seeds two Bengaluru road LineStrings (e.g. KR Road & Outer Ring Road), verifies a point `~10m` from KR Road returns `("seg-kr", dist <= 25.0, True)`, a point `200m` away returns `("seg-kr", dist > 25.0, False)`, and a point `50km` away returns `(None, None, False)`.
- `test_list_incidents_filters_by_timeframe_and_severity(tmp_path)`: inserts incidents at `-30m`, `-3h`, `-12h` with severities `L1`, `L3` and verifies `hours=1` and `severity="L3"` filters.

- [ ] **Step 2: Run test to verify it fails**

Run: `.\.venv\Scripts\python.exe -m pytest backend\tests\test_spatial_db.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'backend'` or missing files before venv/code setup).

- [ ] **Step 3: Create `backend/requirements.txt` + `backend/requirements-ml.txt`, install core deps into `.venv` (`C:\Python314\python.exe -m venv .venv`), and implement `config.py`, `schema.sql`, `database.py`, `repository.py`**

Key requirements:
- `backend/requirements.txt`: `fastapi`, `uvicorn[standard]`, `pydantic>=2.6`, `python-multipart`, `numpy`, `pillow`, `opencv-python-headless`, `shapely`, `httpx`, `pytest`.
- `backend/requirements-ml.txt`: `tensorflow>=2.16,<2.20` (used in Google Colab for Week 2 training, or on local `python.org` 3.11/3.12).
- `schema.sql`: defines `users`, `road_segments` (with `geom_geojson`, `min_lon`, `min_lat`, `max_lon`, `max_lat`, `latest_risk_score`, `latest_risk_level`), `road_segments_rtree` (`VIRTUAL TABLE ... USING rtree(id, min_lon, max_lon, min_lat, max_lat)`), `terrain_metrics` (`segment_id`, `slope_deg`, `slope_norm`, `twi_raw`, `twi_norm`, `flow_acc`), `incidents` (`id`, `user_id`, `segment_id`, `lat`, `lon`, `image_path`, `gradcam_path`, `severity_class`, `visual_score`, `risk_score`, `risk_level`, `snap_distance_m`, `snapped`, `created_at`), `weather_logs` (`id`, `lat`, `lon`, `precip_mm_hr`, `rain_3h_mm`, `source`, `fetched_at`).
- `repository.py`: uses SQLite R-Tree bounding-box prefilter + `shapely`/Haversine distance in meters (`~111_320 m/deg` scaled by $\cos(\text{lat})$) so spatial snapping works reliably on Windows even without external `mod_spatialite.dll`. (Comment with `ponytail:` noting `mod_spatialite` upgrade path if native extension is installed.)

- [ ] **Step 4: Run test to verify it passes**

Run: `.\.venv\Scripts\python.exe -m pytest backend\tests\test_spatial_db.py -v`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add backend/requirements.txt backend/app/__init__.py backend/app/config.py backend/app/db/ backend/tests/
git commit -m "feat(spatial-db): add SpatiaLite/R-Tree schema and spatial repository"
```

---

### Task 2: `dl-severity` Two-Stage Pipeline (Relevance Filter, CBAM-ResNet50, Grad-CAM)

**Files:**
- Create: `backend/app/ml/__init__.py`
- Create: `backend/app/ml/relevance_filter.py`
- Create: `backend/app/ml/cbam_resnet50.py`
- Create: `backend/app/ml/gradcam.py`
- Create: `backend/app/ml/pipeline.py`
- Create: `backend/scripts/train_cbam_resnet50.py`
- Create: `backend/tests/test_dl_severity.py`

**Interfaces:**
- Consumes: raw image bytes (`bytes`) and optional `models/weights/` artifacts (`stage1_relevance.onnx` / `.keras`, `stage2_cbam_resnet50.onnx` / `.keras`)
- Produces:
  - `relevance_filter.validate_upload(image_bytes: bytes, weights_dir: Path | None = None) -> tuple[bool, str]` (checks magic bytes / Pillow decode + Stage-1 ONNX/Keras relevance filter or heuristic sanity gate)
  - `cbam_resnet50.build_cbam_resnet50(num_classes: int = 4, input_shape: tuple[int, int, int] = (224, 224, 3)) -> tf.keras.Model`
  - `cbam_resnet50.weighted_focal_loss(alpha: list[float], gamma: float = 2.0)`
  - `gradcam.save_gradcam_overlay(rgb_array: np.ndarray, heatmap: np.ndarray, out_path: Path) -> Path`
  - `pipeline.classify_street_image(image_bytes: bytes, gradcam_out_path: Path, weights_dir: Path | None = None) -> SeverityResult` where `SeverityResult` has `is_valid`, `rejection_reason`, `severity_class` (`"L0"|"L1"|"L2"|"L3"`), `visual_score` (`float` in `[0,1]`), `class_probs` (`dict[str, float]`), `gradcam_path`, `model_mode` (`"cbam_onnx"|"cbam_resnet50"|"heuristic_fallback"`).

- [ ] **Step 1: Write the failing test**

In `backend/tests/test_dl_severity.py` (`unittest`):
- `test_rejects_corrupt_or_non_image_bytes()`: passes `b"not-an-image"`, `b""`, and a solid-color frame to `validate_upload`, asserts `(False, reason)`.
- `test_cbam_resnet50_model_shapes_and_focal_loss()`: guarded by `@unittest.skipUnless(HAS_TF, "tensorflow not installed")` on Python 3.14 without TF; builds `build_cbam_resnet50(num_classes=4)` and runs a `(1, 224, 224, 3)` dummy tensor forward pass + `weighted_focal_loss([0.15, 0.25, 0.30, 0.30])`, asserting output shape `(1, 4)`, probability sum $\approx 1.0$, and finite non-negative loss.
- `test_pipeline_fallback_generates_gradcam_file()`: passes valid synthetic street-colored JPEG bytes without `.onnx`/`.keras` weights on disk; asserts `is_valid is True`, `severity_class in {"L0", "L1", "L2", "L3"}`, `0.0 <= visual_score <= 1.0`, `model_mode == "heuristic_fallback"`, and `gradcam_out_path.exists()`.

- [ ] **Step 2: Run test to verify it fails**

Run: `.\.venv\Scripts\python.exe -m unittest backend\tests\test_dl_severity.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'backend.app.ml'`).

- [ ] **Step 3: Implement `relevance_filter.py`, `cbam_resnet50.py`, `gradcam.py`, `pipeline.py`, and `train_cbam_resnet50.py`**

Key requirements:
- `cbam_resnet50.py`: Implements Channel Attention Module (shared MLP over global avg + max pooling) + Spatial Attention Module (`7x7` conv over channel avg + max) attached to `ResNet50` feature maps, plus `weighted_focal_loss` (lazy-imports `tensorflow` so importing `backend.app.ml` on Python 3.14 never crashes).
- `relevance_filter.py`: Validates image decoding via Pillow (`Image.verify()`), minimum resolution (`>= 64x64`), and runs `stage1_relevance.onnx` via `onnxruntime` when present, `stage1_relevance.keras` if TF available, or variance/aspect sanity check (rejecting blank/solid-color corrupt frames; marked `ponytail:` until Stage-1 weights are supplied).
- `gradcam.py`: Generates heatmap overlay JPEG/PNG using `numpy` + `pillow` / `matplotlib` (no hard dependency on `cv2` so offline `.venv` runs cleanly).
- `pipeline.py`: Prefers `stage2_cbam_resnet50.onnx` via `onnxruntime` (`model_mode="cbam_onnx"`), then `.keras` (`model_mode="cbam_resnet50"`), else deterministic reflection/color heuristic + spatial saliency heatmap (`model_mode="heuristic_fallback"`). Maps `[P0, P1, P2, P3]` to $S_{\text{vis}} = 0.0\cdot P_0 + 0.33\cdot P_1 + 0.67\cdot P_2 + 1.0\cdot P_3$.

- [ ] **Step 4: Run test to verify it passes**

Run: `.\.venv\Scripts\python.exe -m unittest backend\tests\test_dl_severity.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/ml/ backend/scripts/train_cbam_resnet50.py backend/tests/test_dl_severity.py
git commit -m "feat(dl-severity): add CBAM-ResNet50, focal loss, relevance gate, and Grad-CAM"
```

---

### Task 3: `gis-hydrology` DEM Terrain Processor & 25m OSM Road Snapper

**Files:**
- Create: `backend/app/gis/__init__.py`
- Create: `backend/app/gis/dem_processor.py`
- Create: `backend/app/gis/osm_snapper.py`
- Create: `backend/tests/test_gis_hydrology.py`

**Interfaces:**
- Consumes: `numpy.ndarray` elevation grid + cell size (`meters`) + road segment coordinates
- Produces:
  - `dem_processor.fill_sinks_planchon_darboux(dem: np.ndarray) -> np.ndarray`
  - `dem_processor.compute_terrain_indices(dem: np.ndarray, cell_size_m: float = 30.0) -> dict[str, np.ndarray]` returning `{"filled_dem", "flow_acc", "slope_rad", "slope_norm", "twi", "twi_norm"}`
  - `osm_snapper.snap_raster_to_segments(raster_points: list[tuple[float, float, float, float]], segments: list[dict], buffer_m: float = 25.0) -> dict[str, dict]` mapping `segment_id` to aggregated `{"twi_norm", "slope_norm", "sample_count"}`.

- [ ] **Step 1: Write the failing test**

In `backend/tests/test_gis_hydrology.py`:
- `test_twi_handles_zero_slope_without_nan()`: passes an entirely flat `5x5` elevation array (`np.full((5, 5), 900.0)`) to `compute_terrain_indices`; asserts no `NaN` or `inf` in `twi`, `twi_norm`, `slope_norm`, and values stay in `[0.0, 1.0]` for normalized grids.
- `test_sink_fill_removes_local_depression_and_accumulates_flow()`: creates a `5x5` bowl with a depression at `(2, 2)` lower than neighbors; asserts `filled_dem[2, 2] >= min_rim_elevation` and downstream cells have higher `flow_acc` than ridge cells.
- `test_osm_snapper_joins_points_within_25m_buffer()`: passes raster sample points `(lat, lon, twi_norm, slope_norm)` inside 25m and at 80m from a road LineString; asserts only points within `25m` are averaged into the segment's metrics.

- [ ] **Step 2: Run test to verify it fails**

Run: `.\.venv\Scripts\python.exe -m pytest backend\tests\test_gis_hydrology.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'backend.app.gis'`).

- [ ] **Step 3: Implement `dem_processor.py` and `osm_snapper.py`**

Key requirements:
- Iterative Planchon-Darboux depression filling (`epsilon = 1e-4`), D8 single-flow direction to steepest downslope neighbor, topological flow accumulation ($a = (\text{upstream\_count} + 1) \cdot \text{cell\_size\_m}$), central-difference slope $\beta$, and $\text{TWI} = \ln(a / \tan(\max(\beta, 10^{-3})))$.
- `osm_snapper.py`: uses `shapely.geometry.LineString` & `Point` with local degree-to-meter scaling around Bengaluru (`~12.97°N`) for 25m buffer matching.

- [ ] **Step 4: Run test to verify it passes**

Run: `.\.venv\Scripts\python.exe -m pytest backend\tests\test_gis_hydrology.py -v`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add backend/app/gis/ backend/tests/test_gis_hydrology.py
git commit -m "feat(gis-hydrology): add Planchon-Darboux sink fill, D8 TWI, and 25m OSM snapper"
```

---

### Task 4: `ahp-risk-engine` Open-Meteo Weather Client & Saaty AHP Fusion

**Files:**
- Create: `backend/app/risk/__init__.py`
- Create: `backend/app/risk/weather_client.py`
- Create: `backend/app/risk/ahp.py`
- Create: `backend/tests/test_ahp_risk.py`

**Interfaces:**
- Consumes: `lat`, `lon`, `AhpInputs`
- Produces:
  - `weather_client.fetch_rainfall(lat: float, lon: float, fallback_rain_norm: float = 0.0) -> WeatherObservation` (`precip_mm_hr`, `rain_3h_mm`, `rain_norm`, `source`)
  - `ahp.compute_ahp_risk(inputs: AhpInputs) -> tuple[float, str]`
  - `ahp.verify_saaty_consistency() -> tuple[float, float, float]` returning `(lambda_max, ci, cr)`

- [ ] **Step 1: Write the failing test**

In `backend/tests/test_ahp_risk.py`:
- `test_ahp_risk_weights_and_thresholds()`: verifies:
  - `AhpInputs(0, 0, 0, 1, 0)` -> `(0.0, "Low")`
  - `AhpInputs(1, 1, 1, 0, 1)` -> `(1.0, "Severe / High")`
  - Boundary checks around `0.35` and `0.65` (e.g. `0.349` -> `"Low"`, `0.35` -> `"Moderate"`, `0.649` -> `"Moderate"`, `0.65` -> `"Severe / High"`).
- `test_saaty_consistency_ratio_under_010()`: calls `verify_saaty_consistency()` on the 5x5 Saaty pairwise comparison matrix yielding weights `[0.40, 0.25, 0.15, 0.10, 0.10]`; asserts `cr < 0.10`.
- `test_weather_client_parses_open_meteo_and_handles_timeout()`: mocks `httpx.get` for valid Open-Meteo hourly/current precipitation JSON (`rain_norm` normalized against `50 mm/hr` heavy storm ceiling) AND mocks `httpx.TimeoutException` asserting graceful fallback (`source == "fallback"`, `rain_norm == 0.0`).

- [ ] **Step 2: Run test to verify it fails**

Run: `.\.venv\Scripts\python.exe -m pytest backend\tests\test_ahp_risk.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'backend.app.risk'`).

- [ ] **Step 3: Implement `weather_client.py` and `ahp.py`**

Key requirements:
- Open-Meteo endpoint: `https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=precipitation&hourly=precipitation&past_hours=3&forecast_days=1`.
- Normalize rainfall `rain_norm = min(1.0, max(precip_mm_hr / 50.0, rain_3h_mm / 100.0))` (documented with `ponytail:` calibration comment).

- [ ] **Step 4: Run test to verify it passes**

Run: `.\.venv\Scripts\python.exe -m pytest backend\tests\test_ahp_risk.py -v`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add backend/app/risk/ backend/tests/test_ahp_risk.py
git commit -m "feat(ahp-risk): add Saaty AHP fusion engine and Open-Meteo weather client"
```

---

### Task 5: `api-ingestion` FastAPI Endpoints & Bengaluru Demo Seed Script

**Files:**
- Create: `backend/app/api/__init__.py`
- Create: `backend/app/api/routes.py`
- Create: `backend/app/main.py`
- Create: `backend/scripts/seed_demo_data.py`
- Create: `backend/tests/test_api.py`

**Interfaces:**
- Consumes: `db.repository`, `ml.pipeline`, `risk.weather_client`, `risk.ahp`
- Produces HTTP API:
  - `GET /api/health` -> `{"status": "ok"}`
  - `POST /api/incidents` (multipart `image`, `lat`, `lon`, optional `timestamp`, `notes`) -> `201` JSON with `incident_id`, `severity_class`, `visual_score`, `risk_score`, `risk_level`, `segment_id`, `snapped`, `gradcam_url`, `weather`, `model_mode`; `422` on bad GPS or rejected upload
  - `GET /api/map/geojson?hours=24&severity=all` -> `{"incidents": FeatureCollection, "road_segments": FeatureCollection}`
  - `GET /api/advisory/nearby?lat=...&lon=...&radius_m=500` -> `{"alerts": [...], "has_severe_warning": bool, "warning_banner": str | None}`
  - `GET /api/municipal/hotspots?format=json|csv` -> prioritized road segments + recurrence counts (or downloadable CSV attachment)

- [ ] **Step 1: Write the failing test**

In `backend/tests/test_api.py` using FastAPI `TestClient` + temp DB + mocked `fetch_rainfall`:
- `test_post_incident_rejects_bad_gps_and_invalid_image()`: asserts `lat=120.0` returns `422`, and corrupt bytes return `422` with zero DB rows created.
- `test_post_incident_end_to_end_and_updates_geojson_and_advisory()`: seeds Bengaluru segments, posts valid JPEG at `(12.9592, 77.5738)`, asserts `201`, `gradcam_url` returns `200`, `GET /api/map/geojson?hours=24` contains the incident Feature, `GET /api/advisory/nearby` returns `500m` proximity data, and `GET /api/municipal/hotspots?format=csv` returns `text/csv`.

- [ ] **Step 2: Run test to verify it fails**

Run: `.\.venv\Scripts\python.exe -m pytest backend\tests\test_api.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'backend.app.main'`).

- [ ] **Step 3: Implement `routes.py`, `main.py`, and `seed_demo_data.py`**

Key requirements:
- `seed_demo_data.py`: idempotently seeds 12 realistic Bengaluru Urban road segments (e.g. V.V. Puram / KR Road, Silk Board Junction, Koramangala Inner Ring Road, Bellandur EcoSpace, Hebbal Flyover, Majestic Underpass) with realistic terrain metrics (`TWI`, `Slope`) and sample historical incidents so the map is immediately rich on first boot.
- Serve `/uploads` and `/gradcam` static files safely from configured directories.

- [ ] **Step 4: Run test to verify it passes**

Run: `.\.venv\Scripts\python.exe -m pytest backend\tests -v`
Expected: PASS (all backend tests passing).

- [ ] **Step 5: Commit**

```bash
git add backend/app/api/ backend/app/main.py backend/scripts/seed_demo_data.py backend/tests/test_api.py
git commit -m "feat(api-ingestion): add FastAPI endpoints, GeoJSON layers, and Bengaluru seed data"
```

---

### Task 6: `web-dashboard` React + Vite + Leaflet.js Interactive GIS UI

**Files:**
- Create: `frontend/package.json`
- Create: `frontend/vite.config.js`
- Create: `frontend/index.html`
- Create: `frontend/src/main.jsx`
- Create: `frontend/src/App.jsx`
- Create: `frontend/src/App.css`
- Create: `frontend/src/api/client.js`
- Create: `frontend/src/components/FloodMap.jsx`
- Create: `frontend/src/components/ReportModal.jsx`
- Create: `frontend/src/components/GradCamModal.jsx`
- Create: `frontend/src/components/CommuterAdvisory.jsx`
- Create: `frontend/src/components/MunicipalPanel.jsx`
- Create: `frontend/src/tests/Dashboard.test.jsx`

**Interfaces:**
- Consumes: Task 5 FastAPI endpoints (`/api/map/geojson`, `/api/incidents`, `/api/advisory/nearby`, `/api/municipal/hotspots`)
- Produces: Interactive web GIS dashboard at `http://localhost:5173` (proxied `/api`, `/uploads`, `/gradcam` to `http://localhost:8000` in `vite.config.js`).

- [ ] **Step 1: Scaffold Vite React project & write failing component tests**

In `frontend/src/tests/Dashboard.test.jsx`:
- `test_timeframe_and_severity_filters_trigger_api_fetch()`: mocks `fetch`, renders `App`, switches timeframe from `24h` to `1h` and severity to `L3`, asserts `fetch` called with `hours=1&severity=L3`.
- `test_commuter_advisory_displays_500m_severe_warning()`: renders `CommuterAdvisory` with mock severe alert within `500m`, asserts `"Severe waterlogging"` warning banner renders.
- `test_gradcam_modal_renders_original_and_heatmap_images()`: renders `GradCamModal` for an incident, asserts both original photo and Grad-CAM overlay `<img>` render with severity badge.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend; npm test -- --run`
Expected: FAIL (components not implemented yet).

- [ ] **Step 3: Implement `client.js`, `FloodMap.jsx`, `ReportModal.jsx`, `GradCamModal.jsx`, `CommuterAdvisory.jsx`, `MunicipalPanel.jsx`, and `App.jsx`**

Key UI requirements from Architecture Diagram & Presentation:
- Map centered on Bengaluru (`[12.9716, 77.5946]`) using OpenStreetMap tiles.
- Color-coded incident markers (`L0` slate/green, `L1` green/yellow, `L2` orange, `L3` red) + road segment choropleth (`Low` green, `Moderate` orange, `Severe / High` red).
- Dynamic timeframe (`1h`, `6h`, `24h`) and severity filters.
- Click any incident marker -> opens `GradCamModal` showing original photo, Grad-CAM heatmap overlay, $S_{\text{vis}}$, rainfall, and AHP $R$.
- Commuter Advisory bar: shows active severe road warnings (`"Severe waterlogging <500m ahead"`) + vehicle guidance (two-wheelers vs sedans).
- Municipal (BBMP / Ward) drawer/tab: prioritized hotspot dispatch queue, recurrence counts, and CSV/GeoJSON export button.

- [ ] **Step 4: Run frontend tests and production build to verify**

Run: `cd frontend; npm test -- --run; npm run build`
Expected: Vitest PASS (3 passed) and Vite build exits 0.

- [ ] **Step 5: Commit**

```bash
git add frontend/
git commit -m "feat(web-dashboard): add React + Leaflet GIS dashboard, Grad-CAM modal, and BBMP panel"
```

---

## Self-Review Checklist
- **Spec coverage:** Every module in `spec/capability-map.md` (`spatial-db` -> Task 1, `dl-severity` -> Task 2, `gis-hydrology` -> Task 3, `ahp-risk-engine` -> Task 4, `api-ingestion` -> Task 5, `web-dashboard` -> Task 6) and all 6 Success Criteria in `spec/SPEC-v1.md` map 1:1 to a task.
- **Type consistency:** `find_nearest_segment` returns `(segment_id, distance_m, within_25m)`; `AhpInputs` fields (`visual_score`, `rain_norm`, `twi_norm`, `slope_norm`, `history_norm`) match across Task 1, Task 4, and `SPEC-v1.md`.
- **Review Focus coverage:** All 5 failure modes explicitly assigned to Tasks 1–5 tests.
