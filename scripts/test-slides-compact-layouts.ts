#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// Compact input, round three: placement by layout and role (compact.ts).
//
//   node scripts/test-slides-compact-layouts.ts
//
// WHAT THIS PROVES. A compact slide that names a layout and gives its
// elements roles expands to EXACTLY the layout's frames with the content
// applied (through model.ts applyLayout — the same matching the editor's
// "Apply layout" uses), slides born from the same layout share element ids
// (so their chrome morphs), an unknown role falls back to the body slot with
// a load-report note, explicit geometry always wins, more bodies than slots
// stack into the slot without overlapping (equal shares here; compactload.ts
// restacks by measured height — source-asserted), the four added built-in
// layouts carry the roles AGENTS.md says they do, and AGENTS.md's table of
// layouts and roles is generated from the code so it cannot drift.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { expandDocWithStats, layoutRoles, findLayout, LAYOUT_ALIASES, STACK_GAP } from '../slides/src/compact.ts'
import { builtinLayouts, applyLayout, layoutElementIds, morphKey, type Slide, type SlideElement, type TextElement, type ImageElement } from '../slides/src/model.ts'
import { layoutSlide } from '../slides/src/layout.ts'

let failures = 0
let checks = 0
function ok(cond: boolean, msg: string) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) }
  else console.log(`  ok    ${msg}`)
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (f: string) => readFileSync(join(root, f), 'utf8')
type Obj = Record<string, unknown>
const els = (s: Slide) => s.elements as unknown as Obj[]
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (s: Slide, id: string) => s.elements.find((e) => e.id === id) as TextElement | undefined
const frame = (e: SlideElement | undefined) => e ? `${e.x},${e.y},${e.w}x${e.h}` : 'none'

console.log('the built-in layouts and their roles\n')
const layouts = builtinLayouts()
const byId = Object.fromEntries(layouts.map((l) => [l.id, l]))
const expectRoles: Record<string, string[]> = {
  'layout-title': ['title', 'subtitle'],
  'layout-title-content': ['title', 'body'],
  'layout-two-col': ['title', 'body', 'left', 'right'],
  'layout-section': ['title', 'kicker'],
  'layout-three-cards': ['title', 'card1', 'card2', 'card3'],
  'layout-quote': ['quote', 'attribution'],
  'layout-image-left': ['image', 'title', 'body'],
  'layout-image-right': ['title', 'body', 'image'],
  'layout-stats': ['title', 'stat1', 'label1', 'stat2', 'label2', 'stat3', 'label3'],
  'layout-big-number': ['kicker', 'figure', 'caption', 'body'],
  'layout-timeline': ['title', 'step1', 'stepbody1', 'step2', 'stepbody2', 'step3', 'stepbody3', 'step4', 'stepbody4'],
  'layout-chart-figures': ['title', 'chart', 'stat1', 'label1', 'stat2', 'label2', 'stat3', 'label3'],
  'layout-blank': [],
}
ok(layouts.map((l) => l.id).sort().join() === Object.keys(expectRoles).sort().join(), `thirteen built-in layouts (${layouts.length})`)
for (const [id, roles] of Object.entries(expectRoles)) {
  ok(Object.keys(layoutRoles(byId[id])).sort().join() === [...roles].sort().join(), `${id}: roles ${roles.join(', ') || '(none)'}`)
}
ok(layoutRoles(byId['layout-two-col']).left === 'l2c-left' && layoutRoles(byId['layout-two-col']).right === 'l2c-right', 'left/right are the first and second body slot of the two-column layout')
const ids = layouts.flatMap((l) => l.elements.map((e) => e.id))
ok(new Set(ids).size === ids.length, 'every layout element id is unique across the built-ins (lineage cannot collide)')
const cards = byId['layout-three-cards']
ok(['l3c-bg1', 'l3c-card1'].every((id) => cards.elements.find((e) => e.id === id)?.groupId === 'l3c-g1'), 'a card and its backdrop share a groupId (they move as one)')
ok(['title-body', 'two-column', 'cards'].every((a) => findLayout(a, {})?.id === LAYOUT_ALIASES[a]) && findLayout('quote', {})?.id === 'layout-quote' && findLayout('layout-section', {})?.id === 'layout-section', 'a layout is found by alias, by short name and by id')
const scaled = findLayout('title-body', { size: { width: 1280, height: 720 } })!
ok(text(scaled, 'ltc-title')!.w === 1088, 'the layout is scaled to the deck size (1088 wide on a 1280 deck)')

console.log('\nexpansion by role\n')
const one = expandDocWithStats({ compact: true, slides: [
  { id: 'a', layout: 'title-body', elements: [{ role: 'title', md: 'Hi' }, { role: 'body', md: '- a\n- b' }] },
  { id: 'b', layout: 'title-body', elements: [{ role: 'title', md: 'Second' }, { role: 'body', md: 'Text' }] },
] })
const a = one.doc.slides[0], b = one.doc.slides[1]
const ref = findLayout('title-body', { size: { width: 1280, height: 720 } })!
ok(els(a).map((e) => e.id).join() === ref.elements.map((e) => e.id).join(), 'the slide has exactly the layout\'s elements, in order, with the layout\'s ids')
ok(frame(text(a, 'ltc-title')) === frame(text(ref, 'ltc-title')) && frame(text(a, 'ltc-body')) === frame(text(ref, 'ltc-body')), 'title and body sit exactly on the layout\'s frames')
ok(text(a, 'ltc-title')!.html === 'Hi' && /•\u00a0a<br>•\u00a0b|<li>a/.test(text(a, 'ltc-body')!.html), 'content applied: the title, and the markdown body as the editor converts it')
ok(text(a, 'ltc-title')!.fontSize === text(ref, 'ltc-title')!.fontSize && text(a, 'ltc-title')!.fontWeight === 700, 'typography is the layout\'s (44→scaled, weight 700), not the compact default')
ok(els(a).every((e) => !(e.placeholder && !(e.html as string))), 'no leftover placeholder prompt: every text slot was filled')
ok(text(b, 'ltc-title')!.id === text(a, 'ltc-title')!.id, 'two slides from the same layout share element ids — their titles morph')
ok(!('layout' in (a as unknown as Obj)), 'the compact `layout` key never reaches the document')
ok(one.stats.laidOut === 2 && one.stats.notes.length === 0, 'stats: two slides laid out, no notes')

