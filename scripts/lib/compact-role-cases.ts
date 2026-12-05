// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// Random compact slides on the built-in layouts, for the placement property
// (scripts/test-slides-compact-layouts.ts) and the loader's own run of it
// (scripts/test-slides-agent-decks.ts). Seeded: the same seed gives the same
// cases, so a failure names a case that can be run again.
//
// Each case is one slide on a random built-in layout at one of five deck sizes:
// 0–9 elements of every type (texts, markdown, empty texts, images, charts,
// tables, svg, shapes, code), each with a slot role, `body`, an unknown role, a
// role named after an Object.prototype member, a role plus its own frame, or no
// role; ids minted, the author's own, a layout element's id, or a stack id
// (`<slot>-2`), so every path an id can clash on is reached. A text's `html`
// or `md` may be null, a number, an object, a list or a boolean, and a text may
// carry a `text` key, which is not one of its keys. Every element that carries
// content carries a unique marker (`T12x` in its text, `M12x` as its name, a
// number written as `html` is its own marker, `N12`) for the rig to find it by.

import { builtinLayouts, type Slide } from '../../slides/src/model.ts'
import { layoutRoles } from '../../slides/src/compact.ts'

export type O = Record<string, any>
export const PROTO_ROLES = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']
const UNKNOWN = ['kicker', 'subtitle', 'foo', 'stat4', 'step5', 'Title', 'BODY', 'label', 'caption2', 'figure2', 'notes', 'image', 'chart', 'figure', 'stat1', 'step1', 'left', 'right']
const SIZES = [undefined, { width: 1600, height: 900 }, { width: 1024, height: 768 }, { width: 1920, height: 1080 }, { width: 1200, height: 900 }]
const TYPES = ['text', 'text', 'text', 'text', 'text', 'md', 'empty', 'odd', 'odd', 'image', 'image', 'chart', 'chart', 'table', 'svg', 'shape', 'code']
/** Values a text's `html` or `md` should not be, but an author may write. */
const ODD = [null, {}, [], true, false, { b: 'T0x' }]
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/** The markers an output element carries. */
export const markerOf = (e: O): string[] => {
  if (e.type === 'text') return /^\d+$/.test(String(e.html)) ? [`N${e.html}`] : [...String(e.html ?? '').matchAll(/T\d+x/g)].map((x) => x[0])
  return typeof e.name === 'string' && /^M\d+x$/.test(e.name) ? [e.name] : []
}

export interface RoleCase {
  /** the compact document */
  input: O
  /** the layout, at the case's deck size */
  layout: Slide
  size: { width: number; height: number } | undefined
  /** the author's elements in the order written, each with `_m` (its marker, or null) */
  ordered: O[]
  /** some author id equals a layout element's id or a stack id */
  collide: boolean
}

/** A seeded case generator: call it once per case. */
export function roleCases(seed: number): () => RoleCase {
  let s = seed
  const rnd = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)]
  const shuffle = <T>(a: T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }
  const layoutsAt = new Map<unknown, Slide[]>()
  let mk = 0
  const makeEl = (type: string): O => {
    const m = ++mk
    switch (type) {
      case 'text': return { type: 'text', html: rnd() < 0.15 ? `<b>T${m}x</b> more` : `T${m}x`, _m: `T${m}x` }
      case 'empty': return { type: 'text', html: pick(['', '<br>', '  ', '​']), _m: null }
      case 'md': return { md: `**T${m}x** md`, _m: `T${m}x` }
      case 'odd': {
        // a text whose html, md or text key is the wrong type; written with or without `type`
        const typed = rnd() < 0.5 ? { type: 'text' } : {}
        const r = rnd()
        if (r < 0.25) return { ...typed, html: m, _m: `N${m}` }
        if (r < 0.5) return { ...typed, html: pick(ODD), _m: null }
        if (r < 0.6) return { ...typed, md: pick(ODD), _m: null }
        if (r < 0.7) return { ...typed, html: pick(ODD), md: `T${m}x`, _m: `T${m}x` }
        if (r < 0.75) return { ...typed, html: `T${m}x`, md: pick([...ODD, m]), _m: `T${m}x` }
        // one key not text and the other a number, or a number beside a string: the text, or the string, wins
        if (r < 0.82) return { ...typed, html: pick([...ODD, undefined]), md: m, _m: `N${m}` }
        if (r < 0.86) return { ...typed, html: m, md: `T${m}x`, _m: `T${m}x` }
        if (r < 0.9) return { ...typed, html: `T${m}x`, text: pick([...ODD, m, 'words']), _m: `T${m}x` }
        return { type: 'text', text: `T${m}x`, _m: null }
      }
      case 'image': return { type: 'image', src: PNG, name: `M${m}x`, _m: `M${m}x` }
      case 'chart': return { type: 'chart', name: `M${m}x`, _m: `M${m}x`, option: { xAxis: { type: 'category', data: ['a', 'b'] }, yAxis: { type: 'value' }, series: [{ type: 'bar', data: [m, 2] }] } }
      case 'table': return { type: 'table', name: `M${m}x`, _m: `M${m}x`, rows: [{ cells: [{ html: 'h' }, { html: 'k' }] }, { cells: [{ html: '1' }, { html: '2' }] }] }
      case 'svg': return { type: 'svg', name: `M${m}x`, _m: `M${m}x`, markup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>' }
      case 'shape': return { type: 'shape', shape: 'rect', name: `M${m}x`, _m: `M${m}x` }
      default: return { type: 'code', content: `C${m}x`, name: `M${m}x`, _m: `M${m}x` }
    }
  }
  return () => {
    const size = pick(SIZES)
    if (!layoutsAt.has(size)) layoutsAt.set(size, builtinLayouts(size))
    const layout = pick(layoutsAt.get(size)!)
    const roleNames = Object.keys(layoutRoles(layout))
    const slotIds = layout.elements.map((e) => e.id)
    const authorEls: O[] = []
    let collide = false
    for (let i = Math.floor(rnd() * 10); i > 0; i--) {
      const el = makeEl(pick(TYPES))
      const r = rnd()
      if (r < 0.5 && roleNames.length) el.role = pick(roleNames)
      else if (r < 0.65) el.role = 'body'
      else if (r < 0.87) el.role = rnd() < 0.3 ? pick(PROTO_ROLES) : pick(UNKNOWN)
      else if (r < 0.92) { el.role = pick(roleNames.length ? roleNames : ['body']); Object.assign(el, { x: 10, y: 10, w: 100, h: 50 }) }
      // else: no role
      const ir = rnd()
      if (ir < 0.3) { /* minted */ } else if (ir < 0.5 && slotIds.length) { el.id = pick(slotIds); collide = true } else if (ir < 0.58 && slotIds.length) { el.id = pick(slotIds) + '-2'; collide = true } else el.id = `a${mk}`
      authorEls.push(el)
    }
    const ordered = shuffle(authorEls)
    const name = rnd() < 0.5 ? layout.id : layout.id.replace(/^layout-/, '')
    const input: O = { compact: true, ...(size ? { size } : {}), slides: [{ layout: name, elements: ordered.map(({ _m, ...rest }) => rest) }] }
    return { input, layout, size, ordered, collide }
  }
}
