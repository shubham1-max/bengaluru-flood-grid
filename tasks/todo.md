# Week 2 Task List — Crowdsourced Waterlogging & GIS Risk Mapping

- [ ] **Task 7 (Day 8):** Fix `.gitignore` (`*.onnx`, `model_metadata.json`), verify & commit 6 ML/Colab edits, add real ONNX smoke test, merge `feat/v1-implementation` → `main`
  - Verify: `.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v` & `npm test -- --run`
- [ ] **Task 8 (Days 9–10):** Ingest real Bengaluru 30m DEM + OSM road network into `road_segments` & `terrain_metrics` (`backend/scripts/ingest_bengaluru_gis.py`)
  - Verify: `.\.venv\Scripts\python.exe -m unittest backend\tests\test_ingest_bengaluru_gis.py -v`
- [ ] **Checkpoint 1:** Real ONNX inference + real Bengaluru DEM/OSM DB verified before model eval
- [ ] **Task 9 (Day 11):** Add dual-output ONNX CAM support (`pipeline.py`) + held-out evaluation script (`evaluate_onnx_models.py`: confusion matrix, accuracy, F1)
  - Verify: `.\.venv\Scripts\python.exe -m unittest backend\tests\test_evaluate_onnx.py -v`
- [ ] **Task 10 (Day 12):** Add grid-clustered `POST /api/risk/refresh-weather` + live weather/`model_mode` telemetry badge in UI
  - Verify: `unittest` + `vitest` + `vite build`
- [ ] **Checkpoint 2:** All 5 AHP equation inputs verified real-time/real-DEM + model metrics captured
- [ ] **Task 11 (Day 13):** Live full-stack Browser E2E QA (upload -> 422/201 -> `cbam_onnx` -> Grad-CAM -> 500m advisory -> BBMP CSV, desktop + mobile)
- [ ] **Task 12 (Day 14):** Write root `README.md` & viva demo runbook; final clean-tree test verification
