# Design Specification: Layout D + 4-Page Split + Template F ("Swiss Brutalist Poster")

**Status:** Approved (`Template F · Swiss Brutalist Poster` selected 2026-12-05)  
**Scope:** Refactor the single-page Bengaluru Waterlogging GIS frontend (`frontend/src/`) into a 4-route nested-layout web application using **Layout D** component placement and **Template F (Swiss Brutalist Poster)** visual, typographic, and motion specifications, while preserving 100% of existing FastAPI/ML/AHP/MapLibre 3D telemetry capabilities.

---

## 1. Visual Identity & Design System (`Template F · Swiss Brutalist Poster`)

### 1.1 Color Tokens & Verified WCAG Contrast (`>= 4.5:1` AA, `AAA` targets)
| Token | Hex Value | Usage | Verified Contrast Pair |
| --- | --- | --- | --- |
| `--bg-canvas` | `#FAF8F2` | Chalk newsprint page canvas & sticky navbar fill | Ink `#09090B` -> **18.73:1 (AAA)** |
| `--bg-surface` | `#FFFFFF` | Primary instrument cards, table cards, map frame | Ink `#09090B` -> **19.90:1 (AAA)** |
| `--bg-buff` | `#F1EFE6` | Recessed telemetry strips, table header bands, alternating rows | Muted `#47474E` on `#FAF8F2` -> **8.68:1 (AAA)** |
| `--ink-primary` | `#09090B` | Primary copy, display headings, `2px` borders, `4px 4px 0` hard shadows | On `#FFFFFF` -> **19.90:1 (AAA)** |
| `--ink-muted` | `#47474E` | Secondary metadata, timestamps, coordinates | On `#FFFFFF` -> **9.21:1 (AAA)** |
| `--accent-marigold` | `#FACC15` | Primary action CTAs (`Open Flood Dispatch`, active badge highlight) | `#09090B` ink on `#FACC15` -> **12.99:1 (AAA)** |
| `--accent-rosewood` | `#9F1239` | Urgent citizen flood reporting & `L3 Severe (>30 cm)` badges/alerts | `#FFFFFF` on `#9F1239` -> **8.02:1 (AAA)** |
| `--status-ok` | `#166534` | `L0 Dry` / calibrated nominal indicators | On `#FFFFFF` -> **7.13:1 (AAA)** |
| `--status-warn` | `#B45309` | `L1–L2 Moderate` waterlogging warning | On `#FFFFFF` -> **5.02:1 (AA)** |
| `--status-critical` | `#9F1239` | `L3 Severe` / BBMP emergency dispatch priority | On `#FAF8F2` -> **7.55:1 (AAA)** |

> **Hydrology Legibility Constraint:** MapLibre 3D road segments and flood extrusions keep saturated green/amber/red (`#15803D` / `#D97706` / `#DC2626`) inside the map canvas so cartographic severity tiers stay distinct from `#FACC15` interactive UI chrome.

### 1.2 Typography Ramp (Google Fonts)
Load cleanly in `frontend/index.html` and map in `@theme` inside `frontend/src/index.css`:
```html
https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;600&family=Public+Sans:wght@400;500;600;700&family=Syne:wght@600;700;800&display=swap
```
- **Display (`--font-display`)**: `"Syne", sans-serif` — weights `600, 700, 800`, `-0.03em` tracking (`h1`: `clamp(2rem, 3.2vw, 2.75rem)`, `h2`: `1.375rem`, wordmark `800`).
- **UI & Body (`--font-sans`)**: `"Public Sans", sans-serif` — weights `400, 500, 600, 700`, `14px–15px` body copy, `min` measure constrained (`max-w-[65ch]`).
- **Telemetry & Mono (`--font-mono`)**: `"Fira Code", monospace` — weights `400, 500, 600`, mandatory `font-variant-numeric: tabular-nums` on all KPIs (`26px–32px`), ward AHP scores, lat/lon coordinates, rain `mm/hr`, and uppercase `12px` route tabs (`0.06em` tracking).

