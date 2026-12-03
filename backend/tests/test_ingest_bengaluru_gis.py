"""TDD tests for Task 8: Real Bengaluru DEM sanitization, OSM GeoJSON loading, and DB ingestion."""

from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import numpy as np

from backend.app.db.database import init_db
from backend.app.db.repository import (
    IncidentCreate,
    get_segment_terrain,
    insert_incident,
    list_road_segments,
    update_segment_risk,
)
from backend.app.gis.dem_processor import compute_terrain_indices
from backend.app.gis.osm_snapper import snap_raster_to_segments
from backend.scripts.ingest_bengaluru_gis import (
    DEFAULT_DEM_PATH,
    DEFAULT_GEOJSON_PATH,
    estimate_cell_size_m,
    fetch_bengaluru_live_gis,
    ingest_gis_to_db,
    load_dem_file,
    load_osm_segments,
    main as ingest_main,
    sanitize_dem,
)


class _DummyResponse:
    def __init__(self, payload: dict, status_code: int = 200) -> None:
        self._payload = payload
        self.status_code = status_code
        self.text = json.dumps(payload)

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")

    def json(self) -> dict:
        return self._payload


class TestIngestBengaluruGis(unittest.TestCase):
    """Unit and end-to-end tests for Bengaluru DEM + OSM ingestion."""

    def test_sanitize_dem_replaces_nodata_nan_and_inf(self) -> None:
        dem = np.array(
            [
                [900.0, 902.0, 904.0, 906.0],
                [901.0, -32768.0, np.nan, 907.0],
                [902.0, 904.0, np.inf, 908.0],
                [-np.inf, 905.0, 907.0, 909.0],
            ],
            dtype=np.float64,
        )

        clean = sanitize_dem(dem, nodata_value=-32768.0)
        self.assertEqual(clean.shape, dem.shape)
        self.assertTrue(np.all(np.isfinite(clean)))
        self.assertFalse(np.any(clean == -32768.0))
        self.assertTrue(np.all((clean >= 900.0) & (clean <= 909.0)))
        self.assertAlmostEqual(float(clean[0, 0]), 900.0)
        self.assertAlmostEqual(float(clean[3, 3]), 909.0)

        with self.assertRaises(ValueError):
            sanitize_dem(np.full((3, 3), -32768.0), nodata_value=-32768.0)

    def test_load_osm_segments_parses_geojson_linestrings_to_lat_lon(self) -> None:
        geojson = {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "id": "way-101",
                    "properties": {"name": "KR Road - VV Puram"},
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [[77.5738, 12.9580], [77.5738, 12.9610]],
                    },
                },
                {
                    "type": "Feature",
                    "properties": {"id": "way-202", "name": "Silk Board Flyover"},
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [[77.6220, 12.9170, 882.0], [77.6248, 12.9184, 880.0]],
                    },
                },
                {
                    "type": "Feature",
                    "id": "node-ignore",
                    "properties": {"name": "Point Landmark"},
                    "geometry": {"type": "Point", "coordinates": [77.5946, 12.9716]},
                },
            ],
        }

        with tempfile.TemporaryDirectory() as tmp_dir:
            geojson_path = Path(tmp_dir) / "sample.geojson"
            geojson_path.write_text(json.dumps(geojson), encoding="utf-8")

            segments = load_osm_segments(geojson_path)
            self.assertEqual(len(segments), 2)
            self.assertEqual(segments[0]["id"], "way-101")
            self.assertEqual(segments[0]["name"], "KR Road - VV Puram")
            self.assertEqual(segments[0]["coords"], [(12.9580, 77.5738), (12.9610, 77.5738)])

            self.assertEqual(segments[1]["id"], "way-202")
            self.assertEqual(segments[1]["coords"], [(12.9170, 77.6220), (12.9184, 77.6248)])

    def test_estimate_cell_size_m_converts_degrees_to_meters(self) -> None:
        # ~90m spacing in Bengaluru (~12.97 N)
        lats = np.linspace(12.9600, 12.9681, 10)  # step ~0.0009 deg ~ 100m
        lons = np.linspace(77.5700, 77.5783, 10)  # step ~0.00092 deg ~ 100m
        cell_m = estimate_cell_size_m(lats, lons)
        self.assertGreater(cell_m, 90.0)
        self.assertLess(cell_m, 110.0)

    def test_ingest_gis_to_db_computes_terrain_and_preserves_incidents(self) -> None:
        rows, cols = 8, 8
        lat_vec = np.linspace(12.9580, 12.9601, rows)  # ~33m step
        lon_vec = np.linspace(77.5728, 77.5749, cols)  # ~32m step
        lon_grid, lat_grid = np.meshgrid(lon_vec, lat_vec)

        # Sloping valley DEM with a nodata marker that must be sanitized first
        y_idx, x_idx = np.mgrid[0:rows, 0:cols]
        dem = 910.0 - 0.8 * y_idx + 0.5 * np.abs(x_idx - 3.5)
        dem[2, 2] = -32768.0

        segments = [
            {
                "id": "osm-kr-road",
                "name": "KR Road Corridor",
                "coords": [(float(lat_vec[1]), float(lon_vec[3])), (float(lat_vec[6]), float(lon_vec[3]))],
            },
            {
                "id": "osm-cross-st",
                "name": "VV Puram Cross",
                "coords": [(float(lat_vec[4]), float(lon_vec[1])), (float(lat_vec[4]), float(lon_vec[6]))],
            },
        ]

        expected_clean = sanitize_dem(dem)
        expected_indices = compute_terrain_indices(expected_clean, cell_size_m=30.0)
        raster_points = [
            (
                float(lat_grid[r, c]),
                float(lon_grid[r, c]),
                float(expected_indices["twi_norm"][r, c]),
                float(expected_indices["slope_norm"][r, c]),
            )
            for r in range(rows)
            for c in range(cols)
        ]
        expected_snapped = snap_raster_to_segments(raster_points, segments, buffer_m=25.0)

        with tempfile.TemporaryDirectory() as tmp_dir:
            conn = init_db(Path(tmp_dir) / "test_ingest.db")
            try:
                summary = ingest_gis_to_db(
                    conn,
                    dem=dem,
                    lat_grid=lat_grid,
                    lon_grid=lon_grid,
                    segments=segments,
                    cell_size_m=30.0,
                    buffer_m=25.0,
                )
                self.assertEqual(summary["segments_upserted"], 2)
                self.assertGreater(summary["snapped_segments"], 0)

                stored_segments = {s["id"]: s for s in list_road_segments(conn)}
                self.assertEqual(set(stored_segments.keys()), {"osm-kr-road", "osm-cross-st"})

                kr_terrain = get_segment_terrain(conn, "osm-kr-road")
                self.assertIsNotNone(kr_terrain)
                self.assertAlmostEqual(
                    kr_terrain["twi_norm"],
                    float(expected_snapped["osm-kr-road"]["twi_norm"]),
                    places=5,
                )
                self.assertAlmostEqual(
                    kr_terrain["slope_norm"],
                    float(expected_snapped["osm-kr-road"]["slope_norm"]),
                    places=5,
                )
                self.assertGreater(kr_terrain["twi_raw"], 0.0)
                self.assertGreaterEqual(kr_terrain["flow_acc"], 30.0)

                # Attach a high-risk incident and verify re-ingesting terrain preserves it
                update_segment_risk(conn, "osm-kr-road", 0.79, "Severe / High")
                insert_incident(
                    conn,
                    IncidentCreate(
                        lat=float(lat_vec[3]),
                        lon=float(lon_vec[3]),
                        image_path="/uploads/demo.jpg",
                        gradcam_path="/gradcam/demo.png",
                        severity_class="L3",
                        visual_score=0.90,
                        risk_score=0.79,
                        risk_level="Severe / High",
                        segment_id="osm-kr-road",
                        snap_distance_m=2.0,
                        snapped=True,
                    ),
                )

                ingest_gis_to_db(
                    conn,
                    dem=dem,
                    lat_grid=lat_grid,
                    lon_grid=lon_grid,
                    segments=segments,
                    cell_size_m=30.0,
                    buffer_m=25.0,
                )
                after = {s["id"]: s for s in list_road_segments(conn)}
                self.assertAlmostEqual(after["osm-kr-road"]["latest_risk_score"], 0.79, places=4)
                self.assertEqual(after["osm-kr-road"]["latest_risk_level"], "Severe / High")
                inc_count = conn.execute("SELECT COUNT(*) FROM incidents").fetchone()[0]
                self.assertEqual(inc_count, 1)
            finally:
                conn.close()

    def test_fetch_bengaluru_live_gis_writes_geojson_and_npz_with_mocked_http(self) -> None:
        overpass_payload = {
            "elements": [
                {
                    "type": "way",
                    "id": 987654,
                    "tags": {"name": "Outer Ring Road", "highway": "trunk"},
                    "geometry": [
                        {"lat": 12.9265, "lon": 77.6745},
                        {"lat": 12.9282, "lon": 77.6760},
                    ],
                }
            ]
        }

        def fake_get(url: str, params: dict | None = None, headers: dict | None = None, timeout: float = 20.0):
            if "overpass" in url or "mail.ru" in url:
                return _DummyResponse(overpass_payload)
            lats = str(params["latitude"]).split(",")
            return _DummyResponse({"elevation": [900.0 + idx for idx in range(len(lats))]})

        def fake_post(url: str, data: dict | None = None, headers: dict | None = None, timeout: float = 20.0):
            return _DummyResponse(overpass_payload)

        with tempfile.TemporaryDirectory() as tmp_dir:
            geojson_out = Path(tmp_dir) / "bengaluru_osm.geojson"
            dem_out = Path(tmp_dir) / "bengaluru_dem.npz"
            with (
                patch("backend.scripts.ingest_bengaluru_gis.httpx.get", side_effect=fake_get),
                patch("backend.scripts.ingest_bengaluru_gis.httpx.post", side_effect=fake_post),
            ):
                result = fetch_bengaluru_live_gis(
                    geojson_out=geojson_out,
                    dem_out=dem_out,
                    grid_rows=4,
                    grid_cols=4,
                )

            self.assertTrue(geojson_out.exists())
            self.assertTrue(dem_out.exists())
            self.assertEqual(result["segments_count"], 1)
            self.assertEqual(result["dem_shape"], (4, 4))

            segments = load_osm_segments(geojson_out)
            self.assertEqual(segments[0]["name"], "Outer Ring Road")
            with np.load(dem_out) as archive:
                self.assertEqual(archive["dem"].shape, (4, 4))
                self.assertEqual(archive["lat_grid"].shape, (4, 4))
                self.assertEqual(archive["lon_grid"].shape, (4, 4))

    def test_ingest_gis_to_db_handles_coarse_grid_fallback_and_auto_cell_size(self) -> None:
        # 500m spacing grid where 25m buffer hits 0 points -> exercises nearest-pixel fallback
        lat_vec = np.linspace(12.90, 12.92, 5)
        lon_vec = np.linspace(77.60, 77.62, 5)
        lon_grid, lat_grid = np.meshgrid(lon_vec, lat_vec)
        dem = np.array(
            [
                [900.0, 901.0, 902.0, 901.0, 900.0],
                [899.0, 900.0, 901.0, 900.0, 899.0],
                [897.0, 898.0, 899.0, 898.0, 897.0],
                [895.0, 896.0, 897.0, 896.0, 895.0],
                [893.0, 894.0, 895.0, 894.0, 893.0],
            ],
            dtype=np.float64,
        )
        # Mid-cell road passing between grid points (>25m from any grid node)
        segments = [
            {
                "id": "coarse-seg-1",
                "name": "HSR Coarse Segment",
                "coords": [(12.9075, 77.6065), (12.9075, 77.6085)],
            }
        ]
        with tempfile.TemporaryDirectory() as tmp_dir:
            conn = init_db(Path(tmp_dir) / "coarse.db")
            try:
                summary = ingest_gis_to_db(
                    conn,
                    dem=dem,
                    lat_grid=lat_grid,
                    lon_grid=lon_grid,
                    segments=segments,
                    cell_size_m=None,
                    buffer_m=25.0,
                )
                self.assertEqual(summary["segments_upserted"], 1)
                self.assertEqual(summary["nearest_fallback_segments"], 1)
                terrain = get_segment_terrain(conn, "coarse-seg-1")
                self.assertIsNotNone(terrain)
                self.assertGreater(terrain["twi_raw"], 0.0)
            finally:
                conn.close()

    def test_load_dem_file_supports_esri_asc(self) -> None:
        asc_text = "\n".join(
            [
                "ncols 3",
                "nrows 3",
                "xllcorner 77.5700",
                "yllcorner 12.9500",
                "cellsize 0.0010",
                "NODATA_value -9999",
                "905.0 904.0 -9999",
                "903.0 902.0 901.0",
                "900.0 899.0 898.0",
            ]
        )
        with tempfile.TemporaryDirectory() as tmp_dir:
            asc_path = Path(tmp_dir) / "sample.asc"
            asc_path.write_text(asc_text, encoding="utf-8")
            dem, lat_grid, lon_grid = load_dem_file(asc_path)
            self.assertEqual(dem.shape, (3, 3))
            self.assertEqual(lat_grid.shape, (3, 3))
            self.assertEqual(lon_grid.shape, (3, 3))
            self.assertTrue(np.all(np.isfinite(dem)))
            self.assertGreater(float(dem[0, 2]), 898.0)

    def test_load_dem_file_supports_npz_with_nodata(self) -> None:
        lat_vec = np.linspace(12.95, 12.97, 3)
        lon_vec = np.linspace(77.57, 77.59, 3)
        lon_grid, lat_grid = np.meshgrid(lon_vec, lat_vec)
        dem_raw = np.array(
            [
                [900.0, 901.0, 902.0],
                [899.0, -9999.0, 901.0],
                [898.0, 899.0, 900.0],
            ],
            dtype=np.float64,
        )
        with tempfile.TemporaryDirectory() as tmp_dir:
            npz_path = Path(tmp_dir) / "sample_dem.npz"
            np.savez_compressed(
                npz_path,
                dem=dem_raw,
                lat_grid=lat_grid,
                lon_grid=lon_grid,
                nodata=np.array(-9999.0),
            )
            dem, loaded_lat, loaded_lon = load_dem_file(npz_path)
            self.assertEqual(dem.shape, (3, 3))
            self.assertTrue(np.all(np.isfinite(dem)))
            self.assertFalse(np.any(dem == -9999.0))
            self.assertEqual(loaded_lat.shape, (3, 3))
            self.assertEqual(loaded_lon.shape, (3, 3))

    def test_bundled_bengaluru_fixtures_and_cli_ingest_end_to_end(self) -> None:
        self.assertTrue(DEFAULT_GEOJSON_PATH.exists(), f"Missing {DEFAULT_GEOJSON_PATH}")
        self.assertTrue(DEFAULT_DEM_PATH.exists(), f"Missing {DEFAULT_DEM_PATH}")

        segments = load_osm_segments(DEFAULT_GEOJSON_PATH)
        self.assertGreaterEqual(len(segments), 12)
        for seg in segments:
            for lat, lon in seg["coords"]:
                self.assertGreaterEqual(lat, 12.88)
                self.assertLessEqual(lat, 13.06)
                self.assertGreaterEqual(lon, 77.54)
                self.assertLessEqual(lon, 77.72)

        dem, lat_grid, lon_grid = load_dem_file(DEFAULT_DEM_PATH)
        self.assertEqual(dem.ndim, 2)
        self.assertGreaterEqual(dem.size, 100)
        self.assertTrue(np.all(np.isfinite(dem)))
        self.assertEqual(lat_grid.shape, dem.shape)
        self.assertEqual(lon_grid.shape, dem.shape)

        with tempfile.TemporaryDirectory() as tmp_dir:
            db_path = Path(tmp_dir) / "cli_bengaluru.db"
            ingest_main(["--db", str(db_path)])
            conn = init_db(db_path)
            try:
                stored = list_road_segments(conn)
                self.assertEqual(len(stored), len(segments))
                for row in stored:
                    self.assertGreater(row["twi_raw"], 0.0)
                    self.assertGreaterEqual(row["twi_norm"], 0.0)
                    self.assertLessEqual(row["twi_norm"], 1.0)
            finally:
                conn.close()


if __name__ == "__main__":
    unittest.main()
