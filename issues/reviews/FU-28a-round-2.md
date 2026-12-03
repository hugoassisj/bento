# FU-28a (with AI-01) · review round 2 · FAIL · 2026-12-03

Branch `issue/fu-28a-skill-accuracy-pass` at `3861e4bb` (four commits over AI-01). Combined verdict on the skill package. No shell bytes (nothing under `slides/src` or `kernel/` changes). `test-agent-docs-facts` 147/147; `test-skill-scripts-browser` 16/16 (3/16 on AI-01).

## Blocking

1. **`scripts/test-skill-package.ts` crashes on the merged tip.** Lines ~738–739 read `.github/workflows/ci-slides.yml`, which upstream moved to `.github/checks/`; its check for a `paths:` filter is obsolete (that line was dropped on purpose in the base update); line 739 passes vacuously (it only greps `ci.yml` for "validate"). The rig is also classed **full tier** (the planner sees "playwright" in its text), so a skill-only change runs neither rig, and commit `4cf02dfe`'s claim that it runs in the unfiltered check is false. Fixed means: rewrite that block for the new CI layout, make the rig fast tier, and show it running and passing. (Patched in a scratch copy it gives 431/432 here, 371/421 on AI-01.) The extensionless `./model` import in `compactload.ts` still breaks a direct `node` run; the registered step bundles first, so that alone is not blocking (FU-46).
2. **Following the skill deletes every picture in the deck, silently.** SKILL.md ~51–54 says to drop `assets` when parsing; `app.md` ~236–239 says `drive.cjs` keeps `docId` and `collab` and says nothing about `assets`. Repro: take the starter deck's block without `assets`, add two slides, run `node drive.cjs Starter.bento.html doc.json shots`: the saved file has 0 of 7 assets and `validate` reports nothing. Fixed means: `drive.cjs` restores the deck's assets when `doc.json` has none (as `splice.mjs` already does), `app.md` says so, and the browser rig covers it.
3. **SKILL.md ~136–137 is false.** It says `dropped` lists everything the loader discarded. In a compact deck with `layout: "title-content"`: a `chart` with `role: "body"` vanished with `dropped: []`; `fx.step` on role-placed text was dropped silently; an unknown key on a role-placed element was dropped silently; the author's own ids were replaced silently. In another mix the chart was reported at a path the input does not have, with the reason "missing required html". Fixed means: the skill (§3, the role gotcha, `design-system.md`) says exactly which elements can take a role and what is lost; the loader behaviour is filed as an app follow-up (FU-50).
4. **"session" for live collaboration in added lines:** SKILL.md ~45 ("live-session credentials"), ~50 ("live-session keys"), ~71 ("identity and session").
5. **The package contradicts itself about the network.** `plugins/bento-slides/.claude-plugin/plugin.json` says the skill "downloads the latest Bento app automatically"; SKILL.md §1 says download only with network access and the user's agreement; `README.md` ~62 repeats the stale claim.

## Acceptance criteria (AI-01)

Met: body length and first 5,000 tokens (278 lines, ~2,651 tokens); front matter (695-character description, third person, names the triggers); no required network fetch; defaults phrased with reasons; five gotchas in SKILL.md; each reference indexed with a "read when" line; menu path, fonts and required fields correct. **Not met:** the published zip contains every file: `release.mjs` ~494 still zips only SKILL.md (AI-01 reverted its release change in `b437bdd3`). FU-34's `skill-package.mjs` produces the full zip on this tree; merging FU-34 conflicts only in appended regions.

## Against the skill-standard checklist

Pass: name and description limits; loader limit; body under 500 lines; contract, precedence and workflow first; references one level deep with "read when" triggers; gotchas in the main file; inspect before create; defaults scoped to fresh decks. Partial: scripts exist only as code blocks inside references (no `scripts/` folder); `drive.cjs` findings are flattened strings that never name a fix; `plugin.json` contradicts "no network"; on this shell every picture is an editor-view screenshot, 1000 px wide, with build-step badges drawn on it. Fail: no evals (AI-17).

## Acting as the agent

- A 5-slide deck from a brief following §3 (layouts and roles) on a themed fresh deck gave white slides in the system font, the editor's yellow accent, a lost chart and lost builds; the reviewer fell back to hand-written coordinates. (AI-09/AI-09b, now merged with FU-38, address much of this; re-test on top of them.)
- Two slides added to the starter: component copies without `sig` worked (overrides only `html`). Problems: finding 2, and a copied table-linked chart (`source.tableId`, undocumented) keeps showing the old data.
- One wording change on slide 3 via `splice.mjs`: correct, the rest of the file byte for byte the same, but the whole 183 KB block is rewritten for a 4-byte change (AI-07/FU-48 will offer the patch path).
- About 50 statements checked against the tip; 45 hold. The type table also leaves out `embed`.

## Notes

- Once FU-34 lands, SKILL.md should point at the bundled `assets/Bento_Slides.bento.html` instead of the download.
- `validate` does not flag an svg `asset` reference that points at nothing (app gap).
