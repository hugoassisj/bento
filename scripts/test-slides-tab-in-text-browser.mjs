// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// Tab inside an open text box never leaves it.
//
//   npm run build:single --prefix slides && node scripts/test-slides-tab-in-text-browser.mjs
//
// WHAT THIS PROVES, with real keys and clicks on the built shell: Tab on a
// plain line used to move focus out of the box, which ended the edit, and the
// next keys reopened the still-selected box with everything selected and
// replaced it (or Enter pressed whatever control took focus). Now, editing:
//   1. the reproduction (type two lines, Tab, type) keeps all three lines,
//      the caret never leaves, and the third line is a first-level bullet;
//   2. Tab on a plain line with words makes that line a bullet, caret kept;
//   3. ⌘Z straight after restores the box as it was;
//   4. Shift+Tab on a first-level bullet makes it a plain line again, and on a
//      plain line changes nothing — focus stays in both cases;
//   5. nested bullets still nest and un-nest; Enter after a Tab is a new line,
//      not a press on some panel control; a table cell still moves on Tab;
//   6. with text SELECTED, Tab makes every selected line a bullet (a bullet
//      already in a list nests) and keeps the same text selected, so typing
//      replaces it; Shift+Tab moves every selected line back out. Entered
//      every way a selection arises: right-click › Edit text (everything),
//      T and a click (the starter text), a double-click, a partial selection
//      over several lines made with Shift+arrows (either direction), and one
//      inside an existing list. ⌘Z straight after brings the lines and the
//      selection back;
//   7. every line shape is a line: paragraph and heading lines (a heading
//      keeps its size inside the bullet), a numbered list beside the lines
//      (joined like a bulleted one), an empty item inside the selection
//      (moves with the rest), a <br> inside bold (each visual line is its
//      own bullet, bold on both sides). Tab never makes an empty bullet;
//   8. white space alone (a space, a no-break space) never makes a line
//      count, and a selection edge between nodes (between list items, between
//      lines of the box, at the start or end of a block or of bold, as other
//      browsers and scripts place it) keeps the selection: typing after the
//      Tab replaces the same text;
//   9. which lines count is one rule, read from the selection as made: a
//      line with something to read counts when a character from its first
//      readable one to its last is selected (a bold space between words too;
//      leading white space never), and an empty line or item (a <br>, white
//      space or a no-break space only, nothing at all) when the selection
//      covers it. Triple-click, Home then Shift+Down, Shift+Right with
//      Ctrl/⌘+B, and edges set through the Selection API.
import { fileURLToPath } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const SHELL = process.env.SHELL_HTML || fileURLToPath(new URL('../slides/dist-single/Bento_Slides.bento.html', import.meta.url))

