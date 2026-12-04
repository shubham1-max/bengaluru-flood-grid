# Design: MapLibre 3D Bengaluru Map & Full-Bleed Civic Dashboard UI

**Date:** 2026-12-04  
**Target Branch:** `feat/v1-implementation` (`.worktrees/v1-implementation/frontend`)  
**Reference:** Builds on [SPEC-v1.md](../../../spec/SPEC-v1.md) and the user-supplied `BengaluruMap` MapLibre GL JS component.

## Intent & Why
Replace the flat 2D Leaflet basemap and stacked box layout with a **full-bleed 3D MapLibre GL JS Bengaluru map** (`Liberty 3D` vector buildings, `Bright Street`, and `Esri Satellite Hybrid`) wrapped in a **Tailwind CSS + Lucide + shadcn-inspired civic HUD**. This gives commuters and BBMP officials 3D urban building context, instant fly-to navigation across 10 Bengaluru localities, and clean collapsible telemetry drawers without losing any existing waterlogging AI/GIS functionality.

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Preserve 100% of the user-supplied `BengaluruMap` behavior (`OpenFreeMap Liberty 3D`, `Bright Street`, `Esri Satellite Hybrid`, exact 10 `LOCALITIES`, `2D`/`3D` pitch toggle, recenter/north reset, zoom controls, live `lat`/`lng`/`zoom` readout).
  - Overlay live backend waterlogging data onto MapLibre: `road_segments` AHP risk choropleth (`LineString`s), clickable `incidents` (`L0`–`L3` circle markers opening `GradCamModal`), and `pickedCoords` pin (`ReportModal` click-to-pick mode), re-attached on every `style.load`.
  - Shift to a full-bleed (`h-screen w-screen overflow-hidden`) map-first UI shell using **Tailwind CSS** (`@tailwindcss/vite`) with high-contrast floating header, segmented style/timeframe controls, and collapsible drawers for `CommuterAdvisory` (500m alerts) and `MunicipalPanel` (BBMP queue + CSV/GeoJSON export + `"Refresh Live Weather Risk"`).
  - Meet WCAG AA (`>= 4.5:1` text contrast), non-color-only risk badges, `:focus-visible` outlines, `Escape` dismissal for modals/drawers, and zero horizontal overflow at `390×844` mobile.
- **Non-Goals:** Changing FastAPI endpoints or installing external Radix/shadcn CLI packages (`lucide-react` + Tailwind utilities cover all primitives).
- **Anti-Goals:** Excessive `backdrop-blur-xl` across every panel (`antislop-ui` R-10: keep subtle glass only on lightweight map pills; keep drawer & modals solid high-opacity `bg-white` / `bg-white/95`), or losing keyboard access to incident inspection.

## Exact MapLibre Configuration (Embedded from User `BengaluruMap`)
```js
const LOCALITIES = {
  overview:     { label: 'All Bengaluru · Citywide',   lng: 77.5946, lat: 12.9716, zoom: 12.2 }, // optional overview if selected
  vidhana:      { label: 'Vidhana Soudha · Palace Rd', lng: 77.5906, lat: 12.9796, zoom: 16.2 },
  cubbon:       { label: 'Cubbon Park · MG Rd',        lng: 77.5933, lat: 12.9750, zoom: 15.8 },
  indiranagar:  { label: 'Indiranagar · East',         lng: 77.6499, lat: 12.9699, zoom: 16.0 },
  koramangala:  { label: 'Koramangala · South-East',   lng: 77.6229, lat: 12.9259, zoom: 16.0 },
  jayanagar:    { label: 'Jayanagar · South',          lng: 77.5950, lat: 12.9250, zoom: 15.8 },
  malleshwaram: { label: 'Malleshwaram · North-West',  lng: 77.5643, lat: 13.0031, zoom: 15.8 },
  hsr:          { label: 'HSR Layout · South-East',    lng: 77.6400, lat: 12.9100, zoom: 15.8 },
  whitefield:   { label: 'Whitefield · East IT Hub',   lng: 77.7150, lat: 12.9700, zoom: 15.6 },
  hebbal:       { label: 'Hebbal · North Gateway',     lng: 77.5900, lat: 13.0400, zoom: 15.6 },
  ecity:        { label: 'Electronic City · South',    lng: 77.6700, lat: 12.8500, zoom: 15.6 },
};

const SATELLITE_STYLE = {
  version: 8,
  name: 'Bengaluru Satellite Hybrid',
  sources: {
    'esri-imagery': {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics',
    },
    'esri-labels': {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    { id: 'satellite-imagery', type: 'raster', source: 'esri-imagery' },
    { id: 'satellite-labels',  type: 'raster', source: 'esri-labels' },
  ],
};

const PRESETS = {
  liberty:   { label: 'Liberty 3D',    style: 'https://tiles.openfreemap.org/styles/liberty', dark: false, isRaster: false },
  bright:    { label: 'Bright Street', style: 'https://tiles.openfreemap.org/styles/bright',  dark: false, isRaster: false },
  satellite: { label: 'Satellite',     style: SATELLITE_STYLE,                                dark: true,  isRaster: true  },
};
```
- **3D Buildings Layer (`style.load`):** When `!PRESETS[presetRef.current].isRaster`, resolve `sourceKey = style.sources?.openmaptiles ? 'openmaptiles' : Object.keys(style.sources)[0]`, insert `bengaluru-3d-buildings` (`fill-extrusion`, `source-layer: 'building'`, `minzoom: 14.5`, color `#d8dee9`, height `coalesce(render_height, height, 14)`, base `coalesce(render_min_height, 0)`, opacity `0.85`) below the first `symbol` layer.

