// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// window.bento.outline(), patch() and stats() in the packaged shell.
//
// The format side (slides/src/ops.ts, outline.ts) is held by
// scripts/test-slides-ops.ts in node. This holds what only the running
// editor can show: the surface exists; a patch lands as ONE undo step and
// one undo() restores the document byte for byte; a dry run and a refused
// patch change neither the document nor the undo history; the editor keeps
// its slide (a commit, not a document swap) and draws the new words; the
// real DOM sanitizers keep hostile markup out of the stored document and
// nothing executes; text inserted without a height is measured on the
// deck's fonts; a deck carrying sharing keys never shows them in an outline;
// the stale-edit guard and a retried patch.
// And what the reply promises, with the editor's own derive pass and the
// real sanitizers: a component copy keeps its words and its slot (slide 17);
// nothing is cut or coerced; a layout, a bound gap and an own-opacity binding
// (" /a") are never dropped in silence; notes are only said when true; a
// reply is bounded and ok means taken. On a deck that keeps moving before
// the patch (Shift+A on three shapes and two connectors), a write to what
// moves is refused with the way out (every connector that has to leave the
// frame, as one op list), which settles it; the rest of the deck settles,
// and no finding is reported on what keeps moving.
//
// The network is closed: http(s) aborted, WebSockets answered by a closed
// mock, offline mode on before the page loads.
//
// Run: (cd slides && npm run build:single) && node scripts/test-slides-patch-api-browser.mjs
// (BENTO_SHELL=<path> runs it against another build, e.g. the parent commit's.)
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

