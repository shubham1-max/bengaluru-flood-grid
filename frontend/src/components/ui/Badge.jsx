const BASE_CLASSES =
  "inline-flex items-center gap-1.5 border px-2 py-0.5 text-xs font-bold leading-tight tabular-nums whitespace-nowrap";

const VARIANT_CLASSES = {
  dry: "bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]",
  L0: "bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]",
  low: "bg-[#F0FDF4] text-[#15803D] border-[#86EFAC]",
  L1: "bg-[#F0FDF4] text-[#15803D] border-[#86EFAC]",
  moderate: "bg-[#FFFBEB] text-[#B45309] border-[#FCD34D]",
  L2: "bg-[#FFFBEB] text-[#B45309] border-[#FCD34D]",
  severe: "bg-[#FEF2F2] text-[#B91C1C] border-[#FCA5A5]",
  L3: "bg-[#FEF2F2] text-[#B91C1C] border-[#FCA5A5]",
  onnx: "bg-[#EFF6FF] text-[#0F4C81] border-[#0F4C81]",
  fallback: "bg-[#FFFBEB] text-[#92400E] border-[#B45309]",
  neutral: "bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]",
};

const SHAPE_CLASSES = {
  md: "rounded-md",
  full: "rounded-full",
};

export function Badge({
  variant = "neutral",
  shape = "md",
  className = "",
  children,
  ...props
}) {
  const variantClass = VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.neutral;
  const hasExplicitRadius = /\brounded(-|$)/.test(className);
  const shapeClass = hasExplicitRadius ? "" : (SHAPE_CLASSES[shape] ?? SHAPE_CLASSES.md);

  return (
    <span
      className={`${BASE_CLASSES} ${variantClass} ${shapeClass} ${className}`.trim()}
      {...props}
    >
      {children}
    </span>
  );
}

export default Badge;
