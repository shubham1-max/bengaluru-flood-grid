# Implementation Plan: Layout D + 4-Page Split + Template F ("Swiss Brutalist Poster")

> **For agentic execution:** Execute wave-by-wave using `/swarm` (`workspace: "share"` for parallel component authors editing disjoint files, plus a dedicated verifier on `inherit`). Never commit unverified UI; run `vitest --run`, `vite build`, and dual-viewport browser QA before declaring done.

**Goal:** Refactor the Bengaluru Urban Flood Risk GIS frontend from a cramped single-screen overlay into a responsive **4-route nested Layout D architecture** styled with **Template F (Swiss Brutalist Poster)** (`Syne` + `Public Sans` + `Fira Code`, Chalk `#FAF8F2`, Ink `#09090B`, Safety Marigold `#FACC15`, Rosewood `#9F1239`), keeping all FastAPI/ML/AHP/MapLibre 3D telemetry intact.

**Architecture:**
- Introduce `react-router` (`v7`) with `<BrowserRouter>` wrapping `<AppShell />` (sticky `h-14` brutalist navbar + `<Outlet />`) and four routes: `/` (Live Map Hero + Below-Fold Telemetry), `/advisory` (Commuter 500 m Radar), `/report` (Citizen Upload + Stepper + Grad-CAM), `/dispatch` (BBMP Priority Table + Weather Refresh).
- Hoist all shared telemetry state, `AbortController` fetches, filters (`hours`, `severity`, `preset`, `locality`), map-pick flow (`/?pick=1`), and segment focus (`/?seg=<id>`) into `src/context/FloodAppContext.jsx` so route switches feel instantaneous and never lose map/filter state.
- Replace generic pill buttons with verified **Template F brutalist primitives**: `@tailark/button` Base UI press displacement (`BrutalButton`), React Bits `GlareHover` & `RotatingText` (`motion/react`), and brutalist `BrutalStepper` (`lucide-react`).

**Tech Stack:** React 18, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), `react-router`, `motion`, `gsap`, `@gsap/react`, `three`, `@base-ui/react`, `class-variance-authority`, `maplibre-gl`, `lucide-react`, Vitest + Testing Library + Playwright.

