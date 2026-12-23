"""Tests for Colab dataset sorting, validation, and zip staging."""

from __future__ import annotations

import io
from pathlib import Path
import tempfile
import unittest
import zipfile

from PIL import Image


def _make_jpeg_bytes(color: tuple[int, int, int] = (80, 110, 140), size: tuple[int, int] = (32, 32)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="JPEG", quality=90)
    return buf.getvalue()


class TestPrepareColabDataset(unittest.TestCase):
    """Verify 5-class mapping, corrupt-image filtering, prefixing, parquet extraction, and zip staging."""

    def test_maps_taxonomy_prefixes_skips_corrupt_and_builds_summary_zip(self) -> None:
        from backend.scripts.prepare_colab_dataset import prepare_dataset

        valid_jpg = _make_jpeg_bytes()

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            flooded_dir = tmp_path / "flooded_cars" / "upscaled_images"
            for lvl in ("Level0", "Level1", "Level2", "Level3", "Level4"):
                (flooded_dir / lvl).mkdir(parents=True)

            (flooded_dir / "Level0" / "a.jpg").write_bytes(valid_jpg)
            (flooded_dir / "Level0" / "corrupt.jpg").write_bytes(b"not-a-valid-jpeg")
            (flooded_dir / "Level1" / "b.jpg").write_bytes(valid_jpg)
            (flooded_dir / "Level2" / "c.jpg").write_bytes(valid_jpg)
            # Same filename across Level3 and Level4 must not collide
            (flooded_dir / "Level3" / "same.jpg").write_bytes(valid_jpg)
            (flooded_dir / "Level4" / "same.jpg").write_bytes(valid_jpg)

            alley_dir = tmp_path / "archive" / "AlleyFloodNet"
            (alley_dir / "flood_train_" / "non_flooded").mkdir(parents=True)
            (alley_dir / "flood_test_" / "non_flooded").mkdir(parents=True)
            # Flooded folders in AlleyFloodNet lack depth labels and must be ignored
            (alley_dir / "flood_train_" / "flooded").mkdir(parents=True)
            (alley_dir / "flood_train_" / "flooded" / "ignore.jpg").write_bytes(valid_jpg)

            (alley_dir / "flood_train_" / "non_flooded" / "shared.jpg").write_bytes(valid_jpg)
            (alley_dir / "flood_test_" / "non_flooded" / "shared.jpg").write_bytes(valid_jpg)
            (alley_dir / "flood_test_" / "non_flooded" / "bad.jpg").write_bytes(b"corrupt")

            # Tiny parquet with 2 Indoor (label=0), 1 corrupt Indoor, and 2 Outdoor (label=1)
            import pyarrow as pa
            import pyarrow.parquet as pq

            parquet_path = tmp_path / "0000.parquet"
            rows = [
                {"image": {"bytes": valid_jpg, "path": "in1.jpg"}, "label": 0},
                {"image": {"bytes": b"broken-bytes", "path": "in_bad.jpg"}, "label": 0},
                {"image": {"bytes": valid_jpg, "path": "in2.jpg"}, "label": 0},
                {"image": {"bytes": valid_jpg, "path": "out1.jpg"}, "label": 1},
                {"image": {"bytes": valid_jpg, "path": "out2.jpg"}, "label": 1},
            ]
            schema = pa.schema(
                [
                    ("image", pa.struct([("bytes", pa.binary()), ("path", pa.string())])),
                    ("label", pa.int64()),
                ]
            )
            pq.write_table(pa.Table.from_pylist(rows, schema=schema), parquet_path)

            out_dir = tmp_path / "waterlogging_dataset"
            zip_path = tmp_path / "waterlogging_dataset.zip"

            result = prepare_dataset(
                flooded_cars_dir=flooded_dir,
                alley_flood_dir=alley_dir,
                parquet_path=parquet_path,
                output_dir=out_dir,
                max_indoor=10,
                zip_path=zip_path,
            )

            self.assertEqual(
                result["counts"],
                {
                    "Invalid/NonStreet": 2,
                    "L0_Dry": 3,
                    "L1_Low": 1,
                    "L2_Mod": 1,
                    "L3_Severe": 2,
                },
            )
            self.assertEqual(result["skipped_corrupt"]["flooded_cars"], 1)
            self.assertEqual(result["skipped_corrupt"]["alley_floodnet"], 1)
            self.assertEqual(result["skipped_corrupt"]["parquet_indoor"], 1)

            l0_files = sorted(p.name for p in (out_dir / "L0_Dry").iterdir())
            self.assertEqual(len(l0_files), 3)
            self.assertTrue(any(name.startswith("sturm_") for name in l0_files))
            self.assertEqual(sum(1 for name in l0_files if name.startswith("alley_")), 2)

            l3_files = sorted(p.name for p in (out_dir / "L3_Severe").iterdir())
            self.assertEqual(len(l3_files), 2)
            self.assertTrue(all(name.startswith("sturm_") for name in l3_files))

            indoor_files = sorted(p.name for p in (out_dir / "Invalid" / "NonStreet").iterdir())
            self.assertEqual(len(indoor_files), 2)
            self.assertTrue(all(name.startswith("indoor_") for name in indoor_files))

            summary_file = out_dir / "DATASET_SUMMARY.txt"
            self.assertTrue(summary_file.exists())
            summary_text = summary_file.read_text(encoding="utf-8")
            self.assertIn("L0_Dry: 3", summary_text)
            self.assertIn("Invalid/NonStreet: 2", summary_text)

            self.assertTrue(zip_path.exists())
            with zipfile.ZipFile(zip_path, "r") as zf:
                names = set(zf.namelist())
                self.assertIn("DATASET_SUMMARY.txt", names)
                self.assertTrue(any(n.startswith("Invalid/NonStreet/indoor_") for n in names))
                self.assertTrue(any(n.startswith("L3_Severe/sturm_") for n in names))

    def test_stages_five_ood_negative_buckets_dark_streets_and_deduplicates_bytes(self) -> None:
        from backend.scripts.prepare_colab_dataset import prepare_dataset

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ood_dir = tmp_path / "ood_negatives"
            for idx, bucket in enumerate(("indoor", "nature", "cutout", "object", "bucket", "screenshot")):
                bdir = ood_dir / bucket
                bdir.mkdir(parents=True)
                img_bytes = _make_jpeg_bytes(color=(30 + idx * 35, 60, 120), size=(64, 64))
                (bdir / f"sample_{idx}.jpg").write_bytes(img_bytes)
            # Duplicate byte payload inside nature should be deduplicated
            dup_bytes = _make_jpeg_bytes(color=(65, 60, 120), size=(64, 64))
            (ood_dir / "nature" / "sample_dup.jpg").write_bytes(dup_bytes)

            dark_dir = tmp_path / "dark_streets"
            (dark_dir / "L0_Dry").mkdir(parents=True)
            (dark_dir / "L0_Dry" / "rain_road_01.jpg").write_bytes(
                _make_jpeg_bytes(color=(35, 40, 48), size=(64, 64))
            )
            (dark_dir / "L1_Low").mkdir(parents=True)
            (dark_dir / "L1_Low" / "night_road_01.jpg").write_bytes(
                _make_jpeg_bytes(color=(25, 28, 35), size=(64, 64))
            )

            out_dir = tmp_path / "out_ds"
            res = prepare_dataset(
                flooded_cars_dir=None,
                alley_flood_dir=None,
                parquet_path=None,
                output_dir=out_dir,
                ood_negatives_dir=ood_dir,
                dark_street_dir=dark_dir,
                deduplicate=True,
            )

            self.assertEqual(res["counts"]["Invalid/NonStreet"], 6)
            self.assertEqual(res["counts"]["L0_Dry"], 1)
            self.assertEqual(res["counts"]["L1_Low"], 1)
            self.assertGreaterEqual(res["dedup_skipped"], 1)
            self.assertEqual(
                res["ood_bucket_counts"],
                {"indoor": 1, "nature": 1, "cutout": 1, "object": 1, "bucket": 1, "screenshot": 1},
            )
            summary_text = (out_dir / "DATASET_SUMMARY.txt").read_text(encoding="utf-8")
            self.assertIn("Deduplicated Skipped:", summary_text)
            self.assertIn("OOD Negative Buckets:", summary_text)


if __name__ == "__main__":
    unittest.main()
