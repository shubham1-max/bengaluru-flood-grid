"""Application configuration settings."""

from __future__ import annotations

from dataclasses import dataclass, field
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    """Runtime configuration for paths, AHP weights, thresholds, and external APIs."""

    db_path: Path = field(default_factory=lambda: BASE_DIR / "data" / "waterlogging.db")
    upload_dir: Path = field(default_factory=lambda: BASE_DIR / "data" / "uploads")
    gradcam_dir: Path = field(default_factory=lambda: BASE_DIR / "data" / "gradcam")
    weights_dir: Path = field(default_factory=lambda: BASE_DIR / "models" / "weights")
    open_meteo_url: str = "https://api.open-meteo.com/v1/forecast"
    snap_buffer_m: float = 25.0
    snap_fallback_max_m: float = 1000.0
    advisory_radius_m: float = 500.0
    ahp_weights: tuple[tuple[str, float], ...] = (
        ("visual", 0.40),
        ("rain", 0.25),
        ("twi", 0.15),
        ("slope", 0.10),
        ("history", 0.10),
    )
    risk_moderate_threshold: float = 0.35
    risk_severe_threshold: float = 0.65
    stage1_threshold: float | None = None


def get_settings() -> Settings:
    """Return Settings with optional environment variable path overrides."""
    raw_stage1_threshold = os.getenv("WATERLOGGING_STAGE1_THRESHOLD", "").strip()
    stage1_threshold = float(raw_stage1_threshold) if raw_stage1_threshold else None
    return Settings(
        db_path=Path(os.getenv("WATERLOGGING_DB_PATH", str(BASE_DIR / "data" / "waterlogging.db"))),
        upload_dir=Path(os.getenv("WATERLOGGING_UPLOAD_DIR", str(BASE_DIR / "data" / "uploads"))),
        gradcam_dir=Path(os.getenv("WATERLOGGING_GRADCAM_DIR", str(BASE_DIR / "data" / "gradcam"))),
        weights_dir=Path(os.getenv("WATERLOGGING_WEIGHTS_DIR", str(BASE_DIR / "models" / "weights"))),
        stage1_threshold=stage1_threshold,
    )
