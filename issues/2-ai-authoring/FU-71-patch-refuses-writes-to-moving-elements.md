---
id: FU-71
title: "Agent patch: a write to an element that was already moving is taken unchecked"
epic: 2-ai-authoring
type: bug
priority: P1
size: S
evidence: seen
labels: [bug, "priority:P1", "size:S", "evidence:seen", "area:ai"]
depends_on: [AI-07, FU-48]
related: [FU-60]
upstream: []
---
## Summary

Carries AI-07 and FU-48 after their round-3 (final) review failed ([`reviews/FU-48-round-3.md`](../reviews/FU-48-round-3.md)). Branch: `issue/fu-71-patch-refuses-moving-writes`, cut from the FU-48 tip `2a447ed2`.

## Problem

`window.bento.patch` checks that what it wrote survives the derive pass. Elements that were already moving before the patch are left out of that check: `slides/src/ops.ts:1311`, and the `still.has(...)` skips at :1234 and :1215. They move because of a derive cycle (FU-60).

The result is that a write to one of those elements replies ok with no note, but the deck keeps a different value. That breaks "ok means taken" and the `docs/agents.md` promise that the reply describes the settled deck.

## Reproduce

1. Build the single file and open it.
2. With real input, select two shapes and the connector between them. Press Shift+A. The new hug frame grows by 32 px on every commit.
3. Run `bento.patch('set 20/<frame> {w:900}')`. It replies ok, but the deck holds 856.
4. Run `bento.patch('set 20/cl {w:50}')`. It replies ok, but the deck holds 82.

The reviewer's probe is `agents/rev3-fu48/probe/p12.mjs` in the run's scratch folder.

## Fix

Refuse an op that writes any key on an element in the pre-patch `moving` set. The advice names the element and the cause, and gives the way out. For example: "20/cl keeps moving before this patch (a connector inside frame 20/f1): take it out with `parentId: null` first".

Ops that write nothing to moving elements keep working, as they do on `2a447ed2`.

Also fix the `docs/agents.md` wording of example 1, which reads as clean but returns 12 true findings.

## Acceptance

- Both repro writes are refused, with advice naming the element. The deck is unchanged and no undo step is made.
- A patch that does not touch the moving elements commits, and the next patch moves nothing it didn't before.
- The fuzz invariants from the round-3 review still hold. Extend the existing ops and browser rigs: the new cases fail on `2a447ed2`.
- `test-slides-ops.ts` stays under the quick-check budget.
- `docs/agents.md` example 1 says what it really returns.
