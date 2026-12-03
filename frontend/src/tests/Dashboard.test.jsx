import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("leaflet", () => {
  const createLayer = () => ({
    addTo: vi.fn().mockReturnThis(),
    clearLayers: vi.fn().mockReturnThis(),
    bindTooltip: vi.fn().mockReturnThis(),
    bindPopup: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    remove: vi.fn(),
    setStyle: vi.fn().mockReturnThis(),
  });

  const createMapInstance = () => ({
    setView: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    off: vi.fn().mockReturnThis(),
    remove: vi.fn(),
    fitBounds: vi.fn(),
    flyTo: vi.fn(),
    invalidateSize: vi.fn(),
  });

  const L = {
    map: vi.fn(createMapInstance),
    tileLayer: vi.fn(createLayer),
    layerGroup: vi.fn(createLayer),
    featureGroup: vi.fn(createLayer),
    circleMarker: vi.fn(createLayer),
    marker: vi.fn(createLayer),
    polyline: vi.fn(createLayer),
    geoJSON: vi.fn(createLayer),
    divIcon: vi.fn(() => ({})),
    icon: vi.fn(() => ({})),
    latLngBounds: vi.fn(() => ({ isValid: () => false })),
  };
  return { default: L, ...L };
});

import App from "../App";
import CommuterAdvisory from "../components/CommuterAdvisory";
import GradCamModal from "../components/GradCamModal";
import MunicipalPanel from "../components/MunicipalPanel";

const MOCK_GEOJSON = {
  incidents: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [77.6229, 12.9177] },
        properties: {
          id: 101,
          segment_id: "seg-silk-board",
          severity_class: "L3",
          visual_score: 0.92,
          risk_score: 0.84,
          risk_level: "Severe / High",
          snap_distance_m: 8.4,
          snapped: true,
          image_url: "/uploads/sample_flood.jpg",
          gradcam_url: "/gradcam/sample_gradcam.png",
          created_at: "2026-12-03T01:30:00Z",
        },
      },
    ],
  },
  road_segments: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [
            [77.6205, 12.9172],
            [77.625, 12.9181],
          ],
        },
        properties: {
          id: "seg-silk-board",
          name: "Silk Board Junction",
          risk_score: 0.84,
          risk_level: "Severe / High",
          twi_norm: 0.82,
          slope_norm: 0.14,
        },
      },
    ],
  },
};

const MOCK_ADVISORY = {
  alerts: [
    {
      type: "road_segment",
      id: "seg-silk-board",
      name: "Silk Board Junction",
      segment_id: "seg-silk-board",
      distance_m: 185,
      risk_score: 0.84,
      risk_level: "Severe / High",
      severity_class: "L3",
      vehicle_guidance: "Avoid route: unsafe for two-wheelers and sedans (>30cm waterlogging risk).",
    },
  ],
  has_severe_warning: true,
  warning_banner:
    "Severe waterlogging <500m ahead near Silk Board Junction (185m away). Two-wheelers and sedans advised to detour.",
};

const MOCK_HOTSPOTS = [
  {
    priority_rank: 1,
    segment_id: "seg-silk-board",
    name: "Silk Board Junction",
    risk_score: 0.84,
    risk_level: "Severe / High",
    twi_norm: 0.82,
    slope_norm: 0.14,
    total_incidents: 4,
    severe_incidents: 3,
    latest_incident_at: "2026-12-03T01:30:00Z",
  },
  {
    priority_rank: 2,
    segment_id: "seg-kr-road",
    name: "V.V. Puram / KR Road",
    risk_score: 0.48,
    risk_level: "Moderate",
    twi_norm: 0.61,
    slope_norm: 0.31,
    total_incidents: 2,
    severe_incidents: 0,
    latest_incident_at: "2026-12-03T00:15:00Z",
  },
];

