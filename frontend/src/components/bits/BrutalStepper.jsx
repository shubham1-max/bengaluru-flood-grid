import { Check } from "lucide-react";

export default function BrutalStepper({ steps = [], currentStep = 1, onStepClick }) {
  return (
    <nav aria-label="Citizen reporting workflow progress" className="mb-4">
      <ol className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-3">
        {steps.map((step, idx) => {
          const stepNumber = idx + 1;
          const isCompleted = Boolean(step.completed) || stepNumber < currentStep;
          const isCurrent = stepNumber === currentStep;
          const clickable = typeof onStepClick === "function";

          return (
            <li key={step.id || step.label}>
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onStepClick(stepNumber)}
                aria-current={isCurrent ? "step" : undefined}
                className={`flex min-h-[44px] w-full items-center gap-2.5 border-2 border-[#09090B] px-3 py-2 text-left transition-colors ${
                  isCurrent
                    ? "bg-[#FACC15] text-[#09090B] shadow-[3px_3px_0px_#09090B]"
                    : isCompleted
                      ? "bg-[#09090B] text-[#FAF8F2]"
                      : "bg-[#FFFFFF] text-[#09090B] hover:bg-[#F1EFE6]"
                }`}
              >
                <span
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center border border-[#09090B] font-mono-num text-[11px] font-bold ${
                    isCompleted && !isCurrent
                      ? "bg-[#FACC15] text-[#09090B]"
                      : isCurrent
                        ? "bg-[#09090B] text-[#FACC15]"
                        : "bg-[#F1EFE6] text-[#09090B]"
                  }`}
                >
                  {isCompleted && !isCurrent ? <Check size={13} aria-hidden="true" /> : `0${stepNumber}`}
                </span>
                <span className="min-w-0">
                  <span className="block font-mono-num text-[11px] font-semibold uppercase tracking-wide">
                    {step.label}
                  </span>
                  {step.hint ? (
                    <span
                      className={`block truncate text-[11px] ${
                        isCompleted && !isCurrent ? "text-[#FAF8F2]/80" : "text-[#47474E]"
                      }`}
                    >
                      {step.hint}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
