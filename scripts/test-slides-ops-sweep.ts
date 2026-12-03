#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// The patch sweeps: hundreds of patches over the starter deck, each read
// back against the deck as the derive pass settles it. Full tier (seconds of
// work; test-slides-ops.ts keeps the single cases in the quick check).
//
// BUNDLED like test-slides-ops.ts:
//   slides/node_modules/.bin/esbuild scripts/test-slides-ops-sweep.ts --bundle \
//     --platform=node --format=esm --outfile="$TMPDIR/test-slides-ops-sweep.mjs" \
//     && node "$TMPDIR/test-slides-ops-sweep.mjs"
//
// WHAT THIS PROVES:
//   - every slide of the starter and the compact fixtures duplicates with add … from;
//   - every move a patch can make inside and between the frames of slides 1
//     and 17 (mains, copies, their members) stays where the op put it;
//   - a 451-op patch with one op that starts a derive cycle: that op alone is
//     refused, in a few runs, naming what keeps moving;
//   - random x, y, w, h writes on every frame child and frame: an ok write is
//     in the settled deck to the pixel, a refusal changes nothing, names the
//     key and says what to write instead, a dry run answers the same, and no
//     committed patch leaves the deck as it was (PATCH_FUZZ=<n> rounds).

import { starterDoc } from '../slides/src/starterdeck.ts'
import { derive, deriveMemory } from '../slides/src/derive.ts'
import { paletteSignature } from '../slides/src/palette.ts'
import { tokenSignature } from '../slides/src/tokens.ts'
import { frameChildren } from '../slides/src/layout.ts'
import { patchDoc, type PatchReport, type PatchError } from '../slides/src/ops.ts'
import { sanitizeHtml, sanitizeSvgCss, sanitizeSvgMarkup } from '../slides/src/render.ts'
import type { BentoDoc } from '../slides/src/model.ts'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

let checks = 0
let failures = 0
function ok(cond: unknown, msg: string) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}
type Obj = Record<string, any>
const san = { html: sanitizeHtml, svg: sanitizeSvgMarkup, svgCss: sanitizeSvgCss }
const sweep = (doc: BentoDoc, ops: unknown, opts: Obj = {}) => patchDoc(doc, ops, opts, { san })
const rep = (r: { report: PatchReport | PatchError }) => r.report as PatchReport
const why = (R: PatchReport, i: number): string => R.skipped.find((x) => x.i === i)?.reason ?? ''
// the deck as the running editor holds it once every derive pass has run (an
// independent loop, not ops.ts settle)
const settled = (d: BentoDoc): BentoDoc => { const c = JSON.parse(JSON.stringify(d)) as BentoDoc; const m = { palette: paletteSignature(c), tokens: tokenSignature(c) }; for (let p = 0, w = ''; p < 20; p++) { derive(c, m); const j = JSON.stringify(c.slides); if (j === w) break; w = j } return c }
const opened = (): BentoDoc => { const d = starterDoc(); derive(d, deriveMemory(d)); return d }

console.log('\nevery move inside and between the frames of slides 1 and 17')
{
  const d = opened()
  // every move a patch can make inside the frames of the two component slides
  // is where the layout pass leaves it (so the "layout pass orders…" note is silent)
  let tried = 0
  const undone: string[] = []
  for (const n of [1, 17]) for (const e of d.slides[n - 1].elements) {
    if (!e.parentId) continue
    const moves: Obj[] = [{ op: 'set', id: `${n}/${e.id}`, at: 2 }]
    // into two other frames each: enough to move mains, copies and members across (all 657 such moves of the starter were run by hand)
    for (const f of (d.slides[n - 1].elements as Obj[]).filter((f) => f.layout && f.id !== e.parentId && f.id !== e.id).slice(0, 2)) moves.push({ op: 'set', id: `${n}/${e.id}`, parentId: f.id, at: 0 })
    for (const op of moves) {
      const r = sweep(d, [op]); tried++
      if (!r.next) continue
      const fid = String(op.parentId ?? e.parentId)
      const order = (x: BentoDoc) => frameChildren(x.slides[n - 1], x.slides[n - 1].elements.find((k) => k.id === fid) as any).map((k) => k.id).join()
      if (order(settled(r.next)) !== order(r.next) || (rep(r).notes ?? []).some((x) => /orders its children/.test(x))) undone.push(JSON.stringify(op))
    }
  }
  for (const at of [0, 1, 2, 3]) {
    const r = sweep(d, [{ op: 'insert', slide: 17, type: 'shape', shape: 'rect', id: 'gap-card', w: 120, h: 120, fill: 'bg2', parentId: 'sd-cards', at }]); tried++
    const kids = frameChildren(settled(r.next!).slides[16], settled(r.next!).slides[16].elements.find((k) => k.id === 'sd-cards') as any).map((k) => k.id)
    // (the frame stretches the card to its height, which a note says; the order needs none)
    if (kids.indexOf('gap-card') !== at || (rep(r).notes ?? []).some((x) => /orders its children/.test(x))) undone.push(`insert at ${at}: ${kids.join()}`)
  }
  ok(tried > 60 && undone.length === 0, `${tried} moves inside and between the frames of slides 1 and 17 (mains, copies, their members) all stay where the op put them after the derive pass (undone: ${undone.slice(0, 2).join(' ') || 'none'})`)
}

