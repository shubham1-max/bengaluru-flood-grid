"""Idempotent seed script for 12 Bengaluru Urban road segments and sample incidents."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3

import numpy as np
from PIL import Image

from backend.app.config import get_settings
from backend.app.db.database import init_db
from backend.app.db.repository import (
    IncidentCreate,
    insert_incident,
    insert_weather_log,
    update_segment_risk,
    upsert_road_segment,
)
from backend.app.risk.ahp import AhpInputs, compute_ahp_risk

BENGALURU_SEGMENTS: list[dict] = [
    {
        "segment_id": "seg-kr-road",
        "name": "KR Road - V.V. Puram",
        "coords": [(12.9580, 77.5738), (12.9595, 77.5738), (12.9610, 77.5738)],
        "twi_norm": 0.72,
        "slope_norm": 0.18,
        "slope_deg": 1.4,
        "twi_raw": 10.8,
        "flow_acc": 42.0,
    },
    {
        "segment_id": "seg-silk-board",
        "name": "Silk Board Junction - Hosur Road",
        "coords": [(12.9170, 77.6220), (12.9177, 77.6234), (12.9184, 77.6248)],
        "twi_norm": 0.89,
        "slope_norm": 0.08,
        "slope_deg": 0.6,
        "twi_raw": 13.1,
        "flow_acc": 96.0,
    },
    {
        "segment_id": "seg-koramangala-irr",
        "name": "Koramangala Inner Ring Road",
        "coords": [(12.9380, 77.6270), (12.9395, 77.6285), (12.9410, 77.6300)],
        "twi_norm": 0.78,
        "slope_norm": 0.14,
        "slope_deg": 1.1,
        "twi_raw": 11.4,
        "flow_acc": 58.0,
    },
    {
        "segment_id": "seg-bellandur-orr",
        "name": "Outer Ring Road - Bellandur EcoSpace",
        "coords": [(12.9265, 77.6745), (12.9282, 77.6760), (12.9300, 77.6775)],
        "twi_norm": 0.86,
        "slope_norm": 0.10,
        "slope_deg": 0.8,
        "twi_raw": 12.6,
        "flow_acc": 84.0,
    },
    {
        "segment_id": "seg-hebbal-flyover",
        "name": "Hebbal Flyover Service Road",
        "coords": [(13.0345, 77.5905), (13.0360, 77.5918), (13.0375, 77.5930)],
        "twi_norm": 0.68,
        "slope_norm": 0.22,
        "slope_deg": 1.8,
        "twi_raw": 10.1,
        "flow_acc": 36.0,
    },
    {
        "segment_id": "seg-majestic-underpass",
        "name": "Majestic Railway Underpass",
        "coords": [(12.9760, 77.5705), (12.9772, 77.5716), (12.9785, 77.5728)],
        "twi_norm": 0.91,
        "slope_norm": 0.05,
        "slope_deg": 0.4,
        "twi_raw": 13.5,
        "flow_acc": 110.0,
    },
    {
        "segment_id": "seg-marathahalli-bridge",
        "name": "Marathahalli Bridge - ORR",
        "coords": [(12.9555, 77.6995), (12.9570, 77.7008), (12.9585, 77.7020)],
        "twi_norm": 0.64,
        "slope_norm": 0.26,
        "slope_deg": 2.1,
        "twi_raw": 9.6,
        "flow_acc": 31.0,
    },
    {
        "segment_id": "seg-hsr-27th-main",
        "name": "HSR Layout 27th Main Road",
        "coords": [(12.9110, 77.6510), (12.9128, 77.6514), (12.9145, 77.6518)],
        "twi_norm": 0.74,
        "slope_norm": 0.16,
        "slope_deg": 1.3,
        "twi_raw": 10.9,
        "flow_acc": 47.0,
    },
    {
        "segment_id": "seg-indiranagar-100ft",
        "name": "Indiranagar 100 Feet Road",
        "coords": [(12.9715, 77.6408), (12.9735, 77.6410), (12.9755, 77.6412)],
        "twi_norm": 0.48,
        "slope_norm": 0.42,
        "slope_deg": 3.4,
        "twi_raw": 7.8,
        "flow_acc": 16.0,
    },
    {
        "segment_id": "seg-ejipura-signal",
        "name": "Ejipura Signal - 80 Feet Road",
        "coords": [(12.9420, 77.6205), (12.9432, 77.6218), (12.9445, 77.6230)],
        "twi_norm": 0.76,
        "slope_norm": 0.15,
        "slope_deg": 1.2,
        "twi_raw": 11.2,
        "flow_acc": 54.0,
    },
    {
        "segment_id": "seg-manyata-orr",
        "name": "Nagawara - Manyata Tech Park ORR",
        "coords": [(13.0445, 77.6185), (13.0455, 77.6205), (13.0465, 77.6225)],
        "twi_norm": 0.69,
        "slope_norm": 0.21,
        "slope_deg": 1.7,
        "twi_raw": 10.3,
        "flow_acc": 39.0,
    },
    {
        "segment_id": "seg-mg-road",
        "name": "MG Road - Anil Kumble Circle",
        "coords": [(12.9750, 77.6040), (12.9755, 77.6060), (12.9760, 77.6080)],
        "twi_norm": 0.35,
        "slope_norm": 0.58,
        "slope_deg": 4.6,
        "twi_raw": 6.4,
        "flow_acc": 9.0,
    },
]

_SAMPLE_INCIDENTS: list[dict] = [
    {
        "segment_id": "seg-silk-board",
        "lat": 12.9177,
        "lon": 77.6234,
        "severity_class": "L3",
        "visual_score": 0.90,
        "rain_norm": 0.68,
        "history_norm": 0.80,
        "hours_ago": 1,
        "snap_distance_m": 4.2,
    },
    {
        "segment_id": "seg-bellandur-orr",
        "lat": 12.9282,
        "lon": 77.6760,
        "severity_class": "L3",
        "visual_score": 0.85,
        "rain_norm": 0.62,
        "history_norm": 0.60,
        "hours_ago": 2,
        "snap_distance_m": 6.1,
    },
    {
        "segment_id": "seg-majestic-underpass",
        "lat": 12.9772,
        "lon": 77.5716,
        "severity_class": "L2",
        "visual_score": 0.64,
        "rain_norm": 0.50,
        "history_norm": 0.60,
        "hours_ago": 4,
        "snap_distance_m": 3.5,
    },
    {
        "segment_id": "seg-koramangala-irr",
        "lat": 12.9395,
        "lon": 77.6285,
        "severity_class": "L2",
        "visual_score": 0.58,
        "rain_norm": 0.42,
        "history_norm": 0.40,
        "hours_ago": 5,
        "snap_distance_m": 8.0,
    },
    {
        "segment_id": "seg-hsr-27th-main",
        "lat": 12.9128,
        "lon": 77.6514,
        "severity_class": "L1",
        "visual_score": 0.31,
        "rain_norm": 0.30,
        "history_norm": 0.20,
        "hours_ago": 10,
        "snap_distance_m": 5.0,
    },
]


def _ensure_sample_images(upload_dir: Path, gradcam_dir: Path, stem: str) -> tuple[str, str]:
    """Create lightweight placeholder street & Grad-CAM assets if not already present."""
    upload_dir.mkdir(parents=True, exist_ok=True)
    gradcam_dir.mkdir(parents=True, exist_ok=True)

    upload_name = f"{stem}.png"
    gradcam_name = f"{stem}_gradcam.png"
    upload_file = upload_dir / upload_name
    gradcam_file = gradcam_dir / gradcam_name

    if not upload_file.exists():
        arr = np.zeros((96, 128, 3), dtype=np.uint8)
        arr[:40, :] = [140, 175, 210]
        arr[40:, :] = [75, 80, 88]
        Image.fromarray(arr, mode="RGB").save(upload_file, format="PNG")

    if not gradcam_file.exists():
        heat = np.zeros((96, 128, 3), dtype=np.uint8)
        heat[:40, :] = [45, 70, 140]
        heat[40:, :] = [220, 90, 40]
        Image.fromarray(heat, mode="RGB").save(gradcam_file, format="PNG")

    return f"/uploads/{upload_name}", f"/gradcam/{gradcam_name}"


def seed_demo_data(
    conn: sqlite3.Connection,
    upload_dir: Path | None = None,
    gradcam_dir: Path | None = None,
    include_incidents: bool = True,
) -> dict[str, int]:
    """Idempotently seed 12 Bengaluru Urban segments and optional historical incidents."""
    cfg = get_settings()
    up_dir = upload_dir or cfg.upload_dir
    gc_dir = gradcam_dir or cfg.gradcam_dir

    seg_lookup: dict[str, dict] = {}
    for seg in BENGALURU_SEGMENTS:
        upsert_road_segment(
            conn,
            segment_id=seg["segment_id"],
            name=seg["name"],
            coords=seg["coords"],
            twi_norm=seg["twi_norm"],
            slope_norm=seg["slope_norm"],
            slope_deg=seg["slope_deg"],
            twi_raw=seg["twi_raw"],
            flow_acc=seg["flow_acc"],
        )
        seg_lookup[seg["segment_id"]] = seg

    seeded_incidents = 0
    existing_incidents = conn.execute("SELECT COUNT(*) FROM incidents").fetchone()[0]
    if include_incidents and existing_incidents == 0:
        now = datetime.now(timezone.utc)
        for idx, sample in enumerate(_SAMPLE_INCIDENTS, start=1):
            seg = seg_lookup[sample["segment_id"]]
            image_url, gradcam_url = _ensure_sample_images(up_dir, gc_dir, f"seed_inc_{idx}")
            risk_score, risk_level = compute_ahp_risk(
                AhpInputs(
                    visual_score=sample["visual_score"],
                    rain_norm=sample["rain_norm"],
                    twi_norm=seg["twi_norm"],
                    slope_norm=seg["slope_norm"],
                    history_norm=sample["history_norm"],
                )
            )
            created_at = (now - timedelta(hours=sample["hours_ago"])).strftime(
                "%Y-%m-%dT%H:%M:%SZ"
            )
            insert_incident(
                conn,
                IncidentCreate(
                    lat=sample["lat"],
                    lon=sample["lon"],
                    image_path=image_url,
                    gradcam_path=gradcam_url,
                    severity_class=sample["severity_class"],
                    visual_score=sample["visual_score"],
                    risk_score=risk_score,
                    risk_level=risk_level,
                    segment_id=sample["segment_id"],
                    snap_distance_m=sample["snap_distance_m"],
                    snapped=True,
                    created_at=created_at,
                ),
            )
            update_segment_risk(conn, sample["segment_id"], risk_score, risk_level)
            seeded_incidents += 1

        insert_weather_log(
            conn,
            lat=12.9716,
            lon=77.5946,
            precip_mm_hr=18.5,
            rain_3h_mm=34.0,
            source="open-meteo",
        )

    return {"segments": len(BENGALURU_SEGMENTS), "incidents_added": seeded_incidents}


def main() -> None:
    """CLI entrypoint for seeding the configured SQLite database."""
    cfg = get_settings()
    conn = init_db(cfg.db_path)
    try:
        summary = seed_demo_data(conn, upload_dir=cfg.upload_dir, gradcam_dir=cfg.gradcam_dir)
        print(f"Seeded Bengaluru demo data: {summary}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