## Builder Calls & UX Decisions
1. **HUD Dark Mode vs. Drawer/Modals Theme (Builder Call):** Floating map HUD elements (top bar, style switcher pills, bottom-left coordinate pill, bottom-right zoom/tilt controls) adapt to `PRESETS[preset].dark` (`bg-slate-950/92 text-slate-100` in Satellite mode vs `bg-white/95 text-slate-900` in light modes). Data drawers (`CommuterAdvisory`, `MunicipalPanel`) and modals (`ReportModal`, `GradCamModal`) stay crisp light (`bg-white text-slate-900`) in all modes so WCAG AA semantic badges (`#15803D`, `#B45309`, `#B91C1C`) never lose contrast.
2. **Drawer Tab Mounting (Builder Call):** Both drawer tabs (`Advisory & Incidents` and `BBMP Dispatch`) stay mounted in the DOM using `hidden` / `aria-hidden` when inactive so scroll/state is preserved and keyboard/test queries work seamlessly.
3. **Click Priority & Segment Framing (Builder Call):**
   - Clicking an incident marker opens `GradCamModal` and does not trigger map-pick.
   - `map.on('click')` only updates `pickedCoords` / displays `report-pin-layer` when `pickLocationMode === true` (and `pickedCoords` remains visible while `isReportOpen` is true).
   - Selecting a segment (`selectedSegmentId`) calls `fitBounds` with drawer-aware padding (`left: isDesktop && drawerOpen ? 460 : 40`, `top: 140`, `bottom: 80`, `right: 80`, `maxZoom: 15.8`) so the road isn't hidden under the drawer.
4. **Resolved Camera, Drawer & Advisory Behavior:**
   - **Initial Camera + Both Options Supported:** Start at `overview` (`All Bengaluru · Citywide`, `12.9716, 77.5946, zoom 12.6, pitch 38°`) so all 62 waterlogging corridors and incidents are immediately visible on load, while keeping `Vidhana Soudha · Palace Rd` (`zoom 16.2, pitch 45°`) and all 9 other 3D localities one click away in the selector (so both citywide overview and instant 3D building fly-in work together). Recenter resets camera to the currently selected locality (`overview` or chosen neighborhood).
   - **Responsive Drawer Initial State:** Starts open on desktop (`>= 1024px`) for immediate situational awareness and closed on mobile (`< 1024px`) so small screens get the unobstructed 3D map first (toggled anytime via `"Advisory & BBMP"` pill with severe-alert badge).
   - **Locality → Advisory Coupling:** Selecting any locality in the header dropdown both flies the camera there and updates the 500m `CommuterAdvisory` query to that locality's center (with `"Use My GPS"` in `CommuterAdvisory` restoring live device GPS anytime).
