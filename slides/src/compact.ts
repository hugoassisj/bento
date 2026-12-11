// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
/**
 * The compact document — an authoring shape for agents (issue #422,
 * discussion #411 by benedictjohannes, whose bentoUtils.ts POC is the idea
 * this follows).
 *
 * A full bento/slides element carries a dozen fields no author chose:
 * rotation 0, opacity 1, weight 400, centre/middle, line height 1.25 … An agent writing a hundred-element deck spends most of its
 * output on that boilerplate. The compact form is the same document with
 * every field that equals what the editor would have inserted LEFT OUT, and
 * three conveniences on top:
 *
 *   - `"compact": true` at the top level says "expand me". Without it a
 *     document is taken as full, exactly as today — so a full file that
 *     happens to lack an optional field keeps its meaning (a text box with
 *     no `fontFamily` renders in the THEME font — and so does a compact one,
 *     which expansion leaves without a font of its own).
 *   - `elements` may nest arrays: `[title, [cardBg, cardTitle, cardBody]]`.
 *     A factory helper that returns a group is the natural way to write a
 *     card, and flattening it here means the helper needs no spread at the
 *     call site (the POC's `BentoElement | BentoElement[]`).
 *   - `id` may be omitted. A missing id is minted DETERMINISTICALLY as
 *     `${slideId}-${type}-${n}` (n = the element's index on that slide), so
 *     re-running the same generator yields the same ids, morph pairing across
 *     slides still works when the author repeats an id on purpose, and a
 *     round-trip through the editor never changes an id it did not mint.
 *
 * Round two, still compact-input only (the saved file is unchanged):
 *
 *   - A text element may OMIT `h`, or say `h: "auto"`: the box is sized to
 *     its text — the same measurement the panel's "Fit height to text" makes,
 *     on the deck's real fonts. An agent cannot know how tall three lines of
 *     24 pt Inter at 800 px are; the runtime can. Measuring needs the DOM, so
 *     this module (pure, node-importable) writes a PROVISIONAL one-line h and
 *     lists the element in `autoHeight`; compactload.ts (browser) measures and
 *     writes the real number before the document reaches the store.
 *   - A text element may carry `md` instead of `html`: markdown, converted by
 *     the SAME function the editor uses for pasted plain text
 *     (editor/markdown.ts markdownToHtml — bold, italic, code, strike, bullets
 *     and indented sub-bullets, [caption](url)). When both are present `html`
 *     wins and `md` is dropped; `md` never reaches the document.
 *
 * Round three — placement by layout and role, so an agent never writes a
 * coordinate it did not choose:
 *
 *   - A compact slide may say `"layout": "<layout id>"` (a built-in, or one
 *     of the compact document's own `layouts`). Its elements may then omit
 *     geometry and typography and carry a `role` instead — `title`, `body`,
 *     `subtitle`, `kicker`, `quote`, `attribution`, `image`, `card1`…: the
 *     layout is instantiated the way the picker does it (element ids KEPT, so
 *     slides born from the same layout still morph their chrome) and each
 *     role'd element's content is laid onto the layout's slot with that role
 *     through model.ts applyLayout — the same matching "Apply layout" in the
 *     editor uses. An element WITH explicit `x y w h` is placed as given, on
 *     top, role or not. A role the layout has no slot for stacks after the
 *     body slot's content (or, with no body slot or none that can hold it,
 *     keeps the editor's default frame) and the load report says so.
 *     `left`/`right` name the first and second `body` slot of a two-column
 *     layout; each `body` element fills the next body slot nothing else has
 *     claimed. More `body` elements than body slots STACK into the last one
 *     top-to-bottom: an equal share of the slot's height
 *     each here (pure); compactload.ts then measures each and restacks with a
 *     gap so a title and three paragraphs lay out as a reader expects.
 *
 * Round four — the deck's design system is the shortest thing to write
 * (00-READ-FIRST §6: what the deck defines wins over the editor's defaults):
 *
 *   - Names as values. `"fill": "accent1"`, `"color": "tx1 -20%"`,
 *     `"background": "bg2"` name a palette slot; `"radius": "$radius.md"`,
 *     `"fontFamily": "$font.body"` name a token. Expansion writes the resolved
 *     literal AND the `themeRefs` entry, the pair palette.ts / tokens.ts keep,
 *     so the two cannot disagree. A `themeRefs` entry whose property is left
 *     out is read the same way. A name that does not resolve is reported (with
 *     the names that do exist) and the property takes its default; so is a
 *     bare word CSS does not know (`"fill": "primary"`), which the gate would
 *     keep and the browser paint black.
 *   - The same names INSIDE a nested value, wherever the format carries a
 *     binding (a dotted themeRefs path under a bindable property): a table's
 *     `style` (`"style": { …, "headerBg": "accent1" }` → `style.headerBg`), a
 *     shadow's colour, a gradient's stops, a paint or stroke layer, a text
 *     outline; a `$token` there may also name a number (`style.radius`,
 *     `layout.gap`). Where it cannot — a table cell, a chart's `option`, the
 *     theme's own `table` and `chartPalette` — the name is written as its
 *     literal and the report says it will not follow the theme.
 *   - `{ "use": "<component id or name>", x, y, over }` is a copy of a
 *     component's main: its members with `component.key`, `off` and the
 *     main's current `sig`, so it follows later edits to the main, and only
 *     the keys `over` lists overridden. A value written in `over` takes the
 *     main's binding on that key off the copy (a literal stays the literal
 *     through every palette pass); a name there binds the copy instead.
 *   - `"like": "<slide id>"` starts a slide from an EARLIER one: its
 *     background, slide-level `themeRefs`, transition and recurring furniture
 *     (elements whose ids recur on other slides; never a role'd slot or any
 *     other element of that slide's layout, nor one of an id this slide
 *     already carries).
 *   - Theme-first defaults: a text element's omitted `fontFamily` stays
 *     ABSENT (it renders in the theme font, as in a full document), a shape's
 *     omitted `fill` is bound to `accent1`, a slide's omitted background is
 *     bound to `bg1`, and on a slide bound to bg1 (bg2) an omitted text or
 *     code colour is bound to tx1 (tx2), and so are an omitted table style's
 *     text colour, zebra and rules (as tints), so they move together — but
 *     only where tx1 reads on the slide (4.5:1), never over a ref the author
 *     wrote, and never under the deck's own opaque zebra. A theme that leaves
 *     out `color` gets the ink that reads on its background (inkOn). compactDoc strips such a pair only when both halves
 *     match, so the round-trip still holds.
 *   - A `$token` binding written beside a literal that disagrees with the
 *     token is reported: the open-time rule (tokens.ts syncTokenRefs) drops it.
 *     So is a palette ref beside a literal that disagrees with the slot: there
 *     the open-time palette pass writes the slot's colour over the literal.
 *
 * Every other default comes from the SAME functions model.ts's editor paths use
 * (defaultText, defaultShape, …), never a second table — a second table is
 * what drifts. Where the editor derives a value from the deck (text colour
 * from the slide background via readableInk, a table's style from the theme,
 * a slide's background from the theme), expansion consults the same thing.
 *
 * Contract: `expandDoc(compactDoc(d))` deep-equals `d` for every valid full
 * document (scripts/test-slides-compact.ts holds the starter deck and the
 * gallery decks to it), and `compactDoc` never removes a field whose value
 * differs from the default. The FILE on disk is always full: nothing here
 * touches save, so no shipped shell ever meets a compact document.
 */

import { markdownToHtml } from './editor/markdown.ts'
import {
  FORMAT, FORMAT_VERSION,
  defaultText, defaultShape, defaultImage, defaultChart, defaultCode, defaultTable, defaultMedia,
  readableInk, isLightBg, newDoc, builtinLayouts, applyLayout, slotTakes, textHasContent,
  type BentoDoc, type Slide, type SlideElement, type ShapeKind,
} from './model.ts'
import { PALETTE_SLOTS, paletteOf, parseThemeRef, resolveRef, formatThemeRef, keepAlpha, _readPath, type Palette } from './palette.ts'
import { layoutSlide } from './layout.ts'
import { tokenName, tokenValue, bindToken, tokenAgrees } from './tokens.ts'
import { TOKEN_KEYS, SLIDE_TOKEN_KEYS } from './untrusted.ts'
import { components, mainSig, type ComponentInfo } from './components.ts'

/** Marker on a compact document. Consumed by expandDoc; never stored. */
export const COMPACT_FLAG = 'compact'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

const deepEqual = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((v, i) => deepEqual(v, (b as unknown[])[i]))
  const ka = Object.keys(a as Obj), kb = Object.keys(b as Obj)
  return ka.length === kb.length && ka.every((k) => deepEqual((a as Obj)[k], (b as Obj)[k]))
}

/**
 * What the editor would insert for this element type on this slide, with the
 * author's fields laid over it. `x y w h` and the type's required content are
 * never defaulted here in a way an author would keep — the defaults' geometry
 * is a fixed spot on the canvas, so compactDoc keeps geometry always.
 */
function elementDefaults(el: Obj, slide: Obj, doc: Obj): Obj | null {
  const d = editorDefaults(el, slide, doc)
  if (!d) return d
  // a key filled as a binding is never also a plain default; a nested one
  // (a table's style.color) carries the bound literal in its parent, so the
  // parent compares whole in compactDoc and stripBound checks the refs
  for (const [k, [v]] of Object.entries(elementBound(el, slide, doc))) {
    const [top, sub] = k.split('.')
    if (!sub) delete d[top]
    else if (isObj(d[top])) d[top] = { ...d[top], [sub]: v }
  }
  return d
}

