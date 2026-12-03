// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// Layout and role never drop content (AI-09), in the packaged shell.
//
// Compact input through window.bento.loadDoc: on the two-column layout an
// unknown role written before the named columns keeps all four texts, LEFT in
// the left column and RIGHT in the right one (measured on the canvas), and
// `right` before `left` no longer swaps them. Two `body` elements fill both
// columns; an image with an unknown role gets one truthful note.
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

const deck = {
  compact: true,
  slides: [
    { id: 'cols', layout: 'two-col', elements: [
      { role: 'title', html: 'TITLE' }, { role: 'kicker', html: 'KICKER' }, { role: 'left', html: 'LEFT' }, { role: 'right', html: 'RIGHT' }] },
    { id: 'swap', layout: 'two-col', elements: [{ role: 'right', html: 'RIGHT2' }, { role: 'left', html: 'LEFT2' }] },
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
  await thumb(2)
  const b1 = await rect('l2c-left'), b2 = await rect('l2c-right')
  ok(b1?.text === 'BODY1' && b2?.text === 'BODY2' && b2.x > b1.r, `two \`body\` elements: the second is drawn in the right column (${b1?.text} | ${b2?.text})`)
  const pic = (await doc()).slides[3].elements.find((e) => e.type === 'image')
  ok(!!pic && !String(pic.id).startsWith('ltc-'), 'the image with an unknown role is on its slide, at its own frame')

  console.log('\nthe editor\'s Apply layout keeps the right column right (real input)\n')
  // a Two columns slide: type the right column, delete the empty left
  // placeholder, apply Two columns again — the text used to move left
  await p.locator('.ed-sidebar .ed-add-slide').click(); await p.waitForTimeout(300)
  await p.locator('.ed-layoutpick-item', { hasText: 'Two columns' }).click(); await p.waitForTimeout(500)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const box = async (id) => p.locator(`.ed-stage-scale [data-el-id="${id}"]`).boundingBox()
  const rb = await box('l2c-right')
  await p.mouse.dblclick(rb.x + 40, rb.y + 30); await p.waitForTimeout(250)
  await p.keyboard.type('Cons'); await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  await p.mouse.click(5, 500); await p.waitForTimeout(150)
  const lb = await box('l2c-left')
  await p.mouse.click(lb.x + 40, lb.y + 30); await p.waitForTimeout(250)
  await p.keyboard.press('Delete'); await p.waitForTimeout(300)
  const last = () => doc().then((d) => d.slides[d.slides.length - 1])
  const del = await last()
  ok(!del.elements.some((e) => e.id === 'l2c-left') && del.elements.find((e) => e.id === 'l2c-right')?.html === 'Cons', 'the right column holds "Cons" and the left placeholder is deleted')
  const applyBtn2 = p.locator('.ed-props button', { hasText: 'Apply layout' })
  if (!(await applyBtn2.isVisible())) { await p.locator('.ed-props .ed-section', { hasText: /^Layout$/ }).first().click(); await p.waitForTimeout(250) }
  await applyBtn2.click(); await p.waitForTimeout(300)
  await p.locator('.ed-layoutpick-item', { hasText: 'Two columns' }).click(); await p.waitForTimeout(500)
  const re = await last()
  const cons = await rect('l2c-right'), leftNow = await rect('l2c-left')
  ok(re.elements.find((e) => e.id === 'l2c-right')?.html === 'Cons' && !re.elements.find((e) => e.id === 'l2c-left')?.html && cons?.text === 'Cons' && cons.x > leftNow?.r,
    `Apply layout → Two columns again: "Cons" stays in the right column, drawn right of the left one (right ${re.elements.find((e) => e.id === 'l2c-right')?.html || '(empty)'}, left ${re.elements.find((e) => e.id === 'l2c-left')?.html || '(empty)'})`)

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
} finally {
  await browser.close()
}

console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
