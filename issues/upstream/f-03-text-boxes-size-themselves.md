| On `main` | On this branch |
|---|---|
| ![T, click, type, three times, then Align left, on main: three 600-wide centred boxes hanging off the slide](https://raw.githubusercontent.com/hugoassisj/bento/f5b9b66b8ada71bb2b016f17b87b4adadde34590/issues/upstream/shots/f03-main-labels.png) | ![The same clicks on this branch: three boxes the size of their words, lined up by their words](https://raw.githubusercontent.com/hugoassisj/bento/f5b9b66b8ada71bb2b016f17b87b4adadde34590/issues/upstream/shots/f03-branch-labels.png) |

*The same clicks and keys on both: T, click, type a label, three times, then select all and Align left.*

Press T and click to drop a label, and today you get a 600×120 box centred on the pointer with centred text. Click near the left edge and it starts off the slide; align three of them and the boxes line up but the words don't. This makes the clicked box start at the click, left-aligned, and hug its text, as a clicked text box does in Figma and PowerPoint. It also gives a text box that no longer fits a badge with the two ways out.

I built this before asking, same as last time, so same deal: reshape it, take part of it, or say no.

| | |
|---|---|
| **Scope** | the T tool's click and drag, a fit badge on a selected text box, one hook in the undo store |
| **New deps** | none |
| **Format** | unchanged. No new key: the box is written as plain `x`/`y`/`w`/`h` |
| **Strings** | 3 new, in all 8 catalogs (machine-drafted, they need a native speaker's pass) |
| **Tests** | `scripts/test-slides-text-autosize-browser.mjs`, 68 checks with real mouse and keyboard, registered in `ci-slides`; 33 rows red on `main` |
| **Size** | shell 712,777 B → 714,766 B (+1,989 B) |

**What & why**

1. **T, then click.** The box's top-left corner is at the click, left- and top-aligned. As you type it is as wide as its text and as tall as `window.bento.measure()` says the text needs; typing more widens it, deleting narrows it. So three clicked labels aligned left line up by their words.
2. **T, then drag.** The box keeps the width you dragged and its height follows the text.
3. **A badge when the text doesn't fit.** A selected text box whose text needs more height than the box, or that runs past the slide's edge, shows a red badge with two fixes: *Fit height to text*, or *Shrink text to fit*, which steps the font size down until the text fits and stops at 10px. Either is one undo. The badge uses the validator's own tests (`text-overflow`, `out-of-canvas`) through the same measuring module, so the badge and `validate()` can't disagree.

![A text box too short for its text shows a red badge; its menu offers Fit height to text and Shrink text to fit](https://raw.githubusercontent.com/hugoassisj/bento/f5b9b66b8ada71bb2b016f17b87b4adadde34590/issues/upstream/shots/f03-badge-menu.png)

How it's built, and the decisions I'd most like you to look at (they're written up in `docs/DECISIONS.md` on the branch):

- **Hugging is not in the document.** Every text commit re-measures a hugging box and writes plain `w`/`h` numbers, so rendering never depends on measurement, older shells draw the same box, and the 2026-08-02 "not a layout engine" rule holds. Which boxes hug lives in the canvas for the session. An `autoSize` key would carry it across reloads and collaborators, but that's a format addition and yours to decide; without it, a reopened box is a fixed box.
- **Only a hand resize ends it.** A side handle or the panel's W turns a width-hugging box into a fixed-width one whose height follows; a hand-set height ends hugging. An undo, a redo or a collaborator's move doesn't.
- **One hook in the undo store.** For "undo a hand resize" to give back the old size and the hugging together, the store's history entries can carry an editor-only side state (`store.sideState`: captured at each checkpoint, swapped back on undo and redo, never saved or synced). It's a few lines on top of your delta rewrite and nothing uses it but the canvas. If you'd rather the store stayed free of it, the alternative is that undoing a resize brings back the size but not the hugging.
- **Frame children are untouched.** A text box put down inside an auto-layout frame is placed exactly as before and never hugs or wears a badge: the frame sizes it.

Known limits: a field such as `{{page}}` is measured as written, not as its value, and the hug intent doesn't survive a reload (above).

#1164 (background, border, radius and padding on text boxes) touches the same files. I haven't merged it in; whichever lands second will need the padding added to the hug measurement, and I'm glad to do that.

**How I verified it**

- `scripts/test-slides-text-autosize-browser.mjs`: 68/68 on this branch, in the built shell with real mouse and keyboard. It measures the rendered text with a Range rather than reading the model back.
- Red on base, at `2fffc69d`:
  ```
  node scripts/check.mjs --red-on-base --affected origin/main
  RED  test-slides-text-autosize-browser.mjs: 33 rows red on base: its top-left corner is at the click (-100, 239; want 200, 300); it is left- and top-aligned (center / middle); its width is the rendered text's width, within 4px (box 600, text 44.2); …
  red on base: 1 shown, 0 waived, 0 not run, 0 failed
  ```
- `node scripts/check.mjs --affected origin/main`: ok, 45 passed, 0 failed (the quick check lists the browser rig NOT RUN; the lines above are it, shown by hand).
- By hand in the built shell, on this branch and on `main`'s build, with the same input: T and a click at (200, 300), typing "Q3 revenue", gives a 176×40 box at (200, 300) here and a 600×120 box at (−100, 240) on `main`. Three clicked labels after Align left have their words at x = 200, 200, 200 here and at 112, 148, 53 on `main`. A 520×90 box holding three lines of 40px text shows the badge; Shrink text to fit takes it to 27px and the badge goes; one undo brings back 40px, one redo 27px. No page errors.
- `npm run build:single` succeeds.

**Checklist**
- [x] Read the relevant parts of CLAUDE.md / docs before changing them
- [x] `npm run build:single` succeeds (from `slides/`)
- [ ] Ran `node scripts/test-sync.ts` if I touched `slides/src/sync/` (not touched)
- [x] New UI strings added to every catalog in `slides/src/i18n/`
- [x] Document format changes are additive and backward-compatible (no format change)
- [x] Did not bump the version or cut a release (maintainers sign releases)

**What I'm asking**

1. Do you want the T tool to work this way, or should the old centred box stay behind a modifier?
2. Is the `sideState` hook in the undo store acceptable?
3. Would you take an `autoSize` key later so hugging survives a reload, or is session-only the right place to stop?