/** The editor's own insert for this element type on this slide. */
function editorDefaults(el: Obj, slide: Obj, doc: Obj): Obj | null {
  const theme = (doc.theme ?? {}) as BentoDoc['theme']
  const bg = typeof slide.background === 'string' ? slide.background : (theme?.background ?? '#FFFFFF')
  const ink = inkOn(bg)
  switch (el.type) {
    case 'text': {
      // no fontFamily: absent follows the theme font, as in a full document
      const d = defaultText({ id: '', html: '', color: ink }) as unknown as Obj
      delete d.fontFamily
      return d
    }
    case 'shape': {
      // fill is a binding (boundDefaults), never the editor's own orange
      const d = defaultShape((el.shape as ShapeKind) ?? 'rect', { id: '' }) as unknown as Obj
      delete d.fill
      return d
    }
    case 'image': return defaultImage('', { id: '' }) as unknown as Obj
    case 'chart': return defaultChart({}, { id: '' }) as unknown as Obj
    case 'code': return defaultCode({ id: '', content: '', color: ink }) as unknown as Obj
    case 'table': {
      // editor.newTable(): themed style, adapted for a dark slide
      const tbl = defaultTable({ id: '' }, theme) as unknown as Obj
      if (!isLightBg(bg)) {
        const style = { ...(tbl.style as Obj) }
        style.color = ink
        style.zebra = 'rgba(255,255,255,0.06)'
        style.borderColor = 'rgba(255,255,255,0.16)'
        tbl.style = style
      }
      return tbl
    }
    case 'media': return defaultMedia((el.kind as 'video' | 'audio') ?? 'video', '', { id: '' }) as unknown as Obj
    default: return null // svg, embed: no insert helper, nothing to default
  }
}

/** Keys compactDoc never strips even when equal to the default: identity,
 *  geometry and the type's own content. Absent = the element is unplaced. */
const KEEP = new Set(['id', 'type', 'x', 'y', 'w', 'h', 'html', 'shape', 'kind', 'src', 'option', 'content', 'columns', 'rows'])

/** A slide's plain defaults. Its background is a binding (slideBound). */
function slideDefaults(): Obj {
  return { transition: 'fade', notes: '', elements: [] }
}

type Bound = Record<string, [unknown, string]>

/** WCAG relative luminance of the first #rgb / #rrggbb in a colour string, or null. */
function lum(c: unknown): number | null {
  const m = typeof c === 'string' ? /#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])/i.exec(c) : null
  if (!m) return null
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]
  const f = (i: number) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(0) + 0.7152 * f(2) + 0.0722 * f(4)
}
/** The contrast of two colours; null when either is not a colour we can read (a gradient without a hex, a name). */
function contrast(a: unknown, b: unknown): number | null {
  const x = lum(a), y = lum(b)
  return x === null || y === null ? null : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
const READABLE = 4.5
/** A text colour that reads (4.5:1) on `bg`: the editor's readable ink where it
 *  does, else the editor's other ink, else black or white, whichever reads
 *  better (a mid grey defeats both editor inks). */
export function inkOn(bg: string): string {
  const first = readableInk(bg)
  const other = first === '#1E2A3A' ? '#F5F7FA' : '#1E2A3A'
  for (const c of [first, other]) if ((contrast(c, bg) ?? READABLE) >= READABLE) return c
  return (contrast('#000000', bg) ?? 0) >= (contrast('#FFFFFF', bg) ?? 0) ? '#000000' : '#FFFFFF'
}
/** Opaque enough to be the cell's background rather than a tint over the slide. */
const opaque = (c: unknown): boolean => {
  if (typeof c !== 'string' || /^\s*transparent\s*$/i.test(c)) return false
  const hex = /^\s*#(?:[0-9a-f]{6}([0-9a-f]{2})|[0-9a-f]{3}([0-9a-f]))\s*$/i.exec(c)
  if (hex) return parseInt(hex[1] ?? hex[2] + hex[2], 16) / 255 >= 0.5
  const a = /^\s*(?:rgb|hsl)a?\(([^)]*)\)\s*$/i.exec(c)?.[1].split(/[\s,/]+/).filter(Boolean)[3]
  return a === undefined || (a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a)) >= 0.5
}
const themeOf = (doc: Obj) => (isObj(doc.theme) ? doc.theme : {}) as { background?: string; accent?: string }

/** Defaults that are a BINDING: the literal and the palette ref expansion
 *  writes together when the author leaves the key out. A shape's fill is
 *  accent 1. On a slide whose background follows bg1 (bg2), text and code
 *  take tx1 (tx2), the slot drawn to be read on it: an unbound ink would stay
 *  put while a theme change turned the background under it. */
