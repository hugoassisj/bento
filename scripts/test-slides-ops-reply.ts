#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// patch(): the reply says what the deck holds. The second half of
// test-slides-ops.ts, split off so each runs inside the quick check's budget
// (scripts/lib/test-tiers.mjs: a fast step stays under 5 s).
//
// BUNDLED, not run directly — the gate and the renderer import extensionless —
// and run from the repo root (it reads scripts/fixtures/compact-decks):
//
//   slides/node_modules/.bin/esbuild scripts/test-slides-ops-reply.ts --bundle \
//     --platform=node --format=esm --outfile="$TMPDIR/test-slides-ops-reply.mjs" \
//     && node "$TMPDIR/test-slides-ops-reply.mjs"
//
// WHAT THIS PROVES, on the shipped starter deck and the compact fixtures:
//   - every text the outline prints, sent back to edits as it is printed,
//     round-trips unchanged (the starter and every compact fixture);
//   - nothing is cut or coerced in silence (20,000 characters, 40 elements,
//     chart numbers, a value the gate would hold differently); no binding is
//     dropped without a word (a layout, a bound gap, own opacity " /a"); a
//     note is only said when true; ok means taken, ops are listed in applied
//     or skipped by their index, and a reply is bounded;
//   - a write the derive pass undoes (geometry an auto-layout frame owns) is
//     refused with advice that works, or noted on an insert or an add, also
//     when a later op in the patch lays the slide out again;
//   - on the real store with the editor's derive pass (store.ts,
//     patchstore.ts): a patch is one undo step, also when it takes extra
//     passes to settle; that undo puts back every field as it was (the save
//     stamp `modified` is in no step, undodelta.ts) and the redo lands on
//     the reply's deck; a refused patch leaves the document as it was, byte
//     for byte, and makes no step; docId, collab and readonly stay the
//     document's own through the patch and its undo;
//   - text on a box that is not text (model.ts html, validate hidden-text):
//     a set writes none (an undo could not take the field away again), ""
//     clears what one holds and its undo brings it back, and the reply's deck
//     is the one the store keeps; per-element morph is taken on text and
//     code as the gate takes it, and refused where the gate refuses it.

import { starterDoc } from '../slides/src/starterdeck.ts'
import { outlineDoc, deckHash, words, textForm } from '../slides/src/outline.ts'
import { derive, deriveMemory } from '../slides/src/derive.ts'
import { paletteSignature } from '../slides/src/palette.ts'
import { tokenSignature } from '../slides/src/tokens.ts'
import { frameChildren } from '../slides/src/layout.ts'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { patchDoc, remoteUrls, type PatchReport, type PatchError } from '../slides/src/ops.ts'
import { validateDoc } from '../slides/src/validate.ts'
import { sanitizeHtml, sanitizeSvgCss, sanitizeSvgMarkup } from '../slides/src/render.ts'
import { Store } from '../slides/src/store.ts'
import { patchStore } from '../slides/src/patchstore.ts'
import type { BentoDoc } from '../slides/src/model.ts'

