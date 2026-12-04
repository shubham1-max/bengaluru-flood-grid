import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Clock,
  Cpu,
  Droplets,
  Filter,
  MapPin,
  PanelLeft,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  fetchHealthStatus,
  fetchMapGeojson,
  fetchMunicipalHotspots,
  fetchNearbyAdvisory,
  refreshLiveWeatherRisk,
} from "./api/client";
import FloodMap, { LOCALITIES } from "./components/FloodMap";
import ReportModal from "./components/ReportModal";
import GradCamModal from "./components/GradCamModal";
import CommuterAdvisory from "./components/CommuterAdvisory";
import MunicipalPanel from "./components/MunicipalPanel";
import Button from "./components/ui/Button";
import Badge from "./components/ui/Badge";
import Drawer from "./components/ui/Drawer";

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

  const [preset, setPreset] = useState("liberty");
  const [locality, setLocality] = useState("overview");
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [activeTab, setActiveTab] = useState("advisory");

  const [isReportOpen, setIsReportOpen] = useState(false);
  const [pickLocationMode, setPickLocationMode] = useState(false);
  const [pickedCoords, setPickedCoords] = useState(DEFAULT_COORDS);
  const [submissionNotice, setSubmissionNotice] = useState("");

  const hasUserFilteredRef = useRef(false);
  const filterAbortRef = useRef(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const mql = window.matchMedia("(min-width: 1024px)");
    const handleViewportChange = (event) => {
      setDrawerOpen(Boolean(event.matches));
    };
    mql.addEventListener?.("change", handleViewportChange);
    return () => mql.removeEventListener?.("change", handleViewportChange);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") {
        return;
      }
      if (selectedIncident || isReportOpen) {
        return;
      }
      if (pickLocationMode) {
        setPickLocationMode(false);
        return;
      }
      setDrawerOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedIncident, isReportOpen, pickLocationMode]);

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

  const handleLocalityChange = useCallback(
    (nextLocality) => {
      const resolvedKey = LOCALITIES[nextLocality] ? nextLocality : "overview";
      const loc = LOCALITIES[resolvedKey];
      setLocality(resolvedKey);
      handleRefreshAdvisoryLocation({ lat: loc.lat, lon: loc.lng });
    },
    [handleRefreshAdvisoryLocation]
  );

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

  const incidentFeatures = geojsonData?.incidents?.features ?? [];
  const incidentCount = incidentFeatures.length;
  const isDarkHud = preset === "satellite";

  const handleDrawerClose = useCallback(() => {
    if (selectedIncident || isReportOpen) {
      return;
    }
    setDrawerOpen(false);
  }, [selectedIncident, isReportOpen]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#F8FAFC] text-slate-900">
      <a href="#main-content" className="skip-link">
        Skip to map and telemetry
      </a>

      <header
        className={`fixed inset-x-3 top-3 z-20 rounded-xl border px-3 py-2 shadow-lg transition-colors lg:inset-x-4 ${
          isDarkHud
            ? "border-slate-700 bg-slate-950/92 text-slate-100"
            : "border-slate-300 bg-white/95 text-slate-900"
        }`}
      >
        <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#0F4C81] text-white">
                <Droplets size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h1
                  className={`m-0 truncate text-sm font-bold tracking-tight sm:text-base ${
                    isDarkHud ? "text-slate-100" : "text-slate-900"
                  }`}
                >
                  Bengaluru Waterlogging GIS
                </h1>
                <p
                  className={`m-0 hidden text-[11px] xl:block ${
                    isDarkHud ? "text-slate-300" : "text-slate-700"
                  }`}
                >
                  Crowdsourced Flood Severity &amp; Saaty AHP Road Risk Telemetry
                </p>
              </div>
            </div>

            <div
              className={`flex flex-wrap items-center gap-2 text-xs tabular-nums ${
                isDarkHud ? "text-slate-300" : "text-slate-700"
              }`}
              aria-label="Live telemetry summary"
            >
              {modelMeta ? (
                <Badge variant={modelMeta.variant} data-testid="model-mode-badge">
                  <modelMeta.Icon size={13} aria-hidden="true" />
                  <span>{modelMeta.label}</span>
                </Badge>
              ) : null}
              <span>
                <strong className={isDarkHud ? "text-white" : "text-slate-900"}>
                  {incidentCount}
                </strong>{" "}
                active incidents
              </span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span>
                <strong className={severeSegmentCount > 0 ? "text-[#DC2626]" : ""}>
                  {severeSegmentCount}
                </strong>{" "}
                severe road segments
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5" aria-label="Map telemetry filters">
              <span
                className={`hidden items-center gap-1 text-xs font-semibold sm:inline-flex ${
                  isDarkHud ? "text-slate-300" : "text-slate-700"
                }`}
              >
                <Clock size={14} aria-hidden="true" />
                <span>Timeframe</span>
              </span>
              <div
                className={`inline-flex overflow-hidden rounded-md border ${
                  isDarkHud ? "border-slate-700 bg-slate-900" : "border-slate-300 bg-white"
                }`}
                role="group"
                aria-label="Timeframe filter"
              >
                {TIMEFRAME_OPTIONS.map((opt) => {
                  const isActive = hours === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleTimeframeSelect(opt.value)}
                      className={`min-h-[44px] min-w-[44px] lg:min-h-8 lg:min-w-10 cursor-pointer border-r px-2.5 text-xs font-semibold transition-colors last:border-r-0 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0F4C81] focus-visible:ring-inset ${
                        isDarkHud ? "border-slate-700" : "border-slate-200"
                      } ${
                        isActive
                          ? "bg-[#0F4C81] text-white"
                          : isDarkHud
                            ? "bg-slate-900 text-slate-100 hover:bg-slate-800"
                            : "bg-white text-slate-900 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <label
                htmlFor="severity-filter"
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  isDarkHud ? "text-slate-300" : "text-slate-700"
                }`}
              >
                <Filter size={14} aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Severity</span>
              </label>
              <select
                id="severity-filter"
                value={severity}
                onChange={handleSeverityChange}
                className={`min-h-[44px] lg:min-h-8 max-w-[155px] rounded-md border px-2 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0F4C81] ${
                  isDarkHud
                    ? "border-slate-700 bg-slate-900 text-slate-100"
                    : "border-slate-300 bg-white text-slate-900"
                }`}
              >
                {SEVERITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-expanded={drawerOpen}
              aria-controls="telemetry-drawer"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="min-h-[44px] lg:min-h-8"
            >
              <PanelLeft size={14} aria-hidden="true" />
              <span>Advisory &amp; BBMP</span>
              {severeSegmentCount > 0 ? (
                <Badge variant="severe" shape="full" data-testid="drawer-severe-count">
                  {severeSegmentCount}
                </Badge>
              ) : null}
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="Refresh telemetry"
              onClick={() => refreshAllData(hours, severity, commuterCoords)}
              className="min-h-[44px] min-w-[44px] lg:min-h-8"
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span className="hidden sm:inline">Refresh</span>
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                setPickLocationMode(false);
                setIsReportOpen(true);
              }}
              className="min-h-[44px] lg:min-h-8"
            >
              <Camera size={14} aria-hidden="true" />
              <span>Report Waterlogging</span>
            </Button>
          </div>
        </div>
      </header>

      {submissionNotice ? (
        <div
          className="fixed left-1/2 top-28 z-30 flex w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-[#15803D] bg-[#F0FDF4] px-3.5 py-2.5 text-xs font-medium text-slate-900 shadow-lg lg:top-auto lg:bottom-6"
          role="status"
        >
          <span className="tabular-nums">{submissionNotice}</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setSubmissionNotice("")}
            aria-label="Dismiss notice"
          >
            <X size={14} aria-hidden="true" />
            <span>Dismiss</span>
          </Button>
        </div>
      ) : null}

      {mapError ? (
        <div
          className="fixed left-1/2 top-36 z-30 flex w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-[#B91C1C] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] shadow-lg sm:top-28"
          role="alert"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={16} aria-hidden="true" className="shrink-0" />
            <span>{mapError}</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => refreshAllData(hours, severity, commuterCoords)}
          >
            Retry
          </Button>
        </div>
      ) : null}

      <main id="main-content" className="relative h-full w-full">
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
          preset={preset}
          onPresetChange={setPreset}
          locality={locality}
          onLocalityChange={handleLocalityChange}
          drawerOpen={drawerOpen}
          isReportOpen={isReportOpen}
        />

        <Drawer
          id="telemetry-drawer"
          open={drawerOpen}
          onClose={handleDrawerClose}
          title="Bengaluru Flood Telemetry"
          subtitle="500 m commuter proximity & BBMP dispatch"
          closeLabel="Close telemetry drawer"
          aria-label="Commuter Advisory and BBMP Dispatch Drawer"
          bodyClassName="overscroll-contain space-y-3"
        >
          <div
            className="grid grid-cols-2 gap-1 rounded-lg border border-slate-300 bg-[#F1F5F9] p-1"
            role="tablist"
            aria-label="Telemetry drawer tabs"
          >
            <button
              id="tab-advisory"
              type="button"
              role="tab"
              aria-selected={activeTab === "advisory"}
              aria-controls="panel-advisory"
              onClick={() => setActiveTab("advisory")}
              className={`min-h-[44px] lg:min-h-9 cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0F4C81] ${
                activeTab === "advisory"
                  ? "bg-[#0F4C81] text-white shadow-xs"
                  : "bg-transparent text-slate-800 hover:bg-white/80"
              }`}
            >
              Advisory &amp; Incidents
            </button>
            <button
              id="tab-bbmp"
              type="button"
              role="tab"
              aria-selected={activeTab === "bbmp"}
              aria-controls="panel-bbmp"
              onClick={() => setActiveTab("bbmp")}
              className={`min-h-[44px] lg:min-h-9 cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0F4C81] ${
                activeTab === "bbmp"
                  ? "bg-[#0F4C81] text-white shadow-xs"
                  : "bg-transparent text-slate-800 hover:bg-white/80"
              }`}
            >
              BBMP Dispatch
            </button>
          </div>

          <div
            id="panel-advisory"
            role="tabpanel"
            aria-labelledby="tab-advisory"
            hidden={activeTab !== "advisory"}
            aria-hidden={activeTab !== "advisory"}
            className="space-y-3"
          >
            <CommuterAdvisory
              advisory={advisory}
              loading={advisoryLoading}
              error={advisoryError}
              coords={commuterCoords}
              onRefreshLocation={handleRefreshAdvisoryLocation}
            />

            <section
              className="rounded-xl border border-slate-300 bg-white p-3.5 text-slate-900"
              aria-label="Visible incidents quick inspector"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <MapPin size={15} aria-hidden="true" className="text-[#0F4C81]" />
                  <span>Inspect Incident Grad-CAM &amp; AHP Score</span>
                </div>
                <span className="text-xs font-semibold text-slate-600 tabular-nums">
                  {incidentFeatures.length} visible
                </span>
              </div>

              {incidentFeatures.length === 0 ? (
                <p className="m-0 text-xs text-slate-700">
                  No incidents match the selected timeframe and severity filter. Try widening to
                  24h or selecting All Severities.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {incidentFeatures.slice(0, 10).map((feature) => {
                    const props = feature.properties ?? {};
                    const sevClass = props.severity_class || "L0";
                    return (
                      <button
                        key={props.id}
                        type="button"
                        onClick={() => setSelectedIncident(props)}
                        className="inline-flex min-h-[44px] lg:min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-slate-900 tabular-nums transition-colors hover:border-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0F4C81] focus-visible:ring-offset-1"
                      >
                        <Badge variant={sevClass}>{sevClass}</Badge>
                        <span>
                          #{props.id} · {props.risk_level} (R={Number(props.risk_score ?? 0).toFixed(2)})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <section
              className="space-y-2 rounded-xl border border-slate-300 bg-[#F1F5F9] p-3 text-xs text-slate-800 tabular-nums"
              aria-label="Flood risk map legend"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-bold text-slate-900">Road AHP Risk:</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-1 w-4 rounded-xs bg-[#15803D]" aria-hidden="true" />
                  Low (&lt;0.35)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-1 w-4 rounded-xs bg-[#B45309]" aria-hidden="true" />
                  Moderate (0.35–0.64)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-1 w-4 rounded-xs bg-[#B91C1C]" aria-hidden="true" />
                  Severe (&ge;0.65)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-bold text-slate-900">Incident Severity:</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full border border-white bg-[#334155]" aria-hidden="true" />
                  L0 Dry
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full border border-white bg-[#15803D]" aria-hidden="true" />
                  L1 Low
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full border border-white bg-[#B45309]" aria-hidden="true" />
                  L2 Moderate
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full border border-white bg-[#B91C1C]" aria-hidden="true" />
                  L3 Severe
                </span>
              </div>
            </section>
          </div>

          <div
            id="panel-bbmp"
            role="tabpanel"
            aria-labelledby="tab-bbmp"
            hidden={activeTab !== "bbmp"}
            aria-hidden={activeTab !== "bbmp"}
          >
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
          </div>
        </Drawer>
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