function elementBound(el: Obj, slide: Obj, doc: Obj): Bound {
  if (el.type === 'shape') return { fill: [themeOf(doc).accent ?? '#F7A600', 'accent1'] }
  const bg = isObj(slide.themeRefs) ? slide.themeRefs.background : undefined
  const tx = bg === 'bg1' ? 'tx1' : bg === 'bg2' ? 'tx2' : null
  if (!tx || !isObj(doc.theme)) return {}
  const ink = paletteOf(doc as unknown as BentoDoc)[tx]
  // a theme whose text colour does not read on its own background (a hand-set
  // palette) is not followed: the readable ink stays, unbound
  if ((contrast(ink, slide.background) ?? READABLE) < READABLE) return {}
  if (el.type === 'text' || el.type === 'code') return { color: [ink, tx] }
  if (el.type !== 'table' || !/^#[0-9a-f]{6}$/i.test(ink)) return {}
  // A table's body cells are transparent and its zebra and rules are tints of
  // the ink, so all three are the text slot: the body text plainly, the zebra
  // and rules at the editor's own alphas (` /a`, palette.ts: the field keeps
  // its opacity). The header paints its own background and stays as it is,
  // and so does any key the deck's theme.table sets. Body text over the
  // deck's own OPAQUE zebra reads against that stripe, not the slide, so it
  // is not bound either.
  const light = isLightBg(typeof slide.background === 'string' ? slide.background : '#FFFFFF')
  const tint = (a: number) => keepAlpha(`rgba(0,0,0,${a})`, ink)
  const table = (doc.theme as Obj).table
  const own: Obj = isObj(table) ? table : {}
  const out: Bound = {}
  const want: Bound = { 'style.color': [ink, tx], 'style.zebra': [tint(light ? 0.05 : 0.06), `${tx} /a`], 'style.borderColor': [tint(light ? 0.14 : 0.16), `${tx} /a`] }
  for (const [k, pair] of Object.entries(want)) if (!Object.hasOwn(own, k.slice(6))) out[k] = pair
  if (opaque(own.zebra)) delete out['style.color']
  return out
}
const slideBound = (doc: Obj): Bound => ({ background: [themeOf(doc).background ?? '#FFFFFF', 'bg1'] })

/** compactDoc's half: drop a bound pair only when the literal AND the ref
 *  match, so expansion puts back exactly what was there. */
function stripBound(src: Obj, out: Obj, bound: Bound): void {
  const refs = isObj(src.themeRefs) ? src.themeRefs : {}
  const drop = new Set<string>()
  for (const [k, [v, ref]] of Object.entries(bound)) {
    if (k.includes('.') || !deepEqual(src[k], v) || refs[k] !== ref) continue
    delete out[k]
    drop.add(k)
  }
  // nested pairs, per parent: the generic pass dropped the parent only if it
  // equals the defaults, which hold the bound literals; it stays dropped only
  // if every bound ref under it is there as well, else it is written back
  for (const top of new Set(Object.keys(bound).filter((k) => k.includes('.')).map((k) => k.split('.')[0]))) {
    if (top in out || !(top in src)) continue
    const ks = Object.keys(bound).filter((k) => k.startsWith(`${top}.`))
    if (ks.every((k) => refs[k] === bound[k][1])) ks.forEach((k) => drop.add(k))
    else out[top] = src[top]
  }
  if (!drop.size) return
  const rest = { ...refs }
  for (const k of drop) delete rest[k]
  if (Object.keys(rest).length) out.themeRefs = rest; else delete out.themeRefs
}

function docDefaults(): Obj {
  const d = newDoc() as unknown as Obj
  // docId and modified are minted per document; never a default to strip or fill
  return { format: FORMAT, version: FORMAT_VERSION, title: d.title, size: d.size, theme: d.theme }
}

// ---------------------------------------------------------------------------

/** Strip every field equal to what expandDoc would put back. Pure; the input
 *  is not mutated. The result carries `compact: true`. */
export function compactDoc(full: BentoDoc): Obj {
  const doc = full as unknown as Obj
  const out: Obj = { [COMPACT_FLAG]: true }
  const dd = docDefaults()
  for (const [k, v] of Object.entries(doc)) {
    if (k === 'slides' || k === COMPACT_FLAG) continue
    if (Object.hasOwn(dd, k) && deepEqual(v, dd[k])) continue
    out[k] = v
  }
  // theme: strip the slots that equal newDoc's theme, keep the rest
  if (isObj(doc.theme)) {
    const base = dd.theme as Obj
    const th: Obj = {}
    // an omitted text colour expands to the ink that reads on the background
    const bg = (doc.theme as Obj).background
    const want = (k: string) => (k === 'color' && typeof bg === 'string' ? inkOn(bg) : base[k])
    for (const [k, v] of Object.entries(doc.theme)) if (!(Object.hasOwn(base, k) && deepEqual(v, want(k)))) th[k] = v
    if (Object.keys(th).length) out.theme = th; else delete out.theme
  }
  out.slides = ((doc.slides ?? []) as Obj[]).map((slide) => {
    const sd = slideDefaults()
    const s: Obj = {}
    for (const [k, v] of Object.entries(slide)) {
      if (k === 'elements') continue
      if (Object.hasOwn(sd, k) && deepEqual(v, sd[k])) continue
      s[k] = v
    }
    stripBound(slide, s, slideBound(doc))
    const els = ((slide.elements ?? []) as Obj[]).map((el, i) => {
      const defaults = elementDefaults(el, slide, doc)
      const e: Obj = {}
      const minted = el.id === mintId(slide, el, i)
      for (const [k, v] of Object.entries(el)) {
        if (k === 'id' && minted) continue
        if (KEEP.has(k) || !defaults || !Object.hasOwn(defaults, k)) { e[k] = v; continue }
        if (deepEqual(v, defaults[k])) continue
        e[k] = v
      }
      stripBound(el, e, elementBound(el, slide, doc))
      return e
    })
    if (els.length) s.elements = els
    return s
  })
  return out
}

const mintId = (slide: Obj, el: Obj, i: number) => `${slide.id}-${el.type}-${i}`

/** Is the author's doc-level value the shape the editor will dereference?
 *  format/version must be ours; size a {width,height} of numbers; theme an
 *  object; title a string. */
const usableDocField = (k: string, v: unknown, dd: Obj): boolean =>
  k === 'size' ? isObj(v) && typeof v.width === 'number' && typeof v.height === 'number' && v.width > 0 && v.height > 0
  : k === 'theme' ? isObj(v)
  : k === 'title' ? typeof v === 'string'
  : k === 'format' || k === 'version' ? v === dd[k]
  : true

/** Is this JSON a compact document? The flag decides; nothing is inferred. */
export const isCompact = (doc: unknown): boolean => isObj(doc) && doc[COMPACT_FLAG] === true

/** What expansion did, for the load report. `autoHeight` names the text
 *  elements (slide id + element id) whose `h` is provisional. */
export interface ExpandStats {
  /** fields filled in from defaults (doc, slide and element level) */
  expanded: number
  /** ids minted for elements that had none */
  minted: number
  /** text elements converted from `md` */
  fromMarkdown: number
  /** text elements whose h is provisional — the browser measures these */
  autoHeight: Array<{ slide: string; id: string }>
  /** slides laid out from a layout by role */
  laidOut: number
  /** role'd elements the layout had no slot for, and where they went */
  notes: Array<{ path: string; reason: string }>
  /** body elements stacked into one slot; compactload.ts restacks these by
   *  measured height (ids in stacking order, the slot's frame) */
  stacks: Array<{ slide: string; ids: string[]; slot: { x: number; y: number; w: number; h: number } }>
}

/** The gap between stacked body elements, in slide px. */
export const STACK_GAP = 16

/** A layout's role → slot map (first slot per role wins; `left`/`right` are
 *  the first and second `body` slot). Exported for AGENTS.md's table rig.
 *  The map has no prototype: a role is whatever string the author (or a
 *  deck's own layout) wrote, and `constructor` or `__proto__` must not read
 *  as a slot that nothing ever fills. */
export function layoutRoles(layout: Slide): Record<string, string> {
  const roles: Record<string, string> = Object.create(null)
  const bodies: string[] = []
  for (const el of layout.elements) {
    if (!el.role) continue
    if (!Object.hasOwn(roles, el.role)) roles[el.role] = el.id
    if (el.role === 'body') bodies.push(el.id)
  }
  if (bodies.length >= 2) { roles.left = bodies[0]; roles.right = bodies[1] }
  return roles
}

/** The compact `layout` name resolved to a layout for this deck: a built-in
 *  (by id, with or without the `layout-` prefix) or one of the document's. */
export function findLayout(name: string, doc: Obj): Slide | undefined {
  const size = doc.size as { width: number; height: number } | undefined
  const own = Array.isArray(doc.layouts) ? (doc.layouts as Slide[]) : []
  const all = [...builtinLayouts(size), ...own]
  const key = Object.hasOwn(LAYOUT_ALIASES, name) ? LAYOUT_ALIASES[name] : name
  return all.find((l) => l.id === key) ?? all.find((l) => l.id === `layout-${key}`) ?? all.find((l) => l.name?.toLowerCase() === name.toLowerCase())
}

/** The names an agent says for a built-in, beside the ids themselves. */
export const LAYOUT_ALIASES: Record<string, string> = {
  'title-body': 'layout-title-content',
  'two-column': 'layout-two-col',
  'cards': 'layout-three-cards',
  'statistics': 'layout-stats',
  'big-stat': 'layout-big-number',
  'roadmap': 'layout-timeline',
  'chart': 'layout-chart-figures',
}

/** `a text`, `an image`, `an SVG`: an element type as a note says it. */
const an = (type: string) => type === 'svg' ? 'an SVG' : `${/^[aeiou]/.test(type) ? 'an' : 'a'} ${type}`

const hasFrame = (el: Obj) => ['x', 'y', 'w', 'h'].every((k) => typeof el[k] === 'number')

/** The prefix of every placement note, so a reader of the load report (and
 *  the findings built on it) can tell "where your content went" from a drop. */
export const LAYOUT_NOTE = 'layout: '

/**
 * Lay a compact slide's elements onto a layout. `els` are the expanded
 * elements (full defaults, md converted); `raw` the author's originals, to
 * know which carried a frame. Returns the slide's element list.
 *
 * The NAME decides the slot. Each slot's first donor is given the slot's own
 * id, so applyLayout matches it by id and never by position (by position,
 * `right` written before `left` swapped the columns, and an unknown role
 * routed to the body slot pushed the left column's text into the right one
 * and lost the right column's). The slot's further donors stack under it;
 * an unknown role stacks AFTER the slot's named content. Invariant: every
 * element that carried content comes out exactly once — what cannot sit in a
 * slot keeps its own (default) frame, with a note.
 */
function layOut(layout: Slide, els: Obj[], raw: Obj[], slideId: string, si: number, stats: ExpandStats, palette: Palette, track: Track): Obj[] {
  const roles = layoutRoles(layout)
  const have = Object.keys(roles).join(', ') || 'none'
  const extras: Obj[] = []
  const named = new Map<string, Obj[]>(), fallback = new Map<string, Obj[]>()
  const push = (m: Map<string, Obj[]>, slot: string, d: Obj) => m.set(slot, [...(m.get(slot) ?? []), d])
  const index = new Map<Obj, number>()
  const note = (d: Obj, reason: string) => stats.notes.push({ path: `/slides/${si}/elements/${index.get(d)}/role`, reason: LAYOUT_NOTE + reason })
  const aside = (d: Obj, reason: string) => { note(d, reason); extras.push(d) }
  const fits = (slot: string, d: Obj) => slotTakes(layout.elements.find((e) => e.id === slot)!, d as unknown as SlideElement)
  const bodySlots = layout.elements.filter((e) => e.role === 'body').map((e) => e.id)
  const bodies: Obj[] = [] // `body` elements: placed once every named slot is known
  // a slot is named by the role the element was written as (`left`, not the
  // column's own `body`), or, for an unknown role that fell back, by its own
  const said = (d: Obj, slot: string, role: unknown) => String((named.get(slot) ?? []).includes(d) ? d.role : role)
  els.forEach((el, i) => {
    const role = typeof el.role === 'string' ? el.role : ''
    if (!role || hasFrame(raw[i])) { extras.push(el); return }
    if (el.type === 'text' && !textHasContent(el as unknown as SlideElement)) return // nothing to place
    index.set(el, i)
    const slot = roles[role]
    const missing = `no \`${role}\` slot in layout \`${layout.id}\` (its roles: ${have})`
    if (role === 'body' && slot) bodies.push(el)
    else if (slot) push(named, slot, el)
    else if (roles.body && fits(roles.body, el)) { note(el, `${missing}; placed after the body slot's content`); push(fallback, roles.body, el) }
    else if (roles.body) aside(el, `${missing}, and ${an(String(el.type))} element cannot fill the body slot; placed at the default frame`)
    else aside(el, `${missing} and no body slot; placed at the default frame`)
  })
  // Each `body` fills the next body slot nothing has claimed (on Two columns
  // the second body is the right column); more bodies than body slots stack
  // into the last one, AFTER what is already there, wherever the author wrote
  // them: content named for a slot keeps it. (Named lists are already in the
  // author's order, and bodies come in theirs.)
  for (const el of bodies) {
    const free = bodySlots.find((s) => fits(s, el) && !(named.get(s) ?? []).some((d) => fits(s, d)))
    push(named, free ?? (fits(bodySlots[bodySlots.length - 1], el) ? bodySlots[bodySlots.length - 1] : bodySlots[0]), el)
  }
  const firsts: Obj[] = [], firstDonors: Obj[] = []
  const rests = new Map<string, Obj[]>()
  for (const slotEl of layout.elements) {
    const list = [...(named.get(slotEl.id) ?? []), ...(fallback.get(slotEl.id) ?? [])]
    const fit = list.filter((d) => slotTakes(slotEl, d as unknown as SlideElement))
    for (const d of list) if (!fit.includes(d)) aside(d, `${an(String(d.type))} element cannot fill the \`${said(d, slotEl.id, slotEl.role)}\` slot of \`${layout.id}\`; placed at the default frame`)
    if (!fit.length) continue
    firsts.push({ ...fit[0], id: slotEl.id, role: slotEl.role })
    firstDonors.push(fit[0])
    rests.set(slotEl.id, fit.slice(1))
  }
  const known = new Set(layout.elements.map((e) => e.id))
  const slideForApply = { id: slideId, elements: firsts as unknown as SlideElement[] } as unknown as Slide
  // every first donor carries its slot's id, so applyLayout takes each by id
  const out = applyLayout(slideForApply, layout, known) as unknown as Obj[]
  // which slot each first donor became: its place among what the author wrote
  firsts.forEach((f, k) => { const e = out.find((x) => x.id === f.id); if (e) track.filler.set(e, firstDonors[k]) })
  for (const [slot, rest] of rests) {
    if (!rest.length) continue
    const slotEl = out.find((e) => e.id === slot)
    if (!slotEl || slotEl.type !== 'text' || rest.some((d) => d.type !== 'text')) {
      for (const d of rest) aside(d, `the \`${said(d, slot, slotEl?.role ?? slot)}\` slot of \`${layout.id}\` holds one ${slotEl?.type ?? 'element'}; this one is placed at the default frame`)
      continue
    }
    // more than one body for a slot: stack them in it. In a frame each keeps
    // the slot's height and the frame lays them out, in array order (equal y:
    // the solver keeps array order on a tie), right under the slot and above
    // whatever follows it in the item; compactload's restack leaves them be.
    const htmls = [slotEl.html, ...rest.map((d) => d.html)]
    const n = htmls.length
    const frame = { x: slotEl.x as number, y: slotEl.y as number, w: slotEl.w as number, h: slotEl.h as number }
    const inFrame = isFrameEl(out.find((e) => e.id === slotEl.parentId) ?? {})
    const share = inFrame ? frame.h : Math.floor((frame.h - STACK_GAP * (n - 1)) / n)
    const ids: string[] = [], held: Obj[] = []
    htmls.forEach((html, k) => {
      const id = k === 0 ? slot : `${slot}-${k + 1}`
      const copy: Obj = { ...slotEl, id, y: inFrame ? frame.y : frame.y + k * (share + STACK_GAP), h: Math.max(1, share), html }
      if (k === 0) Object.assign(slotEl, copy)
      else { out.splice(out.indexOf(slotEl) + k, 0, copy); track.filler.set(copy, rest[k - 1]) }
      ids.push(id)
      held.push(k === 0 ? slotEl : copy)
    })
    held.forEach((e) => track.fit.add(e))
    const st = { slide: slideId, ids, slot: frame }
    stats.stacks.push(st)
    track.stacked.set(st, held)
  }
  let laid = out
  if (out.some(isFrameEl)) {
    // a frame layout: an item whose slots all stayed empty goes, and the frame
    // reflows, leaving no hole. An item is a child of the layout's OUTER frame
    // (a Statistics column, a Timeline step; on Big number each line is one).
    // An empty slot inside an item that stays is kept: the items' rows still
    // line up, and its prompt is there to fill.
    const filled = new Set([...firsts.map((f) => f.id as string), ...stats.stacks.filter((st) => st.slide === slideId).flatMap((st) => st.ids)])
    const byId = new Map(out.map((e) => [e.id, e]))
    const subtree = (e: Obj): Obj[] => [e, ...out.filter((k) => k.parentId === e.id).flatMap(subtree)]
    const drop = new Set<Obj>()
    for (const e of out) {
      const parent = byId.get(e.parentId)
      if (!parent || !isFrameEl(parent) || parent.parentId) continue
      const t = subtree(e)
      const slots = t.filter((x) => typeof x.role === 'string')
      if (slots.length && !slots.some((x) => filled.has(x.id as string))) t.forEach((x) => drop.add(x))
    }
    laid = out.filter((e) => !drop.has(e))
    layoutSlide({ elements: laid } as unknown as Slide)
  }
  // the layout's own palette refs, resolved against this deck now rather than at open
  for (const e of laid) resolveOwnRefs(e, palette)
  stats.laidOut++
  return [...laid, ...extras]
}

const isFrameEl = (e: Obj) => e.type === 'shape' && isObj(e.layout)

/** Write the literal of each top-level palette ref on `holder` from `palette`. */
function resolveOwnRefs(holder: Obj, palette: Palette): void {
  for (const [k, tok] of Object.entries(isObj(holder.themeRefs) ? holder.themeRefs : {})) {
    if (k.includes('.') || typeof tok !== 'string' || typeof holder[k] !== 'string') continue
    const lit = resolveRef(tok, palette)
    if (lit !== null) holder[k] = keepAlpha(holder[k], lit)
  }
}

// --- round four: the deck's own names ------------------------------------------

/** Element properties a palette slot may name: it writes a colour. */
const SLOT_KEYS = new Set(['fill', 'stroke', 'color'])
/** …and the keys that hold a colour INSIDE a nested value: a table's `style`,
 *  a shadow, a gradient stop, a paint or stroke layer, a text outline, a cell. */
const COLOR_KEY = /^(fill|stroke|bg|zebra|headerBg)$|[cC]olor$/
/** A value that is TRYING to name a slot (`accent9`, `Accent 1`, `primary -20%`). */
const SLOT_LIKE = /^\s*(?:accent|bg|tx|hlink|folhlink)[A-Za-z0-9 ]*(?:[+-]\s*\d{1,3}\s*%)?\s*$/i
const SHIFTED = /^\s*[A-Za-z][A-Za-z0-9]*\s*[+-]\s*\d{1,3}\s*%\s*$/
/** The words CSS reads as a colour (named colours with `gray` for `grey`, the
 *  keywords, the system colours). The gate takes ANY bare word as a colour and
 *  the browser then paints an unknown one black, so a bare word that is none
 *  of these (`primary`, `brand`, a hex without its `#`) is a name that did not
 *  resolve, and is reported like one. */
const CSS_WORDS = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral ' +
  'cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon ' +
  'darkseagreen darkslateblue darkslategray darkturquoise darkviolet deeppink deepskyblue dimgray dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold ' +
  'goldenrod gray green greenyellow honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
  'lightgoldenrodyellow lightgray lightgreen lightpink lightsalmon lightseagreen lightskyblue lightslategray lightsteelblue lightyellow lime limegreen linen magenta maroon ' +
  'mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose ' +
  'moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue ' +
  'purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray snow springgreen steelblue tan teal ' +
  'thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen transparent currentcolor none inherit initial unset accentcolor accentcolortext activetext ' +
  'buttonborder buttonface buttontext canvas canvastext field fieldtext graytext highlight highlighttext linktext mark marktext selecteditem selecteditemtext visitedtext').split(' '))
