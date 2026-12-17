// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// Opening a text box puts the caret where you clicked.
//
//   npm run build:single --prefix slides && node scripts/test-slides-caret-entry-browser.mjs
//
// WHAT THIS PROVES, with a real mouse, touch and keyboard on the built shell:
//   1. a double-click in the middle of a word, then a typed X, inserts the X
//      there and leaves the rest intact — through the standard
//      caretPositionFromPoint and, with that removed, through WebKit's
//      caretRangeFromPoint (the engines this shell runs in have one or both);
//   2. on touch, a tap on the already selected box does the same;
//   3. a box just inserted still opens with its starter text selected, and
//      the context menu's Edit text still selects everything;
//   4. an empty placeholder opens with a caret and no selection;
//   5. typing with a box selected appends at the end of what it says (a box
//      still holding its untouched starter text is still replaced);
//   6. a backtick right after a pointer entry types a backtick, not a code
//      wrap of the whole box;
//   7. a box with a {{page}} field and $…$ maths opens without an error with
//      a caret inside it;
//   8. in a box that switches to its source as it opens ({{page}}, {{pages}},
//      {{date}}, inline $…$ and display $$…$$), a click on plain text puts
//      the caret at the same spot in the source, and a click on a field's
//      value or in a formula puts it at the end: never inside a token, so a
//      typed letter never breaks one (it made {{pageZ}} and $E=mc^2Z$).
import { fileURLToPath } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const SHELL = process.env.SHELL_HTML || fileURLToPath(new URL('../slides/dist-single/Bento_Slides.bento.html', import.meta.url))

let checks = 0
let failures = 0
function ok(cond, msg) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}

const text = (id, y, html, extra = {}) => ({ id, type: 'text', x: 120, y, w: 700, h: 90, rotation: 0, opacity: 1, html, fontSize: 40, color: '#1E2A3A', align: 'left', valign: 'middle', ...extra })
const DECK = { slides: [{ id: 's1', background: '#ffffff', elements: [
  text('words', 40, 'Hello wonderful world'),
  text('fresh', 150, 'Double-click to edit'),
  text('ph', 260, '', { placeholder: 'Click to add title' }),
  text('fields', 370, 'Page {{page}} and $x^2$ here'),
  text('tick', 480, 'Tick here'),
  text('menu', 590, 'Menu words'),
  text('pages', 40, 'Page {{page}} of {{pages}} here', { x: 850, w: 410, h: 70, fontSize: 28 }),
  text('date', 130, 'Today {{date}} done', { x: 850, w: 410, h: 70, fontSize: 28 }),
  text('inline', 220, 'Energy $E=mc^2$ then more', { x: 850, w: 410, h: 70, fontSize: 28 }),
  text('block', 310, 'Area $$\\pi r^2$$ done', { x: 850, w: 410, h: 200, fontSize: 28 }),
  // eleven more slides, so {{pages}} has two digits to click between
] }, ...Array.from({ length: 11 }, (_, i) => ({ id: `more${i}`, background: '#ffffff', elements: [] }))] }

async function open(browser, { touch = false, standard = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: touch })
  await ctx.addInitScript((std) => {
    try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {}
    // WebKit has only caretRangeFromPoint; take the standard API away to drive that path
    if (!std) delete Document.prototype.caretPositionFromPoint
  }, standard)
  await ctx.route(/^https?:/, (r) => r.abort())
  await ctx.routeWebSocket(/.*/, (ws) => ws.close())
  const p = await ctx.newPage()
  p.errors = []
  p.on('pageerror', (e) => p.errors.push(e.message))
  await p.goto('file://' + SHELL)
  await p.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-stage-scale'))
  await p.evaluate((d) => {
    const doc = JSON.parse(JSON.stringify(window.bento.doc))
    doc.slides = d.slides
    window.bento.loadDoc(JSON.stringify(doc))
  }, DECK)
  await p.waitForTimeout(400)
  return { ctx, p }
}

