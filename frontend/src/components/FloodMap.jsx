import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Crosshair, Layers, MapPin } from "lucide-react";

const BENGALURU_CENTER = [12.9716, 77.5946];
const DEFAULT_ZOOM = 12;

const RISK_STYLE_MAP = {
  "Severe / High": { color: "#B91C1C", weight: 5, label: "Severe / High (R >= 0.65)" },
  Moderate: { color: "#B45309", weight: 4.5, label: "Moderate (0.35 <= R < 0.65)" },
  Low: { color: "#15803D", weight: 4, label: "Low (R < 0.35)" },
};

const SEVERITY_STYLE_MAP = {
  L3: { color: "#B91C1C", label: "L3 Severe (>30cm)" },
  L2: { color: "#B45309", label: "L2 Moderate (15-30cm)" },
  L1: { color: "#15803D", label: "L1 Low (<15cm)" },
  L0: { color: "#334155", label: "L0 Dry" },
};

const MAP_LEGEND_ITEMS = (
  <div className="map-legend" aria-label="Flood risk map legend">
    <div className="legend-group">
      <span className="legend-heading">Road AHP Risk:</span>
      <span className="legend-item">
        <span className="legend-line legend-line--low" aria-hidden="true" />
        Low (&lt;0.35)
      </span>
      <span className="legend-item">
        <span className="legend-line legend-line--moderate" aria-hidden="true" />
        Moderate (0.35-0.64)
      </span>
      <span className="legend-item">
        <span className="legend-line legend-line--severe" aria-hidden="true" />
        Severe (&ge;0.65)
      </span>
    </div>
    <div className="legend-group">
      <span className="legend-heading">Incident Severity:</span>
      <span className="legend-item">
        <span className="legend-dot legend-dot--l0" aria-hidden="true" />
        L0 Dry
      </span>
      <span className="legend-item">
        <span className="legend-dot legend-dot--l1" aria-hidden="true" />
        L1 Low
      </span>
      <span className="legend-item">
        <span className="legend-dot legend-dot--l2" aria-hidden="true" />
        L2 Moderate
      </span>
      <span className="legend-item">
        <span className="legend-dot legend-dot--l3" aria-hidden="true" />
        L3 Severe
      </span>
    </div>
  </div>
);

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
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const segmentsLayerRef = useRef(null);
  const incidentsLayerRef = useRef(null);
  const pinLayerRef = useRef(null);

  const onSelectIncidentRef = useRef(onSelectIncident);
  const onSelectSegmentRef = useRef(onSelectSegment);
  const onPickCoordsRef = useRef(onPickCoords);

  const [leafletActive, setLeafletActive] = useState(false);

  useEffect(() => {
    onSelectIncidentRef.current = onSelectIncident;
    onSelectSegmentRef.current = onSelectSegment;
    onPickCoordsRef.current = onPickCoords;
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return undefined;
    }

    let mapInstance = null;
    try {
      if (typeof L?.map !== "function") {
        return undefined;
      }

      mapInstance = L.map(container, {
        center: BENGALURU_CENTER,
        zoom: DEFAULT_ZOOM,
        zoomControl: true,
      });

      if (typeof L.tileLayer === "function") {
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap contributors",
          maxZoom: 19,
        }).addTo(mapInstance);
      }

      segmentsLayerRef.current =
        typeof L.layerGroup === "function" ? L.layerGroup().addTo(mapInstance) : null;
      incidentsLayerRef.current =
        typeof L.layerGroup === "function" ? L.layerGroup().addTo(mapInstance) : null;
      pinLayerRef.current =
        typeof L.layerGroup === "function" ? L.layerGroup().addTo(mapInstance) : null;

      if (typeof mapInstance.on === "function") {
        mapInstance.on("click", (event) => {
          const latlng = event?.latlng;
          if (latlng && Number.isFinite(latlng.lat) && Number.isFinite(latlng.lng)) {
            onPickCoordsRef.current?.({
              lat: Number(latlng.lat.toFixed(6)),
              lon: Number(latlng.lng.toFixed(6)),
            });
          }
        });
      }

      mapRef.current = mapInstance;
      setLeafletActive(true);
    } catch {
      // jsdom or headless DOM without SVG/layout support falls back cleanly to DOM controls below.
      mapRef.current = null;
      setLeafletActive(false);
    }

    return () => {
      try {
        mapInstance?.remove?.();
      } catch {
        // Ignore cleanup errors in mocked/jsdom environments.
      }
      mapRef.current = null;
      segmentsLayerRef.current = null;
      incidentsLayerRef.current = null;
      pinLayerRef.current = null;
      setLeafletActive(false);
    };
  }, []);

  useEffect(() => {
    const layer = segmentsLayerRef.current;
    if (!layer || !mapRef.current) {
      return;
    }
    try {
      layer.clearLayers?.();
      const features = roadSegments?.features ?? [];
      for (const feature of features) {
        const coordsLonLat = feature?.geometry?.coordinates;
        if (!Array.isArray(coordsLonLat) || coordsLonLat.length < 2) {
          continue;
        }
        const latLngs = coordsLonLat.map(([lon, lat]) => [lat, lon]);
        const props = feature.properties ?? {};
        const styleCfg = RISK_STYLE_MAP[props.risk_level] ?? RISK_STYLE_MAP.Low;
        const isSelected = selectedSegmentId && props.id === selectedSegmentId;

        if (typeof L.polyline === "function") {
          const polyline = L.polyline(latLngs, {
            color: styleCfg.color,
            weight: isSelected ? styleCfg.weight + 3 : styleCfg.weight,
            opacity: isSelected ? 1 : 0.86,
          });
          polyline.bindTooltip?.(
            `${props.name || props.id} — ${props.risk_level || "Low"} (R=${Number(
              props.risk_score ?? 0
            ).toFixed(2)})`
          );
          polyline.on?.("click", () => {
            onSelectSegmentRef.current?.(props.id);
          });
          polyline.addTo?.(layer);

          if (isSelected && typeof mapRef.current.fitBounds === "function") {
            mapRef.current.fitBounds(polyline.getBounds(), {
              maxZoom: 15,
              padding: [36, 36],
            });
          }
        }
      }
    } catch {
      // Safe guard for partial Leaflet mocks in unit tests.
    }
  }, [roadSegments, selectedSegmentId]);

  useEffect(() => {
    const layer = incidentsLayerRef.current;
    if (!layer || !mapRef.current) {
      return;
    }
    try {
      layer.clearLayers?.();
      const features = incidents?.features ?? [];
      for (const feature of features) {
        const coords = feature?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) {
          continue;
        }
        const [lon, lat] = coords;
        const props = feature.properties ?? {};
        const sevCfg = SEVERITY_STYLE_MAP[props.severity_class] ?? SEVERITY_STYLE_MAP.L1;

        if (typeof L.circleMarker === "function") {
          const marker = L.circleMarker([lat, lon], {
            radius: props.severity_class === "L3" ? 9 : 7,
            color: "#FFFFFF",
            weight: 2,
            fillColor: sevCfg.color,
            fillOpacity: 0.94,
          });
          marker.bindTooltip?.(
            `Incident #${props.id} (${props.severity_class}) • ${props.risk_level} • R=${Number(
              props.risk_score ?? 0
            ).toFixed(2)}`
          );
          marker.on?.("click", () => {
            onSelectIncidentRef.current?.(props);
          });
          marker.addTo?.(layer);
        }
      }
    } catch {
      // Safe guard for partial Leaflet mocks in unit tests.
    }
  }, [incidents]);

  useEffect(() => {
    const layer = pinLayerRef.current;
    if (!layer || !mapRef.current) {
      return;
    }
    try {
      layer.clearLayers?.();
      if (
        pickedCoords &&
        Number.isFinite(pickedCoords.lat) &&
        Number.isFinite(pickedCoords.lon) &&
        typeof L.circleMarker === "function"
      ) {
        const pin = L.circleMarker([pickedCoords.lat, pickedCoords.lon], {
          radius: 8,
          color: "#0F4C81",
          weight: 3,
          fillColor: "#FFFFFF",
          fillOpacity: 1,
        });
        pin.bindTooltip?.(
          `Selected report pin (${pickedCoords.lat.toFixed(4)}, ${pickedCoords.lon.toFixed(4)})`
        );
        pin.addTo?.(layer);
      }
    } catch {
      // Safe guard for partial Leaflet mocks in unit tests.
    }
  }, [pickedCoords]);

  const incidentFeatures = useMemo(() => incidents?.features ?? [], [incidents]);
  const segmentCount = roadSegments?.features?.length ?? 0;

  return (
    <section className="map-card" aria-labelledby="map-section-title">
      <div className="map-card-header">
        <div className="map-title-row">
          <Layers size={18} aria-hidden="true" />
          <h2 id="map-section-title">Bengaluru Road Risk &amp; Incident Telemetry Map</h2>
        </div>
        <div className="map-meta-status">
          <span>{segmentCount} road segments</span>
          <span>{incidentFeatures.length} incidents in window</span>
          {pickLocationMode ? (
            <span className="pick-mode-banner" role="status">
              <Crosshair size={14} aria-hidden="true" />
              Click anywhere on the map to set report coordinates
            </span>
          ) : null}
        </div>
      </div>

      <div className={`map-frame ${pickLocationMode ? "map-frame--picking" : ""}`}>
        <div
          ref={containerRef}
          className="flood-map-canvas"
          role="region"
          aria-label="Interactive Bengaluru flood risk map"
          data-leaflet-active={leafletActive ? "true" : "false"}
        />
        {loading ? (
          <div className="map-loading-overlay" role="status" aria-live="polite">
            Updating map telemetry...
          </div>
        ) : null}
      </div>

      {MAP_LEGEND_ITEMS}

      <div className="incident-strip" aria-label="Visible incidents quick inspector">
        <div className="incident-strip-header">
          <MapPin size={16} aria-hidden="true" />
          <span>Inspect Incident Grad-CAM &amp; AHP Score (keyboard accessible):</span>
        </div>
        {incidentFeatures.length === 0 ? (
          <p className="incident-strip-empty">
            No incidents match the selected timeframe and severity filter. Try widening to 24h or
            selecting All Severities.
          </p>
        ) : (
          <div className="incident-chip-list">
            {incidentFeatures.slice(0, 10).map((feature) => {
              const props = feature.properties ?? {};
              const sevClass = props.severity_class || "L0";
              return (
                <button
                  key={props.id}
                  type="button"
                  className={`incident-chip incident-chip--${sevClass.toLowerCase()}`}
                  onClick={() => onSelectIncident?.(props)}
                >
                  <span className="incident-chip-sev">{sevClass}</span>
                  <span>
                    #{props.id} &middot; {props.risk_level} (R=
                    {Number(props.risk_score ?? 0).toFixed(2)})
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
