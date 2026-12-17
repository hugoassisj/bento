// node drive.cjs deck.bento.html [doc.json] [shots-dir] [--all]   (any order; -h, --help)
// Opens the deck in headless Chromium with the app's network switched off,
// loads doc.json (full or compact) when given, and saves the deck back to its
// path after a load. A doc.json with no "assets" key keeps the deck's own (as
// splice.mjs does). Prints one JSON report: what the loader dropped, what role
// placement lost, and validate()'s findings, each entry with a `fix`; after a
// load only the findings the load added are listed (the deck's own are
// counted under "before"; --all lists everything). With a
// shots-dir it writes one PNG per slide as the audience sees it in the show
// (every build step revealed, no motion, no editor, no show counter) plus
// sheet.png, every slide on one image; "pictures" maps each file to its slide
// id and its number in the deck. Arguments go by kind: a .json file is
// the document, a .html file the deck, anything else the folder for pictures.
// Needs the playwright package (looked up from the current folder first) and
// its Chromium. MARGIN=64 sets validate()'s side margin (1280-wide units);
// TIMEOUT=90 gives the app 90 s instead of 30 to open the deck, each time it
// does (from 1 to 2147483). After a load that changed a theme colour, a
// second page has the app derive a copy with sentinel colours, so stale-colour
// lists the places the theme does not reach, and tries each piece of advice
// in a copy before giving it. On failure it prints {"error", "fix"} to stderr
// and exits 1 (2 for a usage error), leaving the deck as it was; only a show
// that does not open for the pictures fails after the save, and says so.
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
'use strict'
const { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } = require('node:fs')
const { resolve, join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { createRequire } = require('node:module')

/** One line per validator code: what to change so the finding goes away. */
const FIXES = {
  'broken-link': 'Point `link` at an existing slide id or an http(s) URL.',
  'broken-state-parent': 'Point `stateOf` at an existing slide id, or remove it.',
  'chart-key-ignored': 'Remove the key: charts-lite does not draw it (data.md lists what it reads).',
  'collab-secrets-present': 'Nothing to change: never print, paste or send the collab values.',
  'dangling-connector': 'Point that connector end at an element on the same slide, or remove the end.',
  'dash-march-no-dash': 'Give the element a visible stroke and `strokeStyle` "dashed" or "dotted", or remove the loop.',
  'duplicate-id': 'Give one of the two elements a new id, unique on its slide.',
  'embed-live-no-url': 'Set `url` to an http(s) address, or remove `live`.',
  'embed-missing-view': 'Set `view` to inline <svg> markup or an "asset:" key holding it.',
  'embed-remote-view': 'Capture the view as inline <svg> markup or an "asset:" key, so it shows offline.',
  'entrance-on-motion-path': 'Keep either `fx.enter` or the motion-path loop on this element, not both.',
  'hidden-text': 'Remove "html" from the element, or put the text in a text element: it is never drawn on this type.',
  'font-not-embedded': 'Declare the face in `doc.fonts` (an embedded woff2 asset or a builtin: key), or use a face the deck carries.',
  'inert-countup': 'Remove `fx.countUp`, or give the element a morph key new to this slide so it counts.',
  'missing-asset': 'Add the data under that key in `doc.assets`, or point the reference at a key that exists.',
  'morph-key-collision': 'Give each element on the slide its own `morphId` (or id).',
  'out-of-canvas': 'Move the element onto the canvas (0 to size.width, 0 to size.height), or remove it.',
  'overridden-enter-fx': 'Remove `fx.enter`, or give the element a morph key new to this slide so it enters.',
  'past-margin': 'Move or narrow the element inside the side margins (MARGIN= sets the deck\'s own, in 1280-wide units).',
  'table-overflow': 'Make the box taller, or use fewer rows, a smaller `style.fontSize` or less cell padding.',
  'text-overflow': 'Shorten the text, make the box taller (compact form: omit `h`), or lower `fontSize`.',
  'theme-ref-dangling': 'Remove the themeRefs entry, or restore the property it points at.',
  'theme-ref-malformed': 'Write a slot name ("accent1", optionally "accent1 -20%") or a "$token" ref.',
  'theme-ref-stale': 'Write the literal the slot resolves to, or remove the ref if this colour is deliberate.',
  'theme-ref-unknown-slot': 'Bind to a slot the theme sets, or set that slot in `theme.palette`.',
  'token-unknown': 'Add the token to `theme.tokens.set` (with a value per mode), or remove the ref.',
  'unknown-key': 'Remove the key or correct its spelling (window.bento.schema() lists every key).',
  'unreachable-hidden-slide': 'Give an element a `link` to this slide, or remove `hidden`.',
  // found by this script, not by validate(): asset references in the wrong form
  'svg-asset-prefixed': 'Write the bare key: an svg element\'s "asset" is "logo", not "asset:logo".',
  'svg-asset-missing': 'Add raw <svg>…</svg> markup under that key in `doc.assets`, or point "asset" at a key that exists.',
  'svg-asset-not-markup': 'Store raw <svg>…</svg> markup under the key (a data URI belongs to an image, as src "asset:<key>").',
  'asset-ref-unprefixed': 'Write "asset:<key>": an image or media src names an asset with the prefix.',
  'frame-child-spills': 'Give the child "sizing": { "w": "fill" } (a component copy keeps sizing as its own), a smaller w, or give the frame more room.',
  'stale-colour': 'Do what the message says for this path (bind it, write the new colour, or change this mode\'s value of the token), unless the old colour is meant to stay.',
  // found by this script, not by validate(): what role placement did
  'role-element-removed': 'Give the element all of x y w h (its role is then ignored), or put it in a frame.',
  'role-keys-replaced': 'Those keys come from the layout\'s slot: give the element x y w h and no role, or put the style on the deck\'s own layout.',
}
const fixFor = (code) => FIXES[code] || 'Read the message and change what it names.'

/** The fix for one entry of the load report's `dropped` list, by its reason. */
function dropFix(reason) {
  const r = String(reason)
  let m
  if (/unknown key/.test(r)) return FIXES['unknown-key']
  if ((m = /missing required (\w+)/.exec(r))) return `Give the element its \`${m[1]}\`: an element of this type is dropped without it (on a layout slide: a chart, table or picture with a role; give it x y w h).`
  if (/slot in layout/.test(r)) return 'Use a role the layout has (inspect.mjs lists each layout\'s roles), or give the element x y w h.'
  if (/^missing or invalid/.test(r)) return 'Give the element an id, unique on its slide.'
  if (/unknown element type|not an object/.test(r)) return 'Use an element type from SKILL.md section 6.'
  if (/invalid value/.test(r)) return 'Write a value of the type window.bento.schema() gives for this key, or remove it.'
  return 'Correct or remove the value at this path (window.bento.schema() describes it).'
}

// ---- what role placement lost, read from the result -------------------------
/** A value as text when it is text (or a number); anything else, an object with its own toString included, reads as empty. */
const str = (v) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const text = (h) => str(h).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/[*_`~#>•]|^\s*[-+] /gm, '').replace(/\s+/g, ' ').trim()
const same = (a, b) => String(JSON.stringify(a)).toLowerCase() === String(JSON.stringify(b)).toLowerCase()
const flatEls = (els) => (Array.isArray(els) ? els.flatMap((e) => (Array.isArray(e) ? flatEls(e) : [e])) : [])
/** Text that is not a string, where doc.json names it: the app's loadDoc can stop on it (FU-72). */
function textShapes(doc) {
  const out = []
  for (const where of ['slides', 'layouts']) {
    const list = doc && Array.isArray(doc[where]) ? doc[where] : []
    list.forEach((s, si) => flatEls(s && s.elements).forEach((e, ei) => {
      if (!e || typeof e !== 'object') return
      for (const k of ['html', 'md']) if (k in e && typeof e[k] !== 'string') {
        out.push(`${where}[${si}].elements[${ei}]${e.id !== undefined ? ` (${JSON.stringify(e.id)}${typeof e.role === 'string' ? `, role "${e.role}"` : ''})` : typeof e.role === 'string' ? ` (role "${e.role}")` : ''} has "${k}": ${JSON.stringify(e[k])}, not a string`)
      }
    }))
  }
  return out
}
/** The first line of an error from the page, without the call site or the stack. */
const firstLine = (m) => String(m).replace(/^(?:page|locator|frame)\.\w+: /, '').split('\n')[0].slice(0, 300)
const hasBox = (e) => ['x', 'y', 'w', 'h'].every((k) => typeof e[k] === 'number')
/** A string that stays the same from what was written to what was built. */
function content(e) {
  switch (e.type) {
    case 'image': return str(e.src)
    case 'chart': return JSON.stringify((e.option && Array.isArray(e.option.series) ? e.option.series : []).map((s) => s && s.data))
    case 'table': return text((Array.isArray(e.rows) ? e.rows : []).map((r) => (r && Array.isArray(r.cells) ? r.cells : []).map((c) => str(c && c.html)).join(' ')).join(' '))
    case 'code': return str(e.content)
    case 'media': return str(e.src)
    case 'svg': return str(e.markup) || str(e.asset)
    case 'embed': return str(e.view)
    case 'shape': return `${str(e.shape)} ${str(e.fill).toLowerCase()}`
    default: return text(e.html != null ? e.html : e.md)
  }
}
const CONTENT_KEYS = { text: ['type', 'role', 'html', 'md', 'link'], image: ['type', 'role', 'src', 'fit', 'crop', 'link'] }

/** Compare each element placed by role with what the built slide holds. */
function roleLosses(input, built) {
  const out = []
  if (!input || !input.compact || !Array.isArray(input.slides)) return out
  input.slides.forEach((s, si) => {
    const b = built[si]
    if (!s || typeof s.layout !== 'string' || !b) return
    const used = new Set()
    flatEls(s.elements).forEach((e, ei) => {
      if (!e || typeof e !== 'object' || typeof e.role !== 'string' || hasBox(e)) return
      if (e.type !== undefined && typeof e.type !== 'string') return // the document gate drops it, and dropped says so
      const type = e.type || 'text'
      const want = content({ ...e, type })
      if (type === 'text' && !want) return // empty text is skipped on purpose
      const at = { slide: b.id, path: `/slides/${si}/elements/${ei}` }
      const hit = b.elements.find((x) => !used.has(x) && x.type === type && content(x) === want)
      if (!hit) {
        out.push({ severity: 'warning', code: 'role-element-removed', ...at, element: e.id,
          message: `This ${type} has role "${e.role}" and no x y w h; layout "${s.layout}" did not keep it, so it is not on the slide.` })
        return
      }
      used.add(hit)
      const keep = CONTENT_KEYS[type] || ['type', 'role']
      const lost = Object.keys(e).filter((k) => !keep.includes(k) && (k === 'id' ? hit.id !== e.id : !same(hit[k], e[k])))
      if (lost.length) {
        out.push({ severity: 'warning', code: 'role-keys-replaced', ...at, element: hit.id,
          message: `Role "${e.role}" put this ${type} into layout "${s.layout}"'s slot, which replaced its ${lost.map((k) => `\`${k}\``).join(', ')}.` })
      }
    })
  })
  return out
}

