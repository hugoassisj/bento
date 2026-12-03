# AI-09 + AI-09b, round 3 (final): FAIL

Reviewed 2026-12-03: AI-09 at `5b306f98` (over FU-38 `2e3f551f`), and AI-09b at `9d8a8c67` (only what it adds over AI-09). Every round 1 and round 2 finding is fixed. FU-67 reproduces on `main` ("Cons" moves to the left column) and is fixed on both branches. Two new problems block both branches; AI-09b inherits them. Both are carried by **FU-70**.

## Blocking (in AI-09, inherited by AI-09b)

### 1. A role named after an `Object.prototype` member silently deletes the author's text

- **Where:** `slides/src/compact.ts`. `layoutRoles` builds a plain `{}` (:409; on 09b :410) and tests `el.role in roles` (:413). `layOut` then reads `const slot = roles[role]` (:477; on 09b :482).
- **What happens:** for `constructor`, `toString`, `__proto__`, `hasOwnProperty` or `valueOf`, the prototype member counts as a slot. The element is filed under a key nothing ever places.
- **Reproduce:** `loadDoc({compact:true,slides:[{layout:'title-content',elements:[{role:'title',html:'Results'},{role:'constructor',html:'AUTHOR TEXT'},{role:'body',html:'Body'}]}]})` returns `ok:true` with no note, and "AUTHOR TEXT" is gone.
- **Regression:** on FU-38 the same input throws, so the loss was loud. The branch turned it into a silent loss, against the issue's "enforced in code" rule.
- **Property test:** 1,175 of 5,000 cases contained such a role, and every one of them lost content.
- **Fixed means:** own-key lookups (`Object.hasOwn` or a null-prototype map) in both functions. The role then gets the unknown-role note and its text is kept. A rig case guards it.

### 2. An element kept at its own frame can share an id with a layout element; deleting it deletes the slot's text too

- **Where:** `compact.ts` `aside` (:468; on 09b :473), which keeps the author's id.
- **Reproduce on `two-col`:** give `{role:'left',html:'LEFT TEXT'}` and `{type:'image',id:'l2c-left',role:'kicker',src:…}`. Two elements come out with id `l2c-left`. Click the picture and press Delete, and "LEFT TEXT" disappears too. The load report flags it as a `duplicate-id` error.
- **History:** on FU-38 that picture vanished at load. Now it is kept, under a clashing id.
- **Property test:** 4,254 of 20,000 random cases.
- **Older paths:** the same clash already exists on FU-38 for elements with no role or with `x y w h` given (:474), and for stack ids `slot-N` (:522; on 09b :531).
- **Fixed means:** any element whose id is already used in the output gets a new id, on every path.

## Passed (both branches)

- **Commands:** `tsc -b` clean; `build:single` OK; i18n `--check` current; `test-ci-registered` 2539/2539; `test-mutant-anchors` 89/89; modelkeys and schema current.
- **Quick check:** `check.mjs --affected origin/main --no-cache` had 0 failures (AI-09: 55 passed; AI-09b: 72 passed).
- **Rigs:** `--only test-slides-compact-layouts.ts,test-slides-compact-layout-roles-browser.mjs,test-slides-agent-decks.ts` gave 3/3 on each branch.
- **Rigs fail on their base:**
  - AI-09's rigs on FU-38: node 60/84, browser 4/11.
  - AI-09b's rigs on AI-09: the node and agent-decks rigs crash; the browser rig gets 6 passes, 5 failures, then a timeout.
- **Hard rules:** no new `t()` strings. No attribution in commits or added lines, and all 21 commits are under the owner's identity.
- **Bytes:**

  | Shell | Bytes | Delta |
  |---|---|---|
  | `main` | 694,757 | |
  | FU-38 | 699,500 | |
  | AI-09 | 699,980 | +480 over FU-38 |
  | AI-09b | 701,617 | +1,637 over AI-09 |

- **Property test:** 20,000 cases per branch (6,146 on frame layouts on 09b): random role mixes over all layouts, five page sizes, every element type, shuffled author order, missing, duplicate, unknown and colliding ids and roles.
  - Nothing was lost, duplicated or invented.
  - Every named role landed in its own slot, extra bodies were stacked after it, and empty frame items were dropped.
  - Each displaced element got exactly one truthful note.
  - The only failures are finding 2.
  - It matched the editor's Apply layout in 2,693 cases (09b) and 2,509 (09), and the browser `loadDoc` in 800 per branch.
- **Apply layout (AI-09b, real mouse):** all 13 layouts and back on 6 slides gave 78 applies, 78 undos and 78 redos, all exact. Background colour and binding stayed right, live and after save and reopen.
- **Four new layouts:** clean in light, dark, serif and wide-font decks at 16:9 and 4:3. Picker previews use the deck's colours.
- **Double-click in person-built frames:** unchanged from `main`.
- **Old shell:** built from tag `v1.3.0`. It opens decks saved with each new layout with 0 model differences, and a file saved back from it reopens unchanged.

## Notes outside scope

- On `main` and AI-09, Apply layout from an Image left slide whose picture came from compact input drops the picture. AI-09b fixes this.
- On `main`, double-clicking an empty placeholder and pressing Escape saves its prompt as text. Related to FU-66; folded into it.
- Wording: notes say "a svg element", and a chart written as `left` is said to go to "the `body` slot". Folded into FU-70.

Scripts and the property test (`prop.ts`) are in the run's scratch folder `agents/rev3-ai09/`.
