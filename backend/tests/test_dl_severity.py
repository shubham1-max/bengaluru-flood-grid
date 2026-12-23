"""Tests for Task 2: two-stage dl-severity pipeline, CBAM-ResNet50, and Grad-CAM."""

from __future__ import annotations

import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import numpy as np
from PIL import Image, ImageDraw

from backend.app.config import get_settings

HAS_TF = importlib.util.find_spec("tensorflow") is not None
_DEFAULT_WEIGHTS_DIR = get_settings().weights_dir
HAS_REAL_ONNX_WEIGHTS = (
    (_DEFAULT_WEIGHTS_DIR / "stage1_relevance.onnx").exists()
    and (_DEFAULT_WEIGHTS_DIR / "stage2_cbam_resnet50.onnx").exists()
)


def _make_jpeg_bytes(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr.astype(np.uint8), mode="RGB").save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def _make_synthetic_street_jpeg(flooded: bool = True) -> bytes:
    """Create a synthetic outdoor street image with sky, horizon, and road/water texture."""
    rng = np.random.default_rng(7 if flooded else 19)
    img = Image.new("RGB", (256, 256), (165, 195, 225))
    draw = ImageDraw.Draw(img)
    # Buildings / trees band
    draw.rectangle([0, 75, 256, 135], fill=(95, 115, 85))
    # Road surface (muddy/reflective when flooded, dry asphalt otherwise)
    road_color = (128, 102, 74) if flooded else (78, 80, 84)
    draw.rectangle([0, 135, 256, 256], fill=road_color)
    if flooded:
        # Reflective water puddles in lower half
        draw.ellipse([30, 155, 220, 235], fill=(155, 135, 105))
        draw.rectangle([70, 185, 185, 215], fill=(185, 175, 155))
    arr = np.asarray(img, dtype=np.int16)
    noise = rng.integers(-12, 13, size=arr.shape, dtype=np.int16)
    arr = np.clip(arr + noise, 0, 255).astype(np.uint8)
    return _make_jpeg_bytes(arr)


