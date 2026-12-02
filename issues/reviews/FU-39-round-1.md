# FU-39 (with AI-14) · review round 1 · FAIL · 2026-12-02

Branch `issue/fu-39-replace-json-nothing-unseen` at `2901239b`. Combined verdict on AI-14 + FU-39. The follow-up's own property holds (nothing is applied that the visible summary does not describe when the deck changes underneath), but the summary itself can be untrue.

Measured: shell 701,103 B vs 694,757 B on `main` (+6,346 B in total; FU-39 itself +251 B). FU-39's rig fails 6 checks against the AI-14 tip and passes on this tip.

## Blocking

1. **The summary is untrue for anything but per-slide content.** `slides/src/editor/pastejson.ts` ~212 (`summarizeReplace`) compares slides by id only; `editor.ts` ~1656 then prints "No changes to the slides". Driven with a real paste and mouse on the starter deck:
   - `slides` reversed: "No changes", applied, order reversed.
   - `theme` colours changed: "No changes", and every slide turns magenta.
   - `assets` deleted: "No changes", "Fields dropped: 0"; a photo vanished. For an image one English `error:` line appears in the findings; svg textures get nothing.
   - `size` set to 720×1280, `fonts` removed, `title` changed: the same.

   Fixed means: order and deck-level differences (theme, size, assets, fonts, title) each get a line or a count, and "No changes" appears only when the gated document equals the live one apart from identity. Add rig rows for reorder and for assets.
2. **The removal tick is off-screen at laptop height.** `slides/src/styles.css` ~1090 (`.ed-replace`) overflows the kernel dialog's shrinking body. At 1366×650, with a fenced reply plus prose that removes 10 slides, the buttons paint over the report and the confirmation tick sits below the card's edge (tick top 628, card bottom 626; `elementFromPoint` hits the scrim). Apply is disabled with no visible reason. 390×700 is the same. Fixed means: the body scrolls itself, the tick is visible and clear of the buttons at 1366×650, asserted with `getBoundingClientRect`.
3. **`CHANGELOG.md` ~68** says "live session" (from `b9d9cba8`), against the wording rule for added lines.

## Confirmed good

All ten paste cases behave as the issue asks; repairs are named; refusals give a plain reason with a correct line and column; nothing applies before confirmation. Per-slide counts match the real difference once the derived `component.sig` is set aside. Foreign `docId` and `collab` are ignored. One undo restores the deck byte for byte in every applied case. Typing after the summary, `undo()`, `loadDoc`, and a real second tab editing the deck all produce "The deck changed — review again". Escape closes and focus returns to the File button; Tab is trapped; the dialog has `role=dialog`, `aria-modal`, a status region and `aria-invalid`. 25 of 25 strings are in all eight catalogs. Hostile input: nothing executed, the saved file is clean, an escaped NUL is kept.

## Notes

- Findings lines stay in English in every locale (`editor.ts` ~1660).
- The toast after applying still says "see console" (`editor.ts` ~1752).
- Slides are named by internal id, not by number.
- Editor shortcuts reach the deck from a dialog button (Ctrl+A, Delete); the dialog then re-reviews.
- A document mutation that raises no store event is not detected.
- The changelog has two bullets for one feature.
- Not checked: right-to-left, a real screen reader, touch beyond the rig.
