import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api/client";
import { FloodAppProvider, useFloodApp } from "../context/FloodAppContext";

vi.mock("../api/client", () => ({
  fetchHealthStatus: vi.fn(),
  fetchMapGeojson: vi.fn(),
  fetchMunicipalHotspots: vi.fn(),
  fetchNearbyAdvisory: vi.fn(),
  refreshLiveWeatherRisk: vi.fn(),
}));

function ContextProbe() {
  const ctx = useFloodApp();
  return (
    <div>
      <span data-testid="mode">{ctx.modelMode || "none"}</span>
      <span data-testid="incidents">{ctx.incidentCount}</span>
      <span data-testid="severe">{ctx.severeSegmentCount}</span>
      <span data-testid="picked">{`${ctx.pickedCoords.lat},${ctx.pickedCoords.lon}`}</span>
      <button type="button" onClick={() => ctx.handleTimeframeSelect(6)}>
        Filter6h
      </button>
      <button type="button" onClick={() => ctx.handleMapPickCoords({ lat: 12.92, lon: 77.61 })}>
        PickCoords
      </button>
      <button type="button" onClick={() => ctx.handleRefreshWeatherRisk()}>
        SyncRain
      </button>
    </div>
  );
}

describe("FloodAppContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.fetchHealthStatus.mockResolvedValue({ model_mode: "cbam_onnx" });
    api.fetchMapGeojson.mockResolvedValue({
      incidents: { type: "FeatureCollection", features: [{ id: 1, properties: { risk_score: 0.8 } }] },
      road_segments: {
        type: "FeatureCollection",
        features: [{ properties: { id: "seg-1", risk_level: "Severe / High" } }],
      },
    });
    api.fetchNearbyAdvisory.mockResolvedValue({ warning_banner: "Alert", alerts: [] });
    api.fetchMunicipalHotspots.mockResolvedValue({ hotspots: [{ segment_id: "seg-1" }] });
    api.refreshLiveWeatherRisk.mockResolvedValue({
      segments_updated: 14,
      weather_cells_fetched: 9,
      rain_norm_avg: 0.62,
      source: "open_meteo",
    });
  });

  it("hydrates parallel telemetry on mount, refetches on filter change, and persists map picks", async () => {
    render(
      <FloodAppProvider>
        <ContextProbe />
      </FloodAppProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("mode")).toHaveTextContent("cbam_onnx");
      expect(screen.getByTestId("incidents")).toHaveTextContent("1");
      expect(screen.getByTestId("severe")).toHaveTextContent("1");
    });

    act(() => {
      screen.getByText("Filter6h").click();
    });
    await waitFor(() => {
      expect(api.fetchMapGeojson).toHaveBeenCalledWith(expect.objectContaining({ hours: 6 }));
    });

    act(() => {
      screen.getByText("PickCoords").click();
    });
    expect(screen.getByTestId("picked")).toHaveTextContent("12.92,77.61");

    await act(async () => {
      screen.getByText("SyncRain").click();
    });
    expect(api.refreshLiveWeatherRisk).toHaveBeenCalledTimes(1);
  });
});
