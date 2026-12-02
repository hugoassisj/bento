---
id: DS-15
title: "A multi-selection keeps the options its elements share (blur, shadow, animation)"
epic: 5-design-system
type: enhancement
priority: P1
size: M
evidence: mixed
labels: [enhancement, "priority:P1", "size:M", "evidence:mixed", "area:design-system"]
depends_on: []
related: [DS-01, MP-02]
upstream: ["nyblnet/bento discussion #1088"]
---
## Summary

Select two or more elements and most of the inspector disappears. Options that apply equally to every selected element (blur, shadow, entrance, loop, and more) are not offered, so a user has to set them one element at a time. A user of 1.3.0 reported exactly this upstream on 2026-12-01; it has no reply.

## What the user experiences

- With one shape selected the Format tab shows Fill, Stroke, Shadow, Blur and the rest; the Animate tab shows Entrance, Reveal, Pan and zoom, Loop.
- With three shapes selected the Format tab shows the alignment row, opacity, size and position (reading "Mixed" where they differ), Fill, Stroke, Shadow and Export. **Blur is gone.** The Animate tab offers only the Reveal buttons: no Entrance, no Loop.
- Inside an auto-layout frame, the Fixed / Fill sizing control also disappears on a multi-selection (that part is `DS-01`).
- The upstream reporter: "is there a reason why options like blur or animation options disappears when more than one object is selected? Those are option that applies on all items."

## Reproduce

1. `cd slides && npm run dev`; on any slide draw three rectangles.
2. Click one: note the sections in Format and in Animate.
3. Shift-click the other two (the header reads "3 elements").
4. Compare the sections offered in both tabs with step 2.

Expected: every option all three share is still there, showing the common value or "Mixed". Actual: as described above.

## Evidence

- Observed during the audit (design-features journey, screenshot of three framed children selected: the inspector shows opacity, W/H "Mixed", Fill, Stroke, Shadow, Export only) and in the motion journey ("with several selected, the Animate tab offers only Reveal").
- Reported upstream by a user: discussion #1088, 2026-12-01, no replies, no linked pull request.
- Confirmed in code on `86fb9bc`: the inspector header distinguishes one element from many in `slides/src/editor/panels.ts` (`const one = els.length === 1 ? els[0] : null`, the "{n} elements" label); `slides/src/editor/inspector/animate.ts` documents "the three reveal verbs as a captioned button row (multi panel + Presenting)", i.e. the multi-selection Animate panel is deliberately only the reveal row.
- Not verified: the exact list of sections withheld for each mix of element types. Establish it first (step 1 of the proposal).

## How others do it

- Figma: a multi-selection shows every property the layers share, with "Mixed" for differing values; editing sets all of them. "Selection colors" lists every colour in the selection.
- Keynote and PowerPoint: the Format sidebar / Shape Format tab stay live for multiple objects; animations can be added to several objects at once from the Animate tab or Animation Pane.

## Proposed change

1. Write down the truth table: for each inspector section and Animate control, which element types it applies to. The section builders in `slides/src/editor/inspector/` already know this per type.
2. For a multi-selection, offer a section when **every** selected element supports it. Reuse the existing mixed-value handling the size, position and Fill fields already have: show the common value, or "Mixed" (existing string) when they differ; an edit writes to all selected elements in **one** undo step.
3. Start with the controls the report names and the audit saw missing: Blur, the effects row, Entrance, Loop, Pan and zoom. Fill-layer and stroke-layer stacks on a multi-selection stay as they are today.
4. Controls that make no sense across several elements (crop, text content, chart data, component overrides, the gradient handle on canvas) stay single-selection only. Say so in a one-line note in the panel rather than leaving a silent gap.
5. Token-bound values: if all selected elements are bound to the same token, show the chip; otherwise show the literal or "Mixed". Binding from a multi-selection binds all.

No format change. No new strings beyond a possible one-line note (all catalogs).

## Acceptance criteria

- [ ] With three shapes selected, Blur is offered; setting it writes the same value to all three in one undo step.
- [ ] With three elements selected, Entrance and Loop are offered in the Animate tab; choosing one applies it to all three in one undo step.
- [ ] A control whose value differs across the selection shows "Mixed" and does not change anything until edited.
- [ ] A mixed-type selection (text + shape + image) offers only what all three support, and nothing throws.
- [ ] A selection containing a locked element or a component copy behaves as single-selection editing of those does today (locked stays untouched; a copy records an override).
- [ ] A single selection renders exactly as before (existing inspector rigs unchanged and green).
- [ ] Children of an auto-layout frame selected together still show the "placed by its frame" note.

## Tests

Add `scripts/test-slides-multi-inspector-browser.mjs`: build a slide with three shapes and a text box by `window.bento.loadDoc`, select with real mouse input (shift-click), assert the sections present for 1, 3 same-type and 3 mixed-type selections, apply Blur and an Entrance, assert `window.bento.doc` for all selected ids and that one `window.bento.undo()` reverts all. Register it in `.github/checks/ci-slides.yml` and give it a tier in `scripts/lib/test-tiers.mjs`; run it with `node scripts/check.mjs --only`. The existing inspector rigs (`test-slides-inspector-*`, `test-slides-scrub-*`) must stay green.

## Out of scope

- Fill on a multi-selection inside a frame, and the equal-columns presets (`DS-01`).
- Multi-edit of text content or chart data.
- A "selection colours" panel (worth its own issue if wanted).

## Notes for the implementer

- Slides app only. Hot files: `slides/src/editor/panels.ts`, `slides/src/editor/inspector/effects.ts`, `inspector/animate.ts`, i18n catalogs, `CHANGELOG.md`.
- `MP-02` (build order list, branch exists) and upstream pull request #1101 (Morph blueprint mode) both edit `inspector/animate.ts`: check both before starting, and expect to merge.
- This is direct feedback on the 1.3.0 editor from a user upstream; when it is ready, replying on discussion #1088 is the natural way to propose it.