console.log('\nfallbacks, explicit geometry, images\n')
const two = expandDocWithStats({ compact: true, slides: [
  { id: 'c', layout: 'title-body', elements: [
    { role: 'title', md: 'T' }, { role: 'quote', md: 'Q' },
    { type: 'shape', shape: 'rect', x: 10, y: 20, w: 30, h: 40, role: 'title' },
    { type: 'text', role: 'title', x: 700, y: 600, w: 200, h: 50, html: 'Explicit' },
  ] },
  { id: 'd', layout: 'section', elements: [{ role: 'body', md: 'No body slot here' }] },
  { id: 'e', layout: 'no-such-layout', elements: [{ type: 'text', x: 1, y: 2, w: 3, h: 4, html: 'x' }] },
  { id: 'f', layout: 'image-left', elements: [{ type: 'image', role: 'image', src: 'data:,', fit: 'cover' }, { role: 'title', md: 'Pic' }] },
  { id: 'g', layout: 'two-column', elements: [{ role: 'left', md: 'L' }, { role: 'right', md: 'R' }] },
] })
const c = two.doc.slides[0]
ok(text(c, 'ltc-body')!.html === 'Q', 'a role the layout has no slot for lands in the body slot')
ok(two.stats.notes.some((n) => n.path === '/slides/0/elements/1/role' && /^layout: no `quote` slot in layout `layout-title-content` \(its roles: title, body\); placed after the body slot's content/.test(n.reason)), 'and the load report says so, with the path, the layout\'s roles and the `layout: ` prefix')
const shape = els(c).find((e) => e.type === 'shape' && e.x === 10)
ok(!!shape && shape.w === 30 && shape.h === 40, 'explicit geometry wins: the shape sits where the author put it, role or not')
const explicit = els(c).find((e) => e.html === 'Explicit')
ok(!!explicit && explicit.x === 700 && explicit.y === 600, 'a text with a frame and a role is placed as given, not into the slot')
ok(text(c, 'ltc-title')!.html === 'T', '…and the slot took the frameless title')
const d = two.doc.slides[1]
ok(two.stats.notes.some((n) => n.path === '/slides/1/elements/0/role' && /no body slot; placed at the default frame/.test(n.reason)) && els(d).some((e) => e.html === 'No body slot here'), 'no body slot at all: placed at the default frame, reported')
const e = two.doc.slides[2]
ok(two.stats.notes.some((n) => n.path === '/slides/2/layout' && /unknown layout/.test(n.reason)) && els(e).length === 1 && els(e)[0].x === 1, 'an unknown layout: elements placed as given, reported')
const f = two.doc.slides[3]
const pic = f.elements.find((x) => x.id === 'lil-image') as ImageElement | undefined
ok(!!pic && pic.type === 'image' && pic.src === 'data:,' && pic.fit === 'cover' && frame(pic) === frame(text(findLayout('image-left', { size: { width: 1280, height: 720 } })!, 'lil-image')), 'an image donor REPLACES the image slot: picture, fit kept, slot frame and id')
ok(text(f, 'lil-title')!.html === 'Pic', 'the title beside it is filled')
const g = two.doc.slides[4]
ok(text(g, 'l2c-left')!.html === 'L' && text(g, 'l2c-right')!.html === 'R', 'left/right fill the two-column layout\'s columns')

console.log('\nstacking bodies\n')
const three = expandDocWithStats({ compact: true, slides: [
  { id: 'h', layout: 'title-body', elements: [{ role: 'title', md: 'T' }, { role: 'body', md: 'p1' }, { role: 'body', md: 'p2' }, { role: 'body', md: 'p3' }] },
] })
const h = three.doc.slides[0]
const slot = text(findLayout('title-body', { size: { width: 1280, height: 720 } })!, 'ltc-body')!
const bodies = ['ltc-body', 'ltc-body-2', 'ltc-body-3'].map((id) => text(h, id)!)
ok(bodies.every(Boolean) && bodies.map((x) => x.html).join() === 'p1,p2,p3', 'three bodies → the slot and two more, ids derived from the slot')
const share = Math.floor((slot.h - STACK_GAP * 2) / 3)
ok(bodies.every((x) => x.h === share) && bodies.every((x, i) => x.y === slot.y + i * (share + STACK_GAP)), `equal shares of the slot (${share} px) with a ${STACK_GAP} px gap`)
ok(bodies.every((x, i) => i === 0 || x.y >= bodies[i - 1].y + bodies[i - 1].h), 'no overlap')
ok(bodies[2].y + bodies[2].h <= slot.y + slot.h, 'the stack stays inside the slot')
ok(bodies.every((x) => x.x === slot.x && x.w === slot.w && x.fontSize === slot.fontSize), 'each keeps the slot\'s x, width and typography')
ok(three.stats.stacks.length === 1 && three.stats.stacks[0].ids.join() === 'ltc-body,ltc-body-2,ltc-body-3' && three.stats.autoHeight.length === 3, 'stats name the stack and mark each for measuring')
const load = read('slides/src/compactload.ts')
ok(/export function restack\(/.test(load) && /fitAutoHeights\(doc, stats\)\n\s*restack\(doc, stats\)/.test(load), 'compactload restacks by measured height after fitting (browser side)')
ok(/y \+= el\.h \+ STACK_GAP/.test(load), 'restack lays them top-to-bottom with the same gap')
ok(/restack\(store\.doc, \{ stacks: parsed\.report\.stacks \}\)/.test(read('slides/src/main.ts')), 'the fonts-ready re-fit restacks too')

console.log('\nno content is ever lost (AI-09)\n')
{
  type X = { id: string; type: string; html?: string; src?: string; x: number }
  // an authored text box may leave `type` out; what it carries is its html
  const content = (el: Obj) => (el.type === 'image' ? `img:${el.src}` : (el.type ?? 'text') === 'text' && el.html ? `txt:${el.html}` : '')
  const authored = (role: string) => role === 'image' ? { type: 'image', role, src: `data:image/png;base64,${role}` } : { role, html: role.toUpperCase() }
  // the reproduction from the issue: an unknown role before the named columns
  const rep = expandDocWithStats({ compact: true, slides: [{ layout: 'two-col', elements: [
    { role: 'title', html: 'TITLE' }, { role: 'kicker', html: 'KICKER' }, { role: 'left', html: 'LEFT' }, { role: 'right', html: 'RIGHT' }] }] })
  const rs = rep.doc.slides[0].elements as unknown as X[]
  const where = (html: string) => rs.filter((e) => e.html === html)
  ok(['TITLE', 'KICKER', 'LEFT', 'RIGHT'].every((h) => where(h).length === 1), `title, kicker, left and right are each present exactly once (${rs.filter((e) => e.html).map((e) => `${e.id}=${e.html}`).join(' ')})`)
  ok(where('LEFT')[0]?.id === 'l2c-left' && where('RIGHT')[0]?.id === 'l2c-right' && where('KICKER')[0]?.id === 'l2c-left-2', 'LEFT fills the left column, RIGHT the right one, and the unknown kicker stacks AFTER the left column\'s own text')
  ok(where('RIGHT')[0]?.x > where('LEFT')[0]?.x, 'RIGHT is drawn to the right of LEFT')
  ok(rep.stats.notes.length === 1 && /^layout: no `kicker` slot in layout `layout-two-col` \(its roles: title, body, left, right\)/.test(rep.stats.notes[0].reason), `the note names the layout's valid roles (${rep.stats.notes[0]?.reason})`)
  const swap = expandDocWithStats({ compact: true, slides: [{ layout: 'two-col', elements: [{ role: 'right', html: 'RIGHT' }, { role: 'left', html: 'LEFT' }] }] }).doc.slides[0].elements as unknown as X[]
  ok(swap.find((e) => e.html === 'RIGHT')?.id === 'l2c-right' && swap.find((e) => e.html === 'LEFT')?.id === 'l2c-left', '`right` written before `left` still lands RIGHT in the right column')
  // what cannot sit in its slot keeps its own frame, with a note — never dropped
  const odd = expandDocWithStats({ compact: true, slides: [{ layout: 'image-left', elements: [
    { type: 'image', role: 'title', src: 'data:,a' }, { type: 'image', role: 'image', src: 'data:,b' }, { type: 'image', role: 'image', src: 'data:,c' }, { role: 'title', html: 'T' }] }] })
  const os = odd.doc.slides[0].elements as unknown as X[]
  ok(['data:,a', 'data:,b', 'data:,c'].every((src) => os.filter((e) => e.src === src).length === 1) && os.find((e) => e.src === 'data:,b')?.id === 'lil-image' && os.find((e) => e.html === 'T')?.id === 'lil-title', 'an image with a text role and a second image for the image slot are kept at their own frames; the slots take the rest')
  ok(odd.stats.notes.length === 2 && odd.stats.notes.every((n) => n.reason.startsWith('layout: ')), `both are reported with the layout prefix (${odd.stats.notes.map((n) => n.reason).join(' | ')})`)
  // an image or chart with an unknown role, on a layout with a (text) body slot:
  // ONE note, and it says where the element really went
  for (const type of ['image', 'chart'] as const) {
    const lone = expandDocWithStats({ compact: true, slides: [{ layout: 'title-body', elements: [
      { role: 'title', html: 'T' }, type === 'image' ? { type, role: 'aside', src: 'data:,u' } : { type, role: 'aside' }] }] })
    const ln = lone.stats.notes
    const el = (lone.doc.slides[0].elements as unknown as X[]).find((e) => e.type === type)
    ok(ln.length === 1 && /^layout: no `aside` slot in layout `layout-title-content` \(its roles: title, body\), and an? (image|chart) element cannot fill the body slot; placed at the default frame$/.test(ln[0].reason) && !!el && !String(el.id).startsWith('ltc-'),
      `${type === 'image' ? 'an' : 'a'} ${type} with an unknown role gets one truthful note and keeps its own frame (${ln.map((n) => n.reason).join(' | ')})`)
  }
  // every `body` fills the next free body slot; more than there are stack in the last
  const bodies = (n: number, extra: Obj[] = []) => expandDocWithStats({ compact: true, slides: [{ layout: 'two-col', elements: [
    { role: 'title', html: 'T' }, ...Array.from({ length: n }, (_, k) => ({ role: 'body', html: `B${k + 1}` })), ...extra] }] }).doc.slides[0].elements as unknown as X[]
  const b2 = bodies(2)
  ok(b2.find((e) => e.html === 'B1')?.id === 'l2c-left' && b2.find((e) => e.html === 'B2')?.id === 'l2c-right', `two \`body\` elements on Two columns fill the left column then the right one (${b2.filter((e) => e.html).map((e) => `${e.id}=${e.html}`).join(' ')})`)
  const b3 = bodies(3)
  ok(b3.find((e) => e.html === 'B3')?.id === 'l2c-right-2', 'a third `body` stacks into the last body slot, after the second')
  const bl = bodies(1, [{ role: 'left', html: 'L' }])
  ok(bl.find((e) => e.html === 'L')?.id === 'l2c-left' && bl.find((e) => e.html === 'B1')?.id === 'l2c-right', 'a `body` written before `left` takes the slot `left` leaves free')
  // named content keeps its slot: a `right` with no usable `left` is still the
  // right column, and an extra body written first stacks AFTER the named text
  const lone = bodies(0, [{ role: 'right', html: 'Cons' }])
  ok(lone.find((e) => e.html === 'Cons')?.id === 'l2c-right' && !lone.some((e) => e.id === 'l2c-left' && e.html), `a lone \`right\` lands in the right column (${lone.filter((e) => e.html).map((e) => `${e.id}=${e.html}`).join(' ')})`)
  const unf = expandDocWithStats({ compact: true, slides: [{ layout: 'two-col', elements: [{ type: 'chart', role: 'left' }, { role: 'right', html: 'R' }] }] })
  const us = unf.doc.slides[0].elements as unknown as X[]
  ok(us.find((e) => e.html === 'R')?.id === 'l2c-right' && us.filter((e) => e.type === 'chart').length === 1 && unf.stats.notes.length === 1, `a \`right\` beside a chart for \`left\` stays right; the chart keeps its own frame, with one note (${us.filter((e) => e.html).map((e) => `${e.id}=${e.html}`).join(' ')})`)
  const brl = expandDocWithStats({ compact: true, slides: [{ layout: 'two-col', elements: [{ role: 'body', html: 'BODY' }, { role: 'right', html: 'RIGHT' }, { role: 'left', html: 'LEFT' }] }] }).doc.slides[0].elements as unknown as X[]
  ok(brl.find((e) => e.html === 'LEFT')?.id === 'l2c-left' && brl.find((e) => e.html === 'RIGHT')?.id === 'l2c-right' && brl.find((e) => e.html === 'BODY')?.id === 'l2c-right-2', `[body, right, left]: LEFT and RIGHT keep their columns, the extra body stacks after RIGHT (${brl.filter((e) => e.html).map((e) => `${e.id}=${e.html}`).join(' ')})`)
  // "a image" and friends never reach the report
  const art = expandDocWithStats({ compact: true, slides: [{ layout: 'image-left', elements: [{ type: 'image', role: 'title', src: 'data:,a' }, { type: 'image', role: 'body', src: 'data:,b' }] }] })
  ok(art.stats.notes.length === 2 && art.stats.notes.every((n) => !/\ba [aeiou]/i.test(n.reason)), `notes put \`an\` before a vowel (${art.stats.notes.map((n) => n.reason).join(' | ')})`)

  // the property: every built-in layout, every ordering of its roles plus one
  // unknown role. The quick check runs a seeded sample of the orderings; the
  // sweep (ORDERS=all, scripts/lib/test-tiers.mjs) runs every one of them.
  const ALL = process.env.ORDERS === 'all'
  let seed = 7
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const perms = (xs: string[]): string[][] => xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]))
  const sample = (xs: string[], n: number) => Array.from({ length: n }, () => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a })
  for (const l of builtinLayouts()) {
    if (l.id === 'layout-blank') continue
    const map = layoutRoles(l)
    const roles = Object.keys(map)
    const bodySlots = l.elements.filter((e) => e.role === 'body').map((e) => e.id)
    // where a role belongs: its own slot; `body` the first body slot no other
    // role names (the last one when every body slot is named)
    const slotOf = (role: string, order: string[]) => role !== 'body' ? map[role]
      : bodySlots.find((s) => !order.some((r) => r !== 'body' && map[r] === s)) ?? bodySlots[bodySlots.length - 1]
    const every = roles.length <= 5 ? perms(roles) : null
    const orders = ALL ? every ?? sample(roles, 120) : every && every.length <= 12 ? every : sample(roles, 12)
    let cases = 0, lost = 0, misplaced = 0
    const bad: string[] = []
    for (const order of orders) for (let at = 0; at <= order.length; at++) {
      const withUnknown = [...order.slice(0, at), 'aside', ...order.slice(at)]
      const r = expandDocWithStats({ compact: true, slides: [{ layout: l.id, elements: withUnknown.map(authored) }] })
      const out = r.doc.slides[0].elements as unknown as Obj[]
      const want = withUnknown.map((role) => content(authored(role) as Obj)).sort()
      const got = out.map(content).filter(Boolean).sort()
      cases++
      if (want.join('|') !== got.join('|')) { lost++; if (bad.length < 2) bad.push(`${withUnknown.join(',')} → ${got.join(',')}`) }
      for (const role of order) {
        const el = out.find((e) => content(e) === content(authored(role) as Obj))
        const slot = slotOf(role, order)
        if (!el || !(el.id === slot || String(el.id).startsWith(`${slot}-`))) misplaced++
      }
    }
    ok(lost === 0 && misplaced === 0, `${l.id}: ${cases} orderings (+1 unknown role at every position): the author's content in = content out, each named role in its own slot${bad.length ? ' — ' + bad.join(' ; ') : ''}${misplaced ? ` (${misplaced} misplaced)` : ''}`)
  }

  // the property, for named columns: on every layout with two or more body
  // slots, `left` and `right` each as text, missing or an unfillable chart,
  // with 0–3 bodies, in EVERY order — a named text is always in its own slot,
  // bodies fill the free slots in order and then stack after what the last
  // slot holds, a chart keeps its own frame, and nothing is lost
  for (const l of builtinLayouts()) {
    const bodySlots = l.elements.filter((e) => e.role === 'body').map((e) => e.id)
    if (bodySlots.length < 2) continue
    let cases = 0, wrong = 0
    const bad: string[] = []
    const kinds = ['text', 'missing', 'chart'] as const
    for (const lk of kinds) for (const rk of kinds) for (let n = 0; n <= 3; n++) {
      const items: Obj[] = []
      if (lk !== 'missing') items.push(lk === 'text' ? { role: 'left', html: 'LEFT' } : { type: 'chart', role: 'left' })
      if (rk !== 'missing') items.push(rk === 'text' ? { role: 'right', html: 'RIGHT' } : { type: 'chart', role: 'right' })
      for (let k = 0; k < n; k++) items.push({ role: 'body', html: `B${k + 1}` })
      const every = perms(items.map((_, i) => String(i)))
      for (const order of ALL || every.length <= 6 ? every : sample(items.map((_, i) => String(i)), 6)) {
        // bodies keep their own order among themselves (B1 written first)
        let b = 0
        const bs = items.filter((x) => x.role === 'body')
        const els = [{ role: 'title', html: 'T' }, ...order.map((i) => items[+i].role === 'body' ? bs[b++] : items[+i])]
        const out = expandDocWithStats({ compact: true, slides: [{ layout: l.id, elements: els }] }).doc.slides[0].elements as unknown as X[]
        cases++
        // expected: each slot's list is [its named text?] then bodies
        const lists = bodySlots.map((_, si) => (si === 0 && lk === 'text' ? ['LEFT'] : si === 1 && rk === 'text' ? ['RIGHT'] : []))
        for (let k = 0; k < n; k++) {
          const free = lists.findIndex((li, si) => !li.length && (si > 1 || (si === 0 ? lk : rk) !== 'text'))
          lists[free >= 0 ? free : lists.length - 1].push(`B${k + 1}`)
        }
        const want = lists.flatMap((li, si) => li.map((h, k) => `${k ? `${bodySlots[si]}-${k + 1}` : bodySlots[si]}=${h}`)).sort().join(' ')
        const got = out.filter((e) => e.html && /^(LEFT|RIGHT|B\d)$/.test(e.html)).map((e) => `${e.id}=${e.html}`).sort().join(' ')
        const charts = out.filter((e) => e.type === 'chart')
        const okay = want === got && charts.length === [lk, rk].filter((x) => x === 'chart').length && charts.every((c) => !bodySlots.some((s) => String(c.id).startsWith(s)))
        if (!okay) { wrong++; if (bad.length < 3) bad.push(`${els.map((e) => `${e.role}${e.type === 'chart' ? '(chart)' : ''}`).join(',')} → ${got} (want ${want})`) }
      }
    }
    ok(wrong === 0, `${l.id}: ${cases} orders of left/right (text, missing or a chart) with 0–3 bodies: named text keeps its slot, bodies fill free slots then stack after${bad.length ? ' — ' + bad.join(' ; ') : ''}`)
  }

  // the property, for `body`: on every layout with body slots, 1…(slots + 1)
  // body elements mixed at random with the other roles (not left/right) and an
  // unknown one — the k-th body fills the k-th body slot, the ones beyond stack
  // into the last slot in the order written, and nothing is lost
  for (const l of builtinLayouts()) {
    const bodySlots = l.elements.filter((e) => e.role === 'body').map((e) => e.id)
    if (!bodySlots.length) continue
    const others = Object.keys(layoutRoles(l)).filter((r) => !['body', 'left', 'right'].includes(r))
    let cases = 0, wrong = 0
    const bad: string[] = []
    for (let n = 1; n <= bodySlots.length + 1; n++) for (let t = 0; t < (ALL ? 40 : 10); t++) {
      const parts: Obj[] = [...others.map((r) => authored(r) as Obj), { role: 'aside', html: 'ASIDE' }, ...Array.from({ length: n }, (_, k) => ({ role: 'body', html: `B${k + 1}` }))]
      const order = sample(parts.map((_, i) => String(i)), 1)[0].map(Number)
      const bs = parts.filter((p) => p.role === 'body')
      // keep the bodies in their own order among themselves: B1 is written first
      let b = 0
      const els = order.map((i) => parts[i].role === 'body' ? bs[b++] : parts[i])
      const out = expandDocWithStats({ compact: true, slides: [{ layout: l.id, elements: els }] }).doc.slides[0].elements as unknown as X[]
      cases++
      const want = els.map((e) => content(e)).sort().join('|'), got = (out as unknown as Obj[]).map(content).filter(Boolean).sort().join('|')
      const last = bodySlots[bodySlots.length - 1]
      const placed = Array.from({ length: n }, (_, k) => out.find((e) => e.html === `B${k + 1}`)?.id)
      const expect = placed.map((_, k) => k < bodySlots.length ? bodySlots[k] : `${last}-${k - bodySlots.length + 2}`)
      // an unknown role before a body that shares its slot shifts the stack ids,
      // so beyond the slots compare the slot and the order, not the suffix
      const okay = want === got && placed.every((id, k) => k < bodySlots.length ? id === expect[k] : !!id && (id === last || id.startsWith(`${last}-`)))
        && placed.slice(bodySlots.length - 1).every((id, k, a) => k === 0 || out.findIndex((e) => e.id === id) > out.findIndex((e) => e.id === a[k - 1]))
      if (!okay) { wrong++; if (bad.length < 2) bad.push(`${els.map((e) => e.role).join(',')} → ${placed.join(',')}`) }
    }
    ok(wrong === 0, `${l.id}: ${cases} mixes of 1–${bodySlots.length + 1} \`body\` elements: the k-th fills the k-th body slot, the rest stack in the last one in order, nothing lost${bad.length ? ' — ' + bad.join(' ; ') : ''}`)
  }
}

