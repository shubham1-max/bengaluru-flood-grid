"""Spatial repository operations for road segments, terrain metrics, and incidents."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import json
import math
import sqlite3
from typing import Any

_EARTH_RADIUS_M = 6_371_000.0
_METERS_PER_DEG_LAT = 111_320.0
_SNAP_BUFFER_M = 25.0


@dataclass(frozen=True)
class IncidentCreate:
    """Input payload for persisting a validated waterlogging incident."""

    lat: float
    lon: float
    image_path: str
    gradcam_path: str
    severity_class: str
    visual_score: float
    risk_score: float
    risk_level: str
    segment_id: str | None = None
    snap_distance_m: float | None = None
    snapped: bool = False
    user_id: int | None = None
    created_at: str | None = None


def _validate_lat_lon(lat: float, lon: float) -> None:
    if not (-90.0 <= lat <= 90.0):
        raise ValueError(f"Latitude {lat} out of bounds [-90, 90].")
    if not (-180.0 <= lon <= 180.0):
        raise ValueError(f"Longitude {lon} out of bounds [-180, 180].")


def _parse_utc(timestamp: str) -> datetime:
    normalized = timestamp.strip()
    if normalized.endswith("Z"):
        normalized = f"{normalized[:-1]}+00:00"
    dt = datetime.fromisoformat(normalized)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * _EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


def _point_to_polyline_distance_m(
    lat: float,
    lon: float,
    linestring_lonlat: list[list[float]],
) -> float:
    """Compute shortest geodesic distance (meters) from (lat, lon) to GeoJSON LineString."""
    # ponytail: pure-Python local-tangent projection + Haversine avoids requiring
    # external shapely or mod_spatialite.dll when offline; upgrade path is ST_Distance.
    cos_lat = max(math.cos(math.radians(lat)), 1e-6)
    m_per_deg_lon = _METERS_PER_DEG_LAT * cos_lat
    best = float("inf")

    for idx in range(len(linestring_lonlat) - 1):
        lon1, lat1 = linestring_lonlat[idx]
        lon2, lat2 = linestring_lonlat[idx + 1]

        x1 = (lon1 - lon) * m_per_deg_lon
        y1 = (lat1 - lat) * _METERS_PER_DEG_LAT
        x2 = (lon2 - lon) * m_per_deg_lon
        y2 = (lat2 - lat) * _METERS_PER_DEG_LAT

        dx = x2 - x1
        dy = y2 - y1
        denom = dx * dx + dy * dy
        if denom == 0.0:
            t = 0.0
        else:
            t = max(0.0, min(1.0, -(x1 * dx + y1 * dy) / denom))

        proj_lat = lat1 + t * (lat2 - lat1)
        proj_lon = lon1 + t * (lon2 - lon1)
        dist_m = _haversine_m(lat, lon, proj_lat, proj_lon)
        if dist_m < best:
            best = dist_m

    return best


def upsert_road_segment(
    conn: sqlite3.Connection,
    segment_id: str,
    name: str,
    coords: list[tuple[float, float]],
    twi_norm: float,
    slope_norm: float,
    slope_deg: float = 0.0,
    twi_raw: float = 0.0,
    flow_acc: float = 1.0,
) -> None:
    """Insert or update a road LineString segment, its R-Tree bbox, and terrain metrics.

    Args:
        conn: Open SQLite connection initialized via `init_db`.
        segment_id: Stable segment identifier (e.g. `"seg-kr"`).
        name: Human-readable road name.
        coords: Ordered `(lat, lon)` vertices forming the road LineString (at least 2).
        twi_norm: Normalized Topographic Wetness Index in `[0.0, 1.0]`.
        slope_norm: Normalized slope in `[0.0, 1.0]`.
    """
    if len(coords) < 2:
        raise ValueError("Road segment LineString requires at least 2 (lat, lon) coordinates.")
    for lat, lon in coords:
        _validate_lat_lon(lat, lon)

    lats = [c[0] for c in coords]
    lons = [c[1] for c in coords]
    min_lat, max_lat = min(lats), max(lats)
    min_lon, max_lon = min(lons), max(lons)
    geom_geojson = json.dumps(
        {"type": "LineString", "coordinates": [[lon, lat] for lat, lon in coords]}
    )

    conn.execute(
        """
        INSERT INTO road_segments (id, name, geom_geojson, min_lon, min_lat, max_lon, max_lat)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            geom_geojson = excluded.geom_geojson,
            min_lon = excluded.min_lon,
            min_lat = excluded.min_lat,
            max_lon = excluded.max_lon,
            max_lat = excluded.max_lat,
            updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
        """,
        (segment_id, name, geom_geojson, min_lon, min_lat, max_lon, max_lat),
    )

    row = conn.execute(
        "SELECT rowid FROM road_segments WHERE id = ?",
        (segment_id,),
    ).fetchone()
    rtree_id = int(row[0])

    conn.execute("DELETE FROM road_segments_rtree WHERE id = ?", (rtree_id,))
    conn.execute(
        """
        INSERT INTO road_segments_rtree (id, min_lon, max_lon, min_lat, max_lat)
        VALUES (?, ?, ?, ?, ?)
        """,
        (rtree_id, min_lon, max_lon, min_lat, max_lat),
    )

    conn.execute(
        """
        INSERT INTO terrain_metrics (segment_id, slope_deg, slope_norm, twi_raw, twi_norm, flow_acc)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(segment_id) DO UPDATE SET
            slope_deg = excluded.slope_deg,
            slope_norm = excluded.slope_norm,
            twi_raw = excluded.twi_raw,
            twi_norm = excluded.twi_norm,
            flow_acc = excluded.flow_acc,
            updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
        """,
        (segment_id, slope_deg, slope_norm, twi_raw, twi_norm, flow_acc),
    )
    conn.commit()


def find_nearest_segment(
    conn: sqlite3.Connection,
    lat: float,
    lon: float,
    max_distance_m: float = 1000.0,
) -> tuple[str | None, float | None, bool]:
    """Find nearest road segment via R-Tree bbox prefilter + geodesic point-to-segment check.

    Returns `(segment_id, distance_m, within_25m)`. If no segment falls within
    `max_distance_m`, returns `(None, None, False)`.
    """
    _validate_lat_lon(lat, lon)
    if max_distance_m <= 0.0:
        return None, None, False

    # Expand search window slightly (+5%) so lat/lon degree approximations never clip edge candidates.
    lat_delta = (max_distance_m * 1.05) / 110_574.0
    cos_lat = max(math.cos(math.radians(lat)), 1e-6)
    lon_delta = (max_distance_m * 1.05) / (_METERS_PER_DEG_LAT * cos_lat)

    candidates = conn.execute(
        """
        SELECT rs.id, rs.geom_geojson
        FROM road_segments_rtree AS rt
        JOIN road_segments AS rs ON rs.rowid = rt.id
        WHERE rt.max_lon >= ? AND rt.min_lon <= ?
          AND rt.max_lat >= ? AND rt.min_lat <= ?
        """,
        (lon - lon_delta, lon + lon_delta, lat - lat_delta, lat + lat_delta),
    ).fetchall()

    best_id: str | None = None
    best_dist = float("inf")
    for row in candidates:
        coords_lonlat = json.loads(row["geom_geojson"])["coordinates"]
        dist_m = _point_to_polyline_distance_m(lat, lon, coords_lonlat)
        if dist_m < best_dist:
            best_dist = dist_m
            best_id = str(row["id"])

    if best_id is None or best_dist > max_distance_m:
        return None, None, False

    return best_id, round(best_dist, 3), best_dist <= _SNAP_BUFFER_M


def insert_incident(conn: sqlite3.Connection, incident: IncidentCreate) -> int:
    """Persist a waterlogging incident record and return its integer ID."""
    _validate_lat_lon(incident.lat, incident.lon)
    created_dt = (
        _parse_utc(incident.created_at)
        if incident.created_at
        else datetime.now(timezone.utc)
    )
    created_iso = created_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

    cur = conn.execute(
        """
        INSERT INTO incidents (
            user_id, segment_id, lat, lon, image_path, gradcam_path,
            severity_class, visual_score, risk_score, risk_level,
            snap_distance_m, snapped, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            incident.user_id,
            incident.segment_id,
            incident.lat,
            incident.lon,
            incident.image_path,
            incident.gradcam_path,
            incident.severity_class,
            incident.visual_score,
            incident.risk_score,
            incident.risk_level,
            incident.snap_distance_m,
            1 if incident.snapped else 0,
            created_iso,
        ),
    )
    conn.commit()
    return int(cur.lastrowid)


