"""API integration tests for Task 5: FastAPI ingestion, GeoJSON, advisory, and municipal endpoints."""

from __future__ import annotations

import csv
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
import httpx
import numpy as np
from PIL import Image

from backend.app.config import Settings
from backend.app.db.repository import (
    IncidentCreate,
    insert_incident,
    insert_weather_log,
    list_road_segments,
    upsert_road_segment,
)
from backend.app.main import create_app
from backend.app.risk.weather_client import WeatherObservation
from backend.scripts.seed_demo_data import seed_demo_data


def _make_street_image_bytes(size: tuple[int, int] = (256, 256)) -> bytes:
    """Generate synthetic textured outdoor street JPEG bytes that pass Stage-1 relevance."""
    w, h = size
    arr = np.zeros((h, w, 3), dtype=np.uint8)
    # Upper sky/buildings band
    arr[: h // 2, :, 0] = 135
    arr[: h // 2, :, 1] = 175
    arr[: h // 2, :, 2] = 220
    # Lower wet asphalt + brownish water reflection band with texture
    rng = np.random.default_rng(42)
    road_noise = rng.integers(-25, 25, size=(h - h // 2, w, 3), dtype=np.int16)
    base_road = np.array([95, 85, 70], dtype=np.int16)
    arr[h // 2 :, :] = np.clip(base_road + road_noise, 0, 255).astype(np.uint8)
    # Add lane markings / edges for visual variance
    arr[h // 2 + 20 : h // 2 + 28, 30:100] = [235, 235, 220]
    arr[h // 2 + 20 : h // 2 + 28, 150:220] = [235, 235, 220]

    img = Image.fromarray(arr, mode="RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def _make_solid_image_bytes(size: tuple[int, int] = (128, 128)) -> bytes:
    """Generate flat single-color JPEG bytes that Stage-1 relevance must reject."""
    img = Image.new("RGB", size, color=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


class TestWaterloggingAPI(unittest.TestCase):
    """End-to-end API tests using TestClient and isolated temp storage."""

    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory()
        base = Path(self._tmp_dir.name)
        self.settings = Settings(
            db_path=base / "test_api.db",
            upload_dir=base / "uploads",
            gradcam_dir=base / "gradcam",
            weights_dir=base / "weights",
        )
        self.app = create_app(self.settings)
        self.client = TestClient(self.app)
        self.client.__enter__()

    def tearDown(self) -> None:
        self.client.__exit__(None, None, None)
        if hasattr(self.app.state, "db_conn") and self.app.state.db_conn is not None:
            self.app.state.db_conn.close()
        self._tmp_dir.cleanup()

    def test_health_endpoint(self) -> None:
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"status": "ok", "model_mode": "heuristic_fallback"})

        # When both Stage-1 and Stage-2 ONNX weights exist, health reports cbam_onnx
        self.settings.weights_dir.mkdir(parents=True, exist_ok=True)
        (self.settings.weights_dir / "stage1_relevance.onnx").write_bytes(b"stub")
        (self.settings.weights_dir / "stage2_cbam_resnet50.onnx").write_bytes(b"stub")
        resp_onnx = self.client.get("/api/health")
        self.assertEqual(resp_onnx.status_code, 200)
        self.assertEqual(resp_onnx.json(), {"status": "ok", "model_mode": "cbam_onnx"})

        # When ONNX files are absent but Keras + TensorFlow are available, health reports cbam_resnet50
        (self.settings.weights_dir / "stage1_relevance.onnx").unlink()
        (self.settings.weights_dir / "stage2_cbam_resnet50.onnx").unlink()
        (self.settings.weights_dir / "stage2_cbam_resnet50.keras").write_bytes(b"stub")
        with patch("backend.app.ml.pipeline.importlib.util.find_spec", return_value=object()):
            resp_keras = self.client.get("/api/health")
        self.assertEqual(resp_keras.status_code, 200)
        self.assertEqual(resp_keras.json(), {"status": "ok", "model_mode": "cbam_resnet50"})

    def test_post_incident_rejects_bad_gps_and_invalid_image(self) -> None:
        street_bytes = _make_street_image_bytes()

        # Out-of-bounds latitude
        resp_bad_lat = self.client.post(
            "/api/incidents",
            data={"lat": "120.0", "lon": "77.5738"},
            files={"image": ("street.jpg", street_bytes, "image/jpeg")},
        )
        self.assertEqual(resp_bad_lat.status_code, 422)

        # Out-of-bounds longitude
        resp_bad_lon = self.client.post(
            "/api/incidents",
            data={"lat": "12.9592", "lon": "-190.0"},
            files={"image": ("street.jpg", street_bytes, "image/jpeg")},
        )
        self.assertEqual(resp_bad_lon.status_code, 422)

        # Corrupt non-image bytes
        resp_corrupt = self.client.post(
            "/api/incidents",
            data={"lat": "12.9592", "lon": "77.5738"},
            files={"image": ("fake.jpg", b"not-an-image-bytes", "image/jpeg")},
        )
        self.assertEqual(resp_corrupt.status_code, 422)

        # Solid blank image rejected by Stage-1 filter
        resp_solid = self.client.post(
            "/api/incidents",
            data={"lat": "12.9592", "lon": "77.5738"},
            files={"image": ("blank.jpg", _make_solid_image_bytes(), "image/jpeg")},
        )
        self.assertEqual(resp_solid.status_code, 422)

        # Verify zero DB rows and zero orphan uploaded/gradcam files
        conn = self.app.state.db_conn
        row_count = conn.execute("SELECT COUNT(*) FROM incidents").fetchone()[0]
        self.assertEqual(row_count, 0)
        self.assertEqual(list(self.settings.upload_dir.iterdir()), [])
        self.assertEqual(list(self.settings.gradcam_dir.iterdir()), [])

    def test_post_incident_end_to_end_and_updates_geojson_and_advisory(self) -> None:
        conn = self.app.state.db_conn
        seed_demo_data(
            conn,
            upload_dir=self.settings.upload_dir,
            gradcam_dir=self.settings.gradcam_dir,
            include_incidents=False,
        )

        mock_weather = WeatherObservation(
            precip_mm_hr=30.0,
            rain_3h_mm=60.0,
            rain_norm=0.6,
            source="open-meteo",
        )
        street_bytes = _make_street_image_bytes()

        with patch("backend.app.api.routes.fetch_rainfall", return_value=mock_weather):
            resp = self.client.post(
                "/api/incidents",
                data={"lat": "12.9592", "lon": "77.5738", "notes": "Knee-deep near VV Puram"},
                files={"image": ("kr_road.jpg", street_bytes, "image/jpeg")},
            )

        self.assertEqual(resp.status_code, 201, resp.text)
        body = resp.json()
        self.assertIn("incident_id", body)
        self.assertIn(body["severity_class"], {"L0", "L1", "L2", "L3"})
        self.assertGreaterEqual(body["visual_score"], 0.0)
        self.assertLessEqual(body["visual_score"], 1.0)
        self.assertGreaterEqual(body["risk_score"], 0.0)
        self.assertLessEqual(body["risk_score"], 1.0)
        self.assertIn(body["risk_level"], {"Low", "Moderate", "Severe / High"})
        self.assertEqual(body["segment_id"], "seg-kr-road")
        self.assertTrue(body["snapped"])
        self.assertLessEqual(body["snap_distance_m"], 25.0)
        self.assertTrue(body["gradcam_url"].startswith("/gradcam/"))
        self.assertTrue(body["image_url"].startswith("/uploads/"))
        self.assertEqual(body["weather"]["source"], "open-meteo")
        self.assertIn(body["model_mode"], {"cbam_onnx", "cbam_resnet50", "heuristic_fallback"})

        # Static mounts serve both uploaded photo and Grad-CAM overlay
        gradcam_resp = self.client.get(body["gradcam_url"])
        self.assertEqual(gradcam_resp.status_code, 200)
        self.assertGreater(len(gradcam_resp.content), 100)

        upload_resp = self.client.get(body["image_url"])
        self.assertEqual(upload_resp.status_code, 200)
        self.assertGreater(len(upload_resp.content), 100)

        # GeoJSON layer reflects the new incident and seeded segments
        geojson_resp = self.client.get("/api/map/geojson?hours=24&severity=all")
        self.assertEqual(geojson_resp.status_code, 200)
        geojson_data = geojson_resp.json()
        self.assertEqual(geojson_data["incidents"]["type"], "FeatureCollection")
        self.assertEqual(geojson_data["road_segments"]["type"], "FeatureCollection")
        self.assertEqual(len(geojson_data["incidents"]["features"]), 1)
        self.assertEqual(len(geojson_data["road_segments"]["features"]), 12)
        inc_props = geojson_data["incidents"]["features"][0]["properties"]
        self.assertEqual(inc_props["id"], body["incident_id"])
        self.assertEqual(inc_props["gradcam_url"], body["gradcam_url"])

        # Advisory detects nearby alerts within 500m
        advisory_resp = self.client.get("/api/advisory/nearby?lat=12.9592&lon=77.5745&radius_m=500")
        self.assertEqual(advisory_resp.status_code, 200)
        advisory_data = advisory_resp.json()
        self.assertIn("alerts", advisory_data)
        self.assertIn("has_severe_warning", advisory_data)
        self.assertIn("warning_banner", advisory_data)
        self.assertGreaterEqual(len(advisory_data["alerts"]), 1)

        # Municipal hotspots JSON and CSV export
        hotspots_json = self.client.get("/api/municipal/hotspots?format=json")
        self.assertEqual(hotspots_json.status_code, 200)
        self.assertEqual(len(hotspots_json.json()["hotspots"]), 12)

        hotspots_csv = self.client.get("/api/municipal/hotspots?format=csv")
        self.assertEqual(hotspots_csv.status_code, 200)
        self.assertIn("text/csv", hotspots_csv.headers.get("content-type", ""))
        self.assertIn("attachment", hotspots_csv.headers.get("content-disposition", ""))
        rows = list(csv.DictReader(io.StringIO(hotspots_csv.text)))
        self.assertEqual(len(rows), 12)
        self.assertTrue(any(r["segment_id"] == "seg-kr-road" for r in rows))

    def test_post_incident_weather_fallback_uses_cached_weather_log(self) -> None:
        conn = self.app.state.db_conn
        seed_demo_data(
            conn,
            upload_dir=self.settings.upload_dir,
            gradcam_dir=self.settings.gradcam_dir,
            include_incidents=False,
        )
        # Seed cached Open-Meteo observation (30 mm/hr -> rain_norm = 0.6)
        insert_weather_log(
            conn,
            lat=12.9592,
            lon=77.5738,
            precip_mm_hr=30.0,
            rain_3h_mm=40.0,
            source="open-meteo",
        )

        street_bytes = _make_street_image_bytes()
        with patch(
            "backend.app.risk.weather_client.httpx.get",
            side_effect=httpx.TimeoutException("Open-Meteo timeout"),
        ):
            resp = self.client.post(
                "/api/incidents",
                data={"lat": "12.9592", "lon": "77.5738"},
                files={"image": ("kr_road.jpg", street_bytes, "image/jpeg")},
            )

        self.assertEqual(resp.status_code, 201, resp.text)
        body = resp.json()
        self.assertEqual(body["weather"]["source"], "fallback")
        self.assertAlmostEqual(body["weather"]["rain_norm"], 0.6, places=4)

    def test_seed_demo_data_is_idempotent(self) -> None:
        conn = self.app.state.db_conn
        seed_demo_data(
            conn,
            upload_dir=self.settings.upload_dir,
            gradcam_dir=self.settings.gradcam_dir,
        )
        first_seg_count = conn.execute("SELECT COUNT(*) FROM road_segments").fetchone()[0]
        first_inc_count = conn.execute("SELECT COUNT(*) FROM incidents").fetchone()[0]

        seed_demo_data(
            conn,
            upload_dir=self.settings.upload_dir,
            gradcam_dir=self.settings.gradcam_dir,
        )
        second_seg_count = conn.execute("SELECT COUNT(*) FROM road_segments").fetchone()[0]
        second_inc_count = conn.execute("SELECT COUNT(*) FROM incidents").fetchone()[0]

        self.assertEqual(first_seg_count, 12)
        self.assertEqual(second_seg_count, 12)
        self.assertGreater(first_inc_count, 0)
        self.assertEqual(first_inc_count, second_inc_count)

    def test_post_incident_outside_25m_and_outside_1000m_snapping(self) -> None:
        conn = self.app.state.db_conn
        seed_demo_data(
            conn,
            upload_dir=self.settings.upload_dir,
            gradcam_dir=self.settings.gradcam_dir,
            include_incidents=False,
        )
        mock_weather = WeatherObservation(
            precip_mm_hr=10.0,
            rain_3h_mm=15.0,
            rain_norm=0.2,
            source="open-meteo",
        )
        street_bytes = _make_street_image_bytes()

        with patch("backend.app.api.routes.fetch_rainfall", return_value=mock_weather):
            # ~200m east of KR Road: matches nearest segment fallback but snapped=False
            resp_200m = self.client.post(
                "/api/incidents",
                data={"lat": "12.9595", "lon": "77.57565"},
                files={"image": ("far_road.jpg", street_bytes, "image/jpeg")},
            )
            # ~50km north: outside 1000m -> segment_id=None, snapped=False
            resp_50km = self.client.post(
                "/api/incidents",
                data={"lat": "13.4000", "lon": "77.5738"},
                files={"image": ("out_road.jpg", street_bytes, "image/jpeg")},
            )

        self.assertEqual(resp_200m.status_code, 201)
        body_200m = resp_200m.json()
        self.assertEqual(body_200m["segment_id"], "seg-kr-road")
        self.assertFalse(body_200m["snapped"])
        self.assertGreater(body_200m["snap_distance_m"], 25.0)

        self.assertEqual(resp_50km.status_code, 201)
        body_50km = resp_50km.json()
        self.assertIsNone(body_50km["segment_id"])
        self.assertIsNone(body_50km["snap_distance_m"])
        self.assertFalse(body_50km["snapped"])

    def test_refresh_weather_batches_spatial_cells_and_updates_risks(self) -> None:
        conn = self.app.state.db_conn

        # Two segments inside the same 0.02-deg cell (12.96, 77.58)
        upsert_road_segment(
            conn,
            segment_id="seg-cell-a1",
            name="KR Road North",
            coords=[(12.9590, 77.5735), (12.9595, 77.5745)],
            twi_norm=0.80,
            slope_norm=0.20,
        )
        upsert_road_segment(
            conn,
            segment_id="seg-cell-a2",
            name="KR Road South",
            coords=[(12.9610, 77.5760), (12.9620, 77.5770)],
            twi_norm=0.40,
            slope_norm=0.60,
        )

        # Recent incident on seg-cell-a1 (within 24h) contributes visual_score=0.8 and history=1/5=0.2
        insert_incident(
            conn,
            IncidentCreate(
                lat=12.9592,
                lon=77.5738,
                image_path="/uploads/a1.jpg",
                gradcam_path="/gradcam/a1.png",
                severity_class="L3",
                visual_score=0.8,
                risk_score=0.5,
                risk_level="Moderate",
                segment_id="seg-cell-a1",
                snap_distance_m=5.0,
                snapped=True,
            ),
        )

        mock_weather = WeatherObservation(
            precip_mm_hr=40.0,
            rain_3h_mm=60.0,
            rain_norm=0.8,
            source="open-meteo",
        )

        with patch("backend.app.api.routes.fetch_rainfall", return_value=mock_weather) as mock_fetch:
            resp = self.client.post("/api/risk/refresh-weather")

        self.assertEqual(resp.status_code, 200, resp.text)
        body = resp.json()
        self.assertEqual(body["segments_updated"], 2)
        self.assertEqual(body["weather_cells_fetched"], 1)
        self.assertAlmostEqual(body["rain_norm_avg"], 0.8, places=4)
        self.assertEqual(body["source"], "open-meteo")
        self.assertEqual(mock_fetch.call_count, 1)

        weather_count = conn.execute("SELECT COUNT(*) FROM weather_logs").fetchone()[0]
        self.assertEqual(weather_count, 1)

        segments = {seg["id"]: seg for seg in list_road_segments(conn)}
        # seg-cell-a1: 0.40*0.8 + 0.25*0.8 + 0.15*0.8 + 0.10*(1-0.2) + 0.10*0.2 = 0.74 -> Severe / High
        self.assertAlmostEqual(segments["seg-cell-a1"]["latest_risk_score"], 0.74, places=4)
        self.assertEqual(segments["seg-cell-a1"]["latest_risk_level"], "Severe / High")
        # seg-cell-a2: 0.40*0.0 + 0.25*0.8 + 0.15*0.4 + 0.10*(1-0.6) + 0.10*0.0 = 0.30 -> Low
        self.assertAlmostEqual(segments["seg-cell-a2"]["latest_risk_score"], 0.30, places=4)
        self.assertEqual(segments["seg-cell-a2"]["latest_risk_level"], "Low")

    def test_post_incident_rejects_transparent_cutout_and_extreme_banner_with_422(self) -> None:
        from PIL import ImageDraw

        rgba = Image.new("RGBA", (240, 240), (0, 0, 0, 0))
        ImageDraw.Draw(rgba).rectangle([60, 60, 180, 180], fill=(210, 160, 90, 255))
        buf_png = io.BytesIO()
        rgba.save(buf_png, format="PNG")
        resp_cutout = self.client.post(
            "/api/incidents",
            data={"lat": "12.9716", "lon": "77.5946"},
            files={"image": ("cutout.png", buf_png.getvalue(), "image/png")},
        )
        self.assertEqual(resp_cutout.status_code, 422)
        self.assertIn("transparent", resp_cutout.json()["detail"].lower())

        banner_arr = np.full((150, 900, 3), 90, dtype=np.uint8)
        banner_arr[:, ::2] = 170
        buf_banner = io.BytesIO()
        Image.fromarray(banner_arr, mode="RGB").save(buf_banner, format="JPEG")
        resp_banner = self.client.post(
            "/api/incidents",
            data={"lat": "12.9716", "lon": "77.5946"},
            files={"image": ("banner.jpg", buf_banner.getvalue(), "image/jpeg")},
        )
        self.assertEqual(resp_banner.status_code, 422)


if __name__ == "__main__":
    unittest.main()
