import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({
  open = false,
  onClose,
  title,
  titleId,
  description,
  maxWidthClass = "max-w-lg",
  closeLabel = "Close dialog",
  closeDisabled = false,
  className = "",
  children,
  ...props
}) {
  const generatedId = useId();
  const resolvedTitleId = titleId || `${generatedId}-title`;
  const resolvedDescriptionId = `${generatedId}-description`;

  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    previousFocusRef.current = document.activeElement;
    closeBtnRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        if (!closeDisabled) {
          onClose?.();
        }
        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) {
        return;
      }

      const focusable = dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR);
      if (focusable.length === 0) {
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === "function") {
        previousFocusRef.current.focus();
      }
    };
  }, [open, onClose, closeDisabled]);

  if (!open) {
    return null;
  }

  return (
    <div
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !closeDisabled) {
          onClose?.();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090B]/70 p-4"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? resolvedTitleId : undefined}
        aria-describedby={description ? resolvedDescriptionId : undefined}
        className={`w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto rounded-[2px] border-2 border-[#09090B] bg-[#FFFFFF] text-[#09090B] shadow-[6px_6px_0px_#09090B] ${className}`.trim()}
        {...props}
      >
        <div className="flex items-start justify-between gap-3 border-b-2 border-[#09090B] bg-[#FAF8F2] px-5 py-4">
          <div className="min-w-0">
            {title ? (
              <h2 id={resolvedTitleId} className="font-display text-base font-extrabold leading-snug text-[#09090B]">
                {title}
              </h2>
            ) : null}
            {description ? (
              <p id={resolvedDescriptionId} className="mt-1 text-xs leading-relaxed text-[#47474E]">
                {description}
              </p>
            ) : null}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            aria-label={closeLabel}
            disabled={closeDisabled}
            onClick={() => {
              if (!closeDisabled) {
                onClose?.();
              }
            }}
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border-2 border-[#09090B] bg-[#FFFFFF] text-[#09090B] shadow-[2px_2px_0px_#09090B] transition-colors enabled:hover:bg-[#FACC15] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export default Dialog;
