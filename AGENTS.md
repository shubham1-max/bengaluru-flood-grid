# AGENTS.md — Bengaluru Waterlogging GIS Repository Rules

## Tech Stack (Truthful Repo Surface)

- **Frontend:** React 18 (`.jsx`, JavaScript ESM), Vite 6, Tailwind CSS v4 (`@tailwindcss/vite` with `@import "tailwindcss";` in `frontend/src/index.css`), `lucide-react`.
- **Mapping:** MapLibre GL JS (`maplibre-gl`) with OpenFreeMap (`Liberty 3D`, `Bright Street`) + `Esri Satellite Hybrid` raster layers and GeoJSON overlays (`road_segments`, `incidents`, `pickedCoords`).
- **UI Primitives:** Owned shadcn-style primitives in `frontend/src/components/ui/` (`Button.jsx`, `Badge.jsx`, `Dialog.jsx`, `Drawer.jsx`) built with Tailwind v4 utilities and native ARIA/`Escape`/focus semantics—no Radix/shadcn CLI package bloat unless explicitly requested.
- **Tests & Build:** Vitest + Testing Library (`jsdom`) in `frontend/src/tests/`; FastAPI + `unittest` backend in `backend/`.

## Visual Contract (`DESIGN.md`)

- Read `DESIGN.md` before modifying any UI component or stylesheet.
- Keep all hex tokens (`#F8FAFC`, `#FFFFFF`, `#020617`/`#0F172A`, `#334155`, `#0F4C81`, `#15803D`, `#B45309`, `#B91C1C`), `tabular-nums`, deliberate radii (`4px`–`12px` panels, `9999px` style pills), `backdrop-blur-md` dose cap (lightweight basemap pills only), z-index stack (`z-0` / `z-20` / `z-50`), and drawer anchors (`w-[420px]` desktop, `max-h-[65vh]` mobile) aligned 1:1 with `DESIGN.md`.

## Registry & Docs First

- Consult the `shadcn-ui` skill or `shadcn` MCP (when connected) before designing new dialogs, drawers, badges, or tables so component patterns stay idiomatic and accessible.
- Consult `context7` or official docs before guessing MapLibre GL JS (`map.setStyle`, `style.load`, `fill-extrusion`, `fitBounds`) or Tailwind CSS v4 (`@tailwindcss/vite`, `@import "tailwindcss";`) APIs.

## Anti-Slop Guardrails

- **Zero emoji as UI icons:** Always use `16px–20px` `lucide-react` SVGs.
- **No generic AI styling:** Never introduce blue-purple gradients, unrequested decorative glow, or `backdrop-blur-xl` across data panels.
- **Numeric precision:** Apply `tabular-nums` on coordinates, risk scores, distances, counts, and dispatch tables.
- **Accessibility:** Enforce WCAG AA (`>= 4.5:1`) text contrast in both light presets and Satellite dark HUD, non-color-only risk labels (`L0`–`L3` + text), `:focus-visible` outlines, `Escape` dismissal for modals/drawers, and keyboard-accessible alternatives for WebGL canvas markers.

## Scoped Polish & Composition

- **Isolate UI passes from logic:** Keep visual/Tailwind polish passes strictly separate from hook state, API fetchers (`frontend/src/api/`), and MapLibre lifecycle/GeoJSON `style.load` logic.
- **Clean composition:** Favor compound or focused slot components with clear `variant`/`size` props over boolean prop explosion.
- **Preserve contracts:** Never alter FastAPI endpoint payloads or break `style.load` GeoJSON source/layer re-attachment when switching basemap presets.

## Dual-Viewport Visual QA Gate

Before reporting frontend UI work complete:
1. Run `cd frontend && npm test -- --run` and `cd frontend && npm run build`.
2. Verify the live app in a real browser across **both** desktop (`1440×900` or `1280×800`) and mobile (`390×844`) viewports with **zero** console/page errors and **zero** horizontal overflow (`scrollWidth <= innerWidth`).

## MCP Configuration Note

- `mcp.json` at the repo root documents the recommended Playbook MCP toolchain (`shadcn`, `context7`, `playwright`).
- Antigravity reads active MCP servers from the user's global `~/.gemini/config/mcp_config.json` (or enabled plugins), while the built-in `browser` subagent already provides live Chromium QA without requiring an external Playwright MCP server.
