"""Evaluate exported Stage-1 and Stage-2 ONNX models on the held-out validation split."""

from __future__ import annotations

import argparse
from collections import Counter
from collections.abc import Sequence
from datetime import datetime, timezone
import json
from pathlib import Path
import random
import re
import time
from typing import Any

import numpy as np
import onnxruntime as ort
from PIL import Image

from backend.app.ml.relevance_filter import preprocess_for_model

IMAGE_EXTS: frozenset[str] = frozenset({".jpg", ".jpeg", ".png", ".webp", ".bmp"})
STAGE1_CLASSES: tuple[str, ...] = ("Invalid/NonStreet", "Valid_Street")
STAGE2_CLASSES: tuple[str, ...] = ("L0_Dry", "L1_Low", "L2_Mod", "L3_Severe")
SEVERITY_CODES: tuple[str, ...] = ("L0", "L1", "L2", "L3")
DEFAULT_S_VIS_WEIGHTS: tuple[float, ...] = (0.0, 0.33, 0.67, 1.0)
DEFAULT_SEED = 42
DEFAULT_VAL_FRACTION = 0.2
_STURM_GROUP_RE = re.compile(r"^sturm_Level\d+_([^-]+-\d+)-")


def _sample_group_key(path: Path) -> str:
    """Keep crops of the same STURM vehicle (e.g. car-1001) in the same split."""
    match = _STURM_GROUP_RE.match(path.name)
    return f"sturm:{match.group(1)}" if match else path.stem


def collect_taxonomy_samples(
    dataset_root: Path,
    stage2_classes: Sequence[str] = STAGE2_CLASSES,
) -> tuple[list[tuple[str, int, str]], list[tuple[str, int, str]]]:
    """Scan the 5-class dataset directory using the exact Colab Cell 3 taxonomy order."""
    invalid_dir = next(
        (
            p
            for p in (dataset_root / "Invalid" / "NonStreet", dataset_root / "Invalid_NonStreet")
            if p.exists()
        ),
        None,
    )
    if invalid_dir is None:
        raise FileNotFoundError(f"Missing Invalid/NonStreet folder under {dataset_root}")

    stage1_samples: list[tuple[str, int, str]] = []
    stage2_samples: list[tuple[str, int, str]] = []

    invalid_files = [
        p for p in sorted(invalid_dir.rglob("*")) if p.is_file() and p.suffix.lower() in IMAGE_EXTS
    ]
    if not invalid_files:
        raise ValueError(f"Folder Invalid/NonStreet has 0 images under {dataset_root}")
    for path in invalid_files:
        stage1_samples.append((str(path), 0, path.stem))

    for class_idx, folder_name in enumerate(stage2_classes):
        class_dir = dataset_root / folder_name
        if not class_dir.exists():
            raise FileNotFoundError(f"Missing class folder: {class_dir}")
        files = [
            p for p in sorted(class_dir.rglob("*")) if p.is_file() and p.suffix.lower() in IMAGE_EXTS
        ]
        if not files:
            raise ValueError(f"Folder {folder_name} has 0 images under {dataset_root}")
        for path in files:
            gkey = _sample_group_key(path)
            stage1_samples.append((str(path), 1, gkey))
            stage2_samples.append((str(path), class_idx, gkey))

    return stage1_samples, stage2_samples


def split_stratified(
    samples: Sequence[tuple[str, int] | tuple[str, int, str]],
    val_fraction: float = DEFAULT_VAL_FRACTION,
    seed: int = DEFAULT_SEED,
) -> tuple[list[tuple[str, int]], list[tuple[str, int]]]:
    """Deterministically split samples into grouped stratified train/val splits (Colab Cell 3)."""
    rng = random.Random(seed)
    by_label_group: dict[int, dict[str, list[str]]] = {}
    for item in samples:
        if len(item) == 3:
            path, label, gkey = item
        else:
            path, label = item
            gkey = Path(path).stem
        by_label_group.setdefault(int(label), {}).setdefault(gkey, []).append(path)

    train_items: list[tuple[str, int]] = []
    val_items: list[tuple[str, int]] = []
    for label, groups_map in sorted(by_label_group.items()):
        groups = list(groups_map.values())
        rng.shuffle(groups)
        total = sum(len(g) for g in groups)
        target_val = max(1, int(total * val_fraction)) if total > 1 else 0
        val_so_far = 0
        for grp in groups:
            dest = val_items if val_so_far < target_val else train_items
            for path in grp:
                dest.append((path, label))
            if dest is val_items:
                val_so_far += len(grp)

    rng.shuffle(train_items)
    rng.shuffle(val_items)
    return train_items, val_items


