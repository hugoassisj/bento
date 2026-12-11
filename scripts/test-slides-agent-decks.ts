#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// Agent-deck corpus: compact decks written the way agents write them
// (scripts/fixtures/agent-decks/*.json) must load clean — through the real
// loader (compactload.ts: expand → gate → parseDoc → validate) — with zero
// dropped keys and zero validate() errors. A change to a default, the gate or
// the expansion that breaks the agent path fails here, not in someone's
// harness. esbuild-bundled in CI (the loader pulls the gate and validate).
//
//   slides/node_modules/.bin/esbuild scripts/test-slides-agent-decks.ts --bundle --platform=node --format=esm --outfile=/tmp/x.mjs && node /tmp/x.mjs
//
// No DOM here: fit-to-text is skipped (fit=false) and validate() runs its
// unmeasured checks; the browser half (heights) is measured in Chrome and
// stated in the PR that lands each change to compactload.ts.

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseDocInputReport } from '../slides/src/compactload.ts'
import { isCompact, provisionalHeight, layoutRoles, expandDocWithStats } from '../slides/src/compact.ts'
import { slotTakes, textHasContent, builtinLayouts, type SlideElement } from '../slides/src/model.ts'
import { roleCases, markerOf, PROTO_ROLES } from './lib/compact-role-cases.ts'

let failures = 0
let checks = 0
function ok(cond: boolean, msg: string) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) }
  else console.log(`  ok    ${msg}`)
}
// bundled: the bundle lives elsewhere, so the repo root is the cwd (CI runs from it)
const root = process.cwd()
const dir = join(root, 'scripts/fixtures/agent-decks')
const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
ok(files.length >= 3, `${files.length} agent decks in the corpus`)

for (const f of files) {
  console.log(`\n${f}\n`)
  const json = readFileSync(join(dir, f), 'utf8')
  const raw = JSON.parse(json)
  ok(isCompact(raw), 'is a compact document')
  const parsed = parseDocInputReport(json, false)
  ok(!!parsed, 'loads')
  if (!parsed) continue
  const { doc, report } = parsed
  ok(report.compact && report.dropped.length === 0, `zero dropped keys${report.dropped.length ? ': ' + report.dropped.map((d) => `${d.path} (${d.reason})`).join('; ') : ''}`)
  ok(report.expanded > 0, `${report.expanded} fields expanded`)
  const errors = report.findings.findings.filter((x) => x.severity === 'error')
  ok(errors.length === 0, `validate(): zero errors${errors.length ? ': ' + errors.map((e) => e.message).join('; ') : ''}`)
  const warnings = report.findings.findings.filter((x) => x.severity === 'warning')
  if (warnings.length) console.log(`        (${warnings.length} warning(s): ${warnings.map((w) => w.code ?? w.message).join(', ')})`)
  const els = doc.slides.flatMap((s) => s.elements)
  ok(els.every((e) => typeof e.id === 'string' && e.id), 'every element has an id')
  ok(new Set(els.map((e) => e.id)).size === els.length || doc.slides.every((s) => new Set(s.elements.map((e) => e.id)).size === s.elements.length), 'ids are unique within each slide')
  ok(els.every((e) => e.type !== 'text' || typeof (e as { html?: unknown }).html === 'string'), 'every text element has html (md converted)')
  ok(els.every((e) => !('md' in e)), 'no md reaches the document')
  // provisional heights are present where h was omitted (the browser fits them)
  const auto = raw.slides.flatMap((s: { elements?: unknown[] }) => (s.elements ?? []).flat(Infinity)).filter((e: { type?: string; h?: unknown }) => e.type === 'text' && (e.h === undefined || e.h === 'auto')).length
  ok(report.fitted === 0 && report.refit.length === 0, 'without a DOM nothing is fitted (fit=false) and nothing is queued')
  if (auto) ok(els.some((e) => e.type === 'text' && e.h === provisionalHeight(Number((e as { fontSize?: number }).fontSize) || 24, Number((e as { lineHeight?: number }).lineHeight) || 1.2)), `${auto} text element(s) carry a provisional one-line height`)
}

console.log('\nthe deck\'s design system (AI-08)\n')
{
  type R = Record<string, unknown> & { themeRefs?: Record<string, string>; component?: Record<string, unknown> }
  const load = (f: string) => parseDocInputReport(readFileSync(join(dir, f), 'utf8'), false)!.doc
  const flat = (d: ReturnType<typeof load>) => d.slides.flatMap((s) => s.elements) as unknown as R[]
  const tv = load('token-values.json')
  const tvEls = flat(tv)
  const texts = tvEls.filter((e) => e.type === 'text')
  ok(texts.length > 0 && texts.every((e) => !('fontFamily' in e)), 'token-values: no text element carries a fontFamily literal (all follow the theme font)')
  const rule = tvEls.find((e) => e.id === 'rule')!
  ok(rule.fill === '#E8B923' && rule.themeRefs?.fill === 'accent1', 'token-values: a shape with no fill is the deck accent, bound to accent1')
  const cards = tvEls.filter((e) => e.themeRefs?.fill === '$color.card')
  ok(cards.length === 2 && cards.every((e) => e.fill === '#16273E' && e.radius === 16 && e.themeRefs?.radius === '$radius.md'), 'token-values: "$color.card" / "$radius.md" load as the token values, bound')
  const kicker = tvEls.find((e) => e.id === 'kicker')!
  ok(kicker.fontSize === 18 && kicker.themeRefs?.fontSize === '$size.kicker' && kicker.color === '#E8B923' && kicker.themeRefs?.color === 'accent1', 'token-values: a font-size token and a slot colour on one text element')
  ok((tv.slides[0] as unknown as R).themeRefs?.background === 'bg1' && (tv.slides[1] as unknown as R).themeRefs?.background === 'bg2' && tv.slides[1].background === '#F4F1E8', 'token-values: slide backgrounds bound to bg1 (default) and bg2 (named)')

  const cu = load('component-use.json')
  const cuEls = flat(cu)
  const copies = cuEls.filter((e) => e.component && !e.component.main)
  const mainEls = cuEls.filter((e) => e.component?.main)
  ok(mainEls.length === 3 && copies.length === 6, `component-use: one main of 3 members, two copies of 3 (${mainEls.length} + ${copies.length})`)
  ok(copies.every((e) => typeof e.component!.sig === 'string' && e.component!.sig.length > 0 && Array.isArray(e.component!.off)), 'component-use: every copy member carries a sig and an offset')
  const overs = copies.map((e) => `${e.component!.key}:${((e.component!.over as string[]) ?? []).join('+')}`).join(' ')
  ok(overs === 'bg: title:html body:html bg:fill+themeRefs title:html body:', `component-use: only the listed keys are overrides (${overs})`)

  const sl = load('slide-like.json')
  const ids = (i: number) => sl.slides[i].elements.map((e) => e.id).join()
  ok(ids(2).startsWith('logo,footer,') && sl.slides[2].elements.length === 3, `slide-like: the third slide gets the recurring logo and footer, then its own title (${ids(2)})`)
  ok(sl.slides.every((s) => s.background === '#F5F7FA' && (s as unknown as R).themeRefs?.background === 'bg2' && s.transition === 'morph'), 'slide-like: every slide shares the source\'s bg2 binding and morph transition')
}

