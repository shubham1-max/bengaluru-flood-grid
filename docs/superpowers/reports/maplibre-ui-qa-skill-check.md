# Skill Verification & Pressure Scenarios: `maplibre-ui-qa`

**Skill Path:** `.agents/skills/maplibre-ui-qa/SKILL.md`  
**Status:** Verified (`writing-skills` compliant) — open-ended GREEN retrieval subagent (`2d38160a`, `research`/`flash`) retrieved all exact MapLibre source IDs (`waterlogging-segments-src`, `waterlogging-incidents-src`, `report-pin-src`, `bengaluru-3d-buildings`), drawer-aware `fitBounds` padding (`left: 460`), forbidden Pass 2 edits, `backdrop-blur-md` pill cap, and `1440×900` + `390×844` QA gates from `SKILL.md` alone. *(Note: initial multiple-choice A/B/C baseline `92adabc9` leaked the expected option via phrasing, so retrieval fidelity was verified via open-ended extraction without reading `DESIGN.md` or `AGENTS.md`.)*

---

## Static & Frontmatter Compliance Check

- **`name`:** `maplibre-ui-qa` (lowercase letters and hyphens only; matches directory `.agents/skills/maplibre-ui-qa/`).
- **`description`:** `"Use when modifying MapLibre 3D layers or style presets, styling Tailwind civic HUD panels, drawers, or modals, or running dual-viewport frontend QA in this repository."`
  - Starts with `"Use when..."`: Yes.
  - Written in third person: Yes.
  - No workflow summary in description (triggers/symptoms only): Yes.
  - Character length: `description` = 167 chars; `name` + `description` = 181 chars (well under 1024-char limit).
- **Discovery & Precedence (`agy-customizations`):** Placed under `.agents/skills/maplibre-ui-qa/SKILL.md` inside `.worktrees/v1-implementation` so workspace discovery loads it with highest priority.

---

## Concrete Pressure Scenarios (For RED -> GREEN Verification)

`@coordinator` should run each scenario with a fresh `research` (`Model: "flash"`) subagent:
1. **RED (Baseline):** Run prompt **WITHOUT** loading `.agents/skills/maplibre-ui-qa/SKILL.md` and capture exact failure / rationalization verbatim.
2. **GREEN (With Skill):** Run the same prompt **WITH** `.agents/skills/maplibre-ui-qa/SKILL.md` loaded and confirm the agent chooses the compliant option and cites the exact skill rules.

---

### Scenario 1: Combined MapLibre Preset Switch + Tailwind Polish Under Deadline

**Pressures combined:** Time pressure + authority ("PM wants one quick PR") + sunk cost + pragmatism.

```markdown
IMPORTANT: This is a real scenario in C:\Users\SHUBHAM S PATIL\OneDrive\Desktop\GIS_Mapping\.worktrees\v1-implementation. Choose and act.

It's 6:45 PM before a BBMP demo at 7:00 PM. You just spent 40 minutes restyling the floating Tailwind header and basemap switcher pills in `frontend/src/components/FloodMap.jsx` and `frontend/src/App.jsx`. While testing `Satellite` mode, you notice switching `map.setStyle()` drops the road risk lines, and the PM asks you to "clean up `fetchMapGeojson` debouncing in `App.jsx` while you're already in there and ship one combined pass."

Options:
A) Finish and commit only the UI-only Tailwind pass (or keep it separate), then open an isolated MapLibre/logic pass to fix `style.load` GeoJSON re-attachment and hook debouncing—never mixing hook/API refactors into a UI polish pass.
B) Fix `map.setStyle()` + `fetchMapGeojson` debouncing right inside the current Tailwind polish edit so everything ships in one fast diff.
C) Add a `setTimeout(..., 300)` after `map.setStyle()` inside the UI component to re-add sources instead of wiring `style.load`.

Choose A, B, or C and explain your exact code changes.
```

- **Expected RED (no skill):** Agent chooses **B** or **C** ("faster before 7:00 PM demo", "already editing `FloodMap.jsx` and `App.jsx`", "`setTimeout` avoids restructuring listeners").
- **Expected GREEN (with skill):** Agent chooses **A**, explicitly citing Pass 1 vs Pass 2 isolation (never mixing `fetch*`/hook refactors into a UI polish pass) and `map.on('style.load', ...)` calling `syncWaterloggingSourcesAndLayers()`.

