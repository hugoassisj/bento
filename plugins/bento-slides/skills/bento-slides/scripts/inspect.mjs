// node inspect.mjs deck.bento.html [--slide <number or id>]   (-h, --help)
// Prints the deck's outline and design system as JSON: everything the
// workflow's inspect step needs. With --slide, prints that slide's elements
// instead (ids, types, boxes, text, frames, components, bindings), the ids
// an edit refers to. Never prints a collab value or picture data. On failure
// it prints {"error", "fix"} to stderr and exits 1 (2 for a usage error).
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const fail = (error, fix, code = 1) => { console.error(JSON.stringify({ error, fix })); process.exit(code) }
// whatever is left unforeseen still ends in one line of JSON, never a stack trace
process.on('uncaughtException', (e) => fail(`inspect.mjs could not read this deck (${String(e && e.message).split('\n')[0]}); some value in it has a shape the app's format does not have`, 'Open the deck in the app (or run drive.cjs on it) to see whether it opens; then ask the user for the deck as the app saved it.'))
/** A file's text, or {error, fix} naming why not: missing, a directory, unreadable. */
const readText = (f, fix) => {
  let st
  try { st = statSync(f) } catch { fail(`${f} does not exist`, fix) }
  if (st.isDirectory()) fail(`${f} is a directory, not a file`, fix)
  try { return readFileSync(f, 'utf8') } catch (e) { fail(`${f} could not be read (${e.code || String(e.message).split('\n')[0]})`, 'Check that the file is readable (its permissions and size), then run inspect.mjs again.') }
}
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
const html = readText(file, 'Pass the path of the deck\'s .bento.html file.')
const block = /<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(html)
if (!block) fail(`${file} has no #bento-doc block: it is not a bento file`, 'Pass a .bento.html deck, or copy the app the skill bundles (assets/Bento_Slides.bento.html).')
if (!block[1].trim()) { console.log('{"empty": true}'); process.exit(0) }
let parsed
try { parsed = JSON.parse(block[1]) } catch (e) { fail(`the #bento-doc block is not JSON (${e.message}); the app would open its starter deck instead`, 'Do not write into this file: ask the user for an intact copy of the deck, or for its JSON (Copy document JSON).') }
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
// a value written into text: an object (one with its own "toString" key included) is shown as its JSON, never converted
const txt = (v) => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : v == null ? '' : JSON.stringify(v))
if (!isObj(parsed)) fail(`the #bento-doc block holds ${JSON.stringify(parsed)}, not a document; the app opens its starter deck in its place`, 'Write a whole document into the block (splice.mjs, or drive.cjs with a doc.json), as into the empty app.')
const { collab, assets, ...raw } = parsed
if (raw.format !== undefined && typeof raw.format !== 'string') fail(`the deck's "format" is ${JSON.stringify(raw.format)}, not a string: the app does not read it as a bento/slides document`, 'Ask the user for the deck as the app saved it ("format": "bento/slides").')
if (raw.format === 'bento/enc') fail('the deck is password-protected: its document cannot be read as JSON', 'Ask the user to open it and remove the password, or to give you its JSON (Copy document JSON).')
if (raw.format !== undefined && raw.format !== 'bento/slides') fail(`the deck is a ${String(raw.format)} document, not bento/slides`, 'This skill is for bento/slides decks only.')
if (raw.compact) fail('the block holds a compact document, which the file never should: the app reads it as the full form and drops or misplaces what it lacks', 'Copy the block\'s JSON to doc.json, copy the empty app (assets/Bento_Slides.bento.html) to a new name and run node drive.cjs that-copy.bento.html doc.json, so the deck is saved in full form.')
if (raw.format !== 'bento/slides' || !Array.isArray(raw.slides) || !raw.slides.length) {
  fail('the block is not a bento/slides document (it needs "format": "bento/slides" and a non-empty "slides" array); the app opens its starter deck in its place', 'Ask the user for the deck as the app saved it.')
}
// The shapes the app tolerates when it opens a deck (it drops what it cannot
// use) are read the same way here and listed under "problems", instead of
// failing on them.
const problems = []
const objs = (list, where) => (Array.isArray(list) ? list : []).filter((v, i) => isObj(v) || (problems.push(`${where}[${i}] is ${JSON.stringify(v)}, not an object: the app drops it`), false))
const doc = { ...raw, size: isObj(raw.size) ? raw.size : undefined, theme: isObj(raw.theme) ? raw.theme : {} }
doc.slides = objs(raw.slides, 'slides').map((sl) => {
  const i = raw.slides.indexOf(sl)
  if (!Array.isArray(sl.elements)) problems.push(`slides[${i}].elements is ${JSON.stringify(sl.elements)}, not an array`)
  return { ...sl, elements: objs(sl.elements, `slides[${i}].elements`).map((e) => ({ ...e, themeRefs: isObj(e.themeRefs) ? e.themeRefs : undefined, component: isObj(e.component) ? e.component : undefined, fx: isObj(e.fx) ? e.fx : undefined, layout: isObj(e.layout) ? e.layout : undefined })), themeRefs: isObj(sl.themeRefs) ? sl.themeRefs : undefined }
})
doc.layouts = objs(raw.layouts, 'layouts').filter((l, k) => Array.isArray(l.elements) || (problems.push(`layouts[${raw.layouts.indexOf(l)}] (${JSON.stringify(l.id)}) has no "elements" array: the app does not open a deck like this; give it "elements": []`), false))
  .map((l) => ({ ...l, elements: l.elements.filter(isObj) }))
