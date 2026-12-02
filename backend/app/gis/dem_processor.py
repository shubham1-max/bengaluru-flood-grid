"""DEM hydrological preprocessing: Planchon-Darboux sink filling, D8 flow, Slope, and TWI."""

from __future__ import annotations

from collections import deque
import math

import numpy as np

_SQRT2 = math.sqrt(2.0)
_D8_OFFSETS: tuple[tuple[int, int, float], ...] = (
    (-1, 0, 1.0),
    (-1, 1, _SQRT2),
    (0, 1, 1.0),
    (1, 1, _SQRT2),
    (1, 0, 1.0),
    (1, -1, _SQRT2),
    (0, -1, 1.0),
    (-1, -1, _SQRT2),
)
_MIN_SLOPE_RAD = 1e-3


def _validate_dem(dem: np.ndarray) -> np.ndarray:
    arr = np.asarray(dem, dtype=np.float64)
    if arr.ndim != 2 or arr.shape[0] == 0 or arr.shape[1] == 0:
        raise ValueError("DEM must be a non-empty 2D array.")
    if not np.all(np.isfinite(arr)):
        raise ValueError("DEM must contain only finite elevation values.")
    return arr


def _normalize_01(values: np.ndarray) -> np.ndarray:
    vmin = float(np.min(values))
    vmax = float(np.max(values))
    span = vmax - vmin
    if span <= 1e-12:
        return np.zeros_like(values, dtype=np.float64)
    return np.clip((values - vmin) / span, 0.0, 1.0)


def fill_sinks_planchon_darboux(
    dem: np.ndarray,
    epsilon: float = 1e-4,
) -> np.ndarray:
    """Fill closed depressions in a 2D DEM using the Planchon-Darboux algorithm.

    Args:
        dem: 2D elevation grid (meters).
        epsilon: Small positive drainage gradient added when raising pit cells.

    Returns:
        2D float64 array with local depressions filled to spill elevation.
    """
    if epsilon < 0.0:
        raise ValueError("epsilon must be non-negative.")
    elev = _validate_dem(dem)
    rows, cols = elev.shape
    if rows < 3 or cols < 3:
        return elev.copy()

    filled = np.full((rows, cols), np.inf, dtype=np.float64)
    filled[0, :] = elev[0, :]
    filled[-1, :] = elev[-1, :]
    filled[:, 0] = elev[:, 0]
    filled[:, -1] = elev[:, -1]

    # ponytail: alternating row-major / reverse sweeps in pure Python suffice for
    # small/medium Bengaluru DEM tiles; upgrade path is Cython/richdem for citywide 1m LiDAR.
    changed = True
    forward = True
    while changed:
        changed = False
        r_iter = range(1, rows - 1) if forward else range(rows - 2, 0, -1)
        c_range = range(1, cols - 1) if forward else range(cols - 2, 0, -1)
        for r in r_iter:
            for c in c_range:
                if filled[r, c] <= elev[r, c]:
                    continue
                min_neighbor = min(
                    filled[r + dr, c + dc] for dr, dc, _ in _D8_OFFSETS
                )
                target = max(elev[r, c], min_neighbor + epsilon)
                if target < filled[r, c]:
                    filled[r, c] = target
                    changed = True
        forward = not forward

    return filled


def _compute_d8_flow_accumulation(
    filled_dem: np.ndarray,
    cell_size_m: float,
) -> np.ndarray:
    """Compute D8 single-direction flow accumulation `a = (upstream + 1) * cell_size_m`."""
    rows, cols = filled_dem.shape
    receiver_r = np.full((rows, cols), -1, dtype=np.int32)
    receiver_c = np.full((rows, cols), -1, dtype=np.int32)
    in_degree = np.zeros((rows, cols), dtype=np.int32)

    for r in range(rows):
        for c in range(cols):
            best_slope = 0.0
            best_nr = -1
            best_nc = -1
            center_z = filled_dem[r, c]
            for dr, dc, dist_mult in _D8_OFFSETS:
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < cols:
                    drop = center_z - filled_dem[nr, nc]
                    if drop > 0.0:
                        slope = drop / (dist_mult * cell_size_m)
                        if slope > best_slope:
                            best_slope = slope
                            best_nr = nr
                            best_nc = nc
            if best_nr >= 0:
                receiver_r[r, c] = best_nr
                receiver_c[r, c] = best_nc
                in_degree[best_nr, best_nc] += 1

    upstream_count = np.zeros((rows, cols), dtype=np.float64)
    queue: deque[tuple[int, int]] = deque(
        (int(r), int(c)) for r, c in np.argwhere(in_degree == 0)
    )

    while queue:
        r, c = queue.popleft()
        nr = int(receiver_r[r, c])
        nc = int(receiver_c[r, c])
        if nr >= 0:
            upstream_count[nr, nc] += upstream_count[r, c] + 1.0
            in_degree[nr, nc] -= 1
            if in_degree[nr, nc] == 0:
                queue.append((nr, nc))

    return (upstream_count + 1.0) * cell_size_m


def compute_terrain_indices(
    dem: np.ndarray,
    cell_size_m: float = 30.0,
) -> dict[str, np.ndarray]:
    """Derive filled DEM, D8 flow accumulation, Slope, and TWI indices.

    Uses `TWI = ln(a / tan(max(beta, 1e-3)))` so flat zero-slope pixels never
    produce `NaN` or `inf`.
    """
    if cell_size_m <= 0.0:
        raise ValueError("cell_size_m must be positive.")

    filled_dem = fill_sinks_planchon_darboux(dem)
    flow_acc = _compute_d8_flow_accumulation(filled_dem, cell_size_m)

    rows, cols = filled_dem.shape
    if rows < 2 or cols < 2:
        slope_rad = np.zeros((rows, cols), dtype=np.float64)
    else:
        dz_dy, dz_dx = np.gradient(filled_dem, cell_size_m)
        slope_rad = np.arctan(np.hypot(dz_dx, dz_dy))

    twi = np.log(flow_acc / np.tan(np.maximum(slope_rad, _MIN_SLOPE_RAD)))

    return {
        "filled_dem": filled_dem,
        "flow_acc": flow_acc,
        "slope_rad": slope_rad,
        "slope_norm": _normalize_01(slope_rad),
        "twi": twi,
        "twi_norm": _normalize_01(twi),
    }
