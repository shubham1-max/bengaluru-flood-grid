import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Clock,
  Cpu,
  Filter,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import {
  fetchHealthStatus,
  fetchMapGeojson,
  fetchMunicipalHotspots,
  fetchNearbyAdvisory,
  refreshLiveWeatherRisk,
} from "./api/client";
import FloodMap from "./components/FloodMap";
import ReportModal from "./components/ReportModal";
import GradCamModal from "./components/GradCamModal";
import CommuterAdvisory from "./components/CommuterAdvisory";
import MunicipalPanel from "./components/MunicipalPanel";
import "./App.css";

const DEFAULT_COORDS = { lat: 12.9592, lon: 77.5738 };

const TIMEFRAME_OPTIONS = [
  { value: 1, label: "1h" },
  { value: 6, label: "6h" },
  { value: 24, label: "24h" },
];

const SEVERITY_OPTIONS = [
  { value: "all", label: "All Severities" },
  { value: "L0", label: "L0 - Dry" },
  { value: "L1", label: "L1 - Low (<15cm)" },
  { value: "L2", label: "L2 - Moderate (15-30cm)" },
  { value: "L3", label: "L3 - Severe (>30cm)" },
];

function isAbortError(err) {
  return err?.name === "AbortError";
}

const MODEL_MODE_META = {
  cbam_onnx: {
    label: "ML: CBAM-ResNet50 ONNX",
    variant: "onnx",
    Icon: Cpu,
  },
  cbam_resnet50: {
    label: "ML: CBAM-ResNet50 Keras",
    variant: "onnx",
    Icon: Cpu,
  },
  heuristic_fallback: {
    label: "ML: Heuristic Fallback",
    variant: "fallback",
    Icon: SlidersHorizontal,
  },
};