const unknownWord = (v: string): boolean => /^[\w-]+$/.test(v) && !CSS_WORDS.has(v.toLowerCase().replace('grey', 'gray'))
const nameList = (names: readonly string[]): string =>
  names.length ? names.slice(0, 12).map((n) => `\`${n}\``).join(', ') + (names.length > 12 ? ` … (${names.length} in all)` : '') : 'none'
const clone = <T>(v: T): T => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v)
type Note = (reason: string) => false

/** A palette slot written as a colour: its literal and its ref. false = it
 *  reads as a name and is none (reported); null = a plain colour, the gate's.
 *  `words`: a bare word that CSS does not know is such a name too. */
function slotName(v: string, doc: BentoDoc, note: Note, words = true): [string, string] | false | null {
  const ref = parseThemeRef(v)
  if (!ref) return SLOT_LIKE.test(v) || SHIFTED.test(v) || (words && unknownWord(v.trim())) ? note(`unknown palette slot \`${v.trim()}\`; slots: ${nameList(PALETTE_SLOTS)}, optionally with a shift like \`accent1 -20%\``) : null
  const token = formatThemeRef({ slot: ref.slot, shift: ref.shift })
  const literal = resolveRef(token, paletteOf(doc))
  return literal === null ? note(`palette slot \`${ref.slot}\` is not set in this deck`) : [literal, token]
}
const unknownToken = (v: string, doc: BentoDoc): string =>
  `unknown token \`${v}\`; tokens in this deck: ${nameList(Object.keys(doc.theme.tokens?.set ?? {}).map((k) => `$${k}`))}`

/**
 * A name written as `holder[key]`, resolved in place: the literal goes in,
 * the ref goes into `themeRefs` (which the caller has made the holder's own).
 * true = bound; false = a name that does not resolve (reported, the caller
 * restores the default); null = a plain literal, left to the gate.
 */
function bindName(holder: Obj, key: string, doc: BentoDoc, path: string, stats: ExpandStats): boolean | null {
  const v = holder[key]
  if (typeof v !== 'string') return null
  const slide = Array.isArray(holder.elements)
  const note: Note = (reason) => { stats.notes.push({ path, reason }); return false }
  if (v.trim().startsWith('$')) {
    if (!(slide ? SLIDE_TOKEN_KEYS : TOKEN_KEYS).has(key)) return null
    const name = tokenName(v.trim())
    if (!name || tokenValue(doc, name) === undefined) return note(unknownToken(v.trim(), doc))
    if (!bindToken(doc, holder as never, key, name)) return note(`token \`$${name}\` (${doc.theme.tokens!.set[name].type ?? 'color'}) cannot set \`${key}\``)
    return true
  }
  if (!(slide ? key === 'background' : SLOT_KEYS.has(key))) return null
  const r = slotName(v, doc, note)
  if (!r) return r
  holder[key] = r[0]
  ;(holder.themeRefs as Obj)[key] = r[1]
  return true
}

/** Nested values no binding can live in (themeRefs paths start at a bindable
 *  element property, untrusted.ts TOKEN_KEYS): a name in one is written as
 *  its literal, and the report says so and what does bind. */
const LITERAL_ONLY: Record<string, string> = {
  rows: 'a table cell cannot be bound to the theme; name the colour in the table\'s `style` to bind it',
  option: 'a chart\'s colours cannot be bound to the theme',
  table: 'the theme\'s own values cannot be bound; a table\'s own `style` can',
  chartPalette: 'the theme\'s own values cannot be bound',
}
const GONE = Symbol('gone')
/** Every string under `v`, replaced by what `fn` returns for it (GONE removes
 *  it). `key` is the property the string sits under; a list's entries sit
 *  under the list's. Paths are dotted, the way themeRefs writes them. */
