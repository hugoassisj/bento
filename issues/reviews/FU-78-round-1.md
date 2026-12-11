# FU-78, round 1: FAIL (nine blocking findings)

Reviewed 2026-12-11: `issue/fu-78-skill-stale-colour-from-the-app` at `87a92c83`, over FU-63 `4e191074`. It carries AI-01 + FU-28a + FU-63.

Asking the app works: on the reviewer's probe deck (gradients, shadows, stacks, tables, charts, svg, layouts, components, frames, states, hidden slides, modes) the check missed nothing and reported nothing false, and the pass leaves no trace in the saved deck. What fails is everything around the pass: a crash when no shown colour moves, three truth errors, and advice that cannot be followed as written.

All findings are in `plugins/bento-slides/skills/bento-slides/scripts/drive.cjs` unless said.

## Blocking

### 1. A token change that moves no shown colour stops drive

**Where:** `:393` returns `[]` without `trials`; `:507` reads `first.trials.length`.

**Repro:** add a token, add tokens for the first time, change a number token, change an inactive mode's value, or add a mode. Exit 1, `drive.cjs stopped: Cannot read properties of undefined (reading 'length')`, the deck is not saved. The base (FU-63) exits 0.

**Fixed means:** those loads save and report.

### 2. A tiny `TIMEOUT` prints a Node warning

**Where:** `:626`. `TIMEOUT=1e-7` prints `TimeoutNegativeWarning` on stderr.

**Fixed means:** a lower bound, and a rig case.

### 3. False positive on ±100% refs

**Where:** `:428`. `fill:"#ffffff", themeRefs:{fill:"tx1 +100%"}` is reported "Bind it … bg1". Followed, the white shape turns navy. The base is silent.

### 4. A token swap is silent, and SKILL.md says otherwise

`$ink` text after a light/dark swap is ink on ink and nothing is reported. SKILL.md gotcha 1 claims "even when another slot now holds that colour". The base flagged it.

### 5. Token advice drops alpha

For `rgba(…,0.5)` bound to a token, "Write #7B2CBF there" / "Change this mode's value" makes it opaque.

### 6. Duplicate ids hide a stale literal

**Where:** `:436`, `byId` takes the first holder. The base reported it.

### 7. "Bind it" on a mirrored `fill`/`stroke` does not take alone

On an element with `fills`/`strokes`, binding the mirrored `fill` or `stroke` leaves the literal in place and raises a new `theme-ref-stale`.

### 8. Two old colours in one string get one finding

`linear-gradient(#FF9E8A, #111111)` as a background: one finding, with advice for one colour.

### 9. The advice rewrites text that is not a colour

`Ticket #222` and `&#9733;` are rewritten as colours (`&rgba(42,157,143,0.2);`).

## What passed

- **Side effects:** none. Outputs of the new drive, of a copy with the check skipped, and of the base are byte-identical after normalising the per-run sync actor id. Pictures identical. A locked deck is refused before any browser starts.
- **Truth both ways:** probe deck 0 missed, 0 false. The starter restyled seven ways matches the reviewer's own oracle. Exceptions are findings 3, 4 and 6.
- **Advice followed literally:** all at once, the re-run is clean; one at a time 41/44 (findings 7 and 8).
- **Colour forms, sentinel-coloured decks, two equal slots:** pass.
- **Cost:** +3.5 to +5.5 s per run, flat in deck size (starter 10.3 s vs 4.9 s; 60 slides 6.3 s vs 2.8 s).
- **Fuzz:** 1,683 script runs, 66 browser runs and the TIMEOUT extremes. No stack trace; warnings only in finding 2; finding 1 surfaced here.
- **Agent tasks from the rebuilt zip:** all three completed (7-slide update clean; starter to dark navy and amber with 8 warnings followed and a clean re-run; fifth card plus logo splice byte-exact).
- **Earlier rounds' repros:** no regression.

## Commands (Node 24, load 10–36)

- `tsc -b` and `build:single` pass. Single file 694,757 B; no shell bytes changed.
- i18n, modelkeys and schema `--check` pass. ci-registered 2558/2558, mutant anchors 89/89.
- `check.mjs --affected origin/main`: 6 passed, 8 cached, 0 failed.
- agent-docs-facts 147/147, skill-package 611/611, skill-zip 46/46, scripts-fuzz 78/78, scripts-browser 41/41, stale-colour 56/56 (30 seeds).
- The new rigs fail against the base's `drive.cjs` (stale-colour 14 failures, fuzz 15, package 11).

## Notes (outside this branch)

- A table without `columns` vanishes with `dropped: []`.
- Removing a palette slot is not seen as a change.
- A second run on the saved deck cannot see the theme change.
- The stale-colour rig took 223 s under load against 108 s stated; the fuzz rig is near the 5 s fast budget.
- Not checked: the dev server on the reviewer's port was never started.
