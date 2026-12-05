# FU-63 + FU-28a + AI-01, round 3 (final): FAIL

Reviewed 2026-12-05: `issue/fu-63-skill-final` at `4e191074`, 4 commits over round 2 (`24659dc3`). The branch adds no shell bytes. Carried by **FU-78**.

## Round 2: all fixed

- **Stale colours:** the swap repro is reported, and moving the accent to `accent2` gives 13 reports.
- **Errors:** each listed bad input gives one `{error, fix}`.
- **`--asset`:** `usedBy` matches `referencedAssetKeys`, and the rest behaves as documented.
- **`TIMEOUT`:** reaches `photographShow`.
- **Nothing earlier came back:** pictures 7/7, the svg and role statements hold, and locked and compact decks are still refused.

## Blocking

### 1. Stale-colour hides stale literals and reports false ones (`drive.cjs`)

**Lines 250–255: a ref on a key does not bind what lies under it.**
- The rule "a ref on a key binds what lies under it" is false against the app: `palette.ts` `writePath` only overwrites a string at exactly the ref's path.
- A palette ref on `fillGradient`, `shadow` or `fills` is never re-derived. The gradient stop stays `#FF9E8A`, and drive lists nothing. The only trace is `theme-ref-dangling`, and only when it is new.
- In a layout element the same ref gives nothing at all, because `eachRef` skips layouts.
- Repro: `agents/rev3-fu63/sc/mk.cjs`.

**Line 273: shadow tokens are skipped.**
- Only `type: "color"` tokens are read.
- A `shadow` token whose colour is the old accent stays coral, unreported.

**False positives on token modes.**
- A correctly bound deck with light/dark token modes, switched to `dark` with the theme swapped, gets 4 warnings telling the user to "change" correct per-mode token values.
- Following that advice would overwrite the deck's dark mode.
- Repro: `agents/rev3-fu63/sc/modes.cjs`.

**Line 262: advice that cannot be followed.**
- The message tells the agent to "bind this copy to accent2" for `theme.chartPalette` and `option.color`.
- Neither can carry `themeRefs`.

**Fixed means:**
- Treat a key as bound only where the app re-derives it: a palette ref on a string at exactly that path, or a `$token` whose value type matches.
- Read shadow tokens.
- Judge only the active mode's token values, and do not flag a value equal to the new slot.
- Word the advice per path.
- Make the skill's text match: SKILL.md:232 ("every unbound place"), app.md:48–49 and design-system.md:22. Today the bindable list invites binding `fillGradient` or `shadow` whole.

### 2. A huge `TIMEOUT` breaks the error contract (`drive.cjs`:383–384)

- `TIMEOUT=Infinity`, `3000000` or `1e9` passes the `> 0` check.
- Node prints a 3-line `TimeoutOverflowWarning` and drops the wait to 1 ms.
- drive then fails at once with "did not finish opening within Infinity s".

**Fixed means:** refuse anything above 2,147,483 s with a usage `{error, fix}`.

## Passed

- **Commands:** `tsc -b`, `build:single` (694,757 B) and i18n pass; ci-registered 2552/2552; anchors 89/89; quick check 14/0.
- **Rigs** (round-2 base, with the new rigs copied in, in brackets):
  - agent-docs-facts 147/147
  - skill-package 641/641 (624)
  - skill-zip 46/46
  - skill-scripts-fuzz 26/26 (15); also `FUZZ_COUNT=200`
  - skill-scripts-browser 41/41 (40)
- **Fuzz:**
  - 1,633 script runs;
  - 48 full browser `drive` runs on fuzzed starter documents;
  - the rig's 5,000 in-process documents.

  The only failures are finding 2. No stack trace anywhere.
- **Statements checked against the code and the running app:** all hold except finding 1. The full list is in the reviewer's `facts/facts3.cjs`.
- **Agent tasks from the zip alone:**
  - (a) Clean on the first drive.
  - (b) The table body bound to `tx2 -74%` came out dark on dark. The photo caught it, not drive.
  - (c) The agent's own slip (gotcha 3) was caught by the photo. `--asset` was byte-exact, and the locked copy was refused.

## Notes

- `test-skill-package.ts` took 10.8 s and 7.1 s under load in the fast tier. Trim it, or tier it.
- The svg stale note reads only svg elements on slides, not those in layouts.
- The app accepts a palette ref on a non-string path (`fillGradient`, `shadow`, `fills`) and silently never re-derives it. `eachRef` also skips layouts. Logged as FU-79.
- **Approach note for the carry:** this check has failed three rounds by re-implementing the app's binding rules. Derive "bound" from the app itself. In the browser, run the app's own palette pass on the loaded deck with a sentinel theme. A literal that does not change is unbound, so it is reported if it equals an old slot colour.
