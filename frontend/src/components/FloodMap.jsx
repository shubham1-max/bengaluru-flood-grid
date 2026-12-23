import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Map as MapLibreMap, Popup, setWorkerUrl } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { Compass, Crosshair, Minus, Plus } from "lucide-react";

export const LOCALITIES = {
  overview:     { label: "All Bengaluru · Citywide",   lng: 77.5946, lat: 12.9716, zoom: 12.6 },
  vidhana:      { label: "Vidhana Soudha · Palace Rd", lng: 77.5906, lat: 12.9796, zoom: 16.2 },
  cubbon:       { label: "Cubbon Park · MG Rd",        lng: 77.5933, lat: 12.9750, zoom: 15.8 },
  indiranagar:  { label: "Indiranagar · East",         lng: 77.6499, lat: 12.9699, zoom: 16.0 },
  koramangala:  { label: "Koramangala · South-East",   lng: 77.6229, lat: 12.9259, zoom: 16.0 },
  jayanagar:    { label: "Jayanagar · South",          lng: 77.5950, lat: 12.9250, zoom: 15.8 },
  malleshwaram: { label: "Malleshwaram · North-West",  lng: 77.5643, lat: 13.0031, zoom: 15.8 },
  hsr:          { label: "HSR Layout · South-East",    lng: 77.6400, lat: 12.9100, zoom: 15.8 },
  whitefield:   { label: "Whitefield · East IT Hub",   lng: 77.7150, lat: 12.9700, zoom: 15.6 },
  hebbal:       { label: "Hebbal · North Gateway",     lng: 77.5900, lat: 13.0400, zoom: 15.6 },
  ecity:        { label: "Electronic City · South",    lng: 77.6700, lat: 12.8500, zoom: 15.6 },
};

export const SATELLITE_STYLE = {
  version: 8,
  name: "Bengaluru Satellite Hybrid",
  sources: {
    "esri-imagery": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: "Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics",
    },
    "esri-labels": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    { id: "satellite-imagery", type: "raster", source: "esri-imagery" },
    { id: "satellite-labels", type: "raster", source: "esri-labels" },
  ],
};

export const PRESETS = {
  liberty: {
    label: "Liberty 3D",
    style: "https://tiles.openfreemap.org/styles/liberty",
    dark: false,
    isRaster: false,
  },
  bright: {
    label: "Bright Street",
    style: "https://tiles.openfreemap.org/styles/bright",
    dark: false,
    isRaster: false,
  },
  satellite: {
    label: "Satellite",
    style: SATELLITE_STYLE,
    dark: true,
    isRaster: true,
  },
};

const EMPTY_FC = { type: "FeatureCollection", features: [] };

function buildSegmentsLineWidth(selectedSegmentId) {
  return [
    "case",
    ["==", ["get", "id"], selectedSegmentId || ""],
    8,
    [
      "match",
      ["get", "risk_level"],
      "Severe / High",
      5,
      "Moderate",
      4.5,
      4,
    ],
  ];
}