// ---- asset references in the wrong form ------------------------------------
const SVG_MARKUP = /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i
/** `slides` as built; `heads` maps each asset key to the start of its value. */
function assetFindings(slides, heads) {
  const out = []
  for (const s of slides || []) {
    for (const e of s.elements || []) {
      const at = { slide: s.id, element: e.id }
      if (e.type === 'svg' && typeof e.asset === 'string' && e.asset) {
        const k = e.asset
        if (k.startsWith('asset:')) out.push({ severity: 'error', code: 'svg-asset-prefixed', ...at, path: 'asset', message: `"asset" is "${k}": an svg element names its asset by the bare key, so this draws nothing.` })
        else if (!(k in heads)) out.push({ severity: 'error', code: 'svg-asset-missing', ...at, path: 'asset', message: `"asset" names "${k}", which is not in doc.assets, so this draws nothing.` })
        else if (!SVG_MARKUP.test(heads[k])) out.push({ severity: 'error', code: 'svg-asset-not-markup', ...at, path: 'asset', message: `doc.assets["${k}"] is not raw <svg> markup (it starts "${heads[k].slice(0, 24)}"), so the drawing shows as text or nothing.` })
      }
      for (const key of ['src', 'poster']) {
        const v = e[key]
        if ((e.type === 'image' || e.type === 'media') && typeof v === 'string' && v in heads) {
          out.push({ severity: 'error', code: 'asset-ref-unprefixed', ...at, path: key, message: `${key} is "${v}", an asset key without the "asset:" prefix, so nothing loads.` })
        }
      }
    }
  }
  return out
}

// ---- a child that runs past its auto-layout frame ----------------------------
function frameSpills(slides) {
  const out = []
  for (const s of slides || []) {
    const by = new Map((s.elements || []).map((e) => [e.id, e]))
    for (const e of s.elements || []) {
      const f = e.parentId && by.get(e.parentId)
      if (!f || !f.layout || ![e.x, e.y, e.w, e.h, f.x, f.y, f.w, f.h].every((n) => typeof n === 'number')) continue
      const past = Math.max(f.x - e.x, f.y - e.y, e.x + e.w - (f.x + f.w), e.y + e.h - (f.y + f.h))
      if (past > 0.5) out.push({ severity: 'warning', code: 'frame-child-spills', slide: s.id, element: e.id, path: 'w',
        message: `Runs ${Math.round(past)} px past its frame "${f.id}"${f.layout.clip ? ', which clips it' : ''}: the frame laid it out but it keeps a size the frame cannot hold.` })
    }
  }
  return out
}

// ---- copies of a theme colour that changed -----------------------------------
/** The theme's named colours: the palette slots and where they live. */
function themeColours(theme) {
  const t = theme || {}, out = { background: t.background, color: t.color, accent: t.accent }
  for (const [k, v] of Object.entries(t.palette || {})) out[`palette.${k}`] = v
  return out
}
/**
 * Every colour written in a string, as [r, g, b] (alpha dropped): #rgb, #rgba,
 * #rrggbb, #rrggbbaa, rgb()/rgba() (commas or spaces, numbers or percentages,
 * "/ alpha") and hsl()/hsla(). A gradient string yields each of its colours.
 */
const COLOUR = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|\b(?:rgba?|hsla?)\(\s*[^()]*\)/gi
function rgbOf(token) {
  const t = token.toLowerCase()
  if (t[0] === '#') {
    const h = t.slice(1), full = h.length <= 4 ? [...h].map((c) => c + c).join('') : h
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16))
  }
  const parts = t.slice(t.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3) return null
  if (t.startsWith('rgb')) {
    const ch = parts.slice(0, 3).map((p) => (p.endsWith('%') ? parseFloat(p) * 2.55 : parseFloat(p)))
    return ch.every((n) => Number.isFinite(n)) ? ch.map((n) => Math.round(Math.min(255, Math.max(0, n)))) : null
  }
  const unit = parts[0].endsWith('turn') ? 360 : parts[0].endsWith('rad') && !parts[0].endsWith('grad') ? 180 / Math.PI : 1
  const hue = parseFloat(parts[0]) * unit
  const sat = parseFloat(parts[1]) / 100, lig = parseFloat(parts[2]) / 100
  if (![hue, sat, lig].every(Number.isFinite)) return null
  const k = (n) => (n + hue / 30) % 12, a = sat * Math.min(lig, 1 - lig)
  return [0, 8, 4].map((n) => Math.round(255 * (lig - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))))
}
const coloursIn = (text) => (String(text).match(COLOUR) || []).map((m) => ({ text: m, rgb: rgbOf(m) })).filter((c) => c.rgb)
/** A colour's alpha, 0 to 1 (1 when it writes none): #rgba, #rrggbbaa, rgba(), hsla(), "/ alpha". */
function alphaOf(token) {
  const t = String(token).toLowerCase()
  if (t[0] === '#') { const h = t.slice(1); return h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 }
  const parts = t.slice(t.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 4) return 1
  const a = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3])
  return Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 1
}
const hex2 = (n) => Math.round(n).toString(16).padStart(2, '0').toUpperCase()
/**
 * The colour `colour` names, at alpha `a`: `colour` as written when its own
 * alpha is `a`, else #RRGGBB (opaque) or rgba() ("#E8B04B" at 0.35 is
 * "rgba(232,176,75,0.35)"). What advice writes, so a copy keeps its opacity.
 */
function colourAt(colour, a) {
  const rgb = typeof colour === 'string' ? rgbOf(colour) : null
  if (!rgb) return colour
  if (Math.abs(alphaOf(colour) - a) <= 0.004) return colour
  return a >= 0.996 ? `#${rgb.map(hex2).join('')}` : `rgba(${rgb.join(',')},${+a.toFixed(3)})`
}
/** `colour` at the alpha `like` has (colourAt). */
const atAlphaOf = (colour, like) => colourAt(colour, alphaOf(like))
const sameRgb = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 1)
/** A string that is one colour and nothing else ("#ff9e8a", "rgba(0, 0, 0, .3)"). */
const pureColour = (s) => { if (typeof s !== 'string') return null; const c = coloursIn(s); return c.length === 1 && s.trim().toLowerCase() === c[0].text.toLowerCase() ? c[0] : null }
/** Whether `value` is `colour` (by red, green and blue) at alpha `a`. */
const holdsAt = (value, colour, a) => { const c = pureColour(value), want = typeof colour === 'string' ? rgbOf(colour) : null; return !!c && !!want && sameRgb(c.rgb, want) && Math.abs(alphaOf(c.text) - a) <= 0.01 }
const dotted = (path) => path.replace(/\[(\d+)\]/g, '.$1')
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const tokenSet = (theme) => (isObj(theme) && isObj(theme.tokens) && isObj(theme.tokens.set) ? theme.tokens.set : {})
const leafAt = (v, sub) => (sub ? (isObj(v) ? v[sub] : undefined) : v)
const clone = (v) => JSON.parse(JSON.stringify(v))

