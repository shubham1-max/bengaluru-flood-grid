import { useNavigate } from "react-router";
import { useFloodApp } from "../context/FloodAppContext";
import MunicipalPanel from "../components/MunicipalPanel";
import RainGaugeDial from "../components/viz/RainGaugeDial";

export default function DispatchPage() {
  const navigate = useNavigate();
  const {
    hotspots,
    hotspotsLoading,
    hotspotsError,
    geojsonData,
    setSelectedSegmentId,
    handleRefreshWeatherRisk,
    weatherRefreshing,
    weatherStatus,
    weatherError,
  } = useFloodApp();

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6">
      <div className="border-b-2 border-[#09090B] pb-4">
        <span className="border-2 border-[#09090B] bg-[#FACC15] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-[#09090B]">
          04 · BBMP OPERATIONS &amp; WEATHER SYNC
        </span>
        <h1 className="font-display m-0 mt-2 text-2xl font-extrabold tracking-tight text-[#09090B] sm:text-3xl">
          De-watering Pump Dispatch &amp; AHP Ranking
        </h1>
      </div>

      <RainGaugeDial rainNorm={weatherStatus?.rainNormAvg ?? 0} />

      <MunicipalPanel
        hotspots={hotspots}
        loading={hotspotsLoading}
        error={hotspotsError}
        geojsonData={geojsonData}
        onSelectSegment={(segId) => {
          setSelectedSegmentId(segId);
          navigate(segId ? `/?seg=${encodeURIComponent(segId)}` : "/");
        }}
        onRefreshWeather={handleRefreshWeatherRisk}
        weatherRefreshing={weatherRefreshing}
        weatherStatus={weatherStatus}
        weatherError={weatherError}
      />
    </div>
  );
}
