# The deck's design system: how it works

Read this when the deck has palette slots, tokens, `themeRefs`, components,
its own layouts or fonts, or when you place elements by `role`.
The rule from `SKILL.md` holds throughout: what the deck defines is the
user's, so reuse it and report what you would change.

## Bindings: the literal stays, `themeRefs` records its source

An element (or a slide's `background`) keeps its literal value in the file. A
`themeRefs` map beside it records where the value came from, keyed by property
path:

```json
{ "id": "badge", "type": "shape", "shape": "rect", "x": 96, "y": 96, "w": 240, "h": 64,
  "fill": "#F7A600", "stroke": "#1E2A3A", "strokeWidth": 2,
  "themeRefs": { "fill": "accent1", "stroke": "$ink" } }
```

- A path is a property name, or a dotted path into one:
  `fillGradient.stops.0.color`, `shadow.color`.
- The app keeps a ref on an element only when its path starts with one of
  `fill`, `fillGradient`, `fills`, `stroke`, `strokeWidth`,
  `strokeGradient`, `strokes`, `strokeDashes`, `radius`, `radii`,
  `opacity`, `color`, `colorGradient`, `textStroke`, `fontSize`,
  `fontFamily`, `fontWeight`, `letterSpacing`, `lineHeight`, `shadow`,
  `blur`, `backdropFilter`, `layout`, `w`, `h`, `style`; on a slide, only
  `background`. Any other ref (a chart's `option.color`, a text box's
  `html`) is dropped on load.
- A palette slot ref rewrites one string: the one at exactly its path. Bind
  a gradient stop or a shadow's colour by its own path
  (`fillGradient.stops.0.color`, `shadow.color`). A slot ref on a whole
  object or list (`fillGradient`, `fills`, `shadow`, `strokes`,
  `strokeGradient`) is kept but the app ignores it: nothing under it is
  recoloured.
- A `$token` ref writes the token's whole value at its path, in the mode
  the deck shows (a colour keeps the property's own opacity): a colour
  token on a colour string, a shadow token on `shadow`, a number token on
  `radius`. On load the app drops a token ref whose literal is not the
  token's value, so a token whose value cannot sit at that path (a colour
  token on `shadow`) does not stay bound.
- A shell that knows nothing of bindings reads ordinary literals, which is why
  the literal has to be right: write it equal to what the ref resolves to.
- What the app does on open, and what silently undoes a binding, is gotcha 1
  in `SKILL.md`.

## Palette slots

The theme's colours are named slots (an office colour scheme's names):

| Slot | Where its colour lives | When the deck does not set it |
|---|---|---|
| `bg1` | `theme.background` | the editor's default, `#FFFFFF` |
| `tx1` | `theme.color` | the editor's default, `#1E2A3A` |
| `accent1` | `theme.accent` | the editor's default, `#F7A600` |
| `bg2` | `theme.palette.bg2` | `theme.color` |
| `tx2` | `theme.palette.tx2` | `theme.background` |
| `accent2`, `accent3`, `accent4`, `accent5`, `accent6` | `theme.palette.accent2` to `.accent6` | `theme.accent` |
| `hlink`, `folHlink` | `theme.palette.hlink`, `.folHlink` | empty: a ref to it does nothing |

A palette ref is the slot name, optionally shifted in lightness by up to 100
percent: `"accent1"`, `"accent2 -19%"` (darker), `"bg2 +40%"` (lighter). The
literal keeps its own opacity, and the app may append ` /a` to such a ref;
leave it. A deck that binds to slots has chosen its colours by slot: bind new
colours to a slot (shifted for a tint) rather than writing new hex values.

