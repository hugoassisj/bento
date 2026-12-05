# FU-71, round 1: FAIL (two blocking findings)

Reviewed 2026-12-05: `issue/fu-71-patch-refuses-moving-writes` at `d79b04d5`, over FU-48 `2a447ed2`.

FU-48's round-3 blocker is fixed. Both `p12.mjs` writes are refused, and each refusal names the element, the connector and the way out. The deck is unchanged and no undo step is made; on `2a447ed2` both writes reply ok and are not kept. Nothing from earlier rounds came back.

## Blocking

### 1. The advice goes round in a circle when a frame holds two connectors

**Where:** `slides/src/ops.ts:1219-1236` `stillMoving` (the branch at :1228), and `docs/agents.md:454-455`.

**Repro** (real input):
1. Select three shapes and two connectors, then press Shift+A.
2. `set 20/<frame> {w:900}` is refused, with "take 20/cl out with "parentId": null first".
3. `set 20/cl {parentId:null}` is refused with the same advice, which is the op just sent.
4. `set 20/cl2 {parentId:null}` is refused, and its advice points back to `cl`.
5. Deleting `cl` is taken, but the deck still moves, and the next refusal names `cl2`.

Only taking both connectors out in one patch works, and nothing says so.

**Fuzz:** in the reviewer's node fuzzer, all 36 failed follow-throughs of the advice are this case. With one connector, 180 of 180 worked.

**Docs:** they say "That op is taken, and the slide then settles". That is false here.

**Fixed means:**
- The advice names every connector that has to leave the frame, as one op list.
- The refusal of an op that is itself a way out does not repeat itself. Either take it partially with a truthful note, or refuse naming the rest that must go in the same patch.
- The docs say so.
- A rig case covers two connectors.

### 2. On a deck that keeps moving, `findings` describe a state the deck never holds

**Where:** `ops.ts:1344` (`cand = done.doc`) and `ops.ts:1391` (`validate(cand)`).

**Cause:** `settleDeck` runs the cycle about 13 passes ahead, while the live deck gets one.

**Repro:**
- After Shift+A, run `patch([{op:'notes', slide:3, text:'x'}])`.
- The reply reports "out-of-canvas" for the frame (x 184-1456), `rb` and `cl` on slide 20, as introduced by this patch.
- The stored frame is w=856 and spans 184-1040, inside the canvas.

**Scope:** this happens on every patch, wherever it writes. In the node fuzzer, 1,339 of 1,479 committed patches on cycle decks reported findings untrue of the stored deck. `base` does the same, but this branch owns the promise that the reply is the settled deck on moving decks.

**Fixed means:**
- Findings and `fixed` are judged without the elements that kept moving, or on the deck the store really holds.
- A rig case covers it.

## Passed

- **Commands:**
  - `tsc -b` clean.
  - `build:single`: 713,905 B, +418 over `2a447ed2` and +19,148 over `main`.
  - i18n, ci-registered 2543/2543, anchors 89/89, modelkeys and schema pass.
  - Quick check: 37/37 (`--no-cache`).
- **Rigs** (`--only`):
  - ops 213/213, sweep 4/4, browser 92/92.
  - On `2a447ed2`: ops 205/213, browser 88/92 (the new cases fail).
- **Timing:** ops alone, back to back, took 7.6/7.3 s against 7.8/6.6 s on the base. The same cost.
- **Acceptance criteria:** all met except as above.
- **"ok means taken":** no exception found. These are all taken and kept:
  - `move`;
  - `delete` of a moving or static child, and `delete` of the frame;
  - `remove`;
  - `frame layout {hug:false}` and `{dir:'col'}`.

  `add … from` a cycling slide is refused, with the original's way out.
- **Browser fuzz** (round-3 fuzzer): 500 chained patches, 0 real failures, 34 two-page agreements.
- **Node fuzz on cycle decks** (one or two connectors, nested hug frames, cycles on two slides): 2,404 applied ops read back. Of these, 70 wrote elements that were already moving; 0 failed.
- **Example 1:** returns 12 findings, as the docs now say.
- **`outline: true` on a cycling deck:** true. Its lines carry no geometry, and the reply matched the stored outline.

## Notes (FU-60, outside this branch)

- Undo and redo on a cycle deck are byte-exact except for the cycle elements, which the derive pass moves one step. A hand edit does the same, on base too.
- Two pages on a cycle deck disagree only on the cycle elements, and agree after the way out. The same on base.
- The one-ended connector into a hugging copy frame (`5/kf-l2` into `c-10`) no longer cycles on this tip.

Probes are in the run's scratch folder `agents/rev1-fu71/` (`probe/p20.mjs`–`p25.mjs`, `node/fz.ts`, `node/t1.ts`).
