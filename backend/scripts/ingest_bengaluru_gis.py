"""Ingest Bengaluru DEM elevation grids and OSM road GeoJSON into SQLite terrain tables."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import sqlite3
import time
from typing import Any

import httpx
import numpy as np

from backend.app.config import BASE_DIR, get_settings
from backend.app.db.database import init_db
from backend.app.db.repository import (
    _METERS_PER_DEG_LAT,
    _point_to_polyline_distance_m,
    _validate_lat_lon,
    upsert_road_segment,
)
from backend.app.gis.dem_processor import compute_terrain_indices
from backend.app.gis.osm_snapper import snap_raster_to_segments

DEFAULT_GEOJSON_PATH = BASE_DIR / "data" / "bengaluru_osm_sample.geojson"
DEFAULT_DEM_PATH = BASE_DIR / "data" / "bengaluru_dem.npz"
OPEN_METEO_ELEVATION_URL = "https://api.open-meteo.com/v1/elevation"
OVERPASS_ENDPOINTS: tuple[str, ...] = (
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
)
_D8_NEIGHBORS: tuple[tuple[int, int], ...] = (
    (-1, -1), (-1, 0), (-1, 1),
    (0, -1),           (0, 1),
    (1, -1),  (1, 0),  (1, 1),
)


def sanitize_dem(dem: np.ndarray, nodata_value: float = -32768.0) -> np.ndarray:
    """Replace NaN, +/-inf, and nodata markers via neighbor interpolation and median fallback."""
    arr = np.asarray(dem, dtype=np.float64)
    if arr.ndim != 2 or arr.shape[0] == 0 or arr.shape[1] == 0:
        raise ValueError("DEM must be a non-empty 2D array.")

    invalid = ~np.isfinite(arr)
    if np.isfinite(nodata_value):
        invalid |= np.isclose(arr, float(nodata_value), atol=1e-6)

    if not np.any(invalid):
        return arr.copy()
    if np.all(invalid):
        raise ValueError("DEM contains no valid finite elevation values.")

    out = arr.copy()
    valid_mask = ~invalid
    median_val = float(np.median(arr[valid_mask]))
    rows, cols = out.shape

    # ponytail: iterative 8-neighbor mean fill handles isolated nodata cells and small gaps
    # without needing scipy; remaining deep-interior voids fall back to global DEM median.
    for _ in range(6):
        pending = np.argwhere(~valid_mask)
        if len(pending) == 0:
            break
        updates: list[tuple[int, int, float]] = []
        for r, c in pending:
            r_int, c_int = int(r), int(c)
            vals = [
                float(out[r_int + dr, c_int + dc])
                for dr, dc in _D8_NEIGHBORS
                if 0 <= r_int + dr < rows
                and 0 <= c_int + dc < cols
                and valid_mask[r_int + dr, c_int + dc]
            ]
            if vals:
                updates.append((r_int, c_int, sum(vals) / len(vals)))
        if not updates:
            break
        for r_int, c_int, val in updates:
            out[r_int, c_int] = val
            valid_mask[r_int, c_int] = True

    if not np.all(valid_mask):
        out[~valid_mask] = median_val

    return out


def _normalize_grids(
    lat_grid: np.ndarray,
    lon_grid: np.ndarray,
    expected_shape: tuple[int, int] | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    lat_arr = np.asarray(lat_grid, dtype=np.float64)
    lon_arr = np.asarray(lon_grid, dtype=np.float64)

    if lat_arr.ndim == 1 and lon_arr.ndim == 1:
        lon_2d, lat_2d = np.meshgrid(lon_arr, lat_arr)
    elif lat_arr.ndim == 2 and lon_arr.ndim == 2:
        lat_2d, lon_2d = lat_arr, lon_arr
    else:
        raise ValueError("lat_grid and lon_grid must both be 1D vectors or 2D arrays.")

    if lat_2d.shape != lon_2d.shape:
        raise ValueError(f"Grid shape mismatch: lat {lat_2d.shape} vs lon {lon_2d.shape}.")
    if expected_shape is not None and lat_2d.shape != expected_shape:
        raise ValueError(
            f"lat/lon grid shape {lat_2d.shape} does not match DEM shape {expected_shape}."
        )
    return lat_2d, lon_2d


def estimate_cell_size_m(lat_grid: np.ndarray, lon_grid: np.ndarray) -> float:
    """Estimate metric DEM pixel spacing (meters) from geographic lat/lon coordinates."""
    lat_2d, lon_2d = _normalize_grids(lat_grid, lon_grid)
    rows, cols = lat_2d.shape
    dy_m = 0.0
    dx_m = 0.0

    if rows >= 2:
        d_lat = float(np.median(np.abs(np.diff(lat_2d, axis=0))))
        dy_m = d_lat * _METERS_PER_DEG_LAT
    if cols >= 2:
        mean_lat = float(np.mean(lat_2d))
        cos_lat = max(math.cos(math.radians(mean_lat)), 1e-6)
        d_lon = float(np.median(np.abs(np.diff(lon_2d, axis=1))))
        dx_m = d_lon * _METERS_PER_DEG_LAT * cos_lat

    if dx_m > 0.0 and dy_m > 0.0:
        return round(math.sqrt(dx_m * dy_m), 3)
    if dy_m > 0.0:
        return round(dy_m, 3)
    if dx_m > 0.0:
        return round(dx_m, 3)
    return 90.0


def load_osm_segments(geojson_path: Path) -> list[dict[str, Any]]:
    """Read a GeoJSON FeatureCollection of LineStrings into `(lat, lon)` segment dicts."""
    payload = json.loads(Path(geojson_path).read_text(encoding="utf-8"))
    if payload.get("type") != "FeatureCollection" or not isinstance(payload.get("features"), list):
        raise ValueError(f"Expected GeoJSON FeatureCollection in {geojson_path}.")

    segments: list[dict[str, Any]] = []
    for idx, feature in enumerate(payload["features"]):
        if not isinstance(feature, dict):
            continue
        geom = feature.get("geometry") or {}
        if geom.get("type") != "LineString":
            continue
        raw_coords = geom.get("coordinates") or []
        if len(raw_coords) < 2:
            continue

        coords_latlon: list[tuple[float, float]] = []
        for coord in raw_coords:
            lon = float(coord[0])
            lat = float(coord[1])
            _validate_lat_lon(lat, lon)
            coords_latlon.append((lat, lon))

        props = feature.get("properties") or {}
        raw_id = (
            props.get("id")
            or props.get("segment_id")
            or feature.get("id")
            or props.get("osm_id")
            or f"osm-seg-{idx + 1}"
        )
        seg_id = str(raw_id)
        name = str(props.get("name") or props.get("road_name") or seg_id)
        segments.append({"id": seg_id, "name": name, "coords": coords_latlon})

    if not segments:
        raise ValueError(f"No valid LineString road segments found in {geojson_path}.")
    return segments


def load_dem_file(dem_path: Path, nodata_value: float = -32768.0) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Load a DEM grid + lat/lon coordinates from `.npz` or Esri `.asc` ASCII grid."""
    path = Path(dem_path)
    suffix = path.suffix.lower()

    if suffix == ".npz":
        with np.load(path) as archive:
            dem_raw = archive["dem"]
            lat_grid = archive["lat_grid"]
            lon_grid = archive["lon_grid"]
            file_nodata = float(archive["nodata"]) if "nodata" in archive else nodata_value
        return sanitize_dem(dem_raw, nodata_value=file_nodata), lat_grid, lon_grid

    if suffix == ".asc":
        lines = path.read_text(encoding="utf-8").splitlines()
        header: dict[str, float] = {}
        data_start = 0
        for idx, line in enumerate(lines):
            parts = line.strip().split()
            if len(parts) == 2 and parts[0].lower() in {
                "ncols", "nrows", "xllcorner", "yllcorner",
                "xllcenter", "yllcenter", "cellsize", "nodata_value",
            }:
                header[parts[0].lower()] = float(parts[1])
                data_start = idx + 1
            else:
                break

        ncols = int(header["ncols"])
        nrows = int(header["nrows"])
        cellsize = header["cellsize"]
        x0 = header.get("xllcenter", header.get("xllcorner", 0.0) + 0.5 * cellsize)
        y0 = header.get("yllcenter", header.get("yllcorner", 0.0) + 0.5 * cellsize)
        file_nodata = header.get("nodata_value", nodata_value)

        dem_raw = np.loadtxt(lines[data_start:], dtype=np.float64).reshape((nrows, ncols))
        # Row 0 in Esri ASCII is the northernmost row.
        lat_vec = y0 + (nrows - 1 - np.arange(nrows)) * cellsize
        lon_vec = x0 + np.arange(ncols) * cellsize
        lon_grid, lat_grid = np.meshgrid(lon_vec, lat_vec)
        return sanitize_dem(dem_raw, nodata_value=file_nodata), lat_grid, lon_grid

    raise ValueError(f"Unsupported DEM format '{suffix}'. Expected .npz or .asc.")


