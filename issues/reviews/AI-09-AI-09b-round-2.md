# AI-09 + AI-09b · review round 2 · both FAIL · 2026-12-03

AI-09 at `f4372c58` (on FU-38 `2e3f551f`); AI-09b at `6a8ed0f8` (reviewed over AI-09). Shell: FU-38 699,500 → AI-09 699,921 (+421) → AI-09b 701,639 (+1,718). One round left under the three-round rule.

Every round-1 finding is fixed (AI-09 1–3; AI-09b 1, 2, 4–6; the "dropped slots" note). FU-62 is confirmed on `main` and fixed on the branch. Apply layout across all 13 layouts and back with real clicks: background colour and binding correct live and after reopen, texts kept, 17 undos and 17 redos exact. An independent property test of 12,000 random role mixes: nothing lost, duplicated or invented, no element with two notes, no untrue note. The released 1.3.0 shell opens a deck with all four new layouts with 0 model and 0 pixel differences.

## AI-09 · blocking

1. **A `right` with no usable `left` lands in the left column, unreported** (`compact.ts` `layOut`, the `firsts` hand-off to `applyLayout`, and `model.ts` `applyLayout` `findDonor`). `loadDoc` on `two-col` with `[{role:'title'},{role:'right',html:'Cons'}]` gives `l2c-left=Cons`, drawn at x 75 of 1000. Same with `{type:'chart',role:'left'}` plus a `right`: the text sits under the chart, with an empty "Right column" prompt beside it. Cause: the donor carrying the `l2c-right` id is taken by the role fallback for `l2c-left`. Fixed means id matches are taken before any role fallback, so `right` is always in `l2c-right`; add a property case with a missing or unfillable `left`.
2. **An extra `body` written before a named `right` takes the right slot** (`compact.ts`, the `list.sort` by author order after the bodies loop). `[body, right, left]` gives `l2c-right=BODY`, `l2c-right-2=RIGHT`, contradicting the comment two lines above ("after what is already there"). Fixed means named content keeps its slot and extra bodies stack after it.

## AI-09b · blocking (inherits 1 and 2, plus)

3. **The Big number prompt wraps on serif and wide-font decks** (`model.ts` ~1508, `lbn-figure`, 200 px in 1200 px): "Big number" wraps to two lines and spills over the kicker and caption, in the picker preview and on a fresh slide (DejaVu Serif, DejaVu Sans); one double-click on the kicker then opens the figure. Fixed means the prompt fits one line in wide faces and the kicker is reachable.
4. **`framedPlaceholderAt` changes double-click inside frames the person built** (`canvas.ts`). Typed layout texts keep their `placeholder` field: type a Title + content slide, select both texts, Shift+A, and one double-click on the frame opens editing, where plain texts wrapped the same way step in one level. It also skips a level for a placeholder in a frame inside a group. Fixed means the shortcut is limited to the layout's own frames.

## Notes

- The editor's Apply layout shares finding 1's cause on `main`: delete the empty left placeholder, re-apply Two columns, and the right text moves left (FU-67).
- Elements placed at the default frame still overlap exactly.
- With line height 1, number glyph boxes extend 3–5 px past their boxes (not visible).
