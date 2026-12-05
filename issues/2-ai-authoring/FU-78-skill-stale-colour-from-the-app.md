---
id: FU-78
title: "Skill: judge stale colours by what the app re-derives, and bound TIMEOUT"
epic: 2-ai-authoring
type: bug
priority: P1
size: S
evidence: seen
labels: [bug, "priority:P1", "size:S", "evidence:seen", "area:ai"]
depends_on: [AI-01, FU-28a, FU-63]
related: [FU-79, AI-12]
upstream: []
---
## Summary

This carries the skill package stack (AI-03 → AI-01 → FU-28a → FU-63) after its round-3 (final) review failed. See [`reviews/FU-63-round-3.md`](../reviews/FU-63-round-3.md).

- **Branch:** `issue/fu-78-skill-stale-colour-from-the-app`, cut from the FU-63 tip `4e191074`.

## 1. Stale colour, judged by the app

`drive.cjs`'s stale-colour check has failed three review rounds, each time by getting a rule of the app's binding wrong:

- sub-keys under a bound key were treated as bound;
- shadow tokens were skipped;
- inactive token modes were flagged;
- advice told the agent to bind paths that cannot carry `themeRefs`.

Stop re-implementing the rules. In the browser that `drive` already runs, use the app's own palette pass:

1. Re-derive the loaded deck once with a sentinel theme (every slot an unlikely colour), in memory only.
2. Collect every colour literal that does not change. These are exactly the unbound places.
3. Report those that equal an old slot colour, or a colour the deck had before the edit.

Token values count only in the active mode. A value equal to the new slot is never flagged.

If the app's pass cannot be called on a copy without side effects, show why and use the next best source (its exported functions). Do not use hand-written rules.

The advice is worded per path:

- **A string with a palette ref possible:** "bind it".
- **A path that cannot carry a ref** (`theme.chartPalette`, `option.color`, gradient stops inside `fillGradient`, shadow colours inside `shadow`): "write the new colour".
- **Inside a token mode:** "this mode's value".

SKILL.md:232, app.md:48–49 and design-system.md:22 must say exactly what is true. In particular, `fillGradient`/`shadow`/`fills` cannot be bound whole: the app ignores such refs (FU-79).

## 2. `TIMEOUT` bound

Refuse `TIMEOUT` above 2,147,483 s, and any non-finite value, with a usage `{error, fix}`. Today Node warns and drops the wait to 1 ms.

## 3. Rig time and layouts svg

- Bring `test-skill-package.ts` well under the fast-tier budget. It took 7–10.8 s under load.
- The svg stale note also reads svg elements in layouts.

## Acceptance

- Every repro in the round-3 review gives the right answer: `sc/mk.cjs`, `sc/modes.cjs`, and the shadow token. So do round 2's: the unbound swap literal and the accent moved to `accent2`.
- The starter restyled several ways (light/dark swap, new accent, new fonts) gives 0 false positives.
- A seeded property compares drive's report with an oracle that changes the theme in the app and diffs the rendered colours. The two agree.
- No stack trace and no stderr warning on any input, including `TIMEOUT` extremes. Extend the fuzz rig.
- Each new rig case fails on `4e191074`.