### 1.3 Shape, Hairlines & Hard-Shadow Elevation
- **Radii:** Cards `2px` (`rounded-[2px]`), Buttons `4px` (`rounded-[4px]`), Status Pills `3px` (`rounded-[3px]`). Zero soft rounded glassmorphism clouds.
- **Borders:** `2px solid #09090B` structural card/button borders; `1px solid #09090B` inner row dividers.
- **Physical Offset Shadows:**
  - Card default: `shadow-[4px_4px_0px_#09090B]`
  - Primary Marigold / Rosewood CTA: `shadow-[4px_4px_0px_#09090B]` -> hover shifts `translate-x-[2px] translate-y-[2px] shadow-[2px_2px_0px_#09090B]` -> active (`:active`) depresses `translate-x-[4px] translate-y-[4px] shadow-none`.
  - Accessibility Focus Ring: `focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF8F2]`.

### 1.4 Component & Animation Physics
- **Navbar (`h-14` / `56px` sticky solid `#FAF8F2`, `border-b-2 border-[#09090B]`):**
  - Left: Hard-bordered marigold square badge + `BLR FLOOD GRID` wordmark (`Syne 800`) + compact telemetry mode indicator (`ML: CBAM-ResNet50` or `Heuristic Fallback`).
  - Right (Desktop): 4 numbered `Fira Code` navigation tabs (`01 MAP`, `02 RADAR`, `03 PIN`, `04 OPS`) with active tab inverted (`bg-[#09090B] text-[#FAF8F2]`).
  - Mobile (`< 768px`): Compact hamburger toggle opening an accessible brutalist slide-down menu (`min-h-[44px]` touch targets).
- **Button & Motion Primitives (sourced via `shadcn`, `react-bits`, `motion`):**
  1. **`BrutalButton` (backed by `@tailark/button` Base UI primitive styling):** `110ms cubic-bezier(0.2, 0, 0, 1)` hard-shadow press displacement; variants `marigold`, `rosewood`, `chalk`, `ink`, `ghost`.
  2. **`GlareHover` (`react-bits`, adapted cleanly to JS + Tailwind + `prefers-reduced-motion`):** `480ms` diagonal specular sweep over Rosewood crimson action stamps (`Report Waterlogging`, `Dispatch Pump Team`).
  3. **`RotatingText` (`react-bits` + `motion/react`):** `260ms` phrase cycler (`cubic-bezier(0.34, 1.4, 0.64, 1)`) displaying live AHP + DEM + IMD telemetry modes inside a hard-bordered status block.
  4. **`BrutalStepper` (`react-bits Stepper` UX pattern using installed `lucide-react` icons — no `@hugeicons` bloat):** Interactive 3-step guide (`01 PIN COORDS` -> `02 PHOTO + NOTE` -> `03 GRAD-CAM AUDIT`) on `/report`, spring `stiffness: 380, damping: 26, mass: 0.85`.
  5. **Reduced Motion Parity:** `@media (prefers-reduced-motion: reduce)` freezes `RotatingText` cycling and suppresses diagonal `GlareHover` sweeps while keeping instant press feedback via border/background shift.

### 1.5 Purposeful 2D (GSAP + `@gsap/react`) & 3D (Three.js) Section Choreography

> **Performance & Context Guard:** Because `/` runs MapLibre GL WebGL (`78dvh`), below-fold Three.js and dedicated route WebGL canvases (`ThreeTerrainWidget`, `ThreeRadarDome`) MUST pause their `requestAnimationFrame` clock via `IntersectionObserver` when off-screen, dispose geometry/materials/renderer cleanly on unmount, and wrap all GSAP motion inside `useGSAP()` + `gsap.matchMedia()` (`prefers-reduced-motion: no-preference`). All 2D GSAP animations strictly animate compositor properties (`transform`, `opacity`, `scaleX`, `strokeDashoffset`) — never `width`/`height`/`top`/`left`.

