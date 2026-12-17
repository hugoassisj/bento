// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
//
// The patch: how an agent changes one thing in a deck without handing the
// deck back — window.bento.patch(ops). Ported from the ops language of
// nyblnet's Assistant (upstream PR #532, editor/assistant/ops.ts: the verbs,
// "content first by the outline's numbers, then structure on the original
// slides", every refusal named and never fatal) and moved from the compact
// copy to the live document, so it now speaks the 1.3.0 format: design
// tokens and palette slots as values, frames, components and steps.
//
// The reasoning is the PR's (docs/DECISIONS.md, 2026-09-18): a model reads
// the deck whole and writes it surgically. A re-emitted deck is as long as
// the input, every slide in it is at risk of a careless rewrite, undo
// collapses to one step over everything, and anything a person typed while
// the model was thinking is overwritten. A patch is a few hundred bytes and
// touches what it names.
//
// A patch is an ordered LIST of ops, `[{op: "edits", id, text}, …]`, run in
// that order (later ops may name what earlier ones created), or — the form
// PR #532's extension writes — one object whose keys are verbs, each a list:
//   edits   [{id, text}]                 the words of a text (markdown) or a code element
//   notes   [{slide, text}]              speaker notes
//   cells   [{id, row, col, text}]       one table cell, 1-based
//   chart   [{id, series:[{name?, data}], categories?}]   a chart's numbers
//   style   [{id, size?, weight?, align?}]  bigger|smaller, bold|normal, left|center|right
//   set     [{id, …fields, detach?, at?}]   merge fields onto an element
//   insert  [{slide, type, …fields, id?, parentId?, at?}]  a new element
//           [{slide, use: "<component>", x?, y?, texts?, parentId?}]  a component copy
//   delete  ["n/id"]                     an element, with everything inside it
//   slide   [{slide, background?, transition?, hidden?, unnumbered?, name?, notes?, layout?}]
//   add     [{after, from?, layout?, id?, title?, subtitle?, body?, …, notes?, elements?}]
//   remove  [slide]                      a slide, with its states
//   move    [{slide, to}]                put slide N where slide M is
//
// ADDRESSES are the outline's (outline.ts): `<slide>/<element id>`, the slide
// a 1-based position in doc.slides (states and hidden slides included) or a
// slide id. A bare element id resolves when exactly one slide has it. A
// slide NUMBER always means the position in the deck the patch was written
// against — the outline the agent read — however earlier ops in the same
// patch moved things, so "add after 3, remove 5, move 7 to 2" means what it
// read as; a slide the patch added is named by its id. The object form runs
// its content verbs first, then add, remove, move.
//
// ALL OR NOTHING (the batch-update contract). Every op is run on a copy and
// every result gated, and read back after the derive pass, before anything
// is committed; if any op is refused, nothing changes. `applied` lists the
// ops taken and `skipped` the refused ones, each with its index `i` in the
// patch: what the op resolved to, or why it was refused and what to do
// instead (a refused patch lists nothing as applied). `ok` says the patch was TAKEN
// (every op passed; with `{ partial: true }`, at least one did): `ok: false`
// always means nothing changed. `{ partial: true }` applies what passes (the
// Assistant's old behaviour), and a refused op leaves nothing behind
// (patchDoc re-runs the patch without it). New element and slide ids may be
// the caller's own (checked unique across the deck), so later ops can name
// them. `{ base }` takes the hash outline() printed: a deck that changed
// since is refused as stale. Re-applying an op that is already true is a
// no-op (`unchanged`); re-adding an id is refused by name.
//
// WHAT THE REPLY SAYS IS WHAT THE DECK HOLDS. Nothing is cut, coerced or
// unbound behind an ok: a text over the limit, a list over its limit, chart
// data that are not numbers and a value the gate would hold differently
// (`x: "12"`) are refused with the reason; what a patch does beyond its ops
// as written (markup the sanitizer removed, bindings a layout dropped, an
// opacity lost) is in `notes`; the outline it returns is printed from the
// deck as it stands after the derive pass. A reply is bounded however large
// the patch: a patch over OPS_MAX ops is refused in one line.
//
// VALUES. A paint or type field may name the deck's design system instead of
// a literal: `"$color.card"` (a token) or `"accent1"`, `"accent2 -20%"` (a
// palette slot, colours only). The literal and the binding are written
// together, so the value follows the token or slot from then on. Only a key
// that can be bound reads a name: "$9 a month" in a text is words. A field
// that is bound already is never silently overwritten by a literal — the op
// says `"detach": true` for that, or names a slot/token to rebind. Objects
// merge one level, key by key (`set {fx: {step: 2}}` keeps `fx.enter`, and
// `set {layout: {pad: …}}` leaves a bound `layout.gap` alone); a name inside
// an object binds there (`{layout: {gap: "$space.gap"}}`), as does a dotted
// key at any depth (`"fillGradient.stops.0.color": "accent2 /a"`); null
// deletes. A trailing ` /a` is the palette's mark for a field that keeps an
// opacity of its own: the outline prints it, and written back the opacity
// stays; without it the colour is the slot's own and a note says so.
//
// TRUST. The result passes the same element and slide gate a pasted clip
// meets (untrusted.ts), element by element: a field the gate drops is named
// in `skipped` with the address and the reason, an element the gate would
// drop entirely is left as it was. Markup the patch wrote (text html, cell
// html, svg markup and css, links) is cleaned once on the way in (security
// conditions A–G of PR #532 hold unchanged). Ops never reach docId, collab,
// readonly, the theme, tokens, layouts, assets or fonts — only slides.
//
// Pure apart from the injected sanitizers and measurer: scripts/test-slides-
// ops.ts drives it in node; main.ts is the only caller in the shell.

import { markdownToHtml } from './editor/markdown.ts'
import { expandDocWithStats, findLayout, type ExpandStats } from './compact.ts'
import { applyLayout, isWebUrl, layoutElementIds, type BentoDoc, type Slide, type SlideElement } from './model.ts'
import { OWN_ALPHA, keepAlpha, paletteOf, paletteSignature, parseThemeRef, resolveRef, formatThemeRef } from './palette.ts'
import { tokenName, tokenSignature, tokenValue } from './tokens.ts'
import { adoptComponents, components, instanceOf } from './components.ts'
import { frameChildren, isFrame, moveInFrame, moveIntoFrame, reflowByArray, withDescendants } from './layout.ts'
import { sanitizeElement, sanitizeSlide, withDropReport, TOKEN_KEYS, SLIDE_TOKEN_KEYS } from './untrusted.ts'
import { derive } from './derive.ts'
import type { Finding, ValidateResult } from './validate.ts'
import { CUT, ELIDED, OUTLINE_MAX, deckHash, slideOutline, textForm } from './outline.ts'
import { moveBlock, parentOf, unitOf } from './editor/slidesel.ts'

type Obj = Record<string, unknown>
type El = SlideElement & Obj
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown): v is string => typeof v === 'string'
const int = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))

export const VERBS = ['edits', 'notes', 'cells', 'chart', 'style', 'set', 'insert', 'delete', 'slide', 'add', 'remove', 'move'] as const
export const TEXT_EDIT_MAX = 20000
export const OPS_MAX = 500        // ops one patch may carry, all verbs together
export const SET_MAX = 200
export const INSERT_MAX = 40
export const ADD_MAX = 20
export const SERIES_MAX = 500
export const DEFAULT_FONT_SIZE = 32
/** introduced findings a report lists, errors first */
export const FINDINGS_MAX = 20
/** what a report lists of the rest: refused ops, notes and loads (the count of the others is said) */
export const LIST_MAX = 40
/** one op's reason, however many of its fields were refused */
export const REASON_MAX = 600
const SIZE_STEP = 1.25

/** Fields a patch never writes: identity and type, the review thread, the
 *  bindings and component membership (written only through values: a slot
 *  or token name, `use`), and an embed's document, render and live opt-in. */
export const LOCKED_FIELDS: ReadonlySet<string> = new Set(['id', 'type', 'comments', 'component', 'themeRefs', 'live', 'doc', 'view', 'collab', 'docId', 'blobs', '__proto__', 'constructor', 'prototype'])
const SLIDE_FIELDS = new Set(['background', 'transition', 'hidden', 'unnumbered', 'name', 'notes', 'hover', 'layout'])
/** the add op's text fields → the role they fill */
const ADD_ROLES = ['title', 'subtitle', 'kicker', 'body', 'left', 'right', 'quote', 'attribution', 'card1', 'card2', 'card3']
const COLOR_KEYS = new Set(['fill', 'stroke', 'color', 'background'])
/** what a token of each type may drive, at the top level of an element */
const TOKEN_FITS: Record<string, readonly string[]> = {
  color: ['fill', 'stroke', 'color', 'background'],
  fontFamily: ['fontFamily'],
  fontSize: ['fontSize', 'letterSpacing', 'lineHeight', 'radius', 'strokeWidth', 'w', 'h'],
  number: ['fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'radius', 'strokeWidth', 'blur', 'backdropFilter', 'opacity', 'w', 'h'],
  opacity: ['opacity'],
  shadow: ['shadow'],
}
/** what a component copy keeps as its own anyway (components.ts OWN) */
const COPY_OWN = new Set(['id', 'groupId', 'groupName', 'name', 'component', 'x', 'y', 'morphId', 'parentId', 'sizing', 'locked', 'hidden'])
const NEW_ID = /^[A-Za-z][A-Za-z0-9._:-]{0,63}$/
/** a slide id or an http(s) URL — what a `link` may hold (PR #532 cleanDoc) */
const LINK_ID = /^[A-Za-z0-9._:/-]{1,120}$/

export interface Skip { op: string; reason: string }

export interface Sanitizers { html: (html: string) => string; svg: (markup: string) => string; svgCss: (css: string) => string }

// ---------------------------------------------------------------------------
// values: a slot or token name → the literal and the binding

type RefValue = { literal: unknown; ref: string; lost?: true } | { err: string } | null

/** The value at a dotted path (`layout.gap`, `fillGradient.stops.0.color`). */
const peek = (o: unknown, path: string): unknown => path.split('.').reduce<unknown>((c, k) => (c && typeof c === 'object' && Object.hasOwn(c, k) ? (c as Obj)[k] : undefined), o)
/** Write the value at a dotted path whose parent exists (undefined = take it away); false when there is no such place. */
function put(o: Obj, path: string, v: unknown): boolean {
  const segs = path.split('.')
  const last = segs.pop()!
  const parent = segs.length ? peek(o, segs.join('.')) : o
  if (!parent || typeof parent !== 'object' || [...segs, last].some((k) => k in Object.prototype)) return false
  if (v === undefined) Reflect.deleteProperty(parent, last); else (parent as Obj)[last] = v
  return true
}

/**
 * `"$name"` or a palette slot written at `path` of a holder whose value there
 * is `cur`: the literal and the binding, or why not; null = a plain literal.
 * A trailing ` /a` keeps the opacity the field has (the palette's own mark,
 * palette.ts ThemeRef.ownAlpha: the outline prints it, and written back it
 * changes nothing); without it the value is the slot's or token's own, and
 * `lost` says an opacity went. `fresh`: a new element, nothing there yet.
 */
function refValue(doc: BentoDoc, path: string, v: unknown, slideLevel: boolean, cur: unknown, fresh = false): RefValue {
  const key = path.split('.')[0]
  // only a key that can be bound reads a name: "$9 a month" in a text, a
  // note or an alt is words
  if (!str(v) || !(slideLevel ? SLIDE_TOKEN_KEYS : TOKEN_KEYS).has(key)) return null
  const keep = /\s\/a\s*$/.test(v)
  const t = v.replace(/\s*\/a\s*$/, '').trim()
  const nested = path !== key
  let own: unknown, ref: string, type = 'color'
  if (t.startsWith('$')) {
    const name = tokenName(t)
    if (!name) return { err: `${JSON.stringify(v)} is not a token name` }
    const tok = doc.theme.tokens?.set?.[name]
    own = tok && Object.hasOwn(doc.theme.tokens!.set, name) ? clone(tokenValue(doc, name)) : undefined
    if (own === undefined) return { err: `no token named $${name}` }
    type = tok!.type ?? 'color'
    if (nested ? type === 'fontFamily' || type === 'shadow' : !(TOKEN_FITS[type] ?? []).includes(key)) return { err: `$${name} is a ${type} token` }
    ref = `$${name}`
  } else {
    const slot = nested || COLOR_KEYS.has(key) ? parseThemeRef(t) : null
    if (!slot) return keep ? { err: `${JSON.stringify(v)} is not a palette slot or a token of this deck` } : null
    own = resolveRef(t, paletteOf(doc))
    if (own === null) return { err: `palette slot ${slot.slot} is not set in this deck` }
    ref = formatThemeRef(slot)
  }
  if (keep && type !== 'color') return { err: `" /a" keeps a colour's own opacity; ${ref} is a ${type} token` }
  // inside an object a name binds what is there, of the same kind
  if (nested && !fresh && typeof cur !== typeof own) return { err: cur === undefined ? `nothing there to bind` : `${ref} is ${short(own)}, and ${short(cur)} is there` }
  const kept = type === 'color' && str(own) ? keepAlpha(cur, own) : own
  const literal = keep ? kept : own
  // the palette's mark on a slot whose field keeps an opacity of its own
  if (ref[0] !== '$' && literal !== own) ref += OWN_ALPHA
  return { literal, ref, ...(!keep && kept !== own ? { lost: true as const } : {}) }
}

const refsUnder = (h: { themeRefs?: Record<string, string> }, k: string) =>
  Object.keys(h.themeRefs ?? {}).filter((p) => p === k || p.startsWith(k + '.'))
function dropRefs(h: { themeRefs?: Record<string, string> }, k: string) {
  for (const p of refsUnder(h, k)) delete h.themeRefs![p]
  if (h.themeRefs && !Object.keys(h.themeRefs).length) delete h.themeRefs
}
const cut = (t: string, max: number) => (t.length > max ? `${t.slice(0, max)}…` : t)
/** The way out for a connector a frame keeps moving: out of the frame, or,
 *  once the cycle has grown its geometry past what the gate takes (a set on
 *  it would be refused for that), deleted. */
const wayOut = (c: El, id: string) => {
  const { parentId: _, ...free } = c
  const { result, dropped } = withDropReport(() => sanitizeElement(clone(free) as unknown))
  return result && !dropped.length ? { op: 'set', id, parentId: null } : { op: 'delete', id }
}
/** a reason with more said after it: what is said last (advice ending in an
 *  op list to send) is kept whole, and what came before is cut to make room */
const addReason = (was: string | undefined, say: string) =>
  !was ? cut(say, REASON_MAX) : was.length + 2 + say.length <= REASON_MAX || say.length > REASON_MAX - 4 ? cut(`${was}; ${say}`, REASON_MAX) : `${cut(was, REASON_MAX - say.length - 3)}; ${say}`
/** a value as a reply quotes it: short, whatever was sent */
const short = (v: unknown) => cut(JSON.stringify(v) ?? String(v), 60)
/** Where two values first differ, key order aside (the gate rebuilds objects
 *  in its own): the path, what the first holds there and what the second
 *  does. null = equal. */
const differ = (a: unknown, b: unknown, path = ''): [string, unknown, unknown] | null => {
  if (a === b) return null
  if (!(isObj(a) && isObj(b)) && !(Array.isArray(a) && Array.isArray(b) && a.length === b.length)) return [path, a, b]
  for (const k of Object.keys({ ...(a as Obj), ...(b as Obj) })) { const d = differ((a as Obj)[k], (b as Obj)[k], `${path}.${k}`); if (d) return d }
  return null
}
/** "x: the format keeps 12, not "12"" — a value the gate would hold differently */
const keeps = (d: [string, unknown, unknown]) => `${d[0]}: the format ${d[1] === undefined ? 'does not keep' : `keeps ${short(d[1])}, not`} ${short(d[2])}`
const sameValue = (a: unknown, b: unknown) => str(a) && str(b) ? a.trim().toLowerCase() === b.trim().toLowerCase() : JSON.stringify(a) === JSON.stringify(b)

/** An edit's text is markdown; a model that saw html writes `<br>` and
 *  `<p>` back (measured in PR #532): those become breaks, any other tag is
 *  text, escaped by the markdown path. */
const mdText = (t: string): string => t.replace(/\r\n?/g, '\n')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/\s*<\/p>\s*<p[^>]*>\s*/gi, '\n\n')
  .replace(/^\s*<p[^>]*>|<\/p>\s*$/gi, '')