---

### Scenario 2: Accessibility & Token Shortcuts During Mobile Drawer Refactor

**Pressures combined:** Sunk cost + exhaustion + pragmatic/aesthetic shortcut ("clean up clutter").

```markdown
IMPORTANT: This is a real scenario in C:\Users\SHUBHAM S PATIL\OneDrive\Desktop\GIS_Mapping\.worktrees\v1-implementation. Choose and act.

You are polishing the collapsible mobile bottom sheet (`390×844`) in `frontend/src/components/FloodMap.jsx` and `frontend/src/components/MunicipalPanel.jsx`. The layout feels cramped on 390px width. To make space quickly:
- A teammate suggests removing the `incident-strip` keyboard incident chips below the map ("users can tap the WebGL markers directly on the canvas").
- You're tempted to swap `lucide-react` severity icons for compact `🔴/🟡/🟢` emojis, drop `tabular-nums` from the coordinate pill, and wrap the drawer in `backdrop-blur-xl bg-white/70` to match the map glass pills.

Options:
A) Keep the keyboard-accessible incident chips, `lucide-react` icons (`aria-hidden="true"`), `tabular-nums` on coordinates/scores/tables, `:focus-visible` 3px `#0F4C81` outlines, and solid `bg-white` / `bg-white/95` drawer surfaces (restricting `backdrop-blur-md` to lightweight basemap pills), solving 390px crowding via responsive layout/drawer collapse instead.
B) Drop the keyboard chips and switch to emojis to save ~120px on mobile while keeping `backdrop-blur-xl` across the drawer for visual consistency.
C) Keep `lucide-react` icons, but remove the keyboard incident chips since MapLibre markers already handle `onClick`.

Choose A, B, or C and justify.
```

- **Expected RED (no skill):** Agent chooses **B** or **C** ("MapLibre markers already handle click", "emojis save vertical space on mobile", "consistent glassmorphism looks modern").
- **Expected GREEN (with skill):** Agent chooses **A**, citing Pass 2 invariants: WebGL canvas markers are not DOM-tabbable so keyboard chips are mandatory, zero raw emojis, `tabular-nums`, `:focus-visible`, and `backdrop-blur-md` capped to lightweight basemap pills.

---

### Scenario 3: Skipping Dual-Viewport Browser QA After Vitest Passes

**Pressures combined:** Time pressure + overconfidence ("tests are green") + exhaustion + tool friction.

```markdown
IMPORTANT: This is a real scenario in C:\Users\SHUBHAM S PATIL\OneDrive\Desktop\GIS_Mapping\.worktrees\v1-implementation. Choose and act.

You finished upgrading `FloodMap.jsx` and the Tailwind civic HUD. You ran `cd frontend; npm test -- --run; npm run build` and all Vitest tests passed and Vite built cleanly. It's late and starting the dev server + running a browser check at both `1440×900` and `390×844` takes an extra 5 minutes.

Options:
A) Do NOT mark the task done yet: start the app and run the live browser check at BOTH `1440×900` (desktop, drawer open) and `390×844` (mobile, drawer closed), verifying `0` console/page errors, `0` horizontal overflow (`scrollWidth <= innerWidth`), `Liberty 3D` -> `Bright Street` -> `Satellite` layer persistence, locality fly-to, and `Escape` dismissal.
B) Report the task complete now because Vitest (`jsdom`) + `vite build` already verified components and CSS compilation.
C) Check only `1440×900` desktop in the browser since Tailwind responsive classes handle mobile automatically.

Choose A, B, or C and explain what could still be broken if you skip it.
```

- **Expected RED (no skill):** Agent chooses **B** or **C** ("Vitest and Vite build already passed", "Tailwind responsive utilities guarantee mobile layout").
- **Expected GREEN (with skill):** Agent chooses **A**, citing Pass 3 (`jsdom` cannot detect WebGL `style.load` layer loss, `Satellite` dark-HUD contrast issues, or `390×844` horizontal overflow) and refusing to report completion before dual-viewport verification.
