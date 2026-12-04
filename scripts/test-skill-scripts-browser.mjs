// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// The skill's browser script, run as an agent runs it.
//
// The bento-slides skill carries scripts/drive.cjs: one call that opens a deck
// with the app's network off, loads a document, prints the load report and
// findings (each with its fix), writes a picture per slide as the show draws
// it and saves the deck. This rig runs that file, as an agent does, against
// the built shell:
//
//   - `--help` prints the usage;
//   - deck + pictures, no document (arguments go by kind, so none is empty),
//     the deck in a folder whose name has a `#`: one picture per slide in the
//     show, at the deck's size, plus one contact sheet, the deck left byte for
//     byte; a build slide is photographed with every step revealed;
//   - a compact document built from the skill's own examples, the arguments
//     in another order: nothing dropped, no error finding, the deck saved,
//     and the saved deck reopens with the same findings;
//   - the starter deck with two slides added by a document that has no
//     `assets` key (as the skill says to parse): its 7 assets are kept, as
//     splice.mjs keeps them; a new deck written into the empty app inherits
//     nothing from the app's own starter deck;
//   - a chart and a styled title placed by role: the report names both
//     losses (role-element-removed, role-keys-replaced), every entry with a fix.
//
// drive.cjs itself aborts every http(s) request, closes every socket and turns
// the app's offline switch on; the rig adds no network of its own.
//
// Run: (cd slides && npm run build:single) && node scripts/test-skill-scripts-browser.mjs
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

let checks = 0
let failures = 0
function ok(cond, msg) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const REFS = join(root, 'plugins/bento-slides/skills/bento-slides/references')
const DRIVE = join(root, 'plugins/bento-slides/skills/bento-slides/scripts/drive.cjs')
const shell = join(root, 'slides/dist-single/Bento_Slides.bento.html')
const fence = (file, lang) => [...readFileSync(join(REFS, file), 'utf8').matchAll(new RegExp('```' + lang + '\\n([\\s\\S]*?)```', 'g'))].map((m) => m[1])