const toHtml = (t: string) => markdownToHtml(mdText(t))

// ---------------------------------------------------------------------------
// the op list

/** One op: a verb and what one list item of that verb holds. */
export interface Op { verb: string; arg: unknown; bad?: string }
/** the singular a reply prints (`edit 3/sd-title`, `cell …`) read back as its verb */
const ALIAS: Record<string, string> = { edit: 'edits', note: 'notes', cell: 'cells' }
const verbOf = (k: unknown): string | null => !str(k) ? null : (VERBS as readonly string[]).includes(k) ? k : ALIAS[k] ?? null

/**
 * The patch as an ordered op list. An ARRAY of `{op: '<verb>', …}` runs in
 * its own order — later ops may name what earlier ones created. The OBJECT
 * form (PR #532's, what the Assistant's extension writes) runs its content
 * verbs first, then add, remove, move. A string is the error (bad-patch).
 */
export function normalizeOps(input: unknown): Op[] | string {
  if (Array.isArray(input)) {
    return input.map((item): Op => {
      if (!isObj(item)) return { verb: '?', arg: item, bad: 'each op is an object {op: "<verb>", …}' }
      const keys = Object.keys(item)
      const v = verbOf(item.op) ?? (keys.length === 1 && isObj(item[keys[0]]) ? verbOf(keys[0]) : null)
      if (!v) return { verb: String(item.op ?? keys[0] ?? '?'), arg: item, bad: `unknown op ${JSON.stringify(item.op ?? keys[0] ?? null)}; the verbs are ${VERBS.join(', ')}` }
      const arg = item.op !== undefined ? (({ op: _op, ...rest }) => rest)(item) : item[keys[0]]
      return { verb: v, arg }
    })
  }
  if (!isObj(input)) return `a patch is a list of ops [{op: "<verb>", …}] or one object whose keys are verbs (${VERBS.join(', ')})`
  const out: Op[] = []
  for (const k of Object.keys(input)) {
    if (!verbOf(k)) out.push({ verb: k, arg: input[k], bad: `unknown verb ${JSON.stringify(k)}; the verbs are ${VERBS.join(', ')}` })
    else if (!Array.isArray(input[k])) out.push({ verb: verbOf(k)!, arg: input[k], bad: `${k} takes a list` })
  }
  for (const v of VERBS) for (const k of Object.keys(input)) {
    if (verbOf(k) === v && Array.isArray(input[k])) for (const arg of input[k] as unknown[]) out.push({ verb: v, arg })
  }
  return out
}

/** What became of one op, index-aligned with the op list (applyOps); a
 *  report sorts them into `applied` and `skipped`, each with its index. */
export interface Reply {
  /** the op, said back with the address it resolved to (`set 3/sd-title`) */
  op: string
  ok: boolean
  /** why it was refused, and what to do instead */
  reason?: string
  /** ids the op created, to name in later ops */
  ids?: string[]
  /** it applied but changed nothing (already so) */
  unchanged?: true
}

export interface OpsOutcome {
  /** the next slide list: untouched slides are the original objects */
  slides: Slide[]
  replies: Reply[]
  /** what the patch did on its own beyond the ops (markup cleaned, a role placed in another slot) */
  notes: string[]
  /** text boxes written without a height — the browser measures them */
  autoHeight: ExpandStats['autoHeight']
  stacks: ExpandStats['stacks']
  /** remote addresses the patch introduced: a picture the deck will now fetch, a link it now points to */
  loads: string[]
  /** frames an op put something in or reordered: [slide id, frame id, op index] */
  placed: Array<[string, string, number]>
  /** what each op wrote: [slide id, element id ('' = the slide), op index] */
  touched: Array<[string, string, number]>
  /** every key an op wrote: [slide id, element id ('' = the slide), key, op index, the value asked for when the op placed it] */
  keys: Array<[string, string, string, number, unknown?]>
}

/**
 * Run the ops against a copy of the document's slides, in order, then gate
 * what changed and clean the markup it wrote. Never throws on any input;
 * never mutates `doc`. Every op gets a reply.
 */
