# FU-42 · review round 1 · FAIL · 2026-12-03

Branch `issue/fu-42-table-colour-stays` at `7b457598`. The core fix works: every colour picked in the Table panel and every preset survives Ctrl+S and a reopen; undo and redo restore colour and link together; a released 1.3.0 shell shows the picked colours. Rig 46/46 three times in a row; 30/46 on `main` (all 16 failures are colour or link mismatches, not timing). +68 B.

## Blocking

1. **The link rule does not match the other colour fields, though the branch says it does** (`slides/src/editor/inspector/table.ts` ~22–28 `setColour`; the claim in `CHANGELOG.md` ~14–19, the `940d91be` message and the comment at `table.ts` ~22–24). `setColour` drops the link only when the hex differs. Every other field drops it whenever the colour input commits (`color.ts` ~493–496) and keeps it only for the % field. Compared with real input against a text box bound to `tx1` and a shape fill bound to `bg1`:

   | Action | Table | Text colour / shape fill |
   |---|---|---|
   | % field, 100 → 40 | keeps the link | keeps the link |
   | Popover opacity slider only, then Enter | keeps the link | drops it |
   | Popover: re-type the colour already shown, then Enter | keeps the link | drops it |

   So a person who re-picks the table's current colour to pin it still sees it move with the next theme change; a text box does not. Fixed means matching the other fields exactly: drop the link when the colour input commits (let `colorAlpha` tell `onEdit` which control committed) and keep it for the % field only. Add rig rows for both popover paths.

## Notes (not blocking)

- The rig covers neither undo nor the 1.3.0 shell (both checked by hand): add undo rows.
- Striped and Boxed write a hard-coded stripe `rgba(30,42,58,0.05)`, and leaving Minimal writes `#1E2A3A`; neither follows the theme afterwards (predates the branch; presets read `theme.table`, not the palette). Possible follow-up.
- The popover opacity slider dropping the link on shape and text fields is arguably a bug there. Possible follow-up.
- Commit prefix `slides table colour rig:` is unusual next to upstream's `slides:`; squash when proposing.
