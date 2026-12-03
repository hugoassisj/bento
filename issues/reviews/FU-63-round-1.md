# FU-63 (the skill package) · review round 1 · FAIL · 2026-12-03

Branch `issue/fu-63-skill-final` at `ce52dd0a` (11 commits over FU-28a `ef4ac1cd`), reviewed as the whole skill package. All five round-3 findings are fixed and nothing from round 2 came back; four new blocking findings. Rigs: agent-docs-facts 147/147, skill-package 600/600 (542/599 on the base), skill-zip 46/46, skill-scripts-browser 37/37 (31/37 on the base). No shell bytes. About 80 statements sampled; 77 hold.

Agent tasks from the unpacked zip:
- **(a)** a 7-slide product update (cream/terracotta/green, Fraunces display; chart, table, timeline, click builds): ~6 calls, ~15k tokens, clean first time, 57 bindings, looked designed.
- **(b)** the starter restyled to dark navy by changing only what gotcha 1 says: ~10 calls, ~30k tokens, 645 → 645 bindings, 7/7 pictures, identity kept; finding 2 left two chart colours coral unflagged; the skill is silent on swapping light and dark (10 starter slides use `tx1` as background and turned light with white text).
- **(c)** a tokenised deck with four component copies in a frame, an svg logo and a password-protected copy: ~12 calls, ~28k tokens; the fifth card worked with the main untouched; the logo replacement worked but meant rewriting the whole `assets` map.

## Blocking

1. **`SKILL.md` ~249–253 is wrong and contradicts `design-system.md` ~151.** It says a picture placed by role into a placeholder takes the slot's id, box, colour, font, `themeRefs` and `fx`, so its builds are lost. In the code (`model.ts` `applyLayout`, `{ ...pic, id, x, y, w, h, rotation, role }`) a picture into a built-in layout's placeholder keeps every key except id, box and rotation: on `image-left`, an image with role `image`, `fx.step: 1` and `radius: 12` keeps `step: 1`. Fixed means saying this, while keeping the "only src, fit, crop and link" rule for an image in the deck's own layout.
2. **`stale-colour` misses an old theme colour written as `rgb()`/`rgba()`** (`drive.cjs` ~194 compares hex strings). Change the starter's accent and fix everything flagged: the "Momentum you can feel" chart keeps area-gradient stops at `rgba(255,158,138,0.35)` / `rgba(255,158,138,0)`, visibly coral, and the report says 0 warnings. Fixed means comparing by RGB channels across `#rgb`, `#rrggbb(aa)`, `rgb()` and `rgba()`, with a rig case.
3. **Raw Node stack traces are still possible.** `inspect.mjs` crashes (~61, ~85, ~42) on decks the app opens: a block with a `null` element or a token set to `null`; and (~90) on a `layouts` entry without `elements`. `splice.mjs` ~37 throws `TypeError` when the block is JSON `null`. `drive.cjs` hit a 30 s boot timeout on the `layouts` case and answered with the generic "Check the arguments". Fixed means each gives JSON `{error, fix}` that names the problem.
4. **The scripts contradict each other for a compact block:** `inspect.mjs` ~32 says to run `node drive.cjs deck.bento.html doc.json`, but `drive.cjs` refuses that deck ("the deck's block holds a compact document"). Fixed means inspect gives drive's advice (copy the empty app and load the JSON into it).

## Notes (should be addressed in the same pass; cheap)

- The skill never says whether a fresh deck should bind its elements to the theme it defines.
- A compact frame rect with no `fill` becomes the editor's yellow `#F7A600` with radius 12; a frame that only lays things out needs `fill: "transparent"`. Say so.
- Light/dark swap: say what to rebind (slide backgrounds bound to `tx1`) when inverting a theme.
- Replacing one asset means rewriting the whole `assets` map: document the cheapest safe way (`splice.mjs` keeping other keys) or add a script verb.
- `stale-colour` ignores colour tokens still holding the old theme colour.
- `app.md` says each finding carries `path`, but it is omitted when absent.
- `plugin.json` is 1.0.6: AI-01 says to bump it, hard rule 10 forbids version bumps in branches; leave it and note it for the maintainer.
- App gaps: a `layouts` entry without `elements` stops the app from booting (FU-68); the chart engine clips the y-axis name at the chart's left edge (FU-69, kernel zone).