def list_incidents(
    conn: sqlite3.Connection,
    hours: int = 24,
    severity: str | None = None,
) -> list[dict[str, Any]]:
    """Return incidents within the trailing `hours` window, optionally filtered by severity."""
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
    cutoff_iso = cutoff.strftime("%Y-%m-%dT%H:%M:%SZ")

    params: list[Any] = [cutoff_iso]
    query = """
        SELECT id, user_id, segment_id, lat, lon, image_path, gradcam_path,
               severity_class, visual_score, risk_score, risk_level,
               snap_distance_m, snapped, created_at
        FROM incidents
        WHERE created_at >= ?
    """
    if severity and severity.lower() != "all":
        query += " AND severity_class = ?"
        params.append(severity)

    query += " ORDER BY created_at DESC, id DESC"
    rows = conn.execute(query, params).fetchall()

    results: list[dict[str, Any]] = []
    for row in rows:
        item = dict(row)
        item["snapped"] = bool(item["snapped"])
        results.append(item)
    return results


def get_segment_history_count(
    conn: sqlite3.Connection,
    segment_id: str,
    days: int = 30,
) -> int:
    """Count historical incidents linked to `segment_id` in the trailing `days` window."""
    cutoff_iso = (datetime.now(timezone.utc) - timedelta(days=days)).strftime(
        "%Y-%m-%dT%H:%M:%SZ"
    )
    row = conn.execute(
        """
        SELECT COUNT(*) AS cnt
        FROM incidents
        WHERE segment_id = ? AND created_at >= ?
        """,
        (segment_id, cutoff_iso),
    ).fetchone()
    return int(row["cnt"]) if row else 0
