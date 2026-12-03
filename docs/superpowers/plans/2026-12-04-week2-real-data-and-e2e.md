# Week 2: Real Data Integration, Model Evaluation & E2E Polish Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans (or `/swarm`) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close all V1 gaps so every term in the Saaty AHP risk equation uses real trained ONNX inference, real Bengaluru DEM/OSM terrain metrics, live Open-Meteo rainfall, and verified end-to-end browser workflows ready for viva/demo.

**Architecture:** Builds directly on Week 1 (`feat/v1-implementation`, currently at `94aa1a6` + trained `.onnx` weights in `models/weights/`). Keeps the `React + FastAPI + SpatiaLite` stack (Track A), replacing hand-seeded `BENGALURU_SEGMENTS` with real 30m DEM + OSM ingestion, upgrading `cbam_onnx` Grad-CAM attribution, adding on-demand weather risk refresh for un-reported road segments, and verifying everything end-to-end in a live browser.

**Tech Stack:** Python 3.14 (`C:\Python314\python.exe`), FastAPI, ONNX Runtime (`1.28.0`), NumPy, Pillow, SQLite/SpatiaLite R-Tree, React 18, Vite, Leaflet.js, Vitest, Playwright/Browser QA.

**Spec:** [spec/SPEC-v1.md](../../../spec/SPEC-v1.md) (V1 baseline; V2 real-data & evaluation deltas tracked in `tasks/todo.md`)

## Dependency Graph
```text
Task 7 (Gitignore, ML commit, ONNX test, merge V1 -> main)
    ├──> Task 8 (Real Bengaluru 30m DEM + OSM ingestion into road_segments/terrain_metrics)
    │        └──> Task 10 (On-demand live weather risk refresh + UI telemetry badge)
    └──> Task 9 (True CBAM spatial CAM export + Confusion Matrix / F1 eval script)
                 └──> Task 11 (Full-stack Live Browser E2E QA)
                          └──> Task 12 (Root README + Viva Demo Runbook)
```

## Global Constraints
- Never commit `.onnx`, `.keras`, `.h5`, `.pt`, `model_metadata.json`, raw datasets, or `.db` files to Git.
- Keep `C:\Python314\python.exe` compatibility (`onnxruntime` inference locally; heavy TF training/re-export in Google Colab).
- Preserve all 5 AHP weights (`0.40 S_vis + 0.25 P_rain + 0.15 TWI + 0.10 (1-Slope) + 0.10 H_hist`) and tier bounds (`0.35`, `0.65`).
- All existing backend (`unittest`) and frontend (`vitest`, `vite build`) suites must remain green at every checkpoint.

## Review Focus
1. **Large ONNX weights accidentally staged/committed:** `.gitignore` must ignore `models/weights/*` (except optional `.gitkeep`) before any `git add` (Task 7).
2. **Real Bengaluru DEM CRS / nodata pixels:** SRTM/Copernicus DEM tiles may carry `-32768` / `NaN` nodata values or geographic degrees vs metric `cell_size_m`; `ingest_bengaluru_gis.py` must sanitize nodata and project cell size accurately before computing Slope/TWI (Task 8).
3. **Single-output vs dual-output `.onnx` backward compatibility:** Upgrading `pipeline.py` to render true CAM attention from a dual-output `.onnx` must still work seamlessly with existing single-output `stage2_cbam_resnet50.onnx` (Task 9).
4. **Open-Meteo rate limiting during batch weather refresh:** Refreshing weather across hundreds of Bengaluru OSM segments must batch/cluster by grid cell or ward centroid instead of firing 1,000 HTTP calls (Task 10).
5. **Live browser upload & CORS/static serving:** Browser E2E must verify `/uploads/*` and `/gradcam/*` images load with `naturalWidth > 0` in the rendered `GradCamModal` (Task 11).

---

### Task 7: Stabilize V1, Protect `.gitignore`, Verify Real ONNX & Merge to `main`

**Files:**
- Modify: `.gitignore`
- Verify & Commit: `backend/app/ml/cbam_resnet50.py`, `backend/app/ml/pipeline.py`, `backend/app/ml/relevance_filter.py`, `backend/tests/test_dl_severity.py`, `models/README.md`, `notebooks/train_cbam_resnet50_colab.ipynb`
- Modify: `backend/tests/test_dl_severity.py` (add real `models/weights/*.onnx` smoke test skipped only if weights absent)

- [ ] **Step 1: Add failing test for real ONNX weights when present on disk** (`test_real_onnx_weights_end_to_end_when_present` asserting `model_mode == "cbam_onnx"` on a synthetic street image and `is_valid is False` on blank/invalid frame).
- [ ] **Step 2: Update `.gitignore`** to ignore `models/weights/*.onnx` and `models/weights/model_metadata.json` (or `models/weights/*` + `!.gitkeep`) and verify `git status -s` no longer lists `models/weights/` as untracked.
- [ ] **Step 3: Run backend + frontend suites** (`.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v` and `cd frontend; npm test -- --run; npm run build`).
- [ ] **Step 4: Commit ML/Colab updates on `feat/v1-implementation` and merge to `main` (with user approval).**

---

### Task 8: Real Bengaluru 30m DEM & OSM Road Network Ingestion