**Swapping light and dark** (exchanging `theme.background` and
`theme.color`) recolours every use of `bg1` and `tx1` at once. A slide that
was dark on purpose, its `background` bound to `tx1`, turns light, while its
text keeps colours bound to other slots (`tx2`, `accent1`) or written as
literals (`#FFFFFF`), and becomes hard to read. Before the swap, find those
slides (`inspect.mjs --slide` gives each slide's `backgroundBound` and each
element's `bound` keys) and decide for each: to keep it dark, rebind its
`background` to `bg1`, which holds the dark colour after the swap; to invert
it, rebind its text from `tx2` and white literals to `tx1`. `bg2` and
`tx2` follow the swap only while `theme.palette` leaves them unset (they
default to `theme.color` and `theme.background`); a deck that sets them, as
the starter does with a dark panel and light text, keeps them as they are,
so its `bg2` panels stay dark on what is now a dark background.

The same check goes inside each slide: wherever one side of a pair is bound
to `bg1` or `tx1` and the other is a literal, the swap moves one and not the
other. In the starter, a white panel (`fill: "#FFFFFF"`, unbound) holding
text bound to `tx1` ends up with light text on white, and a table whose
`style.headerBg` is bound to `tx1` under a literal `#FFFFFF` `headerColor`
ends up with white on light. Rebind the literal side to the slot that now
contrasts (the panel's `fill` to `bg1` or `bg2`, dark after the swap; the
header's `headerColor` to `bg1`), and look at the photographs: no check
reports contrast.

## Design tokens

`theme.tokens` holds named values of six types and, optionally, modes:

```json
"tokens": { "modes": ["light", "dark"], "mode": "light", "set": {
  "ink":         { "type": "color",  "values": { "light": "#1E2A3A", "dark": "#F2F0EA" } },
  "space.gap":   { "type": "number", "values": { "light": 16, "dark": 16 } },
  "shadow.card": { "type": "shadow", "values": { "light": { "y": 14, "blur": 34, "color": "rgba(30,42,58,0.10)" }, "dark": { "y": 14, "blur": 34, "color": "rgba(0,0,0,0.4)" } } } } }
```

- The types are `color`, `number` (any dimension: gap, radius, stroke),
  `fontSize`, `opacity` (0 to 1), `fontFamily` and `shadow` (`x`, `y`,
  `blur`, `color`).
- A token name starts with a letter, then letters, digits, `.`, `-` or `_`,
  64 characters at most. A ref to it is `$` plus the name: `"$space.gap"`.
- Without `modes` the deck has one mode, `default`, and every value is keyed
  `"default"`. Without `mode` the first mode is active. A token with no value
  for the active mode uses the first mode that has one.
- A new token goes in `set` with a value for every mode; name it in the
  hand-off. Changing an existing value or the active `mode` belongs in the
  app's Tokens tab (gotcha 1 in `SKILL.md`).
- `validate()` reports `token-unknown` (a `$ref` the set lacks),
  `theme-ref-malformed`, `theme-ref-unknown-slot` (an empty slot),
  `theme-ref-dangling` (nothing at that path) and `theme-ref-stale` (a
  slot-bound literal the next palette edit will replace).

## Components

A component is a set of ordinary elements sharing `component.id`. The set
marked `"main": true` is the main; every other set with that id is a copy, one
copy per `groupId`. `component.key` pairs each copy element with its
counterpart in the main. A main's label `{ "groupId": "g-btn", "component":
{ "id": "button", "key": "k1", "main": true }, "html": "Start", … }` has a
copy `{ "groupId": "g-cta", "component": { "id": "button", "key": "k1",
"over": ["html"] }, "html": "Buy now", … }`.

- A copy takes every property from its main except its own `id`, `groupId`,
  `groupName`, `name`, `component`, `x`/`y` (it keeps an offset from the
  main), `morphId`, `parentId`, `sizing`, `locked` and `hidden`, and the keys
  listed in its `component.over`.
- `component.sig` is the copy's record of the main it last followed, and
  `component.off` its offset; the app writes both. A copy without `sig` keeps
  every difference from its main as an override (gotcha 2 in `SKILL.md`).
- To add a copy: duplicate every element of the main, give each a new `id`,
  give them one new shared `groupId`, keep `component.id` and each `key`,
  drop `main`, and move all of them by the same amount. Then change only the
  keys you mean to override (a label is `html`); the app records them in
  `over` when the file opens.
- A main sitting inside a frame of its own carries that frame into the copy:
  point the copy's `parentId` at the copy's own frame id.
- A component has one main. A slide copied whole copies any main on it: in
  the copy, remove `main` from those elements and give them one new shared
  `groupId`, so they become a copy, as the editor's duplicate does. Left as
  a second main, they follow nothing and nothing follows them (the first
  main in deck order is the main), with no finding.
- Editing a main changes every copy in the deck. Change a main only when the
  user asks for that; otherwise override on the copy.
- **Adding a card to a frame of copies.** Cards that fill a row share it, so
  a new card narrows every card in the row, but a text box whose `w` comes
  from the main keeps that width and spills out of its card; `validate()`
  does not flag it (`drive.cjs` reports `frame-child-spills`). To fix it
  without editing the main, give each copy's text boxes
  `"sizing": { "w": "fill" }`, plus `"h": "fill"` on the one that should take
  the leftover height. `sizing` is a key a copy keeps as its own, so the main
  is untouched; the frame then sizes the text to its card and the copy
  records the new `w` (and `h`) as overrides. Then fix any `text-overflow`
  the narrower text causes (shorter words, or that `h` fill). If the main
  itself sits in the frame, its text spills too and only an edit of the main
  mends it: tell the user, and change the main only if they ask. That edit is
  `sizing` on the main's text as well, and the main's new, narrower `w` then
  reaches every copy in the deck that has no `sizing` of its own, on other
  slides too, so give those copies' text the same `sizing` in the same edit.
  A deck whose card text already carries `sizing` needs only the new card.
- Removing `component` from a copy's elements detaches it: they keep their
  values and stop following.

## Layouts and roles

`doc.layouts` is the deck's own slide templates: full slides, the shape the
editor's *Save slide as layout* writes. Their text elements carry a
`placeholder` prompt and usually a `role`.

- In the compact form, a slide's `"layout"` names a built-in or one of the
  deck's layouts (by `id`, or by `name`), and each element's `role` picks the
  slot it fills. Slides made from one layout share its element ids, so their
  furniture holds still across a morph. Only your content goes into the slot;
  its style is the layout element's. A deck's own layout entry is a full
  slide: give it a `transition`, which slides placed into it take (without
  one the report notes a dropped `transition` and the slide gets `fade`).
- What a role keeps and loses, element by element (an element "with a role"
  has a `role` and not all four of `x y w h`):

  | Element | Result |
  |---|---|
  | text with `html` or `md` | goes into the slot and keeps `html` and `link`; its id, box, style, `themeRefs`, `fx` and every other key (unknown ones too) are the slot's, with nothing in `dropped` |
  | several elements for one slot | the text boxes stack in the slot, each in the slot's style. Every element sent to the slot counts, in order, removed ones included: the first keeps the slot's id and the n-th becomes `<slot>-n`, so the numbers skip where a chart or picture was removed (it is reported as text "missing required html" at the built slide's element index); an empty text box in a stack is kept, empty |
  | text with empty `html`, alone for its slot | skipped; the slot stays empty |
  | `image`, role `image`, into a picture placeholder (a text slot with role `image`, as in the built-in `image-left` and `image-right`) | takes the placeholder's id, box and rotation and keeps every other key of its own (`fit`, `radius`, `fx` with its build step) |
  | `image` into an `image` element of the deck's own layout | keeps `src`, `fit`, `crop` and `link`; the rest is the layout element's |
  | `chart`, `table`, `shape`, `code`, `media`, `svg`, `embed`, or an `image` with no placeholder to go to, whose role names one of the layout's slots | removed, with nothing in `dropped` |
  | the same, whose role names no slot, on a layout with a body slot | sent to the body slot and removed there; the report says "placed as body" |
  | the same, whose role names no slot, on a layout without a body slot (`title`, `section`, `three-cards`, `quote`, `blank`) | kept as itself at the editor's default frame for its type (a picture at x 440, y 210, 400×300 and a chart at x 400, y 190, 800×520, whatever the deck's size), noted in `dropped`; an `svg` or `embed` kept this way gets no box at all, so give it `x y w h` |
  | a text role the layout lacks | goes to the body slot, or with none stays itself at the editor's default frame; `dropped` notes either |
  | any element with a role whose `id` equals one of the layout's element ids | removed together with that layout element (a text box's words too), with nothing in `dropped` |
  | some but not all of `x y w h` | placed by role; the coordinates are lost silently |
  | any element with all of `x y w h` | kept whole, painted above the layout; its `role` is ignored |
  | any element with a role on a slide without `layout` | the role is ignored; without `x y w h` it lands at the editor's default frame |

  So place by role for words and pictures, and give everything else `x y w h`
  (or a frame); give your own elements ids that differ from the layout's.
- Built-in layouts: `layout-title` (roles title, subtitle),
  `layout-title-content` (title, body; also `title-body`), `layout-two-col`
  (title, body, with `left` and `right` naming the two body slots; also
  `two-column`), `layout-section` (title, kicker), `layout-three-cards`
  (title, card1, card2, card3; also `cards`), `layout-quote` (quote,
  attribution), `layout-image-left` and `layout-image-right` (image, title,
  body), and `layout-blank`. The `layout-` prefix may be left out. They carry
  the editor's own look, not the deck's (see the gotchas in `SKILL.md`).
- Writing the file directly, reproduce a layout by copying its elements onto
  the new slide with their ids (ids need only be unique within a slide), and
  put your text in `html` in place of the `placeholder`.

## Fonts

- `theme.fontFamily` is the body face (a full-form text box without
  `fontFamily` uses it); `theme.codeFontFamily` is the code face.
- `doc.fonts` entries are `{ "family", "asset", "weight", "style" }`, where
  `asset` is a `doc.assets` key holding a woff2 data URI or one of the two
  built-in keys named in `SKILL.md`, and `weight` is a string (`"400 700"`);
  a number is dropped.
- A face the deck does not carry falls back silently for every viewer who
  lacks it, while looking right to whoever has it installed
  (`font-not-embedded`). Write a full stack, `"'Fraunces', Georgia, serif"`,
  so the fallback is one you chose.
