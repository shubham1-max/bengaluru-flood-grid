"""Spatial buffer join snapping DEM raster terrain points to OSM road LineStrings."""

from __future__ import annotations

import json
import math
from typing import Any

from backend.app.db.repository import (
    _METERS_PER_DEG_LAT,
    _point_to_polyline_distance_m,
    _validate_lat_lon,
)


def _extract_segment_lonlat(segment: dict[str, Any]) -> tuple[str, list[list[float]]]:
    seg_id = segment.get("segment_id") or segment.get("id")
    if not seg_id:
        raise ValueError("Road segment dict must include 'id' or 'segment_id'.")

    if "coords" in segment and segment["coords"] is not None:
        coords_latlon = segment["coords"]
        if len(coords_latlon) < 2:
            raise ValueError(f"Segment '{seg_id}' requires at least 2 coordinates.")
        coords_lonlat = []
        for lat, lon in coords_latlon:
            _validate_lat_lon(float(lat), float(lon))
            coords_lonlat.append([float(lon), float(lat)])
        return str(seg_id), coords_lonlat

    if "geom_geojson" in segment and segment["geom_geojson"] is not None:
        geom = segment["geom_geojson"]
        if isinstance(geom, str):
            geom = json.loads(geom)
        coords_lonlat = geom.get("coordinates", [])
        if len(coords_lonlat) < 2:
            raise ValueError(f"Segment '{seg_id}' GeoJSON requires at least 2 coordinates.")
        for lon, lat in coords_lonlat:
            _validate_lat_lon(float(lat), float(lon))
        return str(seg_id), [[float(lon), float(lat)] for lon, lat in coords_lonlat]

    raise ValueError(f"Segment '{seg_id}' missing 'coords' or 'geom_geojson'.")


def snap_raster_to_segments(
    raster_points: list[tuple[float, float, float, float]],
    segments: list[dict[str, Any]],
    buffer_m: float = 25.0,
) -> dict[str, dict[str, float | int]]:
    """Aggregate raster `(lat, lon, twi_norm, slope_norm)` samples within `buffer_m` of each road.

    Args:
        raster_points: List of `(lat, lon, twi_norm, slope_norm)` terrain points.
        segments: List of road segment dicts (`id`/`segment_id` + `coords` or `geom_geojson`).
        buffer_m: Spatial join buffer radius in meters (default 25.0m).

    Returns:
        Mapping from `segment_id` to `{"twi_norm", "slope_norm", "sample_count"}`.
    """
    # ponytail: reuses repository._point_to_polyline_distance_m (local-tangent + Haversine)
    # instead of requiring shapely when offline; upgrade path is shapely.STRtree for large meshes.
    if buffer_m < 0.0:
        raise ValueError("buffer_m must be non-negative.")

    validated_points: list[tuple[float, float, float, float]] = []
    for lat, lon, twi_norm, slope_norm in raster_points:
        lat_f, lon_f = float(lat), float(lon)
        _validate_lat_lon(lat_f, lon_f)
        validated_points.append((lat_f, lon_f, float(twi_norm), float(slope_norm)))

    results: dict[str, dict[str, float | int]] = {}
    for segment in segments:
        seg_id, coords_lonlat = _extract_segment_lonlat(segment)
        lons = [pt[0] for pt in coords_lonlat]
        lats = [pt[1] for pt in coords_lonlat]
        mid_lat = 0.5 * (min(lats) + max(lats))
        lat_pad = (buffer_m * 1.1) / 110_574.0
        cos_lat = max(math.cos(math.radians(mid_lat)), 1e-6)
        lon_pad = (buffer_m * 1.1) / (_METERS_PER_DEG_LAT * cos_lat)
        min_lat, max_lat = min(lats) - lat_pad, max(lats) + lat_pad
        min_lon, max_lon = min(lons) - lon_pad, max(lons) + lon_pad

        twi_sum = 0.0
        slope_sum = 0.0
        count = 0
        for lat, lon, twi_norm, slope_norm in validated_points:
            if not (min_lat <= lat <= max_lat and min_lon <= lon <= max_lon):
                continue
            if _point_to_polyline_distance_m(lat, lon, coords_lonlat) <= buffer_m:
                twi_sum += twi_norm
                slope_sum += slope_norm
                count += 1

        if count > 0:
            results[seg_id] = {
                "twi_norm": round(twi_sum / count, 6),
                "slope_norm": round(slope_sum / count, 6),
                "sample_count": count,
            }
        else:
            results[seg_id] = {
                "twi_norm": 0.0,
                "slope_norm": 0.0,
                "sample_count": 0,
            }

    return results
