# DESIGN.md — Bengaluru Waterlogging GIS Visual Contract

Living design specification for the MapLibre 3D civic dashboard (`frontend/`). All UI components, Tailwind utilities, and owned primitives in `frontend/src/components/ui/` must conform to these locked tokens and layout rules.

---

## 1. Color Palette & Surface Roles

| Token / Role | Hex / Class | Usage |
| :--- | :--- | :--- |
| Canvas (`--bg-canvas`) | `#F8FAFC` | App shell fallback behind MapLibre (`h-screen w-screen overflow-hidden`) |
| Solid Surface (`--bg-surface`) | `#FFFFFF` (`bg-white`, `bg-white/95`) | Collapsible drawers, modals (`ReportModal`, `GradCamModal`), light HUD cards |
| Subtle Surface (`--bg-subtle`) | `#F1F5F9` | Secondary table headers, muted chip backgrounds, dry status fill |
| Dark Satellite HUD Surface | `#020617` (`bg-slate-950/92`) / `#0F172A` | Floating map HUD controls **only** when `Satellite` preset (`dark: true`) is active |
| Primary Ink (`--ink-primary`) | `#0F172A` (`text-slate-900`) | Headings, primary copy, tabular telemetry on light surfaces (`#F1F5F9` on dark HUD) |
| Secondary Ink (`--ink-secondary`) | `#334155` (`text-slate-700`) | Metadata, coordinates label, secondary captions (`#CBD5E1` on dark HUD) |
| Borders (`--border-subtle` / `--border-strong`) | `#CBD5E1` / `#64748B` | Card hairlines, dividers, input borders (`slate-700` on dark HUD) |
| Civic Cobalt Accent (`--accent-cobalt`) | `#0F4C81` (hover `#0A365C`) | Primary CTAs, active tabs/pills, `:focus-visible` ring (`3px solid #0F4C81`) |
| 3D Building Extrusions | `#D8DEE9` (opacity `0.85`) | `bengaluru-3d-buildings` `fill-extrusion` layer at `minzoom: 14.5` |

### Semantic Flood Risk Colors (Non-Color-Only)
Semantic colors must **always** pair with an explicit text label or severity code (`L0`–`L3`, `Dry`, `Low`, `Moderate`, `Severe`) and pass WCAG AA (`>= 4.5:1`) on their badge backgrounds:

| Severity | Code | Foreground Hex | Badge Tint Hex | MapLibre / UI Usage |
| :--- | :--- | :--- | :--- | :--- |
| Dry / Baseline | `L0` | `#334155` | `#F1F5F9` | Baseline segments & dry incidents |
| Low | `L1` | `#15803D` | `#F0FDF4` | Low waterlogging risk segments & markers |
| Moderate | `L2` | `#B45309` | `#FFFBEB` | Moderate flood risk segments & markers |
| Severe | `L3` | `#B91C1C` | `#FEF2F2` | Severe flood risk corridors, alerts & badges |

> **Theme Rule:** Data drawers (`CommuterAdvisory`, `MunicipalPanel`) and modals (`ReportModal`, `GradCamModal`) stay crisp light (`#FFFFFF` / `#0F172A`) in **all** map presets—including Satellite—so semantic risk badges never lose WCAG AA contrast. Only floating map HUD chrome adapts to `bg-slate-950/92 text-slate-100` in Satellite mode.

---

## 2. Typography & Numeric Discipline

- **Sans Stack (`--font-sans`):** `"Segoe UI", "IBM Plex Sans", system-ui, -apple-system, sans-serif`
- **Monospace Stack (`--font-mono`):** `"Cascadia Code", "Consolas", ui-monospace, monospace`
- **Base Scale:** `16px` root (`line-height: 1.5`), minimum readable UI caption `12px` (`text-xs`).
- **Tabular Numerals (`tabular-nums`):** Mandatory on all live `lat`/`lng`/`zoom` coordinate pills, AHP risk scores, distance readouts (`500m`), incident counts, and BBMP dispatch tables so live telemetry never jitters.

