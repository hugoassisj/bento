# FU-57, round 2: FAIL (one blocking finding)

Reviewed 2026-12-03: `issue/fu-57-replace-json-final` at `b89f70f6` (on FU-39 `dd25f2b2`). The review covers the two new commits (`8a08f6f0`, `b89f70f6`) and the whole Replace from JSON stack: AI-14 + FU-39 + FU-57.

## Round 1 findings: both fixed

- **Shift+Tab out of the dialog.** On `55c91023`, a click on the dimmed page released focus and Shift+Tab walked into Opacity %, Add shadow and so on. Now focus stays in the card.
- **Spanish register.** The strings use tú throughout. Every string the stack changed is consistent in all eight catalogs: German Sie, Spanish tú, French vous, Italian tu, Portuguese você, Japanese polite form, Chinese 请/請.

## Blocking

### A middle-click or right-click on the dimmed page of Export slides as images or Compress pictures reaches the editor

- **Middle-click:** closes the dialog and pastes text onto the slide. On Linux this is whatever text was last selected.
- **Right-click:** closes the dialog and opens the editor's context menu (Paste / Duplicate slide / Delete slide) for whatever lies underneath.
- **Where:** `slides/src/editor/editor.ts`, around line 4298 (`wireKeyboard` mousedown handler) and line 3247 (the paste guard). The kernel closes the dialog on a mousedown of any button. By the time the paste or contextmenu event fires, no dialog is open, so the guards let it through.
- **Reproduce:**
  1. Select some text.
  2. Open Export.
  3. Middle-click at (5,450).
  4. A new text box appears (44 → 45 elements).

  The same happens on `main`. It predates the stack, but it is exactly the case this stack set out to close.
- **Fixed means:** a non-primary press on a kernel dialog's dimmed page neither closes it nor reaches the editor. In the reviewer's test, a `stopPropagation` for `button !== 0` in that handler did this with no kernel change. Add rig rows for right- and middle-click × Export and Compress, and check the Replace dialog stays right.

## Notes to settle with the fix

- `test-slides-pastejson.ts` took 8.4 s in the quick check, which flagged it as full-tier. Alone it takes 3.2–5.2 s, driven by the 3000 cut points in section 3. Bring it under the quick-check budget (fewer cut points, or a seeded sample), or tier it as the check tool asks.
- Still open from earlier rounds:
  - Spanish "Aviso"/"Advertencias" and Japanese list separators (settle now if they are the branch's strings).
  - FU-45 (separate).
  - Commit `bdc96aad`'s message says "live session". Reword when the stack is squashed for upstream; no history rewrite now.
- Export and Compress return focus to the page body after Escape, as on `main`.
- Content behind dialogs is not hidden from the accessibility tree. This is a kernel matter.

## Passed

- **Commands:**
  - `tsc -b`, `build:single` and i18n `--check` pass (1325 strings × 8 locales).
  - `test-ci-registered` 2539/2539; anchors 89/89.
  - The quick check passed 50 with 0 failed (`--no-cache`).
  - The Replace rig scored 357/357 here and 332/357 on the `55c91023` shell.
- **Focus containment, all three kernel dialogs, real mouse and keyboard:**
  - Clicks of every kind and drags on the dimmed page in 5 spots.
  - Tab ×20 and Shift+Tab ×20 never leave the card.
  - 29 keys, Ctrl+V on Cancel, and a dropped image leave the deck unchanged.
  - Scripted focus behind the dialog is sent back without a loop.
  - 12 open and close cycles leave nothing behind.
- **Accessibility tree:** each focus move lands on the right named control.
- **Truth test:** 20/20 summaries matched the actual difference. One Ctrl+Z restores, and identity is kept.
- **Paste/drop matrix:** 70/70.
- **Bytes:** 703,897 B: −37 B against `55c91023`, and +9,140 B against `main` for the whole stack.

Scripts are in the run's scratch folder `agents/rev2-fu57/` (`focus.mjs`, `truth.mjs`, `matrix.mjs`, `mid2.mjs`).