console.log('\nthe layouts decks are made of (AI-09)\n')
{
  const d = parseDocInputReport(readFileSync(join(dir, 'stats-timeline.json'), 'utf8'), false)!.doc
  const ids = (i: number) => d.slides[i].elements.map((e) => e.id)
  ok(['lst-stat1', 'lst-stat2', 'lst-stat3'].every((id) => ids(0).includes(id)), 'stats-timeline: three stats in the stats layout')
  ok(!ids(1).includes('lbn-body') && ids(1).includes('lbn-figure'), 'stats-timeline: the big number without a body has no empty body slot')
  ok(!ids(2).includes('ltl-item4') && ids(2).includes('ltl-stepbody3'), 'stats-timeline: three steps, no fourth column')
  ok(d.slides[3].elements.find((e) => e.id === 'lcf-chart')?.type === 'chart', 'stats-timeline: the chart sits in the chart slot')
  ok(d.slides.every((s) => s.background === '#0F1720'), 'stats-timeline: every slide wears the deck background, not the layouts\' white')
}

console.log('\nrandom slides on every built-in layout, expanded and through the real loader (FU-70)\n')
{
  // the review's property test, seeded and bounded (scripts/lib/compact-role-cases.ts):
  // random slides on every built-in layout at five deck sizes, every element
  // type; slot, body, unknown and prototype-named roles, frames and no role; ids
  // minted, the author's, a layout element's or a stack's. Each is expanded, and
  // every fourth also goes through the whole loader an agent's deck takes
  // (expand, gate, validate), as window.bento.loadDoc does
  type Obj = Record<string, unknown> & Record<string, any>
  const show = (out: Obj[]) => out.map((e) => `${e.id}${e.html ? '=' + e.html : e.type !== 'text' ? ':' + e.type : ''}`).join(' ')
  const unique = (out: Obj[]) => new Set(out.map((e) => e.id)).size === out.length
  const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
  const next = roleCases(20261203)
  // 400 here (the quick check); the sweep runs 5,000 (CASES, scripts/lib/test-tiers.mjs)
  const N = Math.max(100, parseInt(process.env.CASES ?? '400', 10) || 400)
  const fails = new Map<string, { n: number; ex: string }>()
  const fail = (k: string, ex: unknown) => { const f = fails.get(k); if (f) f.n++; else fails.set(k, { n: 1, ex: JSON.stringify(ex).slice(0, 600) }) }
  let protoCases = 0, collideCases = 0, renamed = 0, displaced = 0, loaded = 0
  for (let c = 0; c < N; c++) {
    const { input, layout: L, ordered, collide } = next()
    const roles = layoutRoles(L)
    const slotIds = L.elements.map((e) => e.id)
    let res: ReturnType<typeof expandDocWithStats>
    try { res = expandDocWithStats(JSON.parse(JSON.stringify(input))) } catch (err) { fail('expansion throws', { input, err: String(err) }); continue }
    const out = res.doc.slides[0].elements as unknown as Obj[]
    const notes = res.stats.notes.filter((n) => /^\/slides\/0\/elements\/\d+\/role$/.test(n.path))
    const ctx = { layout: L.id, els: ordered.map((e) => ({ role: e.role, id: e.id, m: e._m, t: e.type })), out: show(out) }
    if (collide) collideCases++
    // nothing lost, duplicated or invented
    const want = ordered.filter((e) => e._m).map((e) => e._m).sort().join()
    if (want !== out.flatMap(markerOf).sort().join()) fail('content in != content out', ctx)
    if (out.some((e) => e.type === 'text' && typeof e.html !== 'string')) fail('a text whose html is not text', ctx)
    else if (out.some((e) => e.type === 'text' && textHasContent(e as unknown as SlideElement) && !markerOf(e).length)) fail('a text no author wrote has content', ctx)
    // one id, one element: always, whatever ids the author wrote
    if (!unique(out)) fail('two elements share an id', ctx)
    // every fourth case through the whole loader as well (gate, then validate)
    if (c % 4 === 0) {
      loaded++
      let r: ReturnType<typeof parseDocInputReport> = null
      try { r = parseDocInputReport(JSON.stringify(input), false) } catch (err) { fail('loading throws', { input, err: String(err) }) }
      if (!r) fail('does not load', ctx)
      else {
        if (r.report.findings.findings.some((f) => f.code === 'duplicate-id')) fail('validate() reports a duplicate id', ctx)
        if (want !== (r.doc.slides[0].elements as unknown as Obj[]).flatMap(markerOf).sort().join()) fail('loaded: content in != content out', ctx)
      }
    }
    // each rename is reported once, with ids that are on the slide
    for (const n of res.stats.notes.filter((x) => x.path.endsWith('/id'))) {
      renamed++
      // the element renamed, or (a layout's element renamed) the one that kept the id
      const m = /^id `(.+?)` is already used on this slide by .+?, so this element is now `(.+?)`/.exec(n.reason) ?? /^this element keeps the id `(.+?)`; .+?'s own `.+?` is now `(.+?)`/.exec(n.reason)
      if (!m || !out.some((e) => e.id === m[1]) || out.filter((e) => e.id === m[2]).length !== 1) fail('an id note names ids that are not on the slide', { n, ctx })
    }
    // no element gets two placement notes; a prototype-named role gets the unknown-role note
    const per = new Map<string, number>()
    for (const n of notes) per.set(n.path, (per.get(n.path) ?? 0) + 1)
    if ([...per.values()].some((k) => k > 1)) fail('an element with two placement notes', ctx)
    ordered.forEach((e, i) => {
      if (!PROTO_ROLES.includes(e.role) || !e._m || 'x' in e) return
      protoCases++
      const mineN = notes.filter((n) => n.path === `/slides/0/elements/${i}/role`)
      if (mineN.length !== 1 || !mineN[0].reason.startsWith(`layout: no \`${e.role}\` slot in layout \`${L.id}\``)) fail('a prototype-named role without its one unknown-role note', { e: e._m, ctx, notes: mineN })
    })
    if (collide) continue // below, an element is found in its slot by id: an author id equal to a slot's would read as placed there
    // each element where the placement rules put it (named, then body, then unknown)
    // a text's html as the expander takes it: a string html, else a string md, else a number html, else a number md, as its digits, else empty (FU-72)
    const htmlOf = (e: Obj) => typeof e.html === 'string' ? e.html : typeof e.md === 'string' ? `<p>${e.md}</p>` : typeof e.html === 'number' ? String(e.html) : typeof e.md === 'number' ? String(e.md) : ''
    const expanded = (e: Obj) => ({ ...e, type: e.type ?? 'text', ...((e.type ?? 'text') === 'text' ? { html: htmlOf(e) } : {}) }) as unknown as SlideElement
    const slotOf = (id: string) => L.elements.find((x) => x.id === id)!
    const fitsSlot = (sid: string, e: Obj) => slotTakes(slotOf(sid), expanded(e))
    const placeable = ordered.filter((e) => typeof e.role === 'string' && e.role && !('x' in e) && (e._m || (e.type && e.type !== 'text')))
    const bodySlots = L.elements.filter((x) => x.role === 'body').map((x) => x.id)
    const has = (r: string) => Object.hasOwn(roles, r)
    const lists = new Map<string, Obj[]>()
    const add = (s: string, e: Obj) => lists.set(s, [...(lists.get(s) ?? []), e])
    const expected = new Map<Obj, string>(), kind = new Map<Obj, string>()
    for (const e of placeable) if (e.role !== 'body' && has(e.role)) { kind.set(e, 'named'); if (fitsSlot(roles[e.role], e)) add(roles[e.role], e); else expected.set(e, 'aside') }
    for (const e of placeable) if (e.role === 'body' && has('body')) {
      kind.set(e, 'body')
      const s = bodySlots.find((b) => fitsSlot(b, e) && !(lists.get(b) ?? []).length) ?? bodySlots[bodySlots.length - 1]
      if (fitsSlot(s, e)) add(s, e); else expected.set(e, 'aside')
    }
    for (const e of placeable) if (!kind.has(e)) { kind.set(e, 'unknown'); if (has('body') && fitsSlot(roles.body, e)) add(roles.body, e); else expected.set(e, 'aside') }
    for (const [s, list] of lists) {
      const allText = list.every((d) => (d.type ?? 'text') === 'text')
      list.forEach((e, k) => expected.set(e, k === 0 ? s : allText ? `${s}-${k + 1}` : 'aside'))
    }
    for (const e of placeable) {
      if (!e._m) continue
      const at = out.filter((o) => markerOf(o).includes(e._m))
      if (at.length !== 1) continue // reported above
      const exp = expected.get(e)!, o = at[0]
      const mineN = notes.filter((n) => n.path === `/slides/0/elements/${ordered.indexOf(e)}/role`)
      if (exp === 'aside') {
        displaced++
        if (slotIds.includes(o.id as string) && o.id !== e.id) fail('set aside, but found in a slot', { e: e._m, o: o.id, ctx })
        if (mineN.length !== 1 || !/default frame/.test(mineN[0].reason)) fail('an element set aside without its one note', { e: e._m, ctx })
      } else {
        if (o.id !== exp) fail(`${kind.get(e) === 'unknown' ? 'an' : 'a'} ${kind.get(e)} element not in its slot`, { e: e._m, exp, got: o.id, ctx })
        if (kind.get(e) === 'unknown' ? mineN.length !== 1 || !/placed after the body slot's content/.test(mineN[0].reason) : mineN.length) fail(`a placed element (${kind.get(e)} role) with the wrong notes`, { e: e._m, mineN, ctx })
      }
    }
    // a frame layout drops exactly the items none of whose slots holds content
    if (out.some((e) => isObj(e.layout))) {
      const outer = L.elements.filter((e) => (e as unknown as Obj).layout && !e.parentId).map((e) => e.id)
      const filled = new Set(out.filter((o) => markerOf(o).length || (o.type !== 'text' && o.type !== 'shape')).map((o) => String(o.id).replace(/-\d+$/, '')).filter((x) => slotIds.includes(x)))
      const sub = (id: string): string[] => [id, ...L.elements.filter((e) => e.parentId === id).flatMap((e) => sub(e.id))]
      for (const it of L.elements.filter((e) => outer.includes(e.parentId ?? ''))) {
        const slots = sub(it.id).filter((id) => slotOf(id).role)
        const keep = !slots.length || slots.some((id) => filled.has(id))
        if (keep !== out.some((o) => o.id === it.id)) fail(`a frame item ${keep ? 'dropped though filled' : 'kept though empty'}`, { it: it.id, ctx })
      }
    }
  }
  ok(!fails.size && protoCases > N * 0.06 && collideCases > N * 0.3 && renamed > N * 0.06 && loaded >= N / 4,
    `${N} seeded random slides (${protoCases} prototype-named roles, ${collideCases} with ids that clash, ${renamed} renames, ${displaced} set aside; ${loaded} also through the whole loader): nothing lost or invented, one id per element and no duplicate-id from validate(), every rename and placement truthfully reported${[...fails].map(([k, v]) => `\n        FAIL ${v.n}× ${k}: ${v.ex}`).join('')}`)
}

console.log('\none id, one element, and every reference by id resolved by one rule (FU-70, FU-81)\n')
{
  // THE RULE, stated here from the input alone (the oracle does not ask the
  // expander anything). Ids: the layout's own elements, the slots the author
  // filled (a filler carries the slot's id) and `like` furniture keep their
  // ids (furniture is skipped when the slide already carries its id); then
  // the author's other elements in the order written: the first to carry an
  // id nobody before it carries keeps it, every other is renamed, with a
  // note. References the author wrote (a frame child's parentId, a connector
  // end, a comment): list the elements with that id in the author's order,
  // each element the author wrote at the place it was written (by the id
  // written, renamed or not; a filler by the slot's id and by the id the
  // author gave it), then furniture, then the layout's own; never the
  // reference's own element; a frame child considers frames only. The
  // reference means the first; with more than one candidate, one note at the
  // reference names where it stayed. A reference the layout or the furniture
  // made means its own element; furniture whose frame was not copied is on
  // its own, with a note. Decks: a deck layout of slots, a row frame with
  // items and a bar; `like` furniture; slot fillers with or without their own
  // id; author frames, pictures, shapes, children, connectors and comments,
  // all drawing ids from one small pool so they clash.
  type Obj = Record<string, any>
  let s = 20261206
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000 }
  const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)]
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const N = Math.max(100, parseInt(process.env.CASES ?? '400', 10) || 400)
  const fails = new Map<string, { n: number; ex: string }>()
  const fail = (k: string, ex: unknown) => { const f = fails.get(k); if (f) f.n++; else fails.set(k, { n: 1, ex: JSON.stringify(ex).slice(0, 900) }) }
  let srcLayouts = 0, ambiguous = 0, renamedByLayout = 0, viaGiven = 0, viaLoader = 0, refsChecked = 0, toAuthorRenamed = 0, onItsOwn = 0
  const frameOf = { dir: 'row', gap: 8, pad: [8, 8, 8, 8] }
  for (let c = 0; c < N; c++) {
    const POOL = ['s1', 's2', 'row', 'it1', 'bar', 'band', 'mark', 'x', 'y']
    // the deck layout: three slots, a row frame with two items, a bar
    const layout = { id: 'deckl', name: 'Deck', background: '#FFFFFF', transition: 'fade', notes: '', elements: [
      { id: 's1', name: 'L:s1', type: 'text', role: 'r1', x: 40, y: 20, w: 600, h: 60, html: '' },
      { id: 's2', name: 'L:s2', type: 'text', role: 'r2', x: 40, y: 90, w: 600, h: 60, html: '' },
      { id: 's3', name: 'L:s3', type: 'text', role: 'r3', x: 700, y: 20, w: 400, h: 60, html: '' },
      { id: 'row', name: 'L:row', type: 'shape', shape: 'rect', fill: '#E5E7EB', x: 40, y: 200, w: 800, h: 200, layout: frameOf },
      { id: 'it1', name: 'L:it1', type: 'shape', shape: 'rect', fill: '#E5E7EB', parentId: 'row', x: 48, y: 208, w: 300, h: 180, layout: { dir: 'col', gap: 4, pad: [4, 4, 4, 4] } },
      { id: 'it2', name: 'L:it2', type: 'shape', shape: 'rect', fill: '#E5E7EB', parentId: 'row', x: 360, y: 208, w: 300, h: 180 },
      { id: 'bar', name: 'L:bar', type: 'shape', shape: 'rect', fill: '#E5E7EB', x: 0, y: 700, w: 1280, h: 20 }] }
    const useLike = rnd() < 0.5
    // the `like` source on a layout of its own: none of that layout's elements is furniture (FU-81)
    const srcLayout = useLike && rnd() < 0.5
    const srcl = { id: 'srcl', name: 'Src', background: '#FFFFFF', transition: 'fade', notes: '', elements: [
      { id: 'hdr', name: 'S:hdr', type: 'shape', shape: 'rect', fill: '#E5E7EB', x: 0, y: 640, w: 1280, h: 60, layout: frameOf },
      { id: 'hdrtxt', name: 'S:hdrtxt', type: 'text', role: 'h', parentId: 'hdr', x: 8, y: 648, w: 600, h: 40, html: '' }] }
    const furniture = [{ id: 'band', name: 'LK:band', type: 'shape', shape: 'rect', fill: '#E5E7EB', x: 0, y: 0, w: 1280, h: 30, layout: frameOf },
      { id: 'mark', name: 'LK:mark', type: 'text', parentId: 'band', x: 0, y: 0, w: 200, h: 30, html: 'FOOT' }]
    const A: Obj[] = []
    const roles = ['r1', 'r2', 'r3'].filter(() => rnd() < 0.6)
    for (const r of roles) A.push({ role: r, html: `F${A.length}`, ...(rnd() < 0.5 ? { id: pick(POOL) } : {}) })
    for (let k = Math.floor(rnd() * 4); k > 0; k--) {
      const r = rnd(), base = { id: pick(POOL), x: 100 + k * 50, y: 450, w: 120, h: 80 }
      A.push(r < 0.4 ? { ...base, type: 'shape', shape: 'rect', layout: frameOf } : r < 0.7 ? { ...base, type: 'image', src: PNG } : { ...base, type: 'shape', shape: 'rect' })
    }
    for (let k = Math.floor(rnd() * 3); k > 0; k--) A.push({ type: 'text', x: 120, y: 470, w: 100, h: 30, html: `K${A.length}`, parentId: pick(POOL), ...(rnd() < 0.3 ? { id: pick(POOL) } : {}) })
    for (let k = Math.floor(rnd() * 3); k > 0; k--) A.push({ type: 'shape', shape: 'line', x: 0, y: 600, w: 200, h: 1, from: { el: pick(POOL) }, to: { el: pick(POOL) } })
    for (let i = A.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [A[i], A[j]] = [A[j], A[i]] }
    A.forEach((a, i) => { if (a.role) a.html = `F${i}`; else a.name = `A${i}` })
    const comments = Array.from({ length: Math.floor(rnd() * 3) }, (_, j) => ({ id: `c${j}`, elementId: pick(POOL), text: 'note', author: 'a', ts: 1 }))
    const S = useLike ? 2 : 0
    const src = (id: string) => ({ id, ...(srcLayout ? { layout: 'srcl' } : {}), elements: [...JSON.parse(JSON.stringify(furniture)), ...(srcLayout ? [{ role: 'h', html: `H${id}` }] : [])] })
    const slides = [...(useLike ? [src('a'), src('b')] : []),
      { id: 't', layout: 'deckl', ...(useLike ? { like: 'a' } : {}), ...(comments.length ? { comments } : {}), elements: A }]
    const input = { compact: true, layouts: [layout, srcl], slides }

    // ---- the oracle: what the rule says, from the input
    // `layoutSide`: the layout's own, a filled slot, furniture; `author` here means what the author wrote (fillers included)
    type Node = { key: string; id: string; given?: string; frame: boolean; written: number; author: boolean; layoutSide: boolean }
    const nodes: Node[] = []
    A.forEach((a, i) => {
      if (a.role) nodes.push({ key: `F${i}`, id: layout.elements.find((e) => e.role === a.role)!.id, given: a.id, frame: false, written: i, author: true, layoutSide: true })
      else nodes.push({ key: `A${i}`, id: a.id ?? `t-${a.type}-${i}`, frame: a.type === 'shape' && !!a.layout, written: i, author: true, layoutSide: false })
    })
    const pre = new Set(nodes.map((n) => n.id).concat(layout.elements.map((e) => e.id)))
    const copied = new Set<string>()
    if (useLike) for (const f of furniture) if (!pre.has(f.id)) { copied.add(f.id); nodes.push({ key: f.name, id: f.id, frame: !!(f as Obj).layout, written: Infinity, author: false, layoutSide: true }) }
    for (const e of layout.elements) if (!A.some((a) => a.role === e.role && e.role)) nodes.push({ key: e.name, id: e.id, frame: !!(e as Obj).layout, written: Infinity, author: false, layoutSide: true })
    // fillers keep the layout element's name: index them by marker instead
    const carriers = (id: string, self?: string) => nodes.filter((n) => (n.id === id || n.given === id) && n.key !== self)
    const keeps = new Map<string, Node>()
    for (const n of [...nodes.filter((x) => x.layoutSide), ...nodes.filter((x) => !x.layoutSide)]) if (!keeps.has(n.id)) keeps.set(n.id, n)
    type Want = { holder: string; p: string; path: string; to: Node | null; cands: number }
    const wants: Want[] = []
    A.forEach((a, i) => {
      if (a.role) return
      for (const p of ['parentId', 'from', 'to']) {
        const id = p === 'parentId' ? a.parentId : a[p]?.el
        if (typeof id !== 'string') continue
        const cs = carriers(id, `A${i}`).filter((n) => p !== 'parentId' || n.frame)
        wants.push({ holder: `A${i}`, p, path: `/slides/${S}/elements/${i}/${p === 'parentId' ? 'parentId' : p + '/el'}`, to: cs[0] ?? null, cands: cs.length })
      }
    })
    comments.forEach((cm, j) => { const cs = carriers(cm.elementId); wants.push({ holder: `c${j}`, p: 'elementId', path: `/slides/${S}/comments/${j}/elementId`, to: cs[0] ?? null, cands: cs.length }) })

    // ---- what came out
    const check = (doc: Obj, notes: { path: string; reason: string }[], where: string) => {
      const out = doc.slides[S].elements as Obj[]
      const ctx = () => ({ input: slides[S], out: out.map((e) => `${e.id}${e.name ? '(' + e.name + ')' : ''}${typeof e.html === 'string' && /^F\d+$/.test(e.html) ? '[' + e.html + ']' : ''}${e.parentId ? ' in ' + e.parentId : ''}${e.from ? ' ' + e.from.el + '>' + e.to?.el : ''}`).join(', '), notes: notes.filter((n) => /\/(id|parentId|el|elementId)$/.test(n.path)).map((n) => `${n.path}: ${n.reason}`) })
      const find = (key: string) => key.startsWith('F') && /^F\d+$/.test(key) ? out.find((e) => e.html === key) : out.find((e) => e.name === key && !(typeof e.html === 'string' && /^F\d+$/.test(e.html)))
      if (new Set(out.map((e) => e.id)).size !== out.length) return fail(`${where}: two elements share an id`, ctx())
      const finalId = new Map<string, string>()
      for (const n of nodes) { const e = find(n.key); if (!e) return fail(`${where}: an element is missing (${n.key})`, ctx()); finalId.set(n.key, e.id) }
      // the first carrier keeps each id; every other is renamed, with a note
      for (const n of nodes) {
        const keep = keeps.get(n.id) === n
        if (keep !== (finalId.get(n.key) === n.id)) fail(`${where}: ${keep ? 'the first carrier of an id lost it' : 'a later carrier of an id kept it'}`, { key: n.key, id: n.id, ...ctx() })
        if (!keep) {
          if (n.layoutSide) fail(`${where}: a layout, slot or furniture element was renamed`, { key: n.key, ...ctx() })
          const said = notes.some((x) => x.path === `/slides/${S}/elements/${n.written}/id` && x.reason.includes(`so this element is now \`${finalId.get(n.key)}\``))
          if (!said) fail(`${where}: a renamed element without its note`, { key: n.key, ...ctx() })
          if (keeps.get(n.id)!.layoutSide) renamedByLayout++
        }
      }
      // each reference the author wrote: on the first candidate, a note when there were several
      for (const w of wants) {
        refsChecked++
        const h = w.p === 'elementId' ? doc.slides[S].comments?.find((x: Obj) => x.id === w.holder) : find(w.holder)
        const got = w.p === 'elementId' ? h?.elementId : w.p === 'parentId' ? h?.parentId : h?.[w.p]?.el
        const raw = w.p === 'elementId' ? comments.find((x) => x.id === w.holder)!.elementId : w.p === 'parentId' ? A[Number(w.holder.slice(1))].parentId : A[Number(w.holder.slice(1))][w.p].el
        if (w.to) {
          if (got !== finalId.get(w.to.key)) fail(`${where}: a reference not on the first candidate`, { ref: w, got, want: finalId.get(w.to.key), ...ctx() })
          if (!w.to.layoutSide && finalId.get(w.to.key) !== raw) toAuthorRenamed++
          if (w.to.given === raw && w.to.id !== raw) viaGiven++
        } else if (w.p !== 'parentId' && got !== raw) fail(`${where}: a reference with no candidate was changed`, { ref: w, got, ...ctx() })
        const ns = notes.filter((x) => x.path === w.path)
        if (w.cands > 1) { ambiguous++; if (ns.length !== 1 || !ns[0].reason.endsWith(`now \`${finalId.get(w.to!.key)}\``)) fail(`${where}: an ambiguous reference without its one note`, { ref: w, ns, ...ctx() }) } else if (ns.length) fail(`${where}: a note on a reference that was not ambiguous`, { ref: w, ns, ...ctx() })
      }
      // what the layout and the furniture made stays on their own elements
      const it1 = find('L:it1'), it2 = find('L:it2'), mark = useLike ? find('LK:mark') : undefined
      if (it1?.parentId !== finalId.get('L:row') || it2?.parentId !== finalId.get('L:row')) fail(`${where}: a layout item left the layout's row`, ctx())
      if (mark && finalId.has('LK:band') && mark.parentId !== finalId.get('LK:band')) fail(`${where}: furniture left its own frame`, ctx())
      if (out.some((e) => typeof e.name === 'string' && e.name.startsWith('S:'))) fail(`${where}: a layout's own element came as \`like\` furniture`, ctx())
      if (mark && !copied.has('band')) {
        onItsOwn++
        const said = notes.filter((x) => x.path === `/slides/${S}/like` && /`mark` sat in frame `band` there, which is not copied here/.test(x.reason))
        if (mark.parentId !== undefined || said.length !== 1) fail(`${where}: furniture whose frame was not copied joined another frame or said nothing`, { parent: mark.parentId, said, ...ctx() })
      }
    }
    let r: ReturnType<typeof expandDocWithStats>
    try { r = expandDocWithStats(JSON.parse(JSON.stringify(input))) } catch (err) { fail('expansion throws', { input, err: String(err) }); continue }
    if (srcLayout) srcLayouts++
    check(r.doc as unknown as Obj, r.stats.notes, 'expanded')
    if (c % 4 === 0) {
      viaLoader++
      let lr: ReturnType<typeof parseDocInputReport> = null
      try { lr = parseDocInputReport(JSON.stringify(input), false) } catch (err) { fail('loading throws', { input, err: String(err) }); continue }
      if (!lr) { fail('does not load', { input }); continue }
      if (lr.report.findings.findings.some((f) => f.code === 'duplicate-id')) fail('validate() reports a duplicate id', { input })
      check(lr.doc as unknown as Obj, lr.report.dropped, 'loaded')
    }
  }
  ok(!fails.size && ambiguous > N / 4 && renamedByLayout > N / 10 && viaGiven > N / 40 && toAuthorRenamed > N / 20 && onItsOwn > N / 100 && srcLayouts > N / 8,
    `${N} seeded slides mixing slot fillers, author elements, layout elements and \`like\` furniture on one pool of ids (${refsChecked} references, ${ambiguous} with several candidates, ${renamedByLayout} author elements renamed for a layout, slot or furniture id, ${toAuthorRenamed} references kept on the author's renamed element, ${viaGiven} found by the id the author gave a slot's content, ${onItsOwn} furniture placed on its own, ${srcLayouts} \`like\` sources on a layout of their own; ${viaLoader} also through the loader): the layout's side keeps its ids, then the author's first; every reference is on the author's first candidate (the layout's only when the author has none) with one note when there were several; the layout's and the furniture's own stay on theirs, and no layout's own element is furniture${[...fails].map(([k, v]) => `\n        FAIL ${v.n}× ${k}: ${v.ex}`).join('')}`)
}

