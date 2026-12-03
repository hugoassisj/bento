# FU-39 (with AI-14) · review round 2 · FAIL · 2026-12-03

Branch `issue/fu-39-replace-json-nothing-unseen` at `10421fda`. Four blocking findings. The follow-up's own property ("nothing unseen") and the layout fix both hold. Shell 703,665 B vs 694,757 B on `main` (+8,908 B). One round remains under the owner's three-round rule.

Truth of the summary, 30 replacements by real paste and real mouse, compared with `read()` before and after applying: **23 exact**; 3 named correctly by cause without listing every slide that follows (accent, a palette slot, a token value: acceptable); **4 wrong** (finding 4). The tick is required exactly when assets or fonts still in use are removed.

## Blocking

1. **`scripts/test-slides-font-lifecycle-browser.mjs` (~21–27) fails on this tip**, 2 of 2 runs; it passes on `2901239b` and on `main`. Its reply swaps the deck's fonts for one custom face, so the new rule (removing fonts still in use needs the tick, `5ca41668`) leaves Apply disabled and the rig times out. Fixed means the rig ticks the confirmation.
2. **`scripts/test-slides-table-nostyle-browser.mjs` (~117–124) fails** (registered in `.github/checks/ci-slides.yml` ~184). It passes on `main` and already failed on `2901239b`: AI-14 broke it and round 1 missed it. It still drives the old `.ed-about` dialog. Fixed means it uses Review changes, waits, then Apply changes.
3. **The keyboard cannot scroll the report, and keys reach the deck behind the dialog.** Tab reaches the report region, but ArrowUp, ArrowDown, PageDown and Space are taken by the editor's own shortcuts (`editor.ts` ~4200 and the `canvasFree` check ~4069). They `preventDefault`, so the report does not scroll, and they change slides behind the modal (slide 1 became slide 4). Cause: `MODAL` at `editor.ts` ~88 lists `.ed-about-overlay` but not the kernel dialog's `.bkd-overlay`; moving to the kernel dialog dropped that protection. Fixed means arrows and PageDown scroll the report and no editor shortcut runs while the dialog is open, with a rig row. (The other two kernel dialogs leak the same way on `main`: FU-49.)
4. **The summary is not true when a component main or a bound value changes.** It is computed before the derive pass that runs when the document is replaced (`editor.ts` ~1673; derive ~255–256).
   - Changing the main's opacity: the summary says one slide changed; eight do.
   - Changing the main's fill and dropping its theme binding: the summary says one slide; four change.
   - The reverse: a literal fill on a theme-bound element, or a slide background bound to a palette slot, is listed as changed, and applying changes nothing because the binding restores it.
   - Fixed means summarising a derived clone (`derive(clone, deriveMemory(clone))`) or saying what follows from the edit, with rig rows for a component main and a theme-bound edit.

## Holds

- Nothing unseen: a deck change from `loadDoc` or `undo` shows "The deck changed — review again"; typing clears the summary; a double-click does not apply.
- Layout at 1366×650, 1280×720, 1440×900 and 390×700 with a 69-line report: the tick sits above the buttons, nothing covers it, the wheel scrolls the report.
- Accessibility: summary and errors go to a status region; the checkbox has a name; Apply is described by the tick's label; focus order is sane.
- Strings: 45 keys in all eight catalogs at the top.

## Notes

- The report region has no accessible name; the hint is not linked to the textarea.
- Theme and other keys show as raw model names (`tokens`, `present`).
- Japanese: one stiff phrase; list separators are not localised. Findings sentences stay English (FU-45).
- Bytes: +8,908 B is defensible but heavy (about 45% catalog strings). Safe trims: merge the three asset lines into one and the three font lines into one; shorten the instruction and cut-off sentences. Keep the press-timing guards and the JSON scanner.
- `bdc96aad` quotes "live session" in its message: squash when proposing.
