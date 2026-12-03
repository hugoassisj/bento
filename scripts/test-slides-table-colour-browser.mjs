// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// A table colour picked in the panel stays picked after save and reopen.
//
//   npm run build:single --prefix slides && node scripts/test-slides-table-colour-browser.mjs
//
// WHAT THIS PROVES, in the packaged editor, on the starter deck's table (whose
// colours follow the theme through `themeRefs['style.*']`), with real input:
//   1. Header fill, Header text, Text and Grid lines, each typed into the
//      Table panel, survive a save (⌘S, a download) and a reopen, on the model
//      and on the rendered cells. They used to snap back to the theme colour:
//      the binding stayed on the key, and the palette pass every open runs
//      re-derived the literal (#CC0000 text reopened as #27303f).
//   2. A colour nobody touched (the stripe) still follows a theme colour
//      changed afterwards in the Tokens view; the picked ones do not.
//   3. Each preset keeps its look: Minimal's see-through header does not come
//      back filled, and a removed stripe leaves no reference to nothing.
//   4. The link follows the same rule as every other colour field (checked
//      against the slide title's text colour, bound to the theme too): a
//      commit of the colour itself drops it — the popover's opacity slider
//      then Enter, or the colour already shown typed again then Enter — and
//      only the % field keeps it (a reference names the hue; the field keeps
//      its alpha). One undo step brings back both the colour and the link.
// The network is closed: http(s) aborted, WebSockets closed, Offline mode on.
import { readFileSync, mkdtempSync } from 'node:fs'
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
const SHELL = process.env.SHELL_HTML || fileURLToPath(new URL('../slides/dist-single/Bento_Slides.bento.html', import.meta.url))
readFileSync(SHELL) // fail loudly when the shell is not built
const dir = mkdtempSync(join(tmpdir(), 'bento-table-colour-'))
const SAVE = process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
const TABLE = 'sd-table'

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
await ctx.route(/^https?:/, (r) => r.abort())
await ctx.routeWebSocket(/.*/, (ws) => ws.close())
// no save picker, so ⌘S downloads; the one-time notices already seen
await ctx.addInitScript(() => {
  delete window.showSaveFilePicker
  try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-save-notice', 'seen'); localStorage.setItem('bento-offline', 'on') } catch {}
})
const errors = []

