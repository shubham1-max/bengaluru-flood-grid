# Waterlogging Severity Models & Colab Weight Placement

This directory stores trained model weights exported from Google Colab for the two-stage deep learning pipeline (`dl-severity` in `spec/SPEC-v1.md`).

> **Rule:** Never commit trained model binaries (`.keras`, `.h5`, `.pt`, `.onnx`) or raw datasets to Git. Place downloaded weights locally under `models/weights/` only.

---

## 1. Exact Folder Layout

```text
models/
├── README.md                          # This guide (tracked in Git)
└── weights/                           # Local trained artifacts (do NOT commit)
    ├── stage1_relevance.keras         # Stage-1 TensorFlow/Keras binary filter
    ├── stage1_relevance.onnx          # Stage-1 ONNX model for Python 3.14 onnxruntime
    ├── stage2_cbam_resnet50.keras     # Stage-2 CBAM-ResNet50 Keras model
    ├── stage2_cbam_resnet50.onnx      # Stage-2 ONNX model for Python 3.14 onnxruntime
    └── model_metadata.json            # Exported class order, S_vis weights & input spec
```

- **Local Python 3.14 (`onnxruntime`):** Uses `stage1_relevance.onnx` and `stage2_cbam_resnet50.onnx` (exported with ONNX opset 15).
- **Python 3.11 / 3.12 with TensorFlow (`backend/requirements-ml.txt`):** Can load `stage1_relevance.keras` and `stage2_cbam_resnet50.keras` directly (registering `ChannelMeanMaxPool` and `weighted_focal_loss`).
- **Fresh dev/CI clone (no weights on disk):** `backend/app/ml/pipeline.py` runs in deterministic `heuristic_fallback` mode and still produces Grad-CAM overlays so all API and frontend flows stay testable.

---

## 2. Class Mapping (`L0`–`L3` → $S_{\text{vis}}$)

### Stage 1: Binary Relevance Filter (`stage1_relevance`)
| Output / Probability | Folder Name | Meaning | Pipeline Action |
|---|---|---|---|
| `P(valid_street) < 0.5` (`0`) | `Invalid/NonStreet` | Selfies, indoor photos, memes, non-street frames | Reject before Stage 2 (`HTTP 422`) |
| `P(valid_street) >= 0.5` (`1`) | `L0_Dry`, `L1_Low`, `L2_Mod`, `L3_Severe` | Outdoor street scene | Proceed to Stage 2 |

### Stage 2: CBAM-ResNet50 Severity Classifier (`stage2_cbam_resnet50`)
| Class Index | Dataset Folder | Severity Code | Description | $S_{\text{vis}}$ Anchor |
|---|---|---|---|---|
| `0` | `L0_Dry` | `L0` | Dry road surface | `0.00` |
| `1` | `L1_Low` | `L1` | Low waterlogging (`< 15 cm`) | `0.33` |
| `2` | `L2_Mod` | `L2` | Moderate waterlogging (`15–30 cm`) | `0.67` |
| `3` | `L3_Severe` | `L3` | Severe waterlogging (`> 30 cm`) | `1.00` |

Given Stage-2 softmax probabilities $[P_0, P_1, P_2, P_3]$, the continuous visual severity score $S_{\text{vis}} \in [0.0, 1.0]$ fed into Saaty AHP risk fusion is:

$$S_{\text{vis}} = 0.00 \cdot P_0 + 0.33 \cdot P_1 + 0.67 \cdot P_2 + 1.00 \cdot P_3$$

### Input Tensor Contract (Both `.keras` and `.onnx`)
- **Shape:** `(batch, 224, 224, 3)` (NHWC, RGB channel order)
- **Dtype & Range:** `float32` scaled to `[0.0, 1.0]` (`pixel_uint8 / 255.0`). Backbone-specific preprocessing (`[-1, 1]` for Stage-1 MobileNetV2; Caffe `[0, 255]` RGB→BGR + `[-103.939, -116.779, -123.68]` mean subtraction via `resnet50_caffe_preprocess` for Stage-2 ResNet50) is embedded inside each exported model graph.

---

## 3. Step-by-Step Google Colab Training & Weight Placement

1. **Prepare Dataset in Google Drive**
   Upload your labeled street images into `MyDrive/GIS_Mapping/dataset/` using the exact 5-class taxonomy:
   ```text
   MyDrive/GIS_Mapping/dataset/
   ├── Invalid/
   │   └── NonStreet/
   ├── L0_Dry/
   ├── L1_Low/
   ├── L2_Mod/
   └── L3_Severe/
   ```
   *(If `dataset/` is not yet populated, Cell 2 can generate a small synthetic smoke-test dataset when `GENERATE_SYNTHETIC_SMOKE_DATA = True` to verify the notebook end-to-end.)*

2. **Open Notebook on Colab T4 GPU**
   - Upload or open `notebooks/train_cbam_resnet50_colab.ipynb` in [Google Colab](https://colab.research.google.com/).
   - Select **Runtime → Change runtime type → Hardware accelerator: T4 GPU**.

3. **Run All Cells in Order**
   - **Cell 1:** Confirms T4 GPU availability and installs `tf2onnx`, `onnx`, `onnxruntime`, and `opencv-python-headless`.
   - **Cells 2–3:** Mounts Google Drive, scans the 5-folder taxonomy, builds stratified train/validation `tf.data.Dataset` pipelines with augmentation.
   - **Cell 4:** Trains the Stage-1 binary relevance filter and saves `stage1_relevance.keras`.
   - **Cell 5:** Builds and fine-tunes Stage-2 **CBAM-ResNet50** (Channel Attention + Spatial Attention + Weighted Focal Loss) and saves `stage2_cbam_resnet50.keras`.
   - **Cell 6:** Runs the **Grad-CAM** sanity visualization on `cbam_spatial_mul` and prints predicted classes + $S_{\text{vis}}$.
   - **Cell 7:** Exports `.keras` and `.onnx` models via `tf2onnx`, writes `model_metadata.json`, and asserts Keras vs. `onnxruntime` numerical parity (`atol=1e-4`).

4. **Download & Place Weights Locally**
   - Copy the files from Google Drive `MyDrive/GIS_Mapping/models/weights/` into your local repository folder:
     ```text
     <repo-root>/models/weights/
       stage1_relevance.keras
       stage1_relevance.onnx
       stage2_cbam_resnet50.keras
       stage2_cbam_resnet50.onnx
       model_metadata.json
     ```
   - Verify the backend picks up the trained weights cleanly on local Python 3.14 (`onnxruntime`) or Python 3.11/3.12 (`tensorflow`) by running:
     ```powershell
     .\.venv\Scripts\python.exe -m pytest backend\tests\test_dl_severity.py -v
     ```
