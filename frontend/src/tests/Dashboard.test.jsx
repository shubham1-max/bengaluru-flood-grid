import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const maplibreMocks = vi.hoisted(() => {
  const instances = [];

  function createMockMap(options) {
    const mapListeners = new Map();
    const layerListeners = new Map();
    const sources = new Map();
    const layers = new Map();

    const instance = {
      options,
      sources,
      layers,
      on: vi.fn((event, layerOrHandler, maybeHandler) => {
        if (typeof layerOrHandler === "function") {
          const list = mapListeners.get(event) || [];
          list.push(layerOrHandler);
          mapListeners.set(event, list);
        } else if (typeof maybeHandler === "function") {
          const key = `${event}:${layerOrHandler}`;
          const list = layerListeners.get(key) || [];
          list.push(maybeHandler);
          layerListeners.set(key, list);
        }
        return instance;
      }),
      off: vi.fn(),
      remove: vi.fn(),
      flyTo: vi.fn(),
      easeTo: vi.fn(),
      fitBounds: vi.fn(),
      zoomIn: vi.fn(),
      zoomOut: vi.fn(),
      isStyleLoaded: vi.fn(() => true),
      getStyle: vi.fn(() => ({
        sources: { openmaptiles: { type: "vector" } },
        layers: [{ id: "waterway-label", type: "symbol" }],
      })),
      setStyle: vi.fn(() => {
        sources.clear();
        layers.clear();
      }),
      addSource: vi.fn((id, def) => {
        const sourceObj = {
          ...def,
          setData: vi.fn((nextData) => {
            sourceObj.data = nextData;
          }),
        };
        sources.set(id, sourceObj);
      }),
      getSource: vi.fn((id) => sources.get(id)),
      addLayer: vi.fn((def, beforeId) => {
        layers.set(def.id, { ...def, beforeId });
      }),
      getLayer: vi.fn((id) => layers.get(id)),
      setPaintProperty: vi.fn((layerId, prop, value) => {
        const layer = layers.get(layerId);
        if (layer) {
          layer.paint = { ...(layer.paint || {}), [prop]: value };
        }
      }),
      getCenter: vi.fn(() => ({
        lng: options?.center?.[0] ?? 77.5946,
        lat: options?.center?.[1] ?? 12.9716,
      })),
      getZoom: vi.fn(() => options?.zoom ?? 12.6),
      getCanvas: vi.fn(() => ({ style: {} })),
      trigger(event, payload) {
        for (const fn of mapListeners.get(event) || []) {
          fn(payload);
        }
      },
      triggerLayer(event, layerId, payload) {
        for (const fn of layerListeners.get(`${event}:${layerId}`) || []) {
          fn(payload);
        }
      },
    };

    instances.push(instance);
    return instance;
  }

  return { instances, createMockMap };
});

vi.mock("maplibre-gl/dist/maplibre-gl-worker.mjs?url", () => ({
  default: "/mock-maplibre-worker.mjs",
}));

vi.mock("maplibre-gl", () => {
  const Map = vi.fn(function MockMap(options) {
    return maplibreMocks.createMockMap(options);
  });
  const Popup = vi.fn(function MockPopup() {
    return {
      setLngLat: vi.fn().mockReturnThis(),
      setHTML: vi.fn().mockReturnThis(),
      addTo: vi.fn().mockReturnThis(),
      remove: vi.fn(),
    };
  });
  const setWorkerUrl = vi.fn();
  return { Map, Popup, setWorkerUrl };
});

