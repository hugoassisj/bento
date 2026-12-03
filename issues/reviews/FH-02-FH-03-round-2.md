# FH-02 + FH-03, round 2: FAIL

Reviewed 2026-12-03: FH-02 at `2de9fd72` and FH-03 at `82f92184`. FH-03 fails only because it contains FH-02; nothing in FH-03's own code was found wrong.

## Round 1 findings

1. **Selection Tab: fixed for `<div>` and `<br>` lines.** Edit text, Tab, then typing `New` gives `<ul><li>New</li></ul>`. It still breaks for paragraph and heading lines (finding A).
2. **Caret inside a field or formula: fixed.** The caret never lands inside one.
3. **Notes: fixed.** The decision entries are at the end, in order, and the rig uses `SHELL_HTML`.

## Blocking (FH-02's code, inherited by FH-03)

### A. Paragraph and heading lines are not lines for Tab

- **Code:** `typedlist.ts:141-168` `lineToList`, reached from `canvas.ts:2281` when `shiftLines` (:2277) moves nothing; also `lineOf` (:235-239).
- **Repro:**
  1. In a box `Revenue / Costs / Margin`, press Ctrl+A and click the formatting bar's Body text (also Heading or Title text). The box becomes `<p>Revenue<br>Costs<br>Margin</p>`.
  2. Right-click › Edit text, then Tab. Result: `<ul><li><br></li></ul><p>…</p>`, and the selection is gone.
  3. Type `New`. It saves `<ul><li>New</li></ul><p>Revenue<br>Costs<br>Margin</p>`.
- **Same failure:** with `<h1>`, `<h2>`, and pasted paragraphs (real Ctrl+V).
- **Caret Tab:** on a paragraph line it does nothing. In `<p>One</p><div>Two</div>` with everything selected, only Two becomes a bullet.
- **Fixed means:** Tab never inserts an empty bullet and always keeps the selection, and `<p>`/`<h*>` lines count as lines exactly like `<div>` lines.

### B. A numbered list next to the selection is not joined

- **Code:** `typedlist.ts:314` merges only into an adjacent `<ul>`.
- **Repro:** `Lead<ol><li>One</li><li>Two</li></ol>`, everything selected, Tab. Result: `<ul><li>Lead</li></ul><ol><li>One<ol><li>Two</li></ol></li></ol>`. Lead and Two move one level and One does not.
- **Compare:** with a bulleted list every line moves, and the decision entry promises a new bullet is "joined to a list right above or below it".
- **Also:** `<ol><li>A</li></ol><div>B</div>` gives B a separate bulleted list.
- **Fixed means:** adjacent `<ol>` is treated like `<ul>`, and every selected line moves exactly one level.

### C. An empty list item inside the selection is left behind

- **Code:** `typedlist.ts:289`.
- **Repro:** `<ul><li>Alpha</li><li><br></li><li>Gamma</li></ul>`, everything selected, Shift+Tab. It saves `<div>Alpha</div><ul><li><br></li></ul><div>Gamma</div>`, a stray bullet.
- **Tab instead:** nests Gamma under the empty item.
- **Fixed means:** an empty item inside the selection moves with the lines around it.

### D. A `<br>` inside bold or a coloured span is not a line break for Tab

- **Code:** `lineOf` and `lineToList`.
- **Repro:** `<b>One<br>Two</b><div>Three</div>`, everything selected, Tab. Result: `<ul><li><b>One<br>Two</b></li><li>Three</li></ul>`.
- **Caret Tab:** in "Two" it also bullets "One".
- **Compare:** without the bold, the same lines become separate bullets.
- **Fixed means:** split the inline wrapper at the `<br>` (keeping its formatting on both sides), so each visual line is one line.

## Passed (both tips)

- **Selection probes:** 172/172 checks. Whole box, partial first and last lines, backward drags, a list mixed with plain lines, nesting 3 deep, numbered lists, headings plus body, bold, italic, link and code, `<br>` lines, empty plain lines, Shift+Down and triple-click.
  - The selection, its direction and the text are kept.
  - Ctrl+Z restores lines and selection, typing replaces exactly the selection, and editor undo and redo work after closing the box.
- **Other contexts:** Tab in table cells still moves to the next cell. Frame children and component copies work, and the main component is untouched.
- **FH-03:** every character of 17 boxes was double-clicked, then Z typed and undone each time. The boxes covered fields, every maths form, invalid maths, an unknown field, adjacent tokens, tokens at the edges, tokens inside bold or italic, two lines, a rotated box and right-to-left text.
  - No token ever broke, the caret placement was right, and undo always restored.
  - Touch taps, type-to-append and Escape after a double-click on a formula also work.
  - A box with 40 formulas opens in 74–126 ms.
- **Commands:**
  - `tsc -b`, `build:single` and i18n `--check` (no new strings) pass; `test-ci-registered` 2539/2543; anchors 89/89.
  - Quick check: FH-02 61 passed, FH-03 64 passed, 0 failed.
  - `--only` with the three branches' rigs plus the 25 regression rigs: FH-03 28/28, FH-02 27/27.
- **Fail on their bases:** the Tab rig on FH-01 fails 23 checks and then crashes; the caret rig on FH-02 passes 26/48.
- **Bytes:** FH-01 694,823 → FH-02 696,233 (+1,410) → FH-03 696,971 (+738).

## Notes

- **Pre-existing, not these branches:**
  - Chrome turns a space next to the typed letter into `&nbsp;`.
  - After an in-box Ctrl+Z of a Tab, a second Ctrl+Z and redo do nothing (check whether this is FH-02's; fix it if so).
  - In offline mode, editing drops a link's target when the edit touches it.
- **Branch nits to fix:**
  - `rawcaret.ts:25` writes its marker as a literal invisible character; use an escape.
  - Both decision entries are dated 2026-11-23 but sit after 2026-12-01 entries; give them today's date.
- **Not checked:** Firefox, WebKit, a real iOS device, a real IME.

Probe scripts are in the run's scratch folder `agents/rev2-fh/`.