describe("Waterlogging GIS Dashboard", () => {
  it("test_timeframe_and_severity_filters_trigger_api_fetch", async () => {
    const fetchMock = vi.fn((url) => {
      const target = String(url);
      if (target.includes("/api/map/geojson")) {
        return Promise.resolve({ ok: true, json: async () => MOCK_GEOJSON });
      }
      if (target.includes("/api/advisory/nearby")) {
        return Promise.resolve({ ok: true, json: async () => MOCK_ADVISORY });
      }
      if (target.includes("/api/municipal/hotspots")) {
        return Promise.resolve({ ok: true, json: async () => ({ hotspots: MOCK_HOTSPOTS, total: 2 }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes("/api/map/geojson?hours=24&severity=all"))
      ).toBe(true);
    });

    const timeControl =
      screen.queryByRole("button", { name: /^1h$/i }) ||
      screen.queryByLabelText(/timeframe/i);
    expect(timeControl).toBeTruthy();

    if (timeControl.tagName === "SELECT") {
      fireEvent.change(timeControl, { target: { value: "1" } });
    } else {
      fireEvent.click(timeControl);
    }

    const severityControl =
      screen.queryByRole("button", { name: /^L3$/i }) ||
      screen.queryByLabelText(/severity/i);
    expect(severityControl).toBeTruthy();

    if (severityControl.tagName === "SELECT") {
      fireEvent.change(severityControl, { target: { value: "L3" } });
    } else {
      fireEvent.click(severityControl);
    }

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes("/api/map/geojson?hours=1&severity=L3"))
      ).toBe(true);
    });
  });

  it("test_commuter_advisory_displays_500m_severe_warning", () => {
    const onRefresh = vi.fn();
    render(
      <CommuterAdvisory
        advisory={MOCK_ADVISORY}
        loading={false}
        error={null}
        coords={{ lat: 12.9177, lon: 77.6229 }}
        onRefreshLocation={onRefresh}
      />
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/Severe waterlogging/i);
    const alertsList = screen.getByRole("list");
    expect(alertsList).toHaveTextContent(/Silk Board Junction/i);
    expect(alertsList).toHaveTextContent(/185 m away/i);
    expect(alertsList).toHaveTextContent(/unsafe for two-wheelers and sedans/i);

    fireEvent.click(screen.getByRole("button", { name: /Use My GPS/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("test_gradcam_modal_renders_original_and_heatmap_images", () => {
    const onClose = vi.fn();
    const { rerender } = render(<GradCamModal incident={null} onClose={onClose} />);
    expect(screen.queryByRole("dialog")).toBeNull();

    const incident = MOCK_GEOJSON.incidents.features[0].properties;
    rerender(<GradCamModal incident={incident} onClose={onClose} />);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");

    const originalImg = screen.getByAltText(/Original street photo/i);
    const gradcamImg = screen.getByAltText(/Grad-CAM heatmap overlay/i);
    expect(originalImg).toHaveAttribute("src", "/uploads/sample_flood.jpg");
    expect(gradcamImg).toHaveAttribute("src", "/gradcam/sample_gradcam.png");

    expect(screen.getByTestId("gradcam-severity-badge")).toHaveTextContent(/L3/);
    expect(dialog).toHaveTextContent("0.92");
    expect(dialog).toHaveTextContent("0.84");
    expect(dialog).toHaveTextContent(/Severe \/ High/);
    expect(dialog).toHaveTextContent(/8\.4 m/);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("test_municipal_panel_renders_hotspots_and_csv_export", () => {
    const onSelectSegment = vi.fn();
    render(
      <MunicipalPanel
        hotspots={MOCK_HOTSPOTS}
        loading={false}
        error={null}
        geojsonData={MOCK_GEOJSON}
        onSelectSegment={onSelectSegment}
      />
    );

    expect(screen.getByText("#1")).toBeInTheDocument();
    expect(screen.getByText("Silk Board Junction")).toBeInTheDocument();
    expect(screen.getByText("V.V. Puram / KR Road")).toBeInTheDocument();
    expect(screen.getByText(/4 \(3 severe\)/i)).toBeInTheDocument();

    const csvLink = screen.getByRole("link", { name: /Export CSV/i });
    expect(csvLink).toHaveAttribute("href", "/api/municipal/hotspots?format=csv");

    fireEvent.click(screen.getByRole("button", { name: "Silk Board Junction" }));
    expect(onSelectSegment).toHaveBeenCalledWith("seg-silk-board");

    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    const geojsonBtn = screen.getByRole("button", { name: /Export GeoJSON/i });
    fireEvent.click(geojsonBtn);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
  });

  it("test_health_model_mode_badge_and_live_weather_refresh", async () => {
    const fetchMock = vi.fn((url, options = {}) => {
      const target = String(url);
      if (target.includes("/api/health")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ status: "ok", model_mode: "cbam_onnx" }),
        });
      }
      if (target.includes("/api/risk/refresh-weather") && options.method === "POST") {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            segments_updated: 50,
            weather_cells_fetched: 4,
            rain_norm_avg: 0.42,
            source: "open_meteo",
          }),
        });
      }
      if (target.includes("/api/map/geojson")) {
        return Promise.resolve({ ok: true, json: async () => MOCK_GEOJSON });
      }
      if (target.includes("/api/advisory/nearby")) {
        return Promise.resolve({ ok: true, json: async () => MOCK_ADVISORY });
      }
      if (target.includes("/api/municipal/hotspots")) {
        return Promise.resolve({ ok: true, json: async () => ({ hotspots: MOCK_HOTSPOTS, total: 2 }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    const badge = await screen.findByTestId("model-mode-badge");
    expect(badge).toHaveTextContent("ML: CBAM-ResNet50 ONNX");

    const refreshWeatherBtn = screen.getByRole("button", { name: /Refresh Live Weather Risk/i });
    fireEvent.click(refreshWeatherBtn);

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([url, opts]) =>
            String(url).includes("/api/risk/refresh-weather") && opts?.method === "POST"
        )
      ).toBe(true);
    });

    const weatherStatus = await screen.findByTestId("weather-refresh-status");
    expect(weatherStatus).toHaveTextContent(/Updated 50 segments/i);
    expect(weatherStatus).toHaveTextContent(/0\.42/);

    await waitFor(() => {
      const hotspotCalls = fetchMock.mock.calls.filter(([url]) =>
        String(url).includes("/api/municipal/hotspots")
      );
      expect(hotspotCalls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it("test_health_heuristic_fallback_badge_renders", async () => {
    const fetchMock = vi.fn((url) => {
      const target = String(url);
      if (target.includes("/api/health")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ status: "ok", model_mode: "heuristic_fallback" }),
        });
      }
      if (target.includes("/api/map/geojson")) {
        return Promise.resolve({ ok: true, json: async () => MOCK_GEOJSON });
      }
      if (target.includes("/api/advisory/nearby")) {
        return Promise.resolve({ ok: true, json: async () => MOCK_ADVISORY });
      }
      if (target.includes("/api/municipal/hotspots")) {
        return Promise.resolve({ ok: true, json: async () => ({ hotspots: MOCK_HOTSPOTS, total: 2 }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    const badge = await screen.findByTestId("model-mode-badge");
    expect(badge).toHaveTextContent("ML: Heuristic Fallback");
  });
});
