# Colab V2 Split-Leakage Fix, Zip Manifest Guard & Stage-1 Calibration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended), superpowers:executing-plans, or `/swarm` workers (strictly owned per file/cell) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the catastrophic regex group-collapse bug in [evaluate_onnx_models.py](file:///c:/Users/SHUBHAM%20S%20PATIL/OneDrive/Desktop/GIS_Mapping/.worktrees/v1-implementation/backend/scripts/evaluate_onnx_models.py) and [train_cbam_resnet50_colab.ipynb](file:///c:/Users/SHUBHAM%20S%20PATIL/OneDrive/Desktop/GIS_Mapping/.worktrees/v1-implementation/notebooks/train_cbam_resnet50_colab.ipynb) that dumped all `9,176` `FloodDET` (`flooddet_Flood_*`) images into `val` (`s1_train: {0: 4640, 1: 4388}`), fix the Stage-1 `MixUp`/calibration collapse (`val_fpr=0.4172`), add `/content/dataset` zip-manifest refreshing, and cache decoded `224x224` tensors.

**Architecture:** Fix four verified defects discovered by simulating `train_cbam_resnet50_colab.ipynb` directly against [D:\waterlogging_dataset_v2.zip](file:///D:/waterlogging_dataset_v2.zip): (1) tighten `_OOD_SCENE_GROUP_RE` and `_DARK_SCENE_GROUP_RE` in both `evaluate_onnx_models.py` and Colab Cell 3 (`83001aab`) so dataset-wide row indices (`flooddet_Flood_10001`, `indoor_mit_00000`, `screenshot_web_00000`, `nature_places_000008`, `nature_scene_00000`, `bucket_places_000010`, `cutout_food_00000`) split stratified `80/20` across train and val while multi-crop/frame stems (`*_crop1`, `*_frame2`, `*03_01`) remain grouped; (2) track extracted zip manifest (`name:size`) in Cell 2 (`05272cc5`) and auto-disable redundant Cell `2b_stream_ood` streaming when `v2` is unpacked; (3) cache decoded `224x224` tensors prior to augmentation and remove Stage-1 `MixUp` (`STAGE1_MIXUP_ALPHA = 0.0`) / `random_cutout`, add inverse-frequency Stage-1 `class_weight`, monitor `val_loss`, and verify frozen-BN inference mode in Keras 3; (4) verify parity across `evaluate_onnx_models.py`, `relevance_filter.py`, and the full backend test suite.

**Tech Stack:** Google Colab TensorFlow / Keras 3, `tf.data`, `tf2onnx` (`opset=15`), `onnxruntime`, Python `unittest` (`.\.venv\Scripts\python.exe`).

**Spec:** Cross-check findings from `D:\waterlogging_dataset_v2.zip` (`20,523` entries) and Colab training log (`Stage-1 train: {0: 4640, 1: 4388}`, `val_pr_auc: 0.9914`, `val_fpr: 0.4172`) extending [2026-12-09-colab-streaming-dataset-plan.md](file:///C:/Users/SHUBHAM%20S%20PATIL/.gemini/antigravity/brain/14c206b4-fbde-45a2-8442-7de272dc1a1e/2026-12-09-colab-streaming-dataset-plan.md).

## Global Constraints

- **`D:\waterlogging_dataset_v2.zip` schema (verified intact):** Flat zip root (`['DATASET_SUMMARY.txt', 'Invalid', 'L0_Dry', 'L1_Low', 'L2_Mod', 'L3_Severe']`), `20,522` images (`Invalid/NonStreet: 5,800`, `L0_Dry: 3,502`, `L1_Low: 3,528`, `L2_Mod: 4,792`, `L3_Severe: 2,900`). Do not modify or re-zip `D:\waterlogging_dataset_v2.zip`.
- **Expected `80/20` split counts on `D:\waterlogging_dataset_v2` once regex is fixed:** Stage-1 train `~{0: ~4640, 1: ~11777}`, val `~{0: ~1160, 1: ~2945}`; every `Stage-2` class (`L0_Dry..L3_Severe`) splits `~80%` train / `~20%` val cleanly.
- **Serving contract:** `stage1_relevance.onnx` outputs `[0, 1]` probability from `valid_street_prob`, paired with `stage1_temperature`, `stage1_threshold`, and `stage1_preprocess: "resize_with_pad_0_255"` in `model_metadata.json`; `stage2_cbam_resnet50.onnx` uses `[0.0, 1.0]` RGB input and `gradcam_layer: "cbam_spatial_mul"`.
- **Test runner:** Inside `c:\Users\SHUBHAM S PATIL\OneDrive\Desktop\GIS_Mapping\.worktrees\v1-implementation` using `.\.venv\Scripts\python.exe -m unittest ... -v`.

## Review Focus

1. **Catastrophic regex group collapse on dataset row indices (`_OOD_SCENE_GROUP_RE`, `_DARK_SCENE_GROUP_RE`):** `(?:_(?:crop|frame|aug|patch|tile)?\d+)$` collapsed `9,176` `flooddet_Flood_*`, `800` `indoor_mit_*`, `600` `screenshot_web_*`, `500` `bucket_places_*`, `400` `nature_places_*`, `400` `nature_scene_*`, and `350` `cutout_food_*` into 7 giant groups, isolating entire classes/buckets in `val` or `train` exclusively while keeping `coco*_crop*` / `cam03_01` working.
2. **Stale `/content/dataset` skip trap:** Cell 2 (`05272cc5`) must compare a `.extracted_source` signature (`name:size`) and re-extract cleanly whenever `drive_zip` changes.
3. **Stage-1 calibration collapse & `1 : 2.54` imbalance:** Disabling Stage-1 `MixUp` and `random_cutout`, balancing `class_weight`, locking frozen-BN `training=False`, and monitoring `val_loss` eliminates the `accuracy=0.50` / `T=5.0` / `val_fpr=0.4172` failure mode.
4. **Epoch speed (`~4.5 min/epoch`) on 20k images:** Caching `decode_and_resize` output per dataset/split avoids decoding and resizing raw JPEGs every epoch.
5. **Notebook-to-backend evaluator parity:** `_sample_group_key` in Colab Cell 3 (`83001aab`) and `backend/scripts/evaluate_onnx_models.py` must stay character-for-character consistent so Colab val metrics and local `evaluate_onnx_models.py` evaluate the exact same split.

---

### Task 1: Fix `_OOD_SCENE_GROUP_RE` & `_DARK_SCENE_GROUP_RE` Group-Key Collapse (Backend + Tests + Cell 3)

**Files:**
- Modify: `c:\Users\SHUBHAM S PATIL\OneDrive\Desktop\GIS_Mapping\.worktrees\v1-implementation\backend\scripts\evaluate_onnx_models.py:29-58`
- Modify: `c:\Users\SHUBHAM S PATIL\OneDrive\Desktop\GIS_Mapping\.worktrees\v1-implementation\backend\tests\test_evaluate_onnx.py:248-274`
- Modify: `c:\Users\SHUBHAM S PATIL\OneDrive\Desktop\GIS_Mapping\.worktrees\v1-implementation\notebooks\train_cbam_resnet50_colab.ipynb` (Cell 3 `83001aab`)

**Interfaces:**
- Produces: `_sample_group_key(path: Path) -> str` returning shared group keys for `*_cropN`, `*_frameN`, `*_augN`, `*_patchN`, `*_tileN`, and digit-suffixed camera/scene IDs like `bucket_cam03_01`, while keeping `flooddet_Flood_10001`, `indoor_mit_00000`, `screenshot_web_00000`, `nature_places_000008`, `nature_scene_00000`, `bucket_places_000010`, `cutout_food_00000`, and `dark_L0_Dry_zod00000` distinct per image.

- [ ] **Step 1: Add failing regression tests in `backend/tests/test_evaluate_onnx.py`**
  Assert distinct `_sample_group_key` values for `flooddet_Flood_10001.jpg` vs `flooddet_Flood_10002.jpg`, `indoor_mit_00000.jpg` vs `indoor_mit_00001.jpg`, `screenshot_web_00000.jpg` vs `screenshot_web_00001.jpg`, `nature_places_000008.jpg` vs `nature_places_000012.jpg`, `bucket_places_000010.jpg` vs `bucket_places_000015.jpg`, `cutout_food_00000.jpg` vs `cutout_food_00001.jpg`, while preserving equality for `bucket_coco00037_crop0.jpg` == `bucket_coco00037_crop1.jpg` and all existing `cam03_01` / `crop` / `frame` assertions.
- [ ] **Step 2: Run tests to verify failure**
  Run: `.\.venv\Scripts\python.exe -m unittest backend.tests.test_evaluate_onnx -v`
  Expected: FAIL (`AssertionError: 'dark:Flood' == 'dark:Flood'`, `'indoor:mit' == 'indoor:mit'`).
- [ ] **Step 3: Update `_OOD_SCENE_GROUP_RE` and `_DARK_SCENE_GROUP_RE` identically in `evaluate_onnx_models.py` and Cell 3 (`83001aab`)**
  Replace optional `?\d+$` with explicit multi-crop/frame suffix OR scene-ID-with-digit (`.*\d`) + 1–2 digit index:
  - `_OOD_SCENE_GROUP_RE = re.compile(r"^(indoor|nature|cutout|object|bucket|screenshot)_(.+?)(?:_(?:crop|frame|aug|patch|tile)\d+|(?<=\d)_\d{1,2})$", re.IGNORECASE)`
  - `_DARK_SCENE_GROUP_RE = re.compile(r"^(?:dark|rain|flooddet)_(?:L\d+_[A-Za-z]+_)?(.+?)(?:_(?:crop|frame|aug|patch|tile)\d+|(?<=\d)_\d{1,2})$", re.IGNORECASE)`
- [ ] **Step 4: Run tests and dry-run split simulation against `D:\waterlogging_dataset_v2`**
  Run (`BypassSandbox: true`):
  `.\.venv\Scripts\python.exe -m unittest backend.tests.test_evaluate_onnx -v`
  and verify `D:\waterlogging_dataset_v2` `80/20` split produces `s1_train ~{0: 4640, 1: 11777}` and `s2_train` ~80% in every class (`L0_Dry..L3_Severe`, max group size <= 40).

---

### Task 2: Manifest-Guarded V2 Extraction & Conditional Streaming (`05272cc5`, `2b_stream_ood`)

**Files:**
- Modify: `c:\Users\SHUBHAM S PATIL\OneDrive\Desktop\GIS_Mapping\.worktrees\v1-implementation\notebooks\train_cbam_resnet50_colab.ipynb` (Cells `05272cc5`, `2b_stream_ood`)

**Interfaces:**
- Produces: `DATASET_ROOT: Path` verified freshly unpacked from `drive_zip`, `PREBUNDLED_V2_DETECTED: bool`.

- [ ] **Step 1: Add `.extracted_source` manifest check in Cell 2 (`05272cc5`)**
  Store `f"{drive_zip.name}:{drive_zip.stat().st_size}"` in `LOCAL_DATASET_DIR / ".extracted_source"`; wipe & re-extract `/content/dataset` whenever `drive_zip` changes or folders are missing; detect `v2` via `DATASET_SUMMARY.txt` (`(v2)`) or filename `waterlogging_dataset_v2.zip` and set `PREBUNDLED_V2_DETECTED`.
- [ ] **Step 2: Guard Cell `2b_stream_ood`**
  Default `ENABLE_STREAMING_OOD_AND_FLOODDET = None` (`auto`: runs only when `not PREBUNDLED_V2_DETECTED`; skips cleanly when `waterlogging_dataset_v2.zip` is loaded).
- [ ] **Step 3: Verify notebook JSON & Cell 2 extraction guard logic in Python**
  Expected: Valid JSON + `ast.parse` passes; mocked switch from `waterlogging_dataset.zip` to `waterlogging_dataset_v2.zip` refreshes target dir cleanly.

---

### Task 3: Cache `224x224` Tensors, Fix Stage-1 Calibration & Verify Stage-2 (`83001aab`, `1bad2df9`, `ee29d022`)

**Files:**
- Modify: `c:\Users\SHUBHAM S PATIL\OneDrive\Desktop\GIS_Mapping\.worktrees\v1-implementation\notebooks\train_cbam_resnet50_colab.ipynb` (Cells `83001aab`, `1bad2df9`, and `ee29d022` if frozen-BN requires update)

**Interfaces:**
- Consumes: `DATASET_ROOT`, `STAGE1_TARGET_RECALL = 0.95`
- Produces: `ds_s1_train`, `ds_s1_val`, `ds_s2_train`, `ds_s2_val`, calibrated `stage1_model`, `stage1_temperature`, `stage1_threshold`, `stage2_model`, ONNX + metadata exports.

- [ ] **Step 1: Add pre-augmentation `.cache()` and disable Stage-1 `MixUp` / `Cutout` in Cell 3 (`83001aab`)**
  - Cache `decode_and_resize` output (`ds.cache()` or file-backed `/content/tfdata_cache/<tag>` cleared when `.extracted_source` changes) **before** `.shuffle()` / stochastic augmentation so epochs decode JPEGs once.
  - Set `STAGE1_MIXUP_ALPHA = 0.0`, `STAGE1_LABEL_SMOOTHING = 0.02`, pass `apply_mixup=False` and `apply_cutout=False` for `ds_s1_train`, and restrict `street_augmentation` on Stage-1 to light `RandomFlip("horizontal")` + small `RandomZoom(0.05)` without black-border artifacts.
- [ ] **Step 2: Fix Stage-1 class weighting, frozen BN & `val_loss` monitoring in Cell 4 (`1bad2df9`)**
  - Compute inverse-frequency `s1_class_weight` from `s1_counts`.
  - Pass `training=False` to frozen `MobileNetV2` during Phase A (and verify BN stays in inference mode in Phase B without submodel `training=True` mismatch; same check on Stage-2 `ResNet50` in Cell `ee29d022`).
  - Monitor `val_loss` (`mode="min"`) for `EarlyStopping` and `ModelCheckpoint`, widen temperature search grid to `np.linspace(0.25, 10.0, 976)`, and print calibrated `val_accuracy`, `val_pr_auc`, `val_recall`, `val_ood_rejection`, and `val_fpr`.
- [ ] **Step 3: Run full notebook AST, parity & backend test suite**
  Run (`BypassSandbox: true`):
  `.\.venv\Scripts\python.exe -c "import ast, json; nb=json.load(open('notebooks/train_cbam_resnet50_colab.ipynb', encoding='utf-8')); [ast.parse(''.join(c['source'])) for c in nb['cells'] if c['cell_type']=='code']; print('AST_OK', [c.get('id') for c in nb['cells']])"`
  `.\.venv\Scripts\python.exe -m unittest backend.tests.test_spatial_db backend.tests.test_gis_hydrology backend.tests.test_ahp_risk backend.tests.test_dl_severity backend.tests.test_prepare_dataset backend.tests.test_evaluate_onnx backend.tests.test_fetch_datasets backend.tests.test_api -v`
  Expected: `42+` tests run, `0` failed (`1` skipped only if TensorFlow absent locally).
- [ ] **Step 4: Re-upload updated notebook to Colab Drive, train on GPU & run local ONNX eval**
  Confirm `Stage-1 train class counts` prints `~{0: ~4640, 1: ~11777}`, `val_fpr <= 0.05` at `recall >= 0.95`, export weights to `models/weights/`, and verify with `.\.venv\Scripts\python.exe -m backend.scripts.evaluate_onnx_models --dataset-root "D:\waterlogging_dataset_v2"`.
