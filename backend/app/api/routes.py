"""HTTP API routes for incident ingestion, GeoJSON map layers, advisories, and BBMP dispatch."""

from __future__ import annotations

import csv
import io
import json
import math
from pathlib import Path
import sqlite3
from typing import Any
import uuid

from fastapi import APIRouter, File, Form, HTTPException, Query, Request, Response, UploadFile

from backend.app.config import Settings, get_settings
from backend.app.db.database import init_db
from backend.app.db.repository import (
    IncidentCreate,
    _haversine_m,
    _point_to_polyline_distance_m,
    find_nearest_segment,
    get_latest_cached_rain_norm,
    get_segment_history_count,
    get_segment_terrain,
    insert_incident,
    insert_weather_log,
    list_incidents,
    list_municipal_hotspots,
    list_road_segments,
    update_segment_risk,
)
from backend.app.ml.pipeline import classify_street_image
from backend.app.risk.ahp import AhpInputs, compute_ahp_risk
from backend.app.risk.weather_client import fetch_rainfall

router = APIRouter(prefix="/api", tags=["waterlogging"])

_ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def _get_runtime(request: Request) -> tuple[sqlite3.Connection, Settings]:
    """Retrieve app-scoped DB connection and Settings, initializing lazily if needed."""
    settings: Settings = getattr(request.app.state, "settings", None) or get_settings()
    conn: sqlite3.Connection | None = getattr(request.app.state, "db_conn", None)
    if conn is None:
        conn = init_db(settings.db_path)
        request.app.state.db_conn = conn
        request.app.state.settings = settings
    return conn, settings


def _validate_gps(lat: float, lon: float) -> None:
    if not (math.isfinite(lat) and math.isfinite(lon)):
        raise HTTPException(status_code=422, detail="GPS coordinates must be finite numbers.")
    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0):
        raise HTTPException(
            status_code=422,
            detail="GPS coordinates out of bounds (lat in [-90, 90], lon in [-180, 180]).",
        )


def _vehicle_guidance(risk_level: str, severity_class: str | None = None) -> str:
    if risk_level == "Severe / High" or severity_class == "L3":
        return "Avoid route: unsafe for two-wheelers and sedans (>30cm waterlogging risk)."
    if risk_level == "Moderate" or severity_class == "L2":
        return "Caution for two-wheelers and low-clearance sedans (15-30cm waterlogging risk)."
    return "Passable with caution; monitor curb drainage."


@router.get("/health")
def health() -> dict[str, str]:
    """Liveness check endpoint."""
    return {"status": "ok"}


