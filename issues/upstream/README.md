# Pull requests proposed to nyblnet/bento

One file per pull request: the description exactly as posted. The table is the index; update it when a pull request is opened, changed, merged or closed.

Rules for every proposal:

- One concern per pull request, from an `issue/*` branch that has been reviewed, contains upstream's current `main`, and passes `node scripts/check.mjs --affected origin/main` there.
- The description follows upstream's template (What & why, How I verified it, Checklist), opens with a short summary table (scope, format, strings, tests, size), and carries the red-on-base lines. Every rig the check lists as NOT RUN is shown by hand with `node scripts/check.mjs --red-on-base <rig> --affected origin/main`.
- Each claim in "How I verified it" was run on the merged tip that is proposed, not copied from an earlier review.
- Titles follow upstream's style: a lower-case area prefix (`slides:`, `docs:`), then what changes.

| Branch (`issue/…`) | Title | Tip proposed | Shell | Pull request | State |
|---|---|---|---|---|---|
| ai-03-agent-docs-corrections | docs: the agent guide, format reference and skill say what the app does; a rig keeps them true | `b597dd1e` | +0 B | to be opened | text ready, proof complete |
| ai-11-loaddoc-findings-after-layout | slides: the load report's findings are taken after layout, so they match validate() | `b7ebf998` | +2 B | to be opened | text ready, proof complete |
| f-07-validator-field-tokens | slides: measure() and the deck check lay out a field as the value it shows | `aea426fd` | +104 B | to be opened | text ready, proof complete |
| f-03-text-boxes-size-themselves | slides: text boxes size themselves; a badge when the text does not fit | `e3c00111` | +1,989 B | to be opened | text ready, proof complete, captures in `shots/` |

Shell sizes are against upstream `2fffc69d` (712,777 B).

## How they get opened

This run's session cannot reach nyblnet/bento's API. A helper session attached to that repository can (it is signed in as the owner), but it posts only when the owner confirms in that session; a message from another session is not enough. Until then the texts wait here.

## Next candidates (reviewed ready, pass the quick check on `2fffc69d`)

Proof run (red on base for full-tier rigs, by-hand check in the built shell, text) still owed: `f-08`, `f-05`, `ds-03`, `ds-04`, `ds-07`, `ai-05`, `f-11`, `fh-10`, `fu-34`, `fh-01` (reduced after its review: needs a confirming look), then the stacked ones once their parents land: `f-04` (on `f-03`), `f-06` (on `f-05`), `ai-06` (on `ai-05`).
