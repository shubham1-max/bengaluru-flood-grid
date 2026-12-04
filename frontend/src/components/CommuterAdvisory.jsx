import { AlertCircle, AlertTriangle, CheckCircle2, Navigation, RefreshCw } from "lucide-react";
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
}) {
  const alerts = advisory?.alerts ?? [];
  const hasBanner = Boolean(advisory?.warning_banner);
  const isSevereBanner = Boolean(advisory?.has_severe_warning);

  return (
    <section
      aria-label="Commuter 500m Proximity Advisory"
      className="rounded-xl border border-slate-300 bg-white p-4 text-slate-900"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="m-0 text-base font-bold text-slate-900 text-pretty">
            Commuter Proximity Advisory (500 m)
          </h2>
          <p className="mt-0.5 text-xs text-slate-700 tabular-nums">
            {coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lon)
              ? `Monitoring around ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`
              : "Using Bengaluru city-center reference coordinates"}
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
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
          className="rounded-lg border border-slate-300 bg-[#F8FAFC] p-3 text-sm text-slate-800"
        >
          Checking nearby waterlogging incidents and road segments within 500 m…
        </div>
      ) : null}

      {!loading && error ? (
        <div
          role="alert"
          className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]"
        >
          <strong>Unable to load nearby advisory:</strong> {error}. Click &ldquo;Use My GPS&rdquo;
          to retry.
        </div>
      ) : null}

      {!loading && !error && hasBanner ? (
        <div
          role={isSevereBanner ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-lg border-2 px-3.5 py-3 ${
            alerts.length > 0 ? "mb-3" : ""
          } ${
            isSevereBanner
              ? "border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B]"
              : "border-[#B45309] bg-[#FFFBEB] text-[#92400E]"
          }`}
        >
          {isSevereBanner ? (
            <AlertTriangle size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
          ) : (
            <AlertCircle size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-xs font-extrabold tracking-wide">
              {isSevereBanner ? "HIGH-CONTRAST SEVERE WARNING" : "COMMUTER ADVISORY"}
            </div>
            <p className="mt-0.5 text-sm font-semibold leading-snug">{advisory.warning_banner}</p>
          </div>
        </div>
      ) : null}

      {!loading && !error && !hasBanner && alerts.length === 0 ? (
        <div className="flex items-center gap-2 rounded-lg border border-[#86EFAC] bg-[#F0FDF4] p-3 text-sm font-medium text-[#166534]">
          <CheckCircle2 size={18} aria-hidden="true" className="shrink-0" />
          <span>
            No moderate or severe waterlogging hazards reported within 500 m. Move the map pin or
            use GPS to check another corridor.
          </span>
        </div>
      ) : null}

      {!loading && !error && alerts.length > 0 ? (
        <ul className="m-0 grid list-none gap-2 p-0">
          {alerts.map((alert) => {
            const tone = getAlertTone(alert);
            const ToneIcon = tone.Icon;
            const distanceLabel = Number.isFinite(Number(alert.distance_m))
              ? `${Math.round(Number(alert.distance_m))} m`
              : "Nearby";

            return (
              <li
                key={`${alert.type || "alert"}-${alert.id}-${alert.name}`}
                className="rounded-lg border border-slate-300 bg-[#F8FAFC] px-3 py-2.5"
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Badge variant={tone.variant}>
                      <ToneIcon size={13} aria-hidden="true" />
                      <span>
                        {tone.tag}
                        {alert.severity_class ? ` · ${alert.severity_class}` : ""}
                      </span>
                    </Badge>
                    <strong className="min-w-0 break-words text-sm font-semibold text-slate-900">
                      {alert.name}
                    </strong>
                  </div>

                  <span className="whitespace-nowrap text-xs font-bold text-[#0F4C81] tabular-nums">
                    {distanceLabel} away
                  </span>
                </div>

                {alert.vehicle_guidance ? (
                  <p className="m-0 text-xs leading-relaxed text-slate-800">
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
