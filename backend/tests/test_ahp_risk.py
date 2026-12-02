"""Tests for Task 4: Saaty AHP risk engine and Open-Meteo weather client."""

from __future__ import annotations

import unittest
from unittest.mock import MagicMock, patch

import httpx

from backend.app.config import Settings
from backend.app.risk.ahp import AhpInputs, compute_ahp_risk, verify_saaty_consistency
from backend.app.risk.weather_client import WeatherObservation, fetch_rainfall


class TestAhpRiskEngine(unittest.TestCase):
    """Unit tests for Saaty AHP fusion, consistency ratio, and weather client."""

    def test_ahp_risk_weights_and_thresholds(self) -> None:
        settings = Settings()
        weights = dict(settings.ahp_weights)
        self.assertAlmostEqual(sum(weights.values()), 1.0, places=6)
        self.assertAlmostEqual(weights["visual"], 0.40)
        self.assertAlmostEqual(weights["rain"], 0.25)
        self.assertAlmostEqual(weights["twi"], 0.15)
        self.assertAlmostEqual(weights["slope"], 0.10)
        self.assertAlmostEqual(weights["history"], 0.10)

        self.assertEqual(compute_ahp_risk(AhpInputs(0.0, 0.0, 0.0, 1.0, 0.0)), (0.0, "Low"))
        self.assertEqual(
            compute_ahp_risk(AhpInputs(1.0, 1.0, 1.0, 0.0, 1.0)),
            (1.0, "Severe / High"),
        )

        # Boundary checks using Settings thresholds (0.35 and 0.65)
        # 0.40 * 0.8725 = 0.349 (< 0.35 -> Low)
        score_low, label_low = compute_ahp_risk(AhpInputs(0.8725, 0.0, 0.0, 1.0, 0.0))
        self.assertEqual(score_low, 0.349)
        self.assertLess(score_low, settings.risk_moderate_threshold)
        self.assertEqual(label_low, "Low")

        # 0.40 * 0.875 = 0.35 (>= 0.35 -> Moderate)
        score_mod_low, label_mod_low = compute_ahp_risk(AhpInputs(0.875, 0.0, 0.0, 1.0, 0.0))
        self.assertEqual(score_mod_low, 0.35)
        self.assertEqual(label_mod_low, "Moderate")

        # 0.40 * 1.0 + 0.25 * 0.996 = 0.649 (< 0.65 -> Moderate)
        score_mod_high, label_mod_high = compute_ahp_risk(AhpInputs(1.0, 0.996, 0.0, 1.0, 0.0))
        self.assertEqual(score_mod_high, 0.649)
        self.assertLess(score_mod_high, settings.risk_severe_threshold)
        self.assertEqual(label_mod_high, "Moderate")

        # 0.40 * 1.0 + 0.25 * 1.0 = 0.65 (>= 0.65 -> Severe / High)
        score_sev, label_sev = compute_ahp_risk(AhpInputs(1.0, 1.0, 0.0, 1.0, 0.0))
        self.assertEqual(score_sev, 0.65)
        self.assertEqual(label_sev, "Severe / High")

        # Clamping out-of-range inputs
        self.assertEqual(compute_ahp_risk(AhpInputs(-0.5, -1.0, -2.0, 2.0, -1.0)), (0.0, "Low"))
        self.assertEqual(
            compute_ahp_risk(AhpInputs(2.0, 2.0, 2.0, -1.0, 2.0)),
            (1.0, "Severe / High"),
        )

    def test_saaty_consistency_ratio_under_010(self) -> None:
        lambda_max, ci, cr = verify_saaty_consistency()
        self.assertAlmostEqual(lambda_max, 5.036, places=2)
        self.assertGreaterEqual(ci, 0.0)
        self.assertGreaterEqual(cr, 0.0)
        self.assertLess(cr, 0.10)

    def test_weather_client_parses_open_meteo_and_handles_timeout(self) -> None:
        mock_response = MagicMock()
        mock_response.raise_for_status.return_value = None
        mock_response.json.return_value = {
            "current": {"precipitation": 25.0},
            "hourly": {"precipitation": [10.0, 15.0, 25.0]},
        }

        with patch("backend.app.risk.weather_client.httpx.get", return_value=mock_response) as mock_get:
            obs = fetch_rainfall(12.9716, 77.5946)

        self.assertIsInstance(obs, WeatherObservation)
        self.assertEqual(obs.source, "open-meteo")
        self.assertAlmostEqual(obs.precip_mm_hr, 25.0)
        self.assertAlmostEqual(obs.rain_3h_mm, 50.0)
        self.assertAlmostEqual(obs.rain_norm, 0.5)
        mock_get.assert_called_once()

        # Timeout falls back gracefully without raising
        with patch(
            "backend.app.risk.weather_client.httpx.get",
            side_effect=httpx.TimeoutException("timed out"),
        ):
            fallback_obs = fetch_rainfall(12.9716, 77.5946)
        self.assertEqual(fallback_obs.source, "fallback")
        self.assertEqual(fallback_obs.rain_norm, 0.0)

        # HTTP 5xx falls back gracefully and preserves supplied fallback_rain_norm
        mock_500_response = MagicMock()
        request = httpx.Request("GET", "https://api.open-meteo.com/v1/forecast")
        response_500 = httpx.Response(500, request=request)
        mock_500_response.raise_for_status.side_effect = httpx.HTTPStatusError(
            "Internal Server Error",
            request=request,
            response=response_500,
        )
        with patch("backend.app.risk.weather_client.httpx.get", return_value=mock_500_response):
            fallback_500 = fetch_rainfall(12.9716, 77.5946, fallback_rain_norm=0.42)
        self.assertEqual(fallback_500.source, "fallback")
        self.assertAlmostEqual(fallback_500.rain_norm, 0.42)

        # Malformed JSON payload falls back gracefully
        mock_bad_json = MagicMock()
        mock_bad_json.raise_for_status.return_value = None
        mock_bad_json.json.return_value = {"unexpected": "payload"}
        with patch("backend.app.risk.weather_client.httpx.get", return_value=mock_bad_json):
            fallback_bad = fetch_rainfall(12.9716, 77.5946)
        self.assertEqual(fallback_bad.source, "fallback")
        self.assertEqual(fallback_bad.rain_norm, 0.0)


if __name__ == "__main__":
    unittest.main()
