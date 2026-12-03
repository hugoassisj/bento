# FU-39 (with AI-14) · review round 3 (final) · FAIL · 2026-12-03

Branch `issue/fu-39-replace-json-nothing-unseen` at `dd25f2b2`. All four round-2 blockers are fixed and nothing regressed; three new blocking findings. Under the owner's three-round rule the branch is now **carried** by FU-57, cut from this tip.

Shell 704,325 B vs 694,757 B on `main` (+9,568 B; about 4,800 B of that is the 49 catalog strings). Replace rig 307/307 here, 246/307 on the round-2 shell.

**Truth test: 43/43 exact.** 43 replacements of the starter deck by real Ctrl+V and mouse, compared with the actual `read()` difference after applying (all of round 2's cases plus pictures used, unused, changed, the slide holding a component main removed, a main's label, a copy's override, a token added, a hidden slide, an unknown key, a fenced reply with prose and a trailing comma). Every summary line matched, the tick appeared exactly when needed, one undo restored the deck each time.

Keyboard: about 40 keys tried with focus in three places in each of the three kernel dialogs; nothing reaches the deck except Ctrl+V (finding 1). Swallowing F5 and ⌘S behind a modal is right. The two repaired rigs assert what they did before, plus the tick. Layout holds at four sizes with a 53-line report.

## Blocking

1. **Ctrl+V pastes into the deck behind every kernel dialog** (`slides/src/editor/editor.ts` ~3231: the document `paste` listener never checks for a modal). Start a review in Replace from JSON, click the dimmed page beside the card or focus Cancel, press Ctrl+V: a text box is added to the slide behind and the dialog says "The deck changed — review again". Same in Export slides as images and Compress pictures. This makes the CHANGELOG line ("no editor shortcut reaches the slides behind it"), the code comment ~4272 and the claim that FU-49 is closed untrue. Fixed means: no paste while a modal is open unless the target is a text field inside it, with rig rows (focus on a dialog button, and on the page after a click on the dimmed page) for all three dialogs.
2. **Wrong gender agreement from shared part strings** (`dd25f2b2`): pt "Fontes — adicionados/removidos" (`pt.ts` ~12, 14); es "Fuentes — añadidos/eliminados" (`es.ts` ~9, 11); it "Immagini e altre risorse — aggiunti/rimossi" (`it.ts` ~9, 11). Fixed means separate part strings for assets and for fonts, or wording that needs no agreement; check all eight catalogs.
3. **A long title is shown cut off as if it were the new title** (`editor.ts` ~1744 `sum.title.slice(0, 80)`): a 96-character title shows as "…agreed on in Oc" with no ellipsis; the cut can split an emoji; an 80-character title with no spaces overflows because `.ed-replace-status` (`styles.css` ~1103) lacks `overflow-wrap:anywhere`. Fixed means an ellipsis when cut, cutting by code point (or grapheme), and wrapping.

## Notes

- Trims: shorten the instruction and cut-off sentences; reuse existing catalog keys instead of the five new labels "Body font", "Heading font", "Code font", "Chart colors", "Table style" (they are not panel names in the editor, contrary to the commit message: correct that wording too).
- An orphaned variant is named "Variant of slide 0"; the slide list does the same on `main` (follow-up FU-58).
- A copy's override with its binding dropped shows "Nothing would change": true, but the edit is silently lost (related to FU-47).
- Still open: ja list separators; findings sentences in English (FU-45); squash `bdc96aad`'s "live session" wording.
- Not checked: a file dropped onto the dimmed page; right-to-left; a real screen reader.
