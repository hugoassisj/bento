# FU-70 + AI-09 + AI-09b, round 3 (final): FAIL

Reviewed 2026-12-11: `issue/fu-70-compact-roles-own-keys-unique-ids` at `c8bc6db9`. The 3 new commits are judged against round 2 (`af88a71a`), and the whole branch against AI-09b `9d8a8c67`. Carried by **FU-81**.

## Blocking

### 1. The author's element can keep a layout element's id, and the editor then treats it as that slot (regression from round 2)

**Where:**
- `slides/src/compact.ts` `resolveIds` ranks layout elements after all author elements, and the first in that order keeps the id. The 2026-12-05 DECISIONS entry says the same. That ordering came from the orchestrator's round-2 guidance, and it was wrong.
- The editor finds slots by layout id in three places:
  - `model.ts` `applyLayout` (byId, ~:1592);
  - `editor.ts:2368`;
  - `editor/canvas.ts:1089–1094` (`framedPlaceholderAt`).

**Apply layout deletes the author's element.** With real mouse on the built file, the branch passes 7/10 and round 2's shell 10/10.
- title-content with a picture `id:'ltc-title'` written before `{role:'title'}`: the picture is deleted.
- stats with an author frame `lst-row` and a child: the frame is deleted, and the child lands between the stat columns. This is round 1's finding 2 again.
- two-col with a shape `l2c-left`: the shape is deleted, and the left column is left empty.

**The AI-09b double-click shortcut stops working in the renamed row.**

**Morph:** the renamed title no longer morphs, and the other slide's title now pairs with the picture. The note says only the first part.

**Fixed means:**
- Layout and `like` elements keep their own ids.
- An author element that carries one of those ids is renamed.
- References the author wrote still resolve in written order among the author's own elements. So the author's frame keeps its children, and a line from the picture stays on the picture.
- Rig cases cover Apply layout (the same layout and another one) and the double-click.

### 2. `like` furniture copies a layout's own item frames (inherited from AI-09b + FU-38, also on `9d8a8c67`)

**Repro:** slides a and b are stats with 3 stats each. Slide c is `like:'b'` with 2 stats.

**What happens:** c gets b's empty `lst-item3` as furniture, and it joins c's own row.
- c shows three columns 257 px wide, the third empty.
- The same slide without `like` closes up to two columns 405 px wide.
- There is no note.

**Cause, in `compact.ts`:**
- The furniture filter (~:1016–1018) copies a layout's own item frames.
- The expansion-reference fallback in `resolveIds` (~:1149) silently rebinds a furniture child to any frame with that id when its own frame was not copied.
- The reviewer's oracle hit this in about 3% of cases.

**Fixed means:**
- A layout's own elements are never furniture.
- A furniture child whose frame was not copied drops its parent (or the frame is copied and renamed), with a note.

## Passed

- **Build and checks:**
  - `tsc -b` clean.
  - `build:single`: 703,794 B, +331 over round 2 and +2,177 over AI-09b.
  - i18n current; ci-registered 2541/2541; anchors 89/89; modelkeys and schema current.
- **Quick check:** 72/1. The failure is `test-embed.ts` (FU-77), which passes alone.
- **The three rigs:** 3/3. `test-slides-compact-layouts.ts` took 9.5 s under load 18–21 and is flagged over the quick budget.
- **New rig cases fail on the parents:**

  | Rig | `9d8a8c67` | `af88a71a` |
  |---|---|---|
  | node | 134/211 | 193/211 |
  | agent-decks | 134/140 | 139/140 |
  | browser | 2 failures, then a timeout | 56/59 |

- **The reviewer's own oracle, written from the DECISIONS text alone:** 15,000 generated slides, 0 disagreements once one rule is added: a reference never names its own element. That rule is unstated but sensible.
- **Earlier tools:**
  - `gen.ts` 6,000: all hold.
  - `fu72.ts` 1,560: 0 bad.
  - `prop.ts` 2 × 20,000: all hold.
  - `br1`–`br4` pass.
  - `br5` 6/8: its two failures are the outdated assertion, and count as passing by outcome.
- **FU-72 and prototype-named roles through `loadDoc`:** 28 combinations, no throw, truthful notes.
- **Save and reopen** in shells built from `main` and from `v1.3.0`: model and rendered boxes identical.
- **Hard rules:** clean.

## Notes

- DECISIONS and AGENTS.md should say that a reference never names its own element.
- `like` furniture whose id the slide already carries is skipped silently. This is FU-38's rule, and the new DECISIONS rule does not mention it.
- The "N references follow it" note also appears when there were several candidates.
- A gate note after expansion carries the expanded index, not the written one (`/elements/6/layout` for element 0).

Scripts are in the run's scratch folder `agents/rev3-fu70/` (`oracle.ts`, `apply.ts`, `furn*.ts`, `b1`–`b7.mjs`).