export default function FloodMap({
  incidents,
  roadSegments,
  onSelectIncident,
  selectedSegmentId = null,
  onSelectSegment,
  pickLocationMode = false,
  pickedCoords = null,
  onPickCoords,
  loading = false,
  preset: controlledPreset,
  onPresetChange,
  locality: controlledLocality,
  onLocalityChange,
  drawerOpen = true,
  isReportOpen = false,
}) {
  const [internalPreset, setInternalPreset] = useState("liberty");
  const [internalLocality, setInternalLocality] = useState("overview");
  const activePreset = controlledPreset ?? internalPreset;
  const activeLocality = controlledLocality ?? internalLocality;

  const [is3D, setIs3D] = useState(true);
  const [mapActive, setMapActive] = useState(false);
  const initialLoc = LOCALITIES[activeLocality] || LOCALITIES.overview;
  const [viewState, setViewState] = useState({
    lat: initialLoc.lat,
    lng: initialLoc.lng,
    zoom: initialLoc.zoom,
  });

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const popupRef = useRef(null);
  const styleLoadedRef = useRef(false);

  const presetRef = useRef(activePreset);
  const prevPresetRef = useRef(activePreset);
  const prevLocalityRef = useRef(activeLocality);
  const is3DRef = useRef(is3D);

  const roadSegmentsRef = useRef(roadSegments);
  const incidentsRef = useRef(incidents);
  const pickedCoordsRef = useRef(pickedCoords);
  const pickLocationModeRef = useRef(pickLocationMode);
  const isReportOpenRef = useRef(isReportOpen);
  const selectedSegmentIdRef = useRef(selectedSegmentId);
  const drawerOpenRef = useRef(drawerOpen);

  const onSelectIncidentRef = useRef(onSelectIncident);
  const onSelectSegmentRef = useRef(onSelectSegment);
  const onPickCoordsRef = useRef(onPickCoords);

  useEffect(() => {
    presetRef.current = activePreset;
    is3DRef.current = is3D;
    roadSegmentsRef.current = roadSegments;
    incidentsRef.current = incidents;
    pickedCoordsRef.current = pickedCoords;
    pickLocationModeRef.current = pickLocationMode;
    isReportOpenRef.current = isReportOpen;
    selectedSegmentIdRef.current = selectedSegmentId;
    drawerOpenRef.current = drawerOpen;
    onSelectIncidentRef.current = onSelectIncident;
    onSelectSegmentRef.current = onSelectSegment;
    onPickCoordsRef.current = onPickCoords;
  });

  const ensure3DBuildings = useCallback((map) => {
    try {
      const presetCfg = PRESETS[presetRef.current] ?? PRESETS.liberty;
      if (presetCfg.isRaster || map.getLayer?.("bengaluru-3d-buildings")) {
        return;
      }
      const style = map.getStyle?.();
      const sources = style?.sources;
      if (!sources || Object.keys(sources).length === 0) {
        return;
      }
      const sourceKey = sources.openmaptiles ? "openmaptiles" : Object.keys(sources)[0];
      if (!sourceKey) {
        return;
      }
      const firstSymbolId = style?.layers?.find((layer) => layer.type === "symbol")?.id;
      map.addLayer?.(
        {
          id: "bengaluru-3d-buildings",
          source: sourceKey,
          "source-layer": "building",
          type: "fill-extrusion",
          minzoom: 14.5,
          paint: {
            "fill-extrusion-color": "#d8dee9",
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], ["get", "height"], 14],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": 0.85,
          },
        },
        firstSymbolId
      );
    } catch {
      // Safe guard for jsdom or partial MapLibre style mocks.
    }
  }, []);

  const syncWaterloggingSourcesAndLayers = useCallback((map) => {
    if (!map) return;
    try {
      const segmentsData = roadSegmentsRef.current ?? EMPTY_FC;
      const existingSegmentsSrc = map.getSource?.("waterlogging-segments-src");
      if (existingSegmentsSrc) {
        existingSegmentsSrc.setData?.(segmentsData);
      } else {
        map.addSource?.("waterlogging-segments-src", {
          type: "geojson",
          data: segmentsData,
        });
      }

      if (!map.getLayer?.("waterlogging-segments-layer")) {
        map.addLayer?.({
          id: "waterlogging-segments-layer",
          type: "line",
          source: "waterlogging-segments-src",
          layout: {
            "line-join": "round",
            "line-cap": "round",
          },
          paint: {
            "line-color": [
              "match",
              ["get", "risk_level"],
              "Severe / High",
              "#B91C1C",
              "Moderate",
              "#B45309",
              "#15803D",
            ],
            "line-width": buildSegmentsLineWidth(selectedSegmentIdRef.current),
            "line-opacity": 0.9,
          },
        });
      } else {
        map.setPaintProperty?.(
          "waterlogging-segments-layer",
          "line-width",
          buildSegmentsLineWidth(selectedSegmentIdRef.current)
        );
      }

      const incidentsData = incidentsRef.current ?? EMPTY_FC;
      const existingIncidentsSrc = map.getSource?.("waterlogging-incidents-src");
      if (existingIncidentsSrc) {
        existingIncidentsSrc.setData?.(incidentsData);
      } else {
        map.addSource?.("waterlogging-incidents-src", {
          type: "geojson",
          data: incidentsData,
        });
      }

      if (!map.getLayer?.("waterlogging-incidents-layer")) {
        map.addLayer?.({
          id: "waterlogging-incidents-layer",
          type: "circle",
          source: "waterlogging-incidents-src",
          paint: {
            "circle-radius": ["match", ["get", "severity_class"], "L3", 9, 7],
            "circle-color": [
              "match",
              ["get", "severity_class"],
              "L3",
              "#B91C1C",
              "L2",
              "#B45309",
              "L1",
              "#15803D",
              "L0",
              "#334155",
              "#15803D",
            ],
            "circle-stroke-color": "#FFFFFF",
            "circle-stroke-width": 2,
            "circle-opacity": 0.94,
          },
        });
      }

      const coords = pickedCoordsRef.current;
      const showPin =
        (pickLocationModeRef.current || isReportOpenRef.current) &&
        coords &&
        Number.isFinite(coords.lat) &&
        Number.isFinite(coords.lon);

      const pinData = showPin
        ? {
            type: "FeatureCollection",
            features: [
              {
                type: "Feature",
                geometry: {
                  type: "Point",
                  coordinates: [coords.lon, coords.lat],
                },
                properties: {
                  label: `Selected report pin (${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)})`,
                },
              },
            ],
          }
        : EMPTY_FC;

      const existingPinSrc = map.getSource?.("report-pin-src");
      if (existingPinSrc) {
        existingPinSrc.setData?.(pinData);
      } else {
        map.addSource?.("report-pin-src", {
          type: "geojson",
          data: pinData,
        });
      }

      if (!map.getLayer?.("report-pin-layer")) {
        map.addLayer?.({
          id: "report-pin-layer",
          type: "circle",
          source: "report-pin-src",
          paint: {
            "circle-radius": 9,
            "circle-color": "#FFFFFF",
            "circle-stroke-color": "#0F4C81",
            "circle-stroke-width": 3,
          },
        });
      }
    } catch {
      // Safe guard for jsdom or partial MapLibre mocks.
    }
  }, []);

  const fitSegmentBounds = useCallback((segId) => {
    const map = mapRef.current;
    if (!map || !segId) {
      return;
    }
    const features = roadSegmentsRef.current?.features ?? [];
    const feature = features.find((f) => f?.properties?.id === segId);
    const coords = feature?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length === 0) {
      return;
    }

    try {
      let minLng = Infinity;
      let minLat = Infinity;
      let maxLng = -Infinity;
      let maxLat = -Infinity;

      for (const pt of coords) {
        if (!Array.isArray(pt) || pt.length < 2) continue;
        const [lng, lat] = pt;
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
        if (lng < minLng) minLng = lng;
        if (lat < minLat) minLat = lat;
        if (lng > maxLng) maxLng = lng;
        if (lat > maxLat) maxLat = lat;
      }
      if (!Number.isFinite(minLng)) return;

      const isDesktop = typeof window !== "undefined" ? window.innerWidth >= 1024 : true;
      map.fitBounds?.(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        {
          padding: {
            left: isDesktop && drawerOpenRef.current ? 460 : 40,
            top: 140,
            bottom: 80,
            right: 80,
          },
          maxZoom: 15.8,
          duration: 800,
        }
      );
    } catch {
      // Safe guard for partial MapLibre mocks.
    }
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return undefined;
    }

    let mapInstance = null;
    try {
      if (typeof MapLibreMap !== "function") {
        return undefined;
      }

      const startLoc = LOCALITIES[activeLocality] || LOCALITIES.overview;
      const startPreset = PRESETS[presetRef.current] || PRESETS.liberty;

      if (typeof setWorkerUrl === "function" && maplibreWorkerUrl) {
        setWorkerUrl(maplibreWorkerUrl);
      }

      styleLoadedRef.current = false;
      mapInstance = new MapLibreMap({
        container,
        style: startPreset.style,
        center: [startLoc.lng, startLoc.lat],
        zoom: startLoc.zoom,
        pitch: 38,
        bearing: -12,
        antialias: true,
        attributionControl: { compact: true },
      });

      const collapseCompactAttribution = () => {
        container.querySelectorAll?.(".maplibregl-ctrl-attrib.maplibregl-compact").forEach((el) => {
          el.classList.remove("maplibregl-compact-show");
          el.removeAttribute("open");
        });
      };
      collapseCompactAttribution();
      mapInstance.once?.("load", collapseCompactAttribution);

      mapInstance.on?.("style.load", () => {
        styleLoadedRef.current = true;
        ensure3DBuildings(mapInstance);
        syncWaterloggingSourcesAndLayers(mapInstance);
      });

      mapInstance.on?.("click", "waterlogging-incidents-layer", (event) => {
        const feature = event?.features?.[0];
        if (!feature) return;
        if (event.originalEvent) {
          event.originalEvent._handledByIncident = true;
        }
        onSelectIncidentRef.current?.(feature.properties ?? {});
      });

      mapInstance.on?.("click", "waterlogging-segments-layer", (event) => {
        if (event?.originalEvent?._handledByIncident) return;
        const feature = event?.features?.[0];
        const segId = feature?.properties?.id;
        if (segId) {
          if (segId === selectedSegmentIdRef.current) {
            fitSegmentBounds(segId);
          }
          onSelectSegmentRef.current?.(segId);
        }
      });

      mapInstance.on?.("click", (event) => {
        if (!pickLocationModeRef.current) {
          return;
        }
        if (event?.originalEvent?._handledByIncident) {
          return;
        }
        const lngLat = event?.lngLat;
        if (lngLat && Number.isFinite(lngLat.lat) && Number.isFinite(lngLat.lng)) {
          onPickCoordsRef.current?.({
            lat: Number(lngLat.lat.toFixed(6)),
            lon: Number(lngLat.lng.toFixed(6)),
          });
        }
      });

      mapInstance.on?.("move", () => {
        try {
          const center = mapInstance.getCenter?.();
          const zoom = mapInstance.getZoom?.();
          if (
            center &&
            Number.isFinite(center.lat) &&
            Number.isFinite(center.lng) &&
            Number.isFinite(zoom)
          ) {
            setViewState({
              lat: center.lat,
              lng: center.lng,
              zoom,
            });
          }
        } catch {
          // Ignore mocked center/zoom errors.
        }
      });

      const setCanvasCursor = (cursor) => {
        try {
          const canvas = mapInstance.getCanvas?.();
          if (canvas?.style) {
            canvas.style.cursor = cursor;
          }
        } catch {
          // Ignore in mocked jsdom.
        }
      };

      mapInstance.on?.("mouseenter", "waterlogging-incidents-layer", (event) => {
        setCanvasCursor("pointer");
        try {
          const feature = event?.features?.[0];
          const coords = feature?.geometry?.coordinates;
          const props = feature?.properties ?? {};
          if (feature && Array.isArray(coords) && typeof Popup === "function") {
            popupRef.current?.remove?.();
            popupRef.current = new Popup({
              closeButton: false,
              closeOnClick: false,
              offset: 12,
            })
              .setLngLat(coords)
              .setHTML(
                `Incident #${props.id ?? ""} (${props.severity_class ?? ""}) · R=${Number(
                  props.risk_score ?? 0
                ).toFixed(2)}`
              )
              .addTo(mapInstance);
          }
        } catch {
          // Ignore popup errors in partial mocks.
        }
      });

      mapInstance.on?.("mouseleave", "waterlogging-incidents-layer", () => {
        setCanvasCursor(pickLocationModeRef.current ? "crosshair" : "");
        try {
          popupRef.current?.remove?.();
        } catch {
          // Ignore popup cleanup errors.
        }
      });

      mapInstance.on?.("mouseenter", "waterlogging-segments-layer", () => {
        setCanvasCursor("pointer");
      });

      mapInstance.on?.("mouseleave", "waterlogging-segments-layer", () => {
        setCanvasCursor(pickLocationModeRef.current ? "crosshair" : "");
      });

      mapRef.current = mapInstance;
      setMapActive(true);
    } catch {
      // jsdom or WebGL-less environments fall back cleanly to DOM controls & incident chips.
      mapRef.current = null;
      setMapActive(false);
    }

    return () => {
      try {
        popupRef.current?.remove?.();
        mapInstance?.remove?.();
      } catch {
        // Ignore cleanup errors in mocked/jsdom environments.
      }
      mapRef.current = null;
      setMapActive(false);
    };
  }, [ensure3DBuildings, syncWaterloggingSourcesAndLayers, fitSegmentBounds]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!styleLoadedRef.current && typeof map.isStyleLoaded === "function" && !map.isStyleLoaded()) {
      return;
    }
    syncWaterloggingSourcesAndLayers(map);
  }, [
    roadSegments,
    incidents,
    pickedCoords,
    pickLocationMode,
    isReportOpen,
    selectedSegmentId,
    syncWaterloggingSourcesAndLayers,
  ]);

  useEffect(() => {
    presetRef.current = activePreset;
    if (prevPresetRef.current === activePreset) {
      return;
    }
    prevPresetRef.current = activePreset;
    const map = mapRef.current;
    if (!map) return;
    try {
      styleLoadedRef.current = false;
      const nextStyle = (PRESETS[activePreset] ?? PRESETS.liberty).style;
      map.setStyle?.(nextStyle);
    } catch {
      // Safe guard for partial MapLibre mocks.
    }
  }, [activePreset]);

  useEffect(() => {
    if (prevLocalityRef.current === activeLocality) {
      return;
    }
    prevLocalityRef.current = activeLocality;
    const map = mapRef.current;
    const target = LOCALITIES[activeLocality] || LOCALITIES.overview;
    if (!map || !target) return;
    try {
      map.flyTo?.({
        center: [target.lng, target.lat],
        zoom: target.zoom,
        pitch: is3DRef.current ? (activeLocality === "overview" ? 38 : 45) : 0,
        bearing: -12,
        duration: 1100,
      });
    } catch {
      // Safe guard for partial MapLibre mocks.
    }
  }, [activeLocality]);

  useEffect(() => {
    fitSegmentBounds(selectedSegmentId);
  }, [selectedSegmentId, roadSegments, fitSegmentBounds]);

  const handlePresetSelect = (nextPreset) => {
    if (!PRESETS[nextPreset]) return;
    if (onPresetChange) {
      onPresetChange(nextPreset);
    } else {
      setInternalPreset(nextPreset);
    }
  };

  const handleLocalitySelect = (event) => {
    const nextLocality = event.target.value;
    if (!LOCALITIES[nextLocality]) return;
    if (onLocalityChange) {
      onLocalityChange(nextLocality);
    } else {
      setInternalLocality(nextLocality);
    }
  };

  const handleToggle3D = () => {
    const next3D = !is3D;
    setIs3D(next3D);
    try {
      mapRef.current?.easeTo?.({
        pitch: next3D ? 45 : 0,
        duration: 500,
      });
    } catch {
      // Safe guard for partial MapLibre mocks.
    }
  };

  const handleRecenter = () => {
    const target = LOCALITIES[activeLocality] || LOCALITIES.overview;
    try {
      mapRef.current?.flyTo?.({
        center: [target.lng, target.lat],
        zoom: target.zoom,
        pitch: is3D ? (activeLocality === "overview" ? 38 : 45) : 0,
        bearing: -12,
        duration: 900,
      });
    } catch {
      // Safe guard for partial MapLibre mocks.
    }
  };

  const handleZoomIn = () => {
    try {
      mapRef.current?.zoomIn?.({ duration: 300 });
    } catch {
      // Safe guard.
    }
  };

  const handleZoomOut = () => {
    try {
      mapRef.current?.zoomOut?.({ duration: 300 });
    } catch {
      // Safe guard.
    }
  };

  const isDarkHud = Boolean(PRESETS[activePreset]?.dark);
  const hudSurfaceClass = isDarkHud
    ? "bg-[#09090B]/92 text-[#FAF8F2] border-2 border-[#FACC15] shadow-[3px_3px_0px_#FACC15]"
    : "bg-[#FAF8F2] text-[#09090B] border-2 border-[#09090B] shadow-[3px_3px_0px_#09090B]";
  const hudBtnClass = isDarkHud
    ? "bg-[#09090B]/92 text-[#FAF8F2] border-2 border-[#FACC15] shadow-[2px_2px_0px_#FACC15] hover:bg-[#18181B]"
    : "bg-[#FAF8F2] text-[#09090B] border-2 border-[#09090B] shadow-[2px_2px_0px_#09090B] hover:bg-[#FACC15]";
  const hudSelectClass = isDarkHud
    ? "bg-[#18181B] text-[#FAF8F2] border-[1.5px] border-[#FACC15]"
    : "bg-[#FFFFFF] text-[#09090B] border-[1.5px] border-[#09090B]";

  return (
    <section
      className="relative h-full w-full overflow-hidden"
      aria-labelledby="map-section-title"
      data-map-theme={isDarkHud ? "dark" : "light"}
    >
      <h2 id="map-section-title" className="sr-only">
        Bengaluru Road Risk &amp; Incident Telemetry Map
      </h2>

      <div
        ref={containerRef}
        className={`relative h-full w-full bg-[#E2E8F0] [&_.maplibregl-ctrl-bottom-right]:!right-16 [&_.maplibregl-ctrl-bottom-right]:!bottom-2.5 ${
          pickLocationMode ? "cursor-crosshair" : ""
        }`}
        role="region"
        aria-label="Interactive Bengaluru flood risk map"
        data-maplibre-active={mapActive ? "true" : "false"}
      />

      <div
        className="pointer-events-none absolute right-3 top-3 z-20 flex flex-wrap items-center justify-end gap-2"
        aria-label="3D Map style and locality controls"
      >
        <div
          className={`pointer-events-auto inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-[4px] p-1 ${hudSurfaceClass}`}
          role="group"
          aria-label="Map style presets"
        >
          {Object.entries(PRESETS).map(([key, cfg]) => {
            const isActive = activePreset === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={isActive}
                onClick={() => handlePresetSelect(key)}
                className={`min-h-8 cursor-pointer rounded-[2px] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-1 ${
                  isActive
                    ? "bg-[#FACC15] text-[#09090B] border border-[#09090B]"
                    : isDarkHud
                      ? "bg-transparent text-[#FAF8F2] hover:bg-[#18181B]"
                      : "bg-transparent text-[#09090B] hover:bg-[#F1EFE6]"
                }`}
              >
                {cfg.label}
              </button>
            );
          })}
        </div>

        <div
          className={`pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-[4px] px-2.5 py-1 ${hudSurfaceClass}`}
        >
          <label
            htmlFor="locality-select"
            className={`font-mono text-[11px] font-semibold uppercase ${isDarkHud ? "text-[#FACC15]" : "text-[#09090B]"}`}
          >
            Locality
          </label>
          <select
            id="locality-select"
            aria-label="Fly to locality"
            value={activeLocality}
            onChange={handleLocalitySelect}
            className={`min-h-8 max-w-[165px] sm:max-w-[210px] rounded-[2px] px-2 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] ${hudSelectClass}`}
          >
            {Object.entries(LOCALITIES).map(([key, loc]) => (
              <option key={key} value={key}>
                {loc.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {pickLocationMode ? (
        <div
          className="absolute top-16 left-1/2 z-20 inline-flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-1.5 rounded-[4px] border-2 border-[#09090B] bg-[#FACC15] px-3.5 py-1.5 font-mono text-xs font-bold uppercase text-[#09090B] shadow-[4px_4px_0px_#09090B]"
          role="status"
        >
          <Crosshair size={14} aria-hidden="true" className="shrink-0" />
          <span>Click anywhere on the map to set report coordinates</span>
        </div>
      ) : null}

      {loading ? (
        <div
          className={`absolute bottom-14 left-1/2 z-20 -translate-x-1/2 rounded-[4px] px-3 py-1 font-mono text-xs font-semibold uppercase ${hudSurfaceClass}`}
          role="status"
          aria-live="polite"
        >
          Updating map telemetry…
        </div>
      ) : null}

      <div
        className={`absolute bottom-3 left-3 z-20 hidden sm:block rounded-[4px] px-2.5 py-1 font-mono-num text-[11px] font-semibold ${hudSurfaceClass}`}
        data-testid="map-coordinates-readout"
      >
        {viewState.lat.toFixed(4)}° N, {viewState.lng.toFixed(4)}° E · Z {viewState.zoom.toFixed(1)}
      </div>

      <div
        className="pointer-events-none absolute bottom-3 right-3 z-20 flex flex-col items-end gap-1.5"
        role="group"
        aria-label="Map camera controls"
      >
        <button
          type="button"
          aria-pressed={is3D}
          onClick={handleToggle3D}
          className={`pointer-events-auto inline-flex min-h-[44px] min-w-[44px] lg:min-h-9 lg:min-w-9 cursor-pointer items-center justify-center rounded-[4px] px-2.5 font-mono text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2 ${hudBtnClass}`}
        >
          {is3D ? "3D" : "2D"}
        </button>

        <button
          type="button"
          aria-label="Recenter map"
          onClick={handleRecenter}
          className={`pointer-events-auto inline-flex min-h-[44px] min-w-[44px] lg:min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[4px] px-2.5 font-mono text-xs font-semibold uppercase transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2 ${hudBtnClass}`}
        >
          <Compass size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Recenter</span>
        </button>

        <div
          className={`pointer-events-auto flex flex-col overflow-hidden rounded-[4px] ${hudSurfaceClass}`}
        >
          <button
            type="button"
            aria-label="Zoom in"
            onClick={handleZoomIn}
            className={`inline-flex h-[44px] w-[44px] lg:h-9 lg:w-9 cursor-pointer items-center justify-center border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-inset ${
              isDarkHud
                ? "border-[#FACC15] hover:bg-[#18181B]"
                : "border-[#09090B] hover:bg-[#FACC15]"
            }`}
          >
            <Plus size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={handleZoomOut}
            className={`inline-flex h-[44px] w-[44px] lg:h-9 lg:w-9 cursor-pointer items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-inset ${
              isDarkHud ? "hover:bg-[#18181B]" : "hover:bg-[#FACC15]"
            }`}
          >
            <Minus size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
