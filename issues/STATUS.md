# Status of the backlog (as of 2026-12-17)

This file is the durable record of the implementation run. **Whoever continues the work updates it and pushes it after every review verdict, and saves every failed review's findings under [`reviews/`](reviews/).** The first run kept its state only in a session's scratch space and lost it when that session died.

## Where things stand

- **Base:** the fork's `main` was fast-forwarded on 2026-12-02 from `29b5c80` to `86fb9bc` (96 upstream commits; bento/slides is still 1.3.0). All 64 `issue/*` branches were cut from `29b5c80`.
- **Base update, done 2026-12-02:** the new `main` was merged into all 64 branches, parents before children (a child received its parent's updated tip). Nothing was rebased or force-pushed. Each merged tip passed `build-i18n --check`, `test-ci-registered`, `test-mutant-anchors` and `tsc -b` before it was pushed. 61 merged by rule; `mp-06` and `f-10` needed one import line each in `editor.ts`; `mp-12` kept its own row of the morph rig (see its line below).
- **First run:** 2026-11-23 to 2026-11-25, stopped by a usage limit with 13 subagents in flight. 266 commits on 64 branches, every one authored and committed as the owner.
- **Counts:** 115 issues in the index. 58 have a branch (57 IDs plus the `AI-09b` split), plus 6 follow-up branches.

## Branches

Status words: **ready** = an independent review passed. **ready?** = wave 1; the verdict row was not recovered, but nothing queued them for rework and later work was stacked on them: re-confirm with one review before proposing. **review** = pushed, review owed. **rework** = a review failed and the findings were lost with the run: review again, then fix. **carried** = final review failed after three rounds; a follow-up branch on its tip carries the fix.

| ID | Branch (`issue/…`) | Cut from | Status | Next |
|---|---|---|---|---|
| F-01 | f-01-layouts-follow-theme | main | rework | `test-slides-connectors.ts` fails on it ("the Shape menu makes a Double arrow as {shape: arrow, heads: 2}"); fresh review, round 3 |
| F-03 | f-03-text-boxes-size-themselves | main | ready | round 3 passed 11-25 |
| F-04 | f-04-pasted-text-keeps-formatting | F-03 | ready | round 3 passed 11-25 |
| F-05 | f-05-actions-become-commands | main | ready | |
| F-06 | f-06-palette-unavailable-and-synonyms | F-05 | ready | |
| F-07 | f-07-validator-field-tokens | main | ready | +128 B |
| F-08 | f-08-validator-flags-silent-accepts | main | ready | |
| F-09 | f-09-validator-sees-what-people-see | F-08 | ready | contrast mostly skipped on the starter: see FU-12 |
| F-10 | f-10-check-deck-panel | F-07 + F-09 | ready | |
| F-11 | f-11-unreadable-doc-block-recovery | main | ready | final review PASSED 2026-12-03 (tip `84dde03d`): [`reviews/F-11-round-final-2.md`](reviews/F-11-round-final-2.md), with a draft PR description. Seven small items before proposing (one-line: refuse an empty decrypted block). +3,242 B. First upstream candidate |
| AI-01 | ai-01-skill-package-rebuild | AI-03 | carried | by FU-28a |
| AI-02 | ai-02-generated-agent-reference | AI-03 | ready | merge MP-13's two new validator codes into its findings list |
| AI-03 | ai-03-agent-docs-corrections | main | ready | |
| AI-04 | ai-04-bento-agent-cli | AI-06 | ready | add a Gate 1 assertion to its rig |
| AI-05 | ai-05-bento-check-report | main | ready | |
| AI-06 | ai-06-window-bento-render | AI-05 | ready | |
| AI-07 | ai-07-outline-patch-stats | main | carried | round 3 (final) FAILED 2026-12-03 on one class: a move or resize of an element an auto-layout frame lays out replies ok but is not kept ([`reviews/AI-07-round-3.md`](reviews/AI-07-round-3.md)). All 7 criteria met; 900-patch fuzz otherwise clean. Carried by FU-48. +16,496 B |
| AI-08 | ai-08-compact-design-system | main | ready | with FU-38 (passed 2026-12-03); propose as one branch |
| AI-09 | ai-09-layout-role-never-drops | AI-08 | carried | round 3 (final) FAILED 2026-12-03 ([`reviews/AI-09-AI-09b-round-3.md`](reviews/AI-09-AI-09b-round-3.md)): roles named after `Object.prototype` members silently lose text; kept elements can share an id with a slot (Delete removes both). Everything else passed, incl. 20,000-case property test and FU-67 fixed. Carried by FU-70. +480 B |
| AI-09b | ai-09b-four-new-layouts | AI-09 | carried | round 3 (final) FAILED with AI-09 (inherits both findings; its own additions passed: 78 applies/undos/redos exact, new layouts clean, 1.3.0 opens them). Carried by FU-70. +1,637 B |
| AI-10 | ai-10-frames-fit-text-stretch-hug | main | ready | |
| AI-11 | ai-11-loaddoc-findings-after-layout | main | ready | |
| AI-12 | ai-12-binding-losses-stale-token | AI-11 | carried | by FU-36 |
| AI-13 | ai-13-accent-one-operation | main | ready | |
| AI-14 | ai-14-replace-from-json-robust | main | carried | by FU-39 → FU-57 |
| SC-01 | sc-01-showcase-validates-clean | F-07 | ready | round 3 passed 11-25; unblocks SC-04 |
| SC-03 | sc-03-tour-visible-stale-notes | main | ready | |
| SC-05 | sc-05-start-from-scratch-choice | main | ready | |
| DS-01 | ds-01-auto-layout-presets-worded-labels | main | rework | fresh review, round 3 |
| DS-03 | ds-03-frames-adopt-dropped | main | ready | |
| DS-04 | ds-04-library-tab-components | main | ready | |
| DS-05 | ds-05-theme-colour-edit-per-mode | main | ready | |
| DS-07 | ds-07-token-chips-value-and-name | main | ready | |
| DS-08 | ds-08-add-mode-left-panel-scroll | main | ready? | |
| DS-09 | ds-09-toolbar-jump-on-selection | main | ready? | |
| DS-10 | ds-10-worded-arrange-menu-tidy-up | main | carried | by FU-35 |
| DS-11 | ds-11-design-token-import-export | main | rework | fresh review, round 3 |
| MP-02 | mp-02-build-order-list | MP-03 | ready | |
| MP-03 | mp-03-step-badge-reorder | main | ready? | |
| MP-06 | mp-06-present-only-export-notes-choice | main | ready? | |
| MP-07 | mp-07-black-screen-clicker | main | ready? | |
| MP-08 | mp-08-in-show-help-sheet | MP-07 | ready | |
| MP-09 | mp-09-jump-to-slide-audience | MP-08 | ready | |
| MP-10 | mp-10-speaker-view-steps-notes-timer | main | ready | |
| MP-11 | mp-11-laser-from-speaker-view | main | ready | round 2 passed 11-25; conflicts with MP-08 in `present.ts` `flashPresentMsg`: resolve as `(text, ms = 1400, root = overlay)` |
| MP-12 | mp-12-play-slide-in-place | main | rework | round 2 failed (a touch tap no longer stops play). The merge kept this branch's Play slide row of `scripts/test-slides-ux-morph-browser.mjs`; upstream's drawn-sequence row (the guard for #1005) was dropped with Play transition and **must be ported** to a show started from a later slide before this is proposed |
| MP-13 | mp-13-hover-reveal-one-picker | main | review | round 3 owed |
| MP-14 | mp-14-pdf-export-options | main | ready | |
| MP-15 | mp-15-present-from-beginning-and-here | main | ready | upstream #1005 now requires draw sequence "1,2" when a show starts partway: re-run its rig on the new base |
| DT-02 | dt-02-chart-type-switch-keeps-data | main | ready? | |
| DT-03 | dt-03-chart-from-table-numbers | main | rework | `slides/src/model.ts` imports `./countnumber` without `.ts`, which breaks ten node rigs; owner decision: store the link in `option.series[i].encode.y` |
| DT-10 | dt-10-code-block-tab-paste-language | FH-02 | rework | fresh review, round 3 |
| FH-01 | fh-01-placeholder-prompt-not-content | main | ready | confirming review PASSED 2026-12-03 ([`reviews/FH-01-02-03-confirm.md`](reviews/FH-01-02-03-confirm.md)). P0; +66 B; upstream candidate |
| FH-02 | fh-02-tab-in-plain-text-box | FH-01 | carried | round 3 (final) FAILED 2026-12-05 ([`reviews/FH-02-FH-03-round-3.md`](reviews/FH-02-FH-03-round-3.md)) on three small defects: a false decision line about code blocks; a whitespace-only text after a break makes the next line move; a selection edge between list items loses the selection. A–D fixed; 2,700-box checker otherwise clean; behaves like `main`. Carried by FU-76. +2,565 B over FH-01 |
| FH-03 | fh-03-caret-where-clicked | FH-02 | carried | round 3 (final) failed only through FH-02; its own code passed (caret 48/48, touch 29/29). Carried by FU-76. +755 B |
| FU-76 | fu-76-tab-whitespace-and-list-edges | FH-03 | review | round 1 FAILED 2026-12-11 ([`reviews/FU-76-round-1.md`](reviews/FU-76-round-1.md)): a bullet holding only a no-break space moves when it should not and stays when selected (real input); a bolded space between words no longer counts; settling changes which empty items count (API only). Round-3 findings fixed; 552 real-gesture cases otherwise match FH-03. +528 B. Fixing; round 2 after |
| FH-05 | fh-05-empty-state-title-layout | FH-01 | ready | |
| FH-06 | fh-06-drop-image-on-canvas | main | ready? | |
| FH-10 | fh-10-toasts-announced | main | ready | |
| FU-28a | fu-28a-skill-accuracy-pass | AI-01 | carried | round 3 (final) FAILED 2026-12-03 on five new findings (svg asset format wrong; role images not always removed; two scripts throw stack traces; accent change leaves chart colours; card in a copy frame spills) ([`reviews/FU-28a-round-3.md`](reviews/FU-28a-round-3.md)). Three agent runs otherwise clean. Carried by FU-63 |
| FU-42 | fu-42-table-colour-stays | main | ready | round 2 PASSED 2026-12-03 ([`reviews/FU-42-round-2.md`](reviews/FU-42-round-2.md)). Shipped 1.3.0 bug; +80 B; upstream candidate |
| FU-48 | fu-48-patch-frame-set-kept | AI-07 | carried | round 3 (final) FAILED 2026-12-03 ([`reviews/FU-48-round-3.md`](reviews/FU-48-round-3.md)): writes to elements already moving before the patch (derive cycle after Shift+A on two shapes + connector, FU-60) reply ok but are not kept. `mainSig` change proven safe against `main` and 1.3.0; 1,680-patch fuzz clean otherwise. Carried by FU-71. +18,730 B with AI-07 |
| FU-71 | fu-71-patch-refuses-moving-writes | FU-48 | review | round 1 FAILED 2026-12-05 ([`reviews/FU-71-round-1.md`](reviews/FU-71-round-1.md)): with two connectors in the frame the advice loops (each way out is refused naming itself or the other); findings on moving decks describe the 13-pass state, not the stored deck. Round-3 blocker fixed; "ok means taken" held across 2,404 + 500-patch fuzz. +418 B. Fixing; round 2 after Round-1 fix pushed 2026-12-11 at `86211e37` (advice is one op list naming every connector, findings judged on the stored deck; implementer's fuzz: 1,201/1,201 advice follow-throughs, 0 false findings). Held back from review: its own fuzz shows a `set x` on a frame child in a multi-op patch replying ok without being kept, and one flaky rig check; both sent back before round 2. |
| FU-57 | fu-57-replace-json-final | FU-39 | carried | round 3 (final) FAILED 2026-12-05 ([`reviews/FU-57-round-3.md`](reviews/FU-57-round-3.md)) on older AI-14/FU-39 code: a reply repeating a slide id is summarised falsely ("Nothing would change" beside 19 → 20). Every round-2 finding fixed; overlay listeners clean; truth test 22/22. Carried by FU-74. +9,340 B for the stack |
| FU-74 | fu-74-replace-json-repeated-slide-id | FU-57 | review | round 1 FAILED 2026-12-11 ([`reviews/FU-74-round-1.md`](reviews/FU-74-round-1.md)): a repeated frame's copied children keep the original's `parentId` and `groupId`, so "add a fourth stat" gives an empty column and overprints the third (the editor's Duplicate moves them into the copy). Repeated slides, layouts, comments right; truth test 28 replies exact. +484 B. Fixing; round 2 after Round-1 fix pushed 2026-12-11 at `d6b22ad3`: repeated elements go through the editor's own `freshGroups` and `adoptComponents`, so copied frames, groups and instances keep their structure; a copied connector joins the copies only when everything it attaches to was copied (this goes beyond Ctrl+D, recorded in DECISIONS); one new string "Same slides under a new id". Round 2 review running. 705,062 B. |
| FU-63 | fu-63-skill-final | FU-28a | carried | round 3 (final) FAILED 2026-12-05 ([`reviews/FU-63-round-3.md`](reviews/FU-63-round-3.md)): stale-colour still mis-models the app's binding (refs on `fillGradient`/`shadow`/`fills` and in layouts never re-derived; shadow tokens skipped; inactive token modes flagged; advice to bind unbindable paths); a huge `TIMEOUT` breaks the error contract. All round-2 findings fixed; 1,633-run fuzz otherwise clean. Carried by FU-78 |
| FU-78 | fu-78-skill-stale-colour-from-the-app | FU-63 | fixing | round 1 FAILED 2026-12-11 at `87a92c83` ([`reviews/FU-78-round-1.md`](reviews/FU-78-round-1.md)), nine findings: a token change that moves no shown colour crashes drive and the deck is not saved; a tiny `TIMEOUT` prints a Node warning; a false positive on ±100% refs; a token swap goes unreported; token advice drops alpha; duplicate ids hide a stale literal; "Bind it" on a mirrored `fill`/`stroke` does not take; two colours in one string get one finding; the advice rewrites `Ticket #222` and `&#9733;` as colours. The app-asked pass itself is true both ways on the probe deck and leaves no trace. Fix requested. Shell bytes unchanged |
| FU-34 | fu-34-skill-zip-whole-folder | main | ready | |
| FU-35 | fu-35-tidy-up-fits-and-settles | DS-10 | review | round 1 owed |
| FU-36 | fu-36-load-report-advice-true | AI-12 | review | round 1 owed |
| FU-38 | fu-38-compact-bindings-safe | AI-08 | ready | round 2 PASSED 2026-12-03 (AI-08 + FU-38 together, tip `2e3f551f`): [`reviews/FU-38-round-2.md`](reviews/FU-38-round-2.md). Seven small notes to settle before upstream; the table-colour fix must move to FU-42. Unblocks AI-09 and AI-09b (merge this tip into them). +4,743 B |
| FU-70 | fu-70-compact-roles-own-keys-unique-ids | AI-09b | carried | round 3 (final) FAILED 2026-12-11 ([`reviews/FU-70-round-3.md`](reviews/FU-70-round-3.md)): an author element written first keeps a layout element's id, so Apply layout deletes it and the double-click shortcut breaks (the editor finds slots by id); `like` furniture copies a layout's own item frames (inherited). Own oracle over 15,000 slides otherwise agrees; 1.3.0 opens. Carried by FU-81. +2,177 B over AI-09b |
| FU-81 | fu-81-layout-ids-stay-with-the-layout | FU-70 | review | implemented 2026-12-11 at `cd927614` (3 commits over FU-70 `c8bc6db9`): layout and `like` elements keep their ids, author elements carrying them are renamed, author references resolve among author elements first; a layout's own elements are never furniture. Implementer's numbers: browser rig 66/66 (58/66 on base), compact-layouts 220/220, agent-decks 140/140 at 5,000 cases. Known and left: Apply Title + content on a stats slide leaves `lst-stat*` with a dangling `parentId` (existing `applyLayout` behaviour). Round 1 review running. +642 B over FU-70 |
| FU-39 | fu-39-replace-json-nothing-unseen | AI-14 | carried | round 3 (final) FAILED 2026-12-03 on three new findings (Ctrl+V reaches the deck behind kernel dialogs; gender agreement in pt/es/it; long titles cut without ellipsis); truth test 43/43 exact ([`reviews/FU-39-round-3.md`](reviews/FU-39-round-3.md)). Carried by FU-57 |

## Base update and verification, 2026-12-17

**Read this before the branch table: every verdict in the table was given on the old base. A branch is proposable only if it also passes here.**

- **Base:** the fork's `main` was fast-forwarded from `86fb9bc7` to upstream `2fffc69d` (35 commits; bento/slides is 1.3.2). Upstream's `main` was merged into the `issue/*` branches, parents before children; nothing was rebased or force-pushed. **71 of 74 branches contain `2fffc69d`.** Not merged yet: `dt-10` and `mp-12` (rework owed, do it with the merge) and `mp-14` (upstream merged #1133, print one page per click step, which overlaps it: reconcile first).
- **`FH-01` was reduced.** Upstream's #1156 fixed the placeholder prompt its own way. The branch now takes upstream's design and keeps only what upstream lacks: a placeholder that is typed into and emptied again saves as empty (rig 22/22 on the merged build, 20/22 on upstream's; upstream's canvas rig 53/53). Its review predates the reduction.
- **Changelog:** every branch's entries sit under `## [Unreleased]` again (the merges had left them under released headings).

**What upstream now requires of a pull request** (DECISIONS 2026-12-06 and the check itself):

- No mutant suites; `test-mutant-anchors.mjs` is gone.
- **Red on base.** `node scripts/check.mjs --affected origin/main` runs each rig the change edits against the base's source, and it must go red there **on a row**. A rig that passes on base, or crashes there without printing a failed row (for example because it imports a function the base does not have), fails the check. A rig the quick check lists as NOT RUN is shown by hand with `node scripts/check.mjs --red-on-base <rig> --affected origin/main`, and the lines go in the pull request body. A change with no behaviour change needs `Red-on-base: <rig> none — <reason>` in the pull request's LAST commit message.
- Undo is a delta now (`store.ts`, `undodelta.ts`); every element can carry `html`; new keys `morph` on text and code, `theme.brand`, `theme.morphPathColor`, `theme.morphExitColor`; a deck shared live (`collab.sync`) is edited with `scripts/bento-edit.ts`, not in place.

**Verification on `2fffc69d`** (`tsc -b`, then `node scripts/check.mjs --affected origin/main`, on each merged tip). 43 of 71 branches checked so far; the other 28 are listed at the end.

Pass (28): `ai-03`, `ai-05`, `ai-06`, `ai-11`, `ai-12`, `ai-14`, `ds-01`, `ds-03`, `ds-04`, `ds-07`, `ds-08`, `ds-09`, `ds-10`, `ds-11`, `f-03`, `f-04`, `f-05`, `f-06`, `f-07`, `f-08`, `f-11`, `fh-01`, `fh-02`, `fh-05`, `fh-06`, `fh-10`, `fu-34`, `fu-35`. A pass here still leaves the full-tier rigs' red on base to show by hand before proposing.

Fail (15), by cause:

| Branch | What fails | Kind |
|---|---|---|
| `ai-01` | `test-skill-package.ts` | real: the skill carry chain (FU-78) owns it |
| `ai-02` | `test-agent-docs.ts`; `test-slides-compact-layouts.ts` crashes on base (a file the base lacks) | real + red-on-base crash |
| `ai-04` | `test-ci-registered.ts` passes on base | needs a waiver line or a row that reaches the change |
| `ai-07` | `test-embed.ts` ("the allowed frame was actually requested", timing-sensitive under load: re-run alone) | probably load |
| `ai-08`, `ai-09`, `ai-09b`, `ai-10` | `test-gate-parity.ts` crashes on base ("origin/main is not in this clone"); `test-ci-registered.ts` passes on base; `ai-10` also `test-slides-agent-decks.ts` passes on base | red on base |
| `ai-13` | `test-slides-set-accent.ts`: "one undo restores the accent and every bound literal" (29/30) | real: upstream's undo rewrite |
| `ds-05` | `test-slides-tokens.ts` crashes on base (`themeSharedByModes is not a function`) | red-on-base crash |
| `dt-02` | `test-slides-chart-convert.ts` crashes on base, no row | red-on-base crash |
| `dt-03` | ten node rigs (the known `./countnumber` import) | real, already in rework |
| `f-01` | `test-embed.ts`, `test-slides-connectors.ts` | real, already in rework |
| `f-09` | `test-slides-contrast.ts` crashes on base, no row | red-on-base crash |
| `f-10` | `test-slides-pt-br.mjs`, `test-slides-accent-contrast.ts`, `test-slides-check-deck.ts`; inherits `f-09`'s crash | real |

The red-on-base crashes share one fix: the rig must fail a row on the base instead of throwing at import (read the function through a guarded import and fail the rows that need it).

Not yet checked (28): `fh-03`, `fu-28a`, `fu-36`, `fu-38`, `fu-39`, `fu-42`, `fu-48`, `fu-57`, `fu-63`, `fu-70`, `fu-71`, `fu-74`, `fu-76`, `fu-78`, `fu-81`, `mp-02`, `mp-03`, `mp-06`, `mp-07`, `mp-08`, `mp-09`, `mp-10`, `mp-11`, `mp-13`, `mp-15`, `sc-01`, `sc-03`, `sc-05`.

**Proposals to upstream** are tracked in [`upstream/`](upstream/README.md): one file per pull request with the description as posted. Upstream has 35 open pull requests (checked 2026-12-17); none overlaps a branch here except #532 (the Assistant) and #1164 (text box background, border, radius, padding: same files as `f-03`, different purpose).

## Verification on the new base (2026-12-02)

Every branch's added or changed rigs and upstream's quick check were run on the merged tips. 60 of 64 pass. Real failures, none caused by the merge: `F-11`, `F-01`, `DT-03`, `FU-28a` (see their rows). Timing-sensitive under load, pass when re-run alone: `test-slides-notes-pane-browser.mjs` (already FU-21) and the embed rig's "the allowed frame was actually requested".

## Run queue (second run, started 2026-12-03)

The owner's instruction on 2026-12-03: continue the original plan, solve every planned issue ruthlessly, **no bugs allowed** (any reproducible defect in a branch's own code fails its review). Rule-skipped issues (format change, needs upstream, kernel, proposal, parked) stay skipped unless named. Batches of about five agents; this list is the order.

1. **In flight:** FU-71 round-1 fix (carries AI-07 + FU-48); FU-74 round 2 review (carries the Replace from JSON stack); FU-76 round-1 fix (carries FH-02 + FH-03); FU-78 round-1 fix (carries the skill stack); FU-81 round 1 review (carries AI-09 + AI-09b + FU-70).
2. Reviews owed: MP-13 round 3, FU-35 round 1 (with DS-10), FU-36 round 1 (with AI-12). Confirmation reviews for the wave-1 "ready?" branches, grouped: FH-01 + FH-02 + FH-03; MP-03 + MP-07 + DS-08 + DS-09; DT-02 + MP-06 + FH-06.
3. Reworks whose findings were lost (audit, fix, then review): F-01, DS-01, DS-11, MP-12, DT-03, DT-10.
4. Revive dependents once parents pass: F-02, DS-02 (F-01); SC-04 (SC-01); DT-07 (DT-03); AI-15, AI-16, AI-18 (AI-07, FU-39, FU-36); AI-17 (AI-01, AI-04).
5. Not started, in scope: DS-15; MP-16 (sections, owner-approved format); MP-18, MP-19; DT-01, DT-04, DT-06, DT-08, DT-12, DT-13, DT-14; FH-18, FH-07, FH-11 to FH-17, FH-19, FH-20.
6. Follow-ups in FOLLOWUPS.md, small and shipped bugs first: FU-49 (folded into the FU-39 fix), FU-40, FU-46, FU-41, then the FU-01..FU-33 list (each written up as a proper issue before work), FU-28 b–m, FU-26, FU-27, FU-43..FU-47.

## Not started

**In scope, by the owner's word during the first run**

- `AI-15`, `AI-16`, `AI-18` once `AI-07`, `FU-39` and `FU-36` pass; `AI-17` once `AI-01` (via FU-28a) and `AI-04` are ready.
- `MP-16` slide sections, stored as `Slide.section?: { name }` (the owner named this format change explicitly).
- Waiting on a parent: `F-02` and `DS-02` (after `F-01`), `SC-04` (after `SC-01`, now ready), `DT-07` (after `DT-03`).
- Remaining epics: `MP-18`, `MP-19`; `DT-01`, `DT-04`, `DT-06`, `DT-08`, `DT-12`, `DT-13`, `DT-14`; `FH-18` first, then `FH-07`, `FH-11` to `FH-17`, `FH-19`, `FH-20`.
- `DS-15` (new on 2026-12-02, from upstream discussion #1088).
- Follow-ups in [`FOLLOWUPS.md`](FOLLOWUPS.md).

**Skipped by rule** (add the ID to the run instruction to include one)

- Format change: `DS-06`, `MP-01`, `MP-04`, `MP-05`, `MP-17`, `DT-05`, `DT-11`, `FH-04`, `FH-08`.
- Needs the upstream maintainer: `SC-02`, `AS-01` to `AS-05`, `FH-09`. Depending on `AS-01`: `AS-06` to `AS-10`.
- Kernel zone: `DT-09`. Proposals: `DS-12`, `DS-13`, `DS-14`. Parked: `PK-01` to `PK-04`.

## Decisions the owner made during the first run

- Three review rounds, not two. A final fail becomes "carried" plus a follow-up branch on the failed branch's tip.
- Every AI-authoring feature originally planned is in scope (`AI-07`, `AI-15`, `AI-16`, `AI-17`, `AI-18`), held to a higher quality bar, with attention to token and call economy. No tool-server work beyond `AI-18`.
- Docs, skills and tools follow current industry practice; layout and design guidance may draw on established references, but must not make every deck look the same. Motion advice is tempered.
- `FU-34` may edit `scripts/release.mjs` (no version bump, no signing files).
- Built-in layout sizes are raised for new slides only.
- Format keys follow the published specification where one exists.
- `DT-03` stores the table link in `option.series[i].encode.y`.

## Conventions the first run settled (keep them)

- **Stacks:** a child branch is cut from its parent's tip. When the parent changes, its new tip is **merged** into the child. Nothing is rebased or force-pushed; new commits only, pushed after each commit.
- **Dependencies:** a dependent of a branch that is not ready is dropped, and revived when the parent passes.
- **Worktrees** under `.worktrees/<id>`; reviewers use `.worktrees/review<round>-<id>`. A rig is proven failing on its base in a separate detached worktree.
- **Dev-server ports** are unique per agent and only ever rise; the first run ended at 5237.
- **Never** `git stash`, never a broad `pkill`.
- **Rigs** abort http(s) requests, block WebSockets and set `localStorage['bento-offline'] = 'on'`.
- **Wording in commits and added lines:** no vendor, product or model names, and not the word "session" for live collaboration.
- **Combined check:** throwaway `waveN-combined` worktrees, never pushed.
- Baseline shell on `29b5c80` was 689,299 B; the wave 2 combined build was 697,433 B.

## Known blemishes to fix when squashing for upstream

Commit messages that mention a product name or "session" and cannot be reworded without rewriting history: `FU-34` (`c1cf14f3`, `07140f84`), `AI-01` (`c9677b7d`, `29416aaf`), and messages on `AI-04`, `SC-03`, `SC-05`, `AI-07`. None is an attribution line. Squash or reword when proposing upstream.

## Backlog claims the first run found wrong

- `F-07`: two acceptance criteria cannot be met as written, because the starter's ghost numeral really does overflow by 35 px; moved to `SC-01`.
- `DT-03`: cannot be met without new stored data (hence the owner's decision above).
- `MP-11`: the 0.01 px tolerance is unreachable in Chromium (about 0.016 px).
- Agent docs: 35 false or stale statements and 20 gaps, tracked as FU-28c.

## What upstream changed (29b5c80 → 86fb9bc), and what it means here

- **Nothing upstream fixes or invalidates a backlog issue.** The slides editor was quiet: five slides commits (People panel identity, a show started partway no longer flashes slide 1, saved files never carry a raw NUL, a live deck joins its host's relay).
- **Four new unreleased apps:** `draw`, `form`, `mail`, `talk` (all 0.1.0). They use the kernel's shared menu and dialog primitives; none imports from `slides/`.
- **Verification changed completely** (2026-11-28): see `00-READ-FIRST.md` section 3. One GitHub workflow runs the quick check; browser rigs moved to `.github/checks/ci-slides.yml` and are run by hand.
- **62 of the 64 branches conflict with the new main, almost all mechanically.** Rules:
  - `CHANGELOG.md`: keep both; upstream's blocks first, the branch's block after, inside `[Unreleased]`.
  - `docs/DECISIONS.md`: keep both; the branch's entries go at the very end.
  - `slides/src/i18n/packed.ts`: never hand-merge; take either side and run `node scripts/build-i18n.mjs`.
  - `.github/checks/ci-slides.yml` (renamed from `workflows/`): keep upstream's new step and the branch's; drop `fu-28a`'s `paths:` line.
  - `AGENTS.md` on `ai-02`: keep both.
  - Real source conflicts: `f-10` and `mp-06` (one import hunk each in `editor.ts`), `mp-12` (the morph rig).
- **Upstream pull requests in flight that touch the same ground** (both by another outside contributor, unreviewed on 2026-12-02):
  - #1101 "Morph blueprint mode": adds a per-element `morph: { animatePath, duration, infinite }` and edits the Animate inspector and `present.ts`. Overlaps `MP-05`; sits beside `MP-02` and `MP-12`. Do not build `MP-05` until this settles.
  - #1082 "brand a slide deck": a custom logo and name in the editor's top bar (`theme.brand`). No overlap with theme presets (`F-02`), but it edits the same schema and model files.
- Upstream PR #532 (the Assistant) has not moved since September.

## What upstream changed (86fb9bc → a787d6c4, checked 2026-12-11), and what it means here

The fork's `main` is 30 commits behind upstream and has nothing of its own. Upstream released slides 1.3.1 (2026-12-05) and 1.3.2 (2026-12-10). **Nothing below has been applied yet:** every branch is still on `86fb9bc`.

**Rules that changed (bind every branch once the base moves)**

- **Mutant suites are gone** (#1123): `scripts/test-mutant-anchors.mjs` and every `*-mutants` rig are removed. Drop that command from the briefs when the base moves.
- **Red on base** (#1123, #1125; #1143 open): `node scripts/check.mjs --affected` now runs each changed rig against the base's source, and it must fail there. A change with no behaviour change carries a `Red-on-base: <rig> none — <reason>` line in the pull request's last commit. This is the same discipline as our "fails before" rule, now enforced by the tool. Branches that changed a rig only for speed (FU-57/FU-74 `pastejson`, FU-70 `agent-decks`, FU-63/FU-78 fuzz) will need that line.
- **Decks shared live are not edited in place** (1.3.2): `scripts/bento-edit.ts` (`bento.page/tools/bento-edit.mjs`) writes the document and its sync state together. `AGENTS.md`, `docs/agents.md` and the skill's `SKILL.md` say so upstream. The skill stack (AI-01 → FU-78), AI-02, AI-03 and AI-04 must teach and honour it (`splice.mjs` must refuse or delegate when `collab.sync` is present).

**Product changes that touch our work**

- **Undo rewritten for live decks** (`store.ts`, new `undodelta.ts`): undo takes back only your own change. Every branch whose review asserted byte-exact undo must be re-checked on the new base; `store.ts` conflicts on F-03, F-04, DT-10.
- **`html?: string` on every element type** (`model.ts`, `store.ts` `carryTextFields`): a box keeps its text when its type changes. Touches FU-72/FU-70 (compact `html` on non-text elements), DT-10 (fence to code) and FH-02.
- **Morph blueprint paths** (#1101, merged): new `blueprint.ts`, `Morph` on text and code elements, `present.ts` +559 lines, `inspector/animate.ts`. **MP-05's hold is lifted** (still format-change, skipped by rule). MP-12 conflicts in `present.ts`; the Replace stack (FU-39 → FU-74) conflicts in `animate.ts`.
- **Brand a deck** (#1082, merged): `theme.brand`, top-bar changes in `editor.ts`. Conflicts on AI-09b, DS-05, F-01, FU-70.
- **Open upstream PR #1133** (another contributor): "print one page per click step", upstream issue #966. It overlaps MP-14's first option. Do not propose MP-14 before seeing how #1133 lands; rebase the other two options (notes pages, background quality) onto it.
- **The maintainer is carrying the slides editor's arrangement to the other apps** (#1137–#1151: talk, type, dash, draw, form, mail, spaces "as slides has it"). The Assistant PR #532 is still open, so AS-01 to AS-10 stay blocked.

**Dry-run merge of `a787d6c4` into all 73 branches** ([list](reviews/upstream-a787d6c4-merge-dry-run.txt)): 6 clean, 67 conflict. Most conflicts are the keep-both files (`CHANGELOG.md`, `docs/DECISIONS.md`, `packed.ts`, the validate-slides action, `test-tiers.mjs`). Code or rig conflicts needing a hand:

- `editor.ts`: AI-09b, DS-05, F-01, FU-70.
- `store.ts`: F-03, F-04, DT-10.
- `inspector/animate.ts`: FU-39, FU-57, FU-74.
- `present.ts`: MP-12.
- Rigs: DS-01 (`polish3`), DS-04 (`ux-craft`), DS-10, FU-35, MP-15 (`menus-ia`).
- Skill and agent docs, `release.mjs`: AI-01, AI-02, AI-03, FU-28a, FU-34, FU-63, FU-78.

**Consequence for "ready":** all 38 ready verdicts were given on `86fb9bc`. Each needs the merge, the new quick check (red on base) and its rigs re-run before it is proposed.
