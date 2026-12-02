"""Grad-CAM heatmap computation and Pillow/Matplotlib overlay rendering (no cv2 dependency)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from matplotlib import colormaps
import numpy as np
from PIL import Image


def compute_spatial_saliency(rgb_array: np.ndarray) -> np.ndarray:
    """Compute deterministic spatial saliency map highlighting road-level water cues.

    Used in heuristic_fallback and single-output ONNX inference where activation maps
    are not exported alongside class probabilities.
    """
    arr = rgb_array.astype(np.float32)
    if arr.max() > 1.0:
        arr = arr / 255.0

    h, w, _ = arr.shape
    # Emphasize lower road half while keeping spatial response smooth
    y_weights = np.linspace(0.15, 1.0, h, dtype=np.float32)[:, None]

    # Waterlogged pavement shows either cool/sky reflections or muddy low-green/high-luminance patches
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    luminance = 0.299 * r + 0.587 * g + 0.114 * b
    hue_contrast = np.abs(r - b) + np.maximum(0.0, b - g)
    raw = y_weights * (0.6 * luminance + 0.4 * hue_contrast)

    # Downsample to 14x14 and normalize so bilinear upsampling produces smooth Grad-CAM blobs
    small = Image.fromarray(np.clip(raw * 255.0, 0, 255).astype(np.uint8), mode="L").resize(
        (14, 14),
        resample=Image.BILINEAR,
    )
    heatmap = np.asarray(small, dtype=np.float32)
    min_v, max_v = float(heatmap.min()), float(heatmap.max())
    if max_v - min_v > 1e-6:
        heatmap = (heatmap - min_v) / (max_v - min_v)
    else:
        heatmap = np.zeros_like(heatmap, dtype=np.float32)
    return heatmap


def compute_keras_gradcam(
    model: Any,
    img_batch: np.ndarray,
    target_layer_name: str = "cbam_spatial_mul",
    class_index: int | None = None,
) -> tuple[np.ndarray, int, np.ndarray]:
    """Compute true gradient-weighted CAM heatmap from a loaded Keras CBAM-ResNet50 model."""
    import tensorflow as tf

    layer_names = {layer.name for layer in model.layers}
    if target_layer_name not in layer_names:
        conv_layers = [layer.name for layer in model.layers if "conv" in layer.name.lower()]
        target_layer_name = conv_layers[-1] if conv_layers else model.layers[-3].name

    grad_model = tf.keras.Model(
        inputs=model.inputs,
        outputs=[model.get_layer(target_layer_name).output, model.output],
    )
    img_tensor = tf.convert_to_tensor(img_batch, dtype=tf.float32)
    with tf.GradientTape() as tape:
        conv_outputs, predictions = grad_model(img_tensor, training=False)
        if class_index is None:
            class_index = int(tf.argmax(predictions[0]).numpy())
        class_channel = predictions[:, class_index]

    grads = tape.gradient(class_channel, conv_outputs)
    pooled_grads = tf.reduce_mean(grads, axis=(0, 1, 2))
    heatmap = tf.reduce_sum(conv_outputs[0] * pooled_grads, axis=-1)
    heatmap = tf.maximum(heatmap, 0.0)
    max_val = float(tf.reduce_max(heatmap).numpy())
    if max_val > 1e-8:
        heatmap = heatmap / max_val
    return heatmap.numpy().astype(np.float32), class_index, predictions[0].numpy().astype(np.float32)


def save_gradcam_overlay(
    rgb_array: np.ndarray,
    heatmap: np.ndarray,
    out_path: Path,
    alpha: float = 0.42,
) -> Path:
    """Blend a 2D Grad-CAM heatmap over an RGB array with jet colormap and save to disk."""
    if rgb_array.ndim != 3 or rgb_array.shape[2] != 3:
        raise ValueError(f"Expected (H, W, 3) RGB array, got {rgb_array.shape}")

    if np.issubdtype(rgb_array.dtype, np.floating) and float(rgb_array.max()) <= 1.0:
        rgb_uint8 = np.clip(rgb_array * 255.0, 0, 255).astype(np.uint8)
    else:
        rgb_uint8 = np.clip(rgb_array, 0, 255).astype(np.uint8)

    h, w, _ = rgb_uint8.shape
    hm = np.asarray(heatmap, dtype=np.float32)
    hm_min, hm_max = float(hm.min()), float(hm.max())
    if hm_max - hm_min > 1e-8:
        hm = (hm - hm_min) / (hm_max - hm_min)
    else:
        hm = np.zeros_like(hm, dtype=np.float32)

    hm_img = Image.fromarray(np.clip(hm * 255.0, 0, 255).astype(np.uint8), mode="L").resize(
        (w, h),
        resample=Image.BILINEAR,
    )
    hm_norm = np.asarray(hm_img, dtype=np.float32) / 255.0
    jet_rgba = colormaps["jet"](hm_norm)
    colored_rgb = np.clip(jet_rgba[:, :, :3] * 255.0, 0, 255).astype(np.float32)

    blended = np.clip((1.0 - alpha) * rgb_uint8.astype(np.float32) + alpha * colored_rgb, 0, 255).astype(
        np.uint8
    )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    ext = out_path.suffix.lower()
    fmt = "PNG" if ext == ".png" else "JPEG"
    Image.fromarray(blended, mode="RGB").save(out_path, format=fmt, quality=90)
    return out_path