const shellPath = process.env.BENTO_SHELL || fileURLToPath(new URL('../slides/dist-single/Bento_Slides.bento.html', import.meta.url))
const shell = readFileSync(shellPath, 'utf8')
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'bento-patch-api-')))
const re = /(<script type="application\/bento\+json" id="bento-doc">)([\s\S]*?)(<\/script>)/
if (!re.test(shell)) throw new Error('no bento-doc block in ' + shellPath)
const withDoc = (doc) => shell.replace(re, (_, a, _b, c) => a + JSON.stringify(doc).replace(/</g, '\\u003c') + c)

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true })
let sockets = 0
async function open(file) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  await ctx.route(/^https?:/, (r) => r.abort())
  if (ctx.routeWebSocket) await ctx.routeWebSocket(/.*/, (ws) => { sockets++; ws.close() })
  await ctx.addInitScript(() => { try { localStorage.setItem('bento-offline', 'on') } catch { /* storage off */ } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('file://' + file)
  await page.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'), null, { timeout: 30000 })
  await page.waitForTimeout(600)
  return { ctx, page, errors }
}
// the document as an undo step restores it: `modified` is the save stamp,
// which no undo step carries (undodelta.ts)
const snap = (page) => page.evaluate(() => JSON.stringify({ ...window.bento.doc, modified: undefined }))

try {
  const plain = join(scratch, 'starter.bento.html')
  writeFileSync(plain, shell)

  console.log('\nthe surface')
  {
    const { ctx, page, errors } = await open(plain)
    const has = await page.evaluate(() => ['outline', 'patch', 'stats'].map((k) => typeof window.bento[k]))
    ok(has.every((t) => t === 'function'), `window.bento has outline, patch and stats (${has.join(', ')})`)
    if (has.every((t) => t === 'function')) {
      const o = await page.evaluate(() => window.bento.outline())
      const st = await page.evaluate(() => window.bento.stats())
      ok(Buffer.byteLength(o) < 15000 && o.includes('1/sd-title title'), `outline() of the starter: ${Buffer.byteLength(o)} B, addressed`)
      ok(st.slides === 19 && st.bytes > 100000 && o.includes(`hash ${st.hash}`) && Object.keys(st).sort().join() === 'assets,bound,bytes,elements,fonts,hash,literal,shown,slides', `stats(): ${st.slides} slides, ${st.bytes} B, the outline's hash, and only the issue's fields (${Object.keys(st).join(', ')})`)

      console.log('\none patch, one undo step')
      // a fresh page has no history: undo() is the control
      const j0 = await snap(page)
      await page.evaluate(() => window.bento.undo())
      ok(await snap(page) === j0, 'control: undo() on a fresh deck changes nothing')
      const dry = await page.evaluate(() => window.bento.patch([{ op: 'edits', id: '1/sd-title', text: 'X' }], { dryRun: true }))
      ok(dry.ok && dry.dryRun && !dry.committed && dry.applied.length === 1 && dry.applied[0].i === 0, 'a dry run reports the edit as applied (ok, dryRun, not committed)')
      ok(await snap(page) === j0, 'a dry run leaves the document as it was')
      await page.evaluate(() => window.bento.undo())
      ok(await snap(page) === j0, 'and leaves no undo step behind')
      const refused = await page.evaluate(() => window.bento.patch([{ op: 'edits', id: '1/sd-title', text: 'X' }, { op: 'edits', id: '1/no-such', text: 'Y' }]))
      ok(refused.ok === false && refused.err === 'refused' && !refused.committed && refused.applied.length === 0 && refused.skipped.length === 1 && refused.skipped[0].i === 1, 'a patch with a refused op is not ok, commits nothing, lists nothing as applied and says which op was refused')
      await page.evaluate(() => window.bento.undo())
      ok(await snap(page) === j0, 'a refused patch leaves no undo step either')

      // the editor on slide 5 while the agent edits slide 1: a commit keeps the view
      await page.evaluate(() => document.querySelectorAll('.ed-thumb')[4].click())
      await page.waitForTimeout(200)
      const real = await page.evaluate(() => window.bento.patch([{ op: 'edits', id: '1/sd-title', text: 'X marks the spot' }], { outline: true }))
      ok(real.ok && real.committed && real.dryRun === undefined, 'the patch commits')
      ok(JSON.stringify(real.applied) === JSON.stringify(dry.applied) && JSON.stringify(real.skipped) === JSON.stringify(dry.skipped) && JSON.stringify(real.findings) === JSON.stringify(dry.findings), `the dry run reported the same applied, skipped and findings (${real.applied[0].op})`)
      ok(/1\/sd-title title "X marks the spot"/.test(real.outline ?? ''), 'with { outline: true } the report shows the touched slide after')
      const active = await page.evaluate(() => document.querySelector('.ed-thumb.active')?.dataset.index)
      ok(active === '4', `the editor stays on the slide it was on (active thumb ${active})`)
      const j1 = await snap(page)
      const els = (j) => JSON.parse(j).slides.flatMap((s, si) => s.elements.map((e) => [`${si}/${e.id}`, JSON.stringify(e)]))
      const a = new Map(els(j0)), b = new Map(els(j1))
      const changed = [...a].filter(([k, v]) => b.get(k) !== v).map(([k]) => k)
      ok(changed.length === 1 && changed[0] === '0/sd-title', `only that element changed (${changed.join(', ')})`)
      await page.evaluate(() => document.querySelectorAll('.ed-thumb')[0].click())
      await page.waitForTimeout(300)
      const drawn = await page.evaluate(() => document.querySelector('.ed-stage-scale [data-el-id="sd-title"]')?.textContent ?? '')
      ok(drawn.includes('X marks the spot'), `the canvas draws the new words ("${drawn.slice(0, 30)}")`)
      await page.evaluate(() => window.bento.undo())
      ok(await snap(page) === j0, 'one undo() restores the document byte for byte')
      await page.evaluate(() => window.bento.redo())
      ok(await snap(page) === j1, 'and redo() brings the patch back')
      await page.evaluate(() => window.bento.undo())

      console.log('\nstructure, measurement, the stale guard')
      const base = (await page.evaluate(() => window.bento.stats())).hash
      const add = await page.evaluate((b) => window.bento.patch([
        { op: 'add', after: 2, from: 2, id: 'agent-copy', title: 'Made by a patch' },
        { op: 'insert', slide: 'agent-copy', type: 'text', id: 'agent-note', md: 'One line that wraps onto a second line in a narrow box, measured on the deck fonts.', x: 96, y: 560, w: 260, color: 'tx1', fontFamily: '$font.body' },
      ], { base: b }), base)
      ok(add.ok && add.committed && add.slides === 20, `a slide added after slide 2 (${add.slides} slides)`)
      const thumbs = await page.evaluate(() => document.querySelectorAll('.ed-thumb').length)
      ok(thumbs === 20, `the slide list shows it (${thumbs} thumbnails)`)
      const note = await page.evaluate(() => window.bento.doc.slides[2].elements.find((e) => e.id === 'agent-note'))
      ok(note && note.h > 40 && note.themeRefs?.color === 'tx1', `text inserted without a height is measured (h ${note?.h}) and bound`)
      const stale = await page.evaluate((b) => window.bento.patch([{ op: 'notes', slide: 1, text: 'x' }], { base: b }), base)
      ok(!stale.ok && stale.err === 'stale', 'a patch against the old hash is refused as stale')
      const retry = await page.evaluate((b) => window.bento.patch([
        { op: 'add', after: 2, from: 2, id: 'agent-copy', title: 'Made by a patch' },
        { op: 'insert', slide: 'agent-copy', type: 'text', id: 'agent-note', md: 'One line that wraps onto a second line in a narrow box, measured on the deck fonts.', x: 96, y: 560, w: 260, color: 'tx1', fontFamily: '$font.body' },
      ], { base: b }), base)
      ok(retry.ok && retry.alreadyApplied && !retry.committed, 'the same patch retried with its base is answered as already applied')
      await page.evaluate(() => window.bento.undo())
      ok(await snap(page) === j0, 'one undo removes the added slide and its text')

      console.log('\nthe outline round-trips formatting (real sanitizer)')
      const fmt = await page.evaluate(() => {
        const line = window.bento.outline().split('\n').find((l) => l.startsWith(' 1/sd-title '))
        const text = JSON.parse(line.slice(line.indexOf('"'), line.lastIndexOf('"') + 1))
        const same = window.bento.patch([{ op: 'edits', id: '1/sd-title', text }])
        const one = window.bento.patch([{ op: 'edits', id: '1/sd-title', text: text.replace('file', 'deck') }])
        const html = window.bento.doc.slides[0].elements.find((e) => e.id === 'sd-title').html
        window.bento.undo()
        return { text, same, one, html }
      })
      ok(fmt.text.includes('\n') && fmt.same.ok && fmt.same.applied[0].unchanged && !fmt.same.committed, `the title as printed (${JSON.stringify(fmt.text)}) sent back changes nothing`)
      ok(fmt.one.committed && (fmt.html.match(/<br>/g) ?? []).length === 2 && fmt.html.includes('deck'), `changing one word keeps both line breaks (${fmt.html})`)
      const bold = await page.evaluate(() => {
        const s2 = window.bento.doc.slides[1]
        const el = s2.elements.find((e) => e.type === 'text' && /<b>/.test(e.html))
        const line = window.bento.outline({ find: el.id }).split('\n').find((l) => l.includes(`2/${el.id}`))
        const text = JSON.parse(line.slice(line.indexOf('"'), line.lastIndexOf('"') + 1))
        const r = window.bento.patch([{ op: 'edits', id: `2/${el.id}`, text: text + '\n**One more** — a fifth line' }])
        const after = window.bento.doc.slides[1].elements.find((e) => e.id === el.id).html
        window.bento.undo()
        return { before: el.html, after, r }
      })
      ok(bold.r.committed && bold.after.startsWith(bold.before) && (bold.after.match(/<b>/g) ?? []).length === (bold.before.match(/<b>/g) ?? []).length + 1, 'adding a line keeps every bold lead-in before it')
      ok(await snap(page) === j0, 'both undone')

      console.log('\nchaining patches by the returned hash')
      const chain = await page.evaluate(() => {
        const h0 = window.bento.stats().hash
        const a = window.bento.patch([{ op: 'notes', slide: 1, text: 'first' }], { base: h0 })
        const b = window.bento.patch([{ op: 'notes', slide: 2, text: 'second' }], { base: a.hash })
        window.bento.undo(); window.bento.undo()
        return { a, b }
      })
      ok(chain.a.committed && chain.b.committed && chain.b.hash !== chain.a.hash, 'a patch whose base is the previous report\'s hash applies (the hash is taken after the editor\'s derive pass)')
      ok(await snap(page) === j0, 'both undone')

      console.log('\na write the layout pass would undo is refused, in the running editor')
      // the four writes the review found: each replied ok and the editor's derive pass put the value back
      const undoneW = await page.evaluate(() => [['3/sd-stat-2', { w: 414 }], ['1/sd-hint', { y: 480 }], ['9/sd-btn-label', { y: 10 }], ['17/sd-card-1', { x: 10 }]].map(([id, f]) => {
        const r = window.bento.patch([{ op: 'set', id, ...f }])
        return { id, ok: r.ok, committed: r.committed, why: r.skipped[0]?.reason ?? '' }
      }))
      ok(undoneW.every((x) => !x.ok && !x.committed && x.why.includes(`${x.id} `) && /lays it out at/.test(x.why)), `each is refused, naming the frame that lays it out (${undoneW.map((x) => x.why.slice(0, 70)).join(' | ')})`)
      ok(await snap(page) === j0, 'the document is as it was')
      // beside an op that lays the slide out again (an insert into another
      // frame), the same write is refused the same: ok is never the layout's word
      const beside = await page.evaluate(() => { const r = window.bento.patch([{ op: 'set', id: '1/sd-hint', y: 480 }, { op: 'insert', slide: 1, type: 'shape', shape: 'rect', w: 30, h: 30, fill: '#00ff00', parentId: '1/sd-tile-d' }]); return { ok: r.ok, committed: r.committed, why: r.skipped[0]?.reason ?? '', y: window.bento.doc.slides[0].elements.find((e) => e.id === 'sd-hint').y } })
      ok(!beside.ok && !beside.committed && beside.why.startsWith('1/sd-hint y: frame sd-hints lays it out at') && beside.y !== 480, `set 1/sd-hint y beside an insert into another frame is refused as it is alone (${beside.why || 'taken, holds y ' + beside.y})`)
      ok(await snap(page) === j0, 'the document is still as it was')
      await page.evaluate(() => window.bento.undo())
      ok(await snap(page) === j0, 'and no undo step was made')
      await page.evaluate(() => document.querySelectorAll('.ed-thumb')[2].click())
      await page.waitForTimeout(300)
      const statW = () => page.evaluate(() => document.querySelector('.ed-stage-scale [data-el-id="sd-stat-2"]').getBoundingClientRect().width)
      const w0 = await statW()
      const fixW = await page.evaluate(() => window.bento.patch([{ op: 'set', id: '3/sd-stat-2', sizing: { w: 'fixed' }, w: 414 }]))
      await page.waitForTimeout(300)
      const w1 = await statW()
      const kept = await page.evaluate(() => window.bento.doc.slides[2].elements.find((e) => e.id === 'sd-stat-2').w)
      ok(fixW.committed && kept === 414 && Math.abs(w1 / w0 - 414 / 352) < 0.01, `the advice ("sizing": {"w": "fixed"}) applies: the deck keeps w 414 and the drawn card widens ${w0.toFixed(1)} → ${w1.toFixed(1)} px`)
      await page.evaluate(() => window.bento.undo())
      ok(await snap(page) === j0, 'one undo restores it')
      await page.evaluate(() => document.querySelectorAll('.ed-thumb')[0].click())
      await page.waitForTimeout(200)

      console.log('\nthe live deck settles: the next patch, an undo and a redo move nothing unasked')
      const settleRun = await page.evaluate(() => {
        const b = window.bento
        const first = b.patch([{ op: 'set', id: '17/sd-tile-a', radius: '$radius.lg' }])
        const held = JSON.stringify(b.doc.slides)
        const second = b.patch([{ op: 'notes', slide: 1, text: 'next' }])
        // key order aside (the gate rebuilds a slide it touched in its own order)
        const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, x[q]])) : x))
        const after = JSON.parse(JSON.stringify(b.doc.slides)); after[0].notes = JSON.parse(held)[0].notes
        const onlyNotes = canon(after) === canon(JSON.parse(held))
        b.undo()
        const back = JSON.stringify(b.doc.slides) === held
        b.undo()
        const before = JSON.stringify(b.doc.slides)
        b.redo()
        const redone = JSON.stringify(b.doc.slides) === held
        b.undo()
        return { first, second, onlyNotes, back, redone, sameStart: before === JSON.stringify(b.doc.slides) }
      })
      ok(settleRun.first.committed && (settleRun.first.notes ?? []).some((n) => /dropped 2 bindings no op wrote: 17\/sd-tile-b radius=\$radius\.md/.test(n)), `a main's token change says which copy bindings the settled deck drops (${(settleRun.first.notes ?? []).join(' | ')})`)
      ok(settleRun.second.committed && settleRun.onlyNotes && !(settleRun.second.notes ?? []).length, 'the next, unrelated patch changes only the notes it names')
      ok(settleRun.back && settleRun.redone, 'undo and redo land exactly on the deck the first reply described')
      ok(await snap(page) === j0, 'all undone')
      const spaced = await page.evaluate(() => {
        const b = window.bento
        const one = b.patch([{ op: 'edits', id: '3/sd-title', text: '  spaced  ' }])
        const two = b.patch([{ op: 'edits', id: '3/sd-title', text: '  spaced  ' }])
        const tab = b.patch([{ op: 'edits', id: '3/sd-title', text: '\tTab' }])
        const tab2 = b.patch([{ op: 'edits', id: '3/sd-title', text: '\tTab' }])
        b.undo(); b.undo()
        return { one, two, tab, tab2 }
      })
      ok(spaced.one.committed && !spaced.two.committed && spaced.two.ok && spaced.two.applied[0].unchanged === true && spaced.tab.committed && spaced.tab2.applied[0].unchanged === true, `a text the sanitizer normalises, sent again, is unchanged (${JSON.stringify(spaced.two.applied)}, ${JSON.stringify(spaced.tab2.applied)})`)
      ok(await snap(page) === j0, 'both undone')

      console.log('\ntext measured while a font is still loading is fitted again once it lands')
      const late = await page.evaluate(async () => {
        let release
        const ready = new Promise((r) => { release = r })
        Object.defineProperty(document.fonts, 'status', { configurable: true, get: () => 'loading' })
        Object.defineProperty(document.fonts, 'ready', { configurable: true, get: () => ready })
        const r = window.bento.patch([{ op: 'insert', slide: 1, type: 'text', id: 'late-text', md: 'Measured while a font loads, then again once it arrives.', x: 96, y: 560, w: 240 }])
        const el = () => window.bento.doc.slides[0].elements.find((e) => e.id === 'late-text')
        const fitted = el().h
        el().h = 3 // what a fallback face could have measured; no undo step
        delete document.fonts.status; delete document.fonts.ready
        release(document.fonts)
        await new Promise((r) => setTimeout(r, 300))
        const refit = el().h
        window.bento.undo()
        const undone = el()?.h
        window.bento.undo()
        return { r, fitted, refit, undone }
      })
      ok(late.r.committed && late.fitted > 20, `the patch measured the box (h ${late.fitted})`)
      ok(late.refit === late.fitted && late.undone === 3, `once the fonts settle the box is fitted again as its own undo step (h ${late.refit}; undo → ${late.undone})`)
      ok(await snap(page) === j0, 'all undone')

      console.log('\nhostile markup, real sanitizers')
      const h = await page.evaluate(() => window.bento.patch([
        { op: 'set', id: '2/sd-title', html: 'hi <img src=x onerror="window.__pwn=1"> <b onclick="window.__pwn=2">bold</b> <a href="javascript:window.__pwn=3">l</a>' },
        { op: 'insert', slide: 2, type: 'svg', id: 'art', x: 0, y: 100, w: 100, h: 100, markup: '<svg viewBox="0 0 10 10"><script>window.__pwn=4</script><rect width="5" height="5" onclick="window.__pwn=5"/><style>.r{fill:red}</style></svg>', css: '@import url(https://evil.example/x.css); .r{fill:blue}' },
        { op: 'insert', slide: 2, type: 'shape', id: 'hit', shape: 'rect', x: 0, y: 0, w: 10, h: 10, link: 'javascript:window.__pwn=6' },
      ]))
      ok(h.ok && h.committed, 'the patch applied')
      await page.evaluate(() => document.querySelectorAll('.ed-thumb')[1].click())
      await page.waitForTimeout(400)
      const stored = await page.evaluate(() => JSON.stringify(window.bento.doc.slides[1]))
      const s1 = JSON.parse(stored).elements
      const t = s1.find((e) => e.id === 'sd-title'), sv = s1.find((e) => e.id === 'art'), hit = s1.find((e) => e.id === 'hit')
      ok(!/<img|onerror|onclick|javascript:/i.test(t.html) && /<b>bold<\/b>/.test(t.html), `text html cleaned, bold kept (${t.html})`)
      ok(!/<script|onclick/i.test(sv.markup) && /<rect/.test(sv.markup) && /\.r\{fill:red\}/.test(sv.markup) && !/data-el-id/.test(sv.markup), 'svg markup: script and handler gone, the drawing and its style kept unscoped')
      ok(!/@import|evil\.example/.test(sv.css ?? ''), 'svg css: the @import is gone')
      ok(!('link' in hit), 'the javascript: link was dropped')
      ok(await page.evaluate(() => window.__pwn === undefined), 'nothing ran')
      await page.evaluate(() => window.bento.undo())
      const lo = await page.evaluate(() => {
        const r = window.bento.patch([{ op: 'insert', slide: 2, type: 'svg', id: 'remote-art', x: 0, y: 0, w: 10, h: 10, markup: '<svg viewBox="0 0 10 10"><image href="https://tracker.example/p.gif" width="10" height="10"/></svg>' }])
        const kept = window.bento.doc.slides[1].elements.find((e) => e.id === 'remote-art')?.markup ?? ''
        return { r, kept }
      })
      ok(lo.r.committed && (!/tracker\.example/.test(lo.kept) || (lo.r.loads ?? []).some((u) => u.startsWith('tracker.example'))), `a remote image inside svg markup is named in loads when it is kept (${JSON.stringify(lo.r.loads)})`)
      await page.evaluate(() => window.bento.undo())

      console.log('\na component copy in a frame: its words, its slot, the reply (slide 17)')
      const block = () => page.evaluate(() => { const o = window.bento.outline(); const a = o.indexOf('\n## 17 '); const b = o.indexOf('\n## 18 '); return o.slice(a + 1, b) })
      const cp = await page.evaluate(() => {
        const r = window.bento.patch([{ op: 'insert', slide: 17, use: 'Feature card', parentId: '17/sd-cards', texts: { 'sd-card-head': 'Fourth' } }], { outline: true })
        const ids = (r.applied[0].ids ?? []).map((a) => a.split('/')[1])
        const s = window.bento.doc.slides[16]
        const head = s.elements.find((e) => ids.includes(e.id) && e.component?.key === 'k2')
        const row = s.elements.filter((e) => e.parentId === 'sd-cards').sort((a, b) => a.x - b.x).map((e) => e.id)
        return { r, ids, head, row }
      })
      ok(cp.r.committed && cp.head?.html === 'Fourth', `the stored copy reads "Fourth" after the editor's derive pass (${JSON.stringify(cp.head?.html)})`)
      ok(cp.row.length === 4 && cp.row[3] === cp.ids[0], `it sits in the last slot of the frame (${cp.row.join(', ')})`)
      ok(cp.r.outline === await block(), 'the reply\'s outline is the deck\'s own outline of slide 17')
      const box = await page.evaluate((id) => { document.querySelectorAll('.ed-thumb')[16].click(); return new Promise((res) => setTimeout(() => { const el = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`); const r = el?.getBoundingClientRect(); res({ text: el?.textContent ?? '', w: r?.width ?? 0 }) }, 400)) }, cp.head?.id)
      ok(box.text.includes('Fourth') && box.w > 20, `and the canvas draws it (“${box.text}”, ${Math.round(box.w)} px wide)`)
      const cp2 = await page.evaluate((id) => { const r = window.bento.patch([{ op: 'edits', id: `17/${id}`, text: 'Fourth, again' }]); return { r, html: window.bento.doc.slides[16].elements.find((e) => e.id === id)?.html } }, cp.head?.id)
      ok(cp2.r.committed && cp2.html === 'Fourth, again', `a later edit of the copy sticks (${JSON.stringify(cp2.html)})`)
      await page.evaluate(() => { window.bento.undo(); window.bento.undo() })
      ok(await snap(page) === j0, 'two undos restore the deck byte for byte')

      console.log('\nnothing cut or coerced in silence, words that start with $')
      const cut = await page.evaluate(() => {
        const long = 'x'.repeat(25000)
        const why = (ops) => { const r = window.bento.patch(ops); return { committed: r.committed, why: (r.skipped ?? []).map((x) => x.reason).join(' | ') } }
        return {
          text: why([{ op: 'edits', id: '1/sd-title', text: long }]),
          notes: why([{ op: 'notes', slide: 1, text: long }]),
          add: why([{ op: 'add', after: 1, layout: 'blank', elements: Array.from({ length: 45 }, (_, k) => ({ type: 'text', md: 't' + k, x: 0, y: k, w: 50 })) }]),
          chart: why([{ op: 'chart', id: '8/sd-main-chart', series: [{ name: 'Views', data: ['a', null, '7', 1, 2] }] }]),
          coerce: why([{ op: 'set', id: '1/sd-title', x: '12' }]),
        }
      })
      ok(!cut.text.committed && /25000 characters/.test(cut.text.why) && !cut.notes.committed && /25000 characters/.test(cut.notes.why), `a 25,000-character text or note is refused, not cut (${cut.text.why})`)
      ok(!cut.add.committed && /45 elements/.test(cut.add.why), `45 elements in one add are refused, not cut to 40 (${cut.add.why})`)
      ok(!cut.chart.committed && /item 1 is "a"/.test(cut.chart.why), `chart data that are not numbers are refused (${cut.chart.why})`)
      ok(!cut.coerce.committed && /the format keeps 12, not "12"/.test(cut.coerce.why), `a value the gate would coerce is refused (${cut.coerce.why})`)
      ok(await snap(page) === j0, 'and the deck is as it was')
      const money = await page.evaluate(() => {
        const r = window.bento.patch([
          { op: 'insert', slide: 2, type: 'text', id: 'price', md: '$9 a month', x: 96, y: 500, w: 300 },
          { op: 'set', id: '2/sd-title', html: '$$E = mc^2$$' },
          { op: 'slide', slide: 2, name: '$9 plan', notes: '$ npm install' },
        ])
        const s = window.bento.doc.slides[1]
        const got = [s.elements.find((e) => e.id === 'price')?.html, s.elements.find((e) => e.id === 'sd-title')?.html, s.name, s.notes]
        if (r.committed) window.bento.undo()
        return { r, got }
      })
      ok(money.r.committed && money.got.join('|') === '$9 a month|$$E = mc^2$$|$9 plan|$ npm install', `text that starts with $ is stored as written (${money.got.join(' | ')})`)
      ok(await snap(page) === j0, 'undone')

      console.log('\nbindings: a layout, a bound gap, own opacity (" /a")')
      const bind = await page.evaluate(() => {
        const b = window.bento
        const out = {}
        out.layout = b.patch([{ op: 'slide', slide: 3, layout: 'title' }])
        const cards = () => b.doc.slides[16].elements.find((e) => e.id === 'sd-cards')
        out.pad = b.patch([{ op: 'set', id: '17/sd-cards', layout: { pad: [8, 8, 8, 8] } }])
        out.cards = JSON.parse(JSON.stringify(cards()))
        b.undo()
        out.gap = b.patch([{ op: 'set', id: '17/sd-cards', 'layout.gap': '$space.gap' }])
        out.cards2 = JSON.parse(JSON.stringify(cards()))
        b.undo()
        const refs = []
        b.doc.slides.forEach((s, i) => s.elements.forEach((e) => Object.entries(e.themeRefs ?? {}).forEach(([k, v]) => { if (/ \/a$/.test(v)) refs.push({ op: 'set', id: `${i + 1}/${e.id}`, [k]: v }) })))
        out.n = refs.length
        out.back = b.patch(refs)
        const cap = b.doc.slides[16].elements.find((e) => e.name === 'Caption')
        out.line = b.outline().split('\n').find((l) => l.includes(`17/${cap.id} `))
        out.plain = b.patch([{ op: 'set', id: `17/${cap.id}`, color: 'tx2 +4%' }])
        out.after = JSON.parse(JSON.stringify(b.doc.slides[16].elements.find((e) => e.id === cap.id)))
        b.undo()
        return out
      })
      const lwhy = bind.layout.skipped?.[0]?.reason ?? ''
      ok(!bind.layout.committed && /background=accent1/.test(lwhy) && /3\/sd-title fontFamily=\$font\.display/.test(lwhy), `slide {layout} that would unbind the background and the title's font is refused by name (${lwhy.slice(0, 120)}…)`)
      ok(bind.pad.committed && JSON.stringify(bind.cards.layout.pad) === '[8,8,8,8]' && bind.cards.themeRefs['layout.gap'] === '$space.cards', 'a pad change on a frame with a bound gap applies and the gap keeps its token, after the derive pass')
      ok(bind.gap.committed && bind.cards2.layout.gap === 16 && bind.cards2.themeRefs['layout.gap'] === '$space.gap', `"layout.gap": "$space.gap" rebinds the gap (${bind.cards2.layout.gap})`)
      ok(bind.n > 50 && !bind.back.committed && bind.back.ok && bind.back.skipped.length === 0 && bind.back.applied.length === bind.n && bind.back.applied.every((x) => x.unchanged), `all ${bind.n} own-opacity bindings written back as stored are unchanged`)
      ok(/\{color=tx2 \+4% \/a\}/.test(bind.line ?? ''), `the outline prints the mark (${(bind.line ?? '').slice(-24)})`)
      ok(bind.plain.committed && bind.after.themeRefs.color === 'tx2 +4%' && /^#/.test(bind.after.color) && (bind.plain.notes ?? []).some((x) => /opacity/.test(x)), `without " /a" the colour is the plain slot, and a note says the opacity went (${(bind.plain.notes ?? [])[0]})`)
      ok(await snap(page) === j0, 'all undone')

      console.log('\nnotes are only said when true (real sanitizers)')
      const nt = await page.evaluate(() => {
        const b = window.bento
        const once = (ops) => { const r = b.patch(ops); if (r.committed) b.undo(); return { committed: r.committed, notes: r.notes ?? [], loads: r.loads ?? [] } }
        const clean = [
          [{ op: 'edits', id: '1/sd-title', text: '- one\n  - sub\n- two' }],
          [{ op: 'edits', id: '1/sd-title', text: 'a  b' }],
          [{ op: 'edits', id: '1/sd-title', text: ' edge ' }],
          [{ op: 'edits', id: '1/sd-title', text: 'a\tb' }],
          [{ op: 'edits', id: '1/sd-title', text: 'one\r\ntwo' }],
          [{ op: 'set', id: '1/sd-title', html: 'one<br/>two <B>three</B> &amp; <a href="https://example.com/?a=1&amp;b=2">four</a>' }],
          [{ op: 'cells', id: '11/sd-table', row: 1, col: 1, text: '**Q1**  total' }],
          [{ op: 'insert', slide: 2, type: 'svg', x: 0, y: 0, w: 10, h: 10, markup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="5" height="5"/><circle cx="5" cy="5" r="2" fill="red"/></svg>' }],
        ].map(once)
        const dirty = once([{ op: 'set', id: '1/sd-title', html: 'hi <img src=x onerror="window.__pwn=7"> <font color="red">red</font>' }, { op: 'insert', slide: 2, type: 'svg', id: 'ns-art', x: 0, y: 0, w: 10, h: 10, markup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>window.__pwn=8</script><rect width="5" height="5"/></svg>' }])
        return { clean, dirty }
      })
      const noisy = nt.clean.filter((x) => !x.committed || x.notes.length || x.loads.some((u) => u !== 'example.com'))
      ok(noisy.length === 0, `bullets, double and edge spaces, a tab, CRLF, html as stored, a cell and an svg with its xmlns: ${nt.clean.length} clean writes, no note and no load (${JSON.stringify(noisy).slice(0, 200)})`)
      ok(nt.dirty.notes.some((x) => /1\/sd-title html: markup the format does not keep was removed/.test(x)) && nt.dirty.notes.some((x) => /2\/ns-art markup:/.test(x)) && nt.dirty.loads.length === 0, `markup that was removed is said, and a namespace is not a load (${JSON.stringify(nt.dirty)})`)
      ok(await snap(page) === j0 && await page.evaluate(() => window.__pwn === undefined), 'undone, and nothing ran')

      console.log('\na reply is bounded, and ok means taken')
      const big = await page.evaluate(() => {
        const t0 = performance.now()
        const flood = window.bento.patch(Array.from({ length: 100000 }, () => ({ op: 'edits', id: '1/nope', text: 'x' })))
        const ms = Math.round(performance.now() - t0)
        const five = window.bento.patch(Array.from({ length: 500 }, (_, k) => ({ op: 'set', id: `1/nope-${k}`, x: 1 })))
        const part = window.bento.patch([{ op: 'notes', slide: 1, text: 'kept' }, { op: 'edits', id: '1/nope', text: 'x' }], { partial: true })
        window.bento.undo()
        return { flood, floodBytes: JSON.stringify(flood).length, ms, fiveBytes: JSON.stringify(five).length, five: { ok: five.ok, n: five.skipped.length, more: five.moreSkipped }, part: { ok: part.ok, committed: part.committed, applied: part.applied.map((x) => x.i), skipped: part.skipped.map((x) => x.i) } }
      })
      ok(big.flood.ok === false && big.flood.err === 'bad-patch' && big.floodBytes < 400, `100,000 ops: one line back, ${big.floodBytes} B in ${big.ms} ms (it was 20 MB)`)
      ok(big.five.ok === false && big.five.n === 40 && big.five.more === 460 && big.fiveBytes < 16000, `500 refused ops: 40 listed, 460 counted, ${big.fiveBytes} B`)
      ok(big.part.ok === true && big.part.committed && big.part.applied.join() === '0' && big.part.skipped.join() === '1', 'partial: ok, the op that passed in applied, the refused one in skipped')
      ok(await snap(page) === j0, 'undone')
      // (last on this page: the deck after it is the same, in another key order)
      // an undo puts a removed slide back with its keys in another order
      // (undodelta.ts): the same deck, and the same hash
      const rm = await page.evaluate(() => { const b = window.bento, h0 = b.stats().hash; const r = b.patch([{ op: 'remove', slide: 3 }, { op: 'slide', slide: 2, notes: null }]); b.undo(); return { committed: r.committed, h0, h1: b.stats().hash } })
      ok(rm.committed && rm.h1 === rm.h0, `a patch removing a slide and a slide's notes, undone: the deck hashes as before (${rm.h0}, ${rm.h1})`)
    }
    ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join(' | ')})`)
    await ctx.close()
  }

  console.log('\na shared deck: the outline never shows its keys')
  {
    const { ctx, page } = await open(plain)
    const doc = JSON.parse(await snap(page))
    await ctx.close()
    const KEY = 'room-key-SECRET-0123456789abcdef', PRIV = 'writer-priv-SECRET-fedcba'
    doc.collab = { room: 'ws://127.0.0.1:1/d/rPATCHAPI', key: KEY, writerPub: 'pub', writerPriv: PRIV, on: false }
    const shared = join(scratch, 'shared.bento.html')
    writeFileSync(shared, withDoc(doc))
    const s = await open(shared)
    const outs = await s.page.evaluate(() => typeof window.bento.outline === 'function' ? [window.bento.outline(), ...window.bento.doc.slides.map((_, i) => window.bento.outline({ slide: i + 1 })), JSON.stringify(window.bento.stats())].join('\n') : '')
    ok(outs.length > 1000 && !outs.includes(KEY) && !outs.includes(PRIV) && !outs.includes('rPATCHAPI'), 'no outline view and no stats carry a sharing key or the room')
    const p = await s.page.evaluate(() => typeof window.bento.patch === 'function' ? window.bento.patch([{ op: 'set', id: '1/sd-title', collab: { key: 'evil' }, docId: 'evil' }, { op: 'edits', id: '1/sd-title', text: 'ok' }], { partial: true }) : null)
    const after = await s.page.evaluate(() => ({ key: window.bento.doc.collab?.key, docId: window.bento.doc.docId }))
    ok(p && p.committed && after.key === KEY && after.docId === doc.docId, 'a patch naming collab or docId changes neither')
    await s.ctx.close()
  }
  console.log('\ntext on a box that is not text: the reply is the deck the store keeps, and one undo puts it back')
  {
    const { ctx, page } = await open(plain)
    const doc = JSON.parse(await snap(page))
    await ctx.close()
    // a shape carrying text it never draws (a file written by hand, an older type)
    doc.slides[0].elements.find((e) => e.id === 'sd-glow').html = 'Left behind'
    const file = join(scratch, 'hidden.bento.html')
    writeFileSync(file, withDoc(doc))
    const h = await open(file)
    const j0 = await snap(h.page)
    const r = await h.page.evaluate(() => {
      const b = window.bento, glow = () => b.doc.slides[0].elements.find((e) => e.id === 'sd-glow').html
      const raw = JSON.stringify(b.doc)
      const write = b.patch([{ op: 'set', id: '1/sd-glow', html: 'More words' }])
      const untouched = JSON.stringify(b.doc) === raw
      const clear = b.patch([{ op: 'set', id: '1/sd-glow', html: null }])
      const after = glow(), hash = b.stats().hash
      b.undo()
      return { write: { ok: write.ok, reason: write.skipped?.[0]?.reason }, untouched, clear: { committed: clear.committed, hash: clear.hash }, after, hash, back: glow() }
    })
    ok(!r.write.ok && r.untouched && /^html: a shape element never draws it \(validate: hidden-text\)/.test(r.write.reason ?? ''), `text written on a shape is refused, and the document is as it was (${r.write.reason})`)
    ok(r.clear.committed && r.after === '' && r.clear.hash === r.hash, `"html": null clears it to "" as the store keeps a text field, and the reply's hash is that deck's (${JSON.stringify(r.after)})`)
    ok(r.back === 'Left behind' && await snap(h.page) === j0, 'one undo puts the text back and the document as it was')
    await h.ctx.close()
  }

  console.log('\na connector and a shape wrapped in a frame by hand (Shift+A): patches are still taken')
  {
    const { ctx, page, errors } = await open(plain)
    const made = await page.evaluate(() => window.bento.patch([{ op: 'add', after: 19, layout: 'blank', id: 'cx', elements: [
      { type: 'shape', shape: 'rect', id: 'ra', x: 200, y: 300, w: 160, h: 120, fill: '#888888' },
      { type: 'shape', shape: 'rect', id: 'rb', x: 800, y: 300, w: 160, h: 120, fill: '#888888' },
      { type: 'shape', shape: 'line', id: 'cl', x: 360, y: 358, w: 440, h: 4, fill: '#000000', from: { el: 'ra' }, to: { el: 'rb' } }] }]))
    await page.evaluate(() => document.querySelectorAll('.ed-thumb')[19].click())
    await page.waitForTimeout(400)
    const mid = (id) => page.evaluate((id) => { const r = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }, id)
    const a = await mid('ra'), l = await mid('cl')
    await page.mouse.click(a.x, a.y)
    await page.waitForTimeout(100)
    await page.keyboard.down('Shift'); await page.mouse.click(l.x, l.y); await page.keyboard.up('Shift')
    await page.waitForTimeout(200)
    await page.keyboard.press('Shift+A')
    await page.waitForTimeout(400)
    const after = await page.evaluate(() => {
      const s = window.bento.doc.slides[19]
      const framed = s.elements.find((e) => e.id === 'cl')?.parentId
      const r = window.bento.patch([{ op: 'notes', slide: 5, text: 'still editable' }])
      return { framed, ok: r.ok, committed: r.committed, why: r.skipped[0]?.reason ?? '' }
    })
    ok(made.committed && after.framed && after.committed, `after Shift+A wrapped the connector and its shape in a frame (${after.framed}), a patch of slide 5's notes is taken (${after.why || 'committed'})`)
    ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join(' | ')})`)
    await ctx.close()
  }

  console.log('\nthree shapes and two connectors wrapped by hand (Shift+A) keep moving: writes to them are refused, the advice settles them, the rest settles')
  {
    const { ctx, page, errors } = await open(plain)
    await page.evaluate(() => window.bento.patch([{ op: 'add', after: 19, layout: 'blank', id: 'cx', elements: [
      { type: 'shape', shape: 'rect', id: 'ra', x: 200, y: 300, w: 160, h: 120, fill: '#888888' },
      { type: 'shape', shape: 'rect', id: 'rb', x: 800, y: 300, w: 160, h: 120, fill: '#888888' },
      { type: 'shape', shape: 'rect', id: 'rc', x: 500, y: 540, w: 160, h: 120, fill: '#888888' },
      { type: 'shape', shape: 'line', id: 'cl', x: 360, y: 358, w: 440, h: 4, fill: '#000000', from: { el: 'ra' }, to: { el: 'rb' } },
      { type: 'shape', shape: 'line', id: 'cl2', x: 360, y: 400, w: 200, h: 4, fill: '#000000', from: { el: 'ra' }, to: { el: 'rc' } }] }]))
    await page.evaluate(() => document.querySelectorAll('.ed-thumb')[19].click())
    await page.waitForTimeout(400)
    const mid = (id) => page.evaluate((id) => { const r = document.querySelector(`.ed-stage-scale [data-el-id="${id}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }, id)
    const pa = await mid('ra'), pb = await mid('rb'), pc = await mid('rc'), pl = await mid('cl'), pl2 = await mid('cl2')
    await page.mouse.click(pa.x, pa.y)
    await page.waitForTimeout(100)
    for (const q of [pb, pc, pl, pl2]) { await page.keyboard.down('Shift'); await page.mouse.click(q.x, q.y); await page.keyboard.up('Shift'); await page.waitForTimeout(150) }
    await page.keyboard.press('Shift+A')
    await page.waitForTimeout(400)
    const run = await page.evaluate(() => {
      const b = window.bento, s20 = () => b.doc.slides[19], el = (id) => s20().elements.find((e) => e.id === id)
      const F = el('cl')?.parentId, w0 = el(F)?.w
      const notes3 = b.doc.slides[2].notes
      const mk = b.patch([{ op: 'notes', slide: 3, text: 'marker' }])
      const grows = el(F).w > w0 // the frame grew with that unrelated commit: the cycle
      const j = JSON.stringify(b.doc)
      const fw = b.patch([{ op: 'set', id: `20/${F}`, w: 900 }])
      const cw = b.patch([{ op: 'set', id: '20/cl', w: 50 }])
      const one = b.patch([{ op: 'set', id: '20/cl', parentId: null }])
      const untouched = JSON.stringify(b.doc) === j
      b.undo()
      const noStep = b.doc.slides[2].notes === notes3 // the undo took the marker: the refusals left no step
      // a patch elsewhere that takes many derive passes to settle (a connector
      // in a hugging frame) settles on its slide although slide 20 never does
      const anchor = b.doc.slides[0].elements.find((e) => !e.layout && !e.parentId && e.type !== 'text').id
      const slow = b.patch([{ op: 'insert', slide: 1, type: 'shape', shape: 'line', id: 'lx', x: 10, y: 10, w: 100, h: 4, fill: '#000000', from: { el: anchor }, parentId: 'sd-hints' }])
      const s1 = JSON.stringify(b.doc.slides[0].elements)
      b.patch([{ op: 'notes', slide: 2, text: 'next' }])
      const s1next = JSON.stringify(b.doc.slides[0].elements) === s1
      b.undo(); b.undo(); b.redo()
      const s1redo = JSON.stringify(b.doc.slides[0].elements) === s1
      b.undo()
      // the way out the refusal names now, sent as it is: both connectors
      // leave the frame (or, once the cycle has grown them past what a deck
      // holds after these edits, are deleted); then it settles
      const again = b.patch([{ op: 'set', id: `20/${F}`, w: 900 }])
      const way = JSON.parse(/send (\[.*\])$/.exec(again.skipped[0]?.reason ?? '')?.[1] ?? '[]')
      const out = b.patch(way)
      const s20out = JSON.stringify(s20().elements)
      b.patch([{ op: 'notes', slide: 2, text: 'after' }])
      const settled = JSON.stringify(s20().elements) === s20out
      const kept = b.patch([{ op: 'set', id: `20/${F}`, layout: { hug: false }, w: 900 }])
      return { F, grows, mk, fw, cw, one, way, untouched, noStep, slow, s1next, s1redo, out, settled, kept, w: el(F).w }
    })
    ok(run.F && run.grows, `Shift+A on three shapes and two connectors makes frame ${run.F}, which grows on an unrelated commit`)
    ok(run.mk.committed && !run.mk.findings.some((f) => f.slide === 'cx') && !run.mk.fixed, `that commit reports no finding on slide 20, which it did not move (${run.mk.findings.map((f) => `${f.code} ${f.element}`).join(', ') || 'none'}, fixed ${run.mk.fixed})`)
    const both = `connectors 20/cl, 20/cl2 in frame ${run.F} move it`, list = '[{"op":"set","id":"cx/cl","parentId":null},{"op":"set","id":"cx/cl2","parentId":null}]'
    ok(!run.fw.ok && !run.fw.committed && run.fw.skipped[0]?.reason === `20/${run.F} keeps moving before this patch (${both}), so a write to it cannot be confirmed: take them out of the frame, in this patch or before it: send ${list}`, `the frame's width is refused, naming it, both connectors and the way out as one op list (${run.fw.skipped[0]?.reason})`)
    ok(!run.cw.ok && run.cw.skipped[0]?.reason === `20/cl keeps moving before this patch (${both}), so a write to it cannot be confirmed: take them out of the frame, in this patch or before it: send ${list}`, `the connector's width is refused (${run.cw.skipped[0]?.reason})`)
    ok(!run.one.ok && run.one.skipped[0]?.reason === `20/cl keeps moving before this patch (${both}), so a write to it cannot be confirmed: 20/cl2 must leave in the same patch: send ${list}`, `one connector taken out alone is refused, naming the other (${run.one.skipped[0]?.reason})`)
    ok(run.untouched && run.noStep, 'the refusals leave the deck as it was and make no undo step')
    ok(run.slow.committed && run.s1next && run.s1redo, `a patch on slide 1 that takes many passes to settle settles there although slide 20 keeps moving: the next patch and a redo move nothing on it (${run.slow.skipped[0]?.reason ?? 'committed'})`)
    ok(run.way.length === 2 && run.way.every((o, k) => o.id === ['cx/cl', 'cx/cl2'][k] && (o.op === 'delete' || o.parentId === null)) && run.out.committed && run.settled, `the way out the refusal names now, sent as it is (${JSON.stringify(run.way)}), is taken, and the slide then stays put (${run.out.skipped?.[0]?.reason ?? 'committed'})`)
    ok(run.kept.committed && run.w === 900, `after it the frame keeps a width written to it (${run.w})`)
    ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join(' | ')})`)
    await ctx.close()
  }

  console.log('\ntwo pages on one deck: a patch on one leaves both with the same copies and the same hash')
  {
    const seed = await open(plain)
    const doc = JSON.parse(await snap(seed.page))
    await seed.ctx.close()
    doc.docId = 'patch-api-two-pages'
    delete doc.collab
    const file = join(scratch, 'two.bento.html')
    writeFileSync(file, withDoc(doc))
    // one context: same-machine pages of one deck sync over BroadcastChannel
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
    await ctx.route(/^https?:/, (r) => r.abort())
    if (ctx.routeWebSocket) await ctx.routeWebSocket(/.*/, (ws) => { sockets++; ws.close() })
    await ctx.addInitScript(() => { try { localStorage.setItem('bento-offline', 'on') } catch { /* storage off */ } })
    const page2 = async () => { const p = await ctx.newPage(); await p.goto('file://' + file); await p.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'), null, { timeout: 30000 }); await p.waitForTimeout(600); return p }
    const A = await page2(), B = await page2()
    await A.bringToFront()
    await A.evaluate(() => window.bento.patch([{ op: 'edits', id: '8/sd-btn-label', text: 'Same words' }]))
    await B.waitForFunction(() => /Same words/.test(window.bento.doc.slides[7].elements.find((e) => e.id === 'sd-btn-label').html), null, { timeout: 10000 })
    await B.waitForTimeout(500)
    const read = (p) => p.evaluate(() => ({ hash: window.bento.stats().hash, sigs: window.bento.doc.slides.flatMap((s) => s.elements.filter((e) => e.component && !e.component.main).map((e) => e.component.sig)).join() }))
    const ra = await read(A), rb = await read(B)
    ok(ra.hash === rb.hash && ra.sigs === rb.sigs, `both pages hold the same copy signatures and stats().hash (${ra.hash} / ${rb.hash})`)
    await ctx.close()
  }
  ok(sockets === 0, `no WebSocket was opened (${sockets})`)
} finally {
  await browser.close()
}

console.log(`\n${checks - failures}/${checks} checks passed`)
if (failures) process.exit(1)
