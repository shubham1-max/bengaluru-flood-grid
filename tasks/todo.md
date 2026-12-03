# Week 2 Task List — Crowdsourced Waterlogging & GIS Risk Mapping

- [x] **Task 7 (Day 8):** Fix `.gitignore` (`*.onnx`, `model_metadata.json`), verify & commit 6 ML/Colab edits, add real ONNX smoke test
  - Verify: `.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v` & `npm test -- --run`
- [x] **Task 8 (Days 9–10):** Ingest real Bengaluru DEM + OSM road network into `road_segments` & `terrain_metrics` (`backend/scripts/ingest_bengaluru_gis.py`)
  - Verify: `.\.venv\Scripts\python.exe -m unittest backend\tests\test_ingest_bengaluru_gis.py -v` (9/9 passed)
- [x] **Checkpoint 1:** Real ONNX inference + real Bengaluru DEM/OSM DB verified before model eval
- [x] **Task 9 (Day 11):** Add dual-output ONNX CAM support (`pipeline.py`) + held-out evaluation script (`evaluate_onnx_models.py`: confusion matrix, accuracy, F1)
  - Verify: `.\.venv\Scripts\python.exe -m unittest backend\tests\test_evaluate_onnx.py -v` (3/3 passed) & `docs/superpowers/reports/model_evaluation.md`
- [x] **Task 10 (Day 12):** Add grid-clustered `POST /api/risk/refresh-weather` + live weather/`model_mode` telemetry badge in UI
  - Verify: `unittest` + `vitest` (6/6 passed) + `vite build`
- [x] **Checkpoint 2:** All 5 AHP equation inputs verified real-time/real-DEM + model metrics captured
- [ ] **Task 11 (Day 13):** Live full-stack E2E QA (upload -> 422/201 -> `cbam_onnx` -> Grad-CAM -> 500m advisory -> BBMP CSV + weather refresh)
- [x] **Task 12 (Day 14):** Write root `README.md` & viva demo runbook; final clean-tree test verification
