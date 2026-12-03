# FU-48 (with AI-07) · review round 1 · FAIL · 2026-12-03

Branch `issue/fu-48-patch-frame-set-kept` at `35a534b6` (over AI-07 `001dc82d`). AI-07's round-3 blocker is fixed: all four repros are refused, nothing changes, and every piece of advice works verbatim. Four blocking defects and one speed finding remain. Shell 711,705 B (+16,948 B over `main`; FU-48 itself +452 B).

- Advice sweep: 1,580 geometry writes over the starter and a tokenised deck (deck layout, component with copies in frames, a state, a hidden slide, nested, hug, grid and wrap frames, connectors): 1,202 kept, 378 refused with advice, 440 advice applications all ok, kept and undone exactly.
- Independent fuzzer in the browser: 1,800 patches, 4,487 ops, all 12 verbs, 1,009 chained. 1,242 applied ops checked true in `read()`. Zero failures on: refused-but-changed, undo history touched, dry run differing, undo not byte-exact, hash ≠ `stats().hash`, a committed patch that changed nothing, untargeted theme/token/layout/font/asset/docId/collab change, untargeted main change, binding lost inside the same patch, throws. One failure class: redo not exact (finding 1).

## Blocking

1. **After some patches the deck does not settle, and later patches change things their replies never mention.** `ops.ts` `patchDoc` runs the derive pass once (~1158–1166), and no note covers bindings the derive pass drops.
   - Starter: `set 17/sd-tile-a {radius:"$radius.lg"}` replies ok; copies `sd-tile-b`/`sd-tile-c` are left with radius 20 but still bound to `$radius.md`. The next patch, `notes 1`, replies ok with no note and drops both bindings.
   - Tokenised deck: `set 5/kf-l2 {parentId:"5/c-10"}` (a one-ended connector into a hugging copy frame) replies ok; each later unrelated patch grows c-10 (292 → 412 → 485) and turns copy members' x/y/w into overrides.
   - Branch-side fix: settle the candidate to a fixed point (derive until nothing changes, with a bound), refuse ops that do not settle, and note every binding the settled deck lost that no op wrote. The derive non-fixed-point itself is a separate app follow-up (FU-60).
2. **Placement in a frame is not read back for `add … elements` or `insert … use`** (`ops.ts` ~838–855 and ~678–714 never record keys). `add {elements:[frame, text parentId x:700 y:400]}` stores 320/100, replies ok with no note, and orders the frame differently from the array. `insert {use:"Feature card", parentId:"17/sd-cards", x:5, y:600}` stores 942/228 with no note. A plain `insert` notes the same thing, and `docs/agents.md` promises that note.
3. **Some refusals give no way forward** (`ops.ts` ~1110, ~1115). Editing a main and a copy's own text in one patch (`edits 4/kc-head` + `edits 4/c-7`) is refused with "the deck keeps …"; so is setting a main's and a copy's fill together; `set rotation` on a connector gets the same bare refusal. Fixed means a write to a copy's field is recorded as the copy's own (as `texts` already does), and every refusal carries advice.
4. **ok, committed: false, and the op not marked `unchanged`** when the sanitizer normalises a write back to what is stored: send `edits 3/sd-title "  spaced  "` (or `"\tTab"`) twice. `unchanged` is computed before the gate (`ops.ts` ~543), contradicting the `PatchReport` comment (~1038) and the docs ("an op that is already true replies `unchanged`").
5. **Test speed:** `test-slides-ops.ts` takes 6.1–8.4 s alone and 9.8 s in the quick check, which names it as too slow on every run. Its two sweeps (~713 and ~763–804) take about 2.9 s. Fixed means moving them into a full-tier rig (or behind `PATCH_FUZZ`) with the reason written in `scripts/lib/test-tiers.mjs`, so the quick-tier rig runs under 5 s.

## Notes

- Size is justified. Further trims a maintainer would ask for: the verb alias map, the `alreadyApplied` retry memo in `patchstore.ts`, the remaining two-clause refusal prose.
- `outline({find:'revenue'})` prints "nothing matches" on the starter (the docs example could use a word that exists).
- Outside scope (`main`): `loadDoc` silently drops a whole table that has no `columns`, or a line missing defaults, with nothing in `dropped` (FU-61).
- Commit `23bfd552` still says "live session" (squash when proposing).
- Not checked: two real collaborators; the font-load refit.