/**
 * The colours in a string, where the app draws them as colours, each with its
 * place in the string: the whole string when it is one colour; each colour of
 * a CSS value made of colours (a gradient, "rgba(0,0,0,.2) 0 4px"); in markup
 * (an `html` field, an svg drawing) only those in a style or colour attribute.
 * Text is not a colour: "Ticket #222", an entity like "&#9733;", code, notes.
 */
const COLOUR_ATTR = /\b(?:style|color|fill|stroke|stop-color|flood-color|lighting-color|bgcolor)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi
const CSS_NOT_TEXT = /[a-z-]*gradient\(|url\([^)]*\)|\b(?:to|at|top|bottom|left|right|center|circle|ellipse|closest-side|closest-corner|farthest-side|farthest-corner|transparent|inset|from|in|currentcolor|none)\b|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:deg|turn|rad|grad|px|em|rem|%|vw|vh)?|[(),/\s]/gi
function spansAt(text, offset) {
  const out = []
  for (const m of String(text).matchAll(COLOUR)) {
    const rgb = rgbOf(m[0])
    if (rgb) out.push({ text: m[0], start: offset + m.index, end: offset + m.index + m[0].length, rgb, alpha: alphaOf(m[0]) })
  }
  return out
}
function colourSpans(value, key) {
  if (typeof value !== 'string' || !value) return []
  if (key === 'html' || key === 'markup') {
    const out = []
    for (const m of value.matchAll(COLOUR_ATTR)) {
      const body = m[1] !== undefined ? m[1] : m[2]
      out.push(...spansAt(body, m.index + m[0].length - body.length - 1))
    }
    return out
  }
  const spans = spansAt(value, 0)
  if (!spans.length) return []
  let rest = ''
  let at = 0
  for (const s of spans) { rest += value.slice(at, s.start) + ' '; at = s.end }
  rest += value.slice(at)
  return rest.replace(CSS_NOT_TEXT, '') === '' ? spans : []
}
/** Every string in the slides and the deck's layouts that holds a colour the app draws, as a path into the document. */
function colourLeaves(doc) {
  const out = []
  const walk = (v, path, key) => {
    if (typeof v === 'string') { if (colourSpans(v, key).length) out.push(path); return }
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i], key))
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) if (k !== 'themeRefs' && k !== 'id') walk(x, [...path, k], k)
  }
  for (const list of ['slides', 'layouts']) (Array.isArray(doc && doc[list]) ? doc[list] : []).forEach((s, i) => { if (isObj(s)) walk(s, [list, i], '') })
  return out
}
const readAt = (doc, path) => path.reduce((c, k) => (c !== null && typeof c === 'object' ? c[k] : undefined), doc)
function writeAt(doc, path, v) {
  const h = readAt(doc, path.slice(0, -1)), k = path[path.length - 1]
  if (h !== null && typeof h === 'object' && k in h) { h[k] = v; return true }
  return false
}

/**
 * In the page: load a copy of the document, set every string at `marks` to
 * `marker`, give the theme sentinel colours (every palette slot `slot`, every
 * token mode its own colour from `modeColours`) and let the app derive it
 * again, by its own undo and redo. A 'doc' event derives with the memory the
 * editor keeps, so the palette pass and the token pass both run as they do
 * after a theme edit in the app (loadDoc alone derives with a fresh memory,
 * where tokens count as unmoved). A string the app writes is one it keeps in
 * step with the theme; a string still holding the marker is one it does not.
 * The marker is one colour for every string, so a value the app copies from
 * another string (a copy of a component, `fill` set from the top layer of
 * `fills`) stays the marker. Nothing of this reaches the deck: it runs in a
 * page of its own, on a copy, and the page is closed after. One shape per
 * token, bound to it, says which mode's value the app reads. Returns the copy
 * as loaded and after the derive, without assets, and each probe's colour.
 */
function rederiveInPage({ j, slot, modeColours, prefix, marker, marks }) {
  const b = window.bento
  if (!b.loadDoc(j) || !b.loadDoc(j)) return null
  const strip = (d) => { const { assets, ...rest } = d; return JSON.parse(JSON.stringify(rest)) }
  const before = strip(b.doc)
  for (const path of marks) {
    let h = b.doc
    for (const k of path.slice(0, -1)) h = h !== null && typeof h === 'object' ? h[k] : undefined
    const k = path[path.length - 1]
    if (h !== null && typeof h === 'object' && typeof h[k] === 'string') h[k] = marker
  }
  const pure = (v) => typeof v === 'string' && /^\s*(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?)\([^()]*\))\s*$/i.test(v)
  const t = b.doc.theme
  t.background = slot; t.color = slot; t.accent = slot
  if (t.palette && typeof t.palette === 'object') for (const k of Object.keys(t.palette)) t.palette[k] = slot
  const set = t.tokens && t.tokens.set && typeof t.tokens.set === 'object' ? t.tokens.set : {}
  const modes = []
  for (const m of Array.isArray(t.tokens && t.tokens.modes) ? t.tokens.modes : []) if (typeof m === 'string' && !modes.includes(m)) modes.push(m)
  for (const tok of Object.values(set)) for (const m of Object.keys((tok && typeof tok.values === 'object' && tok.values) || {})) if (!modes.includes(m)) modes.push(m)
  const probes = []
  for (const [name, tok] of Object.entries(set)) {
    if (!tok || !tok.values || typeof tok.values !== 'object') continue
    let kind = null
    for (const m of Object.keys(tok.values)) {
      const v = tok.values[m], c = modeColours[modes.indexOf(m)]
      if (!c) continue
      if (pure(v)) { tok.values[m] = c; kind = kind || 'fill' } else if (v && typeof v === 'object' && pure(v.color)) { v.color = c; kind = kind || 'shadow' }
    }
    if (kind) probes.push([name, kind])
  }
  const host = b.doc.slides[0]
  probes.forEach(([name, kind], i) => host.elements.push({ id: `${prefix}${i}`, type: 'shape', shape: 'rect', x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1, fill: '#000000',
    ...(kind === 'shadow' ? { shadow: { x: 0, y: 0, blur: 0, color: '#000000' } } : {}), themeRefs: { [kind]: `$${name}` } }))
  b.undo(); b.redo()
  const after = strip(b.doc)
  const read = {}
  probes.forEach(([name, kind], i) => {
    const e = after.slides[0].elements.find((x) => x.id === `${prefix}${i}`)
    read[name] = e ? (kind === 'shadow' ? e.shadow && e.shadow.color : e.fill) : null
  })
  after.slides[0].elements = after.slides[0].elements.filter((e) => !String(e.id).startsWith(prefix))
  return { before, after, read, modes }
}

/** Colours none of `texts` holds (by red, green and blue): sentinels the app can be given. */
function unusedColours(n, texts) {
  const used = new Set(texts.flatMap((t) => coloursIn(t).map((c) => c.rgb.join())))
  const out = []
  for (let i = 0; out.length < n && i < 100000; i++) {
    const v = (0x0a1b2c + i * 0x050b13) % 0x1000000, rgb = [v >> 16, (v >> 8) & 255, v & 255]
    if (![...used].some((u) => sameRgb(u.split(',').map(Number), rgb)) && !out.some((o) => sameRgb(rgbOf(o), rgb))) out.push(`#${v.toString(16).padStart(6, '0')}`)
  }
  return out
}

/**
 * A page of its own on the deck file, where the app derives copies of the
 * document (rederiveInPage). run(json, theme, marks) gives the copy as loaded
 * and after the derive, the marker, and which mode of each token the app
 * reads; null when the app does not take it.
 */