| Route & Section | Engine | Trigger & Choreography | Brutalist Styling & Reduced Motion |
| --- | --- | --- | --- |
| **`/` · Below-Fold Masthead** | **GSAP (`useGSAP` + `SplitText`)** | Line-masked Swiss headline entrance (`type: "lines", mask: "lines", autoSplit: true`, `y: "105%" -> 0`, `stagger: 0.06`, `ease: "power3.out"`). | Sharp mask clip aligned to `#FAF8F2` grid; renders statically at `y: 0` when reduced-motion active. |
| **`/` · Below-Fold KPI Strip** | **GSAP (`ScrollTrigger.batch`)** | Batched card reveal (`interval: 0.1, batchMax: 4`, `y: 18 -> 0`, `opacity: 0 -> 1`, `once: true`). | Preserves `4px 4px 0 #09090B` crisp ink borders without opacity blur. |
| **`/` · Incident Feed Refilter** | **GSAP (`Flip`)** | Captures `Flip.getState()` before `hours` / `severity` filter change and animates surviving rows via `Flip.from(state, { duration: 0.32, ease: "power2.inOut" })`. | Instant DOM reorder without FLIP translation under reduced-motion. |
| **`/` · DEM Runoff Telemetry Card** | **Three.js (`ThreeTerrainWidget`)** | Procedural `PlaneGeometry` elevation mesh + `EdgesGeometry` brutalist wireframe (`#09090B`) + dynamic translucent Marigold/Rosewood flood-level plane (`Math.sin` ripple damped to `weatherStatus.rainNormAvg`), pointer `smoothDamp` orbit `±8°`. | Compact `h-[240px]` card beside AHP weights; WebGL pauses when scrolled off-screen; static top-isometric frame under reduced-motion. |
| **`/advisory` · 500 m Radar Sweeper (2D)** | **GSAP Timeline + SVG** | Concentric `100m / 250m / 500m` dashed stroke rings draw via `strokeDashoffset` + rotating `#FACC15` radar sweep arm triggered on load and GPS refresh. | `2px solid #09090B` caliper crosshair ticks; instant full rings under reduced-motion. |
| **`/advisory` · 3D Flood Dome (`ThreeRadarDome`)** | **Three.js + `THREE.Spring`** | Isometric `500 m` wire cylinder + rotating Marigold commuter beacon + extruded vertical `L2`/`L3` hazard pillars placed at real `(lat, lon)` offsets from `commuterCoords`; hovering alert cards triggers `Spring(180, 14)` pillar scale pulse. | `Canvas` inside a `2px solid #09090B` poster box with clean WebGL cleanup on route exit. |
| **`/report` · Photo Scan & Stepper** | **GSAP Timeline** | Horizontal `#FACC15` Marigold scanline glides top-to-bottom (`scaleY`/`y` transform) over uploaded flood photo before revealing `L0–L3` + `R` verdict badges; paired with `BrutalStepper`. | Instant verdict display without scanline sweep under reduced-motion. |
| **`/dispatch` · Rain Dial & AHP Bars** | **GSAP (`scaleX` + Rotation)** | Each road segment AHP Risk `R` bar animates via `scaleX: 0 -> R` (`transformOrigin: "left center"`, `stagger: 0.03`) alongside an SVG rain-gauge needle tween (`rotation` mapped with `gsap.utils.mapRange`) on Open-Meteo sync. | Instant bar lengths and needle position under reduced-motion. |

---

## 2. Information Architecture: Layout D + 4-Page Routing Split

Using `react-router` (`BrowserRouter`, `<Routes>`, `<Route element={<AppShell />}>`) with shared state in `FloodAppContext`:

1. **`/` — Live 3D Flood Observatory (Layout D Map Hero + Below-Fold Telemetry Deck)**
   - **Above Fold (`78dvh`, min `520px`, zero cramped drawers covering map):**
     - Full-width `FloodMap` (MapLibre GL 3D terrain + extruded buildings + road segments + incidents) inside a `2px solid #09090B` brutalist poster frame.
     - Compact top-left toolbar strip (`bg-[#FAF8F2] border-2 border-[#09090B]`): Locality fly-to selector (`LOCALITIES`), Basemap preset (`Liberty 3D`, `Bright Street`, `Satellite`), Timeframe (`1h / 6h / 24h`), Severity filter (`L0–L3`), and clickable map-pick banner when navigated from `/report?pick=1`.
     - Compact bottom-left poster legend + quick CTA (`Check 500 m Radar ->` `/advisory` & `Report Waterlogging` `/report`). Map controls bottom-right.
   - **Below Fold (`max-w-[1440px] mx-auto` Swiss Brutalist Asymmetric Grid):**
     - Row 1: Hero Telemetry Masthead (`Syne 800` headline + live `RotatingText` telemetry badge + 4 `Fira Code` tabular KPI cards: Active Incidents, Severe Segments, Model Mode, Last Weather Sync).
     - Row 2: Live Filtered Incidents & Severity Strip (`AnimatedList` brutalist feed linking to Grad-CAM audit modal or map focus) + Quick Cross-Route Cards (`/advisory`, `/report`, `/dispatch`).

2. **`/advisory` — Commuter 500 m Proximity Radar**
   - Full-width poster workspace with GPS geolocation / manual coordinate + Bengaluru locality presets.
   - Renders `CommuterAdvisory` in Template F brutalist framing: High-contrast `L3 Severe` / `L2 Moderate` alert cards with distance in meters, hazard advice, and `"Show on 3D Map"` deep-link (`/?seg=...`).

3. **`/report` — Citizen Photo Upload, Pin Drop & AI Severity Audit**
   - Clean 2-column brutalist workflow (`max-w-6xl`):
     - Left: Interactive `BrutalStepper` (`1. Pin Location` -> `2. Upload Flood Photo` -> `3. AI Verdict & Grad-CAM`) + `ReportModal` form refactored into an inline page panel (`ReportPanel`, while keeping `ReportModal` export compatibility if any test mounts it directly or updating tests cleanly).
     - Clicking **"Pick Pin on 3D Map"** routes to `/?pick=1`; clicking the map sets `pickedCoords` and offers one-click return (or auto-returns) to `/report`.
     - Right: Live validation rules (`JPG/PNG/WEBP <= 10 MB`), latest submitted incident verdict + `GradCamModal` / inline XAI heatmap inspection.

4. **`/dispatch` — BBMP Municipal Dispatch Operations & Live Weather Refresh**
   - Header actions bar: `Sync Open-Meteo Rain` (`onRefreshWeather`) + `Export GeoJSON` (`bengaluru_waterlogging_map.geojson`) in Marigold/Chalk `BrutalButton` controls.
   - Full-width crisp `MunicipalPanel` brutalist priority table (`tabular-nums` `Fira Code` columns: Rank, Road Segment, Ward, Recurrence, Terrain TWI, AHP Risk `R`, Severity Badge, and `Inspect on Map ->` routing straight to `/?seg=<id>`).

---

## 3. Shared Data Flow & Preservation Guarantees

- **Zero API Contract Changes:** Keeps `src/api/client.js` endpoints identical (`/api/v1/health`, `/api/v1/map/geojson`, `/api/v1/advisory/nearby`, `/api/v1/municipal/hotspots`, `/api/v1/incidents`, `/api/v1/weather/refresh`).
- **Single Fetch Lifecycle:** `FloodAppProvider` in `src/context/FloodAppContext.jsx` runs the initial parallel `AbortController`-safe fetch once at mount and persists filter state, picked coords, commuter advisory, and hotspot queue across client-side route transitions without refetching on every tab switch.
- **Test Coverage:** Updates `src/tests/Dashboard.test.jsx` (and adds route/brutalist UI assertions) with `MemoryRouter` while maintaining `FloodMap`, `CommuterAdvisory`, `MunicipalPanel`, `ReportModal`, and `GradCamModal` testability (`vitest --run`, `vite build`, and live dual-viewport headless Playwright QA at `1280x800` + `375x812`).