console.log('\nrole names and ids are the author\'s: a prototype name is a role like any other, one id is one element (FU-70)\n')
{
  type X = Obj
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const show = (out: X[]) => out.map((e) => `${e.id}${e.html ? '=' + e.html : e.type !== 'text' ? ':' + e.type : ''}`).join(' ')
  const unique = (out: X[]) => new Set(out.map((e) => e.id)).size === out.length
  // a role named after an Object.prototype member was read as a slot nothing
  // fills, and its text was lost with no note
  for (const role of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
    const r = expandDocWithStats({ compact: true, slides: [{ layout: 'title-content', elements: [{ role: 'title', html: 'Results' }, { role, html: 'AUTHOR TEXT' }, { role: 'body', html: 'Body' }] }] })
    const out = els(r.doc.slides[0])
    const n = r.stats.notes
    ok(out.filter((e) => e.html === 'AUTHOR TEXT').length === 1 && out.find((e) => e.html === 'AUTHOR TEXT')?.id === 'ltc-body-2' && out.find((e) => e.id === 'ltc-body')?.html === 'Body'
      && n.length === 1 && n[0].path === '/slides/0/elements/1/role' && n[0].reason.startsWith(`layout: no \`${role}\` slot in layout \`layout-title-content\` (its roles: title, body); placed after the body slot's content`),
    `a role named \`${role}\` is an unknown role: its text is kept, after the body's, with one note (${show(out)} | ${n.map((x) => x.reason).join(' | ')})`)
  }
  ok(Object.getPrototypeOf(layoutRoles(byId['layout-two-col'])) === null, 'the role map has no prototype')
  // …and in a deck's own layout such a name is a slot like any other; its id is a layout name like any other
  const own = { id: 'constructor', name: 'Mine', background: '#FFFFFF', transition: 'fade', notes: '', elements: [
    { id: 'm-proto', type: 'text', role: '__proto__', x: 0, y: 0, w: 600, h: 80, html: '' },
    { id: 'm-body', type: 'text', role: 'body', x: 0, y: 100, w: 600, h: 300, html: '' }] }
  ok(findLayout('constructor', { layouts: [own] })?.id === 'constructor' && findLayout('toString', {}) === undefined && findLayout('hasOwnProperty', { layouts: [own] }) === undefined, 'a deck\'s own layout with the id `constructor` is found by it; `toString` and `hasOwnProperty` name no layout')
  const mine = expandDocWithStats({ compact: true, layouts: [own], slides: [{ layout: 'constructor', elements: [{ role: '__proto__', html: 'P' }, { role: 'toString', html: 'S' }, { role: 'body', html: 'B' }] }] })
  const ms = els(mine.doc.slides[0])
  ok(ms.find((e) => e.id === 'm-proto')?.html === 'P' && ms.find((e) => e.id === 'm-body')?.html === 'B' && ms.find((e) => e.html === 'S')?.id === 'm-body-2' && mine.stats.notes.length === 1 && /no `toString` slot/.test(mine.stats.notes[0].reason),
    `in a deck's own layout a \`__proto__\` slot takes its text, and \`toString\` is unknown there (${show(ms)})`)
  let threw = ''
  try { expandDocWithStats({ compact: true, theme: { table: 'none' }, slides: [{ elements: [{ type: 'table', x: 0, y: 0, w: 200, h: 100, rows: [{ cells: [{ html: 'a' }] }] }] }] }) } catch (err) { threw = String(err) }
  ok(!threw, `a theme whose \`table\` is not an object does not stop the deck loading${threw ? ` (${threw})` : ''}`)

  // the review's reproduction: a picture kept at its own frame took the left column's id
  const rep = expandDocWithStats({ compact: true, slides: [{ layout: 'two-col', elements: [{ role: 'left', html: 'LEFT TEXT' }, { type: 'image', id: 'l2c-left', role: 'kicker', src: PNG }] }] })
  const rs = els(rep.doc.slides[0])
  const pic = rs.find((e) => e.type === 'image')
  ok(unique(rs) && rs.find((e) => e.id === 'l2c-left')?.html === 'LEFT TEXT' && pic?.id === 's1-image-4', `two-col: the left column keeps \`l2c-left\` and its text, the picture beside it gets a fresh id (${show(rs)})`)
  ok(rep.stats.notes.some((n) => n.path === '/slides/0/elements/1/id' && n.reason === "id `l2c-left` is already used on this slide by layout slot `l2c-left`, filled by the element written at /slides/0/elements/0 (a layout's elements and `like` furniture keep their ids), so this element is now `s1-image-4`"), `…and the report says so, on the picture (${rep.stats.notes.map((n) => n.reason).join(' | ')})`)
  ok(rs.filter((e) => e.id !== pic?.id).some((e) => e.html === 'LEFT TEXT'), 'deleting the picture (by its id, as the editor does) leaves LEFT TEXT')

  // every path an element keeps its own id on
  const paths: Array<[string, Obj]> = [
    ['an element set aside (a role the layout cannot place)', { layout: 'title-content', elements: [{ role: 'body', html: 'BODY' }, { type: 'image', id: 'ltc-body', role: 'aside', src: PNG, name: 'MINE' }] }],
    ['an element with no role', { layout: 'title-content', elements: [{ role: 'title', html: 'TITLE' }, { type: 'shape', shape: 'rect', id: 'ltc-title', name: 'MINE' }] }],
    ['an element with its own x y w h', { layout: 'title-content', elements: [{ role: 'title', html: 'TITLE' }, { role: 'title', id: 'ltc-title', x: 600, y: 500, w: 300, h: 60, html: 'MINE' }] }],
    ['a body stacked as `ltc-body-2`', { layout: 'title-content', elements: [{ role: 'body', html: 'B1' }, { role: 'body', html: 'B2' }, { type: 'image', id: 'ltc-body-2', src: PNG, name: 'MINE' }] }],
    // written first, the author's picture is still the one renamed: a stacked body is the layout's slot and keeps `ltc-body-2`
    ['a stack id the author wrote first', { layout: 'title-content', elements: [{ type: 'image', id: 'ltc-body-2', src: PNG, name: 'MINE' }, { role: 'body', html: 'B1' }, { role: 'body', html: 'B2' }] }],
    ['a frame layout\'s slot', { layout: 'stats', elements: [{ role: 'stat1', html: '40%' }, { type: 'chart', id: 'lst-stat1', role: 'stat9', name: 'MINE', option: {} }] }],
    ['two of the author\'s own, no layout', { elements: [{ id: 'dup', type: 'text', x: 0, y: 0, w: 100, h: 40, html: 'FIRST' }, { id: 'dup', type: 'text', x: 0, y: 100, w: 100, h: 40, html: 'MINE' }] }],
    ['an id the author wrote that a missing one is minted as', { elements: [{ type: 'text', x: 0, y: 0, w: 100, h: 40, html: 'FIRST' }, { id: 's1-text-0', type: 'text', x: 0, y: 100, w: 100, h: 40, html: 'MINE' }] }],
  ]
  for (const [what, slide] of paths) {
    const r = expandDocWithStats({ compact: true, slides: [slide] })
    const out = els(r.doc.slides[0])
    const m = out.find((e) => e.html === 'MINE' || e.name === 'MINE')
    const authored = (slide.elements as X[]).filter((e) => e.html || e.name).length
    const idNotes = r.stats.notes.filter((n) => n.path.endsWith('/id'))
    ok(unique(out) && !!m && idNotes.length === 1 && idNotes[0].reason.endsWith(`so this element is now \`${m.id}\``) && out.filter((e) => e.html || markerish(e)).length >= authored,
      `${what}: every id on the slide is one element's, the author's element is renamed and reported (${show(out)} | ${idNotes.map((n) => n.reason).join(' | ')})`)
  }
  function markerish(e: X) { return e.name === 'MINE' || e.name === 'FIRST' }

  // what names a renamed id: a frame's children follow the only frame; a
  // connector stays with the element that kept the id; morph is reported
  const refs = expandDocWithStats({ compact: true, slides: [
    { id: 'a', elements: [
      { id: 'box', type: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100 },
      { id: 'box', type: 'shape', shape: 'rect', x: 300, y: 0, w: 300, h: 300, layout: { dir: 'col', gap: 10, pad: [10, 10, 10, 10] } },
      { id: 'kid', type: 'text', parentId: 'box', x: 310, y: 10, w: 280, h: 50, html: 'In the frame' },
      { id: 'wire', type: 'shape', shape: 'line', x: 100, y: 50, w: 200, h: 1, from: { el: 'box' }, to: { el: 'kid' } }] },
    { id: 'b', elements: [{ id: 'box', type: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100 }] },
  ] })
  const ra = els(refs.doc.slides[0])
  const frame2 = ra.find((e) => isObj(e.layout))!
  const wire = ra.find((e) => e.id === 'wire')!
  ok(unique(ra) && frame2.id === 'a-shape-1' && ra.find((e) => e.id === 'kid')?.parentId === 'a-shape-1' && (wire.from as Obj).el === 'box' && (wire.to as Obj).el === 'kid',
    `two \`box\`es, the second a frame: the frame is renamed and its child follows it; the connector's end stays on the first \`box\` (${show(ra)}; kid in ${ra.find((e) => e.id === 'kid')?.parentId}, wire from ${(wire.from as Obj).el})`)
  const rn = refs.stats.notes.find((n) => n.path === '/slides/0/elements/1/id')?.reason ?? ''
  const wn = refs.stats.notes.filter((n) => n.path.startsWith('/slides/0/elements/3/')).map((n) => `${n.path}: ${n.reason}`).join(' | ')
  ok(rn === 'id `box` is already used on this slide by an element written before this one, so this element is now `a-shape-1`; it no longer morphs with `box` on other slides'
    && wn === '/slides/0/elements/3/from/el: `from.el` names `box`, which 2 elements on this slide had; it means the first of them the author wrote, the element written at /slides/0/elements/0, now `box`'
    && !refs.stats.notes.some((n) => n.path === '/slides/0/elements/2/parentId'),
  `the rename note says what changed and the morph; the connector end, with two candidates, says where it stayed; the child, with one frame to name, needs none (${rn} | ${wn})`)
  const both = expandDocWithStats({ compact: true, slides: [{ id: 'c', elements: [
    { id: 'fr', type: 'shape', shape: 'rect', x: 0, y: 0, w: 300, h: 300, layout: { dir: 'col', gap: 10, pad: [10, 10, 10, 10] } },
    { id: 'fr', type: 'shape', shape: 'rect', x: 400, y: 0, w: 300, h: 300, layout: { dir: 'col', gap: 10, pad: [10, 10, 10, 10] } },
    { id: 'k', type: 'text', parentId: 'fr', x: 10, y: 10, w: 200, h: 40, html: 'K' }] }] })
  const bs = els(both.doc.slides[0])
  ok(unique(bs) && bs.find((e) => e.id === 'k')?.parentId === 'fr' && bs[1].id === 'c-shape-1', `two frames named \`fr\`: which one a child meant cannot be told, so it stays in the first (${show(bs)})`)
  // one rule for every reference by id (FU-81): the layout's own elements, its
  // filled slots and `like` furniture keep their ids (the editor finds a slot
  // by its id); an author element carrying one is renamed. A reference the
  // author wrote means the first of the author's own elements with that id, in
  // the order written (a slot's content where it was written), and the
  // layout's only when the author has none; a frame child considers frames
  // only; one note when there were several
  const row = { type: 'shape', shape: 'rect', id: 'lst-row', x: 60, y: 520, w: 600, h: 120, layout: { dir: 'row', gap: 10, pad: [10, 10, 10, 10] } }
  const kids = [{ type: 'text', parentId: 'lst-row', x: 70, y: 530, w: 200, h: 40, html: 'KID A' }, { type: 'text', parentId: 'lst-row', x: 280, y: 530, w: 200, h: 40, html: 'KID B' }]
  const sr = expandDocWithStats({ compact: true, slides: [{ layout: 'stats', elements: [{ role: 'stat1', html: '40%' }, { role: 'stat2', html: '12' }, row, ...kids] }] })
  const so2 = els(sr.doc.slides[0])
  const mineRow = so2.find((e) => isObj(e.layout) && e.x === 60)!, layoutRow = so2.find((e) => isObj(e.layout) && e !== mineRow && !e.parentId)!
  const notesOf = (r: ReturnType<typeof expandDocWithStats>) => r.stats.notes.map((n) => `${n.path}: ${n.reason}`).join(' | ')
  const kidNote = (n: number) => ` | /slides/0/elements/${n}/parentId: \`parentId\` names \`lst-row\`, which 2 frames on this slide had; it means the first of them the author wrote, the element written at /slides/0/elements/2, now \`${mineRow.id}\``
  ok(unique(so2) && layoutRow.id === 'lst-row' && mineRow.id !== 'lst-row' && so2.filter((e) => e.parentId === mineRow.id).map((e) => e.html).join() === 'KID A,KID B'
    && so2.filter((e) => e.parentId === 'lst-row').map((e) => e.id).join() === 'lst-item1,lst-item2'
    && notesOf(sr) === `/slides/0/elements/2/id: id \`lst-row\` is already used on this slide by layout \`layout-stats\`'s \`lst-row\` (a layout's elements and \`like\` furniture keep their ids), so this element is now \`${mineRow.id}\`` + kidNote(3) + kidNote(4),
  `stats + an author frame \`lst-row\` with two children: the layout's row keeps its id and its stat columns; the author's frame is renamed and keeps its children; each note true (${show(so2)} | ${notesOf(sr)})`)
  const two = expandDocWithStats({ compact: true, slides: [{ layout: 'stats', elements: [{ role: 'stat1', html: '40%' }, row, { ...row, x: 700 }, ...kids] }] })
  const tw = els(two.doc.slides[0])
  const firstMine = tw.find((e) => isObj(e.layout) && e.x === 60)!, secondMine = tw.find((e) => isObj(e.layout) && e.x === 700)!
  ok(unique(tw) && firstMine.id !== 'lst-row' && secondMine.id !== 'lst-row' && tw.filter((e) => e.parentId === firstMine.id).length === 2 && tw.filter((e) => String(e.id).startsWith('lst-item')).every((e) => e.parentId === 'lst-row'),
    `two author frames \`lst-row\` beside the layout's: both renamed, the children go to the first written, the stat columns stay in the layout's row (${tw.map((e) => `${e.id}${e.parentId ? ' in ' + e.parentId : ''}`).join(', ')})`)
  const wired = expandDocWithStats({ compact: true, slides: [{ layout: 'two-col', comments: [{ id: 'c1', elementId: 'l2c-left', text: 'about the picture', author: 'a', ts: 1 }], elements: [{ role: 'left', html: 'LEFT' },
    { type: 'image', id: 'l2c-left', x: 600, y: 300, w: 100, h: 100, src: PNG }, { type: 'connector', from: { el: 'l2c-left' }, to: { el: 'l2c-title' } }] }] })
  const wo = els(wired.doc.slides[0]), wpic = wo.find((e) => e.type === 'image')!, conn = wo.find((e) => e.type === 'connector')!
  const wc = (wired.doc.slides[0] as unknown as Obj).comments as Obj[]
  ok(unique(wo) && wpic.id !== 'l2c-left' && (conn.from as Obj).el === 'l2c-left' && wo.find((e) => e.id === 'l2c-left')?.html === 'LEFT' && wc[0].elementId === 'l2c-left'
    && notesOf(wired).includes('/slides/0/elements/2/from/el: `from.el` names `l2c-left`, which 2 elements on this slide had; it means the first of them the author wrote, layout slot `l2c-left`, filled by the element written at /slides/0/elements/0, now `l2c-left`')
    && notesOf(wired).includes('/slides/0/comments/0/elementId: the comment names `l2c-left`, which 2 elements on this slide had; it means the first of them the author wrote, layout slot `l2c-left`, filled by the element written at /slides/0/elements/0, now `l2c-left`'),
  `two-col: the left column's content written first, then a picture \`l2c-left\`: the connector and the comment stay on the column, each with a note saying so (connector from ${(conn.from as Obj).el}, comment on ${wc[0].elementId}, picture ${wpic.id})`)
  // the picture written first: the slot keeps its id, the picture is renamed and keeps what names it
  const picFirst = expandDocWithStats({ compact: true, slides: [{ layout: 'two-col', comments: [{ id: 'c1', elementId: 'l2c-left', text: 'x', author: 'a', ts: 1 }], elements: [
    { type: 'image', id: 'l2c-left', x: 600, y: 300, w: 100, h: 100, src: PNG }, { role: 'left', html: 'LEFT' }, { type: 'connector', from: { el: 'l2c-left' }, to: { el: 'l2c-title' } }] }] })
  const po = els(picFirst.doc.slides[0]), pconn = po.find((e) => e.type === 'connector')!
  const ppic = po.find((e) => e.type === 'image')!
  ok(unique(po) && po.find((e) => e.id === 'l2c-left')?.html === 'LEFT' && ppic.id !== 'l2c-left' && (pconn.from as Obj).el === ppic.id && ((picFirst.doc.slides[0] as unknown as Obj).comments as Obj[])[0].elementId === ppic.id
    && picFirst.stats.notes.filter((n) => /\/(el|elementId)$/.test(n.path)).length === 2,
  `two-col: a picture \`l2c-left\` written before the left column's content is renamed (the slot keeps its id) and keeps the connector and the comment, each noted (${show(po)} | ${notesOf(picFirst)})`)
  // a layout frame's own children follow it, renamed or not
  ok(so2.filter((e) => String(e.id).startsWith('lst-item')).every((e) => e.parentId === layoutRow.id), 'the layout\'s stat columns stay in the layout\'s row')
  // an author element placed in a slot takes the slot's id: what names its own id follows it (it was left dangling)
  const roleRef = expandDocWithStats({ compact: true, slides: [{ layout: 'title-content', elements: [{ role: 'title', id: 'hd', html: 'T' }, { type: 'shape', shape: 'rect', id: 'dot', x: 10, y: 10, w: 10, h: 10 }, { type: 'connector', from: { el: 'dot' }, to: { el: 'hd' } }] }] })
  const rr = els(roleRef.doc.slides[0]), rconn = rr.find((e) => e.type === 'connector')!
  ok((rconn.to as Obj).el === 'ltc-title' && notesOf(roleRef) === '/slides/0/elements/0/id: id `hd` is now `ltc-title`, the id it takes in the layout slot it fills; 1 reference to `hd` follows it',
    `a connector to a role-placed title's own id \`hd\` follows it to \`ltc-title\`, with one note (to ${(rconn.to as Obj).el} | ${notesOf(roleRef)})`)
  // the round-2 review's repros, each by the one rule
  {
    const ex = (deck: Obj) => expandDocWithStats({ compact: true, ...deck })
    const ref = (r: ReturnType<typeof ex>, si = 0) => { const sl = r.doc.slides[si] as unknown as Obj; return { out: sl.elements as Obj[], comments: (sl.comments ?? []) as Obj[] } }
    const conn = (out: Obj[]) => out.find((e) => isObj(e.from))!
    const noteAt = (r: ReturnType<typeof ex>, path: string) => r.stats.notes.filter((n) => n.path === path).map((n) => n.reason)
    const stay = (id: string, n: number, at: string, now: string) => `names \`${id}\`, which ${n} elements on this slide had; it means the first of them the author wrote, ${at.startsWith('/') ? `the element written at ${at}` : at}, now \`${now}\``
    const slot = (id: string, at: string) => `layout slot \`${id}\`, filled by the element written at ${at}`
    // A: the title written with the slot's id, then a picture of that id: the line and the comment stay on the title
    const a = ex({ slides: [{ layout: 'title-content', comments: [{ id: 'c1', elementId: 'ltc-title', text: 'about title', author: 'a', ts: 1 }], elements: [
      { role: 'title', id: 'ltc-title', html: 'THE TITLE' }, { role: 'body', html: 'BODY' }, { type: 'image', id: 'ltc-title', x: 600, y: 300, w: 100, h: 100, src: PNG }, { type: 'connector', from: { el: 'ltc-title' }, to: { el: 'ltc-body' } }] }] })
    const ra = ref(a)
    ok(unique(ra.out) && ra.out.find((e) => e.id === 'ltc-title')?.html === 'THE TITLE' && (conn(ra.out).from as Obj).el === 'ltc-title' && ra.comments[0].elementId === 'ltc-title'
      && noteAt(a, '/slides/0/elements/3/from/el')[0] === '`from.el` ' + stay('ltc-title', 2, slot('ltc-title', '/slides/0/elements/0'), 'ltc-title') && noteAt(a, '/slides/0/comments/0/elementId')[0] === 'the comment ' + stay('ltc-title', 2, slot('ltc-title', '/slides/0/elements/0'), 'ltc-title'),
    `review 2, A: a title written as \`ltc-title\` and a picture \`ltc-title\`: the line and the comment stay on the title, each noted (${show(ra.out)} | ${notesOf(a)})`)
    const a4 = ex({ slides: [{ layout: 'title-content', elements: [{ role: 'body', html: 'B1' }, { role: 'body', id: 'ltc-body-2', html: 'B2' }, { type: 'shape', id: 'ltc-body-2', x: 0, y: 0, w: 10, h: 10 }, { type: 'connector', from: { el: 'ltc-body-2' }, to: { el: 'ltc-title' } }] }] })
    const r4 = ref(a4)
    ok(unique(r4.out) && r4.out.find((e) => e.id === 'ltc-body-2')?.html === 'B2' && (conn(r4.out).from as Obj).el === 'ltc-body-2' && noteAt(a4, '/slides/0/elements/3/from/el').length === 1,
      `review 2, A: a second body written as \`ltc-body-2\` beside a shape of that id: the line stays on the second body, noted (${show(r4.out)})`)
    const a17 = ex({ slides: [{ layout: 'two-col', comments: [{ id: 'c1', elementId: 'l2c-left', text: 'fix this column', author: 'a', ts: 1 }], elements: [
      { role: 'left', id: 'l2c-left', html: 'LEFT' }, { role: 'right', html: 'RIGHT' }, { type: 'image', id: 'l2c-left', x: 600, y: 300, w: 100, h: 100, src: PNG }] }] })
    const r17 = ref(a17)
    ok(unique(r17.out) && r17.comments[0].elementId === 'l2c-left' && r17.out.find((e) => e.id === 'l2c-left')?.html === 'LEFT' && noteAt(a17, '/slides/0/comments/0/elementId').length === 1,
      `review 2, A: the left column written as \`l2c-left\`, its comment, a picture \`l2c-left\`: the comment stays on the column, noted (${show(r17.out)})`)
    // B: a picture `lst-row` and a child of `lst-row`: the only frame of that id is the layout's row, so the child is in it (the picture is renamed: the row keeps its id)
    const b = ex({ slides: [{ layout: 'stats', elements: [{ role: 'stat1', html: '1' }, { type: 'image', id: 'lst-row', x: 600, y: 300, w: 100, h: 100, src: PNG }, { type: 'text', parentId: 'lst-row', html: 'INTO ROW', x: 50, y: 400, w: 100, h: 40 }] }] })
    const rb = ref(b), lrow = rb.out.find((e) => isObj(e.layout) && !e.parentId)!
    ok(unique(rb.out) && lrow.id === 'lst-row' && rb.out.find((e) => e.type === 'image')?.id !== 'lst-row' && rb.out.find((e) => e.html === 'INTO ROW')?.parentId === 'lst-row' && rb.out.find((e) => e.id === 'lst-item1')?.parentId === 'lst-row'
      && !noteAt(b, '/slides/0/elements/2/parentId').length && !b.stats.notes.some((n) => /follow/.test(n.reason)),
    `review 2, B: stats, a picture \`lst-row\` and a child of \`lst-row\`: the child is in the layout's row, the only frame of that id; no note claims it followed the picture (${show(rb.out)} | ${notesOf(b)})`)
    // finding 2: a slot's content with its own id, still used by another element
    const t12 = ex({ slides: [{ layout: 'title-content', elements: [{ role: 'title', id: 'hd', html: 'T' }, { type: 'shape', id: 'hd', x: 10, y: 10, w: 10, h: 10 }, { type: 'connector', from: { el: 'hd' }, to: { el: 'ltc-body' } }] }] })
    const r12 = ref(t12)
    ok((conn(r12.out).from as Obj).el === 'ltc-title' && r12.out.some((e) => e.id === 'hd' && e.type === 'shape') && noteAt(t12, '/slides/0/elements/2/from/el')[0] === '`from.el` ' + stay('hd', 2, slot('ltc-title', '/slides/0/elements/0'), 'ltc-title'),
      `review 2, finding 2: a title written as \`hd\`, then a shape \`hd\`, a line from \`hd\`: the line is on the title (written first), noted (${show(r12.out)} | ${notesOf(t12)})`)
    const t5 = ex({ slides: [{ layout: 'title-content', elements: [{ role: 'title', id: 'ltc-body', html: 'TITLE' }, { role: 'body', html: 'BODY' }, { type: 'shape', id: 'dot', x: 10, y: 10, w: 10, h: 10 }, { type: 'connector', from: { el: 'dot' }, to: { el: 'ltc-body' } }] }] })
    const r5 = ref(t5)
    ok((conn(r5.out).to as Obj).el === 'ltc-title' && noteAt(t5, '/slides/0/elements/3/to/el')[0] === '`to.el` ' + stay('ltc-body', 2, slot('ltc-title', '/slides/0/elements/0'), 'ltc-title'),
      `review 2, finding 2: a title written as \`ltc-body\` and the body: a line to \`ltc-body\` is on the title (written first), noted (${show(r5.out)} | ${notesOf(t5)})`)
    const furn = (id: string) => [{ type: 'shape', id: 'band', fill: '#EEEEEE', layout: { dir: 'row' }, x: 0, y: 0, w: 400, h: 40 }, { type: 'text', id: `${id}`, parentId: 'band', html: 'FOOT', x: 0, y: 0, w: 100, h: 40 }]
    const l1 = ex({ slides: [{ id: 'a', elements: furn('bandtxt') }, { id: 'b', elements: furn('bandtxt') },
      { id: 'd', like: 'a', layout: 'title-content', elements: [{ role: 'title', html: 'D' }, { role: 'body', id: 'band', html: 'BODY named band' }, { type: 'connector', from: { el: 'band' }, to: { el: 'ltc-title' } }] }] })
    const rl = ref(l1, 2)
    ok((conn(rl.out).from as Obj).el === 'ltc-body' && rl.out.find((e) => e.id === 'bandtxt')?.parentId === 'band' && noteAt(l1, '/slides/2/elements/2/from/el')[0] === '`from.el` ' + stay('band', 2, slot('ltc-body', '/slides/2/elements/1'), 'ltc-body'),
      `review 2, finding 2: \`like\` furniture \`band\` and a body written as \`band\`: the line is on the body, the author's, noted; the furniture keeps its own text (${show(rl.out)} | ${notesOf(l1)})`)
    // the two cases round 2 found resolved but not noted
    const t1b = ex({ slides: [{ layout: 'title-content', comments: [{ id: 'c1', elementId: 'ltc-title', text: 'x', author: 'a', ts: 1 }], elements: [
      { type: 'image', id: 'ltc-title', x: 600, y: 300, w: 100, h: 100, src: PNG }, { role: 'title', id: 'ltc-title', html: 'TITLE' }, { role: 'body', html: 'BODY' }, { type: 'connector', from: { el: 'ltc-title' }, to: { el: 'ltc-body' } }] }] })
    const r1b = ref(t1b)
    const pic1b = r1b.out.find((e) => e.type === 'image')!
    ok(unique(r1b.out) && r1b.out.find((e) => e.id === 'ltc-title')?.html === 'TITLE' && pic1b.id !== 'ltc-title' && (conn(r1b.out).from as Obj).el === pic1b.id && r1b.comments[0].elementId === pic1b.id
      && noteAt(t1b, '/slides/0/elements/3/from/el').length === 1 && noteAt(t1b, '/slides/0/comments/0/elementId').length === 1,
    `review 2, note: a picture \`ltc-title\` written before a title of that id is renamed (the slot keeps it) and keeps the line and the comment; both say so (${show(r1b.out)} | ${notesOf(t1b)})`)
    const t2 = ex({ slides: [{ layout: 'title-content', elements: [{ role: 'title', html: 'TITLE' }, { type: 'image', id: 'ltc-title', x: 600, y: 300, w: 100, h: 100, src: PNG }, { type: 'connector', from: { el: 'ltc-title' }, to: { el: 'ltc-body' } }] }] })
    const r2 = ref(t2)
    ok((conn(r2.out).from as Obj).el === 'ltc-title' && r2.out.find((e) => e.id === 'ltc-title')?.html === 'TITLE' && noteAt(t2, '/slides/0/elements/2/from/el')[0] === '`from.el` ' + stay('ltc-title', 2, slot('ltc-title', '/slides/0/elements/0'), 'ltc-title'),
      `review 2, note: a title placed by its role and a picture \`ltc-title\`: the line is on the title (written first), and says so (${show(r2.out)} | ${notesOf(t2)})`)
    // a chart's source is a reference by id too: it considers tables only
    const tb = ex({ slides: [{ elements: [{ type: 'shape', id: 'data', x: 0, y: 0, w: 10, h: 10 }, { type: 'table', id: 'data', x: 0, y: 100, w: 300, h: 100, rows: [{ cells: [{ html: 'a' }, { html: 'b' }] }, { cells: [{ html: '1' }, { html: '2' }] }] },
      { type: 'chart', x: 400, y: 0, w: 300, h: 200, option: {}, source: { tableId: 'data' } }] }] })
    const rt = ref(tb), table = rt.out.find((e) => e.type === 'table')!
    ok(unique(rt.out) && table.id !== 'data' && (rt.out.find((e) => e.type === 'chart')!.source as Obj).tableId === table.id && !noteAt(tb, '/slides/0/elements/2/source/tableId').length,
      `a chart's \`source.tableId\` names \`data\`, a shape and a table: it reads the table (the only table), renamed (${show(rt.out)})`)
  }
  // FU-81: the layout's own elements keep their ids; the editor finds slots by id
  {
    const ex = (deck: Obj) => expandDocWithStats({ compact: true, ...deck })
    const lay = (id: string) => builtinLayouts().find((l) => l.id === id)!
    const doc81 = ex({ slides: [
      { id: 'pa', layout: 'title-content', elements: [{ type: 'image', id: 'ltc-title', name: 'PIC', x: 900, y: 400, w: 100, h: 100, src: PNG }, { role: 'title', html: 'THE TITLE' }, { role: 'body', html: 'BODY' }] },
      { id: 'pb', layout: 'stats', elements: [{ type: 'shape', shape: 'rect', id: 'lst-row', name: 'MYFRAME', layout: { dir: 'row', gap: 8, pad: [8, 8, 8, 8] }, x: 100, y: 560, w: 600, h: 100 }, { type: 'text', parentId: 'lst-row', html: 'KID', x: 100, y: 560, w: 100, h: 40 }, { role: 'stat1', html: '1' }, { role: 'stat2', html: '2' }] },
      { id: 'pc', layout: 'two-col', elements: [{ type: 'shape', id: 'l2c-left', name: 'SHAPE', x: 900, y: 500, w: 50, h: 50 }, { role: 'left', html: 'LEFT' }, { role: 'right', html: 'RIGHT' }] }] })
    const named = ['PIC', 'MYFRAME', 'SHAPE'], own = ['layout-title-content', 'layout-stats', 'layout-two-col']
    const applied = doc81.doc.slides.map((sl, i) => [own[i], ...own.filter((x) => x !== own[i])].map((lid) => applyLayout(sl, lay(lid), layoutElementIds(doc81.doc)) as unknown as Obj[]))
    const kidOk = (out: Obj[]) => { const f = out.find((e) => e.name === 'MYFRAME'); return !!f && out.find((e) => e.html === 'KID')?.parentId === f.id }
    ok(applied.every((outs, i) => outs.every((out) => out.filter((e) => e.name === named[i]).length === 1)) && applied[1].every(kidOk),
      `Apply layout (the editor's applyLayout) on each of the three, its own layout and the other two: the picture, the author frame (with its child) and the shape all stay (${applied.map((outs, i) => outs.map((o) => o.filter((e) => e.name === named[i]).length).join('/')).join(', ')})`)
    // morph pairs by morphId || id: the title with the title on the slide before, the picture with nothing
    const m81 = ex({ slides: [{ id: 'ma', layout: 'title-content', elements: [{ role: 'title', html: 'Alpha' }, { role: 'body', html: 'x' }] },
      { id: 'mb', transition: 'morph', layout: 'title-content', elements: [{ type: 'image', id: 'ltc-title', x: 1300, y: 700, w: 100, h: 100, src: PNG }, { role: 'title', html: 'Beta' }, { role: 'body', html: 'y' }] }] })
    const mb = els(m81.doc.slides[1])
    const mn = m81.stats.notes.find((n) => n.path === '/slides/1/elements/0/id')?.reason ?? ''
    ok(mb.find((e) => morphKey(e as never) === 'ltc-title')?.html === 'Beta' && morphKey(mb.find((e) => e.type === 'image') as never) !== 'ltc-title'
      && mn === `id \`ltc-title\` is already used on this slide by layout slot \`ltc-title\`, filled by the element written at /slides/1/elements/1 (a layout's elements and \`like\` furniture keep their ids), so this element is now \`${mb.find((e) => e.type === 'image')!.id}\`; it no longer morphs with \`ltc-title\` on other slides`,
    `morph: the second slide's title keeps \`ltc-title\` and pairs with the first slide's title; the picture is renamed and its note says it no longer morphs (${mn})`)
    // a layout's own elements are never `like` furniture
    const st = (id: string, n: number, extra: Obj = {}) => ({ id, layout: 'stats', ...extra, elements: [{ role: 'title', html: 'T' + id }, ...Array.from({ length: n }, (_, k) => [{ role: `stat${k + 1}`, html: `${id}S${k + 1}` }, { role: `label${k + 1}`, html: `${id}L${k + 1}` }]).flat()] })
    const lk = ex({ slides: [st('a', 3), st('b', 3), st('c', 2, { like: 'b' })] })
    const lc = els(lk.doc.slides[2])
    ok(!lc.some((e) => String(e.id).startsWith('lst-item3') || String(e.id).startsWith('lst-stat3')) && lc.filter((e) => e.parentId === 'lst-row').length === 2 && !lk.stats.notes.length,
      `three stats, three stats, then two stats \`like\` the second: no third column comes as furniture (${show(lc)})`)
    // furniture whose frame was not copied (the slide has its own of that id) is on its own, with a note
    const fr = (extra: Obj = {}) => ({ id: 'footer', type: 'shape', shape: 'rect', layout: { dir: 'row', gap: 4, pad: [4, 4, 4, 4] }, x: 0, y: 650, w: 400, h: 50, ...extra })
    const kid = { id: 'pageno', type: 'text', parentId: 'footer', x: 0, y: 650, w: 100, h: 40, html: 'PAGE' }
    const fo = ex({ slides: [{ id: 'a', elements: [fr(), kid] }, { id: 'b', elements: [fr(), kid] }, { id: 'c', like: 'b', elements: [fr({ name: 'MINE', y: 100 }), { type: 'text', parentId: 'footer', x: 0, y: 100, w: 100, h: 40, html: 'MY KID' }] }] })
    const fc = els(fo.doc.slides[2])
    ok(fc.find((e) => e.id === 'pageno')?.parentId === undefined && fc.find((e) => e.html === 'MY KID')?.parentId === 'footer' && fc.find((e) => e.id === 'footer')?.name === 'MINE'
      && fo.stats.notes.map((n) => `${n.path}: ${n.reason}`).join(' | ') === "/slides/2/like: slide `b` (`like`)'s `pageno` sat in frame `footer` there, which is not copied here (this slide has its own `footer`), so it is placed on its own",
    `furniture whose frame the slide replaces with its own: placed on its own, with a note; the slide's own child stays in its own frame (${show(fc)} | ${fo.stats.notes.map((n) => n.reason).join(' | ')})`)
    const lf = ex({ slides: [{ id: 'a', elements: [fr({ id: 'lst-row' }), { ...kid, parentId: 'lst-row' }] }, { id: 'b', elements: [fr({ id: 'lst-row' }), { ...kid, parentId: 'lst-row' }] }, { id: 'c', like: 'b', layout: 'stats', elements: [{ role: 'stat1', html: '1' }] }] })
    const lfc = els(lf.doc.slides[2])
    ok(lfc.find((e) => e.id === 'pageno')?.parentId === undefined && lfc.filter((e) => e.parentId === 'lst-row').every((e) => String(e.id).startsWith('lst-item')) && lf.stats.notes.some((n) => n.path === '/slides/2/like' && /`pageno` sat in frame `lst-row` there/.test(n.reason)),
      `furniture whose frame is a layout's id on the slide: placed on its own, never in the layout's row (${show(lfc)})`)
    // the source's own elements that its layout displaced, and the second of two the author wrote with one id, are not furniture
    const sd = ex({ slides: [{ id: 'a', elements: [{ id: 'ltc-title', type: 'shape', x: 0, y: 0, w: 10, h: 10, name: 'A' }, { id: 'logo', type: 'shape', x: 0, y: 0, w: 10, h: 10, name: 'LOGO-A' }] },
      { id: 'b', layout: 'title-content', elements: [{ id: 'ltc-title', type: 'shape', x: 0, y: 0, w: 10, h: 10, name: 'DISPLACED' }, { id: 'logo', type: 'shape', x: 0, y: 0, w: 10, h: 10, name: 'LOGO-1' }, { id: 'logo', type: 'shape', x: 50, y: 0, w: 10, h: 10, name: 'LOGO-2' }, { role: 'title', html: 'B' }] },
      { id: 'c', like: 'b', elements: [{ type: 'text', x: 0, y: 300, w: 300, h: 40, html: 'C' }] }] })
    const sc = els(sd.doc.slides[2])
    ok(sc.filter((e) => e.name).map((e) => `${e.id}=${e.name}`).join() === 'logo=LOGO-1' && unique(sc),
      `\`like\` a slide whose layout displaced an author element: that element and the layout's are not furniture, and of two \`logo\`s only the one that kept the id comes (${show(sc)})`)
    // a reference never names its own element
    const self = ex({ slides: [{ id: 's', elements: [{ id: 'w', type: 'connector', from: { el: 'w' }, to: { el: 'q' } }, { id: 'q', type: 'shape', x: 0, y: 0, w: 10, h: 10 }, { id: 'w', type: 'shape', x: 100, y: 0, w: 10, h: 10, name: 'OTHER' }] }] })
    const so = els(self.doc.slides[0]), other = so.find((e) => e.name === 'OTHER')!
    ok(((so[0].from as Obj).el) === other.id && other.id !== 'w' && !self.stats.notes.some((n) => n.path === '/slides/0/elements/0/from/el'),
      `a connector \`w\` from \`w\`: it never names itself, so it names the other \`w\` (renamed \`${other.id}\`), the only candidate, with no note`)
    // a stacked `<slot>-2` gives way to a layout element the layout itself names `<slot>-2`
    const cl = { id: 'cl', name: 'C', background: '#FFFFFF', transition: 'fade', notes: '', elements: [{ id: 'body', type: 'text', role: 'body', x: 0, y: 0, w: 500, h: 200, html: '' }, { id: 'body-2', name: 'OWN', type: 'shape', shape: 'rect', fill: '#EEEEEE', x: 0, y: 300, w: 10, h: 10 }] }
    const sk = ex({ layouts: [cl], slides: [{ id: 's', layout: 'cl', elements: [{ role: 'body', html: 'B1' }, { role: 'body', html: 'B2' }] }] })
    const ko = els(sk.doc.slides[0]), b2 = ko.find((e) => e.html === 'B2')!
    ok(unique(ko) && ko.find((e) => e.id === 'body-2')?.name === 'OWN' && b2.id !== 'body-2' && sk.stats.stacks[0]?.ids.join() === `body,${b2.id}`
      && sk.stats.notes.some((n) => n.path === '/slides/0/elements/1/id' && n.reason === `layout \`cl\`'s \`body-2\` keeps the id \`body-2\`; layout slot \`body-2\`, filled by the element written at /slides/0/elements/1, is now \`${b2.id}\``),
    `a deck layout's own \`body-2\` keeps its id beside a second body stacked under \`body\`; the stack's report follows the renamed body (${show(ko)} | ${sk.stats.notes.map((n) => n.reason).join(' | ')})`)
    // a slot's own id note, when the reference had a choice, says so
    const t12 = ex({ slides: [{ layout: 'title-content', elements: [{ role: 'title', id: 'hd', html: 'T' }, { type: 'shape', id: 'hd', x: 10, y: 10, w: 10, h: 10 }, { type: 'connector', from: { el: 'hd' }, to: { el: 'ltc-body' } }] }] })
    const hn = t12.stats.notes.find((n) => n.path === '/slides/0/elements/0/id')?.reason
    ok(hn === 'id `hd` is now `ltc-title`, the id it takes in the layout slot it fills; 1 reference to `hd` names it as the first of several elements written with that id, as its note says',
      `the slot's note, when the reference to the id it was given had a choice, does not claim it simply follows (${hn})`)
  }
  const roleQuiet = expandDocWithStats({ compact: true, slides: [{ layout: 'title-content', elements: [{ role: 'title', id: 'hd', html: 'T' }] }] })
  ok(!roleQuiet.stats.notes.length, 'a role-placed element with its own id and nothing naming it: no note')

  // two copies of one component under one id: the second is its own group
  // (one group would select and move as one), its members named from it
  const main = [
    { id: 'cf', type: 'shape', shape: 'rect', x: 0, y: 0, w: 300, h: 200, groupId: 'gm', layout: { dir: 'col', gap: 8, pad: [8, 8, 8, 8] }, component: { id: 'card', key: 'frame', main: true } },
    { id: 'ct', type: 'text', parentId: 'cf', x: 8, y: 8, w: 284, h: 40, html: 'Card', groupId: 'gm', component: { id: 'card', key: 'title', main: true } }]
  const uses = expandDocWithStats({ compact: true, slides: [{ id: 'm', elements: main }, { id: 'u', elements: [{ use: 'card', id: 'k', x: 0, y: 0 }, { use: 'card', id: 'k', x: 400, y: 0 }, { type: 'shape', shape: 'rect', x: 0, y: 500, w: 50, h: 50, groupId: 'g' }, { use: 'card', id: 'g', x: 0, y: 300 }] }] })
  const us2 = els(uses.doc.slides[1])
  const groupOf = (id: string) => us2.filter((e) => e.groupId === us2.find((x) => x.id === id)?.groupId).map((e) => e.id).join()
  ok(unique(us2) && us2.map((e) => e.id).join() === 'k-frame,k-title,u-use-1-frame,u-use-1-title,u-shape-2,u-use-3-frame,u-use-3-title' && groupOf('k-frame') === 'k-frame,k-title' && groupOf('u-use-1-frame') === 'u-use-1-frame,u-use-1-title'
    && groupOf('u-shape-2') === 'u-shape-2' && us2[3].parentId === 'u-use-1-frame' && uses.stats.notes.filter((n) => n.path.endsWith('/id')).map((n) => n.reason).join(' | ') === '`k` already groups other elements on this slide, so this copy is grouped as `u-use-1` and its members are named from it | `g` already groups other elements on this slide, so this copy is grouped as `u-use-3` and its members are named from it',
  `two \`use\`s with one id, and a \`use\` named like an author's group: each copy is its own group, reported (${us2.map((e) => `${e.id}/${e.groupId ?? '-'}`).join(', ')})`)
  // a copy member renamed beside an author frame of that id: the copy's title follows its own frame
  const besideFrame = expandDocWithStats({ compact: true, slides: [{ id: 'm', elements: main }, { id: 'v', elements: [{ id: 'k-frame', type: 'shape', shape: 'rect', x: 600, y: 0, w: 200, h: 200, layout: { dir: 'col', gap: 8, pad: [8, 8, 8, 8] } }, { use: 'card', id: 'k', x: 0, y: 0 }] }] })
  const bf = els(besideFrame.doc.slides[1])
  ok(unique(bf) && bf[0].id === 'k-frame' && bf[1].id === 'v-shape-1' && bf[2].id === 'k-title' && bf[2].parentId === 'v-shape-1',
    `a copy's frame renamed beside an author frame of that id: the copy's title stays in the copy's frame (${bf.map((e) => `${e.id}${e.parentId ? ' in ' + e.parentId : ''}`).join(', ')})`)
  // a renamed text that asked to be fitted is fitted under its new id; a stack follows its renamed member
  const fitted = expandDocWithStats({ compact: true, slides: [{ layout: 'title-content', elements: [{ role: 'title', html: 'T' }, { id: 'ltc-title', type: 'text', x: 0, y: 600, w: 400, html: 'MINE' }] }] })
  const fo = els(fitted.doc.slides[0]), fm = fo.find((e) => e.html === 'MINE')!
  ok(fm.id !== 'ltc-title' && fitted.stats.autoHeight.some((a) => a.id === fm.id) && !fitted.stats.autoHeight.some((a) => a.id === 'ltc-title'), `a renamed text with no h is listed for fitting by its new id, and the slot is not (${JSON.stringify(fitted.stats.autoHeight)})`)
  const lay2 = { id: 'twoish', background: '#FFFFFF', transition: 'fade', notes: '', elements: [
    { id: 'x-2', type: 'text', role: 'kicker', x: 0, y: 0, w: 600, h: 60, html: '' },
    { id: 'x', type: 'text', role: 'body', x: 0, y: 100, w: 600, h: 400, html: '' }] }
  const st = expandDocWithStats({ compact: true, layouts: [lay2], slides: [{ layout: 'twoish', elements: [{ role: 'kicker', html: 'K' }, { role: 'body', html: 'B1' }, { role: 'body', html: 'B2' }] }] })
  const so = els(st.doc.slides[0]), b2 = so.find((e) => e.html === 'B2')!
  ok(unique(so) && so.find((e) => e.id === 'x-2')?.html === 'K' && st.stats.stacks[0]?.ids.join() === `x,${b2.id}` && st.stats.autoHeight.some((a) => a.id === b2.id),
    `a deck layout with an element \`x-2\` beside a stack on \`x\`: the second body is renamed, and the stack and the fitting list name it (${show(so)}; stack ${st.stats.stacks[0]?.ids.join()})`)

  // wording
  const svg = expandDocWithStats({ compact: true, slides: [{ layout: 'title-content', elements: [{ type: 'svg', role: 'title', markup: '<svg xmlns="http://www.w3.org/2000/svg"/>' }, { type: 'svg', role: 'aside', markup: '<svg xmlns="http://www.w3.org/2000/svg"/>' }] }] })
  ok(svg.stats.notes.length === 2 && svg.stats.notes.every((n) => /an SVG element cannot fill the/.test(n.reason) && !/\ba svg\b/i.test(n.reason)), `notes say "an SVG element" (${svg.stats.notes.map((n) => n.reason).join(' | ')})`)
  const leftChart = expandDocWithStats({ compact: true, slides: [{ layout: 'two-col', elements: [{ type: 'chart', role: 'left', option: {} }, { type: 'chart', role: 'right', option: {} }, { role: 'right', html: 'R' }] }] })
  ok(leftChart.stats.notes.length === 2 && leftChart.stats.notes[0].reason === 'layout: a chart element cannot fill the `left` slot of `layout-two-col`; placed at the default frame' && /cannot fill the `right` slot/.test(leftChart.stats.notes[1].reason),
    `a chart written as \`left\` is said not to fill the \`left\` slot, not "the \`body\` slot" (${leftChart.stats.notes.map((n) => n.reason).join(' | ')})`)

}

