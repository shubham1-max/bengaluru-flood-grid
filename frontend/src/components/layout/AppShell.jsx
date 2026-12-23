import { useState } from "react";
import { Menu, X } from "lucide-react";
import { Link, NavLink, Outlet } from "react-router";
import { useFloodApp } from "../../context/FloodAppContext";
import Badge from "../ui/Badge";
import GradCamModal from "../GradCamModal";

const NAV_ITEMS = [
  { to: "/", label: "01 MAP", end: true },
  { to: "/advisory", label: "02 RADAR" },
  { to: "/report", label: "03 PIN" },
  { to: "/dispatch", label: "04 OPS" },
];

export default function AppShell() {
  const {
    modelMeta,
    selectedIncident,
    setSelectedIncident,
    incidentCount,
    severeSegmentCount,
    weatherStatus,
  } = useFloodApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F2] text-[#09090B]">
      <a href="#main-content" className="skip-link">
        Skip to map and flood telemetry
      </a>

      <header className="sticky top-0 z-30 h-14 border-b-2 border-[#09090B] bg-[#FAF8F2]">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2.5 text-[#09090B] no-underline"
            >
              <span
                aria-hidden="true"
                className="inline-block h-4 w-4 shrink-0 border-2 border-[#09090B] bg-[#FACC15]"
              />
              <span className="font-display truncate text-sm font-extrabold tracking-tight uppercase sm:text-base">
                BLR FLOOD GRID
              </span>
            </Link>

            {modelMeta ? (
              <Badge
                variant={modelMeta.variant}
                data-testid="model-mode-badge"
                className="hidden sm:inline-flex"
              >
                <modelMeta.Icon size={12} aria-hidden="true" />
                <span>{modelMeta.label}</span>
              </Badge>
            ) : null}
          </div>

          <nav aria-label="Primary routes" className="hidden items-center gap-1.5 md:flex">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `inline-flex min-h-9 items-center rounded-[3px] border-2 px-3 py-1 font-mono text-xs font-semibold uppercase tracking-wide no-underline transition-colors ${
                    isActive
                      ? "border-[#09090B] bg-[#09090B] text-[#FAF8F2]"
                      : "border-transparent text-[#09090B] hover:border-[#09090B] hover:bg-[#FACC15]"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <button
            type="button"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[4px] border-2 border-[#09090B] bg-[#FFFFFF] text-[#09090B] shadow-[2px_2px_0px_#09090B] md:hidden"
          >
            {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>

        {mobileMenuOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="border-b-2 border-[#09090B] bg-[#FAF8F2] px-4 py-3 md:hidden"
          >
            <div className="flex flex-col gap-2">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `inline-flex min-h-[44px] items-center rounded-[3px] border-2 px-3 py-2 font-mono text-xs font-semibold uppercase tracking-wide no-underline ${
                      isActive
                        ? "border-[#09090B] bg-[#09090B] text-[#FAF8F2]"
                        : "border-[#09090B] bg-[#FFFFFF] text-[#09090B]"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </nav>
        ) : null}
      </header>

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t-2 border-[#09090B] bg-[#F1EFE6] px-4 py-5 text-xs text-[#09090B]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 font-mono-num">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold">BENGALURU WATERLOGGING GIS · SAATY AHP (CR &lt; 0.1)</span>
            <span className="text-[#47474E]">TWI 0.38 · RAIN 0.32 · ELEV 0.18 · FLOW 0.12</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[#47474E]">
            <span>{incidentCount} Incidents</span>
            <span>·</span>
            <span className="font-semibold text-[#9F1239]">{severeSegmentCount} Severe Segments</span>
            {weatherStatus ? (
              <>
                <span>·</span>
                <span>Open-Meteo Avg Norm {weatherStatus.rainNormAvg.toFixed(2)}</span>
              </>
            ) : null}
          </div>
        </div>
      </footer>

      <GradCamModal incident={selectedIncident} onClose={() => setSelectedIncident(null)} />
    </div>
  );
}
