# F-11 · final review · FAIL · 2026-12-03

Branch `issue/f-11-unreadable-doc-block-recovery` at `dd947f72` (base `86fb9bc`). One blocking finding; every other acceptance criterion passes on the built file in light and dark. Shell +3,119 B (697,876 vs 694,757). The branch's rig is 71/71 here and 17/71 on the base.

## Blocking

1. **"Open the starter deck instead" then Save asks to write over the unreadable file** (`slides/src/main.ts` ~223–231; the request is built in `kernel/src/save.ts` ~1021–1030).
   - On the built file opened from `file://` with a trailing-comma block: click the button, press Ctrl+S. The picker call is `{ id: "bento-doc", suggestedName: "<the unreadable file's own name>" }`, the same request as an ordinary in-place save. The window title reads "Bento Slides Showcase — <that file>".
   - Plain Chromium shows a real picker proposing the damaged file's name; overwriting it needs only the OS "replace?" confirmation.
   - A host that answers `bento-doc` with the open file and no dialog (the rule in `home/webext/src/page-bridge.js` `wantsOpenFile`, emulated with a stub; the real extension was not run) wrote the starter over the file on Ctrl+S and again on each autosave.
   - Cause: `adoptFileHandle(null)` drops only a handle already held; `openedFileName()` and the in-place purpose are untouched. Contradicts acceptance criterion 5 and the branch's own CHANGELOG line.
   - Fixed means either a kernel seam so the starter's first save is a new file (kernel zone: split out), or **removing the button**, as upstream's four apps do ("Close this tab rather than saving over it", `draw/src/main.ts` ~176–187). Prefer the latter.

## Notes (non-blocking)

2. Late launch handle: with `launchQueue` delivering 1.5 s after boot and the button clicked at 0.3 s, the kernel adopted the handle afterwards (`save.ts` ~1315) and autosave wrote the starter over the file. Emulated only; disappears with finding 1's preferred fix.
3. Copy and Download are byte-exact except that a CRLF block comes out LF-normalised.
4. The rig aborts http(s) but does not block WebSockets or set `bento-offline`, and has no check on the picker options (which is why finding 1 passed it).
5. Accessibility: the card has no `role`, `aria-labelledby` or `aria-describedby`; focus lands on the primary button, so a screen reader hears the button without the heading or the reason. Upstream's cards share this.
6. Compact input: the stub's `reason` says `{error:"format"}`, so a headless tool cannot tell it is openable (FU-41).
7. No `docs/DECISIONS.md` entry for the slides refusal contract.

## What upstream's maintainer would ask for (same contract as `draw`, `form`, `mail`, `talk`)

- No starter exit (finding 1).
- Their result shape: `{ ok, doc } | { ok: false, err, detail }` with `err: 'empty' | 'json' | 'format' | 'shape'`. Here `error: 'empty'` means zero slides, which collides with their `empty` (the bare shell).
- Their wording: "This file could not be opened" / "Nothing has been changed."
- The byte cost justified (mostly the hand-written JSON position walker).
- The password path: a decrypted block that does not parse still says "Wrong password" (`main.ts` ~264–267, unchanged).