doc.fonts = objs(raw.fonts, 'fonts')
const tkRaw = doc.theme.tokens
const tk = isObj(tkRaw) ? { ...tkRaw, set: Object.fromEntries(Object.entries(isObj(tkRaw.set) ? tkRaw.set : {}).filter(([n, t]) => (isObj(t) && (t.values === undefined || isObj(t.values))) || (problems.push(`theme.tokens.set[${JSON.stringify(n)}] is ${JSON.stringify(t)}, not a token: the app drops it`), false))) } : undefined
try {
if (wanted !== undefined) {
  const n = /^\d+$/.test(wanted) ? Number(wanted) - 1 : doc.slides.findIndex((s) => s.id === wanted)
  const s = doc.slides[n]
  if (!s) fail(`no slide ${wanted}: the deck has ${doc.slides.length} slides`, 'Pass a 1-based slide number or a slide id from the outline (node inspect.mjs deck.bento.html).')
  const plain = (h) => txt(h).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  console.log(JSON.stringify({ ...(problems.length ? { problems } : {}), n: n + 1, id: s.id, layout: s.layout, transition: s.transition, background: s.background, ...(s.themeRefs?.background ? { backgroundBound: s.themeRefs.background } : {}), ...(s.stateOf ? { stateOf: s.stateOf } : {}), ...(s.hidden ? { hidden: true } : {}),
    elements: s.elements.map((e) => ({ id: e.id, type: e.type, box: [e.x, e.y, e.w, e.h],
      ...(e.type === 'text' ? { text: plain(e.html) } : {}), ...(e.type === 'code' ? { text: plain(e.content) } : {}),
      ...(e.layout ? { frame: e.layout.dir } : {}), ...(e.parentId ? { parent: e.parentId } : {}), ...(e.sizing ? { sizing: e.sizing } : {}),
      ...(e.component ? { component: `${txt(e.component.id)} ${e.component.main ? 'main' : 'copy'}${Array.isArray(e.component.over) && e.component.over.length ? ` over ${e.component.over.map(txt).join(',')}` : ''}` } : {}),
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
    for (const r of Object.values(h.themeRefs ?? {})) if (typeof r === 'string') refs.set(r, (refs.get(r) ?? 0) + 1) // a ref that is not a string binds nothing
  }
  for (const e of s.elements) {
    if (!e.component) continue
    const c = (components[txt(e.component.id)] ??= { main: null, copies: new Set() })
    if (e.component.main) (c.main ??= { slide: s.id, name: e.groupName ?? e.name ?? '', ids: [] }).ids.push(e.id)
    else c.copies.add(`${txt(s.id)}/${txt(e.groupId ?? e.id)}`)
  }
}
const W = typeof doc.size?.width === 'number' ? doc.size.width : 1280
const boxes = doc.slides.flatMap((s) => s.elements).filter((e) => e.type === 'text' && typeof e.x === 'number' && typeof e.w === 'number' && e.w < W * 0.9)
const modes = (Array.isArray(tk?.modes) ? tk.modes : []).filter((m) => typeof m === 'string')
if (!modes.length) modes.push('default')
const mode = modes.includes(tk?.mode) ? tk.mode : modes[0] // as the app picks it
const textOf = (e) => (typeof e.html === 'string' ? e.html : '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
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
  ...(problems.length ? { problems } : {}),
  slides: doc.slides.map((s, i) => ({
    n: i + 1, id: s.id, transition: s.transition,
    ...(s.stateOf ? { stateOf: s.stateOf } : {}), ...(s.hidden ? { hidden: true } : {}),
    elements: s.elements.length, text: s.elements.filter((e) => e.type === 'text').map(textOf).filter(Boolean).slice(0, 3),
  })),
}))
} catch (e) {
  fail(`inspect.mjs could not read this deck (${e.message}); some value in it has a shape the app's format does not have`, 'Open the deck in the app (or run drive.cjs on it) to see whether it opens; then ask the user for the deck as the app saved it.')
}
