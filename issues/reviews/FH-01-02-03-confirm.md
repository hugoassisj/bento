# FH-01, FH-02, FH-03 · confirming review · 2026-12-03

Tips: FH-01 `51bfab31`, FH-02 `cf6fb649` (on FH-01), FH-03 `01828856` (on FH-02). Shell: `main` 694,757 B → FH-01 +66 → FH-02 +564 → FH-03 +211. No new strings. Each rig fails on its base (placeholder 7/22 on `main`, tab-in-text 6/20 on FH-01, caret-entry 11/20 on FH-02) and passes on its branch; 25 regression rigs pass on all three.

## FH-01 · PASS

Reproduced on `main`: the prompt was saved for all 8 layouts, shown on 7 of 8 present slides, and written into the saved file. On the branch, with real input on every placeholder of every built-in layout: Escape, click-away, Tab and Enter all leave `''`; typing saves only what was typed, at full opacity from the first character; undo brings the prompt back and redo restores the text; present and print never show the prompt; IME composition behaves; phone tap works. Note (pre-existing, same on `main`): Enter in an empty placeholder then Escape grows the box (title 112 → 229) and makes one undo step (FU-66).

## FH-02 · FAIL

Nested and ordered lists, Shift+Tab splitting a list, undo, table cells, and Tab in a frame child and a component copy all work.

1. **Tab with text selected bullets only the first line and drops the selection** (`slides/src/editor/typedlist.ts` ~141–178 `lineToList`, called from `canvas.ts` ~2279). Select a box, right-click › Edit text (everything selected), Tab, type `New`: result `<ul><li>NewOne</li></ul><div>Two</div><div>Three</div>`. Same with T + click on the starter text. Since a double-click still selects everything on this branch, double-click then Tab is the common way in. Fixed means Tab bullets every selected line and keeps the selection, so typing replaces it.

## FH-03 · FAIL

Caret placement works in a word, at a line end, on empty space, in a rotated box, a frame child, a component copy, a code element and on phone tap; FH-01's and FH-02's rigs pass here.

2. **The caret can land inside a field or maths token** (`canvas.ts` ~2280: after the switch to raw source for fields and maths, the click point is used as-is). Double-click "here" in `Page {{page}} of {{pages}} here`, type Z: saved `Page {{pageZ}} …`. Double-click "then" in `Energy $E=mc^2$ then…`: saved `$E=mc^2Z$`. Contradicts the branch's own DECISIONS entry and step 5 of the issue ("fall back to the end"). Fixed means: when that switch happened, put the caret at the end, or map the rendered offset to the source.
3. FH-03 also contains finding 1.

## Notes

- FH-03's DECISIONS entry sits above FH-02's instead of at the very end, and neither entry has a blank line before its heading.
- The FH-02 rig ignores `SHELL_HTML`.
- Not checked: Firefox, WebKit, a real iOS device, Tab during IME composition.
