"""Open-Meteo weather client with deterministic fallback on network or parse errors."""

from __future__ import annotations

from dataclasses import dataclass
import logging

import httpx

from backend.app.config import Settings, get_settings
from backend.app.risk.ahp import clamp01

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class WeatherObservation:
    """Normalized rainfall observation returned by Open-Meteo or fallback."""

    precip_mm_hr: float
    rain_3h_mm: float
    rain_norm: float
    source: str


def _extract_rain_3h_mm(payload: dict, current_precip: float) -> float:
    """Extract 3-hour precipitation accumulation (mm) from Open-Meteo hourly payload."""
    hourly = payload.get("hourly")
    if not isinstance(hourly, dict):
        return current_precip

    precip_series = hourly.get("precipitation")
    if not isinstance(precip_series, list) or not precip_series:
        return current_precip

    times = hourly.get("time")
    current_time = payload.get("current", {}).get("time")
    if isinstance(times, list) and len(times) == len(precip_series) and isinstance(current_time, str):
        cutoff = current_time[:13]
        recent_vals = [
            float(val)
            for ts, val in zip(times, precip_series)
            if isinstance(ts, str) and ts[:13] <= cutoff and val is not None
        ][-3:]
    else:
        recent_vals = [float(val) for val in precip_series[-3:] if val is not None]

    if not recent_vals:
        return current_precip
    return max(0.0, sum(recent_vals))


def fetch_rainfall(
    lat: float,
    lon: float,
    fallback_rain_norm: float = 0.0,
    timeout_s: float = 5.0,
    settings: Settings | None = None,
) -> WeatherObservation:
    """Fetch current and 3h rainfall from Open-Meteo, falling back safely on errors."""
    cfg = settings or get_settings()
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": "precipitation",
        "hourly": "precipitation",
        "past_hours": 3,
        "forecast_days": 1,
    }
    try:
        response = httpx.get(cfg.open_meteo_url, params=params, timeout=timeout_s)
        response.raise_for_status()
        payload = response.json()
        if not isinstance(payload, dict) or not isinstance(payload.get("current"), dict):
            raise ValueError("Missing 'current' block in Open-Meteo response")
        if "precipitation" not in payload["current"]:
            raise ValueError("Missing 'current.precipitation' in Open-Meteo response")

        raw_current = payload["current"]["precipitation"]
        precip_mm_hr = max(0.0, float(0.0 if raw_current is None else raw_current))
        rain_3h_mm = _extract_rain_3h_mm(payload, precip_mm_hr)
        # ponytail: V1 storm intensity ceiling (50 mm/hr or 100 mm/3h -> 1.0); calibrate with IMD Bengaluru IDF curves in V2
        rain_norm = clamp01(max(precip_mm_hr / 50.0, rain_3h_mm / 100.0))
        return WeatherObservation(
            precip_mm_hr=round(precip_mm_hr, 4),
            rain_3h_mm=round(rain_3h_mm, 4),
            rain_norm=round(rain_norm, 4),
            source="open-meteo",
        )
    except (httpx.HTTPError, ValueError, TypeError, KeyError) as exc:
        logger.warning("Open-Meteo fetch failed for (%s, %s): %s; using fallback", lat, lon, exc)
        return WeatherObservation(
            precip_mm_hr=0.0,
            rain_3h_mm=0.0,
            rain_norm=round(clamp01(fallback_rain_norm), 4),
            source="fallback",
        )
