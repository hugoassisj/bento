# FU-38 (with AI-08) · review round 1 · FAIL · 2026-12-02

Branch `issue/fu-38-compact-bindings-safe` at `00701c32` (FU-38 is one commit, `2da0d3e3`, on top of AI-08). This is the combined verdict on AI-08 + FU-38.

Measured: shell 697,569 B vs 694,757 B on `main` (+2,812 B; not recorded on the branch). `test-slides-compact.ts` scores 126/140 on the AI-08 tip and 140/140 here, so the rig does fail on its base. A realistic 3-slide compact deck written with names: 61 style values, 56 bound (34 token, 22 slot), 5 literal.

## Blocking

1. **A literal in `use.over` is silently undone when the main binds that property to a palette slot** (`slides/src/compact.ts` ~620–623, `useCopies`). This includes the default bindings AI-08 itself writes (shape fill → `accent1`, text colour → `tx1`).
   - Repro: theme accent `#2F6FEB`; a main rect with no `fill` and a main text; then `{ "use": "Offer card", "over": { "bg": { "fill": "#CC0000" }, "title": { "color": "#FFFFFF" } } }`.
   - Result on the packaged shell: the copy's background is `#2F6FEB` and its title `#1E2A3A`. `over` lists `fill` and `color`, and `dropped` is empty.
   - Cause: the copy keeps the main's cloned `themeRefs.fill`, and the open-time palette pass rewrites the literal.
   - Fixed means: a literal override deletes the copy's ref on that path (and adds `themeRefs` to `over`); rig assertions for fill and colour after the derive pass.
2. **A slot or token name inside a nested style is stored as the colour itself, with no report** (`compact.ts` ~488 and ~502–524: `bindName` only sees top-level keys).
   - Repro: a table with `"style": { "headerBg": "accent1", "color": "tx1" }` on a dark deck.
   - Result: `style.headerBg === "accent1"`, no `themeRefs`, nothing in `dropped`, no finding; the header draws transparent and the ink is dark on a dark background. Same for `shadow.color` and gradient stops. A `$token` there is dropped by the gate with a bare "invalid value".
   - A table's colours exist only under `style`, and the guide says "name a slot or a token as the value" without limiting it.
   - Fixed means: resolve names on nested colour paths, or at the least report them with the form that works, and say so in the docs.

## Acceptance criteria (AI-08)

1, 2 met (names bind and follow a change through the Tokens view; bindings survive `read()` → `loadDoc` and save + reopen). 3 met at top level only (finding 2); also a bare unknown word such as `"fill": "primary"` is kept and drawn black, unreported. 4: copies follow a main and `sig` is consistent, but "only the listed keys overridden" fails (finding 1). 5 (`like`), 6 (no `fontFamily` renders the deck's font), 7 (accent fill), 8 (rigs) met.

## Notes

- A literal that disagrees with its `$token`: binding dropped, literal kept, reported in `dropped`. A literal that disagrees with a **slot** ref is overwritten on load, and only a `theme-ref-stale` info finding says so, computed before the derive pass.
- A value bound to nothing (`themeRefs.fill: "$color.nope"`) keeps the dangling ref; reported only as `token-unknown`.
- A copy that overrides one bound key overrides the whole `themeRefs` map; after the main is recoloured it reverts on reopen (`components.ts`; the same on `main`).
- The starter's compact round trip now changes 30 `component.sig` values (0 on `main`).
- A named or `rgb()` theme background still gets dark ink. A `use` without `x`/`y` lands on its main.
- Full-form documents load byte-identical on `main` and this branch; the saved format is unchanged.
- **The table-colour fix on this branch is correct but out of scope:** on `main` (`86fb9bc`) a table text colour picked in the editor reverts when the file is reopened (the starter's table set to `#CC0000` reopens as `#27303f`). It needs its own issue, cut from `main`, with a starter-deck rig (now FU-42).
