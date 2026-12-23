import { AlertTriangle, CheckCircle2, Info, MapPin, ShieldAlert } from "lucide-react";
import Dialog from "./ui/Dialog";
import Badge from "./ui/Badge";

const SEVERITY_META = {
  L0: {
    label: "L0 · Dry",
    description: "No standing water detected",
    variant: "L0",
    Icon: CheckCircle2,
  },
  L1: {
    label: "L1 · Low (<15 cm)",
    description: "Shallow curb ponding",
    variant: "L1",
    Icon: Info,
  },
  L2: {
    label: "L2 · Moderate (15–30 cm)",
    description: "Significant carriageway flooding",
    variant: "L2",
    Icon: AlertTriangle,
  },
  L3: {
    label: "L3 · Severe (>30 cm)",
    description: "Deep inundation hazard",
    variant: "L3",
    Icon: ShieldAlert,
  },
};

const RISK_VARIANT = {
  Low: "low",
  Moderate: "moderate",
  "Severe / High": "severe",
};

function formatScore(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : "—";
}

function formatDistance(value, snapped) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return "Unmapped (>1000 m from road network)";
  }
  const suffix = snapped === true ? " (within 25 m buffer)" : " (nearest road fallback)";
  return `${num.toFixed(1)} m${suffix}`;
}

function formatTimestamp(isoString) {
  if (!isoString) return "Timestamp unavailable";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return String(isoString);
  return parsed.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function GradCamModal({ incident, onClose }) {
  const severityCode = incident?.severity_class || "L0";
  const sev = SEVERITY_META[severityCode] || SEVERITY_META.L0;
  const SeverityIcon = sev.Icon;
  const riskLevel = incident?.risk_level || "Low";
  const riskVariant = RISK_VARIANT[riskLevel] || "low";

  const descriptionText = incident
    ? `${formatTimestamp(incident.created_at)}${
        incident.segment_id ? ` · Segment: ${incident.segment_id}` : ""
      }`
    : "";

  return (
    <Dialog
      open={Boolean(incident)}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      titleId="gradcam-modal-title"
      closeLabel="Close Grad-CAM modal"
      title={
        <span className="font-mono-num">
          Incident #{incident?.id ?? "—"} · Explainability Inspection
        </span>
      }
      description={descriptionText}
      className="overscroll-contain"
    >
      {incident ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge
              variant={sev.variant}
              data-testid="gradcam-severity-badge"
              className="px-2.5 py-1 text-xs"
            >
              <SeverityIcon size={15} aria-hidden="true" />
              <span>{sev.label}</span>
            </Badge>

            <Badge variant={riskVariant} className="px-2.5 py-1 text-xs">
              AHP Risk: {riskLevel} ({formatScore(incident.risk_score)})
            </Badge>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <figure className="m-0 overflow-hidden rounded-[2px] border-2 border-[#09090B] bg-[#FAF8F2] shadow-[3px_3px_0px_#09090B]">
              <img
                src={incident.image_url}
                alt={`Original street photo for incident ${incident.id ?? ""}`}
                width={400}
                height={260}
                className="block h-56 w-full bg-[#F1EFE6] object-cover"
              />
              <figcaption className="border-t-2 border-[#09090B] bg-[#FFFFFF] px-3 py-2 font-mono-num text-[11px] font-semibold uppercase tracking-wide text-[#09090B]">
                Original Citizen Upload
              </figcaption>
            </figure>

            <figure className="m-0 overflow-hidden rounded-[2px] border-2 border-[#09090B] bg-[#FAF8F2] shadow-[3px_3px_0px_#09090B]">
              <img
                src={incident.gradcam_url}
                alt={`Grad-CAM heatmap overlay for incident ${incident.id ?? ""}`}
                width={400}
                height={260}
                className="block h-56 w-full bg-[#F1EFE6] object-cover"
              />
              <figcaption className="border-t-2 border-[#09090B] bg-[#FACC15] px-3 py-2 font-mono-num text-[11px] font-semibold uppercase tracking-wide text-[#09090B]">
                Grad-CAM Flood Saliency Overlay
              </figcaption>
            </figure>
          </div>

          <dl className="m-0 grid grid-cols-1 gap-3 rounded-[2px] border-2 border-[#09090B] bg-[#FAF8F2] p-3.5 sm:grid-cols-3 font-mono-num">
            <div>
              <dt className="text-[11px] font-semibold uppercase text-[#47474E]">Visual Severity Score (S_vis)</dt>
              <dd className="mt-1 text-base font-bold text-[#09090B]">
                {formatScore(incident.visual_score)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase text-[#47474E]">Fused AHP Risk Score (R)</dt>
              <dd className="mt-1 text-base font-bold text-[#9F1239]">
                {formatScore(incident.risk_score)} ({riskLevel})
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase text-[#47474E]">OSM Road Snap Distance</dt>
              <dd className="mt-1 flex items-center gap-1 text-xs font-semibold text-[#09090B]">
                <MapPin size={14} aria-hidden="true" className="shrink-0 text-[#9F1239]" />
                <span>{formatDistance(incident.snap_distance_m, incident.snapped)}</span>
              </dd>
            </div>
          </dl>
        </div>
      ) : null}
    </Dialog>
  );
}
