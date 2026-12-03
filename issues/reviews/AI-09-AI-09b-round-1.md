# AI-09 + AI-09b · review · both FAIL · 2026-12-03

AI-09 at `2796e566` (over FU-38 `2e3f551f`); AI-09b at `3be18328` (over AI-09). Shell: FU-38 699,500 B → AI-09 699,786 B (+286) → AI-09b 701,093 B (+1,307); both justified.

## AI-09: the core fix works

A random property test (3,600 cases with duplicate roles, unknown roles, images, charts, tables and shapes) lost nothing and duplicated nothing; on FU-38 the same test fails 2,128 cases. 90 compact slides compared through `loadDoc` on FU-38 and AI-09: the only placement changes are the ones the issue asks for, plus formerly vanished non-text elements now kept with a note.

### Blocking

1. `slides/src/compact.ts` ~471 vs ~479: an image or chart with an unknown role, on a layout that has a body slot, gets two notes; the first ("placed after the body slot's content") is false, the element sits at the default frame. Fixed means one truthful note.
2. Two `body` elements on `two-col` both stack in the left column and the right column stays empty, contradicting `compact.ts` ~59–60 and `AGENTS.md` ~127–128 ("more body elements than body slots stack"). Fixed means the second body fills the second slot, or the docs and the property test say `body` always means the first slot. Prefer filling the slot.
3. `compact.ts` ~479 writes "a image element" (and "a image … `chart` slot" on AI-09b).

## AI-09b

Every colour bound and equal to the palette value, no element with its own font, on light, dark, serif and wide-font decks, through compact input and the picker. Apply layout keeps chart, table and picture through 7 layouts; undo and redo exact. A saved deck with all four layouts opens in the released 1.3.0 shell with 0 model differences and identical renders.

### Blocking

1. `slides/src/model.ts` ~1497–1498: Statistics splits "€482,900" into "€482,90" / "0" in Inter and DejaVu Sans, through compact input and when typed in the editor. Fixed means 8-character figures stay on one line, with a rig using realistic figures.
2. `model.ts` ~1519: two-line Timeline step labels overflow the 56 px step box by 6–8 px through compact input on all four themes (the editor grows the box). The layout's own height must hold a realistic label.
3. Typing into a frame placeholder takes a click plus three double-clicks (Statistics, Timeline, Chart + figures; two for Big number); every older layout needs one double-click. Fixed means one double-click edits.
4. `slides/src/editor/editor.ts` ~2299: on a dark deck the picker previews of the four layouts are drawn white with the default orange, while inserting gives the deck's colours. Fixed means previews resolve the deck palette.
5. `editor.ts` ~2363: Apply layout adds the background binding for bound layouts but never clears it for the old ones; a Statistics slide → Quote turns white with a stale `bg1` binding, then dark again on reopen. (Also reachable on FU-38 with compact slides; this branch adds a new path.)
6. A second `stat1` in Chart + figures lands below `label1` ("1 / L1 / 2"), not stacked inside its slot.

## Notes

- `compact.ts` ~521–528 drops every unfilled slot inside a frame, not only whole items as the comment says.
- Several elements that fall back to the default frame overlap exactly (also on FU-38).
- The validator reports none of these overflows (F-09 territory).
- The Statistics row leaves the lower ~40% of the slide empty.
- Compact charts are still the engine's default blue (FU-51).
