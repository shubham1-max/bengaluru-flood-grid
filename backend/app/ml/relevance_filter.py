"""Stage-1 image validation and relevance filtering for uploaded street photos."""

from __future__ import annotations

import functools
import importlib.util
import io
import json
import math
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps, UnidentifiedImageError

from backend.app.config import get_settings

MIN_IMAGE_DIM = 64
MIN_PIXEL_STD = 3.0
MIN_PIXEL_RANGE = 8
MAX_TRANSPARENT_FRACTION = 0.15
ALPHA_OPAQUE_THRESHOLD = 250
MAX_ASPECT_RATIO = 4.0
MIN_ASPECT_RATIO = 0.25
DEFAULT_STAGE1_THRESHOLD = 0.5


def decode_image_rgb(image_bytes: bytes) -> tuple[np.ndarray | None, str]:
    """Decode and validate raw upload bytes into an RGB uint8 NumPy array."""
    if not image_bytes:
        return None, "Empty image upload."

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(image_bytes)) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode == "P" and "transparency" in img.info:
                img = img.convert("RGBA")
            if img.mode in ("RGBA", "LA"):
                alpha_arr = np.asarray(img.getchannel("A"), dtype=np.uint8)
                transparent_frac = float(np.mean(alpha_arr < ALPHA_OPAQUE_THRESHOLD))
                if transparent_frac > MAX_TRANSPARENT_FRACTION:
                    return (
                        None,
                        f"Image rejected: {transparent_frac:.0%} transparent cutout background exceeds {MAX_TRANSPARENT_FRACTION:.0%} limit.",
                    )
                white_bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
                rgb = Image.alpha_composite(white_bg, img.convert("RGBA")).convert("RGB")
            else:
                rgb = img.convert("RGB")
            width, height = rgb.size
            if width < MIN_IMAGE_DIM or height < MIN_IMAGE_DIM:
                return None, f"Image dimensions {width}x{height} are below minimum {MIN_IMAGE_DIM}x{MIN_IMAGE_DIM}."
            aspect = width / height
            if aspect > MAX_ASPECT_RATIO or aspect < MIN_ASPECT_RATIO:
                return (
                    None,
                    f"Image rejected: extreme aspect ratio {aspect:.2f} outside [{MIN_ASPECT_RATIO}, {MAX_ASPECT_RATIO}].",
                )
            arr = np.asarray(rgb, dtype=np.uint8)
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        return None, f"Corrupt or unsupported image file: {exc}"

    if float(np.std(arr)) < MIN_PIXEL_STD or int(arr.max()) - int(arr.min()) < MIN_PIXEL_RANGE:
        return None, "Image appears blank or solid-color."

    return arr, "ok"


def preprocess_for_model(rgb_array: np.ndarray, size: tuple[int, int] = (224, 224)) -> np.ndarray:
    """Aspect-preserving letterbox pad + resize RGB uint8 image to (1, H, W, 3) float32 in [0.0, 1.0]."""
    padded = ImageOps.pad(
        Image.fromarray(rgb_array, mode="RGB"),
        size,
        method=Image.BILINEAR,
        color=(0, 0, 0),
    )
    arr = np.asarray(padded, dtype=np.float32) / 255.0
    return np.expand_dims(arr, axis=0)


def _load_stage1_calibration(weights_dir: Path) -> tuple[float, float]:
    meta_path = weights_dir / "model_metadata.json"
    if not meta_path.exists():
        return DEFAULT_STAGE1_THRESHOLD, 1.0
    try:
        data = json.loads(meta_path.read_text(encoding="utf-8"))
        threshold = float(data.get("stage1_threshold", DEFAULT_STAGE1_THRESHOLD))
        temperature = max(1e-3, float(data.get("stage1_temperature", 1.0)))
        return threshold, temperature
    except (OSError, ValueError, TypeError):
        return DEFAULT_STAGE1_THRESHOLD, 1.0


def _apply_temperature(prob_valid: float, temperature: float) -> float:
    if abs(temperature - 1.0) <= 1e-6:
        return prob_valid
    p = min(max(prob_valid, 1e-6), 1.0 - 1e-6)
    logit = math.log(p / (1.0 - p)) / temperature
    return 1.0 / (1.0 + math.exp(-logit))


@functools.lru_cache(maxsize=4)
def _load_cached_onnx_session(onnx_path_str: str, mtime_ns: int) -> ort.InferenceSession:
    return ort.InferenceSession(onnx_path_str, providers=["CPUExecutionProvider"])


def _get_onnx_session(onnx_path: Path) -> ort.InferenceSession:
    return _load_cached_onnx_session(str(onnx_path), onnx_path.stat().st_mtime_ns)


_get_onnx_session.cache_clear = _load_cached_onnx_session.cache_clear  # type: ignore[attr-defined]


def validate_upload(
    image_bytes: bytes,
    weights_dir: Path | None = None,
    threshold: float | None = None,
) -> tuple[bool, str]:
    """Validate uploaded bytes via Pillow decode sanity gate and Stage-1 relevance model."""
    rgb_array, reason = decode_image_rgb(image_bytes)
    if rgb_array is None:
        return False, reason

    settings = get_settings()
    resolved_dir = weights_dir if weights_dir is not None else settings.weights_dir
    onnx_path = resolved_dir / "stage1_relevance.onnx"
    keras_path = resolved_dir / "stage1_relevance.keras"

    meta_threshold, meta_temp = _load_stage1_calibration(resolved_dir)
    effective_threshold = (
        threshold
        if threshold is not None
        else (settings.stage1_threshold if settings.stage1_threshold is not None else meta_threshold)
    )

    if onnx_path.exists():
        img_batch = preprocess_for_model(rgb_array)
        session = _get_onnx_session(onnx_path)
        input_name = session.get_inputs()[0].name
        preds = np.asarray(session.run(None, {input_name: img_batch})[0], dtype=np.float32).reshape(-1)
        raw_prob = float(preds[1] if preds.size == 2 else preds[0])
        prob_valid = _apply_temperature(raw_prob, meta_temp)
        if prob_valid < effective_threshold:
            return (
                False,
                f"Image rejected by relevance filter (non-street confidence={1.0 - prob_valid:.2f}).",
            )
        return True, "valid_onnx"

    if keras_path.exists() and importlib.util.find_spec("tensorflow") is not None:
        import tensorflow as tf  # Lazy import so Python 3.14 without TF runs cleanly

        model = tf.keras.models.load_model(keras_path, compile=False)
        img_batch = preprocess_for_model(rgb_array)
        preds = model.predict(img_batch, verbose=0)
        raw_prob = float(np.squeeze(preds))
        prob_valid = _apply_temperature(raw_prob, meta_temp)
        if prob_valid < effective_threshold:
            return (
                False,
                f"Image rejected by relevance filter (non-street confidence={1.0 - prob_valid:.2f}).",
            )
        return True, "valid_keras"

    # ponytail: without trained Stage-1 weights on disk, accept images passing Pillow decode + variance gate.
    return True, "valid_heuristic"