async function open(file) {
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('dialog', (d) => d.dismiss())
  await p.goto('file://' + file)
  await p.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'), null, { timeout: 30000 })
  await p.waitForTimeout(500)
  return p
}
let saves = 0
async function saveAndReopen(p) {
  const dl = p.waitForEvent('download', { timeout: 15000 }).catch(() => null)
  await p.keyboard.press(SAVE)
  const download = await dl
  const file = join(dir, `saved-${++saves}.bento.html`)
  if (download) await download.saveAs(file)
  ok(!!download, 'saved (⌘S, a download)')
  await p.close()
  return open(file)
}
async function showTable(p) {
  const at = await p.evaluate((id) => window.bento.doc.slides.findIndex((s) => s.elements.some((e) => e.id === id)), TABLE)
  const thumb = p.locator('.ed-thumb').nth(at)
  await thumb.scrollIntoViewIfNeeded(); await thumb.click(); await p.waitForTimeout(400)
}
const selected = (p) => p.evaluate((id) => JSON.stringify(window.bento.selection) === JSON.stringify([id]), TABLE)
// the table's slide in the list, then Alt+click: the table sits inside a card frame
async function selectTable(p) {
  if (await selected(p)) return true
  await showTable(p)
  const b = await p.locator(`.ed-stage-scale [data-el-id="${TABLE}"]`).boundingBox()
  await p.keyboard.down('Alt'); await p.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.4); await p.keyboard.up('Alt')
  await p.waitForTimeout(400)
  return selected(p)
}
const rowOf = (p, label) => p.locator('.ed-props .ed-row', { has: p.locator(`span:text-is("${label}")`) }).first()
// type into a field and press Enter, as a person does
async function typeInto(p, input, text) {
  await input.click(); await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.type(text); await p.keyboard.press('Enter')
  await p.waitForTimeout(350)
}
const typeHex = (p, label, hex) => typeInto(p, rowOf(p, label).locator('.ed-color-hex'), hex)
const table = (p) => p.evaluate((id) => {
  const el = window.bento.doc.slides.flatMap((s) => s.elements).find((e) => e.id === id)
  return { style: el.style, refs: el.themeRefs ?? {} }
}, TABLE)
// what is on screen: the rendered header and body cells' paint
const painted = async (p) => { await showTable(p); return p.evaluate((id) => {
  const node = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`)
  const th = node.querySelector('th') ?? node.querySelector('tr td'), td = node.querySelectorAll('tr')[1].querySelector('td')
  const cs = (e) => getComputedStyle(e)
  return { headBg: cs(th).backgroundColor, headColor: cs(th).color, color: cs(td).color }
}, TABLE) }
const refFindings = (p) => p.evaluate(() => window.bento.validate().findings.filter((f) => /^theme-ref|^token-unknown/.test(f.code ?? '')).map((f) => `${f.code} ${f.element ?? ''} ${f.path ?? ''}`))
// a theme colour typed in the Tokens view (Colors ▸ Theme)
async function setSlot(p, slot, hex) {
  await p.locator('.ed-side-tabs [data-view="tokens"]').click(); await p.waitForTimeout(300)
  await p.locator(`.ed-token-row[data-slot="${slot}"] .ed-token-value`).click()
  const f = p.locator(`.ed-token-row[data-slot="${slot}"] input.ed-edit-field`)
  await f.fill(hex); await f.press('Enter'); await p.waitForTimeout(500)
  await p.locator('.ed-side-tabs [data-view="slides"]').click(); await p.waitForTimeout(200)
}
const hexOf = (c) => {
  const m = /^rgba?\(([^)]+)\)$/i.exec(String(c).trim())
  if (m) return '#' + m[1].split(/[\s,/]+/).slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('')
  return String(c).trim().toLowerCase().slice(0, 7)
}
const alphaOf = (c) => {
  const m = /^rgba?\(([^)]+)\)$/i.exec(String(c).trim())
  return m ? Number(m[1].split(/[\s,/]+/)[3] ?? 1) : /^#[0-9a-f]{8}$/i.test(String(c)) ? parseInt(String(c).slice(7), 16) / 255 : 1
}

try {
  console.log('\nthe four colour fields, typed in the Table panel\n')
  let p = await open(SHELL)
  ok(await selectTable(p), 'the starter deck\'s table is selected (Alt+click inside its card)')
  const before = await table(p)
  ok(['style.headerBg', 'style.color', 'style.borderColor', 'style.zebra'].every((k) => before.refs[k]),
    `its colours follow the theme (${Object.entries(before.refs).map(([k, v]) => `${k}: ${v}`).join(', ')})`)
  ok((await refFindings(p)).length === 0, 'and the fresh deck has no theme-reference findings')
  const PICK = { 'Header fill': ['headerBg', '#224466'], 'Header text': ['headerColor', '#ffee00'], Text: ['color', '#cc0000'], 'Grid lines': ['borderColor', '#00aa00'] }
  for (const [label, [, hex]] of Object.entries(PICK)) {
    await typeHex(p, label, hex.slice(1))
    ok(await selected(p), `${label}: ${hex} typed, the table still selected`)
  }
  const edited = await table(p)
  for (const [label, [key, hex]] of Object.entries(PICK)) {
    ok(hexOf(edited.style[key]) === hex && !edited.refs[`style.${key}`], `${label} is ${edited.style[key]} and no longer follows the theme (ref: ${edited.refs[`style.${key}`] ?? 'none'})`)
  }
  ok(Math.abs(alphaOf(edited.style.borderColor) - alphaOf(before.style.borderColor)) < 0.01, `Grid lines kept their own opacity (${edited.style.borderColor})`)
  ok(edited.refs['style.zebra'] === before.refs['style.zebra'], `the stripe, untouched, still follows the theme (${edited.refs['style.zebra']})`)
  const stale = await refFindings(p)
  ok(stale.length === 0, `no colour disagrees with a reference left on it (${stale.join('; ') || 'none'})`)

  p = await saveAndReopen(p)
  const back = await table(p)
  for (const [label, [key, hex]] of Object.entries(PICK)) {
    ok(hexOf(back.style[key]) === hex, `after save and reopen, ${label} is still ${hex} (${back.style[key]})`)
  }
  const shown = await painted(p)
  ok(hexOf(shown.headBg) === '#224466' && hexOf(shown.headColor) === '#ffee00' && hexOf(shown.color) === '#cc0000',
    `and the cells are painted with them (header ${shown.headBg} on ${shown.headColor}… body ${shown.color})`)
  ok(back.style.zebra === before.style.zebra && back.refs['style.zebra'] === before.refs['style.zebra'], `the stripe is unchanged and still follows the theme (${back.style.zebra})`)

  console.log('\na theme colour changed afterwards\n')
  await setSlot(p, 'tx2', '#7a3b10')
  await setSlot(p, 'tx1', '#3b0a45')
  const moved = await table(p)
  ok(moved.style.zebra !== before.style.zebra && hexOf(moved.style.zebra) !== hexOf(before.style.zebra), `the untouched stripe follows it (${before.style.zebra} → ${moved.style.zebra})`)
  ok(Math.abs(alphaOf(moved.style.zebra) - alphaOf(before.style.zebra)) < 0.01, 'keeping its own opacity')
  for (const [label, [key, hex]] of Object.entries(PICK)) ok(hexOf(moved.style[key]) === hex, `${label} does not (${moved.style[key]})`)
  p = await saveAndReopen(p)
  const again = await table(p)
  ok(again.style.zebra === moved.style.zebra && Object.entries(PICK).every(([, [key, hex]]) => hexOf(again.style[key]) === hex), 'all of it holds through another save and reopen')
  ok((await refFindings(p)).length === 0, 'with no theme-reference findings')
  await p.close()

  console.log('\nthe presets\n')
  p = await open(SHELL)
  await selectTable(p)
  const minimal = rowOf(p, 'Preset').locator('select')
  await minimal.focus(); await minimal.selectOption('Minimal'); await p.waitForTimeout(400)
  const m1 = await table(p)
  ok(m1.style.headerBg === 'transparent' && m1.style.zebra === undefined, `Minimal: a see-through header, no stripe (${m1.style.headerBg})`)
  ok((await refFindings(p)).length === 0, `no reference left on the header fill or the removed stripe (${(await refFindings(p)).join('; ') || 'none'})`)
  p = await saveAndReopen(p)
  const m2 = await table(p)
  ok(m2.style.headerBg === 'transparent' && m2.style.headerColor === m1.style.headerColor && m2.style.zebra === undefined,
    `after save and reopen it is still Minimal (header fill ${m2.style.headerBg}, text ${m2.style.headerColor}; was refilled with the theme's ink)`)
  const see = (await painted(p)).headBg
  ok(see === 'transparent' || alphaOf(see) === 0, `and the header is painted see-through (${see})`)
  ok(await selectTable(p), 'the reopened table is selected')
  const striped = rowOf(p, 'Preset').locator('select')
  await striped.focus(); await striped.selectOption('Zebra'); await p.waitForTimeout(400)
  const z1 = await table(p)
  ok(typeof z1.style.zebra === 'string' && z1.style.headerBg !== 'transparent', `Striped: a stripe and a header fill again (${z1.style.zebra}, ${z1.style.headerBg})`)
  p = await saveAndReopen(p)
  const z2 = await table(p)
  ok(z2.style.zebra === z1.style.zebra && z2.style.headerBg === z1.style.headerBg, `and both hold through save and reopen (${z2.style.zebra}, ${z2.style.headerBg})`)
  ok((await refFindings(p)).length === 0, 'with no theme-reference findings')
  await p.close()

  console.log('\nthe colour popover, as in every colour field\n')
  p = await open(SHELL)
  const TITLE = 'sd-title' // the same slide's title: its text colour follows tx1
  const titleRef = () => p.evaluate(([id, tb]) => window.bento.doc.slides.find((s) => s.elements.some((e) => e.id === tb)).elements.find((e) => e.id === id).themeRefs?.color, [TITLE, TABLE])
  // open a swatch's popover, do `act` in it, then Enter (the popover's own commit)
  const inPopover = async (swatch, act) => {
    await swatch.click(); await p.waitForTimeout(300)
    await act(p.locator('.ed-cpop')); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
  }
  const sliderDown = async (pop) => { await pop.locator('.ed-cpop-alpha').focus(); for (let i = 0; i < 10; i++) await p.keyboard.press('ArrowLeft') }
  const retype = async (pop) => { const f = pop.locator('.ed-cpop-text'); const v = await f.inputValue(); await f.fill(''); await f.type(v) }
  const selectTitle = async () => {
    await showTable(p)
    const b = await p.locator(`.ed-stage-scale [data-el-id="${TITLE}"]`).boundingBox()
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(400)
    return p.evaluate((id) => JSON.stringify(window.bento.selection) === JSON.stringify([id]), TITLE)
  }
  const titleSwatch = () => p.locator('.ed-props .ed-colorref input[type=color]').first()
  ok(!!(await titleRef()) && await selectTitle(), `control: the title is selected, its text colour linked (${await titleRef()})`)
  await inPopover(titleSwatch(), sliderDown)
  ok(!(await titleRef()), 'control: on the title, the popover\'s opacity slider then Enter drops the link')
  await selectTable(p)
  const t0 = await table(p)
  await inPopover(rowOf(p, 'Text').locator('input[type=color]'), sliderDown)
  const t1 = await table(p)
  ok(hexOf(t1.style.color) === hexOf(t0.style.color) && alphaOf(t1.style.color) < 0.95, `the table's Text: the slider changed only the opacity (${t0.style.color} → ${t1.style.color})`)
  ok(!t1.refs['style.color'], `and, as on the title, the link is dropped (ref: ${t1.refs['style.color'] ?? 'none'})`)
  await p.mouse.click(700, 120); await p.waitForTimeout(200) // the grey surround above the slide: the keyboard goes back to the canvas
  await p.keyboard.press('ControlOrMeta+z'); await p.waitForTimeout(400)
  const t2 = await table(p)
  ok(t2.style.color === t0.style.color && t2.refs['style.color'] === t0.refs['style.color'], `one undo step brings back the colour and the link (${t2.style.color}, ${t2.refs['style.color']})`)
  await p.keyboard.press('ControlOrMeta+Shift+z'); await p.waitForTimeout(400)
  const t3 = await table(p)
  ok(t3.style.color === t1.style.color && !t3.refs['style.color'], `and one redo step takes both away again (${t3.style.color}, ref: ${t3.refs['style.color'] ?? 'none'})`)
  await p.keyboard.press('ControlOrMeta+z'); await p.waitForTimeout(400)
  ok(await selectTitle(), 'control: the title selected again')
  await p.keyboard.press('ControlOrMeta+z'); await p.waitForTimeout(400) // the title's link back too
  ok(!!(await titleRef()) && await selectTitle(), `control: undo relinked the title (${await titleRef()})`)
  await inPopover(titleSwatch(), retype)
  ok(!(await titleRef()), 'control: on the title, typing the colour already shown then Enter drops the link')
  await selectTable(p)
  const h0 = await table(p)
  await inPopover(rowOf(p, 'Header fill').locator('input[type=color]'), retype)
  const h1 = await table(p)
  ok(h1.style.headerBg.toLowerCase() === h0.style.headerBg.toLowerCase(), `the table's Header fill: the same colour typed again (${h1.style.headerBg})`)
  ok(!h1.refs['style.headerBg'], `and, as on the title, the link is dropped — the colour is pinned (ref: ${h1.refs['style.headerBg'] ?? 'none'})`)
  p = await saveAndReopen(p)
  await setSlot(p, 'tx1', '#3b0a45')
  const h2 = await table(p)
  ok(h2.style.headerBg.toLowerCase() === h0.style.headerBg.toLowerCase(), `after save, reopen and a theme change the pinned header fill stays (${h2.style.headerBg})`)
  await p.close()

  console.log('\nthe % field alone\n')
  p = await open(SHELL)
  await selectTable(p)
  await typeInto(p, rowOf(p, 'Grid lines').locator('.ed-color-alpha input'), '40')
  const o1 = await table(p)
  ok(Math.abs(alphaOf(o1.style.borderColor) - 0.4) < 0.01 && hexOf(o1.style.borderColor) === hexOf(before.style.borderColor), `Grid lines at 40%, the same colour (${o1.style.borderColor})`)
  ok(!!o1.refs['style.borderColor'], `still following the theme (${o1.refs['style.borderColor']})`)
  p = await saveAndReopen(p)
  const o2 = await table(p)
  ok(o2.style.borderColor === o1.style.borderColor, `the 40% holds through save and reopen (${o2.style.borderColor})`)
  await setSlot(p, 'tx2', '#7a3b10')
  const o3 = await table(p)
  ok(hexOf(o3.style.borderColor) !== hexOf(o2.style.borderColor) && Math.abs(alphaOf(o3.style.borderColor) - 0.4) < 0.01, `and a theme change moves its colour, keeping the 40% (${o3.style.borderColor})`)
  await p.close()

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
} finally {
  await browser.close()
}

console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
