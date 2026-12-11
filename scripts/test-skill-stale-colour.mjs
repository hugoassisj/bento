// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// The skill's stale-colour check, against the app it reports on.
//
// After a load that changes a theme colour, the bento-slides skill's
// scripts/drive.cjs lists every place still holding an old one. Whether a
// place is bound (the app recolours it) is the app's answer: drive.cjs derives
// a copy of the deck with sentinel colours and reads what moved. This rig runs
// drive.cjs as an agent does, on the built shell, and checks it two ways:
//
//   - named cases, each with the answer the app gives: a palette ref on a
//     whole gradient or shadow (never re-derived) and on a stop or a shadow's
//     colour (re-derived), in a slide and in a deck layout; a shadow token; a
//     light and dark deck switched to dark with its theme swapped (no token
//     flagged, the unbound text flagged); the mode switched alone; a light and
//     dark swap with layouts; an accent moved to accent2; chart, table and
//     palette copies; svg drawings on slides and in layouts; the starter deck
//     restyled (a swap, a new accent, new fonts, every copy written): no
//     report on a place the app recolours. Following a report's advice (bind
//     it, write the new colour, this mode's value) and loading again leaves
//     no report;
//   - a seeded property: random decks, random bindings (none, a slot or a
//     token on a string, a ref on a whole object), a random theme change. An
//     oracle opens the saved deck in the app, changes every theme colour and
//     colour token there through the Tokens tab, and diffs the colours the
//     canvas draws: an element drawing an old colour that did not move is
//     stale. drive.cjs's report names the same elements. SEEDS=n decks
//     (6 here, more in the sweep).
//
// drive.cjs aborts every http(s) request, closes every socket and turns the
// app's offline switch on; the oracle's page does the same.
//
// Run: (cd slides && npm run build:single) && node scripts/test-skill-stale-colour.mjs
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'

let checks = 0
let failures = 0
function ok(cond, msg) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const DRIVE = join(root, 'plugins/bento-slides/skills/bento-slides/scripts/drive.cjs')
const shell = join(root, 'slides/dist-single/Bento_Slides.bento.html')
const SEEDS = Number(process.env.SEEDS ?? 6)

const pw = process.env.PLAYWRIGHT_MODULE
const nodePath = [pw ? pw.replace(/[\\/]playwright[\\/][^\\/]+$/, '') : '', process.env.NODE_PATH ?? ''].filter(Boolean).join(':')
const dir = mkdtempSync(join(tmpdir(), 'skill-stale-'))
/** drive.cjs on a deck (and a document), as an agent runs it: its parsed report, or null with the stderr. */
const drive = (...args) => new Promise((done) => {
  const p = spawn(process.execPath, [DRIVE, ...args], { cwd: dir, env: { ...process.env, NODE_PATH: nodePath } })
  let out = '', err = ''
  p.stdout.on('data', (b) => { out += b })
  p.stderr.on('data', (b) => { err += b })
  const kill = setTimeout(() => p.kill(), 180000)
  p.on('close', () => { clearTimeout(kill); let r = null; try { r = JSON.parse(out) } catch { /* null */ } done(r ?? { failed: err.trim().slice(0, 300) || 'no report' }) })
})
/** One step at a time through a list, n at once: each drive.cjs starts its own browser. */
async function pool(items, n, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: n }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i) } }))
  return out
}
/** The shell with `doc` in its block, as a deck the app saved. */
const embed = (name, doc) => {
  writeFileSync(join(dir, name), readFileSync(shell, 'utf8').replace(/(<script[^>]*\bid="bento-doc"[^>]*>)[\s\S]*?(<\/script>)/, (m, a, b) => a + JSON.stringify(doc).replace(/</g, '\\u003c') + b))
  return name
}
const savedDoc = (name) => JSON.parse(/<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(join(dir, name), 'utf8'))?.[1] || '{}')
/** The old deck, the new document: drive.cjs's stale-colour findings (and the deck it saved). */
const staleRun = async (name, oldDoc, newDoc) => {
  embed(`${name}.bento.html`, oldDoc)
  copyFileSync(join(dir, `${name}.bento.html`), join(dir, `${name}-old.bento.html`))
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(newDoc))
  const r = await drive(`${name}.bento.html`, `${name}.json`)
  return { r, stale: (r.findings ?? []).filter((f) => f.code === 'stale-colour'), deck: `${name}.bento.html` }
}
const at = (f) => `${f.element ?? f.slide ?? ''}:${f.path}`
const set = (fs) => fs.map(at).sort().join(' ')
const clone = (v) => JSON.parse(JSON.stringify(v))

