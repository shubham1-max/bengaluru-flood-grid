import { useRef } from "react";
import { gsap, prefersReducedMotion, useGSAP } from "../../lib/gsapSetup";
import Badge from "../ui/Badge";

export default function TiltedGradCamCard({ incident, onInspectModal }) {
  const wrapRef = useRef(null);
  const cardRef = useRef(null);
  const quickXRef = useRef(null);
  const quickYRef = useRef(null);

  useGSAP(
    () => {
      if (prefersReducedMotion() || !cardRef.current) return;
      try {
        quickXRef.current = gsap.quickTo(cardRef.current, "rotationX", { duration: 0.35, ease: "power3" });
        quickYRef.current = gsap.quickTo(cardRef.current, "rotationY", { duration: 0.35, ease: "power3" });
      } catch {
        // Safe guard in jsdom environments
      }
    },
    { scope: wrapRef }
  );

  if (!incident) return null;

  return (
    <div
      ref={wrapRef}
      onPointerMove={(e) => {
        if (!quickXRef.current || !quickYRef.current) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -12;
        const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 12;
        quickXRef.current(rx);
        quickYRef.current(ry);
      }}
      onPointerLeave={() => {
        quickXRef.current?.(0);
        quickYRef.current?.(0);
      }}
      style={{ perspective: "800px" }}
      className="brutal-card p-4"
    >
      <div
        ref={cardRef}
        style={{ transformStyle: "preserve-3d" }}
        className="space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono-num text-[11px] font-bold uppercase text-[#9F1239]">
              3D-E · SUBMITTED AI + AHP VERDICT
            </span>
            <h3 className="font-display m-0 text-base font-extrabold text-[#09090B]">
              Incident #{incident.incident_id ?? incident.id}
            </h3>
          </div>
          <Badge variant={incident.severity_class || "L2"}>
            {incident.severity_class} · R={Number(incident.risk_score ?? 0).toFixed(2)}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {incident.image_url ? (
            <img
              src={incident.image_url}
              alt="Submitted flood photo"
              className="h-36 w-full border-2 border-[#09090B] object-cover"
            />
          ) : null}
          {incident.gradcam_url ? (
            <img
              src={incident.gradcam_url}
              alt="Grad-CAM saliency overlay"
              className="h-36 w-full border-2 border-[#09090B] object-cover shadow-[3px_3px_0px_#9F1239]"
            />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-[#09090B] pt-2.5 font-mono-num text-xs">
          <span>
            Risk Tier: <strong>{incident.risk_level}</strong>
          </span>
          {typeof onInspectModal === "function" ? (
            <button
              type="button"
              onClick={() => onInspectModal(incident)}
              className="border-2 border-[#09090B] bg-[#FACC15] px-3 py-1 text-[11px] font-bold uppercase text-[#09090B] hover:bg-[#EAB308]"
            >
              Open Full Inspection
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
