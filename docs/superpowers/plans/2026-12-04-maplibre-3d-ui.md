# MapLibre 3D Map & Full-Bleed Civic Dashboard UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` (or `/swarm`), AND follow `.agents/skills/maplibre-ui-qa/SKILL.md` to implement this plan in isolated passes. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the Bengaluru Waterlogging GIS dashboard from flat 2D Leaflet + custom CSS to a full-bleed MapLibre GL JS 3D Bengaluru map (`Liberty 3D`, `Bright Street`, `Esri Satellite Hybrid`, `overview` + 10 localities, 2D/3D tilt, `tabular-nums` live telemetry pill) wrapped in a Tailwind CSS v4 civic HUD with owned shadcn-style UI primitives (`Button.jsx`, `Badge.jsx`, `Dialog.jsx`, `Drawer.jsx`) and collapsible Advisory & BBMP drawers.

**Architecture:** Install `maplibre-gl`, `tailwindcss`, and `@tailwindcss/vite` in `frontend/`, remove `leaflet`, and execute **Playbook Technique #3 (Isolate UI passes from logic)**:
- **Pass 1 (Task 2 — Logic & MapLibre Engine):** Rewrite `FloodMap.jsx` around MapLibre GL JS (`style.load` re-attaching `bengaluru-3d-buildings` and GeoJSON layers for `road_segments`, `incidents`, and `pickedCoords`) and wire camera/drawer/advisory state hooks in `App.jsx` without Tailwind layout churn.
- **Pass 2 (Task 3 — UI-Only Visual Polish & Owned Primitives):** Create owned accessible primitives in `frontend/src/components/ui/` (`Button.jsx`, `Badge.jsx`, `Dialog.jsx`, `Drawer.jsx`) and apply `DESIGN.md` Tailwind v4 styling across `App.jsx`, `FloodMap.jsx`, `CommuterAdvisory.jsx`, `MunicipalPanel.jsx`, `ReportModal.jsx`, and `GradCamModal.jsx` with zero changes to `fetch*` or `style.load` logic, followed by a `web-design-guidelines` / `antislop` audit.
- **Pass 3 (Task 4 — Dual-Viewport Browser QA):** Verify the running app in a real browser at both `1440×900` (desktop) and `390×844` (mobile) per `.agents/skills/maplibre-ui-qa/SKILL.md` and `AGENTS.md`.

**Tech Stack:** React 18 (`.jsx`, ESM), Vite 6, MapLibre GL JS (`maplibre-gl`), Tailwind CSS v4 (`@tailwindcss/vite`), Lucide React (`lucide-react`), Vitest, Testing Library (`jsdom`).

**References & Contracts:**
- **Design Spec:** [docs/superpowers/specs/2026-12-04-maplibre-3d-ui-design.md](../specs/2026-12-04-maplibre-3d-ui-design.md)
- **Visual Contract:** [DESIGN.md](../../../DESIGN.md)
- **Repo Rules & Playbook Guardrails:** [AGENTS.md](../../../AGENTS.md)
- **QA Workflow Skill:** [.agents/skills/maplibre-ui-qa/SKILL.md](../../../.agents/skills/maplibre-ui-qa/SKILL.md)

