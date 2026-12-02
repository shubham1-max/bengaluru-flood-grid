"""Tests for Task 3: gis-hydrology DEM terrain indices and 25m OSM road snapping."""

from __future__ import annotations

import unittest

import numpy as np

from backend.app.gis.dem_processor import (
    compute_terrain_indices,
    fill_sinks_planchon_darboux,
)
from backend.app.gis.osm_snapper import snap_raster_to_segments


class TestGisHydrology(unittest.TestCase):
    """Unit tests for Planchon-Darboux sink filling, D8 TWI, and 25m OSM snapping."""

    def test_twi_handles_zero_slope_without_nan(self) -> None:
        flat_dem = np.full((5, 5), 900.0, dtype=float)
        indices = compute_terrain_indices(flat_dem, cell_size_m=30.0)

        expected_keys = {
            "filled_dem",
            "flow_acc",
            "slope_rad",
            "slope_norm",
            "twi",
            "twi_norm",
        }
        self.assertEqual(set(indices.keys()), expected_keys)

        for key in expected_keys:
            arr = indices[key]
            self.assertEqual(arr.shape, (5, 5), f"Unexpected shape for {key}")
            self.assertTrue(np.all(np.isfinite(arr)), f"Found NaN/inf in {key}")

        self.assertTrue(np.all(indices["twi_norm"] >= 0.0))
        self.assertTrue(np.all(indices["twi_norm"] <= 1.0))
        self.assertTrue(np.all(indices["slope_norm"] >= 0.0))
        self.assertTrue(np.all(indices["slope_norm"] <= 1.0))

    def test_sink_fill_removes_local_depression_and_accumulates_flow(self) -> None:
        bowl_dem = np.array(
            [
                [910.0, 910.0, 910.0, 910.0, 910.0],
                [910.0, 905.0, 905.0, 905.0, 910.0],
                [910.0, 905.0, 900.0, 905.0, 910.0],
                [910.0, 905.0, 904.0, 905.0, 910.0],
                [910.0, 906.0, 902.0, 906.0, 910.0],
            ],
            dtype=float,
        )
        min_rim_elevation = 904.0

        filled_only = fill_sinks_planchon_darboux(bowl_dem)
        self.assertGreaterEqual(float(filled_only[2, 2]), min_rim_elevation)

        indices = compute_terrain_indices(bowl_dem, cell_size_m=30.0)
        filled_dem = indices["filled_dem"]
        flow_acc = indices["flow_acc"]

        self.assertGreaterEqual(float(filled_dem[2, 2]), min_rim_elevation)
        # Downstream outlet (4, 2) and spill cell (3, 2) must accumulate more flow than top ridge (0, 0)
        self.assertGreater(float(flow_acc[3, 2]), float(flow_acc[0, 0]))
        self.assertGreater(float(flow_acc[4, 2]), float(flow_acc[0, 0]))

    def test_osm_snapper_joins_points_within_25m_buffer(self) -> None:
        # North-south KR Road segment around (12.9595, 77.5738)
        segments = [
            {
                "id": "seg-kr",
                "coords": [(12.9580, 77.5738), (12.9610, 77.5738)],
            }
        ]
        # At lat ~12.96 deg, 1 deg lon ~ 108,450 m:
        # +0.00005 deg lon ~ 5.4m (inside 25m)
        # -0.00014 deg lon ~ 15.2m (inside 25m)
        # +0.00074 deg lon ~ 80.2m (outside 25m)
        raster_points = [
            (12.9590, 77.57385, 0.80, 0.20),
            (12.9600, 77.57366, 0.60, 0.40),
            (12.9595, 77.57454, 0.10, 0.90),
        ]

        snapped = snap_raster_to_segments(raster_points, segments, buffer_m=25.0)
        self.assertIn("seg-kr", snapped)
        metrics = snapped["seg-kr"]
        self.assertEqual(metrics["sample_count"], 2)
        self.assertAlmostEqual(metrics["twi_norm"], 0.70, places=4)
        self.assertAlmostEqual(metrics["slope_norm"], 0.30, places=4)


if __name__ == "__main__":
    unittest.main()
