"""Stage-1 image validation and relevance filtering for uploaded street photos."""

from __future__ import annotations

import importlib.util
import io
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, UnidentifiedImageError

from backend.app.config import get_settings

MIN_IMAGE_DIM = 64
MIN_PIXEL_STD = 3.0
MIN_PIXEL_RANGE = 8


def decode_image_rgb(image_bytes: bytes) -> tuple[np.ndarray | None, str]:
    """Decode and validate raw upload bytes into an RGB uint8 NumPy array."""
    if not image_bytes:
        return None, "Empty image upload."

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(image_bytes)) as img:
            rgb = img.convert("RGB")
            width, height = rgb.size
            if width < MIN_IMAGE_DIM or height < MIN_IMAGE_DIM:
                return None, f"Image dimensions {width}x{height} are below minimum {MIN_IMAGE_DIM}x{MIN_IMAGE_DIM}."
            arr = np.asarray(rgb, dtype=np.uint8)
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        return None, f"Corrupt or unsupported image file: {exc}"

    if float(np.std(arr)) < MIN_PIXEL_STD or int(arr.max()) - int(arr.min()) < MIN_PIXEL_RANGE:
        return None, "Image appears blank or solid-color."

    return arr, "ok"


def preprocess_for_model(rgb_array: np.ndarray, size: tuple[int, int] = (224, 224)) -> np.ndarray:
    """Resize RGB uint8 image to (1, H, W, 3) float32 normalized in [0.0, 1.0]."""
    resized = Image.fromarray(rgb_array, mode="RGB").resize(size, resample=Image.BILINEAR)
    arr = np.asarray(resized, dtype=np.float32) / 255.0
    return np.expand_dims(arr, axis=0)


def validate_upload(
    image_bytes: bytes,
    weights_dir: Path | None = None,
) -> tuple[bool, str]:
    """Validate uploaded bytes via Pillow decode sanity gate and Stage-1 relevance model."""
    rgb_array, reason = decode_image_rgb(image_bytes)
    if rgb_array is None:
        return False, reason

    resolved_dir = weights_dir if weights_dir is not None else get_settings().weights_dir
    onnx_path = resolved_dir / "stage1_relevance.onnx"
    keras_path = resolved_dir / "stage1_relevance.keras"

    if onnx_path.exists():
        img_batch = preprocess_for_model(rgb_array)
        session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
        input_name = session.get_inputs()[0].name
        preds = np.asarray(session.run(None, {input_name: img_batch})[0], dtype=np.float32).reshape(-1)
        prob_valid = float(preds[1] if preds.size == 2 else preds[0])
        if prob_valid < 0.5:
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
        prob_valid = float(np.squeeze(preds))
        if prob_valid < 0.5:
            return (
                False,
                f"Image rejected by relevance filter (non-street confidence={1.0 - prob_valid:.2f}).",
            )
        return True, "valid_keras"

    # ponytail: without trained Stage-1 weights on disk, accept images passing Pillow decode + variance gate.
    return True, "valid_heuristic"