## Global Constraints
- **Follow `DESIGN.md` 1:1:** Lock hex tokens (`#F8FAFC` canvas, `#FFFFFF` / `bg-white/95` solid drawer/modal surface, `#F1F5F9` subtle surface, `#020617` / `bg-slate-950/92` dark Satellite HUD chrome only, `#0F172A` / `#334155` ink, `#CBD5E1` / `#64748B` borders, `#0F4C81` civic cobalt accent, `#D8DEE9` 3D extrusions), semantic flood risk tokens (`L0` `#334155`/`#F1F5F9`, `L1` `#15803D`/`#F0FDF4`, `L2` `#B45309`/`#FFFBEB`, `L3` `#B91C1C`/`#FEF2F2`), `tabular-nums` on all coordinates/scores/distances/counts/tables, deliberate radii (`4px`–`6px` controls/badges, `8px`–`12px` HUD bars/drawers/modals, `9999px` basemap pills), `backdrop-blur-md` dose cap (lightweight basemap pills only; never `backdrop-blur-xl` across data panels), and z-index stack (`z-0` map, `z-20` HUD/drawers, `z-50` modals/scrims, `z-[2000]` skip link).
- **Follow `AGENTS.md`:** Truthful React 18 `.jsx` + Tailwind v4 (`@import "tailwindcss";`) + `lucide-react` (`16px–20px` SVGs, zero emoji as UI icons) + owned primitives in `frontend/src/components/ui/` (zero Radix/shadcn CLI package bloat unless explicitly added). Consult `shadcn-ui` skill / `context7` (or `mcp.json` tools when connected) before designing primitives or MapLibre/Tailwind v4 APIs.
- **Follow `.agents/skills/maplibre-ui-qa/SKILL.md`:** Strictly isolate Pass 1 (MapLibre 3D engine + `style.load` + hooks) from Pass 2 (Tailwind visual polish + owned primitives), then enforce Pass 3 dual-viewport QA (`1440×900` AND `390×844`).
- **Preserve Backend & Component Contracts:** Preserve all API calls (`fetchHealthStatus`, `fetchMapGeojson`, `fetchNearbyAdvisory`, `fetchMunicipalHotspots`, `refreshLiveWeatherRisk`, `submitIncident`) and existing backend tests (`.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v`).
- **Accessibility & Contrast:** Maintain WCAG AA (`>= 4.5:1` text contrast in light presets and Satellite dark HUD, while drawers and modals remain solid light `#FFFFFF` / `#0F172A` in all presets), `:focus-visible` `3px solid #0F4C81`, `cursor: pointer`, `Escape` dismissal for modals/drawers, non-color-only status labels (`L0`–`L3` + text), keyboard-accessible incident chips mirroring WebGL markers, `prefers-reduced-motion` support, and `0` horizontal overflow at `390×844`.

## Resolved Camera, Drawer & Advisory Defaults (1:1 with Design Spec & `DESIGN.md`)
- **Initial Camera (`overview`):** Starts on `overview` (`All Bengaluru · Citywide`, `12.9716, 77.5946`, `zoom: 12.6`, `pitch: 38` degrees) so all waterlogging corridors and incidents are visible immediately on load.
- **10 Instant 3D Localities (`zoom 15.6–16.2`, `pitch: 45` in 3D mode):** `vidhana` (`16.2`), `cubbon` (`15.8`), `indiranagar` (`16.0`), `koramangala` (`16.0`), `jayanagar` (`15.8`), `malleshwaram` (`15.8`), `hsr` (`15.8`), `whitefield` (`15.6`), `hebbal` (`15.6`), `ecity` (`15.6`). Recenter resets camera to the currently active locality (`overview` or selected neighborhood).
- **Responsive Drawer Initial State:** Left-docked `w-[420px]` drawer starts **open** on desktop (`>= 1024px`); bottom-docked `max-h-[65vh]` sheet starts **closed** on mobile (`< 1024px`) and toggles via the `"Advisory & BBMP"` pill with severe-alert count badge. Both tabs (`Advisory & Incidents` and `BBMP Dispatch`) remain mounted in the DOM via `hidden` / `aria-hidden` when inactive.
- **Locality → 500m Advisory Coupling:** Selecting any locality in the header dropdown both flies MapLibre to that locality and updates the 500m `CommuterAdvisory` query (`handleRefreshAdvisoryLocation`) to that locality's center; clicking `"Use My GPS"` in `CommuterAdvisory` restores live device GPS anytime.
- **Click Priority & Segment Framing:**
  - Clicking a WebGL incident marker (`waterlogging-incidents-layer`) opens `GradCamModal` and never mutates `pickedCoords`.
  - `map.on('click')` updates `pickedCoords` / `report-pin-layer` only when `pickLocationMode === true` (and `pickedCoords` stays visible while `isReportOpen` is true).
  - Selecting a segment (`selectedSegmentId`) calls `map.fitBounds(...)` with drawer-aware padding (`left: isDesktop && drawerOpen ? 460 : 40`, `top: 140`, `bottom: 80`, `right: 80`, `maxZoom: 15.8`).

