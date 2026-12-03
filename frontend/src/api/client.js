/**
 * Typed HTTP client wrappers for the Bengaluru Waterlogging GIS FastAPI backend.
 */

async function parseJsonResponse(response) {
  let payload = null;
  const contentType = response.headers?.get?.("content-type") || "";
  if (contentType.includes("application/json") || typeof response.json === "function") {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const detail =
      payload && typeof payload.detail === "string"
        ? payload.detail
        : `Request failed with status ${response.status}`;
    const error = new Error(detail);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  return payload;
}

/**
 * Fetch GeoJSON FeatureCollections for incidents and road segments.
 * @param {{ hours?: number, severity?: string, signal?: AbortSignal }} options
 */
export async function fetchMapGeojson({ hours = 24, severity = "all", signal } = {}) {
  const params = new URLSearchParams({
    hours: String(hours),
    severity: String(severity),
  });
  const response = await fetch(`/api/map/geojson?${params.toString()}`, { signal });
  return parseJsonResponse(response);
}

/**
 * Fetch 500m commuter geo-proximity alerts near (lat, lon).
 * @param {{ lat: number, lon: number, radiusM?: number, signal?: AbortSignal }} options
 */
export async function fetchNearbyAdvisory({ lat, lon, radiusM = 500, signal } = {}) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    radius_m: String(radiusM),
  });
  const response = await fetch(`/api/advisory/nearby?${params.toString()}`, { signal });
  return parseJsonResponse(response);
}

/**
 * Fetch prioritized BBMP de-watering hotspots.
 * @param {{ signal?: AbortSignal }} options
 */
export async function fetchMunicipalHotspots({ signal } = {}) {
  const response = await fetch("/api/municipal/hotspots?format=json", { signal });
  return parseJsonResponse(response);
}

/**
 * Submit a crowdsourced waterlogging photo + GPS report.
 * @param {{ imageFile: File, lat: number, lon: number, timestamp?: string, notes?: string, signal?: AbortSignal }} payload
 */
export async function submitIncident({ imageFile, lat, lon, timestamp, notes, signal }) {
  const formData = new FormData();
  formData.append("image", imageFile);
  formData.append("lat", String(lat));
  formData.append("lon", String(lon));
  if (timestamp) {
    formData.append("timestamp", timestamp);
  }
  if (notes && notes.trim()) {
    formData.append("notes", notes.trim());
  }

  const response = await fetch("/api/incidents", {
    method: "POST",
    body: formData,
    signal,
  });
  return parseJsonResponse(response);
}

/**
 * Fetch backend liveness and active ML inference mode.
 * @param {{ signal?: AbortSignal }} options
 */
export async function fetchHealthStatus({ signal } = {}) {
  const response = await fetch("/api/health", { signal });
  return parseJsonResponse(response);
}

/**
 * Recalculate AHP risk across all road segments using live Open-Meteo rainfall.
 * @param {{ signal?: AbortSignal }} options
 */
export async function refreshLiveWeatherRisk({ signal } = {}) {
  const response = await fetch("/api/risk/refresh-weather", {
    method: "POST",
    signal,
  });
  return parseJsonResponse(response);
}
