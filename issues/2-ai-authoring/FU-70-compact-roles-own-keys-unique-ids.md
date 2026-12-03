---
id: FU-70
title: "Compact layouts: prototype-named roles lose text, and kept elements can clash ids with slots"
epic: 2-ai-authoring
type: bug
priority: P1
size: S
evidence: seen
labels: [bug, "priority:P1", "size:S", "evidence:seen", "area:ai"]
depends_on: [AI-09, AI-09b]
related: [AI-08, FU-38, FU-67]
upstream: []
---
## Summary

Carries AI-09 and AI-09b after their round-3 (final) review failed ([`reviews/AI-09-AI-09b-round-3.md`](../reviews/AI-09-AI-09b-round-3.md)). Branch `issue/fu-70-compact-roles-own-keys-unique-ids`, cut from the AI-09b tip `9d8a8c67`, so the three branches go upstream together. The fix is two-part, plus two wording slips.

## 1. Own-key role lookups

**Problem.** `slides/src/compact.ts` `layoutRoles` builds a plain object (`{}`, :410) and tests `el.role in roles` (:413). `layOut` reads `roles[role]` (:482). A role named `constructor`, `toString`, `__proto__`, `hasOwnProperty`, `valueOf` (any `Object.prototype` member) therefore counts as a slot.

**Effect.** The element is filed under a key nothing places, and its text is lost with `ok:true` and no note.

**Reproduce:** `loadDoc({compact:true,slides:[{layout:'title-content',elements:[{role:'title',html:'Results'},{role:'constructor',html:'AUTHOR TEXT'},{role:'body',html:'Body'}]}]})`.

**Fix.** Use `Object.hasOwn` or a null-prototype map everywhere a role, id or layout name is looked up in an object built from author input. Audit the whole of `compact.ts` and `compactload.ts` for the same pattern (`in`, `obj[key]` on `{}`), not only these two lines. Such a role then gets the existing unknown-role note and its element is kept as an unknown role is today.

## 2. Unique ids in the output

**Problem.** `aside` (:473) keeps the author's id. The same holds for elements with no role or with `x y w h` given (:474), and for stack ids `slot-N` (:531). Any of these can equal a layout element's id.

**Effect.** On `two-col` with `{role:'left',html:'LEFT TEXT'}` plus `{type:'image',id:'l2c-left',role:'kicker',…}`, two elements come out as `l2c-left`. Selecting the picture and pressing Delete deletes "LEFT TEXT" as well.

**Fix.** After the slide's elements are assembled, any element whose id is already used on that slide gets a fresh id. Use the id helper the compact expander already uses, and keep the first-placed owner's id. That covers every path, the older ones included. Ids referenced by connectors (`from`/`to`), `parentId`, builds and morph pairs must follow a renamed element only when the reference was meant for it. If that is ambiguous, keep the slot's id and rename the author element, and say so in a note.

## 3. Wording

- Notes say "a svg element". Use the right article ("an SVG element"), or reword without one.
- A chart written as `left` is reported as going to "the `body` slot". Name the slot it actually went to, or the role it was written as.

## Acceptance

- Every prototype-member role name above keeps its element and gets one unknown-role note, through `expandCompact` and the browser `loadDoc`.
- Across all built-in layouts, no slide in the output has two elements with one id. This holds for the reviewer's property test (`agents/rev3-ai09/prop.ts` in the run's scratch folder: reuse it as the rig's generator, seeded and bounded) with ≥ 5,000 cases and 0 failures.
- `validate()` reports no `duplicate-id` for any expanded compact deck.
- The two-col repro: deleting the picture leaves "LEFT TEXT".
- Nothing from AI-09 / AI-09b rounds 1–3 regresses: run their three rigs.
- Rig cases fail on `9d8a8c67` and pass after.
- No new strings unless a note needs one (then add it to every catalog).
