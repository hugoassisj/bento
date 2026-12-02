# AI-07 · review round 2 · FAIL · 2026-12-02

Branch `issue/ai-07-outline-patch-stats` at `6a30d229`. All seven acceptance criteria pass; the patch reports "ok" on writes it does not keep, which fails the owner's bar for AI features. Probe scripts were kept outside the repo and are gone; reproduce from the cases below.

Measured: shell 708,791 B vs 694,757 B on `main` (+14,034 B). Outline of the starter deck 14,720 B, deterministic, 158 addresses, no keys or asset bytes. A retitle is a 71 B patch with a 163 B reply, in two calls. Rigs: `test-slides-ops.ts` 95/95, `test-slides-patch-api-browser.mjs` 43/43.

## Blocking

1. **A component copy loses its words; later edits are discarded** (`ops.ts` ~537–553, report at ~914). `{op:'insert', slide:17, use:'Feature card', parentId:'17/sd-cards', texts:{'sd-card-head':'Fourth'}}` replies ok, but the deck stores "Auto layout" and puts the copy in slot 2, not last, while the reply's `outline` says "Fourth". A following `edits` on `17/c-4` also replies ok and stores nothing. Same loss when one patch inserts a copy and edits its main. Fixed means: texts kept as overrides, the slot honoured, later edits stick, the reply's outline equals the committed deck, and a rig case on slide 17.
2. **Text that starts with `$` is refused as "not a token name"** (`refValue`, ~139–152). Hits insert `md`/`text`/`html`/`content`/`alt`, set `html`/`md`/`content`, slide and add `name`, slide `notes`, add `elements[].md`: "$9 a month", `$$E = mc^2$$`, "$ npm install". Fixed means: only bindable keys read `$name`.
3. **Silent truncation and coercion.** Text, notes and code over 20,000 characters are cut (~173, 407, 421); `add` with 45 elements stores 40 (~650); chart data `['a', null, '7']` becomes zeros (~460). All reply ok with no note. Fixed means: refuse, or name it in the reply.
4. **Bindings dropped without a word.**
   - `slide {layout}` on slide 3 replaces the bound `accent1` background with `#FFFFFF` and strips the title's `$font.display` (~598–600).
   - A frame whose `layout.gap` is token-bound refuses any `layout` change, with wrong advice; `detach` then drops the gap token even for a `pad` change; a nested token cannot be written (~332–348).
   - 87 of the starter's 626 bindings carry their own alpha; the outline prints them without ` /a`, and writing that back turns 75% opacity opaque, reply ok (`outline.ts` ~91, `ops.ts` ~156).
5. **False notes.** "markup the format does not keep was removed" fires on bullets, double or edge spaces and tabs (~766); `loads` lists `www.w3.org/2000/svg` for any svg carrying `xmlns` (~789).

## Notes (not blocking)

- `ok: true` with `committed: false` when everything is refused.
- `set … at` that moves a component main (17/sd-card-0, or a copy past it) replies ok with no visible change; the derive pass undoes it.
- 100,000 ops returns a 20 MB report: bound it.
- `add` by built-in layout and a plain `insert` of text come out off-system (white, system font): AI-08 / F-01 territory.
- Editing or deleting a component main gives no note (AI-16).
- CRLF leaves a stray newline.
- Wording rule: "session" for live collaboration in `patchstore.ts:15` and the DECISIONS entry; a competitor's product name in `ops.ts:45` and the DECISIONS entry.
- The reply field is `replies`, where the issue says `applied`: align one with the other.
- Item 6 of the issue (command-line verbs) is not on this branch; AI-04 is another branch (FU-26).
- Not checked: survival under live collaboration, `store.readOnly`, the re-fit after fonts load.
