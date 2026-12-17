`window.bento.loadDoc` and *Replace from JSON…* hand back a report so an agent can load, read the findings, fix the JSON and load again. For any deck with an auto-layout frame, that report describes a deck that never gets drawn: the findings are taken before the frame has placed its children, so they are judged at the coordinates the agent happened to write. This takes the findings after layout, so the report says what `validate()` says a moment later.

| | |
|---|---|
| **Scope** | `slides/src/compactload.ts` (two calls to the existing derive pass), the report's doc comment, `AGENTS.md`, one new rig |
| **New deps** | none |
| **Format** | unchanged. The report gains `derived: true` |
| **Strings** | none |
| **Tests** | `scripts/test-slides-load-report.ts`, registered in `validate-slides`; 21 rows red on `main` |
| **Size** | shell 712,777 B → 712,779 B (+2 B) |

**What & why**

A frame's children get their `x`/`y` from the frame, so whatever an agent writes for them is a placeholder. On `main`, `parseDocInputReport` runs `validateDoc` on the gated document and the editor only runs the derive pass later, on the store's `replace` event. So the report and the deck disagree, in both directions. Two decks, loaded in the built shell, full and compact forms alike:

| Deck | Report on `main` | `validate()` right after | Report on this branch |
|---|---|---|---|
| A row of three text boxes written at `0,0`; laid out, the third runs off the right edge | `past-margin` ×3, for boxes that are about to move | `out-of-canvas` on the third | `out-of-canvas` on the third |
| A column of three written off the slide at `1400,900`; laid out, all three sit inside | `out-of-canvas` ×3 | clean | clean |

The first is the bad one: an agent is told about three problems that don't exist and not about the one that does. The toast after Replace from JSON counts warnings from the same report, so a person sees the wrong number too.

The change is small. `parseDocInputReport` now runs `derive(doc, deriveMemory(doc))` (frame layout, tokens, components, connectors) before `validateDoc`, in the full branch and in the compact branch, with the same fresh memory the editor uses on `replace`. In the compact branch it runs after the text fit, so a hugging frame lays out the measured heights. The document reaches the store already derived, so the editor's own pass on `replace` finds nothing left to do; the rig checks that. A binding the editor drops on load is still dropped. The report carries `derived: true` so an agent can tell which kind of report it has, and `AGENTS.md` says so.

It doesn't touch the gate, the format or what gets stored.

**How I verified it**

- `scripts/test-slides-load-report.ts` loads every agent fixture and two frame decks, each in full and compact form, and compares the report with `validateDoc` on a separately derived copy. Green on this branch.
- Red on base, from `node scripts/check.mjs --affected origin/main` at `2fffc69d`:
  ```
  RED  test-slides-load-report.ts: 21 rows red on base
  red on base: 1 shown, 0 waived, 0 not run, 0 failed
  ok: 31 passed, 0 cached, 0 failed, 0 skipped
  ```
- In the built shell (Chromium), on this branch and on `main`'s build side by side: the four decks in the table above through `window.bento.loadDoc`, then `window.bento.validate()`. The report matches on all four here and on none of them on `main`. The laid-out positions are identical on both builds. `undo()` after the load brings back the deck that was open and `redo()` the loaded one, the same on both builds. No page errors.
- `npm run build:single` succeeds; shell 712,779 B against 712,777 B on `main`.

**Checklist**
- [x] Read the relevant parts of CLAUDE.md / docs before changing them
- [x] `npm run build:single` succeeds (from `slides/`)
- [ ] Ran `node scripts/test-sync.ts` if I touched `slides/src/sync/` (not touched)
- [x] New UI strings added to every catalog in `slides/src/i18n/` (none added)
- [x] Document format changes are additive and backward-compatible (no format change)
- [x] Did not bump the version or cut a release (maintainers sign releases)

One question: `derived: true` is a constant today. I added it so an agent holding a report can tell it from one made by an older shell; if you'd rather not grow the report for that, I'll take it out and the rest stands.