def _segment_full_metrics(
    seg: dict[str, Any],
    snapped_entry: dict[str, float | int],
    lat_2d: np.ndarray,
    lon_2d: np.ndarray,
    indices: dict[str, np.ndarray],
    buffer_m: float,
) -> tuple[float, float, float, float, float, bool]:
    """Compute `(twi_norm, slope_norm, slope_deg, twi_raw, flow_acc, snapped_within_buffer)`."""
    coords_lonlat = [[lon, lat] for lat, lon in seg["coords"]]
    slope_deg_grid = np.degrees(indices["slope_rad"])
    twi_raw_grid = indices["twi"]
    flow_acc_grid = indices["flow_acc"]

    sample_count = int(snapped_entry["sample_count"])
    if sample_count > 0:
        lats = [c[0] for c in seg["coords"]]
        lons = [c[1] for c in seg["coords"]]
        mid_lat = 0.5 * (min(lats) + max(lats))
        lat_pad = (buffer_m * 1.1) / 110_574.0
        cos_lat = max(math.cos(math.radians(mid_lat)), 1e-6)
        lon_pad = (buffer_m * 1.1) / (_METERS_PER_DEG_LAT * cos_lat)

        mask = (
            (lat_2d >= min(lats) - lat_pad)
            & (lat_2d <= max(lats) + lat_pad)
            & (lon_2d >= min(lons) - lon_pad)
            & (lon_2d <= max(lons) + lon_pad)
        )
        matched_rc = [
            (int(r), int(c))
            for r, c in np.argwhere(mask)
            if _point_to_polyline_distance_m(float(lat_2d[r, c]), float(lon_2d[r, c]), coords_lonlat)
            <= buffer_m
        ]
        if matched_rc:
            slope_deg = sum(float(slope_deg_grid[r, c]) for r, c in matched_rc) / len(matched_rc)
            twi_raw = sum(float(twi_raw_grid[r, c]) for r, c in matched_rc) / len(matched_rc)
            flow_acc = sum(float(flow_acc_grid[r, c]) for r, c in matched_rc) / len(matched_rc)
        else:
            slope_deg, twi_raw, flow_acc = 0.0, 0.0, 1.0

        return (
            float(snapped_entry["twi_norm"]),
            float(snapped_entry["slope_norm"]),
            round(slope_deg, 4),
            round(twi_raw, 4),
            round(flow_acc, 4),
            True,
        )

    # Nearest-pixel fallback when DEM spacing exceeds 2 * buffer_m (e.g. 90m/450m grid vs 25m buffer).
    sampled_rc: set[tuple[int, int]] = set()
    for lat, lon in seg["coords"]:
        dist2 = (lat_2d - lat) ** 2 + (lon_2d - lon) ** 2
        r, c = np.unravel_index(int(np.argmin(dist2)), dist2.shape)
        sampled_rc.add((int(r), int(c)))

    n = len(sampled_rc)
    twi_norm = sum(float(indices["twi_norm"][r, c]) for r, c in sampled_rc) / n
    slope_norm = sum(float(indices["slope_norm"][r, c]) for r, c in sampled_rc) / n
    slope_deg = sum(float(slope_deg_grid[r, c]) for r, c in sampled_rc) / n
    twi_raw = sum(float(twi_raw_grid[r, c]) for r, c in sampled_rc) / n
    flow_acc = sum(float(flow_acc_grid[r, c]) for r, c in sampled_rc) / n
    return (
        round(twi_norm, 6),
        round(slope_norm, 6),
        round(slope_deg, 4),
        round(twi_raw, 4),
        round(flow_acc, 4),
        False,
    )


