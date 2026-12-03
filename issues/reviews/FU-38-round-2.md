# FU-38 (with AI-08) · review round 2 · PASS · 2026-12-03

Branch `issue/fu-38-compact-bindings-safe` at `2e3f551f`. Combined verdict on AI-08 + FU-38: **pass**, nothing blocking. Tested on built shells for this branch, `main` (`86fb9bc`) and released `v1.3.0`.

- Shell 699,500 B vs 694,757 B on `main` (+4,743 B). Rigs: compact 193/193, agent-decks 119/119, browser 39/39; on the round-1 tip 155/193 and 28/39.
- The round-1 repros are fixed through load, reopen, edits in the Tokens view with real input, and in the 1.3.0 shell.
- Every dotted `themeRefs` path the branch writes opens unchanged in 1.3.0, passes its restore gate and re-tints when palette or token values change.
- Full-form documents load identically in `main`'s and the branch's shells.
- Correction to round 1: `main`'s own shell also changes 30 component signatures on a compact round trip (key order in the hash). It is harmless: a copy's override survives an edit of the main, save and reopen.
- All compact examples in `AGENTS.md`, `docs/agents.md` and `SKILL.md` load verbatim.
- 148 named colours, `transparent`, `currentColor`, every hex length and `rgb`/`hsl`/`oklch`/`lab`/`lch`/`hwb`/`color()`/`color-mix()` are kept.

## Notes to settle before proposing upstream

1. `AccentColor` and `AccentColorText` are rejected, because the slot-name check runs before the colour-word list in `compact.ts` `slotName`; `revert` is not in the list. Check the list first.
2. A compact shape with `fills` and no `fill` gets a default `accent1` binding on the stack's mirror literal, leaving a permanent `accent1 /a` ref and a `theme-ref-stale` info finding that `main` does not produce. Skip the default fill binding when `fills` is present.
3. One unresolvable `$token` in `style.fontFamily` resets the whole table `style` to defaults (reported), while `AGENTS.md` promises a per-key default. Drop only that key.
4. A copy that binds one key in `over` detaches its fill after the main's fill is rebound in the editor (the existing whole-map `themeRefs` override in `components.ts`; the editor does the same). Own follow-up (FU-47).
5. The `$token` binding on `layout.gap` has no rig case. `SKILL.md` points to an agents.md section "compact form" that does not exist.
6. Bytes are justified for a P1 feature. Cheap trims: the colour-word list (~0.85 KB) could become `CSS.supports` in the browser with the list kept for node rigs; report strings could be shorter.
7. The out-of-scope table-colour fix (`2da0d3e3`, `inspector/table.ts`) and its changelog block must move to FU-42 before upstream. AI-08's default table bindings make that bug more common, so FU-42 should land first or together.
