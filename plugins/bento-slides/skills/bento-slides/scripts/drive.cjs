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
// does (at most 2147483). After a load that changed a theme colour, a second
// page has the app derive a copy with sentinel colours, so stale-colour lists
// the places the theme does not reach. On failure it prints {"error", "fix"} to stderr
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
  const t = token.toLowerCase()
  if (t[0] === '#') { const h = t.slice(1); return h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 }
  const parts = t.slice(t.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 4) return 1
  const a = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3])
  return Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 1
}
/** `colour` written at the alpha `like` has: itself when that is 1, else rgba() ("#E8B04B" like "rgba(255,158,138,0.35)" is "rgba(232,176,75,0.35)"). */
function atAlphaOf(colour, like) {
  const a = alphaOf(like), rgb = typeof colour === 'string' ? rgbOf(colour) : null
  if (a >= 1 || !rgb) return colour
  return `rgba(${rgb.join(',')},${+a.toFixed(3)})`
}
const sameRgb = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 1)
/** A string that is one colour and nothing else ("#ff9e8a", "rgba(0, 0, 0, .3)"). */
const pureColour = (s) => { if (typeof s !== 'string') return null; const c = coloursIn(s); return c.length === 1 && s.trim().toLowerCase() === c[0].text.toLowerCase() ? c[0] : null }
const dotted = (path) => path.replace(/\[(\d+)\]/g, '.$1')
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const tokenSet = (theme) => (isObj(theme) && isObj(theme.tokens) && isObj(theme.tokens.set) ? theme.tokens.set : {})
const leafAt = (v, sub) => (sub ? (isObj(v) ? v[sub] : undefined) : v)

/**
 * In the page: load the document twice, give the theme sentinel colours (every
 * palette slot `slot`, every token mode its own colour from `modeColours`) and
 * let the app derive it again, by its own undo and redo. A 'doc' event derives
 * with the memory the editor keeps, so the palette pass and the token pass both
 * run as they do after a theme edit in the app; loadDoc alone derives with a
 * fresh memory, where tokens count as unmoved. Nothing of this reaches the
 * deck: it runs in a page of its own, on a copy, and the page is closed after.
 * One shape per token, bound to it, says which mode's value the app reads.
 * Returns the copy before and after, without assets, and each probe's colour.
 */
function rederiveInPage({ j, slot, modeColours, prefix }) {
  const b = window.bento
  if (!b.loadDoc(j) || !b.loadDoc(j)) return null
  const strip = (d) => { const { assets, ...rest } = d; return JSON.parse(JSON.stringify(rest)) }
  const before = strip(b.doc)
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
 * document (rederiveInPage). run(json) gives the copy before and after, and
 * which mode of each token the app reads; null when the app does not take it.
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
    async run(j, theme, extraTexts = []) {
      const set = tokenSet(theme), modes = new Set(isObj(theme) && isObj(theme.tokens) && Array.isArray(theme.tokens.modes) ? theme.tokens.modes : [])
      for (const tok of Object.values(set)) if (isObj(tok) && isObj(tok.values)) for (const m of Object.keys(tok.values)) modes.add(m)
      const n = 1 + modes.size
      const [slot, ...modeColours] = unusedColours(Math.min(n + 8, 400), [j, ...extraTexts])
      let prefix = '__rederive'
      while (j.includes(prefix)) prefix += '_'
      // a copy the app throws on is no answer: the caller says the check could not run
      const r = await page.evaluate(rederiveInPage, { j, slot, modeColours, prefix }).catch(() => null)
      if (!r) return null
      // which mode each token's probe came back in: the mode the app reads
      const modeOf = {}
      for (const [name, v] of Object.entries(r.read)) {
        const c = typeof v === 'string' ? coloursIn(v)[0] : null
        const k = c ? modeColours.findIndex((m) => sameRgb(rgbOf(m), c.rgb)) : -1
        if (k >= 0 && r.modes[k] !== undefined) modeOf[name] = r.modes[k]
      }
      return { before: r.before, after: r.after, modeOf }
    },
    close: () => page.context().close(),
  }
}

/**
 * After a load that changed a theme colour or a token's value, every place in
 * the document still holding an old one, in any notation and at any alpha.
 *
 * Bound or not is the app's answer, not a rule kept here: `rederived` is the
 * same document after the app derived it with sentinel colours in every slot
 * and token (rederiveInPage), so a string it left as it was is one the app does
 * not re-derive from the theme. Such a string holding a changed slot's old
 * colour, or the old value of a token in the mode the deck shows, is reported,
 * even when another slot now holds that colour (a swap, an accent moved). A
 * token is judged in the mode the app reads (`modeOf`, `oldModeOf`), and a
 * token value equal to a colour the theme now has is left alone.
 *
 * `bindable` holds the keys (bindKey) of the paths where a themeRefs entry
 * took, tried by the app in a second copy; each finding's message says, per
 * path, bind it, write the new colour, or change this mode's value. Without
 * `rederived` (a call from code) every string counts as unbound.
 */