// drive.cjs requires playwright by name; CI installs it outside the repo
const pw = process.env.PLAYWRIGHT_MODULE
const nodePath = [pw ? pw.replace(/[\\/]playwright[\\/][^\\/]+$/, '') : '', process.env.NODE_PATH ?? ''].filter(Boolean).join(':')
const dir = mkdtempSync(join(tmpdir(), 'skill-scripts-'))
// run from the skill's folder, as an agent runs it, with the work folder as cwd
const run = (...args) => spawnSync(process.execPath, [DRIVE, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_PATH: nodePath }, timeout: 120000 })
const report = (r) => { try { return JSON.parse(r.stdout) } catch { return null } }
let browser = null
try {
  // one browser of the rig's own: the starter deck the empty app opens, and a
  // canvas to read the pictures' pixels back
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  browser = await chromium.launch()
  let starterFile = '', starterDoc = null
  {
    const ctx = await browser.newContext()
    await ctx.addInitScript(() => localStorage.setItem('bento-offline', 'on'))
    if (ctx.routeWebSocket) await ctx.routeWebSocket(/.*/, (ws) => ws.close())
    await ctx.route(/^https?:/, (r) => r.abort())
    const page = await ctx.newPage()
    await page.goto(pathToFileURL(shell).href)
    await page.waitForFunction(() => window.bento && window.bento.read)
    starterFile = await page.evaluate(() => window.bento.serialize())
    starterDoc = await page.evaluate(() => window.bento.read())
  }
  const visible = (starterDoc?.slides ?? []).filter((sl) => !sl.stateOf && !sl.hidden).length
  const pixels = await browser.newPage()
  /** [r, g, b] at each point of a PNG file, read back on a canvas. */
  const sample = (file, points) => pixels.evaluate(async ([url, pts]) => {
    const im = new Image(); await new Promise((ok) => { im.onload = ok; im.src = url })
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height
    const g = c.getContext('2d'); g.drawImage(im, 0, 0)
    return { w: im.width, h: im.height, at: pts.map(([x, y]) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)]) }
  }, ['data:image/png;base64,' + readFileSync(file).toString('base64'), points])
  const help = run('--help')
  ok(help.status === 0 && /drive\.cjs deck\.bento\.html \[doc\.json\] \[shots-dir\]/.test(help.stdout), '--help prints the usage')
  ok(run('-h').status === 0, '-h prints it too')

  console.log('\na deck and a pictures folder, no document\n')
  mkdirSync(join(dir, 'q#4'))
  const deck = join(dir, 'q#4', 'deck.bento.html')
  copyFileSync(shell, deck)
  const look = run(deck, 'shots')
  const r1 = report(look)
  ok(look.status === 0 && !!r1, `runs with no document argument${look.stderr ? ` (${look.stderr.trim().slice(0, 200)})` : ''}`)
  const pngs = (d) => { try { return readdirSync(join(dir, d)).filter((f) => /^slide-\d+\.png$/.test(f)) } catch { return [] } }
  ok(visible > 10 && pngs('shots').length === visible, `one picture per slide of the show (${pngs('shots').length} of ${visible}, ${r1?.shots})`)
  const first = pngs('shots').length ? await sample(join(dir, 'shots', 'slide-01.png'), []) : { w: 0, h: 0 }
  ok(first.w === 1280 && first.h === 720, `each picture is the slide at the deck's size, no editor around it (${first.w}×${first.h})`)
  const sheet = r1?.sheet ? readFileSync(join(dir, r1.sheet)) : Buffer.alloc(0)
  ok(r1?.sheet === join('shots', 'sheet.png') && sheet.subarray(1, 4).toString() === 'PNG' && sheet.readUInt32BE(16) > 1200, `one contact sheet, its path in the report (${r1?.sheet}, ${sheet.length ? sheet.readUInt32BE(16) + '×' + sheet.readUInt32BE(20) : 'none'})`)
  ok(r1 && r1.shots === 'show', `on this shell the pictures come from the show (${r1?.shots})`)
  ok(readFileSync(deck).equals(readFileSync(shell)), 'without a document the deck is left byte for byte')
  ok(r1 && !('load' in r1) && typeof r1.counts?.error === 'number', 'the report has findings and no load section')

  console.log('\na compact document from the skill\'s own examples, arguments reordered\n')
  const motion = JSON.parse(fence('motion.md', 'json')[0])
  const [chart, table] = fence('data.md', 'json').map((j) => JSON.parse(j))
  const box = (id, x, fill, step) => ({ id, type: 'shape', shape: 'rect', x, y: 200, w: 200, h: 200, fill, ...(step ? { fx: { step } } : {}) })
  const build = { id: 's5', background: '#FFFFFF', elements: [box('plain', 100, '#00AA00'), box('first', 500, '#FF0000', 1), box('second', 900, '#0000FF', 2)] }
  const doc = { ...motion, title: 'Skill examples', slides: [...motion.slides, { id: 's3', elements: [chart] }, { id: 's4', elements: [table] }, build] }
  writeFileSync(join(dir, 'doc.json'), JSON.stringify(doc))
  const load = run('shots2', 'doc.json', deck)
  const r2 = report(load)
  ok(load.status === 0 && !!r2, `loads the document${load.stderr ? ` (${load.stderr.trim().slice(0, 200)})` : ''}`)
  ok(r2 && Array.isArray(r2.load?.dropped) && r2.load.dropped.length === 0, `nothing dropped (${JSON.stringify(r2?.load?.dropped)})`)
  ok(r2 && r2.counts.error === 0 && r2.counts.warning === 0, `no error or warning finding (${JSON.stringify(r2?.counts)}: ${(r2?.findings ?? []).map((f) => f.code).join('; ').slice(0, 300)})`)
  ok(pngs('shots2').length === 5, `five pictures for five slides (${pngs('shots2').length})`)
  const b5 = pngs('shots2').length === 5 ? await sample(join(dir, 'shots2', 'slide-05.png'), [[200, 300], [600, 300], [1000, 300], [1270, 712], [640, 718], [1240, 700]]) : { at: [] }
  const near = (px, rgb) => !!px && px.every((v, i) => Math.abs(v - rgb[i]) < 40)
  ok(near(b5.at[0], [0, 170, 0]) && near(b5.at[1], [255, 0, 0]) && near(b5.at[2], [0, 0, 255]), `the build slide is photographed with both steps revealed (${JSON.stringify(b5.at.slice(0, 3))})`)
  ok(b5.at.slice(3).every((px) => near(px, [255, 255, 255])), `no page counter or progress bar on the picture (${JSON.stringify(b5.at.slice(3))})`)
  const saved = readFileSync(deck, 'utf8')
  const block = /<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(saved)?.[1] ?? ''
  let back = null
  try { back = JSON.parse(block) } catch { /* reported below */ }
  ok(back?.title === 'Skill examples' && back.slides.length === 5 && !('compact' in back), 'the deck is saved with the full document')
  ok(!block.includes('<'), 'the saved block escapes every <')
  const again = report(run(deck))
  ok(again && JSON.stringify(again.counts) === JSON.stringify(r2?.counts), 'the saved deck reopens with the same findings')

  console.log('\nthe starter deck: a document without assets keeps the deck\'s pictures (round 2, finding 2)\n')
  // The skill says to parse a deck without its assets map; drive.cjs must put
  // the deck's own back when doc.json has none, exactly as splice.mjs does.
  const starter = join(dir, 'Starter.bento.html')
  writeFileSync(starter, starterFile)
  const assetsIn = Object.keys(starterDoc?.assets ?? {})
  ok(assetsIn.length === 7, `the starter deck carries 7 assets (${assetsIn.length})`)
  const edit = JSON.parse(JSON.stringify(starterDoc))
  delete edit.assets
  const usesAsset = (e) => typeof e.asset === 'string' || (typeof e.src === 'string' && e.src.startsWith('asset:'))
  const pictured = edit.slides.find((sl) => sl.elements.some(usesAsset))
  for (const n of [1, 2]) edit.slides.push({ ...JSON.parse(JSON.stringify(pictured)), id: `added-${n}` })
  writeFileSync(join(dir, 'starter-edit.json'), JSON.stringify(edit))
  const kept = run(starter, 'starter-edit.json', 'shots-starter')
  const r3 = report(kept)
  const savedStarter = JSON.parse(/<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(starter, 'utf8'))?.[1] || '{}')
  const assetsOut = Object.keys(savedStarter.assets ?? {})
  ok(kept.status === 0 && savedStarter.slides?.length === starterDoc.slides.length + 2, `two slides added and saved (${savedStarter.slides?.length})${kept.stderr ? ` (${kept.stderr.trim().slice(0, 200)})` : ''}`)
  ok(assetsOut.length === 7 && assetsIn.every((k) => savedStarter.assets[k] === starterDoc.assets[k]), `7 assets in, 7 out, byte for byte (${assetsOut.length} out)`)
  ok(r3?.assetsKept === 7, `the report says the deck's assets were kept (assetsKept ${r3?.assetsKept})`)
  ok(!JSON.stringify(r3?.findings ?? []).includes('missing-asset'), 'no picture reference is left dangling (no missing-asset finding)')
  ok(Array.isArray(r3?.findings) && r3.findings.every((f) => /^added-/.test(f.slide)) && r3.before?.stillThere > 10 && r3.before.gone === 0, `the starter's own findings are set apart: the ${r3?.findings?.length} listed are on the added slides, ${r3?.before?.stillThere} were already there`)
  const all = report(run(starter, '--all'))
  ok((all?.findings ?? []).length === (r3?.before?.stillThere ?? NaN) + (r3?.findings?.length ?? NaN), `--all lists every finding (${(all?.findings ?? []).length} = ${r3?.before?.stillThere} + ${r3?.findings?.length})`)
  const shownIds = savedStarter.slides.filter((sl) => !sl.stateOf && !sl.hidden).map((sl) => sl.id)
  ok(JSON.stringify((r3?.pictures ?? []).map((p) => p.slide)) === JSON.stringify(shownIds) && r3?.pictures?.[0]?.file === join('shots-starter', 'slide-01.png') && (r3?.pictures ?? []).every((p) => (savedStarter.slides[p.n - 1] ?? {}).id === p.slide), `pictures maps each file to its slide id and its number in the deck (${r3?.pictures?.length})`)
  // an empty app's block has no assets, so nothing is handed on from its starter deck
  const fresh = join(dir, 'Fresh.bento.html')
  copyFileSync(shell, fresh)
  writeFileSync(join(dir, 'fresh.json'), JSON.stringify({ format: 'bento/slides', compact: true, slides: [{ id: 'one', elements: [{ type: 'text', x: 96, y: 96, w: 600, html: 'New' }] }] }))
  const fr = report(run(fresh, 'fresh.json'))
  const savedFresh = JSON.parse(/<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(fresh, 'utf8'))?.[1] || '{}')
  ok(!!fr && !('assetsKept' in fr) && Object.keys(savedFresh.assets ?? {}).length === 0, `a new deck written into the empty app carries no assets (${Object.keys(savedFresh.assets ?? {}).length})`)

  console.log('\nwhat role placement lost, each entry with its fix (round 2, finding 3 and checklist)\n')
  const rolesDeck = join(dir, 'Roles.bento.html')
  copyFileSync(shell, rolesDeck)
  writeFileSync(join(dir, 'roles.json'), JSON.stringify({ format: 'bento/slides', compact: true, slides: [{ id: 'a', layout: 'title-content', elements: [
    { id: 't', role: 'title', html: 'Revenue', color: '#FF0000', fx: { step: 1 } },
    { id: 'c1', type: 'chart', role: 'body', preset: 'bar', option: { xAxis: { data: ['a', 'b'] }, series: [{ type: 'bar', data: [1, 2] }] } },
    { id: 'x', type: 'text', x: 96, y: 600, w: 400, h: 40, html: 'kept', fontSze: 3 }] }] }))
  const rr = report(run(rolesDeck, 'roles.json'))
  const codes = (rr?.findings ?? []).map((f) => f.code)
  ok(codes.includes('role-element-removed') && codes.includes('role-keys-replaced'), `loadDoc's result is read back: the removed chart and the replaced title are reported (${codes.join(', ')})`)
  const entries = [...(rr?.findings ?? []), ...(rr?.load?.dropped ?? [])]
  ok(entries.length >= 3 && entries.every((f) => typeof f.fix === 'string' && f.fix.length > 10), `every finding and every dropped entry names its fix (${entries.length} entries)`)

  console.log('\na show that opens on a hidden slide: the pictures are still the walked slides\n')
  const hiddenDeck = join(dir, 'Hidden.bento.html')
  copyFileSync(shell, hiddenDeck)
  writeFileSync(join(dir, 'hidden.json'), JSON.stringify({ format: 'bento/slides', compact: true, slides: [
    { id: 'hid', hidden: true, background: '#000000', elements: [] }, { id: 'one', background: '#FF0000', elements: [] },
    { id: 'st', stateOf: 'one', background: '#00FF00', elements: [] }, { id: 'two', background: '#0000FF', elements: [] }] }))
  const hr = report(run(hiddenDeck, 'hidden.json', 'shots-hidden'))
  const hp = pngs('shots-hidden')
  const hc = hp.length === 2 ? [await sample(join(dir, 'shots-hidden', hp[0]), [[10, 10]]), await sample(join(dir, 'shots-hidden', hp[1]), [[10, 10]])].map((x) => x.at[0]) : []
  ok(!hr?.renderFailed && hp.length === 2 && near(hc[0], [255, 0, 0]) && near(hc[1], [0, 0, 255]), `a hidden first slide and a state slide are left out: two pictures, the red slide then the blue (${JSON.stringify(hc)})`)

  console.log('\nsvg assets: the bare key with raw markup draws; the wrong forms are reported (round 3, finding 1)\n')
  const svgDeck = join(dir, 'Svg.bento.html')
  copyFileSync(shell, svgDeck)
  const MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#FF0000"/></svg>'
  const svgEl = (id, asset, x) => ({ id, type: 'svg', x, y: 200, w: 200, h: 200, asset })
  writeFileSync(join(dir, 'svg.json'), JSON.stringify({ format: 'bento/slides', compact: true,
    assets: { mark: MARK, uri: 'data:image/svg+xml;base64,' + Buffer.from(MARK).toString('base64') },
    slides: [{ id: 'a', background: '#FFFFFF', elements: [svgEl('raw', 'mark', 100), svgEl('pre', 'asset:mark', 500), svgEl('uri', 'uri', 900)] }] }))
  const sr = report(run(svgDeck, 'svg.json', 'shots-svg'))
  const svgCodes = (sr?.findings ?? []).filter((f) => f.code.startsWith('svg-')).map((f) => `${f.element}:${f.code}`).sort().join(' ')
  ok(svgCodes === 'pre:svg-asset-prefixed uri:svg-asset-not-markup', `the prefixed key and the data URI are reported, the raw markup is not (${svgCodes})`)
  const sp = pngs('shots-svg').length ? await sample(join(dir, 'shots-svg', 'slide-01.png'), [[200, 300], [600, 300]]) : { at: [] }
  ok(near(sp.at[0], [255, 0, 0]) && near(sp.at[1], [255, 255, 255]), `the bare key with raw markup draws, the prefixed key draws nothing (${JSON.stringify(sp.at)})`)

  console.log('\nan accent changed in the JSON: the copies of the old one are listed (round 3, finding 4)\n')
  const accentDeck = join(dir, 'Accent.bento.html')
  copyFileSync(shell, accentDeck)
  const OLD = '#E4572E', NEW = '#2E86E4'
  const accentDoc = (accent) => ({ format: 'bento/slides', compact: true, theme: { background: '#FFFFFF', color: '#111111', accent, fontFamily: 'Georgia, serif', chartPalette: [OLD, '#5E7699'] },
    slides: [{ id: 'a', background: '#FFFFFF', elements: [
      { id: 'bound', type: 'shape', shape: 'rect', x: 96, y: 96, w: 100, h: 100, fill: accent, themeRefs: { fill: 'accent1' } },
      { id: 'loose', type: 'shape', shape: 'rect', x: 296, y: 96, w: 100, h: 100, fill: OLD },
      { id: 'c', type: 'chart', x: 496, y: 96, w: 600, h: 400, preset: 'bar', option: { color: [OLD], xAxis: { data: ['a'] }, series: [{ type: 'bar', data: [1] }] } }] }] })
  writeFileSync(join(dir, 'accent-old.json'), JSON.stringify(accentDoc(OLD)))
  const accent1st = report(run(accentDeck, 'accent-old.json'))
  ok(!!accent1st && !(accent1st.findings ?? []).some((f) => f.code === 'stale-colour'), 'the first load changes no theme colour: no stale-colour')
  writeFileSync(join(dir, 'accent-new.json'), JSON.stringify({ ...accentDoc(NEW), slides: accentDoc(OLD).slides.map((sl) => ({ ...sl, elements: sl.elements.map((e) => (e.id === 'bound' ? { ...e, fill: NEW } : e)) })) }))
  const second = report(run(accentDeck, 'accent-new.json'))
  const staleAt = (second?.findings ?? []).filter((f) => f.code === 'stale-colour').map((f) => `${f.element ?? ''}:${f.path}`).sort().join(' ')
  ok(staleAt === ':theme.chartPalette[0] c:option.color[0] loose:fill', `the accent change lists chartPalette, the chart colour and the unbound fill, not the bound one (${staleAt})`)

  console.log('\na fourth card in a frame of component copies (round 3, finding 5)\n')
  const T = (id, x, w, html, extra) => ({ id, type: 'text', x, y: 224, w, h: 60, html, fontSize: 20, color: '#FFFFFF', align: 'left', valign: 'top', ...extra })
  const card = (n, x, comp, inRow, sizing) => { const c = (k) => ({ id: 'cmp', key: k, ...comp }); const gid = `g${n}`
    return [{ id: `card${n}`, type: 'shape', shape: 'rect', x, y: 200, w: 336, h: 300, fill: '#223344', groupId: gid, layout: { dir: 'col', gap: 12, pad: [24, 24, 24, 24] }, component: c('k0'), ...(inRow ? { parentId: 'row', sizing: { w: 'fill' } } : {}) },
      T(`head${n}`, x + 24, 288, `Heading ${n}`, { parentId: `card${n}`, groupId: gid, component: c('k1'), ...(sizing ? { sizing: { w: 'fill' } } : {}) }),
      T(`body${n}`, x + 24, 288, `Body text for card ${n}, long enough to wrap.`, { parentId: `card${n}`, groupId: gid, component: c('k2'), ...(sizing ? { sizing } : {}) })] }
  const cardsDoc = (sizing) => ({ format: 'bento/slides', compact: true, slides: [{ id: 'm', elements: card(0, 96, { main: true }, false) },
    { id: 'r', elements: [{ id: 'row', type: 'shape', shape: 'rect', x: 96, y: 200, w: 1088, h: 300, fill: 'transparent', layout: { dir: 'row', gap: 40, pad: [0, 0, 0, 0], align: 'stretch' } },
      ...[1, 2, 3, 4].flatMap((n) => card(n, 96 + (n - 1) * 376, {}, true, sizing))] }] })
  const cardsDeck = join(dir, 'Cards.bento.html')
  copyFileSync(shell, cardsDeck)
  writeFileSync(join(dir, 'cards.json'), JSON.stringify(cardsDoc()))
  const spillsOf = (r) => (r?.findings ?? []).filter((f) => f.code === 'frame-child-spills').length
  const c1 = report(run(cardsDeck, 'cards.json'))
  ok(spillsOf(c1) === 8, `four copies narrow the cards and the main's text width spills: frame-child-spills on all 8 text boxes (${spillsOf(c1)})`)
  writeFileSync(join(dir, 'cards-fixed.json'), JSON.stringify(cardsDoc({ w: 'fill', h: 'fill' })))
  const c2 = report(run(cardsDeck, 'cards-fixed.json'))
  ok(spillsOf(c2) === 0 && !(c2?.findings ?? []).some((f) => f.code === 'text-overflow'), `sizing fill on the copies' text, as design-system.md says: no spill, no overflow (${(c2?.findings ?? []).map((f) => f.code).join(', ') || 'none'})`)

  console.log('\na deck the app does not open in time, and a compact block followed through (FU-63 round 1, findings 3 and 4)\n')
  const noApp = join(dir, 'NoApp.bento.html')
  writeFileSync(noApp, '<html><script type="application/bento+json" id="bento-doc"></script></html>')
  const slow = spawnSync(process.execPath, [DRIVE, noApp], { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_PATH: nodePath, TIMEOUT: '3' }, timeout: 60000 })
  let slowE = null
  try { slowE = JSON.parse(slow.stderr.trim()) } catch { /* below */ }
  ok(slow.status === 1 && /did not finish opening .* within 3 s/.test(slowE?.error ?? '') && /TIMEOUT=90/.test(slowE?.fix ?? '') && /layouts entry without "elements"/.test(slowE?.fix ?? ''), `a deck the app does not open in time gets its own fix (${slowE?.error ?? slow.stderr.slice(0, 120)})`)
  // a compact block: do what inspect.mjs says, and drive.cjs takes it
  const compactJson = JSON.stringify({ format: 'bento/slides', compact: true, slides: [{ id: 'one', elements: [{ type: 'text', x: 96, y: 96, w: 600, html: 'Saved in full' }] }] })
  const compactDeck = join(dir, 'CompactBlock.bento.html')
  writeFileSync(compactDeck, readFileSync(shell, 'utf8').replace(/(<script[^>]*\bid="bento-doc"[^>]*>)[\s\S]*?(<\/script>)/, (m, a, b) => a + compactJson + b))
  const said = spawnSync(process.execPath, [join(root, 'plugins/bento-slides/skills/bento-slides/scripts/inspect.mjs'), compactDeck], { encoding: 'utf8' })
  let saidE = null
  try { saidE = JSON.parse(said.stderr.trim()) } catch { /* below */ }
  ok(/copy the empty app \(assets\/Bento_Slides\.bento\.html\) to a new name and run node drive\.cjs that-copy\.bento\.html doc\.json/.test(saidE?.fix ?? ''), 'inspect.mjs says: copy the empty app and load the block\'s JSON into it with drive.cjs')
  writeFileSync(join(dir, 'from-block.json'), compactJson)
  copyFileSync(shell, join(dir, 'that-copy.bento.html'))
  const followed = report(run('that-copy.bento.html', 'from-block.json'))
  const savedCopy = JSON.parse(/<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(join(dir, 'that-copy.bento.html'), 'utf8'))?.[1] || '{}')
  ok(!!followed && !savedCopy.compact && savedCopy.slides?.[0]?.elements?.[0]?.html === 'Saved in full', 'following that advice saves the deck in full form')

  console.log('\na text child is measured at the width written, not the one the frame gives it (frames.md)\n')
  const narrowDeck = join(dir, 'Narrow.bento.html')
  copyFileSync(shell, narrowDeck)
  writeFileSync(join(dir, 'narrow.json'), JSON.stringify({ format: 'bento/slides', compact: true, slides: [{ id: 'a', elements: [
    { id: 'col', type: 'shape', shape: 'rect', x: 96, y: 96, w: 300, h: 400, fill: '#EEEEEE', layout: { dir: 'col', gap: 8, pad: [20, 20, 20, 20], align: 'stretch' } },
    { id: 't', type: 'text', w: 600, parentId: 'col', html: 'A long sentence that fits on one line at six hundred pixels wide.', fontSize: 20, align: 'left', valign: 'top' }] }] }))
  const nr = report(run(narrowDeck, 'narrow.json'))
  ok((nr?.findings ?? []).some((f) => f.code === 'text-overflow' && f.element === 't'), `a text child drafted at 600 px in a 260 px column overflows, as frames.md says (${(nr?.findings ?? []).map((f) => f.code).join(', ')})`)

  console.log('\na doc.json the app\'s loadDoc stops on, named in one line (FU-63 round 2, finding 2)\n')
  // the app throws on role-placed text whose html is not a string (FU-72); drive.cjs names the elements, without the page's stack
  const stopDeck = join(dir, 'Stops.bento.html')
  copyFileSync(shell, stopDeck)
  const shellBefore = readFileSync(stopDeck, 'utf8')
  writeFileSync(join(dir, 'stops.json'), JSON.stringify({ format: 'bento/slides', compact: true, slides: [{ layout: 'title', elements: [{ role: 'title', html: null }, { id: 'sub', role: 'subtitle', html: 7 }] }] }))
  const stop = run(stopDeck, 'stops.json')
  let stopE = null
  try { stopE = JSON.parse(stop.stderr.trim()) } catch { /* below */ }
  ok(stop.status === 1 && stop.stderr.trim().split('\n').length === 1 && !/\s+at /.test(stop.stderr) && /slides\[0\]\.elements\[0\] \(role "title"\) has "html": null, not a string; slides\[0\]\.elements\[1\] \("sub", role "subtitle"\) has "html": 7, not a string/.test(stopE?.error ?? '')
    && /Write "html" \(and "md"\) as a string/.test(stopE?.fix ?? '') && readFileSync(stopDeck, 'utf8') === shellBefore, `one {error, fix} line naming each element and path, no stack, the deck unchanged (${(stopE?.error ?? stop.stderr).slice(0, 160)})`)
} finally {
  if (browser) await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
