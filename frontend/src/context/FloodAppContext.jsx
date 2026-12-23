import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Cpu, SlidersHorizontal } from "lucide-react";
import {
  fetchHealthStatus,
  fetchMapGeojson,
  fetchMunicipalHotspots,
  fetchNearbyAdvisory,
  refreshLiveWeatherRisk,
} from "../api/client";
import { LOCALITIES } from "../components/FloodMap";

export const DEFAULT_COORDS = { lat: 12.9592, lon: 77.5738 };

export const TIMEFRAME_OPTIONS = [
  { value: 1, label: "1h" },
  { value: 6, label: "6h" },
  { value: 24, label: "24h" },
];

export const SEVERITY_OPTIONS = [
  { value: "all", label: "All Severities" },
  { value: "L0", label: "L0 - Dry" },
  { value: "L1", label: "L1 - Low (<15cm)" },
  { value: "L2", label: "L2 - Moderate (15-30cm)" },
  { value: "L3", label: "L3 - Severe (>30cm)" },
];

export const MODEL_MODE_META = {
  cbam_onnx: { label: "ML: CBAM-ResNet50 ONNX", variant: "onnx", Icon: Cpu },
  cbam_resnet50: { label: "ML: CBAM-ResNet50 Keras", variant: "onnx", Icon: Cpu },
  heuristic_fallback: { label: "ML: Heuristic Fallback", variant: "fallback", Icon: SlidersHorizontal },
};

function isAbortError(err) {
  return err?.name === "AbortError";
}

const FloodAppContext = createContext(null);

export function FloodAppProvider({ children }) {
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

  const [pickLocationMode, setPickLocationMode] = useState(false);
  const [pickedCoords, setPickedCoords] = useState(DEFAULT_COORDS);
  const [submissionNotice, setSubmissionNotice] = useState("");
  const [lastSubmittedIncident, setLastSubmittedIncident] = useState(null);

  const hasUserFilteredRef = useRef(false);
  const filterAbortRef = useRef(null);

  // Initial parallel fetch once on mount across all routes.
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
        if (signal.aborted) return;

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

    return () => controller.abort();
  }, []);

  // Re-fetch GeoJSON when timeframe or severity filter changes, aborting stale requests.
  useEffect(() => {
    if (!hasUserFilteredRef.current) return undefined;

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

    return () => controller.abort();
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

  const handleRefreshAdvisoryLocation = useCallback(
    async (overrideCoords) => {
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
          () => queryAdvisory(commuterCoords),
          { enableHighAccuracy: true, timeout: 8000 }
        );
        return;
      }

      await queryAdvisory(commuterCoords);
    },
    [commuterCoords]
  );

  const handleTimeframeSelect = useCallback((nextHours) => {
    hasUserFilteredRef.current = true;
    setHours(nextHours);
  }, []);

  const handleSeverityChange = useCallback((eventOrVal) => {
    hasUserFilteredRef.current = true;
    const nextVal = typeof eventOrVal === "string" ? eventOrVal : eventOrVal?.target?.value;
    if (nextVal) setSeverity(nextVal);
  }, []);

  const handleLocalityChange = useCallback(
    (nextLocality) => {
      const resolvedKey = LOCALITIES[nextLocality] ? nextLocality : "overview";
      const loc = LOCALITIES[resolvedKey];
      setLocality(resolvedKey);
      handleRefreshAdvisoryLocation({ lat: loc.lat, lon: loc.lng });
    },
    [handleRefreshAdvisoryLocation]
  );

  const handleMapPickCoords = useCallback((coords) => {
    if (!coords) return;
    setPickedCoords(coords);
    setPickLocationMode(false);
  }, []);

  const handleIncidentSubmitted = useCallback(
    (result) => {
      if (result) {
        if (typeof result.model_mode === "string" && result.model_mode) {
          setModelMode(result.model_mode);
        }
        setLastSubmittedIncident(result);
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

  const value = {
    hours,
    severity,
    geojsonData,
    mapLoading,
    mapError,
    commuterCoords,
    advisory,
    advisoryLoading,
    advisoryError,
    hotspots,
    hotspotsLoading,
    hotspotsError,
    modelMode,
    modelMeta,
    weatherRefreshing,
    weatherStatus,
    weatherError,
    selectedIncident,
    selectedSegmentId,
    preset,
    locality,
    pickLocationMode,
    pickedCoords,
    submissionNotice,
    lastSubmittedIncident,
    incidentFeatures,
    incidentCount,
    severeSegmentCount,
    setHours,
    setSeverity,
    setPreset,
    setLocality,
    setSelectedIncident,
    setSelectedSegmentId,
    setPickLocationMode,
    setPickedCoords,
    setSubmissionNotice,
    handleTimeframeSelect,
    handleSeverityChange,
    handleLocalityChange,
    handleRefreshAdvisoryLocation,
    handleRefreshWeatherRisk,
    handleMapPickCoords,
    handleIncidentSubmitted,
    refreshAllData,
  };

  return <FloodAppContext.Provider value={value}>{children}</FloodAppContext.Provider>;
}

export function useFloodApp() {
  const ctx = useContext(FloodAppContext);
  if (!ctx) {
    throw new Error("useFloodApp must be used inside <FloodAppProvider>");
  }
  return ctx;
}
