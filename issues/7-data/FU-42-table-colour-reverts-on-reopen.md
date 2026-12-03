---
id: FU-42
title: "A table colour picked in the panel reverts when the file is reopened"
epic: 7-data
type: bug
priority: P1
size: S
evidence: seen
labels: [bug, "priority:P1", "size:S", "evidence:seen", "area:data"]
depends_on: []
related: [FU-38, AI-12, AI-13, DS-05]
upstream: []
---
## Summary

A table's colours can follow the theme: `themeRefs['style.<key>']` names a palette slot, and the palette pass re-derives the literal from it. The Table panel writes the colour you pick into `style.<key>` but leaves that binding in place. Every open runs the palette pass, so the colour you picked is replaced by the bound one. This is shipped in 1.3.0 and still on `main` at `86fb9bc`. The starter deck's table is bound this way, so anyone who restyles that table hits it.

## What the user experiences

They select the table on the starter deck's "Facts, lined up." slide and set its text to red in the Table panel. The table turns red, they save, and the file looks right until they reopen it: the text is slate again (`#27303f`). Header fill and grid lines do the same. Choosing the **Minimal** look gives a see-through header, which comes back dark navy after a reopen. Nothing says the colour followed the theme, so it looks as if the app threw the edit away.

## Reproduce

1. `cd slides && npm run build:single`, then open `slides/dist-single/Bento_Slides.bento.html` (the starter deck).
2. Go to slide 11 ("Facts, lined up."). Alt+click the table (it sits inside a card frame).
3. Table panel ▸ Style ▸ **Text**: click the hex, type `CC0000`, press Enter. The body text turns red.
4. Save with ⌘S / Ctrl+S, then open the saved file.
5. Select the table again.

Observed: Text reads `27303f` and the cells are painted `rgb(39, 48, 63)`. Header fill (`224466` → `#0D1B2E`) and Grid lines (`00aa00` → `rgba(34, 43, 56, 0.1)`) revert the same way. Header text does not revert on the starter deck, only because its white is left unbound there.
Also: **Preset ▸ Minimal**, then save and reopen. The header fill comes back as `#0D1B2E` instead of `transparent`.
Expected: every colour set in the panel, and every preset, is still there after a reopen. A colour nobody touched still follows a later theme change.

## Evidence

- **Seen in the running app, with real input:** the new rig `scripts/test-slides-table-colour-browser.mjs` does the steps above with real keyboard and mouse input and saves with ⌘S (a download). On `86fb9bc` it fails 20 of its 59 checks. Before the save, `validate()` already reports `theme-ref-stale` on `style.headerBg`, `style.color` and `style.borderColor`. After Minimal it reports `theme-ref-dangling` on `style.zebra`.
- **Code (on `86fb9bc`):**
  - `slides/src/editor/inspector/table.ts:55-62`: the four colour rows write `style.headerBg`, `style.headerColor`, `style.color` and `style.borderColor` through `colorAlpha` with no `ref`, and nothing touches `themeRefs`.
  - `table.ts:43-53` (Preset): writes `zebra` (sometimes `undefined`), `headerBg` and `headerColor`, and leaves their bindings.
  - `slides/src/starterdeck.ts:178`: `bindTheme` binds the starter table's `style.headerBg/zebra/borderColor/color` to `tx1` and `tx2` shifts (`style.headerColor` is white, so it stays literal).
  - `slides/src/derive.ts:44`: `deriveMemory` starts with `palette: ''`, so the first derive pass after an open always runs `resolveThemeRefs` (`slides/src/palette.ts:319`). That calls `applyRefs` (`:262`), which rewrites every bound literal from the palette.
  - The rest of the editor already clears the binding on a hand-picked colour. `colorAlpha` with a `ref` calls `setRef(..., null)` (`inspector/color.ts:494`), and `setColor` in `palette.ts:349` says choosing a custom colour "must" clear the ref. The table rows never pass a `ref`.
- **Released 1.3.0:** `table.ts`, `palette.ts`, `derive.ts` and `starterdeck.ts` are identical at the `v1.3.0` tag and at `86fb9bc`, so 1.3.0 has the same defect (code; the edit was reproduced on `86fb9bc`). A file saved by the fixed editor opens in the released 1.3.0 shell (`home/web/fixtures/slides-1.3.0/`) with the picked colours. Its only remaining binding is `style.zebra`.
- A correct fix exists on `origin/issue/fu-38-compact-bindings-safe` (commit `2da0d3e3`, `table.ts`), but there it is mixed with AI-08 compact-input work.