---

## 3. Radii, Elevation & Glass Blur Dose Cap

- **Deliberate Radii:**
  - `4px` (`--radius-sm`, `rounded`) – `6px` (`--radius-md`, `rounded-md`): Compact buttons, inputs, table badges
  - `8px` (`--radius-lg`, `rounded-lg`) – `12px` (`rounded-xl`): Floating HUD bars, drawers, bottom sheets, and modals
  - `9999px` (`rounded-full`): Segmented basemap style pills (`Liberty 3D`, `Bright Street`, `Satellite`) and status chips
- **Overlay Shadow (`--shadow-overlay`):** `0 10px 25px -5px rgba(15, 23, 42, 0.14), 0 4px 10px -4px rgba(15, 23, 42, 0.08)`
- **Glass Blur Dose Cap:**
  - `backdrop-blur-md` is allowed **only** on lightweight floating basemap/style pills.
  - Floating HUD headers, coordinate readouts, drawers, and modals **must** use solid high-opacity surfaces (`bg-white/95` or `bg-white` in light modes; `bg-slate-950/92` in Satellite HUD mode). Do **not** apply `backdrop-blur-xl` across data panels.
- **No Decorative Gradients:** Never use generic blue-purple gradients or unprompted glow effects.

---

## 4. Z-Index Layer Stack

| Layer | Z-Index | Elements |
| :--- | :--- | :--- |
| Map Canvas | `z-0` | Full-bleed MapLibre GL JS container (`h-screen w-screen overflow-hidden`) |
| Floating HUD & Drawers | `z-20` | Top command header, locality selector, style switcher pills, bottom-left coordinate readout, bottom-right `2D`/`3D` & zoom controls, collapsible side/bottom drawer |
| Modals & Scrims | `z-50` | `ReportModal`, `GradCamModal`, and modal backdrops |
| Skip Link (focus) | `z-[2000]` | Keyboard `.skip-link` when focused |

---

## 5. Layout Anchors & Camera Rules

- **Full-Bleed Shell:** `h-screen w-screen overflow-hidden` with zero page-level horizontal overflow at both desktop (`1440×900` / `1280×800`) and mobile (`390×844`).
- **Desktop Drawer (`>= 1024px`):** Left-docked collapsible drawer locked at `w-[420px]`, open on initial load. Selecting a road segment triggers `fitBounds` with drawer-aware padding (`left: drawerOpen ? 460 : 40`, `top: 140`, `bottom: 80`, `right: 80`, `maxZoom: 15.8`).
- **Mobile Sheet (`< 1024px`):** Bottom-docked collapsible sheet locked at `max-h-[65vh]`, closed on initial load so small screens show the 3D map unobstructed (toggled via the `"Advisory & BBMP"` pill with severe-alert count badge).
- **Camera Defaults:** Opens on `overview` (`All Bengaluru · Citywide`, `12.9716, 77.5946`, `zoom 12.6`, `pitch 38°`), with instant `flyTo` across all 10 Bengaluru localities (`zoom 15.6–16.2`, `pitch 45°` in 3D mode) and synchronized 500m `CommuterAdvisory` lookup.

---

## 6. Accessibility & Iconography

- **Icons:** Zero emoji as UI icons. Use `16px–20px` `lucide-react` SVGs with `aria-hidden="true"` when paired with text, or explicit `aria-label` on icon-only controls.
- **Keyboard & Focus:** `:focus-visible` `3px solid #0F4C81` (`outline-offset: 2px`), `Escape` closes active modals and drawers, and keyboard-accessible incident chips mirror clickable WebGL markers.
- **Motion:** Respect `@media (prefers-reduced-motion: reduce)` (`animation-duration: 0.01ms`, `transition-duration: 0.01ms`).
