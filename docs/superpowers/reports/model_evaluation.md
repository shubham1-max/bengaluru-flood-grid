# ONNX Model Evaluation Report

- **Evaluated (UTC):** 2026-12-15 23:33:41 UTC
- **Dataset Root:** `D:\waterlogging_dataset_v2`
- **Weights Dir:** `models\weights`
- **Validation Split:** `split_grouped_stratified` (`seed=42`, `val_fraction=0.2`, STURM vehicle-ID & scene grouped to prevent leakage)
- **Input Tensor Contract:** shape `(224, 224, 3)`, dtype `float32`, range `[0.0, 1.0]` RGB

## Dataset Split Summary

| Split | Stage-1 Samples | Stage-2 Samples |
|---|---:|---:|
| Total | 20522 | 14722 |
| Train (80%) | 16418 | 11777 |
| Validation (20% held-out) | 4104 | 2945 |

## Stage-1 Relevance Filter (`stage1_relevance.onnx`)

| Metric | Value |
|---|---:|
| Validation Samples | 4104 (Valid: 2944, NonStreet: 1160) |
| Threshold / Temperature | 0.9500 / 0.8655 |
| Accuracy | 0.9703 (97.03%) |
| Precision (`Valid_Street`) | 0.9968 |
| Recall (`Valid_Street`) | 0.9616 |
| F1 Score (`Valid_Street`) | 0.9789 |
| PR-AUC | 0.9989 |
| FPR@95%Recall | 0.0069 (recall=0.9501, thr=0.9738) |
| Confusion Counts (TP / FP / TN / FN) | 2831 / 9 / 1151 / 113 |
| Runtime (CPU ONNX) | 61.717s (15.04 ms/img) |

### Stage-1 OOD Negative Slice FPR

| OOD Bucket | Total | False Positives | FPR |
|---|---:|---:|---:|
| indoor | 525 | 0 | 0.0000 |
| nature | 174 | 8 | 0.0460 |
| cutout | 110 | 0 | 0.0000 |
| object | 93 | 1 | 0.0108 |
| bucket | 141 | 0 | 0.0000 |
| screenshot | 117 | 0 | 0.0000 |

## Stage-2 Severity Classifier (`stage2_cbam_resnet50.onnx`)

| Metric | Value |
|---|---:|
| Validation Samples | 2945 |
| Overall Accuracy | 0.7233 (72.33%) |
| Macro-F1 | 0.7259 |
| Macro-Precision | 0.7245 |
| Macro-Recall | 0.7347 |
| Weighted-F1 | 0.7229 |
| Runtime (CPU ONNX) | 96.096s (32.63 ms/img) |

### Per-Class Metrics (`L0`–`L3`)

| Class | Precision | Recall | F1 | Support | Mean $S_{\text{vis}}$ |
|---|---:|---:|---:|---:|---:|
| L0 | 0.8233 | 0.7963 | 0.8096 | 702 | 0.1664 |
| L1 | 0.6971 | 0.6823 | 0.6896 | 705 | 0.3683 |
| L2 | 0.7395 | 0.6430 | 0.6879 | 958 | 0.6483 |
| L3 | 0.6380 | 0.8172 | 0.7166 | 580 | 0.8241 |

### 4x4 Confusion Matrix (Rows = True, Columns = Predicted)

| True \ Pred | L0 | L1 | L2 | L3 |
|---|---:|---:|---:|---:|
| **L0** | 559 | 93 | 23 | 27 |
| **L1** | 76 | 481 | 117 | 31 |
| **L2** | 38 | 93 | 616 | 211 |
| **L3** | 6 | 23 | 77 | 474 |
