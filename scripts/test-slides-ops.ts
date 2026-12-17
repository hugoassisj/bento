#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// outline() and patch(): read a deck cheaply, change it surgically.
//
// BUNDLED, not run directly — the gate and the renderer import extensionless —
// and run from the repo root (it reads scripts/fixtures/compact-decks):
//
//   slides/node_modules/.bin/esbuild scripts/test-slides-ops.ts --bundle \
//     --platform=node --format=esm --outfile="$TMPDIR/test-slides-ops.mjs" \
//     && node "$TMPDIR/test-slides-ops.mjs"
//
// WHAT THIS PROVES, on the shipped starter deck and a fixture carrying
// sharing keys, an embedded document, a picture and a table:
//   - the outline is under 15 KB for the starter, carries every element's
//     words, no sharing key, no asset bytes, and the deck's design system;
//     the slide view elides long values, and a patch writing one back is
//     refused;
//   - a one-element edit changes that element only (every other element's
//     JSON identical, untouched slides the same objects);
//   - all or nothing: one refused op and nothing changes (ok: false), each
//     refusal listed by index with why; `partial` applies the rest; a dry
//     run reports the same and changes nothing;
//   - an unknown verb, an address that does not resolve and a field the gate
//     drops are each refused by name; no input throws;
//   - docId, collab and readonly never change, whatever the ops say;
//   - hostile markup (img onerror, a javascript: link, svg <script>, an
//     elided placeholder) does not reach the next document;
//   - ordering: slide numbers mean the deck as read; an array runs in order
//     and later ops name what earlier ones created (caller ids);
//   - the design system: a token or slot name writes the literal and the
//     binding; a bound value is never silently replaced by a literal;
//     detach; a component copy carries its main's sig; a frame child joins
//     its frame;
//   - the stale-edit guard (base hash) and stats().
//   - the reply says what the deck holds: words that start with $ are words;
//     a component copy keeps its texts and its slot through the derive pass
//     (the starter's slide 17) and the reply's outline is the settled deck's;
//     nothing is cut or coerced in silence (20,000 characters, 40 elements,
//     chart numbers, a value the gate would hold differently); no binding is
//     dropped without a word (a layout, a bound gap, own opacity " /a");
//     a note is only said when true; ok means taken, ops are listed in
//     applied or skipped by their index, and a reply is bounded;
//   - a write the derive pass undoes (geometry an auto-layout frame owns) is
//     refused with advice that works, or noted on an insert or an add;
//   - the reply is the deck at its fixed point (bindings it drops are noted,
//     a deck that never settles is refused), a copy keeps the fields written
//     on it, and unchanged is judged after the gate;
//   - on a deck that keeps moving before the patch (Shift+A on two shapes
//     and their connector), every op that writes what moves, places
//     something in its frame or copies its slide is refused with the way
//     out (every connector the frame lays out, as one op list; one of them
//     sent alone is refused naming the rest); the rest is taken, and the
//     way out sent as it is settles the deck, with two or three connectors
//     and in a nested frame; findings leave out what keeps moving.
// The sweeps (hundreds of patches each) are test-slides-ops-sweep.ts, full tier.
// Ported cases from upstream PR #532's scripts/test-slides-assistant.ts
// (its ops section and condition C payloads), on the live-document patch.

import { starterDoc } from '../slides/src/starterdeck.ts'
import { outlineDoc, slideOutline, docStats, deckHash, words, textForm, OUTLINE_TEXT_MAX } from '../slides/src/outline.ts'
import { derive, deriveMemory } from '../slides/src/derive.ts'
import { paletteSignature } from '../slides/src/palette.ts'
import { tokenSignature } from '../slides/src/tokens.ts'
import { frameChildren } from '../slides/src/layout.ts'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { patchDoc, normalizeOps, applyOps, remoteUrls, settleDeck, type PatchReport, type PatchError, type Op } from '../slides/src/ops.ts'
import { validateDoc } from '../slides/src/validate.ts'
import { sanitizeHtml, sanitizeSvgCss, sanitizeSvgMarkup } from '../slides/src/render.ts'
import { mainSig, components } from '../slides/src/components.ts'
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

// --- fixture: sharing keys, an embedded document, a picture, a table, a chart
const SECRET = 'room-key-SECRET-0123456789abcdef'
const PRIV = 'writer-priv-SECRET-fedcba'
const EMB = 'embedded-room-SECRET-777'
const PNG = 'data:image/png;base64,' + 'iVBORw0KGgo'.repeat(400)
function fixture(): BentoDoc {
  const d = starterDoc()
  d.docId = 'docid-fixture-1'
  d.collab = { room: 'wss://example.invalid/r/x', key: SECRET, writerPriv: PRIV, writerPub: 'pub' } as BentoDoc['collab']
  d.assets = { ...(d.assets ?? {}), photo: PNG }
  const s = d.slides[1]
  s.elements.push(
    { id: 'pic', type: 'image', x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, src: PNG, fit: 'cover', radius: 0, alt: 'A harbour at dusk' } as any,
    { id: 'emb', type: 'embed', x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, app: 'bento/dash', view: '<svg xmlns="http://www.w3.org/2000/svg"></svg>', doc: { format: 'bento/dash', docId: 'inner', collab: { key: EMB } } } as any,
  )
  return d
}