async function rederiver(browser, deck, bootSeconds) {
  const page = await newPage(browser, { viewport: { width: 1280, height: 800 } })
  try {
    await page.goto(pathToFileURL(resolve(deck)).href)
    await page.waitForFunction(() => window.bento && window.bento.loadDoc, null, { timeout: bootSeconds * 1000 })
  } catch (e) {
    await page.context().close()
    throw Object.assign(new Error(`the app did not open ${deck} a second time within ${bootSeconds} s, to check the deck for copies of the old theme colours`), { fix: 'Run drive.cjs again with more time (TIMEOUT=90), since a busy machine can be slow.' })
  }
  return {
    async run(j, theme, marks = [], extraTexts = []) {
      const set = tokenSet(theme), modes = new Set(isObj(theme) && isObj(theme.tokens) && Array.isArray(theme.tokens.modes) ? theme.tokens.modes : [])
      for (const tok of Object.values(set)) if (isObj(tok) && isObj(tok.values)) for (const m of Object.keys(tok.values)) modes.add(m)
      const n = 2 + modes.size
      const [marker, slot, ...modeColours] = unusedColours(Math.min(n + 8, 400), [j, ...extraTexts])
      let prefix = '__rederive'
      while (j.includes(prefix)) prefix += '_'
      // a copy the app throws on is no answer: the caller says the check could not run
      const r = await page.evaluate(rederiveInPage, { j, slot, modeColours, prefix, marker, marks }).catch(() => null)
      if (!r) return null
      // which mode each token's probe came back in: the mode the app reads
      const modeOf = {}
      for (const [name, v] of Object.entries(r.read)) {
        const c = typeof v === 'string' ? coloursIn(v)[0] : null
        const k = c ? modeColours.findIndex((m) => sameRgb(rgbOf(m), c.rgb)) : -1
        if (k >= 0 && r.modes[k] !== undefined) modeOf[name] = r.modes[k]
      }
      return { before: r.before, after: r.after, marker, modeOf }
    },
    close: () => page.context().close(),
  }
}

// a theme colour's palette slot, as themeRefs names it
const slotOf = (k) => ({ background: 'bg1', color: 'tx1', accent: 'accent1' })[k] || k.replace(/^palette\./, '')
const pathText = (path) => path.map((k, i) => (typeof k === 'number' ? `[${k}]` : i ? `.${k}` : k)).join('')

/**
 * After a load that changed a theme colour or a token's value, every place in
 * the document still holding an old one, in any notation and at any alpha.
 * Always returns { findings, items }: `items` are the places found, each with
 * the edits that could mend it, best first (verifyAdvice tries them in the
 * app); `findings` says, per place, the edit `opts.verdicts` found the app
 * keeps, or without verdicts the first one to try.
 *
 * Bound or not is the app's answer, not a rule kept here: `rederived` is the
 * same document after the app derived it with sentinel colours in every slot
 * and token and `marker` in every colour string (rederiveInPage), so a string
 * still holding the marker is one the app does not keep in step with the
 * theme. Such a string holding a changed slot's old colour, or the old value of
 * a token in the mode the deck showed, is reported, even when another slot now
 * holds that colour (a swap, an accent moved). A token is judged in the mode
 * the app reads (`modeOf`, `oldModeOf`): a value still holding an old slot
 * colour is reported unless the theme has that colour now and the token
 * changed with it. Without `rederived` (a call from code) every string counts
 * as unbound.
 */
function staleCheck(oldTheme, doc, opts = {}) {
  const o = isObj(opts) ? opts : {}
  const rederived = isObj(o.rederived) ? o.rederived : null, marker = typeof o.marker === 'string' ? o.marker : null
  const verdicts = o.verdicts instanceof Map ? o.verdicts : new Map()
  const modes = (m) => (isObj(m) ? Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v === 'string')) : {})
  const modeOf = modes(o.modeOf), oldModeOf = modes(o.oldModeOf), drawings = isObj(o.drawings) ? o.drawings : {}
  const theme = (isObj(doc) && isObj(doc.theme) && doc.theme) || {}
  const before = themeColours(isObj(oldTheme) ? oldTheme : {}), after = themeColours(theme)
  const colourOf = (v) => (typeof v === 'string' ? coloursIn(v)[0] : null)
  const changed = Object.entries(before).map(([k, v]) => ({ k, was: v, o: colourOf(v), n: colourOf(after[k]) }))
    .filter(({ o, n }) => o && n && !sameRgb(o.rgb, n.rgb))
  // a token's old value in the mode the deck showed, against its value in the mode it shows now
  const oldSet = tokenSet(oldTheme), newSet = tokenSet(theme)
  const tokenMoves = []
  for (const name of Object.keys(newSet)) {
    const was = oldSet[name], now = newSet[name], om = oldModeOf[name], nm = modeOf[name]
    if (!isObj(was) || !isObj(now) || !isObj(was.values) || !isObj(now.values) || om === undefined || nm === undefined) continue
    for (const sub of ['', 'color']) {
      const a = pureColour(leafAt(was.values[om], sub)), n = pureColour(leafAt(now.values[nm], sub))
      if (a && n && !sameRgb(a.rgb, n.rgb)) tokenMoves.push({ name, om, nm, o: a, n })
    }
  }
  const items = [], findings = []
  if (changed.length || tokenMoves.length) {
    const newRgbs = Object.values(after).map(colourOf).filter(Boolean).map((c) => c.rgb)
    // where the old colour lives in the new theme, if anywhere (an accent moved to accent2, a light and dark swap)
    const nowIn = (rgb) => Object.entries(after).filter(([, v]) => typeof v === 'string' && coloursIn(v).some((c) => sameRgb(c.rgb, rgb))).map(([k]) => slotOf(k))
    const R = rederived || {}
    // ids that more than one element of a slide or layout shares: such an element is named by its place too
    const dupNote = (list, ei) => { const id = list[ei] && list[ei].id; return list.filter((e) => isObj(e) && e.id === id).length > 1 ? ` (element ${ei} of the list; its id "${id}" is not unique there)` : '' }
    /** a string the app does not keep in step with the theme, holding old colours: one item */
    const visit = (value, again, abs, rel, key, at, pre, note, holderAbs) => {
      const spans = colourSpans(value, key)
      const olds = []
      for (const sp of spans) {
        const s = changed.find((x) => sameRgb(x.o.rgb, sp.rgb))
        const tok = s ? null : tokenMoves.find((t) => sameRgb(t.o.rgb, sp.rgb))
        if (s || tok) olds.push({ ...sp, slot: s, tok, to: colourAt(s ? after[s.k] : tok.n.text, sp.alpha) })
      }
      if (!olds.length) return
      const unbound = !rederived || (marker && holderAbs ? again === marker : value === again)
      if (!unbound) return
      const pure = !!pureColour(value)
      const first = olds[0], ref = first.slot ? slotOf(first.slot.k) : `$${first.tok.name}`
      const written = olds.reduceRight((v, x) => v.slice(0, x.start) + x.to + v.slice(x.end), value)
      const cands = []
      if (pure && holderAbs) {
        if (first.slot) {
          cands.push({ kind: 'bind', ref })
          if (first.alpha < 0.996) cands.push({ kind: 'writeBind', ref, value: first.to })
        } else cands.push({ kind: 'writeBind', ref, value: first.to })
      }
      cands.push({ kind: 'write', value: written })
      items.push({ id: JSON.stringify(abs), abs, holder: holderAbs, rel, value, olds, pure, written, cands, at, pre, note,
        display: pre + pathText(rel), moved: first.slot ? nowIn(first.slot.o.rgb) : [] })
    }
    const walk = (value, again, abs, rel, key, at, pre, note, holderAbs) => {
      if (typeof value === 'string') return visit(value, again, abs, rel, key, at, pre, note, holderAbs)
      if (Array.isArray(value)) value.forEach((x, i) => walk(x, Array.isArray(again) ? again[i] : undefined, [...abs, i], [...rel, i], key, at, pre, note, holderAbs))
      else if (isObj(value)) for (const [k, x] of Object.entries(value)) if (k !== 'themeRefs' && k !== 'id') walk(x, isObj(again) ? again[k] : undefined, [...abs, k], [...rel, k], k, at, pre, note, holderAbs)
    }
    const { background, color, accent, palette, tokens, ...rest } = theme
    walk(rest, isObj(R.theme) ? R.theme : {}, ['theme'], ['theme'], '', {}, '', '', null)
    // slides and the deck's own layouts (a slide made from one later takes its literals), by place, not by id
    for (const list of ['slides', 'layouts']) {
      ;(Array.isArray(doc && doc[list]) ? doc[list] : []).forEach((s, si) => {
        if (!isObj(s)) return
        const s2 = (Array.isArray(R[list]) && R[list][si]) || {}
        const lpre = list === 'layouts' ? `layouts[${si}].` : ''
        const sat = list === 'slides' ? { slide: s.id } : {}
        walk(s.background, s2.background, [list, si, 'background'], ['background'], 'background', sat, lpre, '', [list, si])
        const els = Array.isArray(s.elements) ? s.elements : []
        els.forEach((e, ei) => {
          if (!isObj(e)) return
          const e2 = (Array.isArray(s2.elements) && s2.elements[ei]) || {}
          const epre = list === 'layouts' ? `layouts[${si}].elements[${ei}].` : ''
          for (const [k, x] of Object.entries(e)) if (k !== 'themeRefs' && k !== 'id') walk(x, isObj(e2) ? e2[k] : undefined, [list, si, 'elements', ei, k], [k], k, { ...sat, element: e.id }, epre, dupNote(els, ei), [list, si, 'elements', ei])
        })
      })
    }
    // a token, judged in the mode the app reads: a value still holding an old slot colour, unless the
    // theme has that colour now and the token moved with it (a mode switched along with the theme)
    for (const [name, m] of Object.entries(modeOf)) {
      const tok = newSet[name]
      if (!isObj(tok) || !isObj(tok.values)) continue
      for (const sub of ['', 'color']) {
        const c = pureColour(leafAt(tok.values[m], sub))
        if (!c) continue
        const s = changed.find((x) => sameRgb(x.o.rgb, c.rgb))
        if (!s) continue
        const was = oldSet[name], om = oldModeOf[name]
        const oc = isObj(was) && isObj(was.values) && om !== undefined ? pureColour(leafAt(was.values[om], sub)) : null
        const stayed = !!oc && sameRgb(oc.rgb, c.rgb)
        if (newRgbs.some((r) => sameRgb(r, c.rgb)) && !stayed) continue
        const path = ['theme', 'tokens', 'set', name, 'values', m, ...(sub ? [sub] : [])]
        const to = colourAt(after[s.k], alphaOf(c.text))
        items.push({ id: JSON.stringify(path), abs: path, token: { name, mode: m, sub, from: c.text, to, slot: s, moved: nowIn(s.o.rgb) }, cands: [{ kind: 'token' }] })
      }
    }
    // the advice, per place: the edit the app was seen to keep, or the first to try
    const keeps = (it) => { const v = verdicts.get(it.id); return v ? v : verdicts.size ? { action: null } : { action: it.cands[0] } }
    for (const it of items) {
      const v = keeps(it)
      findings.push(it.token ? tokenFinding(it, v) : leafFinding(it, v, items))
    }
  }
  // an svg drawing that paints in the old colour: often a logo meant to keep it, so only noted
  for (const [key, markup] of Object.entries(drawings)) {
    if (!changed.length) break
    const found = colourSpans(String(markup), 'markup'), s = changed.find((x) => found.some((c) => sameRgb(c.rgb, x.o.rgb)))
    if (s) findings.push({ severity: 'info', code: 'stale-colour', path: `assets.${key}`,
      message: `The svg drawing doc.assets["${key}"] paints in ${found.find((c) => sameRgb(c.rgb, s.o.rgb)).text}, the old theme ${s.k}: recolour its markup to ${after[s.k]} unless it is a logo meant to keep its colours.` })
  }
  return { findings, items }
}

