import { Camera } from "lucide-react";
import Dialog from "./ui/Dialog";
import ReportPanel from "./ReportPanel";

export default function ReportModal({
  isOpen,
  onClose,
  initialCoords,
  onRequestMapPick,
  onSubmitted,
}) {
  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-xl"
      titleId="report-modal-title"
      closeLabel="Close report dialog"
      title={
        <span className="inline-flex items-center gap-2">
          <Camera size={18} aria-hidden="true" className="text-[#9F1239]" />
          <span>Report Street Waterlogging</span>
        </span>
      }
      description="Upload an outdoor street photo. Stage-1 filters out non-street images; Stage-2 classifies flood severity (L0–L3) and updates the road’s AHP risk score."
      className="overscroll-contain"
    >
      <ReportPanel
        initialCoords={initialCoords}
        onRequestMapPick={onRequestMapPick}
        onCancel={onClose}
        onSubmitted={(result) => {
          onSubmitted?.(result);
          onClose?.();
        }}
      />
    </Dialog>
  );
}