def ingest_gis_to_db(
    conn: sqlite3.Connection,
    dem: np.ndarray,
    lat_grid: np.ndarray,
    lon_grid: np.ndarray,
    segments: list[dict[str, Any]],
    cell_size_m: float | None = 90.0,
    buffer_m: float = 25.0,
) -> dict[str, int]:
    """Sanitize DEM, derive Slope/TWI, snap to OSM road segments, and upsert SQLite rows."""
    clean_dem = sanitize_dem(dem)
    lat_2d, lon_2d = _normalize_grids(lat_grid, lon_grid, expected_shape=clean_dem.shape)
    effective_cell_m = (
        float(cell_size_m) if cell_size_m is not None else estimate_cell_size_m(lat_2d, lon_2d)
    )

    indices = compute_terrain_indices(clean_dem, cell_size_m=effective_cell_m)
    rows, cols = clean_dem.shape
    raster_points = [
        (
            float(lat_2d[r, c]),
            float(lon_2d[r, c]),
            float(indices["twi_norm"][r, c]),
            float(indices["slope_norm"][r, c]),
        )
        for r in range(rows)
        for c in range(cols)
    ]

    snapped = snap_raster_to_segments(raster_points, segments, buffer_m=buffer_m)

    upserted = 0
    snapped_count = 0
    fallback_count = 0
    for seg in segments:
        seg_id = str(seg["id"])
        twi_norm, slope_norm, slope_deg, twi_raw, flow_acc, used_buffer = _segment_full_metrics(
            seg,
            snapped[seg_id],
            lat_2d,
            lon_2d,
            indices,
            buffer_m,
        )
        if used_buffer:
            snapped_count += 1
        else:
            fallback_count += 1

        upsert_road_segment(
            conn,
            segment_id=seg_id,
            name=str(seg["name"]),
            coords=seg["coords"],
            twi_norm=twi_norm,
            slope_norm=slope_norm,
            slope_deg=slope_deg,
            twi_raw=twi_raw,
            flow_acc=flow_acc,
        )
        upserted += 1

    return {
        "segments_upserted": upserted,
        "snapped_segments": snapped_count,
        "nearest_fallback_segments": fallback_count,
        "dem_pixels": rows * cols,
    }