/** What a place holds of the old colours, said once: "#FF9E8A, the old theme accent (slot accent1, now #2A9D8F)". */
function heldText(it) {
  const one = (x) => x.slot
    ? `${x.text}${x.text.toLowerCase() === String(x.slot.was).toLowerCase() ? '' : ` (the colour of ${x.slot.was})`}, the old theme ${x.slot.k} (slot ${slotOf(x.slot.k)}, now ${x.slot.n.text})`
    : `${x.text}, the value token $${x.tok.name} had in mode "${x.tok.om}" (it now says ${x.tok.n.text} in mode "${x.tok.nm}")`
  return it.olds.map(one).join(', and ')
}
/** The words for one edit at a place: what to write or bind there. */
function editText(it, a) {
  const keepNote = it.moved.length ? `, or leave it if it is meant to keep the colour ${it.moved.join(' and ')} now ${it.moved.length > 1 ? 'hold' : 'holds'}` : ''
  const rel = dotted(pathText(it.rel))
  if (a.kind === 'bind') {
    return `Bind it: themeRefs {"${rel}": "${a.ref}"} makes the app write the slot's colour there now and after every theme edit${it.moved.length ? `, or bind it to ${it.moved.join(' or ')} instead, which now ${it.moved.length > 1 ? 'hold' : 'holds'} the old colour, if it is meant to keep that colour` : ''}.`
  }
  if (a.kind === 'writeBind') {
    return `Write ${a.value} there and bind it: themeRefs {"${rel}": "${a.ref}"}, both in one edit (the app keeps a binding only on a literal that already holds its colour, at this place's own opacity)${keepNote}.`
  }
  if (it.olds.length === 1) return `This path cannot carry a binding the app keeps, so write the new colour ${it.olds[0].to} there${it.pure ? '' : `, in place of ${it.olds[0].text}`}${keepNote}.`
  return `This path cannot carry a binding the app keeps, so write the new colours there: ${it.olds.map((x) => `${x.to} in place of ${x.text}`).join(' and ')}${keepNote}.`
}
function leafFinding(it, v, items) {
  let message = `${it.display} is still ${heldText(it)}${it.note}. `
  if (v.action) message += editText(it, v.action)
  else if (v.via) {
    const other = items.find((x) => x.id === v.via.id)
    message += `An edit here alone does not stay: the app sets this from ${other.display}, so mend that place instead (it clears this one too): ${editText(other, v.via.action)}`
  } else message += `drive.cjs tried binding it and writing the new colour, and the app kept neither: change it in the app's editor, or leave it if the old colour is meant to stay.`
  return { severity: 'warning', code: 'stale-colour', ...it.at, path: it.display, message }
}
function tokenFinding(it, v) {
  const { name, mode, sub, from, to, slot, moved } = it.token
  const p = it.abs.join('.')
  const swapped = moved.length ? ` (${moved.join(' and ')} ${moved.length > 1 ? 'hold' : 'holds'} that colour now, so a light and dark swap left it behind)` : ''
  let message = `Token $${name} holds ${from}${sub ? ` as its ${sub}` : ''} in mode "${mode}", the mode the deck shows: the old theme ${slot.k}, which is now ${slot.n.text} (slot ${slotOf(slot.k)})${swapped}. `
  message += v.action || !v.via
    ? `Change this mode's value (${p}) to ${to} and, in the same edit, write the token's new value into every literal bound to "$${name}", each at its own opacity: on load the app drops a token binding whose literal is not the token's value. Leave its other modes as they are.`
    : ''
  return { severity: 'warning', code: 'stale-colour', path: p, message }
}
/** The findings alone (staleCheck). */
const staleColours = (oldTheme, doc, opts) => staleCheck(oldTheme, doc, opts).findings

/** One edit applied to a copy of the document (staleCheck's candidates). */
function applyEdit(d, it, a) {
  if (it.token) {
    const { name, mode, sub, to } = it.token
    const tok = tokenSet(d.theme)[name]
    if (!isObj(tok) || !isObj(tok.values)) return false
    if (sub) { if (!isObj(tok.values[mode])) return false; tok.values[mode][sub] = to } else tok.values[mode] = to
    const value = tok.values[mode]
    // every literal bound to the token takes its new value, at its own opacity
    for (const list of ['slides', 'layouts']) for (const s of Array.isArray(d[list]) ? d[list] : []) for (const h of [s, ...(Array.isArray(s && s.elements) ? s.elements : [])]) {
      if (!isObj(h) || !isObj(h.themeRefs)) continue
      for (const [path, ref] of Object.entries(h.themeRefs)) {
        if (ref !== `$${name}`) continue
        const segs = path.split('.'), lit = readAt(h, segs)
        if (typeof value === 'string' && typeof lit === 'string') writeAt(h, segs, colourAt(value, alphaOf(lit)))
        else if (isObj(value) && isObj(lit)) writeAt(h, segs, clone(value))
      }
    }
    return true
  }
  if (a.kind === 'write') return writeAt(d, it.abs, a.value)
  const h = readAt(d, it.holder)
  if (!isObj(h)) return false
  if (a.kind === 'writeBind') writeAt(d, it.abs, a.value)
  h.themeRefs = { ...(isObj(h.themeRefs) ? h.themeRefs : {}), [dotted(pathText(it.rel))]: a.ref }
  return true
}
/** Whether a place holds what mending it means: its new colours, at its own opacity. */
function mended(it, v) {
  if (it.pure) return holdsAt(v, it.olds[0].to, it.olds[0].alpha)
  return v === it.written
}
/**
 * Try each place's edits in the app, best first, and keep the first one that
 * does what its words say, done alone: the place holds its new colours at its
 * own opacity once the app has loaded the copy, a binding is still there and
 * the app rewrites the place after a theme edit (it is not left holding the
 * marker), and nothing else in that element changed but places mended along
 * with it. Places in one element are tried in copies of their own, so an edit
 * that only works with another (`fill` bound together with the top layer of
 * `fills` it is set from) is not taken for one that works alone. A place no
 * edit of its own mends is mended by another place's edit when that edit
 * leaves it mended (the app sets `fill` from `fills`): `via`. `run(json,
 * marks)` loads a copy and derives it (rederiveInPage); `base` is the document
 * as loaded. Returns verdicts for staleCheck: id → { action } or { via }.
 */
