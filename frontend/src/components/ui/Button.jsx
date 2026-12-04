import { forwardRef } from "react";

const BASE_CLASSES =
  "inline-flex items-center justify-center gap-2 font-semibold transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0F4C81] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

const VARIANT_CLASSES = {
  primary:
    "bg-[#0F4C81] text-white border border-[#0F4C81] enabled:hover:bg-[#0A365C] enabled:hover:border-[#0A365C] enabled:active:bg-[#082B49]",
  secondary:
    "bg-white text-[#0F172A] border border-[#CBD5E1] enabled:hover:bg-slate-50 enabled:hover:border-[#64748B] enabled:active:bg-slate-100",
  ghost:
    "bg-transparent text-[#0F172A] border border-transparent enabled:hover:bg-slate-100 enabled:active:bg-slate-200",
  danger:
    "bg-[#B91C1C] text-white border border-[#B91C1C] enabled:hover:bg-[#991B1B] enabled:hover:border-[#991B1B] enabled:active:bg-[#7F1D1D]",
};

const SIZE_CLASSES = {
  sm: "min-h-8 px-3 py-1.5 text-xs rounded-md",
  md: "min-h-10 px-4 py-2 text-sm rounded-md",
  icon: "h-9 w-9 p-0 rounded-md",
};

export const Button = forwardRef(function Button(
  {
    variant = "primary",
    size = "md",
    type = "button",
    disabled = false,
    className = "",
    children,
    ...props
  },
  ref
) {
  const variantClass = VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.primary;
  const sizeClass = SIZE_CLASSES[size] ?? SIZE_CLASSES.md;

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      className={`${BASE_CLASSES} ${variantClass} ${sizeClass} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
});

export default Button;
