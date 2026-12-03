// node inspect.mjs deck.bento.html [--slide <number or id>]   (-h, --help)
// Prints the deck's outline and design system as JSON: everything the
// workflow's inspect step needs. With --slide, prints that slide's elements
// instead (ids, types, boxes, text, frames, components, bindings), the ids
// an edit refers to. Never prints a collab value or picture data. On failure
// it prints {"error", "fix"} to stderr and exits 1 (2 for a usage error).
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const fail = (error, fix, code = 1) => { console.error(JSON.stringify({ error, fix })); process.exit(code) }
const args = process.argv.slice(2)
if (args.includes('-h') || args.includes('--help')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('// SPDX')[0].trim())
  process.exit(0)
}
const at = args.indexOf('--slide')
const wanted = at >= 0 ? args[at + 1] : undefined
const file = args.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1))
if (!file) fail('no deck given', 'Run: node inspect.mjs deck.bento.html [--slide <number or id>]', 2)
if (at >= 0 && !wanted) fail('--slide needs a slide number (1-based) or id', 'Run: node inspect.mjs deck.bento.html --slide 3', 2)
if (!existsSync(file)) fail(`${file} does not exist`, 'Pass the path of the deck\'s .bento.html.')
const html = readFileSync(file, 'utf8')
const block = /<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(html)
if (!block) fail(`${file} has no #bento-doc block: it is not a bento file`, 'Pass a .bento.html deck, or copy the app the skill bundles (assets/Bento_Slides.bento.html).')
if (!block[1].trim()) { console.log('{"empty": true}'); process.exit(0) }
let parsed
try { parsed = JSON.parse(block[1]) } catch (e) { fail(`the #bento-doc block is not JSON (${e.message}); the app would open its starter deck instead`, 'Do not write into this file: ask the user for an intact copy of the deck, or for its JSON (Copy document JSON).') }
const { collab, assets, ...doc } = parsed && typeof parsed === 'object' ? parsed : {}
if (doc.format === 'bento/enc') fail('the deck is password-protected: its document cannot be read as JSON', 'Ask the user to open it and remove the password, or to give you its JSON (Copy document JSON).')
if (doc.format !== undefined && doc.format !== 'bento/slides') fail(`the deck is a ${doc.format} document, not bento/slides`, 'This skill is for bento/slides decks only.')
if (doc.compact) fail('the block holds a compact document, which the file never should: the app reads it as the full form and drops or misplaces what it lacks', 'Load that JSON through the app (node drive.cjs deck.bento.html doc.json) so the deck is saved in full form.')
if (doc.format !== 'bento/slides' || !Array.isArray(doc.slides) || !doc.slides.length || !doc.slides.every((s) => s && Array.isArray(s.elements))) {
  fail('the block is not a bento/slides document (it needs "format": "bento/slides" and slides with elements)', 'Ask the user for the deck as the app saved it.')
}
if (wanted !== undefined) {
  const n = /^\d+$/.test(wanted) ? Number(wanted) - 1 : doc.slides.findIndex((s) => s.id === wanted)
  const s = doc.slides[n]
  if (!s) fail(`no slide ${wanted}: the deck has ${doc.slides.length} slides`, 'Pass a 1-based slide number or a slide id from the outline (node inspect.mjs deck.bento.html).')
  const plain = (h) => String(h ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  console.log(JSON.stringify({ n: n + 1, id: s.id, layout: s.layout, transition: s.transition, background: s.background, ...(s.stateOf ? { stateOf: s.stateOf } : {}), ...(s.hidden ? { hidden: true } : {}),
    elements: s.elements.map((e) => ({ id: e.id, type: e.type, box: [e.x, e.y, e.w, e.h],
      ...(e.type === 'text' ? { text: plain(e.html) } : {}), ...(e.type === 'code' ? { text: plain(e.content) } : {}),
      ...(e.layout ? { frame: e.layout.dir } : {}), ...(e.parentId ? { parent: e.parentId } : {}), ...(e.sizing ? { sizing: e.sizing } : {}),
      ...(e.component ? { component: `${e.component.id} ${e.component.main ? 'main' : 'copy'}${e.component.over?.length ? ` over ${e.component.over.join(',')}` : ''}` } : {}),
      ...(e.groupId ? { group: e.groupId } : {}), ...(e.role ? { role: e.role } : {}), ...(e.fx?.step ? { step: e.fx.step } : {}),
      ...(e.themeRefs ? { bound: Object.keys(e.themeRefs) } : {}), ...(e.source ? { source: e.source } : {}), ...(e.type === 'svg' ? { asset: e.asset ?? null } : {}),
      ...(typeof e.src === 'string' ? { src: e.src.startsWith('data:') ? 'data URI' : e.src.slice(0, 60) } : {}) })) }))
  process.exit(0)
}
// the element keys a binding can drive, less w and h (geometry, on every element)
const BINDABLE = ['fill', 'fillGradient', 'fills', 'stroke', 'strokeWidth', 'strokeGradient', 'strokes', 'strokeDashes',
  'radius', 'radii', 'opacity', 'color', 'colorGradient', 'textStroke', 'fontSize', 'fontFamily', 'fontWeight',
  'letterSpacing', 'lineHeight', 'shadow', 'blur', 'backdropFilter', 'layout', 'style']
let values = 0, bound = 0
const refs = new Map()
const components = {}
for (const s of doc.slides) {
  for (const h of [s, ...s.elements]) {
    const keys = h === s ? ['background'] : BINDABLE
    const tops = new Set(Object.keys(h.themeRefs ?? {}).map((p) => p.split('.')[0]))
    for (const k of keys) if (h[k] !== undefined) { values++; if (tops.has(k)) bound++ }
    for (const r of Object.values(h.themeRefs ?? {})) refs.set(r, (refs.get(r) ?? 0) + 1)
  }
  for (const e of s.elements) {
    if (!e.component) continue
    const c = (components[e.component.id] ??= { main: null, copies: new Set() })
    if (e.component.main) (c.main ??= { slide: s.id, name: e.groupName ?? e.name ?? '', ids: [] }).ids.push(e.id)
    else c.copies.add(`${s.id}/${e.groupId ?? e.id}`)
  }
}
const W = doc.size?.width ?? 1280
const boxes = doc.slides.flatMap((s) => s.elements).filter((e) => e.type === 'text' && e.w < W * 0.9)
const tk = doc.theme?.tokens
const modes = (Array.isArray(tk?.modes) ? tk.modes : []).filter((m) => typeof m === 'string')
if (!modes.length) modes.push('default')
const mode = modes.includes(tk?.mode) ? tk.mode : modes[0] // as the app picks it
const textOf = (e) => (e.html ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
console.log(JSON.stringify({
  format: doc.format, title: doc.title, size: doc.size,
  collab: collab ? Object.keys(collab) : null,
  assets: assets ? Object.keys(assets).length : 0,
  theme: { ...doc.theme, tokens: undefined },
  tokens: tk && { modes, mode, // name: [type, value in the active mode, else the first mode that has one]
    set: Object.fromEntries(Object.entries(tk.set ?? {}).map(([n, t]) => [n, [t.type, [mode, ...modes].map((m) => t.values?.[m]).find((v) => v !== undefined)]])) },
  textExtent: boxes.length ? [Math.min(...boxes.map((e) => e.x)), Math.max(...boxes.map((e) => e.x + e.w))] : null,
  bound: `${bound} of ${values} style values carry a themeRefs binding`,
  refs: Object.fromEntries([...refs].sort((a, b) => b[1] - a[1])),
  components: Object.fromEntries(Object.entries(components).map(([id, c]) => [id, { main: c.main, copies: c.copies.size }])),
  layouts: (doc.layouts ?? []).map((l) => ({ id: l.id, name: l.name, roles: l.elements.map((e) => e.role).filter(Boolean) })),
  fonts: doc.fonts ?? [],
  present: doc.present,
  slides: doc.slides.map((s, i) => ({
    n: i + 1, id: s.id, transition: s.transition,
    ...(s.stateOf ? { stateOf: s.stateOf } : {}), ...(s.hidden ? { hidden: true } : {}),
    elements: s.elements.length, text: s.elements.filter((e) => e.type === 'text').map(textOf).filter(Boolean).slice(0, 3),
  })),
}))