split_grouped_stratified = split_stratified


def _safe_div(num: float, den: float) -> float:
    return float(num / den) if den > 0 else 0.0


def compute_binary_metrics(y_true: Sequence[int], y_pred: Sequence[int]) -> dict[str, Any]:
    """Compute binary accuracy, precision, recall, F1, and confusion counts (positive class = 1)."""
    if len(y_true) != len(y_pred):
        raise ValueError("y_true and y_pred must have equal length.")

    tp = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 1)
    fp = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 1)
    tn = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 0)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 0)

    precision = _safe_div(tp, tp + fp)
    recall = _safe_div(tp, tp + fn)
    f1 = _safe_div(2.0 * precision * recall, precision + recall)
    accuracy = _safe_div(tp + tn, len(y_true))

    return {
        "support": len(y_true),
        "positive_support": tp + fn,
        "negative_support": tn + fp,
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "accuracy": round(accuracy, 6),
        "precision": round(precision, 6),
        "recall": round(recall, 6),
        "f1": round(f1, 6),
    }


def compute_multiclass_metrics(
    y_true: Sequence[int],
    y_pred: Sequence[int],
    class_names: Sequence[str] = SEVERITY_CODES,
) -> dict[str, Any]:
    """Compute confusion matrix, overall accuracy, macro-F1, and per-class metrics."""
    if len(y_true) != len(y_pred):
        raise ValueError("y_true and y_pred must have equal length.")

    num_classes = len(class_names)
    cm = [[0 for _ in range(num_classes)] for _ in range(num_classes)]
    for t, p in zip(y_true, y_pred):
        cm[int(t)][int(p)] += 1

    per_class: list[dict[str, Any]] = []
    for idx, label in enumerate(class_names):
        tp = cm[idx][idx]
        fp = sum(cm[r][idx] for r in range(num_classes) if r != idx)
        fn = sum(cm[idx][c] for c in range(num_classes) if c != idx)
        support = sum(cm[idx])
        precision = _safe_div(tp, tp + fp)
        recall = _safe_div(tp, tp + fn)
        f1 = _safe_div(2.0 * precision * recall, precision + recall)
        per_class.append(
            {
                "index": idx,
                "label": label,
                "support": support,
                "precision": round(precision, 6),
                "recall": round(recall, 6),
                "f1": round(f1, 6),
            }
        )

    total = len(y_true)
    correct = sum(cm[i][i] for i in range(num_classes))
    accuracy = _safe_div(correct, total)
    macro_precision = _safe_div(sum(c["precision"] for c in per_class), num_classes)
    macro_recall = _safe_div(sum(c["recall"] for c in per_class), num_classes)
    macro_f1 = _safe_div(sum(c["f1"] for c in per_class), num_classes)
    weighted_f1 = _safe_div(sum(c["f1"] * c["support"] for c in per_class), total)

    return {
        "support": total,
        "accuracy": round(accuracy, 6),
        "macro_precision": round(macro_precision, 6),
        "macro_recall": round(macro_recall, 6),
        "macro_f1": round(macro_f1, 6),
        "weighted_f1": round(weighted_f1, 6),
        "per_class": per_class,
        "confusion_matrix": cm,
    }


def _load_metadata(weights_dir: Path) -> dict[str, Any]:
    meta_path = weights_dir / "model_metadata.json"
    if not meta_path.exists():
        return {
            "stage1_classes": list(STAGE1_CLASSES),
            "stage2_classes": list(STAGE2_CLASSES),
            "severity_codes": list(SEVERITY_CODES),
            "s_vis_weights": list(DEFAULT_S_VIS_WEIGHTS),
            "input_shape": [224, 224, 3],
            "input_dtype": "float32",
            "input_range": [0.0, 1.0],
        }
    return json.loads(meta_path.read_text(encoding="utf-8"))


