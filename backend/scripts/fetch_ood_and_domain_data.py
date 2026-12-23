"""Stream un-gated HuggingFace OOD/street buckets and ingest Mendeley FloodDET."""

from __future__ import annotations

import argparse
from collections.abc import Sequence
import hashlib
import io
import json
from pathlib import Path
from typing import Any
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import zipfile

from PIL import Image, ImageStat

FLOODDET_ZIP_API = "https://data.mendeley.com/api/datasets-v2/datasets/px48m7vwvf/zip?version=3"
COCO_OBJECT_CATEGORIES = frozenset({0, 39, 41, 45, 56, 63, 71})
COCO_WATER_CATEGORIES = frozenset({39, 41, 45, 71})
PLACES_NATURE_IDS = frozenset({36, 150, 151, 152, 232, 233, 279})
PLACES_WATER_IDS = frozenset({45, 48, 243, 325, 326})

DATASET_SPECS: dict[str, dict[str, Any]] = {
    "indoor": {
        "repo": "FatimaSaadNaik/indoor-scenes-dataset",
        "split": "train",
        "cap": 800,
        "prefix": "indoor",
    },
    "nature": {
        "repo": "mertcobanov/nature-dataset",
        "split": "train",
        "cap": 400,
        "prefix": "nature",
    },
    "places": {
        "repo": "dpdl-benchmark/Places365-Validation",
        "fallback_repo": "ljnlonoljpiljm/places365-256px",
        "split": "train",
        "nature_ids": sorted(PLACES_NATURE_IDS),
        "bucket_ids": sorted(PLACES_WATER_IDS),
        "nature_cap": 400,
        "bucket_cap": 500,
    },
    "food_cutout": {
        "repo": "ethz/food101",
        "split": "train",
        "cap": 350,
        "prefix": "cutout",
    },
    "coco": {
        "repo": "finedet/coco2017",
        "split": "train",
        "object_cap": 300,
        "studio_cutout_cap": 250,
        "bucket_cap": 200,
        "object_categories": sorted(COCO_OBJECT_CATEGORIES),
        "water_categories": sorted(COCO_WATER_CATEGORIES),
    },
    "screenshot": {
        "repo": "HuggingFaceM4/WebSight",
        "config": "v0.2",
        "split": "train",
        "cap": 600,
        "prefix": "screenshot",
    },
    "dark_streets": {
        "repo": "8bits-ai/ZOD-Mini-2D-Road-Scenes",
        "split": "train",
        "image_col": "jpg",
        "max_luma": 100.0,
        "cap": 700,
    },
}


def resolve_invalid_dir(dataset_root: Path) -> Path:
    """Resolve `Invalid_NonStreet` if present, otherwise `Invalid/NonStreet`."""
    flat = dataset_root / "Invalid_NonStreet"
    if flat.exists():
        return flat
    nested = dataset_root / "Invalid" / "NonStreet"
    nested.mkdir(parents=True, exist_ok=True)
    return nested


def index_existing_hashes(dataset_root: Path) -> set[str]:
    """Hash all existing image files under `dataset_root` for deduplication."""
    hashes: set[str] = set()
    if not dataset_root.exists():
        return hashes
    exts = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
    for path in dataset_root.rglob("*"):
        if path.is_file() and path.suffix.lower() in exts:
            hashes.add(hashlib.sha256(path.read_bytes()).hexdigest())
    return hashes


def _encode_jpeg_bytes(image: Image.Image) -> bytes:
    """Convert any PIL image cleanly onto opaque white RGB and encode as JPEG."""
    if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
        rgba = image.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        rgb = Image.alpha_composite(bg, rgba).convert("RGB")
    else:
        rgb = image.convert("RGB")
    buf = io.BytesIO()
    rgb.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def _save_unique_image(
    dest_dir: Path,
    filename: str,
    raw_or_img: bytes | Image.Image,
    seen_hashes: set[str] | None = None,
) -> bool:
    """Validate, deduplicate by SHA-256, and save JPEG bytes to `dest_dir/filename`."""
    try:
        if isinstance(raw_or_img, Image.Image):
            payload = _encode_jpeg_bytes(raw_or_img)
        else:
            with Image.open(io.BytesIO(raw_or_img)) as opened:
                opened.load()
                payload = _encode_jpeg_bytes(opened)
    except Exception:
        return False

    digest = hashlib.sha256(payload).hexdigest()
    if seen_hashes is not None:
        if digest in seen_hashes:
            return False
        seen_hashes.add(digest)

    dest_dir.mkdir(parents=True, exist_ok=True)
    out_path = dest_dir / filename
    idx = 1
    while out_path.exists():
        out_path = dest_dir / f"{Path(filename).stem}_{idx}{Path(filename).suffix}"
        idx += 1
    out_path.write_bytes(payload)
    return True