@router.post("/incidents", status_code=201)
async def create_incident(
    request: Request,
    image: UploadFile = File(...),
    lat: float = Form(...),
    lon: float = Form(...),
    timestamp: str | None = Form(default=None),
    notes: str | None = Form(default=None),
) -> dict[str, Any]:
    """Ingest a crowdsourced street photo + GPS report and compute AHP road risk."""
    _validate_gps(lat, lon)
    conn, settings = _get_runtime(request)

    image_bytes = await image.read()
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    settings.gradcam_dir.mkdir(parents=True, exist_ok=True)

    file_stem = uuid.uuid4().hex
    gradcam_filename = f"{file_stem}_gradcam.png"
    gradcam_out_path = settings.gradcam_dir / gradcam_filename

    result = classify_street_image(
        image_bytes,
        gradcam_out_path,
        weights_dir=settings.weights_dir,
    )
    if not result.is_valid:
        gradcam_out_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=422,
            detail=result.rejection_reason or "Uploaded file rejected by street relevance filter.",
        )

    raw_ext = Path(image.filename or "").suffix.lower()
    ext = raw_ext if raw_ext in _ALLOWED_IMAGE_EXTENSIONS else ".jpg"
    upload_filename = f"{file_stem}{ext}"
    (settings.upload_dir / upload_filename).write_bytes(image_bytes)

    image_url = f"/uploads/{upload_filename}"
    gradcam_name = Path(result.gradcam_path).name if result.gradcam_path else gradcam_filename
    gradcam_url = f"/gradcam/{gradcam_name}"

    segment_id, snap_distance_m, snapped = find_nearest_segment(
        conn,
        lat,
        lon,
        max_distance_m=settings.snap_fallback_max_m,
    )

    terrain = get_segment_terrain(conn, segment_id) if segment_id else None
    twi_norm = terrain["twi_norm"] if terrain else 0.5
    slope_norm = terrain["slope_norm"] if terrain else 0.5
    hist_count = get_segment_history_count(conn, segment_id, days=30) if segment_id else 0
    # ponytail: V1 scales 30-day recurrence against 5 incidents -> 1.0; calibrate per-ward in V2.
    history_norm = min(1.0, hist_count / 5.0)

    cached_rain_norm = get_latest_cached_rain_norm(conn)
    weather = fetch_rainfall(
        lat,
        lon,
        fallback_rain_norm=cached_rain_norm,
        settings=settings,
    )
    insert_weather_log(
        conn,
        lat=lat,
        lon=lon,
        precip_mm_hr=weather.precip_mm_hr,
        rain_3h_mm=weather.rain_3h_mm,
        source=weather.source,
    )

    risk_score, risk_level = compute_ahp_risk(
        AhpInputs(
            visual_score=result.visual_score,
            rain_norm=weather.rain_norm,
            twi_norm=twi_norm,
            slope_norm=slope_norm,
            history_norm=history_norm,
        ),
        settings=settings,
    )

    try:
        incident_id = insert_incident(
            conn,
            IncidentCreate(
                lat=lat,
                lon=lon,
                image_path=image_url,
                gradcam_path=gradcam_url,
                severity_class=result.severity_class,
                visual_score=result.visual_score,
                risk_score=risk_score,
                risk_level=risk_level,
                segment_id=segment_id,
                snap_distance_m=snap_distance_m,
                snapped=snapped,
                created_at=timestamp,
            ),
        )
    except ValueError as exc:
        (settings.upload_dir / upload_filename).unlink(missing_ok=True)
        gradcam_out_path.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail=f"Invalid incident timestamp: {exc}") from exc

    if segment_id is not None:
        update_segment_risk(conn, segment_id, risk_score, risk_level)

    return {
        "incident_id": incident_id,
        "severity_class": result.severity_class,
        "visual_score": result.visual_score,
        "class_probs": result.class_probs,
        "risk_score": risk_score,
        "risk_level": risk_level,
        "segment_id": segment_id,
        "snapped": snapped,
        "snap_distance_m": snap_distance_m,
        "gradcam_url": gradcam_url,
        "image_url": image_url,
        "weather": {
            "precip_mm_hr": weather.precip_mm_hr,
            "rain_3h_mm": weather.rain_3h_mm,
            "rain_norm": weather.rain_norm,
            "source": weather.source,
        },
        "model_mode": result.model_mode,
        "notes": notes,
    }


@router.get("/map/geojson")
def get_map_geojson(
    request: Request,
    hours: int = Query(default=24, ge=1, le=720),
    severity: str = Query(default="all"),
) -> dict[str, Any]:
    """Return GeoJSON FeatureCollections for recent incidents and road risk segments."""
    if severity.lower() != "all" and severity not in {"L0", "L1", "L2", "L3"}:
        raise HTTPException(status_code=422, detail="severity must be one of: all, L0, L1, L2, L3.")

    conn, _ = _get_runtime(request)
    incidents = list_incidents(conn, hours=hours, severity=severity)
    segments = list_road_segments(conn)

    incident_features = [
        {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [item["lon"], item["lat"]]},
            "properties": {
                "id": item["id"],
                "segment_id": item["segment_id"],
                "severity_class": item["severity_class"],
                "visual_score": item["visual_score"],
                "risk_score": item["risk_score"],
                "risk_level": item["risk_level"],
                "snap_distance_m": item["snap_distance_m"],
                "snapped": item["snapped"],
                "image_url": item["image_path"],
                "gradcam_url": item["gradcam_path"],
                "created_at": item["created_at"],
            },
        }
        for item in incidents
    ]

    segment_features = [
        {
            "type": "Feature",
            "geometry": json.loads(seg["geom_geojson"]),
            "properties": {
                "id": seg["id"],
                "name": seg["name"],
                "risk_score": seg["latest_risk_score"],
                "risk_level": seg["latest_risk_level"],
                "twi_norm": seg["twi_norm"],
                "slope_norm": seg["slope_norm"],
                "updated_at": seg["updated_at"],
            },
        }
        for seg in segments
    ]

    return {
        "incidents": {"type": "FeatureCollection", "features": incident_features},
        "road_segments": {"type": "FeatureCollection", "features": segment_features},
    }


