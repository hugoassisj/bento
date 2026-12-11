# FU-76, round 1: FAIL

Reviewed 2026-12-11: `issue/fu-76-tab-whitespace-and-list-edges` at `daeade59`, on FH-03 `f0f4cdb6`. It carries FH-02 + FH-03.

The three round-3 findings are fixed (checked with the reviewer's own `c5.mjs`), and so are the nits. The branch fails because its no-break-space handling brings in new defects that real input reaches.

## Blocking

### 1. A list item holding only a no-break space is handled wrong in both directions

Chrome makes such an item when you type a space into an empty bullet.

**Code** (`slides/src/editor/typedlist.ts`):
- :424 `hasOwnText` now uses `unread`, so the item counts as empty.
- :473 skips its text.
- :478–484 is the empty-item rule. It compares the item's start, but real selections sit inside the item's text.
- `settle` (:350) moves an end edge at the item's start forward into that text.

**Repro 1 (real input):**
- Start with `<ul><li>Zero</li><li>One</li><li>&nbsp;</li><li>Three</li></ul>`.
- Select "One" by triple-click, by Home then Shift+Down, or by Shift+End then Shift+Right.
- Press Tab. The space item moves too.
- Shift+Tab also turns it into a plain line.
- On FH-03, only One moves. With a `<br>` item instead, only One moves.

**Repro 2 (real input):**
- Triple-click the space item, or press Home then Shift+Down on it.
- Press Tab or Shift+Tab. Nothing moves.
- FH-03 moves it, as it does an empty `<br>` item.

**Repro 3 (Selection API):**
- Select from that item's start to the end of Three.
- Three nests under the space item, and the item stays put.

**Fixed means:**
- An item holding only white space acts exactly like an empty `<br>` item.
- A selection ending at its start leaves it alone. A selection covering it moves it.
- Rig cases cover this with real gestures.

### 2. A selected space between words no longer counts when it is its own text node

This contradicts commit `f40758cf` and the comment at :471–472.

**Code:** `typedlist.ts:473`. `unread(t.data)` is judged per text node, not per line.

**Repro (real input):**
- Type `One two`, then a second line `Three`.
- Select the space with Shift+Right and press Ctrl+B. This gives `One<b> </b>two`.
- Press Tab. Nothing happens. FH-03 makes the line an item.

**Related (Selection API):**
- Start with `<div>One</div><div>   Two</div>`.
- Select from (One,1) to ("   Two",2).
- Tab bullets Two, although its only selected characters are collapsed leading spaces.

**Fixed means:**
- White space counts or not by where it sits on its line, not by which text node holds it.
- Space between readable characters counts.
- White space before a line's first readable character never makes that line count.

### 3. Settling can change which empty items count (Selection API only)

**Code:** `settle`, :344–357.

**Repros:**
- Start with `<ul><li>Zero</li><li>One</li><li></li><li>Three</li></ul>` and select from One to (ul,3). Tab leaves the empty item behind. FH-03 moves it.
- Start with `<ul><li>One</li><li><ul><li>X</li></ul></li><li>Three</li></ul>` and select from (ul,1) to the end of Three. X no longer moves.

**Unit probe:** across 5,961 edge pairs, 128 changed the set of lines Tab acts on. All came from these shapes and the space-only item.

**Fixed means:** settling never changes which lines and empty items count.

## Notes

- `docs/DECISIONS.md` still says "a line counts when one of its characters is selected". It should state the final white-space rule.
- The no-break-space plain line decision is accepted: such a line stays plain and splits two lists, like a `<br>` line.
- Comments and one commit message say "Chrome". Reword the comments to "the browser".

## Passed

**Settling:** in 5,961 pairs it never changed the selected text or its direction, and never crossed a break.

**Real-input gestures:** 552 cases on FU-76 and FH-03, covering:
- triple-click;
- drags;
- Shift+Click both ways;
- Shift+Arrows and Shift+End;
- Ctrl+A and Ctrl+Shift+Home/End;
- carets;
- Tab and Shift+Tab.

Results:
- No selection was lost, no marker was left, and ⌘Z always restored.
- 25 cases differ from FH-03, all with no-break spaces: 10 are finding 1, and 15 are the accepted decision.

**Fuzzers:** round 3's `inv.mjs` and a list-edge variant ran 1,471 times with 0 failures. They check that:
- text nodes are moved, not remade;
- links, fields, maths, rtl and emoji stay byte-exact;
- no markers are saved;
- undo works.

**Regression checks:**
- Comment markers: same as FH-03, and none reached a saved file.
- Typing, Enter and Backspace: identical to round 3's log.
- Tab in code and notes: as on `main`. The rig covers table cells.
- FH-03: touch 29/29, and the caret probe is unchanged.

**Commands:**
- `tsc -b`, `build:single` (698,671 B, +528 over FH-03) and i18n pass.
- ci-registered 2543/2543; anchors 89/89; quick check 44/0.
- `--only` on 28 rigs: 27 passed. The notes-pane timing check failed under load and passes alone.
- Tab rig: 100/100, and 95/100 on the FH-03 shell.

**Hard rules:** clean.

Probes are in the run's scratch folder `agents/rev1-fu76/probes/` (`settle-unit.mjs`, `gest.mjs`, `an.mjs`, `nbsp-real.mjs`, `boldspace.mjs`, `cases1.mjs`).
