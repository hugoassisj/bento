# FU-28a (with AI-01) · review round 3 (final) · FAIL · 2026-12-03

Branch `issue/fu-28a-skill-accuracy-pass` at `ef4ac1cd` (with FU-34 merged). Every round-2 finding, the zip criterion and the partial checklist items are fixed; five new blocking findings. Under the three-round rule the branch is now **carried** by FU-63, cut from this tip.

Rigs (no cache): agent-docs-facts 147/147, skill-package 529/529, skill-zip 46/46, skill-scripts-browser 28/28 (6/28 on the base); the package and zip rigs now run in the quick check. No shell bytes. About 80 statements checked against the code: two wrong (findings 1 and 2), one imprecise.

Agent runs from the unpacked zip only: (a) a 6-slide deck from a brief on a navy, serif theme: ~6 calls, ~22k tokens, 61 bindings kept, looked designed; (b) two slides added to the starter plus a retitle: ~8 calls, ~35k tokens, 0 new findings, 7/7 pictures, component copy correct; (c) a tokenised deck with a component, a frame and pictures, accent changed and a card added: ~10 calls, ~30k tokens, lost the svg mark (finding 1), no lost bindings.

## Blocking

1. **The svg asset format is wrong in the skill** (`SKILL.md` ~51–53 says assets are "data URIs"; ~286 gives `svg | markup or asset`). The code (`model.ts` ~487, `render.ts` ~154) wants a bare key whose value is raw `<svg>` markup. A data URI under the key draws the URI as text; `"asset": "asset:dot"` draws nothing; `drive.cjs` reported 0 findings for both. Fixed means stating the bare key and raw markup, contrasted with `image` `src: "asset:<key>"`.
2. **Images with a role are not always removed** (`design-system.md` ~137, `SKILL.md` ~245): on a layout with no body slot (`title`, `section`, `quote`) the image is kept at the default frame (340, 210, 400×300) and the report says so. Also the stacked ids skip numbers (`ltc-body-5` after a removed chart), so the `<slot>-2`, `<slot>-3` description is not exact.
3. **`inspect.mjs` and `splice.mjs` fail with raw Node stack traces**, not JSON naming a fix, for a compact document, a password-protected deck, a file with no block and an unparseable block; `drive.cjs` prints plain text for a missing deck and a bad `MARGIN`.
4. **Changing the accent leaves stale colours and the skill says nothing**: following gotcha 1 leaves `theme.chartPalette` and chart `option.color` in the old colour, and validate stays clean (the epic's trial failure 10). Fixed means one sentence naming those copies.
5. **Adding a card to a frame of component copies spills text out of the cards, unflagged.** `frames.md` says to set each text child's `w` to the frame's share; `design-system.md` says not to edit a main unasked, and `w` follows the main. The skill must resolve the two.

## Notes

- `inspect` gives no element ids, so an agent has to dump raw JSON; the baseline report on the starter is ~7 KB of pre-existing findings (offer a baseline/diff mode).
- `drive.cjs` names pictures by show order without mapping them to slide ids.
- App gaps: `validate` does not flag a child wider than its frame (FU-64) or an svg asset that cannot render (FU-59).
