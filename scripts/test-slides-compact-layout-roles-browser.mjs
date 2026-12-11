// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// Layout and role never drop content; the four layouts decks are made of (AI-09).
// In the packaged shell, with real input for the editor paths.
//
// Compact input through window.bento.loadDoc: on the two-column layout an
// unknown role written before the named columns keeps all four texts, LEFT in
// the left column and RIGHT in the right one (measured on the canvas), and
// `right` before `left` no longer swaps them. Two `body` elements fill both
// columns; an image with an unknown role gets one truthful note. The stats
// layout without its third stat closes up: the two items fill the row on the
// canvas. Then the
// editor: the New-slide picker lists Statistics, Big number, Timeline and
// Chart + figures, and a Timeline inserted by clicks wears the deck's colours;
// Apply layout (clicks) puts a slide's chart into the chart slot of Chart +
// figures, applying Title + content after that keeps the chart, and two undos
// take both back. Stats are drawn in the text colour, readable on the slide.
// Then the agent-deck fixture of the four layouts in the editor's own font:
// every text inside its box, every number on one line; the same for realistic
// figures ("€482,900", "1,234,567", "99.97%", "−12.5%") and two-line step
// labels in the bundled faces and the common fallbacks, on light and dark
// decks. A second stat1 stacks under the first, above its label. On a dark
// deck the picker previews the four in the deck's colours; one real
// double-click types into a slot inside their frames (and still only steps
// into a frame holding plain text); and Apply layout from Statistics to Quote
// leaves no stale bg1 binding, after save and reopen too.
//
// The network is closed: http(s) aborted, WebSockets answered by a closed mock.
//
// Run: (cd slides && npm run build:single) && node scripts/test-slides-compact-layout-roles-browser.mjs
import { mkdtempSync, readFileSync, writeFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

let checks = 0
let failures = 0
function ok(cond, msg) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}

const shellPath = fileURLToPath(new URL('../slides/dist-single/Bento_Slides.bento.html', import.meta.url))
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'bento-layout-roles-')))
const fixture = join(scratch, 'fixture.bento.html')
writeFileSync(fixture, readFileSync(shellPath, 'utf8'))

