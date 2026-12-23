import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Flip } from "gsap/Flip";
import { Draggable } from "gsap/Draggable";
import { SplitText } from "gsap/SplitText";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";

let registered = false;

export function ensureGsapRegistered() {
  if (registered) return;
  try {
    gsap.registerPlugin(useGSAP, ScrollTrigger, Flip, Draggable, SplitText, MotionPathPlugin);
  } catch {
    // ponytail: fallback if test mock omits optional GSAP plugins
  }
  registered = true;
}

ensureGsapRegistered();

export function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export { gsap, useGSAP, ScrollTrigger, Flip, Draggable, SplitText, MotionPathPlugin };