def _load_image_tensor(path: str, input_size: tuple[int, int]) -> np.ndarray:
    with Image.open(path) as img:
        rgb_arr = np.asarray(img.convert("RGB"), dtype=np.uint8)
    return preprocess_for_model(rgb_arr, size=input_size)[0]


def _run_batched_inference(
    session: ort.InferenceSession,
    paths: Sequence[str],
    input_size: tuple[int, int],
    batch_size: int,
) -> tuple[np.ndarray, float]:
    input_name = session.get_inputs()[0].name
    chunks: list[np.ndarray] = []
    start = time.perf_counter()

    for offset in range(0, len(paths), max(1, batch_size)):
        batch_paths = paths[offset : offset + max(1, batch_size)]
        batch = np.stack([_load_image_tensor(p, input_size) for p in batch_paths], axis=0).astype(
            np.float32
        )
        outputs = session.run(None, {input_name: batch})
        chunks.append(np.asarray(outputs[0], dtype=np.float32))

    elapsed = time.perf_counter() - start
    if not chunks:
        return np.empty((0, 0), dtype=np.float32), elapsed
    return np.concatenate(chunks, axis=0), elapsed


def evaluate_models(
    dataset_root: Path,
    weights_dir: Path,
    val_fraction: float = DEFAULT_VAL_FRACTION,
    seed: int = DEFAULT_SEED,
    batch_size: int = 32,
) -> dict[str, Any]:
    """Run held-out ONNX evaluation for Stage-1 relevance and Stage-2 severity models."""
    metadata = _load_metadata(weights_dir)
    input_shape = metadata.get("input_shape", [224, 224, 3])
    input_size = (int(input_shape[1]), int(input_shape[0]))
    stage2_classes = tuple(metadata.get("stage2_classes", STAGE2_CLASSES))
    severity_codes = tuple(metadata.get("severity_codes", SEVERITY_CODES))
    s_vis_weights = np.asarray(metadata.get("s_vis_weights", DEFAULT_S_VIS_WEIGHTS), dtype=np.float32)

    s1_onnx = weights_dir / "stage1_relevance.onnx"
    s2_onnx = weights_dir / "stage2_cbam_resnet50.onnx"
    if not s1_onnx.exists() or not s2_onnx.exists():
        raise FileNotFoundError(f"Expected stage1_relevance.onnx and stage2_cbam_resnet50.onnx in {weights_dir}")

    s1_all, s2_all = collect_taxonomy_samples(dataset_root, stage2_classes=stage2_classes)
    s1_train, s1_val = split_stratified(s1_all, val_fraction=val_fraction, seed=seed)
    s2_train, s2_val = split_stratified(s2_all, val_fraction=val_fraction, seed=seed)

    s1_session = ort.InferenceSession(str(s1_onnx), providers=["CPUExecutionProvider"])
    s2_session = ort.InferenceSession(str(s2_onnx), providers=["CPUExecutionProvider"])

    s1_paths = [p for p, _ in s1_val]
    s1_true = [y for _, y in s1_val]
    s1_raw, s1_elapsed = _run_batched_inference(s1_session, s1_paths, input_size, batch_size)
    s1_probs = s1_raw[:, 1] if s1_raw.ndim == 2 and s1_raw.shape[1] == 2 else s1_raw.reshape(-1)
    s1_pred = [1 if float(prob) >= 0.5 else 0 for prob in s1_probs]
    s1_metrics = compute_binary_metrics(s1_true, s1_pred)
    s1_metrics["runtime_seconds"] = round(s1_elapsed, 3)
    s1_metrics["ms_per_image"] = round(_safe_div(s1_elapsed * 1000.0, len(s1_paths)), 2)

    s2_paths = [p for p, _ in s2_val]
    s2_true = [y for _, y in s2_val]
    s2_raw, s2_elapsed = _run_batched_inference(s2_session, s2_paths, input_size, batch_size)
    s2_pred = [int(idx) for idx in np.argmax(s2_raw, axis=1)]
    s2_metrics = compute_multiclass_metrics(s2_true, s2_pred, class_names=severity_codes)
    s2_metrics["runtime_seconds"] = round(s2_elapsed, 3)
    s2_metrics["ms_per_image"] = round(_safe_div(s2_elapsed * 1000.0, len(s2_paths)), 2)

    if s2_raw.shape[0] > 0:
        s_vis_vals = np.clip(s2_raw @ s_vis_weights, 0.0, 1.0)
        mean_s_vis_by_true = {
            severity_codes[cls_idx]: round(
                float(np.mean([s_vis_vals[i] for i, y in enumerate(s2_true) if y == cls_idx])),
                4,
            )
            for cls_idx in range(len(severity_codes))
            if any(y == cls_idx for y in s2_true)
        }
    else:
        mean_s_vis_by_true = {}
    s2_metrics["mean_s_vis_by_true_class"] = mean_s_vis_by_true

    return {
        "evaluated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "dataset_root": str(dataset_root),
        "weights_dir": str(weights_dir),
        "seed": seed,
        "val_fraction": val_fraction,
        "batch_size": batch_size,
        "input_contract": {
            "shape": list(input_shape),
            "dtype": metadata.get("input_dtype", "float32"),
            "range": metadata.get("input_range", [0.0, 1.0]),
            "s_vis_weights": [float(w) for w in s_vis_weights],
        },
        "splits": {
            "stage1_total": len(s1_all),
            "stage1_train": len(s1_train),
            "stage1_val": len(s1_val),
            "stage1_val_counts": {str(k): v for k, v in sorted(Counter(s1_true).items())},
            "stage2_total": len(s2_all),
            "stage2_train": len(s2_train),
            "stage2_val": len(s2_val),
            "stage2_train_counts": {
                stage2_classes[k]: v for k, v in sorted(Counter(y for _, y in s2_train).items())
            },
            "stage2_val_counts": {
                stage2_classes[k]: v for k, v in sorted(Counter(s2_true).items())
            },
        },
        "stage1": s1_metrics,
        "stage2": s2_metrics,
    }


