// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// What "Replace from JSON…" does with the text BEFORE the document gate sees
// it, and what it tells the person about the result. Pure (no DOM; its two
// imports are a list of keys and a walk over plain data) so
// scripts/test-slides-pastejson.ts runs it under plain node.
//
// The text comes back from a chatbot. Chat tools wrap code in a Markdown fence,
// put a sentence before it, leave a trailing comma, or stop mid-reply at their
// length limit. Two repairs cover the first three, and both only REMOVE
// characters a person did not mean as data: the fence and the prose around the
// JSON, and a comma directly before `}` or `]`. Nothing is ever added, so a
// reply that was cut off is refused (with that reason), never closed up — a
// closed-up reply would apply a deck with its tail silently missing. Every
// repair is named, so the dialog can say what it did.
//
// The scan below is a JSON syntax checker, not a parser: it walks the text the
// person pasted, in that text's own offsets, so a syntax error is reported at
// the line and column they can find in the textarea (engine messages differ:
// Safari's carry no position at all). The cleaned text then goes through
// parseDocInputReport and the untrusted shape gate exactly as before.

import { FROM_LIVE } from '../../../kernel/src/docfields.ts'
import { referencedAssetKeys } from '../assets.ts'

export type Repair = 'fence' | 'prose' | 'commas'

export type Rejection =
  | { code: 'empty' }
  | { code: 'no-json' }
  | { code: 'cut-off' }
  | { code: 'syntax'; line: number; col: number }
  | { code: 'not-document' }
  | { code: 'no-slides' }

export interface Cleaned {
  /** the JSON to hand to the document parser ('' when `error` is set) */
  json: string
  /** what was removed to get there, in the order it was done */
  repaired: Repair[]
  /** how many trailing commas were removed */
  commas: number
  error?: Rejection
}

const WS = /[ \t\n\r]/
const NUM = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y
const ESC = /\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})/y

interface Scan { end: number; commas: number[]; err?: number; eof?: boolean }

/** Walk one JSON object starting at `s[i] === '{'`, allowing a trailing comma
 *  before a closer (recorded, to be removed). Stops at the matching `}`. */
function scan(s: string, i: number, stop: number): Scan {
  const commas: number[] = []
  const closers: string[] = []
  // 0: a value is due, 1: a value just ended, 2: an object key is due
  let want = 0
  // the token before: 'o' an opener, 'c' a comma, '' anything else
  let prev = ''
  let comma = -1
  const fail = (at: number, eof = at >= stop): Scan => ({ end: at, commas, err: at, eof })
  for (;;) {
    while (i < stop && WS.test(s[i])) i++
    if (i >= stop) return fail(i)
    const c = s[i]
    const top = closers[closers.length - 1]
    if (c === top && (want === 1 || prev === 'o' || prev === 'c')) {
      if (want !== 1 && prev === 'c') commas.push(comma)
      closers.pop(); i++; want = 1; prev = ''
      if (!closers.length) return { end: i, commas }
      continue
    }
    if (want === 1) {
      if (c !== ',') return fail(i)
      comma = i++; prev = 'c'; want = top === '}' ? 2 : 0
      continue
    }
    if (want === 2 && c !== '"') return fail(i)
    prev = ''
    if (c === '{' || c === '[') { closers.push(c === '{' ? '}' : ']'); i++; want = c === '{' ? 2 : 0; prev = 'o'; continue }
    if (c === '"') {
      i++
      for (;;) {
        if (i >= stop) return fail(i)
        const d = s[i]
        if (d === '"') { i++; break }
        if (d === '\\') {
          if (i + 6 > stop && /^\\(u[0-9a-fA-F]{0,3})?$/.test(s.slice(i, stop))) return fail(stop)
          ESC.lastIndex = i
          if (!ESC.test(s)) return fail(i)
          i = ESC.lastIndex
          continue
        }
        if (d < ' ') return fail(i, false)
        i++
      }
      if (want === 2) {
        while (i < stop && WS.test(s[i])) i++
        if (i >= stop) return fail(i)
        if (s[i] !== ':') return fail(i)
        i++; want = 0
      } else want = 1
      continue
    }
    NUM.lastIndex = i
    if (NUM.test(s)) {
      i = NUM.lastIndex; want = 1
      // `1.` or `2e+` at the very end: a number the reply stopped inside
      if (/^(\.|[eE][+-]?)$/.test(s.slice(i, stop))) return fail(stop)
      continue
    }
    const lit = ['true', 'false', 'null'].find((w) => s.startsWith(w, i))
    if (lit) { i += lit.length; want = 1; continue }
    // a literal or a sign cut off at the very end is truncation, not a typo
    const rest = s.slice(i, stop)
    if (['true', 'false', 'null', '-'].some((w) => w.startsWith(rest))) return fail(stop)
    return fail(i, false)
  }
}

