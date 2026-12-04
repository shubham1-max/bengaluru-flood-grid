---
name: maplibre-ui-qa
description: Use when modifying MapLibre 3D layers or style presets, styling Tailwind civic HUD panels, drawers, or modals, or running dual-viewport frontend QA in this repository.
---

# MapLibre UI & Dual-Viewport QA

## Overview

Closed-loop workflow for Bengaluru Waterlogging GIS (`React 18`, `Tailwind CSS v4`, `MapLibre GL JS`, `lucide-react`).

**Violating the letter of the rules is violating the spirit of the rules.** Isolate map/hook logic from visual styling, preserve WebGL persistence and accessibility contracts, and verify desktop and mobile viewports before finishing.

## When to Use

- Editing `FloodMap.jsx` (`setStyle`, `style.load`, 3D buildings, GeoJSON layers, fly-to, coordinate pill)
- Styling `App.jsx`, `CommuterAdvisory.jsx`, `MunicipalPanel.jsx`, `ReportModal.jsx`, `GradCamModal.jsx`, or `frontend/src/components/ui/`
- Running responsive, contrast, keyboard, or console QA (not pure `backend/` Python edits)

## Closed-Loop Workflow

### Pass 1: MapLibre Engine & Hook Logic (No CSS Churn)

1. **`style.load` persistence:** `map.setStyle()` (`Liberty 3D` / `Bright` / `Satellite`) clears custom sources/layers. In `map.on('style.load', ...)`, re-add `bengaluru-3d-buildings` (when `!PRESETS[preset].isRaster`) and call `syncWaterloggingSourcesAndLayers()` (`waterlogging-segments-src`, `waterlogging-incidents-src`, `report-pin-src`).
2. **Click & framing contracts:** Incident click opens `GradCamModal` without mutating `pickedCoords`; `map.on('click')` sets `pickedCoords` only when `pickLocationMode === true`; segment `fitBounds` uses drawer-aware padding (`left: isDesktop && drawerOpen ? 460 : 40`, `top: 140`, `bottom: 80`, `right: 80`, `maxZoom: 15.8`).
3. **`jsdom` safety:** Wrap MapLibre/WebGL setup in `try/catch` so Vitest renders controls, locality selector, and chips.

### Pass 2: UI-Only Tailwind Polish (Zero Logic/API Refactors)

- **Boundary:** Never edit `fetch*` calls, state hooks, or `style.load` listeners during a styling pass.
- Follow `DESIGN.md` and `AGENTS.md` using owned primitives in `frontend/src/components/ui/` (`Button.jsx`, `Badge.jsx`, `Dialog.jsx`, `Drawer.jsx`).
- **Preserve:** `tabular-nums` on coordinates/scores/distances/tables; `lucide-react` icons with `aria-hidden="true"` (zero emojis); `:focus-visible` 3px `#0F4C81` outline; `Escape` dismissal; `role="dialog"` + `aria-modal="true"`; keyboard incident chips in `FloodMap`; WCAG AA (`>= 4.5:1`) with `bg-slate-950/92` Satellite HUD and solid `bg-white` / `bg-white/95` drawers/modals (`backdrop-blur-md` on basemap pills only).

### Pass 3: Build + Dual-Viewport Browser Gate

```powershell
cd frontend; npm test -- --run; npm run build
```

Verify live at **`1440×900` (desktop, drawer open) and `390×844` (mobile, drawer closed)**:
- `0` console/page errors; `0` horizontal overflow (`scrollWidth <= innerWidth`)
- `Liberty 3D` / `Bright Street` / `Satellite` switching preserves road lines & incident markers
- Locality fly-to updates 500m `CommuterAdvisory` & `tabular-nums` coordinates; `2D`/`3D` tilt, Tab, and `Escape` work

## Red Flags — STOP and Fix

- Editing `fetch*` hooks or `style.load` inside a Tailwind pass
- Calling `map.setStyle()` without `style.load` GeoJSON re-attachment
- Using emojis instead of `lucide-react`, or dropping `tabular-nums` / keyboard chips
- Stopping after Vitest without `1440×900` + `390×844` browser QA

## Rationalization Table

| Excuse | Reality |
|---|---|
| "Cleanup during CSS polish saves a pass." | Mixing logic breaks `style.load`. Split Pass 1 and Pass 2. |
| "Layers mounted once; `setStyle()` keeps them." | `map.setStyle()` clears sources/layers; `style.load` re-attaches them. |
| "WebGL markers work; chips are redundant." | Canvas markers aren't keyboard-tabbable. Keep chips. |
| "Vitest + build passed; browser QA is overkill." | `jsdom` misses WebGL loss, dark contrast, and `390×844` overflow. |
