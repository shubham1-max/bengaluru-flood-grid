import { useRef, useState } from "react";
import { Draggable, prefersReducedMotion, useGSAP } from "../../lib/gsapSetup";

const RAIL_HEIGHT = 152;
const THUMB_HEIGHT = 24;
const MAX_CM = 55;

function classifyDepth(cm) {
  const risk = Number((0.18 + (cm / MAX_CM) * 0.78).toFixed(2));
  if (cm > 30) {
    return {
      tier: "L3 · SEVERE (>30 cm)",
      colorClass: "bg-[#9F1239] text-[#FFFFFF]",
      action: "Immediate BBMP pump deployment & traffic diversion",
      risk,
    };
  }
  if (cm >= 15) {
    return {
      tier: "L2 · MODERATE (15–30 cm)",
      colorClass: "bg-[#FACC15] text-[#09090B]",
      action: "Mobile pump standby & storm-grate clearance",
      risk,
    };
  }
  if (cm >= 4) {
    return {
      tier: "L1 · LOW (<15 cm)",
      colorClass: "bg-[#DCFCE7] text-[#166534]",
      action: "Shallow curb ponding — monitor weir sensors",
      risk,
    };
  }
  return {
    tier: "L0 · DRY",
    colorClass: "bg-[#F1EFE6] text-[#09090B]",
    action: "Nominal runoff clearance",
    risk,
  };
}

export default function DepthCaliper2D({ initialCm = 24 }) {
  const [depthCm, setDepthCm] = useState(initialCm);
  const railRef = useRef(null);
  const thumbRef = useRef(null);

  const info = classifyDepth(depthCm);
  const maxTravel = RAIL_HEIGHT - THUMB_HEIGHT;

  useGSAP(
    () => {
      if (prefersReducedMotion() || !railRef.current || !thumbRef.current) return undefined;
      try {
        const instances = Draggable.create(thumbRef.current, {
          type: "y",
          bounds: railRef.current,
          onDrag() {
            const pct = 1 - Math.max(0, Math.min(maxTravel, this.y)) / maxTravel;
            setDepthCm(Math.round(pct * MAX_CM));
          },
        });
        return () => instances.forEach((d) => d.kill());
      } catch {
        return undefined;
      }
    },
    { scope: railRef }
  );

  const thumbY = Math.round((1 - depthCm / MAX_CM) * maxTravel);

  return (
    <div className="brutal-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2 border-b-2 border-[#09090B] pb-2">
        <div>
          <span className="font-mono-num text-[11px] font-bold uppercase text-[#9F1239]">
            2D-A · GSAP DRAGGABLE CALIPER
          </span>
          <h3 className="font-display m-0 text-sm font-extrabold text-[#09090B]">
            Flood-Depth Risk Simulator
          </h3>
        </div>
        <span className={`border-[1.5px] border-[#09090B] px-2 py-0.5 font-mono-num text-[11px] font-bold ${info.colorClass}`}>
          {info.tier}
        </span>
      </div>

      <div className="grid grid-cols-[68px_1fr] items-center gap-4">
        <div
          ref={railRef}
          className="relative h-[152px] border-2 border-[#09090B]"
          style={{
            background: "linear-gradient(180deg, #9F1239 0%, #B45309 42%, #FACC15 72%, #F1EFE6 100%)",
          }}
        >
          <div
            ref={thumbRef}
            role="slider"
            tabIndex={0}
            aria-label="Simulated flood water depth in centimeters"
            aria-valuemin={0}
            aria-valuemax={MAX_CM}
            aria-valuenow={depthCm}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setDepthCm((d) => Math.min(MAX_CM, d + 3));
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setDepthCm((d) => Math.max(0, d - 3));
              }
            }}
            style={{ transform: `translate3d(0, ${thumbY}px, 0)` }}
            className="absolute -left-1.5 -right-1.5 flex h-6 cursor-ns-resize items-center justify-center border-2 border-[#09090B] bg-[#09090B] font-mono-num text-[11px] font-bold text-[#FACC15]"
          >
            {depthCm} cm
          </div>
        </div>

        <div className="space-y-2.5 font-mono-num text-xs">
          <div>
            <span className="block text-[11px] uppercase text-[#47474E]">Estimated AHP Score</span>
            <strong className="text-xl font-bold text-[#09090B]">R = {info.risk.toFixed(2)}</strong>
          </div>
          <p className="m-0 font-sans text-xs leading-relaxed text-[#47474E]">{info.action}</p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {[0, 10, 24, 38].map((presetCm) => (
              <button
                key={presetCm}
                type="button"
                onClick={() => setDepthCm(presetCm)}
                className={`min-h-8 border-[1.5px] border-[#09090B] px-2 py-1 text-[11px] font-semibold ${
                  depthCm === presetCm ? "bg-[#09090B] text-[#FACC15]" : "bg-[#FAF8F2] text-[#09090B] hover:bg-[#FACC15]"
                }`}
              >
                {presetCm}cm
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
