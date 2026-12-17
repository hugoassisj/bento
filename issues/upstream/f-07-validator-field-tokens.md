`window.bento.validate()` and `window.bento.measure()` lay out a field such as `{{page:2}}` as its ten characters of code, not as the `02` the slide shows. On the starter deck that makes the big page numeral measure 1500px over four lines where the slide draws one line, and the check reports it overflowing by 1160px on three slides. An agent that trusts the check then "fixes" a box that was nearly fine. This measures a field as the value it renders.

| | |
|---|---|
| **Scope** | `slides/src/measure.ts` takes a field context and hands it to `renderElement`; `validate()` and `measure()` pass one; a paragraph in `docs/agents.md`; one new rig |
| **New deps** | none |
| **Format** | unchanged |
| **Strings** | none |
| **Tests** | `scripts/test-slides-measure-fields-browser.mjs`, registered in `ci-slides`; 10 rows red on `main` |
| **Size** | shell 712,777 B → 712,881 B (+104 B) |

**What & why**

The measuring path rendered text with no field context, so the renderer left `{{page:2}}`, `{{title}}`, `{{author}}` and the date fields as their own characters. Now `measure.ts` takes the same field context the renderer uses and passes it to `renderElement`, the one path both callers share. `validate()` builds the context once per slide; `measure()` uses the element's own slide, or the current slide for a bare spec. Date and time measure as they read at that moment, as the renderer shows them. A deck without fields measures exactly as before.

The starter deck, in the built shell:

| | `main` | this branch |
|---|---|---|
| `measure()` on the ghost numeral `{{page:2}}` (box 340px tall) | 1500px, 4 lines | 375px, 1 line |
| `validate()`'s `text-overflow` on those three slides | "needs 1500px … overflows by 1160px (4 lines)" | "needs 375px … overflows by 35px (1 lines)" |

The finding that remains is true: the numeral really is 35px taller than its box. It's a separate, one-line fix to the starter deck that I'll send on its own.

One thing this had to guard: `validate(doc)` and `measure(spec, {doc})` accept documents that never went through the loader, and once fields resolve, a document with no `title` holding `{{title}}`, or a numeric `meta.author`, reached the escaper as a non-string. It now coerces with `String()` (empty for a missing value); a loaded document renders exactly as before. The rig covers both.

**How I verified it**

- `scripts/test-slides-measure-fields-browser.mjs` takes each field's value from the thumbnail the renderer drew and checks that measuring by id agrees with measuring that value typed in literally. Green on this branch.
- Red on base, at `2fffc69d`:
  ```
  node scripts/check.mjs --red-on-base --affected origin/main
  RED  test-slides-measure-fields-browser.mjs: 10 rows red on base: each measures as its rendered value typed literally: {{page:2}} → "02" measured 1500px/4 lines, literal 375px/1; … text-overflow findings are the same as with every field typed as its value (3 vs 3); no finding reports the 1500px height of the token text; …
  red on base: 1 shown, 0 waived, 0 not run, 0 failed
  ```
- `node scripts/check.mjs --affected origin/main`: ok, 39 passed, 0 failed.
- By hand in the built shell, on this branch and on `main`'s build: the numbers in the table above; the other fifteen field boxes on the starter measure the same on both (17px, one line); every other finding on the starter is unchanged (22 `out-of-canvas` on both); a raw document with no title and a numeric author, holding `{{title}} {{author}}`, validates without throwing. No page errors.
- `npm run build:single` succeeds.

**Checklist**
- [x] Read the relevant parts of CLAUDE.md / docs before changing them
- [x] `npm run build:single` succeeds (from `slides/`)
- [ ] Ran `node scripts/test-sync.ts` if I touched `slides/src/sync/` (not touched)
- [x] New UI strings added to every catalog in `slides/src/i18n/` (none added)
- [x] Document format changes are additive and backward-compatible (no format change)
- [x] Did not bump the version or cut a release (maintainers sign releases)
