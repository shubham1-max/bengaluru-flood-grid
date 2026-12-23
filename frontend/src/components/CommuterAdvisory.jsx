import { AlertCircle, AlertTriangle, CheckCircle2, MapPin, Navigation, RefreshCw } from "lucide-react";
import Button from "./ui/Button";
import Badge from "./ui/Badge";

function getAlertTone(alert) {
  const isSevere = alert.risk_level === "Severe / High" || alert.severity_class === "L3";
  if (isSevere) {
    return {
      tag: "SEVERE",
      variant: "severe",
      Icon: AlertTriangle,
    };
  }
  return {
    tag: "MODERATE",
    variant: "moderate",
    Icon: AlertCircle,
  };
}

export default function CommuterAdvisory({
  advisory,
  loading = false,
  error = null,
  coords = null,
  onRefreshLocation,
  onHoverAlert = null,
  onLocateAlert = null,
}) {
  const alerts = advisory?.alerts ?? [];
  const hasBanner = Boolean(advisory?.warning_banner);
  const isSevereBanner = Boolean(advisory?.has_severe_warning);

  return (
    <section
      aria-label="Commuter 500m Proximity Advisory"
      className="brutal-card p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 border-b-2 border-[#09090B] pb-3">
        <div className="min-w-0">
          <h2 className="font-display m-0 text-base font-extrabold text-[#09090B] text-pretty">
            Commuter Proximity Advisory (500 m)
          </h2>
          <p className="font-mono-num mt-0.5 text-xs text-[#47474E]">
            {coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lon)
              ? `Monitoring around ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`
              : "Using Bengaluru city-center reference coordinates"}
          </p>
        </div>

        <Button
          type="button"
          variant="marigold"
          size="md"
          onClick={() => onRefreshLocation?.()}
          disabled={loading}
          className="min-h-[44px] lg:min-h-10"
        >
          {loading ? (
            <RefreshCw size={15} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          ) : (
            <Navigation size={15} aria-hidden="true" />
          )}
          <span>{loading ? "Checking GPS…" : "Use My GPS"}</span>
        </Button>
      </div>

      {loading ? (
        <div
          role="status"
          className="rounded-[2px] border-2 border-[#09090B] bg-[#FAF8F2] p-3 font-mono text-xs font-semibold text-[#09090B]"
        >
          Checking nearby waterlogging incidents and road segments within 500 m…
        </div>
      ) : null}

      {!loading && error ? (
        <div
          role="alert"
          className="rounded-[2px] border-2 border-[#09090B] bg-[#FFE4E6] p-3 text-sm text-[#9F1239]"
        >
          <strong>Unable to load nearby advisory:</strong> {error}. Click &ldquo;Use My GPS&rdquo;
          to retry.
        </div>
      ) : null}

      {!loading && !error && hasBanner ? (
        <div
          role={isSevereBanner ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-[2px] border-2 border-[#09090B] px-3.5 py-3 shadow-[3px_3px_0px_#09090B] ${
            alerts.length > 0 ? "mb-3" : ""
          } ${
            isSevereBanner
              ? "bg-[#9F1239] text-[#FFFFFF]"
              : "bg-[#FACC15] text-[#09090B]"
          }`}
        >
          {isSevereBanner ? (
            <AlertTriangle size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
          ) : (
            <AlertCircle size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="font-mono text-xs font-extrabold tracking-wide uppercase">
              {isSevereBanner ? "HIGH-CONTRAST SEVERE WARNING" : "COMMUTER ADVISORY"}
            </div>
            <p className="mt-0.5 text-sm font-semibold leading-snug">{advisory.warning_banner}</p>
          </div>
        </div>
      ) : null}

      {!loading && !error && !hasBanner && alerts.length === 0 ? (
        <div className="flex items-center gap-2 rounded-[2px] border-2 border-[#09090B] bg-[#DCFCE7] p-3 text-sm font-semibold text-[#166534]">
          <CheckCircle2 size={18} aria-hidden="true" className="shrink-0" />
          <span>
            No moderate or severe waterlogging hazards reported within 500 m. Move the map pin or
            use GPS to check another corridor.
          </span>
        </div>
      ) : null}

      {!loading && !error && alerts.length > 0 ? (
        <ul className="m-0 grid list-none gap-2.5 p-0">
          {alerts.map((alert) => {
            const tone = getAlertTone(alert);
            const ToneIcon = tone.Icon;
            const alertKey = `${alert.type || "alert"}-${alert.id}-${alert.name}`;
            const distanceLabel = Number.isFinite(Number(alert.distance_m))
              ? `${Math.round(Number(alert.distance_m))} m`
              : "Nearby";

            return (
              <li
                key={alertKey}
                onMouseEnter={() => onHoverAlert?.(alertKey)}
                onMouseLeave={() => onHoverAlert?.(null)}
                className="rounded-[2px] border-2 border-[#09090B] bg-[#FAF8F2] px-3.5 py-3 transition-colors hover:bg-[#FFFFFF]"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Badge variant={tone.variant}>
                      <ToneIcon size={13} aria-hidden="true" />
                      <span>
                        {tone.tag}
                        {alert.severity_class ? ` · ${alert.severity_class}` : ""}
                      </span>
                    </Badge>
                    <strong className="font-display min-w-0 break-words text-sm font-bold text-[#09090B]">
                      {alert.name}
                    </strong>
                  </div>

                  <span className="font-mono-num whitespace-nowrap border border-[#09090B] bg-[#FFFFFF] px-2 py-0.5 text-xs font-bold text-[#09090B]">
                    {distanceLabel} away
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {alert.vehicle_guidance ? (
                    <p className="m-0 text-xs leading-relaxed text-[#47474E]">
                      {alert.vehicle_guidance}
                    </p>
                  ) : <span />}

                  {onLocateAlert && alert.id ? (
                    <button
                      type="button"
                      onClick={() => onLocateAlert(alert)}
                      className="inline-flex min-h-8 items-center gap-1 border border-[#09090B] bg-[#FACC15] px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-[#09090B] hover:bg-[#EAB308]"
                    >
                      <MapPin size={12} aria-hidden="true" />
                      Show on 3D Map
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
