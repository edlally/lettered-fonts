# Lettered engine — quick start (30 seconds)

**What it is:** the headless WebGL2 engine behind the Lettered ring: a visitor's word becomes a ring *made of the letters themselves*, path-traced live, with a stress heat-map, automatic structural bars and a watertight castable STL export. The website in `../..` (see its README) loads it and drives it; this folder is the engine only. Business context: the owner (bench jeweller) casts and finishes the rings.

**Read `HANDOFF.md` first.** It documents every module, formula, unit, the engine API (§10), tests and the hosting workflow.

```
python3 build.py          # engine.js + mod/m1_util + mod/m7_struct + fonts, inlined into dev.html  ->  index.html (dev harness)
open index.html           # full-window ring; drive it from the console:  __lettered.api.set({text:'LOVE', metal:'rose'})
```

- Edit `engine.js` and `mod/*.js` only. Never edit `index.html` or the site's `public/engines/lettered.js` (both generated).
- The ring's SDF exists in 2 hand-synced copies (`FS_PT` in engine.js, `makeSDF` in m7) + constants in the STL worker string — change all together (HANDOFF §5.2).
- Bump `ENGINE.version` (engine.js) and the site's `version` in `lib/rings/lettered.ts` together whenever geometry changes.
- Tests: `tools/*.py` (Playwright + Chrome with SwiftShader); see HANDOFF §12.
