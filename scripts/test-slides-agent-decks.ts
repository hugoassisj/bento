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
      const m = /^id `(.+?)` is already used on this slide by .+?, so this element is now `(.+?)`/.exec(n.reason)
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

console.log('\nan author\'s frame, picture or shape named like a layout element: what the author wrote naming it follows it (FU-70 round 1)\n')
{
  // seeded: a random layout, its slots partly filled; one or two author
  // elements (a frame, a picture, a shape) carrying the id of one of its
  // elements (a slot, a frame, a stat column, a stack's `-2`); frame children,
  // a connector and a comment naming that id. What the author wrote must land
  // on the author's element (a child on the first that is a frame), never on
  // the layout's, and the layout's own elements stay where the layout put them
  type Obj = Record<string, any>
  let s = 20261205
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000 }
  const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)]
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const layouts = builtinLayouts().filter((l) => l.elements.length)
  const M = Math.max(50, Math.floor((parseInt(process.env.CASES ?? '400', 10) || 400) / 4))
  const fails = new Map<string, { n: number; ex: string }>()
  const fail = (k: string, ex: unknown) => { const f = fails.get(k); if (f) f.n++; else fails.set(k, { n: 1, ex: JSON.stringify(ex).slice(0, 700) }) }
  let followed = 0, viaLoader = 0
  for (let c = 0; c < M; c++) {
    const L = pick(layouts)
    const roles = Object.keys(layoutRoles(L))
    const T = rnd() < 0.85 ? pick(L.elements).id : `${pick(L.elements).id}-2`
    const holder = (n: number): Obj => {
      const r = rnd(), base = { id: T, name: `H${n}`, x: 40 + n * 300, y: 420, w: 260, h: 160 }
      return r < 0.55 ? { ...base, type: 'shape', shape: 'rect', layout: { dir: pick(['row', 'col']), gap: 8, pad: [8, 8, 8, 8] } } : r < 0.8 ? { ...base, type: 'image', src: PNG } : { ...base, type: 'shape', shape: 'rect' }
    }
    const holders = rnd() < 0.7 ? [holder(1)] : [holder(1), holder(2)]
    const kids = Array.from({ length: Math.floor(rnd() * 3) }, (_, k) => ({ type: 'text', name: `K${k}`, parentId: T, x: 50, y: 430 + k * 50, w: 200, h: 40, html: `KID ${k}` }))
    const wire = rnd() < 0.6 ? [{ type: 'shape', shape: 'line', name: 'W', x: 100, y: 300, w: 200, h: 1, from: { el: T }, to: { el: rnd() < 0.3 ? T : pick(L.elements).id } }] : []
    const content = roles.filter(() => rnd() < 0.6).map((r) => ({ role: r, html: `C ${r}` }))
    const order = [...content, ...holders, ...kids, ...wire].sort(() => rnd() - 0.5)
    const comments = rnd() < 0.3 ? [{ id: 'c1', elementId: T, text: 'note', author: 'a', ts: 1 }] : []
    const input = { compact: true, slides: [{ id: 's', layout: L.id, ...(comments.length ? { comments } : {}), elements: order }] }
    const check = (out: Obj[], cs: Obj[] | undefined, where: string, notes: { path: string; reason: string }[]) => {
      const by = (n: string) => out.find((e) => e.name === n)
      const mine = order.filter((e) => holders.includes(e as Obj)).map((h) => by((h as Obj).name)).filter(Boolean) as Obj[] // in the order written
      if (mine.length !== holders.length) return fail(`${where}: an author element is lost`, { input })
      const parent = (mine.find((e) => e.type === 'shape' && e.layout) ?? mine[0]).id
      const end = mine[0].id
      const ctx = { L: L.id, T, out: out.map((e) => `${e.id}${e.name ? '(' + e.name + ')' : ''}${e.parentId ? ' in ' + e.parentId : ''}`).join(', ') }
      if (new Set(out.map((e) => e.id)).size !== out.length) fail(`${where}: two elements share an id`, ctx)
      for (const k of kids) { const o = by(k.name); if (o && o.parentId !== parent) fail(`${where}: an author child is not in the author's frame`, { ...ctx, kid: k.name, in: o.parentId, want: parent }) }
      for (const w of wire) {
        const o = by('W')
        if (!o) fail(`${where}: the author's connector is lost`, ctx)
        if (o && o.from?.el !== end) fail(`${where}: the author's connector does not start on the author's element`, { ...ctx, from: o.from?.el, want: end })
        if (o && w.to.el === T && o.to?.el !== end) fail(`${where}: the author's connector does not end on the author's element`, { ...ctx, to: o.to?.el, want: end })
      }
      if (comments.length && cs?.[0]?.elementId !== end) fail(`${where}: the author's comment is not on the author's element`, { ...ctx, on: cs?.[0]?.elementId, want: end })
      // the layout's own elements keep the frame the layout gave them
      for (const e of out) { const le = L.elements.find((x) => x.id === e.id); if (le && !e.name && (e.parentId ?? null) !== (le.parentId ?? null)) fail(`${where}: a layout element changed frame`, { ...ctx, e: e.id, in: e.parentId, was: le.parentId }) }
      // every rename note is true: when a layout's element kept the id, nothing the author wrote is said to stay on it
      if (out.some((e) => e.id === T && !e.name) && notes.some((n) => /still mean/.test(n.reason))) fail(`${where}: a note says an author reference stayed on another element`, { ...ctx, notes: notes.map((n) => n.reason) })
      if (end !== T) followed++
    }
    let r: ReturnType<typeof expandDocWithStats>
    try { r = expandDocWithStats(JSON.parse(JSON.stringify(input))) } catch (err) { fail('expansion throws', { input, err: String(err) }); continue }
    check(r.doc.slides[0].elements as unknown as Obj[], (r.doc.slides[0] as unknown as Obj).comments, 'expanded', r.stats.notes)
    if (c % 4 === 0) {
      viaLoader++
      let lr: ReturnType<typeof parseDocInputReport> = null
      try { lr = parseDocInputReport(JSON.stringify(input), false) } catch (err) { fail('loading throws', { input, err: String(err) }); continue }
      if (!lr) { fail('does not load', { input }); continue }
      if (lr.report.findings.findings.some((f) => f.code === 'duplicate-id')) fail('validate() reports a duplicate id', { input })
      check(lr.doc.slides[0].elements as unknown as Obj[], (lr.doc.slides[0] as unknown as Obj).comments, 'loaded', lr.report.dropped)
    }
  }
  ok(!fails.size && followed > M / 3, `${M} seeded slides with author elements named like a layout's (${followed} renamed with what names them, ${viaLoader} also through the loader): every child, connector end and comment the author wrote is on the author's element, no layout element changes frame, no note says otherwise${[...fails].map(([k, v]) => `\n        FAIL ${v.n}× ${k}: ${v.ex}`).join('')}`)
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