console.log('\na text whose html is not text loads with a note, through the real loader (FU-72)\n')
{
  // it threw inside the expansion, and loadDoc answered with a stack trace instead of a report
  for (const v of [null, 3, {}, true]) {
    const deck = { compact: true, slides: [{ layout: 'title-content', elements: [{ role: 'title', html: v }, { role: 'body', html: 'Body' }] }, { layout: 'stats', elements: [{ role: 'stat1', html: v }, { role: 'stat2', html: '12' }] }] }
    let r: ReturnType<typeof parseDocInputReport> = null, err = ''
    try { r = parseDocInputReport(JSON.stringify(deck), false) } catch (e) { err = String(e) }
    const els = (i: number) => (r?.doc.slides[i].elements ?? []) as unknown as Record<string, unknown>[]
    const html = (i: number, id: string) => els(i).find((e) => e.id === id)?.html
    const at = (p: string) => (r?.report.dropped ?? []).filter((d) => d.path === p).length
    ok(!!r && r.report.ok && html(0, 'ltc-title') === (v === 3 ? '3' : '') && html(0, 'ltc-body') === 'Body' && html(1, 'lst-stat2') === '12'
      && at('/slides/0/elements/0/html') === 1 && at('/slides/1/elements/0/html') === 1 && !r.report.findings.findings.some((f) => f.severity === 'error'),
    `\`html: ${JSON.stringify(v)}\` on a title and on a stat: loads ok, one note each, the other elements intact (${err || r?.report.dropped.map((d) => `${d.path}: ${d.reason}`).join(' | ')})`)
  }
}