def map_flooddet_category_to_class(category_ids: Sequence[int]) -> str | None:
    """Map FloodDET 45-class MS COCO category IDs (`1..45`) to `L0_Dry..L3_Severe`."""
    if not category_ids:
        return None
    submersion_levels = [
        (int(cid) - 1) % 11
        for cid in category_ids
        if 1 <= int(cid) <= 44
    ]
    if submersion_levels:
        max_lvl = max(submersion_levels)
        if max_lvl == 0:
            return "L0_Dry"
        if max_lvl <= 2:
            return "L1_Low"
        if max_lvl <= 4:
            return "L2_Mod"
        return "L3_Severe"
    if any(int(cid) == 45 for cid in category_ids):
        return "L1_Low"
    return None


def fetch_flooddet_zip(dest_zip: Path, timeout: float = 60.0) -> Path:
    """Resolve direct S3 archive URL from Mendeley public API and download `FloodDET` zip."""
    req = Request(FLOODDET_ZIP_API, headers={"User-Agent": "Mozilla/5.0"})
    with urlopen(req, timeout=timeout) as resp:
        meta = json.loads(resp.read().decode("utf-8"))
    zip_url = meta.get("url")
    if not zip_url:
        raise RuntimeError(f"Mendeley API did not return a download url: {meta}")

    dest_zip.parent.mkdir(parents=True, exist_ok=True)
    dl_req = Request(zip_url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urlopen(dl_req, timeout=max(timeout, 120.0)) as resp, dest_zip.open("wb") as fout:
            while True:
                chunk = resp.read(1024 * 1024)
                if not chunk:
                    break
                fout.write(chunk)
    except HTTPError as exc:
        if exc.code == 403:
            raise RuntimeError(
                "Mendeley FloodDET archive returned HTTP 403 (S3 AccessDenied / Cloudflare challenge). "
                "Download FloodDET.zip manually from https://data.mendeley.com/datasets/px48m7vwvf/3 "
                "and re-run with --flooddet-zip <path-to-FloodDET.zip>."
            ) from exc
        raise
    return dest_zip


def extract_flooddet_from_zip(
    zip_path: Path,
    dataset_root: Path,
    seen_hashes: set[str] | None = None,
    limit: int | None = None,
) -> dict[str, int]:
    """Extract MS COCO-annotated FloodDET archive into `L0_Dry..L3_Severe` with dedup."""
    counts: dict[str, int] = {
        "L0_Dry": 0,
        "L1_Low": 0,
        "L2_Mod": 0,
        "L3_Severe": 0,
        "dedup_skipped": 0,
        "skipped": 0,
    }
    hashes = seen_hashes if seen_hashes is not None else index_existing_hashes(dataset_root)
    saved_total = 0

    with zipfile.ZipFile(zip_path, "r") as zf:
        members = zf.namelist()
        by_basename: dict[str, str] = {}
        for name in members:
            base = Path(name).name.lower()
            if base and base not in by_basename:
                by_basename[base] = name

        json_members = [m for m in members if m.lower().endswith(".json")]
        for jm in sorted(json_members):
            try:
                coco = json.loads(zf.read(jm).decode("utf-8"))
            except Exception:
                continue
            images_list = coco.get("images")
            ann_list = coco.get("annotations")
            if not isinstance(images_list, list) or not isinstance(ann_list, list):
                continue

            cats_by_img: dict[int, list[int]] = {}
            for ann in ann_list:
                img_id = ann.get("image_id")
                cid = ann.get("category_id")
                if img_id is not None and cid is not None:
                    cats_by_img.setdefault(int(img_id), []).append(int(cid))

            for img_entry in images_list:
                if limit is not None and saved_total >= limit:
                    return counts
                img_id = img_entry.get("id")
                file_name = str(img_entry.get("file_name") or "")
                target_class = map_flooddet_category_to_class(cats_by_img.get(int(img_id), []))
                if target_class is None or not file_name:
                    counts["skipped"] += 1
                    continue

                zip_member = next(
                    (
                        cand
                        for cand in members
                        if cand.endswith(file_name) or cand.endswith("/" + file_name)
                    ),
                    None,
                )
                if zip_member is None:
                    zip_member = by_basename.get(Path(file_name).name.lower())
                if zip_member is None:
                    counts["skipped"] += 1
                    continue

                raw = zf.read(zip_member)
                stem = Path(file_name).stem.replace(" ", "_")
                try:
                    ok = _save_unique_image(
                        dataset_root / target_class,
                        f"flooddet_{stem}.jpg",
                        raw,
                        hashes,
                    )
                except Exception:
                    counts["skipped"] += 1
                    continue
                if ok:
                    counts[target_class] += 1
                    saved_total += 1
                else:
                    counts["dedup_skipped"] += 1
    return counts


def make_studio_cutout(
    crop_img: Image.Image,
    bg_color: tuple[int, int, int] = (255, 255, 255),
    canvas_size: tuple[int, int] = (320, 320),
) -> Image.Image:
    """Place a tight object crop centered on a flat studio backdrop (`1:1` RGB)."""
    canvas = Image.new("RGB", canvas_size, bg_color)
    rgb = crop_img.convert("RGB")
    max_w = max(32, int(canvas_size[0] * 0.72))
    max_h = max(32, int(canvas_size[1] * 0.72))
    rgb.thumbnail((max_w, max_h), Image.Resampling.BILINEAR)
    offset_x = (canvas_size[0] - rgb.width) // 2
    offset_y = (canvas_size[1] - rgb.height) // 2
    canvas.paste(rgb, (offset_x, offset_y))
    return canvas


def _pil_from_row_field(val: Any) -> Image.Image | None:
    if isinstance(val, Image.Image):
        return val
    if isinstance(val, dict) and val.get("bytes"):
        return Image.open(io.BytesIO(val["bytes"]))
    if isinstance(val, (bytes, bytearray)):
        return Image.open(io.BytesIO(val))
    return None


def _mean_luma(image: Image.Image) -> float:
    """Compute mean grayscale luminance (`0..255`) cheaply via 64x64 thumbnail."""
    thumb = image.convert("L").resize((64, 64), Image.Resampling.BILINEAR)
    return float(ImageStat.Stat(thumb).mean[0])


def _select_dark_street_prefix(row: dict[str, Any], image: Image.Image, max_luma: float) -> str | None:
    """Filter BDD-annotated rows by scene/weather or unlabelled road frames by luminance."""
    has_bdd_meta = any(row.get(k) is not None for k in ("scene", "timeofday", "weather"))
    if has_bdd_meta:
        if str(row.get("scene") or "").strip().lower() != "city street":
            return None
        tod = str(row.get("timeofday") or "").strip().lower()
        weather = str(row.get("weather") or "").strip().lower()
        if tod == "night":
            return "dark"
        if weather == "rainy":
            return "rain"
        return None
    return "dark" if _mean_luma(image) <= max_luma else None


def stream_hf_buckets(
    dataset_root: Path,
    limit_per_bucket: int | None = None,
    seen_hashes: set[str] | None = None,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Stream balanced OOD negatives, synthetic COCO cutouts, and dark/rainy city streets."""
    planned_buckets = ["indoor", "nature", "cutout", "object", "bucket", "screenshot", "dark_streets"]
    if dry_run:
        return {
            "dry_run": True,
            "planned_buckets": planned_buckets,
            "specs": DATASET_SPECS,
        }

    # ponytail: Lazy import keeps unit tests & offline CLI fast without requiring Colab `datasets` locally.
    from datasets import load_dataset

    hashes = seen_hashes if seen_hashes is not None else index_existing_hashes(dataset_root)
    invalid_dir = resolve_invalid_dir(dataset_root)
    l0_dir = dataset_root / "L0_Dry"
    counts: dict[str, int] = {name: 0 for name in planned_buckets}
    counts["rain_streets"] = 0

    def cap_for(default_cap: int) -> int:
        return min(default_cap, limit_per_bucket) if limit_per_bucket is not None else default_cap

    # 1. Indoor rooms
    indoor_cap = cap_for(DATASET_SPECS["indoor"]["cap"])
    for idx, row in enumerate(load_dataset(DATASET_SPECS["indoor"]["repo"], split="train", streaming=True)):
        if counts["indoor"] >= indoor_cap:
            break
        img = _pil_from_row_field(row.get("image"))
        if img and _save_unique_image(invalid_dir, f"indoor_mit_{idx:05d}.jpg", img, hashes):
            counts["indoor"] += 1

    # 2. Nature (ground-level nature dataset + Places365 forest/mountain classes)
    nature_cap = cap_for(DATASET_SPECS["nature"]["cap"])
    for idx, row in enumerate(load_dataset(DATASET_SPECS["nature"]["repo"], split="train", streaming=True)):
        if counts["nature"] >= nature_cap:
            break
        img = _pil_from_row_field(row.get("image"))
        if img and _save_unique_image(invalid_dir, f"nature_scene_{idx:05d}.jpg", img, hashes):
            counts["nature"] += 1

    places_spec = DATASET_SPECS["places"]
    try:
        places_ds = load_dataset(places_spec["repo"], split=places_spec["split"], streaming=True)
    except Exception:
        places_ds = load_dataset(places_spec["fallback_repo"], split=places_spec["split"], streaming=True)

    places_nat_cap = cap_for(places_spec["nature_cap"])
    places_bkt_cap = cap_for(places_spec["bucket_cap"])
    p_nat = 0
    p_bkt = 0
    for idx, row in enumerate(places_ds):
        if p_nat >= places_nat_cap and p_bkt >= places_bkt_cap:
            break
        lbl = row.get("label")
        if lbl not in PLACES_NATURE_IDS and lbl not in PLACES_WATER_IDS:
            continue
        img = _pil_from_row_field(row.get("image"))
        if not img:
            continue
        if lbl in PLACES_NATURE_IDS and p_nat < places_nat_cap:
            if _save_unique_image(invalid_dir, f"nature_places_{idx:06d}.jpg", img, hashes):
                p_nat += 1
                counts["nature"] += 1
        elif lbl in PLACES_WATER_IDS and p_bkt < places_bkt_cap:
            if _save_unique_image(invalid_dir, f"bucket_places_{idx:06d}.jpg", img, hashes):
                p_bkt += 1
                counts["bucket"] += 1

    # 3. Food plates (`cutout_`)
    food_cap = cap_for(DATASET_SPECS["food_cutout"]["cap"])
    for idx, row in enumerate(load_dataset(DATASET_SPECS["food_cutout"]["repo"], split="train", streaming=True)):
        if counts["cutout"] >= food_cap:
            break
        img = _pil_from_row_field(row.get("image"))
        if img and _save_unique_image(invalid_dir, f"cutout_food_{idx:05d}.jpg", img, hashes):
            counts["cutout"] += 1

    # 4. Tight COCO object crops + synthetic white/light-gray studio cutouts (`object_`, `cutout_`, `bucket_`)
    coco_spec = DATASET_SPECS["coco"]
    obj_cap = cap_for(coco_spec["object_cap"])
    stu_cap = cap_for(coco_spec["studio_cutout_cap"])
    coco_bkt_cap = cap_for(coco_spec["bucket_cap"])
    stu_done = 0
    coco_bkt_done = 0
    for idx, row in enumerate(load_dataset(coco_spec["repo"], split="train", streaming=True)):
        if counts["object"] >= obj_cap and stu_done >= stu_cap and coco_bkt_done >= coco_bkt_cap:
            break
        img = _pil_from_row_field(row.get("image"))
        objs = row.get("objects") or {}
        bboxes = objs.get("bbox") or []
        cats = objs.get("category") or []
        if not img or not bboxes or not cats:
            continue
        rgb = img.convert("RGB")
        for b_idx, (bbox, cid) in enumerate(zip(bboxes, cats)):
            if int(cid) not in COCO_OBJECT_CATEGORIES:
                continue
            x, y, w, h = [float(v) for v in bbox]
            if w < 32 or h < 32:
                continue
            x0, y0 = max(0, int(x)), max(0, int(y))
            x1, y1 = min(rgb.width, int(x + w)), min(rgb.height, int(y + h))
            if x1 - x0 < 32 or y1 - y0 < 32:
                continue
            crop = rgb.crop((x0, y0, x1, y1))
            if int(cid) in COCO_WATER_CATEGORIES and coco_bkt_done < coco_bkt_cap:
                if _save_unique_image(invalid_dir, f"bucket_coco{idx:05d}_crop{b_idx}.jpg", crop, hashes):
                    coco_bkt_done += 1
                    counts["bucket"] += 1
            elif counts["object"] < obj_cap:
                if _save_unique_image(invalid_dir, f"object_coco{idx:05d}_crop{b_idx}.jpg", crop, hashes):
                    counts["object"] += 1
            if stu_done < stu_cap:
                bg = (255, 255, 255) if stu_done % 2 == 0 else (236, 236, 236)
                studio = make_studio_cutout(crop, bg_color=bg)
                if _save_unique_image(invalid_dir, f"cutout_coco{idx:05d}_crop{b_idx}.jpg", studio, hashes):
                    stu_done += 1
                    counts["cutout"] += 1

    # 5. UI / Webpage screenshots (`screenshot_`)
    scr_spec = DATASET_SPECS["screenshot"]
    scr_cap = cap_for(scr_spec["cap"])
    for idx, row in enumerate(load_dataset(scr_spec["repo"], scr_spec["config"], split="train", streaming=True)):
        if counts["screenshot"] >= scr_cap:
            break
        img = _pil_from_row_field(row.get("image"))
        if img and _save_unique_image(invalid_dir, f"screenshot_web_{idx:05d}.jpg", img, hashes):
            counts["screenshot"] += 1

    # 6. Night, overcast & rainy city/road streets (`L0_Dry`)
    dark_spec = DATASET_SPECS["dark_streets"]
    bdd_cap = cap_for(dark_spec["cap"])
    max_luma = float(dark_spec.get("max_luma", 100.0))
    bdd_done = 0
    for idx, row in enumerate(load_dataset(dark_spec["repo"], split=dark_spec["split"], streaming=True)):
        if bdd_done >= bdd_cap:
            break
        img = _pil_from_row_field(row.get("jpg") or row.get("image_bytes") or row.get("image"))
        if not img:
            continue
        prefix = _select_dark_street_prefix(row, img, max_luma=max_luma)
        if not prefix:
            continue
        tag = "zod" if "jpg" in row else "bdd"
        if _save_unique_image(l0_dir, f"{prefix}_L0_Dry_{tag}{idx:05d}.jpg", img, hashes):
            bdd_done += 1
            if prefix == "dark":
                counts["dark_streets"] += 1
            else:
                counts["rain_streets"] += 1

    return {"dry_run": False, "counts": counts}


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fetch streamed HuggingFace OOD buckets and Mendeley FloodDET.")
    parser.add_argument(
        "--dataset-root",
        type=Path,
        default=Path.home() / "OneDrive" / "Desktop" / "waterlogging_dataset",
        help="Target 5-class dataset root directory.",
    )
    parser.add_argument("--limit-per-bucket", type=int, default=None, help="Optional per-bucket cap override.")
    parser.add_argument("--skip-flooddet", action="store_true", help="Skip downloading/extracting FloodDET.")
    parser.add_argument(
        "--flooddet-zip",
        type=Path,
        default=None,
        help="Optional local FloodDET.zip path to extract instead of downloading from Mendeley.",
    )
    parser.add_argument("--skip-hf", action="store_true", help="Skip HuggingFace dataset streaming.")
    parser.add_argument("--dry-run", action="store_true", help="Print planned dataset specs without network calls.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> None:
    args = _parse_args(argv)
    if args.dry_run:
        summary = stream_hf_buckets(args.dataset_root, limit_per_bucket=args.limit_per_bucket, dry_run=True)
        summary["flooddet_enabled"] = not args.skip_flooddet
        summary["flooddet_api"] = FLOODDET_ZIP_API
        print(json.dumps(summary, indent=2))
        return

    hashes = index_existing_hashes(args.dataset_root)
    if not args.skip_hf:
        hf_res = stream_hf_buckets(args.dataset_root, limit_per_bucket=args.limit_per_bucket, seen_hashes=hashes)
        print("HuggingFace streamed:", json.dumps(hf_res))
    if not args.skip_flooddet:
        if args.flooddet_zip is not None:
            fd_res = extract_flooddet_from_zip(
                args.flooddet_zip,
                args.dataset_root,
                seen_hashes=hashes,
                limit=args.limit_per_bucket,
            )
            print("FloodDET extracted:", json.dumps(fd_res))
        else:
            tmp_zip = args.dataset_root / "_tmp_flooddet.zip"
            try:
                fetch_flooddet_zip(tmp_zip)
                fd_res = extract_flooddet_from_zip(
                    tmp_zip,
                    args.dataset_root,
                    seen_hashes=hashes,
                    limit=args.limit_per_bucket,
                )
                print("FloodDET extracted:", json.dumps(fd_res))
            finally:
                tmp_zip.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
