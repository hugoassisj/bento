# FU-57 (with AI-14 + FU-39) · review round 1 · FAIL · 2026-12-03

Branch `issue/fu-57-replace-json-final` at `55c91023` (over FU-39 `dd25f2b2`). Round 3's three blockers are fixed and nothing earlier regressed; two new blocking findings. Shell 703,934 B (+9,177 B over `main` for the stack; FU-57 itself −391 B). Replace rig 336/336 here, 313/336 on the `dd25f2b2` shell.

- **Paste and drop behind dialogs and menus:** an independent 189-row matrix (3 kernel dialogs, Document properties, About, Version history, Keyboard shortcuts, the password dialog; File, Help and the canvas context menu × Ctrl+V with text, image or a copied element, drops of an image, a .bento.html, a .txt and text, middle-click × focus on a button, on the page and in the dialog's own field): 189/189. The behaviour change for menus matches how menus already block arrows and Delete; nothing a person expects is lost.
- **Titles:** 79/80/81/200 characters, ZWJ and skin-tone emoji, flags, keycaps, Hindi, Arabic, Hebrew, 200 letters with no spaces, CJK, a URL: all cut by grapheme with an ellipsis, wrapped, right-to-left correct.
- **Truth test: 30/30 exact**, including component mains, a copy's override, palette slot, token, literals on bound values, reorder, fonts and assets.

## Blocking

1. **Shift+Tab takes the keyboard out of Replace from JSON onto the deck** (`slides/src/editor/editor.ts` ~1880 `dismissOnBackdrop: false`; the kernel trap at `kernel/src/ui/dialog.ts` ~113 only wraps from inside the card). Select a text box, open Replace, paste a reply, click the dimmed page (the dialog stays open, focus goes to the page), press Shift+Tab 11 times to reach "Opacity %" in the Format panel, type 321, Enter: the deck changes and the dialog says "The deck changed — review again". Space on "Add shadow" behind the dialog works the same way. Same on `dd25f2b2` (round 3 missed it). Fixed means a press on the dimmed page keeps focus in the card (without changing kernel files), with rig rows for Tab and Shift+Tab × N after a click on the dimmed page: focus stays inside and the deck is unchanged.
2. **Spanish switches between tú and usted inside the one dialog** (`slides/src/i18n/es.ts` ~30, ~37, from `55c91023`): "Pegue… lo aplique" and "Pida el resto", while the same dialog says "revisa de nuevo" and "pega primero" and the whole catalog uses tú. Fixed: "Pega el JSON que te devolvió un chatbot, con bloque de código y todo. Nada cambia hasta que lo apliques." and "…Pide el resto." Check the other catalogs' register for the strings this branch changed.

## Notes

- The paste guard for a field behind a kernel dialog cannot stop a slide text box's own paste handler (`canvas.ts` ~2302, ~2528), which runs first; no real input reached that state.
- A right-click on the dimmed page of Export or Compress closes it (kernel behaviour).
- The gender row in the rig reads the source catalogs, not the shell.
- Trims: the two tick strings could reuse "still in use: {x}"; "Slides moved to another place" could be "Slides moved".
- Still open: Japanese list separators and one stiff phrase; es "Aviso"/"Advertencias"; FU-45; squash `bdc96aad`.
