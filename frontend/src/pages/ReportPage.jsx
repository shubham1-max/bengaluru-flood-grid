import { useCallback, useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { useNavigate } from "react-router";
import { useFloodApp } from "../context/FloodAppContext";
import ReportPanel from "../components/ReportPanel";
import BrutalStepper from "../components/bits/BrutalStepper";
import ThreeRoadCutaway from "../components/viz/ThreeRoadCutaway";
import TiltedGradCamCard from "../components/viz/TiltedGradCamCard";
import BrutalButton from "../components/ui/BrutalButton";

export default function ReportPage() {
  const navigate = useNavigate();
  const {
    pickedCoords,
    submissionNotice,
    lastSubmittedIncident,
    setSelectedIncident,
    handleIncidentSubmitted,
  } = useFloodApp();

  const [formProgress, setFormProgress] = useState({ hasPhoto: false, submitting: false });

  const handleStepProgress = useCallback((state) => {
    setFormProgress(state);
  }, []);

  const currentStep = lastSubmittedIncident
    ? 3
    : formProgress.hasPhoto || formProgress.submitting
      ? 2
      : 1;

  const steps = [
    {
      id: "pin",
      label: "Pin Location",
      hint: `${pickedCoords.lat.toFixed(4)}, ${pickedCoords.lon.toFixed(4)}`,
      completed: true,
    },
    {
      id: "photo",
      label: "Upload Photo",
      hint: "JPG / PNG / WebP <= 10 MB",
      completed: formProgress.hasPhoto || Boolean(lastSubmittedIncident),
    },
    {
      id: "audit",
      label: "AI + Grad-CAM",
      hint: "L0–L3 & Saaty AHP R",
      completed: Boolean(lastSubmittedIncident),
    },
  ];

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[#09090B] pb-4">
        <div>
          <span className="border-2 border-[#09090B] bg-[#9F1239] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-[#FFFFFF]">
            03 · CITIZEN PHOTO VERIFICATION
          </span>
          <h1 className="font-display m-0 mt-2 text-2xl font-extrabold tracking-tight text-[#09090B] sm:text-3xl">
            Submit Street Waterlogging &amp; Grad-CAM Audit
          </h1>
        </div>

        <BrutalButton variant="chalk" size="sm" onClick={() => navigate("/?pick=1")}>
          Pick Coordinates on 3D Map <ArrowRight size={13} aria-hidden="true" />
        </BrutalButton>
      </div>

      <BrutalStepper steps={steps} currentStep={currentStep} />

      {submissionNotice ? (
        <div
          role="status"
          className="brutal-card flex flex-wrap items-center justify-between gap-3 bg-[#DCFCE7] px-4 py-3 text-sm font-bold text-[#166534]"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 size={18} aria-hidden="true" />
            {submissionNotice}
          </span>
          <BrutalButton variant="marigold" size="sm" onClick={() => navigate("/")}>
            Inspect on 3D Map
          </BrutalButton>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section aria-label="Citizen Flood Submission Form" className="brutal-card p-5 lg:col-span-7">
          <ReportPanel
            initialCoords={pickedCoords}
            onRequestMapPick={() => navigate("/?pick=1")}
            onSubmitted={handleIncidentSubmitted}
            onStepProgress={handleStepProgress}
          />
        </section>

        <aside className="space-y-5 lg:col-span-5">
          <ThreeRoadCutaway />
          <TiltedGradCamCard
            incident={lastSubmittedIncident}
            onInspectModal={(inc) => setSelectedIncident(inc)}
          />
        </aside>
      </div>
    </div>
  );
}