**Spec:** [2026-12-05-layout-d-template-f-ui-design.md](file:///C:/Users/SHUBHAM%20S%20PATIL/OneDrive/Desktop/GIS_Mapping/.worktrees/v1-implementation/docs/superpowers/specs/2026-12-05-layout-d-template-f-ui-design.md)

**Global Constraints:**
- Preserve all backend API endpoints in `src/api/client.js` verbatim; make zero backend Python changes.
- Verify every foreground/background hex pair meets WCAG AA (`>= 4.5:1`), all mobile touch targets clear `min-h-[44px]`, and `prefers-reduced-motion: reduce` disables sweeps/rotations/RAF loops cleanly.
- Wrap all React GSAP code in `useGSAP()` (with `scope` ref) + `gsap.matchMedia()`; animate compositor-only props (`x`, `y`, `scaleX`, `opacity`, `rotation`). Always pause Three.js loops off-screen via `IntersectionObserver` and call `.dispose()` cleanly on unmount.
- Maintain `vite.config.js` `@/` path alias, `clsx` + `tailwind-merge` (`src/lib/utils.js`), `FloodMap` WebGL mocks, and clean Three.js/GSAP graceful degradation in jsdom tests.

**Review Focus:** Zero horizontal overflow at `375px` and `1280px`, working cross-route map picking (`/?pick=1` <-> `/report`) and segment inspection (`/?seg=<id>`), smooth off-screen-paused Three.js 3D terrain & radar dome widgets (`<= 2` WebGL canvases active), compositor-only GSAP 2D choreography, and crisp Template F `2px` borders with `4px 4px 0 #09090B` press physics without obscuring MapLibre 3D hero controls.

---

## Execution Waves (Parallelism Map for `/swarm`)

- **Wave 1 (Foundation — Sequential Base Commit):** Task 1 (Dependencies including `gsap`, `@gsap/react`, `three`, Google Fonts, `@theme` Template F CSS tokens, `@tailark/button` & React Bits fetch) + Task 2 (`FloodAppContext`, GSAP plugin registry helper `src/lib/gsapSetup.js`, `BrutalButton`, `GlareHover`, `RotatingText`, `BrutalStepper`, updated `Badge`, plus shared Three.js canvas safety hook `useVisibleThreeCanvas`).
- **Wave 2 (Parallel Authors — Disjoint File Ownership):**
  - Worker A: Task 3 (`AppShell` sticky `h-14` navbar + `<Outlet />` + `App.jsx` router wiring).
  - Worker B: Task 4 (`MapOverviewPage.jsx` Layout D `78dvh` hero + GSAP `SplitText`/`ScrollTrigger.batch`/`Flip` below-fold KPIs + Three.js `ThreeTerrainWidget.jsx` + `FloodMap.jsx` styling polish).
  - Worker C: Task 5 (`AdvisoryPage.jsx` + GSAP 2D SVG radar rings + Three.js `ThreeRadarDome.jsx` + `CommuterAdvisory.jsx`; `DispatchPage.jsx` + GSAP `scaleX` AHP risk bars & rain dial + `MunicipalPanel.jsx`).
  - Worker D: Task 6 (`ReportPage.jsx` inline form + `BrutalStepper` + GSAP scanline sweep reveal + `ReportModal.jsx` + `GradCamModal.jsx` brutalist styling).
- **Wave 3 (Integration, TDD & Dual-Viewport Browser QA):** Task 7 (`Dashboard.test.jsx` & Three/GSAP jsdom-safe test updates + Vitest + `vite build` + live Playwright QA at `1280x800` & `375x812`).

---

## Task 1: Dependencies, Template F Tokens & Registry Primitives

**Owned Files:**
- Modify: `frontend/package.json`
- Modify: `frontend/index.html`
- Modify: `frontend/src/index.css`
- Create (via CLI / fetch): `frontend/src/components/ui/tailark-button.jsx`, `frontend/src/components/bits/GlareHover.jsx`, `frontend/src/components/bits/RotatingText.jsx`

**Steps:**
1. Install runtime dependencies inside `frontend/` (`BypassSandbox: false`, rerun on transient `EPERM` per Windows rule):
   ```bash
   npm install react-router motion gsap @gsap/react three @base-ui/react class-variance-authority
   ```
2. Add `@tailark/button` (`npx --yes shadcn@latest add @tailark/button` outside sandbox from `frontend/`) and fetch live React Bits JS-TW registry JSONs for `GlareHover` and `RotatingText` (`https://reactbits.dev/r/GlareHover-JS-TW.json`, `https://reactbits.dev/r/RotatingText-JS-TW.json`) into `src/components/bits/` — never author React Bits source from memory.
3. Update `frontend/index.html` to preload Google Fonts (`Syne:wght@600;700;800`, `Public+Sans:wght@400;500;600;700`, `Fira+Code:wght@400;500;600`).
4. Replace `:root` and `@theme` in `frontend/src/index.css` with Template F tokens:
   - `--font-display: "Syne", sans-serif;`
   - `--font-sans: "Public Sans", sans-serif;`
   - `--font-mono: "Fira Code", monospace;`
   - Chalk `#FAF8F2`, Surface `#FFFFFF`, Buff `#F1EFE6`, Ink `#09090B`, Muted `#47474E`, Marigold `#FACC15`, Rosewood `#9F1239`, plus brutalist utility classes (`.brutal-card`, `.brutal-press`, focus rings, `tabular-nums`, MapLibre popup styling with `#09090B` `2px` border + `4px 4px 0 #09090B` shadow, and `@media (prefers-reduced-motion: reduce)` parity).

**Verification:** `npm run build` in `frontend/` compiles with zero Vite/Tailwind CSS errors.

---

## Task 2: Brutalist UI Kit, GSAP Setup, 3D Safety Hook & Shared `FloodAppContext`

**Owned Files:**
- Create: `frontend/src/lib/gsapSetup.js` (top-level `gsap.registerPlugin(useGSAP, ScrollTrigger, Flip, SplitText)` + `reducedMotionMatchMedia` helper)
- Create: `frontend/src/hooks/useThreeScene.js` (shared WebGL fallback + `ResizeObserver` + `IntersectionObserver` pause/resume + `.dispose()` cleanup so Three.js components stay DRY and jsdom-safe)
- Create: `frontend/src/context/FloodAppContext.jsx`
- Create: `frontend/src/components/ui/BrutalButton.jsx`
- Create: `frontend/src/components/bits/BrutalStepper.jsx`
- Modify: `frontend/src/components/ui/Button.jsx` (alias/wrap `BrutalButton` for backward compatibility)
- Modify: `frontend/src/components/ui/Badge.jsx` (sharp `3px` brutalist badges with Rosewood/Marigold/Forest/Buff high-contrast borders)
- Modify: `frontend/src/components/ui/Dialog.jsx` (`2px solid #09090B` brutalist dialog frame + `4px 4px 0 #09090B` shadow)

**Interfaces:**
- `BrutalButton` (`variant`: `"marigold" | "rosewood" | "chalk" | "ink" | "ghost" | "danger"`, `size`: `"sm" | "md" | "lg" | "icon"`, optional `glare`: boolean delegating to `GlareHover`, `110ms` shadow collapse on hover/active).
- `useFloodApp()` exposes:
  - State: `hours`, `severity`, `geojsonData`, `mapLoading`, `mapError`, `commuterCoords`, `advisory`, `advisoryLoading`, `advisoryError`, `hotspots`, `hotspotsLoading`, `hotspotsError`, `modelMode`, `weatherRefreshing`, `weatherStatus`, `weatherError`, `selectedIncident`, `selectedSegmentId`, `preset`, `locality`, `pickLocationMode`, `pickedCoords`, `submissionNotice`.
  - Actions: `setHours`, `setSeverity`, `setPreset`, `setLocality`, `setSelectedIncident`, `setSelectedSegmentId`, `setPickLocationMode`, `setPickedCoords`, `handleTimeframeSelect`, `handleSeverityChange`, `handleLocalityChange`, `handleRefreshAdvisoryLocation`, `handleRefreshWeatherRisk`, `handleMapPickCoords`, `handleIncidentSubmitted`, `refreshAllData`.

**Verification:** Write unit tests in `frontend/src/tests/FloodAppContext.test.jsx` verifying initial parallel fetch hydration (`health`, `geojson`, `advisory`, `hotspots`), abort on filter change, and `handleMapPickCoords` coordinate persistence. Run `npx vitest run src/tests/FloodAppContext.test.jsx`.

---

## Task 3: Layout D Shell (`AppShell`), Top Navbar (`h-14`), & Router Wiring

**Owned Files:**
- Create: `frontend/src/components/layout/AppShell.jsx`
- Modify: `frontend/src/App.jsx`
- Modify: `frontend/src/main.jsx` (keep CSS import order cleanly)

**Steps:**
1. Build `AppShell.jsx`:
   - Accessible `<a href="#main-content" className="skip-link">Skip to content</a>`.
   - Sticky solid `<header className="sticky top-0 z-30 h-14 border-b-2 border-[#09090B] bg-[#FAF8F2]">`:
     - Brand mark (`#FACC15` `2px`-bordered square + `BLR FLOOD GRID` `Syne 800` link to `/`).
     - Live `modelMeta` compact brutalist badge (`ML: CBAM-ResNet50` / `Fallback`).
     - 4 numbered `Fira Code` navigation `<NavLink>` tabs (`01 MAP` `/`, `02 RADAR` `/advisory`, `03 PIN` `/report`, `04 OPS` `/dispatch`), active state `bg-[#09090B] text-[#FAF8F2]`, inactive hover underline/Marigold border tint, mobile toggle button (`min-h-[44px] min-w-[44px]`) opening clean brutalist nav drawer below `56px` on `<768px`.
   - `<main id="main-content">` wrapping `<Outlet />` + Grad-CAM audit dialog (`GradCamModal` rendered cleanly when `selectedIncident` is non-null from any route).
   - Brutalist footer (`border-t-2 border-[#09090B] bg-[#F1EFE6]`) summarizing Saaty AHP weights (`CR < 0.1`), DEM/TWI telemetry, and Open-Meteo sync status.
2. Refactor `App.jsx` cleanly into `<BrowserRouter>` + `<FloodAppProvider>` + `<Routes>` (and export `AppRoutes` separately so Vitest tests can wrap `AppRoutes` in `MemoryRouter` directly!).

**Verification:** Unit test verifying navigation across `/`, `/advisory`, `/report`, `/dispatch` via `<MemoryRouter>` updates active tab `aria-current="page"` cleanly.

---

## Task 4: `/` Live 3D Map Hero & Below-Fold Telemetry Deck (`MapOverviewPage`)

**Owned Files:**
- Create: `frontend/src/pages/MapOverviewPage.jsx`
- Create: `frontend/src/components/viz/ThreeTerrainWidget.jsx`
- Modify: `frontend/src/components/FloodMap.jsx` (brutalist border-2 controls on map canvas, URL query params `/?pick=1` banner + `/?seg=<id>` segment fly-to synchronization)

**Steps:**
1. Above-fold `78dvh` (`min-h-[520px]`) MapLibre hero section wrapped in `border-2 border-[#09090B] bg-white shadow-[4px_4px_0px_#09090B]`:
   - Top-left compact brutalist control strip: `Locality` select, basemap preset switcher (`Liberty 3D`, `Bright`, `Satellite`), Timeframe segmented toggle (`1h`, `6h`, `24h`), Severity filter (`L0–L3`), all styled with `2px solid #09090B` crisp ink borders and `44px` mobile hit areas.
   - Conditional `pick=1` high-contrast Marigold banner (`border-2 border-[#09090B] bg-[#FACC15] text-[#09090B]`): *"Click anywhere on the 3D map to set waterlogging coordinates"* + `Cancel` button -> selecting a coordinate updates `pickedCoords` and navigates back to `/report`.
   - Bottom-left compact summary card + direct CTAs: `Check 500 m Radar ->` (`BrutalButton variant="marigold"`) and `Report Waterlogging` (`BrutalButton variant="rosewood" glare`).
2. Below-fold asymmetric Swiss grid (`max-w-[1440px] mx-auto px-4 py-8`):
   - **GSAP Masthead (`useGSAP` scoped container):** `SplitText.create` (`type: "lines", mask: "lines", autoSplit: true`, `y: "105%" -> 0`, `stagger: 0.06`, `power3.out`) + React Bits `RotatingText` live mode cycler (`"AHP + DEM LIVE"` / `"28 WARDS INDEXED"` / `"OPEN-METEO SYNC"`).
   - **GSAP `ScrollTrigger.batch` KPI Cards:** 4 `Fira Code` tabular KPI cards (`Active Incidents`, `Severe Segments`, `Model Mode`, `Rainfall Avg`) with `2px solid #09090B` + `4px 4px 0 #09090B`.
   - **Three.js `ThreeTerrainWidget.jsx` (`h-[240px]` card via `useThreeScene`):** Procedural DEM terrain grid + `EdgesGeometry` wireframe (`#09090B`) + oscillating Marigold/Rosewood water plane driven by `rainNormAvg` + pointer `smoothDamp` `±8°` camera tilt beside the AHP weights breakdown.
   - **GSAP `Flip` Incident Feed:** `Flip.getState` on filter change -> `Flip.from` smoothly reorders cards (`L3`/`L2` first) with one-click `Inspect Grad-CAM` opening `GradCamModal` + quick route cards into `/advisory`, `/report`, `/dispatch`.

**Verification:** Map controls, locality switcher, timeframe filters, and below-fold KPI counts match mocked GeoJSON data in Vitest and keep `FloodMap` WebGL mocks green.

---

## Task 5: `/advisory` (2D GSAP Radar + 3D Dome) & `/dispatch` (GSAP Risk Bars + Rain Gauge)

**Owned Files:**
- Create: `frontend/src/pages/AdvisoryPage.jsx`
- Create: `frontend/src/components/viz/ThreeRadarDome.jsx`
- Create: `frontend/src/components/viz/RadarRingsSvg.jsx`
- Create: `frontend/src/pages/DispatchPage.jsx`
- Create: `frontend/src/components/viz/RainGaugeDial.jsx`
- Modify: `frontend/src/components/CommuterAdvisory.jsx`
- Modify: `frontend/src/components/MunicipalPanel.jsx`

**Steps:**
1. **`AdvisoryPage.jsx`, `RadarRingsSvg.jsx`, `ThreeRadarDome.jsx` & `CommuterAdvisory.jsx`:**
   - Top poster header (`02 · COMMUTER PROXIMITY RADAR`) with Bengaluru locality quick-select chips + `"Use My GPS"` (`BrutalButton variant="marigold"`) + manual lat/lon coordinate form (`Fira Code` inputs with `2px solid #09090B`).
   - **2D GSAP SVG Radar (`RadarRingsSvg.jsx`):** Concentric `100 m`, `250 m`, `500 m` rings drawing via GSAP `strokeDashoffset` + sweeping `#FACC15` caliper radar beam on refresh.
   - **3D Three.js Proximity Dome (`ThreeRadarDome.jsx` via `useThreeScene`):** Isometric `500 m` wire cylinder + rotating Marigold commuter beacon + extruded vertical `L2`/`L3` hazard pillars positioned by `(lat, lon)` distance/bearing from `commuterCoords`; hovering alert cards pulses the corresponding 3D pillar via `Spring(180, 14)`.
   - Advisory alert cards (`Severe` Rosewood `#9F1239` stripe + `Moderate` Amber stripe) showing exact distance in `m`, flood depth tier, routing advice, and `"Locate on 3D Map ->"` (`/?seg=...` or center coords).
2. **`DispatchPage.jsx`, `RainGaugeDial.jsx` & `MunicipalPanel.jsx`:**
   - Top ops toolbar (`04 · BBMP DE-WATERING DISPATCH`): `Sync Open-Meteo Rain` (`BrutalButton variant="marigold"` triggering `handleRefreshWeatherRisk`) + `Export GeoJSON` (`BrutalButton variant="chalk"` downloading `bengaluru_waterlogging_map.geojson`).
   - **2D GSAP `RainGaugeDial.jsx` + `scaleX` Priority Bars:** SVG rain dial needle mapped via `gsap.utils.mapRange` on weather sync, plus full-width `overflow-x-auto` brutalist priority table whose AHP Risk `R` bars scale horizontally with GPU `scaleX` (`0 -> R`, `transformOrigin: "left center"`, `stagger: 0.03`) and row action `Show on Map ->` navigating to `/?seg=<id>`.

**Verification:** Component & integration tests verify `onRefreshLocation`, `onRefreshWeather`, GeoJSON blob export trigger, and `/?seg=...` navigation on row click.

---

## Task 6: `/report` Citizen Reporting Workflow (`BrutalStepper` + `ReportPanel` + `GradCamModal`)

**Owned Files:**
- Create: `frontend/src/pages/ReportPage.jsx`
- Create: `frontend/src/components/ReportPanel.jsx` (extracted reusable form body from `ReportModal.jsx`)
- Modify: `frontend/src/components/ReportModal.jsx` (thin dialog wrapper rendering `ReportPanel` so modal callers keep working cleanly)
- Modify: `frontend/src/components/GradCamModal.jsx` (Template F brutalist styling + `Syne`/`Fira Code` audit cards + `2px solid #09090B`)

**Steps:**
1. Build `BrutalStepper` (`01 PIN COORDS` -> `02 UPLOAD PHOTO` -> `03 AI + AHP AUDIT`) tracking live completion state on `/report`.
2. **`ReportPanel.jsx`:**
   - Validates `JPG/PNG/WEBP <= 10 MB`, previews image inside a `2px solid #09090B` frame, includes `"Pick Pin on 3D Map"` (navigates to `/?pick=1`) + `"Use GPS"` + manual lat/lon + street notes.
   - Submit CTA uses `BrutalButton variant="rosewood" glare` (`Dispatch AI Severity Check ->`).
3. On submission success: GSAP sweeps a horizontal `#FACC15` Marigold scanline across the photo frame, then snaps in the verdict banner (`Incident #id`, `L0–L3`, `AHP Score R=...`, `model_mode`) alongside side-by-side uploaded photo & Grad-CAM heatmap preview (plus `"Inspect on 3D Map ->"` linking to `/`).

**Verification:** Tests assert invalid file rejection (`>10 MB` or non-image), mock `submitIncident` submission flow, Grad-CAM audit card display, and `/?pick=1` navigation trigger.

---

## Task 7: Full Test Suite Update, Build Check & Dual-Viewport Live QA

**Owned Files:**
- Modify: `frontend/src/tests/Dashboard.test.jsx`
- Run verification across existing tests (`frontend/src/tests/*`, `backend/tests/*`)

**Steps:**
1. Update `Dashboard.test.jsx` to mount `AppRoutes` inside `MemoryRouter` (preserve all MapLibre GL mocks & API client spies) and test:
   - Navigation across all 4 routes (`/`, `/advisory`, `/report`, `/dispatch`)
   - Timeframe/severity filter re-fetch behavior on `/`
   - Cross-route map-pick flow (`/report` -> `/?pick=1` -> `/report`)
   - Advisory refresh + BBMP weather sync & GeoJSON export
   - Citizen submission + Grad-CAM audit modal opening
2. Run inside `frontend/`:
   - `npx vitest run` (must pass `100%` with zero skipped assertions)
   - `npm run build` (must exit `0` with clean chunking)
3. Run live dual-viewport headless QA per `maplibre-ui-qa` skill (`1280x800` desktop + `375x812` mobile) across all 4 routes:
   - Verify zero console errors, zero `4xx/5xx`, zero horizontal scroll (`scrollWidth <= innerWidth`), zero illegible contrast or text truncation, interactive `FloodMap` WebGL telemetry, and `BrutalButton` press / hover styling.
   - Fix any visual or test defects before merging/committing on `feat/v1-implementation`.