**Files:**
- Create: `backend/scripts/ingest_bengaluru_gis.py`
- Create: `backend/tests/test_ingest_bengaluru_gis.py`
- Create: `data/bengaluru_osm_sample.geojson` (or lightweight Bengaluru ward/corridor GeoJSON + DEM grid fixture/loader)

- [ ] **Step 1: Write failing test** verifying nodata sanitization, `dem_processor.compute_terrain_indices` + `osm_snapper.snap_raster_to_segments` ingestion into SQLite `road_segments` & `terrain_metrics`, and idempotent upsert.
- [ ] **Step 2: Implement `ingest_bengaluru_gis.py`** supporting GeoTIFF / ASCII / NumPy DEM + OSM GeoJSON LineStrings for Bengaluru Urban (ward/corridor bounding box `12.83..13.14°N, 77.46..77.78°E`), with automatic fallback/CLI fetch instructions for 30m SRTM & Overpass OSM extracts.
- [ ] **Step 3: Populate local DB with real Bengaluru OSM segments + DEM-derived `TWI`/`Slope` and verify `test_ingest_bengaluru_gis.py` passes.**

---

## Checkpoint 1 (After Tasks 7–8)
- [ ] `git status` clean (`.onnx` weights ignored, `main` synced)
- [ ] Real `cbam_onnx` inference verified on local Python 3.14
- [ ] `road_segments` & `terrain_metrics` populated from real Bengaluru OSM + DEM pipeline

---

### Task 9: True ONNX Spatial CAM Attribution & Model Evaluation Report

**Files:**
- Modify: `notebooks/train_cbam_resnet50_colab.ipynb` (optional Cell 7 dual-output export: `[severity_probs, cbam_spatial_map]`)
- Modify: `backend/app/ml/pipeline.py` (use real `cbam_spatial_map` CAM if 2nd ONNX output exists, else fallback to `compute_spatial_saliency`)
- Create: `backend/scripts/evaluate_onnx_models.py`
- Create: `backend/tests/test_evaluate_onnx.py`

- [ ] **Step 1: Write failing test** for dual-output ONNX CAM extraction + backward-compatibility with single-output ONNX, plus evaluation metrics helper (confusion matrix, accuracy, macro-F1).
- [ ] **Step 2: Implement dual-output CAM support in `pipeline.py` and `evaluate_onnx_models.py`.**
- [ ] **Step 3: Run `evaluate_onnx_models.py` on a held-out split from `waterlogging_dataset` and save report metrics for BIT viva/documentation.**

---

### Task 10: Live Weather Risk Refresh & Dashboard Telemetry Polish

**Files:**
- Modify: `backend/app/api/routes.py` (`POST /api/risk/refresh-weather` updating segment risk from grid-clustered Open-Meteo rainfall + `terrain_metrics` + `H_hist`, plus `/api/health` returning `model_mode` status)
- Modify: `backend/tests/test_api.py`
- Modify: `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/MunicipalPanel.jsx` (surface active `model_mode` badge, rainfall summary, and "Refresh Live Weather Risk" control)
- Modify: `frontend/src/tests/Dashboard.test.jsx`

- [ ] **Step 1: Write failing backend + frontend tests** for grid-clustered weather refresh (verifying 1 Open-Meteo call per spatial cell, updating `road_segments.latest_risk_score`) and UI status badge.
- [ ] **Step 2: Implement weather refresh endpoint and UI control.**
- [ ] **Step 3: Verify backend `unittest` + frontend `vitest` + `vite build` pass.**

---

## Checkpoint 2 (After Tasks 9–10)
- [ ] All 5 AHP inputs (`S_vis`, `P_rain`, `TWI`, `Slope`, `H_hist`) verified real-time/real-DEM end-to-end
- [ ] Model accuracy & confusion matrix documented from held-out validation split

---

### Task 11: Full-Stack Live Browser E2E Verification

**Files:**
- Create or run: E2E verification script / browser subagent checklist (no new test framework bloat if browser QA covers live server)

- [ ] **Step 1:** Seed/ingest Bengaluru data and start FastAPI (`uvicorn`) + Vite (`npm run dev`) with `BypassSandbox: true`.
- [ ] **Step 2:** Verify in live browser (desktop + mobile viewport):
  - Map loads Bengaluru segments & markers (`GET /api/map/geojson`).
  - Upload invalid/non-street photo → clear `422` error message in `ReportModal`.
  - Upload valid flooded street photo → `201` with `model_mode="cbam_onnx"`, new marker appears, `GradCamModal` loads both images (`naturalWidth > 0`).
  - `CommuterAdvisory` updates 500m warning banner; `MunicipalPanel` CSV export downloads valid CSV.

---

### Task 12: Documentation & Viva Demo Package

**Files:**
- Create: `README.md` (project overview, architecture diagram summary, AHP formula & consistency proof, local setup, Colab retraining steps, API reference, team credits for Group `24MP40`)

- [ ] **Step 1:** Write concise, accurate `README.md` verified against actual commands & file paths.
- [ ] **Step 2:** Run final full-branch verification (`unittest discover`, `npm test -- --run`, `npm run build`, `git status -s`).
