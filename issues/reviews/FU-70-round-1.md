# FU-70, round 1: FAIL (two blocking findings)

Reviewed 2026-12-04: `issue/fu-70-compact-roles-own-keys-unique-ids` at `2dee0580`, judged as what it adds over AI-09b `9d8a8c67`. It carries AI-09 + AI-09b and folds in FU-72. Timings were taken at load 19–26 on 4 cores.

## Blocking

### 1. FU-72 notes can contradict the result, and content can be lost

**Where:** `slides/src/compact.ts` `textKeys`, lines 815–830, plus the html-wins rule at :984 and in `useCopies`.

**Cause:** the html check runs before `md` is coerced. So a number in `md` does not count as "the other key holds the text".

**Case A.** `{role:'title', html:null, md:5}` comes out as an empty title.
- The `md` note still says `md is the number 5; it is written as the text "5"`.
- The empty html set at :830 beats `md` at :984.
- The same happens inside a `use` → `over`.

**Case B.** `{html:true|false|{}|[], md:5}` shows "5", but the html note says `left out (an empty text)`.

**Frequency:** the reviewer's generator hit this in 286 + 47 of 6,000 cases.

**Fixed means:**
- In A, the md text is used, or its note says that it gives way.
- In B, the html note says the `md` beside it is used.
- A rig case for each.

### 2. An author frame's children are moved into a layout's own frame

**Where:** `compact.ts` `uniqueIds`, :1092–1097 (the `frameOnly` rule).

**Repro:**
1. Make a `stats` slide with stat1/stat2.
2. Add `{type:'shape', id:'lst-row', layout:{dir:'row',…}}` and two texts with `parentId:'lst-row'`.
3. The author's frame is renamed `fa-shape-9`. Its children stay on `lst-row`, which is now the layout's Statistics row.

**Result in the editor:**
- The two texts sit between the stat columns.
- The stats are pushed sideways.
- The author's frame is empty.

**Why it blocks:** the note reports "2 references … still mean the first". But the author wrote both the frame and the children and never wrote the layout's frame, so the outcome is wrong.

**Same effect:** a connector from an author picture `id:'l2c-left'` lands on the left column, also reported.

**Fixed means:**
- When the element that kept the id was placed by the layout (or by `like`), and exactly one author element carries that id, the author's references follow the author's element.
- At minimum, an author child never joins a layout frame.

## Passed

- **Commands:**
  - `tsc -b`: clean.
  - `build:single`: 702,932 B (+1,315 over AI-09b).
  - i18n current; ci-registered 2539/2539; anchors 89/89; modelkeys and schema current.
  - Quick check 72/0.
- **The three rigs:** 3/3. On `9d8a8c67` they fail: node 132/187, agent-decks 134/139, browser 52/56.
- **Prototype-named roles:**
  - One note each, and the text is kept.
  - Prototype names elsewhere (layout, like, use, tokens, slots, theme keys, deck layouts): no throw, no leaks.
- **Unique ids:**
  - Round-3 `prop.ts`: 40,000 cases, plus 5,000 in editor mode (4,441 compared with Apply layout). All hold.
  - The reviewer's own generator: 6,000 multi-slide decks with connectors, frames, comments and every html/md/text type, 2,000 of them through the loader. No duplicate ids, no `duplicate-id`, no throws. Only finding 1 failed.
- **Editor flows, real input:** 18/18.
  - Two-col delete leaves the text, and undo works.
  - Frame drag.
  - Apply layout ×2 with exact undo.
  - Copy compact JSON → Replace keeps the ids.
  - Save and reopen.
- **1.3.0 shell** (built from `v1.3.0`): 0 model differences. The old-shell replays pass 4/4 light and 4/4 dark at 4:3.
- **FU-72:** 504 slides (every role and layout × html/md/text × 12 JSON values) through `loadDoc` and Replace. No throw, one note per key. Only the two combined cases in finding 1 break.
- **Wording:** fixed. AI-09/09b regression replays (fu67 3/3, apply 4/4) pass.
- **Hard rules:** clean.

## Notes

- **Re-measure change:** a donor carrying the slot's id now overflows exactly like the no-id path, with matching validator findings. On the base those boxes grew but still overlapped their neighbours, with 0 findings. Consistent; slot fitting belongs to AI-10. Not blocking.
- **Rig time:** `test-slides-agent-decks.ts` went from 0.17 s to 7.8 s CPU. Bound the quick run (move the 5,000 cases to the sweep tier, with a few hundred in quick), so it fits the fast tier.
- **Outside scope:**
  - A connector to a role-placed element's own id is left dangling with no note. This predates FU-70; folded into the fix if cheap.
  - Chart + figures at 4:3: each stat overlaps its label. Same on the base.

Scripts: the run's scratch folder `agents/rev1-fu70/` (`gen.ts`, `r1.ts`, `br1.mjs`–`br4.mjs`).
