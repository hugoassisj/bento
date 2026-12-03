# FU-42 · review round 2 · PASS · 2026-12-03

Branch `issue/fu-42-table-colour-stays` at `53117828` (base `86fb9bc`, no merges). **Pass.** +80 B. Rig 59/59 three times in a row (39/59 on `main`, all failures colour or link mismatches; 55/59 on the round-1 tip, failing exactly the four new popover rows).

- With real input on the built file, all four table colour controls now follow the same link rule as text colour and shape fill in every row (% field, popover slider + Enter, popover re-type + Enter, popover drag + Escape, a new colour), through save, reopen, a theme change and a second reopen. One undo restores colour and link together; redo re-applies both.
- The shared `colorAlpha` change: 13 call sites; every caller but the table ignores the new argument. Shape fill, stroke, text colour, slide background and shadow colour give identical records on `main` and the branch across 8 actions.
- Presets are one undo step each and survive reopen; `validate()` shows no theme-ref findings; the released 1.3.0 shell paints the picked colours.
- The diff is the smallest that fixes the bug; nothing to drop.

## Notes (outside the diff)

- **Undo after picking a swatch in the popover takes two steps** (on `main` too, for every colour field with an "On this slide" swatch, and for fields without a reference with a "Theme" swatch): the panel rebuild ends the edit between preview and commit (`PropsPanel.rebuild` sets `burst = false`); the first Ctrl+Z restores only the link, and the colour then snaps back on reopen. Own issue (FU-65); the fix belongs in `popoverOn` (`color.ts`).
- A "Theme" swatch picked in the table popover pins the colour, where a bound field would follow the slot (the table has no `ref`, deliberately out of scope).
- Striped/Boxed hard-coded stripe; Minimal copies the body colour as a literal (predates the branch).
- `popoverOn`'s comment says Escape undoes the preview, but it commits.
- Squash the `slides table colour rig:` commit prefix when proposing upstream.
