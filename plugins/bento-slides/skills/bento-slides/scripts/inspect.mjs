// node inspect.mjs deck.bento.html   (-h, --help)
// Prints the deck's outline and design system as JSON: everything the
// workflow's inspect step needs. Never prints a collab value or picture data.
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const file = process.argv[2]
if (!file || file === '-h' || file === '--help') {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('// SPDX')[0].trim())
  process.exit(file ? 0 : 2)
}
const html = readFileSync(file, 'utf8')
const block = /<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(html)
if (!block) throw new Error('no #bento-doc block: not a bento file')
if (!block[1].trim()) { console.log('{"empty": true}'); process.exit(0) }
const { collab, assets, ...doc } = JSON.parse(block[1])
if (doc.format !== 'bento/slides') { console.log(JSON.stringify({ format: doc.format })); process.exit(0) }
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
