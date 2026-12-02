"""Prepare the 5-class Colab training dataset and Desktop zip from Downloads sources."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import io
import json
from pathlib import Path
import shutil
import zipfile

from PIL import Image

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
TAXONOMY_DIRS = ("Invalid/NonStreet", "L0_Dry", "L1_Low", "L2_Mod", "L3_Severe")
FLOODED_CARS_MAP = {
    "Level0": "L0_Dry",
    "Level1": "L1_Low",
    "Level2": "L2_Mod",
    "Level3": "L3_Severe",
    "Level4": "L3_Severe",
}
ALLEY_NON_FLOODED_SPLITS = (
    ("flood_train_/non_flooded", "alley_train_"),
    ("flood_test_/non_flooded", "alley_test_"),
)


def _validate_image_file(path: Path) -> bool:
    try:
        with Image.open(path) as img:
            img.load()
        return True
    except Exception:
        return False


def _validate_image_bytes(raw: bytes) -> str | None:
    try:
        with Image.open(io.BytesIO(raw)) as img:
            img.load()
            fmt = (img.format or "JPEG").lower()
        return "jpg" if fmt == "jpeg" else fmt
    except Exception:
        return None


def _unique_dest(dest_dir: Path, filename: str) -> Path:
    candidate = dest_dir / filename
    if not candidate.exists():
        return candidate
    stem, suffix = Path(filename).stem, Path(filename).suffix
    idx = 1
    while True:
        alt = dest_dir / f"{stem}_{idx}{suffix}"
        if not alt.exists():
            return alt
        idx += 1


def _copy_valid_folder(src_dir: Path, dest_dir: Path, prefix: str) -> tuple[int, int]:
    if not src_dir.exists():
        return 0, 0
    copied = 0
    skipped = 0
    for src in sorted(src_dir.rglob("*")):
        if not src.is_file() or src.suffix.lower() not in IMAGE_EXTS:
            continue
        if not _validate_image_file(src):
            skipped += 1
            continue
        dest = _unique_dest(dest_dir, f"{prefix}{src.name}")
        shutil.copy2(src, dest)
        copied += 1
    return copied, skipped


def _resolve_indoor_label(schema_metadata: dict[bytes, bytes] | None) -> int:
    if not schema_metadata:
        return 0
    raw_hf = schema_metadata.get(b"huggingface")
    if not raw_hf:
        return 0
    try:
        info = json.loads(raw_hf.decode("utf-8"))
        names = info["info"]["features"]["label"]["names"]
        for idx, name in enumerate(names):
            if str(name).strip().lower() == "indoor":
                return idx
    except Exception:
        pass
    return 0


def _extract_parquet_indoor(
    parquet_path: Path | None, dest_dir: Path, max_indoor: int
) -> tuple[int, int, str]:
    if parquet_path is None or not parquet_path.exists() or max_indoor <= 0:
        return 0, 0, "skipped (parquet file not provided or missing)"
    try:
        import pyarrow.parquet as pq
    except ImportError as exc:
        return 0, 0, f"skipped (pyarrow unavailable: {exc})"

    pf = pq.ParquetFile(parquet_path)
    indoor_label = _resolve_indoor_label(pf.schema_arrow.metadata)
    extracted = 0
    skipped = 0

    for rg_idx in range(pf.metadata.num_row_groups):
        if extracted >= max_indoor:
            break
        table = pf.read_row_group(rg_idx, columns=["image", "label"])
        images = table["image"].to_pylist()
        labels = table["label"].to_pylist()
        for img_item, label in zip(images, labels):
            if extracted >= max_indoor:
                break
            if label != indoor_label:
                continue
            raw = img_item.get("bytes") if isinstance(img_item, dict) else img_item
            if not isinstance(raw, (bytes, bytearray)):
                skipped += 1
                continue
            ext = _validate_image_bytes(bytes(raw))
            if ext is None:
                skipped += 1
                continue
            out_file = _unique_dest(dest_dir, f"indoor_{extracted:05d}.{ext}")
            out_file.write_bytes(raw)
            extracted += 1

    status = f"ok (extracted {extracted} Indoor rows from {parquet_path.name}, label={indoor_label})"
    return extracted, skipped, status


def _write_zip(output_dir: Path, zip_path: Path) -> int:
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=1) as zf:
        for path in sorted(output_dir.rglob("*")):
            if path.is_file():
                zf.write(path, arcname=path.relative_to(output_dir).as_posix())
    return zip_path.stat().st_size


def prepare_dataset(
    flooded_cars_dir: Path | None,
    alley_flood_dir: Path | None,
    parquet_path: Path | None,
    output_dir: Path,
    max_indoor: int = 2000,
    zip_path: Path | None = None,
    clean_output: bool = True,
) -> dict:
    """Sort, validate, summarize, and optionally zip the 5-class Colab dataset."""
    if clean_output and output_dir.exists():
        shutil.rmtree(output_dir)

    for rel_dir in TAXONOMY_DIRS:
        (output_dir / rel_dir).mkdir(parents=True, exist_ok=True)

    counts = {rel_dir: 0 for rel_dir in TAXONOMY_DIRS}
    skipped_corrupt = {"flooded_cars": 0, "alley_floodnet": 0, "parquet_indoor": 0}

    if flooded_cars_dir is not None and flooded_cars_dir.exists():
        for level_name, target_class in FLOODED_CARS_MAP.items():
            copied, skipped = _copy_valid_folder(
                flooded_cars_dir / level_name,
                output_dir / target_class,
                prefix=f"sturm_{level_name}_",
            )
            counts[target_class] += copied
            skipped_corrupt["flooded_cars"] += skipped

    if alley_flood_dir is not None and alley_flood_dir.exists():
        for rel_sub, prefix in ALLEY_NON_FLOODED_SPLITS:
            copied, skipped = _copy_valid_folder(
                alley_flood_dir / rel_sub,
                output_dir / "L0_Dry",
                prefix=prefix,
            )
            counts["L0_Dry"] += copied
            skipped_corrupt["alley_floodnet"] += skipped

    indoor_ok, indoor_bad, parquet_status = _extract_parquet_indoor(
        parquet_path, output_dir / "Invalid" / "NonStreet", max_indoor=max_indoor
    )
    counts["Invalid/NonStreet"] += indoor_ok
    skipped_corrupt["parquet_indoor"] += indoor_bad

    total_valid_street = sum(counts[c] for c in ("L0_Dry", "L1_Low", "L2_Mod", "L3_Severe"))
    total_all = counts["Invalid/NonStreet"] + total_valid_street
    summary_lines = [
        "Waterlogging Severity Colab Dataset Summary",
        f"Generated (UTC): {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')}",
        f"Output Directory: {output_dir}",
        "",
        "Class Counts:",
        f"  Invalid/NonStreet: {counts['Invalid/NonStreet']}",
        f"  L0_Dry: {counts['L0_Dry']}",
        f"  L1_Low: {counts['L1_Low']}",
        f"  L2_Mod: {counts['L2_Mod']}",
        f"  L3_Severe: {counts['L3_Severe']}",
        "",
        f"Stage 1 Valid_Street Total: {total_valid_street}",
        f"Total Staged Images: {total_all}",
        f"Parquet Status: {parquet_status}",
        f"Skipped Corrupt Images: {skipped_corrupt}",
    ]
    summary_path = output_dir / "DATASET_SUMMARY.txt"
    summary_path.write_text("\n".join(summary_lines) + "\n", encoding="utf-8")

    zip_size_bytes = _write_zip(output_dir, zip_path) if zip_path is not None else 0
    return {
        "counts": counts,
        "skipped_corrupt": skipped_corrupt,
        "parquet_status": parquet_status,
        "summary_path": summary_path,
        "zip_path": zip_path,
        "zip_size_bytes": zip_size_bytes,
    }


def main() -> None:
    downloads_default = Path.home() / "Downloads"
    desktop_default = Path.home() / "OneDrive" / "Desktop"
    if not desktop_default.exists():
        desktop_default = Path.home() / "Desktop"

    parser = argparse.ArgumentParser(description="Prepare 5-class waterlogging dataset for Colab.")
    parser.add_argument(
        "--flooded-cars-dir",
        type=Path,
        default=downloads_default / "flooded_cars" / "upscaled_images",
    )
    parser.add_argument(
        "--alley-flood-dir",
        type=Path,
        default=downloads_default / "archive" / "AlleyFloodNet",
    )
    parser.add_argument(
        "--parquet-path",
        type=Path,
        default=downloads_default / "0000.parquet",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=desktop_default / "waterlogging_dataset",
    )
    parser.add_argument(
        "--zip-path",
        type=Path,
        default=desktop_default / "waterlogging_dataset.zip",
    )
    parser.add_argument("--max-indoor", type=int, default=2000)
    args = parser.parse_args()

    result = prepare_dataset(
        flooded_cars_dir=args.flooded_cars_dir,
        alley_flood_dir=args.alley_flood_dir,
        parquet_path=args.parquet_path,
        output_dir=args.output_dir,
        max_indoor=args.max_indoor,
        zip_path=args.zip_path,
    )
    print(json.dumps({**result, "summary_path": str(result["summary_path"]), "zip_path": str(result["zip_path"])}, indent=2))


if __name__ == "__main__":
    main()