/** 1-based line and column of an offset in `s`. */
export function lineCol(s: string, at: number): { line: number; col: number } {
  const before = s.slice(0, at)
  const line = before.split('\n').length
  return { line, col: at - before.lastIndexOf('\n') }
}

/**
 * Find the document JSON in pasted text and make it parseable, or say why it
 * cannot be. Takes the first fenced block whose content is an object, else
 * the whole text; inside that, the object that starts at the first `{`
 * followed by a key (or `}`), up to its matching `}`.
 */
export function cleanPastedJson(text: string): Cleaned {
  const out: Cleaned = { json: '', repaired: [], commas: 0 }
  if (!text.trim()) return { ...out, error: { code: 'empty' } }
  let from = 0, to = text.length
  const fence = /(^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n/g
  for (let m; (m = fence.exec(text));) {
    const a = m.index + m[0].length
    const close = text.indexOf('\n' + m[2], a - 1)
    const b = close < 0 ? text.length : close
    if (text.slice(a, b).trim().startsWith('{')) {
      from = a; to = b
      out.repaired.push('fence')
      break
    }
    if (close < 0) break
    fence.lastIndex = close + 1
  }
  let start = -1
  for (let i = text.indexOf('{', from); i >= 0 && i < to; i = text.indexOf('{', i + 1)) {
    if (/^\{\s*["}]/.test(text.slice(i, i + 64))) { start = i; break }
    if (start < 0) start = i
  }
  if (start < 0 || start >= to) return { ...out, error: { code: 'no-json' } }
  // a fence the reply never closed: the scan runs to the end of the text
  const r = scan(text, start, to)
  if (r.err !== undefined) {
    return { ...out, error: r.eof ? { code: 'cut-off' } : { code: 'syntax', ...lineCol(text, r.err) } }
  }
  if (text.slice(0, start).replace(/(^|\n)[ \t]*(`{3,}|~{3,})[^\n]*(?=\n)/, '').trim() ||
      text.slice(r.end).replace(/^\s*(`{3,}|~{3,})/, '').trim()) out.repaired.push('prose')
  let json = ''
  let at = start
  for (const c of r.commas) { json += text.slice(at, c); at = c + 1 }
  json += text.slice(at, r.end)
  if (r.commas.length) out.repaired.push('commas')
  return { ...out, json, commas: r.commas.length }
}

/** `s` cut to at most `max` characters as a person counts them (graphemes:
 *  an emoji, a flag or a letter with its accents is one, never split), with
 *  an ellipsis as the last one when anything was cut. Where Intl.Segmenter is
 *  missing, code points (a surrogate pair is never split). */
export function clipText(s: string, max: number): string {
  const chars = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map((x) => x.segment) : [...s]
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : s
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * Why the document parser refused JSON that parses: it is not a bento/slides
 * document (neither the format nor compact), or it carries no slide the gate
 * kept. Only called after a refusal; the parser's `null` keeps its meaning.
 */
export function docRejection(json: string): Rejection {
  let v: unknown
  try { v = JSON.parse(json) } catch { return { code: 'syntax', line: 1, col: 1 } }
  if (!isObj(v) || (v.compact !== true && v.format !== 'bento/slides')) return { code: 'not-document' }
  return { code: 'no-slides' }
}

interface HasId { id: string }
interface SlideLike extends HasId { elements: HasId[] }
/** The document as far as the summary reads it: BentoDoc fits. */
interface DocLike {
  slides: SlideLike[]
  layouts?: SlideLike[]
  title?: string
  size?: { width: number; height: number }
  theme?: { palette?: object }
  assets?: Record<string, string>
  fonts?: { family: string }[]
}

/**
 * Deep equality that ignores key order (the gate rebuilds objects). A
 * component copy's `component.sig` is skipped: it is a hash the derive pass
 * keeps of its main's JSON in key order (components.ts mainSig), so the
 * gate's rebuild changes it while nothing the person wrote has changed.
 */
export function same(a: unknown, b: unknown, comp = false): boolean {
  if (a === b) return true
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]))
  if (!isObj(a) || !isObj(b)) return false
  const keys = (o: Record<string, unknown>) => Object.keys(o).filter((k) => o[k] !== undefined && !(comp && k === 'sig'))
  const ka = keys(a)
  return ka.length === keys(b).length && ka.every((k) => k in b && same(a[k], b[k], k === 'component'))
}

export interface ReplaceSummary {
  before: number
  after: number
  added: string[]
  removed: string[]
  /** where each removed slide is in the live deck, to name it (two slides
   *  can share an id in a deck written before repeated ids were caught) */
  removedAt: number[]
  changed: string[]
  /** slides both decks have that sit somewhere else among the kept ones: the
   *  fewest that have to move to turn one order into the other */
  moved: string[]
  /** elements added, removed or edited on the slides both decks have */
  elements: number
  /** the new title, when it differs */
  title: string | null
  /** 'W×H → W×H', when the slide size differs */
  size: string
  /** the theme's settings that differ, by key; a palette slot as
   *  `palette.<slot>` (a person edits the slots one by one) */
  theme: string[]
  /** `assets` by key; `used`: removed ones the new deck still refers to */
  assets: { added: number; removed: number; changed: number; used: number }
  /** `fonts` by family; `used`: removed ones the new deck still names */
  fonts: { added: string[]; removed: string[]; changed: string[]; used: number }
  /** every other document key that differs (layouts, present, meta, …) */
  other: string[]
  /** nothing above differs: applying would change nothing a person can see */
  none: boolean
}

/** Not content, so not in the summary: identity and capability stay the open
 *  deck's whatever the reply says (FROM_LIVE), and `modified` is a stamp the
 *  editor writes on every edit. */
const ASIDE = new Set<string>([...FROM_LIVE, 'modified'])

/** The font families a string names: a stack, or the styles in rich text. */
const families = (s: string) => s.replace(/&quot;|&#39;|["']/g, '').toLowerCase().split(/[,;:<>=]/).map((x) => x.trim())
/** Does `v` name the font family `fam` (lower case)? A string counts under a
 *  font key, inside inline styles, and anywhere in the theme (`all`). */
function namesFont(v: unknown, fam: string, all: boolean, key = ''): boolean {
  if (typeof v === 'string') return (all || /font|family/i.test(key) || /font-family/i.test(v)) && families(v).includes(fam)
  if (Array.isArray(v)) return v.some((x) => namesFont(x, fam, all, key))
  return isObj(v) && Object.keys(v).some((k) => namesFont(v[k], fam, all, k))
}

/** The places in `items` whose id an earlier item, or one of `taken`, has. */
export function repeatsIn(items: readonly HasId[] | undefined, taken: Iterable<string> = []): number[] {
  const seen = new Set(taken)
  const out: number[] = []
  ;(items ?? []).forEach((x, i) => { if (seen.has(x.id)) out.push(i); else seen.add(x.id) })
  return out
}

/**
 * The places of the reply's slides whose id an earlier slide of the reply
 * already has. A chatbot asked to "duplicate slide 3" copies its object,
 * id and all; the dialog gives each of these a fresh id before the summary
 * (freshRepeats), so it arrives as a new slide, as the editor's own
 * Duplicate slide makes one. The first slide with the id keeps it.
 */
export function repeatedSlides(doc: { slides: SlideLike[] }): number[] {
  return repeatsIn(doc.slides)
}

interface ElLike extends HasId { type?: string }
interface Thread extends HasId { replies?: HasId[] }
interface RepeatSlide extends HasId { elements: ElLike[]; comments?: Thread[] }
/** What freshRepeats gave a new id, by kind. */
export interface Renamed { slides: number; elements: number; layouts: number; comments: number }

/**
 * Give every id the reply repeats a fresh one, the way the editor makes the
 * thing it copies: a slide with `slide`, an element with its type's first
 * letter (paste and Duplicate), a layout with `layout` (Save slide as
 * layout), a comment or reply with `cmt`. The FIRST holder of an id keeps
 * it, so everything that names that id (a connector's `from`/`to`, a frame
 * child's `parentId`, a comment's `elementId`, a comment on a layout) still
 * names the first; nothing is rewritten. Where ids are unique:
 *   - slides, across the deck;
 *   - elements, within their slide or layout (an id shared ACROSS slides is
 *     the morph idiom: a duplicated slide keeps its elements' ids);
 *   - layouts, across the layouts and the slides (a comment's `slideId`
 *     names either);
 *   - comment threads within their slide, replies within their thread.
 * `adopt` is given the elements that arrive as copies (a slide's, or one
 * element) while they are out of the deck: the editor's adoptComponents,
 * so a component keeps one main. Layout elements are not adopted (a
 * component lives on slides). In place; says what it renamed.
 */
export function freshRepeats(doc: { slides: RepeatSlide[]; layouts?: RepeatSlide[] }, fresh: (prefix: string) => string, adopt: (els: ElLike[]) => void = () => {}): Renamed {
  const out: Renamed = { slides: 0, elements: 0, layouts: 0, comments: 0 }
  // which slides and layouts repeat is settled before any id changes
  const slides = repeatsIn(doc.slides)
  const layouts = repeatsIn(doc.layouts, doc.slides.map((s) => s.id))
  for (const i of slides) {
    const copy = doc.slides[i]
    copy.id = fresh('slide')
    adopt(copy.elements)
    out.slides++
  }
  const inside = (s: RepeatSlide, onSlide: boolean) => {
    for (const j of repeatsIn(s.elements)) {
      const el = s.elements[j]
      el.id = fresh((el.type || 'el')[0])
      if (onSlide) adopt([el])
      out.elements++
    }
    for (const j of repeatsIn(s.comments)) { s.comments![j].id = fresh('cmt'); out.comments++ }
    for (const c of s.comments ?? []) for (const j of repeatsIn(c.replies)) { c.replies![j].id = fresh('cmt'); out.comments++ }
  }
  for (const s of doc.slides) inside(s, true)
  for (const l of doc.layouts ?? []) inside(l, false)
  for (const i of layouts) { doc.layouts![i].id = fresh('layout'); out.layouts++ }
  return out
}

/**
 * What replacing `live` with `next` does: the slides by id, their order, and
 * every other part of the document. Ids, keys and counts only. `next` is the
 * reply AFTER the gate, so what is compared is what would be applied. (A
 * slide repeating an earlier one's id is counted as added, an element
 * repeating one on its slide as an element added; the dialog never shows
 * either, freshRepeats.)
 */
export function summarizeReplace(live: DocLike, next: DocLike): ReplaceSummary {
  // by id, the first slide with it (a deck that already holds two slides
  // with one id — written before this check — has its second one replaced)
  const first = (d: DocLike) => {
    const m = new Map<string, number>()
    d.slides.forEach((s, i) => { if (!m.has(s.id)) m.set(s.id, i) })
    return m
  }
  const then = first(live)
  const now = first(next)
  const was = new Map([...then].map(([id, i]) => [id, live.slides[i]]))
  const sum: ReplaceSummary = {
    before: live.slides.length, after: next.slides.length, added: [], removed: [], removedAt: [], changed: [], moved: [], elements: 0,
    title: null, size: '', theme: [], assets: { added: 0, removed: 0, changed: 0, used: 0 }, fonts: { added: [], removed: [], changed: [], used: 0 }, other: [], none: false,
  }
  live.slides.forEach((s, i) => { if (!now.has(s.id) || then.get(s.id) !== i) { sum.removed.push(s.id); sum.removedAt.push(i) } })
  next.slides.forEach((s, i) => {
    const old = was.get(s.id)
    if (!old || now.get(s.id) !== i) { sum.added.push(s.id); return }
    if (same(old, s)) return
    sum.changed.push(s.id)
    // each element is matched with the first live one of its id not yet
    // matched: a repeat on either side is an element of its own
    const els = new Map<string, HasId[]>()
    for (const e of old.elements ?? []) els.set(e.id, [...(els.get(e.id) ?? []), e])
    for (const e of s.elements ?? []) {
      const o = els.get(e.id)?.shift()
      if (!o || !same(o, e)) sum.elements++
    }
    for (const left of els.values()) sum.elements += left.length
  })
  // Order: the kept slides, in the live order, by where the reply puts them.
  // Those on the longest rising run stay; the rest are the ones that move.
  const kept = live.slides.filter((s, i) => now.has(s.id) && then.get(s.id) === i)
  const at = kept.map((s) => now.get(s.id)!)
  const run = at.map(() => 1)
  const prev = at.map(() => -1)
  let best = -1
  at.forEach((v, i) => {
    for (let j = 0; j < i; j++) if (at[j] < v && run[j] >= run[i]) { run[i] = run[j] + 1; prev[i] = j }
    if (best < 0 || run[i] > run[best]) best = i
  })
  const stay = new Set<number>()
  for (let i = best; i >= 0; i = prev[i]) stay.add(i)
  sum.moved = kept.filter((_, i) => !stay.has(i)).map((s) => s.id)

  // The rest of the document, key by key.
  const L = live as unknown as Record<string, unknown>
  const N = next as unknown as Record<string, unknown>
  const differ = (a: unknown, b: unknown) => [...new Set([...Object.keys(isObj(a) ? a : {}), ...Object.keys(isObj(b) ? b : {})])]
    .filter((k) => !same((a as Record<string, unknown> | undefined)?.[k], (b as Record<string, unknown> | undefined)?.[k]))
  if ((live.title ?? '') !== (next.title ?? '')) sum.title = next.title ?? ''
  const px = (z?: { width: number; height: number }) => z ? z.width + '×' + z.height : '?'
  if (!same(live.size, next.size)) sum.size = px(live.size) + ' → ' + px(next.size)
  sum.theme = differ(live.theme, next.theme).flatMap((k) => {
    const slots = k === 'palette' ? differ(live.theme?.palette, next.theme?.palette) : []
    return slots.length ? slots.map((x) => 'palette.' + x) : [k]
  })
  const la = live.assets ?? {}
  const na = next.assets ?? {}
  const refs = referencedAssetKeys(next as unknown as Parameters<typeof referencedAssetKeys>[0])
  for (const k of Object.keys(na)) if (!(k in la)) sum.assets.added++; else if (la[k] !== na[k]) sum.assets.changed++
  for (const k of Object.keys(la)) if (!(k in na)) { sum.assets.removed++; if (refs.has(k)) sum.assets.used++ }
  const faces = (d: DocLike) => {
    const m = new Map<string, unknown[]>()
    for (const f of d.fonts ?? []) m.set(f.family, [...(m.get(f.family) ?? []), f])
    return m
  }
  const lf = faces(live)
  const nf = faces(next)
  for (const [fam, list] of nf) if (!lf.has(fam)) sum.fonts.added.push(fam); else if (!same(lf.get(fam), list)) sum.fonts.changed.push(fam)
  for (const fam of lf.keys()) {
    if (nf.has(fam)) continue
    sum.fonts.removed.push(fam)
    const f = fam.toLowerCase()
    if (namesFont(next.theme, f, true) || namesFont(next.slides, f, false) || namesFont(next.layouts, f, false)) sum.fonts.used++
  }
  const told = new Set(['slides', 'title', 'size', 'theme', 'assets', 'fonts'])
  sum.other = differ(L, N).filter((k) => !told.has(k) && !ASIDE.has(k))
  sum.none = !(sum.before !== sum.after || sum.added.length || sum.removed.length || sum.changed.length || sum.moved.length || sum.title !== null || sum.size || sum.theme.length ||
    sum.assets.added || sum.assets.removed || sum.assets.changed || sum.fonts.added.length || sum.fonts.removed.length || sum.fonts.changed.length || sum.other.length)
  return sum
}
