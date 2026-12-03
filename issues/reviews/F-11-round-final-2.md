# F-11 · final review, second pass · PASS · 2026-12-03

Branch `issue/f-11-unreadable-doc-block-recovery` at `84dde03d`. **Pass**, nothing blocking. Shell 697,999 B vs 694,757 B on `main` (+3,242 B). Rig `test-slides-unreadable-doc-browser.mjs` 183/183 here, 40/183 on `main`.

- **No write while the card is up:** 11 cases on the built file from `file://` (truncated, trailing comma, compact, wrong format, zero slides, non-object, plain text, and encrypted files holding a trailing comma, a compact document, empty text and whitespace). An emulated host answered `bento-doc` with the open file and no dialog. Every control, Ctrl+S, Ctrl+Shift+S, Meta+S, typing, a 6 s wait and closing the tab: no picker, no write, no IndexedDB write. Every file was byte-identical afterwards. "Open it" on a compact block then Ctrl+S writes the full document shown on screen.
- **Same contract as upstream's four apps:** same error kinds and meaning of `empty`, same heading and note, only an empty block opens the starter. The differences (a localised `detail` code, an optional `offset`, Copy/Download/excerpt/"Open it", `parseDoc` kept for its other callers) are justified for slides.
- All eight locales read naturally in the slides catalogs' register. The card is an `alertdialog` named by its heading and described by the reason; contrast is at least 6.9:1. A wrong password still says "Wrong password".
- No regressions: a valid deck, an empty or whitespace block, a present-only file, an audience file and a template open the same on base and branch.

## Before proposing upstream (small)

1. An encrypted file whose decrypted text is **empty** now opens the starter with the password kept, and Ctrl+S re-encrypts the starter over the file. `main` said "Wrong password". `draw` behaves like this branch; `form` and `talk` refuse. Nothing of value is lost, but making `passwordGate` refuse `empty` is a one-line change and the safer choice.
2. The stub carries both `refused` and `unreadable`, which say the same thing; the maintainer may ask to keep one.
3. English nits: on the compact card the heading says "could not be opened" and the reason then says "It can be opened"; "the form agents write" can be misread.
4. Update the issue file: the starter-deck button and its acceptance criterion are superseded.
5. A `styles.css` comment names `main.ts unreadableCard`; the function is `refuse`.
6. Safe trims: reuse the existing "Couldn't access the clipboard" string; drop the position-less "not valid JSON" sentence.
7. The rig never presses Ctrl+Shift+S or runs beforeunload (the review probe covered both); add them.

`test-shell-loader.ts` fails the same two relay checks on `main` (FU-40); `test-embed.ts` "the allowed frame was actually requested" failed once under load and passed alone twice.

## Draft PR description (from the reviewer)

1. Slides now follows draw/form/mail/talk: only an empty `#bento-doc` opens the starter; anything else gets "This file could not be opened … Nothing has been changed."
2. The card gives the reason (line and column for bad JSON), Copy and Download of the exact text, and "Open it" for a compact document; it has no route into an editor that could save over the file.
3. `parseDocReport` returns the suite's `{ok}|{ok:false, err, detail}`; `parseDoc` is unchanged; the stub is `{format, refused, unreadable, compact, reason}`; no document format change.
4. Proof: the browser rig passes 183/183, and 40/183 on the base; with a stubbed host that writes without asking, nothing was saved under Ctrl+S, autosave or beforeunload.
5. Cost: +3,242 B, mostly 15 strings × 8 locales and a 477 B JSON position finder.