console.log('\nnames that do not resolve, through the real loader\n')
{
  const bad = JSON.stringify({ compact: true, theme: { tokens: { set: { 'color.card': { type: 'color', values: { default: '#16273E' } } } } }, slides: [{ elements: [
    { type: 'shape', shape: 'rect', x: 0, y: 0, w: 10, h: 10, fill: '$color.crad' },
    { type: 'shape', shape: 'rect', x: 0, y: 0, w: 10, h: 10, fill: 'accent7' },
    { type: 'shape', shape: 'rect', x: 0, y: 0, w: 10, h: 10, fill: '#123456', themeRefs: { fill: '$color.card' } },
    { use: 'missing' },
  ] }] })
  const parsed = parseDocInputReport(bad, false)
  ok(!!parsed, 'a deck with unresolvable names still loads (nothing throws)')
  const why = (path: string) => parsed?.report.dropped.find((d) => d.path === path)?.reason ?? ''
  ok(/unknown token `\$color\.crad`; tokens in this deck: `\$color\.card`/.test(why('/slides/0/elements/0/fill')), `an unknown token is in dropped with the valid names (${why('/slides/0/elements/0/fill')})`)
  ok(/unknown palette slot `accent7`; slots: `bg1`/.test(why('/slides/0/elements/1/fill')), 'an unknown slot is in dropped with the valid slots')
  ok(/dropped on load/.test(why('/slides/0/elements/2/themeRefs/fill')), 'a binding whose literal disagrees with its token is in dropped')
  ok(/unknown component `missing`/.test(why('/slides/0/elements/3/use')), 'an unknown component is in dropped')
  ok(parsed?.doc.slides[0].elements.length === 3 && parsed.doc.slides[0].elements.slice(0, 2).every((e) => (e as unknown as { fill: string }).fill === parsed.doc.theme.accent), 'the shapes fall back to the bound accent default; the unknown use adds nothing')
}

