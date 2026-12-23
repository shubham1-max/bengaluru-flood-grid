import { useRef } from "react";
import { gsap, prefersReducedMotion, useGSAP } from "../../lib/gsapSetup";

export default function RadarRingsSvg({ alerts = [], loading = false }) {
  const svgRef = useRef(null);
  const isClear = !loading && alerts.length === 0;

  useGSAP(
    () => {
      if (prefersReducedMotion() || !svgRef.current) return undefined;
      try {
        gsap.fromTo(
          ".js-radar-ring",
          { strokeDashoffset: 320 },
          { strokeDashoffset: 0, duration: 0.8, stagger: 0.14, ease: "power2.out" }
        );
        gsap.to(".js-radar-arm", {
          rotation: 360,
          transformOrigin: "140px 95px",
          duration: 4,
          repeat: -1,
          ease: "none",
        });
      } catch {
        // Safe guard in jsdom environments
      }
      return undefined;
    },
    { scope: svgRef, dependencies: [alerts.length, loading] }
  );

  return (
    <div className="brutal-card overflow-hidden p-0">
      <div className="flex items-center justify-between border-b-2 border-[#09090B] bg-[#FAF8F2] px-3.5 py-2.5">
        <div>
          <span className="font-mono-num text-[11px] font-bold uppercase text-[#09090B]">
            2D GSAP · RADAR CALIPER
          </span>
          <h3 className="font-display m-0 text-sm font-extrabold text-[#09090B]">
            {isClear ? "Clear Corridor Contours (2D-E)" : "500 m Proximity Sweep"}
          </h3>
        </div>
        <span
          className={`border-[1.5px] border-[#09090B] px-2 py-0.5 font-mono-num text-[11px] font-bold ${
            isClear ? "bg-[#DCFCE7] text-[#166534]" : "bg-[#9F1239] text-[#FFFFFF]"
          }`}
        >
          {isClear ? "CLEAR" : `${alerts.length} ACTIVE`}
        </span>
      </div>

      <svg ref={svgRef} viewBox="0 0 280 190" className="block h-[220px] w-full bg-[#FAF8F2]" aria-hidden="true">
        {isClear ? (
          // 2D-E Calm dashed topographic contour isolines when clear
          <g fill="none" stroke="#09090B" strokeOpacity="0.28" strokeWidth="1.5" strokeDasharray="5 5">
            <path d="M 10 42 Q 90 20, 170 46 T 275 38" />
            <path d="M 10 86 Q 110 64, 185 94 T 275 82" />
            <path d="M 10 132 Q 100 110, 175 140 T 275 128" />
          </g>
        ) : null}

        <circle
          className="js-radar-ring"
          cx="140"
          cy="95"
          r="76"
          fill="none"
          stroke="#09090B"
          strokeWidth="1.75"
          strokeDasharray="6 4"
        />
        <circle
          className="js-radar-ring"
          cx="140"
          cy="95"
          r="46"
          fill="none"
          stroke="#09090B"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <circle
          cx="140"
          cy="95"
          r="20"
          fill={isClear ? "#DCFCE7" : "#FACC15"}
          fillOpacity="0.38"
          stroke="#09090B"
          strokeWidth="1.5"
        />
        <line x1="60" y1="95" x2="220" y2="95" stroke="#09090B" strokeOpacity="0.25" />
        <line x1="140" y1="15" x2="140" y2="175" stroke="#09090B" strokeOpacity="0.25" />

        <g className="js-radar-arm">
          <line x1="140" y1="95" x2="140" y2="19" stroke={isClear ? "#166534" : "#9F1239"} strokeWidth="2" />
          <path d="M140,95 L140,19 A76,76 0 0,1 182,32 Z" fill="#FACC15" fillOpacity="0.24" />
        </g>

        {alerts.slice(0, 6).map((alert, idx) => {
          const dist = Math.min(480, Math.max(50, Number(alert.distance_m) || 220));
          const r = (dist / 500) * 72;
          const ang = idx * 2.39996;
          const cx = 140 + Math.cos(ang) * r;
          const cy = 95 + Math.sin(ang) * r;
          const severe = alert.risk_level === "Severe / High" || alert.severity_class === "L3";
          return (
            <circle
              key={`${alert.id}-${idx}`}
              cx={cx}
              cy={cy}
              r={severe ? 6 : 4.5}
              fill={severe ? "#9F1239" : "#B45309"}
              stroke="#09090B"
              strokeWidth="1.5"
            />
          );
        })}

        <circle cx="140" cy="95" r="4.5" fill="#09090B" />
        <text x="148" y="25" fontFamily="Fira Code, monospace" fontSize="9" fontWeight="700" fill="#09090B">
          500M
        </text>
      </svg>
    </div>
  );
}