## Review Focus
1. **Layers wiped on style preset switch:** Calling `map.setStyle()` for `Liberty 3D` ↔ `Bright Street` ↔ `Satellite` clears custom GeoJSON sources/layers; `FloodMap.jsx` must re-add `bengaluru-3d-buildings` (when `!PRESETS[preset].isRaster`) and call `syncWaterloggingSourcesAndLayers()` to re-create `waterlogging-segments-src`, `waterlogging-incidents-src`, and `report-pin-src` on every `style.load` event.
2. **Incident marker click vs. map-pick click collision:** Clicking an incident marker when `pickLocationMode` is false must open `GradCamModal` without modifying `pickedCoords`; when `pickLocationMode` is true, clicking the map emits `{ lat, lon }` and re-opens `ReportModal`.
3. **WebGL unavailability in `jsdom` Vitest:** `FloodMap.jsx` must guard `new maplibregl.Map(...)` with `try/catch` so Vitest (`jsdom`) renders controls, locality dropdown, style pills, coordinate pill, and keyboard incident chips cleanly without WebGL.
4. **Dark Satellite mode contrast:** When `Satellite` (`dark: true`) is active, floating map HUD chrome uses `bg-slate-950/92 text-slate-100` (`>= 4.5:1`), while `CommuterAdvisory`, `MunicipalPanel`, `ReportModal`, and `GradCamModal` stay crisp light (`bg-white text-slate-900`) in all modes.
5. **Dual-viewport `1440×900` & `390×844` responsiveness:** Zero horizontal overflow (`scrollWidth <= innerWidth`), desktop drawer `w-[420px]` open by default, mobile sheet `max-h-[65vh]` closed by default, and `tabular-nums` on all live telemetry readouts.

---

### Task 1: Install `maplibre-gl` + Tailwind CSS v4 & Configure Build/Test Setup

**Files:**
- Modify: `frontend/package.json` (remove `leaflet`; add `maplibre-gl`, `tailwindcss`, `@tailwindcss/vite`)
- Modify: `frontend/vite.config.js` (register `tailwindcss()` plugin alongside `react()`, preserving `/api`, `/uploads`, `/gradcam` proxy and Vitest config)
- Modify: `frontend/src/index.css` (add `@import "tailwindcss";`, `DESIGN.md` font stacks, `:focus-visible` `3px solid #0F4C81`, `cursor: pointer`, `@media (prefers-reduced-motion: reduce)`, and MapLibre container/attribution overrides)
- Modify: `frontend/src/tests/setup.js` (add `ResizeObserver` / `matchMedia` `jsdom` stubs supporting responsive `>= 1024px` vs `< 1024px` checks)

- [ ] **Step 1: Install dependencies (`BypassSandbox: true` for npm registry)**
  Run in `frontend/`: `npm uninstall leaflet; npm install maplibre-gl; npm install -D tailwindcss @tailwindcss/vite`
- [ ] **Step 2: Configure `vite.config.js`, `src/index.css`, and `src/tests/setup.js`**
  Register `tailwindcss()` in `frontend/vite.config.js`, add `@import "tailwindcss";` plus `DESIGN.md` base tokens/focus/motion rules in `frontend/src/index.css`, and stub `ResizeObserver` / `window.matchMedia` in `frontend/src/tests/setup.js`.
- [ ] **Step 3: Verify Tailwind v4 builds cleanly**
  Run: `cd frontend; npm run build` -> Expected: exits `0`.

---

### Task 2 (Pass 1 — Logic & MapLibre 3D Engine Only): Rewrite `FloodMap.jsx` & Hook/Camera/Drawer Logic in `App.jsx`

