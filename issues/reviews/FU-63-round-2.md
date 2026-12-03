# FU-63, round 2: FAIL

Reviewed 2026-12-03: `issue/fu-63-skill-final` at `24659dc3`, 7 commits over round 1's `ce52dd0a`. It carries the skill package stack AI-03 → AI-01 → FU-28a → FU-63. The branch adds no shell bytes.

## Round 1

All four blocking findings and all seven notes are fixed. Finding 1 was confirmed in the app:

- On `image-left`, a picture keeps `radius`, `opacity` and `fx.step`.
- In a deck's own layout, a picture keeps only `src`, `fit` and `link`.

Nothing from FU-28a rounds 2–3 came back:

- 7/7 pictures are kept.
- The svg format statement is correct.
- Password-protected and compact decks are refused.

## Statements checked against the code and in the app (all hold)

- A fresh deck's bindings survive `loadDoc`: `bg1` on a slide background, and `$display` as a `fontFamily` token.
- A compact frame rect without `fill` comes out `#F7A600` with radius 12.
- A `layouts` entry without `elements` stops boot (FU-68).
- A `null` element and a `null` token are dropped, and the deck opens.
- `paletteOf`: unset `bg2`/`tx2` follow `color`/`background`.
- The swap facts: slides bound to `tx1`, plus the white unbound panels and the table header in the starter.
- `inspect --slide` gives `backgroundBound` and `bound`, and `TIMEOUT` defaults to 30.
- The findings shape, and the `--asset` forms.

## Blocking

### 1. The new stale-colour filter hides real stale copies

- **Where:** `drive.cjs`, around line 220.
- **What goes wrong:** dropping any old colour the new theme still has in some slot hides exactly the light/dark swap the skill teaches.
- **Repro:**
  1. Make a deck with `bg #FFFFFF`, `color #111111`, a slide bound to `bg1`, and a text box with unbound `color: "#111111"`.
  2. Swap background and colour.
  3. Run `drive.cjs`. It reports 0 warnings, while the screenshot shows the text invisible (ink on ink). Round 1's drive reported it.
- **Also hidden:** an accent moved to another slot. Changing the accent to teal while keeping coral as `accent2` leaves 23 coral copies unreported (`chartPalette[0]`, `option.color[0]`, …).
- **Fixed means:**
  - Skip paths bound by `themeRefs`, whether the slide's or the element's. Those were the false positives.
  - Keep flagging unbound literals.
  - Add rig cases: an unbound `tx1` literal in a swap, and an accent moved to `accent2`.

### 2. Stack traces are still possible

- **A directory passed as the deck:** `inspect.mjs:23` and `splice.mjs:31` crash with a raw EISDIR.
- **`"format": {"toString":1}` in the block:** crashes `inspect.mjs:33` and `splice.mjs:41`, both outside their `try`.
- **Non-string `html` on role-placed text in a compact `doc.json`:**
  - When the `html` is `null`, a number, an object or `true`, the app's `loadDoc` throws. That is an app bug, now FU-72.
  - `drive.cjs` then prints the page's whole stack inside `error`, with the fix "Check the arguments".
- **Fixed means:** every such case gives one JSON `{error, fix}` that names the problem.

### 3. `--asset` gaps

- **Incomplete `usedBy`:** it ignores `layouts`, `code` asset ids and `embed.doc`. A logo used only in a layout reports `usedBy: []`.
- **Misleading fix for a huge file:** a file too big to embed (≥ ~400 MB) gets the fix "check that doc.json is a full bento/slides document".
- **Missing key accepted:** `--asset __proto__` reports `replaced: true` for a key that was not there.
- **Argument order:** `--data-uri` placed before the key is read as the key, so the error names the file as missing.

### 4. `TIMEOUT` does not reach the picture pass

- `photographShow` keeps a hard-coded 30 s `waitForSelector`.
- The bundled shell has no `renderAll`, so `shots` always takes that path.
- As a result, `app.md`'s "90 s instead of 30 to open the deck" holds for only one of the two page opens.

## Passed

- **Commands:**
  - `tsc -b` and `build:single` pass, and i18n is current.
  - `test-ci-registered` 2550/2550 and anchors 89/89.
  - Quick check: 26 passed.
- **Skill rigs:**

  | Rig | Here | On `ce52dd0a` |
  |---|---|---|
  | agent-docs-facts | 147/147 | |
  | skill-package | 624/624 | 603/624 |
  | skill-zip | 46/46 | |
  | skill-scripts-browser | 40/40 | 38/40 |
  | skill-scripts-fuzz | 16/16 | 7/16 |

- **Fuzz:** 5,066 script runs, 40 full `drive.cjs` browser runs on fuzzed starter documents, and 30,000 in-process calls. The only failures are finding 2.
- **Agent tasks from the zip alone:**
  - (a) Cream/terracotta/green update: clean on the first load.
  - (b) Starter to dark navy: one table body bound to `tx2 -74%` came out dark on dark. It was caught from the photo.
  - (c) Component cards: one documented `frame-child-spills` case. `--asset` left the rest of the file byte-identical, and the locked copy was refused by all three scripts.

## Notes

- The quick-check planner flagged `test-skill-scripts-fuzz.mjs` at 7.6 s under load (2–3 s when idle). Trim it, or move it to the full tier.
- Product names in commit messages `c9677b7d` and `29416aaf` are already among the known blemishes. They will be settled at squash time.
- `plugin.json` stays at 1.0.6, as intended.