async function verifyAdvice(doc, base, items, run) {
  const verdicts = new Map()
  const byId = new Map(items.map((it) => [it.id, it]))
  const holderKey = (it) => JSON.stringify(it.token ? ['tokens'] : it.holder || ['theme'])
  const fits = new Map() // id of a place no edit of its own mended → the first edit elsewhere that mended it
  let pending = items.filter((it) => it.cands.length)
  for (let round = 0; pending.length && round < 4; round++) {
    const now = pending.filter((it) => it.cands[round]), groups = new Map()
    for (const it of now) { const k = holderKey(it); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it) }
    const copies = []
    for (const list of groups.values()) list.forEach((it, i) => { (copies[i] = copies[i] || []).push(it) })
    for (const batch of copies) {
      const d = clone(doc)
      const tried = batch.filter((it) => applyEdit(d, it, it.cands[round]))
      const res = await run(JSON.stringify(d), colourLeaves(d))
      if (!res) continue
      const edited = new Set(tried.map(holderKey))
      for (const it of tried) {
        const a = it.cands[round]
        if (keptIn(it, a, res, base, byId)) verdicts.set(it.id, { action: a })
      }
      // places in the same elements that this copy left mended without an edit of their own
      for (const it of items) {
        if (verdicts.has(it.id) || fits.has(it.id) || tried.includes(it) || it.token || !edited.has(holderKey(it))) continue
        if (mended(it, readAt(res.before, it.abs))) {
          const by = tried.find((x) => holderKey(x) === holderKey(it))
          if (by) fits.set(it.id, { id: by.id, round })
        }
      }
    }
    pending = pending.filter((it) => !verdicts.has(it.id))
  }
  for (const [id, f] of fits) {
    const by = verdicts.get(f.id)
    if (!verdicts.has(id) && by && by.action && by.action === byId.get(f.id).cands[f.round]) verdicts.set(id, { via: { id: f.id, action: by.action } })
  }
  return verdicts
}
/** Whether edit `a` at place `it` did, in the copy the app loaded and derived (`res`), what its words say. */
function keptIn(it, a, res, base, byId) {
  const loaded = res.before, derived = res.after
  if (it.token) {
    const { name, mode, sub, to } = it.token
    const v = readAt(loaded, it.abs)
    if (!holdsAt(v, to, alphaOf(to))) return false
    // every literal bound to the token: still bound, holding the token's value, and rewritten after a theme edit
    for (const list of ['slides', 'layouts']) for (const [si, s] of (Array.isArray(loaded[list]) ? loaded[list] : []).entries()) {
      const holders = [[s, [list, si]], ...(Array.isArray(s.elements) ? s.elements.map((e, ei) => [e, [list, si, 'elements', ei]]) : [])]
      for (const [h, hp] of holders) {
        const was = readAt(base, hp)
        for (const [path, ref] of Object.entries(isObj(was) && isObj(was.themeRefs) ? was.themeRefs : {})) {
          if (ref !== `$${name}`) continue
          if (!isObj(h) || !isObj(h.themeRefs) || h.themeRefs[path] !== ref) return false
          const lit = readAt(h, path.split('.'))
          const val = readAt(loaded, ['theme', 'tokens', 'set', name, 'values', mode])
          if (typeof lit === 'string' && typeof val === 'string' && !holdsAt(lit, val, alphaOf(readAt(was, path.split('.')) || lit))) return false
          if (sub && isObj(lit) && JSON.stringify(lit) !== JSON.stringify(val)) return false
        }
      }
    }
    return true
  }
  const v = readAt(loaded, it.abs)
  if (!mended(it, v)) return false
  if (a.kind !== 'write') {
    const h = readAt(loaded, it.holder), key = dotted(pathText(it.rel))
    const kept = isObj(h) && isObj(h.themeRefs) && typeof h.themeRefs[key] === 'string' && h.themeRefs[key].replace(/\s*\/a\s*$/, '') === a.ref
    if (!kept || readAt(derived, it.abs) === res.marker) return false
  }
  // nothing else in the element moved, but places mended along with it
  if (it.holder) {
    const was = readAt(base, it.holder), is = readAt(loaded, it.holder)
    const diff = []
    const cmp = (x, y, path) => {
      if (typeof x !== 'object' || x === null || typeof y !== 'object' || y === null) { if (JSON.stringify(x) !== JSON.stringify(y)) diff.push(path); return }
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (!(path.length === 0 && (k === 'themeRefs' || (k === 'elements' && it.holder.length === 2)))) cmp(x[k], y[k], [...path, k])
    }
    cmp(was, is, [])
    for (const p of diff) {
      const abs = [...it.holder, ...p], other = byId.get(JSON.stringify(abs))
      if (JSON.stringify(abs) === it.id) continue
      if (!other || !mended(other, readAt(loaded, abs))) return false
    }
  }
  return true
}

/**
 * staleCheck with the app's answers: the deck derived again with sentinel
 * colours and a marker (bound or not), each token's mode before and after,
 * and each place's edits tried in copies (verifyAdvice). `live` is the
 * document the page holds, as JSON, assets included.
 */
async function staleReport(browser, deck, bootSeconds, oldTheme, live, drawings) {
  const doc = JSON.parse(live)
  const theme = isObj(doc.theme) ? doc.theme : {}
  const slotsMoved = (() => { const a = themeColours(oldTheme), b = themeColours(theme)
    return Object.keys(a).some((k) => { const o = typeof a[k] === 'string' ? coloursIn(a[k])[0] : null, n = typeof b[k] === 'string' ? coloursIn(b[k])[0] : null; return o && n && !sameRgb(o.rgb, n.rgb) }) })()
  const tokensMoved = JSON.stringify(tokenSet(oldTheme)) !== JSON.stringify(tokenSet(theme)) || JSON.stringify(isObj(oldTheme) && isObj(oldTheme.tokens) ? oldTheme.tokens.mode : null) !== JSON.stringify(isObj(theme.tokens) ? theme.tokens.mode : null)
  if (!slotsMoved && !tokensMoved) return []
  const app = await rederiver(browser, deck, bootSeconds)
  try {
    const oldText = JSON.stringify(oldTheme || {})
    const main = await app.run(live, theme, colourLeaves(doc), [oldText])
    if (!main) return [{ severity: 'info', code: 'stale-colour', message: 'The app did not take the deck a second time, so its copies of the old theme colours were not checked.' }]
    let oldModeOf = {}
    if (Object.keys(tokenSet(oldTheme)).length) {
      const old = await app.run(JSON.stringify({ format: 'bento/slides', theme: oldTheme, slides: [{ id: 'old-theme', background: '#FFFFFF', elements: [] }] }), oldTheme, [], [live])
      if (old) oldModeOf = old.modeOf
    }
    const opts = { rederived: main.after, marker: main.marker, modeOf: main.modeOf, oldModeOf, drawings }
    const first = staleCheck(oldTheme, main.before, opts)
    if (!first.items.length) return first.findings
    const verdicts = await verifyAdvice(doc, main.before, first.items, (j, marks) => app.run(j, theme, marks, [oldText]))
    return staleCheck(oldTheme, main.before, { ...opts, verdicts }).findings
  } finally {
    await app.close()
  }
}

// ---- pictures -----------------------------------------------------------------
async function newPage(browser, opts) {
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(() => {
    localStorage.setItem('bento-offline', 'on') // a deck with collab keys does not join its live room
    localStorage.setItem('bento-reduce-motion', 'on') // the show draws each slide in its final state
  })
  if (ctx.routeWebSocket) await ctx.routeWebSocket(/.*/, (ws) => ws.close())
  await ctx.route(/^https?:/, (r) => r.abort())
  return ctx.newPage()
}

/** Every slide of the show, as the audience sees it: open the deck at
 *  #present, reveal each slide's build steps, photograph the slide itself. */
