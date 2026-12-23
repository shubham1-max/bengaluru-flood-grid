import { forwardRef } from "react";
import { Button as BaseButton } from "@base-ui/react/button";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";
import GlareHover from "../bits/GlareHover";

const solidPress =
  "border-2 border-[#09090B] shadow-[4px_4px_0px_#09090B] enabled:hover:translate-x-[2px] enabled:hover:translate-y-[2px] enabled:hover:shadow-[2px_2px_0px_#09090B] enabled:active:translate-x-[4px] enabled:active:translate-y-[4px] enabled:active:shadow-none";

export const brutalButtonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[4px] font-mono text-xs font-semibold uppercase tracking-wide select-none transition-[transform,box-shadow,background-color,color,border-color] duration-110 ease-[cubic-bezier(0.2,0,0,1)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF8F2] disabled:cursor-not-allowed disabled:opacity-60",
  {
    variants: {
      variant: {
        marigold: `${solidPress} bg-[#FACC15] text-[#09090B] enabled:hover:bg-[#EAB308]`,
        primary: `${solidPress} bg-[#FACC15] text-[#09090B] enabled:hover:bg-[#EAB308]`,
        rosewood: `${solidPress} bg-[#9F1239] text-[#FFFFFF] enabled:hover:bg-[#881337]`,
        danger: `${solidPress} bg-[#9F1239] text-[#FFFFFF] enabled:hover:bg-[#881337]`,
        chalk: `${solidPress} bg-[#FAF8F2] text-[#09090B] enabled:hover:bg-[#F1EFE6]`,
        secondary: `${solidPress} bg-[#FFFFFF] text-[#09090B] enabled:hover:bg-[#F1EFE6]`,
        ink: "border-2 border-[#09090B] bg-[#09090B] text-[#FAF8F2] shadow-[4px_4px_0px_#FACC15] enabled:hover:translate-x-[2px] enabled:hover:translate-y-[2px] enabled:hover:shadow-[2px_2px_0px_#FACC15] enabled:active:translate-x-[4px] enabled:active:translate-y-[4px] enabled:active:shadow-none",
        ghost:
          "border-2 border-transparent bg-transparent text-[#09090B] enabled:hover:border-[#09090B] enabled:hover:bg-[#F1EFE6]",
      },
      size: {
        sm: "min-h-8 px-3 py-1.5 text-[11px]",
        md: "min-h-10 px-4 py-2 text-xs",
        lg: "min-h-[44px] px-5 py-2.5 text-xs",
        icon: "h-10 w-10 p-0",
      },
    },
    defaultVariants: {
      variant: "marigold",
      size: "md",
    },
  }
);

export const BrutalButton = forwardRef(function BrutalButton(
  {
    variant = "marigold",
    size = "md",
    type = "button",
    disabled = false,
    glare = false,
    className = "",
    children,
    ...props
  },
  ref
) {
  const classes = cn(brutalButtonVariants({ variant, size }), className);
  const buttonEl = (
    <BaseButton ref={ref} type={type} disabled={disabled} className={classes} {...props}>
      {children}
    </BaseButton>
  );

  if (glare && !disabled) {
    return (
      <GlareHover glareColor="#ffffff" glareOpacity={0.38} variant="streak" className="rounded-[4px]">
        {buttonEl}
      </GlareHover>
    );
  }

  return buttonEl;
});

export default BrutalButton;