function eachString(v: unknown, path: string, key: string, fn: (s: string, path: string, key: string) => unknown): void {
  const list = Array.isArray(v)
  if (!list && !isObj(v)) return
  for (const k of Object.keys(v as Obj)) {
    const x = (v as Obj)[k], p = `${path}.${k}`, kk = list ? key : k
    if (typeof x === 'string') (v as Obj)[k] = fn(x, p, kk)
    else eachString(x, p, kk, fn)
  }
  if (list) for (let i = (v as unknown[]).length; i--;) { if ((v as unknown[])[i] === GONE) (v as unknown[]).splice(i, 1) }
  else for (const k of Object.keys(v as Obj)) if ((v as Obj)[k] === GONE) delete (v as Obj)[k]
}

/**
 * The names INSIDE `holder[top]` (a table's `style`, a shadow, a gradient's
 * stops, a paint stack, a text outline …), resolved in place on a copy of it.
 * Where the format carries a binding there (the dotted themeRefs paths
 * palette.ts and tokens.ts walk: `style.headerBg`, `shadow.color`,
 * `fillGradient.stops.0.color`), the literal and the ref are written as a
 * pair, as at the top level. Where it cannot (LITERAL_ONLY), the literal is
 * written and reported. A name that does not resolve is reported and takes
 * the key's default (`plain[top]`'s); with none, false is returned and the
 * caller puts the whole property back to its default.
 */
function bindNested(holder: Obj, top: string, plain: Obj, doc: BentoDoc, base: string, stats: ExpandStats, link = TOKEN_KEYS.has(top)): boolean {
  if ((!link && !Object.hasOwn(LITERAL_ONLY, top)) || !Object.hasOwn(holder, top) || !holder[top] || typeof holder[top] !== 'object') return true
  const val = clone(holder[top])
  const found: Array<[string, string]> = []
  let whole = false
  eachString(val, top, top === 'chartPalette' ? 'color' : top, (s, path, key) => {
    const note: Note = (reason) => { stats.notes.push({ path: `${base}/${path.replaceAll('.', '/')}`, reason }); return false }
    const v = s.trim(), colour = COLOR_KEY.test(key)
    let r: [unknown, string] | false | null = null
    if (v.startsWith('$') && (link || colour)) {
      const name = tokenName(v), tv = name ? tokenValue(doc, name) : undefined
      const type = tv === undefined ? '' : doc.theme.tokens!.set[name!].type ?? 'color'
      // the token must be of the kind the key holds; its range is the gate's
      r = tv === undefined ? note(unknownToken(v, doc))
        : (colour ? type === 'color' : key === 'fontFamily' ? type === 'fontFamily' : typeof tv === 'number') ? [tv, `$${name}`]
        : note(`token \`$${name}\` (${type}) cannot set \`${path}\``)
    } else if (colour) r = slotName(s, doc, note, top !== 'option')
    if (r === null) return s
    if (r) {
      if (link) found.push([path, r[1]])
      else note(`\`${v}\` is written as \`${r[0]}\` and will not follow the theme: ${LITERAL_ONLY[top]}`)
      return r[0]
    }
    if (!link) return GONE
    const sub = path.split('.')
    const dflt = plain[top]
    if (sub.length === 2 && isObj(dflt) && Object.hasOwn(dflt, sub[1])) return dflt[sub[1]]
    whole = true
    return s
  })
  if (whole) return false
  holder[top] = val
  if (link) for (const [path, ref] of found) (holder.themeRefs as Obj)[path] = ref
  return true
}

/**
 * Resolve every name on one expanded holder (an element or a slide) and fill
 * its bound defaults. `given` is what the author wrote; `out` the expanded
 * holder; `plain` its unbound defaults; `kept` the refs it already carries (a
 * component copy's, from its main): a key the author wrote replaces the value
 * there AND the binding on it, since a ref left beside a new literal would
 * write the old colour back on the next palette pass. Mutates `out`; returns
 * the keys the author's value now holds (a name that did not resolve does not).
 */
function bindNames(given: Obj, out: Obj, plain: Obj, bound: Bound, doc: BentoDoc, base: string, stats: ExpandStats, kept: Obj = {}): Set<string> {
  const mine = isObj(given.themeRefs) ? given.themeRefs : {}
  out.themeRefs = { ...kept, ...mine }
  const refs = out.themeRefs as Obj
  const under = (k: string, from: Obj) => Object.keys(from).filter((p) => p === k || p.startsWith(`${k}.`))
  const named = Object.keys(given).filter((k) => k !== 'themeRefs')
  for (const k of named) for (const p of under(k, kept)) if (!Object.hasOwn(mine, p)) delete refs[p]
  // a ref on a property the author left out names that property's value
  for (const [k, r] of Object.entries(mine)) if (!k.includes('.') && !Object.hasOwn(given, k) && typeof r === 'string') { out[k] = r; named.push(k) }
  const held = new Set(named)
  const slide = Array.isArray(out.elements)
  for (const k of named) {
    const v = out[k]
    const r = v && typeof v === 'object' ? slide || bindNested(out, k, plain, doc, base, stats) || (stats.notes.push({ path: `${base}/${k}`, reason: `\`${k}\` is ${Object.hasOwn(plain, k) ? 'left at its default' : 'left out'}: a name inside it does not resolve` }), false)
      : bindName(out, k, doc, `${base}/${k}`, stats)
    if (r !== false) continue
    // back to the default (for a copy: its main's value, and the main's binding)
    held.delete(k)
    for (const p of under(k, refs)) delete refs[p]
    if (Object.hasOwn(plain, k)) out[k] = clone(plain[k]); else delete out[k]
    for (const p of under(k, kept)) refs[p] = kept[p]
  }
  // the author's own ref on a nested key of a parent they left out (a table's
  // style.color) is theirs: its literal is resolved now, and no default binds over it
  for (const [k, r] of Object.entries(mine)) {
    const [top, sub] = k.split('.')
    if (!sub || Object.hasOwn(given, top) || !isObj(out[top]) || typeof r !== 'string') continue
    const name = tokenName(r)
    if (name) { if (tokenValue(doc, name) !== undefined) bindToken(doc, out as never, k, name); continue }
    const lit = resolveRef(r, paletteOf(doc))
    if (lit !== null && k.split('.').length === 2) out[top] = { ...out[top], [sub]: keepAlpha((out[top] as Obj)[sub], lit) }
  }
  for (const [k, [v, ref]] of Object.entries(bound)) {
    const [top, sub] = k.split('.')
    if (refs[k] !== undefined) continue
    if (sub) {
      // a nested default binds only when the author left its parent out
      if (Object.hasOwn(given, top) || !isObj(out[top])) continue
      out[top] = { ...out[top], [sub]: v }
    } else if (k in out) continue
    else out[k] = v
    refs[k] = ref
    stats.expanded++
  }
  // a $token ref beside a literal it disagrees with is dropped on open
  // (tokens.ts syncTokenRefs): say so now, while the author can fix it
  // …and a palette ref beside a literal it disagrees with wins: the palette
  // pass every open runs (palette.ts resolveThemeRefs) writes the slot's
  // colour over the literal. Reported for the same reason.
  const flat = (c: string) => c.replace(/\s/g, '').toLowerCase()
  for (const [k, r] of Object.entries(mine)) {
    if (typeof r !== 'string' || refs[k] !== r) continue
    const name = tokenName(r)
    const have = _readPath(out, k), lit = name ? null : resolveRef(r, paletteOf(doc))
    if (name ? !tokenAgrees(doc, out as never, k, name) : lit !== null && typeof have === 'string' && flat(keepAlpha(have, lit)) !== flat(have)) {
      stats.notes.push({ path: `${base}/themeRefs/${k}`, reason: name
        ? `\`${k}\` differs from token \`${r}\`, so this binding is dropped on load; write \`"${k}": "${r}"\` to bind it`
        : `\`${k}\` (\`${have}\`) differs from palette slot \`${r}\`, so it becomes \`${lit}\` on load; write \`"${k}": "${r}"\` to bind it, or leave this entry out to keep \`${have}\`` })
    }
  }
  if (!Object.keys(refs).length) delete out.themeRefs
  return held
}

/** What a value is, for a note: `null`, `true`, `a list`, `an object`. */
const kindOf = (v: unknown): string => v === null || typeof v === 'boolean' ? String(v) : Array.isArray(v) ? 'a list' : typeof v === 'object' ? 'an object' : `a ${typeof v}`

/**
 * A text element's `html` and `md` as an author may write them. Each is first
 * taken as text: a string as it is, a number as its digits; `null` is no text,
 * and anything else (an object, a list, true or false) is not text. Then one
 * wins: a string before a number, and `html` before `md` (as when both are
 * strings); the other, if it is not a string, gives way to it. With neither, `null` is an empty text
 * (so a layout slot keeps its prompt, and a component copy's member is
 * emptied) and anything else is left out, which `left` says the result of.
 * `text` is not a key of a text element: it is left out too. Each is reported
 * at its path, and each note is true of the result. Returns `el` when there
 * is nothing to say.
 */