def _fetch_overpass_roads(
    min_lat: float,
    max_lat: float,
    min_lon: float,
    max_lon: float,
    max_segments: int,
    timeout_s: float,
) -> list[dict[str, Any]]:
    query = (
        f'[out:json][timeout:{int(timeout_s)}];'
        f'way["highway"~"^(trunk|primary|secondary)$"]["name"]'
        f"({min_lat},{min_lon},{max_lat},{max_lon});"
        f"out geom {max_segments * 2};"
    )
    headers = {"User-Agent": "BengaluruFloodGIS/1.0", "Accept": "application/json"}
    last_exc: Exception | None = None

    for endpoint in OVERPASS_ENDPOINTS:
        try:
            resp = httpx.post(endpoint, data={"data": query}, headers=headers, timeout=timeout_s)
            resp.raise_for_status()
            data = resp.json()
            elements = data.get("elements", [])
            if elements:
                break
        except (httpx.HTTPError, ValueError) as exc:
            last_exc = exc
            elements = []
    else:
        if last_exc is not None:
            raise RuntimeError(f"All Overpass endpoints failed: {last_exc}") from last_exc

    priority_rank = {"trunk": 0, "primary": 1, "secondary": 2}
    ways = [
        el
        for el in elements
        if el.get("type") == "way" and len(el.get("geometry") or []) >= 2
    ]
    ways.sort(
        key=lambda el: (
            priority_rank.get((el.get("tags") or {}).get("highway", ""), 9),
            -len(el.get("geometry") or []),
        )
    )

    features: list[dict[str, Any]] = []
    for el in ways[:max_segments]:
        tags = el.get("tags") or {}
        osm_id = el["id"]
        coords_lonlat = [[float(pt["lon"]), float(pt["lat"])] for pt in el["geometry"]]
        features.append(
            {
                "type": "Feature",
                "id": f"osm-way-{osm_id}",
                "properties": {
                    "id": f"osm-way-{osm_id}",
                    "name": str(tags.get("name") or f"Bengaluru Road {osm_id}"),
                    "highway": str(tags.get("highway") or "road"),
                    "osm_id": osm_id,
                },
                "geometry": {"type": "LineString", "coordinates": coords_lonlat},
            }
        )

    if not features:
        raise RuntimeError("Overpass API returned zero valid road LineStrings for Bengaluru.")
    return features