const BG = '#101820', INK = '#F5F7FA', ACCENT = '#FF9E8A'
const deck = {
  compact: true,
  theme: { background: BG, color: INK, accent: ACCENT },
  slides: [
    { id: 'cols', layout: 'two-col', elements: [
      { role: 'title', html: 'TITLE' }, { role: 'kicker', html: 'KICKER' }, { role: 'left', html: 'LEFT' }, { role: 'right', html: 'RIGHT' }] },
    { id: 'swap', layout: 'two-col', elements: [{ role: 'right', html: 'RIGHT2' }, { role: 'left', html: 'LEFT2' }] },
    { id: 'stats', layout: 'stats', elements: [
      { role: 'title', html: 'Two numbers' }, { role: 'stat1', html: '40%' }, { role: 'label1', html: 'faster' }, { role: 'stat2', html: '3×' }, { role: 'label2', html: 'reach' }] },
    { id: 'raw', elements: [
      { type: 'text', role: 'title', x: 96, y: 40, w: 600, h: 60, html: 'Growth' },
      { id: 'mychart', type: 'chart', role: 'chart', x: 700, y: 300, w: 400, h: 300,
        option: { xAxis: { type: 'category', data: ['a', 'b', 'c'] }, yAxis: { type: 'value' }, series: [{ type: 'bar', data: [3, 5, 8] }] } },
      { type: 'text', role: 'stat1', x: 96, y: 500, w: 300, h: 80, html: '+58%' }] },
    { id: 'bodies', layout: 'two-col', elements: [{ role: 'title', html: 'T3' }, { role: 'body', html: 'BODY1' }, { role: 'body', html: 'BODY2' }] },
    { id: 'pic', layout: 'title-body', elements: [{ role: 'title', html: 'T4' }, { type: 'image', role: 'aside', src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }] },
  ],
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  await ctx.route(/^https?:/, (r) => r.abort())
  await ctx.routeWebSocket(/.*/, (ws) => ws.close())
  await ctx.addInitScript(() => { try { localStorage.setItem('bento-offline', 'on') } catch {} })
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('file://' + fixture)
  await p.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'), null, { timeout: 30000 })
  await p.waitForTimeout(500)
  const doc = () => p.evaluate(() => window.bento.doc)
  const thumb = async (i) => { await p.locator('.ed-sidebar .ed-thumb').nth(i).click(); await p.waitForTimeout(300) }
  const rect = (id) => p.evaluate((id) => { const n = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left, r: r.right, y: r.top, w: r.width, text: n.textContent } }, id)

  console.log('\nnothing you wrote is lost\n')
  const report = await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify(deck))
  await p.waitForTimeout(600)
  ok(!!report && report.compact, 'the compact deck loads')
  const notes = report.dropped.map((d) => d.reason)
  ok(notes.length === 2 && /^layout: no `kicker` slot in layout `layout-two-col` \(its roles: title, body, left, right\)/.test(notes[0]), `the first note is the unknown kicker, naming the layout's roles (${notes[0]})`)
  ok(/^layout: no `aside` slot in layout `layout-title-content` \(its roles: title, body\), and an image element cannot fill the body slot; placed at the default frame$/.test(notes[1] ?? ''), `an image with an unknown role gets ONE note, and it says the default frame (${notes.slice(1).join(' | ')})`)
  const d0 = await doc()
  const texts = d0.slides[0].elements.filter((e) => e.type === 'text' && e.html).map((e) => e.html)
  ok(['TITLE', 'KICKER', 'LEFT', 'RIGHT'].every((h) => texts.filter((x) => x === h).length === 1), `all four texts are on the slide once each (${texts.join(', ')})`)
  await thumb(0)
  const left = await rect('l2c-left'), right = await rect('l2c-right')
  ok(left?.text === 'LEFT' && right?.text === 'RIGHT' && right.x > left.r, `on the canvas LEFT is drawn in the left column and RIGHT in the right one (${left?.text} at ${Math.round(left?.x)}, ${right?.text} at ${Math.round(right?.x)})`)
  await thumb(1)
  const l2 = await rect('l2c-left'), r2 = await rect('l2c-right')
  ok(l2?.text === 'LEFT2' && r2?.text === 'RIGHT2', '`right` written before `left`: still RIGHT on the right')
  await thumb(4)
  const b1 = await rect('l2c-left'), b2 = await rect('l2c-right')
  ok(b1?.text === 'BODY1' && b2?.text === 'BODY2' && b2.x > b1.r, `two \`body\` elements: the second is drawn in the right column (${b1?.text} | ${b2?.text})`)
  const pic = (await doc()).slides[5].elements.find((e) => e.type === 'image')
  ok(!!pic && !String(pic.id).startsWith('ltc-'), 'the image with an unknown role is on its slide, at its own frame')

  console.log('\nthe stats layout closes up\n')
  await thumb(2)
  const row = await rect('lst-row'), i1 = await rect('lst-item1'), i2 = await rect('lst-item2')
  ok(!!row && !!i2 && Math.abs(i2.r - row.r) < 2 && Math.abs(i1.w - i2.w) < 2 && !(await rect('lst-item3')), `two stats fill the row on the canvas, no hole where the third would be (row right ${Math.round(row?.r)}, item 2 right ${Math.round(i2?.r)})`)
  const statColor = await p.evaluate(() => { const n = document.querySelector('.ed-stage-scale [data-el-id="lst-stat1"]'); const leaf = n && [...n.querySelectorAll('*')].find((x) => x.textContent === '40%' && !x.children.length); return leaf ? getComputedStyle(leaf).color : null })
  ok(statColor === 'rgb(245, 247, 250)', `the stat is drawn in the deck's text colour, readable on its background (${statColor})`)

  console.log('\nthe picker (real input)\n')
  await p.locator('.ed-sidebar .ed-add-slide').click(); await p.waitForTimeout(300)
  const names = await p.$$eval('.ed-layoutpick-name', (ns) => ns.map((n) => n.textContent))
  ok(['Statistics', 'Big number', 'Timeline', 'Chart + figures'].every((n) => names.includes(n)), `the New-slide picker lists the four new layouts (${names.join(', ')})`)
  await p.locator('.ed-layoutpick-item', { hasText: 'Timeline' }).click(); await p.waitForTimeout(400)
  const d1 = await doc()
  const last = d1.slides[d1.slides.length - 1]
  const title = last.elements.find((e) => e.id === 'ltl-title'), tick = last.elements.find((e) => e.id === 'ltl-tick1')
  ok(last.elements.some((e) => e.id === 'ltl-stepbody4'), 'a Timeline slide is inserted at the end with its four steps')
  ok(last.background === BG && last.themeRefs?.background === 'bg1' && title?.color === INK && tick?.fill === ACCENT, `it wears the deck's colours at once (background ${last.background}, title ${title?.color}, tick ${tick?.fill})`)

  console.log('\nApply layout (real input)\n')
  await thumb(3)
  await p.keyboard.press('Escape'); await p.waitForTimeout(200)
  const applyBtn = p.locator('.ed-props button', { hasText: 'Apply layout' })
  // the Layout section starts folded: open it as a person would
  if (!(await applyBtn.isVisible())) { await p.locator('.ed-props .ed-section', { hasText: /^Layout$/ }).first().click(); await p.waitForTimeout(250) }
  await applyBtn.click(); await p.waitForTimeout(300)
  await p.locator('.ed-layoutpick-item', { hasText: 'Chart + figures' }).click(); await p.waitForTimeout(500)
  const d2 = await doc()
  const applied = d2.slides[3].elements
  const slot = applied.find((e) => e.id === 'lcf-chart')
  ok(slot?.type === 'chart' && !applied.some((e) => e.id === 'mychart') && slot.option?.series?.[0]?.data?.join() === '3,5,8', 'the slide\'s chart now IS the chart slot (its data kept), not a copy beside it')
  ok(applied.find((e) => e.id === 'lcf-title')?.html === 'Growth' && applied.find((e) => e.id === 'lcf-stat1')?.html === '+58%', 'the title and the stat moved into their slots')
  const chartBox = await rect('lcf-chart'), stage = await p.evaluate(() => { const r = document.querySelector('.ed-stage-scale').getBoundingClientRect(); return { x: r.left, w: r.width } })
  const scale = stage.w / d2.size.width
  ok(!!chartBox && Math.abs((chartBox.x - stage.x) / scale - slot.x) < 3, `the chart is drawn on the slot's frame (x ${Math.round((chartBox?.x - stage.x) / scale)} vs ${slot?.x})`)
  // another layout afterwards keeps the chart (it carries the chart slot's id now)
  if (!(await applyBtn.isVisible())) { await p.locator('.ed-props .ed-section', { hasText: /^Layout$/ }).first().click(); await p.waitForTimeout(250) }
  await applyBtn.click(); await p.waitForTimeout(300)
  await p.locator('.ed-layoutpick-item', { hasText: 'Title + content' }).click(); await p.waitForTimeout(500)
  const again = (await doc()).slides[3].elements
  ok(again.filter((e) => e.type === 'chart').length === 1 && again.find((e) => e.type === 'chart')?.option?.series?.[0]?.data?.join() === '3,5,8' && again.find((e) => e.id === 'ltc-title')?.html === 'Growth', `Apply layout → Title + content afterwards keeps the chart (${again.map((e) => e.id).join(', ')})`)
  await p.evaluate(() => window.bento.undo()); await p.waitForTimeout(300)
  await p.evaluate(() => window.bento.undo()); await p.waitForTimeout(300)
  ok((await doc()).slides[3].elements.some((e) => e.id === 'mychart'), 'two undos put the slide back')

  console.log('\nthe sample deck fits its slots, in the editor\'s own font\n')
  // the agent-deck fixture of the four layouts, on a 1280×720 deck with no font
  // of its own: every text is drawn inside its box, and a number is never
  // broken across lines ("99.97%" in the statistics row used to wrap to
  // "99.97" over "%" and climb out of its box)
  const sample = readFileSync(fileURLToPath(new URL('./fixtures/agent-decks/stats-timeline.json', import.meta.url)), 'utf8')
  await p.evaluate((j) => window.bento.loadDoc(j), sample); await p.waitForTimeout(600)
  const sd = await doc()
  // every text box on the canvas: is its text inside the box, on how many lines
  const boxesNow = () => p.evaluate(() => [...document.querySelectorAll('.ed-stage-scale [data-el-id]')].filter((n) => n.textContent.trim() && n.querySelector('div')).map((n) => {
    const box = n.getBoundingClientRect(), inner = n.querySelector('div').getBoundingClientRect()
    const tops = new Set(), w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT)
    let right = -Infinity, left = Infinity
    for (let t; (t = w.nextNode());) { if (!t.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(t); for (const q of r.getClientRects()) { tops.add(Math.round(q.top)); right = Math.max(right, q.right); left = Math.min(left, q.left) } }
    return { id: n.dataset.elId, text: n.textContent, inside: inner.top >= box.top - 1 && inner.bottom <= box.bottom + 1 && right <= box.right + 1 && left >= box.left - 1, lines: tops.size, top: box.top, bottom: box.bottom, left: box.left, right: box.right }
  }))
  for (let i = 0; i < sd.slides.length; i++) {
    await thumb(i)
    const boxes = await boxesNow()
    const out = boxes.filter((b) => !b.inside).map((b) => b.id)
    const broken = boxes.filter((b) => /stat\d|figure/.test(b.id) && b.lines > 1).map((b) => b.id)
    ok(boxes.length > 0 && !out.length && !broken.length, `${sd.slides[i].id}: all ${boxes.length} texts inside their boxes, every number on one line${out.length ? ` (outside: ${out.join(', ')})` : ''}${broken.length ? ` (broken: ${broken.join(', ')})` : ''}`)
  }

  console.log('\nrealistic figures fit, in the bundled faces and the common fallbacks\n')
  // "€482,900" used to break into "€482,90" over "0" in the Statistics row,
  // and a two-line Timeline label climbed 6–8 px out of its step box
  const FACES = ['', "'Instrument Sans', sans-serif", 'Fraunces, serif', "'DejaVu Sans', sans-serif", "'Liberation Sans', Arial, sans-serif", 'Inter, sans-serif']
  const chartOpt = { xAxis: { type: 'category', data: ['a', 'b'] }, yAxis: { type: 'value' }, series: [{ type: 'bar', data: [1, 2] }] }
  const real = (face, dark) => ({
    compact: true,
    theme: { ...(face ? { fontFamily: face } : {}), ...(dark ? { background: '#0F1720', color: '#F5F7FA', accent: '#5CC8A0' } : {}) },
    fonts: [{ family: 'Fraunces', asset: 'builtin:fraunces-900', weight: '900' }, { family: 'Instrument Sans', asset: 'builtin:instrument-sans', weight: '400 700' }],
    slides: [
      { id: 'money', layout: 'stats', elements: [{ role: 'title', html: 'Quarter' }, { role: 'stat1', html: '€482,900' }, { role: 'label1', html: 'revenue' }, { role: 'stat2', html: '1,234,567' }, { role: 'label2', html: 'downloads' }, { role: 'stat3', html: '99.97%' }, { role: 'label3', html: 'uptime' }] },
      { id: 'down', layout: 'stats', elements: [{ role: 'title', html: 'Costs' }, { role: 'stat1', html: '−12.5%' }, { role: 'label1', html: 'cost per seat' }, { role: 'stat2', html: '$12.4M' }, { role: 'label2', html: 'saved' }, { role: 'stat3', html: '100,000' }, { role: 'label3', html: 'seats' }] },
      { id: 'road', layout: 'timeline', elements: [{ role: 'title', html: 'Roadmap' }, { role: 'step1', html: 'Open beta for every team' }, { role: 'stepbody1', html: 'Everyone' }, { role: 'step2', html: 'Private beta in Europe' }, { role: 'stepbody2', html: 'Ten teams' }, { role: 'step3', html: 'Public launch' }, { role: 'stepbody3', html: 'Press' }, { role: 'step4', html: 'Q4' }, { role: 'stepbody4', html: 'Review' }] },
      { id: 'cf', layout: 'chart-figures', elements: [{ role: 'title', html: 'Growth' }, { type: 'chart', role: 'chart', option: chartOpt }, { role: 'stat1', html: '€482,900' }, { role: 'label1', html: 'revenue' }, { role: 'stat2', html: '1,234,567' }, { role: 'label2', html: 'downloads' }, { role: 'stat3', html: '−12.5%' }, { role: 'label3', html: 'churn' }] },
      { id: 'hero', layout: 'big-number', elements: [{ role: 'kicker', html: 'DOWNLOADS' }, { role: 'figure', html: '1,234,567' }, { role: 'caption', html: 'in the first year' }] },
    ],
  })
  for (const [fi, face] of FACES.entries()) {
    await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify(real(face, fi % 2 === 1)))
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500)
    const rd = await doc()
    const bad = []
    let figures = 0, steps = 0
    for (let i = 0; i < rd.slides.length; i++) {
      await thumb(i)
      for (const b of await boxesNow()) {
        if (!b.inside) bad.push(`${rd.slides[i].id}/${b.id} "${b.text}" outside its box`)
        if (/stat\d|figure/.test(b.id)) { figures++; if (b.lines !== 1) bad.push(`${rd.slides[i].id}/${b.id} "${b.text}" on ${b.lines} lines`) }
        if (/ltl-step\d$/.test(b.id) && b.text.length > 15) { steps++; if (b.lines !== 2) bad.push(`${b.id} "${b.text}" on ${b.lines} lines (two expected)`) }
      }
    }
    ok(figures === 10 && steps === 2 && !bad.length, `${face || 'the default font stack'} (${fi % 2 ? 'dark' : 'light'} deck): all ${figures} figures on one line and inside their boxes, both two-line step labels inside theirs${bad.length ? ' — ' + bad.join('; ') : ''}`)
  }

  console.log('\na second figure for one slot stacks inside its item\n')
  await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify({ compact: true, slides: [{ id: 'two1', layout: 'chart-figures', elements: [
    { role: 'title', html: 'T' }, { role: 'stat1', html: '1' }, { role: 'label1', html: 'L1' }, { role: 'stat1', html: '2' }, { role: 'stat2', html: 'S2' }, { role: 'label2', html: 'L2' }] }] }))
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500)
  await thumb(0)
  const [s1, s12, l1, it1] = [await rect('lcf-stat1'), await rect('lcf-stat1-2'), await rect('lcf-label1'), await rect('lcf-item1')]
  const sb = async (id) => p.evaluate((id) => { const r = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`).getBoundingClientRect(); return { top: r.top, bottom: r.bottom } }, id)
  const [y1, y12, yl1] = [await sb('lcf-stat1'), await sb('lcf-stat1-2'), await sb('lcf-label1')]
  ok(s1?.text === '1' && s12?.text === '2' && l1?.text === 'L1' && y1.bottom <= y12.top + 1 && y12.bottom <= yl1.top + 1 && Math.abs(s12.x - it1.x) < 2, `"1", then "2", then "L1", top to bottom in the first item, none overlapping (tops ${Math.round(y1.top)}, ${Math.round(y12.top)}, ${Math.round(yl1.top)}; was 1 / L1 / 2)`)

  console.log('\nthe picker previews and inserts in the deck\'s colours; one double-click types into a slot (real input)\n')
  const DARK = { compact: true, theme: { background: '#101820', color: '#F5F7FA', accent: '#FF9E8A' }, slides: [{ id: 'first', layout: 'title', elements: [{ role: 'title', html: 'Dark deck' }] },
    { id: 'framed', elements: [
      { id: 'fr', type: 'shape', shape: 'rect', x: 100, y: 100, w: 500, h: 300, fill: 'transparent', layout: { dir: 'col', gap: 10, pad: [10, 10, 10, 10], align: 'stretch' } },
      { id: 'plain', type: 'text', parentId: 'fr', x: 110, y: 110, w: 480, h: 80, html: 'Plain text in a frame' }] }] }
  await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify(DARK)); await p.waitForTimeout(500)
  await thumb(0)
  await p.locator('.ed-sidebar .ed-add-slide').click(); await p.waitForTimeout(300)
  const previews = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.ed-layoutpick-item')].map((it) => {
    const surface = it.querySelector('.bento-thumb-surface > *')
    const title = it.querySelector('[data-el-id$="-title"] .bento-text-inner, [data-el-id="lbn-figure"] .bento-text-inner')
    return [it.querySelector('.ed-layoutpick-name').textContent, { bg: surface && getComputedStyle(surface).backgroundColor, ink: title && getComputedStyle(title).color }]
  })))
  const four = ['Statistics', 'Big number', 'Timeline', 'Chart + figures']
  ok(four.every((n) => previews[n]?.bg === 'rgb(16, 24, 32)' && previews[n]?.ink === 'rgb(245, 247, 250)'), `on a dark deck the four previews are drawn in the deck's colours, as inserting gives (${four.map((n) => `${n}: ${previews[n]?.bg} / ${previews[n]?.ink}`).join('; ')})`)
  await p.keyboard.press('Escape'); await p.mouse.click(5, 500); await p.waitForTimeout(200)
  await p.locator('.ed-layoutpick').evaluate((n) => n.remove()).catch(() => {})
  const editing = () => p.evaluate(() => !!document.querySelector('.ed-stage-scale [contenteditable="true"]'))
  const dbl = async (id) => { const b = await p.locator(`.ed-stage-scale [data-el-id="${id}"]`).boundingBox(); await p.mouse.dblclick(b.x + Math.min(40, b.width / 2), b.y + b.height / 2); await p.waitForTimeout(250) }
  const typed = {}
  for (const [layoutName, slot, text] of [['Statistics', 'lst-stat1', '€482,900'], ['Timeline', 'ltl-step1', 'Private beta in Europe'], ['Big number', 'lbn-figure', '1,234,567'], ['Chart + figures', 'lcf-stat2', '−12.5%']]) {
    await p.locator('.ed-sidebar .ed-add-slide').click(); await p.waitForTimeout(300)
    await p.locator('.ed-layoutpick-item', { hasText: layoutName }).click(); await p.waitForTimeout(500)
    await p.mouse.click(5, 500); await p.waitForTimeout(150) // nothing selected
    const before = (await doc()).slides.at(-1) // inserted at the end
    await dbl(slot)
    const opened = await editing()
    if (opened) { await p.keyboard.type(text); await p.keyboard.press('Escape'); await p.waitForTimeout(300) }
    const d = await doc()
    const sl = d.slides[d.slides.length - 1]
    const el = sl.elements.find((e) => e.id === slot)
    const b = (await boxesNow()).find((x) => x.id === slot)
    typed[layoutName] = { opened, html: el?.html, b, h0: before.elements.find((e) => e.id === slot)?.h, h: el?.h }
  }
  ok(four.every((n) => typed[n].opened && typed[n].html), `one double-click opens a slot inside the frames of every new layout, and typing fills it (${four.map((n) => `${n}: ${typed[n].opened ? 'editing' : 'not editing'}, "${typed[n].html ?? ''}"`).join('; ')})`)
  const tl1 = typed.Timeline
  ok(tl1.html === 'Private beta in Europe' && tl1.b?.lines === 2 && tl1.b?.inside && tl1.h === tl1.h0, `a two-line label typed into a Timeline step fits the step box at the layout's own height (${tl1.b?.lines} lines, inside: ${tl1.b?.inside}, h ${tl1.h0} → ${tl1.h})`)
  const st1 = typed.Statistics
  ok(st1.html === '€482,900' && st1.b?.lines === 1 && st1.b?.inside, `"€482,900" typed into Statistics stays on one line, inside its box (${st1.b?.lines} lines)`)
  // a frame's other content still steps in one level per double-click
  await thumb(1)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const pb = await p.locator('.ed-stage-scale [data-el-id="plain"]').boundingBox()
  await p.mouse.click(pb.x + 30, pb.y + pb.height / 2); await p.waitForTimeout(250)
  const selFirst = await p.evaluate(() => window.bento.selection.join())
  await dbl('plain')
  const selAfter = await p.evaluate(() => window.bento.selection.join()), openedPlain = await editing()
  ok(selFirst === 'fr' && selAfter === 'plain' && !openedPlain, `plain text in a frame: a click picks the frame, a double-click steps in to the text without opening it, as before (${selFirst} → ${selAfter}, editing: ${openedPlain})`)
  await p.keyboard.press('Escape')

  console.log('\nApply layout takes the background binding with the background\n')
  // Statistics is bound to bg1; Quote is not, and leaves its white with no binding
  await p.locator('.ed-sidebar .ed-add-slide').click(); await p.waitForTimeout(300)
  await p.locator('.ed-layoutpick-item', { hasText: 'Statistics' }).click(); await p.waitForTimeout(500)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const nStats = (await doc()).slides.length - 1
  ok((await doc()).slides[nStats].themeRefs?.background === 'bg1', 'a Statistics slide is bound to bg1')
  if (!(await applyBtn.isVisible())) { await p.locator('.ed-props .ed-section', { hasText: /^Layout$/ }).first().click(); await p.waitForTimeout(250) }
  await applyBtn.click(); await p.waitForTimeout(300)
  await p.locator('.ed-layoutpick-item', { hasText: 'Quote' }).click(); await p.waitForTimeout(500)
  const quote = (await doc()).slides[nStats]
  const quoteBg = await p.evaluate(() => window.bento.doc.layouts?.find((l) => l.id === 'layout-quote')?.background ?? null)
  ok(!quote.themeRefs?.background && quote.background.toUpperCase() === (quoteBg ?? '#FFFFFF').toUpperCase(), `Statistics → Quote: the slide takes Quote's background and no stale bg1 binding (${quote.background}, refs ${JSON.stringify(quote.themeRefs ?? {})})`)
  const savedQ = join(scratch, 'quote.bento.html')
  writeFileSync(savedQ, await p.evaluate(() => window.bento.serialize()))
  const rq = await ctx.newPage()
  await rq.goto('file://' + savedQ)
  await rq.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'), null, { timeout: 30000 })
  await rq.waitForTimeout(500)
  const back = await rq.evaluate((i) => window.bento.doc.slides[i], nStats)
  await rq.locator('.ed-sidebar .ed-thumb').nth(nStats).click(); await rq.waitForTimeout(300)
  const drawn = await rq.evaluate(() => getComputedStyle(document.querySelector('.ed-stage-scale .bento-slide')).backgroundColor)
  ok(back.background === quote.background && !back.themeRefs?.background && drawn === 'rgb(255, 255, 255)', `after save and reopen it is still ${back.background}, unbound, and drawn white (${drawn}; turned dark again before)`)
  await rq.close()
  console.log('\nthe editor\'s Apply layout keeps the right column right (real input)\n')
  // a Two columns slide: type the right column, delete the empty left
  // placeholder, apply Two columns again — the text used to move left
  await p.locator('.ed-sidebar .ed-add-slide').click(); await p.waitForTimeout(300)
  await p.locator('.ed-layoutpick-item', { hasText: 'Two columns' }).click(); await p.waitForTimeout(500)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const boxOf = async (id) => p.locator(`.ed-stage-scale [data-el-id="${id}"]`).boundingBox()
  const rb = await boxOf('l2c-right')
  await p.mouse.dblclick(rb.x + 40, rb.y + 30); await p.waitForTimeout(250)
  await p.keyboard.type('Cons'); await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const lb = await boxOf('l2c-left')
  await p.mouse.click(lb.x + 40, lb.y + 30); await p.waitForTimeout(250)
  await p.keyboard.press('Delete'); await p.waitForTimeout(300)
  const lastSlide = () => doc().then((d) => d.slides[d.slides.length - 1])
  const deleted = await lastSlide()
  ok(!deleted.elements.some((e) => e.id === 'l2c-left') && deleted.elements.find((e) => e.id === 'l2c-right')?.html === 'Cons', 'the right column holds "Cons" and the left placeholder is deleted')
  const applyBtn2 = p.locator('.ed-props button', { hasText: 'Apply layout' })
  if (!(await applyBtn2.isVisible())) { await p.locator('.ed-props .ed-section', { hasText: /^Layout$/ }).first().click(); await p.waitForTimeout(250) }
  await applyBtn2.click(); await p.waitForTimeout(300)
  await p.locator('.ed-layoutpick-item', { hasText: 'Two columns' }).click(); await p.waitForTimeout(500)
  const again2 = await lastSlide()
  const cons = await rect('l2c-right'), leftNow = await rect('l2c-left')
  ok(again2.elements.find((e) => e.id === 'l2c-right')?.html === 'Cons' && !again2.elements.find((e) => e.id === 'l2c-left')?.html && cons?.text === 'Cons' && cons.x > leftNow?.r,
    `Apply layout → Two columns again: "Cons" stays in the right column, drawn right of the left one (right ${again2.elements.find((e) => e.id === 'l2c-right')?.html || '(empty)'}, left ${again2.elements.find((e) => e.id === 'l2c-left')?.html || '(empty)'})`)

  console.log('\nthe Big number prompt fits one line in wide faces; its kicker opens in one double-click (real input)\n')
  // "Big number" at 200 px wrapped in DejaVu Serif and DejaVu Sans, spilled
  // over the kicker and caption, and a double-click on the kicker opened the figure
  const editingId = () => p.evaluate(() => document.querySelector('.ed-stage-scale [contenteditable="true"]')?.closest('[data-el-id]')?.dataset.elId ?? null)
  const linesOf = (sel) => p.evaluate((sel) => { const n = document.querySelector(sel); if (!n) return null; const tops = new Set(); const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); for (let t; (t = w.nextNode());) { if (!t.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(t); for (const q of r.getClientRects()) tops.add(Math.round(q.top)) } const b = n.getBoundingClientRect(), i = n.querySelector('div').getBoundingClientRect(); return { lines: tops.size, inside: i.top >= b.top - 1 && i.bottom <= b.bottom + 1 && i.left >= b.left - 1 && i.right <= b.right + 1, text: n.textContent } }, sel)
  for (const face of ["'DejaVu Serif', serif", "'DejaVu Sans', sans-serif", 'Fraunces, serif', 'Inter, sans-serif']) for (const size of [{ width: 1280, height: 720 }, { width: 1024, height: 768 }]) {
    await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify({ compact: true, size, theme: { fontFamily: face }, fonts: [{ family: 'Fraunces', asset: 'builtin:fraunces-900', weight: '900' }], slides: [{ layout: 'title', elements: [{ role: 'title', html: 'Deck' }] }] }))
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400)
    await thumb(0)
    await p.locator('.ed-sidebar .ed-add-slide').click(); await p.waitForTimeout(300)
    const prev = await p.evaluate(() => { const it = [...document.querySelectorAll('.ed-layoutpick-item')].find((x) => x.querySelector('.ed-layoutpick-name').textContent === 'Big number'); const n = it?.querySelector('[data-el-id="lbn-figure"]'); if (!n) return null; const tops = new Set(); const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); for (let t; (t = w.nextNode());) { const r = document.createRange(); r.selectNodeContents(t); for (const q of r.getClientRects()) tops.add(Math.round(q.top)) } return tops.size })
    await p.locator('.ed-layoutpick-item', { hasText: 'Big number' }).click(); await p.waitForTimeout(500)
    await p.mouse.click(5, 500); await p.waitForTimeout(150)
    const fig = await linesOf('.ed-stage-scale [data-el-id="lbn-figure"]')
    await dbl('lbn-kicker')
    const opened = await editingId()
    if (opened) { await p.keyboard.type('KICK'); await p.keyboard.press('Escape'); await p.waitForTimeout(250) }
    const kick = (await doc()).slides.at(-1).elements.find((e) => e.id === 'lbn-kicker')?.html
    ok(prev === 1 && fig?.lines === 1 && fig.inside && opened === 'lbn-kicker' && kick === 'KICK',
      `${face} at ${size.width}×${size.height}: the figure prompt "${fig?.text}" is one line in the picker (${prev}) and on the slide (${fig?.lines}, inside: ${fig?.inside}); one double-click on the kicker opens the kicker (${opened}) and typing fills it`)
  }

  console.log('\nframes the person built step in one level per double-click, as before (real input)\n')
  // a frame the person makes with Shift+A around typed layout texts (they keep
  // their prompt field), and a frame of their own inside a group: neither is
  // the layout's, so the one-double-click shortcut must not apply
  await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify({ compact: true, slides: [{ layout: 'title', elements: [{ role: 'title', html: 'Deck' }] },
    { id: 'grouped', elements: [
      { id: 'myfr', type: 'shape', shape: 'rect', x: 100, y: 100, w: 500, h: 300, fill: 'transparent', groupId: 'g1', layout: { dir: 'col', gap: 10, pad: [10, 10, 10, 10], align: 'stretch' } },
      { id: 'mytx', type: 'text', parentId: 'myfr', x: 110, y: 110, w: 480, h: 80, html: '', placeholder: 'Type here' },
      { id: 'mybox', type: 'shape', shape: 'rect', x: 700, y: 100, w: 200, h: 200, fill: '#88AACC', groupId: 'g1' }] }] }))
  await p.waitForTimeout(500)
  await thumb(0)
  await p.locator('.ed-sidebar .ed-add-slide').click(); await p.waitForTimeout(300)
  await p.locator('.ed-layoutpick-item', { hasText: 'Title + content' }).click(); await p.waitForTimeout(500)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  for (const [id, text] of [['ltc-title', 'Typed title'], ['ltc-body', 'Typed body']]) { await dbl(id); await p.keyboard.type(text); await p.keyboard.press('Escape'); await p.waitForTimeout(250); await p.mouse.click(5, 500); await p.waitForTimeout(150) }
  const tb = await p.locator('.ed-stage-scale [data-el-id="ltc-title"]').boundingBox(), bb = await p.locator('.ed-stage-scale [data-el-id="ltc-body"]').boundingBox()
  await p.mouse.click(tb.x + 30, tb.y + tb.height / 2); await p.waitForTimeout(200)
  await p.keyboard.down('Shift'); await p.mouse.click(bb.x + 30, bb.y + 20); await p.keyboard.up('Shift'); await p.waitForTimeout(200)
  await p.keyboard.press('Shift+A'); await p.waitForTimeout(400)
  const wrapped = (await doc()).slides.at(-1).elements
  const frameId = wrapped.find((e) => e.id === 'ltc-title')?.parentId
  ok(!!frameId && wrapped.find((e) => e.id === 'ltc-title')?.placeholder && wrapped.find((e) => e.id === 'ltc-body')?.parentId === frameId, `Shift+A wraps the two typed layout texts (which keep their prompt field) in a new frame (${frameId})`)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const tb2 = await p.locator('.ed-stage-scale [data-el-id="ltc-title"]').boundingBox()
  await p.mouse.click(tb2.x + 30, tb2.y + tb2.height / 2); await p.waitForTimeout(250)
  const sel0 = await p.evaluate(() => window.bento.selection.join())
  await dbl('ltc-title')
  const sel1 = await p.evaluate(() => window.bento.selection.join()), e1 = await editingId()
  ok(sel0 === frameId && sel1 === 'ltc-title' && e1 === null, `the person's frame: a click picks it, a double-click steps in to the text WITHOUT opening it, as before (${sel0} → ${sel1}, editing: ${e1})`)
  await p.keyboard.press('Escape')
  await thumb(1)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const gb = await p.locator('.ed-stage-scale [data-el-id="mytx"]').boundingBox()
  await p.mouse.click(gb.x + 30, gb.y + gb.height / 2); await p.waitForTimeout(250)
  const steps = [await p.evaluate(() => window.bento.selection.slice().sort().join())]
  for (let k = 0; k < 3; k++) { await dbl('mytx'); steps.push(`${await p.evaluate(() => window.bento.selection.join())}${(await editingId()) ? ' (editing)' : ''}`) }
  ok(steps.join(' → ') === 'mybox,myfr → myfr → mytx → mytx (editing)', `a placeholder in the person's frame inside a group: group, frame, text, then editing — one level per double-click, as before (${steps.join(' → ')})`)
  await p.keyboard.press('Escape')

  console.log('\nrole names and ids the author wrote never lose text or join two elements (FU-70, real input)\n')
  // a role named after an Object.prototype member was taken for a slot and its
  // text lost with no note; a picture kept at its own frame took the left
  // column's id, so deleting the picture deleted the column's text too
  const PROTO = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const fu70 = { compact: true, slides: [
    { id: 'clash', layout: 'two-col', elements: [{ role: 'left', html: 'LEFT TEXT' }, { type: 'image', id: 'l2c-left', role: 'kicker', src: PNG }] },
    ...PROTO.map((role, k) => ({ id: `p${k}`, layout: 'title-content', elements: [{ role: 'title', html: 'Results' }, { role, html: `AUTHOR TEXT ${k}` }, { role: 'body', html: 'Body' }] })),
  ] }
  const fr = await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify(fu70))
  await p.waitForTimeout(500)
  const fd = await doc()
  const kept = PROTO.map((role, k) => {
    const n = fr.dropped.filter((x) => x.path === `/slides/${k + 1}/elements/1/role`)
    return fd.slides[k + 1].elements.filter((e) => e.html === `AUTHOR TEXT ${k}`).length === 1 && n.length === 1 && n[0].reason.startsWith(`layout: no \`${role}\` slot in layout \`layout-title-content\``)
  })
  ok(kept.every(Boolean), `loadDoc keeps the text of each role named ${PROTO.join(', ')}, with one unknown-role note each (${kept.join(', ')})`)
  const ids0 = fd.slides[0].elements.map((e) => e.id)
  const dupFindings = fr.findings.findings.filter((f) => f.code === 'duplicate-id')
  const picId = fd.slides[0].elements.find((e) => e.type === 'image')?.id
  ok(new Set(ids0).size === ids0.length && picId && picId !== 'l2c-left' && !dupFindings.length && fr.dropped.some((x) => x.path === '/slides/0/elements/1/id'), `the picture gets its own id (${ids0.join(', ')}); the report has no duplicate-id and says the picture was renamed`)
  await thumb(0)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  // the picture is drawn last (it was one of two nodes with the column's id)
  const picBox = await p.locator(`.ed-stage-scale [data-el-id="${picId}"]`).last().boundingBox()
  await p.mouse.click(picBox.x + picBox.width / 2, picBox.y + picBox.height / 2); await p.waitForTimeout(250)
  const picked = await p.evaluate(() => window.bento.selection.join())
  await p.keyboard.press('Delete'); await p.waitForTimeout(300)
  const afterDel = (await doc()).slides[0].elements
  const leftDrawn = await rect('l2c-left')
  ok(picked === picId && !afterDel.some((e) => e.type === 'image') && afterDel.find((e) => e.id === 'l2c-left')?.html === 'LEFT TEXT' && leftDrawn?.text === 'LEFT TEXT',
    `click the picture and press Delete: the picture goes, "LEFT TEXT" stays in the left column (selected ${picked}; left column ${leftDrawn?.text ?? 'gone'})`)
  await p.evaluate(() => window.bento.undo()); await p.waitForTimeout(300)
  ok((await doc()).slides[0].elements.filter((e) => e.type === 'image' || e.html === 'LEFT TEXT').length === 2, 'undo brings the picture back beside the text')

  console.log('\nan author frame named like the layout\'s Statistics row keeps its children (FU-70 round 1)\n')
  const statsOnly = { compact: true, slides: [{ id: 'fa', layout: 'stats', elements: [{ role: 'title', html: 'Stats' }, { role: 'stat1', html: '12%' }, { role: 'label1', html: 'growth' }, { role: 'stat2', html: '4' }, { role: 'label2', html: 'regions' }] }] }
  const mineFrame = { type: 'shape', id: 'lst-row', name: 'MY FRAME', layout: { dir: 'row', gap: 10, pad: [8, 8, 8, 8] }, fill: '#FFE9A8', x: 60, y: 420, w: 600, h: 120 }
  const myKids = [{ type: 'text', parentId: 'lst-row', html: 'MY CHILD A', x: 60, y: 420, w: 180, h: 40 }, { type: 'text', parentId: 'lst-row', html: 'MY CHILD B', x: 260, y: 420, w: 180, h: 40 }]
  await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify(statsOnly)); await p.waitForTimeout(500); await thumb(0)
  const alone = { s1: await rect('lst-stat1'), s2: await rect('lst-stat2') }
  const withMine = JSON.parse(JSON.stringify(statsOnly)); withMine.slides[0].elements.push(mineFrame, ...myKids)
  const fr2 = await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify(withMine)); await p.waitForTimeout(500); await thumb(0)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const fdoc = (await doc()).slides[0].elements
  const myF = fdoc.find((e) => e.name === 'MY FRAME')
  const box = myF && await rect(myF.id)
  const kidRects = []
  for (const k of fdoc.filter((e) => /MY CHILD/.test(e.html ?? ''))) kidRects.push({ ...(await rect(k.id)), in: k.parentId, ...(await p.evaluate((id) => { const r = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`)?.getBoundingClientRect(); return r ? { b: r.bottom } : {} }, k.id)) })
  const fb = myF && await p.evaluate((id) => { const r = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`)?.getBoundingClientRect(); return r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null }, myF.id)
  const after = { s1: await rect('lst-stat1'), s2: await rect('lst-stat2') }
  await p.screenshot({ path: process.env.BENTO_SHOTS ? `${process.env.BENTO_SHOTS}/fu70-r1-stats-author-frame.png` : '/dev/null' }).catch(() => {})
  const inside = kidRects.length === 2 && !!fb && kidRects.every((k) => k.in === myF.id && k.x >= fb.l - 1 && k.r <= fb.r + 1 && k.y >= fb.t - 1 && k.b <= fb.b + 1)
  const still = ['s1', 's2'].every((k) => alone[k] && after[k] && Math.abs(alone[k].x - after[k].x) < 1 && Math.abs(alone[k].y - after[k].y) < 1)
  const kidNotes = fr2.dropped.filter((d) => /\/elements\/(6|7)\/parentId$/.test(d.path) && d.reason.endsWith(`now \`${myF?.id}\``))
  ok(!!box && myF.id !== 'lst-row' && fdoc.find((e) => e.id === 'lst-row')?.name !== 'MY FRAME' && inside && still && kidNotes.length === 2,
    `stats + an author frame \`lst-row\` with two children: the layout's row keeps its id; the author's frame is renamed and keeps its children, drawn inside it, each child's note says so; the stat columns do not move (frame ${myF?.id}; stat1 x ${Math.round(alone.s1?.x)} → ${Math.round(after.s1?.x)}, stat2 x ${Math.round(alone.s2?.x)} → ${Math.round(after.s2?.x)}; children in ${kidRects.map((k) => k.in).join(', ')})`)

  console.log('\nevery reference by id, by one rule, in the editor (FU-70 round 2)\n')
  const r2deck = { compact: true, slides: [
    { id: 'oneA', layout: 'title-content', comments: [{ id: 'c1', elementId: 'ltc-title', text: 'shorten this title', author: 'Ana', ts: 1 }], elements: [
      { role: 'title', id: 'ltc-title', html: 'THE TITLE' }, { role: 'body', html: 'THE BODY' }, { type: 'image', id: 'ltc-title', x: 1100, y: 560, w: 120, h: 120, src: PNG },
      { type: 'shape', shape: 'line', from: { el: 'ltc-title' }, to: { el: 'ltc-body' }, x: 0, y: 0, w: 10, h: 10, stroke: '#ff0000', strokeWidth: 4 }] },
    { id: 'oneB', layout: 'stats', elements: [{ role: 'title', html: 'S' }, { role: 'stat1', html: '1' }, { role: 'label1', html: 'one' }, { type: 'image', id: 'lst-row', x: 1100, y: 560, w: 120, h: 120, src: PNG },
      { type: 'text', parentId: 'lst-row', html: 'INTO THE ROW', x: 50, y: 400, w: 200, h: 40 }] }] }
  const r2r = await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify(r2deck)); await p.waitForTimeout(500)
  const r2d = await doc()
  const oneA = r2d.slides[0], rline = oneA.elements.find((e) => e.shape === 'line'), rpic = oneA.elements.find((e) => e.type === 'image')
  await thumb(0); await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const lineBox = await p.evaluate((id) => { const r = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`)?.getBoundingClientRect(); return r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null }, rline.id)
  const titleBox = await rect('ltc-title'), picBox2 = await rect(rpic.id)
  ok(rline.from.el === 'ltc-title' && oneA.comments[0].elementId === 'ltc-title' && rpic.id !== 'ltc-title' && !!lineBox && !!titleBox && lineBox.t < titleBox.y + 120 && lineBox.b < picBox2.y
    && r2r.dropped.filter((d) => d.path === '/slides/0/elements/3/from/el' || d.path === '/slides/0/comments/0/elementId').length === 2,
  `a title written as \`ltc-title\`, a picture of that id, a line from it and a comment on it: the line is drawn from the title (top ${Math.round(lineBox?.t)}, title at ${Math.round(titleBox?.y)}, picture at ${Math.round(picBox2?.y)}), the comment stays on the title, each noted`)
  const oneB = r2d.slides[1], rkid = oneB.elements.find((e) => (e.html ?? '').includes('INTO THE ROW')), lrow = oneB.elements.find((e) => e.layout && !e.parentId && e.type === 'shape')
  await thumb(1); await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const kb = await p.evaluate((ids) => ids.map((id) => { const r = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`)?.getBoundingClientRect(); return r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null }), [rkid.id, lrow.id])
  ok(rkid.parentId === lrow.id && oneB.elements.find((e) => e.id === 'lst-item1')?.parentId === lrow.id && !!kb[0] && !!kb[1] && kb[0].l >= kb[1].l - 1 && kb[0].r <= kb[1].r + 1 && kb[0].t >= kb[1].t - 1 && kb[0].b <= kb[1].b + 1
    && !r2r.dropped.some((d) => d.path.startsWith('/slides/1/') && /follow/.test(d.reason)),
  `stats, a picture \`lst-row\` and a text put in \`lst-row\`: the text is drawn inside the layout's row, the only frame of that id (row ${lrow.id}); no note claims otherwise`)

  console.log('\nlayout ids stay with the layout: Apply layout, the double-click, morph (FU-81, real input)\n')
  {
  // An author element written with a layout element's id had kept it, and the
  // editor finds slots by id: Apply layout deleted the author's element, the
  // frame layouts' double-click stopped opening the row's empty slots, and
  // morph paired the other slide's title with the picture.
  const box81 = (id) => p.evaluate((id) => { const r = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`)?.getBoundingClientRect(); return r ? { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width } : null }, id)
  const FRAME81 = { dir: 'row', gap: 8, pad: [8, 8, 8, 8], align: 'start' }
  const ids81 = { compact: true, slides: [
    { id: 'pa', layout: 'title-content', elements: [{ type: 'image', id: 'ltc-title', name: 'PIC', x: 900, y: 400, w: 200, h: 200, src: PNG }, { role: 'title', html: 'THE TITLE' }, { role: 'body', html: 'BODY' },
      { type: 'shape', shape: 'line', from: { el: 'ltc-title' }, to: { el: 'ltc-body' }, x: 0, y: 0, w: 10, h: 10, stroke: '#ff0000', strokeWidth: 4 }] },
    { id: 'pb', layout: 'stats', elements: [{ type: 'shape', shape: 'rect', id: 'lst-row', name: 'MYFRAME', layout: FRAME81, x: 100, y: 560, w: 600, h: 100, fill: '#ffcc00' },
      { type: 'text', parentId: 'lst-row', html: 'KID', x: 100, y: 560, w: 100, h: 40 }, { role: 'title', html: 'Stats' }, { role: 'stat1', html: '40%' }, { role: 'stat2', html: '12' }] },
    { id: 'pc', layout: 'two-col', elements: [{ type: 'shape', id: 'l2c-left', name: 'SHAPE', x: 900, y: 500, w: 80, h: 80 }, { role: 'title', html: 'Cols' }, { role: 'left', html: 'LEFT' }, { role: 'right', html: 'RIGHT' }] },
  ] }
  const r81 = await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify(ids81)); await p.waitForTimeout(500)
  const d81 = await doc()
  const slotIds = [['ltc-title', 'ltc-rule', 'ltc-body'], ['lst-title', 'lst-rule', 'lst-row', 'lst-item1', 'lst-stat1', 'lst-label1', 'lst-item2', 'lst-stat2', 'lst-label2'], ['l2c-title', 'l2c-rule', 'l2c-left', 'l2c-right']]
  const named = [['PIC', 'image'], ['MYFRAME', 'shape'], ['SHAPE', 'shape']]
  ok(slotIds.every((ids, i) => ids.every((id) => !d81.slides[i].elements.some((e) => e.id === id && e.name === named[i][0])) && d81.slides[i].elements.filter((e) => e.name === named[i][0]).length === 1)
    && d81.slides[1].elements.find((e) => e.html === 'KID')?.parentId === d81.slides[1].elements.find((e) => e.name === 'MYFRAME')?.id
    && d81.slides[0].elements.find((e) => e.shape === 'line')?.from.el === d81.slides[0].elements.find((e) => e.name === 'PIC')?.id
    && [0, 1, 2].every((i) => r81.dropped.some((d) => d.path === `/slides/${i}/elements/0/id` && /keep their ids\), so this element is now/.test(d.reason))),
  `loaded: every layout id is the layout's; the picture, the frame and the shape are renamed, each noted; the frame keeps its child and the line its picture (${d81.slides.map((s) => s.elements.filter((e) => e.name).map((e) => `${e.name}=${e.id}`).join(' ')).join(' | ')})`)
  const applyVia = async (i, name) => {
    await thumb(i); await p.keyboard.press('Escape'); await p.waitForTimeout(200)
    const btn = p.locator('.ed-props button', { hasText: 'Apply layout' })
    if (!(await btn.isVisible())) { await p.locator('.ed-props .ed-section', { hasText: /^Layout$/ }).first().click(); await p.waitForTimeout(250) }
    await btn.click(); await p.waitForTimeout(300)
    await p.locator('.ed-layoutpick-item', { hasText: name }).click(); await p.waitForTimeout(500)
    return (await doc()).slides[i].elements
  }
  const kidInFrame = async (els) => {
    const f = els.find((e) => e.name === 'MYFRAME'), k = els.find((e) => e.html === 'KID')
    if (!f || !k || k.parentId !== f.id) return false
    await p.mouse.click(5, 500); await p.waitForTimeout(150)
    const fb = await box81(f.id), kb = await box81(k.id)
    return !!fb && !!kb && kb.l >= fb.l - 1 && kb.r <= fb.r + 1 && kb.t >= fb.t - 1 && kb.b <= fb.b + 1
  }
  const text81 = (els, id) => (els.find((e) => e.id === id)?.html ?? '').replace(/<[^>]+>/g, '')
  for (const [i, same, other, check] of [
    [0, 'Title + content', 'Two columns', (els, lay) => els.some((e) => e.name === 'PIC' && e.type === 'image') && text81(els, lay === 'same' ? 'ltc-title' : 'l2c-title') === 'THE TITLE' && els.some((e) => e.html === 'BODY')],
    [1, 'Statistics', 'Title + content', async (els) => els.some((e) => e.name === 'MYFRAME') && await kidInFrame(els) && els.some((e) => e.html === '40%') && els.some((e) => e.html === '12')],
    [2, 'Two columns', 'Title + content', (els, lay) => els.some((e) => e.name === 'SHAPE') && (lay === 'same' ? text81(els, 'l2c-left') === 'LEFT' && text81(els, 'l2c-right') === 'RIGHT' : els.some((e) => e.html === 'LEFT') && els.some((e) => e.html === 'RIGHT'))],
  ]) {
    const a1 = await applyVia(i, same), okSame = await check(a1, 'same')
    const a2 = await applyVia(i, other), okOther = await check(a2, 'other')
    ok(okSame && okOther, `Apply layout (clicks) on slide ${i + 1}, ${same} then ${other}: the ${named[i][0] === 'PIC' ? 'picture' : named[i][0] === 'MYFRAME' ? 'author frame (with its child drawn inside it)' : 'shape'} and the slot texts all stay (${same}: ${a1.map((e) => e.name ?? e.id).join(' ')} | ${other}: ${a2.map((e) => e.name ?? e.id).join(' ')})`)
  }
  // the double-click opens an empty slot of the Statistics row beside an author frame `lst-row`
  await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify({ compact: true, slides: [{ id: 'dq', layout: 'stats', elements: [
    { type: 'shape', shape: 'rect', id: 'lst-row', layout: FRAME81, x: 100, y: 760, w: 600, h: 80, fill: '#ffcc00' }, { role: 'title', html: 'Stats' }, { role: 'stat1', html: '40%' }, { role: 'stat2', html: '12' }] }] }))
  await p.waitForTimeout(500); await thumb(0); await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const editing81 = () => p.evaluate(() => document.querySelector('.ed-stage-scale [contenteditable="true"]')?.closest('[data-el-id]')?.dataset.elId ?? null)
  const lb = await p.locator('.ed-stage-scale [data-el-id="lst-label1"]').boundingBox()
  await p.mouse.dblclick(lb.x + lb.width / 2, lb.y + lb.height / 2); await p.waitForTimeout(250)
  const openedLabel = await editing81()
  if (openedLabel) { await p.keyboard.type('LBL'); await p.keyboard.press('Escape'); await p.waitForTimeout(300) }
  await p.keyboard.press('Escape'); await p.waitForTimeout(150)
  const dq = (await doc()).slides[0].elements
  ok(openedLabel === 'lst-label1' && text81(dq, 'lst-label1') === 'LBL' && dq.find((e) => e.id === 'lst-row')?.fill !== '#ffcc00',
    `beside an author frame \`lst-row\`, one double-click on the row's empty label opens it and typing fills it (editing ${openedLabel}, label "${text81(dq, 'lst-label1')}")`)
  // morph: the title pairs with the title on the slide before, the picture with nothing
  await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify({ compact: true, slides: [
    { id: 'ma', layout: 'title-content', elements: [{ role: 'title', html: 'Alpha' }, { role: 'body', html: 'x' }] },
    { id: 'mb', transition: 'morph', layout: 'title-content', elements: [{ type: 'image', id: 'ltc-title', name: 'PIC', x: 1000, y: 500, w: 160, h: 160, src: PNG }, { role: 'title', html: 'Beta' }, { role: 'body', html: 'y' }] }] }))
  await p.waitForTimeout(500); await thumb(1); await p.keyboard.press('Escape'); await p.waitForTimeout(150)
  const mb = (await doc()).slides[1].elements, mpic = mb.find((e) => e.name === 'PIC'), mtitle = mb.find((e) => e.html === 'Beta')
  const ghostOf = async (id) => {
    await p.mouse.click(5, 500); await p.waitForTimeout(150)
    const b = await p.locator(`.ed-stage-scale [data-el-id="${id}"]`).boundingBox()
    await p.mouse.click(b.x + Math.min(40, b.width / 2), b.y + b.height / 2); await p.waitForTimeout(250)
    if ((await p.evaluate(() => window.bento.selection.join())) !== id) return 'not selected'
    return p.evaluate(() => { const r = document.querySelector('.ed-stage-scale .ed-morph-ghost rect'); return r ? { x: +r.getAttribute('x'), y: +r.getAttribute('y') } : null })
  }
  const aTitle = (await doc()).slides[0].elements.find((e) => e.id === 'ltc-title')
  const gTitle = await ghostOf(mtitle.id), gPic = await ghostOf(mpic.id)
  ok(mtitle.id === 'ltc-title' && !!gTitle && gTitle.x === aTitle.x && gTitle.y === aTitle.y && !gPic,
    `morph: the title is paired with the title before it (its ghost at the old title's frame, ${JSON.stringify(gTitle)}); the picture is paired with nothing (ghost ${JSON.stringify(gPic)})`)
  await p.keyboard.press('Escape')
  // a layout's own elements are never `like` furniture: three stats, then a slide like it with two
  const st81 = (id, n, extra = {}) => ({ id, layout: 'stats', ...extra, elements: [{ role: 'title', html: 'T' + id }, ...Array.from({ length: n }, (_, k) => [{ role: `stat${k + 1}`, html: `${id}S${k + 1}` }, { role: `label${k + 1}`, html: `${id}L${k + 1}` }]).flat()] })
  await p.evaluate((j) => window.bento.loadDoc(j), JSON.stringify({ compact: true, slides: [st81('a', 3), st81('b', 3), st81('c', 2, { like: 'b' }), st81('d', 2)] }))
  await p.waitForTimeout(500)
  const rowsOf = async (i) => { await thumb(i); await p.mouse.click(5, 500); await p.waitForTimeout(150); return { row: await box81('lst-row'), i1: await box81('lst-item1'), i2: await box81('lst-item2'), i3: await box81('lst-item3') } }
  const gc = await rowsOf(2), gd = await rowsOf(3)
  ok(!gc.i3 && !!gc.i2 && !!gd.i2 && Math.abs(gc.i1.w - gd.i1.w) < 1 && Math.abs(gc.i2.w - gd.i2.w) < 1 && Math.abs(gc.i2.r - gc.row.r) < 2 && !(await doc()).slides[2].elements.some((e) => e.id === 'lst-item3'),
    `a slide \`like\` a three-stat slide, with two stats, closes up to two columns as it does without \`like\` (items ${Math.round(gc.i1?.w)} and ${Math.round(gc.i2?.w)} px wide vs ${Math.round(gd.i1?.w)} and ${Math.round(gd.i2?.w)}; third ${gc.i3 ? Math.round(gc.i3.w) + ' px' : 'none'})`)
  }

  console.log('\na title whose html is not text: loadDoc answers with a report, not a stack trace (FU-72)\n')
  const odd = [null, 3, {}, true]
  const oddDeck = { compact: true, slides: odd.map((v, k) => ({ id: `odd${k}`, layout: 'title-content', elements: [{ role: 'title', html: v }, { role: 'body', html: `BODY ${k}` }] })) }
  const or = await p.evaluate((j) => { try { return window.bento.loadDoc(j) } catch (e) { return { threw: String(e) } } }, JSON.stringify(oddDeck))
  await p.waitForTimeout(500)
  const od = await doc()
  const oddOk = []
  for (let k = 0; k < odd.length; k++) {
    await thumb(k)
    const title = await rect('ltc-title'), body = await rect('ltc-body')
    const want = k === 1 ? '3' : 'Click to add title'
    oddOk.push(!!or?.ok && or.dropped.filter((d) => d.path === `/slides/${k}/elements/0/html`).length === 1 && od.slides[k].elements.find((e) => e.id === 'ltc-body')?.html === `BODY ${k}`
      && title?.text === want && body?.text === `BODY ${k}`)
  }
  ok(oddOk.every(Boolean), `loadDoc with a title html of null, 3, {} and true: ok, one note each, the body drawn; the title drawn as "3" or with its prompt (${or?.threw ?? oddOk.join(', ')})`)

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
} finally {
  await browser.close()
}

console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