console.log('\na text\'s html that is not text: a number is its digits, null is empty, anything else is left out, each with one note (FU-72)\n')
{
  // a role-placed text whose html was null, a number, an object or true threw
  // (textHasContent read it as a string), and loadDoc answered with a stack trace
  const run = (doc: Obj) => { try { return expandDocWithStats(doc) } catch (err) { return String(err) } }
  const show = (s: Slide) => els(s).map((e) => `${e.id}=${JSON.stringify(e.html)}`).join(' ')
  const want: [unknown, string, RegExp][] = [
    [null, '', /^`html` is null: an empty text$/],
    [3, '3', /^`html` is the number 3; it is written as the text "3"$/],
    [{}, '', /^`html` must be text, not an object; it is left out \(an empty text\)$/],
    [true, '', /^`html` must be text, not true; it is left out \(an empty text\)$/],
  ]
  for (const [v, html, reason] of want) {
    const tc = run({ compact: true, slides: [{ layout: 'title-content', elements: [{ role: 'title', html: v }, { role: 'body', html: 'Body' }] }] })
    ok(typeof tc !== 'string' && text(tc.doc.slides[0], 'ltc-title')?.html === html && text(tc.doc.slides[0], 'ltc-title')?.placeholder === 'Click to add title' && text(tc.doc.slides[0], 'ltc-body')?.html === 'Body'
      && tc.stats.notes.length === 1 && tc.stats.notes[0].path === '/slides/0/elements/0/html' && reason.test(tc.stats.notes[0].reason),
    `title-content, \`html: ${JSON.stringify(v)}\` on the title: expands, the title is ${JSON.stringify(html)} with its prompt, the body is intact, one note at the html (${typeof tc === 'string' ? tc : `${show(tc.doc.slides[0])} | ${tc.stats.notes.map((n) => `${n.path}: ${n.reason}`).join(' | ')}`})`)
    const st = run({ compact: true, slides: [{ layout: 'stats', elements: [{ role: 'stat1', html: v }, { role: 'stat2', html: '12' }, { role: 'label2', html: 'Users' }] }] })
    ok(typeof st !== 'string' && text(st.doc.slides[0], 'lst-stat2')?.html === '12' && text(st.doc.slides[0], 'lst-label2')?.html === 'Users' && (html ? text(st.doc.slides[0], 'lst-stat1')?.html === html : !text(st.doc.slides[0], 'lst-stat1'))
      && st.stats.notes.filter((n) => n.path === '/slides/0/elements/0/html').length === 1,
    `stats, \`html: ${JSON.stringify(v)}\` on stat1: expands, the second stat is intact, one note (${typeof st === 'string' ? st : show(st.doc.slides[0])})`)
    const free = run({ compact: true, slides: [{ elements: [{ type: 'text', x: 0, y: 0, w: 300, h: 60, html: v }, { type: 'text', x: 0, y: 100, w: 300, h: 60, html: 'Kept' }] }] })
    ok(typeof free !== 'string' && els(free.doc.slides[0]).map((e) => e.html).join('|') === `${html}|Kept` && free.stats.notes.length === 1 && free.stats.notes[0].path === '/slides/0/elements/0/html',
      `a free text with \`html: ${JSON.stringify(v)}\` is ${JSON.stringify(html)}, with one note (${typeof free === 'string' ? free : show(free.doc.slides[0])})`)
  }
  for (const v of [null, 3, {}, true, [], false]) {
    const md = run({ compact: true, slides: [{ layout: 'title-content', elements: [{ role: 'title', md: v }, { role: 'body', html: 'Body' }] }] })
    ok(typeof md !== 'string' && text(md.doc.slides[0], 'ltc-title')?.html === (v === 3 ? '3' : '') && text(md.doc.slides[0], 'ltc-body')?.html === 'Body' && md.stats.notes.length === 1 && md.stats.notes[0].path === '/slides/0/elements/0/md',
      `\`md: ${JSON.stringify(v)}\` on the title: one note at the md, the body intact (${typeof md === 'string' ? md : md.stats.notes.map((n) => n.reason).join(' | ')})`)
    const tx = run({ compact: true, slides: [{ layout: 'title-content', elements: [{ role: 'title', html: 'T', text: v }, { role: 'body', html: 'Body' }] }] })
    ok(typeof tx !== 'string' && text(tx.doc.slides[0], 'ltc-title')?.html === 'T' && !('text' in text(tx.doc.slides[0], 'ltc-title')!) && tx.stats.notes.length === 1 && tx.stats.notes[0].path === '/slides/0/elements/0/text',
      `\`text: ${JSON.stringify(v)}\` beside the html is left out, with one note (it was dropped with none) (${typeof tx === 'string' ? tx : tx.stats.notes.map((n) => n.reason).join(' | ')})`)
  }
  // beside a string in the other key, the wrong-typed one gives way to it
  const mix = run({ compact: true, slides: [{ layout: 'title-content', elements: [{ role: 'title', html: null, md: '**M**' }, { role: 'body', html: 'B', md: {} }] }] })
  ok(typeof mix !== 'string' && text(mix.doc.slides[0], 'ltc-title')?.html === '<b>M</b>' && text(mix.doc.slides[0], 'ltc-body')?.html === 'B'
    && mix.stats.notes.map((n) => `${n.path}: ${n.reason}`).join(' | ') === '/slides/0/elements/0/html: `html` is null, not text; the `md` beside it is used | /slides/0/elements/1/md: `md` is an object, not text; the `html` beside it is used',
  `\`html: null\` beside an md string, and \`md: {}\` beside an html string: the string is used, one note each (${typeof mix === 'string' ? mix : mix.stats.notes.map((n) => n.reason).join(' | ')})`)
  // both keys are taken as text first, then one wins: every note is true of the result (round-1 review)
  const both2 = (title: Obj) => run({ compact: true, slides: [{ layout: 'title-content', elements: [{ role: 'title', ...title }, { role: 'body', html: 'Body' }] }] })
  const said = (r: ReturnType<typeof run>) => typeof r === 'string' ? r : r.stats.notes.map((n) => `${n.path.replace('/slides/0/elements/0/', '')}: ${n.reason}`).join(' | ')
  const nm = both2({ html: null, md: 5 })
  ok(typeof nm !== 'string' && text(nm.doc.slides[0], 'ltc-title')?.html === '5' && said(nm) === 'html: `html` is null, not text; the `md` beside it is used | md: `md` is the number 5; it is written as the text "5"',
    `\`html: null, md: 5\`: the title is "5", and both notes say so (${typeof nm === 'string' ? nm : text(nm.doc.slides[0], 'ltc-title')?.html} | ${said(nm)})`)
  for (const v of [true, false, {}, []]) {
    const r = both2({ html: v, md: 5 })
    ok(typeof r !== 'string' && text(r.doc.slides[0], 'ltc-title')?.html === '5' && said(r).startsWith(`html: \`html\` is ${v === true ? 'true' : v === false ? 'false' : Array.isArray(v) ? 'a list' : 'an object'}, not text; the \`md\` beside it is used | md: `),
      `\`html: ${JSON.stringify(v)}, md: 5\`: the title is "5" and the html note says the md is used (${said(r)})`)
  }
  const numStr = both2({ html: 7, md: '**M**' }), strNum = both2({ html: 'H', md: 7 })
  ok(typeof numStr !== 'string' && text(numStr.doc.slides[0], 'ltc-title')?.html === '<b>M</b>' && said(numStr) === 'html: `html` is the number 7; the `md` beside it is used'
    && typeof strNum !== 'string' && text(strNum.doc.slides[0], 'ltc-title')?.html === 'H' && said(strNum) === 'md: `md` is the number 7; the `html` beside it is used',
  `a string beats a number, whichever key: \`html: 7, md: "**M**"\` is M, \`html: "H", md: 7\` is H, each note true (${said(numStr)} | ${said(strNum)})`)
  const overBoth = run({ compact: true, slides: [{ id: 'm', elements: [{ id: 'cf', type: 'text', x: 0, y: 0, w: 300, h: 60, html: 'Card', component: { id: 'card', key: 'title', main: true } }] },
    { id: 'u', elements: [{ html: null, md: 5 }, { html: true, md: 5 }, { html: {}, md: null }].map((t, i) => ({ use: 'card', id: `q${i}`, x: 0, y: i * 100, over: { title: t } })) }] })
  ok(typeof overBoth !== 'string' && els(overBoth.doc.slides[1]).map((e) => `${e.id}=${e.html}`).join() === 'q0-title=5,q1-title=5,q2-title='
    && overBoth.stats.notes.map((n) => n.reason).join(' | ') === '`html` is null, not text; the `md` beside it is used | `md` is the number 5; it is written as the text "5" | `html` is true, not text; the `md` beside it is used | `md` is the number 5; it is written as the text "5" | `html` must be text, not an object; it is left out (an empty text) | `md` is null: an empty text',
  `in a copy's \`over\` the same: null+5 and true+5 are "5", {}+null is empty, each note true (${typeof overBoth === 'string' ? overBoth : `${show(overBoth.doc.slides[1])} | ${overBoth.stats.notes.map((n) => n.reason).join(' | ')}`})`)
  // a component copy's override: a number is its digits, null empties the member, an object leaves the component's text
  const main = [{ id: 'cf', type: 'text', x: 0, y: 0, w: 300, h: 60, html: 'Card', component: { id: 'card', key: 'title', main: true } }]
  const over = run({ compact: true, slides: [{ id: 'm', elements: main }, { id: 'u', elements: [3, null, {}].map((v, i) => ({ use: 'card', id: `k${i}`, x: 0, y: i * 100, over: { title: { html: v } } })) }] })
  ok(typeof over !== 'string' && els(over.doc.slides[1]).map((e) => `${e.id}=${e.html}`).join() === 'k0-title=3,k1-title=,k2-title=Card'
    && over.stats.notes.map((n) => n.path).join() === '/slides/1/elements/0/over/title/html,/slides/1/elements/1/over/title/html,/slides/1/elements/2/over/title/html' && /the component's own text stays/.test(over.stats.notes[2].reason),
  `\`over: { title: { html } }\` with 3, null and {}: "3", empty, and the component's own text, one note each (${typeof over === 'string' ? over : show(over.doc.slides[1])})`)
}