class TestDlSeverityPipeline(unittest.TestCase):
    """Unit tests for Stage-1 relevance gate, Stage-2 CBAM-ResNet50, Grad-CAM, and fallback."""

    def test_rejects_corrupt_non_image_and_solid_color_bytes(self) -> None:
        from backend.app.ml.relevance_filter import validate_upload

        ok_empty, reason_empty = validate_upload(b"")
        self.assertFalse(ok_empty)
        self.assertTrue(len(reason_empty) > 0)

        ok_text, reason_text = validate_upload(b"not-an-image-at-all")
        self.assertFalse(ok_text)
        self.assertTrue(len(reason_text) > 0)

        solid_bytes = _make_jpeg_bytes(np.full((128, 128, 3), 120, dtype=np.uint8))
        ok_solid, reason_solid = validate_upload(solid_bytes)
        self.assertFalse(ok_solid)
        self.assertIn("solid", reason_solid.lower())

        tiny_bytes = _make_jpeg_bytes(
            np.random.default_rng(1).integers(0, 255, size=(32, 32, 3), dtype=np.uint8)
        )
        ok_tiny, reason_tiny = validate_upload(tiny_bytes)
        self.assertFalse(ok_tiny)
        self.assertTrue(len(reason_tiny) > 0)

    def test_caffe_preprocess_weights_rgb_to_bgr_contract(self) -> None:
        from backend.app.ml.cbam_resnet50 import get_caffe_preprocess_weights

        kernel, bias = get_caffe_preprocess_weights()
        self.assertEqual(kernel.shape, (1, 1, 3, 3))
        self.assertEqual(bias.shape, (3,))
        self.assertEqual(kernel.dtype, np.float32)
        self.assertEqual(bias.dtype, np.float32)

        pure_red = np.array([1.0, 0.0, 0.0], dtype=np.float32)
        pure_blue = np.array([0.0, 0.0, 1.0], dtype=np.float32)
        np.testing.assert_allclose(
            pure_red @ kernel[0, 0] + bias,
            np.array([-103.939, -116.779, 255.0 - 123.68], dtype=np.float32),
            atol=1e-5,
        )
        np.testing.assert_allclose(
            pure_blue @ kernel[0, 0] + bias,
            np.array([255.0 - 103.939, -116.779, -123.68], dtype=np.float32),
            atol=1e-5,
        )

    @unittest.skipUnless(HAS_TF, "tensorflow not installed")
    def test_cbam_resnet50_model_shapes_and_focal_loss(self) -> None:
        import tensorflow as tf

        from backend.app.ml.cbam_resnet50 import build_cbam_resnet50, weighted_focal_loss

        model = build_cbam_resnet50(num_classes=4, input_shape=(224, 224, 3), weights=None)
        dummy_x = tf.random.uniform((1, 224, 224, 3), minval=0.0, maxval=1.0, dtype=tf.float32)
        preds = model(dummy_x, training=False)

        self.assertEqual(tuple(preds.shape), (1, 4))
        self.assertAlmostEqual(float(tf.reduce_sum(preds[0]).numpy()), 1.0, places=4)

        loss_fn = weighted_focal_loss([0.15, 0.25, 0.30, 0.30], gamma=2.0)
        y_true = tf.constant([[0.0, 0.0, 1.0, 0.0]], dtype=tf.float32)
        loss_val = float(loss_fn(y_true, preds).numpy())
        self.assertTrue(np.isfinite(loss_val))
        self.assertGreaterEqual(loss_val, 0.0)

    def test_pipeline_fallback_generates_gradcam_file(self) -> None:
        from backend.app.ml.pipeline import SeverityResult, classify_street_image

        street_bytes = _make_synthetic_street_jpeg(flooded=True)
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            empty_weights = tmp_path / "empty_weights"
            empty_weights.mkdir()
            gradcam_out = tmp_path / "gradcam" / "incident_1.jpg"

            result = classify_street_image(
                street_bytes,
                gradcam_out_path=gradcam_out,
                weights_dir=empty_weights,
            )

            self.assertIsInstance(result, SeverityResult)
            self.assertTrue(result.is_valid)
            self.assertIsNone(result.rejection_reason)
            self.assertIn(result.severity_class, {"L0", "L1", "L2", "L3"})
            self.assertGreaterEqual(result.visual_score, 0.0)
            self.assertLessEqual(result.visual_score, 1.0)
            self.assertEqual(set(result.class_probs.keys()), {"L0", "L1", "L2", "L3"})
            self.assertAlmostEqual(sum(result.class_probs.values()), 1.0, places=2)
            self.assertEqual(result.model_mode, "heuristic_fallback")
            self.assertTrue(gradcam_out.exists())
            self.assertEqual(Path(result.gradcam_path), gradcam_out)

            with Image.open(gradcam_out) as overlay_img:
                self.assertEqual(overlay_img.size, (256, 256))

    def test_pipeline_rejected_upload_writes_no_gradcam(self) -> None:
        from backend.app.ml.pipeline import classify_street_image

        with tempfile.TemporaryDirectory() as tmp:
            gradcam_out = Path(tmp) / "gradcam" / "should_not_exist.jpg"
            result = classify_street_image(b"not-an-image", gradcam_out_path=gradcam_out)

            self.assertFalse(result.is_valid)
            self.assertIsNotNone(result.rejection_reason)
            self.assertEqual(result.gradcam_path, "")
            self.assertFalse(gradcam_out.exists())

    def test_gradcam_save_overlay_and_onnx_session_contract(self) -> None:
        from backend.app.ml import relevance_filter
        from backend.app.ml.gradcam import save_gradcam_overlay
        from backend.app.ml.pipeline import classify_street_image

        rgb = np.full((120, 160, 3), 100, dtype=np.uint8)
        heatmap = np.linspace(0.0, 1.0, 7 * 7, dtype=np.float32).reshape(7, 7)

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            out_path = tmp_path / "overlay.png"
            saved = save_gradcam_overlay(rgb, heatmap, out_path)
            self.assertEqual(saved, out_path)
            self.assertTrue(out_path.exists())

            # Mock ONNX runtime inference when stage1 + stage2 .onnx files exist
            weights_dir = tmp_path / "weights"
            weights_dir.mkdir()
            (weights_dir / "stage1_relevance.onnx").write_bytes(b"stub")
            (weights_dir / "stage2_cbam_resnet50.onnx").write_bytes(b"stub")

            s1_session = MagicMock()
            s1_session.get_inputs.return_value = [MagicMock(name="input")]
            s1_session.get_inputs.return_value[0].name = "input"
            s1_session.run.return_value = [np.array([[0.92]], dtype=np.float32)]

            s2_session = MagicMock()
            s2_session.get_inputs.return_value = [MagicMock(name="input")]
            s2_session.get_inputs.return_value[0].name = "input"
            s2_session.run.return_value = [np.array([[0.05, 0.15, 0.60, 0.20]], dtype=np.float32)]

            street_bytes = _make_synthetic_street_jpeg(flooded=True)
            gradcam_out = tmp_path / "onnx_gradcam.jpg"

            relevance_filter._get_onnx_session.cache_clear()
            with patch("onnxruntime.InferenceSession", side_effect=[s1_session, s2_session]):
                result = classify_street_image(
                    street_bytes,
                    gradcam_out_path=gradcam_out,
                    weights_dir=weights_dir,
                )

            self.assertTrue(result.is_valid)
            self.assertEqual(result.model_mode, "cbam_onnx")
            self.assertEqual(result.severity_class, "L2")
            # S_vis = 0.0*0.05 + 0.33*0.15 + 0.67*0.60 + 1.0*0.20 = 0.6515
            self.assertAlmostEqual(result.visual_score, 0.6515, places=3)
            self.assertTrue(gradcam_out.exists())

            # Stage-1 ONNX rejection stops before Stage-2 and writes no Grad-CAM
            s1_reject = MagicMock()
            s1_reject.get_inputs.return_value = [MagicMock(name="input")]
            s1_reject.get_inputs.return_value[0].name = "input"
            s1_reject.run.return_value = [np.array([[0.12]], dtype=np.float32)]
            reject_out = tmp_path / "rejected_gradcam.jpg"
            relevance_filter._get_onnx_session.cache_clear()
            with patch("onnxruntime.InferenceSession", return_value=s1_reject):
                rejected = classify_street_image(
                    street_bytes,
                    gradcam_out_path=reject_out,
                    weights_dir=weights_dir,
                )
            self.assertFalse(rejected.is_valid)
            self.assertFalse(reject_out.exists())

    def test_onnx_dual_output_cam_and_single_output_fallback(self) -> None:
        from backend.app.ml import relevance_filter
        from backend.app.ml.gradcam import save_gradcam_overlay
        from backend.app.ml.pipeline import classify_street_image

        street_bytes = _make_synthetic_street_jpeg(flooded=True)
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            weights_dir = tmp_path / "weights"
            weights_dir.mkdir()
            (weights_dir / "stage1_relevance.onnx").write_bytes(b"stub")
            (weights_dir / "stage2_cbam_resnet50.onnx").write_bytes(b"stub")

            def _make_s1_session() -> MagicMock:
                s1 = MagicMock()
                s1.get_inputs.return_value = [MagicMock(name="input")]
                s1.get_inputs.return_value[0].name = "input"
                s1.run.return_value = [np.array([[0.95]], dtype=np.float32)]
                return s1

            # 1) Dual-output (probs, cam_map) with (1, H, W)
            cam_3d = np.arange(49, dtype=np.float32).reshape(1, 7, 7) * 2.0 + 5.0
            s2_dual_3d = MagicMock()
            s2_dual_3d.get_inputs.return_value = [MagicMock(name="input")]
            s2_dual_3d.get_inputs.return_value[0].name = "input"
            s2_dual_3d.run.return_value = [
                np.array([[0.10, 0.20, 0.50, 0.20]], dtype=np.float32),
                cam_3d,
            ]

            captured_heatmaps: list[np.ndarray] = []

            def _spy_save(rgb_array: np.ndarray, heatmap: np.ndarray, out_path: Path, alpha: float = 0.42) -> Path:
                captured_heatmaps.append(np.asarray(heatmap, dtype=np.float32))
                return save_gradcam_overlay(rgb_array, heatmap, out_path, alpha=alpha)

            out_3d = tmp_path / "dual_3d.png"
            relevance_filter._get_onnx_session.cache_clear()
            with (
                patch("onnxruntime.InferenceSession", side_effect=[_make_s1_session(), s2_dual_3d]),
                patch("backend.app.ml.pipeline.compute_spatial_saliency") as mock_saliency,
                patch("backend.app.ml.pipeline.save_gradcam_overlay", side_effect=_spy_save),
            ):
                res_3d = classify_street_image(street_bytes, gradcam_out_path=out_3d, weights_dir=weights_dir)

            self.assertTrue(res_3d.is_valid)
            self.assertEqual(res_3d.model_mode, "cbam_onnx")
            mock_saliency.assert_not_called()
            self.assertEqual(captured_heatmaps[0].shape, (7, 7))
            self.assertAlmostEqual(float(captured_heatmaps[0].min()), 0.0, places=5)
            self.assertAlmostEqual(float(captured_heatmaps[0].max()), 1.0, places=5)
            self.assertTrue(out_3d.exists())

            # 2) Dual-output (probs, cam_map) with (1, H, W, C)
            cam_4d = np.linspace(1.0, 10.0, 7 * 7 * 4, dtype=np.float32).reshape(1, 7, 7, 4)
            s2_dual_4d = MagicMock()
            s2_dual_4d.get_inputs.return_value = [MagicMock(name="input")]
            s2_dual_4d.get_inputs.return_value[0].name = "input"
            s2_dual_4d.run.return_value = [
                np.array([[0.05, 0.15, 0.30, 0.50]], dtype=np.float32),
                cam_4d,
            ]

            captured_heatmaps.clear()
            out_4d = tmp_path / "dual_4d.png"
            relevance_filter._get_onnx_session.cache_clear()
            with (
                patch("onnxruntime.InferenceSession", side_effect=[_make_s1_session(), s2_dual_4d]),
                patch("backend.app.ml.pipeline.compute_spatial_saliency") as mock_saliency,
                patch("backend.app.ml.pipeline.save_gradcam_overlay", side_effect=_spy_save),
            ):
                res_4d = classify_street_image(street_bytes, gradcam_out_path=out_4d, weights_dir=weights_dir)

            self.assertTrue(res_4d.is_valid)
            self.assertEqual(res_4d.severity_class, "L3")
            mock_saliency.assert_not_called()
            self.assertEqual(captured_heatmaps[0].shape, (7, 7))
            self.assertAlmostEqual(float(captured_heatmaps[0].min()), 0.0, places=5)
            self.assertAlmostEqual(float(captured_heatmaps[0].max()), 1.0, places=5)
            self.assertTrue(out_4d.exists())

            # 3) Single-output (probs,) falls back to compute_spatial_saliency
            s2_single = MagicMock()
            s2_single.get_inputs.return_value = [MagicMock(name="input")]
            s2_single.get_inputs.return_value[0].name = "input"
            s2_single.run.return_value = [np.array([[0.80, 0.10, 0.05, 0.05]], dtype=np.float32)]

            out_single = tmp_path / "single.png"
            relevance_filter._get_onnx_session.cache_clear()
            with (
                patch("onnxruntime.InferenceSession", side_effect=[_make_s1_session(), s2_single]),
                patch(
                    "backend.app.ml.pipeline.compute_spatial_saliency",
                    return_value=np.zeros((14, 14), dtype=np.float32),
                ) as mock_saliency,
            ):
                res_single = classify_street_image(street_bytes, gradcam_out_path=out_single, weights_dir=weights_dir)

            self.assertTrue(res_single.is_valid)
            self.assertEqual(res_single.model_mode, "cbam_onnx")
            mock_saliency.assert_called_once()
            self.assertTrue(out_single.exists())

    def test_train_script_imports_and_scans_taxonomy_without_tf(self) -> None:
        from backend.scripts.train_cbam_resnet50 import collect_samples

        street_bytes = _make_synthetic_street_jpeg(flooded=True)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "Invalid" / "NonStreet").mkdir(parents=True)
            (root / "L0_Dry").mkdir()
            (root / "L3_Severe").mkdir()
            (root / "Invalid" / "NonStreet" / "selfie.jpg").write_bytes(street_bytes)
            (root / "L0_Dry" / "dry.jpg").write_bytes(street_bytes)
            (root / "L3_Severe" / "deep.jpg").write_bytes(street_bytes)

            stage1, stage2 = collect_samples(root)
            self.assertEqual(len(stage1), 3)
            self.assertEqual(len(stage2), 2)

    @unittest.skipUnless(HAS_REAL_ONNX_WEIGHTS, "ONNX weights not present")
    def test_real_onnx_weights_end_to_end_when_present(self) -> None:
        from backend.app.ml.pipeline import classify_street_image

        weights_dir = get_settings().weights_dir
        street_bytes = _make_synthetic_street_jpeg(flooded=True)
        solid_bytes = _make_jpeg_bytes(np.full((128, 128, 3), 120, dtype=np.uint8))

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            gradcam_out = tmp_path / "gradcam" / "real_onnx.jpg"
            result = classify_street_image(
                street_bytes,
                gradcam_out_path=gradcam_out,
                weights_dir=weights_dir,
            )

            self.assertTrue(result.is_valid)
            self.assertIsNone(result.rejection_reason)
            self.assertEqual(result.model_mode, "cbam_onnx")
            self.assertIn(result.severity_class, {"L0", "L1", "L2", "L3"})
            self.assertEqual(set(result.class_probs.keys()), {"L0", "L1", "L2", "L3"})
            self.assertAlmostEqual(sum(result.class_probs.values()), 1.0, places=2)
            self.assertGreaterEqual(result.visual_score, 0.0)
            self.assertLessEqual(result.visual_score, 1.0)
            self.assertTrue(gradcam_out.exists())
            self.assertEqual(Path(result.gradcam_path), gradcam_out)

            rejected_out = tmp_path / "gradcam" / "rejected.jpg"
            rejected = classify_street_image(
                solid_bytes,
                gradcam_out_path=rejected_out,
                weights_dir=weights_dir,
            )
            self.assertFalse(rejected.is_valid)
            self.assertIsNotNone(rejected.rejection_reason)
            self.assertEqual(rejected.gradcam_path, "")
            self.assertFalse(rejected_out.exists())

    def test_decode_rejects_transparent_cutout_and_extreme_aspect_and_applies_exif(self) -> None:
        from backend.app.ml.relevance_filter import decode_image_rgb, preprocess_for_model

        # 1. RGBA cutout (>15% pixels with alpha < 250) must be rejected
        rgba = Image.new("RGBA", (200, 200), (0, 0, 0, 0))
        draw = ImageDraw.Draw(rgba)
        draw.rectangle([40, 40, 160, 160], fill=(180, 120, 60, 255))
        buf_rgba = io.BytesIO()
        rgba.save(buf_rgba, format="PNG")
        arr_rgba, reason_rgba = decode_image_rgb(buf_rgba.getvalue())
        self.assertIsNone(arr_rgba)
        self.assertIn("transparent", reason_rgba.lower())

        # 2. Extreme aspect ratio banner (1200x200 -> 6.0 > 4.0) must be rejected
        banner = np.full((200, 1200, 3), 80, dtype=np.uint8)
        banner[:, ::2] = 180
        arr_banner, reason_banner = decode_image_rgb(_make_jpeg_bytes(banner))
        self.assertIsNone(arr_banner)
        self.assertIn("aspect", reason_banner.lower())

        # 3. EXIF Orientation=6 (90 CW stored portrait as 160x100 rotated -> 100x160 displayed)
        base = Image.new("RGB", (160, 100), (120, 140, 160))
        ImageDraw.Draw(base).rectangle([0, 0, 160, 50], fill=(40, 60, 80))
        exif = base.getexif()
        exif[274] = 6
        buf_exif = io.BytesIO()
        base.save(buf_exif, format="JPEG", exif=exif)
        arr_exif, reason_exif = decode_image_rgb(buf_exif.getvalue())
        self.assertIsNotNone(arr_exif, msg=reason_exif)
        self.assertEqual(arr_exif.shape[:2], (160, 100))

        # 4. Aspect-preserving pad produces black borders and [0, 1] float32 (1, 224, 224, 3)
        wide = np.full((100, 200, 3), 200, dtype=np.uint8)
        tensor = preprocess_for_model(wide)
        self.assertEqual(tensor.shape, (1, 224, 224, 3))
        self.assertEqual(tensor.dtype, np.float32)
        self.assertAlmostEqual(float(tensor[0, 0, 0, 0]), 0.0, places=5)
        self.assertGreater(float(tensor[0, 112, 112, 0]), 0.7)

    def test_validate_upload_uses_metadata_calibration_and_cached_onnx_session(self) -> None:
        import json
        from backend.app.ml import relevance_filter

        with tempfile.TemporaryDirectory() as tmp:
            wdir = Path(tmp)
            (wdir / "stage1_relevance.onnx").write_bytes(b"fake-onnx")
            (wdir / "model_metadata.json").write_text(
                json.dumps({"stage1_threshold": 0.75, "stage1_temperature": 2.0}),
                encoding="utf-8",
            )
            relevance_filter._get_onnx_session.cache_clear()

            mock_session = MagicMock()
            mock_session.get_inputs.return_value = [MagicMock(name="input_0")]
            mock_session.get_inputs.return_value[0].name = "input_0"
            # Raw prob 0.73 -> logit ~0.9946 -> /2.0 = 0.4973 -> sigmoid ~0.6218 < 0.75 -> reject
            mock_session.run.return_value = [np.array([[0.73]], dtype=np.float32)]

            street_bytes = _make_synthetic_street_jpeg(flooded=True)
            with patch("backend.app.ml.relevance_filter.ort.InferenceSession", return_value=mock_session) as ctor:
                ok1, reason1 = relevance_filter.validate_upload(street_bytes, weights_dir=wdir)
                ok2, _ = relevance_filter.validate_upload(street_bytes, weights_dir=wdir)
                self.assertEqual(ctor.call_count, 1)

            self.assertFalse(ok1)
            self.assertIn("rejected", reason1.lower())
            self.assertFalse(ok2)

    def test_pipeline_rejects_transparent_cutout_without_running_stage2_or_writing_gradcam(self) -> None:
        from backend.app.ml.pipeline import classify_street_image

        rgba = Image.new("RGBA", (200, 200), (0, 0, 0, 0))
        ImageDraw.Draw(rgba).rectangle([50, 50, 150, 150], fill=(210, 160, 90, 255))
        buf = io.BytesIO()
        rgba.save(buf, format="PNG")

        with tempfile.TemporaryDirectory() as tmp:
            gradcam_out = Path(tmp) / "cutout_cam.png"
            res = classify_street_image(buf.getvalue(), gradcam_out, weights_dir=Path(tmp))

            self.assertFalse(res.is_valid)
            self.assertIn("transparent", (res.rejection_reason or "").lower())
            self.assertEqual(res.gradcam_path, "")
            self.assertFalse(gradcam_out.exists())

    def test_pipeline_wires_settings_stage1_threshold_when_weights_dir_is_none(self) -> None:
        from backend.app.config import Settings
        from backend.app.ml.pipeline import classify_street_image

        street_bytes = _make_synthetic_street_jpeg(flooded=True)
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            mock_settings = Settings(weights_dir=tmp_path, stage1_threshold=0.88)
            gradcam_out = tmp_path / "cam.png"
            with (
                patch("backend.app.ml.pipeline.get_settings", return_value=mock_settings),
                patch("backend.app.ml.pipeline.validate_upload", return_value=(False, "rejected")) as mock_val,
            ):
                res = classify_street_image(street_bytes, gradcam_out)

            self.assertFalse(res.is_valid)
            mock_val.assert_called_once_with(street_bytes, weights_dir=tmp_path, threshold=0.88)


if __name__ == "__main__":
    unittest.main()