function staleColours(oldTheme, doc, opts = {}) {
  const o = isObj(opts) ? opts : {}
  const rederived = isObj(o.rederived) ? o.rederived : null, bindable = o.bindable instanceof Set ? o.bindable : null
  const modes = (m) => (isObj(m) ? Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v === 'string')) : {})
  const modeOf = modes(o.modeOf), oldModeOf = modes(o.oldModeOf), drawings = isObj(o.drawings) ? o.drawings : {}
  const theme = (isObj(doc) && isObj(doc.theme) && doc.theme) || {}
  const before = themeColours(isObj(oldTheme) ? oldTheme : {}), after = themeColours(theme)
  const colourOf = (v) => (typeof v === 'string' ? coloursIn(v)[0] : null)
  // a theme colour's palette slot, as themeRefs names it
  const slotOf = (k) => ({ background: 'bg1', color: 'tx1', accent: 'accent1' })[k] || k.replace(/^palette\./, '')
  const changed = Object.entries(before).map(([k, v]) => ({ k, was: v, o: colourOf(v), n: colourOf(after[k]) }))
    .filter(({ o, n }) => o && n && !sameRgb(o.rgb, n.rgb))
  // a token's old value in the mode the deck showed, against its value in the mode it shows now
  const oldSet = tokenSet(oldTheme), newSet = tokenSet(theme)
  const tokenMoves = []
  for (const name of Object.keys(newSet)) {
    const was = oldSet[name], now = newSet[name], om = oldModeOf[name], nm = modeOf[name]
    if (!isObj(was) || !isObj(now) || !isObj(was.values) || !isObj(now.values) || om === undefined || nm === undefined) continue
    for (const sub of ['', 'color']) {
      const o = pureColour(leafAt(was.values[om], sub)), n = pureColour(leafAt(now.values[nm], sub))
      if (o && n && !sameRgb(o.rgb, n.rgb)) tokenMoves.push({ name, om, nm, o, n })
    }
  }
  if (!changed.length && !tokenMoves.length) return []
  const newRgbs = Object.values(after).map(colourOf).filter(Boolean).map((c) => c.rgb)
  // where the old colour lives in the new theme, if anywhere (an accent moved to accent2, a light and dark swap)
  const nowIn = (rgb) => Object.entries(after).filter(([, v]) => typeof v === 'string' && coloursIn(v).some((c) => sameRgb(c.rgb, rgb))).map(([k]) => slotOf(k))
  const out = []
  const trials = []
  /** what an unbound string holds of the old colours: the changed slots first, then the tokens that moved */
  const report = (value, path, at, key, pre) => {
    const found = coloursIn(value)
    const slots = changed.filter((s) => found.some((c) => sameRgb(c.rgb, s.o.rgb)))
    const tok = slots.length ? null : tokenMoves.find((t) => found.some((c) => sameRgb(c.rgb, t.o.rgb)))
    if (!slots.length && !tok) return
    const as = found.find((c) => sameRgb(c.rgb, (slots[0] || tok).o.rgb)).text
    const pure = !!pureColour(value)
    const target = slots.length ? slotOf(slots[0].k) : `$${tok.name}`
    const bk = key && pure ? bindKey(key, dotted(path), target) : null
    if (bk) trials.push({ holder: key, path: dotted(path), target, token: tok ? tok.name : null })
    const canBind = !!bk && !!bindable && bindable.has(bk)
    let message
    if (slots.length) {
      const s = slots[0], moved = nowIn(s.o.rgb)
      const named = slots.map((x) => `${x.k} (slot ${slotOf(x.k)}, now ${after[x.k]})`).join(' and ')
      message = `${pre}${path} is still ${as}${as.toLowerCase() === String(s.was).toLowerCase() ? '' : ` (the colour of ${s.was})`}, the old theme ${named}. `
      message += canBind
        ? `Bind it: themeRefs {"${dotted(path)}": "${slotOf(s.k)}"} makes the app write the slot's colour there now and after every theme edit${moved.length ? `, or bind it to ${moved.join(' or ')} instead, which now ${moved.length > 1 ? 'hold' : 'holds'} the old colour, if it is meant to keep that colour` : ''}.`
        : `This path cannot carry a themeRefs binding (the app does not re-derive it from the theme), so write the new colour ${atAlphaOf(after[s.k], as)} there${moved.length ? `, or leave it if it is meant to keep the colour ${moved.join(' and ')} now ${moved.length > 1 ? 'hold' : 'holds'}` : ''}.`
    } else {
      message = `${pre}${path} is still ${as}, the value token $${tok.name} had in mode "${tok.om}"; it now says ${tok.n.text} in mode "${tok.nm}". `
      message += canBind ? `Write ${tok.n.text} there and bind it: themeRefs {"${dotted(path)}": "$${tok.name}"}, both in one edit, since on load the app drops a token binding whose literal is not the token's value.`
        : `This path cannot carry a binding to the token, so write the new colour ${atAlphaOf(tok.n.text, as)} there, unless the old one is meant to stay.`
    }
    out.push({ severity: 'warning', code: 'stale-colour', ...at, path: pre + path, message })
  }
  /** each string under `value` the app left as it was in the sentinel copy (`again`) */
  const look = (value, again, path, at, key, pre = '') => {
    if (typeof value === 'string') { if (!rederived || value === again) report(value, path, at, key, pre); return }
    if (Array.isArray(value)) value.forEach((x, i) => look(x, Array.isArray(again) ? again[i] : undefined, `${path}[${i}]`, at, key, pre))
    else if (isObj(value)) for (const [k, x] of Object.entries(value)) if (k !== 'themeRefs') look(x, isObj(again) ? again[k] : undefined, path ? `${path}.${k}` : k, at, key, pre)
  }
  const R = isObj(rederived) ? rederived : {}
  const { background, color, accent, palette, tokens, ...rest } = theme
  const restAgain = isObj(R.theme) ? R.theme : {}
  look(rest, restAgain, 'theme', {}, null)
  const byId = (list, id, i) => (Array.isArray(list) ? list.find((x) => isObj(x) && x.id === id) || list[i] : undefined)
  ;(Array.isArray(doc && doc.slides) ? doc.slides : []).forEach((s, si) => {
    if (!isObj(s)) return
    const s2 = byId(R.slides, s.id, si) || {}
    look(s.background, s2.background, 'background', { slide: s.id }, ['slide', s.id])
    ;(Array.isArray(s.elements) ? s.elements : []).forEach((e, ei) => {
      if (!isObj(e)) return
      const { id, ...keys } = e, e2 = byId(s2.elements, id, ei) || {}
      look(keys, e2, '', { slide: s.id, element: id }, ['element', s.id, id])
    })
  })
  // the deck's own layouts: a slide made from one later takes its literals
  ;(Array.isArray(doc && doc.layouts) ? doc.layouts : []).forEach((l, li) => {
    if (!isObj(l)) return
    const l2 = (Array.isArray(R.layouts) && R.layouts[li]) || {}
    look(l.background, l2.background, 'background', {}, ['layout', li], `layouts[${li}].`)
    ;(Array.isArray(l.elements) ? l.elements : []).forEach((e, ei) => {
      if (!isObj(e)) return
      const { id, ...keys } = e, e2 = byId(l2.elements, id, ei) || {}
      look(keys, e2, '', { element: id }, ['layoutElement', li, id], `layouts[${li}].elements[${ei}].`)
    })
  })
  // a token, judged in the mode the app reads: a value still holding an old slot colour, unless the theme has that colour now
  for (const [name, m] of Object.entries(modeOf)) {
    const tok = newSet[name]
    if (!isObj(tok) || !isObj(tok.values)) continue
    for (const sub of ['', 'color']) {
      const c = pureColour(leafAt(tok.values[m], sub))
      if (!c || newRgbs.some((r) => sameRgb(r, c.rgb))) continue
      const s = changed.find((x) => sameRgb(x.o.rgb, c.rgb))
      if (s) out.push({ severity: 'warning', code: 'stale-colour', path: `theme.tokens.set.${name}.values.${m}${sub ? `.${sub}` : ''}`,
        message: `Token $${name} holds ${c.text}${sub ? ` as its ${sub}` : ''} in mode "${m}", the mode the deck shows: the old theme ${s.k}, which is now ${after[s.k]} (slot ${slotOf(s.k)}). Change this mode's value (theme.tokens.set.${name}.values.${m}${sub ? `.${sub}` : ''}) and, in the same edit, write the new value into every literal bound to "$${name}": on load the app drops a token binding whose literal is not the token's value. Leave its other modes as they are.` })
    }
  }
  // an svg drawing that paints in the old colour: often a logo meant to keep it, so only noted
  for (const [key, markup] of Object.entries(isObj(drawings) ? drawings : {})) {
    const found = coloursIn(markup), s = changed.find((x) => found.some((c) => sameRgb(c.rgb, x.o.rgb)))
    if (s) out.push({ severity: 'info', code: 'stale-colour', path: `assets.${key}`,
      message: `The svg drawing doc.assets["${key}"] paints in ${found.find((c) => sameRgb(c.rgb, s.o.rgb)).text}, the old theme ${s.k}: recolour its markup to ${after[s.k]} unless it is a logo meant to keep its colours.` })
  }
  Object.defineProperty(out, 'trials', { value: trials })
  return out
}
/** The key of one themeRefs entry tried on one holder (see staleColours). */
const bindKey = (holder, path, target) => JSON.stringify([...holder, path, target])

