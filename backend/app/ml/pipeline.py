"""Unified two-stage inference pipeline (ONNX -> Keras -> deterministic fallback)."""

from __future__ import annotations

from dataclasses import dataclass
import importlib.util
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort

from backend.app.config import get_settings
from backend.app.ml.cbam_resnet50 import get_custom_objects
from backend.app.ml.gradcam import (
    compute_keras_gradcam,
    compute_spatial_saliency,
    save_gradcam_overlay,
)
from backend.app.ml.relevance_filter import (
    decode_image_rgb,
    preprocess_for_model,
    validate_upload,
)

SEVERITY_CLASSES: tuple[str, ...] = ("L0", "L1", "L2", "L3")
DEFAULT_S_VIS_WEIGHTS: tuple[float, ...] = (0.0, 0.33, 0.67, 1.0)


@dataclass(frozen=True)
class SeverityResult:
    """Output contract consumed by FastAPI ingestion and AHP risk fusion."""

    is_valid: bool
    rejection_reason: str | None
    severity_class: str
    visual_score: float
    class_probs: dict[str, float]
    gradcam_path: str
    model_mode: str


def _load_metadata(weights_dir: Path) -> tuple[tuple[float, ...], str]:
    meta_path = weights_dir / "model_metadata.json"
    if not meta_path.exists():
        return DEFAULT_S_VIS_WEIGHTS, "cbam_spatial_mul"
    try:
        data = json.loads(meta_path.read_text(encoding="utf-8"))
        weights = tuple(float(v) for v in data.get("s_vis_weights", DEFAULT_S_VIS_WEIGHTS))
        if len(weights) != 4:
            weights = DEFAULT_S_VIS_WEIGHTS
        gradcam_layer = str(data.get("gradcam_layer", "cbam_spatial_mul"))
        return weights, gradcam_layer
    except (OSError, ValueError, TypeError):
        return DEFAULT_S_VIS_WEIGHTS, "cbam_spatial_mul"


def _normalize_probs(raw_probs: np.ndarray) -> np.ndarray:
    probs = np.clip(np.asarray(raw_probs, dtype=np.float32).reshape(4), 0.0, None)
    total = float(probs.sum())
    if total <= 1e-8:
        return np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float32)
    return probs / total


def _normalize_onnx_cam(raw_cam: np.ndarray) -> np.ndarray | None:
    """Reduce a (1, H, W) or (1, H, W, C) ONNX CAM tensor to a [0, 1] 2D (H, W) heatmap."""
    cam = np.asarray(raw_cam, dtype=np.float32)
    if cam.ndim == 4:
        cam = cam[0]
    if cam.ndim == 3:
        if cam.shape[0] == 1 and cam.shape[1] > 1 and cam.shape[2] > 1:
            cam = cam[0]
        else:
            cam = np.mean(cam, axis=-1)
    if cam.ndim != 2 or cam.size == 0 or not np.isfinite(cam).all():
        return None
    cam_min, cam_max = float(cam.min()), float(cam.max())
    if cam_max - cam_min <= 1e-8:
        return None
    return ((cam - cam_min) / (cam_max - cam_min)).astype(np.float32)


def get_active_model_mode(weights_dir: Path | None = None) -> str:
    """Return active Stage-2 inference backend based on available weights and runtime."""
    resolved_dir = weights_dir if weights_dir is not None else get_settings().weights_dir
    if (
        (resolved_dir / "stage1_relevance.onnx").exists()
        and (resolved_dir / "stage2_cbam_resnet50.onnx").exists()
    ):
        return "cbam_onnx"
    if (
        (resolved_dir / "stage2_cbam_resnet50.keras").exists()
        and importlib.util.find_spec("tensorflow") is not None
    ):
        return "cbam_resnet50"
    return "heuristic_fallback"