function textKeys(el: Obj, base: string, stats: ExpandStats, left = 'an empty text'): Obj {
  let out = el
  const mine = () => (out === el ? (out = { ...el }) : out)
  const note = (k: string, reason: string) => stats.notes.push({ path: `${base}/${k}`, reason })
  const asText = (k: string): string | undefined => !Object.hasOwn(el, k) ? undefined : typeof el[k] === 'string' ? el[k] : typeof el[k] === 'number' ? String(el[k]) : undefined
  const text = { html: asText('html'), md: asText('md') }
  const str = (k: string) => Object.hasOwn(el, k) && typeof el[k] === 'string'
  const wins = str('html') ? 'html' : str('md') ? 'md' : text.html !== undefined ? 'html' : text.md !== undefined ? 'md' : null
  const empty = !wins && (el.html === null || el.md === null)
  for (const [k, other] of [['html', 'md'], ['md', 'html']] as const) {
    const v = el[k]
    if (!Object.hasOwn(el, k) || typeof v === 'string') continue
    if (wins === other) { delete mine()[k]; note(k, typeof v === 'number' ? `\`${k}\` is the number ${v}; the \`${other}\` beside it is used` : `\`${k}\` is ${kindOf(v)}, not text; the \`${other}\` beside it is used`); continue }
    if (wins === k) { mine()[k] = text[k]; note(k, `\`${k}\` is the number ${v}; it is written as the text "${text[k]}"`); continue }
    delete mine()[k]
    note(k, v === null ? `\`${k}\` is null: an empty text` : `\`${k}\` must be text, not ${kindOf(v)}; it is left out (${empty ? 'an empty text' : left})`)
  }
  if (empty) mine().html = ''
  if (Object.hasOwn(el, 'text')) { delete mine().text; note('text', '`text` is not a key of a text element; write its content as `html` (or `md`); it is left out') }
  return out
}

/** Keys a `use` override cannot set: they are the copy's identity. */
const USE_OWN = new Set(['id', 'type', 'groupId', 'component', 'parentId'])

/** A component copy for `{ use }`, the way components.ts instanceOf makes
 *  one — ids minted deterministically from the use's id (or its position). */
function useCopies(comp: ComponentInfo, raw: Obj, slideId: string, i: number, path: string, doc: BentoDoc, stats: ExpandStats): Obj[] {
  const main = comp.main as unknown as Obj[]
  const left = Math.min(...main.map((m) => m.x as number)), top = Math.min(...main.map((m) => m.y as number))
  const dx = typeof raw.x === 'number' ? raw.x - left : 0
  const dy = typeof raw.y === 'number' ? raw.y - top : 0
  const gid = typeof raw.id === 'string' && raw.id ? raw.id : `${slideId}-use-${i}`
  const sig = mainSig(comp.main)
  const key = (m: Obj) => String((m.component as Obj).key)
  const ids = new Map(main.map((m) => [m.id, `${gid}-${key(m)}`]))
  const copies = main.map((m) => {
    const el = JSON.parse(JSON.stringify(m)) as Obj
    el.id = ids.get(m.id)
    if (typeof el.parentId === 'string' && ids.has(el.parentId)) el.parentId = ids.get(el.parentId)
    else { delete el.parentId; delete el.sizing }
    el.groupId = gid
    el.x = (m.x as number) + dx
    el.y = (m.y as number) + dy
    delete el.morphId
    el.component = { id: comp.id, key: key(m), off: [dx, dy], sig }
    return el
  })
  for (const [k, props] of Object.entries(isObj(raw.over) ? raw.over : {})) {
    const j = main.findIndex((m) => key(m) === k || m.id === k || m.name === k)
    if (j < 0 || !isObj(props)) {
      stats.notes.push({ path: `${path}/over/${k}`, reason: `no member \`${k}\` in component \`${comp.id}\`; members: ${nameList(main.map((m) => String(m.name ?? key(m))))}` })
      continue
    }
    const el = copies[j]
    const given: Obj = {}
    const said = el.type === 'text' ? textKeys(props, `${path}/over/${k}`, stats, 'the component\'s own text stays') : props
    for (const [p, v] of Object.entries(said)) {
      if (p === 'md' && el.type === 'text' && typeof v === 'string') { if (typeof said.html !== 'string') given.html = markdownToHtml(v) }
      else if (USE_OWN.has(p)) stats.notes.push({ path: `${path}/over/${k}/${p}`, reason: `\`${p}\` belongs to the copy itself and cannot be overridden` })
      else if (p !== '__proto__') given[p] = v // a key JSON can carry, and an assignment would hang on the copy as its prototype
    }
    const kept = isObj(el.themeRefs) ? el.themeRefs : {}
    for (const p of Object.keys(given)) if (p !== 'themeRefs') el[p] = clone(given[p])
    const over = bindNames(given, el, main[j], {}, doc, `${path}/over/${k}`, stats, kept)
    // the copy's bindings are its own once they differ from the main's: a
    // literal took one away, or a name put another in its place
    if (!deepEqual(el.themeRefs ?? {}, main[j].themeRefs ?? {})) over.add('themeRefs')
    if (over.size) (el.component as Obj).over = [...over].sort()
  }
  return copies
}

/**
 * Fill every omitted field, flatten nested element arrays, mint missing ids.
 * Pure; returns a new object. A document without the flag is returned as is
 * (so callers can pass everything through). Slides without an id get
 * `s${n}` (1-based); elements without one get `${slideId}-${type}-${index}`.
 */
export function expandDoc(input: unknown): BentoDoc {
  return expandDocWithStats(input).doc
}

/** One line of the text at its font size — the provisional `h` for a text
 *  element that asked to be fitted (compactload.ts replaces it). */
export const provisionalHeight = (fontSize: number, lineHeight: number): number =>
  Math.ceil(fontSize * lineHeight)

