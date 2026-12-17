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
// TIMEOUT=90 gives the app 90 s instead of 30 to open the deck, for the check
// and again for the pictures. On failure it prints {"error", "fix"} to stderr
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
  'stale-colour': 'Write the new colour there too (or bind the element to the slot with themeRefs), unless the old one is meant to stay.',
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
const sameRgb = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 1)
/**
 * After a load that changed a theme colour, every place in the new document
 * still holding the old colour, in any notation and at any alpha:
 * chartPalette, theme.table, chart option colours and gradients, unbound
 * literals, colour tokens, the deck's layouts. A key bound by themeRefs was
 * recoloured by the app, so it is skipped; an unbound copy is reported even
 * when another slot now holds the old colour (a swap, an accent moved).
 */
function staleColours(oldTheme, doc, drawings = {}) {
  const before = themeColours(oldTheme), after = themeColours(doc && doc.theme)
  const changed = Object.entries(before).map(([k, v]) => [k, v, typeof v === 'string' ? coloursIn(v)[0] : null, typeof after[k] === 'string' ? coloursIn(after[k])[0] : null])
    .filter(([, , o, n]) => o && n && !sameRgb(o.rgb, n.rgb))
  if (!changed.length) return []
  const out = []
  // a theme colour's palette slot, as themeRefs names it
  const slotOf = (k) => ({ background: 'bg1', color: 'tx1', accent: 'accent1' })[k] || k.replace(/^palette\./, '')
  // where the old colour lives in the new theme, if anywhere (an accent moved to accent2, a light and dark swap)
  const nowIn = (rgb) => Object.entries(after).filter(([, v]) => typeof v === 'string' && coloursIn(v).some((c) => sameRgb(c.rgb, rgb))).map(([k]) => k)
  const hits = (text) => { const found = []; for (const c of coloursIn(text)) for (const [k, v, o] of changed) if (sameRgb(c.rgb, o.rgb)) found.push([k, v, c.text, o.rgb]); return found }
  // a key bound by themeRefs (the element's or the slide's) was recoloured by the app from its slot or token,
  // whatever colour that is now: only unbound copies are stale. A ref on a key binds what lies under it too.
  const isBound = (refs, path) => {
    if (!refs || typeof refs !== 'object' || Array.isArray(refs)) return false
    const dotted = path.replace(/\[(\d+)\]/g, '.$1')
    return Object.keys(refs).some((k) => typeof refs[k] === 'string' && (dotted === k || dotted.startsWith(k + '.')))
  }
  const look = (value, path, at, refs) => {
    if (isBound(refs, path)) return
    if (typeof value === 'string') {
      for (const [k, v, as, rgb] of hits(value)) {
        const moved = nowIn(rgb)
        out.push({ severity: 'warning', code: 'stale-colour', ...at, path,
          message: `${path} is still ${as}${as.toLowerCase() === v.toLowerCase() ? '' : ` (the colour of ${v})`}, the old theme ${k}; the theme now says ${after[k]} (slot ${slotOf(k)})${moved.length ? `. ${moved.map(slotOf).join(' and ')} now ${moved.length > 1 ? 'hold' : 'holds'} the old colour: bind this copy to ${moved.map(slotOf).join(' or ')} only if it is meant to keep that colour` : ''}.` })
      }
    } else if (Array.isArray(value)) value.forEach((x, i) => look(x, `${path}[${i}]`, at, refs))
    else if (value && typeof value === 'object') for (const [k, x] of Object.entries(value)) if (k !== 'themeRefs') look(x, path ? `${path}.${k}` : k, at, refs)
  }
  const theme = (doc && doc.theme) || {}
  const { background, color, accent, palette, tokens, ...rest } = theme
  look(rest, 'theme', {})
  // a colour token still holding the old value keeps every use bound to it in the old colour
  const set = tokens && typeof tokens === 'object' && tokens.set && typeof tokens.set === 'object' ? tokens.set : {}
  for (const [name, tok] of Object.entries(set)) {
    if (!tok || tok.type !== 'color' || !tok.values || typeof tok.values !== 'object') continue
    for (const [mode, v] of Object.entries(tok.values)) {
      for (const [k, old, as] of typeof v === 'string' ? hits(v) : []) out.push({ severity: 'warning', code: 'stale-colour', path: `theme.tokens.set.${name}.values.${mode}`,
        message: `Token $${name} still holds ${as}, the old theme ${k} (${old}); the theme now says ${after[k]}. Change it in the app's Tokens tab, or rewrite every literal bound to it in the same edit.` })
    }
  }
  for (const s of (doc && doc.slides) || []) {
    look(s.background, 'background', { slide: s.id }, s.themeRefs)
    for (const e of s.elements || []) { const { id, ...keys } = e; look(keys, '', { slide: s.id, element: id }, e.themeRefs) }
  }
  // the deck's own layouts: a slide made from one later takes its literals
  ;((doc && doc.layouts) || []).forEach((l, li) => {
    if (!l || typeof l !== 'object') return
    look(l.background, `layouts[${li}].background`, {}, l.themeRefs && { [`layouts.${li}.background`]: l.themeRefs.background })
    ;(Array.isArray(l.elements) ? l.elements : []).forEach((e, ei) => {
      if (!e || typeof e !== 'object') return
      const { id, ...keys } = e, at = `layouts[${li}].elements[${ei}]`
      look(keys, at, { element: id }, e.themeRefs && Object.fromEntries(Object.entries(e.themeRefs).map(([k, v]) => [`${at.replace(/\[(\d+)\]/g, '.$1')}.${k}`, v])))
    })
  })
  // an svg drawing that paints in the old colour: often a logo meant to keep it, so only noted
  for (const [key, markup] of Object.entries(drawings)) {
    const found = hits(markup)
    if (found.length) out.push({ severity: 'info', code: 'stale-colour', path: `assets.${key}`,
      message: `The svg drawing doc.assets["${key}"] paints in ${found[0][2]}, the old theme ${found[0][0]}: recolour its markup to ${after[found[0][0]]} unless it is a logo meant to keep its colours.` })
  }
  return out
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
  if (!(bootSeconds > 0)) throw usage(`TIMEOUT must be a number of seconds above 0, not "${process.env.TIMEOUT}"`, 'Set TIMEOUT to how long the app may take to open the deck (TIMEOUT=90), or leave it unset for 30.')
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
      const drawings = loaded && held ? await page.evaluate(() => { const d = window.bento.doc, used = new Set(d.slides.flatMap((s) => s.elements.filter((e) => e.type === 'svg' && e.asset).map((e) => e.asset)))
        return Object.fromEntries([...used].filter((k) => typeof (d.assets || {})[k] === 'string').map((k) => [k, d.assets[k].slice(0, 200000)])) }) : {}
      return [...(loaded ? roleLosses(doc, built) : []), ...assetFindings(built, heads), ...frameSpills(built), ...(loaded && held ? staleColours(held.theme, builtDoc, drawings) : []), ...v.findings.filter((f) => f.code !== 'collab-secrets-present')]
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
module.exports = { FIXES, fixFor, dropFix, roleLosses, assetFindings, staleColours, frameSpills, rgbOf, coloursIn, textShapes, firstLine }
