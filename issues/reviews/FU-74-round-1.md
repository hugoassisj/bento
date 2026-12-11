# FU-74, round 1: FAIL (one blocking finding)

Reviewed 2026-12-11: `issue/fu-74-replace-json-repeated-slide-id` at `b4870b88`, three commits over FU-57 `4e1c10b1`. It carries AI-14 + FU-39 + FU-57.

Repeated slides, layouts and comments are handled correctly, and nothing from the stack's earlier rounds regressed.

## Blocking

### An element copied together with its contents does not arrive as the editor's own Duplicate makes it

**Where:** `slides/src/editor/pastejson.ts` `freshRepeats`, the inner `inside` loop (about :325). The call site is `editor.ts:1749`.

**What happens:**
- Each later holder of an id gets a fresh id, but `parentId` and `groupId` are left unchanged.
- The editor's Duplicate and paste (`freshGroups`, `clipboard.ts:212`) move a copied frame's children into the copy, and give each copied group a fresh group id.

**Repro.** This is what a chatbot sends for "add a fourth stat on slide 3":
1. Real Ctrl+V of the starter deck, with `sd-stat-2` and its three children appended to slide 3, ids and all.
2. The summary reads "Slides changed (1): Slide 3 · Elements changed: 15". It matches the data.
3. After Apply, the new fourth column frame is empty.
4. The three copied children have `parentId: sd-stat-2`. They reflow into the third column, overprint the "100" and push its caption off the slide.
5. With the same structure, Ctrl+D in the editor puts every copied child into its copy.

**Same cause:**
- A slide 17 card (a component copy) copied this way becomes an empty card, and its children join `sd-card-2` under the same instance group.
- A repeated `sd-hint` main becomes a copy inside the main's own group.

**Contract:** the code comment at `editor.ts:1739` and the DECISIONS entry both claim "as the editor's own Duplicate makes one".

**Fixed means:**
- The copies renamed on one slide or layout keep their structure among themselves, as `freshGroups` does.
- A renamed copy whose `parentId` names a renamed frame points at that copy.
- Each copied group gets a fresh group id.
- A component instance copied whole stays one instance.
- Rig rows for a frame with children and for a grouped pair, both repeated on their slide.

## Passed

**Commands:**
- `tsc -b` passes.
- `build:single`: 704,581 B, +484 over FU-57.
- i18n: 1327 × 8, no new strings.
- ci-registered 2541/2541; anchors 89/89; quick check 0 failed.

**Rigs:**
- `--only` without cache: replace-dialog 420/420, pastejson 115/115, gate 19/19.
- On the base shell, the branch's dialog rig scores 407/420. The 13 failures are exactly sections 21 and 22.
- pastejson alone takes 2.2–3.1 s.

**Truth test:** 57/57, with 28 of the reviewer's own replies by real Ctrl+V.
- Repeats covered: slides, elements, layouts, comment threads and replies, a state slide, a hidden slide, nine copies, and copies before the original.
- They were mixed with removals, reorders, and theme, font token, size and title changes.
- Every line of the summary matches the applied difference.
- No id of any kind is repeated after apply, `docId` is kept, and one Ctrl+Z restores the deck exactly.

**Morph:** for slides 1, 4, 8 and 17, the reply's copy gives exactly the deck that the editor's Duplicate slide gives, apart from the new slide id.

**Component reflow:** "Elements changed: 10" for a repeated `sd-hint` main is honest.

**Other checks:**
- Paste/drop matrix: 72/72.
- Focus containment: 65/65.
- Overlay listeners: 34/38. The same 4 script artefacts appear on base.

**Mutation tests:**
- The quick cut sample kills 16 of 17 mutants (the old loop kills 14).
- FU-74's own logic: 10 of 12 mutants killed.
  - The slide-count term in `none` looks equivalent.
  - Only the browser rig catches counting the second live holder of an id among the kept slides (a false "moved").

**Speed:** a 76-slide reply reviews in 3.1–4.1 s, the same as base.

**Hard rules:** clean.

## Notes

- **A live deck that already holds repeats, replaced with the unchanged reply:**
  - The summary says "Slides added (1) · Slides removed (1)", and the tick says "removes 1 of 20 slides".
  - It is true by id, and safe to apply: identical content, and one undo restores.
  - The wording is alarming. Say that the slide is the same one arriving under a fresh id.
- **"References stay on the first":** a connector written next to a repeated element binds to the first holder. This is ambiguous, and honest in the counts. With the structure fix, a connector between two elements that are both repeated should join the copies, as Duplicate does.
- **Node rig:** add a row for a spurious "moved" when the live deck holds a repeated id.
- **`morphId`:** a renamed copy keeps it, so two elements on one slide share a morph key. Ctrl+D does the same.
- **Not checked:** save and reopen in a 1.3.0 shell (there is no new key).

Scripts and logs are in the run's scratch folder `agents/rev1-fu74/` (screenshot `finding1.png`).
