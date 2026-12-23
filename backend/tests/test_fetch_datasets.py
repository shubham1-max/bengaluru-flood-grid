"""Unit tests for FloodDET COCO mapping, studio cutout synthesis, and HF streaming specs."""

from __future__ import annotations

import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from PIL import Image


def _jpeg_bytes(color: tuple[int, int, int], size: tuple[int, int] = (96, 96)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="JPEG", quality=90)
    return buf.getvalue()


class TestFetchOodAndDomainData(unittest.TestCase):
    def test_map_flooddet_category_to_class_handles_submersion_levels_and_class_45(self) -> None:
        from backend.scripts.fetch_ood_and_domain_data import map_flooddet_category_to_class

        # category_id 1 -> (1-1)%11 = 0 -> L0_Dry
        self.assertEqual(map_flooddet_category_to_class([1]), "L0_Dry")
        # category_id 14 -> (14-1)%11 = 2 -> L1_Low; max across boxes wins (category_id 16 -> 4 -> L2_Mod)
        self.assertEqual(map_flooddet_category_to_class([14, 16]), "L2_Mod")
        # category_id 40 -> (40-1)%11 = 6 -> L3_Severe; ignores general class 45 when 1..44 exist
        self.assertEqual(map_flooddet_category_to_class([40, 45]), "L3_Severe")
        # class 45 alone falls back to L1_Low; empty/unknown -> None
        self.assertEqual(map_flooddet_category_to_class([45]), "L1_Low")
        self.assertIsNone(map_flooddet_category_to_class([]))

    def test_extract_flooddet_from_zip_writes_taxonomy_and_deduplicates(self) -> None:
        from backend.scripts.fetch_ood_and_domain_data import extract_flooddet_from_zip

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            zpath = root / "FloodDET.zip"
            ds_root = root / "dataset"
            coco = {
                "images": [
                    {"id": 1, "file_name": "train/img_dry.jpg"},
                    {"id": 2, "file_name": "val/img_sev.jpg"},
                    {"id": 3, "file_name": "val/img_dup.jpg"},
                ],
                "annotations": [
                    {"id": 10, "image_id": 1, "category_id": 12},  # (12-1)%11=0 -> L0_Dry
                    {"id": 11, "image_id": 2, "category_id": 8},   # (8-1)%11=7 -> L3_Severe
                    {"id": 12, "image_id": 3, "category_id": 8},   # exact dup bytes of img_sev
                ],
            }
            img_dry = _jpeg_bytes((40, 45, 50))
            img_sev = _jpeg_bytes((140, 120, 95))
            with zipfile.ZipFile(zpath, "w") as zf:
                zf.writestr("FloodDET/annotations/instances_all.json", json.dumps(coco))
                zf.writestr("FloodDET/images/train/img_dry.jpg", img_dry)
                zf.writestr("FloodDET/images/val/img_sev.jpg", img_sev)
                zf.writestr("FloodDET/images/val/img_dup.jpg", img_sev)

            counts = extract_flooddet_from_zip(zpath, ds_root, seen_hashes=set())
            self.assertEqual(counts["L0_Dry"], 1)
            self.assertEqual(counts["L3_Severe"], 1)
            self.assertEqual(counts["dedup_skipped"], 1)
            self.assertEqual(len(list((ds_root / "L0_Dry").glob("flooddet_*.jpg"))), 1)
            self.assertEqual(len(list((ds_root / "L3_Severe").glob("flooddet_*.jpg"))), 1)

    def test_make_studio_cutout_and_dry_run_specs(self) -> None:
        from backend.scripts.fetch_ood_and_domain_data import (
            DATASET_SPECS,
            make_studio_cutout,
            stream_hf_buckets,
        )

        crop = Image.new("RGB", (80, 120), (190, 60, 40))
        studio = make_studio_cutout(crop, bg_color=(255, 255, 255), canvas_size=(320, 320))
        self.assertEqual(studio.size, (320, 320))
        self.assertEqual(studio.mode, "RGB")
        self.assertEqual(studio.getpixel((0, 0)), (255, 255, 255))

        self.assertEqual(DATASET_SPECS["food_cutout"]["repo"], "ethz/food101")
        self.assertEqual(DATASET_SPECS["coco"]["repo"], "finedet/coco2017")
        self.assertEqual(DATASET_SPECS["places"]["repo"], "dpdl-benchmark/Places365-Validation")
        self.assertEqual(DATASET_SPECS["dark_streets"]["repo"], "8bits-ai/ZOD-Mini-2D-Road-Scenes")

        with tempfile.TemporaryDirectory() as tmp:
            summary = stream_hf_buckets(Path(tmp), limit_per_bucket=5, dry_run=True)
            self.assertTrue(summary["dry_run"])
            self.assertIn("indoor", summary["planned_buckets"])
            self.assertIn("object", summary["planned_buckets"])

    def test_select_dark_street_prefix_supports_zod_luminance_and_bdd_metadata(self) -> None:
        from backend.scripts.fetch_ood_and_domain_data import _select_dark_street_prefix

        dark_img = Image.new("RGB", (64, 64), (35, 40, 45))
        bright_img = Image.new("RGB", (64, 64), (210, 215, 220))

        self.assertEqual(_select_dark_street_prefix({"jpg": dark_img}, dark_img, max_luma=100.0), "dark")
        self.assertIsNone(_select_dark_street_prefix({"jpg": bright_img}, bright_img, max_luma=100.0))
        self.assertEqual(
            _select_dark_street_prefix(
                {"scene": "city street", "timeofday": "daytime", "weather": "rainy"},
                bright_img,
                max_luma=100.0,
            ),
            "rain",
        )
        self.assertIsNone(
            _select_dark_street_prefix(
                {"scene": "highway", "timeofday": "night", "weather": "clear"},
                dark_img,
                max_luma=100.0,
            )
        )

    def test_stream_hf_buckets_terminates_cleanly_when_places_exhausts(self) -> None:
        from backend.scripts.fetch_ood_and_domain_data import stream_hf_buckets

        def fake_load_dataset(repo: str, *args, **kwargs):
            if repo == "dpdl-benchmark/Places365-Validation":
                return [
                    {"image": Image.new("RGB", (64, 64), (10, 90, 20)), "label": 36},
                    {"image": Image.new("RGB", (64, 64), (20, 40, 120)), "label": 45},
                ]
            if repo == "8bits-ai/ZOD-Mini-2D-Road-Scenes":
                return [
                    {"jpg": Image.new("RGB", (64, 64), (30, 35, 40))},
                    {"jpg": Image.new("RGB", (64, 64), (220, 220, 220))},
                ]
            if repo == "finedet/coco2017":
                coco_img = Image.new("RGB", (200, 200), (100, 100, 100))
                coco_img.paste(Image.new("RGB", (60, 60), (20, 90, 200)), (80, 80))
                return [
                    {
                        "image": coco_img,
                        "objects": {"bbox": [[10, 10, 60, 60], [80, 80, 60, 60]], "category": [0, 39]},
                    }
                ]
            return [{"image": Image.new("RGB", (64, 64), (120 + hash(repo) % 50, 80, 60))}]

        with tempfile.TemporaryDirectory() as tmp, patch("datasets.load_dataset", side_effect=fake_load_dataset):
            res = stream_hf_buckets(Path(tmp), limit_per_bucket=5, seen_hashes=set())
            self.assertFalse(res["dry_run"])
            self.assertEqual(res["counts"]["bucket"], 2)
            self.assertEqual(res["counts"]["dark_streets"], 1)
            self.assertEqual(res["counts"]["object"], 1)


if __name__ == "__main__":
    unittest.main()