console.log('\nnames inside nested styles and literals in `use.over`, through the real loader (FU-38 review)\n')
{
  type R = Record<string, unknown> & { themeRefs?: Record<string, string>; component?: { over?: string[]; sig?: string }; style?: Record<string, unknown> }
  const { doc } = parseDocInputReport(readFileSync(join(dir, 'nested-names.json'), 'utf8'), false)!
  const at = (id: string) => doc.slides[0].elements.find((e) => e.id === id) as unknown as R
  const st = at('plans').style!, tr = at('plans').themeRefs ?? {}
  ok(st.headerBg === '#2F6FEB' && tr['style.headerBg'] === 'accent1' && st.color === '#F5F7FA' && tr['style.color'] === 'tx1' && st.zebra === '#16273E' && tr['style.zebra'] === '$color.card' && st.radius === 14 && tr['style.radius'] === '$radius.md' && tr['style.borderColor'] === 'tx1 -60%' && st.headerColor === '#FFFFFF' && !tr['style.headerColor'],
    `nested-names: a table style written with slot and token names passes the gate as literals with their dotted bindings (${JSON.stringify(tr)})`)
  const glow = at('glow') as R & { fillGradient: { stops: Array<{ color: string }> }; shadow: { color: string } }
  ok(glow.fillGradient.stops[0].color === '#2F6FEB' && glow.fillGradient.stops[1].color === '#0E9F6E' && glow.themeRefs?.['fillGradient.stops.0.color'] === 'accent1' && glow.themeRefs?.['fillGradient.stops.1.color'] === 'accent2' && /^#[0-9a-f]{6}$/i.test(glow.shadow.color) && glow.themeRefs?.['shadow.color'] === 'accent1 -40%', 'nested-names: gradient stops and a shadow colour are bound the same way')
  ok(at('hot-bg').fill === '#CC0000' && !at('hot-bg').themeRefs?.fill && at('hot-bg').themeRefs?.radius === '$radius.md' && JSON.stringify(at('hot-bg').component!.over) === '["fill","themeRefs"]' && at('hot-title').color === '#FFFFFF' && !at('hot-title').themeRefs && JSON.stringify(at('hot-title').component!.over) === '["color","html","themeRefs"]',
    `nested-names: a literal in use.over is the copy's own, with the main's binding on that key gone and its other binding kept (${JSON.stringify(at('hot-bg').themeRefs)})`)
  ok(at('plain-bg').fill === '#16273E' && at('plain-bg').themeRefs?.fill === '$color.card' && !at('plain-bg').component!.over && at('plain-title').themeRefs?.color === 'tx1', 'nested-names: the copy that overrides nothing keeps the main\'s bindings')
  const strings = (v: unknown, out: string[] = []): string[] => { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'themeRefs' && k !== 'html') strings(x, out); return out }
  const names = doc.slides[0].elements.flatMap((e) => strings(e)).filter((v) => /^\$|^(accent|tx|bg)\d/.test(v))
  ok(names.length === 0, `nested-names: no name is stored where a value belongs (${names.join(', ') || 'none'})`)

  const bad = JSON.stringify({ compact: true, theme: { background: '#101820', color: '#F5F7FA', accent: '#2F6FEB', tokens: { set: { 'color.card': { type: 'color', values: { default: '#16273E' } } } } }, slides: [{ elements: [
    { type: 'table', x: 0, y: 0, w: 400, h: 120, columns: [{ w: 1 }], rows: [{ cells: [{ html: 'h', bg: 'accent1' }] }, { cells: [{ html: 'a' }] }], style: { headerBg: 'accent9', headerColor: '$color.crad', color: 'tx1', borderColor: '#334455', borderWidth: 1, cellPadX: 16, cellPadY: 11, fontSize: 18, radius: 10 } },
    { type: 'shape', shape: 'rect', x: 0, y: 0, w: 10, h: 10, fill: 'primary' },
    { type: 'shape', shape: 'rect', x: 0, y: 0, w: 10, h: 10, shadow: { x: 0, y: 2, blur: 4, color: 'brand' } },
  ] }] })
  const parsed = parseDocInputReport(bad, false)!
  const why = (path: string) => parsed.report.dropped.find((d) => d.path === path)?.reason ?? ''
  const [t, word, sh] = parsed.doc.slides[0].elements as unknown as Array<R & { rows: Array<{ cells: Array<Record<string, unknown>> }> }>
  ok(/unknown palette slot `accent9`; slots: `bg1`/.test(why('/slides/0/elements/0/style/headerBg')) && /unknown token `\$color\.crad`; tokens in this deck: `\$color\.card`/.test(why('/slides/0/elements/0/style/headerColor')) && t.style!.headerBg === '#1E2A3A' && t.style!.headerColor === '#FFFFFF' && t.style!.color === '#F5F7FA' && t.themeRefs?.['style.color'] === 'tx1',
    'a name inside style that does not resolve is in dropped with the valid names; the key takes its default and the names beside it still bind')
  ok(t.rows[0].cells[0].bg === '#2F6FEB' && /`accent1` is written as `#2F6FEB` and will not follow the theme: a table cell cannot be bound/.test(why('/slides/0/elements/0/rows/0/cells/0/bg')), 'a slot named on a table cell is written as its literal, and dropped says it is not bound and where a binding works')
  ok(word.fill === '#2F6FEB' && word.themeRefs?.fill === 'accent1' && /unknown palette slot `primary`/.test(why('/slides/0/elements/1/fill')), '"fill": "primary" is in dropped and the shape takes the bound accent (stored and painted black before)')
  ok(!('shadow' in sh) && /unknown palette slot `brand`/.test(why('/slides/0/elements/2/shadow/color')) && /`shadow` is left out/.test(why('/slides/0/elements/2/shadow')), 'a shadow whose colour does not resolve is left out, and dropped says so')
  ok(parsed.report.dropped.length === 6, `exactly those six lines are reported (${parsed.report.dropped.length})`)
}

