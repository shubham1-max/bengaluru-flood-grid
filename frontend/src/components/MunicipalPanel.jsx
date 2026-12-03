import { CloudRain, Download, FileJson, Layers } from "lucide-react";

const RISK_BADGE_MAP = {
  Low: { label: "Low", bg: "#F0FDF4", border: "#86EFAC", color: "#166534" },
  Moderate: { label: "Moderate", bg: "#FFFBEB", border: "#FCD34D", color: "#92400E" },
  "Severe / High": { label: "Severe / High", bg: "#FEF2F2", border: "#FCA5A5", color: "#991B1B" },
};

function formatMetric(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : "—";
}

export default function MunicipalPanel({
  hotspots = [],
  loading = false,
  error = null,
  geojsonData = null,
  onSelectSegment,
  onRefreshWeather = null,
  weatherRefreshing = false,
  weatherStatus = null,
  weatherError = "",
}) {
  const handleGeoJsonExport = () => {
    if (!geojsonData) return;
    const payload = JSON.stringify(geojsonData, null, 2);
    const blob = new Blob([payload], { type: "application/geo+json" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "bengaluru_waterlogging_map.geojson";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
  };

  return (
    <section
      aria-label="BBMP Municipal Dispatch Queue"
      style={{
        backgroundColor: "#FFFFFF",
        border: "1px solid #CBD5E1",
        borderRadius: "10px",
        padding: "16px",
        color: "#0F172A",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          marginBottom: "14px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Layers size={18} aria-hidden="true" color="#0F4C81" />
          <div>
            <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "#0F172A" }}>
              BBMP De-watering Dispatch Queue
            </h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "#334155" }}>
              Prioritized Bengaluru road segments by AHP risk score, recurrence, and terrain TWI
            </p>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
          {typeof onRefreshWeather === "function" ? (
            <button
              type="button"
              onClick={onRefreshWeather}
              disabled={weatherRefreshing}
              aria-busy={weatherRefreshing}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                minHeight: "40px",
                padding: "8px 12px",
                borderRadius: "8px",
                border: "1px solid #0F4C81",
                backgroundColor: "#0F4C81",
                color: "#FFFFFF",
                fontWeight: 600,
                fontSize: "0.84rem",
                cursor: weatherRefreshing ? "not-allowed" : "pointer",
              }}
            >
              <CloudRain size={15} aria-hidden="true" />
              <span>{weatherRefreshing ? "Refreshing Weather..." : "Refresh Live Weather Risk"}</span>
            </button>
          ) : null}

          <a
            href="/api/municipal/hotspots?format=csv"
            download="bengaluru_waterlogging_hotspots.csv"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              minHeight: "40px",
              padding: "8px 12px",
              borderRadius: "8px",
              border: "1px solid #0F4C81",
              backgroundColor: "#EFF6FF",
              color: "#0F4C81",
              fontWeight: 600,
              fontSize: "0.84rem",
              textDecoration: "none",
              cursor: "pointer",
            }}
          >
            <Download size={15} aria-hidden="true" />
            <span>Export CSV</span>
          </a>

          <button
            type="button"
            onClick={handleGeoJsonExport}
            disabled={!geojsonData}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              minHeight: "40px",
              padding: "8px 12px",
              borderRadius: "8px",
              border: "1px solid #334155",
              backgroundColor: geojsonData ? "#FFFFFF" : "#F1F5F9",
              color: geojsonData ? "#0F172A" : "#64748B",
              fontWeight: 600,
              fontSize: "0.84rem",
              cursor: geojsonData ? "pointer" : "not-allowed",
            }}
          >
            <FileJson size={15} aria-hidden="true" />
            <span>Export GeoJSON</span>
          </button>
        </div>
      </div>

      {weatherError ? (
        <div
          role="alert"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            padding: "10px 12px",
            marginBottom: "12px",
            borderRadius: "8px",
            backgroundColor: "#FEF2F2",
            border: "1px solid #FCA5A5",
            color: "#991B1B",
            fontSize: "0.84rem",
            fontWeight: 600,
          }}
        >
          <CloudRain size={15} aria-hidden="true" />
          <span>Weather risk refresh failed: {weatherError}</span>
        </div>
      ) : null}

      {!weatherError && weatherStatus ? (
        <div
          role="status"
          data-testid="weather-refresh-status"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            padding: "10px 12px",
            marginBottom: "12px",
            borderRadius: "8px",
            backgroundColor: "#F0FDF4",
            border: "1px solid #86EFAC",
            color: "#166534",
            fontSize: "0.84rem",
            fontWeight: 600,
          }}
        >
          <CloudRain size={15} aria-hidden="true" />
          <span>
            Updated {weatherStatus.segmentsUpdated} segments · Avg rain norm{" "}
            {Number(weatherStatus.rainNormAvg ?? 0).toFixed(2)} (
            {weatherStatus.weatherCellsFetched} grid cells, {weatherStatus.source})
          </span>
        </div>
      ) : null}

      {loading ? (
        <div
          role="status"
          style={{
            padding: "12px",
            borderRadius: "8px",
            backgroundColor: "#F8FAFC",
            border: "1px solid #CBD5E1",
            color: "#1E293B",
            fontSize: "0.875rem",
          }}
        >
          Loading prioritized municipal hotspot queue...
        </div>
      ) : null}

      {!loading && error ? (
        <div
          role="alert"
          style={{
            padding: "12px",
            borderRadius: "8px",
            backgroundColor: "#FEF2F2",
            border: "1px solid #FCA5A5",
            color: "#991B1B",
            fontSize: "0.875rem",
          }}
        >
          <strong>Failed to load hotspot queue:</strong> {error}. Verify the API server is running
          and reload.
        </div>
      ) : null}

      {!loading && !error && (!hotspots || hotspots.length === 0) ? (
        <div
          style={{
            padding: "14px",
            borderRadius: "8px",
            backgroundColor: "#F8FAFC",
            border: "1px solid #CBD5E1",
            color: "#334155",
            fontSize: "0.875rem",
          }}
        >
          No prioritized road segments available yet. Run the Bengaluru demo seed script or submit
          a street report to populate the dispatch queue.
        </div>
      ) : null}

      {!loading && !error && hotspots && hotspots.length > 0 ? (
        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "0.875rem",
              textAlign: "left",
            }}
          >
            <thead>
              <tr style={{ borderBottom: "2px solid #CBD5E1", color: "#334155" }}>
                <th scope="col" style={{ padding: "8px 10px" }}>
                  Rank
                </th>
                <th scope="col" style={{ padding: "8px 10px" }}>
                  Road Segment
                </th>
                <th scope="col" style={{ padding: "8px 10px" }}>
                  Risk Tier
                </th>
                <th scope="col" style={{ padding: "8px 10px" }}>
                  Score (R)
                </th>
                <th scope="col" style={{ padding: "8px 10px" }}>
                  Incidents (Severe)
                </th>
                <th scope="col" style={{ padding: "8px 10px" }}>
                  TWI / Slope
                </th>
              </tr>
            </thead>
            <tbody>
              {hotspots.map((row) => {
                const badge = RISK_BADGE_MAP[row.risk_level] || RISK_BADGE_MAP.Low;
                return (
                  <tr
                    key={row.segment_id}
                    onClick={() => onSelectSegment?.(row.segment_id)}
                    style={{
                      borderBottom: "1px solid #E2E8F0",
                      cursor: "pointer",
                    }}
                  >
                    <td style={{ padding: "10px", fontWeight: 700, color: "#0F4C81" }}>
                      #{row.priority_rank}
                    </td>
                    <td style={{ padding: "10px" }}>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onSelectSegment?.(row.segment_id);
                        }}
                        style={{
                          padding: 0,
                          border: "none",
                          background: "none",
                          color: "#0F172A",
                          fontWeight: 600,
                          fontSize: "0.875rem",
                          textAlign: "left",
                          cursor: "pointer",
                          textDecoration: "underline",
                          textUnderlineOffset: "2px",
                        }}
                      >
                        {row.name}
                      </button>
                    </td>
                    <td style={{ padding: "10px" }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "2px 8px",
                          borderRadius: "4px",
                          backgroundColor: badge.bg,
                          border: `1px solid ${badge.border}`,
                          color: badge.color,
                          fontWeight: 700,
                          fontSize: "0.75rem",
                        }}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td style={{ padding: "10px", fontWeight: 700 }}>
                      {formatMetric(row.risk_score)}
                    </td>
                    <td style={{ padding: "10px", color: "#1E293B" }}>
                      {row.total_incidents ?? 0} ({row.severe_incidents ?? 0} severe)
                    </td>
                    <td style={{ padding: "10px", color: "#334155", whiteSpace: "nowrap" }}>
                      TWI {formatMetric(row.twi_norm)} · Slope {formatMetric(row.slope_norm)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
