# Editing a deck on disk

Read this when you read or write a `.bento.html` file directly. `SKILL.md`
section 1 is the rule; these scripts follow it.

On failure each script prints one line of JSON, `{ "error", "fix" }`, to
stderr and exits 1 (2 for a usage error), leaving the files as they were:
for a missing file, a file with no document block or an unreadable one, a
password-protected deck, another app's document, or a compact document
where the full form belongs.

## Reading the block: `scripts/inspect.mjs`

`node scripts/inspect.mjs deck.bento.html` (in this skill's folder) prints
the outline and the design system as JSON: everything step 1 of the workflow
needs, with `collab` field names but no values and an asset count but no
data. An empty block prints `{"empty": true}`. `--slide 3` (a 1-based
number or a slide id) prints that slide's elements instead, in paint order:
each id, type and box, its text, its frame and parent, its component (main
or copy, and its overrides), its bound keys: the ids your edit refers to.

`tokens.set` gives each token's type and its value in the active mode: the
literal to write beside a `$name` ref. `bound` counts style values (paint,
type, stroke, shadow) carrying a binding; a deck that binds many expects
yours bound too. `refs` lists the slots and tokens it uses, most used first.
`textExtent` is the leftmost and rightmost edge of its text boxes, its
margins in practice. A component's `main.ids` are the elements to duplicate
for a copy, and each layout lists its roles. To work on the document
yourself, parse the block the same way and keep `collab` and `assets` out of
anything you print.

## Writing the block back: `scripts/splice.mjs`

Write the full document to a JSON file (without `collab`; with or without
`assets`) and run `node scripts/splice.mjs deck.bento.html doc.json`. It
keeps the deck's own `collab` and `docId` whatever the file says, puts the
deck's `assets` back when the file has no `assets` key, escapes every `<`,
writes the assets map on the last line, and leaves the rest of the file byte
for byte.

It refuses a compact document, a password-protected deck and anything that
is not a bento/slides document, and splices by position, so a `$` in the text
(a formula, a price) is safe.

## Ids and changes

- Keep every existing `id`: comments, links, morph pairs and component copies
  refer to them. A new element needs an `id` unique on its slide, a new slide
  one unique in the deck; a readable scheme (`s4-chart`) keeps re-runs stable.
- Change what the user asked for and leave the rest, including keys you do
  not recognise and the order of what you did not move.
- A new slide is best copied from a neighbour made from the same layout, so it
  shares that slide's geometry, bindings and furniture ids. Give the copy a
  new slide id and keep its element ids (they pair for morph). If it holds a
  component main (`component.main: true`), remove `main` from those elements
  in the copy and give them one new shared `groupId`, so they become a copy:
  a component has one main. A chart with `source.tableId` keeps its stored
  `option`: write the new table's values into it as well.
- Removing a frame from the JSON leaves its children where they are; remove
  or move them too. Delete a component main in the editor (it promotes the
  first copy to be the new main), not in the JSON.