def render_markdown_report(summary: dict[str, Any]) -> str:
    """Format evaluation summary into a clean Markdown report."""
    s1 = summary["stage1"]
    s2 = summary["stage2"]
    splits = summary["splits"]
    contract = summary["input_contract"]
    labels = [c["label"] for c in s2["per_class"]]
    cm = s2["confusion_matrix"]

    lines = [
        "# ONNX Model Evaluation Report",
        "",
        f"- **Evaluated (UTC):** {summary['evaluated_at_utc']}",
        f"- **Dataset Root:** `{summary['dataset_root']}`",
        f"- **Weights Dir:** `{summary['weights_dir']}`",
        (
            f"- **Validation Split:** `split_grouped_stratified` (`seed={summary['seed']}`, "
            f"`val_fraction={summary['val_fraction']}`, STURM vehicle-ID grouped to prevent leakage)"
        ),
        (
            f"- **Input Tensor Contract:** shape `{tuple(contract['shape'])}`, "
            f"dtype `{contract['dtype']}`, range `{contract['range']}` RGB"
        ),
        "",
        "## Dataset Split Summary",
        "",
        "| Split | Stage-1 Samples | Stage-2 Samples |",
        "|---|---:|---:|",
        f"| Total | {splits['stage1_total']} | {splits['stage2_total']} |",
        f"| Train (80%) | {splits['stage1_train']} | {splits['stage2_train']} |",
        f"| Validation (20% held-out) | {splits['stage1_val']} | {splits['stage2_val']} |",
        "",
        "## Stage-1 Relevance Filter (`stage1_relevance.onnx`)",
        "",
        "| Metric | Value |",
        "|---|---:|",
        f"| Validation Samples | {s1['support']} (Valid: {s1['positive_support']}, NonStreet: {s1['negative_support']}) |",
        f"| Accuracy | {s1['accuracy']:.4f} ({s1['accuracy'] * 100:.2f}%) |",
        f"| Precision (`Valid_Street`) | {s1['precision']:.4f} |",
        f"| Recall (`Valid_Street`) | {s1['recall']:.4f} |",
        f"| F1 Score (`Valid_Street`) | {s1['f1']:.4f} |",
        f"| Confusion Counts (TP / FP / TN / FN) | {s1['tp']} / {s1['fp']} / {s1['tn']} / {s1['fn']} |",
        f"| Runtime (CPU ONNX) | {s1['runtime_seconds']:.3f}s ({s1['ms_per_image']:.2f} ms/img) |",
        "",
        "## Stage-2 Severity Classifier (`stage2_cbam_resnet50.onnx`)",
        "",
        "| Metric | Value |",
        "|---|---:|",
        f"| Validation Samples | {s2['support']} |",
        f"| Overall Accuracy | {s2['accuracy']:.4f} ({s2['accuracy'] * 100:.2f}%) |",
        f"| Macro-F1 | {s2['macro_f1']:.4f} |",
        f"| Macro-Precision | {s2['macro_precision']:.4f} |",
        f"| Macro-Recall | {s2['macro_recall']:.4f} |",
        f"| Weighted-F1 | {s2['weighted_f1']:.4f} |",
        f"| Runtime (CPU ONNX) | {s2['runtime_seconds']:.3f}s ({s2['ms_per_image']:.2f} ms/img) |",
        "",
        "### Per-Class Metrics (`L0`–`L3`)",
        "",
        "| Class | Precision | Recall | F1 | Support | Mean $S_{\\text{vis}}$ |",
        "|---|---:|---:|---:|---:|---:|",
    ]

    mean_svis = s2.get("mean_s_vis_by_true_class", {})
    for row in s2["per_class"]:
        lbl = row["label"]
        svis_str = f"{mean_svis[lbl]:.4f}" if lbl in mean_svis else "N/A"
        lines.append(
            f"| {lbl} | {row['precision']:.4f} | {row['recall']:.4f} | "
            f"{row['f1']:.4f} | {row['support']} | {svis_str} |"
        )

    lines.extend(
        [
            "",
            "### 4x4 Confusion Matrix (Rows = True, Columns = Predicted)",
            "",
            "| True \\ Pred | " + " | ".join(labels) + " |",
            "|---|" + "|".join("---:" for _ in labels) + "|",
        ]
    )
    for lbl, row_counts in zip(labels, cm):
        lines.append(f"| **{lbl}** | " + " | ".join(str(c) for c in row_counts) + " |")

    lines.append("")
    return "\n".join(lines)


