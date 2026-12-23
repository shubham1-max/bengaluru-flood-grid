import { useEffect, useRef } from "react";
import { ArrowRight, Camera, Clock, Filter, Navigation, X } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { SEVERITY_OPTIONS, TIMEFRAME_OPTIONS, useFloodApp } from "../context/FloodAppContext";
import { Flip, ScrollTrigger, SplitText, gsap, prefersReducedMotion, useGSAP } from "../lib/gsapSetup";
import FloodMap, { LOCALITIES } from "../components/FloodMap";
import BrutalButton from "../components/ui/BrutalButton";
import Badge from "../components/ui/Badge";
import RotatingText from "../components/bits/RotatingText";
import ThreeTerrainWidget from "../components/viz/ThreeTerrainWidget";
import DepthCaliper2D from "../components/viz/DepthCaliper2D";

export default function MapOverviewPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isPickFromReport = searchParams.get("pick") === "1";
  const segParam = searchParams.get("seg");

  const {
    hours,
    severity,
    geojsonData,
    mapLoading,
    mapError,
    incidentFeatures,
    incidentCount,
    severeSegmentCount,
    modelMeta,
    weatherStatus,
    preset,
    locality,
    pickedCoords,
    selectedSegmentId,
    setPreset,
    setLocality,
    setSelectedIncident,
    setSelectedSegmentId,
    setPickLocationMode,
    handleTimeframeSelect,
    handleSeverityChange,
    handleLocalityChange,
    handleMapPickCoords,
  } = useFloodApp();

  const pageRef = useRef(null);
  const feedRef = useRef(null);
  const prevFeedSigRef = useRef("");

  useEffect(() => {
    setPickLocationMode(isPickFromReport);
    return () => setPickLocationMode(false);
  }, [isPickFromReport, setPickLocationMode]);

  useEffect(() => {
    if (segParam) setSelectedSegmentId(segParam);
  }, [segParam, setSelectedSegmentId]);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        try {
          SplitText.create(".js-hero-split", {
            type: "lines",
            mask: "lines",
            autoSplit: true,
            onSplit(self) {
              return gsap.from(self.lines, {
                y: "105%",
                opacity: 0,
                duration: 0.45,
                stagger: 0.06,
                ease: "power3.out",
              });
            },
          });

          ScrollTrigger.batch(".js-kpi-card", {
            start: "top 90%",
            once: true,
            onEnter: (batch) =>
              gsap.from(batch, { y: 18, opacity: 0, duration: 0.35, stagger: 0.08, ease: "power2.out" }),
          });
        } catch {
          // Safe guard in jsdom environments
        }
      });
      return () => mm.revert();
    },
    { scope: pageRef }
  );

  // Smoothly animate filtered incident feed updates via GSAP Flip
  const feedSig = `${hours}-${severity}-${incidentFeatures.length}`;
  useEffect(() => {
    if (prefersReducedMotion() || !feedRef.current) return;
    if (prevFeedSigRef.current && prevFeedSigRef.current !== feedSig) {
      try {
        const state = Flip.getState(feedRef.current.querySelectorAll(".js-incident-row"));
        Flip.from(state, { duration: 0.32, ease: "power2.inOut", scale: false });
      } catch {
        // Ignore in headless mock environments
      }
    }
    prevFeedSigRef.current = feedSig;
  }, [feedSig]);

  const onMapPick = (coords) => {
    handleMapPickCoords(coords);
    if (isPickFromReport) {
      navigate("/report");
    }
  };

  const sortedIncidents = [...incidentFeatures]
    .sort((a, b) => Number(b?.properties?.risk_score ?? 0) - Number(a?.properties?.risk_score ?? 0))
    .slice(0, 6);

  return (
    <div ref={pageRef} className="pb-12">
      {/* ABOVE-FOLD LAYOUT D: 78dvh 3D MAP HERO */}
      <section aria-label="Live 3D Flood Telemetry Map Hero" className="mx-auto max-w-[1440px] px-4 pt-4">
        <div className="relative h-[76dvh] min-h-[500px] w-full overflow-hidden rounded-[2px] border-2 border-[#09090B] bg-[#FFFFFF] shadow-[4px_4px_0px_#09090B]">
          {/* Compact Top-Left Brutalist Filter Bar */}
          <div
            className="pointer-events-none absolute left-3 top-3 z-20 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-2"
            aria-label="Map telemetry filters"
          >
            <div
              className="pointer-events-auto inline-flex overflow-hidden rounded-[4px] border-2 border-[#09090B] bg-[#FAF8F2] shadow-[3px_3px_0px_#09090B]"
              role="group"
              aria-label="Timeframe filter"
            >
              <span className="hidden items-center gap-1 border-r-2 border-[#09090B] bg-[#F1EFE6] px-2.5 font-mono text-[11px] font-bold uppercase text-[#09090B] sm:inline-flex">
                <Clock size={12} aria-hidden="true" />
                Window
              </span>
              {TIMEFRAME_OPTIONS.map((opt) => {
                const isActive = hours === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleTimeframeSelect(opt.value)}
                    className={`min-h-[44px] min-w-[44px] lg:min-h-9 lg:min-w-10 cursor-pointer border-r border-[#09090B] px-2.5 font-mono text-xs font-bold uppercase transition-colors last:border-r-0 ${
                      isActive ? "bg-[#09090B] text-[#FACC15]" : "bg-[#FFFFFF] text-[#09090B] hover:bg-[#FACC15]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#09090B] bg-[#FAF8F2] px-2.5 py-1 shadow-[3px_3px_0px_#09090B]">
              <Filter size={13} aria-hidden="true" className="text-[#09090B]" />
              <label htmlFor="severity-filter" className="sr-only">
                Filter severity
              </label>
              <select
                id="severity-filter"
                aria-label="Severity filter"
                value={severity}
                onChange={handleSeverityChange}
                className="min-h-8 bg-transparent font-mono text-xs font-semibold text-[#09090B] focus-visible:outline-none"
              >
                {SEVERITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {isPickFromReport ? (
              <BrutalButton
                variant="chalk"
                size="sm"
                className="pointer-events-auto"
                onClick={() => {
                  setSearchParams({});
                  navigate("/report");
                }}
              >
                <X size={14} aria-hidden="true" />
                Cancel Pick
              </BrutalButton>
            ) : null}
          </div>

          <FloodMap
            incidents={geojsonData?.incidents}
            roadSegments={geojsonData?.road_segments}
            loading={mapLoading}
            onSelectIncident={(props) => setSelectedIncident(props)}
            selectedSegmentId={selectedSegmentId}
            onSelectSegment={(segId) => setSelectedSegmentId(segId)}
            preset={preset}
            onPresetChange={setPreset}
            locality={locality}
            onLocalityChange={(nextLoc) => {
              setLocality(nextLoc);
              handleLocalityChange(nextLoc);
            }}
            drawerOpen={false}
            pickedCoords={pickedCoords}
            pickLocationMode={isPickFromReport}
            onPickCoords={onMapPick}
          />

          {/* Compact Bottom-Left Map Overview Action Card */}
          <div className="pointer-events-none absolute bottom-12 left-3 z-20 hidden max-w-md flex-wrap items-center gap-2 sm:flex">
            <BrutalButton
              variant="marigold"
              size="md"
              className="pointer-events-auto"
              onClick={() => navigate("/advisory")}
            >
              <Navigation size={14} aria-hidden="true" />
              500m Commuter Radar
              <ArrowRight size={14} aria-hidden="true" />
            </BrutalButton>
            <BrutalButton
              variant="rosewood"
              size="md"
              glare
              className="pointer-events-auto"
              onClick={() => navigate("/report")}
            >
              <Camera size={14} aria-hidden="true" />
              Report Waterlogging
            </BrutalButton>
          </div>
        </div>

        {/* Mobile Hero Quick Actions (cleanly below canvas so mobile map is never crowded) */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:hidden">
          <BrutalButton variant="marigold" size="lg" onClick={() => navigate("/advisory")}>
            500m Radar
          </BrutalButton>
          <BrutalButton variant="rosewood" size="lg" onClick={() => navigate("/report")}>
            Report Flood
          </BrutalButton>
        </div>

        {mapError ? (
          <div
            role="alert"
            className="mt-3 rounded-[2px] border-2 border-[#09090B] bg-[#FFE4E6] px-4 py-2 font-mono text-xs font-semibold text-[#9F1239]"
          >
            {mapError}
          </div>
        ) : null}
      </section>

      {/* BELOW-FOLD: TEMPLATE F SWISS BRUTALIST TELEMETRY DECK */}
      <section className="mx-auto mt-8 max-w-[1440px] px-4">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[#09090B] pb-5">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 border-2 border-[#09090B] bg-[#FACC15] px-2.5 py-1 font-mono text-[11px] font-bold uppercase">
              <span className="inline-block h-2 w-2 bg-[#09090B]" />
              <RotatingText
                texts={["AHP + DEM LIVE", "28 WARDS INDEXED", "OPEN-METEO TELEMETRY"]}
                effect="flip"
                rotationInterval={2600}
              />
            </div>
            <h1 className="js-hero-split font-display m-0 break-words text-2xl font-extrabold tracking-tight text-[#09090B] sm:text-4xl">
              BENGALURU URBAN FLOOD OBSERVATORY.
            </h1>
          </div>
          <p className="m-0 max-w-md text-sm text-[#47474E]">
            Live 3D Terrain Wetness Index (0.38), Open-Meteo precipitation (0.32), DEM elevation (0.18), and CBAM-ResNet50 severity fusion.
          </p>
        </div>

        {/* KPI Strip */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="js-kpi-card brutal-card p-4">
            <span className="font-mono text-[11px] font-semibold uppercase text-[#47474E]">Active Incidents ({hours}h)</span>
            <p className="font-mono-num mb-0 mt-1 text-3xl font-bold text-[#09090B]">{incidentCount}</p>
          </div>
          <div className="js-kpi-card brutal-card p-4">
            <span className="font-mono text-[11px] font-semibold uppercase text-[#47474E]">Severe Road Segments</span>
            <p className="font-mono-num mb-0 mt-1 text-3xl font-bold text-[#9F1239]">{severeSegmentCount}</p>
          </div>
          <div className="js-kpi-card brutal-card p-4">
            <span className="font-mono text-[11px] font-semibold uppercase text-[#47474E]">Focus Locality</span>
            <p className="font-display mb-0 mt-1 truncate text-lg font-extrabold text-[#09090B]">
              {LOCALITIES[locality]?.label || "All Bengaluru"}
            </p>
          </div>
          <div className="js-kpi-card brutal-card p-4">
            <span className="font-mono text-[11px] font-semibold uppercase text-[#47474E]">Inference Mode</span>
            <p className="font-mono-num mb-0 mt-2 text-sm font-bold text-[#09090B]">
              {modelMeta?.label || "Loading status…"}
            </p>
          </div>
        </div>

        {/* Interactive 3D GLSL Terrain + 2D Draggable Flood Depth Simulator */}
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <ThreeTerrainWidget rainNorm={weatherStatus?.rainNormAvg ?? 0.42} />
          <DepthCaliper2D initialCm={24} />
        </div>

        {/* Below-Fold Filtered Incident Feed (GSAP Flip enabled) */}
        <div className="mt-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display m-0 text-xl font-extrabold uppercase text-[#09090B]">
              Recent Flood Reports ({severity === "all" ? "All Tiers" : severity})
            </h2>
            <BrutalButton variant="chalk" size="sm" onClick={() => navigate("/dispatch")}>
              Full BBMP Queue <ArrowRight size={13} aria-hidden="true" />
            </BrutalButton>
          </div>

          <div ref={feedRef} className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {sortedIncidents.length === 0 ? (
              <div className="brutal-card col-span-full p-5 font-mono text-xs text-[#47474E]">
                No incidents match the active {hours}h / {severity} filter.
              </div>
            ) : (
              sortedIncidents.map((feature) => {
                const p = feature.properties || {};
                const sev = p.severity_class || "L0";
                return (
                  <article
                    key={p.id}
                    data-flip-id={`inc-${p.id}`}
                    className="js-incident-row brutal-card flex flex-col justify-between gap-3 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono-num text-xs font-bold text-[#09090B]">
                          Incident #{p.id}
                        </span>
                        <p className="font-mono-num m-0 mt-0.5 text-[11px] text-[#47474E]">
                          {p.segment_id || "Unmapped road"}
                        </p>
                      </div>
                      <Badge variant={sev}>{sev}</Badge>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#09090B] pt-2.5 font-mono-num text-xs">
                      <span>
                        Risk R=<strong>{Number(p.risk_score ?? 0).toFixed(2)}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedIncident(p)}
                        className="border border-[#09090B] bg-[#FACC15] px-2.5 py-1 text-[11px] font-bold uppercase text-[#09090B] hover:bg-[#EAB308]"
                      >
                        Grad-CAM Audit
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