/**
 * staleColours with the app's answers: the deck derived again with sentinel
 * colours (bound or not), each token's mode before and after, and a second
 * copy with a themeRefs entry on every stale string that is one colour, to see
 * where the app takes one (bind it, or write the new colour). `live` is the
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
    const main = await app.run(live, theme, [JSON.stringify(oldTheme || {})])
    if (!main) return [{ severity: 'info', code: 'stale-colour', message: 'The app did not take the deck a second time, so its copies of the old theme colours were not checked.' }]
    let oldModeOf = {}
    if (Object.keys(tokenSet(oldTheme)).length) {
      const old = await app.run(JSON.stringify({ format: 'bento/slides', theme: oldTheme, slides: [{ id: 'old-theme', background: '#FFFFFF', elements: [] }] }), oldTheme, [live])
      if (old) oldModeOf = old.modeOf
    }
    const opts = { rederived: main.after, modeOf: main.modeOf, oldModeOf, drawings }
    const first = staleColours(oldTheme, main.before, opts)
    if (!first.trials.length) return first
    // the same copy with a themeRefs entry on each stale string: the app keeps and re-derives it, or not
    const trial = JSON.parse(live)
    const holderOf = (d, [kind, a, b]) => {
      if (kind === 'slide' || kind === 'element') {
        const s = (d.slides || []).find((x) => isObj(x) && x.id === a)
        return kind === 'slide' ? s : s && (s.elements || []).find((x) => isObj(x) && x.id === b)
      }
      const l = (d.layouts || [])[a]
      return kind === 'layout' ? l : l && (l.elements || []).find((x) => isObj(x) && x.id === b)
    }
    const writeLeaf = (h, path, v) => { const segs = path.split('.'); let cur = h; for (const s of segs.slice(0, -1)) { if (!cur || typeof cur !== 'object') return; cur = cur[s] } if (cur && typeof cur === 'object' && typeof cur[segs[segs.length - 1]] === 'string') cur[segs[segs.length - 1]] = v }
    const readLeaf = (h, path) => path.split('.').reduce((cur, s) => (cur && typeof cur === 'object' ? cur[s] : undefined), h)
    for (const t of first.trials) {
      const h = holderOf(trial, t.holder)
      if (!isObj(h)) continue
      h.themeRefs = { ...(isObj(h.themeRefs) ? h.themeRefs : {}), [t.path]: t.target }
      // a token ref is kept on load only where the literal already holds the token's value
      if (t.token && main.modeOf[t.token] !== undefined) {
        const v = tokenSet(theme)[t.token].values[main.modeOf[t.token]]
        if (typeof v === 'string') writeLeaf(h, t.path, v)
      }
    }
    const tried = await app.run(JSON.stringify(trial), theme, [JSON.stringify(oldTheme || {})])
    const bindable = new Set()
    if (tried) for (const t of first.trials) {
      const a = holderOf(tried.before, t.holder), b = holderOf(tried.after, t.holder)
      const x = readLeaf(a, t.path), y = readLeaf(b, t.path)
      if (typeof x === 'string' && typeof y === 'string' && x !== y) bindable.add(bindKey(t.holder, t.path, t.target))
    }
    return staleColours(oldTheme, main.before, { ...opts, bindable })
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
  // a browser wait is a 32-bit count of milliseconds: past 2,147,483 s Node warns and waits 1 ms instead
  if (!(bootSeconds > 0 && bootSeconds <= 2147483)) throw usage(`TIMEOUT must be a number of seconds above 0 and at most 2147483, not "${process.env.TIMEOUT}"`, 'Set TIMEOUT to how long the app may take to open the deck (TIMEOUT=90), or leave it unset for 30.')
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
module.exports = { FIXES, fixFor, dropFix, roleLosses, assetFindings, staleColours, staleReport, bindKey, frameSpills, rgbOf, coloursIn, textShapes, firstLine }