let checks = 0
let failures = 0
function ok(cond, msg) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'
const norm = (h) => (h ?? '').replace(/\s+/g, ' ').replace(/<br>(?=<\/li>)/g, '')

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  await ctx.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
  await ctx.route(/^https?:/, (r) => r.abort())
  await ctx.routeWebSocket(/.*/, (ws) => ws.close())
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('file://' + SHELL)
  await p.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-stage-scale'))
  await p.evaluate(() => {
    const d = JSON.parse(JSON.stringify(window.bento.doc))
    const text = (id, y, html, extra = {}) => ({ id, type: 'text', x: 120, y, w: 520, h: 150, rotation: 0, opacity: 1, html, fontSize: 28, color: '#1E2A3A', align: 'left', ...extra })
    d.slides = [{ id: 's1', background: '#ffffff', elements: [
      text('lines', 260, 'Alpha<div>Beta</div>'),
      text('list', 440, '<ul><li>One</li><li>Two</li></ul>'),
      // the selection cases: smaller, so everything fits the 1280×720 slide
      text('menu', 600, 'One<div>Two</div><div>Three</div>', { w: 250, h: 100, fontSize: 20 }),
      text('dbl', 600, 'One<div>Two</div><div>Three</div>', { x: 400, w: 250, h: 100, fontSize: 20 }),
      text('mixed', 600, 'Intro<ul><li>One</li></ul>', { x: 700, w: 250, h: 100, fontSize: 20 }),
      text('part', 20, 'Alpha<div>Beta</div><div>Gamma</div><div>Delta</div>', { x: 700, w: 250, h: 130, fontSize: 20 }),
      text('items', 20, '<ul><li>One</li><li>Two</li><li>Three</li></ul>', { x: 980, w: 280, h: 120, fontSize: 20 }),
      { id: 'tbl', type: 'table', x: 700, y: 440, w: 420, h: 120, rotation: 0, opacity: 1, columns: [{ w: 1 }, { w: 1 }], header: false,
        rows: [{ cells: [{ html: 'A' }, { html: 'B' }] }, { cells: [{ html: 'C' }, { html: 'D' }] }], style: {} },
    ] }]
    window.bento.loadDoc(JSON.stringify(d))
  })
  await p.waitForTimeout(400)

  const editingInner = '.ed-stage-scale .bento-editing .bento-text-inner'
  const live = () => p.evaluate((s) => document.querySelector(s)?.innerHTML ?? null, editingInner)
  const focusIn = () => p.evaluate((s) => { const n = document.querySelector(s); return !!n && n.contains(document.activeElement) }, editingInner)
  const html = (id) => p.evaluate((i) => window.bento.doc.slides[0].elements.find((e) => e.id === i)?.html, id)
  const texts = () => p.evaluate(() => window.bento.doc.slides[0].elements.filter((e) => e.type === 'text').map((e) => e.id))
  const edit = async (id) => {
    const b = await p.locator(`.ed-stage-scale [data-el-id="${id}"]`).boundingBox()
    await p.mouse.dblclick(b.x + 30, b.y + 20)
    await p.waitForTimeout(200)
  }
  const caretAfter = (word) => p.evaluate(([s, w]) => {
    const root = document.querySelector(s)
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.data.trim() === w) {
      const r = document.createRange(); r.setStart(n, n.data.length); r.collapse(true)
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); return true
    }
    return false
  }, [editingInner, word])
  const commit = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(250); await p.keyboard.press('Escape') }

  console.log('\nthe reproduction: two lines, Tab, type\n')
  const before = await texts()
  const stage = await p.locator('.ed-stage-scale').boundingBox()
  await p.keyboard.press('t')
  await p.waitForTimeout(150)
  await p.mouse.click(stage.x + 200, stage.y + 60)
  await p.waitForTimeout(300)
  const id = (await texts()).find((i) => !before.includes(i))
  ok(!!id && await focusIn(), 'T and a click open a new text box')
  await p.keyboard.type('Revenue')
  await p.keyboard.press('Enter')
  await p.keyboard.type('Costs')
  await p.keyboard.press('Enter')
  await p.keyboard.press('Tab')
  await p.waitForTimeout(150)
  ok(await focusIn(), 'after Tab the caret is still in the box and the edit is open')
  await p.keyboard.type('Cloud spend')
  const typed = norm(await live())
  ok(/<ul><li>Cloud spend<\/li><\/ul>/.test(typed), `the third line is a first-level bullet (${typed})`)
  await commit()
  const saved = norm(await html(id))
  ok(saved.includes('Revenue') && saved.includes('Costs') && /<li>Cloud spend<\/li>/.test(saved), `committed, all three lines are there (${saved})`)

  console.log('\nTab on a plain line with words\n')
  await edit('lines')
  await caretAfter('Beta')
  await p.keyboard.press('Tab')
  ok(await focusIn(), 'focus stays in the box')
  ok(/<ul><li>Beta<\/li><\/ul>/.test(norm(await live())) && norm(await live()).startsWith('Alpha'), `the caret's line becomes a bullet, the line above stays plain (${norm(await live())})`)
  await p.keyboard.type('!')
  ok(/<li>Beta!<\/li>/.test(norm(await live())), 'the caret stayed at the end of the line')

  await commit()
  ok(norm(await html('lines')) === 'Alpha<ul><li>Beta!</li></ul>', `committed, the bullet is saved (${norm(await html('lines'))})`)
  await p.evaluate(() => window.bento.undo())
  await p.waitForTimeout(200)

  console.log('\n⌘Z straight after\n')
  await edit('lines')
  await caretAfter('Beta')
  await p.keyboard.press('Tab')
  await p.keyboard.press(`${MOD}+z`)
  await p.waitForTimeout(100)
  ok(norm(await live()) === 'Alpha<div>Beta</div>' && await focusIn(), `⌘Z after the Tab restores the plain line (${norm(await live())})`)
  await commit()
  ok(norm(await html('lines')) === 'Alpha<div>Beta</div>', `committed after the undo, the box is as it was (${norm(await html('lines'))})`)

  console.log('\nShift+Tab\n')
  await edit('lines')
  await caretAfter('Beta')
  await p.keyboard.press('Shift+Tab')
  ok(await focusIn() && norm(await live()) === 'Alpha<div>Beta</div>', `on a plain line it changes nothing and keeps focus (${norm(await live())})`)
  await p.keyboard.press('Tab')
  await p.keyboard.press('Shift+Tab')
  ok(await focusIn(), 'on a first-level bullet focus stays')
  ok(!/<li>/.test(norm(await live())) && norm(await live()).includes('Beta'), `and the bullet is a plain line again (${norm(await live())})`)
  await commit()

  console.log('\nnested bullets, Enter, table cells\n')
  await edit('list')
  await caretAfter('Two')
  await p.keyboard.press('Tab')
  ok(norm(await live()) === '<ul><li>One<ul><li>Two</li></ul></li></ul>' && await focusIn(), `Tab nests the second item (${norm(await live())})`)
  await p.keyboard.press('Shift+Tab')
  ok(norm(await live()) === '<ul><li>One</li><li>Two</li></ul>' && await focusIn(), 'Shift+Tab un-nests it')
  await caretAfter('One')
  await p.keyboard.press('Shift+Tab')
  ok(norm(await live()) === '<div>One</div><ul><li>Two</li></ul>' && await focusIn(), `Shift+Tab on the first top-level item makes it a line above the rest of the list (${norm(await live())})`)
  await p.keyboard.press(`${MOD}+z`)
  ok(norm(await live()) === '<ul><li>One</li><li>Two</li></ul>', `and ⌘Z straight after puts it back (${norm(await live())})`)
  await commit()

  const panelW = () => p.evaluate(() => document.querySelector('.ed-props')?.getBoundingClientRect().width ?? 0)
  const w0 = await panelW()
  await edit('lines')
  await caretAfter('Beta')
  await p.keyboard.press('Tab')
  await p.keyboard.press('Enter')
  await p.waitForTimeout(250)
  ok(await focusIn() && (await panelW()) === w0, `Enter after a Tab is a new line in the box; the panel stays (${w0} → ${await panelW()})`)
  await commit()

  const cell = await p.locator('.ed-stage-scale [data-el-id="tbl"] td').first().boundingBox()
  await p.mouse.dblclick(cell.x + cell.width / 2, cell.y + cell.height / 2)
  await p.waitForTimeout(200)
  await p.keyboard.press('Tab')
  await p.waitForTimeout(150)
  const nowIn = await p.evaluate(() => (document.activeElement?.closest?.('td')?.textContent ?? document.activeElement?.textContent ?? '').trim())
  ok(nowIn === 'B', `in a table cell, Tab still moves to the next cell (now in "${nowIn}")`)

  await p.keyboard.press('Escape')
  await p.waitForTimeout(250)
  await p.keyboard.press('Escape')

  // ── 6. Tab with text selected ──────────────────────────────────────────
  const selText = () => p.evaluate(() => getSelection().toString().replace(/\s+/g, ' ').trim())
  const liveText = () => p.evaluate((s) => document.querySelector(s)?.textContent ?? null, editingInner)
  // the selection as text offsets in the box, and the lines it covers
  const selInfo = () => p.evaluate((s) => {
    const root = document.querySelector(s)
    const sel = getSelection()
    const r = sel.getRangeAt(0)
    const at = (n, o) => { const x = document.createRange(); x.selectNodeContents(root); x.setEnd(n, o); return x.toString().length }
    return { from: at(r.startContainer, r.startOffset), to: at(r.endContainer, r.endOffset), collapsed: r.collapsed, text: root.textContent }
  }, editingInner)
  // every text run with a selected character (or the caret's) sits in a list
  // item, and every other run does not
  const bulletsMatchSelection = () => p.evaluate((s) => {
    const root = document.querySelector(s)
    const r = getSelection().getRangeAt(0)
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const bad = []
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.data.replace(/\u200b/g, '')) continue
      const lo = n === r.startContainer ? r.startOffset : 0
      const hi = n === r.endContainer ? r.endOffset : n.data.length
      const inside = r.collapsed ? r.intersectsNode(n) : r.intersectsNode(n) && hi > lo && !(n === r.startContainer && r.startOffset === n.data.length)
      if (inside !== !!n.parentElement.closest('li')) bad.push(`${n.data}${inside ? ' (selected, no bullet)' : ' (not selected, bullet)'}`)
    }
    return bad
  }, editingInner)
  const typeOver = async (label, info) => {
    await p.keyboard.type('New')
    const want = info.text.slice(0, info.from) + 'New' + info.text.slice(info.to)
    ok((await liveText()) === want, `${label}: typing replaces exactly the selected text ("${await liveText()}", wanted "${want}")`)
  }

  console.log('\nTab with everything selected by right-click › Edit text\n')
  {
    const b = await p.locator('.ed-stage-scale [data-el-id="menu"]').boundingBox()
    await p.mouse.click(b.x + 30, b.y + 20, { button: 'right' })
    await p.waitForTimeout(200)
    await p.locator('.ed-ctxmenu .ed-ctxmenu-item').filter({ hasText: /Edit text/ }).first().click()
    await p.waitForTimeout(200)
    ok(await focusIn() && (await selText()) === 'One Two Three', `Edit text opens the box with everything selected ("${await selText()}")`)
    await p.keyboard.press('Tab')
    ok(await focusIn() && norm(await live()) === '<ul><li>One</li><li>Two</li><li>Three</li></ul>', `Tab makes every selected line a bullet (${norm(await live())})`)
    ok((await selText()) === 'One Two Three', `and all three lines stay selected ("${await selText()}")`)
    await p.keyboard.type('New')
    ok(norm(await live()) === '<ul><li>New</li></ul>', `typing replaces the selection with one bullet (${norm(await live())})`)
    await commit()
    ok(norm(await html('menu')) === '<ul><li>New</li></ul>', `committed (${norm(await html('menu'))})`)
  }

  console.log('\nTab on the starter text of a box made with T and a click\n')
  {
    const before = await texts()
    await p.keyboard.press('t')
    await p.waitForTimeout(150)
    await p.mouse.click(stage.x + stage.width * 1000 / 1280, stage.y + stage.height * 250 / 720)
    await p.waitForTimeout(300)
    const nid = (await texts()).find((i) => !before.includes(i))
    const starter = await selText()
    ok(!!nid && await focusIn() && starter.length > 0 && starter === (await liveText()).trim(), `the new box opens with its starter text selected ("${starter}")`)
    await p.keyboard.press('Tab')
    ok(norm(await live()) === `<ul><li>${starter}</li></ul>`, `Tab makes the starter line a bullet (${norm(await live())})`)
    ok((await selText()) === starter, `and the starter text stays selected ("${await selText()}")`)
    await p.keyboard.type('New')
    ok(norm(await live()) === '<ul><li>New</li></ul>', `typing replaces it inside the bullet (${norm(await live())})`)
    await commit()
    ok(norm(await html(nid)) === '<ul><li>New</li></ul>', `committed (${norm(await html(nid))})`)
  }

  console.log('\nTab after a double-click\n')
  {
    await edit('dbl')
    const info = await selInfo()
    console.log(`        (the double-click left ${info.collapsed ? 'a caret' : `"${await selText()}" selected`})`)
    await p.keyboard.press('Tab')
    ok(await focusIn(), 'focus stays in the box')
    const bad = await bulletsMatchSelection()
    ok(bad.length === 0, `every line the double-click's selection covers is a bullet, no other is (${norm(await live())}${bad.length ? '; ' + bad.join(', ') : ''})`)
    const after = await selInfo()
    ok(after.from === info.from && after.to === info.to && after.text === info.text, `the selection is the same text as before the Tab (${after.from}–${after.to}, was ${info.from}–${info.to})`)
    await typeOver('double-click', info)
    await commit()
  }

  console.log('\nTab and Shift+Tab on part of several lines\n')
  {
    await edit('part')
    await caretAfter('Alpha')
    await p.keyboard.press('ArrowDown') // the caret into "Beta"
    await p.keyboard.press('Home')
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('ArrowRight')
    for (let i = 0; i < 6; i++) await p.keyboard.press('Shift+ArrowRight') // "ta", the line end, "Gam"
    const info = await selInfo()
    ok((await selText()) === 'ta Gam', `Shift+arrows select "ta" … "Gam" ("${await selText()}")`)
    await p.keyboard.press('Tab')
    ok(await focusIn() && norm(await live()) === 'Alpha<ul><li>Beta</li><li>Gamma</li></ul><div>Delta</div>', `Tab bullets the two lines the selection covers, not the others (${norm(await live())})`)
    ok((await selText()) === 'ta Gam', `the same text stays selected ("${await selText()}")`)
    await p.keyboard.press('Shift+Tab')
    ok(await focusIn() && norm(await live()) === 'Alpha<div>Beta</div><div>Gamma</div><div>Delta</div>', `Shift+Tab makes both plain lines again (${norm(await live())})`)
    ok((await selText()) === 'ta Gam', `still the same selection ("${await selText()}")`)
    await p.keyboard.press('Tab')
    await p.keyboard.press(`${MOD}+z`)
    await p.waitForTimeout(100)
    ok(norm(await live()) === 'Alpha<div>Beta</div><div>Gamma</div><div>Delta</div>' && (await selText()) === 'ta Gam', `⌘Z straight after a Tab puts the lines and the selection back (${norm(await live())}, "${await selText()}")`)
    await p.keyboard.press('Tab')
    await typeOver('part of two lines', info)
    ok(norm(await live()) === 'Alpha<ul><li>BeNewma</li></ul><div>Delta</div>', `which leaves one bullet (${norm(await live())})`)
    await commit()
    ok(norm(await html('part')) === 'Alpha<ul><li>BeNewma</li></ul><div>Delta</div>', `committed (${norm(await html('part'))})`)
    await p.evaluate(() => window.bento.undo())
    await p.waitForTimeout(200)

    // the same selection made backwards keeps its direction
    await edit('part')
    await caretAfter('Gamma')
    await p.keyboard.press('Home')
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('ArrowRight')
    for (let i = 0; i < 6; i++) await p.keyboard.press('Shift+ArrowLeft')
    ok((await selText()) === 'ta Gam', `Shift+ArrowLeft selects the same text backwards ("${await selText()}")`)
    await p.keyboard.press('Tab')
    await p.keyboard.press('Shift+ArrowRight')
    ok((await selText()) === 'a Gam', `after Tab the selection still grows and shrinks from where it was dragged ("${await selText()}")`)
    await commit()
    await p.evaluate(() => window.bento.undo())
    await p.waitForTimeout(200)
  }

  console.log('\nTab and Shift+Tab on a selection inside a list\n')
  {
    await edit('items')
    await caretAfter('Two')
    await p.keyboard.press('ArrowLeft')
    for (let i = 0; i < 5; i++) await p.keyboard.press('Shift+ArrowRight') // "o", the line end, "Thr"
    const info = await selInfo()
    ok((await selText()) === 'o Thr', `selected "o" … "Thr" ("${await selText()}")`)
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li>One<ul><li>Two</li><li>Three</li></ul></li></ul>' && (await selText()) === 'o Thr', `Tab nests both selected items and keeps the selection (${norm(await live())})`)
    await p.keyboard.press('Shift+Tab')
    ok(norm(await live()) === '<ul><li>One</li><li>Two</li><li>Three</li></ul>' && (await selText()) === 'o Thr', `Shift+Tab un-nests both (${norm(await live())})`)
    await p.keyboard.press('Shift+Tab')
    ok(await focusIn() && norm(await live()) === '<ul><li>One</li></ul><div>Two</div><div>Three</div>', `Shift+Tab on two top-level items makes BOTH plain lines (${norm(await live())})`)
    ok((await selText()) === 'o Thr', `still the same selection ("${await selText()}")`)
    await typeOver('inside a list', info)
    await commit()
    ok(norm(await html('items')) === '<ul><li>One</li></ul><div>TwNewee</div>', `committed (${norm(await html('items'))})`)
  }

  console.log('\nTab on a plain line and a bullet selected together\n')
  {
    await edit('mixed')
    await p.keyboard.press(`${MOD}+a`)
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li>Intro<ul><li>One</li></ul></li></ul>', `every selected line goes one level deeper: the line becomes a bullet, the bullet nests under it (${norm(await live())})`)
    await p.keyboard.press('Shift+Tab')
    ok(norm(await live()) === '<div>Intro</div><ul><li>One</li></ul>', `Shift+Tab takes each one level back out (${norm(await live())})`)
    ok((await selText()) === 'Intro One', `the selection stays on both ("${await selText()}")`)
    await commit()
  }

  // ── 7. every line shape is a line ──────────────────────────────────────
  // One box per case, opened with right-click › Edit text (everything
  // selected) or a click on a word (a caret there), then real keys.
  const oneBox = async (h) => {
    await p.evaluate((h) => {
      const d = JSON.parse(JSON.stringify(window.bento.doc))
      d.slides = [{ id: 's1', background: '#ffffff', elements: [{ id: 'x', type: 'text', x: 120, y: 80, w: 800, h: 520, rotation: 0, opacity: 1, html: h, fontSize: 28, color: '#1E2A3A', align: 'left' }] }]
      window.bento.loadDoc(JSON.stringify(d))
    }, h)
    await p.waitForTimeout(300)
  }
  const editAll = async () => {
    const b = await p.locator('.ed-stage-scale [data-el-id="x"]').boundingBox()
    await p.mouse.click(b.x + 10, b.y + 10, { button: 'right' })
    await p.waitForTimeout(150)
    await p.locator('.ed-ctxmenu .ed-ctxmenu-item').filter({ hasText: /Edit text/ }).first().click()
    await p.waitForTimeout(150)
  }
  // a real click on character k of the first text that holds `word`
  const clickIn = async (word, k = 1) => {
    const at = await p.evaluate(([s, w, k]) => {
      const walk = document.createTreeWalker(document.querySelector(s), NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const i = n.data.indexOf(w)
        if (i < 0) continue
        const r = document.createRange(); r.setStart(n, i + k); r.setEnd(n, i + k + 1)
        const b = r.getBoundingClientRect()
        return { x: b.left + 1, y: b.top + b.height / 2 }
      }
      return null
    }, [editingInner, word, k])
    await p.mouse.click(at.x, at.y)
    await p.waitForTimeout(80)
  }
  const noEmptyBullet = (h) => !/<li>(<br>)?<\/li>/.test(h)

  console.log('\nparagraph and heading lines are lines\n')
  {
    // the formatting bar's Body text turns three lines into one <p> with <br>s
    await oneBox('Revenue<div>Costs</div><div>Margin</div>')
    await editAll()
    await p.locator('.ed-fmtbar [data-block="P"]').click()
    await p.waitForTimeout(150)
    ok(norm(await live()) === '<p>Revenue<br>Costs<br>Margin</p>', `Body text makes the lines one paragraph (${norm(await live())})`)
    await commit()
    await editAll()
    const before = await live()
    await p.keyboard.press('Tab')
    const after = norm(await live())
    ok(await focusIn() && after === '<ul><li>Revenue</li><li>Costs</li><li>Margin</li></ul>', `Tab makes every line of the paragraph a bullet, no empty bullet (${after})`)
    ok((await selText()) === 'Revenue Costs Margin', `and all three stay selected ("${await selText()}")`)
    await p.keyboard.press(`${MOD}+z`)
    ok((await live()) === before && (await selText()) === 'Revenue Costs Margin', `⌘Z straight after restores the paragraph and the selection (${norm(await live())})`)
    await p.keyboard.press('Tab')
    await p.keyboard.type('New')
    ok(norm(await live()) === '<ul><li>New</li></ul>', `typing replaces the selection (${norm(await live())})`)
    await commit()

    await oneBox('<h1>One</h1><h2>Two</h2>')
    await editAll()
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li><h1>One</h1></li><li><h2>Two</h2></li></ul>' && (await selText()) === 'One Two', `Tab bullets both headings, each keeping its size (${norm(await live())}, "${await selText()}")`)
    await p.keyboard.press('Shift+Tab')
    ok(norm(await live()) === '<h1>One</h1><h2>Two</h2>' && (await selText()) === 'One Two', `Shift+Tab gives the two headings back (${norm(await live())})`)
    await commit()

    await oneBox('<p>One</p><div>Two</div>')
    await editAll()
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li>One</li><li>Two</li></ul>', `a paragraph and a line selected together both become bullets (${norm(await live())})`)
    await commit()

    await oneBox('<p>One</p><p>Two</p>')
    await editAll()
    await clickIn('Two')
    await p.keyboard.press('Tab')
    const tabbed = norm(await live())
    ok(await focusIn() && tabbed === '<p>One</p><ul><li>Two</li></ul>' && noEmptyBullet(tabbed), `Tab with the caret in a paragraph makes that paragraph a bullet (${tabbed})`)
    await p.keyboard.type('!')
    ok(norm(await live()) === '<p>One</p><ul><li>T!wo</li></ul>', `the caret stayed where it was clicked (${norm(await live())})`)
    await commit()

    await oneBox('Intro<h2>Head</h2>')
    await editAll()
    await clickIn('Head')
    await p.keyboard.press('Tab')
    ok(norm(await live()) === 'Intro<ul><li><h2>Head</h2></li></ul>', `Tab with the caret in a heading bullets it as a heading (${norm(await live())})`)
    await p.keyboard.press('Shift+Tab')
    ok(norm(await live()) === 'Intro<h2>Head</h2>', `Shift+Tab makes it the plain heading again (${norm(await live())})`)
    await commit()
  }

  console.log('\na numbered list next to the lines\n')
  {
    await oneBox('Lead<ol><li>One</li><li>Two</li></ol>')
    await editAll()
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ol><li>Lead<ol><li>One</li><li>Two</li></ol></li></ol>' && (await selText()) === 'Lead One Two', `every line goes one level deeper: Lead joins the numbered list, One and Two nest under it (${norm(await live())})`)
    await p.keyboard.press('Shift+Tab')
    ok(norm(await live()) === '<div>Lead</div><ol><li>One</li><li>Two</li></ol>' && (await selText()) === 'Lead One Two', `Shift+Tab takes every line one level back out (${norm(await live())})`)
    await commit()

    await oneBox('<ol><li>A</li></ol><div>B</div>')
    await editAll()
    await clickIn('B', 0)
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ol><li>A</li><li>B</li></ol>', `a line below a numbered list joins it (${norm(await live())})`)
    await commit()

    await oneBox('<ul><li>A</li></ul><div>B</div><ul><li>C</li></ul>')
    await editAll()
    await clickIn('B', 0)
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li>A</li><li>B</li><li>C</li></ul>', `a line between two lists joins them into one (${norm(await live())})`)
    await commit()
  }

  console.log('\nan empty item inside the selection\n')
  {
    await oneBox('<ul><li>Alpha</li><li><br></li><li>Gamma</li></ul>')
    await editAll()
    await p.keyboard.press('Shift+Tab')
    ok(norm(await live()) === '<div>Alpha</div><div><br></div><div>Gamma</div>', `Shift+Tab moves the empty item out with the others, no stray bullet (${norm(await live())})`)
    ok((await selText()).replace(/\s+/g, ' ') === 'Alpha Gamma', `the selection is kept ("${await selText()}")`)
    await p.keyboard.press(`${MOD}+z`)
    ok(norm(await live()) === '<ul><li>Alpha</li><li></li><li>Gamma</li></ul>', `⌘Z puts the list back (${norm(await live())})`)
    await p.keyboard.press(`${MOD}+a`)
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li>Alpha<ul><li></li><li>Gamma</li></ul></li></ul>', `Tab nests the empty item and Gamma side by side, not Gamma under the empty one (${norm(await live())})`)
    await commit()
  }

  console.log('\na line break inside bold\n')
  {
    await oneBox('<b>One<br>Two</b><div>Three</div>')
    await editAll()
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li><b>One</b></li><li><b>Two</b></li><li>Three</li></ul>' && (await selText()) === 'One Two Three', `each visual line becomes its own bullet and keeps its bold (${norm(await live())}, "${await selText()}")`)
    await p.keyboard.press(`${MOD}+z`)
    ok(norm(await live()) === '<b>One<br>Two</b><div>Three</div>', `⌘Z restores the bold run (${norm(await live())})`)
    await clickIn('Two')
    await p.keyboard.press('Tab')
    const h = norm(await live())
    const inItem = (w) => p.evaluate(([s, w]) => {
      const walk = document.createTreeWalker(document.querySelector(s), NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.data === w) return !!n.parentElement.closest('li') && !!n.parentElement.closest('b')
      return null
    }, [editingInner, w])
    ok(await inItem('Two') === true && await inItem('One') === false && !/<li>Three/.test(h), `with the caret in "Two" only that line becomes a bullet, still bold (${h})`)
    await commit()

    // the break is in an italic run AFTER the caret's text on the same line
    await oneBox('Lead <i>it<br>al</i> tail<br>Last')
    await editAll()
    await clickIn('Lead')
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li>Lead <i>it</i></li></ul><i>al</i> tail<br>Last', `with the caret before an italic run that holds a break, only the caret's visual line moves (${norm(await live())})`)
    await commit()
  }

  console.log('\na selection that only reaches the next line\n')
  {
    // Home, Shift+Down: the first item and the line break after it
    await oneBox('<ul><li>One</li><li>Two</li></ul>')
    await editAll()
    await clickIn('One')
    await p.keyboard.press('Home')
    await p.keyboard.press('Shift+ArrowDown')
    ok((await selText()).trim() === 'One', `Home, Shift+Down selects the first item up to the start of the next ("${await selText()}")`)
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li>One</li><li>Two</li></ul>', `Tab leaves both: the first item cannot nest, and Two has no selected character (${norm(await live())})`)
    await commit()

    // End, Shift+Right: only the break between two items
    await oneBox('<ul><li>One</li><li>Two</li></ul>')
    await editAll()
    await clickIn('One')
    await p.keyboard.press('End')
    await p.keyboard.press('Shift+ArrowRight')
    const onlyBreak = await p.evaluate(() => !getSelection().isCollapsed && getSelection().toString().trim() === '')
    ok(onlyBreak, `End, Shift+Right selects only the break after One`)
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li>One</li><li>Two</li></ul>', `Tab on it moves neither line (${norm(await live())})`)
    await p.keyboard.press('Shift+Tab')
    ok(norm(await live()) === '<ul><li>One</li><li>Two</li></ul>', `nor does Shift+Tab (${norm(await live())})`)
    await commit()
  }

  console.log('\nline breaks in the saved html between blocks are not lines\n')
  {
    // html written by hand or by a tool often has newlines between blocks;
    // they show nothing, so they must not become bullets
    await oneBox('One\n<div>Two</div>\n<ul>\n<li>A</li>\n</ul>\n<div>Three</div>')
    await editAll()
    await p.keyboard.press('Tab')
    const levels = () => p.evaluate((s) => {
      const out = {}
      const walk = document.createTreeWalker(document.querySelector(s), NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const w = n.data.trim()
        if (!w) { if (n.parentElement.closest('li') && !n.parentElement.closest('li').textContent.trim()) out['(blank bullet)'] = 1; continue }
        let d = 0
        for (let e = n.parentElement; e && !e.matches(s); e = e.parentElement) if (e.tagName === 'LI') d++
        out[w] = d
      }
      return out
    }, editingInner)
    const lv = await levels()
    ok(JSON.stringify(lv) === JSON.stringify({ One: 1, Two: 1, A: 2, Three: 1 }), `every visible line went one level deeper and no blank bullet appeared (${JSON.stringify(lv)}; ${norm(await live())})`)
    await commit()

    await oneBox('<ul><li>A</li></ul>\n<div>B</div>')
    await editAll()
    await clickIn('B', 0)
    await p.keyboard.press('Tab')
    ok(norm(await live()).replace(/ /g, '') === '<ul><li>A</li><li>B</li></ul>', `a line under a list joins it across a newline in the html (${norm(await live())})`)
    await commit()
  }

  // ── 8. white space and edges between nodes (set through the Selection
  // API, as other browsers can leave them; the keys are real) ──
  // a path is child indexes from the box, then the offset
  const selectPaths = (a, f) => p.evaluate(([s, a, f]) => {
    const root = document.querySelector(s)
    const at = (path) => { let n = root; for (const i of path.slice(0, -1)) n = n.childNodes[i]; return [n, path[path.length - 1]] }
    getSelection().setBaseAndExtent(...at(a), ...at(f))
    return getSelection().toString()
  }, [editingInner, a, f])
  const squash = (t) => t.replace(/[\s​]/g, '')
  const markersLeft = () => p.evaluate((s) => !!document.createTreeWalker(document.querySelector(s), NodeFilter.SHOW_COMMENT).nextNode(), editingInner)

  console.log('\nwhite space alone never makes a line count\n')
  for (const [label, h] of [['a space', '<div>One<br> <b>Two</b></div>'], ['a no-break space', '<div>One<br>&nbsp;<b>Two</b></div>']]) {
    await oneBox(h)
    await editAll()
    // from "ne" to the start of the bold: across the break and the white space
    const before = await selectPaths([0, 0, 1], [0, 3, 0])
    await p.keyboard.press('Tab')
    const after = norm(await live())
    ok(/^<ul><li>One<\/li><\/ul><div>(\s|&nbsp;)<b>Two<\/b><\/div>$/.test(after), `${label} after the break selected with "ne": only One moves, Two stays a plain line (${after})`)
    ok(squash(await selText()) === squash(before), `and the selection is the same text ("${await selText()}")`)
    await commit()
  }
  // but a space selected inside a line of words is on that line
  for (const [label, h, want] of [['a space', '<div>One two</div>', '<ul><li>One two</li></ul>'], ['a no-break space', '<div>One&nbsp;two</div>', '<ul><li>One&nbsp;two</li></ul>']]) {
    await oneBox(h)
    await editAll()
    await selectPaths([0, 0, 3], [0, 0, 4])
    await p.keyboard.press('Tab')
    ok(norm(await live()) === want, `${label} selected between two words: Tab makes its line an item (${norm(await live())})`)
    await commit()
  }

  // ── 9. which lines count: one rule, by where characters sit on their line
  // (not by which node holds them) and read from the selection as made ──
  console.log('\nwhich lines count, with real gestures\n')
  const tripleIn = async (word, k = 0) => {
    const at = await p.evaluate(([s, w, k]) => {
      const walk = document.createTreeWalker(document.querySelector(s), NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const i = n.data.indexOf(w)
        if (i < 0) continue
        const r = document.createRange(); r.setStart(n, i + k); r.setEnd(n, i + k + 1)
        const b = r.getBoundingClientRect()
        return { x: b.left + Math.max(1, b.width / 2), y: b.top + b.height / 2 }
      }
      return null
    }, [editingInner, word, k])
    await p.mouse.click(at.x, at.y, { clickCount: 3 })
    await p.waitForTimeout(80)
  }
  const SPACE_ITEM = '<ul><li>Zero</li><li>One</li><li>&nbsp;</li><li>Three</li></ul>'
  const ONE_IN = '<ul><li>Zero<ul><li>One</li></ul></li><li>&nbsp;</li><li>Three</li></ul>'
  const ONE_OUT = '<ul><li>Zero</li></ul><div>One</div><ul><li>&nbsp;</li><li>Three</li></ul>'
  for (const [how, pick] of [
    ['triple-click', () => tripleIn('One', 1)],
    ['Home then Shift+Down', async () => { await clickIn('One', 1); await p.keyboard.press('Home'); await p.keyboard.press('Shift+ArrowDown') }],
  ]) for (const [key, want] of [['Tab', ONE_IN], ['Shift+Tab', ONE_OUT]]) {
    await oneBox(SPACE_ITEM)
    await editAll()
    await clickIn('Zero', 1)
    await pick()
    await p.keyboard.press(key)
    ok(norm(await live()) === want, `"One" above an item holding only a no-break space, ${how}, ${key}: only One moves (${norm(await live())})`)
    await commit()
  }
  for (const [key, want] of [['Tab', '<ul><li>Zero</li><li>One<ul><li>&nbsp;</li></ul></li><li>Three</li></ul>'], ['Shift+Tab', '<ul><li>Zero</li><li>One</li></ul><div>&nbsp;</div><ul><li>Three</li></ul>']]) {
    await oneBox(SPACE_ITEM)
    await editAll()
    await clickIn('Zero', 1)
    await tripleIn('\u00a0')
    await p.keyboard.press(key)
    ok(norm(await live()) === want, `triple-click on the no-break-space item, ${key}: it moves, like an empty item (${norm(await live())})`)
    await commit()
  }
  {
    await oneBox(SPACE_ITEM)
    await editAll()
    await selectPaths([0, 2, 0], [0, 3, 0, 5])
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li>Zero</li><li>One<ul><li>&nbsp;</li><li>Three</li></ul></li></ul>', `from the no-break-space item's start to the end of Three: both nest under One (${norm(await live())})`)
    await commit()
  }
  {
    // a space made bold is its own node, and still between two words
    await oneBox('<div>One two</div><div>Three</div>')
    await editAll()
    await clickIn('One', 1)
    await p.keyboard.press('Home')
    for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowRight')
    await p.keyboard.press('Shift+ArrowRight')
    await p.keyboard.press(`${MOD}+b`)
    await p.waitForTimeout(60)
    const bold = norm(await live())
    await p.keyboard.press('Tab')
    ok(/<b>(\s|&nbsp;)<\/b>/.test(bold) && /^<ul><li>One<b>(\s|&nbsp;)<\/b>two<\/li><\/ul><div>Three<\/div>$/.test(norm(await live())), `a bold space between two words (Shift+Right, ${MOD}+B), Tab: its line becomes an item (${bold} -> ${norm(await live())})`)
    await commit()
  }
  for (const [label, a, want] of [['with "ne" of One', [0, 0, 1], '<ul><li>One</li></ul><div> Two</div>'], ['alone', [1, 0, 0], '<div>One</div><div> Two</div>']]) {
    await oneBox('<div>One</div><div>   Two</div>')
    await editAll()
    await selectPaths(a, [1, 0, 2])
    await p.keyboard.press('Tab')
    ok(norm(await live()) === want, `the leading spaces of "   Two" selected ${label}, Tab: Two stays a plain line (${norm(await live())})`)
    await commit()
  }
  for (const [label, h, a, f, want] of [
    ['an empty item before an end edge', '<ul><li>Zero</li><li>One</li><li></li><li>Three</li></ul>', [0, 1, 0, 0], [0, 3], '<ul><li>Zero<ul><li>One</li><li></li></ul></li><li>Three</li></ul>'],
    ['an item holding only a sub-list after a start edge', '<ul><li>One</li><li><ul><li>X</li></ul></li><li>Three</li></ul>', [0, 1], [0, 2, 0, 5], '<ul><li>One<ul><li><ul><li>X</li></ul></li><li>Three</li></ul></li></ul>'],
  ]) {
    await oneBox(h)
    await editAll()
    await selectPaths(a, f)
    await p.keyboard.press('Tab')
    ok(norm(await live()) === want, `${label}: it moves with the rest (${norm(await live())})`)
    await commit()
  }

  console.log('\na selection edge between nodes keeps the selection\n')
  {
    await oneBox('<ul><li>One</li><li>Two</li><li>Three</li></ul>')
    await editAll()
    await selectPaths([0, 2], [0, 2, 0, 3])
    ok((await selText()) === 'Thr', `an edge between the second and third items selects "Thr" ("${await selText()}")`)
    await p.keyboard.press('Tab')
    ok(norm(await live()) === '<ul><li>One</li><li>Two<ul><li>Three</li></ul></li></ul>' && (await selText()) === 'Thr', `Tab nests Three and keeps "Thr" selected (${norm(await live())}, "${await selText()}")`)
    await p.keyboard.type('Z')
    ok(norm(await live()) === '<ul><li>One</li><li>Two<ul><li>Zee</li></ul></li></ul>', `typing replaces "Thr" (${norm(await live())})`)
    await commit()

    // an end edge just after an empty item keeps that empty line selected
    await oneBox('<ul><li>One</li><li>Two</li><li><br></li><li>Four</li></ul>')
    await editAll()
    await selectPaths([0, 1, 0, 0], [0, 3])
    await p.keyboard.press('Tab')
    ok(/^<ul><li>One<ul><li>Two<\/li><li>(<br>)?<\/li><\/ul><\/li><li>Four<\/li><\/ul>$/.test(norm(await live())), `an end edge after an empty item: Tab nests Two and the empty line, Four stays (${norm(await live())})`)
    await commit()

    await oneBox('<ul><li>One<ul><li>Two</li></ul></li><li>Three</li></ul>')
    await editAll()
    await selectPaths([0, 0, 1, 0], [0, 0, 1, 0, 0, 2])
    await p.keyboard.press('Shift+Tab')
    ok(norm(await live()) === '<ul><li>One</li><li>Two</li><li>Three</li></ul>' && (await selText()) === 'Tw', `an edge at the start of a nested list: Shift+Tab un-nests Two and keeps "Tw" (${norm(await live())}, "${await selText()}")`)
    await p.keyboard.type('Z')
    ok(norm(await live()) === '<ul><li>One</li><li>Zo</li><li>Three</li></ul>', `typing replaces it (${norm(await live())})`)
    await commit()

    // every edge at the level of a list, a line block or the box itself: at
    // its start, between its children and at its end, as the start of a
    // selection running to the end and as the end of one from the start
    const SHAPES = [
      'Intro<ul><li>One</li><li>Two</li></ul><ol><li>Three</li></ol>',
      '<div>Alpha</div><p>Beta<br>Gamma</p><div><b>Delta</b></div>',
    ]
    let bad = 0
    let runs = 0
    for (const h of SHAPES) {
      await oneBox(h)
      await editAll()
      const edges = await p.evaluate((s) => {
        const root = document.querySelector(s)
        const out = []
        const path = (n) => { const a = []; for (; n !== root; n = n.parentNode) a.unshift([...n.parentNode.childNodes].indexOf(n)); return a }
        for (const el of [root, ...root.querySelectorAll('ul,ol,div,p,li,b')]) for (let i = 0; i <= el.childNodes.length; i++) out.push([...path(el), i])
        const texts = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        for (let n = w.nextNode(); n; n = w.nextNode()) texts.push(n)
        return { edges: out, first: [...path(texts[0]), 0], last: [...path(texts[texts.length - 1]), texts[texts.length - 1].data.length] }
      }, editingInner)
      await commit()
      // one open box per shape: ⌘Z puts it back between runs (checked)
      await oneBox(h)
      await editAll()
      for (const e of edges.edges) for (const [a, f] of [[e, edges.last], [edges.first, e], [edges.last, e]]) {
        for (const key of ['Tab', 'Shift+Tab']) {
          runs++
          const before = await selectPaths(a, f)
          const html0 = await live()
          await p.keyboard.press(key)
          const kept = squash(await selText()) === squash(before)
          const clean = !(await markersLeft())
          const moved = (await live()) !== html0
          let undone = true
          if (moved) { await p.keyboard.press(`${MOD}+z`); undone = (await live()) === html0 && squash(await selText()) === squash(before) }
          if (!kept || !clean || !undone) {
            bad++
            console.log(`        ${key} ${JSON.stringify(a)}→${JSON.stringify(f)} on ${h}: kept ${kept}, no marker ${clean}, undo ${undone} ("${before}" → "${await selText()}")`)
            await commit()
            await oneBox(h)
            await editAll()
          }
        }
      }
      await commit()
    }
    ok(bad === 0, `every edge between nodes keeps the selection, leaves no marker, and ⌘Z restores both (${runs - bad}/${runs})`)
  }

  console.log('\n⌘Z after Tab in a list puts the caret back on its own line\n')
  {
    await oneBox('<ul><li>One</li><li>Two</li></ul>')
    await editAll()
    await clickIn('Two')
    await p.keyboard.press('Home')
    await p.keyboard.press('Tab')
    await p.keyboard.press(`${MOD}+z`)
    await p.keyboard.type('X')
    ok(norm(await live()) === '<ul><li>One</li><li>XTwo</li></ul>', `the caret is at the start of Two again, not the end of One (${norm(await live())})`)
    await commit()
  }

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