@router.get("/advisory/nearby")
def get_nearby_advisory(
    request: Request,
    lat: float = Query(...),
    lon: float = Query(...),
    radius_m: float = Query(default=500.0, gt=0.0, le=10000.0),
) -> dict[str, Any]:
    """Return commuter proximity warnings within `radius_m` meters of `(lat, lon)`."""
    _validate_gps(lat, lon)
    conn, settings = _get_runtime(request)

    alerts: list[dict[str, Any]] = []

    for inc in list_incidents(conn, hours=24):
        dist_m = _haversine_m(lat, lon, inc["lat"], inc["lon"])
        if dist_m <= radius_m and (
            inc["severity_class"] != "L0"
            or inc["risk_score"] >= settings.risk_moderate_threshold
        ):
            alerts.append(
                {
                    "type": "incident",
                    "id": inc["id"],
                    "name": f"Incident #{inc['id']} ({inc['severity_class']})",
                    "segment_id": inc["segment_id"],
                    "distance_m": round(dist_m, 1),
                    "risk_score": inc["risk_score"],
                    "risk_level": inc["risk_level"],
                    "severity_class": inc["severity_class"],
                    "vehicle_guidance": _vehicle_guidance(inc["risk_level"], inc["severity_class"]),
                }
            )

    for seg in list_road_segments(conn):
        if seg["latest_risk_score"] < settings.risk_moderate_threshold:
            continue
        coords_lonlat = json.loads(seg["geom_geojson"])["coordinates"]
        dist_m = _point_to_polyline_distance_m(lat, lon, coords_lonlat)
        if dist_m <= radius_m:
            alerts.append(
                {
                    "type": "road_segment",
                    "id": seg["id"],
                    "name": seg["name"],
                    "segment_id": seg["id"],
                    "distance_m": round(dist_m, 1),
                    "risk_score": seg["latest_risk_score"],
                    "risk_level": seg["latest_risk_level"],
                    "severity_class": None,
                    "vehicle_guidance": _vehicle_guidance(seg["latest_risk_level"]),
                }
            )

    alerts.sort(key=lambda item: item["distance_m"])

    severe_alerts = [
        a for a in alerts
        if a["risk_level"] == "Severe / High" or a.get("severity_class") == "L3"
    ]
    has_severe_warning = len(severe_alerts) > 0

    warning_banner: str | None = None
    if has_severe_warning:
        nearest = severe_alerts[0]
        warning_banner = (
            f"Severe waterlogging <{int(round(radius_m))}m ahead near {nearest['name']} "
            f"({nearest['distance_m']:.0f}m away). Two-wheelers and sedans advised to detour."
        )
    elif alerts:
        nearest = alerts[0]
        warning_banner = (
            f"Waterlogging advisory within {int(round(radius_m))}m near {nearest['name']} "
            f"({nearest['distance_m']:.0f}m away). Exercise caution on two-wheelers."
        )

    return {
        "alerts": alerts,
        "has_severe_warning": has_severe_warning,
        "warning_banner": warning_banner,
    }


@router.get("/municipal/hotspots")
def get_municipal_hotspots(
    request: Request,
    format: str = Query(default="json"),
) -> Any:
    """Return BBMP/ward prioritized de-watering dispatch queue as JSON or CSV attachment."""
    fmt = format.lower()
    if fmt not in {"json", "csv"}:
        raise HTTPException(status_code=422, detail="format must be 'json' or 'csv'.")

    conn, _ = _get_runtime(request)
    hotspots = list_municipal_hotspots(conn)

    if fmt == "csv":
        buf = io.StringIO()
        fieldnames = [
            "priority_rank",
            "segment_id",
            "name",
            "risk_score",
            "risk_level",
            "twi_norm",
            "slope_norm",
            "total_incidents",
            "severe_incidents",
            "latest_incident_at",
        ]
        writer = csv.DictWriter(buf, fieldnames=fieldnames)
        writer.writeheader()
        for row in hotspots:
            writer.writerow({key: row.get(key) for key in fieldnames})
        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={
                "Content-Disposition": "attachment; filename=bengaluru_waterlogging_hotspots.csv"
            },
        )

    return {"hotspots": hotspots, "total": len(hotspots)}
