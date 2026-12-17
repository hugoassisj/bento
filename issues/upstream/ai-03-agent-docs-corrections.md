Hi again. I've been writing decks with agents against 1.3, and the agents kept doing what the guide told them and getting it wrong, because the guide, the format reference and the skill say several things the code doesn't do. This corrects them, and adds a rig that reads each fact from the source so they can't drift apart again. It's docs and one test: no app code changes, and the shell is byte-for-byte the size it is on `main`.

| | |
|---|---|
| **Scope** | `docs/agents.md`, `docs/format.md`, the bento-slides skill, `AGENTS.md`, `README.md`, `slides/CLAUDE.md`, `site-src/llms.txt`, one new rig |
| **App code** | none |
| **Format** | unchanged |
| **Strings** | none |
| **Tests** | `scripts/test-agent-docs-facts.ts`, 139 checks, registered in `validate-slides`; 62 of them are red on `main` |
| **Size** | shell 712,777 B → 712,777 B |

**What & why**

What the docs said, and what the app does:

| The docs said | The code does |
|---|---|
| The JSON commands are under *Save ▾* (guide, skill, `AGENTS.md`, `README.md`, `slides/CLAUDE.md`) | *Copy document JSON*, *Copy compact JSON* and *Replace from JSON…* are in the File menu on the wordmark, under Advanced, and in ⌘K. No Save menu holds them |
| The app provides no fonts; stick to system stacks or embed | The shell carries `builtin:fraunces-900` and `builtin:instrument-sans`. The guide now shows the two `doc.fonts` entries the starter deck uses, and keeps the font-not-embedded warning for every other face |
| A deck needs `size` and `theme` or it won't open | `parseDoc` fills both (and each theme key) from the editor's defaults and the deck opens. Only `format` and a non-empty `slides` are required. The guide now states the rule `parseDoc` applies, which keys an element can't render without, and shows the compact form as the way to leave defaults out |
| "Fully specify" every text box, font stack included | A text box without `fontFamily` follows `theme.fontFamily`, which is what lets a deck's font change in one place. The skeleton no longer writes a stack on its text box |
| Three text tags (the guide), a partial list (the format reference) | All seventeen tags the sanitizer keeps, and that attributes are stripped except an `a`'s `http(s)` `href` |
| Three line endings | All eleven |
| Five built-in layouts | All nine |
| `present` has three keys | All six, each with its default, in a new "Show chrome" section. It also says to switch `slideNumber` off when a deck numbers its own slides, because otherwise the show draws a second counter over them |
| `format.md` is "current as of v1.0.6", has no `code` or `embed` element, and says `enter` only runs on non-morph arrivals | The version stamp is gone, `code` and `embed` each have a section, and the `enter` row states the per-element rule `agents.md` already had |
| `llms.txt` promises a compact-form section in the guide | The guide has no such section, so the index no longer promises one |

The rig is the part I care most about. `scripts/test-agent-docs-facts.ts` reads each set from the source (the tags the sanitizer keeps, the line endings, the faces the shell carries, the `present` keys and their defaults, the element types, the built-in layouts), loads documents without `theme`, without `size` and without `theme.fontFamily` through `parseDoc`, and checks that each doc states them as the code has them. It also fails on any doc that sends people to "Save" for the JSON commands. So the next time one of those sets changes, the check names the doc that fell behind.

This merges with current `main`: the guide keeps your new paragraph on decks shared live.

**How I verified it**

- `node scripts/test-agent-docs-facts.ts`: 139/139 on this branch.
- Red on base, from `node scripts/check.mjs --affected origin/main` at `2fffc69d`:
  ```
  RED  test-agent-docs-facts.ts: 62 rows red on base
  red on base: 1 shown, 0 waived, 0 not run, 0 failed
  ok: 14 passed, 6 cached, 0 failed, 0 skipped
  ```
- In the built shell (Chromium): the guide's full skeleton and its compact example both load through `window.bento.loadDoc` with nothing dropped and no errors or warnings; documents without `theme`, without `size` and without `theme.fontFamily` open, draw their text, and end up with the defaults the guide now names (1280×720, white slide, dark ink, amber accent, the system stack). No page errors.
- `npm run build:single` succeeds; the shell is 712,777 B, the same as `main`.

**Checklist**
- [x] Read the relevant parts of CLAUDE.md / docs before changing them
- [x] `npm run build:single` succeeds (from `slides/`)
- [ ] Ran `node scripts/test-sync.ts` if I touched `slides/src/sync/` (not touched)
- [x] New UI strings added to every catalog in `slides/src/i18n/` (none added)
- [x] Document format changes are additive and backward-compatible (no format change)
- [x] Did not bump the version or cut a release (maintainers sign releases)

One thing I'd like your call on: the changelog entry. I put one under Unreleased because agents read these docs as shipped behaviour, but if you'd rather docs-only changes stay out of the changelog, drop it.

Thanks for looking. More of what I found while using 1.3 with agents is coming as small PRs like this one, one concern each.
