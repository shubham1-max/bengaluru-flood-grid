"""Tests for Task 1: spatial-db schema, R-Tree proximity snapping, and incident queries."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
import tempfile
import unittest

from backend.app.db.database import init_db
from backend.app.db.repository import (
    IncidentCreate,
    find_nearest_segment,
    get_segment_history_count,
    insert_incident,
    list_incidents,
    upsert_road_segment,
)


class TestSpatialDB(unittest.TestCase):
    """Unit tests for SQLite/R-Tree spatial storage and repository operations."""

    def test_schema_creates_all_five_tables(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            db_path = Path(tmp_dir) / "test_waterlogging.db"
            conn = init_db(db_path)
            try:
                rows = conn.execute(
                    "SELECT name FROM sqlite_master WHERE type IN ('table', 'view')"
                ).fetchall()
                names = {row[0] for row in rows}
                expected = {
                    "users",
                    "incidents",
                    "road_segments",
                    "road_segments_rtree",
                    "terrain_metrics",
                    "weather_logs",
                }
                self.assertTrue(
                    expected.issubset(names),
                    f"Missing tables: {expected - names}",
                )
            finally:
                conn.close()

    def test_rtree_nearest_segment_within_25m_and_outside(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            db_path = Path(tmp_dir) / "test_spatial.db"
            conn = init_db(db_path)
            try:
                # Seed two Bengaluru road LineStrings: KR Road & Outer Ring Road
                # KR Road segment around (12.9592, 77.5738) running north-south
                upsert_road_segment(
                    conn,
                    segment_id="seg-kr",
                    name="KR Road - VV Puram",
                    coords=[(12.9580, 77.5738), (12.9610, 77.5738)],
                    twi_norm=0.72,
                    slope_norm=0.18,
                )
                # Outer Ring Road segment ~7km east around (12.9352, 77.6760)
                upsert_road_segment(
                    conn,
                    segment_id="seg-orr",
                    name="Outer Ring Road - Bellandur",
                    coords=[(12.9340, 77.6760), (12.9370, 77.6760)],
                    twi_norm=0.81,
                    slope_norm=0.12,
                )

                # ~10m east of KR Road (at lat 12.9595, 1 deg lon ~ 108,450m => 0.00009 deg ~ 9.8m)
                seg_id, dist_m, within_25m = find_nearest_segment(
                    conn, lat=12.9595, lon=77.57389
                )
                self.assertEqual(seg_id, "seg-kr")
                self.assertIsNotNone(dist_m)
                self.assertLessEqual(dist_m, 25.0)
                self.assertTrue(within_25m)

                # ~200m east of KR Road (0.00185 deg lon ~ 200.6m)
                seg_id_far, dist_far, within_25m_far = find_nearest_segment(
                    conn, lat=12.9595, lon=77.57565
                )
                self.assertEqual(seg_id_far, "seg-kr")
                self.assertIsNotNone(dist_far)
                self.assertGreater(dist_far, 25.0)
                self.assertLess(dist_far, 1000.0)
                self.assertFalse(within_25m_far)

                # ~50km away (outside default 1000m max_distance_m)
                seg_id_out, dist_out, within_25m_out = find_nearest_segment(
                    conn, lat=13.4000, lon=77.5738
                )
                self.assertIsNone(seg_id_out)
                self.assertIsNone(dist_out)
                self.assertFalse(within_25m_out)
            finally:
                conn.close()

    def test_list_incidents_filters_by_timeframe_and_severity(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            db_path = Path(tmp_dir) / "test_incidents.db"
            conn = init_db(db_path)
            try:
                upsert_road_segment(
                    conn,
                    segment_id="seg-kr",
                    name="KR Road",
                    coords=[(12.9580, 77.5738), (12.9610, 77.5738)],
                    twi_norm=0.70,
                    slope_norm=0.20,
                )

                now = datetime.now(timezone.utc)
                t_30m = (now - timedelta(minutes=30)).isoformat()
                t_3h = (now - timedelta(hours=3)).isoformat()
                t_12h = (now - timedelta(hours=12)).isoformat()

                id_30m_l3 = insert_incident(
                    conn,
                    IncidentCreate(
                        lat=12.9592,
                        lon=77.5738,
                        image_path="/uploads/a.jpg",
                        gradcam_path="/gradcam/a.png",
                        severity_class="L3",
                        visual_score=0.92,
                        risk_score=0.81,
                        risk_level="Severe / High",
                        segment_id="seg-kr",
                        snap_distance_m=5.0,
                        snapped=True,
                        created_at=t_30m,
                    ),
                )
                insert_incident(
                    conn,
                    IncidentCreate(
                        lat=12.9593,
                        lon=77.5739,
                        image_path="/uploads/b.jpg",
                        gradcam_path="/gradcam/b.png",
                        severity_class="L1",
                        visual_score=0.33,
                        risk_score=0.28,
                        risk_level="Low",
                        segment_id="seg-kr",
                        snap_distance_m=10.0,
                        snapped=True,
                        created_at=t_30m,
                    ),
                )
                id_3h_l3 = insert_incident(
                    conn,
                    IncidentCreate(
                        lat=12.9594,
                        lon=77.5738,
                        image_path="/uploads/c.jpg",
                        gradcam_path="/gradcam/c.png",
                        severity_class="L3",
                        visual_score=0.88,
                        risk_score=0.75,
                        risk_level="Severe / High",
                        segment_id="seg-kr",
                        snap_distance_m=3.0,
                        snapped=True,
                        created_at=t_3h,
                    ),
                )
                insert_incident(
                    conn,
                    IncidentCreate(
                        lat=12.9595,
                        lon=77.5738,
                        image_path="/uploads/d.jpg",
                        gradcam_path="/gradcam/d.png",
                        severity_class="L1",
                        visual_score=0.25,
                        risk_score=0.22,
                        risk_level="Low",
                        segment_id="seg-kr",
                        snap_distance_m=4.0,
                        snapped=True,
                        created_at=t_12h,
                    ),
                )

                recent_all = list_incidents(conn, hours=1)
                self.assertEqual(len(recent_all), 2)

                recent_l3 = list_incidents(conn, hours=1, severity="L3")
                self.assertEqual([item["id"] for item in recent_l3], [id_30m_l3])

                six_hour_l3 = list_incidents(conn, hours=6, severity="L3")
                self.assertEqual(
                    {item["id"] for item in six_hour_l3},
                    {id_30m_l3, id_3h_l3},
                )

                all_24h = list_incidents(conn, hours=24)
                self.assertEqual(len(all_24h), 4)

                self.assertEqual(get_segment_history_count(conn, "seg-kr", days=30), 4)
            finally:
                conn.close()


if __name__ == "__main__":
    unittest.main()
