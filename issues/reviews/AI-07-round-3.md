# AI-07 · review round 3 (final) · FAIL · 2026-12-03

Branch `issue/ai-07-outline-patch-stats` at `001dc82d`. One blocking finding; every acceptance criterion is met and all five round-2 blockers are fixed. Under the owner's three-round rule the branch is now **carried**: the fix below goes on a follow-up branch cut from this tip (FU-48).

Measured: shell 711,253 B vs 694,757 B on `main` (+16,496 B). `test-slides-ops.ts` 163/163, `test-slides-patch-api-browser.mjs` 70/70. Starter outline 14,780 B. A retitle is 2 calls, a 61 B patch and a 145 B reply.

Fuzzer: 900 patches, 2,749 ops, on the starter deck and a tokenised deck with a deck layout, a component, states and a hidden slide; half the runs chained. 1,585 applied ops checked against `read()` after the derive pass: **9 failed, all the class below**. Zero failures on: nothing changed when `ok: false`; one undo restores byte for byte; no theme, token, layout, font, asset or `docId` change; no untargeted component-main change; no binding vanished without a note; reply hash equals `stats().hash`; dry run equals the real run; no throws. 233 hostile payloads through every text and markup verb: nothing ran, no network, no prototype pollution.

## Blocking

1. **Moving or resizing an element that an auto-layout frame lays out replies ok, but the deck does not keep it** (`ops.ts` `set` ~628–654; `patchDoc` ~1115–1125 checks frame order only after `parentId`/`at`).
   - `set 3/sd-stat-2 {w:414}`: `ok`, `committed: true`, the deck keeps w=352, and an undo step is created that changes nothing.
   - `set 1/sd-hint {y:480}`: y stays 630. `set 9/sd-btn-label {y:10}`: y stays 592.
   - `set 17/sd-card-1 {x:10}`: x becomes 96, the card moves to the first slot and the main to second, with no note.
   - Fixed means: after the derive pass, compare each key an op wrote with the derived deck; refuse it with advice ("frame X lays this out: use `at`, `sizing`, or `parentId: null`"), or apply it and note the new slot. Add rig cases for all four repros.

## Notes (not blocking)

- In a refused patch, ops that would have passed appear in neither list. `docs/agents.md` describes this correctly; the `ops.ts` reply comment (~1027) and the DECISIONS entry say every op is in one of the two lists. Make them agree.
- The refusal for a fully bound `pad` suggests writing `{"layout.pad": {…}}`, which is itself refused.
- The docs say text and code over 20,000 characters are refused, but `set {content}` and `set {html}` store 30,000 whole (nothing lost). Make docs and code agree.
- Setting a main's colour without ` /a` also flattens its copies; the note names only the main.
- `stats().outlineBytes` counts characters (14,544), not bytes (14,780).
- Commit `23bfd552` says "live session" (pushed before round 2; squash when proposing).
- Economy: "change the accent everywhere" is impossible through `patch()`, which locks the theme; it takes a 151 KB `read()` and a 152 KB `loadDoc` (AI-13's job). A two-column slide added by built-in layout comes out off-system (AI-08 / F-01).
- Size is justified (about 200 B per edit instead of 150 KB each way, real undo, a collaborator's edits survive). Two safe trims: shorter refusal and note prose in `ops.ts` (~1.5–2.5 KB), and dropping `stats()` extras beyond the issue's list plus outline paging (~0.5–1 KB).
- Not checked: two real collaborators; the re-fit after fonts load.
