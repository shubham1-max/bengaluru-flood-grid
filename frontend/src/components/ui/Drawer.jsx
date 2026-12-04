import { useEffect, useId } from "react";
import { X } from "lucide-react";

export function Drawer({
  open = false,
  onClose,
  title,
  subtitle,
  headerActions = null,
  closeLabel = "Close drawer",
  className = "",
  bodyClassName = "",
  children,
  ...props
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose?.();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <aside
      aria-labelledby={title ? titleId : undefined}
      aria-label={!title ? "Side panel" : undefined}
      className={`fixed z-20 inset-x-3 bottom-3 max-h-[65vh] lg:inset-x-auto lg:max-h-none lg:w-[420px] lg:top-28 lg:left-4 lg:bottom-16 flex flex-col overflow-hidden bg-white/95 text-slate-900 rounded-xl border border-slate-300 shadow-lg ${className}`.trim()}
      {...props}
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 shrink-0">
        <div className="min-w-0">
          {title ? (
            <h2 id={titleId} className="text-sm font-bold text-slate-900 truncate">
              {title}
            </h2>
          ) : null}
          {subtitle ? (
            <p className="mt-0.5 text-xs text-slate-700 truncate">{subtitle}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {headerActions}
          <button
            type="button"
            aria-label={closeLabel}
            onClick={() => onClose?.()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-900 cursor-pointer transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0F4C81] focus-visible:ring-offset-2"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className={`flex-1 overflow-y-auto p-3 sm:p-4 ${bodyClassName}`.trim()}>
        {children}
      </div>
    </aside>
  );
}

export default Drawer;