> **Isolation Rule (`maplibre-ui-qa` Pass 1 / Playbook Technique #3):** This task touches **only** MapLibre GL JS engine lifecycle, `style.load` GeoJSON persistence, camera/advisory/drawer state hooks, and unit tests. Do **not** build `frontend/src/components/ui/` or perform Tailwind HUD/drawer/modal styling polish in this task.

**Files:**
- Modify: `frontend/src/components/FloodMap.jsx`
- Modify: `frontend/src/App.jsx` (logic/hooks only: `preset`, `locality`, responsive `drawerOpen`, `activeTab`, locality → 500m advisory coupling, `Escape` key handler)
- Modify: `frontend/src/tests/Dashboard.test.jsx` (replace `vi.mock("leaflet", ...)` with `vi.mock("maplibre-gl", ...)` + add MapLibre 3D, `style.load`, camera/advisory coupling, and drawer logic tests)

**Interfaces:**
- `FloodMap({ incidents, roadSegments, onSelectIncident, selectedSegmentId, onSelectSegment, pickLocationMode, pickedCoords, onPickCoords, loading, preset, onPresetChange, locality, onLocalityChange, drawerOpen, isReportOpen })`
- `LOCALITIES`: `overview` (`All Bengaluru · Citywide`, `lng: 77.5946, lat: 12.9716, zoom: 12.6`) + all 10 localities (`vidhana` `16.2`, `cubbon` `15.8`, `indiranagar` `16.0`, `koramangala` `16.0`, `jayanagar` `15.8`, `malleshwaram` `15.8`, `hsr` `15.8`, `whitefield` `15.6`, `hebbal` `15.6`, `ecity` `15.6`).

- [ ] **Step 1: Write failing tests in `Dashboard.test.jsx`**
  - `test_maplibre_initial_overview_preset_switch_and_locality_flyto`: asserts initial `maplibregl.Map` call uses `overview` (`[77.5946, 12.9716]`, `zoom: 12.6`, `pitch: 38`); clicking `Satellite` calls `map.setStyle(SATELLITE_STYLE)`; selecting `koramangala` calls `map.flyTo({ center: [77.6229, 12.9259], zoom: 16.0, pitch: 45 })` AND triggers `/api/advisory/nearby?lat=12.9259&lon=77.6229`; clicking `3D` toggles to `2D` (`map.easeTo({ pitch: 0 })`); clicking Recenter resets to active locality.
  - `test_maplibre_reattaches_waterlogging_layers_on_style_load`: fires the registered `style.load` listener and asserts `bengaluru-3d-buildings` (for vector presets) plus `waterlogging-segments-src`, `waterlogging-incidents-src`, and `report-pin-src` are added/synced.
  - `test_maplibre_click_priority_and_drawer_aware_fitbounds`: verifies incident click calls `onSelectIncident` without mutating `pickedCoords`, `map.on('click')` emits `onPickCoords` only when `pickLocationMode === true`, segment selection calls `map.fitBounds` with drawer-aware left padding (`460` when desktop drawer open, `40` when closed), and `Escape` / responsive drawer state toggles work while keeping both tab panels mounted (`hidden` / `aria-hidden`).
- [ ] **Step 2: Run Vitest to verify failure** (`cd frontend; npm test -- --run` -> FAIL).
- [ ] **Step 3: Implement MapLibre 3D engine in `FloodMap.jsx` & camera/drawer/advisory hooks in `App.jsx`**
  - Implement `LOCALITIES`, `SATELLITE_STYLE`, and `PRESETS` (`liberty`, `bright`, `satellite`) in `FloodMap.jsx` wrapped in `try/catch` for `jsdom` safety.
  - On every `style.load`: add `bengaluru-3d-buildings` (`fill-extrusion`, `#D8DEE9`, `minzoom: 14.5`, opacity `0.85`, below first `symbol` layer) when `!PRESETS[presetRef.current].isRaster`, and call `syncWaterloggingSourcesAndLayers()` for `roadSegments`, `incidents`, and `pickedCoords` (visible when `pickLocationMode || isReportOpen`).
  - Wire click handlers (`waterlogging-incidents-layer` -> `onSelectIncident`, `waterlogging-segments-layer` -> `onSelectSegment`, map `click` -> `onPickCoords` only when `pickLocationMode` is true), drawer-aware `fitBounds`, `2D`/`3D` pitch toggle, Recenter, `+`/`-` zoom, live `lat`/`lng`/`zoom` state, and keyboard-accessible incident chips.
  - In `App.jsx`: wire `locality` (`"overview"` default), `preset` (`"liberty"` default), `drawerOpen` (`window.innerWidth >= 1024` default), `activeTab` (`"advisory"` / `"bbmp"`, both mounted), `handleLocalityChange` coupling to `handleRefreshAdvisoryLocation({ lat, lon })`, and `Escape` drawer/modal dismissal without altering existing `fetch*` API payloads.
- [ ] **Step 4: Run Vitest to verify all existing + new logic tests pass** (`cd frontend; npm test -- --run`).

---

### Task 3 (Pass 2 — UI-Only Visual Polish & Owned Primitives): Tailwind Civic HUD, Drawers & Modals

> **Isolation Rule (`maplibre-ui-qa` Pass 2 / Playbook Technique #3):** This task is **strictly visual/UI composition**. Do **not** refactor `fetch*` API clients, state hooks, or `map.on('style.load')` listeners established in Task 2.

**Files:**
- Create: `frontend/src/components/ui/Button.jsx`
- Create: `frontend/src/components/ui/Badge.jsx`
- Create: `frontend/src/components/ui/Dialog.jsx`
- Create: `frontend/src/components/ui/Drawer.jsx`
- Modify: `frontend/src/App.jsx` (apply full-bleed `h-screen w-screen overflow-hidden` shell, floating header, `Drawer` + `Button` + `Badge` primitives; remove `App.css` import)
- Delete: `frontend/src/App.css` (replaced by Tailwind v4 utilities + `index.css`)
- Modify: `frontend/src/components/FloodMap.jsx` (Tailwind classes for floating style pills with `backdrop-blur-md` dose cap, Satellite `bg-slate-950/92` dark HUD vs light `bg-white/95`, `tabular-nums` coordinate pill, zoom/tilt controls, legend, and incident chips)
- Modify: `frontend/src/components/CommuterAdvisory.jsx` (Tailwind refactor using `Badge`/`Button`, `tabular-nums` distances/counts, crisp light `#FFFFFF` surface, `lucide-react` icons only)
- Modify: `frontend/src/components/MunicipalPanel.jsx` (Tailwind refactor using `Badge`/`Button`, `tabular-nums` AHP/TWI/Slope/incident columns, crisp light `#FFFFFF` surface)
- Modify: `frontend/src/components/ReportModal.jsx` (Tailwind refactor using `Dialog`/`Button`, `z-50`, solid `bg-white`, `Escape` + focus management)
- Modify: `frontend/src/components/GradCamModal.jsx` (Tailwind refactor using `Dialog`/`Badge`/`Button`, `z-50`, solid `bg-white`, `tabular-nums` scores/distance)
- Modify: `frontend/src/tests/Dashboard.test.jsx` (assert `tabular-nums`, accessible `Dialog`/`Drawer` ARIA attributes, and non-color-only severity/risk badges if needed)

- [ ] **Step 1: Build owned shadcn-style UI primitives in `frontend/src/components/ui/`**
  Consult `shadcn-ui` skill for accessible pattern alignment, then create lightweight Tailwind v4 primitives with zero external Radix/CLI packages:
  - `Button.jsx`: `variant` (`primary` `#0F4C81` hover `#0A365C`, `secondary`, `ghost`, `danger`), `size` (`sm`, `md`), `cursor-pointer`, `:focus-visible` `3px` cobalt ring.
  - `Badge.jsx`: `variant` (`dry`/`L0`, `low`/`L1`, `moderate`/`L2`, `severe`/`L3`, `onnx`, `fallback`, `neutral`) matching `DESIGN.md` WCAG AA foreground/tint hexes and non-color-only labels.
  - `Dialog.jsx`: `role="dialog"`, `aria-modal="true"`, `z-50` scrim, solid `bg-white` (`rounded-xl`), `Escape` key handler, initial focus + restore focus.
  - `Drawer.jsx`: `z-20` responsive container (`lg:w-[420px]` left-docked on desktop, `max-h-[65vh]` bottom-docked sheet on mobile `< 1024px`), solid `bg-white/95` (`#FFFFFF`), `Escape` dismissal, persistent mounted tab slot support (`hidden` / `aria-hidden`).
- [ ] **Step 2: Apply Tailwind v4 civic HUD & panel styling across `App.jsx` and all 5 feature components**
  - Remove `import "./App.css";` from `App.jsx` and delete `frontend/src/App.css`.
  - Enforce `DESIGN.md` surface rules: adaptive light (`bg-white/95 text-slate-900`) vs Satellite dark (`bg-slate-950/92 text-slate-100`) on floating map HUD controls only; solid light (`bg-white text-slate-900`) on `Drawer`, `CommuterAdvisory`, `MunicipalPanel`, `ReportModal`, and `GradCamModal` across all basemaps.
  - Apply `backdrop-blur-md` **only** to the lightweight basemap switcher pills; zero `backdrop-blur-xl` or decorative gradients anywhere.
  - Apply `tabular-nums` to coordinates/zoom readout, AHP risk scores, TWI/Slope metrics, 500m distances, and incident counts; replace any missing icon semantics with `lucide-react` SVGs (`aria-hidden="true"`).
- [ ] **Step 3: Run `web-design-guidelines` / `antislop` audit + verify tests and production build**
  Audit modified files against `DESIGN.md`, `AGENTS.md`, `web-design-guidelines`, and `antislop-ui` R-10 (contrast `>= 4.5:1`, no emojis, no horizontal overflow classes, radii, z-index).
  Run: `cd frontend; npm test -- --run; npm run build` -> Expected: all Vitest tests pass and `vite build` exits `0`.

---

### Task 4 (Pass 3 — Dual-Viewport Browser QA Gate & Clean Commit): Live E2E Verification (`1440×900` & `390×844`)

> **Enforces Playbook Technique #5 & `.agents/skills/maplibre-ui-qa/SKILL.md` Pass 3:** Do NOT report frontend work complete on `jsdom` tests alone.

- [ ] **Step 1: Start Vite dev server against FastAPI `:8000` (`cbam_onnx`) and verify via `browser` subagent at BOTH `1440×900` (desktop) AND `390×844` (mobile)**
  - **Console & Layout Health (both viewports):** Assert `0` console errors, `0` uncaught page errors, and `0` horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
  - **Resolved Defaults (both viewports):**
    - `1440×900`: Drawer (`w-[420px]`) starts **open**; initial camera is `overview` (`12.9716, 77.5946`, `zoom 12.6`, `pitch 38°`); `tabular-nums` applied to coordinate pill, scores, distances, and dispatch table.
    - `390×844`: Bottom sheet (`max-h-[65vh]`) starts **closed** with `"Advisory & BBMP"` toggle pill + severe badge; opening and pressing `Escape` dismisses cleanly.
  - **MapLibre Style & Camera Integrity:**
    - Cycle `Liberty 3D` → `Bright Street` → `Satellite` → `Liberty 3D` and confirm road risk lines and incident markers stay visible after every `style.load`, and dark Satellite HUD retains WCAG AA `>= 4.5:1` contrast while drawers/modals stay crisp light.
    - Select a locality (e.g., `Koramangala` / `Vidhana Soudha`): verify smooth `flyTo` (`zoom 15.6–16.2`, `pitch 45°` in 3D), coordinate pill updates, and 500m `CommuterAdvisory` re-queries that locality's center; test `"Use My GPS"`, `2D`/`3D` pitch toggle, Recenter, and segment click `fitBounds` drawer padding.
  - **End-to-End Civic Workflows & Keyboard Navigation:**
    - Keyboard `Tab` through controls and incident chips; open `GradCamModal` and dismiss with `Escape`.
    - Open `ReportModal`, test map-pick mode (`pickedCoords` pin persists while modal open), upload `sample_indoor.jpg` (`422`) and `sample_flood.jpg` (`201` `cbam_onnx`), inspect `GradCamModal`, switch to `BBMP Dispatch` tab and run `"Refresh Live Weather Risk"`.
- [ ] **Step 2: Final Verification & Commit on `feat/v1-implementation`**
  Run full backend and frontend suites after final edit:
  - `.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v`
  - `cd frontend; npm test -- --run; npm run build`
  Once all checks pass, commit cleanly on `feat/v1-implementation`.