## How others do it

- **PowerPoint:** a table style's colours come from the theme until you set a cell or text colour by hand. That colour is then a fixed RGB and survives a theme change and a reopen.
- **Figma:** a fill bound to a variable shows the variable's name. Picking a colour detaches it, and the hex stays.
- **Bento itself:** every other colour field with a palette link (shape fill and stroke, text colour, slide background) drops the reference when a colour is picked, and keeps it when only the opacity changes.

## Proposed change

`slides/src/editor/inspector/table.ts` only:

1. Add a small `unbind(tb, ...keys)` helper. It deletes `themeRefs['style.<key>']` for each key, and deletes `themeRefs` once it is empty.
2. `colorAlpha` tells `onEdit` which control moved (`'color'` or `'alpha'`). The four colour rows drop the key's binding on a final colour commit, which includes the popover's opacity slider then Enter and the colour already shown typed again. The % field keeps it. This is exactly the rule of the fields that carry a `ref` (`color.ts:493-499`).
3. Preset: unbind `zebra` (always written, sometimes removed), and unbind `headerBg` and `headerColor` where the preset writes them (Minimal, and leaving Minimal).

No format change: a key loses a `themeRefs` entry, which every shell already reads as a plain literal. No new strings.

Alternative considered: passing `ref` to the table's `colorAlpha` rows. That fixes the bug too, but it also adds the palette button and the bound-name pill to the table panel. That is a UI change beyond the bug.

## Acceptance criteria

- [ ] On the starter deck, Header fill, Header text, Text and Grid lines, each typed in the Table panel, are unchanged after ⌘S and a reopen, both on the model and on the painted cells.
- [ ] Only the key that was edited loses its binding. An untouched colour (the stripe) still follows a theme colour changed afterwards in the Tokens view, keeping its own opacity.
- [ ] Minimal keeps a see-through header and no stripe after a reopen. Striped keeps its stripe and header fill.
- [ ] After any of these edits, `validate()` reports no `theme-ref-stale` or `theme-ref-dangling` finding on the table.
- [ ] The link rule matches the other colour fields (checked against a text colour bound to the theme). A colour commit drops it: the popover's opacity slider then Enter, or the colour already shown typed again then Enter. Only the % field keeps it, and that opacity survives a reopen and a later theme change.
- [ ] Undo restores both the colour and its binding in one step (rig).
- [ ] A released 1.3.0 shell opening the saved file shows the picked colours.
- [ ] No change to the document format; `build-modelkeys --check` and `build-schema --check` pass untouched.

## Tests

New browser rig `scripts/test-slides-table-colour-browser.mjs`, on the starter deck, with real input:
- type each of the four colours; save with ⌘S (a download); reopen; check the model and the computed paint of the header and body cells;
- change `tx2` and `tx1` in the Tokens view; the stripe follows, the picked colours do not; save and reopen again;
- Minimal, then save and reopen, then Striped, then save and reopen;
- the popover's opacity slider then Enter, and the shown colour re-typed then Enter, on the title's text colour (control) and on the table: both drop the link; one undo step restores colour and link, one redo removes both;
- Grid lines % field 10 → 40 only; the binding stays; save and reopen; a theme change moves the hue and keeps 40 %.

It fails 20 of 59 on `86fb9bc` and passes 59/59 with the fix. Register it in `.github/checks/ci-slides.yml` beside "Rounded tables in Chromium". It is full tier by the browser rule in `scripts/lib/test-tiers.mjs`.

## Out of scope

- The same defect in other colour fields with no `ref`: the shadow colour, and gradient stop colours, including stops that are added or removed. Each needs its own follow-up; they are not numbered yet.
- Showing a table colour's theme binding in the panel (a palette button and a pill, as other colour fields have).
- Minimal's header text copies the body colour as a literal, so after a later theme change it no longer matches the body text (this behaviour predates this change).
- The compact-input table bindings that FU-38 / AI-08 change.

## Notes for the implementer

- Slides app only. One source file: `slides/src/editor/inspector/table.ts`. Plus the rig, its registration, and a CHANGELOG block.
- FU-38's branch edits the same lines with a helper also called `unbind`. Whichever lands second takes this version (it also passes the committing control through `colorAlpha`) and drops the other.
- Measure the fix with the rig, not by reading `style.color` back after writing it: the defect only shows after a reopen, when the palette pass runs.
- Byte cost: +80 B on the single-file shell (694,757 → 694,837).
