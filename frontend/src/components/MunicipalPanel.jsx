import { useRef } from "react";
import { CloudRain, Download, FileJson, Layers } from "lucide-react";
import { gsap, prefersReducedMotion, useGSAP } from "../lib/gsapSetup";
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
  const tableWrapRef = useRef(null);

  useGSAP(
    () => {
      if (prefersReducedMotion() || !tableWrapRef.current || hotspots.length === 0) return;
      try {
        gsap.fromTo(
          ".js-risk-fill",
          { scaleX: 0 },
          {
            scaleX: 1,
            duration: 0.48,
            stagger: 0.03,
            ease: "power2.out",
            transformOrigin: "left center",
          }
        );
      } catch {
        // Safe guard in jsdom environments
      }
    },
    { scope: tableWrapRef, dependencies: [hotspots.length] }
  );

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
      className="brutal-card p-4"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#09090B] pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center border-2 border-[#09090B] bg-[#FACC15] text-[#09090B]">
            <Layers size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display m-0 text-base font-extrabold text-[#09090B] text-pretty">
              BBMP De-watering Dispatch Queue
            </h2>
            <p className="mt-0.5 text-xs text-[#47474E]">
              Prioritized Bengaluru road segments by AHP risk score, recurrence, and terrain TWI
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof onRefreshWeather === "function" ? (
            <Button
              type="button"
              variant="marigold"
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
            className="brutal-press inline-flex min-h-[44px] lg:min-h-9 items-center justify-center gap-1.5 bg-[#FAF8F2] px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[#09090B] no-underline hover:bg-[#FACC15] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2"
          >
            <Download size={14} aria-hidden="true" />
            <span>Export CSV</span>
          </a>

          <Button
            type="button"
            variant="chalk"
            size="sm"
            onClick={handleGeoJsonExport}
            disabled={!geojsonData}
            className="min-h-[44px] lg:min-h-9"
          >
            <FileJson size={14} aria-hidden="true" />
            <span>Export GeoJSON</span>
          </Button>
        </div>
      </div>

      {weatherError ? (
        <div
          role="alert"
          className="mb-3 flex items-center gap-2 rounded-[2px] border-2 border-[#09090B] bg-[#FFE4E6] px-3 py-2.5 text-xs font-semibold text-[#9F1239]"
        >
          <CloudRain size={15} aria-hidden="true" className="shrink-0" />
          <span>Weather risk refresh failed: {weatherError}</span>
        </div>
      ) : null}

      {!weatherError && weatherStatus ? (
        <div
          role="status"
          data-testid="weather-refresh-status"
          className="mb-3 flex items-center gap-2 rounded-[2px] border-2 border-[#09090B] bg-[#DCFCE7] px-3 py-2.5 font-mono-num text-xs font-semibold text-[#166534]"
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
          className="rounded-[2px] border-2 border-[#09090B] bg-[#FAF8F2] p-3 font-mono text-xs font-semibold text-[#09090B]"
        >
          Loading prioritized municipal hotspot queue…
        </div>
      ) : null}

      {!loading && error ? (
        <div
          role="alert"
          className="rounded-[2px] border-2 border-[#09090B] bg-[#FFE4E6] p-3 text-sm text-[#9F1239]"
        >
          <strong>Failed to load hotspot queue:</strong> {error}. Verify the API server is running
          and reload.
        </div>
      ) : null}

      {!loading && !error && (!hotspots || hotspots.length === 0) ? (
        <div className="rounded-[2px] border-2 border-[#09090B] bg-[#FAF8F2] p-3.5 text-sm text-[#47474E]">
          No prioritized road segments available yet. Run the Bengaluru demo seed script or submit
          a street report to populate the dispatch queue.
        </div>
      ) : null}

      {!loading && !error && hotspots && hotspots.length > 0 ? (
        <div ref={tableWrapRef} className="overflow-x-auto rounded-[2px] border-2 border-[#09090B]">
          <table className="w-full border-collapse text-left text-xs sm:text-sm font-mono-num">
            <thead>
              <tr className="border-b-2 border-[#09090B] bg-[#F1EFE6] text-[11px] uppercase tracking-wide text-[#09090B]">
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Rank
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Road Segment
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Risk Tier
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Score (R)
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Incidents (Severe)
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  TWI / Slope
                </th>
              </tr>
            </thead>
            <tbody>
              {hotspots.map((row, idx) => {
                const badge = RISK_BADGE_MAP[row.risk_level] || RISK_BADGE_MAP.Low;
                const scoreVal = Math.max(0, Math.min(1, Number(row.risk_score ?? 0)));
                return (
                  <tr
                    key={row.segment_id}
                    onClick={() => onSelectSegment?.(row.segment_id)}
                    className={`cursor-pointer border-b border-[#09090B] transition-colors hover:bg-[#FEF3C7] last:border-b-0 ${
                      idx % 2 === 0 ? "bg-[#FFFFFF]" : "bg-[#FAF8F2]"
                    }`}
                  >
                    <td className="px-3 py-2.5 font-bold text-[#9F1239]">#{row.priority_rank}</td>
                    <td className="px-3 py-2.5 font-sans">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onSelectSegment?.(row.segment_id);
                        }}
                        className="cursor-pointer rounded-sm border-0 bg-transparent p-0 text-left text-xs sm:text-sm font-bold text-[#09090B] underline underline-offset-2 hover:text-[#9F1239] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2"
                      >
                        {row.name}
                      </button>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </td>
                    <td className="px-3 py-2.5 font-bold text-[#09090B]">
                      <div className="flex items-center gap-2">
                        <span>{formatMetric(row.risk_score)}</span>
                        <span className="hidden h-2.5 w-16 overflow-hidden border border-[#09090B] bg-[#F1EFE6] sm:inline-block">
                          <span
                            className="js-risk-fill block h-full"
                            style={{
                              width: `${Math.round(scoreVal * 100)}%`,
                              backgroundColor: row.risk_level === "Severe / High" ? "#9F1239" : "#B45309",
                            }}
                          />
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-[#09090B] whitespace-nowrap">
                      {row.total_incidents ?? 0} ({row.severe_incidents ?? 0} severe)
                    </td>
                    <td className="px-3 py-2.5 text-[#47474E] whitespace-nowrap">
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