def _heuristic_stage2_probs(rgb_array: np.ndarray) -> np.ndarray:
    """Deterministic lower-frame road waterlogging estimator used when weights are absent."""
    # ponytail: calibrated RGB heuristic over bottom half of image until Colab weights are placed in models/weights/
    arr = rgb_array.astype(np.float32) / 255.0
    h = arr.shape[0]
    road = arr[h // 2 :, :, :]
    r, g, b = road[:, :, 0], road[:, :, 1], road[:, :, 2]

    # Specular/muddy water proxy: higher brightness + warm muddy or sky-blue tint over road
    mean_lum = float(np.mean(0.299 * r + 0.587 * g + 0.114 * b))
    mud_blue_cue = float(np.mean(np.abs(r - b) + np.maximum(0.0, b - g)))
    texture_var = float(np.std(road))
    wet_signal = float(np.clip(0.55 * mean_lum + 0.85 * mud_blue_cue + 0.25 * texture_var, 0.0, 1.0))

    anchors = np.array([0.22, 0.42, 0.62, 0.82], dtype=np.float32)
    logits = -8.0 * np.square(wet_signal - anchors)
    logits -= np.max(logits)
    exp_vals = np.exp(logits)
    return (exp_vals / np.sum(exp_vals)).astype(np.float32)


def classify_street_image(
    image_bytes: bytes,
    gradcam_out_path: Path,
    weights_dir: Path | None = None,
) -> SeverityResult:
    """Run Stage-1 relevance gate, Stage-2 severity classifier, and Grad-CAM export."""
    settings = get_settings()
    resolved_dir = weights_dir if weights_dir is not None else settings.weights_dir
    configured_threshold = settings.stage1_threshold if weights_dir is None else None

    is_valid, reason = validate_upload(
        image_bytes,
        weights_dir=resolved_dir,
        threshold=configured_threshold,
    )
    if not is_valid:
        return SeverityResult(
            is_valid=False,
            rejection_reason=reason,
            severity_class="L0",
            visual_score=0.0,
            class_probs={code: 0.0 for code in SEVERITY_CLASSES},
            gradcam_path="",
            model_mode="heuristic_fallback",
        )

    rgb_array, _ = decode_image_rgb(image_bytes)
    assert rgb_array is not None

    s_vis_weights, gradcam_layer = _load_metadata(resolved_dir)
    onnx_path = resolved_dir / "stage2_cbam_resnet50.onnx"
    keras_path = resolved_dir / "stage2_cbam_resnet50.keras"

    if onnx_path.exists():
        img_batch = preprocess_for_model(rgb_array)
        session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
        input_name = session.get_inputs()[0].name
        outputs = session.run(None, {input_name: img_batch})
        probs = _normalize_probs(outputs[0][0])
        heatmap = _normalize_onnx_cam(outputs[1]) if len(outputs) >= 2 else None
        if heatmap is None:
            # ponytail: single-output ONNX exports softmax probs only; fallback to spatial saliency proxy.
            heatmap = compute_spatial_saliency(rgb_array)
        model_mode = "cbam_onnx"
    elif keras_path.exists() and importlib.util.find_spec("tensorflow") is not None:
        import tensorflow as tf  # Lazy import so Python 3.14 without TF runs cleanly

        model = tf.keras.models.load_model(keras_path, custom_objects=get_custom_objects(), compile=False)
        img_batch = preprocess_for_model(rgb_array)
        heatmap, _, raw_probs = compute_keras_gradcam(
            model,
            img_batch,
            target_layer_name=gradcam_layer,
        )
        probs = _normalize_probs(raw_probs)
        model_mode = "cbam_resnet50"
    else:
        probs = _heuristic_stage2_probs(rgb_array)
        heatmap = compute_spatial_saliency(rgb_array)
        model_mode = "heuristic_fallback"

    saved_path = save_gradcam_overlay(rgb_array, heatmap, gradcam_out_path)
    pred_idx = int(np.argmax(probs))
    severity_class = SEVERITY_CLASSES[pred_idx]
    visual_score = float(np.clip(np.dot(probs, np.array(s_vis_weights, dtype=np.float32)), 0.0, 1.0))
    class_probs = {code: round(float(probs[i]), 4) for i, code in enumerate(SEVERITY_CLASSES)}

    return SeverityResult(
        is_valid=True,
        rejection_reason=None,
        severity_class=severity_class,
        visual_score=round(visual_score, 4),
        class_probs=class_probs,
        gradcam_path=str(saved_path),
        model_mode=model_mode,
    )
