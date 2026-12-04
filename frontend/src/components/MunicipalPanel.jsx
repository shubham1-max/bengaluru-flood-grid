import { CloudRain, Download, FileJson, Layers } from "lucide-react";
import Button from "./ui/Button";
import Badge from "./ui/Badge";

const RISK_BADGE_MAP = {
  Low: { label: "Low", variant: "low" },
  Moderate: { label: "Moderate", variant: "moderate" },
  "Severe / High": { label: "Severe / High", variant: "severe" },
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
      className="rounded-xl border border-slate-300 bg-white p-4 text-slate-900"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Layers size={18} aria-hidden="true" className="shrink-0 text-[#0F4C81]" />
          <div className="min-w-0">
            <h2 className="m-0 text-base font-bold text-slate-900 text-pretty">
              BBMP De-watering Dispatch Queue
            </h2>
            <p className="mt-0.5 text-xs text-slate-700">
              Prioritized Bengaluru road segments by AHP risk score, recurrence, and terrain TWI
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof onRefreshWeather === "function" ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onRefreshWeather}
              disabled={weatherRefreshing}
              aria-busy={weatherRefreshing}
              className="min-h-[44px] lg:min-h-9"
            >
              <CloudRain size={15} aria-hidden="true" />
              <span>{weatherRefreshing ? "Refreshing Weather…" : "Refresh Live Weather Risk"}</span>
            </Button>
          ) : null}

          <a
            href="/api/municipal/hotspots?format=csv"
            download="bengaluru_waterlogging_hotspots.csv"
            className="inline-flex min-h-[44px] lg:min-h-9 items-center justify-center gap-1.5 rounded-md border border-[#0F4C81] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#0F4C81] no-underline transition-colors hover:bg-[#DBEAFE] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0F4C81] focus-visible:ring-offset-2"
          >
            <Download size={15} aria-hidden="true" />
            <span>Export CSV</span>
          </a>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleGeoJsonExport}
            disabled={!geojsonData}
            className="min-h-[44px] lg:min-h-9"
          >
            <FileJson size={15} aria-hidden="true" />
            <span>Export GeoJSON</span>
          </Button>
        </div>
      </div>

      {weatherError ? (
        <div
          role="alert"
          className="mb-3 flex items-center gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2.5 text-xs font-semibold text-[#991B1B]"
        >
          <CloudRain size={15} aria-hidden="true" className="shrink-0" />
          <span>Weather risk refresh failed: {weatherError}</span>
        </div>
      ) : null}

      {!weatherError && weatherStatus ? (
        <div
          role="status"
          data-testid="weather-refresh-status"
          className="mb-3 flex items-center gap-2 rounded-lg border border-[#86EFAC] bg-[#F0FDF4] px-3 py-2.5 text-xs font-semibold text-[#166534] tabular-nums"
        >
          <CloudRain size={15} aria-hidden="true" className="shrink-0" />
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
          className="rounded-lg border border-slate-300 bg-[#F8FAFC] p-3 text-sm text-slate-800"
        >
          Loading prioritized municipal hotspot queue…
        </div>
      ) : null}

      {!loading && error ? (
        <div
          role="alert"
          className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]"
        >
          <strong>Failed to load hotspot queue:</strong> {error}. Verify the API server is running
          and reload.
        </div>
      ) : null}

      {!loading && !error && (!hotspots || hotspots.length === 0) ? (
        <div className="rounded-lg border border-slate-300 bg-[#F8FAFC] p-3.5 text-sm text-slate-700">
          No prioritized road segments available yet. Run the Bengaluru demo seed script or submit
          a street report to populate the dispatch queue.
        </div>
      ) : null}

      {!loading && !error && hotspots && hotspots.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs sm:text-sm tabular-nums">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-slate-700">
                <th scope="col" className="px-2.5 py-2 font-semibold">
                  Rank
                </th>
                <th scope="col" className="px-2.5 py-2 font-semibold">
                  Road Segment
                </th>
                <th scope="col" className="px-2.5 py-2 font-semibold">
                  Risk Tier
                </th>
                <th scope="col" className="px-2.5 py-2 font-semibold">
                  Score (R)
                </th>
                <th scope="col" className="px-2.5 py-2 font-semibold">
                  Incidents (Severe)
                </th>
                <th scope="col" className="px-2.5 py-2 font-semibold">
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
                    className="cursor-pointer border-b border-slate-200 transition-colors hover:bg-slate-50 last:border-b-0"
                  >
                    <td className="px-2.5 py-2.5 font-bold text-[#0F4C81]">#{row.priority_rank}</td>
                    <td className="px-2.5 py-2.5">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onSelectSegment?.(row.segment_id);
                        }}
                        className="cursor-pointer rounded-sm border-0 bg-transparent p-0 text-left text-xs sm:text-sm font-semibold text-slate-900 underline underline-offset-2 hover:text-[#0F4C81] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0F4C81] focus-visible:ring-offset-2"
                      >
                        {row.name}
                      </button>
                    </td>
                    <td className="px-2.5 py-2.5">
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 font-bold text-slate-900">
                      {formatMetric(row.risk_score)}
                    </td>
                    <td className="px-2.5 py-2.5 text-slate-800 whitespace-nowrap">
                      {row.total_incidents ?? 0} ({row.severe_incidents ?? 0} severe)
                    </td>
                    <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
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
