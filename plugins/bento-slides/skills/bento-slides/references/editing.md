# Editing a deck on disk

Read this when you read or write a `.bento.html` file directly. `SKILL.md`
section 1 is the rule; these scripts follow it.

On failure each script prints one line of JSON, `{ "error", "fix" }`, to
stderr and exits 1 (2 for a usage error), leaving the files as they were:
for a missing file, a file with no document block or an unreadable one, a
password-protected deck, another app's document, a compact document where
the full form belongs, or a document whose `layouts` entry has no `elements`
(the app does not open such a deck). For a compact block the fix is to copy
the app the skill bundles (`assets/Bento_Slides.bento.html`) to a new name
and load the block's JSON into that copy with `drive.cjs`.

## Reading the block: `scripts/inspect.mjs`

`node scripts/inspect.mjs deck.bento.html` (in this skill's folder) prints
the outline and the design system as JSON: everything step 1 of the workflow
needs, with `collab` field names but no values and an asset count but no
data. An empty block prints `{"empty": true}`. `--slide 3` (a 1-based
number or a slide id) prints that slide's elements instead, in paint order:
each id, type and box, its text, its frame and parent, its component (main
or copy, and its overrides), its bound keys: the ids your edit refers to.
Shapes the app tolerates and drops when it opens the deck (a `null`
element, a `null` token) are listed under `problems` and left out of the
rest; so is a `layouts` entry without `elements`, which the app does not
open at all: fix that one first.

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

To replace or add one asset without writing the whole map, run
`node scripts/splice.mjs deck.bento.html --asset logo logo.svg`. A `.svg`
file is stored as raw markup (what an svg element's `asset` draws); any
other file, or a `.svg` with `--data-uri`, as a data URI (what an image or
media `src` names as `asset:logo`); `--data-uri` may come before or after
the key. It keeps the rest of the document as it is and prints
`{ written, asset, replaced, form, bytes, usedBy }`, where `replaced` says
whether the map already held that key and `usedBy` lists what names it in
every form the app counts: elements on slides and in `layouts` (image and
media `src` and `poster`, svg `asset`, code `grammarAssetId` and
`themeAssetId`, embed `view` and `doc`) and fonts. With nothing naming the
key it adds a `note`: the app's next save drops an asset nothing uses, so
point an element at it. It refuses a file whose stored form would pass 32 MiB
(the app's document gate drops a longer asset), a form the key's users cannot
read (svg markup for a picture, a data URI for an svg element), and
`__proto__` as a key.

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