/** expandDoc, and what it did. */
export function expandDocWithStats(input: unknown): { doc: BentoDoc; stats: ExpandStats } {
  const stats: ExpandStats = { expanded: 0, minted: 0, fromMarkdown: 0, autoHeight: [], laidOut: 0, notes: [], stacks: [] }
  if (!isCompact(input)) return { doc: input as BentoDoc, stats }
  const src = input as Obj
  const dd = docDefaults()
  const doc: Obj = { ...dd, ...src }
  delete doc[COMPACT_FLAG]
  // The editor dereferences these unconditionally on first render — render.ts
  // reads doc.size.width/height for every thumbnail (rebuildSidebar) and
  // doc.theme.fontFamily for every text box; the About dialog reads
  // doc.title — and parseDoc only checks format and a non-empty slides array,
  // so a document without `size` passes it and throws in the sidebar. A
  // missing one is the default; so is one of the wrong shape (`size: null`,
  // `title: 3`): an author who wrote that meant "I don't care", not "break".
  for (const k of Object.keys(dd)) {
    if (!(k in src) || !usableDocField(k, src[k], dd)) { doc[k] = dd[k]; stats.expanded++ }
  }
  doc.theme = { ...(dd.theme as Obj), ...(isObj(src.theme) ? src.theme : {}) }
  for (const k of Object.keys(dd.theme as Obj)) if (typeof (doc.theme as Obj)[k] !== 'string') { (doc.theme as Obj)[k] = (dd.theme as Obj)[k]; stats.expanded++ }
  // a theme that gives only a background gets a text colour that reads on it,
  // not the editor's dark ink (which a dark background would swallow)
  if (!(isObj(src.theme) && typeof src.theme.color === 'string')) (doc.theme as Obj).color = inkOn((doc.theme as Obj).background as string)
  const bdoc = doc as unknown as BentoDoc
  // a name in the theme's own table style or chart colours: its literal, reported
  for (const k of ['table', 'chartPalette']) bindNested(doc.theme as Obj, k, {}, bdoc, '/theme', stats, false)
  const slidesIn = Array.isArray(src.slides) ? (src.slides as unknown[]) : []
  const built: Obj[] = [] // slides expanded so far: what `like` may name
  const uses: Array<{ marker: Obj; raw: Obj; slide: Obj; si: number; i: number }> = []
  // elements by object, so ids can change at the end (uniqueIds) and the
  // report still names the right ones: whose h is provisional, which stack
  // each is in, which author element each came from, else who placed it
  const track: Track = { fit: new Set(), stacked: new Map(), from: new Map(), by: new Map(), raw: new Map(), filler: new Map() }
  doc.slides = slidesIn.map((raw, si) => {
    const s0 = isObj(raw) ? raw : {}
    const sd = slideDefaults()
    // a layout supplies the slide's background/transition unless the author set them
    const layout = typeof s0.layout === 'string' ? findLayout(s0.layout, doc) : undefined
    if (typeof s0.layout === 'string' && !layout) stats.notes.push({ path: `/slides/${si}/layout`, reason: `unknown layout \`${s0.layout}\`; elements placed as given` })
    // …and `like` the named earlier slide's, over the layout's
    const like = typeof s0.like === 'string' ? built.find((b) => b.id === s0.like) : undefined
    if (typeof s0.like === 'string' && !like) stats.notes.push({ path: `/slides/${si}/like`, reason: `no slide \`${s0.like}\` before this one; slides before it: ${nameList(built.map((b) => String(b.id)))}` })
    // the slide-level bindings of whatever supplied the background (like, else the layout)
    const from = (like ?? layout) as Obj | undefined
    const inheritedRefs: Obj = { ...(from && isObj(from.themeRefs) ? from.themeRefs : {}) }
    if ('background' in s0) delete inheritedRefs.background
    const given: Obj = { ...s0 }
    if (Object.keys(inheritedRefs).length) given.themeRefs = { ...inheritedRefs, ...(isObj(s0.themeRefs) ? s0.themeRefs : {}) }
    const slide: Obj = {
      ...sd,
      ...(layout ? { background: layout.background, transition: layout.transition } : {}),
      ...(like ? { background: like.background, transition: like.transition } : {}),
      ...given,
    }
    delete slide.layout
    delete slide.like
    stats.expanded += Object.keys(sd).filter((k) => !(k in s0)).length
    // names on the slide (a background slot or token), else bg1 when nothing set it
    const inherited: Obj = like ? { background: like.background } : layout ? { background: layout.background } : {}
    bindNames(given, slide, inherited, layout || like ? {} : slideBound(doc), bdoc, `/slides/${si}`, stats)
    if (typeof slide.id !== 'string' || !slide.id) slide.id = `s${si + 1}`
    const flat: Obj[] = []
    const walk = (v: unknown) => { if (Array.isArray(v)) v.forEach(walk); else if (isObj(v)) flat.push(v) }
    walk(s0.elements)
    slide.elements = flat.map((el0, i) => {
      // a component copy: resolved once every slide is expanded (its main may come later)
      if (typeof el0.use === 'string' && el0.type === undefined) {
        const marker: Obj = {}
        uses.push({ marker, raw: el0, slide, si, i })
        return marker as unknown as SlideElement
      }
      // a role'd or text-bearing element with no `type` is a text box
      const typed: Obj = (!el0.type && (typeof el0.role === 'string' || Object.hasOwn(el0, 'md') || Object.hasOwn(el0, 'html'))) ? { type: 'text', ...el0 } : el0
      const el = typed.type === 'text' ? textKeys(typed, `/slides/${si}/elements/${i}`, stats) : typed
      const defaults = elementDefaults(el, slide, doc) ?? {}
      const out: Obj = { ...defaults, ...el }
      stats.expanded += Object.keys(defaults).filter((k) => !(k in el)).length + (typed === el0 ? 0 : 1)
      bindNames(el, out, defaults, elementBound(el, slide, doc), bdoc, `/slides/${si}/elements/${i}`, stats)
      track.from.set(out, `/slides/${si}/elements/${i}`)
      track.raw.set(out, el)
      if (typeof out.id !== 'string' || !out.id) { out.id = mintId(slide, el, i); stats.minted++ }
      if (el.type === 'text') {
        // md → html by the editor's own paste conversion; html wins when both
        if (typeof el.md === 'string') {
          if (typeof el.html !== 'string') { out.html = markdownToHtml(el.md); stats.fromMarkdown++ }
          delete out.md
        }
        // h omitted or "auto": provisional one line; the browser fits it
        if (el.h === undefined || el.h === 'auto') {
          out.h = provisionalHeight(Number(out.fontSize) || 24, Number(out.lineHeight) || 1.2)
          track.fit.add(out)
        }
      }
      return out as unknown as SlideElement
    })
    if (layout) {
      // donors that became slot content are not on the slide any more, so
      // their provisional heights are never measured (autoHeight is written
      // at the end, from what is on each slide)
      const laid = layOut(layout, slide.elements as unknown as Obj[], flat, slide.id as string, si, stats, paletteOf(bdoc), track)
      for (const e of laid) if (!track.from.has(e)) track.by.set(e, `layout \`${layout.id}\``)
      slide.elements = laid as unknown as SlideElement[]
    }
    if (like) {
      // recurring furniture: the source's elements whose ids recur on another
      // slide (a logo, a footer), under this slide's own; never a role'd slot,
      // which holds that slide's content
      // A layout's own elements (its frames, its filled slots) are never
      // furniture: they belong to that slide's layout. Nor is an author
      // element that a layout element's id displaces there (it is renamed on
      // its own slide), and of two the author wrote with one id, only the
      // first, the one that keeps it. A slide that already carries an id
      // keeps its own element and takes no furniture of that id.
      const elsewhere = new Set(built.filter((b) => b !== like).flatMap((b) => (b.elements as Obj[]).map((e) => e.id)).filter((id) => typeof id === 'string'))
      const have = new Set((slide.elements as unknown as Obj[]).map((e) => e.id))
      const layoutOwn = (e: Obj) => !track.from.has(e) && (track.filler.has(e) || (track.by.get(e) ?? '').startsWith('layout '))
      const srcEls = like.elements as Obj[]
      const layoutIds = new Set(srcEls.filter(layoutOwn).map((e) => e.id))
      const at = (e: Obj) => { const m = /\/elements\/(\d+)$/.exec(track.from.get(e) ?? ''); return m ? Number(m[1]) : -1 }
      const firstOf = new Map<unknown, Obj>()
      for (const e of [...srcEls].sort((x, y) => at(x) - at(y))) if (!layoutOwn(e) && !firstOf.has(e.id)) firstOf.set(e.id, e)
      const furniture = (JSON.parse(JSON.stringify(srcEls.filter((e) => typeof e.id === 'string' && elsewhere.has(e.id) && !e.role && !have.has(e.id) && !layoutOwn(e) && !layoutIds.has(e.id) && firstOf.get(e.id) === e)))) as Obj[]
      for (const e of furniture) track.by.set(e, `slide \`${like.id}\` (\`like\`)`)
      slide.elements = [...furniture, ...(slide.elements as unknown as Obj[])] as unknown as SlideElement[]
    }
    built.push(slide)
    return slide as unknown as Slide
  })
  if (uses.length) {
    const comps = components(bdoc)
    for (const u of uses) {
      const els = u.slide.elements as Obj[]
      const at = els.indexOf(u.marker)
      const name = u.raw.use as string
      const path = `/slides/${u.si}/elements/${u.i}`
      const comp = comps.find((c) => c.id === name) ?? comps.find((c) => !!c.name && c.name.toLowerCase() === name.toLowerCase())
      if (!comp) {
        stats.notes.push({ path: `${path}/use`, reason: `unknown component \`${name}\`; components in this deck: ${nameList(comps.map((c) => (c.name ? `${c.id} (${c.name})` : c.id)))}` })
        els.splice(at, 1)
        continue
      }
      // a copy is one group: a group id another copy (or the author) already
      // uses on this slide would join the two, and selecting one would take
      // the other along, so this copy is grouped under a fresh one
      const groups = new Set(els.map((e) => e.groupId).filter((g) => typeof g === 'string'))
      const asked = typeof u.raw.id === 'string' && u.raw.id ? u.raw.id : `${u.slide.id}-use-${u.i}`
      let gid = asked
      for (let n = 2; groups.has(gid); n++) gid = `${u.slide.id}-use-${u.i}${n > 2 ? `-${n - 1}` : ''}`
      if (gid !== asked) stats.notes.push({ path: `${path}/id`, reason: `\`${asked}\` already groups other elements on this slide, so this copy is grouped as \`${gid}\` and its members are named from it` })
      const copies = useCopies(comp, { ...u.raw, id: gid }, u.slide.id as string, u.i, path, bdoc, stats)
      for (const c of copies) track.from.set(c, path)
      els.splice(at, 1, ...copies)
    }
  }
  const slides = doc.slides as Obj[]
  const renamed: Array<{ note: { reason: string }; id: string; si: number; el: Obj }> = []
  for (let si = 0; si < slides.length; si++) resolveIds(slides, si, track, stats, renamed)
  // morph pairs by id across slides: say so once every slide's ids are final
  for (const { note, id, si } of renamed) if (slides.some((s, j) => j !== si && (s.elements as Obj[]).some((e) => (e.morphId || e.id) === id))) note.reason += `; it no longer morphs with \`${id}\` on other slides`
  for (const slide of slides) for (const e of slide.elements as Obj[]) if (track.fit.has(e)) stats.autoHeight.push({ slide: slide.id as string, id: e.id as string })
  for (const [st, held] of track.stacked) st.ids = held.map((e) => e.id as string)
  return { doc: doc as unknown as BentoDoc, stats }
}

/** What expansion keeps about each element object while ids may still change. */
interface Track {
  /** text elements whose h is provisional */
  fit: Set<Obj>
  /** each reported stack's elements, in order */
  stacked: Map<ExpandStats['stacks'][number], Obj[]>
  /** the author element (or `use`) an element came from: its report path */
  from: Map<Obj, string>
  /** who placed an element no author wrote: a layout, a `like` source */
  by: Map<Obj, string>
  /** an author element kept as an element of its own, as written (its id, parentId, connector ends, chart source) */
  raw: Map<Obj, Obj>
  /** a layout slot (or a stacked `<slot>-N`) on the slide, by the author element that fills it, as expanded */
  filler: Map<Obj, Obj>
}

/** The by-id references an element can hold: its frame, its connector ends, the table a chart reads. */
const REFS = ['parentId', 'from', 'to', 'tableId'] as const
type RefKey = typeof REFS[number]
const refOf = (e: Obj, p: RefKey): string | undefined => {
  const v = p === 'parentId' ? e.parentId : p === 'tableId' ? (isObj(e.source) ? e.source.tableId : undefined) : isObj(e[p]) ? (e[p] as Obj).el : undefined
  return typeof v === 'string' && v ? v : undefined
}
const setRef = (e: Obj, p: RefKey, id: string) => {
  if (p === 'parentId') e.parentId = id
  else if (p === 'tableId') e.source = { ...(e.source as Obj), tableId: id }
  else e[p] = { ...(e[p] as Obj), el: id }
}
/** What a reference may name: a frame child only a frame, a chart's source only a table; a connector end or a comment anything. */
const mayName = (p: RefKey | 'elementId', e: Obj) => p === 'parentId' ? isFrameEl(e) : p === 'tableId' ? e.type === 'table' : true
const refPath = (p: RefKey | 'elementId') => (p === 'from' || p === 'to' ? `${p}/el` : p === 'tableId' ? 'source/tableId' : p)

