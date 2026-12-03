# FU-48 + AI-07, round 3 (final): FAIL (one blocking finding)

Reviewed 2026-12-03: `issue/fu-48-patch-frame-set-kept` at `2a447ed2`, one commit over round 2's `659a3c12`. FU-48 round 2's three blockers and its rounding note are fixed, and nothing from earlier rounds came back. The `mainSig` change is safe for files going back to older shells. Carried by **FU-71**.

## Blocking

### Writes to elements that were already moving before the patch are taken unchecked

- **Where:** `slides/src/ops.ts:1311`, plus the `still.has(...)` skips at :1234 and :1215.
- **How to reach it:** with real input, select two shapes and the connector between them and press Shift+A. The new hug frame grows by 32 px on every commit, a derive cycle in the FU-60 family.
- **What the patch does then:**
  - `set 20/<frame> {w:900}` replies ok and committed with no note, but the deck holds w=856.
  - `set 20/cl {w:50}` replies ok, and the deck holds 82.
- **Why it blocks:**
  - It breaks "ok means taken" and the `docs/agents.md` promise that the reply is the settled deck.
  - On `659a3c12`, every patch on such a deck was refused instead.
- **Repro:** `agents/rev3-fu48/probe/p12.mjs` in the run's scratch folder.
- **Fixed means:** an op that writes a key on an element in the pre-patch `moving` list is refused, with advice naming the cycle. For example: "20/cl keeps moving before this patch (a connector in frame F): take it out with `parentId: null` first". At minimum the reply notes it. An unchecked ok is never acceptable. Add a rig case for this repro.

## Round 2 fixes confirmed

- **Settling:** after Shift+A on a connector plus one shape (three variants), these are all taken and the next patch moves nothing:
  - notes and edits;
  - frame `x` and `gap`;
  - connector fill;
  - `insert` into the new frame.

  Refusals name the element, and advice numbers are rounded.
- **Key order:** a patch and the same hand edit give identical slide JSON and hash in 5 of 5 cases. Two pages on one deck stayed identical through 112 checks.
- **`add … from`:**
  - `elements` join the duplicate;
  - a frame takes its children in order, with a note;
  - a taken id is refused;
  - `from` + `layout` is refused by name.

## `mainSig` and older shells: safe

- **Opening old decks on the branch:** decks saved in `main`'s shell were the starter, and a hand-built deck with a copy override, a copy member moved alone, and main fill and label edits. Opened on the branch and saved untouched:
  - only `component.sig` changes;
  - the deck is not marked dirty and no undo step is created.
- **Hand edits on the branch:** overrides survive, untouched copies follow, and the result matches `main` except for sigs.
- **Going back to older shells:** branch-saved files open in `main` and in the 1.3.0 fixture with 0 diffs against the originals. Those shells write their own sigs back, and a later main edit there is followed correctly.
- **Mixed versions on one deck:** a branch page next to a `main` or 1.3.0 page stays in agreement. Sigs differ by version but never cost an override.

## Fuzzer (in the packaged shell)

- **Scale:** 1,680 chained patches (3,863 ops) using all 12 verbs plus junk, in partial mode. Decks: the starter, and a tokenised deck with grid, wrap and nested copy frames, connectors in frames, states and a hidden slide.
- **Outcomes:** 911 committed, 743 refused, 26 ok with nothing to commit; 1,547 applied ops were read back.
- **Failures: none on any of these invariants:**
  - a refusal or dry run changes the deck, or a dry run differs from the real run;
  - undo or redo is not byte-exact, or the hash differs from `stats().hash`;
  - theme, tokens, layouts, assets or `docId` change, or an untargeted main changes;
  - a binding is lost without a note;
  - the next patch moves anything else, or the two pages disagree.
- **Fixed point:** all 92 dumped decks were at a fixed point in node.

## Commands

- **Build and checks:**
  - `tsc -b` is clean.
  - `build:single` gives 713,487 B: +475 over `659a3c12`, +18,730 over `main`.
  - i18n, ci-registered 2543/2543, anchors 89/89, modelkeys and schema: all pass.
- **Quick check:** passed twice. `test-slides-ops.ts` took 5.8 s, then 4.1 s; alone it takes 3.3 s (2.6 s on the base).
- **`--only` runs:**

  | Rig | Branch | Base |
  |---|---|---|
  | ops | 199/199 | 191/199 (the 8 new cases fail) |
  | sweep | 4/4 (17.7 s, full tier) | 3/4 |
  | browser | 84/84 | 82/84 |

## Notes

- The three `docs/agents.md` examples work verbatim. Example 1 returns 12 findings (true morph and count-up warnings on the duplicate slide), but its text reads as if the result were clean. Fix the wording.
- Commit `23bfd552` says "live session". Settle at squash time; no history rewrite.
- The derive cycle behind the blocker belongs to FU-60 (shipped, on `main`). Fix it on its own branch from `main`.
- **Not checked:** the refit after fonts load; two real machines.
