# FU-70, round 2: FAIL (two blocking findings, one a regression from round 1)

Reviewed 2026-12-05: `issue/fu-70-compact-roles-own-keys-unique-ids` at `af88a71a`. The 5 new commits are judged against round 1 (`2dee0580`), and the whole branch against AI-09b `9d8a8c67`.

## Blocking

### 1. A reference to the author's own slot element goes to another element with the same id (regression)

**Where:** `slides/src/compact.ts` `uniqueIds`. `authorHolders` is built at :1131–1132 and `target` at :1150–1152.

**Cause:** `authorHolders` counts only output objects that are the author's own objects. An author element that filled a slot (tracked in `track.became`) has its id but is never counted. So "the first they wrote" skips it.

**Repro A: `title-content`.**
- Input:
  - `{role:'title', id:'ltc-title', html:'THE TITLE'}`
  - `{type:'image', id:'ltc-title', …}`
  - a line `from:{el:'ltc-title'}`
  - a comment on `ltc-title`
- Result: the line and the comment both move to the picture (`a-image-3`), and the note says they follow it.
- In the real editor the line sits inside the picture and the comment badge is on the picture.
- Round 1 kept both on the title.
- The same happens with:
  - a second body `id:'ltc-body-2'` next to a shape `ltc-body-2`;
  - a two-col left column `id:'l2c-left'` with a comment, next to a picture `l2c-left`.

**Repro B: `stats`.**
- Input: `{type:'image', id:'lst-row'}` and a text with `parentId:'lst-row'`.
- The only frame with that id is the layout's row, but `target.parentId` falls back to the picture.
- Load then strips the parentId (`layout.ts:177`). The text ends up free, on top of stat 1's label, and the note claims it "follows".
- Round 1 put it in the row, with a "still means the first" note.

**Fixed means:**
- An element that filled a slot counts as an author holder, in the order it was written.
- A frame child follows only a frame.
- A rig case for each.

### 2. A slot filler's id still used by another element: references land on the other one silently

**Where:** `slotIds`, :1093. `present.has(own)` makes it skip.

**Repros (no note in any of them):**
- `{role:'title', id:'hd'}`, a shape `id:'hd'`, and a connector to `hd`.
  - The connector goes to the shape.
  - A plain deck with the same two elements keeps the first one and writes a note.
- `{role:'title', id:'ltc-body'}`, a body, and a connector to `ltc-body`.
  - The connector goes to the layout's body.
- A slide `like:'a'` with `{role:'body', id:'band'}` and a connector from `band`.
  - The connector goes to the `like` furniture `band`, which is exactly the case the new rule says should yield to the author.

**Fixed means:** the DECISIONS rule (follow the author's first-written element) is applied here too, or a note says which element the reference stayed on.

## Passed

- **Commands:**
  - `tsc -b` and `build:single` pass; i18n current.
  - ci-registered 2541/2541; anchors 89/89; modelkeys and schema current.
  - Quick check: 73/0.
- **Rigs:**

  | Rig | Branch | On `9d8a8c67` | On `2dee0580` |
  |---|---|---|---|
  | node | 200/200 | 134/200 | 189/200 |
  | agent-decks | 140/140 | 134/140 | 138/140 |
  | browser | 57/57 | fails, then crashes | 56/57 |

- **Timing (alone):** agent-decks takes 1.1 s at 400 cases, and 7.7 s at `CASES=5000` in the sweep.
- **Round 1 fixes:**
  - FU-72: a 14 × 14 matrix of JSON types in `html` × `md`, in a slot, free text, a role-only text and `over`: 1,560 cases, 0 bad (248 bad on `2dee0580`).
  - The author's frame keeps its children.
- **Earlier generators:** round 1's `gen.ts` (6,000 cases) holds. Round 3's `prop.ts` (2 × 20,000, including prototype-named roles) holds.
- **Editor flows:** `br1`–`br4` pass (3/3, 13/13, 18/18), and `br2` ran clean. The 1.3.0 shell reads saved slides with 0 differences.
- **`use` copies** clashing with a slot keep a truthful note.
- **Hard rules:** clean on 38 commits.
- **Bytes:** 703,463 B, +531 over round 1 and +1,846 over AI-09b.

## Notes

- Two cases are resolved by the stated rule, but the note doesn't say they were ambiguous: a picture written before the title, both `ltc-title`; and a picture `ltc-title` with no explicit title id.
- Outside scope: `html:''` with `md:'text'` silently drops the md text. "html wins when both are strings" is already on `main`.

## Approach note for round 3 (the final round)

The reference rules are now three special cases in two passes, and each round has found a hole in a different one. Replace them with one resolver, used for every by-id reference:
- `parentId`
- connector `from`/`to`
- comment anchors

It works like this:
1. List every output element that carries the id, in authoring order. An author element that filled a slot sits at its written position; layout and `like` furniture count after all author elements.
2. A `parentId` considers only frames in that list. Any other reference considers all of them.
3. Take the first candidate. If the list had more than one candidate, write one note that names which element the reference stayed on.
4. Rename every other element.

Scripts are in the run's scratch folder `agents/rev2-fu70/` (`refs.ts`, `refs2.ts`, `refs3.ts`, `fu72.ts`, `br5.mjs`).