console.log('\nlayouts decks are made of: stats, big number, timeline, chart + figures (AI-09)\n')
{
  type X = Obj & { themeRefs?: Record<string, string> }
  const S = { width: 1280, height: 720 }
  ok(['stats', 'statistics', 'big-number', 'big-stat', 'timeline', 'roadmap', 'chart-figures', 'chart'].every((n) => !!findLayout(n, { size: S })), 'the four load by name and by alias (statistics, big-stat, roadmap, chart)')
  for (const size of [undefined, S, { width: 1024, height: 768 }]) {
    const moved = builtinLayouts(size).filter((l) => layoutSlide(JSON.parse(JSON.stringify(l))))
    ok(!moved.length, `at ${size ? size.width + '×' + size.height : 'the base size'} every built-in is already laid out: the derive pass moves nothing${moved.length ? ' (' + moved.map((l) => l.id).join() + ')' : ''}`)
  }
  const deck = (slides: unknown[]) => expandDocWithStats({ compact: true, theme: { background: '#101820', color: '#F5F7FA', accent: '#FF9E8A' }, slides })
  const at = (sl: Slide, id: string) => sl.elements.find((e) => e.id === id) as unknown as X | undefined
  const right = (e?: X) => (e ? (e.x as number) + (e.w as number) : NaN)
  const near = (a: number, b: number) => Math.abs(a - b) < 1

  // stats: three, then two — the row reflows, no hole
  const st = deck([
    { layout: 'stats', elements: [{ role: 'title', html: 'Q3' }, { role: 'stat1', html: '40%' }, { role: 'label1', html: 'faster' }, { role: 'stat2', html: '3×' }, { role: 'label2', html: 'reach' }, { role: 'stat3', html: '99.9' }, { role: 'label3', html: 'uptime' }] },
    { layout: 'stats', elements: [{ role: 'title', html: 'Two' }, { role: 'stat1', html: '1' }, { role: 'label1', html: 'a' }, { role: 'stat2', html: '2' }, { role: 'label2', html: 'b' }] },
  ])
  const [s3, s2] = st.doc.slides
  ok(at(s3, 'lst-stat1')?.html === '40%' && at(s3, 'lst-label3')?.html === 'uptime' && at(s3, 'lst-title')?.html === 'Q3', 'stats: every stat and label lands in its slot')
  const row2 = at(s2, 'lst-row')!
  ok(!at(s2, 'lst-item3') && !at(s2, 'lst-stat3') && near(right(at(s2, 'lst-item2')), right(row2)) && near(at(s2, 'lst-item1')!.w as number, at(s2, 'lst-item2')!.w as number), `stats without stat3: the third item is gone and the two that remain fill the row (right edge ${right(at(s2, 'lst-item2'))} = ${right(row2)})`)
  ok(near(at(s2, 'lst-stat2')!.x as number, at(s2, 'lst-item2')!.x as number), 'the stat inside the item moved with it')

  // timeline: omit step4
  const tl = deck([{ layout: 'roadmap', elements: [{ role: 'title', html: 'Plan' }, ...[1, 2, 3].flatMap((i) => [{ role: `step${i}`, html: `Q${i}` }, { role: `stepbody${i}`, md: `Ship **${i}**` }])] }]).doc.slides[0]
  ok(!at(tl, 'ltl-item4') && !at(tl, 'ltl-tick4') && near(right(at(tl, 'ltl-item3')), right(at(tl, 'ltl-row'))), 'timeline without step4: no fourth column, the three steps span the row')
  ok(at(tl, 'ltl-step3')?.html === 'Q3' && /<b>3<\/b>|<strong>3<\/strong>/.test(String(at(tl, 'ltl-stepbody3')?.html)), 'each step and its text in its column (markdown converted)')

  // big number: only the figure and a caption — the column re-centres
  const bn = deck([{ layout: 'big-number', elements: [{ role: 'figure', html: '87%' }, { role: 'caption', html: 'of teams' }] }]).doc.slides[0]
  const col = at(bn, 'lbn-col')!, fig = at(bn, 'lbn-figure')!, cap = at(bn, 'lbn-caption')!
  const top = (fig.y as number) - (col.y as number), bottom = (col.y as number) + (col.h as number) - ((cap.y as number) + (cap.h as number))
  ok(!at(bn, 'lbn-kicker') && !at(bn, 'lbn-body') && near(top, bottom), `big number without kicker and body: the figure and caption sit centred in the column (${top} above, ${bottom} below)`)

  // chart + figures: a chart (or a table) takes the chart slot
  const chart = { type: 'chart', role: 'chart', option: { xAxis: { type: 'category', data: ['a', 'b'] }, yAxis: { type: 'value' }, series: [{ type: 'bar', data: [1, 2] }] } }
  const cf = deck([
    { layout: 'chart', elements: [{ role: 'title', html: 'Growth' }, chart, { role: 'stat1', html: '+12%' }, { role: 'label1', html: 'MoM' }] },
    { layout: 'chart-figures', elements: [{ type: 'table', role: 'chart', columns: [{ w: 1 }], rows: [{ cells: [{ html: 'x' }] }] }] },
  ])
  const ref = findLayout('chart-figures', { size: S })!
  const placedChart = at(cf.doc.slides[0], 'lcf-chart')!
  ok(placedChart.type === 'chart' && frame(placedChart as unknown as SlideElement) === frame(ref.elements.find((e) => e.id === 'lcf-chart')) && (placedChart.option as Obj)?.series !== undefined, 'chart + figures: a chart with role "chart" REPLACES the chart slot, on its frame and id')
  ok(at(cf.doc.slides[1], 'lcf-chart')?.type === 'table', 'a table fills the chart slot the same way')
  ok(!at(cf.doc.slides[0], 'lcf-item2') && !at(cf.doc.slides[0], 'lcf-item3') && near(at(cf.doc.slides[0], 'lcf-item1')!.h as number, at(cf.doc.slides[0], 'lcf-col')!.h as number), 'one figure: the figure column gives it the whole height')
  ok(cf.stats.notes.length === 0 && st.stats.notes.length === 0 && tl.elements.length > 0, 'none of these needed a note')

  // the layouts' own type holds realistic content at every deck size (the
  // browser rig measures it on the canvas; this pins the arithmetic). DejaVu
  // Sans Bold, the widest common face, sets "1,234,567" at 5.63 em
  // ("€482,900" at 5.25); a step label is two lines of its own size
  const sizes = [undefined, S, { width: 1920, height: 1080 }, { width: 1024, height: 768 }, { width: 960, height: 540 }]
  const wide: string[] = [], short: string[] = []
  for (const size of sizes) for (const l of builtinLayouts(size)) for (const e of l.elements as unknown as X[]) {
    const tag = `${size ? size.width + '×' + size.height : 'base'} ${e.id}`
    if (/^(lst|lcf)-stat\d$|^lbn-figure$/.test(e.id as string) && (e.fontSize as number) * 5.63 > (e.w as number)) wide.push(`${tag} ${e.fontSize}px in ${e.w}`)
    if (/^ltl-step\d$/.test(e.id as string) && (e.h as number) < 2 * (e.fontSize as number) * (e.lineHeight as number)) short.push(`${tag} h ${e.h}`)
  }
  ok(!wide.length, `a nine-character figure fits on one line in every stat and figure slot, at five deck sizes${wide.length ? ' (too narrow: ' + wide.join(', ') + ')' : ''}`)
  ok(!short.length, `every Timeline step box holds two lines of its label at its own size${short.length ? ' (too short: ' + short.join(', ') + ')' : ''}`)

  // a second figure for one slot stacks in the slot's place: under it, above its label
  const twice = deck([{ layout: 'chart-figures', elements: [{ role: 'stat1', html: '1' }, { role: 'label1', html: 'L1' }, { role: 'stat1', html: '2' }] }])
  const [f1, f2, lb] = ['lcf-stat1', 'lcf-stat1-2', 'lcf-label1'].map((id) => at(twice.doc.slides[0], id)!)
  const order = twice.doc.slides[0].elements.map((e) => e.id)
  ok(f1?.html === '1' && f2?.html === '2' && lb?.html === 'L1' && f2.parentId === 'lcf-item1' && (f2.y as number) >= (f1.y as number) + (f1.h as number) && (lb.y as number) >= (f2.y as number) + (f2.h as number)
    && order.indexOf('lcf-stat1-2') === order.indexOf('lcf-stat1') + 1 && (f2.h as number) === (f1.h as number),
  `a second stat1 in Chart + figures sits in the first item right under the first, above label1, each a figure's height (y ${f1.y}, ${f2.y}, ${lb.y})`)
  ok(twice.stats.stacks.length === 1 && /restack[\s\S]*if \(!el \|\| el\.parentId\) continue/.test(read('slides/src/compactload.ts')), 'the stack is reported, and the loader\'s restack leaves a frame\'s children to the frame')

  // only a WHOLE item goes when it is empty; an empty slot inside a kept item stays
  const part = deck([{ layout: 'stats', elements: [{ role: 'stat1', html: '1' }, { role: 'stat2', html: '2' }, { role: 'label2', html: 'b' }] }]).doc.slides[0]
  ok(!!at(part, 'lst-label1') && at(part, 'lst-label1')!.html === '' && !at(part, 'lst-item3') && near(at(part, 'lst-label1')!.y as number, at(part, 'lst-label2')!.y as number),
    'stats with stat1 but no label1: the empty label stays (its prompt to fill, the labels still in one row); the empty third item goes')
  const steps = deck([{ layout: 'timeline', elements: [{ role: 'step1', html: 'A' }, { role: 'stepbody2', html: 'only a body' }] }]).doc.slides[0]
  ok(!!at(steps, 'ltl-stepbody1') && !!at(steps, 'ltl-step2') && !at(steps, 'ltl-item3') && near(at(steps, 'ltl-stepbody1')!.y as number, at(steps, 'ltl-stepbody2')!.y as number),
    'timeline: a step without its text and a text without its step keep their empty slot, so the step texts line up')

  // bound to the deck's theme
  const sl = s3 as unknown as X
  ok(sl.background === '#101820' && sl.themeRefs?.background === 'bg1', 'the slide takes the deck background, bound to bg1 (not the layout\'s white)')
  ok(at(s3, 'lst-title')!.color === '#F5F7FA' && at(s3, 'lst-title')!.themeRefs?.color === 'tx1' && at(s3, 'lst-stat1')!.color === '#F5F7FA' && at(s3, 'lst-stat1')!.themeRefs?.color === 'tx1' && at(s3, 'lst-rule')!.fill === '#FF9E8A' && at(s3, 'lst-rule')!.themeRefs?.fill === 'accent1', 'text is the deck\'s text colour (tx1), the rule its accent (accent1)')

  // every text slot of the new layouts reads on its background, in more than the theme they were drawn in
  // (review: accent-coloured stats were 2.02:1 on the default theme, 1.75:1 on the starter deck's)
  const lum = (hex: string) => { const n = parseInt(hex.slice(1, 7), 16); const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255) }
  const cr = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const palettes: Record<string, Obj> = {
    default: {},
    starter: { background: '#F2F0EA', color: '#0D1B2E', accent: '#FF9E8A' },
    'mid grey': { background: '#FFFFFF', color: '#767676', accent: '#F7A600' },
    'cream and brown': { background: '#F5EBDC', color: '#4E342E', accent: '#C08A3E' },
    'saturated brand': { background: '#0033A0', color: '#FFFFFF', accent: '#00B5E2' },
    dark: { background: '#101820', color: '#F5F7FA', accent: '#FF9E8A' },
  }
  const fill = (l: Slide) => Object.keys(layoutRoles(l)).map((role) => role === 'chart' ? { type: 'chart', role, option: {} } : { role, html: '8' })
  const newOnes = builtinLayouts().filter((l) => ['layout-stats', 'layout-big-number', 'layout-timeline', 'layout-chart-figures'].includes(l.id))
  for (const [name, theme] of Object.entries(palettes)) {
    const r = expandDocWithStats({ compact: true, theme, slides: newOnes.map((l) => ({ layout: l.id, elements: fill(l) })) })
    const worst = r.doc.slides.flatMap((sl) => sl.elements.filter((e) => e.type === 'text' && (e as TextElement).html).map((e) => ({ id: e.id, c: cr((e as TextElement).color, sl.background) })))
      .sort((a, b) => a.c - b.c)[0]
    ok(!!worst && worst.c >= 4.5, `${name} palette: every filled text slot of the four new layouts reads at 4.5:1 or better (weakest ${worst?.id} ${worst?.c.toFixed(2)}:1)`)
  }
  ok(s3.elements.filter((e) => e.type === 'text').every((e) => !('fontFamily' in e)), 'the new layouts\' text carries no font: it renders in the theme font')
  // …and so does every element of the four as the picker inserts them, the
  // chart slot's "Add a chart" prompt included (it was the editor's font stack
  // and a fixed grey, on a slide otherwise in the deck's font and colours)
  const unbound = newOnes.flatMap((l) => l.elements.flatMap((e) => {
    const x = e as unknown as Obj, refs = (x.themeRefs ?? {}) as Obj
    return [...('fontFamily' in x ? [`${e.id}.fontFamily`] : []),
      ...['fill', 'stroke', 'color'].filter((k) => typeof x[k] === 'string' && x[k] !== 'transparent' && !refs[k]).map((k) => `${e.id}.${k}=${x[k]}`)]
  }))
  ok(!unbound.length, `every element of the four new layouts follows the theme: no font of its own, every colour bound to a palette slot${unbound.length ? ` (unbound: ${unbound.join(', ')})` : ''}`)
}