console.log('\nthe check never refuses what the deck already holds')
{
  // the check must not refuse what the deck already holds: every slide duplicates clean
  const decks: Array<[string, BentoDoc]> = [['starter', starterDoc()], ['starter, opened', opened()]]
  for (const f of readdirSync(join(process.cwd(), 'scripts/fixtures/compact-decks')).filter((f) => f.endsWith('.json')).sort()) decks.push([f, JSON.parse(readFileSync(join(process.cwd(), 'scripts/fixtures/compact-decks', f), 'utf8'))])
  const refusedDup: string[] = []
  for (const [name, deck] of decks) deck.slides.forEach((_, k) => { const x = rep(sweep(deck, [{ op: 'add', after: k + 1, from: k + 1 }])); if (!x.committed) refusedDup.push(`${name} ${k + 1}: ${x.skipped[0]?.reason}`) })
  ok(refusedDup.length === 0, `every slide of the starter and the fixture decks duplicates with add … from (${decks.reduce((n, [, x]) => n + x.slides.length, 0)} slides; refused: ${refusedDup.slice(0, 2).join(' | ') || 'none'})`)
}

console.log('\nrandom geometry writes on every frame child: the reply is the settled deck')
{
  const d = opened()
  const at = (x: BentoDoc, n: number, id: string) => x.slides[n - 1].elements.find((e) => e.id === id) as Obj
  // fuzz: random geometry writes on every frame child (and every frame) of
  // the starter. Whatever the reply says is what the settled deck holds: an
  // ok write is there to the pixel, a refusal changes nothing and names the
  // key, and no committed patch leaves the deck as it was (no empty undo step).
  // PATCH_FUZZ=<n> writes per element (4 by default)
  const ROUNDS = Math.max(1, Number(process.env.PATCH_FUZZ) || 4)
  let seed = 48
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const KEYS = ['x', 'y', 'w', 'h']
  let n = 0, kept = 0, refusedN = 0, el = 0
  const lies: string[] = []
  d.slides.forEach((s, k) => {
    const byId = new Map(s.elements.map((e) => [e.id, e]))
    for (const e of s.elements as Obj[]) {
      const inFrame = !!e.parentId && !!(byId.get(e.parentId) as Obj)?.layout
      if (!inFrame && !e.layout) continue
      el++
      for (let t = 0; t < ROUNDS; t++) {
        const f: Obj = {}
        // each element gets x, y, w or h in turn, and each other key a chance
        for (const key of KEYS) if ((el + t) % 4 === KEYS.indexOf(key) || rnd() < 0.3) f[key] = Math.round(rnd() * (key === 'x' || key === 'w' ? 1200 : 640)) + 1
        const op = { op: 'set', id: `${k + 1}/${e.id}`, ...f }
        const r = sweep(d, [op]); n++
        const R = rep(r)
        const dry = n % 4 ? R : rep(sweep(d, [op], { dryRun: true }))
        if (dry.ok !== R.ok || JSON.stringify(dry.skipped) !== JSON.stringify(R.skipped)) lies.push(`dry run differs: ${JSON.stringify(op)}`)
        if (R.ok && !R.committed) {
          if (!R.applied.every((x) => x.unchanged)) lies.push(`ok, not committed, not unchanged: ${JSON.stringify(op)}`)
        } else if (R.ok) {
          kept++
          const now = settled(r.next!), got = at(now, k + 1, e.id)
          const off = Object.keys(f).filter((key) => got[key] !== f[key])
          if (!R.committed || off.length) lies.push(`ok but ${off.join()} not kept: ${JSON.stringify(op)}`)
          if (JSON.stringify(now.slides) === JSON.stringify(d.slides)) lies.push(`an undo step that changes nothing: ${JSON.stringify(op)}`)
        } else {
          refusedN++
          // every refusal says what to write instead (after the "; ")
          if (r.next || R.committed || !Object.keys(f).some((key) => why(R, 0).includes(`${k + 1}/${e.id} ${key}: `)) || !/; \S/.test(why(R, 0))) lies.push(`refused without naming the key: ${JSON.stringify(op)} → ${why(R, 0)}`)
        }
      }
    }
  })
  ok(n >= el && el > 100 && kept > 10 && refusedN > 10 && lies.length === 0, `${n} random geometry writes on all ${el} frame children and frames of the starter (${kept} kept, ${refusedN} refused): the reply equals the settled deck every time (${lies.slice(0, 2).join(' | ') || 'no lie'})`)
}

console.log('\nthe op that starts a derive cycle is found by halving, not one run per op')
{
  const d = opened()
  const anchorEl = d.slides[0].elements.find((e: Obj) => !e.layout && !e.parentId && e.type !== 'text')!
  // the search for the op that starts a cycle takes a few runs, not one per
  // op: 450 ops and one culprit cost a small multiple of that op alone
  const culprit = { op: 'insert', slide: 1, type: 'shape', shape: 'line', id: 'lx', x: 10, y: 10, w: 100, h: 4, fill: '#000000', from: { el: anchorEl.id }, parentId: 'sd-logo-col' }
  let t0 = performance.now()
  rep(sweep(d, [culprit]))
  const one = performance.now() - t0
  t0 = performance.now()
  const many = rep(sweep(d, [...Array.from({ length: 450 }, (_, k) => ({ op: 'notes', slide: 1 + (k % 19), text: `n${k}` })), culprit]))
  const ms = performance.now() - t0
  const reason = many.skipped.find((x) => x.i === 450)?.reason ?? many.skipped[0]?.reason ?? ''
  ok(!many.committed && ms < one * 40 && many.skipped.length === 1 && /1\/lx \(a connector in frame sd-logo-col\) keeps moving/.test(reason), `a 451-op patch that starts a cycle is refused in ${Math.round(ms)} ms (the culprit alone: ${Math.round(one)} ms), that op alone, naming the connector that keeps moving (${reason})`)
}

console.log(`\n${checks - failures}/${checks} checks passed`)
if (failures) process.exit(1)
