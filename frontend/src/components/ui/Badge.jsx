const BASE_CLASSES =
  "items-center gap-1.5 border-[1.5px] border-[#09090B] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide leading-tight tabular-nums whitespace-nowrap";

const VARIANT_CLASSES = {
  dry: "bg-[#F1EFE6] text-[#09090B]",
  L0: "bg-[#F1EFE6] text-[#09090B]",
  low: "bg-[#DCFCE7] text-[#166534]",
  L1: "bg-[#DCFCE7] text-[#166534]",
  moderate: "bg-[#FEF3C7] text-[#92400E]",
  L2: "bg-[#FEF3C7] text-[#92400E]",
  severe: "bg-[#9F1239] text-[#FFFFFF]",
  L3: "bg-[#9F1239] text-[#FFFFFF]",
  onnx: "bg-[#FACC15] text-[#09090B]",
  fallback: "bg-[#FEF3C7] text-[#92400E]",
  neutral: "bg-[#FAF8F2] text-[#09090B]",
};

const SHAPE_CLASSES = {
  md: "rounded-[3px]",
  full: "rounded-[3px]",
};

export function Badge({
  variant = "neutral",
  shape = "md",
  className = "",
  children,
  ...props
}) {
  const variantClass = VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.neutral;
  const hasExplicitDisplay = /\b(hidden|block|inline-block|flex|inline-flex|grid)\b/.test(className);
  const displayClass = hasExplicitDisplay ? "" : "inline-flex";
  const hasExplicitRadius = /\brounded(-|$)/.test(className);
  const shapeClass = hasExplicitRadius ? "" : (SHAPE_CLASSES[shape] ?? SHAPE_CLASSES.md);

  return (
    <span
      className={`${displayClass} ${BASE_CLASSES} ${variantClass} ${shapeClass} ${className}`.trim()}
      {...props}
    >
      {children}
    </span>
  );
}

export default Badge;