console.log('\nthe editor path is the same one\n')
const donorSlide = { id: 'x', elements: [{ id: 'q', type: 'text', role: 'title', html: 'Hi', x: 0, y: 0, w: 1, h: 1 }] } as unknown as Slide
const applied = applyLayout(donorSlide, byId['layout-title-content'], new Set(ids))
ok((applied.find((x) => x.id === 'ltc-title') as TextElement).html === 'Hi', 'applyLayout (the editor\'s "Apply layout") fills a slot by role the same way')
ok(/applyLayout\(slideForApply, layout, known\)/.test(read('slides/src/compact.ts')), 'compact.ts calls that function, not a copy of it')
const chartDonor = { id: 'c', elements: [{ id: 'mine', type: 'chart', role: 'chart', x: 5, y: 5, w: 10, h: 10, option: {} }, { id: 't', type: 'text', role: 'stat2', html: '7', x: 0, y: 0, w: 1, h: 1 }] } as unknown as Slide
const cfl = byId['layout-chart-figures']
const appliedChart = applyLayout(chartDonor, cfl, new Set(ids))
const ac = appliedChart.find((x) => x.id === 'lcf-chart')
ok(ac?.type === 'chart' && frame(ac) === frame(cfl.elements.find((x) => x.id === 'lcf-chart')) && !appliedChart.some((x) => x.id === 'mine') && (appliedChart.find((x) => x.id === 'lcf-stat2') as TextElement).html === '7', 'the editor\'s Apply layout puts a chart with role "chart" in the chart slot too, and a stat in its slot')
// …and applying another layout afterwards keeps it (review: the chart now carries lcf-chart, a known layout id,
// and the leftover rule dropped every non-text element with such an id — a picture in an image slot too)
const reapplied = applyLayout({ id: 'c', elements: appliedChart } as unknown as Slide, byId['layout-title-content'], new Set(ids))
ok(reapplied.filter((x) => x.type === 'chart').length === 1 && (reapplied.find((x) => x.type === 'chart') as Obj).id === 'lcf-chart', 'Apply layout → Title + content afterwards keeps the chart that sat in the chart slot')
const tableSlide = applyLayout({ id: 'c', elements: [{ id: 'tb', type: 'table', role: 'chart', x: 0, y: 0, w: 10, h: 10, columns: [{ w: 1 }], rows: [{ cells: [{ html: 'x' }] }] }] } as unknown as Slide, cfl, new Set(ids))
ok(applyLayout({ id: 'c', elements: tableSlide } as unknown as Slide, byId['layout-quote'], new Set(ids)).some((x) => x.type === 'table'), '…and a table that sat in it')
const picSlide = applyLayout({ id: 'c', elements: [{ id: 'pic', type: 'image', role: 'image', src: 'data:,p', x: 0, y: 0, w: 10, h: 10 }] } as unknown as Slide, byId['layout-image-left'], new Set(ids))
const picAgain = applyLayout({ id: 'c', elements: picSlide } as unknown as Slide, byId['layout-title-content'], new Set(ids))
ok(picSlide.some((x) => x.id === 'lil-image' && x.type === 'image') && picAgain.some((x) => x.type === 'image' && (x as ImageElement).src === 'data:,p'), 'a picture that sat in an image slot survives the next Apply layout too (lost before this change)')
ok(!applyLayout({ id: 'c', elements: JSON.parse(JSON.stringify(byId['layout-title-content'].elements)) } as unknown as Slide, byId['layout-quote'], new Set(ids)).some((x) => x.id === 'ltc-rule' || x.id === 'ltc-body'), 'layout chrome and empty placeholders are still dropped')
{
  // re-applying Two columns to a slide whose empty left placeholder was deleted:
  // the right column's text stays right (its id is matched before any role)
  const own = JSON.parse(JSON.stringify(byId['layout-two-col'].elements)).filter((e: Obj) => e.id !== 'l2c-left') as SlideElement[]
  ;(own.find((e) => e.id === 'l2c-right') as TextElement).html = 'Cons'
  const re = applyLayout({ id: 'x', elements: own } as unknown as Slide, byId['layout-two-col'], new Set(ids))
  ok((re.find((x) => x.id === 'l2c-right') as TextElement).html === 'Cons' && !(re.find((x) => x.id === 'l2c-left') as TextElement).html,
    'Apply layout: Two columns again, with the left placeholder deleted, keeps the right text in the right column')
}
ok(!/layout\?:/.test(read('slides/src/model.ts').slice(read('slides/src/model.ts').indexOf('export interface Slide '))), 'the Slide model gains no `layout` field — input only')

console.log('\nAGENTS.md cannot drift\n')
const agents = read('AGENTS.md')
for (const l of layouts) {
  if (l.id === 'layout-blank') continue
  const roles = Object.keys(layoutRoles(l))
  const line = `\`${l.id.replace(/^layout-/, '')}\` — ${roles.join(', ')}`
  ok(agents.includes(line), `AGENTS.md lists ${line}`)
}
ok(/"layout": "title-body"/.test(agents) && /"role": "title"/.test(agents), 'AGENTS.md shows the layout + role example')

console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