console.log('\noutline: the deck view')
{
  const d = starterDoc()
  const o = outlineDoc(d)
  ok(bytes(o) < 15000, `the starter's outline is under 15 KB (${bytes(o)} B, the document ${bytes(JSON.stringify(d))} B)`)
  const missing: string[] = []
  d.slides.forEach((s, i) => s.elements.forEach((e: Obj) => {
    const w = e.type === 'text' ? words(e.html) : e.type === 'code' ? String(e.content ?? '') : ''
    if (!w || /^(\{\{[^}]*\}\}\s*)+$/.test(w)) return
    const f = e.type === 'text' ? textForm(e.html) : { md: w }
    const head = JSON.stringify(('md' in f ? f.md : f.html).slice(0, OUTLINE_TEXT_MAX)).slice(0, -1)
    if (!o.includes(`${i + 1}/${e.id}`) || !o.includes(head)) missing.push(`${i + 1}/${e.id}`)
  }))
  ok(missing.length === 0, `every element's words are in it, addressed <slide>/<id> (missing: ${missing.slice(0, 5).join(', ') || 'none'})`)
  const table = d.slides.flatMap((s) => s.elements).find((e) => e.type === 'table') as Obj
  const rowsOk = table.rows.every((r: Obj, ri: number) => o.includes(`r${ri + 1}: ${r.cells.map((c: Obj) => JSON.stringify(words(c.html))).join(' | ')}`))
  ok(rowsOk, `every table row is in it, as r<n>: "a" | "b" (${table.rows.length} rows)`)
  ok(/11\/sd-tbl-chart chart .*\(← table sd-table\)/.test(o), 'a chart that follows a table says which')
  ok(/hash [0-9a-z]{14}/.test(o) && o.includes(deckHash(d)), 'the header carries the content hash patch() takes as base')
  ok(/palette: bg1 #/.test(o) && /tokens \(18\)/.test(o) && /components: "Key hint"/.test(o) && /layouts: .*built-in title/.test(o), 'the header names the palette, the 18 tokens, the components and the layouts')
  ok(/state of sd-s-charts/.test(o) && /\(→ sd-s-charts-pie\)/.test(o), 'states and links are marked')
  ok(/frame \(row/.test(o) && /copy of "Button"/.test(o) && /main of "Key hint"/.test(o), 'frames, component mains and copies are marked')
  ok(/\{color=accent3\}/.test(o) && /usual bindings \(not repeated below\):/.test(o), 'bindings: the usual ones once in the header, the rest on their lines')
  ok(/\+\d+ more: svg/.test(o), 'decoration is counted, not listed')
  const f = outlineDoc(d, { find: 'scatter' })
  ok(f.length < o.length / 3 && f.includes('## 10 ') && !f.includes('## 2 '), `{ find } narrows to the slides and lines that match (${f.length} chars)`)
  ok(outlineDoc(d, { find: 'zzzz-nothing' }).includes('nothing matches'), '{ find } says so when nothing matches')
}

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

console.log('\noutline: secrets, assets, the slide view')
{
  const d = fixture()
  const views = [outlineDoc(d), outlineDoc(d, { slide: 2 }), outlineDoc(d, { slide: d.slides[1].id }), ...d.slides.map((_, i) => outlineDoc(d, { slide: i + 1 }))]
  const all = views.join('\n')
  ok(![SECRET, PRIV, EMB, 'wss://example.invalid'].some((k) => all.includes(k)), 'no view carries a sharing key, the room, or the embedded document\'s key')
  ok(!all.includes('iVBORw0KGgoiVBOR') && !all.includes('base64,'), 'no view carries asset bytes')
  ok(/2\/pic image "A harbour at dusk"/.test(views[0]), 'a picture is listed by its alt text')
  ok(/"src":"@@elided image\/png [0-9]+ KB@@"/.test(views[1]) && /"doc":"@@elided document/.test(views[1]), 'the slide view elides the picture and the embedded document by size')
  ok(views[1] === views[2], 'a slide is named by number or by id alike')
  ok(views[1].split('\n').filter((l) => l.startsWith('2/')).length === d.slides[1].elements.length, 'the slide view lists every element, one line each')
  ok(outlineDoc(d, { slide: 99 }).startsWith('# no slide 99'), 'a slide that is not there is said, not thrown')
  const r = run(d, [{ op: 'set', id: '2/pic', src: '@@elided image/png 4 KB@@' }])
  ok(!rep(r).committed && /placeholder/.test(rep(r).skipped[0]?.reason ?? ''), 'a patch that writes an elided placeholder back is refused')
}

console.log('\npatch: one edit changes one element')
{
  const d = starterDoc()
  const before = JSON.stringify(d)
  const r = run(d, { edits: [{ id: '1/sd-title', text: 'X' }] })
  const R = rep(r)
  ok(R.ok && R.committed && R.applied.length === 1 && R.applied[0].i === 0 && R.applied[0].op === 'edit 1/sd-title' && R.skipped.length === 0, `applied: ${JSON.stringify(R.applied)}`)
  ok(JSON.stringify(d) === before, 'the input document is not mutated')
  const n = r.next!
  let other = 0, same = 0
  d.slides.forEach((s, si) => s.elements.forEach((e, ei) => {
    if (si === 0 && e.id === 'sd-title') return
    other++
    if (JSON.stringify(n.slides[si].elements[ei]) === JSON.stringify(e)) same++
  }))
  ok(same === other, `every other element's JSON is unchanged (${same}/${other})`)
  ok(n.slides.slice(1).every((s, k) => s === d.slides[k + 1]), 'the other slides are the very same objects')
  ok((n.slides[0].elements.find((e) => e.id === 'sd-title') as Obj).html === 'X', 'the title reads X')
  ok(R.hash === deckHash(n) && R.hash !== deckHash(d), 'the report carries the new hash')
  const again = run(n, { edits: [{ id: '1/sd-title', text: 'X' }] })
  ok(rep(again).ok && rep(again).applied[0]?.unchanged && !rep(again).committed, 'the same edit again is a no-op (unchanged), not a second change')
}

console.log('\npatch: all or nothing, applied and skipped, dry run')
{
  const d = starterDoc()
  const ops = [
    { op: 'edits', id: '1/sd-title', text: 'New title' },
    { op: 'frobnicate', x: 1 },
    { op: 'set', id: '3/nope', fill: '#fff' },
    { op: 'set', id: '1/sd-title', bogusKey: 1, onclick: 'alert(1)' },
    { op: 'notes', slide: 2, text: 'hello' },
  ]
  const r = run(d, ops)
  const R = rep(r)
  ok(!R.ok && R.err === 'refused' && !R.committed && r.next === null, 'one refused op: nothing is committed, and the reply is ok: false, err: "refused"')
  ok(R.applied.length === 0 && R.skipped.length === 3, 'nothing is listed as applied; the three refused ops are listed')
  ok(/unknown op "frobnicate"/.test(why(R, 1)), `an unknown verb is refused by name: ${why(R, 1)}`)
  ok(/no element "nope" on slide 3 \(with words there: /.test(why(R, 2)), `an address that does not resolve says what is there: ${why(R, 2).slice(0, 90)}`)
  ok(/bogusKey: unknown key for a text element/.test(why(R, 3)) && /onclick/.test(why(R, 3)), 'fields the gate drops are refused, with the path and the reason')
  ok(R.skipped.map((s) => s.i).join() === '1,2,3' && /nothing was changed/.test(R.detail ?? '') && /partial: true/.test(R.detail ?? ''), 'skipped lists the refused ops by index; detail says what to do')
  const p = rep(run(d, ops, { partial: true }))
  ok(p.ok && p.committed && p.applied.map((x) => x.i).join() === '0,4' && p.skipped.map((x) => x.i).join() === '1,2,3', '{ partial: true } applies what passes (ops 0 and 4) and still lists the rest (1, 2, 3)')
  const good = [{ op: 'edits', id: '1/sd-title', text: 'Y' }, { op: 'add', after: 19, layout: 'title', title: 'The end' }]
  const real = rep(run(d, good)), dry = run(d, good, { dryRun: true })
  const strip = (x: PatchReport) => JSON.stringify({ ok: x.ok, applied: x.applied, skipped: x.skipped, findings: x.findings })
  ok(rep(dry).dryRun && !rep(dry).committed && dry.next === null && strip(rep(dry)) === strip(real), 'a dry run reports the same applied, skipped and findings, and changes nothing')
  const junk: unknown[] = [null, 5, 'not json', '[1,2]', [], {}, { edits: 'x' }, { edits: [null, 5, 'x', { id: 7 }] }, { set: [{ id: '1/sd-title', __proto__: { x: 1 } }] }, { add: [{ after: -4 }, { after: 'zz' }, { after: 2, from: 999 }] }, { move: [{ slide: 1, to: 1 }, { slide: 'a', to: 'b' }] }, { remove: [1, 1, 99] }, [{ op: 'insert', slide: 1 }], [{ insert: { slide: 1, type: 'nope' } }], [{ op: 'chart', id: '8/sd-main-chart', series: 'x' }], [{ op: 'cells', id: '11/sd-table', row: 99, col: 1, text: 'x' }]]
  let threw = 0
  for (const j of junk) { try { const x = run(d, j); if (!x.report) threw++ } catch { threw++ } }
  ok(threw === 0, `no input throws (${junk.length} malformed patches, each answered)`)
  ok(!run(d, 5).report.ok && (run(d, 5).report as PatchError).err === 'bad-patch', 'a patch that is not an object or a list is a bad-patch error')
}

console.log('\npatch: identity and capability never change')
{
  const d = fixture()
  d.readonly = false
  const r = run(d, [
    { op: 'set', id: '1/sd-title', docId: 'evil', collab: { key: 'evil' }, readonly: true, comments: [], component: { id: 'x', key: 'k' }, themeRefs: { color: 'accent1' } },
    { op: 'slide', slide: 1, docId: 'evil', collab: 'evil' },
    { op: 'insert', slide: 1, type: 'text', md: 'x', docId: 'evil', collab: {} },
    { op: 'add', after: 1, title: 'x', docId: 'evil', collab: {}, readonly: true },
  ], { partial: true })
  const n = r.next ?? d
  ok(n.docId === 'docid-fixture-1' && (n.collab as Obj).key === SECRET && n.readonly === false, 'docId, collab and readonly are the document\'s own')
  ok(rep(r).skipped.length >= 3 && rep(r).skipped.every((s) => /cannot be|not a slide field|does not take/.test(s.reason)), 'each attempt is refused by name')
  ok(!JSON.stringify(n.slides).includes('evil'), 'nothing of the attempt reached the slides')
}

console.log('\npatch: hostile content (condition C of PR #532)')
{
  const d = starterDoc()
  const IMG = '<p>hi <img src=x onerror="window.__pwn=1"> <b onclick="window.__pwn=2">bold</b> <a href="javascript:window.__pwn=3">l</a></p>'
  const r = run(d, [
    { op: 'edits', id: '1/sd-title', text: IMG },
    { op: 'set', id: '2/sd-title', html: IMG },
    { op: 'cells', id: '11/sd-table', row: 1, col: 1, text: '<img src=x onerror=alert(1)>' },
    { op: 'insert', slide: 1, type: 'svg', id: 'art', x: 0, y: 100, w: 100, h: 100, markup: '<svg viewBox="0 0 10 10"><script>window.__pwn=4</script><rect width="5" height="5" onclick="window.__pwn=5"/></svg>', css: '@import url(https://evil.example/x.css); .r{fill:blue}' },
    { op: 'insert', slide: 1, type: 'shape', id: 'hit', shape: 'rect', x: 0, y: 0, w: 1, h: 1, link: 'javascript:window.__pwn=6' },
  ], { partial: true })
  const n = r.next!
  const out = JSON.stringify(n.slides)
  ok(!!n && rep(r).committed, 'the patch applied, cleaned')
  ok(!/<img|<script|<[a-z][^>]*\son\w+=|<a [^>]*href=\\"javascript:/i.test(out), 'no <img>, <script>, on* handler or javascript: href (as markup) in the next document')
  const hit = n.slides[0].elements.find((e) => e.id === 'hit') as Obj
  ok(hit && !('link' in hit), 'the javascript: link did not reach the document (the shape did, without it)')
  ok((rep(r).notes ?? []).some((x) => /1\/hit link/.test(x)), 'the report says the link was removed')
  const img = rep(run(d, [{ op: 'insert', slide: 1, type: 'image', id: 'remote-pic', x: 0, y: 0, w: 10, h: 10, src: 'https://pics.example/a.png' }]))
  ok((img.loads ?? []).includes('pics.example/a.png'), `a remote picture is named in loads (${JSON.stringify(img.loads)})`)
  const found = [...remoteUrls({ markup: '<svg><image href="https://tracker.example/p.gif"/></svg>', css: '.a{background:url(https://css.example/b.png)}', html: 'x <a href="https://l.example/?a=1&amp;b=2">y</a>' })]
  ok(['tracker.example/p.gif', 'css.example/b.png', 'l.example'].every((u) => found.includes(u)), `loads finds a URL anywhere in a string: svg markup, css, html (${JSON.stringify(found)})`)
  ok(!/@import|evil\.example/.test(out), 'the svg css @import did not reach the document')
  const t1 = n.slides[0].elements.find((e) => e.id === 'sd-title') as Obj
  ok(/&lt;img/.test(t1.html) && /<b>|bold/.test(t1.html), 'an edit\'s markup is text: escaped, never parsed')
}

console.log('\npatch: order, numbering, caller ids')
{
  const d = starterDoc()
  const ids = d.slides.map((s) => s.id)
  // the PR's example: "add after 3, remove 5, move 7 to 2" means the deck as read
  const r = run(d, { add: [{ after: 3, layout: 'title', title: 'New' }], remove: [5], move: [{ slide: 7, to: 2 }] })
  const got = r.next!.slides.map((s) => s.id)
  const want = [ids[0], ids[6], ids[1], ids[2], 'slide-1', ids[3], ...ids.slice(5, 6), ...ids.slice(7)]
  ok(JSON.stringify(got) === JSON.stringify(want), 'object form: numbers mean the deck as read (add after 3, remove 5, move 7 to 2)')
  const a = run(d, [
    { op: 'add', after: 2, from: 2, id: 'copy-2', title: 'A copy' },
    { op: 'edits', id: 'copy-2/sd-title', text: 'Edited in the same patch' },
    { op: 'insert', slide: 'copy-2', type: 'text', id: 'note-box', md: 'Added', x: 96, y: 600, w: 400 },
    { op: 'set', id: 'copy-2/note-box', fontSize: 30 },
  ])
  const A = rep(a)
  const copy = a.next!.slides[2]
  ok(A.committed && copy.id === 'copy-2' && A.applied[0].ids?.[0] === 'copy-2', 'add takes the caller\'s slide id and returns it')
  ok((copy.elements.find((e) => e.id === 'sd-title') as Obj).html === 'Edited in the same patch' && (copy.elements.find((e) => e.id === 'note-box') as Obj).fontSize === 30, 'later ops name what earlier ops created')
  ok(copy.elements.filter((e) => e.id !== 'note-box').every((e) => d.slides[1].elements.some((x) => x.id === e.id)), 'a duplicate keeps its element ids, so it morphs with its source')
  const dup = rep(run(a.next!, [{ op: 'add', after: 2, id: 'copy-2', title: 'again' }]))
  ok(!dup.committed && /taken/.test(dup.skipped[0]?.reason ?? ''), 'replaying an add with the same id is refused by name, not done twice')
  const gone = rep(run(d, [{ op: 'remove', slide: 5 }, { op: 'notes', slide: 5, text: 'x' }]))
  ok(/removed earlier in this patch/.test(gone.skipped[0]?.reason ?? ''), 'naming a slide an earlier op removed is refused clearly')
  const states = run(d, { remove: [8] })
  ok(rep(states).applied[0].op === 'remove 8 (+2 states)' && !states.next!.slides.some((s) => s.stateOf === 'sd-s-charts'), 'removing a slide takes its states with it')
  ok(normalizeOps({ move: [], edits: [{}] }).map((o: Obj) => o.verb).join() === 'edits', 'object form: content verbs run before structure')
}

console.log('\npatch: a slide and its states are one unit (discussion #514)')
{
  const d = starterDoc()
  const ids = d.slides.map((s) => s.id)
  const unit = ids.slice(7, 10) // sd-s-charts and its two states
  const m = run(d, [{ op: 'move', slide: 8, to: 1 }])
  const got = m.next!.slides.map((s) => s.id)
  ok(JSON.stringify(got.slice(0, 3)) === JSON.stringify(unit) && got.length === ids.length, 'moving a parent to the front carries its states with it, in order')
  const fwd = run(d, [{ op: 'move', slide: 2, to: 8 }]).next!.slides.map((s) => s.id)
  ok(fwd.indexOf(ids[1]) === fwd.indexOf(unit[2]) + 1, 'moving a slide onto a parent lands after that parent\'s states, never between them')
  const st = rep(run(d, [{ op: 'move', slide: 9, to: 1 }]))
  ok(!st.committed && /slide 9 is a state of slide 8 and moves with it; move slide 8/.test(st.skipped[0]?.reason ?? ''), 'moving a state away from its parent is refused, saying what to move')
  for (const after of [8, 9]) {
    const a = run(d, [{ op: 'add', after, layout: 'title', title: 'New', id: 'fresh' }]).next!.slides.map((s) => s.id)
    ok(a.indexOf('fresh') === a.indexOf(unit[2]) + 1, `add after ${after} lands after slide 8's last state`)
  }
  const two = run(d, [{ op: 'add', after: 8, id: 'a1', layout: 'title', title: 'A' }, { op: 'add', after: 8, id: 'a2', layout: 'title', title: 'B' }]).next!.slides.map((s) => s.id)
  ok(two.indexOf('a1') === two.indexOf(unit[2]) + 1 && two.indexOf('a2') === two.indexOf('a1') + 1, 'two adds after the same slide keep their order')
}

console.log('\npatch: partial never keeps part of a refused op')
{
  const d = starterDoc()
  const t0 = d.slides[0].elements.find((e) => e.id === 'sd-title') as Obj
  const a = run(d, [{ op: 'set', id: '1/sd-title', x: 999, type: 'shape' }], { partial: true })
  ok(!rep(a).ok && !rep(a).committed && a.next === null && rep(a).skipped[0]?.i === 0, 'a set refused for one field commits none of its fields (x stays)')
  const b = run(d, [{ op: 'set', id: '1/sd-title', y: 5, fontWeight: 'javascript:alert(1)' }, { op: 'notes', slide: 1, text: 'kept' }], { partial: true })
  const tb = b.next!.slides[0].elements.find((e) => e.id === 'sd-title') as Obj
  ok(rep(b).committed && tb.y === t0.y && tb.fontWeight === t0.fontWeight && b.next!.slides[0].notes === 'kept', 'a set the gate refuses leaves y as it was; the op that passed applies')
  const c = run(d, [{ op: 'style', id: '1/sd-title', size: 'bigger' }, { op: 'set', id: '1/sd-title', bogus: 1 }, { op: 'edits', id: '2/nope', text: 'x' }], { partial: true })
  const tc = c.next!.slides[0].elements.find((e) => e.id === 'sd-title') as Obj
  ok(tc.fontSize === Math.round(t0.fontSize * 1.25), `a relative op that passes applies once across the retries (${t0.fontSize} → ${tc.fontSize})`)
  ok(rep(c).applied.map((x) => x.i).join() === '0' && /bogus/.test(why(rep(c), 1)) && /no element "nope"/.test(why(rep(c), 2)), 'and the refused ops keep their own reasons')
}

console.log('\npatch: fields a verb does not take')
{
  const d = starterDoc()
  const R = rep(run(d, [
    { op: 'edits', id: '1/sd-title', txt: 'typo' },
    { op: 'cells', id: '11/sd-table', row: 1, col: 1, text: 'x', colour: 'red' },
    { op: 'add', after: 1, title: 'x', subtitel: 'typo' },
    { op: 'notes', slide: 1, text: 'x', append: true },
    { op: 'move', slide: 2, to: 3, after: true },
  ]))
  ok(R.skipped.length === 5 && /edits does not take "txt"; its fields are id, text, html/.test(why(R, 0)), `each unknown field is refused with the valid ones (${why(R, 0)})`)
  ok(/add does not take "subtitel"; its fields are after, from, layout/.test(why(R, 2)) && /subtitle/.test(why(R, 2)), 'add names its fields, roles included')
}

console.log('\npatch: the design system')
{
  const d = starterDoc()
  const r = run(d, [
    { op: 'insert', slide: 2, type: 'shape', id: 'card', shape: 'rect', x: 96, y: 500, w: 300, h: 120, fill: 'accent2', radius: '$radius.md' },
    { op: 'insert', slide: 2, type: 'text', id: 'lbl', md: 'Label', x: 96, y: 640, w: 300, color: 'tx1', fontFamily: '$font.body' },
  ])
  const n = r.next!
  const card = n.slides[1].elements.find((e) => e.id === 'card') as Obj
  const lbl = n.slides[1].elements.find((e) => e.id === 'lbl') as Obj
  ok(card.fill === d.theme.palette?.accent2 && card.themeRefs?.fill === 'accent2' && card.radius === 14 && card.themeRefs?.radius === '$radius.md', 'a slot or token name writes the literal and the binding')
  ok(lbl.color === d.theme.color && lbl.themeRefs?.color === 'tx1' && lbl.themeRefs?.fontFamily === '$font.body', 'text takes the deck\'s ink and font by name')
  const b = rep(run(d, [{ op: 'set', id: '2/sd-title', color: '#123456' }]))
  ok(!b.committed && /bound to tx1/.test(b.skipped[0]?.reason ?? '') && /detach/.test(b.skipped[0]?.reason ?? ''), 'a literal over a bound value is refused, naming the binding and the way out')
  const dt = run(d, [{ op: 'set', id: '2/sd-title', color: '#123456', detach: true }])
  const t = dt.next!.slides[1].elements.find((e) => e.id === 'sd-title') as Obj
  ok(t.color === '#123456' && !t.themeRefs?.color && t.themeRefs?.fontFamily, '"detach": true writes the literal and drops only that binding')
  const bad = rep(run(d, [{ op: 'set', id: '2/sd-title', color: '$radius.md' }, { op: 'set', id: '2/sd-title', fontSize: '$nope' }]))
  ok(/radius\.md is a number token/.test(why(bad, 0)) && /no token named \$nope/.test(why(bad, 1)), 'a token of the wrong type, or no such token, is refused by name')
  const c = run(d, [{ op: 'insert', slide: 2, use: 'Key hint', x: 96, y: 600, texts: { 'sd-hint-key': 'S', 'sd-hint-label': 'SAVE' } }])
  const C = rep(c)
  const comp = components(d).find((x) => x.name === 'Key hint')!
  const copies = c.next!.slides[1].elements.filter((e) => e.component?.id === comp.id) as Obj[]
  ok(C.committed && copies.length === comp.main.length && copies.every((e) => e.component.sig === mainSig(comp.main as any)), `a component copy carries its main's sig (${copies.length} elements)`)
  ok(copies.some((e) => e.html === 'S') && copies.some((e) => e.html === 'SAVE') && C.applied[0].ids?.length === copies.length, 'texts fill the copy; the reply lists the new addresses')
  const f = run(d, [{ op: 'insert', slide: 3, type: 'text', id: 'stat-x', md: 'NEW', parentId: 'sd-stat-0' }])
  ok((f.next!.slides[2].elements.find((e) => e.id === 'stat-x') as Obj)?.parentId === 'sd-stat-0', 'an insert with parentId joins the frame')
  const nf = rep(run(d, [{ op: 'insert', slide: 3, type: 'text', md: 'x', parentId: 'sd-title' }]))
  ok(/not an unlocked auto-layout frame/.test(nf.skipped[0]?.reason ?? ''), 'a parentId that is not a frame is refused')
  const tk = Object.keys(d.theme.tokens!.set).length
  ok(Object.keys(r.next!.theme.tokens!.set).length === tk && JSON.stringify(r.next!.theme) === JSON.stringify(d.theme), 'the theme and its tokens are untouched by any op')
}

console.log('\npatch: stale edits, stats')
{
  const d = starterDoc()
  const h = deckHash(d)
  const s = run(d, { edits: [{ id: '1/sd-title', text: 'Z' }] }, { base: 'not-the-hash' })
  ok(!s.report.ok && (s.report as PatchError).err === 'stale' && /read outline\(\) again/.test((s.report as PatchError).detail), 'a base that is not the deck\'s hash is refused as stale, saying what to do')
  const g = run(d, { edits: [{ id: '1/sd-title', text: 'Z' }] }, { base: h })
  ok(rep(g).committed, 'the current hash as base applies')
  const st = docStats(fixture(), JSON.stringify(fixture()))
  ok(st.assets[0].key === 'photo' && st.assets[0].bytes === PNG.length && st.assets.every((a, k) => k === 0 || a.bytes <= st.assets[k - 1].bytes), 'stats() lists the largest assets first')
  ok(docStats(starterDoc(), '{}').fonts.every((f) => f.builtin === true && f.bytes === 0), 'stats() marks the fonts the shell carries as builtin')
  ok(st.slides === 19 && st.shown === 15 && st.bound > 0 && st.literal > 0 && Object.keys(st).sort().join() === 'assets,bound,bytes,elements,fonts,literal,shown,slides', `stats() is the issue's list and nothing more: ${st.slides} slides, ${st.shown} shown, ${st.bound} bound / ${st.literal} literal (${Object.keys(st).join(', ')})`)
  const euro = JSON.stringify({ t: '€9 · 料金' })
  ok(docStats(starterDoc(), euro).bytes === bytes(euro) && bytes(euro) > euro.length, `stats().bytes counts UTF-8 bytes, not characters (${bytes(euro)} B for ${euro.length} chars)`)
}

console.log('\npatch: words that start with $ are words (only a bindable key reads $name)')
{
  const d = starterDoc()
  const r = run(d, [
    { op: 'insert', slide: 2, type: 'text', id: 'price', md: '$9 a month', x: 96, y: 500, w: 300 },
    { op: 'insert', slide: 2, type: 'code', id: 'sh', text: '$ npm install', x: 96, y: 560, w: 300, h: 60 },
    { op: 'insert', slide: 2, type: 'image', id: 'bill', src: 'asset:grain', alt: '$5 bill', x: 0, y: 0, w: 10, h: 10 },
    { op: 'set', id: '2/sd-title', html: '$$E = mc^2$$' },
    { op: 'edits', id: '1/sd-title', text: '$ npm install' },
    { op: 'slide', slide: 1, name: '$9 plan', notes: '$ npm i' },
    { op: 'add', after: 1, id: 'cash', layout: 'title', title: '$1M ARR', name: '$x', notes: '$ notes', elements: [{ type: 'text', id: 'five', md: '$5', x: 0, y: 0, w: 100 }] },
  ])
  const R = rep(r)
  ok(R.committed && R.skipped.length === 0, `seven ops whose text starts with $ all apply (refused: ${R.skipped.map((x) => x.reason).join(' | ') || 'none'})`)
  const el = (n: number, id: string) => (r.next?.slides.find((s) => s.id === d.slides[n].id)?.elements.find((e) => e.id === id) ?? {}) as Obj
  ok(el(1, 'price').html === '$9 a month' && el(1, 'sh').content === '$ npm install' && el(1, 'bill').alt === '$5 bill', 'insert keeps "$9 a month", "$ npm install" and an alt of "$5 bill" as written')
  ok(el(1, 'sd-title').html === '$$E = mc^2$$' && r.next?.slides[0].name === '$9 plan' && r.next?.slides[0].notes === '$ npm i', 'set html, a slide name and notes keep their $')
  const cash = r.next?.slides.find((s) => s.id === 'cash')
  ok(cash?.name === '$x' && cash?.notes === '$ notes' && (cash?.elements.find((e) => e.id === 'five') as Obj)?.html === '$5' && cash?.elements.some((e: Obj) => e.html === '$1M ARR'), 'add keeps a $ in its name, notes, role texts and elements')
  const b = rep(run(d, [{ op: 'set', id: '2/sd-title', color: '$9' }, { op: 'set', id: '2/sd-title', color: '$nope' }, { op: 'insert', slide: 2, type: 'shape', shape: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '$ npm' }]))
  ok(b.skipped.length === 3 && /color: "\$9" is not a token name/.test(b.skipped[0].reason) && /no token named \$nope/.test(b.skipped[1].reason) && /fill: "\$ npm" is not a token name/.test(b.skipped[2].reason), 'on a key that can be bound, a $ that names no token is still refused by name')
}

console.log('\npatch: a component copy keeps its words and its slot (the starter\'s slide 17)')
{
  const d = opened()
  const s17 = (x: BentoDoc) => x.slides[16]
  const byId = (x: BentoDoc, id: string) => s17(x).elements.find((e) => e.id === id) as Obj
  const row = (x: BentoDoc) => frameChildren(s17(x), byId(x, 'sd-cards') as any).map((e) => e.id)
  const INS = { op: 'insert', slide: 17, use: 'Feature card', parentId: '17/sd-cards', texts: { 'sd-card-head': 'Fourth' } }
  const r = run(d, [INS], { outline: true })
  const R = rep(r)
  const n = settled(r.next!)
  const ids = (R.applied[0]?.ids ?? []).map((a) => a.split('/')[1])
  const head = s17(n).elements.find((e) => ids.includes(e.id) && e.component?.key === 'k2') as Obj
  ok(R.committed && ids.length === 4 && head?.html === 'Fourth', `the copy's own words are in the committed deck after the derive pass (reads ${JSON.stringify(head?.html)})`)
  ok((head?.component.over ?? []).includes('html'), 'they are kept as an override of the main (component.over names html)')
  ok(row(n).join() === ['sd-card-0', 'sd-card-1', 'sd-card-2', ids[0]].join(), `the copy sits in the last slot of the frame (${row(n).join(', ')})`)
  ok(R.outline === slideOutline(n, 17) && /copy of "Feature card": 17\/c-\d+ "Fourth"/.test(R.outline ?? ''), 'the reply\'s outline is the committed deck\'s, word for word')
  ok(!derive(n, { palette: paletteSignature(n), tokens: tokenSignature(n) }), 'and the deck is settled: a second derive pass writes nothing')
  const e2 = run(n, [{ op: 'edits', id: `17/${head?.id}`, text: 'Fourth, again' }])
  ok(rep(e2).committed && (settled(e2.next!).slides[16].elements.find((e) => e.id === head?.id) as Obj)?.html === 'Fourth, again', 'a later edit of the copy\'s text sticks')
  const at1 = run(d, [{ ...INS, at: 1 }])
  const a1 = (rep(at1).applied[0]?.ids ?? [])[0]?.split('/')[1]
  ok(row(settled(at1.next!)).join() === ['sd-card-0', a1, 'sd-card-1', 'sd-card-2'].join(), `at: 1 puts it second (${row(settled(at1.next!)).join(', ')})`)
  // one patch inserts a copy and edits its main: the copy follows the main's look and keeps its own words
  const both = run(d, [INS, { op: 'edits', id: '17/sd-card-body', text: 'A new body for every card that has none of its own.' }, { op: 'set', id: '17/sd-card-0', radius: 12 }])
  const nb = settled(both.next!)
  const bi = (rep(both).applied[0]?.ids ?? []).map((a) => a.split('/')[1])
  const k = (key: string) => s17(nb).elements.find((e) => bi.includes(e.id) && e.component?.key === key) as Obj
  ok(rep(both).committed && k('k2')?.html === 'Fourth' && k('k3')?.html === 'A new body for every card that has none of its own.' && k('k0')?.radius === 12, `a copy inserted beside an edit of its main keeps "Fourth" and follows the main's new body and radius (${JSON.stringify([k('k2')?.html, k('k0')?.radius])})`)
  ok(byId(nb, 'sd-card-head-1').html === 'Components' && row(nb).length === 4 && row(nb)[3] === bi[0], 'the other copies keep their words, and the new one its slot')
  // a free copy (no frame) keeps its words too
  const free = run(d, [{ op: 'insert', slide: 2, use: 'Key hint', x: 96, y: 600, texts: { 'sd-hint-key': 'S', 'sd-hint-label': 'SAVE' } }, { op: 'set', id: `${d.slides.findIndex((s) => s.elements.some((e) => e.id === 'sd-hint-key')) + 1}/sd-hint-key`, fontWeight: 900 }])
  const nf = settled(free.next!)
  const fi = (rep(free).applied[0]?.ids ?? []).map((a) => a.split('/')[1])
  const ft = nf.slides[1].elements.filter((e) => fi.includes(e.id) && e.type === 'text') as Obj[]
  ok(rep(free).committed && ft.some((e) => e.html === 'S' && e.fontWeight === 900) && ft.some((e) => e.html === 'SAVE'), 'a free copy whose main is restyled in the same patch keeps its texts and takes the new weight')
}

console.log('\npatch: moving a component main inside its frame is kept by the derive pass')
{
  const d = opened()
  const row = (x: BentoDoc) => frameChildren(x.slides[16], x.slides[16].elements.find((e) => e.id === 'sd-cards') as any).map((e) => e.id)
  const m = run(d, [{ op: 'set', id: '17/sd-card-0', at: 2 }])
  ok(rep(m).committed && row(settled(m.next!)).join() === 'sd-card-1,sd-card-2,sd-card-0', `set 17/sd-card-0 at 2 moves the main last, and it stays there (${row(settled(m.next!)).join(', ')})`)
  const c = run(d, [{ op: 'set', id: '17/sd-card-2', at: 0 }])
  ok(rep(c).committed && row(settled(c.next!)).join() === 'sd-card-2,sd-card-0,sd-card-1', `a copy moved before its main stays there (${row(settled(c.next!)).join(', ')})`)
  ok((settled(c.next!).slides[16].elements.find((e) => e.id === 'sd-card-head-2') as Obj).html === 'Tokens', 'and keeps its words')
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

console.log('\nthe reply is the deck once it settles, placements are read back, a copy keeps its own')
{
  const d = opened()
  const at = (x: BentoDoc, n: number, id: string) => x.slides[n - 1].elements.find((e) => e.id === id) as Obj
  // every derive pass, as the editor and patchstore run them, until nothing moves
  const fixed = (x: BentoDoc): BentoDoc => { const c = JSON.parse(JSON.stringify(x)) as BentoDoc; const m = { palette: paletteSignature(c), tokens: tokenSignature(c) }; for (let p = 0, w = ''; p < 20; p++) { derive(c, m); const j = JSON.stringify(c.slides); if (j === w) break; w = j } return c }
  // a main's token: its copies settle over three passes and lose their own binding (the derive pass's, FU-60)
  const rad = run(d, [{ op: 'set', id: '17/sd-tile-a', radius: '$radius.lg' }])
  const rn = (rep(rad).notes ?? []).join(' | ')
  ok(rep(rad).committed && /dropped 2 bindings no op wrote: 17\/sd-tile-b radius=\$radius\.md, 17\/sd-tile-c radius=\$radius\.md/.test(rn), `a main's radius bound to another token: the reply notes the bindings its copies lose as the deck settles (${rn})`)
  const held = fixed(rad.next!)
  ok(rep(rad).hash === deckHash(held), 'and its hash is the deck at its fixed point, not after one pass')
  const after = run(held, [{ op: 'notes', slide: 1, text: 'next' }])
  const moved = fixed(after.next!).slides.flatMap((s, k) => s.elements.filter((e) => JSON.stringify(e) !== JSON.stringify(held.slides[k].elements.find((x) => x.id === e.id))).map((e) => `${k + 1}/${e.id}`))
  ok(rep(after).committed && moved.length === 0 && !(rep(after).notes ?? []).length, `the next, unrelated patch changes only what it names (moved: ${moved.slice(0, 4).join(', ') || 'nothing'})`)
  // a connector laid out by a frame never settles: refused, with the way out
  const s1 = d.slides[0]
  const anchorEl = s1.elements.find((e: Obj) => !e.layout && !e.parentId && e.type !== 'text')!
  const loop = rep(sweep(d, [{ op: 'insert', slide: 1, type: 'shape', shape: 'line', id: 'lx', x: 10, y: 10, w: 100, h: 4, fill: '#000000', from: { el: anchorEl.id }, parentId: 'sd-logo-col' }]))
  ok(!loop.ok && !loop.committed && /the deck does not settle once laid out after it: 1\/lx \(a connector in frame sd-logo-col\) keeps moving; keep a connector out of frames \(leave out parentId\)/.test(why(loop, 0)), `a connector put in a frame it never settles in is refused with the way out (${why(loop, 0)})`)
  // one that settles slowly (to the hundredth in about nine passes) is taken, and described settled
  const slow = sweep(d, [{ op: 'insert', slide: 1, type: 'shape', shape: 'line', id: 'lx', x: 10, y: 10, w: 100, h: 4, fill: '#000000', from: { el: anchorEl.id }, parentId: 'sd-hints' }])
  ok(rep(slow).committed && rep(slow).hash === deckHash(fixed(slow.next!)), `a connector in a hugging frame that settles over many passes is taken, its hash the settled deck's (${why(rep(slow), 0) || 'committed'})`)
  const free = sweep(d, [{ op: 'insert', slide: 1, type: 'shape', shape: 'line', id: 'lx', x: 10, y: 10, w: 100, h: 4, fill: '#000000', from: { el: anchorEl.id } }])
  ok(rep(free).committed, 'and outside the frame it is taken')

  // placement in a frame is read back for every way an element arrives
  const addF = sweep(d, [{ op: 'add', after: 1, layout: 'blank', id: 'nf', elements: [
    { type: 'shape', shape: 'rect', id: 'nf-frame', x: 100, y: 100, w: 600, h: 300, fill: 'bg2', layout: { dir: 'row', gap: 10, pad: [20, 20, 20, 20] } },
    { type: 'text', md: 'First', id: 'nf-a', x: 700, y: 400, w: 100, parentId: 'nf-frame' },
    { type: 'text', md: 'Second', id: 'nf-b', x: 50, y: 400, w: 100, parentId: 'nf-frame' }] }])
  const nf = fixed(addF.next!).slides.find((x) => x.id === 'nf')!
  const an = (rep(addF).notes ?? []).join(' | ')
  ok(rep(addF).committed && frameChildren(nf, nf.elements.find((e) => e.id === 'nf-frame') as any).map((e) => e.id).join() === 'nf-a,nf-b' && /nf\/nf-a x: frame nf-frame lays it out at 120, not 700/.test(an) && /nf\/nf-b y: frame nf-frame lays it out at 120, not 400/.test(an), `add … elements: a frame takes its children in the array's order, and notes say where it put them (${an})`)
  const use = sweep(d, [{ op: 'insert', slide: 17, use: 'Feature card', parentId: '17/sd-cards', x: 5, y: 600 }])
  const root = rep(use).applied[0]?.ids?.[0] ?? ''
  const un = (rep(use).notes ?? []).join(' | ')
  const placed = at(fixed(use.next!), 17, root.split('/')[1])
  ok(rep(use).committed && un.includes(`${root} x: frame sd-cards lays it out at ${placed.x}, not 5`) && un.includes(`${root} y: frame sd-cards lays it out at ${placed.y}, not 600`), `insert … use into a frame: notes say where the frame put the copy (${un})`)

  // a main and its copy's own words, or fills, in one patch
  const both = sweep(d, [{ op: 'edits', id: '8/sd-btn-label', text: 'Main words' }, { op: 'edits', id: '9/sd-btn-label', text: 'Copy words' }, { op: 'set', id: '8/sd-btn-label', fontSize: 30, detach: true }, { op: 'set', id: '9/sd-btn-label', fontSize: 18, detach: true }])
  const bd = both.next ? fixed(both.next) : d
  ok(rep(both).committed && /Main words/.test(at(bd, 8, 'sd-btn-label').html) && /Copy words/.test(at(bd, 9, 'sd-btn-label').html) && at(bd, 8, 'sd-btn-label').fontSize === 30 && at(bd, 9, 'sd-btn-label').fontSize === 18, `a main's text and size and its copy's own, written in one patch, are all kept (${rep(both).skipped.map((x) => x.reason).join(' | ')})`)
  const fills = sweep(d, [{ op: 'set', id: '8/sd-tile-b', fill: '#112233', detach: true }, { op: 'set', id: '9/sd-tile-b', fill: '#445566', detach: true }])
  const fd = fills.next ? fixed(fills.next) : d
  ok(rep(fills).committed && at(fd, 8, 'sd-tile-b').fill === '#112233' && at(fd, 9, 'sd-tile-b').fill === '#445566' && at(fd, 9, 'sd-tile-b').component.over.includes('fill') && at(fd, 10, 'sd-tile-b').fill === '#112233', `a main's fill and a copy's own fill in one patch: each kept, the copy's recorded as its own, the other copies follow the main (${why(rep(fills), 1)})`)

  // unchanged is what the gate leaves: a write it normalises back to the stored value
  const trimmed = (doc: BentoDoc, ops: unknown) => patchDoc(doc, ops, {}, { san: { ...env.san, html: (h: string) => h.trim() } })
  const sp1 = trimmed(d, [{ op: 'edits', id: '3/sd-title', text: '  spaced  ' }])
  const sp2 = rep(trimmed(fixed(sp1.next!), [{ op: 'edits', id: '3/sd-title', text: '  spaced  ' }]))
  ok(sp2.ok && !sp2.committed && sp2.applied[0]?.unchanged === true, `the same edge-spaced text sent twice: the second is unchanged, as the deck already reads that way (${JSON.stringify(sp2.applied)})`)

  // settling is judged on the JSON: a connector and a shape wrapped in an
  // auto-layout frame (select both, Shift+A) is a deck derive keeps calling
  // changed though nothing moves; patches on it are taken
  const wrapped = opened()
  wrapped.slides.push({ id: 'cx', elements: [
    { id: 'cx-frame', type: 'shape', shape: 'rect', x: 184, y: 284, w: 648, h: 152, rotation: 0, opacity: 1, fill: 'transparent', stroke: 'transparent', strokeWidth: 0, radius: 0, layout: { dir: 'row', gap: 16, pad: [16, 16, 16, 16], hug: true } },
    { id: 'cx-a', type: 'shape', shape: 'rect', x: 200, y: 300, w: 160, h: 120, rotation: 0, opacity: 1, fill: '#888888', stroke: 'transparent', strokeWidth: 0, radius: 0, parentId: 'cx-frame' },
    { id: 'cx-b', type: 'shape', shape: 'rect', x: 800, y: 300, w: 160, h: 120, rotation: 0, opacity: 1, fill: '#888888', stroke: 'transparent', strokeWidth: 0, radius: 0 },
    { id: 'cx-l', type: 'shape', shape: 'line', x: 360, y: 358, w: 440, h: 4, rotation: 0, opacity: 1, fill: '#000000', stroke: 'transparent', strokeWidth: 2, radius: 0, parentId: 'cx-frame', from: { el: 'cx-a' }, to: { el: 'cx-b' } },
  ] } as any)
  derive(wrapped, deriveMemory(wrapped))
  const onWrapped = rep(sweep(wrapped, [{ op: 'notes', slide: 5, text: 'still editable' }]))
  ok(onWrapped.committed, `a patch on a deck holding a connector wrapped in a frame is taken (${why(onWrapped, 0) || 'committed'})`)
  // a deck that already does not settle is not blamed on the next patch
  // (the deck as the connector-in-a-hugging-frame insert above leaves it, before any derive pass)
  const looping = { ...d, slides: applyOps(d, normalizeOps([{ op: 'insert', slide: 1, type: 'shape', shape: 'line', id: 'lx', x: 10, y: 10, w: 100, h: 4, fill: '#000000', from: { el: anchorEl.id }, parentId: 'sd-logo-col' }]) as Op[], env.san).slides } as BentoDoc
  const loopsAlready = (() => { const c = JSON.parse(JSON.stringify(looping)) as BentoDoc, m = { palette: paletteSignature(c), tokens: tokenSignature(c) }; let w = ''; for (let p = 0; p < 10; p++) { derive(c, m); const j = JSON.stringify(c.slides); if (j === w) return false; w = j } return true })()
  const onLoop = rep(sweep(looping, [{ op: 'notes', slide: 5, text: 'unrelated' }]))
  ok(loopsAlready && onLoop.committed, `a deck that keeps moving before the patch (a connector in a frame: ${loopsAlready}) does not get an unrelated patch refused (${why(onLoop, 0) || 'committed'})`)
  // (a 451-op patch with one op that starts a cycle is in test-slides-ops-sweep.ts, full tier)
  // advice numbers to the hundredth the layout keeps
  const tileLine = rep(sweep(d, [{ op: 'insert', slide: 1, type: 'shape', shape: 'line', id: 'lt', x: 10, y: 10, w: 100, h: 4, fill: '#000000', from: { el: anchorEl.id }, parentId: 'sd-tile-d' }]))
  const longNum = [...(tileLine.notes ?? []), ...tileLine.skipped.map((x) => x.reason)].filter((x) => /\d\.\d{3,}/.test(x))
  ok((tileLine.notes ?? []).length > 0 && longNum.length === 0, `numbers in notes and reasons are rounded (${(tileLine.notes ?? [])[0]})`)

  // a component signature does not depend on key order: a patch and the same
  // edit by hand leave the same JSON, the same copy signatures and the same hash
  const comp = components(d).find((c) => c.name === 'Button')!
  const shuffled = comp.main.map((m) => Object.fromEntries(Object.entries(m).reverse()) as any)
  ok(mainSig(shuffled) === mainSig(comp.main), 'a main with its keys in another order has the same signature')
  const byPatch = sweep(d, [{ op: 'edits', id: '8/sd-btn-label', text: 'Same words' }])
  const byHand = JSON.parse(JSON.stringify(d)) as BentoDoc
  ;(at(byHand, 8, 'sd-btn-label') as Obj).html = (at(byPatch.next!, 8, 'sd-btn-label') as Obj).html
  const fp = fixed(byPatch.next!), fh = fixed(byHand)
  ok(JSON.stringify(at(fp, 8, 'sd-btn-label')) === JSON.stringify(at(fh, 8, 'sd-btn-label')) && deckHash(fp) === deckHash(fh) && at(fp, 9, 'sd-tile-b').component.sig === at(fh, 9, 'sd-tile-b').component.sig, `a text edited by patch and by hand: identical element JSON, copy signatures and deck hash (${deckHash(fp)} / ${deckHash(fh)})`)
  // a file written before: copies carry the signature in stored key order, and opening it moves nothing
  const old = opened()
  for (const c of components(old)) for (const s of old.slides) for (const e of s.elements as Obj[]) if (e.component?.id === c.id && !e.component.main) e.component.sig = mainSig(c.main, true)
  const oldCopy = at(old, 9, 'sd-btn-label')
  oldCopy.letterSpacing = 9 // a value of its own a tool wrote without marking it
  const noSig = (x: BentoDoc) => JSON.stringify(x, (k, v) => (k === 'sig' ? undefined : k === 'over' ? undefined : v))
  const before = noSig(old)
  derive(old, deriveMemory(old))
  ok(noSig(old) === before && at(old, 9, 'sd-btn-label').letterSpacing === 9 && at(old, 9, 'sd-btn-label').component.over.includes('letterSpacing'), 'a deck saved with the old signatures opens with nothing re-derived, and a copy\'s own value is kept as its override')

  // add … from takes elements beside the duplicate, and refuses a layout by name
  const fromEls = sweep(d, [{ op: 'add', after: 2, from: 17, id: 'dup17', elements: [{ type: 'text', id: 'dup-note', md: 'Added beside', x: 96, y: 640, w: 400 }] }])
  const dup = fixed(fromEls.next!).slides.find((x) => x.id === 'dup17')!
  ok(rep(fromEls).committed && dup.elements.some((e: Obj) => e.id === 'dup-note' && /Added beside/.test(e.html)) && dup.elements.some((e) => e.id === 'sd-cards'), 'add … from with elements: the duplicate holds its source\'s elements and the given ones')
  const fromLy = rep(sweep(d, [{ op: 'add', after: 2, from: 5, layout: 'two-col' }]))
  ok(!fromLy.committed && /^layout: an add takes from or layout, not both; add from, then slide \{layout\}/.test(why(fromLy, 0)), `add … from with a layout is refused by name (${why(fromLy, 0)})`)
}

console.log('\na deck that keeps moving before the patch: no write to what moves is taken unchecked')
{
  // two shapes and the connector between them, selected and wrapped with
  // Shift+A, exactly as real input leaves the slide: a hug frame that grows
  // 32 px on every derive pass (the cycle itself is FU-60). One plain slide
  // beside it, on the starter's theme, keeps each patch cheap.
  const st = starterDoc()
  const cyc = { id: 'cx', background: '#FFFFFF', transition: 'fade', notes: '', elements: [
    { id: 'cf', type: 'shape', shape: 'rect', x: 184, y: 284, w: 824, h: 152, rotation: 0, opacity: 1, fill: 'transparent', stroke: 'transparent', strokeWidth: 0, radius: 0, layout: { dir: 'row', gap: 16, pad: [16, 16, 16, 16], hug: true } },
    { id: 'ra', type: 'shape', shape: 'rect', x: 200, y: 300, w: 160, h: 120, rotation: 0, opacity: 1, fill: '#888888', stroke: 'transparent', strokeWidth: 0, radius: 12, parentId: 'cf' },
    { id: 'rb', type: 'shape', shape: 'rect', x: 832, y: 300, w: 160, h: 120, rotation: 0, opacity: 1, fill: '#888888', stroke: 'transparent', strokeWidth: 0, radius: 12, parentId: 'cf' },
    { id: 'cl', type: 'shape', shape: 'line', x: 360, y: 358, w: 472, h: 4, rotation: 0, opacity: 1, fill: '#000000', stroke: 'transparent', strokeWidth: 0, radius: 0, from: { el: 'ra' }, to: { el: 'rb' }, parentId: 'cf' },
  ] }
  const plain = { id: 'p1', background: '#FFFFFF', transition: 'fade', notes: '', elements: [{ id: 'pt', type: 'text', x: 96, y: 96, w: 600, h: 80, rotation: 0, opacity: 1, html: 'Title', fontSize: 40, color: '#111111' }] }
  const m: BentoDoc = { ...st, slides: [plain as any, cyc as any] }
  const at = (x: BentoDoc, id: string) => x.slides[1].elements.find((e) => e.id === id) as Obj
  const moving = (x: BentoDoc) => settleDeck(x).moving
  ok(moving(m).join() === 'cx/cl,cx/cf,cx/rb', `the wrapped slide keeps moving before any patch (${moving(m).join(', ')})`)
  const same = JSON.stringify(m)
  // the review's two repros: refused, naming the element, the cause and the way out
  const fw = rep(sweep(m, [{ op: 'set', id: '2/cf', w: 900 }]))
  ok(!fw.ok && !fw.committed && why(fw, 0) === '2/cf keeps moving before this patch (connector 2/cl in frame cf moves it), so a write to it cannot be confirmed: take it out of the frame, in this patch or before it: send [{"op":"set","id":"cx/cl","parentId":null}]' && JSON.stringify(m) === same, `the frame's width is refused (${why(fw, 0)})`)
  const cw = rep(sweep(m, [{ op: 'set', id: '2/cl', w: 50 }]))
  ok(!cw.ok && why(cw, 0) === '2/cl keeps moving before this patch (a connector in frame cf), so a write to it cannot be confirmed: take it out of the frame, in this patch or before it: send [{"op":"set","id":"cx/cl","parentId":null}]', `the connector's width is refused (${why(cw, 0)})`)
  // any op that writes it or places something in its frame, unchanged or not
  const writes: [string, unknown][] = [
    ['a fill on a frame child that moves', { op: 'set', id: '2/rb', fill: '#ff0000' }],
    ['a value it already has', { op: 'set', id: '2/cl', fill: '#000000' }],
    ['an insert into the moving frame', { op: 'insert', slide: 2, type: 'shape', shape: 'rect', w: 40, h: 40, fill: '#00ff00', parentId: '2/cf' }],
    ['a reorder in the moving frame (of a child that does not move)', { op: 'set', id: '2/ra', at: 2 }],
  ]
  for (const [what, op] of writes) { const R = rep(sweep(m, [op])); ok(!R.ok && why(R, 0).endsWith('so a write to it cannot be confirmed: take it out of the frame, in this patch or before it: send [{"op":"set","id":"cx/cl","parentId":null}]'), `${what} is refused (${why(R, 0)})`) }
  // a slide added from it would move as well: the way out is the original's
  const dup = rep(sweep(m, [{ op: 'add', after: 2, from: 2, id: 'dupcx' }]))
  ok(!dup.ok && why(dup, 0).includes('dupcx/cl (a connector in frame cf) keeps moving; so does 2/cl before this patch: send [{"op":"set","id":"cx/cl","parentId":null}] first'), `add … from it is refused with the original's way out (${why(dup, 0)})`)
  // ops that write nothing that moves are taken; with partial, beside a refused one
  const fine = sweep(m, [{ op: 'notes', slide: 2, text: 'still mine' }, { op: 'set', id: '2/ra', fill: '#123456' }, { op: 'edits', id: '1/pt', text: 'Kept' }])
  const fn = fine.next ? settleDeck(fine.next).doc : m
  ok(rep(fine).committed && fn.slides[1].notes === 'still mine' && at(fn, 'ra').fill === '#123456', `notes on its slide and a fill on the child that stays put are taken (${rep(fine).skipped.map((x) => x.reason).join(' | ') || 'committed'})`)
  const mixed = rep(sweep(m, [{ op: 'set', id: '2/cl', w: 50 }, { op: 'notes', slide: 1, text: 'x' }], { partial: true }))
  ok(mixed.ok && mixed.applied.map((x) => x.i).join() === '1' && mixed.skipped.map((x) => x.i).join() === '0', 'with partial, the write to what moves is skipped and the rest applies')
  // the next patch moves nothing that did not move before
  const was = settleDeck(fine.next!)
  const nx = sweep(fine.next!, [{ op: 'notes', slide: 1, text: 'next' }])
  ok(rep(nx).committed && moving(nx.next!).every((x) => was.moving.includes(x)) && was.moving.every((x) => moving(nx.next!).includes(x)), `the next patch moves only what already moved (${moving(nx.next!).join(', ')})`)
  // the way out is taken, and the deck then settles and reads back as written
  const out = sweep(m, [{ op: 'set', id: '2/cl', parentId: null }, { op: 'set', id: '2/cf', layout: { hug: false }, w: 900 }])
  const od = out.next ? settleDeck(out.next) : { doc: m, moving: ['?'] }
  ok(rep(out).committed && od.moving.length === 0 && !at(od.doc, 'cl').parentId && at(od.doc, 'cf').w === 900, `"parentId": null on the connector is taken, the deck settles, and the frame then keeps the width written (${od.moving.join(', ') || 'settled'})`)
  const del = sweep(m, [{ op: 'delete', id: '2/cl' }])
  ok(rep(del).committed && moving(del.next!).length === 0, 'deleting the connector is taken and the deck settles')
  const mv = sweep(m, [{ op: 'move', slide: 2, to: 1 }, { op: 'delete', id: '2/rb' }])
  ok(rep(mv).committed && mv.next!.slides[0].id === 'cx' && !mv.next!.slides[0].elements.some((e) => e.id === 'rb'), 'moving its slide and deleting a moving element are taken: what they do is exact')
  // findings are judged on the deck the store holds: what keeps moving is
  // left out, so a patch that did not move it is not blamed for where the
  // passes left it (the connector, 13 passes on, reads off the canvas)
  const fd = rep(run(m, [{ op: 'set', id: '1/pt', rotation: -1 }]))
  ok(fd.committed && !fd.findings.some((f) => f.slide === 'cx') && !fd.fixed, `a patch on the plain slide reports no finding on the slide that keeps moving (${fd.findings.map((f) => `${f.code} ${f.element}`).join(', ') || 'none'}, fixed ${fd.fixed})`)
  // two or three connectors in the frame: the advice names every one that has
  // to leave, as one op list, and sending it as it is settles the slide
  const line = (id: string, y: number) => ({ ...cyc.elements[3], id, y })
  const many = (n: number): BentoDoc => ({ ...st, slides: [plain as any, { ...cyc, elements: [...cyc.elements, ...[line('cl2', 400), line('cl3', 320)].slice(0, n - 1)] } as any] })
  const list = (ids: string[]) => JSON.stringify(ids.map((id) => ({ op: 'set', id: `cx/${id}`, parentId: null })))
  for (const n of [2, 3]) {
    const d = many(n), ids = ['cl', 'cl2', 'cl3'].slice(0, n), names = `${ids.map((id) => `2/${id}`).join(', ')} in frame cf`
    const one = rep(sweep(d, [{ op: 'set', id: '2/cl', parentId: null }]))
    ok(!one.ok && why(one, 0) === `2/cl keeps moving before this patch (connectors ${names} move it), so a write to it cannot be confirmed: ${ids.slice(1).map((id) => `2/${id}`).join(', ')} must leave in the same patch: send ${list(ids)}`, `${n} connectors: one taken out alone is refused, naming the rest and the whole list (${why(one, 0)})`)
    const part = rep(sweep(d, [{ op: 'set', id: '2/cl', parentId: null }, { op: 'notes', slide: 2, text: 'n' }], { partial: true }))
    ok(part.committed && part.skipped.map((x) => x.i).join() === '0', `${n} connectors: with partial it is held back and the rest applies`)
    const fr = rep(sweep(d, [{ op: 'set', id: '2/cf', w: 900 }]))
    const adv = JSON.parse(/send (\[.*\])$/.exec(why(fr, 0))?.[1] ?? '[]')
    ok(!fr.ok && JSON.stringify(adv) === list(ids), `${n} connectors: the frame's advice lists all ${n} (${why(fr, 0)})`)
    const go = sweep(d, adv)
    const gd = go.next ? settleDeck(go.next) : { doc: d, moving: ['?'] }
    const then = go.next ? sweep(gd.doc, [{ op: 'set', id: '2/cf', layout: { hug: false }, w: 900 }]) : go
    ok(rep(go).committed && gd.moving.length === 0 && rep(then).committed && at(settleDeck(then.next!).doc, 'cf').w === 900, `${n} connectors: the advice sent as it is is taken, the deck settles, and the refused write then holds (${gd.moving.join(', ') || 'settled'})`)
  }
  {
    // taken in part with its slide moved: the list still names the right
    // connectors on the deck as committed (by slide id), and settles it
    const R = sweep(m, [{ op: 'move', slide: 2, to: 1 }, { op: 'set', id: '2/cf', w: 900 }], { partial: true })
    const adv = JSON.parse(/send (\[.*\])$/.exec(why(rep(R), 1))?.[1] ?? '[]')
    const go = R.next ? sweep(R.next, adv) : R
    ok(rep(R).committed && R.next!.slides[0].id === 'cx' && rep(go).committed && moving(go.next!).length === 0, `with partial and its slide moved, the advice sent as it is still settles the slide (${why(rep(R), 1)})`)
  }
  {
    // taken in part with one connector deleted: the list for what was held
    // back is what is left to send to the deck as committed
    const d = many(2)
    const R = sweep(d, [{ op: 'set', id: '2/cf', w: 900 }, { op: 'delete', id: '2/cl' }], { partial: true })
    const adv = JSON.parse(/send (\[.*\])$/.exec(why(rep(R), 0))?.[1] ?? '[]')
    const go = R.next ? sweep(R.next, adv) : R
    ok(rep(R).committed && JSON.stringify(adv) === list(['cl2']) && rep(go).committed && moving(go.next!).length === 0, `with partial and one connector deleted, the list holds the other alone, and it settles the slide (${why(rep(R), 0)})`)
  }
  {
    // a cycle left running grows its connectors past what the gate takes
    // (a set on one is refused for that): the advice deletes that one
    const d = JSON.parse(JSON.stringify(many(2))) as BentoDoc, sl = d.slides[1] as Obj
    sl.elements.find((e: Obj) => e.id === 'cl').w = 2e6
    const R = rep(sweep(d, [{ op: 'set', id: '2/cf', fill: '#ff0000' }]))
    const adv = JSON.parse(/send (\[.*\])$/.exec(why(R, 0))?.[1] ?? '[]')
    const go = sweep(d, adv)
    ok(!R.ok && why(R, 0).includes('(2/cl has grown past what a deck holds, so it goes): send [{"op":"delete","id":"cx/cl"},{"op":"set","id":"cx/cl2","parentId":null}]') && rep(go).committed && moving(go.next!).length === 0, `a connector grown past the gate's range: the advice deletes it, takes the other out, and the slide settles (${why(R, 0)})`)
  }
  {
    // however many there are, the list arrives whole: a reason is bounded,
    // and what it cuts is never the op list
    const d = many(1), sl = d.slides[1] as Obj
    sl.elements.push(...Array.from({ length: 6 }, (_, k) => line(`connector-${k + 2}`, 300 + 10 * k)))
    const ids = sl.elements.filter((e: Obj) => e.from).map((e: Obj) => e.id)
    const R = rep(sweep(d, [{ op: 'set', id: '2/cf', at: 1, w: 900 }]))
    const adv = /send (\[.*\])$/.exec(why(R, 0))?.[1] ?? ''
    ok(!R.ok && adv === list(ids) && why(R, 0).length <= 601 && why(R, 0).startsWith('at: not in a') && why(R, 0).includes('; 2/cf keeps moving before this patch (connectors in frame cf move it)'), `${ids.length} connectors: the reason ends with the whole op list, their names left to it to make room (${why(R, 0).length} characters, ${adv.length} of them the list)`)
    sl.elements.push(...Array.from({ length: 6 }, (_, k) => line(`connector-${k + 8}`, 360 + 10 * k)))
    const L = rep(sweep(d, [{ op: 'set', id: '2/cf', w: 900 }]))
    ok(!L.ok && why(L, 0).endsWith('so a write to it cannot be confirmed: all 13 connectors in frame cf must leave in one patch, each with "parentId": null (outline({ slide: 2 }) lists them)'), `13 connectors, too many to list: the reason says how many and where to find them (${why(L, 0)})`)
  }
  {
    // the frame in an outer frame: the same list settles both
    const d = many(2), sl = d.slides[1] as Obj
    sl.elements = [{ ...sl.elements[0], id: 'of', x: 100, y: 200, layout: { dir: 'col', gap: 10, pad: [10, 10, 10, 10], hug: true } }, { ...sl.elements[0], parentId: 'of' }, ...sl.elements.slice(1)]
    const R = rep(sweep(d, [{ op: 'set', id: '2/of', fill: '#ff0000' }]))
    const adv = JSON.parse(/send (\[.*\])$/.exec(why(R, 0))?.[1] ?? '[]')
    const go = sweep(d, adv)
    ok(!R.ok && JSON.stringify(adv) === list(['cl', 'cl2']) && rep(go).committed && moving(go.next!).length === 0, `nested frames: a write to the outer one is refused, and its advice settles the slide (${why(R, 0)})`)
  }
}

console.log('\nwhat it costs an agent (bytes / 4 ≈ tokens)')
{
  const d = starterDoc()
  const full = JSON.stringify(d)
  const o = outlineDoc(d)
  const big = starterDoc()
  while (big.slides.length < 40) big.slides.push(...JSON.parse(JSON.stringify(starterDoc().slides.slice(1, 12))).map((s: Obj, k: number) => ({ ...s, id: `${s.id}-x${big.slides.length + k}`, stateOf: undefined })))
  big.slides.length = 40
  const bo = outlineDoc(big)
  const huge = starterDoc()
  while (huge.slides.length < 90) huge.slides.push(...JSON.parse(JSON.stringify(starterDoc().slides.slice(1, 12))).map((s: Obj, k: number) => ({ ...s, id: `${s.id}-y${huge.slides.length + k}`, stateOf: undefined })))
  const ho = outlineDoc(huge)
  const patch = JSON.stringify([{ op: 'edits', id: '3/sd-title', text: 'Software you never have to install.' }, { op: 'notes', slide: 3, text: 'Say it slowly.' }])
  console.log(`  starter: document ${bytes(full)} B (~${Math.round(bytes(full) / 4)} tok), outline ${bytes(o)} B (~${Math.round(bytes(o) / 4)} tok)`)
  console.log(`  40 slides: document ${bytes(JSON.stringify(big))} B (~${Math.round(bytes(JSON.stringify(big)) / 4)} tok), outline ${bytes(bo)} B (~${Math.round(bytes(bo) / 4)} tok)`)
  console.log(`  a retitle + notes: patch ${bytes(patch)} B (~${Math.round(bytes(patch) / 4)} tok) vs rewriting the document ${bytes(full)} B`)
  ok(bytes(bo) < bytes(JSON.stringify(big)) / 8 && bo.length <= 34000, `a 40-slide outline is under an eighth of the document and ~10k tokens (${bo.length} chars)`)
  ok(ho.length <= 34000 + 400 && /outline\(\{ from: \d+ \}\), or narrow with \{ find/.test(ho), `a ${huge.slides.length}-slide outline stops at the cap and says how to page or narrow (${ho.length} chars)`)
}

console.log(`\n${checks - failures}/${checks} checks passed`)
if (failures) process.exit(1)
