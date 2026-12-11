# Driving the app

Read this when you can run a headless browser: it gives you the compact form,
layouts and roles, text fitted to its box, the validator and pictures of every
slide, all in one call per round.

## `scripts/drive.cjs`: load, check, look, save in one call

`node scripts/drive.cjs deck.bento.html doc.json shots/` (the script is in
this skill's folder; the document and the folder are each optional, and the
arguments go by kind, so their order does not matter). It needs the
`playwright` package and its Chromium, looked up from the folder you run it
in first (`npm i playwright && npx playwright install chromium`), and no
network: the app's offline switch is on, so a deck with `collab` keys does
not join its live room. `--help` prints the usage, `MARGIN=64` before the
command sets `validate()`'s side margin (in 1280-wide units), and
`TIMEOUT=90` gives the app 90 s instead of 30 to open the deck, each time
it opens it: in the editor to load and check, in a second page that checks
a theme change for copies of the old colours, and in the show for the
pictures. `TIMEOUT` is a number of seconds above 0 and at most 2147483 (the
longest wait a browser timer takes); anything else is a usage error.

- `doc.json` is a whole document, full or compact (`"compact": true`): it
  replaces the deck's content and keeps its `docId` and `collab`, so start an
  edit from the deck's own document (`window.bento.read({ compact: true })` in
  the page, or the block itself). Leave `assets` out of it and the deck's own
  `assets` are put back, as `splice.mjs` does (`assetsKept` counts them);
  write an `assets` key only to replace the whole map. After a load the deck
  is saved to its path.
- It prints one JSON report, and every entry in it says how to fix it:
  - `load.dropped`: `{ path, reason, fix }` for each key or element the
    document gate discarded. On a slide with `layout`, `path` counts the
    built slide's elements, the layout's own first.
  - `findings`: `{ severity, code, message, fix }`, plus `slide`, `element`
    and `path` where the finding has one (a key that does not apply is left
    out, not written as null):
    `window.bento.validate()`'s findings (the sharing-key notice left out)
    plus the script's own, read from the built slides:
    `role-element-removed` (an element placed by `role` is not on the slide),
    `role-keys-replaced` (the slot replaced keys you wrote, named in the
    message), and four for asset references in the wrong form:
    `svg-asset-prefixed`, `svg-asset-missing` and `svg-asset-not-markup` (an
    svg element's `asset` must be a bare key holding raw `<svg>` markup) and
    `asset-ref-unprefixed` (an image or media `src` must say `asset:<key>`),
    and, after a load that changed a theme colour or a colour token's value,
    `stale-colour` for each place still holding an old one, compared by red,
    green and blue in any notation (`#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()`,
    `rgba()`, `hsl()`) and at any alpha. Which places the theme reaches is
    the app's own answer: the script has the app derive a copy of the deck,
    in a page of its own, with every slot and token set to a sentinel
    colour, and a string that stays as it was is one the theme does not
    reach: `theme.chartPalette`, chart colours and gradient stops,
    `theme.table`, unbound literals on slides and in the deck's `layouts`,
    and anything under a ref the app ignores (a slot ref on a whole
    `fillGradient` or `shadow`). Such a string is reported when it holds a
    changed slot's old colour, even when another slot now holds that colour
    (a light and dark swap, an accent moved to `accent2`), or a colour
    token's old value in the mode the deck shows. Each message says what to
    do at that path: bind it (the `themeRefs` entry to write, which the app
    was seen to take there on a copy), write the new colour (the path
    cannot carry a binding), or, for a token, change its value in the mode
    the deck shows (`theme.tokens.mode`, else the first mode) and leave its
    other modes alone; a token value equal to a colour the theme has now is
    not reported. An svg drawing on a slide or in a layout that paints in
    an old colour is noted at `info`, since a logo may be meant to keep
    it). `counts` totals them by severity.
  - After a load, `findings` lists only what the load added: the deck's own
    findings from before it are counted under `before` (`stillThere`,
    `gone`, `byCode`), matched by code, slide, element and path. `--all`
    lists every finding instead; without `doc.json` every finding is listed.
- With a folder it writes `slide-01.png`, `slide-02.png`, … (`pictures`
  maps each file to its slide id and its number in the deck) and
  `sheet.png`, all of them on one image: view the sheet, and open a single
  slide only to look closer. Each picture is a slide as the audience sees it
  in the show, at the deck's size, with every build step revealed and no
  motion: no editor around it and no build badges on it, and without the
  show's page counter and progress bar. Hidden and state slides are left out.
  A shell with `window.bento.renderAll` draws the pictures itself instead
  (`shots: "renderAll"`; a slide it cannot draw is listed in
  `renderFailed`); otherwise the script opens the deck in the show
  (`shots: "show"`).
- When it cannot do the job it prints `{ "error", "fix" }` to stderr and
  exits 1 (2 for a usage error: no deck given, a bad `MARGIN` or `TIMEOUT`),
  leaving the deck as it was: a deck or `doc.json` that does not exist, a
  file with no document block or an unreadable one, a compact document in
  the block, a password-protected deck, another app's document, a read-only
  player file, a `layouts` entry without `elements` (the app does not open
  such a deck), a `doc.json` that is not JSON or not a document, no browser
  package, or an app that did not finish opening the deck in time, for the
  check or for the pictures (its fix names `TIMEOUT`; the pictures come
  after the save, so that one says the deck was saved), or a `doc.json` the
  app's `loadDoc` stops on (it names each element whose `html` or `md` is
  not a string). An error it has no advice for still comes as one line:
  `drive.cjs stopped:` and the error's first line, without the stack.
- Leave out `doc.json` to check and photograph a deck without changing it.

## The page's API (`window.bento`)

| Call | Returns |
|---|---|
| `read()` / `read({ compact: true })` | the document, without its `collab` keys |
| `loadDoc(json)` | the load report (`dropped`, `expanded`, `fitted`, `laidOut`, `findings`), or `false` when the JSON is not a document |
| `validate(undefined, { margin })` | `{ ok, counts, findings }`; each finding `{ code, severity, message, slide, element, path }` |
| `measure({ html, w, fontSize, lineHeight, h })` | `{ height, width, lines }`, plus `fits` and `overflow` when you pass `h` |
| `compact()` | the open deck as compact JSON |
| `schema()` | the format as JSON Schema |
| `serialize()` | the whole file, `collab` keys included: write it to disk, do not print it |