let checks = 0
let failures = 0
function ok(cond: unknown, msg: string) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}
type Obj = Record<string, any>
const env = { san: { html: sanitizeHtml, svg: sanitizeSvgMarkup, svgCss: sanitizeSvgCss }, validate: (d: BentoDoc) => validateDoc(d, { measure: false }) }
const run = (doc: BentoDoc, ops: unknown, opts: Obj = {}) => patchDoc(doc, ops, opts, env)
// the sweeps (hundreds of patches) ask what was stored, not what validate() makes of it
const sweep = (doc: BentoDoc, ops: unknown, opts: Obj = {}) => patchDoc(doc, ops, opts, { san: env.san })
// With no DOM the real sanitizeHtml keeps no tag at all (render.ts
// stripAllTags), which is safe but cannot show that formatting survives. The
// formatting cases run with this stand-in for the browser's allowlist (the
// browser rig repeats them with the real one).
const inline = (h: string) => h.replace(/<(?!\/?(?:b|i|s|code|br)>|a href="https?:\/\/[^"]*">|\/a>)[^>]*>/gi, '')
const runFmt = (doc: BentoDoc, ops: unknown, opts: Obj = {}) => patchDoc(doc, ops, opts, { ...env, san: { ...env.san, html: inline } })
const rep = (r: { report: PatchReport | PatchError }) => r.report as PatchReport
// an op is in `applied` (it passed) or in `skipped` (refused, with the reason), by its index
const why = (R: PatchReport, i: number): string => R.skipped.find((x) => x.i === i)?.reason ?? ''
const bytes = (s: string) => Buffer.byteLength(s, 'utf8')
// The deck as the running editor holds it: every commit is followed by the
// derive pass (store.ts), which is where a copy follows its main and a frame
// lays its children out. `settled` is what the document reads after it.
const settled = (d: BentoDoc): BentoDoc => { const c = JSON.parse(JSON.stringify(d)) as BentoDoc; derive(c, { palette: paletteSignature(c), tokens: tokenSignature(c) }); return c }
const opened = (): BentoDoc => { const d = starterDoc(); derive(d, deriveMemory(d)); return d }

console.log('\noutline → edits round-trips every text')
{
  // the outline prints each text as the markdown edits takes (or html when
  // markdown cannot say it): sending it back must change nothing
  const root = process.cwd() // bundled: run from the repo root
  const decks: Array<[string, BentoDoc]> = [['starter', starterDoc()]]
  const fx = join(root, 'scripts/fixtures/compact-decks')
  for (const f of readdirSync(fx).filter((f) => f.endsWith('.json')).sort()) decks.push([f, JSON.parse(readFileSync(join(fx, f), 'utf8'))])
  for (const [name, d] of decks) {
    const ops: Obj[] = []
    let html = 0
    d.slides.forEach((s, i) => s.elements.forEach((e: Obj) => {
      if (e.type === 'text' && e.html) { const f = textForm(e.html); if ('html' in f) html++; ops.push({ op: 'edits', id: `${i + 1}/${e.id}`, ...('md' in f ? { text: f.md } : { html: f.html }) }) }
      if (e.type === 'table') e.rows.forEach((r: Obj, ri: number) => r.cells.forEach((c: Obj, ci: number) => { const f = textForm(c.html); ops.push({ op: 'cells', id: `${i + 1}/${e.id}`, row: ri + 1, col: ci + 1, ...('md' in f ? { text: f.md } : { html: f.html }) }) }))
    }))
    const R = rep(run(d, ops))
    const changed = R.applied.filter((x) => !x.unchanged)
    ok(R.ok && !R.committed && R.applied.length === ops.length && changed.length === 0, `${name}: ${ops.length} texts and cells sent back as the outline prints them are all unchanged (${html} printed as html; changed: ${[...changed.map((x) => x.op), ...R.skipped.map((x) => `${x.op} ${x.reason}`)].slice(0, 3).join('; ') || 'none'})`)
  }
  const d = starterDoc()
  const one = rep(run(d, [{ op: 'edits', id: '1/sd-title', text: 'The file\nis the\nsoftware.' }]))
  ok(one.applied[0]?.unchanged && !one.committed, 'the starter title with its line breaks, as printed, is unchanged')
  const re = runFmt(d, [{ op: 'edits', id: '1/sd-title', text: 'The deck\nis the\nsoftware.' }])
  ok((re.next!.slides[0].elements.find((e) => e.id === 'sd-title') as Obj).html === 'The deck<br>is the<br>software.', 'changing one word keeps the line breaks')
  const b = d.slides[1].elements.find((e: Obj) => e.type === 'text' && /<b>/.test(e.html)) as Obj
  const f = textForm(b.html) as { md: string }
  const more = runFmt(d, [{ op: 'edits', id: `2/${b.id}`, text: f.md + '\n**One more** — a fifth line' }])
  const after = (more.next!.slides[1].elements.find((e) => e.id === b.id) as Obj).html
  ok(after.startsWith(b.html) && (after.match(/<b>/g) ?? []).length === (b.html.match(/<b>/g) ?? []).length + 1, 'adding a line keeps every bold lead-in and line break before it')
  // markup markdown cannot say: printed as html, taken back as html
  const lst = starterDoc()
  lst.slides[1].elements.push({ ...(lst.slides[1].elements.find((e) => e.type === 'text') as Obj), id: 'list', html: '<ul><li>one</li><li>two</li></ul>' } as any)
  ok(/2\/list html "<ul><li>one<\/li><li>two<\/li><\/ul>"/.test(outlineDoc(lst)), 'a list is printed as html "…"')
  ok(rep(run(lst, [{ op: 'edits', id: '2/list', html: '<ul><li>one</li><li>two</li></ul>' }])).applied[0]?.unchanged, 'and taken back unchanged with {id, html}')
  const flat = rep(run(lst, [{ op: 'edits', id: '2/list', text: 'one two three' }]))
  ok(flat.committed && (flat.notes ?? []).some((x) => /2\/list: its old formatting had no markdown form/.test(x)), 'replacing it with markdown says the formatting went')
  const long = starterDoc()
  ;(long.slides[1].elements.find((e) => e.type === 'text' && !e.role) as Obj).html = 'word '.repeat(100).trim()
  const cut = outlineDoc(long).split('\n').find((l) => l.includes('word word'))!
  const cutText = JSON.parse(cut.slice(cut.indexOf('"'), cut.lastIndexOf('"') + 1))
  const cr = rep(run(long, [{ op: 'edits', id: cut.trim().split(' ')[0], text: cutText }]))
  ok(!cr.committed && /cut short in the outline; read outline\(\{ slide: 2 \}\)/.test(cr.skipped[0]?.reason ?? ''), 'a text the outline cut short, sent back, is refused (it would lose the rest)')
}

console.log('\npatch: nothing is cut or coerced in silence')
{
  const d = starterDoc()
  const long = 'x'.repeat(25000)
  const title = (x: BentoDoc) => (x.slides[0].elements.find((e) => e.id === 'sd-title') as Obj)
  // what was stored, not what validate() makes of it
  const one = (op: Obj) => { const r = sweep(d, [op]); return { r, R: rep(r), why: rep(r).skipped[0]?.reason ?? '' } }
  const cases: Array<[string, Obj]> = [
    ['edits text', { op: 'edits', id: '1/sd-title', text: long }],
    ['edits on code', { op: 'edits', id: `${d.slides.findIndex((s) => s.elements.some((e) => e.type === 'code')) + 1}/${d.slides.flatMap((s) => s.elements).find((e) => e.type === 'code')!.id}`, text: long }],
    ['notes', { op: 'notes', slide: 1, text: long }],
    ['slide notes', { op: 'slide', slide: 1, notes: long }],
    ['set md', { op: 'set', id: '1/sd-title', md: long }],
    ['insert md', { op: 'insert', slide: 1, type: 'text', md: long, x: 0, y: 0, w: 100 }],
    ['insert … use texts', { op: 'insert', slide: 2, use: 'Key hint', texts: { 'sd-hint-key': long } }],
    ['add title', { op: 'add', after: 1, layout: 'title', title: long }],
    ['add notes', { op: 'add', after: 1, layout: 'title', title: 'T', notes: long }],
    ['add … from title', { op: 'add', after: 1, from: 2, title: long }],
    ['add elements md', { op: 'add', after: 1, layout: 'blank', elements: [{ type: 'text', md: long, x: 0, y: 0, w: 100 }] }],
    // html and code content are the same words in another form: the same limit
    ['set html', { op: 'set', id: '1/sd-title', html: long }],
    ['set content', { op: 'set', id: `${d.slides.findIndex((s) => s.elements.some((e) => e.type === 'code')) + 1}/${d.slides.flatMap((s) => s.elements).find((e) => e.type === 'code')!.id}`, content: long }],
    ['edits html', { op: 'edits', id: '1/sd-title', html: long }],
    ['cells html', { op: 'cells', id: '11/sd-table', row: 1, col: 1, html: long }],
    ['insert html', { op: 'insert', slide: 1, type: 'text', html: long, x: 0, y: 0, w: 100 }],
    ['insert content', { op: 'insert', slide: 1, type: 'code', content: long, x: 0, y: 0, w: 100, h: 100 }],
    ['add elements html', { op: 'add', after: 1, layout: 'blank', elements: [{ type: 'text', html: long, x: 0, y: 0, w: 100 }] }],
  ]
  const bad = cases.filter(([, op]) => { const c = one(op); return c.R.committed || c.r.next !== null || !/25000 characters/.test(c.why) || !/20000/.test(c.why) }).map(([n]) => n)
  ok(bad.length === 0, `a text, code or note over 20,000 characters is refused whole, with both numbers, in all ${cases.length} places it can be written (not refused: ${bad.join(', ') || 'none'})`)
  const edge = run(d, [{ op: 'edits', id: '1/sd-title', text: 'y'.repeat(20000) }, { op: 'notes', slide: 1, text: 'z'.repeat(20000) }])
  ok(rep(edge).committed && title(edge.next!).html.length === 20000 && edge.next!.slides[0].notes!.length === 20000, 'exactly 20,000 characters are kept, every one')
  const many = one({ op: 'add', after: 1, id: 'big', layout: 'blank', elements: Array.from({ length: 45 }, (_, k) => ({ type: 'text', md: `t${k}`, x: 0, y: k, w: 50 })) })
  ok(!many.R.committed && /45 elements/.test(many.why) && /40 at most/.test(many.why), `an add with 45 elements is refused, not cut to 40 (${many.why})`)
  const forty = run(d, [{ op: 'add', after: 1, id: 'big', layout: 'blank', elements: Array.from({ length: 40 }, (_, k) => ({ type: 'text', md: `t${k}`, x: 0, y: k, w: 50, h: 10 })) }])
  ok(rep(forty).committed && forty.next!.slides[1].elements.length === 40, 'forty are all stored')
  const ch = one({ op: 'chart', id: '8/sd-main-chart', series: [{ name: 'Views', data: ['a', null, '7', 1, 2] }] })
  ok(!ch.R.committed && /numbers/.test(ch.why) && /item 1 is "a"/.test(ch.why), `chart data that are not numbers are refused, not stored as zeros (${ch.why})`)
  const chLong = one({ op: 'chart', id: '8/sd-main-chart', series: [{ name: 'Views', data: Array.from({ length: 501 }, (_, k) => k) }] })
  ok(!chLong.R.committed && /501/.test(chLong.why) && /500 at most/.test(chLong.why), `a series of 501 values is refused, not cut to 500 (${chLong.why})`)
  const cat = one({ op: 'chart', id: '8/sd-main-chart', categories: ['Mon', null, { a: 1 }] })
  ok(!cat.R.committed && /categories/.test(cat.why) && /item 2/.test(cat.why), `categories that are not words or numbers are refused (${cat.why})`)
  const pieDeck = starterDoc()
  const pie = pieDeck.slides.flatMap((s, i) => s.elements.map((e) => ({ e: e as Obj, i }))).find(({ e }) => e.type === 'chart' && e.option?.series?.[0]?.type === 'pie')!
  const slices = pie.e.option.series[0].data.length
  const short = rep(run(pieDeck, [{ op: 'chart', id: `${pie.i + 1}/${pie.e.id}`, series: [{ data: [1] }] }]))
  ok(!short.committed && new RegExp(`${slices} slices`).test(short.skipped[0]?.reason ?? ''), `a pie given fewer numbers than it has slices is refused (${short.skipped[0]?.reason})`)
  const co = one({ op: 'set', id: '1/sd-title', x: '12' })
  ok(!co.R.committed && /1\/sd-title x: the format keeps 12, not "12"/.test(co.why), `a value the gate would coerce is refused, saying what it would keep (${co.why})`)
  ok(rep(run(d, [{ op: 'set', id: '1/sd-title', x: 12 }])).committed, 'the same value written as the format holds it applies')
  const proto = rep(run(d, [{ op: 'set', id: '1/sd-title', toString: 1 }, { op: 'set', id: '1/sd-title', fx: { valueOf: 2 } }]))
  ok(!proto.ok && proto.skipped.length === 2 && proto.skipped.every((x) => /not a key a patch writes/.test(x.reason)), `a key that would reach the prototype is refused, at the top and inside an object (${proto.skipped.map((x) => x.reason).join(' | ')})`)
  const nest = one({ op: 'set', id: '1/sd-title', fx: { step: '2' } })
  ok(!nest.R.committed && /1\/sd-title fx\.step: the format keeps 2, not "2"/.test(nest.why), `inside an object too, by its path (${nest.why})`)
  const inAdd = one({ op: 'add', after: 1, id: 'nn', layout: 'blank', elements: [{ type: 'text', id: 'q', md: 'a', x: '12', y: 0, w: 100, opacity: 7, bogus: 1 }] })
  ok(!inAdd.R.committed && /nn\/q x: the format keeps 12, not "12"/.test(inAdd.why) && /opacity/.test(inAdd.why) && /bogus/.test(inAdd.why), `and in the elements of an add: a coerced x, an opacity out of range and an unknown key are each named (${inAdd.why})`)
  // (every slide of the starter and the fixtures duplicating clean is in test-slides-ops-sweep.ts, full tier)
  const crlf = runFmt(d, [{ op: 'edits', id: '1/sd-title', text: 'one\r\ntwo' }])
  ok(title(crlf.next!).html === 'one<br>two', `a CRLF line end is one line break, with no stray newline (${JSON.stringify(title(crlf.next!).html)})`)
}

console.log('\npatch: no binding is dropped without a word')
{
  const d = opened()
  const s3 = (x: BentoDoc) => x.slides[2]
  // --- slide {layout}: "Apply layout" restyles the slide to the layout
  const ly = rep(run(d, [{ op: 'slide', slide: 3, layout: 'title' }]))
  const why = ly.skipped[0]?.reason ?? ''
  ok(!ly.committed && /background=accent1/.test(why) && /3\/sd-title fontFamily=\$font\.display/.test(why) && /"detach": true/.test(why), `a layout that would unbind the slide's background and its title's font is refused, naming both and the way through (${why.slice(0, 150)}…)`)
  const lyd = run(d, [{ op: 'slide', slide: 3, layout: 'title', detach: true }])
  const note = (rep(lyd).notes ?? []).find((x) => /^slide 3: layout "title"/.test(x)) ?? ''
  ok(rep(lyd).committed && s3(lyd.next!).background === '#FFFFFF' && /background=accent1/.test(note) && /3\/sd-title fontFamily=\$font\.display/.test(note), `with "detach": true it applies, and a note lists the bindings it dropped (${note.slice(0, 110)}…)`)
  ok((rep(lyd).applied[0]?.ids ?? []).includes('3/lt-title') && /3\/sd-title is now 3\/lt-title/.test(note), 'the note and the reply say where the title went (its new address)')
  const again = run(lyd.next!, [{ op: 'slide', slide: 3, layout: 'title' }])
  ok(rep(again).skipped.length === 0, 'a layout that drops no binding (the slide is already on it) needs no detach')
  // --- a frame whose gap is bound: the rest of its layout is free
  const cards = (x: BentoDoc) => x.slides[16].elements.find((e) => e.id === 'sd-cards') as Obj
  const pad = run(d, [{ op: 'set', id: '17/sd-cards', layout: { pad: [8, 8, 8, 8] } }])
  ok(rep(pad).committed && JSON.stringify(cards(pad.next!).layout.pad) === '[8,8,8,8]' && cards(pad.next!).themeRefs['layout.gap'] === '$space.cards' && cards(pad.next!).layout.gap === 40, 'layout.pad changes on a frame whose layout.gap is bound; the gap keeps its token')
  const padD = run(d, [{ op: 'set', id: '17/sd-cards', layout: { pad: [8, 8, 8, 8] }, detach: true }])
  ok(cards(padD.next!).themeRefs?.['layout.gap'] === '$space.cards', '"detach": true on a pad change does not touch the gap\'s token')
  const gap = rep(run(d, [{ op: 'set', id: '17/sd-cards', layout: { gap: 24 } }]))
  ok(!gap.committed && /layout\.gap is bound to \$space\.cards/.test(gap.skipped[0]?.reason ?? '') && /"layout\.gap": "\$space\.cards"/.test(gap.skipped[0]?.reason ?? ''), `a literal over the bound gap is refused, and the advice is a line that works (${gap.skipped[0]?.reason})`)
  const gapD = run(d, [{ op: 'set', id: '17/sd-cards', layout: { gap: 24 }, detach: true }])
  ok(cards(gapD.next!).layout.gap === 24 && !cards(gapD.next!).themeRefs?.['layout.gap'], 'with "detach": true the gap is the literal and only that binding goes')
  // a pad bound item by item (slide 8's tile): every form the refusal offers is one that works
  const tile = (x: BentoDoc) => x.slides[7].elements.find((e) => e.id === 'sd-tile-c') as Obj
  const bp = rep(run(d, [{ op: 'set', id: '8/sd-tile-c', layout: { pad: [8, 8, 8, 8] } }])).skipped[0]?.reason ?? ''
  const rebind = run(d, [{ op: 'set', id: '8/sd-tile-c', 'layout.pad.0': '$space.gap' }])
  const padLit = run(d, [{ op: 'set', id: '8/sd-tile-c', layout: { pad: [8, 8, 8, 8] }, detach: true }])
  ok(/"layout\.pad\.0": "\$space\.pad" is its binding now/.test(bp) && /"detach": true/.test(bp) && !/\{"layout\.pad": \{/.test(bp), `a literal over a bound pad is refused, and offers only forms that are taken (${bp})`)
  ok(rep(rebind).committed && tile(settled(rebind.next!)).layout.pad[0] === 16 && tile(rebind.next!).themeRefs['layout.pad.0'] === '$space.gap' && rep(padLit).committed && JSON.stringify(tile(settled(padLit.next!)).layout.pad) === '[8,8,8,8]' && !Object.keys(tile(padLit.next!).themeRefs ?? {}).some((k) => k.startsWith('layout.pad')), 'rebinding one side by its dotted path and writing the literal with "detach": true both apply and hold')
  // --- a nested binding can be written, both ways
  for (const [how, op] of [['an object', { op: 'set', id: '17/sd-cards', layout: { gap: '$space.gap' } }], ['a dotted path', { op: 'set', id: '17/sd-cards', 'layout.gap': '$space.gap' }]] as Array<[string, Obj]>) {
    const r = run(d, [op])
    ok(rep(r).committed && cards(r.next!).layout.gap === 16 && cards(r.next!).themeRefs['layout.gap'] === '$space.gap' && cards(r.next!).layout.dir === 'row', `a token is bound inside layout by ${how} (gap ${cards(r.next!)?.layout.gap}, ${cards(r.next!)?.themeRefs?.['layout.gap']})`)
  }
  const stop = run(d, [{ op: 'set', id: '17/sd-glow', 'fillGradient.stops.0.color': 'accent3 /a' }])
  const glow = stop.next!.slides[16].elements.find((e) => e.id === 'sd-glow') as Obj
  ok(rep(stop).committed && glow.themeRefs['fillGradient.stops.0.color'] === 'accent3 /a' && /^rgba\(.*0\.16\)$/.test(glow.fillGradient.stops[0].color) && glow.themeRefs['fillGradient.stops.1.color'] === 'accent1 /a', `a gradient stop is rebound by its path, keeping its opacity and its neighbour (${glow.fillGradient.stops[0].color})`)
  const badPath = rep(run(d, [{ op: 'set', id: '17/sd-cards', 'layout.gap': 12 }, { op: 'set', id: '17/sd-cards', 'layout.nope': '$space.gap' }, { op: 'set', id: '17/sd-cards', 'layout.gap': '$font.body' }]))
  ok(badPath.skipped.length === 3 && /binds/.test(badPath.skipped[0].reason) && /layout\.nope: nothing there to bind/.test(badPath.skipped[1].reason) && /fontFamily token/.test(badPath.skipped[2].reason), `a dotted path takes a name, at a place that exists, of the right kind (${badPath.skipped.map((x) => x.reason).join(' | ')})`)
  const newFrame = run(d, [{ op: 'insert', slide: 2, type: 'shape', shape: 'rect', id: 'fr', x: 0, y: 0, w: 200, h: 100, fill: 'bg2', layout: { dir: 'row', gap: '$space.gap', pad: [0, 0, 0, 0] } }])
  const fr = newFrame.next?.slides[1].elements.find((e) => e.id === 'fr') as Obj
  ok(rep(newFrame).committed && fr?.layout.gap === 16 && fr?.themeRefs['layout.gap'] === '$space.gap' && fr?.themeRefs.fill === 'bg2', 'a new frame is inserted with its gap bound')
  // --- own alpha (" /a"): the outline prints it, and it round-trips
  const refs: Array<{ addr: string; k: string; ref: string }> = []
  d.slides.forEach((s, i) => s.elements.forEach((e: Obj) => Object.entries(e.themeRefs ?? {}).forEach(([k, v]) => { if (/ \/a$/.test(String(v))) refs.push({ addr: `${i + 1}/${e.id}`, k, ref: String(v) }) })))
  const top = refs.filter((r) => !r.k.includes('.'))
  const o = outlineDoc(d)
  const shown = top.filter((r) => ['color', 'fill', 'stroke'].includes(r.k) && o.split('\n').some((l) => l.trimStart().startsWith(r.addr + ' ')))
  const missing = shown.filter((r) => { const l = o.split('\n').find((x) => x.trimStart().startsWith(r.addr + ' '))!; return l.includes(`${r.k}=`) && !l.includes(`${r.k}=${r.ref}`) })
  ok(refs.length > 50 && missing.length === 0, `the outline prints a binding that keeps its own opacity with its " /a" (${refs.length} such bindings in the starter, ${shown.length} on listed lines; wrong: ${missing.slice(0, 3).map((r) => r.addr).join(', ') || 'none'})`)
  const full = outlineDoc(d, { slide: 17 })
  ok(/"color":"rgba\(185, 195, 212, 0\.6\)"[^\n]*"themeRefs":\{"color":"tx2 \+4% \/a"/.test(full), 'the slide view prints it too, with the literal that holds the opacity')
  const back = rep(run(d, refs.map((r) => ({ op: 'set', id: r.addr, [r.k]: r.ref }))))
  ok(!back.committed && back.skipped.length === 0 && back.applied.length === refs.length && back.applied.every((x) => x.unchanged), `all ${refs.length} written back as printed, top-level and nested, are unchanged`)
  const cap = d.slides[16].elements.find((e) => e.name === 'Caption') as Obj // its id is minted per starterDoc()
  const reb = run(d, [{ op: 'set', id: `17/${cap.id}`, color: 'accent1 /a' }])
  const capA = reb.next!.slides[16].elements.find((e) => e.id === cap.id) as Obj
  ok(rep(reb).committed && capA.themeRefs.color === 'accent1 /a' && /0\.6\)$/.test(capA.color) && !(rep(reb).notes ?? []).length, `rebinding with " /a" takes the new slot and keeps the 60% opacity (${capA.color})`)
  const plain = run(d, [{ op: 'set', id: `17/${cap.id}`, color: 'tx2 +4%' }])
  const capP = plain.next!.slides[16].elements.find((e) => e.id === cap.id) as Obj
  ok(rep(plain).committed && capP.themeRefs.color === 'tx2 +4%' && /^#[0-9a-f]{6}$/i.test(capP.color) && (rep(plain).notes ?? []).some((x) => x.startsWith(`17/${cap.id} color: `) && /opacity/.test(x) && /tx2 \+4% \/a/.test(x)), `the same slot without " /a" makes it opaque and the reply says the opacity went, and how to keep it (${(rep(plain).notes ?? [])[0]})`)
  // a main's copies follow it: the note names them as well
  const mainC = run(d, [{ op: 'set', id: '1/sd-hint-label', color: 'tx2' }])
  const copiesC = settled(mainC.next!).slides[0].elements.filter((e: Obj) => e.component?.id === 'sd-cmp-keyhint' && e.component.key === 'k3' && !e.component.main) as Obj[]
  const mnote = (rep(mainC).notes ?? [])[0] ?? ''
  ok(copiesC.length === 2 && copiesC.every((e) => e.color === '#B6C1D2') && copiesC.every((e) => mnote.includes(`1/${e.id}`)) && /^1\/sd-hint-label color: .*as are its copies/.test(mnote), `a main's colour written without " /a" flattens its copies too, and the note names them (${mnote})`)
  const fresh = rep(run(d, [{ op: 'insert', slide: 2, type: 'text', md: 'x', x: 0, y: 0, w: 10, color: 'tx2 /a' }, { op: 'set', id: '2/sd-title', fontSize: '$size.kicker /a' }]))
  ok(fresh.skipped.length === 1 && /\/a/.test(fresh.skipped[0].reason) && fresh.skipped[0].i === 1, `" /a" on a size is refused; on a new element with no opacity of its own it is the plain slot (${fresh.skipped[0]?.reason})`)
}

console.log('\npatch: a note is only said when it is true')
{
  const d = starterDoc()
  // what the browser's sanitizer does to clean markup: it re-serialises it
  // (an NBSP as &nbsp;, a self-closed svg tag as a pair). That is not a removal.
  const dom = { ...env.san, html: (h: string) => inline(h).replace(/ /g, '&nbsp;'), svg: (m: string) => m.replace(/<(\w+)([^>]*)\/>/g, '<$1$2></$1>').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '') }
  const runDom = (ops: unknown) => rep(patchDoc(d, ops, {}, { ...env, san: dom }))
  const quiet: Array<[string, Obj]> = [
    ['bullets', { op: 'edits', id: '1/sd-title', text: '- one\n  - sub\n- two' }],
    ['an NBSP', { op: 'edits', id: '1/sd-title', text: 'a b' }],
    ['two spaces', { op: 'edits', id: '1/sd-title', text: 'a  b' }],
    ['spaces at the edges', { op: 'edits', id: '1/sd-title', text: ' edge ' }],
    ['a tab', { op: 'edits', id: '1/sd-title', text: 'a\tb' }],
    ['bold and a link', { op: 'edits', id: '1/sd-title', text: '**bold** and [a link](https://example.com/x)' }],
    ['html as stored', { op: 'set', id: '1/sd-title', html: 'one<BR>two <B>three</B>' }],
    ['a clean svg', { op: 'insert', slide: 2, type: 'svg', x: 0, y: 0, w: 10, h: 10, markup: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><rect width="5" height="5"/></svg>' }],
  ]
  const noisy = quiet.map(([n, op]) => [n, runDom([op])] as const).filter(([, R]) => !R.committed || (R.notes ?? []).length || (R.loads ?? []).some((u) => /w3\.org/.test(u))).map(([n, R]) => `${n}: ${JSON.stringify(R.notes ?? R.loads ?? R.skipped)}`)
  ok(noisy.length === 0, `no "markup was removed" note and no w3.org load for ${quiet.length} clean writes: bullets, spaces, a tab, bold, html as stored, an svg with its xmlns (noted: ${noisy.join(' | ') || 'none'})`)
  const loud = runDom([
    { op: 'set', id: '1/sd-title', html: 'hi <img src=x onerror="x()"> <b onclick="y()">bold</b>' },
    { op: 'insert', slide: 2, type: 'svg', id: 'art', x: 0, y: 0, w: 10, h: 10, markup: '<svg viewBox="0 0 10 10"><script>x()</script><rect width="5" height="5" onclick="y()"/><image href="https://tracker.example/p.gif"/></svg>' },
  ])
  ok((loud.notes ?? []).some((x) => /1\/sd-title html: markup the format does not keep was removed/.test(x)) && (loud.notes ?? []).some((x) => /2\/art markup: /.test(x)), `markup that really was removed is still said (${JSON.stringify(loud.notes)})`)
  ok(JSON.stringify(loud.loads) === '["tracker.example/p.gif"]', `loads names the picture the svg fetches, and nothing else (${JSON.stringify(loud.loads)})`)
  const ns = [...remoteUrls({ markup: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink=\'http://www.w3.org/1999/xlink\'><a xlink:href="https://real.example/a"><image href="https://pic.example/b.png"/></a></svg>' })]
  ok(ns.join() === 'real.example/a,pic.example/b.png', `a namespace is not a host the deck loads from; a link and a picture beside it are (${ns.join(', ')})`)
}

console.log('\npatch: what ok means, and how long a reply can be')
{
  const d = opened()
  const good = { op: 'notes', slide: 1, text: 'hello' }, bad = { op: 'edits', id: '1/nope', text: 'x' }
  const refused = rep(run(d, [good, bad]))
  ok(refused.ok === false && refused.err === 'refused' && !refused.committed && refused.applied.length === 0 && refused.skipped[0].i === 1, 'ok is false when an op was refused and nothing changed (err "refused", applied empty)')
  const none = rep(run(d, [bad, bad], { partial: true }))
  ok(none.ok === false && !none.committed && !/partial/.test(none.detail ?? ''), 'with partial, ok is false when no op passed')
  const part = rep(run(d, [good, bad], { partial: true }))
  ok(part.ok === true && part.committed && part.applied.length === 1 && part.skipped.length === 1, 'with partial, ok is true when one did: applied and skipped split the ops between them')
  const dry = rep(run(d, [good], { dryRun: true }))
  ok(dry.ok === true && dry.dryRun === true && !dry.committed && dry.applied.length === 1, 'a dry run that would apply is ok, marked dryRun, committed false')
  const same = rep(run(d, [{ op: 'notes', slide: 1, text: d.slides[0].notes }]))
  ok(same.ok === true && !same.committed && same.applied[0].unchanged === true, 'an op that is already true is ok and unchanged: nothing to commit, nothing refused')
  const quiet = rep(run(d, [{ op: 'slide', slide: 3, layout: 'title', detach: true }, bad]))
  ok(!quiet.ok && quiet.notes === undefined && quiet.loads === undefined, 'a refused patch carries no notes: nothing it describes happened')
  // --- bounded
  const t0 = Date.now()
  const flood = run(d, Array.from({ length: 100000 }, () => bad)).report as PatchError
  const fb = bytes(JSON.stringify(flood))
  ok(flood.ok === false && flood.err === 'bad-patch' && /500 ops at most and this one has 100000/.test(flood.detail) && fb < 400, `100,000 ops are refused in one line (${fb} B, ${Date.now() - t0} ms): ${flood.detail.slice(0, 60)}…`)
  const five = rep(sweep(d, Array.from({ length: 500 }, (_, k) => ({ op: 'set', id: `1/nope-${k}`, x: 1 }))))
  const vb = bytes(JSON.stringify(five))
  ok(!five.ok && five.skipped.length === 40 && five.moreSkipped === 460 && vb < 16000, `500 refused ops: the first 40 listed, 460 counted (${vb} B)`)
  const fat = rep(run(d, [{ op: 'set', id: '1/' + 'x'.repeat(1000000), y: 1 }, { op: 'set', id: '1/sd-title', ...Object.fromEntries(Array.from({ length: 3000 }, (_, k) => [`junk${k}`, k])) }]))
  const ob = bytes(JSON.stringify(fat))
  ok(!fat.ok && fat.skipped.length === 2 && ob < 2500 && fat.skipped.every((x) => x.reason.length <= 601 && x.op.length <= 121), `an op naming a megabyte, and one with 3,000 unknown fields, are each answered in a few lines (${ob} B)`)
  const every = rep(run(d, d.slides.map((_, k) => ({ op: 'notes', slide: k + 1, text: 'n'.repeat(900) + k })), { outline: true }))
  ok(every.committed && (every.outline ?? '').length <= 34000 + 80 && (every.outline ?? '').split('\n').filter((l) => l.startsWith('## ')).length === 19, `{ outline: true } after touching every slide is the deck view of them all (${(every.outline ?? '').length} chars), capped at the outline's own limit`)
  // (the sweep of every move inside the frames of slides 1 and 17 is in test-slides-ops-sweep.ts, full tier)
  const moved = rep(run(d, [{ op: 'set', id: '17/sd-card-0', at: 2 }]))
  ok(moved.committed && moved.notes === undefined, 'an order the layout pass keeps needs no note')
}

console.log('\na write the deck does not keep is refused, with what to write instead')
{
  const d = opened()
  const at = (x: BentoDoc, n: number, id: string) => x.slides[n - 1].elements.find((e) => e.id === id) as Obj
  // the four the review found: each replied ok, and the derive pass undid it
  const repros: Array<[string, Obj, RegExp, Obj]> = [
    ['3/sd-stat-2', { w: 414 }, /3\/sd-stat-2 w: frame sd-stats lays it out at 352, not 414; it fills: "sizing": \{"w": "fixed"\} keeps a size/, { sizing: { w: 'fixed' }, w: 414 }],
    ['1/sd-hint', { y: 480 }, /1\/sd-hint y: frame sd-hints lays it out at 630, not 480; the frame's align places it, "parentId": null frees it/, { parentId: null, y: 480 }],
    ['9/sd-btn-label', { y: 10 }, /9\/sd-btn-label y: frame sd-tile-b lays it out at 592, not 10; .*"parentId": null frees it/, { parentId: null, y: 10 }],
    ['17/sd-card-1', { x: 10 }, /17\/sd-card-1 x: frame sd-cards lays it out at \d+, not 10; "at" picks its slot/, { at: 0 }],
  ]
  for (const [id, f, advice, fix] of repros) {
    const r = sweep(d, [{ op: 'set', id, ...f }])
    const R = rep(r)
    ok(!R.ok && !R.committed && r.next === null && R.applied.length === 0 && advice.test(why(R, 0)), `set ${id} ${JSON.stringify(f)} is refused, nothing changes, and the reason says what lays it out and what to write (${why(R, 0)})`)
    const g = sweep(d, [{ op: 'set', id, ...fix }])
    const [n, eid] = id.split('/')
    const after = g.next ? settled(g.next) : d
    const k = Object.keys(f)[0]
    const held = 'at' in fix ? frameChildren(after.slides[+n - 1], at(after, +n, 'sd-cards') as any)[0].id === eid : at(after, +n, eid)[k] === f[k]
    ok(rep(g).committed && held, `the advice works: set ${id} ${JSON.stringify(fix)} applies and the settled deck holds it`)
  }
  // another op in the patch that lays the slide out again (an insert into
  // another frame there) does not make the write look kept: the read-back
  // compares what the op wrote
  for (const [id, f, frame, other] of [['1/sd-hint', { y: 480 }, 'sd-hints', '1/sd-tile-d'], ['3/sd-stat-2', { w: 414 }, 'sd-stats', '3/sd-chips']] as const) {
    const n = +id.split('/')[0]
    const R = rep(sweep(d, [{ op: 'set', id, ...f }, { op: 'insert', slide: n, type: 'shape', shape: 'rect', w: 30, h: 30, fill: '#00ff00', parentId: other }]))
    ok(!R.ok && !R.committed && why(R, 0).startsWith(`${id} ${Object.keys(f)[0]}: frame ${frame} lays it out at`), `set ${id} ${JSON.stringify(f)} beside an insert into ${other} is refused as it is alone (${why(R, 0) || 'taken'})`)
  }
  // a frame that hugs keeps its own size only once it stops hugging
  const hug = rep(sweep(d, [{ op: 'set', id: '1/sd-hints', w: 900 }]))
  ok(!hug.ok && /1\/sd-hints w: it hugs its children at \d+, not 900; "layout": \{"hug": false\} keeps a size/.test(why(hug, 0)), `a hugging frame's width is refused with the way out (${why(hug, 0)})`)
  const unhug = sweep(d, [{ op: 'set', id: '1/sd-hints', layout: { hug: false }, w: 900 }])
  ok(rep(unhug).committed && at(settled(unhug.next!), 1, 'sd-hints').w === 900, 'and with "layout": {"hug": false} the width is kept')
  // the derive pass undoing one key of an op refuses that op; partial applies the rest
  const mixed = sweep(d, [{ op: 'set', id: '3/sd-stat-2', w: 414 }, { op: 'edits', id: '1/sd-title', text: 'Kept' }], { partial: true })
  ok(rep(mixed).ok && rep(mixed).applied.map((x) => x.i).join() === '1' && why(rep(mixed), 0).includes('frame sd-stats') && at(settled(mixed.next!), 3, 'sd-stat-2').w === 352 && /Kept/.test(at(settled(mixed.next!), 1, 'sd-title').html), 'with partial, the undone write is skipped by name and the other op applies')
  // an insert into a frame: the element is there, and the reply says where the layout put it
  const ins = sweep(d, [{ op: 'insert', slide: 17, type: 'shape', shape: 'rect', id: 'in-frame', x: 5, y: 5, w: 120, h: 120, parentId: 'sd-cards' }])
  const placedAt = at(settled(ins.next!), 17, 'in-frame')
  ok(rep(ins).committed && (rep(ins).notes ?? []).some((x) => x.startsWith(`17/in-frame x: frame sd-cards lays it out at ${placedAt.x}, not 5`)) && (rep(ins).notes ?? []).some((x) => x.startsWith(`17/in-frame y: frame sd-cards lays it out at ${placedAt.y}, not 5`)), `an insert into a frame given x and y applies, and notes say where the frame put it (${(rep(ins).notes ?? []).join(' | ')})`)
  ok((rep(ins).notes ?? []).some((x) => x === `17/in-frame h: frame sd-cards lays it out at ${placedAt.h}, not 120`), 'and that the frame stretched it to its height')

  // the same read-back on a value another derived thing owns: a connector's box follows the shapes it joins
  const cd = opened()
  const box = (id: string, x: number) => ({ id, type: 'shape', shape: 'rect', x, y: 300, w: 100, h: 100, rotation: 0, opacity: 1, fill: '#888888', stroke: 'transparent', strokeWidth: 0, radius: 0 })
  cd.slides[1].elements.push(box('ca', 100) as any, box('cb', 600) as any, { ...box('cl', 0), shape: 'line', h: 4, from: { el: 'ca' }, to: { el: 'cb' } } as any)
  const cs = settled(cd)
  const lineX = rep(sweep(cs, [{ op: 'set', id: '2/cl', x: 0 }]))
  const freed = sweep(cs, [{ op: 'set', id: '2/cl', from: null, to: null, x: 0 }])
  ok(!lineX.ok && /2\/cl x: it connects ca and cb, at 200, not 0; move those, or "from": null, "to": null frees it/.test(why(lineX, 0)) && rep(freed).committed && at(settled(freed.next!), 2, 'cl').x === 0, `a connector's x is refused, naming what it joins; with its ends let go it is kept (${why(lineX, 0)})`)
  const rot = rep(sweep(cs, [{ op: 'set', id: '2/cl', rotation: 45 }]))
  ok(!rot.ok && /2\/cl rotation: it connects ca and cb, at [^;]+; move those, or "from": null, "to": null frees it/.test(why(rot, 0)), `a connector's rotation, which its ends decide, is refused with the same way out (${why(rot, 0)})`)

  // (the random geometry sweep over every frame child is in test-slides-ops-sweep.ts, full tier)
}

console.log('\non the live deck: one undo step, and the reply is the deck the store holds')
{
  // the real store, with a derive pass on every change as the editor runs it
  // (editor.ts syncDerived), and the patch as window.bento.patch applies it
  // (no text inserted here: fitting a new text's height measures it in a
  // page, which the browser rig does)
  // (the starter's first four slides: each patch on the store settles and
  // validates the whole deck, and these rows need no more)
  const four = () => { const d = starterDoc(); d.slides = d.slides.slice(0, 4); return d }
  const live = (d: BentoDoc = four()) => { derive(d, deriveMemory(d)); const s = new Store(d); const mem = deriveMemory(s.doc); s.on('doc', () => { derive(s.doc, mem) }); return s }
  // the document as an undo step puts it back: `modified` is the save stamp,
  // which no step carries (undodelta.ts)
  const held = (s: Store) => JSON.stringify({ ...s.doc, modified: undefined })
  const steps = (s: Store) => (s as unknown as { undoStack: unknown[] }).undoStack.length
  const el = (s: Store, n: number, id: string) => s.doc.slides[n - 1].elements.find((e) => e.id === id) as Obj

  const s = live(), j0 = held(s), n0 = steps(s)
  const r = patchStore(s, [{ op: 'edits', id: '1/sd-title', text: 'Live' }, { op: 'insert', slide: 2, type: 'shape', shape: 'rect', id: 'nt', x: 100, y: 100, w: 300, h: 40, fill: '#00aa00' }, { op: 'notes', slide: 4, text: 'Say it.' }, { op: 'set', id: '1/sd-glow', fill: '#123456' }]) as PatchReport
  const j1 = held(s)
  ok(r.ok && r.committed && steps(s) === n0 + 1 && r.hash === deckHash(s.doc), `a patch of four ops is one undo step, and the reply's hash is the deck the store holds (${steps(s) - n0} step)`)
  s.undo()
  ok(held(s) === j0, 'one undo puts back every field the patch changed')
  s.redo()
  ok(held(s) === j1 && deckHash(s.doc) === r.hash, 'and the redo lands on the deck the reply described')

  // an undo puts a removed slide (or a removed field) back with its keys in
  // another order (undodelta.ts): the deck is the same, and so is its hash,
  // so a base read before the patch still holds after the undo
  const rm = live(), h0 = deckHash(rm.doc), b0 = held(rm)
  const gone = patchStore(rm, [{ op: 'remove', slide: 3 }, { op: 'slide', slide: 2, notes: null }]) as PatchReport
  rm.undo()
  ok(gone.committed && deckHash(rm.doc) === h0 && (patchStore(rm, [{ op: 'notes', slide: 1, text: 'after' }], { base: h0 }) as PatchReport).committed, `a removed slide and a removed field, undone: the deck hashes as before, and a patch on the hash read before it is taken (the JSON ${held(rm) === b0 ? 'is' : 'is not'} byte for byte the same)`)

  // a connector in a hugging frame settles over many passes: the passes the
  // store runs after the commit fold into the patch's own step
  const anchor = s.doc.slides[0].elements.find((e) => !e.layout && !e.parentId && e.type !== 'text')!
  const t = live(), k0 = held(t), m0 = steps(t)
  const slow = patchStore(t, [{ op: 'insert', slide: 1, type: 'shape', shape: 'line', id: 'lx', x: 10, y: 10, w: 100, h: 4, fill: '#000000', from: { el: anchor.id }, parentId: 'sd-hints' }]) as PatchReport
  const k1 = held(t)
  t.touch()
  ok(slow.committed && steps(t) === m0 + 1 && held(t) === k1 && slow.hash === deckHash(t.doc), `a patch the store settles over extra passes is still one step, and another pass then moves nothing (${steps(t) - m0} step)`)
  t.undo()
  ok(held(t) === k0, 'its undo puts the deck back as it was before the patch, passes and all')

  // refused: the document as it was, byte for byte, and no step (the #143
  // shape: a frame child's y beside an insert that lays the slide out again)
  const u = live(), raw = JSON.stringify(u.doc), p0 = steps(u)
  const no = patchStore(u, [{ op: 'set', id: '1/sd-hint', y: 480 }, { op: 'insert', slide: 1, type: 'shape', shape: 'rect', w: 40, h: 40, fill: '#00ff00', parentId: '1/sd-tile-d' }]) as PatchReport
  ok(!no.ok && !no.committed && JSON.stringify(u.doc) === raw && steps(u) === p0 && why(no, 0).startsWith('1/sd-hint y: frame sd-hints lays it out at'), `a refused patch leaves the document byte for byte as it was and makes no step (${why(no, 0)})`)

  // identity and capability through the patch and its undo
  const v = live(), was = { docId: v.doc.docId, collab: JSON.stringify(v.doc.collab ?? null), readonly: v.doc.readonly }
  const w0 = held(v)
  const id = patchStore(v, [{ op: 'set', id: '1/sd-title', docId: 'evil', collab: { key: 'evil' }, readonly: true }, { op: 'edits', id: '1/sd-title', text: 'Mine' }, { op: 'slide', slide: 1, docId: 'evil' }], { partial: true }) as PatchReport
  const same = () => v.doc.docId === was.docId && JSON.stringify(v.doc.collab ?? null) === was.collab && v.doc.readonly === was.readonly
  const inSlides = JSON.stringify(v.doc.slides).match(/"(docId|collab|readonly)":/g)
  ok(id.committed && id.applied.map((x) => x.i).join() === '1' && same() && !inSlides && el(v, 1, 'sd-title').html === 'Mine', `with partial, only the edit is taken: docId, collab and readonly stay the document's own and none reaches a slide (${inSlides?.join(' ') ?? 'none'})`)
  v.undo()
  ok(same() && held(v) === w0, 'and its undo leaves them as they were')
}

console.log('\ntext on a box that is not text, and per-element morph')
{
  // the starter's slides 1 (a shape) and 5 (a code element), as slides 1 and 2
  const two = () => { const d = starterDoc(); d.slides = [d.slides[0], d.slides[4]]; return d }
  const live = (f?: (d: BentoDoc) => void) => { const d = two(); f?.(d); derive(d, deriveMemory(d)); const s = new Store(d); const mem = deriveMemory(s.doc); s.on('doc', () => { derive(s.doc, mem) }); return s }
  const held = (s: Store) => JSON.stringify({ ...s.doc, modified: undefined })
  const glow = (s: Store) => (s.doc.slides[0].elements.find((e) => e.id === 'sd-glow') as Obj).html
  const d = two()
  // a shape, and a code element, never draw html: a set writes none there
  for (const [id, what] of [['1/sd-glow', 'shape'], ['2/sd-code', 'code']] as const) {
    const R = rep(run(d, [{ op: 'set', id, html: 'Hidden words' }]))
    ok(!R.ok && !R.committed && why(R, 0).startsWith(`html: a ${what} element never draws it (validate: hidden-text); ${what === 'code' ? 'its words are content' : 'put the words in a text element'}, or send "html": "" to clear what this one holds`), `html on a ${what} is refused with where the words go (${why(R, 0)})`)
  }
  const none = rep(run(d, [{ op: 'set', id: '1/sd-glow', html: '' }]))
  ok(none.ok && !none.committed && none.applied[0]?.unchanged, '"html": "" on a shape that holds none changes nothing, and says so')
  // a shape that carries hidden text (an older type, a file written by hand)
  const hid = (x: BentoDoc) => { (x.slides[0].elements.find((e) => e.id === 'sd-glow') as Obj).html = 'Left behind' }
  for (const clear of ['', null]) {
    const s = live(hid), h0 = held(s)
    const R = patchStore(s, [{ op: 'set', id: '1/sd-glow', html: clear }]) as PatchReport
    const after = glow(s), hash = deckHash(s.doc)
    // the same patch on the bare document, as a node caller runs it (no store)
    const bare = rep(run(JSON.parse(h0), [{ op: 'set', id: '1/sd-glow', html: clear }]))
    s.undo()
    ok(R.committed && after === '' && R.hash === hash && bare.hash === hash && !R.findings.length && glow(s) === 'Left behind' && held(s) === h0, `"html": ${JSON.stringify(clear)} clears the hidden text to "" (the store keeps the field), the reply's hash is that deck's, run on the store or on the bare document, and the undo brings the text back`)
  }
  const ins = sweep(d, [{ op: 'insert', slide: 1, type: 'shape', shape: 'rect', id: 'hx', x: 0, y: 0, w: 10, h: 10, fill: '#000000', html: '<img src=x onerror="window.__pwn=1">Words' }])
  const hx = ins.next?.slides[0].elements.find((e) => e.id === 'hx') as Obj | undefined
  ok(rep(ins).committed && !/onerror|<img/.test(hx?.html ?? '') && (rep(ins).notes ?? []).some((n) => n.startsWith('1/hx html: markup the format does not keep was removed')), `text an insert puts on a new shape is cleaned like a text's (${JSON.stringify(hx?.html)})`)
  const insV = rep(run(d, [{ op: 'insert', slide: 1, type: 'shape', shape: 'rect', id: 'hx', x: 0, y: 0, w: 10, h: 10, fill: '#000000', html: 'Words' }]))
  ok(insV.committed && insV.findings.some((f) => f.code === 'hidden-text' && f.element === 'hx'), 'and the reply names it as hidden text (validate: hidden-text)')
  ok(rep(run(d, [{ op: 'set', id: '1/sd-kicker', type: 'code' }])).skipped[0]?.reason === 'type cannot be changed by a patch', 'a type change is refused by name (a box keeps its type; the store would carry its text)')

  // per-element morph: an object, on text and code, as the gate takes it
  const mt = run(d, [{ op: 'set', id: '1/sd-kicker', morph: { duration: 2, animatePath: true } }, { op: 'set', id: '2/sd-code', morph: { infinite: true } }])
  ok(rep(mt).committed && JSON.stringify((mt.next!.slides[0].elements.find((e) => e.id === 'sd-kicker') as Obj).morph) === '{"duration":2,"animatePath":true}' && JSON.stringify((mt.next!.slides[1].elements.find((e) => e.id === 'sd-code') as Obj).morph) === '{"infinite":true}', 'morph on a text and on a code element is taken as written')
  const refusedMorph: [unknown, string][] = [
    [{ op: 'set', id: '1/sd-glow', morph: { duration: 2 } }, '1/sd-glow morph: unknown key for a shape element'],
    [{ op: 'set', id: '2/sd-code', morph: { duration: 99 } }, '2/sd-code morph/duration: invalid value'],
    [{ op: 'set', id: '2/sd-code', morph: { duration: 2, loop: true } }, '2/sd-code morph/loop: unknown key'],
    [{ op: 'set', id: '1/sd-kicker', morph: 'slow' }, '1/sd-kicker morph: invalid value'],
  ]
  for (const [op, said] of refusedMorph) { const R = rep(run(d, [op])); ok(!R.ok && why(R, 0) === said, `morph the gate would drop is refused by name (${why(R, 0)})`) }
  // the theme (brand, morph path and exit colours) is not the patch's
  const th = rep(run(d, [{ op: 'slide', slide: 1, theme: { brand: { name: 'X' }, morphPathColor: '#ff0000' } }]))
  ok(!th.ok && /^theme is not a slide field a patch sets/.test(why(th, 0)), `the theme's brand and morph colours are not written by a patch (${why(th, 0)})`)
}

console.log(`\n${checks - failures}/${checks} checks passed`)
if (failures) process.exit(1)
