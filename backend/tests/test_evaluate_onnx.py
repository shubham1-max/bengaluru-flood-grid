"""Tests for Task 9: ONNX model evaluation metrics, stratified split, and report generation."""

from __future__ import annotations

import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import numpy as np
from PIL import Image


def _write_test_jpeg(path: Path, color: tuple[int, int, int]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color).save(buf, format="JPEG", quality=90)
    path.write_bytes(buf.getvalue())


class TestEvaluateOnnxModels(unittest.TestCase):
    """Unit tests for stratified grouped split, confusion matrix, macro-F1, and report output."""

    def test_split_stratified_is_deterministic_and_preserves_sturm_groups(self) -> None:
        from backend.scripts.evaluate_onnx_models import collect_taxonomy_samples, split_stratified

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for idx in range(10):
                _write_test_jpeg(root / "Invalid" / "NonStreet" / f"indoor_{idx:02d}.jpg", (20, 20, 20))
                _write_test_jpeg(root / "L0_Dry" / f"alley_train_{idx:02d}.jpg", (70, 70, 70))
                _write_test_jpeg(root / "L1_Low" / f"sturm_Level1_car-{100 + idx // 2}-frame{idx % 2}.jpg", (90, 100, 110))
                _write_test_jpeg(root / "L2_Mod" / f"sturm_Level2_car-{200 + idx}-a.jpg", (120, 110, 90))
                _write_test_jpeg(root / "L3_Severe" / f"sturm_Level3_car-{300 + idx}-a.jpg", (150, 130, 100))

            s1_all, s2_all = collect_taxonomy_samples(root)
            self.assertEqual(len(s1_all), 50)
            self.assertEqual(len(s2_all), 40)

            s2_train_a, s2_val_a = split_stratified(s2_all, val_fraction=0.2, seed=42)
            s2_train_b, s2_val_b = split_stratified(s2_all, val_fraction=0.2, seed=42)
            self.assertEqual(s2_train_a, s2_train_b)
            self.assertEqual(s2_val_a, s2_val_b)

            # No file overlap between train and val
            train_paths = {p for p, _ in s2_train_a}
            val_paths = {p for p, _ in s2_val_a}
            self.assertTrue(train_paths.isdisjoint(val_paths))
            self.assertEqual(len(train_paths) + len(val_paths), 40)

            # All 4 classes represented in val
            val_labels = {y for _, y in s2_val_a}
            self.assertEqual(val_labels, {0, 1, 2, 3})

            # STURM vehicle groups in L1_Low must not leak across train/val
            l1_train_cars = {
                Path(p).name.split("-")[1]
                for p, y in s2_train_a
                if y == 1
            }
            l1_val_cars = {
                Path(p).name.split("-")[1]
                for p, y in s2_val_a
                if y == 1
            }
            self.assertTrue(l1_train_cars.isdisjoint(l1_val_cars))

    def test_confusion_matrix_and_macro_f1_on_synthetic_predictions(self) -> None:
        from backend.scripts.evaluate_onnx_models import compute_binary_metrics, compute_multiclass_metrics

        # Stage-1 binary: 3 TP, 1 FP, 2 TN, 1 FN -> acc=5/7, prec=3/4, rec=3/4, f1=0.75
        bin_metrics = compute_binary_metrics(
            y_true=[1, 1, 1, 1, 0, 0, 0],
            y_pred=[1, 1, 1, 0, 1, 0, 0],
        )
        self.assertEqual(bin_metrics["tp"], 3)
        self.assertEqual(bin_metrics["fp"], 1)
        self.assertEqual(bin_metrics["tn"], 2)
        self.assertEqual(bin_metrics["fn"], 1)
        self.assertAlmostEqual(bin_metrics["accuracy"], 5.0 / 7.0, places=4)
        self.assertAlmostEqual(bin_metrics["precision"], 0.75, places=4)
        self.assertAlmostEqual(bin_metrics["recall"], 0.75, places=4)
        self.assertAlmostEqual(bin_metrics["f1"], 0.75, places=4)

        # Stage-2 4-class synthetic predictions:
        # True: [0, 0, 1, 1, 2, 2, 3, 3]
        # Pred: [0, 1, 1, 1, 2, 3, 3, 3]
        # Class 0: TP=1, FP=0, FN=1 -> P=1.0, R=0.5, F1=2/3
        # Class 1: TP=2, FP=1, FN=0 -> P=2/3, R=1.0, F1=0.8
        # Class 2: TP=1, FP=0, FN=1 -> P=1.0, R=0.5, F1=2/3
        # Class 3: TP=2, FP=1, FN=0 -> P=2/3, R=1.0, F1=0.8
        # Accuracy = 6/8 = 0.75, Macro-F1 = (2/3 + 0.8 + 2/3 + 0.8) / 4 = 0.733333...
        mc = compute_multiclass_metrics(
            y_true=[0, 0, 1, 1, 2, 2, 3, 3],
            y_pred=[0, 1, 1, 1, 2, 3, 3, 3],
        )
        self.assertEqual(
            mc["confusion_matrix"],
            [
                [1, 1, 0, 0],
                [0, 2, 0, 0],
                [0, 0, 1, 1],
                [0, 0, 0, 2],
            ],
        )
        self.assertAlmostEqual(mc["accuracy"], 0.75, places=4)
        self.assertAlmostEqual(mc["macro_f1"], (2.0 / 3.0 + 0.8 + 2.0 / 3.0 + 0.8) / 4.0, places=4)
        self.assertEqual([c["label"] for c in mc["per_class"]], ["L0", "L1", "L2", "L3"])
        self.assertAlmostEqual(mc["per_class"][0]["precision"], 1.0, places=4)
        self.assertAlmostEqual(mc["per_class"][0]["recall"], 0.5, places=4)
        self.assertAlmostEqual(mc["per_class"][1]["f1"], 0.8, places=4)

    def test_evaluate_models_end_to_end_with_mocked_onnx_writes_md_and_json(self) -> None:
        from backend.scripts.evaluate_onnx_models import evaluate_models, write_reports

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            dataset_root = tmp_path / "dataset"
            weights_dir = tmp_path / "weights"
            weights_dir.mkdir()

            for idx in range(5):
                _write_test_jpeg(dataset_root / "Invalid" / "NonStreet" / f"in_{idx}.jpg", (10, 10, 10))
                _write_test_jpeg(dataset_root / "L0_Dry" / f"d0_{idx}.jpg", (60, 60, 60))
                _write_test_jpeg(dataset_root / "L1_Low" / f"d1_{idx}.jpg", (90, 90, 90))
                _write_test_jpeg(dataset_root / "L2_Mod" / f"d2_{idx}.jpg", (120, 120, 120))
                _write_test_jpeg(dataset_root / "L3_Severe" / f"d3_{idx}.jpg", (150, 150, 150))

            (weights_dir / "stage1_relevance.onnx").write_bytes(b"s1")
            (weights_dir / "stage2_cbam_resnet50.onnx").write_bytes(b"s2")
            (weights_dir / "model_metadata.json").write_text(
                json.dumps(
                    {
                        "input_shape": [224, 224, 3],
                        "input_dtype": "float32",
                        "input_range": [0.0, 1.0],
                        "s_vis_weights": [0.0, 0.33, 0.67, 1.0],
                        "severity_codes": ["L0", "L1", "L2", "L3"],
                    }
                ),
                encoding="utf-8",
            )

            # Brightness encodes true class in this mock:
            # ~10/255 (<0.12) -> Invalid(0); ~60/255 -> L0; ~90/255 -> L1; ~120/255 -> L2; ~150/255 -> L3
            def fake_s1_run(_outputs, feed):
                batch = next(iter(feed.values()))
                self.assertEqual(batch.dtype, np.float32)
                self.assertEqual(batch.shape[1:], (224, 224, 3))
                self.assertGreaterEqual(float(batch.min()), 0.0)
                self.assertLessEqual(float(batch.max()), 1.0)
                means = batch.mean(axis=(1, 2, 3))
                probs = np.where(means > 0.12, 0.95, 0.05).astype(np.float32)[:, None]
                return [probs]

            def fake_s2_run(_outputs, feed):
                batch = next(iter(feed.values()))
                means = batch.mean(axis=(1, 2, 3)) * 255.0
                out = np.zeros((batch.shape[0], 4), dtype=np.float32)
                for i, val in enumerate(means):
                    if val < 75:
                        out[i, 0] = 1.0
                    elif val < 105:
                        out[i, 1] = 1.0
                    elif val < 135:
                        out[i, 2] = 1.0
                    else:
                        out[i, 3] = 1.0
                return [out]

            s1_session = MagicMock()
            s1_session.get_inputs.return_value = [MagicMock()]
            s1_session.get_inputs.return_value[0].name = "input"
            s1_session.run.side_effect = fake_s1_run

            s2_session = MagicMock()
            s2_session.get_inputs.return_value = [MagicMock()]
            s2_session.get_inputs.return_value[0].name = "input"
            s2_session.run.side_effect = fake_s2_run

            with patch("onnxruntime.InferenceSession", side_effect=[s1_session, s2_session]):
                summary = evaluate_models(
                    dataset_root=dataset_root,
                    weights_dir=weights_dir,
                    val_fraction=0.2,
                    seed=42,
                    batch_size=4,
                )

            self.assertAlmostEqual(summary["stage1"]["accuracy"], 1.0, places=4)
            self.assertAlmostEqual(summary["stage2"]["accuracy"], 1.0, places=4)
            self.assertAlmostEqual(summary["stage2"]["macro_f1"], 1.0, places=4)

            md_path = tmp_path / "reports" / "eval.md"
            json_path = tmp_path / "reports" / "eval.json"
            write_reports(summary, out_md=md_path, out_json=json_path)

            self.assertTrue(md_path.exists())
            self.assertTrue(json_path.exists())
            md_text = md_path.read_text(encoding="utf-8")
            self.assertIn("Stage-1", md_text)
            self.assertIn("Stage-2", md_text)
            self.assertIn("Confusion Matrix", md_text)
            parsed = json.loads(json_path.read_text(encoding="utf-8"))
            self.assertEqual(parsed["seed"], 42)
            self.assertAlmostEqual(parsed["stage2"]["macro_f1"], 1.0, places=4)


if __name__ == "__main__":
    unittest.main()
