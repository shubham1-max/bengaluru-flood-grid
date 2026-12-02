"""Saaty Analytic Hierarchy Process (AHP) waterlogging risk fusion engine."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from backend.app.config import Settings, get_settings

# 5x5 Saaty pairwise comparison matrix for:
# [visual_score, rain_norm, twi_norm, slope_inv_norm, history_norm]
_SAATY_PAIRWISE_MATRIX = np.array(
    [
        [1.0, 2.0, 3.0, 4.0, 4.0],
        [1.0 / 2.0, 1.0, 2.0, 3.0, 3.0],
        [1.0 / 3.0, 1.0 / 2.0, 1.0, 2.0, 2.0],
        [1.0 / 4.0, 1.0 / 3.0, 1.0 / 2.0, 1.0, 1.0],
        [1.0 / 4.0, 1.0 / 3.0, 1.0 / 2.0, 1.0, 1.0],
    ],
    dtype=float,
)
_SAATY_RI_N5 = 1.12


@dataclass(frozen=True)
class AhpInputs:
    """Normalized [0, 1] inputs for the 5-factor Saaty AHP risk equation."""

    visual_score: float
    rain_norm: float
    twi_norm: float
    slope_norm: float
    history_norm: float


def clamp01(value: float) -> float:
    """Clamp a numeric value into the closed interval [0.0, 1.0]."""
    return max(0.0, min(1.0, float(value)))


def classify_risk_tier(score: float, settings: Settings | None = None) -> str:
    """Map continuous risk score R in [0, 1] to Low, Moderate, or Severe / High."""
    cfg = settings or get_settings()
    if score < cfg.risk_moderate_threshold:
        return "Low"
    if score < cfg.risk_severe_threshold:
        return "Moderate"
    return "Severe / High"


def compute_ahp_risk(
    inputs: AhpInputs,
    settings: Settings | None = None,
) -> tuple[float, str]:
    """Compute Saaty AHP relative waterlogging risk score R and tier label."""
    cfg = settings or get_settings()
    weights = dict(cfg.ahp_weights)
    raw_score = (
        weights["visual"] * clamp01(inputs.visual_score)
        + weights["rain"] * clamp01(inputs.rain_norm)
        + weights["twi"] * clamp01(inputs.twi_norm)
        + weights["slope"] * (1.0 - clamp01(inputs.slope_norm))
        + weights["history"] * clamp01(inputs.history_norm)
    )
    score = round(clamp01(raw_score), 4)
    return score, classify_risk_tier(score, cfg)


def verify_saaty_consistency() -> tuple[float, float, float]:
    """Return (lambda_max, CI, CR) for the 5x5 Saaty pairwise matrix."""
    n = _SAATY_PAIRWISE_MATRIX.shape[0]
    eigenvalues = np.linalg.eigvals(_SAATY_PAIRWISE_MATRIX)
    lambda_max = float(np.max(eigenvalues.real))
    ci = (lambda_max - n) / (n - 1)
    cr = ci / _SAATY_RI_N5
    return round(lambda_max, 4), round(ci, 4), round(cr, 4)