console.log('\nAGENTS.md: every compact example loads as written\n')
{
  const md = readFileSync(join(root, 'AGENTS.md'), 'utf8')
  const blocks = [...md.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]).filter((b) => /"compact":\s*true/.test(b))
  ok(blocks.length === 3, `AGENTS.md carries three compact examples (${blocks.length})`)
  blocks.forEach((b, i) => {
    const parsed = parseDocInputReport(b, false)
    const dropped = parsed?.report.dropped ?? []
    const errors = parsed?.report.findings.findings.filter((x) => x.severity === 'error') ?? []
    ok(!!parsed && dropped.length === 0 && errors.length === 0, `example ${i + 1} loads verbatim with nothing dropped and no error${dropped.length ? ': ' + dropped.map((d) => `${d.path} (${d.reason})`).join('; ') : ''}`)
  })
  const last = parseDocInputReport(blocks[blocks.length - 1], false)!.doc
  const els = last.slides[0].elements as unknown as Array<Record<string, unknown> & { themeRefs?: Record<string, string>; component?: { main?: boolean; key?: string; over?: string[] }; style?: Record<string, unknown> }>
  const table = els.find((e) => e.type === 'table')!, copyBg = els.find((e) => e.component && !e.component.main && e.component.key === 'bg')!
  ok(table.themeRefs?.['style.headerBg'] === 'accent1' && table.style!.headerBg === '#2F6FEB' && table.themeRefs?.['style.radius'] === '$radius.md' && copyBg.fill === '#CC0000' && !copyBg.themeRefs?.fill && copyBg.themeRefs?.['shadow.color'] === 'accent1 -40%', 'and the design-system example does what the text beside it says: the table style is bound by name, the copy keeps its literal fill and the main\'s other bindings')
}

