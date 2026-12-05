# FU-57 + FU-39 + AI-14, round 3 (final): FAIL (one blocking finding)

Reviewed 2026-12-05: `issue/fu-57-replace-json-final` at `4e1c10b1`. All five commits since round 2 work, and every round-2 finding and note is fixed. What fails is older code from AI-14/FU-39 that the earlier rounds missed. Carried by **FU-74**.

## Blocking

### A reply that repeats a slide's id is summarised falsely

**Where:** `slides/src/editor/pastejson.ts`.
- Line 274: the `now` map keeps only the last place of a repeated id.
- Lines 280–284: a reply slide whose id came earlier is compared with the live slide and never counted as added.
- Line 341: `none` can be true while the slide count changes.

**Reproduce** on the starter deck, with real Ctrl+V into Replace from JSON:
1. Copy slide 3's object, same id, right after it.
   - The summary says "Slides: 19 → 20 · Nothing in the deck would change".
   - Apply gives 20 slides, two of them sharing an id.
2. Copy slide 3 to the end and change its text.
   - The summary says "Slides changed (1): Slide 3 · Slides moved (1): Slide 3".
   - In fact slide 3 is unchanged and in place, and a new slide is added at the end. No finding mentions it.

This is what a chatbot does when asked to "duplicate slide 3". The same happens on `b89f70f6`.

**Fixed means:**
- Every slide in the reply is accounted for: a repeated id is listed and named as added, or refused with a reason.
- "Nothing would change" never appears beside a changed count.
- The applied deck never holds two slides with one id.
- Rig rows for both cases.

## Passed

- **Commands:**
  - `tsc -b`, `build:single` and i18n (1327 × 8) pass.
  - ci-registered 2541/2541; anchors 89/89.
  - Quick check: 37/0.
- **Rigs:**
  - replace-dialog 393/393; pastejson 96/96; gate 19/19.
  - The branch's browser rig against the `b89f70f6` shell: 357/393, which is exactly the new rows.
- **Bytes:** 704,097 B, +200 over round 2 and +9,340 over `main` for the stack.
- **pastejson timing alone:** 0.9–2.3 s, against 7.7 s for the old 3000-cut loop.
- **New overlay listeners, real input, branch compared with base:** nothing outside a dialog broke.
  - **No dialog open:** the editor menu, middle-drag pan and middle-click paste into notes all work.
  - **Inside Replace's card:** the browser menu on right-click, middle-click paste, and drag-select ending over the dimmed page all work.
  - **Inside the Export and Compress cards:** controls work.
  - **Modifier clicks:** Shift, Alt and Meta clicks still close.
  - **Touch and pen:** both work.
  - **Older dialogs:** identical to base.
- **Focus containment:** 65/65. Paste/drop matrix 72/72.
- **pastejson mutation test** (17 scanner mutants):

  | Version | Mutants killed |
  |---|---|
  | Old 3000-cut loop | 14 |
  | New quick sample | 13 |
  | Sweep, `CUTS=3000` | 15 |

  The quick sample misses a cut right after `</` inside a string. It catches an `\n` escape cut that the old loop missed.
- **Separators:** correct in ja, zh, fr, es, de and en. There is no right-to-left catalog.
- **Truth test:** 22/22 own replies match. One Ctrl+Z restores, and identity is kept.
- **Hard rules:** clean.

## Notes

- Add the `</` inside a string cut to the quick sample's deterministic places.
- No cut test covers a cut inside a `\u` escape. The behaviour itself is right; add a place.
- A Control+click on Linux does not close Export. The rig asserts this deliberately.
- A name containing the separator reads ambiguously (a family called "Rig, Face"). Minor.
- On `main`, `validate()` does not flag duplicate slide ids. Logged as FU-75.
- Still open: FU-45. The "live session" wording in `bdc96aad` will be settled at squash time.

Scripts are in the run's scratch folder `agents/rev3-fu57/` (`overlay.mjs`, `truth3.mjs`, `dup3.mjs`, `matrix3.mjs`, `mut/run.mjs`).
