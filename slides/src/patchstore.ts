// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
//
// window.bento.patch(): a patch (ops.ts) applied to the open deck as ONE
// undoable step. The browser half of ops.ts — the real sanitizers, text
// measurement on the deck's fonts, validate() with measurement — kept out of
// main.ts so the scripting surface stays a list of one-liners.
//
// Why store.commit and not replaceDoc (which loadDoc uses): the patch is
// computed against the live document at the moment it is applied, and only
// the slides it touched are new objects — every other slide is the same
// object, untouched. So the commit is an edit like any other: the editor
// keeps its slide and selection, the derive pass keeps its memory (a token
// edited elsewhere still reads as moved, a hand edit as a hand edit), and a
// shared deck's diff carries only what changed, so a collaborator's edits
// to other slides, made while the agent was thinking, survive. One undo
// restores every field the patch changed as it was (store.ts undo; the save
// stamp `modified` is in no undo step, undodelta.ts).

import type { Store } from './store'
import { patchDoc, settleDeck, SETTLE_MAX, type PatchError, type PatchOpts, type PatchReport } from './ops'
import { deckHash } from './outline'
import { fitAutoHeights, restack } from './compactload'
import { sanitizeHtml, sanitizeSvgCss, sanitizeSvgMarkup } from './render'
import { validateDoc } from './validate'

/** The last patch this page committed: a retry of it (same ops, same base)
 *  against the deck it produced is answered as already applied, not as
 *  stale. In memory and one patch deep: a reload, or any later patch,
 *  forgets it. */
let last: { base: string; ops: string; hash: string; report: PatchReport } | null = null

export function patchStore(store: Store, ops: unknown, opts: PatchOpts = {}): (PatchReport & { alreadyApplied?: true }) | PatchError {
  const o: PatchOpts = opts && typeof opts === 'object' ? opts : {}
  if (!o.dryRun && (store.readOnly || store.doc.readonly)) {
    return { ok: false, err: 'readonly', detail: 'this copy of the deck is read-only here; nothing was changed (a dry run still reports)' }
  }
  let opsKey = ''
  try { opsKey = (o.partial ? 'partial ' : '') + (typeof ops === 'string' ? ops : JSON.stringify(ops)) } catch { /* reported by patchDoc */ }
  if (last && o.base !== undefined && o.base === last.base && opsKey === last.ops && deckHash(store.doc) === last.hash) {
    return { ...last.report, committed: false, alreadyApplied: true }
  }
  const { next, report, fit } = patchDoc(store.doc, ops, o, {
    san: { html: sanitizeHtml, svg: sanitizeSvgMarkup, svgCss: sanitizeSvgCss },
    fit: (doc, stats) => { if (fitAutoHeights(doc, stats)) restack(doc, stats) },
    validate: (doc) => validateDoc(doc),
  })
  if (!next || !report.ok) return report
  const slides = next.slides
  store.commit(() => { store.doc.slides = slides }, 'slides')
  // the editor runs one derive pass per change; a result that takes more to
  // settle (ops.ts settleDeck) gets them now, as more of the same in-place
  // pass (folded into the patch's own undo step: store.ts foldLocal), so the
  // deck holds what the reply describes and the next edit, an undo or a redo
  // moves nothing it did not ask for. What
  // moves on every pass (a derive cycle the deck had before the patch: no
  // op wrote it) is left out of the comparison, so it cannot keep the rest
  // from settling.
  const goal = settleDeck(store.doc), cyc = new Set(goal.moving)
  const rest = (sl: typeof store.doc.slides) => JSON.stringify(cyc.size ? sl.map((s) => ({ ...s, elements: s.elements.filter((e) => !cyc.has(`${s.id}/${e.id}`)) })) : sl)
  const want = rest(goal.doc.slides)
  for (let p = 0; p < SETTLE_MAX; p++) {
    const was = rest(store.doc.slides)
    if (was === want) break
    store.touch()
    if (rest(store.doc.slides) === was) break // no editor listening
  }
  // heights measured while a deck font was still loading: fit again once the
  // fonts settle, as loadDoc does (one more undoable step only if one moved,
  // and only while the deck is still the one this patch made)
  if (fit?.autoHeight.length && typeof document !== 'undefined' && document.fonts?.status === 'loading') {
    void document.fonts.ready.then(() => {
      if (store.doc.slides !== slides) return
      // measured on a copy first, so the undo step exists only when a box
      // moves, and holds the heights from before the fit
      if (!fitAutoHeights(JSON.parse(JSON.stringify(store.doc)), fit)) return
      store.commit(() => { fitAutoHeights(store.doc, fit); restack(store.doc, fit) })
    })
  }
  const done = { ...report, hash: deckHash(store.doc) }
  if (o.base !== undefined) last = { base: o.base, ops: opsKey, hash: done.hash, report: done }
  return done
}