console.log('\nthe report on a deliberately wrong deck\n')
{
  const bad = JSON.stringify({ compact: true, slides: [{ elements: [
    { type: 'text', x: 0, y: 0, w: 100, h: 20, html: 'x', bogus: 1, onclick: 'alert(1)', fontSize: 'big' },
    { type: 'sparkle', x: 0, y: 0, w: 1, h: 1 },
  ] }] })
  const parsed = parseDocInputReport(bad, false)
  ok(!!parsed, 'a deck with mistakes still loads (the gate drops, it does not refuse)')
  const paths = parsed?.report.dropped.map((d) => d.path) ?? []
  ok(paths.includes('/slides/0/elements/0/bogus'), `bogus key reported at its path (${paths.join(', ')})`)
  ok(paths.includes('/slides/0/elements/0/onclick'), 'onclick reported at its path')
  ok(parsed?.report.dropped.some((d) => d.path === '/slides/0/elements/0/fontSize' && d.reason === 'invalid value'), 'an invalid value is reported as such')
  ok(parsed?.report.dropped.some((d) => d.path === '/slides/0/elements/1/type' && /unknown element type/.test(d.reason)), 'an unknown element type is reported and the element dropped')
  ok(parsed?.doc.slides[0].elements.length === 1, 'the good element survives, the unknown one is gone')
}

console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