export default function App() {
  const [hours, setHours] = useState(24);
  const [severity, setSeverity] = useState("all");

  const [geojsonData, setGeojsonData] = useState({
    incidents: { type: "FeatureCollection", features: [] },
    road_segments: { type: "FeatureCollection", features: [] },
  });
  const [mapLoading, setMapLoading] = useState(true);
  const [mapError, setMapError] = useState("");

  const [commuterCoords, setCommuterCoords] = useState(DEFAULT_COORDS);
  const [advisory, setAdvisory] = useState(null);
  const [advisoryLoading, setAdvisoryLoading] = useState(true);
  const [advisoryError, setAdvisoryError] = useState("");

  const [hotspots, setHotspots] = useState([]);
  const [hotspotsLoading, setHotspotsLoading] = useState(true);
  const [hotspotsError, setHotspotsError] = useState("");

  const [modelMode, setModelMode] = useState(null);
  const [weatherRefreshing, setWeatherRefreshing] = useState(false);
  const [weatherStatus, setWeatherStatus] = useState(null);
  const [weatherError, setWeatherError] = useState("");

  const [selectedIncident, setSelectedIncident] = useState(null);
  const [selectedSegmentId, setSelectedSegmentId] = useState(null);

  const [isReportOpen, setIsReportOpen] = useState(false);
  const [pickLocationMode, setPickLocationMode] = useState(false);
  const [pickedCoords, setPickedCoords] = useState(DEFAULT_COORDS);
  const [submissionNotice, setSubmissionNotice] = useState("");

  const hasUserFilteredRef = useRef(false);
  const filterAbortRef = useRef(null);

  // Initial parallel fetch for map GeoJSON, commuter advisory, and BBMP hotspots.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    setMapLoading(true);
    setAdvisoryLoading(true);
    setHotspotsLoading(true);

    const safeMap = fetchMapGeojson({ hours: 24, severity: "all", signal })
      .then((data) => ({ ok: true, data }))
      .catch((err) => ({ ok: false, err }));

    const safeAdvisory = fetchNearbyAdvisory({
      lat: DEFAULT_COORDS.lat,
      lon: DEFAULT_COORDS.lon,
      signal,
    })
      .then((data) => ({ ok: true, data }))
      .catch((err) => ({ ok: false, err }));

    const safeHotspots = fetchMunicipalHotspots({ signal })
      .then((data) => ({ ok: true, data }))
      .catch((err) => ({ ok: false, err }));

    const safeHealth = fetchHealthStatus({ signal })
      .then((data) => ({ ok: true, data }))
      .catch((err) => ({ ok: false, err }));

    Promise.all([safeMap, safeAdvisory, safeHotspots, safeHealth]).then(
      ([mapRes, advRes, hotRes, healthRes]) => {
        if (signal.aborted) {
          return;
        }
        if (mapRes.ok && mapRes.data) {
          setGeojsonData(mapRes.data);
          setMapError("");
        } else if (!isAbortError(mapRes.err)) {
          setMapError(mapRes.err?.message || "Unable to load map layers.");
        }
        setMapLoading(false);

        if (advRes.ok && advRes.data) {
          setAdvisory(advRes.data);
          setAdvisoryError("");
        } else if (!isAbortError(advRes.err)) {
          setAdvisoryError(advRes.err?.message || "Unable to load nearby advisory.");
        }
        setAdvisoryLoading(false);

        if (hotRes.ok && hotRes.data) {
          setHotspots(hotRes.data.hotspots ?? []);
          setHotspotsError("");
        } else if (!isAbortError(hotRes.err)) {
          setHotspotsError(hotRes.err?.message || "Unable to load municipal queue.");
        }
        setHotspotsLoading(false);

        if (
          healthRes.ok &&
          typeof healthRes.data?.model_mode === "string" &&
          healthRes.data.model_mode
        ) {
          setModelMode(healthRes.data.model_mode);
        }
      }
    );

    return () => {
      controller.abort();
    };
  }, []);

  // Re-fetch GeoJSON whenever timeframe or severity filter changes, aborting stale requests.
  useEffect(() => {
    if (!hasUserFilteredRef.current) {
      return undefined;
    }

    filterAbortRef.current?.abort();
    const controller = new AbortController();
    filterAbortRef.current = controller;

    setMapLoading(true);
    setMapError("");

    fetchMapGeojson({ hours, severity, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted && data) {
          setGeojsonData(data);
        }
      })
      .catch((err) => {
        if (!isAbortError(err)) {
          setMapError(err?.message || "Failed to refresh filtered map layers.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMapLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [hours, severity]);

  const refreshAllData = useCallback(
    async (nextHours = hours, nextSeverity = severity, coords = commuterCoords) => {
      setMapLoading(true);
      setAdvisoryLoading(true);
      setHotspotsLoading(true);

      const [mapRes, advRes, hotRes] = await Promise.all([
        fetchMapGeojson({ hours: nextHours, severity: nextSeverity })
          .then((data) => ({ ok: true, data }))
          .catch((err) => ({ ok: false, err })),
        fetchNearbyAdvisory({ lat: coords.lat, lon: coords.lon })
          .then((data) => ({ ok: true, data }))
          .catch((err) => ({ ok: false, err })),
        fetchMunicipalHotspots()
          .then((data) => ({ ok: true, data }))
          .catch((err) => ({ ok: false, err })),
      ]);

      if (mapRes.ok && mapRes.data) {
        setGeojsonData(mapRes.data);
        setMapError("");
      } else {
        setMapError(mapRes.err?.message || "Unable to refresh map layers.");
      }
      setMapLoading(false);

      if (advRes.ok && advRes.data) {
        setAdvisory(advRes.data);
        setAdvisoryError("");
      } else {
        setAdvisoryError(advRes.err?.message || "Unable to refresh nearby advisory.");
      }
      setAdvisoryLoading(false);

      if (hotRes.ok && hotRes.data) {
        setHotspots(hotRes.data.hotspots ?? []);
        setHotspotsError("");
      } else {
        setHotspotsError(hotRes.err?.message || "Unable to refresh municipal hotspots.");
      }
      setHotspotsLoading(false);
    },
    [hours, severity, commuterCoords]
  );

  const handleRefreshAdvisoryLocation = useCallback(async (overrideCoords) => {
    const queryAdvisory = async (targetCoords) => {
      setCommuterCoords(targetCoords);
      setAdvisoryLoading(true);
      setAdvisoryError("");
      try {
        const data = await fetchNearbyAdvisory({
          lat: targetCoords.lat,
          lon: targetCoords.lon,
        });
        setAdvisory(data);
      } catch (err) {
        setAdvisoryError(err?.message || "Unable to update nearby advisory.");
      } finally {
        setAdvisoryLoading(false);
      }
    };

    if (
      overrideCoords &&
      Number.isFinite(overrideCoords.lat) &&
      Number.isFinite(overrideCoords.lon)
    ) {
      await queryAdvisory(overrideCoords);
      return;
    }

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          queryAdvisory({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lon: Number(pos.coords.longitude.toFixed(6)),
          });
        },
        () => {
          queryAdvisory(commuterCoords);
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
      return;
    }

    await queryAdvisory(commuterCoords);
  }, [commuterCoords]);

  const handleTimeframeSelect = (nextHours) => {
    hasUserFilteredRef.current = true;
    setHours(nextHours);
  };

  const handleSeverityChange = (event) => {
    hasUserFilteredRef.current = true;
    setSeverity(event.target.value);
  };

  const handleMapPickCoords = useCallback(
    (coords) => {
      setPickedCoords(coords);
      if (pickLocationMode) {
        setPickLocationMode(false);
        setIsReportOpen(true);
      }
    },
    [pickLocationMode]
  );

  const handleIncidentSubmitted = useCallback(
    (result) => {
      if (result) {
        if (typeof result.model_mode === "string" && result.model_mode) {
          setModelMode(result.model_mode);
        }
        setSubmissionNotice(
          `Incident #${result.incident_id} recorded (${result.severity_class}, AHP Risk ${result.risk_level} at R=${Number(
            result.risk_score ?? 0
          ).toFixed(2)}).`
        );
      }
      refreshAllData(hours, severity, commuterCoords);
    },
    [refreshAllData, hours, severity, commuterCoords]
  );

  const handleRefreshWeatherRisk = useCallback(async () => {
    setWeatherRefreshing(true);
    setWeatherError("");
    try {
      const res = await refreshLiveWeatherRisk();
      setWeatherStatus({
        segmentsUpdated: Number(res?.segments_updated ?? 0),
        weatherCellsFetched: Number(res?.weather_cells_fetched ?? 0),
        rainNormAvg: Number(res?.rain_norm_avg ?? 0),
        source: String(res?.source || "open_meteo"),
      });
      await refreshAllData(hours, severity, commuterCoords);
    } catch (err) {
      setWeatherError(err?.message || "Unable to refresh live weather risk.");
    } finally {
      setWeatherRefreshing(false);
    }
  }, [refreshAllData, hours, severity, commuterCoords]);

  const modelMeta = modelMode ? MODEL_MODE_META[modelMode] || null : null;

  const severeSegmentCount = useMemo(() => {
    const features = geojsonData?.road_segments?.features ?? [];
    return features.filter((f) => f?.properties?.risk_level === "Severe / High").length;
  }, [geojsonData]);

  const incidentCount = geojsonData?.incidents?.features?.length ?? 0;

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to map and telemetry
      </a>

      <header className="app-header">
        <div className="brand-block">
          <h1>Bengaluru Waterlogging GIS</h1>
          <p className="brand-subtitle">
            Crowdsourced Flood Severity &amp; Saaty AHP Road Risk Telemetry
          </p>
        </div>

        <div className="header-actions">
          <div className="telemetry-summary" aria-label="Live telemetry summary">
            {modelMeta ? (
              <span
                className={`model-mode-badge model-mode-badge--${modelMeta.variant}`}
                data-testid="model-mode-badge"
              >
                <modelMeta.Icon size={14} aria-hidden="true" />
                <span>{modelMeta.label}</span>
              </span>
            ) : null}
            <span className="summary-stat">
              <strong>{incidentCount}</strong> active incidents
            </span>
            <span className="summary-stat summary-stat--severe">
              <strong>{severeSegmentCount}</strong> severe road segments
            </span>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => refreshAllData(hours, severity, commuterCoords)}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setPickLocationMode(false);
              setIsReportOpen(true);
            }}
          >
            <Camera size={16} aria-hidden="true" />
            Report Waterlogging
          </button>
        </div>
      </header>

      <div className="advisory-bar-container">
        <CommuterAdvisory
          advisory={advisory}
          loading={advisoryLoading}
          error={advisoryError}
          coords={commuterCoords}
          onRefreshLocation={handleRefreshAdvisoryLocation}
        />
      </div>

      {submissionNotice ? (
        <div className="submission-notice" role="status">
          <span>{submissionNotice}</span>
          <button
            type="button"
            className="notice-dismiss-btn"
            onClick={() => setSubmissionNotice("")}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <main id="main-content" className="dashboard-workspace">
        <div className="map-column">
          <section className="filter-toolbar" aria-label="Map telemetry filters">
            <div className="filter-group">
              <span className="filter-label">
                <Clock size={15} aria-hidden="true" />
                Timeframe
              </span>
              <div className="timeframe-pills" role="group" aria-label="Timeframe filter">
                {TIMEFRAME_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`timeframe-btn ${hours === opt.value ? "is-active" : ""}`}
                    aria-pressed={hours === opt.value}
                    onClick={() => handleTimeframeSelect(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="filter-group">
              <label htmlFor="severity-filter" className="filter-label">
                <Filter size={15} aria-hidden="true" />
                Severity
              </label>
              <select
                id="severity-filter"
                className="severity-select"
                value={severity}
                onChange={handleSeverityChange}
              >
                {SEVERITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {mapError ? (
            <div className="panel-error-banner" role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{mapError}</span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => refreshAllData(hours, severity, commuterCoords)}
              >
                Retry
              </button>
            </div>
          ) : null}

          <FloodMap
            incidents={geojsonData?.incidents}
            roadSegments={geojsonData?.road_segments}
            onSelectIncident={setSelectedIncident}
            selectedSegmentId={selectedSegmentId}
            onSelectSegment={setSelectedSegmentId}
            pickLocationMode={pickLocationMode}
            pickedCoords={pickedCoords}
            onPickCoords={handleMapPickCoords}
            loading={mapLoading}
          />
        </div>

        <aside className="municipal-column" aria-label="BBMP Municipal Dispatch Queue">
          <MunicipalPanel
            hotspots={hotspots}
            loading={hotspotsLoading}
            error={hotspotsError}
            geojsonData={geojsonData}
            onSelectSegment={(segmentId) => setSelectedSegmentId(segmentId)}
            onRefreshWeather={handleRefreshWeatherRisk}
            weatherRefreshing={weatherRefreshing}
            weatherStatus={weatherStatus}
            weatherError={weatherError}
          />
        </aside>
      </main>

      <ReportModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        initialCoords={pickedCoords}
        onRequestMapPick={() => {
          setIsReportOpen(false);
          setPickLocationMode(true);
        }}
        onSubmitted={handleIncidentSubmitted}
      />

      <GradCamModal
        incident={selectedIncident}
        onClose={() => setSelectedIncident(null)}
      />
    </div>
  );
}