export function applyOps(doc: BentoDoc, list: Op[], san: Sanitizers): OpsOutcome {
  const work = clone(doc.slides) as Slide[]
  const start = [...work] // slide NUMBERS mean positions in the deck the patch was written against
  const origById = new Map(doc.slides.map((s) => [s.id, s]))
  const replies: Reply[] = list.map((o) => ({ op: o.verb, ok: true }))
  const notes: string[] = []
  const autoHeight: ExpandStats['autoHeight'] = []
  const stacks: ExpandStats['stacks'] = []
  let i = 0
  // a reply quotes what it was sent, and is bounded however much that was
  const name = (s: string) => { replies[i].op = cut(s, 120) }
  const refuse = (reason: string, at = i) => { const r = replies[at]; r.ok = false; delete r.unchanged; r.reason = cut(r.reason ? `${r.reason}; ${reason}` : reason, REASON_MAX) }
  const placed: Array<[string, string, number]> = []
  const writers = new Map<object, Set<number>>()
  const wrote = (o: object) => { const s = writers.get(o) ?? new Set<number>(); s.add(i); writers.set(o, s) }
  const keyBy = new Map<object, Map<string, number>>()
  const wroteKey = (o: object, k: string) => { const m = keyBy.get(o) ?? new Map<string, number>(); m.set(k, i); keyBy.set(o, m) }
  /** a place an op asked for (x, y, w, h), read back against the settled deck */
  const sentBy = new Map<object, Map<string, unknown>>()
  const asked = (o: object, f: Obj) => { for (const k of ['x', 'y', 'w', 'h']) if (typeof f[k] === 'number') { wroteKey(o, k); (sentBy.get(o) ?? sentBy.set(o, new Map()).get(o)!).set(k, f[k]) } }
  const view = (): BentoDoc => ({ ...doc, slides: work }) as BentoDoc
  const counts: Record<string, number> = {}
  const over = (verb: string, max: number) => (counts[verb] = (counts[verb] ?? 0) + 1) > max && (refuse(`over ${max} ${verb} ops in one patch; send the rest in another`), true)

  // ids: unique across the whole deck — a new element sharing an id with one
  // on another slide would morph with it (the morph idiom pairs by id)
  const taken = new Set<string>()
  for (const s of [...work, ...(doc.layouts ?? [])]) { taken.add(s.id); for (const e of s.elements) taken.add(e.id) }
  const freshId = (base: string) => { let k = 1; while (taken.has(`${base}-${k}`)) k++; const id = `${base}-${k}`; taken.add(id); return id }
  /** a caller's id: null = none given, false = unusable (the reason is refused) */
  const ownId = (want: unknown): string | null | false => {
    if (want === undefined) return null
    if (!str(want) || !NEW_ID.test(want)) { refuse(`id ${JSON.stringify(want)} is not an id: a letter, then letters, digits, . _ : - (64 at most)`); return false }
    if (taken.has(want)) { refuse(`id ${JSON.stringify(want)} is taken; choose another, or leave id out`); return false }
    taken.add(want)
    return want
  }

  // ---- addressing
  /** how a reply names a slide: its number in the deck as read, or (new) its id */
  const num = (s: Slide) => { const k = start.indexOf(s); return k >= 0 ? String(k + 1) : s.id }
  const slideRef = (v: unknown): Slide | string => {
    const n = int(v) ? v : str(v) && /^\d+$/.test(v) ? Number(v) : NaN
    if (Number.isInteger(n)) {
      const s = n >= 1 && n <= start.length ? start[n - 1] : undefined
      if (!s) return `no slide ${n}: the deck has ${start.length} (numbered by position in the outline you read)`
      return work.includes(s) ? s : `slide ${n} was removed earlier in this patch`
    }
    if (str(v)) return work.find((s) => s.id === v) ?? `no slide ${JSON.stringify(v)} (a slide is its number in the outline, or its id)`
    return `name a slide by its number in the outline or its id (got ${JSON.stringify(v ?? null)})`
  }
  type Hit = { slide: Slide; el: El; addr: string }
  const worded = (s: Slide) => s.elements.filter((e) => e.type !== 'shape' && e.type !== 'svg').slice(0, 8).map((e) => e.id)
  const elRef = (a: unknown): Hit | string => {
    if (!str(a) || !a) return 'name an element as "<slide>/<element id>", as the outline does'
    for (let k = a.indexOf('/'); k > 0; k = a.indexOf('/', k + 1)) {
      const s = slideRef(a.slice(0, k))
      if (typeof s === 'string') { if (/^\d+$/.test(a.slice(0, k))) return s; continue }
      const id = a.slice(k + 1)
      const el = s.elements.find((e) => e.id === id) as El | undefined
      if (el) return { slide: s, el, addr: `${num(s)}/${id}` }
      const w = worded(s)
      return `no element ${JSON.stringify(id)} on slide ${num(s)}${w.length ? ` (with words there: ${w.join(', ')}; outline({ slide: ${num(s)} }) lists every element)` : ''}`
    }
    const homes = work.filter((s) => s.elements.some((e) => e.id === a))
    if (homes.length === 1) return { slide: homes[0], el: homes[0].elements.find((e) => e.id === a) as El, addr: `${num(homes[0])}/${a}` }
    if (homes.length > 1) return `${JSON.stringify(a)} is on ${homes.length} slides (${homes.slice(0, 6).map(num).join(', ')}…); write <slide>/${a}`
    return `no element ${JSON.stringify(a)} in the deck; addresses are "<slide>/<element id>" from the outline`
  }
  const said = (verb: string, o: unknown, key = 'id') => `${verb} ${isObj(o) && o[key] !== undefined ? String(o[key]) : str(o) || int(o) ? String(o) : '?'}`
  const ADD_LAYOUT_DEFAULT = 'title-content'
  const lastAdded = new Map<Slide | null, Slide>()

  /** After an op placed or moved something in a frame: every copy on the
   *  slide remembers its offset from its main AS LAID OUT. The derive pass
   *  puts a copy at main + offset whenever its main moved (components.ts),
   *  and a frame orders its children by where they stand — so a stale
   *  offset put a new copy back beside its main, and a moved main back in
   *  its old slot. */
  const reoff = (s: Slide) => {
    for (const c of components(view())) {
      const main = new Map(c.main.map((m) => [m.component!.key, m]))
      const inst = new Map<string, El[]>()
      for (const e of s.elements as El[]) {
        if (e.component?.id !== c.id || e.component.main || !main.has(e.component.key)) continue
        const g = e.groupId ?? e.id
        inst.set(g, [...(inst.get(g) ?? []), e])
      }
      for (const els of inst.values()) {
        // the offset most members share; one that stands elsewhere was
        // moved alone and keeps its own place (x and y become its own, the
        // rule syncComponents applies to a member moved by hand)
        const free = els.filter((e) => !e.component!.over?.includes('x'))
        const ds = free.map((e) => { const m = main.get(e.component!.key)!; return [e.x - m.x, e.y - m.y] })
        const near = (a: number[], b: number[]) => Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01
        const n = (d: number[]) => ds.filter((x) => near(x, d)).length
        const off = ds.reduce((a, b) => (n(b) > n(a) ? b : a), ds[0])
        if (!off) continue
        for (const e of els) e.component!.off = [off[0], off[1]]
        free.forEach((e, k) => { if (!near(ds[k], off)) e.component!.over = [...new Set([...(e.component!.over ?? []), 'x', 'y'])].sort() })
      }
    }
  }

  /**
   * Write `fields` onto a holder (an element, or a slide): a slot or token
   * name writes the literal and the binding; a literal over a bound value is
   * refused unless `detach`; an object merges one level, key by key, so a
   * binding beside the key written is never touched; a dotted key
   * (`"layout.gap"`) binds a value inside an object; null takes a value
   * away. `label` is how a note names the holder. Returns how many changed.
   */
  const writeFields = (holder: Obj & { themeRefs?: Record<string, string> }, fields: Obj, slideLevel: boolean, detach: boolean, label: string): number => {
    let did = 0
    const one = (path: string, v: unknown, nameOnly = false) => {
      const cur = peek(holder, path)
      const r = refValue(doc, path, v, slideLevel, cur)
      if (r && 'err' in r) { refuse(`${path}: ${r.err}`); return }
      if (r) {
        // as the outline prints it: nothing to do (under a token the field
        // keeps the opacity it has, as the derive pass leaves it)
        if (holder.themeRefs?.[path] === r.ref && (r.ref[0] === '$' || sameValue(cur, r.literal))) return
        if (!put(holder, path, r.literal)) { refuse(`${path}: nothing there to bind`); return }
        dropRefs(holder, path)
        ;(holder.themeRefs ??= {})[path] = r.ref
        wroteKey(holder, 'themeRefs')
        if (r.lost) {
          // a main's copies follow it, unless they keep that field as their own
          const c = (holder as El).component, top = path.split('.')[0]
          const copies = c?.main ? work.flatMap((s) => s.elements.filter((e) => e.component?.id === c.id && e.component.key === c.key && !e.component.main && !e.component.over?.includes(top)).map((e) => `${num(s)}/${e.id}`)) : []
          notes.push(`${label} ${path}: ${short(cur)} had an opacity of its own and is now the plain ${r.ref}${copies.length ? `, as are its copies ${copies.slice(0, 8).join(', ')}${copies.length > 8 ? ` (+${copies.length - 8})` : ''}` : ''}; write "${r.ref} /a" to keep a field's opacity`)
        }
        did++
        return
      }
      if (nameOnly) { refuse(`${path}: a dotted key binds a slot or token name; write a literal as {"${path.split('.')[0]}": {…}}`); return }
      const bound = refsUnder(holder, path)
      if (bound.length && !detach) {
        if (sameValue(cur, v)) return
        refuse(`${bound.map((p) => `${p} is bound to ${holder.themeRefs![p]}`).join(', ')}: rebind by name ("${bound[0]}": "${holder.themeRefs![bound[0]]}" is its binding now), or add "detach": true to write a literal`)
        return
      }
      if (v === null ? cur === undefined : JSON.stringify(cur) === JSON.stringify(v)) return
      if (!put(holder, path, v === null ? undefined : clone(v))) { refuse(`${path}: not a key a patch writes`); return }
      dropRefs(holder, path)
      did++
    }
    for (const [k, v] of Object.entries(fields)) {
      const top = k.split('.')[0]
      wroteKey(holder, top)
      if (LOCKED_FIELDS.has(top)) { refuse(`${top} cannot be changed by a patch`); continue }
      if (str(v) && ELIDED.test(v)) { refuse(`${k}: the outline's placeholder; leave the field out to keep it`); continue }
      if (k !== top) one(k, v, true)
      else if (isObj(v) && isObj(holder[k])) { for (const [sk, sv] of Object.entries(v)) if (sk !== '__proto__') one(`${k}.${sk}`, sv) }
      else one(k, v)
    }
    return did
  }

  /** compact fields with slot/token values → the literal and the binding
   *  (one level into an object too: a new frame's `layout.gap`) */
  const literals = (fields: Obj, skipKeys: string[] = []): Obj | null => {
    const el: Obj = {}
    const refs: Record<string, string> = {}
    let bad = false
    const one = (path: string, v: unknown): unknown => {
      const r = refValue(doc, path, v, false, undefined, true)
      if (r && 'err' in r) { refuse(`${path}: ${r.err}`); bad = true; return undefined }
      if (r) refs[path] = r.ref
      return r ? r.literal : clone(v)
    }
    for (const [k, v] of Object.entries(fields)) {
      if (skipKeys.includes(k)) continue
      if (LOCKED_FIELDS.has(k) && k !== 'type' && k !== 'id') { refuse(`${k} cannot be written by a patch`); bad = true; continue }
      if (str(v) && ELIDED.test(v)) { refuse(`${k}: the outline's placeholder is not a value`); bad = true; continue }
      if (v === null) continue
      el[k] = isObj(v) ? Object.fromEntries(Object.entries(v).filter(([sk]) => sk !== '__proto__').map(([sk, sv]) => [sk, one(`${k}.${sk}`, sv)])) : one(k, v)
    }
    if (Object.keys(refs).length) el.themeRefs = refs
    return bad ? null : el
  }

  /** a slide's unit — it and its interactive states (editor/slidesel.ts):
   *  states live right after their parent and move with it (discussion #514) */
  const unitEnd = (s: Slide): number => { const u = unitOf(work, parentOf(work, work.indexOf(s))); return Math.max(...u) }
  const parentSlide = (s: Slide): Slide => work[parentOf(work, work.indexOf(s))] ?? s

  /** refuse the fields a verb does not take, naming the ones it does */
  const only = (a: unknown, verb: string, allowed: readonly string[]): boolean => {
    if (!isObj(a)) return true
    const bad = Object.keys(a).filter((k) => !allowed.includes(k))
    if (bad.length) refuse(`${verb} does not take ${bad.map((k) => JSON.stringify(k)).join(', ')}; its fields are ${allowed.join(', ')}`)
    return !bad.length
  }
  /** a text one op may write: over the limit it is refused whole, never cut */
  const fits = (t: unknown, what = 'text'): boolean => !str(t) || t.length <= TEXT_EDIT_MAX || (refuse(`${what} is ${t.length} characters; one op writes ${TEXT_EDIT_MAX} at most`), false)
  /** a text the outline printed cut short (`…(+N chars)`), sent back */
  const cutShort = (t: string, addr: string) => CUT.test(t) && (refuse(`cut short in the outline; read outline({ slide: ${addr.split('/')[0]} }) for all of it`), true)
  /** the new html for a text the outline printed: unchanged when the text is the outline's own */
  const newHtml = (o: Obj, old: string, addr: string): string | null => {
    if (str(o.html)) return fits(o.html, 'html') ? o.html : null
    if (!str(o.text)) { refuse('give text (markdown, as the outline prints it) or html'); return null }
    if (cutShort(o.text, addr)) return null
    if (!fits(o.text)) return null
    const was = textForm(old)
    if ('md' in was && was.md === o.text) return old
    if ('html' in was) notes.push(`${addr}: its old formatting had no markdown form and was replaced; send {id, html} to keep it`)
    return toHtml(o.text)
  }

  // ---- the verbs, one op at a time
  const run: Record<string, (a: unknown) => void> = {
    edits(e) {
      const h = isObj(e) ? elRef(e.id) : 'an edit is {id: "<slide>/<element id>", text}'
      if (typeof h === 'string') { name(said('edit', e)); refuse(h); return }
      name(`edit ${h.addr}`)
      if (!only(e, 'edits', ['id', 'text', 'html'])) return
      const o = e as Obj
      const before = JSON.stringify(h.el)
      if (h.el.type === 'text') { const html = newHtml(o, String(h.el.html ?? ''), h.addr); if (html === null) return; h.el.html = html }
      else if (h.el.type === 'code') {
        if (!str(o.text)) { refuse('a code element takes text'); return }
        if (cutShort(o.text, h.addr)) return
        if (!fits(o.text)) return
        h.el.content = o.text
      } else { refuse(`${h.addr} is a ${h.el.type}; edits take text and code (cells: a table, chart: a chart, set: the rest)`); return }
      if (JSON.stringify(h.el) === before) replies[i].unchanged = true
      wrote(h.el); wroteKey(h.el, h.el.type === 'code' ? 'content' : 'html')
    },
    notes(n) {
      const s = isObj(n) ? slideRef(n.slide) : 'notes are {slide, text}'
      if (typeof s === 'string') { name(said('notes', n, 'slide')); refuse(s); return }
      name(`notes ${num(s)}`)
      if (!only(n, 'notes', ['slide', 'text'])) return
      const text = (n as Obj).text
      if (!str(text)) { refuse('text must be a string'); return }
      if (cutShort(text, num(s))) return
      if (!fits(text, 'notes')) return
      if (s.notes === text) { replies[i].unchanged = true; return }
      s.notes = text
      wrote(s); wroteKey(s, 'notes')
    },
    cells(c) {
      const h = isObj(c) ? elRef(c.id) : 'a cell is {id, row, col, text} (1-based)'
      if (typeof h === 'string') { name(said('cell', c)); refuse(h); return }
      const o = c as Obj
      name(`cell ${h.addr} r${String(o.row)}c${String(o.col)}`)
      if (!only(c, 'cells', ['id', 'row', 'col', 'text', 'html'])) return
      if (h.el.type !== 'table') { refuse(`${h.addr} is a ${h.el.type}, not a table`); return }
      const rows = Array.isArray(h.el.rows) ? (h.el.rows as unknown as Obj[]) : []
      const width = rows[0] && Array.isArray(rows[0].cells) ? (rows[0].cells as unknown[]).length : 0
      const row = int(o.row) && o.row >= 1 && o.row <= rows.length ? rows[o.row - 1] : null
      const cells = row && Array.isArray(row.cells) ? (row.cells as Obj[]) : []
      const cell = int(o.col) && o.col >= 1 && o.col <= cells.length ? cells[o.col - 1] : null
      if (!cell) { refuse(`the table has ${rows.length} rows × ${width} columns, numbered from 1`); return }
      const html = newHtml(o, String(cell.html ?? ''), h.addr)
      if (html === null) return
      if (cell.html === html) { replies[i].unchanged = true; return }
      cell.html = html
      wrote(h.el); wroteKey(h.el, 'rows')
    },
    chart(ch) {
      const h = isObj(ch) ? elRef(ch.id) : 'a chart op is {id, series: [{name, data}], categories?}'
      if (typeof h === 'string') { name(said('chart', ch)); refuse(h); return }
      name(`chart ${h.addr}`)
      if (!only(ch, 'chart', ['id', 'series', 'categories'])) return
      if (h.el.type !== 'chart') { refuse(`${h.addr} is a ${h.el.type}, not a chart`); return }
      const src = isObj(h.el.source) ? h.el.source.tableId : undefined
      if (src) { refuse(`the chart follows table ${String(src)}; change its cells`); return }
      const before = JSON.stringify(h.el)
      const opt = isObj(h.el.option) ? h.el.option : {}
      const o = ch as Obj
      let did = 0
      const series = Array.isArray(opt.series) ? (opt.series as Obj[]) : []
      for (const s of Array.isArray(o.series) ? o.series : []) {
        if (!isObj(s) || !Array.isArray(s.data)) { refuse('each series is {name, data: [numbers]}'); continue }
        const target = series.find((x) => str(s.name) && x.name === s.name) ?? (series.length === 1 ? series[0] : undefined)
        if (!target) { refuse(`no series ${JSON.stringify(s.name ?? null)}; the series are ${series.map((x) => JSON.stringify(x.name ?? '')).join(', ')}`); continue }
        const nums = s.data as number[]
        const nan = nums.findIndex((d) => typeof d !== 'number' || !Number.isFinite(d))
        if (nan >= 0) { refuse(`series data are numbers; item ${nan + 1} is ${short(nums[nan])}`); continue }
        if (nums.length > SERIES_MAX) { refuse(`a series is ${nums.length} values; one holds ${SERIES_MAX} at most`); continue }
        // a pie keeps its slice names; the numbers land by position
        if (target.type === 'pie' && Array.isArray(target.data)) {
          if (target.data.length !== nums.length) { refuse(`the pie has ${target.data.length} slices: give ${target.data.length} numbers, in order`); continue }
          target.data = (target.data as unknown[]).map((d, k) => isObj(d) ? { ...d, value: nums[k] } : nums[k])
        } else target.data = [...nums]
        did++
      }
      if (Array.isArray(o.categories)) {
        const cats = o.categories as unknown[]
        const odd = cats.findIndex((c) => !str(c) && !(typeof c === 'number' && Number.isFinite(c)))
        if (odd >= 0) refuse(`categories are words or numbers; item ${odd + 1} is ${short(cats[odd])}`)
        else if (cats.length > SERIES_MAX) refuse(`categories are ${cats.length} values; an axis holds ${SERIES_MAX} at most`)
        else if (isObj(opt.xAxis)) { opt.xAxis.data = cats.map(String); did++ }
        else refuse('this chart has no category axis')
      }
      if (!did && replies[i].ok) refuse('nothing to change: give series [{name, data}] or categories')
      if (JSON.stringify(h.el) === before && replies[i].ok) replies[i].unchanged = true
      wrote(h.el); wroteKey(h.el, 'option')
    },
    style(st) {
      const h = isObj(st) ? elRef(st.id) : 'a style op is {id, size?: "bigger"|"smaller", weight?: "bold"|"normal", align?: "left"|"center"|"right"}'
      if (typeof h === 'string') { name(said('style', st)); refuse(h); return }
      name(`style ${h.addr}`)
      if (!only(st, 'style', ['id', 'size', 'weight', 'align'])) return
      if (h.el.type !== 'text') { refuse(`${h.addr} is a ${h.el.type}; style changes text (set for anything else)`); return }
      const o = st as Obj
      const before = JSON.stringify(h.el)
      let asked = 0
      const guard = (k: string) => { if (refsUnder(h.el, k).length) { refuse(`${k} is bound to ${h.el.themeRefs![k]}; set it by token name, or with "detach": true`); return false } return true }
      if (o.size === 'bigger' || o.size === 'smaller') {
        asked++
        if (guard('fontSize')) { const cur = typeof h.el.fontSize === 'number' ? h.el.fontSize : DEFAULT_FONT_SIZE; h.el.fontSize = Math.round(o.size === 'bigger' ? cur * SIZE_STEP : cur / SIZE_STEP) }
      }
      if (o.weight === 'bold' || o.weight === 'normal') { asked++; if (guard('fontWeight')) h.el.fontWeight = o.weight === 'bold' ? 700 : 400 }
      if (o.align === 'left' || o.align === 'center' || o.align === 'right') { asked++; h.el.align = o.align }
      if (!asked) { refuse('nothing to change: size bigger|smaller, weight bold|normal, align left|center|right'); return }
      if (JSON.stringify(h.el) === before && replies[i].ok) replies[i].unchanged = true
      const was = JSON.parse(before) as Obj
      for (const k of ['fontSize', 'fontWeight', 'align']) if (h.el[k] !== was[k]) wroteKey(h.el, k)
      wrote(h.el)
    },
    set(e) {
      const h = isObj(e) ? elRef(e.id) : 'a set op is {id: "<slide>/<element id>", …fields}'
      if (typeof h === 'string') { name(said('set', e)); refuse(h); return }
      name(`set ${h.addr}`)
      if (over('set', SET_MAX)) return
      const o = { ...(e as Obj) }
      const detach = o.detach === true
      const at = o.at
      delete o.id; delete o.detach; delete o.at
      let did = 0
      if (!fits(o.md, 'md') || !fits(o.html, 'html') || !fits(o.content, 'content')) return
      if (str(o.md) && h.el.type === 'text') { o.html = toHtml(o.md); delete o.md }
      // a box that is not text keeps a text field only so a change of type
      // can carry it (model.ts html): it is never drawn, and once written an
      // undo leaves it there, empty (store.ts carryTextFields). So a patch
      // writes no text there; "" or null clears what one holds
      if (h.el.type !== 'text' && 'html' in o) {
        if (str(o.html) && o.html !== '') { refuse(`html: a ${h.el.type} element never draws it (validate: hidden-text); ${h.el.type === 'code' ? 'its words are content' : 'put the words in a text element'}, or send "html": "" to clear what this one holds`); return }
        if (o.html === '' || o.html === null) { if (typeof h.el.html === 'string') o.html = ''; else delete o.html }
      }
      if ('parentId' in o) {
        const p = o.parentId
        delete o.parentId
        if (p === null) { if (h.el.parentId) { delete h.el.parentId; delete h.el.sizing; did++ } }
        else if (str(p) && h.el.parentId === p.replace(/^[^/]+\//, '')) { /* already there */ }
        else if (str(p) && moveIntoFrame(h.slide, [h.el.id], p.replace(/^[^/]+\//, ''), int(at) ? at : Infinity)) { did++; placed.push([h.slide.id, h.el.parentId!, i]) }
        else refuse(`parentId: ${JSON.stringify(p)} is not an unlocked auto-layout frame on slide ${num(h.slide)} that takes ${h.el.id}`)
      } else if (int(at)) {
        if (!h.el.parentId) refuse('at: not in a frame (set parentId)')
        else if (moveInFrame(h.slide, h.el.id, at)) { did++; placed.push([h.slide.id, h.el.parentId, i]) }
      }
      if (did) reoff(h.slide)
      did += writeFields(h.el, o, false, detach, h.addr)
      if (!did && replies[i].ok) replies[i].unchanged = true
      // the place and size this op wrote, as it left them: a later op in the
      // patch can lay the slide out again (an insert into another frame
      // there re-lays every frame), and the read-back must still compare
      // what was sent (the gate cleans other fields later, so those are read
      // as stored)
      for (const k of ['x', 'y', 'w', 'h']) if (keyBy.get(h.el)?.get(k) === i && typeof h.el[k] === 'number') (sentBy.get(h.el) ?? sentBy.set(h.el, new Map()).get(h.el)!).set(k, h.el[k])
      wrote(h.el)
    },
    insert(e) {
      const s = isObj(e) ? slideRef(e.slide) : 'an insert is {slide, type, …fields} or {slide, use: "<component>"}'
      if (typeof s === 'string') { name(said('insert on', e, 'slide')); refuse(s); return }
      const o = { ...(e as Obj) }
      name(`insert on ${num(s)}`)
      if (over('insert', INSERT_MAX)) return
      const parent = str(o.parentId) ? o.parentId.replace(/^[^/]+\//, '') : undefined
      const frame = parent !== undefined ? s.elements.find((x) => x.id === parent) : undefined
      if (parent !== undefined && !(isFrame(frame) && !frame.locked)) { refuse(`parentId: ${JSON.stringify(o.parentId)} is not an unlocked auto-layout frame on slide ${num(s)}`); return }
      const at = int(o.at) ? o.at : Infinity
      if (o.use !== undefined) {
        if (!only(e, 'insert (use)', ['slide', 'use', 'x', 'y', 'texts', 'parentId', 'at'])) return
        // a copy of a component: its main's elements, fresh ids, the main's sig
        const all = components(view())
        const comp = all.find((c) => c.id === o.use || c.name === o.use)
        if (!comp) { refuse(`no component ${JSON.stringify(o.use)}; the components are ${all.map((c) => JSON.stringify(c.name || c.id)).join(', ') || 'none'}`); return }
        const bx = Math.min(...comp.main.map((m) => m.x)), by = Math.min(...comp.main.map((m) => m.y))
        const dx = typeof o.x === 'number' ? o.x - bx : 0, dy = typeof o.y === 'number' ? o.y - by : 0
        const els = instanceOf(comp, () => freshId('c'), dx, dy) as El[]
        name(`insert copy of ${JSON.stringify(comp.name || comp.id)} on ${num(s)}`)
        if (isObj(o.texts)) {
          for (const [mainId, text] of Object.entries(o.texts)) {
            const k = comp.main.findIndex((x) => x.id === mainId || x.component?.key === mainId)
            const t = k >= 0 ? els[k] : undefined
            if (!t || !str(text) || (t.type !== 'text' && t.type !== 'code')) { refuse(`texts: ${JSON.stringify(mainId)} is not a text of the component's main (its texts: ${comp.main.filter((x) => x.type === 'text').map((x) => x.id).join(', ')})`); continue }
            // the copy's own words, declared: an override the copy keeps
            // however its main moves (components.ts reads `over`)
            if (!fits(text, `texts.${mainId}`)) continue
            const key = t.type === 'text' ? 'html' : 'content'
            t[key] = key === 'html' ? toHtml(text) : text
            t.component!.over = [key]
          }
        }
        s.elements.push(...els)
        for (const x of els) wrote(x)
        // the copy's top-left corner is where it was asked to stand
        for (const x of els) asked(x, { ...(x.x === bx + dx && typeof o.x === 'number' ? { x: o.x } : {}), ...(x.y === by + dy && typeof o.y === 'number' ? { y: o.y } : {}) })
        if (parent) {
          const roots = els.filter((x) => !x.parentId)
          moveIntoFrame(s, roots.map((x) => x.id), parent, at)
          // beside its main, a copy takes the frame's room as its main does
          // (fill, hug): a fixed box next to a filling main never settles
          for (const x of roots) { const m = comp.main[els.indexOf(x)]; if (comp.slideId === s.id && m.parentId === parent && m.sizing) x.sizing = clone(m.sizing) }
          reflowByArray(s, parent)
          reoff(s)
          placed.push([s.id, parent, i])
        }
        replies[i].ids = els.map((x) => `${num(s)}/${x.id}`)
        return
      }
      if (!str(o.type) && (str(o.md) || str(o.html) || str(o.text))) o.type = 'text'
      if (!str(o.type)) { refuse('type is required: text, shape, image, chart, table, code, svg, media or embed (or use: "<component>" for a component copy)'); return }
      const id = ownId(o.id)
      if (id === false) return
      const elId = id ?? freshId(o.type)
      name(`insert ${num(s)}/${elId}`)
      if (str(o.text)) { if (o.type === 'code') o.content = o.text; else if (!str(o.md) && !str(o.html)) o.md = o.text; delete o.text }
      if (!fits(o.md, 'md') || !fits(o.html, 'html') || !fits(o.content, 'content')) return
      const fields = literals(o, ['slide', 'use', 'at', 'parentId', 'texts'])
      if (!fields) return
      fields.id = elId
      const { doc: x, stats } = expandDocWithStats({ compact: true, size: doc.size, theme: doc.theme, slides: [{ id: s.id, background: s.background, elements: [fields] }] })
      const el = x.slides[0]?.elements[0] as El | undefined
      if (!el) { refuse('not an element'); return }
      el.id = elId
      if (stats.autoHeight.length) autoHeight.push({ slide: s.id, id: elId })
      for (const k of Object.keys(fields)) wroteKey(el, k)
      asked(el, fields)
      s.elements.push(el)
      wrote(el)
      if (parent) { moveIntoFrame(s, [elId], parent, at); reoff(s); placed.push([s.id, parent, i]) }
      replies[i].ids = [`${num(s)}/${elId}`]
    },
    delete(d) {
      const h = elRef(isObj(d) ? d.id : d)
      if (typeof h === 'string') { name(said('delete', d)); refuse(h); return }
      if (!only(d, 'delete', ['id'])) return
      const gone = new Set(withDescendants(h.slide, [h.el]).map((e) => e.id))
      name(gone.size > 1 ? `delete ${h.addr} (+${gone.size - 1} inside)` : `delete ${h.addr}`)
      h.slide.elements = h.slide.elements.filter((e) => !gone.has(e.id))
      wrote(h.slide)
    },
    slide(e) {
      const s = isObj(e) ? slideRef(e.slide) : 'a slide op is {slide, background?, transition?, hidden?, unnumbered?, name?, notes?, layout?}'
      if (typeof s === 'string') { name(said('slide', e, 'slide')); refuse(s); return }
      name(`slide ${num(s)}`)
      const o = { ...(e as Obj) }
      const detach = o.detach === true
      delete o.slide; delete o.detach
      let did = 0
      if (o.layout !== undefined) {
        const ly = str(o.layout) ? findLayout(o.layout, view() as unknown as Obj) : undefined
        if (!ly) refuse(`no layout ${JSON.stringify(o.layout)}; the outline's header lists them`)
        else {
          // "Apply layout" (editor.ts applyLayoutToCurrent): content matched
          // by id, then role; the layout gives frame, type and background.
          // What that takes from the slide is said, never done in silence:
          // the bindings it drops (refused without "detach": true), the
          // elements it removes, and where each one's words went.
          const here = new Set<SlideElement>(s.elements)
          const els = applyLayout(s, ly, layoutElementIds(view())) as El[]
          const stay = new Set<SlideElement>(els)
          const lost: string[] = [], moved: string[] = [], gone: string[] = []
          const rebg = !sameValue(s.background, ly.background)
          if (rebg && s.themeRefs?.background) lost.push(`background=${s.themeRefs.background}`)
          for (const d of s.elements as El[]) {
            if (stay.has(d)) continue
            const to = els.find((e) => !here.has(e) && (e.id === d.id || (!!d.role && e.role === d.role && (d.type === 'text' ? e.html === d.html : e.type === d.type))))
            if (!to) { gone.push(d.id); continue }
            if (to.id !== d.id) moved.push(`${num(s)}/${d.id} is now ${num(s)}/${to.id}`)
            for (const [k, r] of Object.entries(d.themeRefs ?? {})) if (to.themeRefs?.[k] !== r) lost.push(`${num(s)}/${d.id} ${k}=${r}`)
          }
          const some = (a: string[]) => `${a.slice(0, 8).join(', ')}${a.length > 8 ? ` (+${a.length - 8} more)` : ''}`
          if (lost.length && !detach) refuse(`layout ${JSON.stringify(o.layout)} would drop ${lost.length} bindings: ${some(lost)}; add "detach": true to apply it anyway`)
          else {
            s.elements = els
            if (rebg) { s.background = ly.background; dropRefs(s as unknown as Obj, 'background') }
            const told = [lost.length ? `dropped ${lost.length} bindings (${some(lost)})` : '', some(moved), gone.length ? `removed ${some(gone)}` : ''].filter(Boolean)
            if (told.length) notes.push(`slide ${num(s)}: layout ${JSON.stringify(o.layout)} ${told.join('; ')}`)
            const made = els.filter((e) => !here.has(e) && !s.elements.some((d) => d !== e && d.id === e.id)).map((e) => `${num(s)}/${e.id}`)
            if (moved.length) replies[i].ids = made
            did++
          }
        }
        delete o.layout
      }
      for (const k of Object.keys(o)) if (!SLIDE_FIELDS.has(k)) { refuse(`${k} is not a slide field a patch sets (${[...SLIDE_FIELDS].join(', ')})`); delete o[k] }
      if (!fits(o.notes, 'notes')) delete o.notes
      did += writeFields(s as unknown as Obj, o, true, detach, `slide ${num(s)}`)
      if (!did && replies[i].ok) replies[i].unchanged = true
      wrote(s)
    },
    remove(r) {
      const s = slideRef(isObj(r) ? r.slide : r)
      if (typeof s === 'string') { name(said('remove', isObj(r) ? r.slide : r)); refuse(s); return }
      if (!only(r, 'remove', ['slide'])) return
      const states = work.filter((x) => x.stateOf === s.id)
      name(states.length ? `remove ${num(s)} (+${states.length} states)` : `remove ${num(s)}`)
      for (const x of [s, ...states]) work.splice(work.indexOf(x), 1)
      if (!work.length) { refuse('a deck keeps at least one slide'); work.push(s, ...states) }
    },
    add(a) {
      if (!isObj(a)) { name('add'); refuse('an add is {after, from?|layout?, id?, title?, body?, …, notes?, elements?}'); return }
      const anchor = a.after === 0 || a.after === undefined ? null : slideRef(a.after)
      if (typeof anchor === 'string') { name(`add after ${String(a.after)}`); refuse(anchor); return }
      name(`add after ${anchor ? num(anchor) : 0}`)
      if (!only(a, 'add', ['after', 'from', 'layout', 'id', 'notes', 'elements', 'background', 'transition', 'hidden', 'unnumbered', 'name', ...ADD_ROLES])) return
      if (over('add', ADD_MAX)) return
      const id = ownId(a.id)
      if (id === false) return
      const sid = id ?? freshId('slide')
      const roleTexts = ADD_ROLES.filter((r) => str(a[r]) && (a[r] as string).trim())
      if (![...roleTexts.map((r) => fits(a[r], r)), fits(a.notes, 'notes')].every(Boolean)) return
      const given = Array.isArray(a.elements) ? (a.elements as unknown[]) : []
      if (given.length > INSERT_MAX) { refuse(`elements: ${given.length} elements; an add takes ${INSERT_MAX} at most (insert the rest by the slide's id)`); return }
      // the given elements, compact, with slot and token names as values
      const raw: Obj[] = a.from !== undefined ? [] : roleTexts.map((r) => ({ type: 'text', role: r, md: a[r] }))
      const nRoles = raw.length
      for (const x of given) {
        if (!isObj(x)) { refuse('elements: each is a compact element object'); continue }
        if (!['md', 'text', 'html', 'content'].every((k) => fits(x[k], `elements ${k}`))) continue
        const el = literals(x)
        if (!el) continue
        if (str(el.id) && ownId(el.id) === false) continue
        raw.push(el)
      }
      /** expand `raw` onto slide `sid` (on `layout`); the given elements come
       *  last, in order: a frame among them takes its children in the array's
       *  order, and each place asked is read back */
      const expand = (layout?: string): Slide => {
        const { doc: x, stats } = expandDocWithStats({ compact: true, size: doc.size, theme: doc.theme, layouts: doc.layouts, slides: [{ id: sid, ...(layout ? { layout } : {}), elements: raw }] })
        const out = x.slides[0]
        const tail = out.elements.slice(-(raw.length - nRoles) || out.elements.length)
        if (tail.length === raw.length - nRoles) {
          tail.forEach((el, k) => asked(el, raw[nRoles + k]))
          for (const f of tail) if (isFrame(f) && tail.some((c) => c.parentId === f.id)) reflowByArray(out, f.id)
        }
        for (const n of stats.notes) notes.push(`add ${sid}: ${n.reason}`)
        autoHeight.push(...stats.autoHeight)
        stacks.push(...stats.stacks)
        for (const el of out.elements) taken.add(el.id)
        return out
      }
      let slide: Slide
      if (a.from !== undefined) {
        // a duplicate (editor.ts duplicateSlide): element ids kept, so it
        // morphs with its source; a component main arrives as a copy
        const src = slideRef(a.from)
        if (typeof src === 'string') { refuse(`from: ${src}`); taken.delete(sid); return }
        if (a.layout !== undefined) { refuse('layout: an add takes from or layout, not both; add from, then slide {layout}'); taken.delete(sid); return }
        slide = clone(src)
        slide.id = sid
        delete slide.comments
        delete slide.stateOf
        adoptComponents(slide.elements, view())
        for (const r of roleTexts) {
          const bodies = slide.elements.filter((x) => x.role === 'body')
          const t = (r === 'left' ? bodies[0] : r === 'right' ? bodies[1] : slide.elements.find((x) => x.role === r)) as El | undefined
          if (!t || t.type !== 'text') { refuse(`${r}: slide ${num(src)} has no text with role ${r === 'left' || r === 'right' ? 'body' : r}; its roles are ${[...new Set(slide.elements.map((x) => x.role).filter(Boolean))].join(', ') || 'none'}`); continue }
          t.html = toHtml(a[r] as string)
        }
        // elements given beside from join the duplicate, above what it holds
        if (raw.length) { const more = expand().elements; slide.elements.push(...more); for (const f of more) if (isFrame(f) && more.some((c) => c.parentId === f.id)) reflowByArray(slide, f.id) }
      } else {
        const layout = str(a.layout) ? a.layout : roleTexts.length ? ADD_LAYOUT_DEFAULT : undefined
        if (layout && !findLayout(layout, view() as unknown as Obj)) { refuse(`no layout ${JSON.stringify(layout)}; the outline's header lists them (or add from: <slide>)`); taken.delete(sid); return }
        slide = expand(layout)
      }
      if (!replies[i].ok) { taken.delete(sid); return }
      if (str(a.notes)) slide.notes = a.notes
      const fields: Obj = {}
      for (const k of ['background', 'transition', 'hidden', 'unnumbered', 'name']) if (a[k] !== undefined) fields[k] = a[k]
      writeFields(slide as unknown as Obj, fields, true, true, `slide ${sid}`)
      // after its anchor's unit (never between a slide and its states), and
      // after the slides this patch already put there
      const key = anchor ? parentSlide(anchor) : null
      const prev = lastAdded.get(key)
      const at = prev && work.includes(prev) ? work.indexOf(prev) + 1 : key ? unitEnd(key) + 1 : 0
      work.splice(at, 0, slide)
      lastAdded.set(key, slide)
      wrote(slide)
      for (const el of slide.elements) wrote(el)
      name(`add ${sid} after ${anchor ? num(anchor) : 0}`)
      replies[i].ids = [sid]
    },
    move(m) {
      const s = isObj(m) ? slideRef(m.slide) : 'a move is {slide, to}'
      const t = isObj(m) ? slideRef(m.to) : 'a move is {slide, to}'
      name(isObj(m) ? `move ${String(m.slide)}→${String(m.to)}` : 'move')
      if (typeof s === 'string' || typeof t === 'string') { refuse(typeof s === 'string' ? s : t as string); return }
      name(`move ${num(s)}→${num(t)}`)
      if (!only(m, 'move', ['slide', 'to'])) return
      // units move whole (editor/slidesel.ts moveBlock): a parent carries its
      // states; a state never leaves its parent
      if (s.stateOf && parentSlide(s) !== s) { refuse(`slide ${num(s)} is a state of slide ${num(parentSlide(s))} and moves with it; move slide ${num(parentSlide(s))}`); return }
      const tp = parentSlide(t)
      if (tp === s) { replies[i].unchanged = true; return }
      const si = work.indexOf(s), ti = work.indexOf(tp)
      const drop = ti > si ? unitEnd(tp) + 1 : ti
      const next = moveBlock(work, [si], drop)
      if (next === work) { replies[i].unchanged = true; return }
      work.splice(0, work.length, ...next)
    },
  }

  for (i = 0; i < list.length; i++) {
    const o = list[i]
    if (o.bad) { refuse(o.bad); continue }
    try { run[o.verb](o.arg) } catch (err) { refuse(`could not apply: ${String((err as Error)?.message ?? err)}`) }
  }

  // a field an op changed on a component copy is the copy's own from then
  // on (component.over, as a copy's `texts` are): its main, edited in the
  // same patch or later, no longer writes over it
  for (const s of work) for (const e of s.elements as El[]) {
    const c = e.component, m = keyBy.get(e)
    if (!c || c.main || !m) continue
    const was = origById.get(s.id)?.elements.find((x) => x.id === e.id) as El | undefined
    const mine = [...m.keys()].filter((k) => !COPY_OWN.has(k) && differ(e[k], was?.[k]))
    if (mine.length) c.over = [...new Set([...(c.over ?? []), ...mine])].sort()
  }

  // ---- gate and clean what changed; keep the original object for what did not
  // the addresses the deck already loads, read only when a changed element names one
  let before: Set<string> | undefined
  const loads = new Set<string>()
  const refuseAll = (o: object, reason: string) => { for (const k of writers.get(o) ?? []) refuse(reason, k) }
  const next = work.map((s) => {
    const o = origById.get(s.id)
    if (o && JSON.stringify(o) === JSON.stringify(s)) return o
    const label = num(s)
    const origEls = new Map((o?.elements ?? []).map((e) => [e.id, e]))
    const els: SlideElement[] = []
    for (const el of s.elements) {
      const was = origEls.get(el.id)
      if (was && JSON.stringify(was) === JSON.stringify(el)) { els.push(was); continue }
      const { result, dropped } = withDropReport(() => sanitizeElement(clone(el)))
      if (!result) {
        refuseAll(el, `${label}/${el.id} would not be a valid ${el.type} (${dropped.map((d) => `${d.path.replace(/^\//, '') || 'element'}: ${d.reason}`).join('; ')})`)
        if (was) els.push(was)
        continue
      }
      const said = new Set<string>()
      for (const d of dropped) {
        const top = d.path.split('/')[1] ?? ''
        said.add(top)
        const k = keyBy.get(el)?.get(top)
        const why = `${label}/${el.id} ${d.path.replace(/^\//, '')}: ${d.reason}`
        if (k !== undefined) refuse(why, k); else refuseAll(el, why)
      }
      // a value the gate would keep differently (a number sent as a string, a
      // clamp) is refused by name: the reply never says ok for what the
      // document would not hold as written
      const mine = keyBy.get(el)
      for (const k of was ? [...(mine?.keys() ?? [])] : Object.keys(el)) {
        const d = said.has(k) || !(k in el) ? null : differ((result as El)[k], (el as El)[k])
        if (!d) continue
        const why = `${label}/${el.id} ${k}${keeps(d)}`, at = mine?.get(k)
        if (at !== undefined) refuse(why, at); else refuseAll(el, why)
      }
      const cleaned = clean(result as El, was as El | undefined, san)
      // stored in the element's own key order (the gate builds its own):
      // a patch and the same edit by hand leave identical JSON, so replicas
      // hash the same deck
      const g = result as El
      const stored = Object.fromEntries([...Object.keys(el).filter((k) => k in g), ...Object.keys(g).filter((k) => !(k in el))].map((k) => [k, g[k]])) as unknown as SlideElement
      // a text field the element had stays, empty, as the store keeps it
      // (store.ts carryTextFields): the reply is the deck the commit leaves
      if (was && typeof was.html === 'string' && typeof stored.html !== 'string') stored.html = ''
      if (cleaned.length) notes.push(`${label}/${el.id} ${cleaned.join(', ')}: markup the format does not keep was removed`)
      for (const u of remoteUrls(stored)) if (!(before ??= remoteUrls(doc.slides)).has(u)) loads.add(u)
      els.push(stored)
    }
    // slide-level fields, each through the slide gate
    const ns: Obj = {}
    for (const [k, v] of Object.entries(s)) {
      if (k === 'elements') { ns.elements = null; continue } // its place in the slide's key order
      const ov = o ? (o as unknown as Obj)[k] : undefined
      if (o && JSON.stringify(ov) === JSON.stringify(v)) { ns[k] = ov; continue }
      if (k === 'id') { ns.id = v; continue }
      const { result, dropped } = withDropReport(() => sanitizeSlide({ id: s.id, [k]: v }))
      if (dropped.length || !result || !(k in result)) {
        const at = keyBy.get(s)?.get(k)
        const why = `slide ${label} ${k}: ${dropped[0]?.reason ?? 'refused by the slide gate'}`
        if (at !== undefined) refuse(why, at); else refuseAll(s, why)
        if (ov !== undefined) ns[k] = ov
        continue
      }
      ns[k] = (result as unknown as Obj)[k]
      const d = differ(ns[k], v)
      if (d) { const at = keyBy.get(s)?.get(k), why = `slide ${label} ${k}${keeps(d)}`; if (at !== undefined) refuse(why, at); else refuseAll(s, why) }
    }
    ns.elements = els
    const res = ns as unknown as Slide
    return o && JSON.stringify(o) === JSON.stringify(res) ? o : res
  })
  const keys: OpsOutcome['keys'] = []
  const touched: OpsOutcome['touched'] = []
  for (const s of work) for (const h of [s, ...s.elements]) {
    for (const [k, at] of keyBy.get(h) ?? []) keys.push(sentBy.get(h)?.has(k) ? [s.id, h === s ? '' : h.id, k, at, sentBy.get(h)!.get(k)] : [s.id, h === s ? '' : h.id, k, at])
    for (const at of writers.get(h) ?? []) touched.push([s.id, h === s ? '' : h.id, at])
  }
  return { slides: next, replies, notes, autoHeight, stacks, loads: [...loads], placed, keys, touched }
}

/** The elements and attributes of markup, its text aside. A sanitizer that
 *  parses and writes markup back spells clean input its own way (an NBSP as
 *  `&nbsp;`, `<br/>` as `<br>`, a self-closed svg tag as a pair): only a
 *  change here is something REMOVED, and only that is worth a note. */
const shape = (h: string) => (h.match(/<[^/!][^>]*>|<!/g) ?? []).map((t) => (/^<[\w:-]*/.exec(t)![0] + (t.match(/\s[\w:-]+(?=\s*=)/g) ?? []).join('')).toLowerCase()).join('')

/** Clean the markup an element's patch wrote (only values that changed);
 *  returns the fields that lost markup. */
function clean(el: El, was: El | undefined, san: Sanitizers): string[] {
  const did: string[] = []
  const lost = (a: string, b: string, k: string) => { if (shape(a) !== shape(b) && !did.includes(k)) did.push(k); return b }
  if (str(el.html) && el.html !== was?.html) el.html = lost(el.html, san.html(el.html), 'html')
  if (el.type === 'table' && Array.isArray(el.rows)) {
    const wr = Array.isArray(was?.rows) ? (was!.rows as unknown as Obj[]) : []
    ;(el.rows as unknown as Obj[]).forEach((r, ri) => (Array.isArray(r.cells) ? (r.cells as Obj[]) : []).forEach((c, ci) => {
      const old = (wr[ri]?.cells as Obj[] | undefined)?.[ci]?.html
      if (str(c.html) && c.html !== old) c.html = lost(c.html, san.html(c.html), 'cells')
    }))
  }
  if (el.type === 'svg') {
    if (str(el.markup) && el.markup !== was?.markup) el.markup = lost(el.markup, san.svg(el.markup), 'markup')
    if (str(el.css) && el.css !== was?.css) { const c = san.svgCss(el.css); if (c !== el.css) { el.css = c; did.push('css') } }
  }
  if (el.link !== undefined && el.link !== was?.link && !(isWebUrl(el.link) || (str(el.link) && LINK_ID.test(el.link)))) { delete el.link; did.push('link') }
  return did
}

/** Every http(s) host+path a value refers to, wherever in a string it sits
 *  (PR #532 condition F: the fetches a patch introduces are named, never
 *  added silently). */
export function remoteUrls(v: unknown, out = new Set<string>()): Set<string> {
  if (str(v)) {
    // anywhere in a string: a src, but also an <image href> inside svg
    // markup, a css url(), a link inside text html. A namespace (xmlns=…)
    // is a name, not a place anything is loaded from.
    for (const m of v.replace(/\sxmlns(:[\w-]+)?\s*=\s*("[^"]*"|'[^']*')/gi, '').matchAll(/https?:\/\/[^\s"'<>()\\]{1,2040}/gi)) {
      try { const u = new URL(m[0].replace(/&amp;/g, '&')); out.add(u.host + (u.pathname === '/' ? '' : u.pathname)) } catch { /* not a URL */ }
    }
  } else if (Array.isArray(v)) { for (const x of v) remoteUrls(x, out) }
  else if (isObj(v)) { for (const [k, x] of Object.entries(v)) if (k !== 'comments') remoteUrls(x, out) }
  return out
}

// ---------------------------------------------------------------------------
// the whole patch: validate every op, then apply all or nothing

export interface PatchOpts {
  /** report what would happen; change nothing */
  dryRun?: boolean
  /** the hash outline() (or the last patch) gave: refused if the deck has changed since */
  base?: string
  /** apply the ops that pass even when some are refused (default: all or nothing) */
  partial?: boolean
  /** return the outline of the slides the patch touched, after it */
  outline?: boolean
}

/** An op that passed, by its index in the patch. */
export interface Applied {
  i: number
  /** the op, said back with the address it resolved to (`edit 3/sd-title`) */
  op: string
  /** addresses the op created, to name in later ops */
  ids?: string[]
  /** it changed nothing: the deck already read that way */
  unchanged?: true
}

/**
 * What a patch did. `ok: true` — the patch was TAKEN: every op passed (with
 * `partial`, at least one did), and each op in `applied` is in the deck now
 * (`committed`), would be (`dryRun`), or already was (`unchanged`).
 * `ok: false, err: 'refused'` — an op was refused and NOTHING changed;
 * `skipped` lists the refused ops and why, `detail` what to do, `applied`
 * is empty: an op that would have passed is in neither list. Each entry
 * carries its index `i` in the patch (the object form: content verbs, then
 * add, remove, move).
 */
export interface PatchReport {
  ok: boolean
  err?: 'refused'
  detail?: string
  /** whether the document changed (one undo step) */
  committed: boolean
  dryRun?: true
  /** the ops that passed (none when the patch was refused) */
  applied: Applied[]
  /** the refused ops, the first LIST_MAX of them */
  skipped: Array<Skip & { i: number }>
  /** refused ops past those listed */
  moreSkipped?: number
  /** validate() findings the patch introduced (not ones the deck already had), errors first */
  findings: Finding[]
  /** introduced findings past the first FINDINGS_MAX (validate() lists them all) */
  moreFindings?: number
  /** findings the deck had that the patch made go away */
  fixed: number
  /** what the patch did beyond the ops as written: markup removed, bindings a layout dropped, an opacity lost */
  notes?: string[]
  /** remote addresses the patch introduced (a picture the deck will now fetch, a link it now points to) */
  loads?: string[]
  /** the slide count, after */
  slides: number
  /** the deck's hash as it now stands: pass it as `base` to the next patch */
  hash: string
  /** with { outline: true }: every slide that reads differently, after */
  outline?: string
}

export type PatchError = { ok: false; err: 'bad-patch' | 'stale' | 'readonly' | 'failed'; detail: string; hash?: string }

export interface PatchEnv {
  san: Sanitizers
  /** measure text boxes written without a height (browser only) */
  fit?: (doc: BentoDoc, stats: Pick<ExpandStats, 'autoHeight' | 'stacks'>) => void
  validate?: (doc: BentoDoc) => ValidateResult
}

/**
 * Every key an op wrote, read back from the deck as the derive pass leaves
 * it (frames laid out, copies after their mains, stacks mirrored). A write
 * the deck does not keep is refused with what keeps it and what to write
 * instead; on an element an insert created it is said in `notes` (the
 * element is there, where the layout put it). So `ok` never covers a value
 * the deck does not hold.
 */
/** derive passes a patch's result may take to settle (one is the norm; a
 *  copy following a main a token moved takes three; a connector in a
 *  hugging frame converges to the hundredth in about nine) */
export const SETTLE_MAX = 12

/**
 * Derive passes until the deck's JSON stops changing — judged on the JSON,
 * because derive's own flag can stay true on a deck that no longer moves
 * (a connector inside a frame re-routed to where it already is). Returns the
 * deck and what still moves after SETTLE_MAX passes (`slide id/element id`,
 * or a slide id; empty = settled): a derive cycle, which the next commit
 * would move again.
 */
export function settleDeck(d: BentoDoc): { doc: BentoDoc; moving: string[] } {
  const c = clone(d), mem = { palette: paletteSignature(d), tokens: tokenSignature(d) }
  let was = JSON.stringify(c.slides)
  for (let p = 0; p <= SETTLE_MAX; p++) {
    derive(c, mem)
    const now = JSON.stringify(c.slides)
    if (now === was) return { doc: c, moving: [] }
    was = now
  }
  const before = clone(c.slides)
  derive(c, mem)
  const moving: string[] = []
  c.slides.forEach((s, n) => {
    const o = before[n]
    const els = s.elements.filter((e) => JSON.stringify(e) !== JSON.stringify(o?.elements.find((x) => x.id === e.id)))
    // a connector first: in a cycle it is what an author can take out
    for (const e of [...els.filter((e) => (e as El).from || (e as El).to), ...els.filter((e) => !(e as El).from && !(e as El).to)]) moving.push(`${s.id}/${e.id}`)
    if (!els.length && JSON.stringify(s) !== JSON.stringify(o)) moving.push(s.id)
  })
  return { doc: c, moving: moving.length ? moving : ['?'] }
}

/** The patch leaves the deck moving where it did not move before (`fresh`):
 *  refuse the ops that start that, found by halving (a few runs, not one per
 *  op; ops that start it only together are refused together), naming what
 *  keeps moving. */
function unsettled(doc: BentoDoc, list: Op[], r: OpsOutcome, san: Sanitizers, fresh: string[], pre: string[]) {
  const live = r.replies.flatMap((x, k) => (x.ok && !x.unchanged ? [k] : []))
  const starts = (ks: number[]) => {
    const o = applyOps(doc, list.map((op, j) => (ks.includes(j) ? op : { ...op, bad: 'held back' })), san)
    return settleDeck({ ...doc, slides: o.slides } as BentoDoc).moving.some((m) => !pre.includes(m))
  }
  const find = (ks: number[]): number[] => {
    if (ks.length < 2) return ks
    const a = ks.slice(0, ks.length >> 1), b = ks.slice(ks.length >> 1)
    const hit = [...(starts(a) ? find(a) : []), ...(starts(b) ? find(b) : [])]
    return hit.length ? hit : ks
  }
  // what starts it may be an op already refused (one writing what kept
  // moving before): then no op that passed is to blame
  if (r.replies.some((x) => !x.ok) && !starts(live)) return
  const bad = find(live)
  const [sid, eid] = fresh[0].split('/')
  const s = r.slides.find((x) => x.id === sid), e = eid ? s?.elements.find((x) => x.id === eid) as El | undefined : undefined
  const n = doc.slides.findIndex((x) => x.id === sid)
  const what = `${n < 0 ? sid : n + 1}${eid ? '/' + eid : ''}${e && (e.from || e.to) ? (e.parentId ? ` (a connector in frame ${e.parentId})` : ' (a connector)') : ''}`
  // a duplicate of what already moved (add … from a slide with a cycle): the way out is the original's
  const twin = eid ? pre.find((m) => m.slice(m.indexOf('/') + 1) === eid) : undefined
  const tn = twin ? doc.slides.findIndex((x) => x.id === twin.split('/')[0]) : -1
  // every connector in a frame that keeps moving there has to leave it
  const tcs = tn < 0 ? [] : (doc.slides[tn].elements as El[]).filter((c) => c.parentId && (c.from || c.to) && pre.includes(`${doc.slides[tn].id}/${c.id}`))
  const tw = tcs.length ? `${tn + 1}/${eid}` : undefined
  // (by slide id: it holds whether or not this patch moves slides)
  const tops = JSON.stringify(tcs.map((c) => wayOut(c, `${doc.slides[tn].id}/${c.id}`)))
  for (const k of bad) {
    const x = r.replies[k]
    x.ok = false
    delete x.unchanged
    x.reason = addReason(x.reason, `the deck does not settle once laid out after it: ${what} keeps moving; ${tw ? `so does ${tw} before this patch: send ${tops} first` : /connector in frame/.test(what) ? 'keep a connector out of frames (leave out parentId)' : `place ${eid ? eid : 'it'} outside its frame, or send the op without the field that moves it`}`)
  }
}

/** Ops that write what kept moving before the patch and still does (`stuck`:
 *  a derive cycle the deck already had, FU-60), or place something in it:
 *  nothing they write would hold, so each is refused, naming what moves it
 *  and the way out: every connector laid out by a frame there that keeps
 *  moving leaves its frame, as one op list to send as it is. An op that is
 *  part of that way out, sent without the rest, is refused naming the rest;
 *  with all of it nothing is stuck, and each op is read back as any other. */
function stillMoving(doc: BentoDoc, r: OpsOutcome, stuck: string[], pre: string[]) {
  for (const [sid, eid, i] of [...r.touched, ...r.placed]) {
    if (!stuck.includes(eid ? `${sid}/${eid}` : sid)) continue
    // (stuck moved before the patch: it is all in doc)
    const n = doc.slides.findIndex((s) => s.id === sid), a = (id: string) => `${n + 1}/${id}`
    const els = doc.slides[n].elements as El[], p = els.find((x) => x.id === eid)?.parentId
    // what moves it: the connectors laid out by a frame that keep moving; the
    // ones this patch takes out of their frame (or deletes) are on their way
    const now = r.slides.find((s) => s.id === sid)?.elements ?? []
    // (all that moved before: the patch is refused whole or holds back ops,
    // so a list read off its own result would leave the deck moving)
    const cs = els.filter((x) => x.parentId && (x.from || x.to) && pre.includes(`${sid}/${x.id}`))
    const out = (c: El) => !now.some((x) => x.id === c.id && x.parentId)
    const rest = cs.filter((c) => !out(c)), mine = cs.some((c) => c.id === eid && out(c))
    // the list names the slide by id: it holds whether or not this patch
    // (taken in part, or moving or adding slides) renumbers the deck
    const ops = (l: El[]) => JSON.stringify(l.map((c) => wayOut(c, `${sid}/${c.id}`)))
    const gone = cs.filter((c) => wayOut(c, '').op === 'delete')
    // named by frame: "connectors 2/cl, 2/cl2 in frame cf"
    const frames = [...new Set(cs.map((c) => c.parentId!))]
    const named = frames.map((f) => `${cs.filter((c) => c.parentId === f).map((c) => a(c.id)).join(', ')} in frame ${f}`).join(', ')
    const [cause, way] = !rest.length ? [`the layout there never settles${p ? `, in frame ${p}` : ''}`, p ? 'take it out with "parentId": null first' : 'write what lays it out instead']
      : [cs.length === 1 && cs[0].id === eid ? `a connector in frame ${p}` : cs.length === 1 ? `connector ${named} moves it` : `connectors ${named} move it`,
        mine || rest.length < cs.length ? `${rest.map((c) => a(c.id)).join(', ')} must leave in the same patch: send ${ops(cs)}`
        : `take ${cs.length > 1 ? 'them' : 'it'} out of the frame, in this patch or before it${gone.length ? ` (${gone.map((c) => a(c.id)).join(', ')} ${gone.length > 1 ? 'have' : 'has'} grown past what a deck holds, so ${gone.length > 1 ? 'they go' : 'it goes'})` : ''}: send ${ops(cs)}`]
    const x = r.replies[i]
    let say = `${eid ? a(eid) : `slide ${n + 1}`} keeps moving before this patch (${cause}), so a write to it cannot be confirmed: ${way}`
    // the op list is what has to arrive whole: the names go first if need
    // be (room is kept for the start of a reason the op already has)
    const room = REASON_MAX - (x.reason ? Math.min(x.reason.length, 57) + 3 : 0)
    if (say.length > room) say = say.replace(` (${cause})`, ` (connectors in frame${frames.length > 1 ? 's' : ''} ${frames.join(', ')} move it)`)
    // too many to list in a reason: how to find them instead
    if (say.length > room) say = `${say.slice(0, say.indexOf(': ') + 2)}all ${cs.length} connectors in frame${frames.length > 1 ? 's' : ''} ${frames.join(', ')} must leave in one patch, each with "parentId": null (outline({ slide: ${n + 1} }) lists them)`
    // one op writing two elements there: the way out is said once
    if (x.reason?.includes(say) || (rest.length && x.reason?.includes(`send ${ops(cs)}`))) continue
    x.ok = false
    delete x.unchanged
    x.reason = addReason(x.reason, say)
  }
}

/** Bindings the derive pass dropped that no op wrote (a copy following a
 *  main whose token changed, a layout re-placing a bound value): noted. */
function lostRefs(doc: BentoDoc, next: BentoDoc, cand: BentoDoc, r: OpsOutcome, still: Set<string>) {
  const lost: string[] = []
  next.slides.forEach((s) => {
    const c = cand.slides.find((x) => x.id === s.id)
    if (!c) return
    const n = doc.slides.findIndex((x) => x.id === s.id)
    for (const h of [s, ...s.elements] as El[]) {
      const g = (h === (s as unknown) ? c : c.elements.find((e) => e.id === h.id)) as El | undefined
      if (still.has(`${s.id}/${h.id}`)) continue
      for (const [p, ref] of Object.entries(h.themeRefs ?? {})) if (g && !g.themeRefs?.[p]) lost.push(`${n < 0 ? s.id : n + 1}${h === (s as unknown) ? '' : '/' + h.id} ${p}=${ref}`)
    }
  })
  if (lost.length) r.notes.push(`the deck as laid out dropped ${lost.length} bindings no op wrote: ${lost.slice(0, 8).join(', ')}${lost.length > 8 ? ` (+${lost.length - 8})` : ''}`)
}

/** An element (or, with eid '', the slide) by ids. */
const find = (d: BentoDoc, sid: string, eid: string) => { const s = d.slides.find((x) => x.id === sid); return (eid ? s?.elements.find((e) => e.id === eid) : s) as El | undefined }
/** Verbs whose whole effect is the keys they write. */
const KEYED = new Set(['edits', 'notes', 'cells', 'chart', 'style', 'set', 'slide'])

function kept(doc: BentoDoc, next: BentoDoc, cand: BentoDoc, list: Op[], r: OpsOutcome, still: Set<string>) {
  const mine = new Set<number>()
  for (const t of r.keys) {
    const [sid, eid, k, i] = t
    const x = r.replies[i], a = find(next, sid, eid), b = find(cand, sid, eid)
    // an element placed in a frame is laid out as it is placed: the place asked is what was sent
    const sent = t.length > 4 ? t[4] : a?.[k]
    if ((!x.ok && !mine.has(i)) || !a || !b || still.has(`${sid}/${eid}`) || !differ(sent, b[k])) continue
    const n = doc.slides.findIndex((s) => s.id === sid)
    const f = b.parentId ? cand.slides.find((y) => y.id === sid)!.elements.find((e) => e.id === b.parentId) : undefined
    const was = `${n < 0 ? sid : n + 1}/${eid} ${k}: `
    // to the hundredth the layout keeps (layout.ts r2)
    const r2 = (v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)
    const by = `${short(r2(b[k]))}, not ${short(r2(sent))}`
    const pos = k === 'x' || k === 'y', fill = b.sizing?.[k as 'w'] === 'fill'
    const grid = isFrame(f) && f.layout.dir === 'grid'
    const main = grid || (isFrame(f) && (f.layout.dir === 'row') === (k === 'x' || k === 'w'))
    // whatever keeps it, the reason says what to write instead
    let why = `the deck keeps ${by}`, how = b.component && !b.component.main
      ? `; it follows its main (component ${b.component.id}): write the main, or set the copy's field in an op of its own`
      : b.type === 'shape' && (b.fills || b.strokes) ? '; it is drawn from its fills/strokes list: write that'
      : '; it is derived from a token, slot or main: write that instead'
    if (isFrame(f) && /^[xywh]$/.test(k) && (pos || fill || ((!main || grid) && f.layout.align === 'stretch'))) {
      why = `frame ${f.id} lays it out at ${by}`
      how = `; ${pos ? (main ? '"at" picks its slot' : `the frame's align places it`) : fill ? `it fills: "sizing": {"${k}": "fixed"} keeps a size` : `the frame's align stretches it`}, "parentId": null frees it`
    } else if (isFrame(b) && b.layout.hug && (k === 'w' || k === 'h')) { why = `it hugs its children at ${by}`; how = '; "layout": {"hug": false} keeps a size' }
    else if ((b.from || b.to) && /^([xywh]|rotation|flip[XY]?)$/.test(k)) { why = `it connects ${[b.from, b.to].filter(Boolean).map((c) => (c as { el: string }).el).join(' and ')}, at ${by}`; how = '; move those, or "from": null, "to": null frees it' }
    // a new element is there, where the layout put it: said, not refused
    if (list[i].verb === 'insert' || list[i].verb === 'add') { if (!r.notes.includes(was + why)) r.notes.push(was + why); continue }
    why += how
    mine.add(i)
    x.ok = false
    delete x.unchanged
    x.reason = cut(x.reason ? `${x.reason}; ${was}${why}` : was + why, REASON_MAX)
  }
}

const findingKey = (f: Finding) => [f.code, f.slide ?? '', f.element ?? '', f.path ?? ''].join('\u001f')

/**
 * Run a patch against `doc`: the next document (null when nothing should
 * change) and the report. Never throws, never mutates `doc`.
 */
export function patchDoc(doc: BentoDoc, input: unknown, opts: PatchOpts, env: PatchEnv): { next: BentoDoc | null; report: PatchReport | PatchError; fit?: Pick<ExpandStats, 'autoHeight' | 'stacks'> } {
  try {
    let h0: string | undefined
    const now = () => (h0 ??= deckHash(doc))
    let ops = input
    if (str(ops)) { try { ops = JSON.parse(ops) } catch (e) { return { next: null, report: { ok: false, err: 'bad-patch', detail: `the patch is not JSON (${(e as Error).message}); send a list of ops or an object of verbs`, hash: now() } } } }
    const list = normalizeOps(ops)
    if (typeof list === 'string') return { next: null, report: { ok: false, err: 'bad-patch', detail: list, hash: now() } }
    // refused whole and in one line: a reply per op would be as long as the patch
    if (list.length > OPS_MAX) return { next: null, report: { ok: false, err: 'bad-patch', detail: `a patch carries ${OPS_MAX} ops at most and this one has ${list.length}; send it in parts`, hash: now() } }
    if (opts.base !== undefined && opts.base !== now()) {
      return { next: null, report: { ok: false, err: 'stale', detail: `the deck changed since base ${String(opts.base)} (now ${now()}); read outline() again`, hash: now() } }
    }
    // Run, settle, read back. A refused op must leave nothing behind, not
    // even the fields it wrote before it was refused: with `partial` the
    // patch runs again from `doc` with the refused ops held back, until no op
    // is newly refused (each round holds one more, so this ends; a relative
    // op such as style bigger still applies once).
    const held = new Map<number, Reply>()
    let r!: OpsOutcome
    let preMoving: string[] | undefined
    /** what still moves after the patch (a cycle it did not start): no finding is judged on it */
    let moves: string[] = []
    const moved = () => (preMoving ??= settleDeck(doc).moving)
    let next = doc, cand = doc, changed = false
    for (let round = 0; round <= list.length; round++) {
      r = applyOps(doc, held.size ? list.map((o, k) => held.has(k) ? { ...o, bad: 'held back' } : o) : list, env.san)
      for (const [k, x] of held) r.replies[k] = x
      changed = r.slides.length !== doc.slides.length || r.slides.some((x, k) => x !== doc.slides[k])
      next = { ...doc, slides: r.slides } as BentoDoc
      cand = doc
      moves = []
      if (changed) {
        if (env.fit && (r.autoHeight.length || r.stacks.length)) env.fit(next, r)
        // the deck as it stands once the derive pass has followed the commit
        // (copies after their mains, frames laid out), run to its fixed
        // point: what the report describes, and what patchstore leaves the
        // live deck holding. The palette and the tokens are the document's own.
        const done = settleDeck(next)
        moves = done.moving
        // a deck that moved before the patch is not the patch's doing: only
        // what moves now and did not then is blamed on an op
        const pre = done.moving.length ? moved() : []
        const fresh = done.moving.filter((m) => !pre.includes(m))
        cand = done.doc
        // what moved before and still does takes no write; what the patch
        // stopped is read back below
        const stuck = done.moving.filter((m) => pre.includes(m))
        if (stuck.length) stillMoving(doc, r, stuck, pre)
        if (fresh.length) unsettled(doc, list, r, env.san, fresh, pre)
        else { const still = new Set(done.moving); kept(doc, next, cand, list, r, still); lostRefs(doc, next, cand, r, still) }
      } else if (r.touched.length && moved().length) stillMoving(doc, r, moved(), moved())
      const fresh = r.replies.flatMap((x, k) => (!x.ok && !held.has(k) ? [k] : []))
      if (!opts.partial || !fresh.length) break
      for (const k of fresh) held.set(k, r.replies[k])
    }
    // `unchanged` is what the gate leaves: a write it normalises back to the
    // stored value (edge spaces, a tab) changed nothing
    const byOp = new Map<number, OpsOutcome['keys']>()
    for (const t of r.keys) byOp.set(t[3], [...(byOp.get(t[3]) ?? []), t])
    r.replies.forEach((x, k) => {
      const arg = list[k].arg as Obj, mine = byOp.get(k) ?? []
      if (!x.ok || x.unchanged) return
      if (changed && (!KEYED.has(list[k].verb) || !mine.length || (isObj(arg) && ('parentId' in arg || 'at' in arg || (list[k].verb === 'slide' && 'layout' in arg))))) return
      if (!changed || mine.every(([sid, eid, key]) => { const a = find(next, sid, eid), b = find(doc, sid, eid); return a && b && !differ(a[key], b[key]) })) x.unchanged = true
    })
    let refused = r.replies.filter((x) => !x.ok).length
    // taken: every op passed, or with `partial` at least one did
    let taken = !refused || (!!opts.partial && refused < list.length)
    // no undo step that changes nothing: a patch whose every write the
    // derive pass undid is refused, op by op
    // (a slide no op touched is as the store's derive pass left it)
    if (changed && taken && cand.slides.length === doc.slides.length && cand.slides.every((x, k) => r.slides[k] === doc.slides[k] || JSON.stringify(x) === JSON.stringify(doc.slides[k]))) {
      for (const x of r.replies) if (x.ok && !x.unchanged) { x.ok = false; x.reason = 'the deck as laid out reads the same: nothing would change (a frame, a main or a token puts it back); write that instead' }
      refused = r.replies.filter((x) => !x.ok).length
      taken = !!opts.partial && refused < list.length
      changed = false
    }
    const usable = changed && taken
    // taken in part: an op list in the advice for what was held back is sent
    // to the deck as committed, where the ops taken already took some
    // connectors out (or deleted them); those leave the list
    if (usable) for (const x of r.replies) if (!x.ok && x.reason?.includes('send [')) x.reason = x.reason.replace(/send (\[\{"op"[^\]]*\])/g, (_all, l: string) => {
      const left = (JSON.parse(l) as { op: string; id: string }[]).filter((o) => {
        const [sid, eid] = o.id.split('/'), e = r.slides.find((y) => y.id === sid)?.elements.find((y) => y.id === eid)
        return e && (o.op === 'delete' || e.parentId)
      })
      return left.length ? `send ${JSON.stringify(left)}` : 'the ops taken took them out: send the write again'
    })
    if (!usable) cand = doc
    let findings: Finding[] = []
    let fixed = 0
    let more = 0
    // an order an op asked for that the layout pass did not keep is said
    if (usable) for (const [sid, fid] of r.placed) {
      const order = (d: BentoDoc) => { const s = d.slides.find((x) => x.id === sid), f = s?.elements.find((e) => e.id === fid); return s && isFrame(f) ? frameChildren(s, f).map((e) => e.id).join(', ') : '' }
      const note = `${sid}/${fid}: the layout pass orders its children ${order(cand)}, not ${order(next)} as the patch placed them`
      if (order(cand) !== order(next) && !r.notes.includes(note)) r.notes.push(note)
    }
    if (usable && env.validate) {
      // an element that keeps moving stands wherever the cycle has got to
      // (the candidate is many passes ahead of the live deck): its findings
      // are no patch's doing, and are left out on both sides
      const steady = (f: Finding) => !(f.slide && f.element && moves.includes(`${f.slide}/${f.element}`))
      const had = env.validate(doc).findings.filter(steady)
      const after = env.validate(cand).findings.filter(steady)
      const hadKeys = new Set(had.map(findingKey))
      const nowKeys = new Set(after.map(findingKey))
      const rank: Record<string, number> = { error: 0, warning: 1, info: 2 }
      const fresh = after.filter((f) => !hadKeys.has(findingKey(f))).sort((a, b) => rank[a.severity] - rank[b.severity])
      findings = fresh.slice(0, FINDINGS_MAX)
      more = fresh.length - findings.length
      fixed = had.filter((f) => !nowKeys.has(findingKey(f))).length
    }
    const commit = usable && !opts.dryRun
    const all = r.replies.map((x, k) => ({ ...x, i: k }))
    const skipped = all.filter((x) => !x.ok).map((x) => ({ i: x.i, op: x.op, reason: x.reason ?? 'refused' }))
    // a list in a reply is bounded; what it leaves out is counted
    const some = (a: string[]) => (a.length > LIST_MAX ? [...a.slice(0, LIST_MAX), `… and ${a.length - LIST_MAX} more`] : a)
    const report: PatchReport = {
      ok: taken,
      ...(taken ? {} : { err: 'refused' as const, detail: `nothing was changed: ${refused} of ${list.length} ops were refused (see skipped). Fix and resend${opts.partial ? '' : ', or pass { partial: true }'}.` }),
      committed: commit, ...(opts.dryRun ? { dryRun: true as const } : {}),
      applied: taken ? all.filter((x) => x.ok).map((x) => ({ i: x.i, op: x.op, ...(x.ids ? { ids: x.ids } : {}), ...(x.unchanged ? { unchanged: true as const } : {}) })) : [],
      skipped: skipped.slice(0, LIST_MAX), ...(skipped.length > LIST_MAX ? { moreSkipped: skipped.length - LIST_MAX } : {}),
      findings, ...(more ? { moreFindings: more } : {}), fixed,
      // a note or a load describes a change: a patch that changed nothing has none
      ...(r.notes.length && usable ? { notes: some(r.notes.map((n) => cut(n, REASON_MAX))) } : {}),
      ...(r.loads.length && usable ? { loads: some(r.loads) } : {}),
      slides: (commit ? r.slides : doc.slides).length,
      hash: commit ? deckHash(cand) : now(),
    }
    if (opts.outline && usable) {
      // every slide that reads differently, a copy that followed its main on another slide included
      const was = new Map(doc.slides.map((s) => [s.id, JSON.stringify(s)]))
      const blocks = cand.slides.map((s, k) => (was.get(s.id) === JSON.stringify(s) ? '' : slideOutline(cand, k + 1))).filter(Boolean)
      let size = 0
      const fit = blocks.filter((b) => (size += b.length + 1) <= OUTLINE_MAX)
      report.outline = [...fit, ...(fit.length < blocks.length ? [`# … ${blocks.length - fit.length} more slides changed: outline() shows them`] : [])].join('\n')
    }
    return { next: commit ? next : null, report, fit: { autoHeight: r.autoHeight, stacks: r.stacks } }
  } catch (e) {
    return { next: null, report: { ok: false, err: 'failed', detail: `the patch could not be run (${String((e as Error)?.message ?? e)}); nothing was changed` } }
  }
}
