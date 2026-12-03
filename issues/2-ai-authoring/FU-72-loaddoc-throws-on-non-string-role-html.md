---
id: FU-72
title: "loadDoc throws on compact role-placed text whose html is not a string"
epic: 2-ai-authoring
type: bug
priority: P2
size: S
evidence: seen
labels: [bug, "priority:P2", "size:S", "evidence:seen", "area:ai"]
depends_on: []
related: [AI-08, AI-09, FU-38, FU-61, FU-63, FU-70]
upstream: []
---
## Summary

Found by the FU-63 round-2 review ([`reviews/FU-63-round-2.md`](../reviews/FU-63-round-2.md)).

In compact input, a role-placed text element can carry an `html` that is not a string: `null`, a number, an object or `true`. The app's `loadDoc` then throws instead of loading the deck with a note.

An agent gets an uncaught exception, with a stack trace from the page, instead of a load report. That breaks the contract that `loadDoc` always answers with `{ok, dropped, notes}`.

## Reproduce

In the built single file, run:

```js
bento.loadDoc({compact:true,slides:[{layout:'title-content',elements:[{role:'title',html:null}]}]})
```

Also try `html: 3`, `html: {}` and `html: true`.

## Fix

Coerce or drop the value at the compact expander, with one note naming the element and the path. The rule is the same as for other wrong-typed keys:

- A number becomes its string form.
- `null` becomes an empty text, which takes the placeholder prompt.
- An object or a boolean is dropped, with a note.

Check this on `origin/main` first. If AI-09 / FU-70 already change this path, fix it there, on FU-70, instead of from `main`.

## Acceptance

- Each of the four values loads with `ok:true` and a note, and the other elements are intact.
- A seeded fuzz over the types of `html` and `text` on every role never throws.
