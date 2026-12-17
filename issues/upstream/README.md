# Pull requests proposed to nyblnet/bento

One file per pull request: the description exactly as posted. The table is the index; update it when a pull request is opened, changed, merged or closed.

Rules for every proposal:

- One concern per pull request, from an `issue/*` branch that has been reviewed, contains upstream's current `main`, and passes `node scripts/check.mjs --affected origin/main` there.
- The description follows upstream's template (What & why, How I verified it, Checklist), opens with a short summary table (scope, format, strings, tests, size), and carries the red-on-base lines. Every rig the check lists as NOT RUN is shown by hand with `node scripts/check.mjs --red-on-base <rig> --affected origin/main`.
- Each claim in "How I verified it" was run on the merged tip that is proposed, not copied from an earlier review.
- Titles follow upstream's style: a lower-case area prefix (`slides:`, `docs:`), then what changes.

| Branch (`issue/…`) | Title | Tip proposed | Pull request | State |
|---|---|---|---|---|
| ai-03-agent-docs-corrections | docs: the agent guide, format reference and skill say what the app does; a rig keeps them true | `b597dd1e` | to be opened | text ready |
| ai-11-loaddoc-findings-after-layout | slides: the load report's findings are taken after layout, so they match validate() | `b7ebf998` | to be opened | text ready |