/**
 * One id, one element, on every slide, and one rule for every reference by id
 * (a frame child's `parentId`, a connector's `from`/`to`, a chart's
 * `source.tableId`, a comment's `elementId`).
 *
 * - **Ids.** The layout's own elements, the slots the author filled (and
 *   stacked `<slot>-N`) and `like` furniture keep their ids: the editor finds
 *   a slot by its id (Apply layout, the frame layouts' double-click, morph by
 *   id). After them, the author's elements kept as their own (and a `use`
 *   copy's members, at the `use`) in the order written: the first to carry
 *   an id nobody before it carries keeps it. Every other carrier is renamed
 *   (minted the way a missing id is), with a note at its written path.
 * - **References the author wrote** mean the first element, in the order
 *   written, that the author wrote with that id: an element kept as its own
 *   (by the id written, even if it is renamed), one that filled a slot (by
 *   the slot's id or the id the author gave it), a copy's member. Only when
 *   no element of the author's has that id does it mean the layout's or
 *   `like` furniture's. A reference never names its own element; a frame
 *   child considers only frames, a chart's source only tables. When more
 *   than one element was a candidate, one note at the reference names the
 *   element it stays on.
 * - **References expansion made** (a layout's item in its row, a slot's
 *   content in its item, a copy's member in the copy's frame, `like`
 *   furniture in its own frame) mean the element of that id from the same
 *   source. Furniture whose frame was not copied (the slide carries its own
 *   element of that id) is placed on its own, with a note, never in another
 *   element's frame.
 *
 * Builds (`fx`) are on the element and move with it; morph pairs by id across
 * slides, so a renamed element's note says it no longer morphs with that id
 * when another slide carries it (added once every slide is resolved).
 */
function resolveIds(slides: Obj[], si: number, track: Track, stats: ExpandStats, renamed: Array<{ note: { reason: string }; id: string; si: number; el: Obj }>): void {
  const slide = slides[si]
  const els = slide.elements as Obj[]
  const comments = (Array.isArray(slide.comments) ? slide.comments : []).filter(isObj) as Obj[]
  const written = (e: Obj): string | undefined => { const d = track.filler.get(e); return d ? track.from.get(d) : track.from.get(e) }
  const at = (e: Obj) => { const m = /\/elements\/(\d+)$/.exec(written(e) ?? ''); return m ? Number(m[1]) : Infinity }
  // the author's order: what they wrote (slot content where it was written), then the layout's and furniture
  const order = els.map((e, i) => ({ e, i, w: at(e) })).sort((x, y) => x.w - y.w || x.i - y.i).map((x) => x.e)
  // the order ids are kept in: the layout's own elements and furniture, then
  // its filled slots (a stacked `<slot>-N` the layout itself also names gives
  // way), in slide order; then what the author wrote, in the order written
  const layoutSide = (e: Obj) => !track.from.has(e)
  const idOrder = [...els.filter((e) => layoutSide(e) && !track.filler.has(e)), ...els.filter((e) => track.filler.has(e)), ...order.filter((e) => !layoutSide(e))]
  // the id the author gave an element that filled a slot: it carries that one too, for references
  const given = (e: Obj): string | undefined => { const d = track.filler.get(e); const v = d ? track.raw.get(d)?.id : undefined; return typeof v === 'string' && v && v !== e.id ? v : undefined }
  const carriers = (id: string) => order.filter((e) => e.id === id || given(e) === id)
  const placedBy = (e: Obj): string | undefined => track.from.has(e) || track.filler.has(e) ? undefined : track.by.get(e)
  const what = (e: Obj) => {
    const w = written(e)
    if (track.filler.has(e)) return `layout slot \`${e.id}\`, filled by the element written at ${w}`
    return w ? `the element written at ${w}` : placedBy(e) ? `${placedBy(e)}'s \`${e.id}\`` : `\`${e.id}\``
  }

  // each reference's element, chosen before any id changes
  type Ref = { holder: Obj; p: RefKey | 'elementId'; to: Obj; path?: string; note?: string }
  const refs: Ref[] = []
  const kinds = (p: RefKey | 'elementId') => (p === 'parentId' ? 'frames' : p === 'tableId' ? 'tables' : 'elements')
  const resolve = (id: string, p: RefKey | 'elementId', path: string | undefined, self?: Obj): Ref | null => {
    const cands = carriers(id).filter((e) => e !== self && mayName(p, e))
    if (!cands.length) return null
    const authors = !layoutSide(cands[0]) || track.filler.has(cands[0])
    return { holder: self as Obj, p, to: cands[0], path, note: cands.length > 1 ? `names \`${id}\`, which ${cands.length} ${kinds(p)} on this slide had; it means ${authors ? 'the first of them the author wrote' : 'the first of them'}, ${what(cands[0])}` : undefined }
  }
  const furnitureOf = (e: Obj) => { const b = track.by.get(e); return !track.from.has(e) && !track.filler.has(e) && !!b && b.endsWith('(`like`)') ? b : undefined }
  const dropParent: Array<{ holder: Obj; id: string; by: string; own: boolean }> = []
  for (const k of els) for (const p of REFS) {
    const id = refOf(k, p)
    if (!id) continue
    const raw = track.raw.get(k)
    if (raw && refOf(raw, p) === id) {
      const r = resolve(id, p, track.from.get(k), k)
      if (r) refs.push(r)
      continue
    }
    // made by expansion: the element of that id from the same source
    const src = (e: Obj) => track.from.get(e) ?? track.by.get(e)
    const same = els.find((e) => e !== k && e.id === id && src(e) === src(k) && mayName(p, e))
    if (same) { refs.push({ holder: k, p, to: same }); continue }
    // furniture whose frame stayed behind: on its own, never in another element's frame
    const fb = furnitureOf(k)
    if (fb && p === 'parentId') { dropParent.push({ holder: k, id, by: fb, own: els.some((e) => e !== k && e.id === id) }); continue }
    const r = resolve(id, p, undefined, k)
    if (r) refs.push({ ...r, note: undefined })
  }
  comments.forEach((c, j) => {
    if (typeof c.elementId !== 'string' || !c.elementId) return
    const r = resolve(c.elementId, 'elementId', `/slides/${si}/comments/${j}`)
    if (r) refs.push({ ...r, holder: c })
  })

  // one id, one element: the layout's side keeps its ids, then the author's first
  const taken = new Set(els.map((e) => e.id))
  const keeper = new Map<unknown, Obj>()
  for (const el of idOrder) {
    const id = el.id as string
    const first = keeper.get(id)
    if (!first) { keeper.set(id, el); continue }
    const i = els.indexOf(el)
    const was = what(el)
    let fresh = mintId(slide, el, i)
    for (let n = 2; taken.has(fresh); n++) fresh = `${mintId(slide, el, i)}-${n}`
    taken.add(fresh)
    el.id = fresh
    const mine = written(el) && !track.filler.has(el) ? written(el) : undefined
    const by = layoutSide(first) ? `${what(first)} (a layout's elements and \`like\` furniture keep their ids)` : 'an element written before this one'
    const note = mine
      ? { path: `${mine}/id`, reason: `id \`${id}\` is already used on this slide by ${by}, so this element is now \`${fresh}\`` }
      : { path: track.filler.has(el) ? `${written(el)}/id` : `/slides/${si}/${(placedBy(el) ?? '').endsWith('(`like`)') ? 'like' : 'layout'}`, reason: `${what(first)} keeps the id \`${id}\`; ${track.filler.has(el) ? `${was},` : `${placedBy(el) ?? 'the element'}'s own \`${id}\``} is now \`${fresh}\`` }
    stats.notes.push(note)
    if (!el.morphId) renamed.push({ note, id, si, el })
  }

  // an element that filled a slot answers to the id the author gave it: say so where something named it
  const followed = new Map<Obj, { n: number; several: number }>()
  for (const r of refs) {
    const g = given(r.to)
    if (!g || (r.p === 'elementId' ? r.holder.elementId : refOf(r.holder, r.p as RefKey)) !== g) continue
    const f = followed.get(r.to) ?? { n: 0, several: 0 }
    f.n++
    if (r.note) f.several++
    followed.set(r.to, f)
  }
  for (const [e, { n, several }] of followed) {
    const refsTo = `${n} reference${n > 1 ? 's' : ''} to \`${given(e)}\``
    const tail = several === 0 ? `${refsTo} follow${n > 1 ? '' : 's'} it`
      : several === n ? `${refsTo} name${n > 1 ? '' : 's'} it as the first of several elements written with that id, as ${n > 1 ? 'each' : 'its'} note says`
      : `${refsTo} name${n > 1 ? '' : 's'} it (${several} as the first of several elements written with that id, as ${several > 1 ? 'their notes say' : 'its note says'})`
    stats.notes.push({ path: `${written(e)}/id`, reason: `id \`${given(e)}\` is now \`${e.id}\`, the id it takes in the layout slot it fills; ${tail}` })
  }

  // every reference to its element's id, as it now is
  for (const r of refs) {
    const id = r.to.id as string
    if (r.p === 'elementId') r.holder.elementId = id
    else setRef(r.holder, r.p, id)
    if (r.note && r.path) stats.notes.push({ path: `${r.path}/${refPath(r.p)}`, reason: `${r.p === 'elementId' ? 'the comment' : `\`${refPath(r.p).replace('/', '.')}\``} ${r.note}, now \`${id}\`` })
  }
  for (const { holder, id, by, own } of dropParent) {
    delete holder.parentId
    stats.notes.push({ path: `/slides/${si}/like`, reason: `${by}'s \`${holder.id}\` sat in frame \`${id}\` there, which is not copied here${own ? ` (this slide has its own \`${id}\`)` : ''}, so it is placed on its own` })
  }
}

/** The compact JSON of a document, for "Copy compact JSON" and window.bento.compact(). */
export const compactJson = (doc: BentoDoc): string => JSON.stringify(compactDoc(doc))