def write_reports(
    summary: dict[str, Any],
    out_md: Path | None = None,
    out_json: Path | None = None,
) -> None:
    """Persist Markdown and optional JSON evaluation summaries to disk."""
    if out_md is not None:
        out_md.parent.mkdir(parents=True, exist_ok=True)
        out_md.write_text(render_markdown_report(summary), encoding="utf-8")
    if out_json is not None:
        out_json.parent.mkdir(parents=True, exist_ok=True)
        out_json.write_text(json.dumps(summary, indent=2), encoding="utf-8")


def main() -> None:
    desktop_default = Path.home() / "OneDrive" / "Desktop"
    if not desktop_default.exists():
        desktop_default = Path.home() / "Desktop"

    parser = argparse.ArgumentParser(
        description="Evaluate Stage-1 & Stage-2 ONNX models on the held-out 20% validation split."
    )
    parser.add_argument("--dataset-root", type=Path, default=desktop_default / "waterlogging_dataset")
    parser.add_argument("--weights-dir", type=Path, default=Path("models/weights"))
    parser.add_argument(
        "--out-md",
        type=Path,
        default=Path("docs/superpowers/reports/model_evaluation.md"),
    )
    parser.add_argument("--out-json", type=Path, default=None)
    parser.add_argument("--val-fraction", type=float, default=DEFAULT_VAL_FRACTION)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--batch-size", type=int, default=32)
    args = parser.parse_args()

    summary = evaluate_models(
        dataset_root=args.dataset_root,
        weights_dir=args.weights_dir,
        val_fraction=args.val_fraction,
        seed=args.seed,
        batch_size=args.batch_size,
    )
    write_reports(summary, out_md=args.out_md, out_json=args.out_json)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
