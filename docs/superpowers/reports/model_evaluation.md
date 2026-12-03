# ONNX Model Evaluation Report

- **Evaluated (UTC):** 2026-12-03 19:06:33 UTC
- **Dataset Root:** `C:\Users\SHUBHAM S PATIL\OneDrive\Desktop\waterlogging_dataset`
- **Weights Dir:** `models\weights`
- **Validation Split:** `split_grouped_stratified` (`seed=42`, `val_fraction=0.2`, STURM vehicle-ID grouped to prevent leakage)
- **Input Tensor Contract:** shape `(224, 224, 3)`, dtype `float32`, range `[0.0, 1.0]` RGB

## Dataset Split Summary

| Split | Stage-1 Samples | Stage-2 Samples |
|---|---:|---:|
| Total | 6288 | 4288 |
| Train (80%) | 5031 | 3430 |
| Validation (20% held-out) | 1257 | 858 |

## Stage-1 Relevance Filter (`stage1_relevance.onnx`)

| Metric | Value |
|---|---:|
| Validation Samples | 1257 (Valid: 857, NonStreet: 400) |
| Accuracy | 0.9761 (97.61%) |
| Precision (`Valid_Street`) | 0.9964 |
| Recall (`Valid_Street`) | 0.9685 |
| F1 Score (`Valid_Street`) | 0.9822 |
| Confusion Counts (TP / FP / TN / FN) | 830 / 3 / 397 / 27 |
| Runtime (CPU ONNX) | 17.488s (13.91 ms/img) |

## Stage-2 Severity Classifier (`stage2_cbam_resnet50.onnx`)

| Metric | Value |
|---|---:|
| Validation Samples | 858 |
| Overall Accuracy | 0.7739 (77.39%) |
| Macro-F1 | 0.7541 |
| Macro-Precision | 0.7514 |
| Macro-Recall | 0.7621 |
| Weighted-F1 | 0.7774 |
| Runtime (CPU ONNX) | 33.539s (39.09 ms/img) |

### Per-Class Metrics (`L0`–`L3`)

| Class | Precision | Recall | F1 | Support | Mean $S_{\text{vis}}$ |
|---|---:|---:|---:|---:|---:|
| L0 | 0.8930 | 0.8464 | 0.8690 | 345 | 0.1159 |
| L1 | 0.5227 | 0.6525 | 0.5804 | 141 | 0.3649 |
| L2 | 0.7437 | 0.6637 | 0.7014 | 223 | 0.5871 |
| L3 | 0.8462 | 0.8859 | 0.8656 | 149 | 0.9023 |

### 4x4 Confusion Matrix (Rows = True, Columns = Predicted)

| True \ Pred | L0 | L1 | L2 | L3 |
|---|---:|---:|---:|---:|
| **L0** | 292 | 45 | 8 | 0 |
| **L1** | 19 | 92 | 30 | 0 |
| **L2** | 12 | 39 | 148 | 24 |
| **L3** | 4 | 0 | 13 | 132 |