async function photographShow(browser, file, size, bootSeconds = 30) {
  const page = await newPage(browser, { viewport: { width: size.width, height: size.height }, reducedMotion: 'reduce' })
  await page.goto(pathToFileURL(resolve(file)).href + '#present')
  // the second page open: TIMEOUT holds here as it does for the first
  await page.waitForSelector('.bento-present-overlay .reveal .slides > section.present', { timeout: bootSeconds * 1000 }).catch(() => {
    throw Object.assign(new Error(`the show did not open ${file} within ${bootSeconds} s for the pictures (the deck was checked and saved before this)`), { fix: 'Run drive.cjs again with more time (TIMEOUT=90), since a busy machine can be slow; if it repeats, open the deck in a browser and press the play button to see whether the show starts.' })
  })
  await page.addStyleTag({ content: '.reveal .slide-number, .reveal .progress, .reveal .controls, .bento-present-toast { display: none !important; }' })
  await page.evaluate(() => document.fonts.ready)
  // each slide of the show (no hidden or state slide), by its index in the
  // deck, with the number of steps → walks through on it (steps.ts stepsOf)
  const plan = await page.evaluate(() => window.bento.doc.slides.map((s, i) => ({ i, show: !s.stateOf && !s.hidden, steps: new Set(s.elements
    .map((e) => (e.fx && typeof e.fx.step === 'number' && Number.isFinite(e.fx.step) && e.fx.step > 0 ? Math.floor(e.fx.step) : 0)).filter((n) => n > 0)).size }))
    .filter((s) => s.show))
  const SLIDE = '.bento-present-overlay .reveal .slides > section.present'
  const at = () => page.evaluate((sel) => { const p = document.querySelector(sel); return p ? [...p.parentElement.children].indexOf(p) : -1 }, SLIDE)
  const urls = []
  const ids = await page.evaluate(() => window.bento.doc.slides.map((s) => s.id))
  for (const { i, steps } of plan) {
    // the show can open on a slide it does not walk (a hidden first slide): press on until slide i is up
    for (let n = 0; (await at()) !== i && n < 200; n++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(60) }
    if ((await at()) !== i) { urls.push({ url: `failed: the show did not reach slide ${i + 1}`, slide: ids[i], n: i + 1 }); continue }
    for (let k = 0; k < steps; k++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(80) }
    await page.waitForTimeout(400)
    const box = (await at()) === i ? await page.locator(SLIDE).first().boundingBox() : null
    urls.push(box ? 'data:image/png;base64,' + (await page.screenshot({ clip: box })).toString('base64') : `failed: slide ${i + 1} left the screen while its steps were revealed`)
    urls[urls.length - 1] = { url: urls[urls.length - 1], slide: ids[i], n: i + 1 }
  }
  await page.context().close()
  return urls
}

async function contactSheet(page, urls) {
  return page.evaluate(async (list) => {
    const imgs = await Promise.all(list.filter((u) => u.startsWith('data:')).map((u) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = u })))
    const ims = imgs.filter(Boolean)
    if (!ims.length) return null
    const tw = 400, th = Math.round(tw * ims[0].height / ims[0].width), gap = 8, cols = Math.min(4, ims.length), rows = Math.ceil(ims.length / cols)
    const c = document.createElement('canvas')
    c.width = cols * tw + (cols + 1) * gap; c.height = rows * th + (rows + 1) * gap
    const g = c.getContext('2d')
    g.fillStyle = '#888888'; g.fillRect(0, 0, c.width, c.height)
    ims.forEach((im, i) => g.drawImage(im, gap + (i % cols) * (tw + gap), gap + Math.floor(i / cols) * (th + gap), tw, th))
    return c.toDataURL('image/png')
  }, urls)
}

function loadBrowserPackage() {
  for (const from of [join(process.cwd(), 'noop.js'), __filename]) {
    try { return createRequire(from)('playwright') } catch { /* next */ }
  }
  throw Object.assign(new Error('the playwright package is not installed here'), { fix: 'Run `npm i playwright && npx playwright install chromium` in the folder you run drive.cjs from (or set NODE_PATH to where it is installed).' })
}

