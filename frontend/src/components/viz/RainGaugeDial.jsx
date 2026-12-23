import { useRef } from "react";
import { gsap, prefersReducedMotion, useGSAP } from "../../lib/gsapSetup";

export default function RainGaugeDial({ rainNorm = 0 }) {
  const scopeRef = useRef(null);
  const clamped = Math.max(0, Math.min(1, Number(rainNorm) || 0));
  const targetDeg = gsap.utils.mapRange(0, 1, -78, 78, clamped);

  useGSAP(
    () => {
      if (!scopeRef.current) return;
      try {
        gsap.to(".js-rain-needle", {
          rotation: targetDeg,
          transformOrigin: "100px 104px",
          duration: prefersReducedMotion() ? 0 : 0.75,
          ease: "power3.out",
        });
      } catch {
        // Safe guard in jsdom environments
      }
    },
    { scope: scopeRef, dependencies: [targetDeg] }
  );

  return (
    <div ref={scopeRef} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Open-Meteo Rain-Gauge Dial */}
      <div className="brutal-card flex items-center justify-between gap-4 p-4">
        <div>
          <span className="font-mono-num text-[11px] font-bold uppercase text-[#9F1239]">
            LIVE RAIN TELEMETRY DIAL
          </span>
          <h3 className="font-display m-0 mt-0.5 text-base font-extrabold text-[#09090B]">
            Open-Meteo Norm {(clamped * 100).toFixed(0)}%
          </h3>
          <p className="font-mono-num m-0 mt-1 text-xs text-[#47474E]">
            AHP Rainfall Weight: 0.32 · {clamped >= 0.65 ? "HIGH RUNOFF SURGE" : "NORMAL MONSOON FLOW"}
          </p>
        </div>

        <svg viewBox="0 0 200 120" className="h-24 w-40 shrink-0" aria-hidden="true">
          <path d="M 24 104 A 76 76 0 0 1 176 104" fill="none" stroke="#F1EFE6" strokeWidth="14" />
          <path d="M 24 104 A 76 76 0 0 1 80 31" fill="none" stroke="#166534" strokeWidth="10" />
          <path d="M 80 31 A 76 76 0 0 1 138 38" fill="none" stroke="#FACC15" strokeWidth="10" />
          <path d="M 138 38 A 76 76 0 0 1 176 104" fill="none" stroke="#9F1239" strokeWidth="10" />
          <path d="M 20 104 A 80 80 0 0 1 180 104" fill="none" stroke="#09090B" strokeWidth="2.5" />
          <g className="js-rain-needle">
            <line x1="100" y1="104" x2="100" y2="34" stroke="#09090B" strokeWidth="3.5" />
            <polygon points="96,42 100,26 104,42" fill="#9F1239" />
          </g>
          <circle cx="100" cy="104" r="6" fill="#FACC15" stroke="#09090B" strokeWidth="2" />
        </svg>
      </div>

      {/* 2D-B MotionPath AHP Criterion Formula Flow Bar */}
      <div className="brutal-card p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono-num text-[11px] font-bold uppercase text-[#09090B]">
            2D-B · WATERSHED AHP CONDUIT (CR &lt; 0.1)
          </span>
          <span className="border border-[#09090B] bg-[#FAF8F2] px-2 py-0.5 font-mono-num text-[10px] font-bold">
            SAATY MODEL
          </span>
        </div>
        <svg viewBox="0 0 380 86" className="block h-[86px] w-full bg-[#FAF8F2] border-2 border-[#09090B]" aria-hidden="true">
          <path d="M 38 43 L 342 43" stroke="#09090B" strokeWidth="2.5" strokeDasharray="5 5" />
          {[
            { x: 12, label: "TWI 0.38", bg: "#FFFFFF" },
            { x: 102, label: "RAIN 0.32", bg: "#FACC15" },
            { x: 196, label: "ELEV 0.18", bg: "#FFFFFF" },
            { x: 288, label: "FLOW 0.12", bg: "#9F1239", fg: "#FFFFFF" },
          ].map((node) => (
            <g key={node.label}>
              <rect x={node.x} y="24" width="80" height="38" fill={node.bg} stroke="#09090B" strokeWidth="2" />
              <text
                x={node.x + 40}
                y="47"
                textAnchor="middle"
                fontFamily="Fira Code, monospace"
                fontSize="10"
                fontWeight="700"
                fill={node.fg || "#09090B"}
              >
                {node.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
