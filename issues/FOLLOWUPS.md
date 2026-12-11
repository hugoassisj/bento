# Follow-ups found during implementation

Numbered by the first run (2026-11-23 to 2026-11-25). **The full write-ups were lost with that run; only these one-line descriptions survive.** Before working one, reproduce it and write it up as a proper issue file in the epic it belongs to. "Base" names the branch the fix must be cut from.

| ID | What | Base | State |
|---|---|---|---|
| FU-01 | Component signature depends on key order | main | **fixed on the FU-48 branch** (`2a447ed2`); propose with AI-07 or separately |
| FU-02 | `deriveChartPalette` can produce NaN | main | not started |
| FU-03 | `window.bento.render()` in player and audience files | AI-06 | not started |
| FU-04 | A present-only file opens on a hidden first slide; also "start the show from the beginning" in the editor opens on a hidden first slide (seen 2026-12-03) | main | not started |
| FU-05 | Speaker-view listeners leak | main | not started |
| FU-06 | The selection box survives `loadDoc` | main | not started |
| FU-07 | Apply layout leaves a stale `themeRefs.background` | main | not started |
| FU-08 | Validator finding for a fill child in a non-wrapping hugging frame | main | not started |
| FU-09 | Restore gate: fonts written as `var()`, `attr()` or url-like values | main | not started |
| FU-10 | Show keys: blackout, Home and End, and what MP-09 left open | MP-09 | not started |
| FU-11 | `validate()` crashes on an element type named like a prototype property | main | not started |
| FU-12 | Contrast check for inline spans | F-09 | not started |
| FU-13 | Markdown autoformat fires inside code | main | not started |
| FU-14 | ⌘D on a slide with states splits them | main | not started |
| FU-15 | Older dialogs let keystrokes through to the editor | main | not started |
| FU-16 | `parseDoc` drops content silently | main | not started |
| FU-17 | Frame drop: remaining cases | DS-03 | not started |
| FU-18 | "Save → JSON" wording in the app and docs | main | not started |
| FU-19 | Schema description says "(AGENTS.md)" | main | not started |
| FU-20 | Rigs that reach the network | main | not started |
| FU-21 | Flaky rigs: laser-release, notes-pane, inspector-tabs | main | not started |
| FU-22 | Export-images class name | main | not started |
| FU-23 | Reveal's built-in help text | MP-03 | not started |
| FU-24 | Start from scratch and the notes pane | SC-03 | not started |
| FU-25 | Style of a disabled segmented control | main | not started |
| FU-26 | Command-line and tool-server verbs over the AI-07 core | AI-07 | not started |
| FU-27 | One instruction source for every agent harness | AI-02 | not started |
| FU-28 | Skill specification in packages a to m: **a** finishes AI-01; **b** reconciles AI-02 with AI-01; **c** fixes 35 stale doc statements; **d** taxonomy; **e** design guide; **f**, **g** must-pass lint; **h** grid, type scale, snapping; **i** layout floors; **j**, **k** evals; **l** should-pass lint; **m** compose (deferred) | AI-01 | **a** pushed, review owed (`issue/fu-28a-skill-accuracy-pass`); b to m not started |
| FU-29 | Compact JSON in a file's document block fails silently | F-11 | not started |
| FU-30 | Chart validator's allowed keys disagree with the renderer | main | not started |
| FU-31 | Space-to-pan fires while a button has focus | SC-05 | not started |
| FU-32 | Compact role elements lose their styling | AI-08 | not started |
| FU-33 | Frame layout defaults; numeric font weight | main | not started |
| FU-34 | The skill zip ships the whole folder | main | **ready** (`issue/fu-34-skill-zip-whole-folder`) |
| FU-35 | Tidy up packs and settles | DS-10 | pushed, review owed |
| FU-36 | Load-report advice is true on its own | AI-12 | pushed, review owed |
| FU-37 | Check deck: keyboard polish | F-10 | not started |
| FU-38 | Compact bindings are safe | AI-08 | pushed, review owed |
| FU-39 | Replace from JSON applies nothing unseen | AI-14 | pushed, review owed |
| FU-40 | `scripts/test-shell-loader.ts` fails 76/78 on upstream `main` itself ("the relay join is skipped when sandboxed", "both primitives check sandboxed() first"): its source checks predate upstream's host-relay change. Small fix worth proposing upstream | main | not started (found 2026-12-02) |
| FU-41 | F-11's stub gives `reason: {error:'format'}` for a compact block while the card says "compact document": a headless tool cannot tell the two apart | F-11 | not started (found 2026-12-02) |
| FU-42 | **Ready** (`issue/fu-42-table-colour-stays`, passed 2026-12-03). **Shipped bug:** a table text colour picked in the editor reverts when the file is reopened (the starter's table set to `#CC0000` reopens as `#27303f` on `86fb9bc`). A correct fix sits on the FU-38 branch in `editor/inspector/table.ts`; move it to its own branch cut from `main` with a starter-deck rig | main | not started (found 2026-12-02) |
| FU-43 | Compact input: a partial table `style` is taken whole and unreported (`{ headerBg, color }` gives 0 px padding, no border); the same on `main`, now documented as "write all ten keys" | AI-08 | not started (found 2026-12-03) |
| FU-44 | Compact input: `bool.shapes` operands are not name-resolved; a `$token` out of range for a nested numeric key leaves a dangling ref | FU-38 | not started (found 2026-12-03) |
| FU-45 | Validator and gate messages are English in every locale (about 45 templates in `validate.ts` and the gate); the Replace dialog shows them | main | not started (found 2026-12-03) |
| FU-46 | `test-replace-json-gate.ts` crashes under plain `node` on `main` (extensionless import in `compactload.ts`); it passes only through `check.mjs` | main | not started (found 2026-12-03) |
| FU-47 | A component copy that binds one key in `over` detaches its fill after the main's fill is rebound in the editor (whole-map `themeRefs` override in `components.ts`; the editor does the same) | main | not started (found 2026-12-03) |
| FU-48 | **Done; final review failed, carried by FU-71** (`issue/fu-48-patch-frame-set-kept`). AI-07's last blocker: `set` of x, y, w or h on an element an auto-layout frame lays out replies ok but the derive pass undoes it (4 repros in `reviews/AI-07-round-3.md`); compare written keys with the derived deck and refuse or note. Plus the doc/code mismatches listed there and the two size trims | AI-07 | not started |
| FU-49 | **Fixed on FU-39 + FU-57** (keys, paste and drop); to propose separately upstream. **Shipped bug:** editor keyboard shortcuts run behind the kernel's dialogs (Compress pictures, Export images): `MODAL` in `editor.ts` lists `.ed-about-overlay` but not `.bkd-overlay`, so arrow keys change slides behind a modal. Small, upstreamable | main | not started (found 2026-12-03) |
| FU-50 | Compact loader: on a role-placed layout, a non-text element with a role (a chart with `role: body`) vanishes with nothing in `dropped`; `fx.step`, unknown keys and author ids on role-placed elements are lost silently; one mix reports the chart at a path the input does not have. Every loss must be reported | AI-09b | not started (found 2026-12-03) |
| FU-51 | Compact input: a role'd element's own style (`color`, `fontFamily`) is silently replaced by the slot's styling; a compact chart gets the engine's default blue, not the deck palette (`applyChartPalette` is editor-only) | AI-09b | not started (found 2026-12-03) |
| FU-52 | **Shipped bug, same class as FU-42:** a shadow colour picked in the panel reverts on reopen (`inspector/effects.ts:91` writes `shadow[i].color` and leaves `themeRefs['shadow.N.color']`). Starter slide 1 `sd-tile-d`: `00aa00` reopens as `rgba(255, 232, 227, 0.18)`. Shadow presets keep the ref too | main | not started (found 2026-12-03) |
| FU-53 | **Shipped bug, same class:** a gradient stop colour picked in the panel or the popover reverts on reopen (`inspector/color.ts:185`, `colorpopover.ts:313` via `paintHost` `color.ts:66`). `sd-tile-d` stop 1 `cc0000` reopens as `#122033` | main | not started (found 2026-12-03) |
| FU-54 | **Shipped bug:** gradient stop bindings are keyed by index, so adding or removing a stop moves each binding onto the wrong stop (`color.ts:173,194`, `gradientbar.ts:90,121`). On `sd-glow`, removing stop 1 leaves a ref on the wrong stop, unbinds another and leaves one pointing at nothing | main | not started (found 2026-12-03) |
| FU-55 | **Shipped bug:** the editor's own older dialogs (`.ed-about-overlay`: Document properties, About) still let ArrowDown walk the slides when focus is on the page | main | not started (found 2026-12-03) |
| FU-56 | Two node rigs run over the quick tier's 5 s limit (`test-slides-pastejson.ts` ~5 s, `test-slides-ops.ts` ~5.6 s on the AI-07 branch): speed them up or re-tier with a reason | AI-14 / AI-07 | not started (found 2026-12-03) |
| FU-57 | **Done → review** (`issue/fu-57-replace-json-final`). Carries AI-14 + FU-39's last findings: Ctrl+V reaches the deck behind every kernel dialog; gender agreement of shared part strings in pt/es/it; long titles cut without ellipsis or wrapping. Plus the trims in `reviews/FU-39-round-3.md` | FU-39 | in progress |
| FU-58 | An orphaned state slide is named "Variant of slide 0" in the slide list (on `main`) | main | not started (found 2026-12-03) |
| FU-59 | `validate()` does not flag an svg element whose `asset` key points at nothing | main | not started (found 2026-12-03) |
| FU-60 | The derive pass does not always reach a fixed point: a token change on a component main leaves copies with stale literals until a later unrelated edit; a one-ended connector into a hugging copy frame grows it on every derive (also reachable by hand edits). Also: Shift+A on two shapes plus the connector between them makes a hug frame that grows 32 px on every commit (FU-48 round 3). Own branch from `main`, next in queue | main | not started (found 2026-12-03) |
| FU-61 | `loadDoc` silently drops a whole table that has no `columns`, or a line missing defaults, with nothing in `dropped` | main | not started (found 2026-12-03) |
| FU-62 | **Shipped bug:** Apply layout keeps a slide's background binding when the new layout sets none: bind a slide background to a palette colour, Apply layout → Quote, it turns white but keeps the `accent1` binding and reopens red. Fixed on the AI-09b branch; needs its own branch from `main` to propose upstream | main | not started (found 2026-12-03) |
| FU-63 | **Done → review** (`issue/fu-63-skill-final`). Carries the skill's (AI-01 + FU-28a) last five findings, see `reviews/FU-28a-round-3.md` | FU-28a | in progress |
| FU-64 | `validate()` does not flag a frame child wider than its frame's share (text spills out of cards) | main | not started (found 2026-12-03) |
| FU-65 | **Shipped bug:** undo after picking a swatch in the colour popover takes two steps (the panel rebuild ends the edit between preview and commit; the first Ctrl+Z restores only the link and the colour snaps back on reopen). Fix in `popoverOn` (`color.ts`) | main | not started (found 2026-12-03) |
| FU-66 | Enter in an empty placeholder then Escape grows the box (title 112 → 229 px) and makes an undo step (on `main`). Also: double-click an empty placeholder then Escape saves its prompt as real text | main | not started (found 2026-12-03) |
| FU-67 | **Fixed on the AI-09 branch** (`a8429da8`); needs its own branch from `main` for upstream. **Shipped bug:** the editor's Apply layout can move text into the wrong column: delete the empty left placeholder on a Two columns slide, re-apply Two columns, and the right text moves left (`applyLayout` `findDonor` takes the right donor for the left slot) | main | not started (found 2026-12-03) |
| FU-68 | **Shipped bug:** a `layouts` entry without `elements` in the document stops the app from booting | main | not started (found 2026-12-03) |
| FU-69 | The chart engine clips the y-axis name at the chart's left edge (kernel zone: `kernel/src/charts.ts`) | main | not started (found 2026-12-03) |
| FU-70 | Compact layouts: prototype-named roles lose text; kept elements can clash ids with slots ([issue](2-ai-authoring/FU-70-compact-roles-own-keys-unique-ids.md)). Carries AI-09 + AI-09b | AI-09b | implementing (2026-12-03) |
| FU-71 | Agent patch: a write to an element already moving before the patch is taken unchecked ([issue](2-ai-authoring/FU-71-patch-refuses-writes-to-moving-elements.md)). Carries AI-07 + FU-48 | FU-48 | implementing (2026-12-03) |
| FU-72 | **App bug:** `loadDoc` throws on compact role-placed text whose `html` is null, a number, an object or `true` ([issue](2-ai-authoring/FU-72-loaddoc-throws-on-non-string-role-html.md)) | FU-70 | **fixed on the FU-70 branch** (`491f0c1b`). Also throws on `main` (title-content title, 6 cases): propose with the AI-09 stack, or cherry-pick to its own branch from `main` if that stack waits |
| FU-73 | In-box undo is one-shot: after Ctrl+Z of a Tab inside a text box being edited, a second Ctrl+Z and redo do nothing (the list-indent undo edits the page directly instead of through the browser's undo). On FH-01 and `main` with Tab in a bullet list; editor-level undo after closing the box works. Also: Tab, Enter, Backspace, then Ctrl+Z undoes the indent rather than the Backspace | main | not started (found 2026-12-04) |
| FU-74 | Replace from JSON: a reply that repeats a slide id is summarised falsely ("Nothing would change" beside a changed count; a duplicate shown as changed + moved) and applies two slides with one id. Carries AI-14 + FU-39 + FU-57 ([review](reviews/FU-57-round-3.md)) | FU-57 | implementing (2026-12-05) |
| FU-75 | `validate()` does not flag two slides with the same id (on `main`) | main | not started (found 2026-12-05) |
| FU-76 | Tab in a text box: a whitespace-only text after a break moves the next line; a selection edge between list items loses the selection; the decision entry wrongly claims code blocks have their own Tab. Carries FH-02 + FH-03 ([review](reviews/FH-02-FH-03-round-3.md)) | FH-03 | implementing (2026-12-05) |
| FU-77 | `test-embed.ts` "the allowed frame was actually requested" fails in the quick check under load (seen on FH-02, FU-70 and the first merge pass), passes alone. Same family as FU-21: make it wait on the request, not a timer | main | not started (found 2026-12-05) |
| FU-78 | Skill: stale colours judged by what the app re-derives; `TIMEOUT` bounded ([issue](2-ai-authoring/FU-78-skill-stale-colour-from-the-app.md)). Carries AI-01 + FU-28a + FU-63 | FU-63 | round 1 failed ([review](reviews/FU-78-round-1.md)), fixing (2026-12-11) |
| FU-79 | The app accepts a palette `themeRefs` entry on a non-string path (`fillGradient`, `shadow`, `fills`) and silently never re-derives it (a ref on the exact string path, e.g. `fillGradient.stops.0.color` or `shadow.color`, does work); `eachRef` skips layout elements, so their refs never re-derive either. Validate should flag such a ref, or the palette pass should honour it | main | not started (found 2026-12-05) |
| FU-80 | Starter deck: the table header text is an unbound `#FFFFFF` over a background bound to `tx1`, so a light/dark swap leaves white on cream. Bind it (starter), and consider a contrast finding in `validate()` | main | not started (found 2026-12-11) |
| FU-81 | Compact layouts: layout and `like` elements keep their own ids (the editor finds slots by id; Apply layout deleted an author element that had kept one); a layout's own elements are never `like` furniture. Carries AI-09 + AI-09b + FU-70 ([review](reviews/FU-70-round-3.md)) | FU-70 | implemented at `cd927614`, round 1 review running (2026-12-11) |