const usage = (error, fix) => Object.assign(new Error(error), { fix, exit: 2 })

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) {
    console.log(readFileSync(__filename, 'utf8').split('// SPDX')[0].trim())
    process.exit(0)
  }
  const deck = args.find((a) => /\.html?$/i.test(a))
  const json = args.find((a) => /\.json$/i.test(a))
  const shots = args.find((a) => a !== deck && a !== json && !a.startsWith('--'))
  const margin = process.env.MARGIN === undefined ? undefined : Number(process.env.MARGIN)
  const all = args.includes('--all')
  const bootSeconds = process.env.TIMEOUT === undefined ? 30 : Number(process.env.TIMEOUT)
  // a browser wait is a 32-bit count of milliseconds: past 2,147,483 s Node warns and waits 1 ms instead,
  // and a wait of a fraction of a millisecond comes out negative inside the browser package, which Node also warns of
  if (!(bootSeconds >= 1 && bootSeconds <= 2147483)) throw usage(`TIMEOUT must be a number of seconds from 1 to 2147483, not "${process.env.TIMEOUT}"`, 'Set TIMEOUT to how long the app may take to open the deck (TIMEOUT=90), or leave it unset for 30.')
  if (!deck) throw usage('no .bento.html given', 'Run: node drive.cjs deck.bento.html [doc.json] [shots-dir] (node drive.cjs --help)')
  if (margin !== undefined && !(margin >= 0)) throw usage(`MARGIN must be a number of 0 or more, not "${process.env.MARGIN}"`, 'Set MARGIN to the side margin in 1280-wide units (MARGIN=64), 0 to turn the check off, or leave it unset.')
  if (!existsSync(deck)) throw Object.assign(new Error(`${deck} does not exist`), { fix: 'Pass the path of the deck\'s .bento.html, or copy the app the skill bundles (assets/Bento_Slides.bento.html) to it first.' })
  if (json && !existsSync(json)) throw Object.assign(new Error(`${json} does not exist`), { fix: 'Write the document to that file first, or leave it out to check the deck as it is.' })
  for (const f of [deck, json]) if (f && statSync(f).isDirectory()) throw Object.assign(new Error(`${f} is a directory, not a file`), { fix: 'Pass the deck\'s .bento.html (and doc.json), each a file.' })
  if (shots && existsSync(shots) && !statSync(shots).isDirectory()) throw Object.assign(new Error(`${shots} is a file, so the pictures cannot go in it`), { fix: 'Pass a folder name for the pictures (it is made if missing), or leave it out.' })
  // what the app would refuse to open in its editor, said before a browser starts
  const block = /<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(deck, 'utf8'))
  if (!block) throw Object.assign(new Error(`${deck} has no #bento-doc block: it is not a bento file`), { fix: 'Pass the deck\'s .bento.html, or copy the app the skill bundles (assets/Bento_Slides.bento.html).' })
  let held = null
  try { held = block[1].trim() ? JSON.parse(block[1]) : null } catch (e) {
    throw Object.assign(new Error(`the deck's #bento-doc block is not JSON (${e.message}): the app would open its starter deck in its place`), { fix: 'Do not write into this file: ask the user for an intact copy of the deck, or for its JSON (Copy document JSON).' })
  }
  if (!held || typeof held !== 'object' || Array.isArray(held)) held = null // null, a number, a list: the app opens its starter deck
  const badLayout = held && Array.isArray(held.layouts) ? held.layouts.findIndex((l) => !l || typeof l !== 'object' || !Array.isArray(l.elements)) : -1
  if (badLayout >= 0) throw Object.assign(new Error(`the deck's layouts[${badLayout}] has no "elements" array: the app does not open a deck like this`), { fix: 'Give that layouts entry "elements": [] (write the deck\'s full JSON back with splice.mjs), then run drive.cjs again.' })
  if (held && held.compact) throw Object.assign(new Error('the deck\'s block holds a compact document, which the file never should: the app reads it as the full form'), { fix: 'Copy the block\'s JSON to doc.json, copy the empty app (assets/Bento_Slides.bento.html) and run node drive.cjs app-copy.bento.html doc.json, so the deck is saved in full form.' })
  if (held && held.format !== undefined && typeof held.format !== 'string') throw Object.assign(new Error(`the deck's "format" is ${JSON.stringify(held.format)}, not a string: the app does not read it as a bento/slides document`), { fix: 'Ask the user for the deck as the app saved it ("format": "bento/slides").' })
  if (held && held.format === 'bento/enc') throw Object.assign(new Error('the deck is password-protected'), { fix: 'Ask the user to open it and remove the password, or to give you its JSON (Copy document JSON).' })
  if (held && held.format && held.format !== 'bento/slides') throw Object.assign(new Error(`the deck is a ${held.format} document, not bento/slides`), { fix: 'This script and skill are for bento/slides decks only.' })
  if (held && held.readonly) throw Object.assign(new Error('the deck is a read-only player file: it opens in the show, not the editor'), { fix: 'Edit its full JSON with splice.mjs, leaving "readonly" as it is.' })
  let doc = null
  if (json) {
    try { doc = JSON.parse(readFileSync(json, 'utf8')) } catch (e) {
      throw Object.assign(new Error(`${json} is not JSON: ${e.message}`), { fix: 'Write one JSON document to the file: no code fences, comments or trailing commas.' })
    }
  }
  const { chromium } = loadBrowserPackage()
  const browser = await chromium.launch().catch((e) => {
    throw Object.assign(new Error(`Chromium did not start: ${String(e.message).split('\n')[0]}`), { fix: 'Run `npx playwright install chromium` in the folder you run drive.cjs from.' })
  })
  try {
    const page = await newPage(browser, { viewport: { width: 1600, height: 1000 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e.message).split('\n')[0]))
    await page.goto(pathToFileURL(resolve(deck)).href)
    await page.waitForFunction(() => window.bento && window.bento.loadDoc, null, { timeout: bootSeconds * 1000 }).catch(() => {
      throw Object.assign(new Error(`the app did not finish opening ${deck} within ${bootSeconds} s${errors.length ? ` (it reported: ${errors.slice(0, 2).join('; ')})` : ''}`), { fix: 'Open the deck in a browser to see whether it opens at all. Known causes: a doc.layouts entry without "elements", a value the format does not allow in theme or slides; fix the JSON with splice.mjs. If it opens there, run drive.cjs again with more time (TIMEOUT=90), since a busy machine can be slow.' })
    })
    const out = {}
    /** validate() and this script's own checks on the deck the page holds now. */
    const check = async (loaded) => {
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(300) // boxes measured before the fonts settled are fitted again
      const v = await page.evaluate((m) => window.bento.validate(undefined, m === null ? undefined : { margin: m }), margin ?? null)
      const builtDoc = await page.evaluate(() => { const d = window.bento.read(); delete d.assets; return d })
      const built = builtDoc.slides
      const heads = await page.evaluate(() => Object.fromEntries(Object.entries(window.bento.doc.assets || {}).map(([k, v]) => [k, String(v).slice(0, 200)])))
      // the svg drawings the slides and the deck's layouts draw, for the stale-colour note
      const drawings = loaded && held ? await page.evaluate(() => { const d = window.bento.doc, used = new Set([...d.slides, ...(d.layouts || [])].flatMap((s) => s.elements.filter((e) => e.type === 'svg' && e.asset).map((e) => e.asset)))
        return Object.fromEntries([...used].filter((k) => typeof (d.assets || {})[k] === 'string').map((k) => [k, d.assets[k].slice(0, 200000)])) }) : {}
      const stale = loaded && held ? await staleReport(browser, deck, bootSeconds, held.theme, await page.evaluate(() => JSON.stringify(window.bento.doc)), drawings) : []
      return [...(loaded ? roleLosses(doc, built) : []), ...assetFindings(built, heads), ...frameSpills(built), ...stale, ...v.findings.filter((f) => f.code !== 'collab-secrets-present')]
        .map((f) => ({ severity: f.severity, code: f.code, slide: f.slide, element: f.element, path: f.path, message: f.message, fix: fixFor(f.code) }))
    }
    const keyOf = (f) => [f.code, f.slide, f.element, f.path].join('|')
    // the deck's own findings before the load, so the report can say which are new
    const before = json && held && !all ? await check(false) : null
    if (json) {
      // as splice.mjs does: a document with no "assets" key keeps the deck's own
      // pictures, fonts and files (read from the file's block, not the page, so
      // an empty app does not hand on its starter deck's)
      if (doc && typeof doc === 'object' && !('assets' in doc) && held && held.assets && typeof held.assets === 'object') {
        doc.assets = held.assets
        out.assetsKept = Object.keys(held.assets).length
      }
      out.load = await page.evaluate((j) => {
        const r = window.bento.loadDoc(j)
        return r && { dropped: r.dropped, expanded: r.expanded, fitted: r.fitted, laidOut: r.laidOut }
      }, JSON.stringify(doc)).catch((e) => {
        const bad = textShapes(doc)
        throw Object.assign(new Error(bad.length
          ? `the app could not load ${json}: ${bad.slice(0, 3).join('; ')}${bad.length > 3 ? ` (and ${bad.length - 3} more)` : ''}; it stopped with "${firstLine(e.message)}", and the deck is unchanged`
          : `the app could not load ${json}: it stopped with "${firstLine(e.message)}", and the deck is unchanged`),
        { fix: bad.length ? 'Write "html" (and "md") as a string, "" for an empty box, then run drive.cjs again.'
          : 'Some value in doc.json has a type its key does not take (a number, null or an object where a string belongs): check it against window.bento.schema(), fix it and run drive.cjs again.' })
      })
      if (!out.load) throw Object.assign(new Error(`${json} is not a bento/slides document: nothing was loaded, the deck is unchanged`), { fix: 'Write an object with "format": "bento/slides" and a non-empty "slides" array (the compact form adds "compact": true).' })
      out.load.dropped = out.load.dropped.map((d) => ({ ...d, fix: dropFix(d.reason) }))
    }
    const after = await check(!!json)
    if (before) {
      // only what the load added is listed; what the deck already had is counted
      const had = new Set(before.map(keyOf)), now = new Set(after.map(keyOf))
      out.findings = after.filter((f) => !had.has(keyOf(f)))
      const kept = after.filter((f) => had.has(keyOf(f)))
      out.before = { stillThere: kept.length, gone: before.filter((f) => !now.has(keyOf(f))).length,
        byCode: kept.reduce((m, f) => ({ ...m, [f.code]: (m[f.code] || 0) + 1 }), {}) }
    } else out.findings = after
    out.counts = { error: 0, warning: 0, info: 0 }
    for (const f of out.findings) out.counts[f.severity] = (out.counts[f.severity] || 0) + 1
    if (json) writeFileSync(deck, await page.evaluate(() => window.bento.serialize()))
    if (shots) {
      mkdirSync(shots, { recursive: true })
      // a shell with window.bento.renderAll draws the slides itself; older ones
      // are photographed in the show, from the deck as just saved
      let shotsOf = await page.evaluate(async () => {
        if (typeof window.bento.renderAll !== 'function') return null
        const shown = window.bento.doc.slides.map((s, i) => ({ slide: s.id, n: i + 1, show: !s.stateOf && !s.hidden })).filter((s) => s.show)
        return (await Promise.all(await window.bento.renderAll())).map((r, k) => ({ url: r && r.ok ? r.dataUrl : `failed: ${r ? r.err : 'no result'}`, slide: shown[k] && shown[k].slide, n: shown[k] && shown[k].n }))
      })
      out.shots = shotsOf ? 'renderAll' : 'show'
      if (!shotsOf) shotsOf = await photographShow(browser, deck, await page.evaluate(() => window.bento.doc.size), bootSeconds)
      const failed = shotsOf.map((p, k) => (p.url.startsWith('failed') ? `picture ${k + 1} (slide ${p.n}, ${p.slide}): ${p.url}` : null)).filter(Boolean)
      if (failed.length) out.renderFailed = failed
      out.pictures = []
      shotsOf.forEach((p, k) => {
        if (p.url.startsWith('failed')) return
        const file = join(shots, `slide-${String(k + 1).padStart(2, '0')}.png`)
        writeFileSync(file, Buffer.from(p.url.split(',')[1], 'base64'))
        out.pictures.push({ file, slide: p.slide, n: p.n })
      })
      const urls = shotsOf.map((p) => p.url)
      const sheet = await contactSheet(page, urls)
      if (sheet) { writeFileSync(join(shots, 'sheet.png'), Buffer.from(sheet.split(',')[1], 'base64')); out.sheet = join(shots, 'sheet.png') }
    }
    console.log(JSON.stringify(out, null, 1))
  } finally {
    await browser.close()
  }
}

if (require.main === module) {
  // one line of JSON whatever stopped it: never a stack, never the page's call log
  main().catch((e) => {
    const known = !!e.fix
    console.error(JSON.stringify({ error: known ? String(e.message) : `drive.cjs stopped: ${firstLine(e && e.message)}`,
      fix: e.fix || 'This error has no advice of its own. Check the arguments (node drive.cjs --help), open the deck in a browser to see whether it opens, check doc.json against window.bento.schema(), and run drive.cjs again.' }))
    process.exit(e.exit || 1)
  })
}
module.exports = { FIXES, fixFor, dropFix, roleLosses, assetFindings, staleColours, staleCheck, verifyAdvice, colourLeaves, colourSpans, staleReport, frameSpills, rgbOf, alphaOf, coloursIn, textShapes, firstLine }