import App from "../App";
import CommuterAdvisory from "../components/CommuterAdvisory";
import FloodMap, { LOCALITIES, PRESETS, SATELLITE_STYLE } from "../components/FloodMap";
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
  beforeEach(() => {
    maplibreMocks.instances.length = 0;
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1440,
    });
  });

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

    const bbmpTab = screen.queryByRole("tab", { name: /BBMP Dispatch/i });
    if (bbmpTab) {
      fireEvent.click(bbmpTab);
    }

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

  it("test_maplibre_initial_overview_preset_switch_and_locality_flyto", async () => {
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
      return Promise.resolve({ ok: true, json: async () => ({ status: "ok", model_mode: "cbam_onnx" }) });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    expect(Object.keys(LOCALITIES)).toEqual([
      "overview",
      "vidhana",
      "cubbon",
      "indiranagar",
      "koramangala",
      "jayanagar",
      "malleshwaram",
      "hsr",
      "whitefield",
      "hebbal",
      "ecity",
    ]);
    expect(PRESETS.liberty.isRaster).toBe(false);
    expect(PRESETS.bright.isRaster).toBe(false);
    expect(PRESETS.satellite.isRaster).toBe(true);

    expect(maplibreMocks.instances.length).toBeGreaterThanOrEqual(1);
    const mapInstance = maplibreMocks.instances[0];
    expect(mapInstance.options).toEqual(
      expect.objectContaining({
        center: [77.5946, 12.9716],
        zoom: 12.6,
        pitch: 38,
        bearing: -12,
      })
    );

    const satelliteBtn = screen.getByRole("button", { name: /Satellite/i });
    fireEvent.click(satelliteBtn);
    expect(mapInstance.setStyle).toHaveBeenCalledWith(SATELLITE_STYLE);

    const localitySelect = screen.getByLabelText(/Fly to locality/i);
    fireEvent.change(localitySelect, { target: { value: "koramangala" } });

    expect(mapInstance.flyTo).toHaveBeenCalledWith(
      expect.objectContaining({
        center: [77.6229, 12.9259],
        zoom: 16.0,
        pitch: 45,
      })
    );

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([url]) =>
            String(url).includes("/api/advisory/nearby") &&
            String(url).includes("lat=12.9259") &&
            String(url).includes("lon=77.6229")
        )
      ).toBe(true);
    });

    const toggle3DBtn = screen.getByRole("button", { name: /^(3D|2D)$/i });
    fireEvent.click(toggle3DBtn);
    expect(mapInstance.easeTo).toHaveBeenCalledWith(expect.objectContaining({ pitch: 0 }));

    mapInstance.flyTo.mockClear();
    const recenterBtn = screen.getByRole("button", { name: /Recenter/i });
    fireEvent.click(recenterBtn);
    expect(mapInstance.flyTo).toHaveBeenCalledWith(
      expect.objectContaining({
        center: [77.6229, 12.9259],
        zoom: 16.0,
      })
    );
  });

  it("test_maplibre_reattaches_waterlogging_layers_on_style_load", () => {
    render(
      <FloodMap
        incidents={MOCK_GEOJSON.incidents}
        roadSegments={MOCK_GEOJSON.road_segments}
        onSelectIncident={vi.fn()}
        selectedSegmentId={null}
        onSelectSegment={vi.fn()}
        pickLocationMode={true}
        pickedCoords={{ lat: 12.9716, lon: 77.5946 }}
        onPickCoords={vi.fn()}
        preset="liberty"
        onPresetChange={vi.fn()}
        locality="overview"
        onLocalityChange={vi.fn()}
        drawerOpen={true}
        isReportOpen={false}
      />
    );

    const mapInstance = maplibreMocks.instances[0];
    expect(mapInstance).toBeTruthy();

    act(() => {
      mapInstance.trigger("style.load");
    });

    expect(mapInstance.getLayer("bengaluru-3d-buildings")).toBeTruthy();
    expect(mapInstance.getLayer("bengaluru-3d-buildings")).toEqual(
      expect.objectContaining({
        id: "bengaluru-3d-buildings",
        type: "fill-extrusion",
        source: "openmaptiles",
        minzoom: 14.5,
      })
    );
    expect(mapInstance.getSource("waterlogging-segments-src")).toBeTruthy();
    expect(mapInstance.getSource("waterlogging-incidents-src")).toBeTruthy();
    expect(mapInstance.getSource("report-pin-src")).toBeTruthy();
    expect(mapInstance.getLayer("waterlogging-segments-layer")).toBeTruthy();
    expect(mapInstance.getLayer("waterlogging-incidents-layer")).toBeTruthy();
    expect(mapInstance.getLayer("report-pin-layer")).toBeTruthy();

    // Simulate style switch to raster Satellite wiping sources & layers, then firing style.load
    const { rerender } = render(
      <FloodMap
        incidents={MOCK_GEOJSON.incidents}
        roadSegments={MOCK_GEOJSON.road_segments}
        onSelectIncident={vi.fn()}
        selectedSegmentId={null}
        onSelectSegment={vi.fn()}
        pickLocationMode={false}
        pickedCoords={{ lat: 12.9716, lon: 77.5946 }}
        onPickCoords={vi.fn()}
        preset="satellite"
        onPresetChange={vi.fn()}
        locality="overview"
        onLocalityChange={vi.fn()}
        drawerOpen={true}
        isReportOpen={true}
      />
    );
    const satMap = maplibreMocks.instances[1];
    act(() => {
      satMap.trigger("style.load");
    });
    expect(satMap.getLayer("bengaluru-3d-buildings")).toBeUndefined();
    expect(satMap.getSource("waterlogging-segments-src")).toBeTruthy();
    expect(satMap.getSource("waterlogging-incidents-src")).toBeTruthy();
    expect(satMap.getSource("report-pin-src")).toBeTruthy();
    rerender(<></>);
  });

  it("test_maplibre_click_priority_and_drawer_aware_fitbounds", async () => {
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
      return Promise.resolve({ ok: true, json: async () => ({ status: "ok", model_mode: "cbam_onnx" }) });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await screen.findByTestId("model-mode-badge");

    const mapInstance = maplibreMocks.instances[0];
    act(() => {
      mapInstance.trigger("style.load");
    });

    // Verify both drawer tabs stay mounted with hidden/aria-hidden on inactive tab
    const advisoryTab = screen.getByRole("tab", { name: /Advisory & Incidents/i });
    const bbmpTab = screen.getByRole("tab", { name: /BBMP Dispatch/i });
    expect(advisoryTab).toHaveAttribute("aria-selected", "true");
    expect(bbmpTab).toHaveAttribute("aria-selected", "false");

    const panels = document.querySelectorAll('[role="tabpanel"]');
    expect(panels).toHaveLength(2);
    expect(panels[0]).not.toHaveAttribute("hidden");
    expect(panels[1]).toHaveAttribute("hidden");
    expect(panels[1]).toHaveAttribute("aria-hidden", "true");

    // Clicking map when pickLocationMode is false does NOT open ReportModal or mutate pickedCoords
    act(() => {
      mapInstance.trigger("click", { lngLat: { lng: 77.61, lat: 12.93 }, originalEvent: {} });
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    // Clicking an incident marker opens GradCamModal without mutating pickedCoords
    const incidentProps = MOCK_GEOJSON.incidents.features[0].properties;
    const sharedEvent = {};
    act(() => {
      mapInstance.triggerLayer("click", "waterlogging-incidents-layer", {
        features: [{ properties: incidentProps }],
        lngLat: { lng: 77.6229, lat: 12.9177 },
        originalEvent: sharedEvent,
      });
      mapInstance.trigger("click", {
        lngLat: { lng: 77.6229, lat: 12.9177 },
        originalEvent: sharedEvent,
      });
    });

    const gradcamDialog = await screen.findByRole("dialog");
    expect(gradcamDialog).toHaveTextContent(/Incident #101/i);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    // Segment selection uses drawer-aware padding (left: 460 when desktop drawer open)
    fireEvent.click(bbmpTab);
    expect(panels[1]).not.toHaveAttribute("hidden");
    expect(panels[0]).toHaveAttribute("hidden");

    fireEvent.click(screen.getByRole("button", { name: "Silk Board Junction" }));
    expect(mapInstance.fitBounds).toHaveBeenCalledWith(
      [
        [77.6205, 12.9172],
        [77.625, 12.9181],
      ],
      expect.objectContaining({
        padding: { left: 460, top: 140, bottom: 80, right: 80 },
        maxZoom: 15.8,
      })
    );

    // Escape closes drawer when no modal is open
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.getElementById("telemetry-drawer")).toBeNull();

    // Selecting segment again with drawer closed uses left: 40 padding
    mapInstance.fitBounds.mockClear();
    act(() => {
      mapInstance.triggerLayer("click", "waterlogging-segments-layer", {
        features: [{ properties: { id: "seg-silk-board" } }],
        originalEvent: {},
      });
    });
    expect(mapInstance.fitBounds).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({
        padding: { left: 40, top: 140, bottom: 80, right: 80 },
        maxZoom: 15.8,
      })
    );

    // Pick location mode emits coords on map click and re-opens ReportModal
    fireEvent.click(screen.getByRole("button", { name: /Report Waterlogging/i }));
    fireEvent.click(screen.getByRole("button", { name: /Pick Pin on Map/i }));
    expect(screen.queryByRole("dialog")).toBeNull();

    act(() => {
      mapInstance.trigger("click", { lngLat: { lng: 77.6345, lat: 12.9456 }, originalEvent: {} });
    });
    const reportDialog = await screen.findByRole("dialog");
    expect(reportDialog).toHaveTextContent(/Report Street Waterlogging/i);
    expect(screen.getByLabelText(/Latitude/i)).toHaveValue(12.9456);
    expect(screen.getByLabelText(/Longitude/i)).toHaveValue(77.6345);
  });

  it("test_responsive_drawer_starts_closed_on_mobile_viewport", () => {
    const fetchMock = vi.fn(() => Promise.resolve({ ok: true, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetchMock);

    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 390,
    });

    render(<App />);
    expect(document.getElementById("telemetry-drawer")).toBeNull();

    const toggleBtn = screen.getByRole("button", { name: /Advisory & BBMP/i });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggleBtn);
    expect(document.getElementById("telemetry-drawer")).toBeInTheDocument();
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
  });

  it("test_keyboard_incident_chip_and_satellite_hud_contrast_contract", async () => {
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
      return Promise.resolve({ ok: true, json: async () => ({ status: "ok", model_mode: "cbam_onnx" }) });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(<App />);
    await screen.findByTestId("model-mode-badge");

    // Keyboard-accessible incident chip inside Advisory & Incidents opens GradCamModal
    const chipBtn = await screen.findByRole("button", { name: /#101 · Severe \/ High/i });
    fireEvent.click(chipBtn);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(/Incident #101/i);
    expect(dialog.className).toContain("bg-white");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    // backdrop-blur-md is restricted solely to the segmented style pills container
    const blurElements = container.querySelectorAll(".backdrop-blur-md");
    expect(blurElements).toHaveLength(1);
    expect(blurElements[0]).toHaveAttribute("aria-label", "Map style presets");

    // Switching to Satellite switches floating HUD to bg-slate-950/92 while Drawer stays bg-white/95
    fireEvent.click(screen.getByRole("button", { name: /Satellite/i }));
    const header = container.querySelector("header");
    expect(header.className).toContain("bg-slate-950/92");
    expect(screen.getByTestId("map-coordinates-readout").className).toContain("bg-slate-950/92");
    expect(document.getElementById("telemetry-drawer").className).toContain("bg-white/95");
  });
});
