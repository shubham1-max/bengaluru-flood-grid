"""Offline/Colab-compatible CLI training script for Stage-1 relevance & Stage-2 CBAM-ResNet50."""

from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path

from backend.app.ml.cbam_resnet50 import build_cbam_resnet50, weighted_focal_loss

STAGE2_CLASSES = ("L0_Dry", "L1_Low", "L2_Mod", "L3_Severe")
SEVERITY_CODES = ("L0", "L1", "L2", "L3")
S_VIS_WEIGHTS = (0.0, 0.33, 0.67, 1.0)
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def collect_samples(dataset_root: Path) -> tuple[list[tuple[str, int]], list[tuple[str, int]]]:
    """Scan dataset_root for Invalid/NonStreet and L0_Dry..L3_Severe folders."""
    invalid_dir = next(
        (p for p in (dataset_root / "Invalid" / "NonStreet", dataset_root / "Invalid_NonStreet") if p.exists()),
        None,
    )
    stage1: list[tuple[str, int]] = []
    stage2: list[tuple[str, int]] = []

    if invalid_dir is not None:
        for path in sorted(invalid_dir.rglob("*")):
            if path.suffix.lower() in IMAGE_EXTS:
                stage1.append((str(path), 0))

    for class_idx, folder in enumerate(STAGE2_CLASSES):
        class_dir = dataset_root / folder
        if not class_dir.exists():
            continue
        for path in sorted(class_dir.rglob("*")):
            if path.suffix.lower() in IMAGE_EXTS:
                stage1.append((str(path), 1))
                stage2.append((str(path), class_idx))

    if not stage2:
        raise ValueError(f"No L0_Dry..L3_Severe images found under {dataset_root}")
    return stage1, stage2


def train_models(dataset_root: Path, output_dir: Path, epochs: int = 10, batch_size: int = 32) -> None:
    """Train Stage-1 and Stage-2 models with TensorFlow and export .keras + metadata."""
    import tensorflow as tf  # Lazy import so module can be inspected without TF

    output_dir.mkdir(parents=True, exist_ok=True)
    stage1_samples, stage2_samples = collect_samples(dataset_root)

    def decode(path: tf.Tensor, label: tf.Tensor):
        raw = tf.io.read_file(path)
        img = tf.io.decode_image(raw, channels=3, expand_animations=False)
        img.set_shape([None, None, 3])
        img = tf.cast(tf.image.resize(img, (224, 224)), tf.float32) / 255.0
        return img, label

    def to_ds(samples: list[tuple[str, int]], num_classes: int | None):
        ds = tf.data.Dataset.from_tensor_slices(([p for p, _ in samples], [y for _, y in samples]))
        ds = ds.shuffle(len(samples), seed=42).map(decode, num_parallel_calls=tf.data.AUTOTUNE)
        if num_classes is not None:
            ds = ds.map(lambda x, y: (x, tf.one_hot(y, depth=num_classes)), num_parallel_calls=tf.data.AUTOTUNE)
        return ds.batch(batch_size).prefetch(tf.data.AUTOTUNE)

    if any(y == 0 for _, y in stage1_samples):
        inputs = tf.keras.Input(shape=(224, 224, 3), name="input")
        x = tf.keras.layers.Rescaling(scale=2.0, offset=-1.0)(inputs)
        backbone = tf.keras.applications.MobileNetV2(include_top=False, weights="imagenet", input_tensor=x)
        backbone.trainable = False
        feat = tf.keras.layers.Dropout(0.25)(tf.keras.layers.GlobalAveragePooling2D()(backbone.output))
        out = tf.keras.layers.Dense(1, activation="sigmoid")(feat)
        s1_model = tf.keras.Model(inputs=inputs, outputs=out)
        s1_model.compile(optimizer=tf.keras.optimizers.Adam(1e-4), loss="binary_crossentropy", metrics=["accuracy"])
        s1_model.fit(to_ds(stage1_samples, None), epochs=epochs)
        s1_model.save(output_dir / "stage1_relevance.keras")

    counts = Counter(y for _, y in stage2_samples)
    inv_freqs = [1.0 / max(1, counts.get(i, 1)) for i in range(4)]
    inv_sum = sum(inv_freqs)
    focal_alpha = [round(v / inv_sum, 4) for v in inv_freqs]

    s2_model = build_cbam_resnet50(num_classes=4, input_shape=(224, 224, 3), weights="imagenet")
    s2_model.compile(
        optimizer=tf.keras.optimizers.Adam(3e-4),
        loss=weighted_focal_loss(alpha=focal_alpha, gamma=2.0),
        metrics=["accuracy"],
    )
    s2_model.fit(to_ds(stage2_samples, 4), epochs=epochs)
    s2_model.save(output_dir / "stage2_cbam_resnet50.keras")

    metadata = {
        "stage2_classes": list(STAGE2_CLASSES),
        "severity_codes": list(SEVERITY_CODES),
        "s_vis_weights": list(S_VIS_WEIGHTS),
        "input_shape": [224, 224, 3],
        "gradcam_layer": "cbam_spatial_mul",
        "focal_alpha": focal_alpha,
        "focal_gamma": 2.0,
    }
    (output_dir / "model_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Stage-1 & Stage-2 waterlogging severity models.")
    parser.add_argument("--dataset-root", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path("models/weights"))
    parser.add_argument("--epochs", type=int, default=10)
    parser.add_argument("--batch-size", type=int, default=32)
    args = parser.parse_args()
    train_models(args.dataset_root, args.output_dir, epochs=args.epochs, batch_size=args.batch_size)


if __name__ == "__main__":
    main()
