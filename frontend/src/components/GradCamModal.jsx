import { useEffect, useRef } from "react";
import { AlertTriangle, CheckCircle2, Info, MapPin, ShieldAlert, X } from "lucide-react";

const SEVERITY_META = {
  L0: {
    label: "L0 · Dry",
    description: "No standing water detected",
    bg: "#F0FDF4",
    border: "#86EFAC",
    color: "#166534",
    Icon: CheckCircle2,
  },
  L1: {
    label: "L1 · Low (<15 cm)",
    description: "Shallow curb ponding",
    bg: "#F0FDF4",
    border: "#86EFAC",
    color: "#166534",
    Icon: Info,
  },
  L2: {
    label: "L2 · Moderate (15–30 cm)",
    description: "Significant carriageway flooding",
    bg: "#FFFBEB",
    border: "#FCD34D",
    color: "#92400E",
    Icon: AlertTriangle,
  },
  L3: {
    label: "L3 · Severe (>30 cm)",
    description: "Deep inundation hazard",
    bg: "#FEF2F2",
    border: "#FCA5A5",
    color: "#991B1B",
    Icon: ShieldAlert,
  },
};

const RISK_META = {
  Low: { bg: "#F0FDF4", border: "#86EFAC", color: "#166534" },
  Moderate: { bg: "#FFFBEB", border: "#FCD34D", color: "#92400E" },
  "Severe / High": { bg: "#FEF2F2", border: "#FCA5A5", color: "#991B1B" },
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
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!incident) return undefined;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [incident, onClose]);

  if (!incident) {
    return null;
  }

  const severityCode = incident.severity_class || "L0";
  const sev = SEVERITY_META[severityCode] || SEVERITY_META.L0;
  const SeverityIcon = sev.Icon;
  const riskLevel = incident.risk_level || "Low";
  const riskStyle = RISK_META[riskLevel] || RISK_META.Low;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1550,
        backgroundColor: "rgba(15, 23, 42, 0.65)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gradcam-modal-title"
        className="gradcam-modal"
        style={{
          width: "100%",
          maxWidth: "780px",
          maxHeight: "90vh",
          overflowY: "auto",
          backgroundColor: "#FFFFFF",
          color: "#0F172A",
          borderRadius: "10px",
          border: "1px solid #CBD5E1",
          boxShadow: "0 20px 45px rgba(15, 23, 42, 0.25)",
          padding: "20px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "12px",
            borderBottom: "1px solid #E2E8F0",
            paddingBottom: "12px",
            marginBottom: "16px",
          }}
        >
          <div>
            <h2
              id="gradcam-modal-title"
              style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700, color: "#0F172A" }}
            >
              Incident #{incident.id ?? "—"} · Explainability Inspection
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: "0.875rem", color: "#334155" }}>
              {formatTimestamp(incident.created_at)}
              {incident.segment_id ? ` · Segment: ${incident.segment_id}` : ""}
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close Grad-CAM modal"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              minHeight: "40px",
              padding: "6px 12px",
              borderRadius: "6px",
              border: "1px solid #94A3B8",
              backgroundColor: "#F8FAFC",
              color: "#0F172A",
              fontWeight: 600,
              fontSize: "0.875rem",
              cursor: "pointer",
            }}
          >
            <X size={16} aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "10px",
            marginBottom: "16px",
          }}
        >
          <span
            data-testid="gradcam-severity-badge"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "4px 10px",
              borderRadius: "6px",
              backgroundColor: sev.bg,
              border: `1px solid ${sev.border}`,
              color: sev.color,
              fontWeight: 700,
              fontSize: "0.875rem",
            }}
          >
            <SeverityIcon size={15} aria-hidden="true" />
            <span>{sev.label}</span>
          </span>

          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "4px 10px",
              borderRadius: "6px",
              backgroundColor: riskStyle.bg,
              border: `1px solid ${riskStyle.border}`,
              color: riskStyle.color,
              fontWeight: 700,
              fontSize: "0.875rem",
            }}
          >
            AHP Risk: {riskLevel} ({formatScore(incident.risk_score)})
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: "14px",
            marginBottom: "16px",
          }}
        >
          <figure
            style={{
              margin: 0,
              border: "1px solid #CBD5E1",
              borderRadius: "8px",
              overflow: "hidden",
              backgroundColor: "#F8FAFC",
            }}
          >
            <img
              src={incident.image_url}
              alt={`Original street photo for incident ${incident.id ?? ""}`}
              width={400}
              height={260}
              style={{
                display: "block",
                width: "100%",
                height: "220px",
                objectFit: "cover",
                backgroundColor: "#E2E8F0",
              }}
            />
            <figcaption
              style={{
                padding: "8px 10px",
                fontSize: "0.8125rem",
                fontWeight: 600,
                color: "#1E293B",
                borderTop: "1px solid #E2E8F0",
              }}
            >
              Original Citizen Upload
            </figcaption>
          </figure>

          <figure
            style={{
              margin: 0,
              border: "1px solid #CBD5E1",
              borderRadius: "8px",
              overflow: "hidden",
              backgroundColor: "#F8FAFC",
            }}
          >
            <img
              src={incident.gradcam_url}
              alt={`Grad-CAM heatmap overlay for incident ${incident.id ?? ""}`}
              width={400}
              height={260}
              style={{
                display: "block",
                width: "100%",
                height: "220px",
                objectFit: "cover",
                backgroundColor: "#E2E8F0",
              }}
            />
            <figcaption
              style={{
                padding: "8px 10px",
                fontSize: "0.8125rem",
                fontWeight: 600,
                color: "#1E293B",
                borderTop: "1px solid #E2E8F0",
              }}
            >
              Grad-CAM Flood Saliency Overlay
            </figcaption>
          </figure>
        </div>

        <dl
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: "10px",
            margin: 0,
            padding: "12px",
            borderRadius: "8px",
            backgroundColor: "#F8FAFC",
            border: "1px solid #E2E8F0",
          }}
        >
          <div>
            <dt style={{ fontSize: "0.75rem", fontWeight: 600, color: "#475569" }}>
              Visual Severity Score (S_vis)
            </dt>
            <dd style={{ margin: "2px 0 0", fontSize: "1rem", fontWeight: 700, color: "#0F172A" }}>
              {formatScore(incident.visual_score)}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: "0.75rem", fontWeight: 600, color: "#475569" }}>
              Fused AHP Risk Score (R)
            </dt>
            <dd style={{ margin: "2px 0 0", fontSize: "1rem", fontWeight: 700, color: "#0F172A" }}>
              {formatScore(incident.risk_score)} ({riskLevel})
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: "0.75rem", fontWeight: 600, color: "#475569" }}>
              OSM Road Snap Distance
            </dt>
            <dd
              style={{
                margin: "2px 0 0",
                fontSize: "0.875rem",
                fontWeight: 600,
                color: "#0F172A",
                display: "flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <MapPin size={14} aria-hidden="true" />
              <span>{formatDistance(incident.snap_distance_m, incident.snapped)}</span>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
