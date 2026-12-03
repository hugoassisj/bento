# FU-48 (with AI-07) · review round 2 · FAIL · 2026-12-03

Branch `issue/fu-48-patch-frame-set-kept` at `659a3c12` (over AI-07 `001dc82d`). All five round-1 findings are fixed and nothing earlier came back; three new blocking defects. One round left under the three-round rule. Shell 713,012 B (+18,255 B over `main`). Ops rig 190/190 in 3.3 s (181/190 on `35a534b6`); sweep rig 3/3 in 11.3 s, registered and tiered full with its reason; browser rig 81/81.

- 38 hand-built variations (tokens on mains with copies, nested copies, connectors with one or two ends in frames, adds with nested, wrap and grid frames, `insert use` into grid, wrap and copy frames): every committed case settled, the next patch was clean, undo exact.
- Independent fuzzer in the page: 2,000 patches, 3,602 ops, all verbs, chained, on the starter and a deck with 2 components, 66 copies in row, grid, wrap and nested frames, a copy inside a copy's frame, 2 states, a hidden slide and connectors. 1,096 committed, 882 refused, 22 unchanged; 1,396 undo/redo byte checks, 1,096 next-patch probes, 1,096 fixed-point checks: **zero failures**.
- The live-deck settle cannot change a deck without an undo path (the extra passes run after the commit's checkpoint; undo byte-exact, redo lands on the settled deck). In a two-page test a concurrent edit survived a patch.

## Blocking

1. **A deck that only seems unsettled refuses every patch** (`ops.ts` ~1130–1132 `settle()`, `unsettled()` ~1138): `settle()` trusts derive's "changed" flag, which stays true when nothing changes. With real input, select a connector and a shape and press Shift+A: from then on every patch is refused, including `notes 5` ("the deck does not settle… place it outside the frame"), though the deck's JSON is stable. Regression against `35a534b6`. The per-op search that follows is quadratic (a 341-op patch takes 7.2 s, against 243 ms). Fixed means judging settling on whether the JSON changes, never blaming ops for a deck that did not settle before the patch, naming the element in the refusal, and a rig case.
2. **Collaborators' copies disagree after a patch** (`ops.ts` ~940/965): the rebuilt element is stored with `type` before `id`, and `mainSig` (`components.ts` ~65) depends on key order. Two pages on one deck: the same text edit by hand leaves `sig` and `stats().hash` equal on both; made by patch, they differ and stay different. Fixed means touched elements keep their stored key order (better: make the signature independent of key order, which also fixes FU-01), with a two-page rig case.
3. **`add … from` silently drops `elements` and `layout`** (`ops.ts` ~827–846): `{op:'add', after:2, from:17, elements:[…]}` and `{…from:5, layout:'two-col'}` reply ok and committed with the elements missing and the layout ignored, no note. Fixed means honouring them or refusing them.

## Notes

- Advice prints raw floats ("at 442.3055045729144"): round to the deck's precision.
- In the two-page test, an undo also reverted the other page's concurrent edit: store-wide snapshot undo, a known trade-off on `main` (README "undo during live collab is snapshot-based").
- Commit `23bfd552` still says "live session" (squash).
