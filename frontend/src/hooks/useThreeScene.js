import { useEffect, useState } from "react";
import * as THREE from "three";
import { prefersReducedMotion } from "../lib/gsapSetup";

/**
 * Shared Three.js WebGL lifecycle hook:
 * - Graceful jsdom / WebGL-unavailable fallback (renders fallback card cleanly)
 * - Caps DPR <= 2, resizes cleanly with ResizeObserver
 * - Pauses requestAnimationFrame when off-screen (IntersectionObserver) or reduced motion
 * - Disposes geometries, materials, and WebGLRenderer cleanly on unmount
 */
export function useThreeScene(containerRef, buildScene, deps = []) {
  const [webglReady, setWebglReady] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === "undefined") {
      setWebglReady(false);
      return undefined;
    }

    const width = Math.max(container.clientWidth || 320, 200);
    const height = Math.max(container.clientHeight || 200, 140);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      setWebglReady(false);
      return undefined;
    }

    setWebglReady(true);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    const clock = new THREE.Clock();

    const controls = buildScene({ scene, camera, renderer, width, height, THREE }) || {};
    const reduced = prefersReducedMotion();

    let isVisible = true;
    let rafId = 0;

    const renderFrame = () => {
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      controls.onFrame?.({ delta, elapsed, reduced });
      renderer.render(scene, camera);
    };

    const tick = () => {
      rafId = 0;
      if (!isVisible) return;
      renderFrame();
      if (!reduced) {
        rafId = requestAnimationFrame(tick);
      }
    };

    // Always render initial static frame (essential for reduced-motion users)
    renderFrame();
    if (!reduced) {
      rafId = requestAnimationFrame(tick);
    }

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            ([entry]) => {
              isVisible = Boolean(entry?.isIntersecting);
              if (isVisible && !reduced && !rafId) {
                clock.getDelta();
                rafId = requestAnimationFrame(tick);
              } else if (!isVisible && rafId) {
                cancelAnimationFrame(rafId);
                rafId = 0;
              }
            },
            { threshold: 0.05 }
          )
        : null;
    io?.observe(container);

    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            const w = Math.max(container.clientWidth || 320, 200);
            const h = Math.max(container.clientHeight || 200, 140);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h, false);
            if (reduced || !rafId) renderFrame();
          })
        : null;
    ro?.observe(container);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      io?.disconnect();
      ro?.disconnect();
      controls.onCleanup?.();
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return webglReady;
}