const shape = (id, extra) => ({ id, type: 'shape', shape: 'rect', x: 100, y: 100, w: 200, h: 120, rotation: 0, opacity: 1, fill: '#EEEEEE', stroke: 'transparent', strokeWidth: 0, radius: 0, ...extra })
const text = (id, color, extra = {}) => ({ id, type: 'text', x: 96, y: 96, w: 400, h: 60, rotation: 0, opacity: 1, html: id, fontSize: 24, fontWeight: 400, color, align: 'left', valign: 'top', lineHeight: 1.2, ...extra })
const deckOf = (theme, elements, more = {}) => ({ format: 'bento/slides', title: 'stale', size: { width: 1280, height: 720 }, theme: { fontFamily: 'system-ui', ...theme },
  slides: [{ id: 's', background: theme.background, themeRefs: { background: 'bg1' }, transition: 'none', notes: '', elements }], ...more })
/** Do what each report says, as an agent would: the themeRefs entry it names (with the literal it names), or the colour it names. */
function follow(doc, findings) {
  const d = clone(doc)
  for (const f of findings) {
    const bind = /Bind it: themeRefs (\{[^}]*\})/.exec(f.message) || /bind it: themeRefs (\{[^}]*\})/.exec(f.message)
    const write = /write the new colour (\S+?) there/.exec(f.message) || /^Write (\S+) there and bind it/.exec(f.message.split('. ').find((s) => /^Write \S+ there and bind it/.test(s)) || '')
    const tokenMode = /Change this mode's value \(([^)]+)\)/.exec(f.message)
    const lm = /^layouts\[(\d+)\]\.elements\[(\d+)\]\.(.*)$/.exec(f.path ?? '')
    const holder = lm ? d.layouts[+lm[1]].elements[+lm[2]] : f.element ? d.slides.find((s) => s.id === f.slide).elements.find((e) => e.id === f.element) : f.slide ? d.slides.find((s) => s.id === f.slide) : null
    const rel = (lm ? lm[3] : f.path ?? '').replace(/\[(\d+)\]/g, '.$1')
    const put = (obj, path, v) => { const segs = path.split('.'); let cur = obj; for (const s of segs.slice(0, -1)) cur = cur[s]; cur[segs[segs.length - 1]] = v }
    if (tokenMode) {
      const p = tokenMode[1].replace(/^theme\./, ''), v = findNew(doc, f), name = /^tokens\.set\.([^.]+)\./.exec(p)[1], sub = /\.color$/.test(p)
      put(d.theme, p, v)
      // …and the new value into every literal bound to the token, in the same edit
      for (const h of [...d.slides, ...(d.layouts ?? [])].flatMap((s) => [s, ...s.elements])) {
        for (const [path, ref] of Object.entries(h.themeRefs ?? {})) if (ref === `$${name}`) put(h, sub ? `${path}.color` : path, v)
      }
    } else if (bind && holder) {
      const refs = JSON.parse(bind[1])
      holder.themeRefs = { ...(holder.themeRefs ?? {}), ...refs }
      if (write) put(holder, rel, write[1])
    } else if (write) put(f.path.startsWith('theme.') ? d : holder, f.path.startsWith('theme.') ? f.path.replace(/\[(\d+)\]/g, '.$1') : rel, write[1])
  }
  return d
}
/** the new colour a token report names: "which is now #xxxxxx" */
const findNew = (doc, f) => /which is now (#[0-9A-Fa-f]{3,8})/.exec(f.message)?.[1]

let browser = null
try {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  await ctx.addInitScript(() => { localStorage.setItem('bento-offline', 'on'); localStorage.setItem('bento-side-view', 'tokens') })
  if (ctx.routeWebSocket) await ctx.routeWebSocket(/.*/, (ws) => ws.close())
  await ctx.route(/^https?:/, (r) => r.abort())
  let starterDoc = null
  {
    const page = await ctx.newPage()
    await page.goto(pathToFileURL(shell).href)
    await page.waitForFunction(() => window.bento && window.bento.read)
    starterDoc = await page.evaluate(() => window.bento.read())
    await page.close()
  }

  // ---- the named cases, run side by side --------------------------------------
  const OLD = '#FF9E8A', NEW = '#2A9D8F'
  // the round-3 review's sc/mk.cjs: refs on a whole gradient and shadow, a shadow token, a sub-key ref, in a slide and a layout
  const mk = (accent, tok) => deckOf({ background: '#FFFFFF', color: '#111111', accent, tokens: { set: {
    brand: { type: 'color', values: { default: tok } }, elev: { type: 'shadow', values: { default: { x: 0, y: 4, blur: 12, color: OLD } } } } } }, [
    shape('gradParentRef', { fillGradient: { angle: 90, stops: [{ at: 0, color: OLD }, { at: 1, color: '#FFFFFF' }] }, themeRefs: { fillGradient: 'accent1' } }),
    shape('boundFill', { fill: OLD, themeRefs: { fill: 'accent1' } }),
    shape('shadowColorTok', { shadow: { x: 0, y: 4, blur: 12, color: OLD }, themeRefs: { shadow: '$brand' } }),
    shape('shadowTok', { shadow: { x: 0, y: 4, blur: 12, color: OLD }, themeRefs: { shadow: '$elev' } }),
    shape('subKeyBound', { shadow: { x: 0, y: 4, blur: 12, color: OLD }, themeRefs: { 'shadow.color': 'accent1' } }),
    shape('unbound', { fill: OLD }),
  ], { layouts: [{ id: 'L', name: 'L', background: '#FFFFFF', transition: 'none', notes: '', elements: [
    shape('lg', { fillGradient: { angle: 90, stops: [{ at: 0, color: OLD }, { at: 1, color: '#FFFFFF' }] }, themeRefs: { fillGradient: 'accent1' } })] }] })
  // the review's sc/modes.cjs: light and dark tokens, the theme swapped and the deck switched to dark
  const modesTheme = (bg, fg, mode) => ({ background: bg, color: fg, accent: NEW, tokens: { modes: ['light', 'dark'], mode, set: {
    surface: { type: 'color', values: { light: '#FFFFFF', dark: '#111111' } }, ink: { type: 'color', values: { light: '#111111', dark: '#FFFFFF' } } } } })
  const modes = (bg, fg, mode, sbg, tc) => { const d = deckOf(modesTheme(bg, fg, mode), [text('t', tc, { themeRefs: { color: '$ink' } }), text('u', '#111111', { y: 300 })]); d.slides[0].background = sbg; d.slides[0].themeRefs = { background: '$surface' }; return d }
  // round 2's first repro: a light and dark swap, unbound ink, a layout's unbound title, a ref on a whole shadow
  const r2light = deckOf({ background: '#FFFFFF', color: '#111111', accent: '#E4572E' }, [text('loose', '#111111'), text('bound', '#111111', { themeRefs: { color: 'tx1' } }),
    shape('card', { fill: '#FFFFFF', stroke: 'none', shadow: { x: 0, y: 4, blur: 8, color: 'rgba(17,17,17,0.2)' }, themeRefs: { shadow: 'tx1' } })],
  { layouts: [{ id: 'L', name: 'L', background: '#FFFFFF', themeRefs: { background: 'bg1' }, transition: 'fade', notes: '', elements: [text('lt', '#111111', { role: 'title' }), text('lb', '#111111', { role: 'body', themeRefs: { color: 'tx1' } })] }] })
  const r2dark = clone(r2light); r2dark.theme.background = '#111111'; r2dark.theme.color = '#FFFFFF'
  // round 2's second repro: the accent changed and the old one moved to accent2
  const CORAL = OLD, TEAL = NEW
  const moved = (accent, accent2) => deckOf({ background: '#FFFFFF', color: '#111111', accent, chartPalette: [CORAL, '#5E7699'], ...(accent2 ? { palette: { accent2 } } : {}) }, [
    { id: 'c', type: 'chart', x: 96, y: 96, w: 600, h: 400, rotation: 0, opacity: 1, preset: 'bar', option: { color: [CORAL], series: [{ type: 'bar', data: [1, 2], areaStyle: { color: { type: 'linear', colorStops: [{ offset: 0, color: 'rgba(255,158,138,0.35)' }] } } }] } },
    text('loose', CORAL), text('bound', CORAL, { themeRefs: { color: 'accent1' } })])
  // chart, table and palette copies, and svg drawings on a slide and in a layout
  const A = '#E4572E', C = '#2E86E4'
  const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="${A.toLowerCase()}"/></svg>`
  const copies = (accent) => deckOf({ background: '#FFFFFF', color: '#111111', accent, chartPalette: [A, '#5E7699'],
    table: { headerBg: A, headerColor: '#FFFFFF', borderColor: '#DDDDDD', borderWidth: 1, cellPadX: 8, cellPadY: 8, fontSize: 18, color: '#111111', radius: 0 } }, [
    shape('bound', { fill: A, themeRefs: { fill: 'accent1' } }), shape('loose', { fill: A }),
    { id: 'c', type: 'chart', x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, preset: 'bar', option: { color: [A], series: [{ type: 'bar', data: [1], itemStyle: { color: A } }] } },
    { id: 'logo', type: 'svg', x: 600, y: 100, w: 100, h: 100, rotation: 0, opacity: 1, asset: 'logo' }],
  { assets: { logo: LOGO, lmark: LOGO.replace('circle', 'rect') }, layouts: [{ id: 'L', name: 'L', background: '#FFFFFF', transition: 'none', notes: '', elements: [{ id: 'lsvg', type: 'svg', x: 0, y: 0, w: 50, h: 50, rotation: 0, opacity: 1, asset: 'lmark' }] }] })
  // a colour token in two modes, none chosen: the app reads the first
  const tokDeck = (accent) => deckOf({ background: '#FFFFFF', color: '#111111', accent, tokens: { modes: ['light', 'dark'], set: {
    brand: { type: 'color', values: { light: OLD, dark: 'rgba(255,158,138,0.5)' } }, gap: { type: 'number', values: { light: 8, dark: 8 } } } } }, [])
  // the starter deck restyled
  const st = clone(starterDoc), SOLD = st.theme.accent, SNEW = '#3FA7D6'
  const restyle = (f) => { const d = clone(st); delete d.assets; f(d); return d }
  const swap = restyle((d) => { const { background, color } = d.theme; d.theme.background = color; d.theme.color = background })
  const accentOnly = restyle((d) => { d.theme.accent = SNEW })
  const fonts = restyle((d) => { d.theme.fontFamily = 'Georgia, serif'; d.theme.headingFont = 'Georgia, serif' })
  const rgbOld = SOLD.replace('#', '').match(/../g).map((h) => parseInt(h, 16))
  const everyCopy = restyle((d) => { d.theme.accent = SNEW })
  {
    // every copy written, in the notations the starter uses (hex, rgba triplets)
    const rgbNew = SNEW.replace('#', '').match(/../g).map((h) => parseInt(h, 16))
    const s = JSON.stringify(everyCopy).split(SOLD).join(SNEW).split(SOLD.toLowerCase()).join(SNEW).replace(new RegExp(`${rgbOld.join(',\\s*')}`, 'g'), rgbNew.join(','))
    Object.assign(everyCopy, JSON.parse(s))
  }
  const hexOnly = JSON.parse(JSON.stringify(restyle((d) => { d.theme.accent = SNEW }))) // every hex copy written, the rgba ones left
  Object.assign(hexOnly, JSON.parse(JSON.stringify(hexOnly).split(SOLD).join(SNEW).split(SOLD.toLowerCase()).join(SNEW)))

  const cases = [
    ['mk', mk(OLD, OLD), mk(NEW, NEW)],
    ['modes', modes('#FFFFFF', '#111111', 'light', '#FFFFFF', '#111111'), modes('#111111', '#FFFFFF', 'dark', '#111111', '#FFFFFF')],
    ['modeonly', modes('#FFFFFF', '#111111', 'light', '#FFFFFF', '#111111'), modes('#FFFFFF', '#111111', 'dark', '#FFFFFF', '#111111')],
    ['r2swap', r2light, r2dark],
    ['moved', moved(CORAL), moved(TEAL, CORAL)],
    ['copies', copies(A), copies(C)],
    ['tokens', tokDeck(OLD), tokDeck(NEW)],
    ['stswap', st, swap], ['staccent', st, accentOnly], ['stfonts', st, fonts], ['stevery', st, everyCopy], ['sthex', st, hexOnly],
  ]
  const res = Object.fromEntries((await pool(cases, 4, async ([name, o, n]) => [name, await staleRun(name, o, n)])))
  for (const [name, { r }] of Object.entries(res)) if (r.failed) ok(false, `${name}: drive.cjs gave no report (${r.failed})`)

  console.log('\nthe round-3 review\'s repros: what the app re-derives decides (sc/mk.cjs)\n')
  {
    const { stale } = res.mk
    ok(set(stale) === ':theme.tokens.set.elev.values.default.color gradParentRef:fillGradient.stops[0].color lg:layouts[0].elements[0].fillGradient.stops[0].color shadowColorTok:shadow.color unbound:fill',
      `a ref on a whole gradient binds nothing, in a slide and in a layout; the shadow token still holding the old accent is reported; the bound fill, the sub-key ref and the shadow token's use are not (${set(stale)})`)
    const by = (id) => stale.find((f) => f.element === id)?.message ?? ''
    ok(/Bind it: themeRefs \{"fillGradient\.stops\.0\.color": "accent1"\}/.test(by('gradParentRef')) && /Bind it: themeRefs \{"fillGradient\.stops\.0\.color": "accent1"\}/.test(by('lg')) && /Bind it: themeRefs \{"shadow\.color": "accent1"\}/.test(by('shadowColorTok')) && /Bind it: themeRefs \{"fill": "accent1"\}/.test(by('unbound')),
      `each says bind it, at the exact string path the app re-derives (${by('gradParentRef')})`)
    ok(/Token \$elev holds #FF9E8A as its color in mode "default", the mode the deck shows/.test(stale.find((f) => !f.element)?.message ?? '') && /Change this mode's value \(theme\.tokens\.set\.elev\.values\.default\.color\)/.test(stale.find((f) => !f.element)?.message ?? ''), 'the shadow token: change this mode\'s value')
  }

  console.log('\ntoken modes: judged in the mode the deck shows (sc/modes.cjs)\n')
  {
    ok(set(res.modes.stale) === 'u:color', `switched to dark with the theme swapped: only the unbound #111111 text, no token value (${set(res.modes.stale)})`)
    ok(/still #111111, the old theme color \(slot tx1, now #FFFFFF\)\. Bind it: themeRefs \{"color": "tx1"\}.*or bind it to bg1 instead, which now holds the old colour/.test(res.modes.stale[0]?.message ?? ''), `…which may be bound to tx1, or to bg1 that holds the old colour now (${res.modes.stale[0]?.message})`)
    ok(set(res.modeonly.stale) === 's:background t:color u:color', `the mode switched alone, the literals left in light colours: the app drops those bindings on load, and each copy is reported (${set(res.modeonly.stale)})`)
    ok(res.modeonly.stale.filter((f) => f.element !== 'u').every((f) => /the value token \$\w+ had in mode "light"; it now says #[0-9A-F]{6} in mode "dark"\. Write #[0-9A-F]{6} there and bind it/.test(f.message)), `…saying the token's value moved and to write it with the binding (${res.modeonly.stale[0]?.message})`)
    ok(set(res.tokens.stale) === ':theme.tokens.set.brand.values.light', `no mode chosen: the first mode is the one judged, not the dark one (${set(res.tokens.stale)})`)
  }

  console.log('\nround 2\'s repros: the unbound swap literal and the accent moved to accent2\n')
  {
    ok(set(res.r2swap.stale) === 'card:fill card:shadow.color loose:color lt:layouts[0].elements[0].color', `after a swap: the unbound ink, the white card, the shadow under a ref on the whole shadow (the app ignores it), the layout's unbound title; the bound text, layout body and backgrounds are not (${set(res.r2swap.stale)})`)
    const m = res.moved.stale
    ok(set(m) === ':theme.chartPalette[0] c:option.color[0] c:option.series[0].areaStyle.color.colorStops[0].color loose:color', `the accent moved to accent2: every unbound coral copy, not the bound text (${set(m)})`)
    // the colour to write keeps the copy's own alpha: the 0.35 area stop gets the new accent at 0.35, not opaque
    const newAt = (f) => (/colorStops/.test(f.path) ? 'rgba\\(42,157,143,0\\.35\\)' : '#2A9D8F')
    ok(m.filter((f) => f.path !== 'color').every((f) => new RegExp(`This path cannot carry a themeRefs binding \\(the app does not re-derive it from the theme\\), so write the new colour ${newAt(f)} there, or leave it if it is meant to keep the colour accent2 now holds`).test(f.message)), `chartPalette and the chart colours: write the new colour, at the copy's own alpha (no binding is possible there) (${m.find((f) => /colorStops/.test(f.path))?.message})`)
    ok(/Bind it: themeRefs \{"color": "accent1"\}.*or bind it to accent2 instead/.test(m.find((f) => f.element === 'loose')?.message ?? ''), 'the loose text: bind it, or bind it to accent2 to keep the colour')
  }

  console.log('\ncopies the theme does not reach, and drawings on slides and in layouts\n')
  {
    const warn = res.copies.stale.filter((f) => f.severity === 'warning'), info = res.copies.stale.filter((f) => f.severity === 'info')
    ok(set(warn) === ':theme.chartPalette[0] :theme.table.headerBg c:option.color[0] c:option.series[0].itemStyle.color loose:fill', `chartPalette, theme.table, chart colours and the unbound fill (${set(warn)})`)
    ok(info.map((f) => f.path).sort().join(' ') === 'assets.lmark assets.logo', `an svg painting the old accent is noted, on a slide and in a layout (${info.map((f) => f.path).join(' ')})`)
  }

  console.log('\nthe starter deck restyled: nothing the app recolours is reported\n')
  {
    const warnings = (r) => r.stale.filter((f) => f.severity === 'warning')
    ok(warnings(res.stswap).length === 0, `a light and dark swap: every use of the two is bound (${set(warnings(res.stswap))})`)
    // its paper texture is an svg drawn in the old ink: noted at info, as a drawing that may be meant to keep its colours
    const notes = res.stswap.stale.filter((f) => f.severity === 'info')
    ok(notes.length > 0 && notes.every((f) => /^assets\./.test(f.path) && [st.theme.color, st.theme.background].some((c) => String(st.assets[f.path.slice(7)]).toLowerCase().includes(c.toLowerCase()))), `…and the svg drawings painting in the old colours are noted, at info (${notes.map((f) => f.path).join(' ')})`)
    ok(res.stfonts.stale.length === 0, `new fonts: no theme colour changed (${set(res.stfonts.stale)})`)
    ok(res.stevery.stale.length === 0, `a new accent with every copy written: nothing left (${set(res.stevery.stale)})`)
    const momentum = st.slides.flatMap((sl) => sl.elements).find((e) => e.type === 'chart' && e.option?.series?.[0]?.name === 'Momentum')
    const stops = res.sthex.stale.filter((f) => f.element === momentum?.id && /areaStyle\.color\.colorStops\[\d\]\.color$/.test(f.path))
    ok(!!momentum && stops.length === 2 && res.sthex.stale.every((f) => new RegExp(`rgba\\(${rgbOld.join(',')}`).test(f.message)), `every hex copy written: the "Momentum" chart's two rgba stops are left, and nothing else (${set(res.sthex.stale)})`)
    // the accent alone: what is reported is exactly what the app left in the old accent
    const saved = savedDoc(res.staccent.deck)
    const holds = (v) => JSON.stringify(v ?? null).toLowerCase().includes(SOLD.toLowerCase()) || new RegExp(rgbOld.join(',\\s*')).test(JSON.stringify(v ?? null))
    const leaf = (f) => { const h = f.element ? saved.slides.find((s) => s.id === f.slide).elements.find((e) => e.id === f.element) : saved; return (f.element ? f.path : f.path.replace(/^theme\./, 'theme.')).replace(/\[(\d+)\]/g, '.$1').split('.').reduce((c, k) => c?.[k], h) }
    ok(res.staccent.stale.length > 0 && res.staccent.stale.every((f) => holds(leaf(f))), `a new accent alone: ${res.staccent.stale.length} reports, each on a value the saved deck still holds in the old accent`)
    const boundAt = res.staccent.stale.filter((f) => { const h = f.element ? saved.slides.find((s) => s.id === f.slide).elements.find((e) => e.id === f.element) : null; return h?.themeRefs && Object.keys(h.themeRefs).includes(f.path.replace(/\[(\d+)\]/g, '.$1')) })
    ok(boundAt.length === 0, `…none on a path that carries a working themeRefs entry (${boundAt.map(at).join(' ')})`)
  }

  console.log('\nfollowing the advice leaves nothing to report\n')
  {
    const again = [['mk', mk(OLD, OLD), mk(NEW, NEW)], ['modeonly', modes('#FFFFFF', '#111111', 'light', '#FFFFFF', '#111111'), modes('#FFFFFF', '#111111', 'dark', '#FFFFFF', '#111111')],
      ['r2swap', r2light, r2dark], ['moved', moved(CORAL), moved(TEAL, CORAL)]]
    const fixed = await pool(again, 4, async ([name, o, n]) => [name, await staleRun(`${name}-fixed`, o, follow(n, res[name].stale))])
    for (const [name, { stale, r }] of fixed) ok(!r.failed && stale.length === 0, `${name}: each report's advice done, the same load reports nothing (${r.failed ?? set(stale)})`)
  }

  // ---- the seeded property: drive.cjs against an oracle that recolours the theme in the app ----
  console.log(`\nthe seeded property: drive.cjs agrees with the app's own recolouring (${SEEDS} decks)\n`)
  let seed = Number(process.env.SEED ?? 20261205)
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  const pick = (a) => a[Math.floor(rnd() * a.length)]
  const hex = () => `#${Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0').toUpperCase()}`
  const gen = (n) => {
    const T0 = { background: hex(), color: hex(), accent: hex(), palette: { accent2: hex(), bg2: hex() } }
    const modesList = ['light', 'dark'], mode0 = pick(modesList)
    const toks = { brand: { light: hex(), dark: hex() }, ink: { light: T0.color, dark: T0.background } }
    const tokens = (mode, t) => ({ modes: modesList, mode, set: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, { type: 'color', values: { ...v } }])) })
    // the change: a swap, a new accent, the accent moved to accent2, a token edited, the mode switched, a mix
    const T1 = clone(T0), toks1 = clone(toks)
    let mode1 = mode0
    const kind = pick(['swap', 'accent', 'moved', 'token', 'mode', 'mix'])
    if (kind === 'swap' || kind === 'mix') { T1.background = T0.color; T1.color = T0.background }
    if (kind === 'accent' || kind === 'mix') T1.accent = hex()
    if (kind === 'moved') { T1.palette.accent2 = T0.accent; T1.accent = hex() }
    if (kind === 'token' || kind === 'mix') toks1.brand[mode0] = hex()
    if (kind === 'mode') mode1 = mode0 === 'light' ? 'dark' : 'light'
    const slotOf = { background: 'bg1', color: 'tx1', accent: 'accent1', 'palette.accent2': 'accent2', 'palette.bg2': 'bg2' }
    const slotKeys = Object.keys(slotOf)
    const slotVal = (t, k) => (k.startsWith('palette.') ? t.palette[k.slice(8)] : t[k])
    // each element: a literal that is an old theme colour, an old token value or neither, bound or not, in the new document
    const elements = []
    const oldEls = []
    for (let i = 0; i < 8; i++) {
      const id = `e${i}`, prop = pick(['fill', 'stroke', 'shadow.color', 'fillGradient.stops.0.color', 'color'])
      const bind = pick(['none', 'none', 'slot', 'token', 'whole'])
      const source = pick(['slot', 'slot', 'token', 'other'])
      const sk = pick(slotKeys), tk = pick(Object.keys(toks))
      const oldV = source === 'slot' ? slotVal(T0, sk) : source === 'token' ? toks[tk][mode0] : hex()
      const ref = bind === 'slot' ? slotOf[sk] : bind === 'token' ? `$${tk}` : null
      const make = (v, refs) => {
        const base = prop === 'color' ? text(id, v, { x: 40 + (i % 4) * 300, y: 60 + Math.floor(i / 4) * 300, w: 260, h: 60 })
          : shape(id, { x: 40 + (i % 4) * 300, y: 60 + Math.floor(i / 4) * 300, w: 240, h: 160, fill: '#808080', stroke: prop === 'stroke' ? v : 'transparent', strokeWidth: prop === 'stroke' ? 8 : 0,
            ...(prop === 'fill' ? { fill: v } : {}), ...(prop === 'shadow.color' ? { shadow: { x: 0, y: 6, blur: 10, color: v } } : {}),
            ...(prop === 'fillGradient.stops.0.color' ? { fillGradient: { angle: 90, stops: [{ at: 0, color: v }, { at: 1, color: '#808080' }] } } : {}) })
        if (refs) base.themeRefs = refs
        return base
      }
      const refAt = bind === 'whole' ? { [prop.split('.')[0] === 'color' ? 'color' : prop.split('.')[0]]: slotOf[sk] } : ref ? { [prop]: ref } : null
      // the old deck holds the literal its binding gives, or the old value; the new document keeps the old literal (the agent changed the theme only)
      const oldLit = bind === 'slot' ? slotVal(T0, sk) : bind === 'token' ? toks[tk][mode0] : oldV
      oldEls.push(make(oldLit, refAt))
      elements.push(make(oldLit, refAt))
    }
    const oldDoc = deckOf({ ...T0, tokens: tokens(mode0, toks) }, oldEls)
    const newDoc = deckOf({ ...T1, tokens: tokens(mode1, toks1) }, elements)
    return { name: `prop${n}`, oldDoc, newDoc, kind }
  }
  const decks = Array.from({ length: SEEDS }, (_, n) => gen(n))
  const runs = await pool(decks, 4, async (g) => ({ g, ...(await staleRun(g.name, g.oldDoc, g.newDoc)) }))

  /** the oracle: the saved deck in the app, every theme colour and colour token changed in the Tokens tab, the canvas's colours diffed */
  const oracle = async (deckName, oldDoc, newDoc) => {
    const page = await ctx.newPage()
    await page.goto(pathToFileURL(join(dir, deckName)).href)
    await page.waitForFunction(() => window.bento && window.bento.loadDoc)
    await page.waitForSelector('.ed-stage [data-el-id]')
    /** each element's drawn colours, in order: inline styles and svg paint attributes of every node it draws */
    const drawn = () => page.evaluate(() => {
      const g = document.createElement('canvas').getContext('2d')
      const norm = (s) => { g.fillStyle = '#000001'; g.fillStyle = s; return g.fillStyle === '#000001' ? null : g.fillStyle }
      const out = {}
      for (const el of document.querySelectorAll('.ed-stage [data-el-id]')) {
        const id = el.getAttribute('data-el-id')
        if (out[id]) continue
        const cs = []
        for (const n of [el, ...el.querySelectorAll('*')]) {
          for (const a of ['fill', 'stroke', 'stop-color']) { const v = n.getAttribute(a); if (v && !v.startsWith('url(')) cs.push(norm(v)) }
          for (let i = 0; i < n.style.length; i++) {
            const p = n.style[i], v = n.style.getPropertyValue(p)
            for (const m of v.match(/#[0-9a-f]{3,8}\b|rgba?\([^()]*\)/gi) ?? []) cs.push(norm(m))
          }
        }
        out[id] = cs
      }
      return out
    })
    const before = await drawn()
    // every theme colour and colour token, typed in the Tokens tab as a user does
    await page.locator('[data-view="tokens"]').first().click()
    const rows = await page.locator('.ed-token-row').evaluateAll((rs) => rs.map((r) => r.dataset.slot ? `slot:${r.dataset.slot}` : r.dataset.token ? `token:${r.dataset.token}` : '').filter(Boolean))
    let k = 0
    for (const row of rows) {
      const [kind, name] = row.split(':')
      const sel = `.ed-token-row[data-${kind}="${name}"] .ed-token-value`
      if (!(await page.locator(sel).count())) continue
      await page.locator(sel).first().click()
      const field = page.locator(`.ed-token-row[data-${kind}="${name}"] input.ed-edit-field`)
      await field.fill(`#0${(k++ % 9) + 1}${'A'}${(k % 7) + 2}C${(k % 5) + 3}`)
      await field.press('Enter')
      await page.waitForTimeout(60)
    }
    await page.waitForTimeout(300)
    const after = await drawn()
    await page.close()
    // the old colours: each theme colour that changed, each colour token whose shown value changed
    const rgb = (h) => { const m = /^#?([0-9a-f]{6})/i.exec(h ?? ''); return m ? m[1].match(/../g).map((x) => parseInt(x, 16)) : null }
    const toRgb = (s) => { if (!s) return null; if (s[0] === '#') return rgb(s); const p = s.match(/[\d.]+/g)?.map(Number); return p ? p.slice(0, 3) : null }
    const near = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= 1)
    const olds = []
    const slots = (t) => ({ background: t.background, color: t.color, accent: t.accent, ...Object.fromEntries(Object.entries(t.palette ?? {}).map(([kk, v]) => [`palette.${kk}`, v])) })
    const s0 = slots(oldDoc.theme), s1 = slots(newDoc.theme)
    for (const kk of Object.keys(s0)) if (s1[kk] && !near(rgb(s0[kk]), rgb(s1[kk]))) olds.push(rgb(s0[kk]))
    const t0 = oldDoc.theme.tokens, t1 = newDoc.theme.tokens
    for (const name of Object.keys(t1.set)) { const a = t0.set[name]?.values[t0.mode], b = t1.set[name].values[t1.mode]; if (a && b && !near(rgb(a), rgb(b))) olds.push(rgb(a)) }
    const stale = new Set()
    for (const [id, cs] of Object.entries(before)) {
      const later = after[id] ?? []
      cs.forEach((c, i) => { const x = toRgb(c); if (x && olds.some((o) => near(o, x)) && near(x, toRgb(later[i]))) stale.add(id) })
    }
    const movedEls = Object.keys(before).filter((id) => JSON.stringify(before[id]) !== JSON.stringify(after[id])).length
    return { stale: [...stale].sort(), rows: rows.length, movedEls }
  }
  let agree = 0, staleSeen = 0, cleanSeen = 0, movedSeen = 0
  for (const { g, stale, r } of runs) {
    if (r.failed) { ok(false, `${g.name}: drive.cjs gave no report (${r.failed})`); continue }
    const o = await oracle(`${g.name}.bento.html`, g.oldDoc, g.newDoc)
    const d = [...new Set(stale.filter((f) => f.element).map((f) => f.element))].sort()
    const same = d.join() === o.stale.join()
    if (same) agree++
    movedSeen += o.movedEls; staleSeen += o.stale.length; cleanSeen += g.newDoc.slides[0].elements.length - o.stale.length
    ok(same && o.rows >= 7, `${g.name} (${g.kind}, ${o.rows} theme colours and tokens changed in the app): drive.cjs names ${d.join(' ') || 'nothing'}; the app's recolouring leaves ${o.stale.join(' ') || 'nothing'} in an old colour`)
  }
  ok(agree === runs.length && runs.length === SEEDS && staleSeen > 0 && cleanSeen > 0 && movedSeen > 0, `on ${agree} of ${runs.length} seeded decks drive.cjs names exactly the elements the app's own recolouring leaves in an old colour (${staleSeen} stale and ${cleanSeen} not, in all; the edits in the app recoloured ${movedSeen} elements)`)
} finally {
  if (browser) await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
