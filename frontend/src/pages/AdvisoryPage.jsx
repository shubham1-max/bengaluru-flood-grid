import { useState } from "react";
import { useNavigate } from "react-router";
import { MapPin } from "lucide-react";
import { useFloodApp } from "../context/FloodAppContext";
import { LOCALITIES } from "../components/FloodMap";
import CommuterAdvisory from "../components/CommuterAdvisory";
import RadarRingsSvg from "../components/viz/RadarRingsSvg";
import ThreeRadarDome from "../components/viz/ThreeRadarDome";
import BrutalButton from "../components/ui/BrutalButton";

export default function AdvisoryPage() {
  const navigate = useNavigate();
  const {
    advisory,
    advisoryLoading,
    advisoryError,
    commuterCoords,
    locality,
    setLocality,
    setSelectedSegmentId,
    handleLocalityChange,
    handleRefreshAdvisoryLocation,
  } = useFloodApp();

  const [hoveredAlertKey, setHoveredAlertKey] = useState(null);
  const [manualLat, setManualLat] = useState(String(commuterCoords.lat));
  const [manualLon, setManualLon] = useState(String(commuterCoords.lon));

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      handleRefreshAdvisoryLocation({ lat, lon });
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[#09090B] pb-4">
        <div>
          <span className="border-2 border-[#09090B] bg-[#FACC15] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-[#09090B]">
            02 · COMMUTER PROXIMITY RADAR
          </span>
          <h1 className="font-display m-0 mt-2 text-2xl font-extrabold tracking-tight text-[#09090B] sm:text-3xl">
            500 m Corridor Hazard &amp; Diversion Check
          </h1>
        </div>

        <form onSubmit={handleManualSubmit} className="flex flex-wrap items-end gap-2">
          <label className="font-mono text-[11px] font-bold uppercase">
            Lat
            <input
              type="text"
              value={manualLat}
              onChange={(e) => setManualLat(e.target.value)}
              className="mt-1 block w-28 rounded-[2px] border-2 border-[#09090B] bg-[#FFFFFF] px-2 py-1.5 font-mono-num text-xs"
            />
          </label>
          <label className="font-mono text-[11px] font-bold uppercase">
            Lon
            <input
              type="text"
              value={manualLon}
              onChange={(e) => setManualLon(e.target.value)}
              className="mt-1 block w-28 rounded-[2px] border-2 border-[#09090B] bg-[#FFFFFF] px-2 py-1.5 font-mono-num text-xs"
            />
          </label>
          <BrutalButton type="submit" variant="chalk" size="sm" className="min-h-10">
            Scan Coords
          </BrutalButton>
        </form>
      </div>

      {/* Bengaluru Corridor Quick-Select */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs font-bold uppercase text-[#47474E]">Corridors:</span>
        {Object.entries(LOCALITIES).slice(0, 6).map(([key, loc]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setLocality(key);
              handleLocalityChange(key);
              setManualLat(String(loc.lat));
              setManualLon(String(loc.lng));
            }}
            className={`min-h-9 rounded-[3px] border-2 border-[#09090B] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase ${
              locality === key ? "bg-[#09090B] text-[#FACC15]" : "bg-[#FFFFFF] text-[#09090B] hover:bg-[#FACC15]"
            }`}
          >
            <MapPin size={11} className="mr-1 inline" aria-hidden="true" />
            {loc.label.split("·")[0].trim()}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <CommuterAdvisory
            advisory={advisory}
            loading={advisoryLoading}
            error={advisoryError}
            coords={commuterCoords}
            onRefreshLocation={() => handleRefreshAdvisoryLocation()}
            onHoverAlert={setHoveredAlertKey}
            onLocateAlert={(alert) => {
              if (alert?.id) setSelectedSegmentId(alert.id);
              navigate(alert?.id ? `/?seg=${encodeURIComponent(alert.id)}` : "/");
            }}
          />
        </div>

        <div className="space-y-5 lg:col-span-5">
          <RadarRingsSvg alerts={advisory?.alerts ?? []} loading={advisoryLoading} />
          <ThreeRadarDome alerts={advisory?.alerts ?? []} activeAlertKey={hoveredAlertKey} />
        </div>
      </div>
    </div>
  );
}