const html = (p, id) => p.evaluate((i) => window.bento.doc.slides[0].elements.find((e) => e.id === i)?.html, id)
// the client point just inside the left edge of character `at` of `word`
const charPoint = (p, id, word, at) => p.evaluate(([i, w, k]) => {
  const inner = document.querySelector(`.ed-stage-scale [data-el-id="${i}"] .bento-text-inner`)
  const walk = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const s = n.data.indexOf(w)
    if (s < 0) continue
    const r = document.createRange(); r.setStart(n, s + k); r.setEnd(n, s + k + 1)
    const b = r.getBoundingClientRect()
    return { x: b.left + 1, y: b.top + b.height / 2 }
  }
  return null
}, [id, word, at])
const boxPoint = async (p, id) => {
  const b = await p.locator(`.ed-stage-scale [data-el-id="${id}"] .bento-text-inner`).boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
const selection = (p) => p.evaluate(() => {
  const s = getSelection()
  const inner = document.querySelector('.ed-stage-scale .bento-editing .bento-text-inner')
  return { open: !!inner, inside: !!inner && !!s.anchorNode && inner.contains(s.anchorNode), collapsed: s.isCollapsed, text: s.toString() }
})
const leave = async (p) => { await p.keyboard.press('Escape'); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await p.waitForTimeout(100) }

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true })
try {
  for (const standard of [true, false]) {
    console.log(`\na double-click in a word (${standard ? 'caretPositionFromPoint' : 'caretRangeFromPoint only'})\n`)
    const { ctx, p } = await open(browser, { standard })
    const apis = await p.evaluate(() => [typeof document.caretPositionFromPoint, typeof document.caretRangeFromPoint])
    ok(apis[1] === 'function' && apis[0] === (standard ? 'function' : 'undefined'), `the page has ${standard ? 'both APIs' : 'only caretRangeFromPoint'} (${apis})`)
    // "wonderful": the point at the left edge of its fourth letter, the d
    const pt = await charPoint(p, 'words', 'wonderful', 3)
    await p.mouse.dblclick(pt.x, pt.y)
    await p.waitForTimeout(200)
    const s = await selection(p)
    ok(s.open && s.inside && s.collapsed, `the box opens with a caret, nothing selected (${JSON.stringify(s)})`)
    await p.keyboard.type('X')
    await leave(p)
    ok((await html(p, 'words')) === 'Hello wonXderful world', `X lands where the click was, the rest intact (got ${JSON.stringify(await html(p, 'words'))})`)
    ok(p.errors.length === 0, `no page errors${p.errors.length ? ': ' + p.errors.join(' | ') : ''}`)
    await ctx.close()
  }

  console.log('\ntouch: a tap on the selected box\n')
  {
    const { ctx, p } = await open(browser, { touch: true })
    const pt = await charPoint(p, 'words', 'world', 2)
    await p.touchscreen.tap(pt.x, pt.y)
    await p.waitForTimeout(400)
    await p.touchscreen.tap(pt.x, pt.y)
    await p.waitForTimeout(400)
    const s = await selection(p)
    ok(s.open && s.inside && s.collapsed, `the second tap opens the box with a caret (${JSON.stringify(s)})`)
    await p.keyboard.type('X')
    await leave(p)
    ok((await html(p, 'words')) === 'Hello wonderful woXrld', `X lands under the finger (got ${JSON.stringify(await html(p, 'words'))})`)
    await ctx.close()
  }

  const { ctx, p } = await open(browser)

  console.log('\nwhere select-all stays\n')
  const before = await p.evaluate(() => window.bento.doc.slides[0].elements.map((e) => e.id))
  const stage = await p.locator('.ed-stage-scale').boundingBox()
  await p.keyboard.press('t')
  await p.waitForTimeout(150)
  await p.mouse.click(stage.x + stage.width - 160, stage.y + stage.height - 80)
  await p.waitForTimeout(300)
  const made = (await p.evaluate(() => window.bento.doc.slides[0].elements.map((e) => e.id))).find((i) => !before.includes(i))
  const fresh = await selection(p)
  ok(!!made && fresh.open && fresh.text.trim() === 'Double-click to edit', `a box just inserted opens with its starter text selected (${JSON.stringify(fresh)})`)
  await leave(p)

  const m = await boxPoint(p, 'menu')
  await p.mouse.click(m.x, m.y)
  await p.waitForTimeout(150)
  await p.mouse.click(m.x, m.y, { button: 'right' })
  await p.waitForTimeout(250)
  await p.locator('.ed-ctxmenu .ed-ctxmenu-item').filter({ hasText: /Edit text/ }).first().click()
  await p.waitForTimeout(200)
  const viaMenu = await selection(p)
  ok(viaMenu.open && viaMenu.text === 'Menu words', `the context menu's Edit text selects everything (${JSON.stringify(viaMenu)})`)
  await leave(p)

  console.log('\nan empty placeholder\n')
  await p.mouse.dblclick(...Object.values(await boxPoint(p, 'ph')))
  await p.waitForTimeout(200)
  const ph = await selection(p)
  ok(ph.open && ph.inside && ph.collapsed, `it opens with a caret and no selection (${JSON.stringify(ph)})`)
  await p.keyboard.type('Hi')
  const phTyped = await p.evaluate(() => { const n = document.querySelector('.ed-stage-scale .bento-editing .bento-text-inner'); return n ? { text: n.textContent, opacity: getComputedStyle(n).opacity } : null })
  ok(phTyped?.text === 'Hi' && phTyped.opacity === '1', `typing there writes in the box at full strength, the prompt gone (${JSON.stringify(phTyped)})`)
  await leave(p)
  ok((await html(p, 'ph')) === 'Hi', `and that is what it saves (got ${JSON.stringify(await html(p, 'ph'))})`)

  console.log('\ntyping with a box selected\n')
  const w = await boxPoint(p, 'words')
  await p.mouse.click(w.x, w.y)
  await p.waitForTimeout(200)
  await p.keyboard.type('Z')
  await leave(p)
  ok((await html(p, 'words')) === 'Hello wonderful worldZ', `a key typed at a selected box goes at the end, nothing deleted (got ${JSON.stringify(await html(p, 'words'))})`)
  const f = await boxPoint(p, 'fresh')
  await p.mouse.click(f.x, f.y)
  await p.waitForTimeout(200)
  await p.keyboard.type('Q')
  await leave(p)
  ok((await html(p, 'fresh')) === 'Q', `a box still holding its starter text is replaced (got ${JSON.stringify(await html(p, 'fresh'))})`)

  console.log('\na backtick after a pointer entry\n')
  const tk = await charPoint(p, 'tick', 'here', 0)
  await p.mouse.dblclick(tk.x, tk.y)
  await p.waitForTimeout(200)
  await p.keyboard.type('`')
  await leave(p)
  const ticked = await html(p, 'tick')
  ok(ticked === 'Tick `here' && !ticked.includes('<code'), `it types a backtick at the caret (got ${JSON.stringify(ticked)})`)

  console.log('\nfields and maths\n')
  const fp = await charPoint(p, 'fields', 'and', 1)
  await p.mouse.dblclick(fp.x, fp.y)
  await p.waitForTimeout(250)
  const fs = await selection(p)
  ok(fs.open && fs.inside && fs.collapsed, `a box with {{page}} and $…$ opens with a caret inside (${JSON.stringify(fs)})`)
  const raw = await p.evaluate(() => document.querySelector('.ed-stage-scale .bento-editing .bento-text-inner')?.textContent)
  ok(raw === 'Page {{page}} and $x^2$ here', `showing its source while open (${JSON.stringify(raw)})`)
  await leave(p)
  ok((await html(p, 'fields')) === 'Page {{page}} and $x^2$ here', 'and closes unchanged')

  console.log('\na click in a box that switches to its source\n')
  // the point at the middle of a formula (its MathML box)
  const formulaPoint = (id) => p.evaluate((i) => {
    const b = document.querySelector(`.ed-stage-scale [data-el-id="${i}"] .bento-text-inner math`)?.getBoundingClientRect()
    return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null
  }, id)
  const shown = (id) => p.evaluate((i) => document.querySelector(`.ed-stage-scale [data-el-id="${i}"] .bento-text-inner`)?.textContent, id)
  const tokens = ['{{page}}', '{{pages}}', '{{date}}', '$E=mc^2$', '$$\\pi r^2$$']
  // double-click at `pt`, type Z, close; then put the box back
  const clickType = async (id, pt, want, label) => {
    const src = await html(p, id)
    await p.mouse.dblclick(pt.x, pt.y)
    await p.waitForTimeout(250)
    const s = await selection(p)
    await p.keyboard.type('Z')
    await leave(p)
    const got = await html(p, id)
    const intact = tokens.filter((t) => src.includes(t)).every((t) => got.includes(t))
    ok(s.open && s.collapsed && intact && got === want, `${label}: ${JSON.stringify(got)}${got === want ? '' : ` (wanted ${JSON.stringify(want)})`}`)
    await p.evaluate(() => window.bento.undo())
    await p.waitForTimeout(150)
    ok((await html(p, id)) === src, `${label}: and undo puts it back`)
  }
  ok((await shown('pages')) === 'Page 1 of 12 here', `the fields box shows resolved values (${JSON.stringify(await shown('pages'))})`)
  await clickType('pages', await charPoint(p, 'pages', 'here', 2), 'Page {{page}} of {{pages}} heZre', '{{page}}/{{pages}}: in "here", after both fields')
  await clickType('pages', await charPoint(p, 'pages', ' of ', 2), 'Page {{page}} oZf {{pages}} here', 'between the two fields')
  await clickType('pages', await charPoint(p, 'pages', 'Page', 2), 'PaZge {{page}} of {{pages}} here', 'before both fields')
  await clickType('pages', await charPoint(p, 'pages', '12', 1), 'Page {{page}} of {{pages}} hereZ', 'between the digits of {{pages}}: the end')
  // a click on a one-character value lands on one of its edges, which IS a
  // place in the source (before or after the token), never inside it
  {
    const src = await html(p, 'pages')
    await p.mouse.dblclick(...Object.values(await charPoint(p, 'pages', '1 of', 0)))
    await p.waitForTimeout(250)
    await p.keyboard.type('Z')
    await leave(p)
    const got = await html(p, 'pages')
    ok(['Page Z{{page}} of {{pages}} here', 'Page {{page}}Z of {{pages}} here', 'Page {{page}} of {{pages}} hereZ'].includes(got), `on the {{page}} digit: beside the token or at the end, never in it (${JSON.stringify(got)})`)
    await p.evaluate(() => window.bento.undo())
    await p.waitForTimeout(150)
    ok((await html(p, 'pages')) === src, 'and undo puts it back')
  }
  const day = (await shown('date')).slice('Today '.length, -' done'.length)
  ok(day.length > 4, `{{date}} shows a date (${JSON.stringify(day)})`)
  await clickType('date', await charPoint(p, 'date', day, Math.floor(day.length / 2)), 'Today {{date}} doneZ', `{{date}}: in the middle of "${day}", the end`)
  await clickType('date', await charPoint(p, 'date', 'done', 2), 'Today {{date}} doZne', '{{date}}: in "done", after the field')
  await clickType('date', await charPoint(p, 'date', 'Today', 2), 'ToZday {{date}} done', '{{date}}: in "Today", before the field')
  await clickType('inline', await charPoint(p, 'inline', 'then', 2), 'Energy $E=mc^2$ thZen more', 'inline $…$: in "then", after the formula')
  await clickType('inline', await charPoint(p, 'inline', 'Energy', 2), 'EnZergy $E=mc^2$ then more', 'inline $…$: in "Energy", before it')
  await clickType('inline', await formulaPoint('inline'), 'Energy $E=mc^2$ then moreZ', 'inline $…$: in the formula, the end')
  await clickType('block', await charPoint(p, 'block', 'done', 2), 'Area $$\\pi r^2$$ doZne', 'display $$…$$: in "done", after the formula')
  await clickType('block', await formulaPoint('block'), 'Area $$\\pi r^2$$ doneZ', 'display $$…$$: in the formula, the end')

  ok(p.errors.length === 0, `no page errors${p.errors.length ? ': ' + p.errors.join(' | ') : ''}`)
  await ctx.close()
} finally {
  await browser.close()
}
console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
