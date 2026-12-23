import { useEffect, useRef } from "react";

const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10);

const bump = (t, center, half) => {
  const distance = Math.abs(t - center);
  return distance >= half ? 0 : smootherstep(1 - distance / half);
};

const PROFILES = {
  streak: (t, softness) => bump(t, 0.5, 0.06 + 0.16 * softness) + 0.32 * bump(t, 0.5, 0.5),
  twin: (t, softness) =>
    bump(t, 0.36, 0.08 + 0.18 * softness) +
    0.85 * bump(t, 0.7, 0.03 + 0.06 * softness) +
    0.26 * bump(t, 0.5, 0.5),
  sheen: (t, softness) => 0.55 * bump(t, 0.5, 0.25 + 0.25 * softness) + 0.3 * bump(t, 0.5, 0.5),
};

const gradient = (color, opacity, variant, softness) => {
  const profile = PROFILES[variant] ?? PROFILES.streak;
  const stops = Array.from({ length: 33 }, (_, index) => {
    const t = index / 32;
    const alpha = Math.round(Math.min(1, profile(t, softness) * opacity) * 1000) / 10;
    return `color-mix(in srgb, ${color} ${alpha}%, transparent) ${(t * 100).toFixed(1)}%`;
  });
  return `linear-gradient(90deg, ${stops.join(", ")})`;
};

const ease = (t) => (1 - Math.cos(Math.PI * t)) / 2;

export default function GlareHover({
  children,
  glareColor = "#ffffff",
  glareOpacity = 0.48,
  glareAngle = -45,
  glareSize = 32,
  softness = 0.55,
  variant = "streak",
  blendMode = "screen",
  mode = "hover",
  transitionDuration = 480,
  className = "",
  style = {},
}) {
  const rootRef = useRef(null);
  const glareRef = useRef(null);
  const bandRef = useRef(null);
  const engineRef = useRef(null);
  const settingsRef = useRef({ glareAngle, glareSize, transitionDuration });
  settingsRef.current = { glareAngle, glareSize, transitionDuration };

  useEffect(() => {
    const root = rootRef.current;
    const glare = glareRef.current;
    if (!root || !glare) return undefined;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const geometry = { band: 0, reach: 0, ux: 0, uy: -1, angle: 0 };
    const state = { pos: -1e4, sweep: null };
    let raf = 0;

    const write = () => {
      const band = bandRef.current;
      if (!band) return;
      band.style.transform = `translate(-50%, -50%) rotate(${geometry.angle - 90}deg) translateX(${state.pos.toFixed(2)}px)`;
    };

    const measure = () => {
      const { glareAngle: angle, glareSize: size } = settingsRef.current;
      const width = root.clientWidth;
      const height = root.clientHeight;
      const radians = (angle * Math.PI) / 180;
      const ux = Math.sin(radians);
      const uy = -Math.cos(radians);
      const diagonal = Math.hypot(width, height);
      const band = Math.max(8, (diagonal * size) / 100);
      const reach = (Math.abs(width * ux) + Math.abs(height * uy)) / 2 + band / 2 + 2;
      Object.assign(geometry, { band, reach, ux, uy, angle });
      if (bandRef.current) {
        bandRef.current.style.width = `${band}px`;
        bandRef.current.style.height = `${diagonal + band}px`;
      }
      if (!state.sweep) state.pos = state.pos > 0 ? reach : -reach;
      write();
    };

    const frame = (now) => {
      let moving = false;
      if (state.sweep) {
        const { from, to, start, duration } = state.sweep;
        const t = Math.min(1, (now - start) / duration);
        state.pos = from + (to - from) * ease(t);
        if (t < 1) moving = true;
        else state.sweep = null;
      }
      write();
      raf = moving ? requestAnimationFrame(frame) : 0;
    };

    const sweep = (sign) => {
      if (reduced || !geometry.reach) return;
      const end = sign * geometry.reach;
      const from = state.sweep || Math.abs(state.pos) < geometry.reach ? state.pos : -end;
      if (from === end) return;
      const share = Math.abs(end - from) / (2 * geometry.reach);
      state.sweep = {
        from,
        to: end,
        start: performance.now(),
        duration: Math.max(120, settingsRef.current.transitionDuration * share),
      };
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const along = (event) => {
      const rect = root.getBoundingClientRect();
      const dx = event.clientX - (rect.left + rect.width / 2);
      const dy = event.clientY - (rect.top + rect.height / 2);
      return dx * geometry.ux + dy * geometry.uy;
    };

    const onEnter = (event) => {
      if (mode === "hover") {
        glare.style.opacity = "1";
        sweep(along(event) > 0 ? -1 : 1);
      }
    };
    const onLeave = (event) => {
      if (mode === "hover") sweep(along(event) > 0 ? 1 : -1);
    };

    root.addEventListener("pointerenter", onEnter);
    root.addEventListener("pointerleave", onLeave);
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    resizeObserver?.observe(root);
    measure();
    engineRef.current = { measure };

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      root.removeEventListener("pointerenter", onEnter);
      root.removeEventListener("pointerleave", onLeave);
      engineRef.current = null;
    };
  }, [mode]);

  useEffect(() => {
    engineRef.current?.measure();
  }, [glareAngle, glareSize]);

  const glareBg = gradient(glareColor, glareOpacity, variant, softness);

  return (
    <div
      ref={rootRef}
      className={`relative inline-flex overflow-hidden ${className}`.trim()}
      style={style}
    >
      {children}
      <span
        ref={glareRef}
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[inherit] opacity-0 transition-opacity duration-200"
        style={{ mixBlendMode: blendMode }}
        aria-hidden="true"
      >
        <span
          ref={bandRef}
          className="absolute left-1/2 top-1/2 will-change-transform"
          style={{ background: glareBg }}
        />
      </span>
    </div>
  );
}
