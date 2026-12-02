import { AlertCircle, AlertTriangle, CheckCircle2, Navigation, RefreshCw } from "lucide-react";

function getAlertTone(alert) {
  const isSevere = alert.risk_level === "Severe / High" || alert.severity_class === "L3";
  if (isSevere) {
    return {
      tag: "SEVERE",
      bg: "#FEF2F2",
      border: "#FCA5A5",
      color: "#991B1B",
      Icon: AlertTriangle,
    };
  }
  return {
    tag: "MODERATE",
    bg: "#FFFBEB",
    border: "#FCD34D",
    color: "#92400E",
    Icon: AlertCircle,
  };
}

export default function CommuterAdvisory({
  advisory,
  loading = false,
  error = null,
  coords = null,
  onRefreshLocation,
}) {
  const alerts = advisory?.alerts ?? [];
  const hasBanner = Boolean(advisory?.warning_banner);
  const isSevereBanner = Boolean(advisory?.has_severe_warning);

  return (
    <section
      aria-label="Commuter 500m Proximity Advisory"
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
          gap: "10px",
          marginBottom: "12px",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "#0F172A" }}>
            Commuter Proximity Advisory (500 m)
          </h2>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "#334155" }}>
            {coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lon)
              ? `Monitoring around ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`
              : "Using Bengaluru city-center reference coordinates"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onRefreshLocation?.()}
          disabled={loading}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            minHeight: "44px",
            padding: "8px 14px",
            borderRadius: "8px",
            border: "1px solid #0F4C81",
            backgroundColor: loading ? "#E2E8F0" : "#0F4C81",
            color: loading ? "#334155" : "#FFFFFF",
            fontWeight: 600,
            fontSize: "0.875rem",
            cursor: loading ? "not-allowed" : "pointer",
          }}
        >
          {loading ? (
            <RefreshCw size={15} aria-hidden="true" />
          ) : (
            <Navigation size={15} aria-hidden="true" />
          )}
          <span>{loading ? "Checking GPS..." : "Use My GPS"}</span>
        </button>
      </div>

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
          Checking nearby waterlogging incidents and road segments within 500 m...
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
          <strong>Unable to load nearby advisory:</strong> {error}. Click &ldquo;Use My GPS&rdquo;
          to retry.
        </div>
      ) : null}

      {!loading && !error && hasBanner ? (
        <div
          role={isSevereBanner ? "alert" : "status"}
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "10px",
            padding: "12px 14px",
            borderRadius: "8px",
            marginBottom: alerts.length > 0 ? "12px" : 0,
            backgroundColor: isSevereBanner ? "#FEF2F2" : "#FFFBEB",
            border: `2px solid ${isSevereBanner ? "#B91C1C" : "#B45309"}`,
            color: isSevereBanner ? "#991B1B" : "#92400E",
          }}
        >
          {isSevereBanner ? (
            <AlertTriangle size={20} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px" }} />
          ) : (
            <AlertCircle size={20} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px" }} />
          )}
          <div>
            <div style={{ fontWeight: 800, fontSize: "0.8125rem", letterSpacing: "0.02em" }}>
              {isSevereBanner ? "HIGH-CONTRAST SEVERE WARNING" : "COMMUTER ADVISORY"}
            </div>
            <p style={{ margin: "2px 0 0", fontSize: "0.9375rem", fontWeight: 600 }}>
              {advisory.warning_banner}
            </p>
          </div>
        </div>
      ) : null}

      {!loading && !error && !hasBanner && alerts.length === 0 ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            padding: "12px",
            borderRadius: "8px",
            backgroundColor: "#F0FDF4",
            border: "1px solid #86EFAC",
            color: "#166534",
            fontSize: "0.875rem",
            fontWeight: 500,
          }}
        >
          <CheckCircle2 size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
          <span>
            No moderate or severe waterlogging hazards reported within 500 m. Move the map pin or
            use GPS to check another corridor.
          </span>
        </div>
      ) : null}

      {!loading && !error && alerts.length > 0 ? (
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "grid",
            gap: "8px",
          }}
        >
          {alerts.map((alert) => {
            const tone = getAlertTone(alert);
            const ToneIcon = tone.Icon;
            const distanceLabel = Number.isFinite(Number(alert.distance_m))
              ? `${Math.round(Number(alert.distance_m))} m`
              : "Nearby";

            return (
              <li
                key={`${alert.type || "alert"}-${alert.id}-${alert.name}`}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: "1px solid #CBD5E1",
                  backgroundColor: "#F8FAFC",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    marginBottom: "4px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "2px 8px",
                        borderRadius: "4px",
                        backgroundColor: tone.bg,
                        border: `1px solid ${tone.border}`,
                        color: tone.color,
                        fontSize: "0.75rem",
                        fontWeight: 700,
                      }}
                    >
                      <ToneIcon size={13} aria-hidden="true" />
                      <span>
                        {tone.tag}
                        {alert.severity_class ? ` · ${alert.severity_class}` : ""}
                      </span>
                    </span>
                    <strong style={{ fontSize: "0.9rem", color: "#0F172A" }}>{alert.name}</strong>
                  </div>

                  <span
                    style={{
                      fontSize: "0.8125rem",
                      fontWeight: 700,
                      color: "#0F4C81",
                    }}
                  >
                    {distanceLabel} away
                  </span>
                </div>

                {alert.vehicle_guidance ? (
                  <p style={{ margin: 0, fontSize: "0.84rem", color: "#1E293B" }}>
                    {alert.vehicle_guidance}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