def _fetch_open_meteo_dem(
    min_lat: float,
    max_lat: float,
    min_lon: float,
    max_lon: float,
    grid_rows: int,
    grid_cols: int,
    timeout_s: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    # Row 0 is northernmost so numpy row index aligns with north->south raster order.
    lat_vec = np.linspace(max_lat, min_lat, grid_rows)
    lon_vec = np.linspace(min_lon, max_lon, grid_cols)
    lon_grid, lat_grid = np.meshgrid(lon_vec, lat_vec)

    flat_lats = lat_grid.ravel().tolist()
    flat_lons = lon_grid.ravel().tolist()
    elevations: list[float] = []
    batch_size = 100

    for batch_idx, start in enumerate(range(0, len(flat_lats), batch_size)):
        if batch_idx > 0:
            time.sleep(0.4)
        lat_chunk = ",".join(f"{val:.5f}" for val in flat_lats[start : start + batch_size])
        lon_chunk = ",".join(f"{val:.5f}" for val in flat_lons[start : start + batch_size])
        chunk_len = len(flat_lats[start : start + batch_size])

        payload: dict[str, Any] | None = None
        for attempt in range(4):
            resp = httpx.get(
                OPEN_METEO_ELEVATION_URL,
                params={"latitude": lat_chunk, "longitude": lon_chunk},
                timeout=timeout_s,
            )
            if resp.status_code == 429 or resp.status_code >= 500:
                if attempt < 3:
                    retry_after = float(resp.headers.get("Retry-After", 1.5 * (2**attempt)))
                    time.sleep(min(retry_after, 10.0))
                    continue
            resp.raise_for_status()
            payload = resp.json()
            break

        batch_elev = (payload or {}).get("elevation")
        if not isinstance(batch_elev, list) or len(batch_elev) != chunk_len:
            raise ValueError("Unexpected Open-Meteo Elevation payload shape.")
        elevations.extend(float(v) if v is not None else np.nan for v in batch_elev)

    dem = sanitize_dem(np.array(elevations, dtype=np.float64).reshape((grid_rows, grid_cols)))
    return dem, lat_grid, lon_grid


def fetch_bengaluru_live_gis(
    geojson_out: Path = DEFAULT_GEOJSON_PATH,
    dem_out: Path = DEFAULT_DEM_PATH,
    min_lat: float = 12.88,
    max_lat: float = 13.06,
    min_lon: float = 77.54,
    max_lon: float = 77.72,
    grid_rows: int = 30,
    grid_cols: int = 30,
    max_segments: int = 180,
    timeout_s: float = 30.0,
) -> dict[str, Any]:
    """Fetch live Bengaluru OSM road LineStrings and Open-Meteo Copernicus DEM grid."""
    features = _fetch_overpass_roads(
        min_lat=min_lat,
        max_lat=max_lat,
        min_lon=min_lon,
        max_lon=max_lon,
        max_segments=max_segments,
        timeout_s=timeout_s,
    )
    dem, lat_grid, lon_grid = _fetch_open_meteo_dem(
        min_lat=min_lat,
        max_lat=max_lat,
        min_lon=min_lon,
        max_lon=max_lon,
        grid_rows=grid_rows,
        grid_cols=grid_cols,
        timeout_s=timeout_s,
    )

    geojson_out = Path(geojson_out)
    dem_out = Path(dem_out)
    geojson_out.parent.mkdir(parents=True, exist_ok=True)
    dem_out.parent.mkdir(parents=True, exist_ok=True)

    geojson_doc = {"type": "FeatureCollection", "features": features}
    geojson_out.write_text(json.dumps(geojson_doc, indent=2), encoding="utf-8")
    np.savez_compressed(dem_out, dem=dem, lat_grid=lat_grid, lon_grid=lon_grid)

    return {
        "geojson_path": str(geojson_out),
        "dem_path": str(dem_out),
        "segments_count": len(features),
        "dem_shape": dem.shape,
        "cell_size_m": estimate_cell_size_m(lat_grid, lon_grid),
    }


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Ingest Bengaluru DEM & OSM roads into SQLite.")
    parser.add_argument("--geojson", type=Path, default=DEFAULT_GEOJSON_PATH)
    parser.add_argument("--dem", type=Path, default=DEFAULT_DEM_PATH)
    parser.add_argument("--db", type=Path, default=None)
    parser.add_argument("--buffer-m", type=float, default=25.0)
    parser.add_argument("--cell-size-m", type=float, default=None)
    parser.add_argument("--fetch-live", action="store_true", help="Fetch live OSM + Open-Meteo DEM.")
    parser.add_argument("--grid-rows", type=int, default=30)
    parser.add_argument("--grid-cols", type=int, default=30)
    parser.add_argument("--max-segments", type=int, default=180)
    parser.add_argument("--timeout", type=float, default=15.0)
    args = parser.parse_args(argv)

    if args.fetch_live:
        fetch_summary = fetch_bengaluru_live_gis(
            geojson_out=args.geojson,
            dem_out=args.dem,
            grid_rows=args.grid_rows,
            grid_cols=args.grid_cols,
            max_segments=args.max_segments,
            timeout_s=args.timeout,
        )
        print(f"Fetched live Bengaluru GIS data: {fetch_summary}")

    segments = load_osm_segments(args.geojson)
    dem, lat_grid, lon_grid = load_dem_file(args.dem)
    cell_m = (
        args.cell_size_m
        if args.cell_size_m is not None
        else estimate_cell_size_m(lat_grid, lon_grid)
    )

    cfg = get_settings()
    db_path = args.db or cfg.db_path
    conn = init_db(db_path)
    try:
        summary = ingest_gis_to_db(
            conn,
            dem=dem,
            lat_grid=lat_grid,
            lon_grid=lon_grid,
            segments=segments,
            cell_size_m=cell_m,
            buffer_m=args.buffer_m,
        )
        print(f"Ingested Bengaluru GIS into {db_path}: {summary} (cell_size_m={cell_m})")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
