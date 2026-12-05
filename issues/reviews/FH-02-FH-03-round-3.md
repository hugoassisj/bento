# FH-02 + FH-03, round 3 (final): FAIL

Reviewed 2026-12-05: FH-02 at `1d27acf1` and FH-03 at `f0f4cdb6`. FH-03 fails only because it contains FH-02; its own code is fine.

Round 2's blocking findings A–D are fixed, and so are its two nits. What fails is three small new defects in FH-02. Carried by **FU-76**.

## Blocking (FH-02, inherited by FH-03)

### 1. The decision entry says something false

`docs/DECISIONS.md:18345` says code blocks keep "their own Tab handling (indentation inside code)". They have none. Tab in a code element still moves focus to `.ed-panel-toggle` and ends the edit, as on `main`, FH-02 and FH-03.

**Fixed means:** the entry says code is out of scope here (DT-10), and that Tab there still moves focus as before.

### 2. A blank space after a line break makes the next line move

At `typedlist.ts:414`, only `[\t\n\r\f​]` count as showing nothing, so a plain space counts as content.

**Repro:**
1. Start with `<div>One<br> <b>Two</b></div>`.
2. Select from (One,1) to (`<b>`,0).
3. Press Tab. The result is `<ul><li>One</li><li> <b>Two</b></li></ul>`.

With the end at (div,2), just before the space, only One moves, which is right.

This breaks the branch's own rule that a line the selection merely ends at the start of stays put. The fuzzer hit it 5 times.

**Fixed means:** a text node that is only white space never makes its line count.

### 3. A selection edge between list items loses the selection

The temporary comment marker in `pinAt`/`restore` (`typedlist.ts`) stays in the old list.

**Repro:**
1. Start with `<ul><li>One</li><li>Two</li><li>Three</li></ul>`.
2. Select from (ul,2) to (Three,3). It shows as "Thr".
3. Press Tab, then type Z.

The selection becomes "ee", and the result is `ThrZ` instead of `Zee`.

**Fixed means:** move such an edge into the neighbouring list item before pinning it.

Findings 2 and 3 were reached only through the Selection API. 130 real-input cases in Chromium all came out correct (triple-click, drag, Shift+Click, Shift+Arrows, Ctrl+A). Other browsers can produce such edges, so they still block.

## Nits to fix

- `typedlist.ts:161` and `:414` contain a literal zero-width space. Use the `​` escape (the same nit as round 2's `rawcaret.ts`).
- `typedlist.ts:159`: a leftover doc comment sits above the wrong declaration.
- `CHANGELOG.md:71` is not wrapped like the lines around it.

## Passed

**Comment markers:** none ever reached the doc or `serialize()`, in 52/52 checks. The cases covered:
- Tab then Escape, with a caret and with a selection;
- clicking away;
- pasting web HTML and Word-style markup with a table;
- Tab mid-IME;
- editor and in-box undo and redo;
- a comment injected by hand, which `sanitizeHtml` strips.

The move is synchronous, so nothing can interrupt it halfway.

**Text nodes moved, not remade:** about 2,700 random boxes, checked by the reviewer's own checker. Every node stayed the same object with identical data and formatting: links, code, `{{page}}`, `$…$`, coloured and rtl spans, emoji with joiners, flags and combining marks. The only failures were findings 2 and 3.

**Behaves like `main`:**
- Typing, Enter and Backspace in lists match `main` step by step, except the intended top-level Shift+Tab.
- Tab on a plain line gives what typing "- " gives on `main`.
- Table cells, the notes pane and code elements are unchanged.

**Earlier rounds:** round 2's probes still give 172/172.

**FH-03:**
- Caret rig 48/48.
- Round 2's caret probe finds every caret placed right.
- Touch 29/29.

**Commands:**
- `tsc -b`, `build:single` and i18n pass on both tips.
- ci-registered 2539/2543; anchors 89/89.
- Quick check: FH-03 44/0. FH-02 32/1: `test-embed.ts` failed under load, passed 4/4 alone, and FH-02 does not touch embed code.
- `--only` on the 27 rigs: FH-03 28/28; FH-02 26/27 (notes-pane timing under load, passes alone).

**Fail on base:**
- The Tab rig on FH-01: 23 failures, then a crash.
- The caret rig on FH-02: 26/48.

**Hard rules:** clean on all 14 commits.

**Shell bytes:**

| Shell | Bytes | Change |
|---|---|---|
| `main` | 694,757 | |
| FH-01 | 694,823 | |
| FH-02 | 697,388 | +2,565 |
| FH-03 | 698,143 | +755 |

## Pre-existing, also on `main`

- After an in-box undo, a second Ctrl+Z or a redo does nothing (FU-73).
- Tab, Enter, Backspace, then Ctrl+Z undoes the indent rather than the Backspace. Folded into FU-73.
- Chrome turns a space next to a typed letter into `&nbsp;`.

Probes are in the run's scratch folder `agents/rev3-fh/`: the fuzzer is `inv.mjs`, and the minimal repros are in `c5.mjs`.
