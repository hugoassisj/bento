// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// Replace from JSON… with a chatbot's reply, in the built shell.
//
//   npm run build:single --prefix slides && node scripts/test-slides-replace-dialog-browser.mjs
//
// WHAT THIS PROVES (editor.ts openReplaceJson, editor/pastejson.ts):
//   1. The dialog is a real dialog (kernel createDialog): role, a sentence of
//      instructions that is the text box's description, focus in the text
//      box; Escape closes it and focus goes back where it was.
//   2. The six replies of the audit: a fenced reply, prose then a fence and a
//      trailing comma are reviewed, each with its repair named; a reply cut
//      off at 60%, a syntax error (line and column), {"hello": "world"} and
//      nothing are each refused with their own reason. The deck is unchanged
//      after every one of them.
//   3. Nothing is applied before the summary is on show: the first press
//      reviews; editing the text after a review needs a new one.
//   4. A reply with half the slides says how many it removes and which, and
//      applies only after the explicit tick.
//   5. Dropped fields and findings are listed in the dialog and Copy report
//      copies them.
//   6. Applying is one undo step, and the deck keeps its own docId and collab
//      when the reply carries foreign ones.
//   7. A click aimed at "Review changes" that the page receives only after a
//      (slow) review has turned the button into "Apply changes" applies
//      nothing — trusted mouse input, queued behind a review held at 1.5 s.
//   8. Keyboard only: when the review disables the focused button (a reply
//      that removes slides), focus moves to the tick and stays in the dialog;
//      opened from ⌘K, Escape puts focus on the File button, not the page.
//   9. Enter or Space HELD for 2 s across the review applies nothing and
//      never reaches the File menu behind the dialog; a click made with the
//      summary on screen still applies.
//  10. A finger put down while the dialog resizes (it lands on the scrim) and
//      held while the summary appears under it applies nothing when lifted over
//      Apply changes — CDP touch events, at CPU throttle 1, 4 and 6; a tap
//      with the summary on screen applies.
//  11. The deck changes while the summary is on show — a collaborator in
//      another tab adds a slide, then edits a text; an undo here: the summary
//      says the deck changed and Apply reviews again (fresh summary, fresh
//      half second); the collaborator's slide is never removed without the
//      tick, and their edit is counted as a changed slide.
//  12. The summary is true for the whole document. A reply that only puts the
//      slides in another order, changes the theme's colours, deletes the
//      assets, changes the slide size, removes the fonts or changes the title
//      is never summarised as changing nothing: each says what it does, then
//      applies exactly that, and one undo restores the deck. Theme settings
//      are named in the editor's words (Background, Text, Accent 2, Tokens,
//      Theme font, Heading · Font, Chart · Colors, Table), and the slides
//      bound to the theme's colours follow them and are named: exactly the
//      slides applying changes. Assets or fonts
//      the deck that is left still uses need the same tick as removed slides
//      (the starter's svg textures, an embedded picture, the theme's faces);
//      removing a picture together with the element that showed it does not.
//      "Nothing in the deck would change" is shown for the deck's own JSON,
//      whatever its key order and whatever identity the reply carries.
//  13. The tick and the buttons are always on screen. At 1366×650 (a laptop)
//      and 390×700 (a phone), with a fenced reply in prose that removes ten
//      slides and a report of forty lines: the card is inside the window, the
//      report scrolls inside the dialog (the body and the card do not), the
//      tick row sits wholly above the buttons and under the report, nothing
//      covers the tick or Apply (elementFromPoint), and the disabled Apply has
//      its reason right above it and as its description. All measured with
//      getBoundingClientRect; then the wheel scrolls the report without moving
//      the tick, and a real click on the tick and on Apply applies the reply.
//  14. In the person's own words. Slides are named as the slide list numbers
//      them ("Slide 9", a variant by its parent, a name where there is one),
//      never by id — checked against the numbers on the thumbnails. In each of
//      the eight languages every line of a reply that does everything, the
//      tick, the kind and place of each finding and the toast after applying
//      come from that language's catalog, and the toast points at undo, not
//      at the console. (The finding's own sentence stays the validator's.)
//      A theme and a deck setting by the names the editor shows (Code colors,
//      Document properties); pictures and other assets on one line and fonts
//      on one line, each part from the catalog, each list of families in its
//      own isolate. Every sentence of the dialog keeps its catalog's register
//      (tú, tu, Sie, vous, você). Lists use the catalog's separators: names
//      set apart by 、 and the parts of a line by ／ (Japanese) or ； (Chinese),
//      " ; " in French; the count of warnings uses the word each warning
//      starts with (Spanish "Avisos" over "Aviso").
//  15. No key reaches the deck behind a kernel dialog (FU-49). Tab reaches
//      the report, a named region; ArrowDown/Up, PageDown/Up and Space scroll
//      it (scrollTop and the first line's getBoundingClientRect) while the
//      deck stays on its slide; [ ] R ⌘A Delete ⌘D change nothing behind it.
//      Export slides as images, open over a selection with focus on Cancel:
//      arrows, PageDown, Delete, Backspace, ⌘D, [ and ⌘Z nudge, delete,
//      duplicate, undo and walk nothing; closed, an arrow nudges again.
//  16. The summary is what applying does, after the derive pass that a
//      replaced document goes through. The starter's button component: its
//      main's opacity changed (eight slides follow), its fill changed with the
//      theme binding dropped (four follow; the rest override the fill) — the
//      summary names exactly the slides that change and counts exactly the
//      elements, compared with the deck after applying. A literal colour on a
//      palette-bound text and a literal on a palette-bound slide background:
//      the binding puts each back, applying changes nothing, and the summary
//      says nothing would change. One undo after each.
//  17. Nothing pasted or dropped reaches the deck behind a kernel dialog.
//      Real Ctrl+V with real text on the clipboard, in Replace from JSON,
//      Export slides as images and Compress pictures (a deck with a noisy
//      800×600 picture): focus on Cancel, after a click on the dialog's
//      text, on the page (focus let go) and, in Replace from JSON, which
//      stays open, after a click on the dimmed page — the deck is unchanged,
//      and Replace's summary still stands. A
//      .bento.html dropped on the dimmed page is not opened. Ctrl+V in the
//      text box pastes there; with no dialog open the same Ctrl+V adds a text
//      box to the slide.
//  18. A long title: 96 characters show as the first 79 and an ellipsis; an
//      emoji at the cut stays whole; 80 characters with no space are shown
//      whole and wrap inside the dialog (measured: no sideways scroll).
//  19. After a click on the dimmed page the keyboard stays in the dialog.
//      A text box selected behind (its Format panel fields there); in Replace
//      from JSON with a summary on show, a click on the dimmed page keeps it
//      open with focus in the card; Tab ×14 and Shift+Tab ×14 never leave
//      the card; Shift+Tab ×11 ends in the card, and 321, Enter and Space
//      typed there change nothing behind it. Focus let go to the page comes back to the card on the next Tab
//      or Shift+Tab. Export slides as images and Compress pictures: Tab and
//      Shift+Tab ×10 stay in the card; a click on the dimmed page still
//      closes them.
//  20. Only the primary button answers on the dimmed page. A real right- and
//      middle-click beside the card (left, right and below it), with text
//      selected for the X11 middle-click paste, in Replace from JSON (a
//      summary on show), Export slides as images and Compress pictures: the
//      dialog stays open, the deck is unchanged, no editor context menu opens
//      and the browser's is held back, no paste event fires anywhere (nor
//      into Replace's own text box), and Replace's summary still stands. A
//      side button and a Control-click do not close Export either; a plain
//      click still does. With no dialog open the right-click on the canvas
//      still opens the editor's menu and a middle-click in Speaker notes
//      still pastes the selection there.
//  21. A reply that repeats a slide's id (a chatbot's "duplicate slide 3")
//      gets a new slide, as Duplicate slide makes one. Slide 3 copied right
//      after itself: "Slides added (1): Slide 4", nothing changed or moved,
//      never "Nothing in the deck would change"; applied, 20 slides with 20
//      ids, slide 3 as it was and the copy holding its content. Slide 3
//      copied to the end with its text changed: "Slides added (1)" naming it,
//      slide 3 neither changed nor moved, and so applied. The slide holding a
//      component's main, copied: one main afterwards. Three copies: three
//      added. One undo restores the deck each time. A deck that already holds
//      two slides with one id, replaced by itself without the second: that
//      one is removed, named by its own place; replaced by itself unchanged:
//      "Same slides under a new id (1)", nothing removed, nothing to tick.
//  22. An element repeating another's id on its slide, or a layout repeating
//      a layout's (or a slide's) id, gets a fresh one as Duplicate and Save
//      slide as layout give. A box copied on slide 2 with its id: "Slides
//      changed (1)", "Elements changed: 1", no finding about two elements
//      with one id; applied, the box keeps its id and its connector and
//      comment, the copy has its own, and Delete on the box takes it alone. A
//      component's main repeated: still one main. The layout twice, a layout
//      with slide 3's id and an element twice in a layout: "Slide layouts"
//      changed, three layouts with three ids, the first keeping its own.
//      Whatever the reply, the deck applied holds no two slides, layouts,
//      elements on one slide or comments with one id. A finding on a copy of
//      slide 3 is named by the copy, not by slide 3.
//  23. Elements repeated together on a slide arrive as the editor's own
//      Duplicate makes them. "Add a fourth stat" (sd-stat-2 and its three
//      children): the copy is a fourth column holding its own three children,
//      the third keeps its three, on screen. Against Ctrl+D on the same
//      structure (a frame with its children, a grouped pair, a component copy
//      with its children, a main with its children) the reply's result is the
//      same slide, ids and group ids aside; a pair's copy is a group of its
//      own, a card's copy one instance of its own. A main's top element
//      repeated alone: a copy in a group of its own. Two boxes and the arrow
//      between them repeated: the copied arrow joins the copied boxes (Ctrl+D
//      leaves such a copy on the originals); the first arrow, and one not
//      repeated, stay on the first boxes.
// Also: a fresh summary shows Apply as not ready (aria-disabled) for half a
// second; "Reviewing…" is on show for a painted frame before a slow parse;
// applying uses the reviewed document instead of parsing the reply again.
// Every press waits for a known state first: the dialog reviews a paste by
// itself, so a press racing that review would test the timing, not the dialog.
// No network: http(s) aborted (section 11 serves the shell from 127.0.0.1),
// WebSockets closed, offline mode on (off in 11, which uses the same-machine
// channel between two tabs and no relay).
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const SHELL = process.env.SHELL_HTML || fileURLToPath(new URL('../slides/dist-single/Bento_Slides.bento.html', import.meta.url))

let checks = 0
let failures = 0
function ok(cond, msg) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}
const run = async (fn) => { try { await fn() } catch (e) { ok(false, `threw: ${String(e.message).split('\n')[0]}`) } }
const UNDO = process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
// What the slide list and the pickers call a slide (inspector/animate.ts
// slideLabel): its page number — variants, hidden and unnumbered slides are
// not counted — and its name. `say` is the catalog (English: the key itself).
const slideName = (doc, i, say = (k) => k) => {
  const page = (k) => doc.slides.slice(0, k + 1).filter((x) => !x.stateOf && !x.unnumbered && !x.hidden).length
  const s = doc.slides[i]
  const tail = s.name ? ` — ${s.name}` : ''
  if (s.stateOf) return say('Variant of slide {n}').replace('{n}', page(doc.slides.findIndex((x) => x.id === s.stateOf))) + tail
  return say('Slide {n}').replace('{n}', page(i)) + (s.hidden ? ` (${say('hidden')})` : s.unnumbered ? ` (${say('unnumbered')})` : '') + tail
}

// a value as the deck holds it: keys in order, without a copy's derived
// `component.sig` (a hash of its main's JSON) or the `modified` stamp
const canon = (x, comp = false) => Array.isArray(x) ? x.map((y) => canon(y)) : x && typeof x === 'object'
  ? Object.fromEntries(Object.keys(x).sort().filter((k) => !(comp && k === 'sig') && k !== 'modified' && x[k] !== undefined).map((k) => [k, canon(x[k], k === 'component')])) : x
const eq = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b))
// what applying really changed among the slides both decks have, by name, and
// how many of their elements; `rest`: everything but the slides is the same
const truth = (a, b) => {
  const slides = [], byId = new Map(b.slides.map((s) => [s.id, s]))
  let elements = 0
  a.slides.forEach((s, i) => {
    const t = byId.get(s.id)
    if (!t || eq(s, t)) return
    slides.push(slideName(a, i))
    const els = new Map(t.elements.map((e) => [e.id, e]))
    for (const e of s.elements) { if (!els.has(e.id) || !eq(e, els.get(e.id))) elements++; els.delete(e.id) }
    elements += els.size
  })
  return { slides, elements, rest: eq({ ...a, slides: [] }, { ...b, slides: [] }) }
}
// the summary's line for slides changed, as it names `names`
const changedLine = (names) => names.length ? `Slides changed (${names.length}): ${names.slice(0, 8).join(', ')}${names.length > 8 ? ', …' : ''}` : ''

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => {
    try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {}
    // the clipboard, observed (file:// has no clipboard permission to grant)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (s) => { window.__copied = s }, readText: async () => '' } })
  })
  await ctx.route(/^https?:/, (r) => r.abort())
  if (ctx.routeWebSocket) await ctx.routeWebSocket(/.*/, (ws) => ws.close())
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('dialog', (d) => d.dismiss())
  await p.goto('file://' + SHELL)
  await p.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
  await p.waitForTimeout(400)

  const docJson = () => p.evaluate(() => JSON.stringify(window.bento.doc))
  const original = await docJson()
  const deck = JSON.parse(original)
  const n = deck.slides.length
  const full = JSON.stringify(deck)
  const pretty = JSON.stringify(deck, null, 2)
  const openDialog = async () => {
    if (await p.$('[role=dialog]')) { await p.keyboard.press('Escape'); await p.waitForTimeout(100) }
    await p.click('.ed-logo'); await p.waitForTimeout(100)
    await p.click('.ed-file-menu [data-cmd="replace-json"]')
    await p.waitForSelector('[role=dialog] textarea', { timeout: 3000 })
  }
  const dialogOpen = () => p.evaluate(() => !!document.querySelector('[role=dialog] textarea'))
  const primary = '[role=dialog] .ed-btn-primary'
  // the value and the input event it fires (page.fill types a 280 KB reply
  // through the editing pipeline, which takes minutes). 'insertFromPaste' is
  // reviewed by the dialog by itself; 'insertText' (typing) waits for a press.
  const input = (text, inputType) => p.evaluate(([v, k]) => {
    const ta = document.querySelector('[role=dialog] textarea')
    ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: k }))
  }, [text, inputType])
  const reviewedState = () => p.waitForFunction(() => {
    const st = document.querySelector('[role=dialog] [role=status]')
    return st && st.textContent !== '' && !st.dataset.busy
  }, null, { timeout: 15000 })
  // a paste, then its automatic review on show
  const paste = async (text) => { await input(text, 'insertFromPaste'); await reviewedState() }
  // typed text, then a press of "Review changes"
  const typeAndReview = async (text) => {
    await input(text, 'insertText')
    ok(await p.$eval(primary, (b) => b.textContent) === 'Review changes', 'typing does not review by itself: the button still reads Review changes')
    await p.click(primary); await reviewedState()
  }
  // the second press, once the summary has been on screen for a moment
  const apply = async () => {
    await p.waitForFunction(() => { const b = document.querySelector('[role=dialog] .ed-btn-primary'); return b?.textContent === 'Apply changes' && !b.hasAttribute('aria-disabled') }, null, { timeout: 15000 })
    await p.waitForTimeout(150)
    await p.click(primary); await p.waitForTimeout(150)
  }
  const state = () => p.evaluate(() => {
    const d = document.querySelector('[role=dialog]')
    const b = d?.querySelector('.ed-btn-primary')
    const tick = d?.querySelector('.ed-replace-confirm')
    return {
      status: d?.querySelector('[role=status]')?.textContent ?? '',
      lines: [...(d?.querySelectorAll('[role=status] > div') ?? [])].map((x) => x.textContent),
      report: [...(d?.querySelectorAll('.ed-replace-report li') ?? [])].map((x) => x.textContent),
      button: b?.textContent ?? '', disabled: !!b?.disabled,
      invalid: d?.querySelector('textarea')?.getAttribute('aria-invalid') === 'true',
      tick: !!tick && !tick.hidden && tick.offsetParent !== null, tickText: tick?.textContent ?? '',
      slides: window.bento.doc.slides.length,
    }
  })

  console.log('\n1. A dialog, and Escape\n')
  await run(async () => {
    await openDialog()
    const d = await p.evaluate(() => {
      const dlg = document.querySelector('[role=dialog]')
      const ta = dlg?.querySelector('textarea')
      return { modal: dlg?.getAttribute('aria-modal'), title: dlg?.querySelector('#' + dlg.getAttribute('aria-labelledby'))?.textContent, text: dlg?.textContent ?? '', focus: document.activeElement?.tagName,
        described: document.getElementById(ta?.getAttribute('aria-describedby') ?? '')?.textContent ?? '' }
    })
    ok(/chatbot/.test(d.described) && /Nothing changes until/.test(d.described), 'the instructions are the text box’s description (aria-describedby)')
    ok(d.modal === 'true' && d.title === 'Replace from JSON', `role=dialog, aria-modal, labelled by its title (${d.title})`)
    ok(/chatbot/.test(d.text) && /Nothing changes until/.test(d.text), 'one sentence of instructions above the text box')
    ok(d.focus === 'TEXTAREA', `focus is in the text box (${d.focus})`)
    await p.keyboard.press('Escape'); await p.waitForTimeout(80)
    const after = await p.evaluate(() => ({ open: !!document.querySelector('[role=dialog]'), focus: document.activeElement?.className ?? '' }))
    ok(!after.open, 'Escape closes it')
    ok(/ed-logo/.test(after.focus), `focus returns to where it was (${after.focus})`)
  })

  console.log('\n2. The six replies of the audit\n')
  await run(async () => {
    await openDialog()
    const cases = [
      ['a ```json fence', '```json\n' + full + '\n```', /Markdown code fence/, true],
      ['a sentence, then the fence', 'Here is your updated deck:\n\n```json\n' + pretty + '\n```', /code fence.*ignored the text around the JSON/s, true],
      ['a trailing comma before the final }', full.replace(/\}$/, ',}'), /trailing commas removed \(1\)/, true],
      ['cut off at 60%', full.slice(0, Math.floor(full.length * 0.6)), /cut off before the document ends/, false],
      ['a syntax error', pretty.replace(/\n  "title"/, '\n  "title" "x",\n  "title"'), /JSON syntax error at line \d+, column \d+/, false],
      ['{"hello": "world"}', '{"hello": "world"}', /Not a bento\/slides document/, false],
      ['nothing', '', /Nothing to apply/, false],
    ]
    for (const [name, text, want, loads] of cases) {
      await paste(text)
      const s = await state()
      ok(want.test(s.status), `${name}: "${s.lines.join(' | ').slice(0, 140)}"`)
      if (loads) ok(s.button === 'Apply changes' && !s.invalid && new RegExp(`Slides: ${n} → ${n}`).test(s.status) && /Nothing in the deck would change/.test(s.status), `${name}: reviewed — ${n} → ${n} slides, no changes, button reads "${s.button}"`)
      else ok(s.button === 'Review changes' && s.invalid, `${name}: refused — the text box is marked invalid, nothing to apply ("${s.button}")`)
      ok(await docJson() === original && await dialogOpen(), `${name}: the deck is unchanged and the dialog stays open`)
    }
    const syntax = pretty.replace(/\n  "title"/, '\n  "title" "x",\n  "title"')
    const line = syntax.slice(0, syntax.indexOf('"title" "x"')).split('\n').length
    await typeAndReview(syntax)
    ok(new RegExp(`line ${line}, column 11`).test((await state()).status), `the syntax error is placed where it is in the text: line ${line}, column 11`)
    await p.keyboard.press('Escape')
  })

  console.log('\n3. Review first, then apply\n')
  await run(async () => {
    const edited = JSON.parse(full)
    const s2 = edited.slides[1]
    const target = s2.elements.find((e) => e.type === 'text')
    target.html = 'Tidied by a chatbot'
    await openDialog()
    await paste('```json\n' + JSON.stringify(edited) + '\n```')
    let s = await state()
    ok(s.button === 'Apply changes' && s.lines.includes('Slides changed (1): ' + slideName(deck, 1)) && !s.status.includes(s2.id) && /Elements changed: 1/.test(s.status), `the summary names the slide and counts the element ("${s.lines.slice(1).join(' | ')}")`)
    ok(await docJson() === original, 'still nothing applied after the review')
    // edit after the review: the summary on show no longer describes the text
    await typeAndReview('```json\n' + full + '\n```')
    s = await state()
    ok(await docJson() === original && /Nothing in the deck would change/.test(s.status), 'text edited after a review: the press reviews again instead of applying')
    // the moment the summary arms the button, click it (in the page, so the
    // click lands inside the half second whatever the rig's own latency)
    const seen = p.evaluate(() => new Promise((done) => {
      const b = document.querySelector('[role=dialog] .ed-btn-primary')
      const mo = new MutationObserver(() => {
        if (b.textContent !== 'Apply changes') return
        mo.disconnect()
        const notReady = b.getAttribute('aria-disabled') === 'true'
        b.click()
        done(notReady)
      })
      mo.observe(b, { childList: true, characterData: true, subtree: true })
    }))
    await input('```json\n' + JSON.stringify(edited) + '\n```', 'insertFromPaste')
    const notReady = await seen
    await reviewedState(); await p.waitForTimeout(100)
    s = await state()
    ok(s.button === 'Apply changes' && /Slides changed \(1\)/.test(s.status), 'a paste is reviewed by itself')
    ok(notReady, 'a fresh summary shows Apply changes as not ready (aria-disabled)')
    ok(await p.evaluate(() => document.activeElement?.tagName) === 'TEXTAREA', 'the text box keeps focus through the review (it is out of layout while the review measures)')
    ok(await docJson() === original && await dialogOpen(), 'a click while it is not ready applies nothing')
    await p.waitForTimeout(600)
    ok(await p.$eval(primary, (b) => !b.hasAttribute('aria-disabled')), 'half a second on, it is ready')
    await apply()
    const now = await p.evaluate(() => window.bento.doc)
    ok(!(await dialogOpen()) && now.slides[1].elements.find((e) => e.id === target.id)?.html === 'Tidied by a chatbot', 'the second press applies and closes')
    await p.click('.ed-scroll', { position: { x: 5, y: 5 } }).catch(() => {})
    await p.keyboard.press('Escape')
    await p.keyboard.press(UNDO); await p.waitForTimeout(150)
    ok(await docJson() === original, 'one undo step restores the deck exactly')
  })

  console.log('\n4. Half the slides\n')
  await run(async () => {
    const half = JSON.parse(full)
    half.slides = half.slides.slice(0, Math.ceil(n / 2))
    const gone = n - half.slides.length
    await openDialog()
    await paste('Here is the tidied deck:\n```json\n' + JSON.stringify(half, null, 2) + '\n```')
    let s = await state()
    const goneNames = deck.slides.map((_, i) => slideName(deck, i)).slice(half.slides.length)
    ok(new RegExp(`Slides: ${n} → ${half.slides.length}`).test(s.status) && s.lines.includes(`Slides removed (${gone}): ` + goneNames.slice(0, 8).join(', ') + (gone > 8 ? ', …' : '')), `the summary says ${gone} slides go, each named as the slide list names it (${goneNames.slice(0, 3).join(', ')}, …)`)
    ok(s.tick && new RegExp(`this removes: ${gone} of ${n} slides$`).test(s.tickText), `an explicit confirmation line: "${s.tickText}"`)
    ok(s.disabled, 'Apply changes is disabled until it is ticked')
    await p.click(primary, { force: true }).catch(() => {})
    ok((await state()).slides === n, 'pressing it anyway applies nothing')
    await p.click('[role=dialog] .ed-replace-confirm input')
    s = await state()
    ok(!s.disabled, 'ticked: Apply changes is enabled')
    await apply()
    ok((await state()).slides === half.slides.length && !(await dialogOpen()), `applied: ${half.slides.length} slides`)
    await p.keyboard.press(UNDO); await p.waitForTimeout(150)
    ok(await docJson() === original, `one undo step: ${n} slides again`)
  })

  console.log('\n5. The report, in the dialog\n')
  await run(async () => {
    const compact = { compact: true, slides: [{ id: 'r1', elements: [{ type: 'text', x: 96, y: 80, w: 400, h: 60, html: 'Hi', fontSze: 40 }] }] }
    await openDialog()
    await paste(JSON.stringify(compact))
    const s = await state()
    ok(/Fields dropped: 1/.test(s.status) && s.report.some((x) => /\/slides\/0\/elements\/0\/fontSze/.test(x)), `the dropped path is listed (${s.report[0]})`)
    ok(/Warnings: \d+/.test(s.status), 'warnings are counted')
    await p.click('[role=dialog] .bkd-actions .ed-btn:not(.ed-btn-primary)')
    await p.waitForTimeout(80)
    const copied = await p.evaluate(() => window.__copied ?? '')
    ok(/fontSze/.test(copied) && /Fields dropped: 1/.test(copied) && new RegExp(`Slides removed \\(${n}\\)`).test(copied), 'Copy report copies the summary and the list')
    ok(await p.evaluate(() => document.querySelector('[role=dialog] .bkd-actions .ed-btn')?.textContent) === 'Report copied', 'and says so')
    await p.keyboard.press('Escape')
  })

  console.log('\n6. Identity stays the deck’s own\n')
  await run(async () => {
    const before = await p.evaluate(() => ({ docId: window.bento.doc.docId, collab: JSON.stringify(window.bento.doc.collab ?? null) }))
    const foreign = JSON.parse(full)
    foreign.docId = 'foreign-doc-id'
    foreign.collab = { room: 'rforeign', key: 'k', on: true }
    foreign.title = 'Foreign title'
    await openDialog()
    await paste(JSON.stringify(foreign))
    await apply()
    const after = await p.evaluate(() => ({ docId: window.bento.doc.docId, collab: JSON.stringify(window.bento.doc.collab ?? null), title: window.bento.doc.title }))
    ok(after.title === 'Foreign title', 'the content was applied')
    ok(after.docId === before.docId && after.collab === before.collab, `docId and collab are still the deck’s own (${after.docId})`)
    await p.keyboard.press(UNDO); await p.waitForTimeout(150)
    ok(await docJson() === original, 'one undo step restores it')
  })

  console.log('\n7. A click queued behind a slow review applies nothing\n')
  await run(async () => {
    const mk = (s) => { const d = JSON.parse(full); d.slides[1].elements.find((e) => e.type === 'text').html = s; return '```json\n' + JSON.stringify(d, null, 2) + '\n```' }
    await openDialog()
    await paste(mk('Version A'))
    await p.waitForTimeout(400)
    const box = await p.locator(primary).boundingBox()
    const inner = mk('Version B').slice(8, -4) // the JSON inside the fence
    await p.evaluate((inner) => {
      // hold the next review on the main thread for 1.5 s, once
      const parse = JSON.parse
      window.__slow = true
      window.__parsesOfReply = 0
      window.__frames = 0
      const tickFrames = () => { window.__frames++; requestAnimationFrame(tickFrames) }
      requestAnimationFrame(tickFrames)
      new MutationObserver(() => {
        const st = document.querySelector('[role=dialog] [role=status]')
        if (window.__busyFrame == null && st?.textContent === 'Reviewing…') { window.__busyFrame = window.__frames; window.__busyAria = st.getAttribute('aria-busy') }
      }).observe(document.body, { subtree: true, childList: true, characterData: true })
      JSON.parse = function (...a) {
        if (a[0] === inner) window.__parsesOfReply++
        if (window.__slow) {
          window.__slow = false
          window.__parseFrame = window.__frames
          console.log('bento-rig: review held') // reaches the rig while the page is busy
          const t0 = performance.now(); while (performance.now() - t0 < 1500) { /* a big deck */ }
        }
        return parse.apply(this, a)
      }
      // the decision, instrumented: what the button said when the click arrived
      window.__clicks = []
      document.addEventListener('click', (e) => {
        const b = e.target.closest?.('.ed-btn-primary')
        if (b) window.__clicks.push(b.textContent)
      }, true)
    }, inner)
    const held = p.waitForEvent('console', { predicate: (m) => m.text() === 'bento-rig: review held', timeout: 15000 })
    await input(mk('Version B'), 'insertFromPaste') // reviewed by itself 100 ms on, for 1.5 s
    await held
    await p.waitForTimeout(200)
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2) // trusted, queued behind the review
    await p.waitForFunction(() => window.__clicks.length > 0 && !window.__slow, null, { timeout: 15000 })
    await p.waitForTimeout(600)
    const r = await p.evaluate(() => ({ clicks: window.__clicks, open: !!document.querySelector('[role=dialog] textarea'), b: window.bento.doc.slides[1].elements.some((e) => e.html === 'Version B'), label: document.querySelector('[role=dialog] .ed-btn-primary')?.textContent }))
    ok(r.clicks[0] === 'Apply changes', `the race is staged: the click reached the button after it read "Apply changes" (${JSON.stringify(r.clicks)})`)
    ok(!r.b && r.open && await docJson() === original, 'that click applied nothing; the dialog stays open on the summary')
    const fr = await p.evaluate(() => ({ busy: window.__busyFrame, parse: window.__parseFrame, n: window.__parsesOfReply, aria: window.__busyAria }))
    ok(fr.aria === null, `the status region is not aria-busy while it says "Reviewing…", so it is read out (${fr.aria})`)
    ok(fr.busy != null && fr.parse > fr.busy, `"Reviewing…" was on show for a painted frame before the slow parse began (frame ${fr.busy} → ${fr.parse})`)
    await apply()
    const n2 = await p.evaluate(() => window.__parsesOfReply)
    ok(n2 === fr.n, `applying uses the reviewed document: the reply is not parsed again (${fr.n} → ${n2})`)
    ok(await p.evaluate(() => window.bento.doc.slides[1].elements.some((e) => e.html === 'Version B')), 'a click made with the summary on screen applies it')
    await p.keyboard.press(UNDO); await p.waitForTimeout(150)
    ok(await docJson() === original, 'one undo step restores it')
  })

  console.log('\n8. Keyboard only\n')
  await run(async () => {
    const half = JSON.parse(full)
    half.slides = half.slides.slice(0, 3)
    await openDialog()
    await input(JSON.stringify(half), 'insertText')
    for (let i = 0; i < 6 && !(await p.evaluate(() => document.activeElement?.classList.contains('ed-btn-primary'))); i++) await p.keyboard.press('Tab')
    ok(await p.evaluate(() => document.activeElement?.textContent) === 'Review changes', 'Tab reaches Review changes')
    await p.keyboard.press('Enter'); await reviewedState()
    const f = await p.evaluate(() => ({ type: document.activeElement?.type, inDialog: !!document.activeElement?.closest('[role=dialog]'), disabled: document.querySelector('[role=dialog] .ed-btn-primary').disabled }))
    ok(f.disabled && f.type === 'checkbox' && f.inDialog, `the button disabled itself; focus moved to the tick (${JSON.stringify(f)})`)
    await p.keyboard.press('Space')
    ok(await p.evaluate(() => !document.querySelector('[role=dialog] .ed-btn-primary').disabled), 'Space ticks it and enables Apply changes')
    let inside = true
    for (let i = 0; i < 6; i++) { await p.keyboard.press('Tab'); inside &&= await p.evaluate(() => !!document.activeElement?.closest('[role=dialog]')) }
    ok(inside, 'Tab keeps cycling inside the dialog')
    await p.keyboard.press('Escape'); await p.waitForTimeout(100)
    ok(await docJson() === original, 'Escape: nothing applied')
    await p.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k'); await p.waitForTimeout(150)
    await p.keyboard.type('Replace from JSON'); await p.waitForTimeout(150)
    await p.keyboard.press('Enter')
    await p.waitForSelector('[role=dialog] textarea', { timeout: 3000 })
    await p.keyboard.press('Escape'); await p.waitForTimeout(100)
    const back = await p.evaluate(() => document.activeElement?.className ?? '')
    ok(/ed-logo/.test(back), `opened from ⌘K, Escape puts focus on the File button (${back || 'body'})`)
  })

  console.log('\n9. A held key is not a decision\n')
  await run(async () => {
    const d = JSON.parse(full); d.slides[1].elements.find((e) => e.type === 'text').html = 'Held key'
    const applied = () => p.evaluate(() => window.bento.doc.slides[1].elements.some((e) => e.html === 'Held key'))
    const hold = async (key) => {
      await p.keyboard.down(key)
      for (let i = 0; i < 60; i++) { await p.waitForTimeout(33); await p.keyboard.down(key) } // repeat: true
      await p.keyboard.up(key)
      await p.waitForTimeout(150)
    }
    const after = () => p.evaluate(() => ({ open: !!document.querySelector('[role=dialog] textarea'), menu: !!document.querySelector('.ed-file.open'), inDialog: !!document.activeElement?.closest('[role=dialog]'), label: document.querySelector('[role=dialog] .ed-btn-primary')?.textContent }))
    await openDialog()
    await p.evaluate(() => { window.__repeats = { Enter: 0, ' ': 0 }; document.addEventListener('keydown', (e) => { if (e.repeat && e.key in window.__repeats) window.__repeats[e.key]++ }, true) })
    await input('```json\n' + JSON.stringify(d) + '\n```', 'insertText') // typed: reviewed by the press
    await p.focus(primary)
    await hold('Enter')
    let a = await after()
    ok(await p.evaluate(() => window.__repeats.Enter) >= 50, `the held key auto-repeats (${await p.evaluate(() => window.__repeats.Enter)} repeat keydowns)`)
    ok(!(await applied()) && a.open && a.label === 'Apply changes', `Enter held 2 s: the first press reviewed, its repeats applied nothing (${JSON.stringify(a)})`)
    ok(!a.menu && a.inDialog, 'and nothing reached the File menu behind the dialog')
    await p.focus(primary)
    await hold('Space')
    a = await after()
    ok(await p.evaluate(() => window.__repeats[' ']) >= 50, `Space auto-repeats too (${await p.evaluate(() => window.__repeats[' '])})`)
    ok(!(await applied()) && a.open && !a.menu && a.inDialog, `Space held 2 s with the summary on screen: released, it applies nothing (${JSON.stringify(a)})`)
    await p.waitForTimeout(600)
    await p.click(primary); await p.waitForTimeout(150)
    ok(await applied() && !(await dialogOpen()), 'a click with the summary on screen applies it')
    await p.keyboard.press(UNDO); await p.waitForTimeout(150)
    ok(await docJson() === original, 'one undo step restores it')
  })

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
  await ctx.close()

  // a reply = the deck with one text changed (fenced, as a chatbot sends it)
  const edit = (d0, html, at = 1) => { const d = JSON.parse(JSON.stringify(d0)); d.slides[at].elements.find((e) => e.type === 'text').html = html; return d }
  const fenced = (d) => '```json\n' + JSON.stringify(d, null, 2) + '\n```'

  console.log('\n10. A touch held across the summary appearing\n')
  for (const rate of [1, 4, 6]) {
    await run(async () => {
      const tc = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true })
      await tc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
      await tc.route(/^https?:/, (r) => r.abort())
      if (tc.routeWebSocket) await tc.routeWebSocket(/.*/, (ws) => ws.close())
      const q = await tc.newPage()
      await q.goto('file://' + SHELL)
      await q.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
      await q.waitForTimeout(300)
      const d0 = await q.evaluate(() => { const d = structuredClone(window.bento.doc); delete d.collab; return d })
      await q.click('.ed-logo'); await q.waitForTimeout(100)
      await q.click('.ed-file-menu [data-cmd="replace-json"]')
      await q.waitForSelector('[role=dialog] textarea')
      const put = (v) => q.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, v)
      const armed = () => q.waitForFunction(() => { const b = document.querySelector('[role=dialog] .ed-btn-primary'); return b?.textContent === 'Apply changes' }, null, { timeout: 30000 })
      await put(fenced(edit(d0, 'Touch A'))); await armed(); await q.waitForTimeout(800)
      const box = await q.locator('[role=dialog] .ed-btn-primary').boundingBox()
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2
      const cdp = await tc.newCDPSession(q)
      if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate })
      await q.evaluate(() => { window.__downOn = []; document.addEventListener('pointerdown', (e) => window.__downOn.push(e.target.closest?.('.ed-btn-primary') ? 'apply' : e.target.className), true) })
      // reply B arrives: the old summary clears and the dialog shrinks, so the
      // finger put down where Apply was lands on the scrim. (Typed, so its
      // review waits for the press below: the finger is down before it runs.)
      await q.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' })) }, fenced(edit(d0, 'Touch B')))
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] })
      // the review runs and the summary appears under the finger
      await q.evaluate(() => document.querySelector('[role=dialog] .ed-btn-primary').click())
      await armed()
      await q.waitForTimeout(700 * Math.max(1, rate / 2)) // held well past the half second
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await q.waitForTimeout(800 * Math.max(1, rate / 2))
      const r = await q.evaluate(() => ({ downOn: window.__downOn, open: !!document.querySelector('[role=dialog] textarea'), b: window.bento.doc.slides[1].elements.some((e) => e.html === 'Touch B') }))
      ok(r.downOn[0] && r.downOn[0] !== 'apply', `×${rate}: the finger went down off the button as the dialog resized (${JSON.stringify(r.downOn)})`)
      ok(!r.b && r.open, `×${rate}: lifted over Apply changes after the summary appeared, it applies nothing`)
      if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
      if (rate === 1) {
        await q.waitForTimeout(600)
        await q.touchscreen.tap(cx, cy); await q.waitForTimeout(300)
        ok(await q.evaluate(() => window.bento.doc.slides[1].elements.some((e) => e.html === 'Touch B')), '×1: a tap with the summary on screen applies it')
      }
      await tc.close()
    })
  }

  console.log('\n11. The deck changes while the summary is on show\n')
  await run(async () => {
    // two tabs of one deck (a fixed docId) share edits over the same-machine channel
    const html = readFileSync(SHELL, 'utf8')
    const blockRe = /<script type="application\/bento\+json" id="bento-doc">[\s\S]*?<\/script>/
    const dd = JSON.parse(original); delete dd.collab
    dd.docId = 'rig-replace-live-' + Date.now()
    const page = html.replace(blockRe, () => '<script type="application/bento+json" id="bento-doc">\n' + JSON.stringify(dd).replace(/</g, '\\u003c') + '\n</scr' + 'ipt>')
    const server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page) })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    try {
      const url = `http://127.0.0.1:${server.address().port}/deck.html`
      const lc = await browser.newContext({ viewport: { width: 1440, height: 900 } })
      await lc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1') } catch {} })
      if (lc.routeWebSocket) await lc.routeWebSocket(/.*/, (ws) => ws.close())
      await lc.route('**/*', (r) => { const u = r.request().url(); return u.startsWith('http://127.0.0.1') || /^(data|blob):/.test(u) ? r.continue() : r.abort() })
      const me = await lc.newPage()
      await me.goto(url); await me.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar')); await me.waitForTimeout(1500)
      const them = await lc.newPage()
      await them.goto(url); await them.waitForFunction(() => window.bento?.doc); await them.waitForTimeout(1500)
      await me.bringToFront() // the tab with the dialog is the one in front (a hidden tab paints no frames)
      // one local step to undo later (the deck's title), before the dialog opens
      await me.evaluate(() => window.bento.loadDoc(JSON.stringify({ ...window.bento.doc, title: 'Local title' })))
      await me.waitForTimeout(300)
      const base = await me.evaluate(() => JSON.parse(JSON.stringify(window.bento.doc)))
      const mine = (fn) => me.evaluate(fn)
      await me.click('.ed-logo'); await me.waitForTimeout(100)
      await me.click('.ed-file-menu [data-cmd="replace-json"]')
      await me.waitForSelector('[role=dialog] textarea')
      const put = (v) => me.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, v)
      const st = () => me.evaluate(() => {
        const d = document.querySelector('[role=dialog]'); const b = d?.querySelector('.ed-btn-primary'); const tk = d?.querySelector('.ed-replace-confirm')
        return { status: d?.querySelector('[role=status]')?.textContent ?? '', button: b?.textContent, notReady: b?.getAttribute('aria-disabled') === 'true', disabled: !!b?.disabled, tick: !!tk && !tk.hidden, open: !!d }
      })
      const settled = () => me.waitForFunction(() => { const s = document.querySelector('[role=dialog] [role=status]'); return s && s.textContent !== '' && !s.dataset.busy && document.querySelector('[role=dialog] .ed-btn-primary')?.textContent !== 'Review changes' }, null, { timeout: 15000 })
      const reply = edit(base, 'FROM REPLY')
      await put(fenced(reply)); await settled(); await me.waitForTimeout(700)
      let s = await st()
      ok(s.button === 'Apply changes' && /Slides changed \(1\)/.test(s.status) && !s.notReady, 'the reply is reviewed and ready: one slide changed')
      // the collaborator adds a slide
      await them.evaluate(() => { const d = window.bento.doc; const c = JSON.parse(JSON.stringify(d.slides[0])); c.id = 'collab-slide'; c.elements = c.elements.map((e, i) => ({ ...e, id: 'cx' + i })); d.slides.push(c); window.bento.sync.flush() })
      await me.waitForFunction(() => window.bento.doc.slides.some((x) => x.id === 'collab-slide'), null, { timeout: 10000 })
      await me.waitForTimeout(200)
      s = await st()
      ok(s.button === 'Review changes' && /The deck changed — review again/.test(s.status), `the summary goes stale when the deck changes ("${s.status}", ${s.button})`)
      const flip = me.evaluate(() => new Promise((done) => {
        const b = document.querySelector('[role=dialog] .ed-btn-primary')
        const mo = new MutationObserver(() => { if (b.textContent === 'Apply changes') { mo.disconnect(); done(b.getAttribute('aria-disabled') === 'true') } })
        mo.observe(b, { childList: true, characterData: true, subtree: true })
      }))
      await me.click('[role=dialog] .ed-btn-primary'); await settled()
      const freshDwell = await flip
      s = await st()
      const theirs = await mine(() => window.bento.doc.slides.filter((x) => !x.stateOf && !x.hidden && !x.unnumbered).length)
      ok(s.status.includes(`Slides removed (1): Slide ${theirs}`) && !s.status.includes('collab-slide') && s.tick && s.disabled, `Apply reviewed again: the collaborator's slide is counted as removed and needs the tick ("${s.status.slice(0, 120)}")`)
      ok(freshDwell, 'the fresh summary has its own half second (not ready as it appears)')
      await me.click('[role=dialog] .ed-btn-primary', { force: true }).catch(() => {})
      await me.waitForTimeout(700)
      await me.click('[role=dialog] .ed-btn-primary', { force: true }).catch(() => {})
      ok(await mine(() => window.bento.doc.slides.some((x) => x.id === 'collab-slide')) && (await st()).open, 'without the tick, pressing Apply leaves the collaborator’s slide in place')
      // the collaborator edits a text on another slide
      await them.evaluate(() => { window.bento.doc.slides[2].elements.find((e) => e.type === 'text').html = 'COLLAB EDIT'; window.bento.sync.flush() })
      await me.waitForFunction(() => window.bento.doc.slides[2].elements.some((e) => e.html === 'COLLAB EDIT'), null, { timeout: 10000 })
      await me.waitForTimeout(200)
      s = await st()
      ok(s.button === 'Review changes' && /The deck changed/.test(s.status) && !s.tick, 'their edit makes the summary stale again (the tick is gone)')
      await me.click('[role=dialog] .ed-btn-primary'); await settled()
      s = await st()
      ok(/Slides changed \(2\)/.test(s.status) && s.status.includes(slideName(base, 1) + ', ' + slideName(base, 2)), `the reply would overwrite their edit, and the summary says so (${s.status.slice(0, 160)})`)
      // an undo here, while the summary is on show
      await me.waitForTimeout(700)
      await me.evaluate(() => window.bento.undo()); await me.waitForTimeout(200)
      s = await st()
      ok(s.button === 'Review changes' && /The deck changed/.test(s.status) && await mine(() => window.bento.doc.title) !== 'Local title', 'an undo in this tab makes it stale too')
      // and once reviewed again, ticked and given its half second, it applies
      await me.click('[role=dialog] .ed-btn-primary'); await settled()
      const tk = await st()
      if (tk.tick) await me.click('[role=dialog] .ed-replace-confirm input')
      await me.waitForTimeout(700)
      await me.click('[role=dialog] .ed-btn-primary'); await me.waitForTimeout(300)
      ok(await mine(() => window.bento.doc.slides[1].elements.some((e) => e.html === 'FROM REPLY')) && !(await st()).open, 'reviewed again, ticked and confirmed, the reply applies')
      await lc.close()
    } finally { server.close() }
  })
  console.log('\n12. The summary is true for the whole document\n')
  await run(async () => {
    const wc = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await wc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
    await wc.route(/^https?:/, (r) => r.abort())
    if (wc.routeWebSocket) await wc.routeWebSocket(/.*/, (ws) => ws.close())
    const w = await wc.newPage()
    const werrors = []
    w.on('pageerror', (e) => werrors.push(e.message))
    await w.goto('file://' + SHELL)
    await w.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
    await w.waitForTimeout(400)
    const json = () => w.evaluate(() => JSON.stringify(window.bento.doc))
    const start = await json()
    const d0 = JSON.parse(start)
    const total = d0.slides.length
    const open = async () => {
      await w.click('.ed-logo'); await w.waitForTimeout(100)
      await w.click('.ed-file-menu [data-cmd="replace-json"]')
      await w.waitForSelector('[role=dialog] textarea', { timeout: 3000 })
    }
    const review = async (d) => {
      await open()
      await w.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, fenced(d))
      await w.waitForFunction(() => { const b = document.querySelector('[role=dialog] .ed-btn-primary'); return b?.textContent === 'Apply changes' && !b.hasAttribute('aria-disabled') }, null, { timeout: 15000 })
      return w.evaluate(() => {
        const d = document.querySelector('[role=dialog]'); const tk = d.querySelector('.ed-replace-confirm'); const b = d.querySelector('.ed-btn-primary')
        return { lines: [...d.querySelectorAll('[role=status] > div')].map((x) => x.textContent), tick: !tk.hidden && tk.offsetParent !== null, tickText: tk.textContent, disabled: b.disabled }
      })
    }
    const press = async () => { await w.waitForTimeout(150); await w.click('[role=dialog] .ed-btn-primary', { force: true }).catch(() => {}); await w.waitForTimeout(200) }
    const isOpen = () => w.evaluate(() => !!document.querySelector('[role=dialog] textarea'))
    const undo = async () => { await w.keyboard.press(UNDO); await w.waitForTimeout(200) }
    const nothing = /Nothing in the deck would change/
    const slideLines = /^Slides (added|removed|changed) |^Elements changed/
    const na = Object.keys(d0.assets ?? {}).length
    const families = [...new Set((d0.fonts ?? []).map((f) => f.family))]
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // name, the reply, the line the summary must show, the tick it must ask for, what the deck is after applying
    const rows = [
      ['the slides in reverse order', (d) => { d.slides.reverse() }, new RegExp(`^Slides moved \\(${total - 1}\\): `), null, (now) => now.slides.map((x) => x.id).join() === d0.slides.map((x) => x.id).reverse().join()],
      // the slides bound to those colours follow them: listed, exactly (below)
      ['the theme’s colours changed', (d) => { d.theme.background = '#ff00ff'; d.theme.color = '#00ff00' }, /^Theme settings changed \(2\): Background, Text$/, null, (now) => now.theme.background === '#ff00ff' && now.theme.color === '#00ff00', true],
      ['a palette slot and the tokens changed', (d) => { d.theme.palette = { ...d.theme.palette, accent2: '#00aa00' }; delete d.theme.tokens }, /^Theme settings changed \(2\): (Accent 2, Tokens|Tokens, Accent 2)$/, null, (now) => now.theme.palette.accent2 === '#00aa00' && !now.theme.tokens, true],
      ['the theme’s fonts, chart colours and table style changed', (d) => { d.theme.fontFamily = 'Georgia, serif'; d.theme.headingFamily = 'Georgia, serif'; d.theme.chartPalette = ['#112233', '#445566']; d.theme.table = { ...d.theme.table, borderWidth: 3 } },
        /^Theme settings changed \(4\): (?=.*Theme font)(?=.*Heading · Font)(?=.*Chart · Colors)(?=.*, Table(,|$))/, null, (now) => now.theme.headingFamily === 'Georgia, serif' && now.theme.chartPalette[0] === '#112233'],
      ['the assets deleted', (d) => { delete d.assets }, new RegExp(`^Pictures and other assets — removed: ${na}; still in use: ${na}$`), new RegExp(`this removes: pictures or other assets still in use: ${na}$`), (now) => !Object.keys(now.assets ?? {}).length],
      ['the slide size set to 720×1280', (d) => { d.size = { width: 720, height: 1280 } }, /^Slide size changed: 1280×720 → 720×1280$/, null, (now) => now.size.width === 720 && now.size.height === 1280],
      ['the fonts removed', (d) => { delete d.fonts }, new RegExp(`^Fonts — removed: ${esc(families.join(', '))}; still in use: ${families.length}$`), new RegExp(`this removes: fonts still in use: ${families.length}$`), (now) => !(now.fonts ?? []).length],
      ['the title changed', (d) => { d.title = 'Another title' }, /^Deck title changed to: Another title$/, null, (now) => now.title === 'Another title'],
    ]
    ok(na > 0 && families.length > 0, `the starter deck carries assets (${na}) and fonts (${families.join(', ')})`)
    for (const [name, change, line, tick, applied, follows] of rows) {
      const d = JSON.parse(start); change(d)
      const s = await review(d)
      ok(!s.lines.some((x) => nothing.test(x)) && s.lines.some((x) => line.test(x)), `${name}: the summary says so ("${s.lines.filter((x) => !/^(Repaired|Slides: |Fields dropped|Warnings)/.test(x)).join(' | ').slice(0, 150)}")`)
      if (!follows) ok(!s.lines.some((x) => slideLines.test(x)), `${name}: no slide is counted as added, removed or edited`)
      ok(await json() === start, `${name}: nothing applied by the review`)
      if (tick) {
        ok(s.tick && tick.test(s.tickText) && s.disabled, `${name}: it needs the explicit tick ("${s.tickText}")`)
        await press()
        ok(await json() === start && await isOpen(), `${name}: pressing Apply without the tick applies nothing`)
        if (s.tick) await w.click('[role=dialog] .ed-replace-confirm input')
      } else ok(!s.tick && !s.disabled, `${name}: no tick is asked for`)
      await press()
      const now = JSON.parse(await json())
      ok(!(await isOpen()) && applied(now), `${name}: applied, and the deck is what the summary said`)
      if (follows) {
        const real = truth(d0, now)
        const said = s.lines.find((x) => /^Slides changed \(/.test(x)) ?? ''
        ok(real.slides.length > 0 && said === changedLine(real.slides) && !s.lines.some((x) => /^Slides (added|removed) /.test(x)), `${name}: the slides that follow it are named, exactly those applying changes ("${said.slice(0, 90)}…")`)
      }
      await undo()
      ok(await json() === start, `${name}: one undo step restores the deck`)
    }
    // a combined reply: every line at once, one tick naming all that goes
    {
      const d = JSON.parse(start)
      d.slides = d.slides.slice(0, total - 2).reverse(); delete d.assets; delete d.fonts; d.title = 'Combined'; d.meta = { author: 'Someone' }
      const s = await review(d)
      const want = [/^Slides removed \(2\)/, /^Slides moved/, /^Deck title changed to: Combined$/, /^Pictures and other assets — removed: /, /^Fonts — removed: /, /^Other deck settings changed \(1\): Document properties$/]
      ok(want.every((re) => s.lines.some((x) => re.test(x))), `a reply that does all of it: every difference has its line (${s.lines.length} lines)`)
      ok(s.tick && s.disabled && new RegExp(`this removes: 2 of ${total} slides; pictures or other assets still in use: \\d+; fonts still in use: ${families.length}$`).test(s.tickText), `one tick names everything that goes ("${s.tickText}")`)
      await w.keyboard.press('Escape'); await w.waitForTimeout(100)
    }
    // "nothing would change" only for the deck itself
    {
      const d = JSON.parse(start)
      const back = Object.fromEntries(Object.keys(d).reverse().map((k) => [k, d[k]]))
      back.docId = 'foreign-doc-id'; back.collab = { room: 'rforeign', key: 'k', on: true }; back.modified = '2000-01-01T00:00:00.000Z'
      const s = await review(back)
      ok(s.lines.some((x) => nothing.test(x)) && !s.tick, 'the deck’s own JSON, keys in another order, with a foreign docId, collab and modified stamp: nothing in the deck would change')
      await w.keyboard.press('Escape'); await w.waitForTimeout(100)
    }
    // an embedded picture: its bytes removed with and without the element that shows it
    {
      const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
      const withPic = JSON.parse(start)
      withPic.assets = { ...withPic.assets, photo: PNG }
      withPic.slides[0].elements.push({ id: 'rig-photo', type: 'image', src: 'asset:photo', x: 40, y: 40, w: 120, h: 120 })
      ok(!!(await w.evaluate((j) => window.bento.loadDoc(j), JSON.stringify(withPic))), 'a deck with an embedded picture is loaded')
      await w.waitForTimeout(200)
      const live = JSON.parse(await json())
      ok(live.assets?.photo === PNG && live.slides[0].elements.some((e) => e.src === 'asset:photo'), 'the picture and its bytes are in the deck')
      const bytesOnly = JSON.parse(JSON.stringify(live)); delete bytesOnly.assets.photo
      let s = await review(bytesOnly)
      ok(s.lines.some((x) => /^Pictures and other assets — removed: 1; still in use: 1$/.test(x)) && !s.lines.some((x) => nothing.test(x)), 'the picture’s bytes removed, its element kept: 1 removed, 1 still in use')
      ok(s.tick && s.disabled && /this removes: pictures or other assets still in use: 1$/.test(s.tickText), `and it needs the tick ("${s.tickText}")`)
      await press()
      ok((JSON.parse(await json())).assets?.photo === PNG && await isOpen(), 'without the tick the picture stays')
      await w.keyboard.press('Escape'); await w.waitForTimeout(100)
      const both = JSON.parse(JSON.stringify(live)); delete both.assets.photo; both.slides[0].elements = both.slides[0].elements.filter((e) => e.id !== 'rig-photo')
      s = await review(both)
      ok(s.lines.some((x) => /^Pictures and other assets — removed: 1; still in use: 0$/.test(x)) && s.lines.some((x) => /^Slides changed \(1\)/.test(x)) && !s.tick && !s.disabled, 'the picture removed together with its element: 1 removed, 0 in use, the slide counted as changed, no tick')
      await w.keyboard.press('Escape'); await w.waitForTimeout(100)
    }
    ok(werrors.length === 0, `no page errors${werrors.length ? ': ' + werrors.join(' | ') : ''}`)
    await wc.close()
  })
  console.log('\n13. The tick and the buttons are always on screen\n')
  for (const [vw, vh] of [[1366, 650], [390, 700]]) {
    await run(async () => {
      const at = `${vw}×${vh}`
      const gc = await browser.newContext({ viewport: { width: vw, height: vh } })
      await gc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
      await gc.route(/^https?:/, (r) => r.abort())
      if (gc.routeWebSocket) await gc.routeWebSocket(/.*/, (ws) => ws.close())
      const g = await gc.newPage()
      await g.goto('file://' + SHELL)
      await g.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
      await g.waitForTimeout(400)
      const d = await g.evaluate(() => JSON.parse(JSON.stringify(window.bento.doc)))
      const total = d.slides.length
      d.slides = d.slides.slice(0, total - 10)
      // forty misspelt fields: forty lines of report under the summary
      const el = d.slides[1].elements.find((e) => e.type === 'text')
      for (let i = 0; i < 40; i++) el['fontSze' + i] = i
      const text = 'Here is the tidied deck, I removed the slides you no longer need:\n\n' + fenced(d) + '\n\nLet me know if you want anything else.'
      await g.click('.ed-logo'); await g.waitForTimeout(150)
      await g.click('.ed-file-menu [data-cmd="replace-json"]')
      await g.waitForSelector('[role=dialog] textarea')
      await g.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, text)
      await g.waitForFunction(() => { const b = document.querySelector('[role=dialog] .ed-btn-primary'); return b?.textContent === 'Apply changes' && !b.hasAttribute('aria-disabled') }, null, { timeout: 15000 })
      await g.waitForTimeout(200)
      const measure = () => g.evaluate(() => {
        const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, cx: b.left + b.width / 2, cy: b.top + b.height / 2 } }
        const card = document.querySelector('.bkd-card'), body = card.querySelector('.ed-replace'), row = card.querySelector('.ed-replace-confirm'), tick = row.querySelector('input')
        const apply = card.querySelector('.ed-btn-primary'), acts = card.querySelector('.bkd-actions'), sc = card.querySelector('.ed-replace-scroll'), st = card.querySelector('[role=status]')
        const over = (e) => { const b = box(e); const hit = document.elementFromPoint(b.cx, b.cy); return hit === e ? 'itself' : (hit?.className || hit?.tagName || 'nothing') }
        const why = document.getElementById(apply.getAttribute('aria-describedby') ?? '')
        return {
          vw: innerWidth, vh: innerHeight, card: box(card), row: box(row), tick: box(tick), apply: box(apply), acts: box(acts), sc: box(sc), last: box(card.querySelector('.ed-replace-report li:last-child')),
          buttons: [...acts.children].map(box), overTick: over(tick), overApply: over(apply), rowShown: !row.hidden && row.offsetParent !== null, rowText: row.textContent,
          scroll: sc ? [sc.scrollHeight, sc.clientHeight, sc.scrollTop] : null, bodyScroll: [body.scrollHeight, body.clientHeight], cardScroll: [card.scrollHeight, card.clientHeight],
          lines: card.querySelectorAll('.ed-replace-report li').length, statusIn: !!sc?.contains(st), disabled: apply.disabled, why: why?.textContent ?? null, slides: window.bento.doc.slides.length,
        }
      })
      const m = await measure()
      const r = (b) => b ? `${Math.round(b.top)}–${Math.round(b.bottom)}` : 'none'
      ok(m.lines >= 40 && m.rowShown && m.disabled && /this removes: 10 of \d+ slides$/.test(m.rowText), `${at}: a report of ${m.lines} lines, the tick asked for, Apply disabled ("${m.rowText}")`)
      ok(m.card.top >= 0 && m.card.bottom <= m.vh + 0.5 && m.card.left >= 0 && m.card.right <= m.vw + 0.5, `${at}: the card is inside the window (${r(m.card)} of ${m.vh})`)
      ok(m.row.top >= m.card.top && m.row.bottom <= m.card.bottom && m.row.bottom <= m.vh, `${at}: the tick row is inside the card and the window (row ${r(m.row)}, card ${r(m.card)})`)
      ok(m.row.bottom <= m.acts.top + 0.5, `${at}: the tick row ends above the buttons (row ${r(m.row)}, buttons ${r(m.acts)})`)
      ok(m.acts.bottom <= m.card.bottom + 0.5 && m.buttons.every((b) => b.top >= m.row.bottom - 0.5 && b.bottom <= m.card.bottom + 0.5 && b.left >= m.card.left && b.right <= m.card.right), `${at}: every button is inside the card, under the tick row`)
      ok(m.overTick === 'itself', `${at}: nothing covers the tick (elementFromPoint at its centre: ${m.overTick})`)
      ok(m.overApply === 'itself', `${at}: nothing covers Apply changes (${m.overApply})`)
      ok(!!m.sc && m.statusIn && m.sc.bottom <= m.row.top + 0.5, `${at}: the summary and report end above the tick row (${r(m.sc)} then ${r(m.row)})`)
      ok(!!m.scroll && m.scroll[0] > m.scroll[1] + 50 && m.bodyScroll[0] <= m.bodyScroll[1] + 1 && m.cardScroll[0] <= m.cardScroll[1] + 1, `${at}: the report scrolls inside the dialog — it alone (report ${m.scroll}, body ${m.bodyScroll}, card ${m.cardScroll})`)
      ok(m.apply.top - m.row.bottom < 48 && m.why === m.rowText && m.rowText !== '', `${at}: the reason Apply is disabled is the line right above it (${Math.round(m.apply.top - m.row.bottom)} px) and its description`)
      // the wheel over the report scrolls it; the tick and the buttons stay
      if (m.sc) {
        await g.mouse.move((m.sc.left + m.sc.right) / 2, (m.sc.top + m.sc.bottom) / 2)
        await g.mouse.wheel(0, 4000); await g.waitForTimeout(250)
      }
      const m2 = await measure()
      ok(!!m2.scroll && m2.scroll[2] > 0 && m2.scroll[2] >= m2.scroll[0] - m2.scroll[1] - 1 && m2.last.bottom <= m2.row.top + 0.5 && m2.last.top >= m2.sc.top - 0.5, `${at}: the wheel scrolls the report to its last line, still above the tick (scrolled ${m2.scroll?.[2]} px)`)
      ok(m2.row.top === m.row.top && m2.apply.top === m.apply.top && m2.overTick === 'itself', `${at}: the tick and the buttons did not move`)
      // trusted input: the tick, then Apply
      await g.mouse.click(m2.apply.cx, m2.apply.cy); await g.waitForTimeout(150)
      ok((await measure()).slides === total, `${at}: a click on the disabled Apply applies nothing`)
      await g.mouse.click(m2.tick.cx, m2.tick.cy); await g.waitForTimeout(100)
      const m3 = await measure()
      ok(!m3.disabled && m3.overApply === 'itself', `${at}: a click where the tick is measured ticks it and enables Apply`)
      await g.mouse.click(m3.apply.cx, m3.apply.cy); await g.waitForTimeout(300)
      const end = await g.evaluate(() => ({ open: !!document.querySelector('[role=dialog]'), slides: window.bento.doc.slides.length }))
      ok(!end.open && end.slides === total - 10, `${at}: a click where Apply is measured applies it (${end.slides} slides)`)
      await gc.close()
    })
  }
  console.log('\n14. In the person’s own words\n')
  {
    // a reply that does everything the summary has a line for
    const everything = (d0) => {
      const d = JSON.parse(JSON.stringify(d0))
      const text = (sl) => sl.elements.find((e) => e.type === 'text')
      const extra = JSON.parse(JSON.stringify(d.slides[0]))
      extra.id = 'rig-new-slide'; extra.name = 'Brand new'; extra.elements = extra.elements.map((e, i) => ({ ...e, id: 'rn' + i }))
      d.slides = [d.slides[3], ...d.slides.slice(0, 3), ...d.slides.slice(4, -2), extra] // slide 4 first, the last two gone, one new
      d.slides[1].name = 'Opening'
      text(d.slides[2]).html = 'Edited by the reply'
      text(d.slides[2]).fontSze = 12 // a misspelt field: dropped
      // a theme setting no slide is bound to (a palette colour would change every slide that follows it: section 16)
      d.title = 'Everything'; d.size = { width: 1024, height: 768 }; d.theme.codePalette = { ...d.theme.codePalette, k: '#123456' }; d.meta = { author: 'Someone' }
      const keys = Object.keys(d.assets)
      delete d.assets[keys[0]]; d.assets[keys[1]] = d.assets[keys[1]].replace('<svg', '<svg data-rig="1"'); d.assets['rig-extra'] = '<svg xmlns="http://www.w3.org/2000/svg"/>'
      d.fonts = [{ ...d.fonts[0], weight: '700' }, { family: 'Rig Face', asset: 'builtin:instrument-sans' }] // one changed, one removed, one added
      return d
    }
    const KEYS = ['Repaired: took the JSON out of a Markdown code fence', 'Slides: {before} → {after}', 'Slides added ({n}): {ids}', 'Slides removed ({n}): {ids}', 'Slides changed ({n}): {ids}', 'Elements changed: {n}',
      'Slides moved ({n}): {ids}', 'Deck title changed to: {ids}', 'Slide size changed: {ids}', 'Theme settings changed ({n}): {ids}', 'Pictures and other assets — {list}',
      'Fonts — {list}', 'Other deck settings changed ({n}): {ids}', 'Fields dropped: {n}', 'Warnings: {n}']
    const shape = (tpl) => new RegExp('^' + tpl.split(/\{\w+\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\S]*') + '$')
    const fill = (tpl, v) => tpl.replace(/\{(\w+)\}/g, (_, k) => v[k])
    for (const lang of ['en', 'de', 'es', 'fr', 'it', 'ja', 'pt', 'zh-Hans', 'zh-Hant']) {
      await run(async () => {
        const cat = lang === 'en' ? {} : Object.values(await import(new URL(`../slides/src/i18n/${lang}.ts`, import.meta.url).href))[0]
        const say = (k) => { if (lang !== 'en' && !(k in cat)) throw new Error(`no "${k}" in ${lang}`); return cat[k] ?? k }
        // the catalog's separators: between names in a list, between the parts of a line
        const sep = (k) => say(k).slice(say(k).indexOf('{a}') + 3, say(k).indexOf('{b}'))
        const comma = sep('{a}, {b}'), semi = sep('{a}; {b}')
        const lc = await browser.newContext({ viewport: { width: 1440, height: 900 } })
        await lc.addInitScript((lang) => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on'); localStorage.setItem('bento-lang', lang) } catch {} }, lang)
        await lc.route(/^https?:/, (r) => r.abort())
        if (lc.routeWebSocket) await lc.routeWebSocket(/.*/, (ws) => ws.close())
        const q = await lc.newPage()
        await q.goto('file://' + SHELL)
        await q.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
        await q.waitForTimeout(400)
        const d0 = await q.evaluate(() => JSON.parse(JSON.stringify(window.bento.doc)))
        const reply = everything(d0)
        await q.click('.ed-logo'); await q.waitForTimeout(100)
        await q.click('.ed-file-menu [data-cmd="replace-json"]')
        await q.waitForSelector('[role=dialog] textarea')
        await q.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, fenced(reply))
        await q.waitForFunction((label) => { const b = document.querySelector('[role=dialog] .ed-btn-primary'); return b?.textContent === label && !b.hasAttribute('aria-disabled') }, say('Apply changes'), { timeout: 20000 })
        const s = await q.evaluate(() => {
          const d = document.querySelector('[role=dialog]')
          return { lines: [...d.querySelectorAll('[role=status] > div')].map((x) => x.textContent), isolated: [...d.querySelectorAll('[role=status] > div')].map((x) => [...x.querySelectorAll('bdi')].map((b) => b.textContent)), items: [...d.querySelectorAll('.ed-replace-report li')].map((x) => x.textContent), tick: d.querySelector('.ed-replace-confirm').textContent, thumbs: [...document.querySelectorAll('.ed-thumb-num')].map((x) => x.textContent) }
        })
        const missing = KEYS.filter((k) => !s.lines.some((x) => shape(say(k)).test(x)))
        const foreign = s.lines.filter((x) => !KEYS.some((k) => shape(say(k)).test(x)))
        ok(!missing.length && !foreign.length && s.lines.length === KEYS.length, `${lang}: all ${KEYS.length} lines of the summary are the catalog's${missing.length ? ' — missing: ' + missing.join(' | ') : ''}${foreign.length ? ' — not from it: ' + foreign.join(' | ') : ''}`)
        // slides by the number on their thumbnail, never by id
        const ids = [...d0.slides, ...reply.slides].map((x) => x.id)
        const all = [...s.lines, ...s.items.filter((x) => !x.startsWith('/')), s.tick].join('\n')
        ok(!ids.some((id) => all.includes(id)), `${lang}: no slide is named by its id`)
        const line = (k) => s.lines.find((x) => shape(say(k)).test(x)) ?? ''
        const total = d0.slides.length
        ok(line('Slides removed ({n}): {ids}') === fill(say('Slides removed ({n}): {ids}'), { n: 2, ids: [total - 2, total - 1].map((i) => slideName(d0, i, say)).join(comma) })
          && line('Slides moved ({n}): {ids}') === fill(say('Slides moved ({n}): {ids}'), { n: 1, ids: slideName(d0, 3, say) })
          && line('Slides added ({n}): {ids}') === fill(say('Slides added ({n}): {ids}'), { n: 1, ids: slideName(reply, reply.slides.length - 1, say) })
          && line('Slides changed ({n}): {ids}') === fill(say('Slides changed ({n}): {ids}'), { n: 2, ids: [0, 1].map((i) => slideName(d0, i, say)).join(comma) }),
        `${lang}: removed, moved and changed slides are named as the deck numbers them, the new one as the reply does ("${line('Slides removed ({n}): {ids}')}" · "${line('Slides added ({n}): {ids}')}")`)
        // Japanese and Chinese set the names of a list apart with 、, not with a comma
        const cjk = { ja: ['、', '／'], 'zh-Hans': ['、', '；'], 'zh-Hant': ['、', '；'] }[lang]
        if (cjk) {
          const two = slideName(d0, total - 2, say) + '、' + slideName(d0, total - 1, say)
          ok(comma === cjk[0] && semi === cjk[1] && line('Slides removed ({n}): {ids}').endsWith(two) && line('Fonts — {list}').includes(cjk[1]) && s.tick.includes(cjk[1]) && !s.lines.concat(s.tick).some((x) => /[,;] /.test(x.replace(/\(\d+\)/g, ''))),
            `${lang}: names in a list are set apart by ${cjk[0]} and the parts of a line by ${cjk[1]}, never by ", " or "; " ("${line('Slides removed ({n}): {ids}')}" · "${s.tick}")`)
        }
        // settings by the names the editor shows them under; assets and fonts each on one line
        const part = (k, x) => fill(say(k), { x })
        const fam0 = [...new Set(d0.fonts.map((f) => f.family))]
        const assetsLine = fill(say('Pictures and other assets — {list}'), { list: [part('added: {x}', 1), part('changed: {x}', 1), part('removed: {x}', 1), part('still in use: {x}', 1)].join(semi) })
        const fontsLine = fill(say('Fonts — {list}'), { list: [part('added: {x}', 'Rig Face'), part('changed: {x}', d0.fonts[0].family), part('removed: {x}', fam0.filter((f) => f !== d0.fonts[0].family).join(comma)), part('still in use: {x}', 1)].join(semi) })
        ok(line('Theme settings changed ({n}): {ids}') === fill(say('Theme settings changed ({n}): {ids}'), { n: 1, ids: say('Code colors') })
          && line('Other deck settings changed ({n}): {ids}') === fill(say('Other deck settings changed ({n}): {ids}'), { n: 1, ids: say('Document properties') }),
        `${lang}: a theme setting and a deck setting by the names the editor shows ("${line('Theme settings changed ({n}): {ids}')}" · "${line('Other deck settings changed ({n}): {ids}')}")`)
        // the four parts serve the assets line and the fonts line alike: in a
        // language with grammatical gender they must not be a participle that
        // agrees with one noun and not the other ("Fuentes — añadidos")
        if (['es', 'fr', 'it', 'pt'].includes(lang)) {
          const gendered = ['added: {x}', 'changed: {x}', 'removed: {x}', 'still in use: {x}'].map(say).filter((x) => /[\p{L}](ad[oa]s?|id[oa]s?|at[ie]|it[ie]|ut[ie]|ss[ie]|é(e)?s?)\s?:/u.test(x))
          ok(!gendered.length, `${lang}: the parts shared by assets and fonts take no gender (${['added: {x}', 'changed: {x}', 'removed: {x}', 'still in use: {x}'].map(say).join(' · ')})`)
        }
        // one register throughout the dialog, the catalog's own: tú in Spanish
        // and tu in Italian, Sie in German, vous in French, você in Portuguese
        const OTHER_REGISTER = { es: /\b(usted|Pegue|Pida|aplique|revise|Pulse|Haga|Elija)\b/, de: /\b(du|dich|dir|dein\w*)\b/i, fr: /\b(tu|toi|ton|ta|tes)\b/, it: /\b(Lei|Incolli|Chieda|Controlli)\b/, pt: /\b(tu|teu|tua|Cola|Pede)\b/ }
        if (OTHER_REGISTER[lang]) {
          const said = ['Paste the JSON a chatbot gave back, code fence and all. Nothing changes until you apply it.', 'The reply was cut off before the document ends. Ask for the rest.', 'The deck changed — review again',
            'Nothing to apply — paste the document JSON first', 'I understand, this removes: {list}', 'Review changes', 'Apply changes', ...KEYS].map(say)
          const off = said.filter((x) => OTHER_REGISTER[lang].test(x))
          ok(!off.length, `${lang}: every sentence of the dialog keeps the catalog’s register${off.length ? ' — not: ' + off.join(' | ') : ''}`)
        }
        const fontsAt = s.lines.indexOf(line('Fonts — {list}'))
        ok(fontsAt >= 0 && JSON.stringify(s.isolated[fontsAt]) === JSON.stringify(['Rig Face', d0.fonts[0].family, fam0.filter((f) => f !== d0.fonts[0].family).join(comma)]), `${lang}: each list of families is set apart in its own isolate (${JSON.stringify(s.isolated[fontsAt])})`)
        ok(line('Pictures and other assets — {list}') === assetsLine && line('Fonts — {list}') === fontsLine, `${lang}: assets on one line and fonts on one line, every part from the catalog ("${line('Pictures and other assets — {list}')}" · "${line('Fonts — {list}')}")`)
        if (lang === 'en') {
          ok(s.thumbs.length === total && s.thumbs[3] === '4' && line('Slides moved ({n}): {ids}').endsWith(': Slide ' + s.thumbs[3]) && line('Slides removed ({n}): {ids}').endsWith('Slide ' + s.thumbs[total - 1]), `the numbers are the ones on the thumbnails (moved: ${s.thumbs[3]}, last removed: ${s.thumbs[total - 1]} of ${total} slides)`)
          ok(line('Slides changed ({n}): {ids}').includes('Slide 1, Slide 2') && line('Slides added ({n}): {ids}').endsWith(' — Brand new'), 'a slide with a name carries it; a rename shows under the number the deck has now')
        }
        const found = s.items.filter((x) => !x.startsWith('/'))
        const kinds = [say('Warning'), say('Error')]
        ok(found.length > 0 && found.every((x) => kinds.some((k) => x.startsWith(k + ': ') || x.startsWith(k + ' · '))) && !found.some((x) => /^(warning|error):/.test(x)), `${lang}: each of ${found.length} findings says what it is in this language ("${(found[0] ?? '').slice(0, 60)}…")`)
        // the count of warnings and each warning listed under it use the one word ("Avisos: 3" over "Aviso: …")
        const stem = say('Warning').toLowerCase().slice(0, 4)
        ok(say('Warnings: {n}').toLowerCase().startsWith(stem) && line('Warnings: {n}').toLowerCase().startsWith(stem), `${lang}: the count of warnings uses the word each warning starts with ("${line('Warnings: {n}')}" · "${say('Warning')}")`)
        const placed = found.filter((x) => kinds.some((k) => x.startsWith(k + ' · ')))
        const names = reply.slides.map((_, i) => slideName(reply, i, say))
        ok(placed.length > 0 && placed.every((x) => names.some((nm) => x.includes(' · ' + nm + ': '))), `${lang}: and where it is, by the slide’s number in the reply`)
        const list = [fill(say('{n} of {total} slides'), { n: 2, total }), fill(say('pictures or other assets still in use: {n}'), { n: 1 }), fill(say('fonts still in use: {n}'), { n: 1 })].join(semi)
        ok(s.tick === fill(say('I understand, this removes: {list}'), { list }), `${lang}: the tick names all that goes ("${s.tick}")`)
        await q.click('[role=dialog] .ed-replace-confirm input')
        await q.waitForTimeout(150)
        await q.click('[role=dialog] .ed-btn-primary'); await q.waitForTimeout(300)
        const toast = await q.evaluate(() => ({ open: !!document.querySelector('[role=dialog]'), text: document.querySelector('.ed-toast')?.textContent ?? '', title: window.bento.doc.title }))
        const dropped = s.items.filter((x) => x.startsWith('/')).length
        ok(!toast.open && toast.title === 'Everything' && toast.text === fill(say('Document replaced: {dropped} fields dropped, {warnings} warnings — ⌘Z undoes'), { dropped, warnings: found.length }), `${lang}: applied; the toast is this language’s and counts what the dialog listed ("${toast.text}")`)
        ok(toast.text.includes('⌘Z') && !/consol|konsol|コンソール|控制台|主控台/i.test(toast.text), `${lang}: it points at undo, not at the console`)
        await lc.close()
      })
    }
  }
  console.log('\n15. No key reaches the deck behind a kernel dialog\n')
  await run(async () => {
    const kc = await browser.newContext({ viewport: { width: 1366, height: 650 } })
    await kc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
    await kc.route(/^https?:/, (r) => r.abort())
    if (kc.routeWebSocket) await kc.routeWebSocket(/.*/, (ws) => ws.close())
    const k = await kc.newPage()
    const kerrors = []
    k.on('pageerror', (e) => kerrors.push(e.message))
    await k.goto('file://' + SHELL)
    await k.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
    await k.waitForTimeout(400)
    // what the deck behind shows: the current slide, the selection, the panels, the document
    const behind = () => k.evaluate(() => ({
      slide: Number(document.querySelector('.ed-thumb.active')?.dataset.index ?? -1),
      sel: window.bento.selection.join(),
      panels: [...document.querySelectorAll('.ed-sidebar, .ed-props')].map((e) => e.classList.contains('ed-collapsed')).join(),
      doc: JSON.stringify(window.bento.doc),
      focusIn: !!document.activeElement?.closest('[role=dialog]'),
    }))
    const d0 = await k.evaluate(() => JSON.parse(JSON.stringify(window.bento.doc)))
    // a reply with a long report (forty misspelt fields), nothing removed: no tick
    const r = JSON.parse(JSON.stringify(d0))
    const el = r.slides[1].elements.find((e) => e.type === 'text')
    for (let i = 0; i < 40; i++) el['fontSze' + i] = i
    await k.click('.ed-logo'); await k.waitForTimeout(150)
    await k.click('.ed-file-menu [data-cmd="replace-json"]')
    await k.waitForSelector('[role=dialog] textarea')
    await k.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, fenced(r))
    await k.waitForFunction(() => { const b = document.querySelector('[role=dialog] .ed-btn-primary'); return b?.textContent === 'Apply changes' && !b.hasAttribute('aria-disabled') }, null, { timeout: 15000 })
    // the keyboard reaches the report: Tab from the text box
    let reached = false
    for (let i = 0; i < 6 && !reached; i++) { await k.keyboard.press('Tab'); reached = await k.evaluate(() => document.activeElement?.classList.contains('ed-replace-scroll')) }
    const region = await k.evaluate(() => { const s = document.querySelector('.ed-replace-scroll'); return { role: s.getAttribute('role'), name: s.getAttribute('aria-label') ?? '' } })
    ok(reached && region.role === 'region' && region.name === 'Summary of the changes', `Tab reaches the report, a region named "${region.name}"`)
    const at = await behind()
    const pos = () => k.evaluate(() => { const s = document.querySelector('.ed-replace-scroll'); return { top: s.scrollTop, first: s.querySelector('li').getBoundingClientRect().top, max: s.scrollHeight - s.clientHeight } })
    const p0 = await pos()
    ok(at.slide === 0 && p0.top === 0 && p0.max > 200, `the deck is on slide 1, the report at its top with ${Math.round(p0.max)} px to scroll`)
    const steps = [['ArrowDown', 1], ['ArrowDown', 1], ['PageDown', 1], ['Space', 1], ['ArrowUp', -1], ['PageUp', -1]]
    for (const [key, dir] of steps) {
      const before = await pos()
      await k.keyboard.press(key === 'Space' ? ' ' : key); await k.waitForTimeout(250)
      const after = await pos()
      const now = await behind()
      const moved = dir > 0 ? after.top > before.top && after.first < before.first : after.top < before.top && after.first > before.first
      ok(moved && now.slide === at.slide && now.doc === at.doc, `${key} ${dir > 0 ? 'scrolls the report down' : 'scrolls it back up'} (${Math.round(before.top)} → ${Math.round(after.top)} px, first line ${Math.round(before.first)} → ${Math.round(after.first)}); the deck stays on slide ${now.slide + 1}`)
    }
    // the editor's own keys, pressed in the report: none of them acts behind it
    for (const key of ['[', ']', 'r', 'Control+a', 'Delete', 'Control+d', 'End', 'Home']) await k.keyboard.press(key)
    await k.waitForTimeout(200)
    let now = await behind()
    ok(now.slide === at.slide && now.sel === at.sel && now.panels === at.panels && now.doc === at.doc && now.focusIn, `[, ], R, ⌘A, Delete, ⌘D: the slide, the selection, the panels and the document behind are untouched; focus stays in the dialog`)
    await k.keyboard.press('Escape'); await k.waitForTimeout(150)
    ok(!(await k.$('[role=dialog]')) && (await behind()).doc === at.doc, 'Escape still closes it, applying nothing')
    // another kernel dialog, over a selection: Export slides as images (FU-49)
    await k.mouse.click(5, 300) // the page, not a field
    await k.keyboard.press('Control+a'); await k.waitForTimeout(200)
    const chosen = await behind()
    ok(chosen.sel.split(',').filter(Boolean).length > 1, `⌘A on the slide selects its elements (${chosen.sel.split(',').length})`)
    await k.click('.ed-logo'); await k.waitForTimeout(150)
    await k.click('.ed-file-menu [data-cmd="export-images"]')
    await k.waitForSelector('[role=dialog] select')
    const cancel = k.locator('[role=dialog] .bkd-actions .ed-btn').first()
    await cancel.focus()
    const open = await behind()
    ok(open.sel === chosen.sel && open.focusIn && await k.evaluate(() => document.activeElement?.textContent) === 'Cancel', 'Export slides as images is open over the selection, focus on its Cancel button')
    for (const key of ['ArrowRight', 'ArrowDown', 'Shift+ArrowLeft', 'PageDown', 'Delete', 'Backspace', 'Control+d', '[', 'Control+z']) await k.keyboard.press(key)
    await k.waitForTimeout(200)
    now = await behind()
    ok(now.slide === open.slide && now.sel === open.sel && now.panels === open.panels && now.doc === open.doc, 'arrows, PageDown, Delete, Backspace, ⌘D, [ and ⌘Z in it: nothing is nudged, deleted, duplicated, undone or walked behind it')
    await k.keyboard.press('Escape'); await k.waitForTimeout(150)
    // with no dialog the same keys are the editor's again: the rows above are not passing because the keys are dead
    await k.keyboard.press('ArrowRight'); await k.waitForTimeout(150)
    const free = await behind()
    ok(!(await k.$('[role=dialog]')) && free.doc !== open.doc, 'with the dialog closed, an arrow nudges the selection again')
    ok(kerrors.length === 0, `no page errors${kerrors.length ? ': ' + kerrors.join(' | ') : ''}`)
    await kc.close()
  })
  console.log('\n16. The summary is what applying does, after the derive pass\n')
  await run(async () => {
    const vc = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await vc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
    await vc.route(/^https?:/, (r) => r.abort())
    if (vc.routeWebSocket) await vc.routeWebSocket(/.*/, (ws) => ws.close())
    const v = await vc.newPage()
    const verrors = []
    v.on('pageerror', (e) => verrors.push(e.message))
    await v.goto('file://' + SHELL)
    await v.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
    await v.waitForTimeout(400)
    const json = () => v.evaluate(() => JSON.stringify(window.bento.doc))
    const start = await json()
    const d0 = JSON.parse(start)
    const main = (d) => d.slides.flatMap((s) => s.elements).find((e) => e.id === 'sd-tile-b' && e.component?.main)
    const at = d0.slides.findIndex((s) => s.elements.some((e) => e === main(d0)))
    const copies = d0.slides.filter((s) => s.elements.some((e) => e.component?.id === main(d0).component.id && !e.component.main)).length
    const keepsFill = d0.slides.filter((s) => s.elements.some((e) => e.component?.id === main(d0).component.id && !e.component.main && e.type === 'shape' && !(e.component.over ?? []).includes('fill'))).length
    ok(at >= 0 && copies === 7 && keepsFill === 3, `the starter has a button component: its main on slide ${at + 1}, copies on ${copies} other slides, ${keepsFill} of them following its fill`)
    const bound = d0.slides[0].elements.find((e) => e.themeRefs?.color && !e.component)
    ok(!!bound && !!d0.slides[0].themeRefs?.background, `slide 1 has a text bound to a palette colour (${bound?.id}: ${bound?.themeRefs?.color}) and a background bound to one (${d0.slides[0].themeRefs?.background})`)
    // name, the reply, how many slides it must change
    const rows = [
      ['the component main’s opacity', (d) => { main(d).opacity = 0.5 }, 8],
      ['the main’s fill, its theme binding dropped', (d) => { const m = main(d); m.fill = '#123456'; delete m.themeRefs.fill }, 4],
      ['a literal colour on a theme-bound text', (d) => { d.slides[0].elements.find((e) => e.id === bound.id).color = '#00ff00' }, 0],
      ['a literal on a palette-bound slide background', (d) => { d.slides[0].background = '#ff00ff' }, 0],
    ]
    for (const [name, change, want] of rows) {
      const d = JSON.parse(start); change(d)
      await v.click('.ed-logo'); await v.waitForTimeout(100)
      await v.click('.ed-file-menu [data-cmd="replace-json"]')
      await v.waitForSelector('[role=dialog] textarea', { timeout: 3000 })
      await v.evaluate((t) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = t; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, fenced(d))
      await v.waitForFunction(() => { const b = document.querySelector('[role=dialog] .ed-btn-primary'); return b?.textContent === 'Apply changes' && !b.hasAttribute('aria-disabled') }, null, { timeout: 15000 })
      const lines = await v.evaluate(() => [...document.querySelectorAll('[role=dialog] [role=status] > div')].map((x) => x.textContent))
      const said = lines.find((x) => /^Slides changed \(/.test(x)) ?? ''
      const els = Number((lines.find((x) => /^Elements changed: /.test(x)) ?? '0').replace(/\D+/g, ''))
      const nothing = lines.some((x) => /^Nothing in the deck would change$/.test(x))
      await v.waitForTimeout(150)
      await v.click('[role=dialog] .ed-btn-primary'); await v.waitForTimeout(300)
      const after = JSON.parse(await json())
      const real = truth(d0, after)
      const named = changedLine(real.slides)
      ok(!(await v.$('[role=dialog]')) && real.slides.length === want && real.rest, `${name}: applied, it changes ${real.slides.length} slide(s) and nothing else (${real.slides.join(', ') || 'none'})`)
      if (want) ok(said === named && els === real.elements && !nothing, `${name}: the summary names exactly those slides and counts those ${real.elements} elements ("${said}" · ${els})`)
      else ok(!said && !els && nothing, `${name}: the binding puts it back, and the summary says nothing would change (${lines.filter((x) => !/^(Repaired|Fields dropped|Warnings)/.test(x)).join(' | ')})`)
      await v.keyboard.press(UNDO); await v.waitForTimeout(200)
      ok(eq(JSON.parse(await json()), d0), `${name}: one undo step restores the deck`)
    }
    ok(verrors.length === 0, `no page errors${verrors.length ? ': ' + verrors.join(' | ') : ''}`)
    await vc.close()
  })
  console.log('\n17. Nothing pasted or dropped reaches the deck behind a kernel dialog\n')
  await run(async () => {
    const xc = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await xc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
    await xc.route(/^https?:/, (r) => r.abort())
    if (xc.routeWebSocket) await xc.routeWebSocket(/.*/, (ws) => ws.close())
    const x = await xc.newPage()
    const xerrors = []
    x.on('pageerror', (e) => xerrors.push(e.message))
    x.on('dialog', (d) => d.accept())
    await x.goto('file://' + SHELL)
    await x.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
    await x.waitForTimeout(400)
    // a picture big enough for Compress pictures to offer its dialog (added
    // just before that dialog: Replace from JSON reviews a small deck)
    const bigPicture = () => x.evaluate(() => {
      // noise: a lossless PNG of it is large, so it reads as a photo to re-encode
      const c = document.createElement('canvas'); c.width = 800; c.height = 600
      const g = c.getContext('2d'); const img = g.createImageData(800, 600)
      for (let i = 0; i < img.data.length; i += 4) { img.data[i] = Math.random() * 256; img.data[i + 1] = Math.random() * 256; img.data[i + 2] = Math.random() * 256; img.data[i + 3] = 255 }
      g.putImageData(img, 0, 0)
      const d = JSON.parse(JSON.stringify(window.bento.doc))
      d.assets = { ...d.assets, 'rig-big': c.toDataURL('image/png') }
      d.slides[0].elements.push({ id: 'rig-big-pic', type: 'image', src: 'asset:rig-big', x: 40, y: 40, w: 300, h: 200, rotation: 0, opacity: 1 })
      window.bento.loadDoc(JSON.stringify(d))
    })
    // real text on the real clipboard: what Ctrl+V pastes
    await x.evaluate(() => { const t = document.createElement('textarea'); t.id = 'rig-clip'; t.value = 'Pasted behind a dialog'; document.body.append(t); t.select() })
    await x.keyboard.press('Control+c')
    await x.evaluate(() => document.getElementById('rig-clip').remove())
    const deck = () => x.evaluate(() => JSON.stringify(window.bento.doc))
    const status = () => x.evaluate(() => document.querySelector('[role=dialog] [role=status]')?.textContent ?? '')
    const paste = async () => { await x.keyboard.press('Control+v'); await x.waitForTimeout(250) }
    const focusName = () => x.evaluate(() => { const a = document.activeElement; return a === document.body ? 'the page' : a?.closest('[role=dialog]') ? (a.textContent || a.className).slice(0, 30) : a?.tagName })
    // a .bento.html file let go over the dimmed page
    const dropDeck = () => x.evaluate((json) => {
      const html = '<!doctype html><script type="application/bento+json" id="bento-doc">' + json + '</' + 'script>'
      const dt = new DataTransfer(); dt.items.add(new File([html], 'other.bento.html', { type: 'text/html' }))
      const at = document.querySelector('.bkd-overlay')
      at.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
      const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })
      at.dispatchEvent(ev)
      return ev.defaultPrevented
    }, JSON.stringify({ ...JSON.parse(start0), title: 'Dropped deck', slides: JSON.parse(start0).slides.slice(0, 2) }))
    const start0 = await deck()
    const dialogs = [
      ['Replace from JSON', 'replace-json', '.ed-hint'],
      ['Export slides as images', 'export-images', '.ed-hint'],
      ['Compress pictures in this deck', 'compress-images', '.ed-hint'],
    ]
    for (const [name, cmd, text] of dialogs) {
      if (cmd === 'compress-images') { await bigPicture(); await x.waitForTimeout(400) }
      await x.click('.ed-logo'); await x.waitForTimeout(100)
      await x.click(`.ed-file-menu [data-cmd="${cmd}"]`)
      await x.waitForFunction((n) => document.querySelector('.bkd-title')?.textContent === n, name, { timeout: 20000 })
      if (cmd === 'replace-json') {
        await x.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, '```json\n' + start0 + '\n```')
        await x.waitForFunction(() => document.querySelector('[role=dialog] .ed-btn-primary')?.textContent === 'Apply changes', null, { timeout: 15000 })
      }
      const before = await deck()
      // 1. focus on a button of the dialog
      await x.locator('[role=dialog] .bkd-actions .ed-btn', { hasText: 'Cancel' }).focus()
      const f1 = await focusName()
      await paste()
      ok(await deck() === before, `${name}: Ctrl+V with focus on its ${f1} button pastes nothing into the deck`)
      // 2. a click on the dialog's own text (focus goes to the card)
      await x.click(`[role=dialog] ${text}`)
      const f2 = await focusName()
      await paste()
      ok(await deck() === before, `${name}: Ctrl+V after a click on its text (focus: ${f2}) pastes nothing into the deck`)
      // 3. focus on the page (let go: a click on the dimmed page keeps it in
      // the card, section 19)
      await x.evaluate(() => document.activeElement?.blur())
      const f3 = await focusName()
      const still = await x.evaluate(() => !!document.querySelector('.bkd-overlay'))
      await paste()
      ok(still && f3 === 'the page' && await deck() === before, `${name}: Ctrl+V with focus on the page pastes nothing into the deck (dialog open: ${still})`)
      if (cmd === 'replace-json') {
        // …and after a click on the dimmed page beside the card (this dialog stays open)
        await x.mouse.click(5, 450)
        const f4 = await focusName()
        await paste()
        ok(await x.evaluate(() => !!document.querySelector('.bkd-overlay')) && await deck() === before, `${name}: Ctrl+V after a click on the dimmed page (focus: ${f4}) pastes nothing into the deck`)
      }
      if (cmd === 'replace-json') {
        ok(!/The deck changed/.test(await status()) && await x.$eval('[role=dialog] .ed-btn-primary', (b) => b.textContent) === 'Apply changes', `${name}: and its summary still stands ("${(await status()).slice(0, 40)}…")`)
        // a file dropped on the dimmed page is not opened either
        const kept = await dropDeck()
        await x.waitForTimeout(600)
        const now = JSON.parse(await deck())
        ok(kept && now.title === JSON.parse(before).title && now.slides.length === JSON.parse(before).slides.length && x.url().endsWith('.bento.html'), `${name}: a .bento.html dropped on the dimmed page is not opened, and the page stays (${now.slides.length} slides)`)
        // a text field in the dialog still takes a paste: the text box
        await x.evaluate(() => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.select() })
        await paste()
        ok(await x.$eval('[role=dialog] textarea', (t) => t.value) === 'Pasted behind a dialog' && await deck() === before, `${name}: Ctrl+V in its text box pastes there, and only there`)
      }
      await x.keyboard.press('Escape'); await x.waitForTimeout(150)
    }
    // with no dialog open, the same Ctrl+V pastes a text box: the rows above are not passing because paste is dead
    await x.mouse.click(5, 450)
    await paste()
    const after = JSON.parse(await deck())
    ok(!(await x.$('[role=dialog]')) && after.slides.some((s) => s.elements.some((e) => /Pasted behind a dialog/.test(e.html ?? ''))), 'with no dialog open, the same Ctrl+V adds a text box to the slide')
    ok(xerrors.length === 0, `no page errors${xerrors.length ? ': ' + xerrors.join(' | ') : ''}`)
    await xc.close()
  })
  console.log('\n18. A long title is shown cut with an ellipsis, and wraps\n')
  await run(async () => {
    const tc = await browser.newContext({ viewport: { width: 1366, height: 650 } })
    await tc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
    await tc.route(/^https?:/, (r) => r.abort())
    if (tc.routeWebSocket) await tc.routeWebSocket(/.*/, (ws) => ws.close())
    const z = await tc.newPage()
    const zerrors = []
    z.on('pageerror', (e) => zerrors.push(e.message))
    await z.goto('file://' + SHELL)
    await z.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
    await z.waitForTimeout(400)
    const d0 = await z.evaluate(() => JSON.parse(JSON.stringify(window.bento.doc)))
    const titled = async (title) => {
      await z.click('.ed-logo'); await z.waitForTimeout(100)
      await z.click('.ed-file-menu [data-cmd="replace-json"]')
      await z.waitForSelector('[role=dialog] textarea')
      await z.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, fenced({ ...d0, title }))
      await z.waitForFunction(() => document.querySelector('[role=dialog] .ed-btn-primary')?.textContent === 'Apply changes', null, { timeout: 15000 })
      const r = await z.evaluate(() => {
        const line = [...document.querySelectorAll('[role=dialog] [role=status] > div')].find((x) => x.textContent.startsWith('Deck title changed to: '))
        const sc = document.querySelector('.ed-replace-scroll')
        const b = line?.getBoundingClientRect(), s = sc.getBoundingClientRect()
        return { text: line?.textContent ?? '', shown: line?.querySelector('bdi')?.textContent ?? '', inside: !!b && b.left >= s.left - 0.5 && b.right <= s.right + 0.5, sideways: sc.scrollWidth - sc.clientWidth, lines: b ? Math.round(b.height / parseFloat(getComputedStyle(line).lineHeight)) : 0 }
      })
      await z.keyboard.press('Escape'); await z.waitForTimeout(120)
      return r
    }
    const long = 'The plan for the quarter that the whole team agreed on in October, with the dates and the owners'
    let r = await titled(long)
    ok(long.length === 96 && r.shown === long.slice(0, 79) + '…', `a 96-character title shows its first 79 characters and an ellipsis ("…${r.shown.slice(-16)}")`)
    r = await titled('a'.repeat(78) + '👨‍👩‍👧‍👦' + ' and more after it')
    ok(r.shown === 'a'.repeat(78) + '👨‍👩‍👧‍👦…', `an emoji at the cut is kept whole, then the ellipsis (${JSON.stringify(r.shown.slice(-6))})`)
    r = await titled('x'.repeat(80))
    ok(r.shown === 'x'.repeat(80) && r.inside && r.sideways <= 0 && r.lines >= 2, `an 80-character title with no spaces is shown whole and wraps inside the dialog (${r.lines} lines, ${r.sideways} px sideways)`)
    r = await titled('A short new title')
    ok(r.shown === 'A short new title', 'a short title is shown as it is')
    ok(zerrors.length === 0, `no page errors${zerrors.length ? ': ' + zerrors.join(' | ') : ''}`)
    await tc.close()
  })
  console.log('\n19. After a click on the dimmed page the keyboard stays in the dialog\n')
  await run(async () => {
    const fc = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await fc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
    await fc.route(/^https?:/, (r) => r.abort())
    if (fc.routeWebSocket) await fc.routeWebSocket(/.*/, (ws) => ws.close())
    const y = await fc.newPage()
    const yerrors = []
    y.on('pageerror', (e) => yerrors.push(e.message))
    await y.goto('file://' + SHELL)
    await y.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
    await y.waitForTimeout(400)
    const deck = () => y.evaluate(() => JSON.stringify(window.bento.doc))
    const inCard = () => y.evaluate(() => { const a = document.activeElement; return { inside: !!a?.closest('.bkd-card'), what: a === document.body ? 'the page' : (a?.getAttribute('aria-label') || a?.textContent || a?.className || a?.tagName || '').slice(0, 24) } })
    // a text box selected behind: the Format panel shows its fields (Opacity, Add shadow…)
    const box = await y.evaluate(() => { const e = window.bento.doc.slides[0].elements.find((x) => x.type === 'text' && !x.component); const n = document.querySelector(`.ed-stage-scale [data-el-id="${e.id}"]`).getBoundingClientRect(); return { id: e.id, x: n.left + n.width / 2, y: n.top + n.height / 2 } })
    await y.mouse.click(box.x, box.y); await y.waitForTimeout(200)
    ok(await y.evaluate((id) => window.bento.selection.includes(id) && document.querySelectorAll('.ed-props input').length > 3, box.id), 'a text box is selected, its Format panel fields are behind')
    const walk = async (key, n) => {
      const out = []
      for (let i = 0; i < n; i++) { await y.keyboard.press(key); out.push(await inCard()) }
      return out
    }
    const dialogs = [['Replace from JSON', 'replace-json'], ['Export slides as images', 'export-images'], ['Compress pictures in this deck', 'compress-images']]
    for (const [name, cmd] of dialogs) {
      if (cmd === 'compress-images') {
        await y.evaluate(() => {
          const c = document.createElement('canvas'); c.width = 800; c.height = 600
          const g = c.getContext('2d'); const img = g.createImageData(800, 600)
          for (let i = 0; i < img.data.length; i += 4) { img.data[i] = Math.random() * 256; img.data[i + 1] = Math.random() * 256; img.data[i + 2] = Math.random() * 256; img.data[i + 3] = 255 }
          g.putImageData(img, 0, 0)
          const d = JSON.parse(JSON.stringify(window.bento.doc))
          d.assets = { ...d.assets, 'rig-big': c.toDataURL('image/png') }
          d.slides[0].elements.push({ id: 'rig-big-pic', type: 'image', src: 'asset:rig-big', x: 40, y: 40, w: 300, h: 200, rotation: 0, opacity: 1 })
          window.bento.loadDoc(JSON.stringify(d))
        })
        await y.waitForTimeout(400)
      }
      await y.click('.ed-logo'); await y.waitForTimeout(100)
      await y.click(`.ed-file-menu [data-cmd="${cmd}"]`)
      await y.waitForFunction((n) => document.querySelector('.bkd-title')?.textContent === n, name, { timeout: 20000 })
      if (cmd === 'replace-json') {
        const d = JSON.parse(await deck()); d.title = 'Reviewed reply'
        await y.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, fenced(d))
        await y.waitForFunction(() => document.querySelector('[role=dialog] .ed-btn-primary')?.textContent === 'Apply changes', null, { timeout: 15000 })
        const before = await deck()
        await y.mouse.click(5, 450); await y.waitForTimeout(100)
        const after = await inCard()
        ok(await y.evaluate(() => !!document.querySelector('.bkd-overlay')) && after.inside, `${name}: a click on the dimmed page leaves it open and focus in the card (${after.what})`)
        const fwd = await walk('Tab', 14)
        ok(fwd.every((f) => f.inside), `${name}: Tab ×14 never leaves the card (${[...new Set(fwd.map((f) => f.what))].join(' → ')})`)
        await y.mouse.click(5, 450); await y.waitForTimeout(100)
        const back = await walk('Shift+Tab', 14)
        ok(back.every((f) => f.inside), `${name}: after another click there, Shift+Tab ×14 never leaves the card (${back.filter((f) => !f.inside).map((f) => f.what).join(', ') || 'all inside'})`)
        // the review's steps: Shift+Tab ×11 from the page reached Opacity %,
        // then 321 and Enter set it. Now the eleventh stop is in the card;
        // keys typed on its report (where they activate nothing in the
        // dialog) reach nothing behind it
        await y.mouse.click(5, 450); await y.waitForTimeout(100)
        const eleven = await walk('Shift+Tab', 11)
        for (let i = 0; i < 6 && !(await y.evaluate(() => document.activeElement?.classList.contains('ed-replace-scroll'))); i++) await y.keyboard.press('Tab')
        await y.keyboard.type('321'); await y.keyboard.press('Enter'); await y.keyboard.press(' ')
        await y.waitForTimeout(250)
        const st = await y.evaluate(() => document.querySelector('[role=dialog] [role=status]')?.textContent ?? '')
        ok(eleven[10].inside && await deck() === before && !/The deck changed/.test(st), `${name}: Shift+Tab ×11 after a click on the dimmed page ends in the card (${eleven[10].what}); 321, Enter and Space there change nothing behind it; the summary still stands`)
        // focus let go some other way still comes back to the dialog on the next Tab
        await y.evaluate(() => document.activeElement?.blur())
        await y.keyboard.press('Tab')
        ok((await inCard()).inside, `${name}: from the page, the next Tab lands in the card`)
        await y.keyboard.press('Shift+Tab'); await y.keyboard.press('Shift+Tab')
        ok((await inCard()).inside, `${name}: and Shift+Tab stays in it`)
        await y.keyboard.press('Escape'); await y.waitForTimeout(150)
        ok(!(await y.$('.bkd-overlay')) && /ed-logo/.test(await y.evaluate(() => document.activeElement?.className ?? '')), `${name}: Escape still closes it and focus returns to the File button`)
      } else {
        const before = await deck()
        const fwd = await walk('Tab', 10), back = await walk('Shift+Tab', 10)
        ok(fwd.every((f) => f.inside) && back.every((f) => f.inside) && await deck() === before, `${name}: Tab ×10 and Shift+Tab ×10 stay in the card (${[...new Set(fwd.map((f) => f.what))].join(' → ')})`)
        await y.evaluate(() => document.activeElement?.blur())
        await y.keyboard.press('Shift+Tab')
        ok((await inCard()).inside, `${name}: from the page, Shift+Tab lands in the card`)
        await y.mouse.click(5, 450); await y.waitForTimeout(150)
        ok(!(await y.$('.bkd-overlay')) && await deck() === before, `${name}: a click on the dimmed page still closes it, changing nothing`)
      }
    }
    ok(yerrors.length === 0, `no page errors${yerrors.length ? ': ' + yerrors.join(' | ') : ''}`)
    await fc.close()
  })
  console.log('\n20. Only the primary button answers on the dimmed page\n')
  await run(async () => {
    const mc = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await mc.addInitScript(() => {
      try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {}
      // what reached the page: every paste event, and every contextmenu with
      // whether something held the browser's menu back (read after dispatch)
      window.__heard = { paste: [], menu: [] }
      window.addEventListener('paste', (e) => window.__heard.paste.push((e.target.className || e.target.tagName) + ': ' + e.clipboardData?.getData('text/plain')), true)
      window.addEventListener('contextmenu', (e) => { const r = { held: false }; window.__heard.menu.push(r); setTimeout(() => { r.held = e.defaultPrevented }) }, true)
    })
    await mc.route(/^https?:/, (r) => r.abort())
    if (mc.routeWebSocket) await mc.routeWebSocket(/.*/, (ws) => ws.close())
    const w = await mc.newPage()
    const werrors = []
    w.on('pageerror', (e) => werrors.push(e.message))
    await w.goto('file://' + SHELL)
    await w.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
    await w.waitForTimeout(400)
    // a big picture, so Compress pictures has something to offer (added
    // before its rows: a reply carrying it would make Replace's review slow)
    const bigPicture = () => w.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 800; c.height = 600
      const g = c.getContext('2d'); const img = g.createImageData(800, 600)
      for (let i = 0; i < img.data.length; i += 4) { img.data[i] = Math.random() * 256; img.data[i + 1] = Math.random() * 256; img.data[i + 2] = Math.random() * 256; img.data[i + 3] = 255 }
      g.putImageData(img, 0, 0)
      const d = JSON.parse(JSON.stringify(window.bento.doc))
      d.assets = { ...d.assets, 'rig-big': c.toDataURL('image/png') }
      d.slides[0].elements.push({ id: 'rig-big-pic', type: 'image', src: 'asset:rig-big', x: 40, y: 40, w: 300, h: 200, rotation: 0, opacity: 1 })
      window.bento.loadDoc(JSON.stringify(d))
    })
    const deck = () => w.evaluate(() => JSON.stringify(window.bento.doc))
    // the X11 selection a middle-click pastes: text selected, then gone
    const selectText = async (v) => {
      await w.evaluate((v) => { const t = document.createElement('textarea'); t.id = 'rig-sel'; t.value = v; document.body.append(t); t.focus() }, v)
      await w.keyboard.press('Control+a')
      await w.evaluate(() => document.getElementById('rig-sel').remove())
    }
    const heard = () => w.evaluate(() => { const h = window.__heard; window.__heard = { paste: [], menu: [] }; return h })
    const open = async (name, cmd) => {
      await w.click('.ed-logo'); await w.waitForTimeout(100)
      await w.click(`.ed-file-menu [data-cmd="${cmd}"]`)
      await w.waitForFunction((n) => document.querySelector('.bkd-title')?.textContent === n, name, { timeout: 20000 })
      if (cmd === 'replace-json') {
        const d = JSON.parse(await deck()); d.title = 'Reviewed reply'
        await w.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, fenced(d))
        await w.waitForFunction(() => document.querySelector('[role=dialog] .ed-btn-primary')?.textContent === 'Apply changes', null, { timeout: 15000 })
      }
    }
    const tidy = async (before) => {
      if (await w.$('.ed-ctxmenu')) { await w.keyboard.press('Escape'); await w.waitForTimeout(100) }
      if (await w.$('.bkd-overlay')) { await w.keyboard.press('Escape'); await w.waitForTimeout(150) }
      if (await deck() !== before) { await w.evaluate((d) => window.bento.loadDoc(d), before); await w.waitForTimeout(300) }
    }
    const dialogs = [['Replace from JSON', 'replace-json'], ['Export slides as images', 'export-images'], ['Compress pictures in this deck', 'compress-images']]
    const spots = [[5, 450, 'left of the card'], [1435, 450, 'right of the card'], [700, 880, 'below the card']]
    for (const [name, cmd] of dialogs) {
      if (cmd === 'compress-images') { await bigPicture(); await w.waitForTimeout(400) }
      for (const button of ['right', 'middle']) {
        for (const [x, y, where] of spots) {
          const before = await deck()
          await selectText('Middle-clicked onto the page')
          await open(name, cmd)
          const reply = await w.evaluate(() => document.querySelector('[role=dialog] textarea')?.value ?? null)
          await heard()
          await w.mouse.click(x, y, { button }); await w.waitForTimeout(300)
          const h = await heard()
          const r = await w.evaluate(() => ({
            open: !!document.querySelector('.bkd-overlay'),
            menu: !!document.querySelector('.ed-ctxmenu'),
            focus: !!document.activeElement?.closest('.bkd-card'),
            reply: document.querySelector('[role=dialog] textarea')?.value ?? null,
            status: document.querySelector('[role=dialog] [role=status]')?.textContent ?? '',
            primary: document.querySelector('[role=dialog] .ed-btn-primary')?.textContent ?? '',
          }))
          const unchanged = await deck() === before
          const browserMenu = button === 'right' ? h.menu.length > 0 && h.menu.every((m) => m.held) : h.menu.length === 0
          const summary = cmd !== 'replace-json' || (r.reply === reply && r.primary === 'Apply changes' && !/The deck changed/.test(r.status))
          ok(r.open && r.focus && unchanged && !r.menu && browserMenu && h.paste.length === 0 && summary,
            `${name}: a ${button}-click on the dimmed page ${where} leaves it open with focus in the card (open: ${r.open}), the deck unchanged (${unchanged}), no editor menu (${!r.menu}), ${button === 'right' ? `the browser's menu held back (${browserMenu})` : 'no context menu'}, no paste anywhere (${h.paste.join(' | ') || 'none'})${cmd === 'replace-json' ? `, its reply and summary as they were (${summary})` : ''}`)
          await tidy(before)
        }
      }
    }
    // the side buttons (back, forward) and a Mac's Control-click (a right-click
    // that arrives as button 0) do not close Export either; a plain click does
    {
      const before = await deck()
      await open('Export slides as images', 'export-images')
      const side = await w.evaluate(() => {
        const at = document.querySelector('.bkd-overlay')
        const held = []
        for (const button of [3, 4]) for (const type of ['mousedown', 'mouseup', 'auxclick']) {
          const ev = new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, button, buttons: 0, clientX: 5, clientY: 450 })
          at.dispatchEvent(ev); held.push(ev.defaultPrevented)
        }
        return { open: !!document.querySelector('.bkd-overlay'), held: held.every(Boolean) }
      })
      ok(side.open && side.held, `Export slides as images: the back and forward buttons on the dimmed page leave it open and do nothing (open: ${side.open}, held back: ${side.held})`)
      await w.keyboard.down('Control'); await w.mouse.click(5, 450); await w.keyboard.up('Control'); await w.waitForTimeout(200)
      ok(!!(await w.$('.bkd-overlay')) && !(await w.$('.ed-ctxmenu')) && await deck() === before, 'Export slides as images: a Control-click on the dimmed page leaves it open, no editor menu')
      await w.mouse.click(5, 450); await w.waitForTimeout(200)
      ok(!(await w.$('.bkd-overlay')) && await deck() === before, 'Export slides as images: a plain click on the dimmed page still closes it, changing nothing')
      await tidy(before)
    }
    // with no dialog open, the editor's own right- and middle-click still work
    const scroll = await w.evaluate(() => { const r = document.querySelector('.ed-scroll').getBoundingClientRect(); return { x: r.left + 10, y: r.bottom - 10 } })
    await w.mouse.click(scroll.x, scroll.y, { button: 'right' }); await w.waitForTimeout(200)
    const menu = await w.evaluate(() => document.querySelector('.ed-ctxmenu')?.textContent ?? '')
    ok(/Paste/.test(menu) && /Duplicate slide/.test(menu), `with no dialog open, a right-click on the canvas opens the editor's menu ("${menu.slice(0, 40)}")`)
    await w.keyboard.press('Escape'); await w.waitForTimeout(100)
    await selectText('Middle-clicked into the notes')
    if (!(await w.isVisible('.ed-notespane-text'))) await w.evaluate(() => document.querySelector('.ed-notes-toggle').click())
    await w.waitForTimeout(300)
    const notes = await w.evaluate(() => { const t = document.querySelector('.ed-notespane-text'); const r = t.getBoundingClientRect(); return { x: r.left + 20, y: r.top + 10 } })
    const els = await w.evaluate(() => window.bento.doc.slides[0].elements.length)
    await w.click('.ed-notespane-text'); await w.waitForTimeout(100)
    await w.mouse.click(notes.x, notes.y, { button: 'middle' }); await w.waitForTimeout(300)
    ok(await w.evaluate(() => document.querySelector('.ed-notespane-text').value.includes('Middle-clicked into the notes')) && await w.evaluate(() => window.bento.doc.slides[0].elements.length) === els,
      'with no dialog open, a middle-click in Speaker notes pastes the selection there, and adds nothing to the slide')
    ok(werrors.length === 0, `no page errors${werrors.length ? ': ' + werrors.join(' | ') : ''}`)
    await mc.close()
  })
  console.log('\n21. A slide repeating another slide\'s id arrives as a new slide\n')
  await run(async () => {
    const dc = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await dc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
    await dc.route(/^https?:/, (r) => r.abort())
    if (dc.routeWebSocket) await dc.routeWebSocket(/.*/, (ws) => ws.close())
    const u = await dc.newPage()
    const uerrors = []
    u.on('pageerror', (e) => uerrors.push(e.message))
    await u.goto('file://' + SHELL)
    await u.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
    await u.waitForTimeout(400)
    const deck = () => u.evaluate(() => JSON.stringify(window.bento.doc))
    const d0 = JSON.parse(await deck())
    const n = d0.slides.length
    const copy = (i) => JSON.parse(JSON.stringify(d0.slides[i]))
    const review = async (d) => {
      await u.click('.ed-logo'); await u.waitForTimeout(100)
      await u.click('.ed-file-menu [data-cmd="replace-json"]')
      await u.waitForSelector('[role=dialog] textarea')
      await u.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, fenced(d))
      await u.waitForFunction(() => { const b = document.querySelector('[role=dialog] .ed-btn-primary'); return b?.textContent === 'Apply changes' && !b.hasAttribute('aria-disabled') }, null, { timeout: 15000 })
      return u.evaluate(() => [...document.querySelectorAll('[role=dialog] [role=status] > div')].map((x) => x.textContent))
    }
    const apply = async () => {
      if (await u.evaluate(() => !document.querySelector('.ed-replace-confirm')?.hidden)) await u.click('[role=dialog] .ed-replace-confirm input')
      await u.click('[role=dialog] .ed-btn-primary'); await u.waitForTimeout(300)
      return JSON.parse(await deck())
    }
    const undo = async (before) => {
      await u.mouse.click(5, 880); await u.keyboard.press(UNDO); await u.waitForTimeout(300)
      return await deck() === before
    }
    const unique = (d) => new Set(d.slides.map((x) => x.id)).size === d.slides.length
    const only = (lines, re) => lines.filter((x) => re.test(x))
    // 1. slide 3 again, same id, right after it
    {
      const before = await deck()
      const reply = JSON.parse(before); reply.slides.splice(3, 0, copy(2))
      const lines = await review(reply)
      ok(lines.includes(`Slides: ${n} → ${n + 1}`) && lines.includes(`Slides added (1): ${slideName(reply, 3)}`) && slideName(reply, 3) === 'Slide 4' && !only(lines, /^Slides (changed|moved|removed)/).length && !lines.includes('Nothing in the deck would change'),
        `slide 3 copied right after itself: "Slides added (1): Slide 4", nothing changed, moved or removed, never "nothing would change" (${lines.filter((x) => /^Slides|Nothing/.test(x)).join(' · ')})`)
      const after = await apply()
      const { id: _a, ...three } = after.slides[3], { id: _b, ...orig } = d0.slides[2]
      ok(after.slides.length === n + 1 && unique(after) && eq(after.slides[2], d0.slides[2]) && after.slides[3].id !== d0.slides[2].id && eq(three, orig),
        `applied: ${after.slides.length} slides with ${new Set(after.slides.map((x) => x.id)).size} ids; slide 3 as it was, the copy holds its content under a fresh id`)
      ok(await undo(before), 'one undo restores the deck')
    }
    // 2. slide 3 copied to the end with its text changed
    {
      const before = await deck()
      const reply = JSON.parse(before); const c = copy(2)
      c.elements.find((e) => e.type === 'text' && !e.component).html = 'The copy'
      reply.slides.push(c)
      const lines = await review(reply)
      ok(lines.includes(`Slides added (1): ${slideName(reply, n)}`) && !only(lines, /^(Slides (changed|moved|removed)|Elements changed)/).length && !lines.includes('Nothing in the deck would change'),
        `slide 3 copied to the end, its text changed: "Slides added (1): ${slideName(reply, n)}", slide 3 neither changed nor moved (${lines.filter((x) => /^Slides|^Elements|Nothing/.test(x)).join(' · ')})`)
      const after = await apply()
      ok(after.slides.length === n + 1 && unique(after) && eq(after.slides.slice(0, n), d0.slides) && after.slides[n].elements.some((e) => e.html === 'The copy'),
        'applied: slide 3 and every other slide as they were, the new slide at the end with the changed text, every id once')
      ok(await undo(before), 'one undo restores the deck')
    }
    // 3. the slide that holds a component's main, copied: still one main
    {
      const before = await deck()
      const at = d0.slides.findIndex((x) => x.elements.some((e) => e.component?.main))
      const cid = d0.slides[at].elements.find((e) => e.component?.main).component.id
      const reply = JSON.parse(before); reply.slides.splice(at + 1, 0, copy(at))
      await review(reply)
      const after = await apply()
      const mains = after.slides.flatMap((x) => x.elements).filter((e) => e.component?.id === cid && e.component.main).length
      ok(after.slides.length === n + 1 && unique(after) && mains === d0.slides.flatMap((x) => x.elements).filter((e) => e.component?.id === cid && e.component.main).length,
        `the slide holding a component's main (slide ${at + 1}), copied: as many mains as before (${mains}); the copy's main became a copy`)
      ok(await undo(before), 'one undo restores the deck')
    }
    // 4. three copies of slide 3
    {
      const before = await deck()
      const reply = JSON.parse(before); reply.slides.push(copy(2), copy(2), copy(2))
      const lines = await review(reply)
      const after = await apply()
      ok(lines.includes(`Slides added (3): ${[n, n + 1, n + 2].map((i) => slideName(reply, i)).join(', ')}`) && after.slides.length === n + 3 && unique(after),
        `three copies of slide 3: three slides added, each with its own id (${lines.find((x) => x.startsWith('Slides added')) ?? 'no added line'})`)
      ok(await undo(before), 'one undo restores the deck')
    }
    // 5. a deck that already holds slide 3 twice (applied by an older shell),
    // replaced by itself without the second: that one is removed, named where it is
    {
      const twice = JSON.parse(await deck()); twice.slides.splice(3, 0, copy(2))
      await u.evaluate((d) => window.bento.loadDoc(d), JSON.stringify(twice)); await u.waitForTimeout(300)
      const lines = await review(d0)
      ok(lines.includes(`Slides removed (1): ${slideName(twice, 3)}`) && !only(lines, /^Slides (added|changed|moved)/).length && !lines.includes('Nothing in the deck would change'),
        `a deck holding slide 3 twice, against the deck without the second: "Slides removed (1): ${slideName(twice, 3)}" (${lines.filter((x) => /^Slides|Nothing/.test(x)).join(' · ')})`)
      const after = await apply()
      ok(after.slides.length === n && unique(after) && eq(after.slides, d0.slides), 'applied: the deck as the reply has it, every id once')
    }
    // 6. the same deck (slide 3 twice), replaced by itself unchanged: the
    // second arrives under a fresh id, said as that, with nothing to tick
    {
      const twice = JSON.parse(await deck()); twice.slides.splice(3, 0, copy(2))
      await u.evaluate((d) => window.bento.loadDoc(d), JSON.stringify(twice)); await u.waitForTimeout(300)
      const lines = await review(JSON.parse(await deck()))
      const tickShown = await u.evaluate(() => !document.querySelector('.ed-replace-confirm')?.hidden)
      ok(lines.includes(`Same slides under a new id (1): ${slideName(twice, 3)}`) && !only(lines, /^Slides (added|removed|changed|moved)/).length && !tickShown && !lines.includes('Nothing in the deck would change'),
        `a deck holding slide 3 twice, replaced by itself unchanged: "Same slides under a new id (1): ${slideName(twice, 3)}", nothing added or removed, no tick to remove a slide (${lines.filter((x) => /^Slides|^Same|Nothing/.test(x)).join(' · ')}${tickShown ? ' · tick shown' : ''})`)
      const after = await apply()
      const { id: _x, ...a3 } = after.slides[3], { id: _y, ...t3 } = twice.slides[3]
      ok(after.slides.length === n + 1 && unique(after) && eq(a3, t3) && eq(after.slides[2], twice.slides[2]), 'applied: the same slides, the second holder of the id under a fresh one')
      await u.evaluate((d) => window.bento.loadDoc(d), JSON.stringify(d0)); await u.waitForTimeout(300)
    }
    ok(uerrors.length === 0, `no page errors${uerrors.length ? ': ' + uerrors.join(' | ') : ''}`)
    await dc.close()
  })
  console.log('\n22. An element or a layout repeating another\'s id arrives as a new one; findings are named by their own slide\n')
  await run(async () => {
    const dc = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await dc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
    await dc.route(/^https?:/, (r) => r.abort())
    if (dc.routeWebSocket) await dc.routeWebSocket(/.*/, (ws) => ws.close())
    const u = await dc.newPage()
    const uerrors = []
    u.on('pageerror', (e) => uerrors.push(e.message))
    await u.goto('file://' + SHELL)
    await u.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
    await u.waitForTimeout(400)
    const deck = () => u.evaluate(() => JSON.stringify(window.bento.doc))
    const load = async (d) => { await u.evaluate((v) => window.bento.loadDoc(v), JSON.stringify(d)); await u.waitForTimeout(300) }
    const review = async (d) => {
      await u.click('.ed-logo'); await u.waitForTimeout(100)
      await u.click('.ed-file-menu [data-cmd="replace-json"]')
      await u.waitForSelector('[role=dialog] textarea')
      await u.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, fenced(d))
      await u.waitForFunction(() => { const b = document.querySelector('[role=dialog] .ed-btn-primary'); return b?.textContent === 'Apply changes' && !b.hasAttribute('aria-disabled') }, null, { timeout: 15000 })
      return u.evaluate(() => [...document.querySelectorAll('[role=dialog] [role=status] > div, [role=dialog] .ed-replace-report > li')].map((x) => x.textContent))
    }
    const apply = async () => {
      if (await u.evaluate(() => !document.querySelector('.ed-replace-confirm')?.hidden)) await u.click('[role=dialog] .ed-replace-confirm input')
      await u.click('[role=dialog] .ed-btn-primary'); await u.waitForTimeout(300)
      return JSON.parse(await deck())
    }
    const undo = async (before) => {
      await u.mouse.click(5, 880); await u.keyboard.press(UNDO); await u.waitForTimeout(300)
      return await deck() === before
    }
    const once = (xs) => new Set(xs.map((x) => x.id)).size === xs.length
    // no two of anything with one id: slides; elements on a slide or a
    // layout; layouts, beside the slides; comment threads on a slide
    const noRepeat = (d) => once(d.slides) && once([...d.slides, ...(d.layouts ?? [])]) &&
      [...d.slides, ...(d.layouts ?? [])].every((x) => once(x.elements) && once(x.comments ?? []))
    // the deck as the editor holds it, with a box, a connector from it and
    // a comment on it on slide 2, and a layout of its own
    const d0 = JSON.parse(await deck())
    const box = { id: 'box-a', type: 'shape', shape: 'rect', x: 120, y: 470, w: 120, h: 80, fill: '#d33', stroke: '#000', strokeWidth: 0, radius: 0 }
    d0.slides[1].elements.push(box, { id: 'link-a', type: 'shape', shape: 'line', x: 240, y: 510, w: 200, h: 1, fill: 'none', stroke: '#000', strokeWidth: 2, radius: 0, from: { el: 'box-a' } })
    d0.slides[1].comments = [{ id: 'cmt-a', elementId: 'box-a', author: 'A', text: 'This box', at: '2026-12-01T10:00:00.000Z' }]
    d0.layouts = [{ ...JSON.parse(JSON.stringify(d0.slides[1])), id: 'layout-a', name: 'Mine', comments: undefined }]
    await load(d0)
    const live = JSON.parse(await deck())
    const n = live.slides.length
    ok(live.slides[1].elements.some((e) => e.id === 'box-a') && live.layouts?.length === 1 && noRepeat(live), 'the deck holds the box, its connector and comment on slide 2, and one layout')
    // 1. the box copied on slide 2, id and all (rev3 dup3, case 3)
    {
      const before = await deck()
      const reply = JSON.parse(before); reply.slides[1].elements.push({ ...box, x: 700 })
      const lines = await review(reply)
      ok(lines.includes(`Slides changed (1): ${slideName(reply, 1)}`) && lines.includes('Elements changed: 1') && lines.includes(`Slides: ${n} → ${n}`) &&
        !lines.some((x) => /share the id/.test(x)) && !lines.includes('Nothing in the deck would change'),
        `the box repeated on slide 2: "Slides changed (1): ${slideName(reply, 1)}", "Elements changed: 1", no finding about two elements with one id (${lines.filter((x) => /^Slides changed|^Elements|share the id|Nothing/.test(x)).join(' · ')})`)
      const after = await apply()
      const els = after.slides[1].elements
      const copy = els.find((e) => e.type === 'shape' && e.x === 700)
      ok(noRepeat(after) && els.length === live.slides[1].elements.length + 1 && els.find((e) => e.id === 'box-a')?.x === 120 && copy && /^s-/.test(copy.id),
        `applied: every id once; the box keeps "box-a" where it was, the copy has a fresh one as Duplicate gives (${copy?.id})`)
      ok(els.find((e) => e.id === 'link-a')?.from?.el === 'box-a' && after.slides[1].comments?.[0]?.elementId === 'box-a',
        'the connector and the comment stay on the first box')
      // Delete takes the one selected, not every element with its id (FU-70)
      await u.click('.ed-sidebar .ed-thumb >> nth=1'); await u.waitForTimeout(200)
      await u.keyboard.press('Escape'); await u.waitForTimeout(100)
      const b = await u.locator('.ed-stage-scale [data-el-id="box-a"]').first().boundingBox()
      await u.mouse.click(b.x + 10, b.y + 10); await u.waitForTimeout(200)
      await u.keyboard.press('Delete'); await u.waitForTimeout(300)
      const gone = JSON.parse(await deck()).slides[1].elements
      ok(gone.length === els.length - 1 && !gone.some((e) => e.id === 'box-a') && gone.some((e) => e.id === copy?.id),
        `Delete on the first box removes it alone; the copy stays (${els.length} → ${gone.length} elements)`)
      await u.mouse.click(5, 880); await u.keyboard.press(UNDO); await u.waitForTimeout(300)
      ok(await undo(before), 'two undos restore the deck')
    }
    // 2. a component's main element copied on its slide: still one main
    {
      const before = await deck()
      const at = live.slides.findIndex((x) => x.elements.some((e) => e.component?.main))
      const main = live.slides[at].elements.find((e) => e.component?.main)
      const count = (d) => d.slides.flatMap((x) => x.elements).filter((e) => e.component?.id === main.component.id && e.component.key === main.component.key && e.component.main).length
      const reply = JSON.parse(before); reply.slides[at].elements.push({ ...JSON.parse(JSON.stringify(main)), x: main.x + 40 })
      await review(reply)
      const after = await apply()
      ok(noRepeat(after) && count(after) === count(live) && after.slides[at].elements.length === live.slides[at].elements.length + 1,
        `a component's main element repeated on slide ${at + 1}: as many mains as before (${count(after)}), the repeat a copy under its own id`)
      ok(await undo(before), 'one undo restores the deck')
    }
    // 3. the layout twice, a layout with a slide's id, an element twice in a layout
    {
      const before = await deck()
      const reply = JSON.parse(before)
      const ly = reply.layouts[0]
      reply.layouts.push({ ...JSON.parse(JSON.stringify(ly)), name: 'Mine again' }, { ...JSON.parse(JSON.stringify(ly)), id: reply.slides[2].id, name: 'Named like slide 3' })
      ly.elements.push({ ...JSON.parse(JSON.stringify(ly.elements[0])), x: ly.elements[0].x + 30 })
      const lines = await review(reply)
      ok(lines.includes('Other deck settings changed (1): Slide layouts') && !lines.some((x) => /^Slides (added|removed|changed|moved)/.test(x)) && !lines.includes('Nothing in the deck would change'),
        `the layout repeated: "Other deck settings changed (1): Slide layouts", no slide added, removed, changed or moved (${lines.filter((x) => /^Other|^Slides |Nothing/.test(x)).join(' · ')})`)
      const after = await apply()
      const ids = (after.layouts ?? []).map((l) => l.id)
      ok(noRepeat(after) && ids.length === 3 && ids[0] === 'layout-a' && after.layouts[0].name === 'Mine' && /^layout-/.test(ids[1]) && /^layout-/.test(ids[2]) && after.layouts[0].elements.length === ly.elements.length,
        `applied: three layouts, three ids; the first keeps "layout-a", the repeats have fresh ones as Save slide as layout gives (${ids.join(', ')}), the layout's own repeated element too`)
      ok(await undo(before), 'one undo restores the deck')
    }
    // 4. a finding on a slide copied with its id is named by the copy
    {
      const before = await deck()
      const reply = JSON.parse(before)
      const c = JSON.parse(JSON.stringify(reply.slides[2]))
      const tx = c.elements.find((e) => e.type === 'text' && !e.component)
      tx.x = 5000
      reply.slides.push(c)
      const lines = await review(reply)
      const where = lines.filter((x) => x.includes('x 5000-'))
      ok(where.length === 1 && where[0].startsWith(`Warning · ${slideName(reply, n)}: `),
        `a text box off the canvas on the copy of slide 3: the warning names the copy, "${slideName(reply, n)}", not slide 3 (${where.map((x) => x.slice(0, 40)).join(' · ')})`)
      await apply()
      ok(await undo(before), 'one undo restores the deck')
    }
    ok(uerrors.length === 0, `no page errors${uerrors.length ? ': ' + uerrors.join(' | ') : ''}`)
    await dc.close()
  })
  console.log('\n23. Elements repeated together arrive as the editor\'s own Duplicate makes them\n')
  await run(async () => {
    const dc = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await dc.addInitScript(() => { try { localStorage.setItem('bento-slideshow-started', '1'); localStorage.setItem('bento-offline', 'on') } catch {} })
    await dc.route(/^https?:/, (r) => r.abort())
    if (dc.routeWebSocket) await dc.routeWebSocket(/.*/, (ws) => ws.close())
    const u = await dc.newPage()
    const uerrors = []
    u.on('pageerror', (e) => uerrors.push(e.message))
    await u.goto('file://' + SHELL)
    await u.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar'))
    await u.waitForTimeout(400)
    const deck = () => u.evaluate(() => JSON.stringify(window.bento.doc))
    const review = async (d) => {
      await u.click('.ed-logo'); await u.waitForTimeout(100)
      await u.click('.ed-file-menu [data-cmd="replace-json"]')
      await u.waitForSelector('[role=dialog] textarea')
      await u.evaluate((v) => { const ta = document.querySelector('[role=dialog] textarea'); ta.focus(); ta.value = v; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })) }, fenced(d))
      await u.waitForFunction(() => { const b = document.querySelector('[role=dialog] .ed-btn-primary'); return b?.textContent === 'Apply changes' && !b.hasAttribute('aria-disabled') }, null, { timeout: 15000 })
      return u.evaluate(() => [...document.querySelectorAll('[role=dialog] [role=status] > div, [role=dialog] .ed-replace-report > li')].map((x) => x.textContent))
    }
    const apply = async () => {
      if (await u.evaluate(() => !document.querySelector('.ed-replace-confirm')?.hidden)) await u.click('[role=dialog] .ed-replace-confirm input')
      await u.click('[role=dialog] .ed-btn-primary'); await u.waitForTimeout(300)
      return JSON.parse(await deck())
    }
    const undo = async (before) => {
      await u.mouse.click(5, 880); await u.keyboard.press(UNDO); await u.waitForTimeout(300)
      return await deck() === before
    }
    const toSlide = async (i) => { await u.click(`.ed-sidebar .ed-thumb >> nth=${i}`); await u.waitForTimeout(250); await u.keyboard.press('Escape'); await u.waitForTimeout(100) }
    const d0 = JSON.parse(await deck())
    // what the reply carries: the copied elements, ids and all, in slide
    // order, where Duplicate puts them (24 px right and down)
    const subtree = (s, top) => {
      const ids = new Set(top)
      for (let grew = true; grew;) { grew = false; for (const e of s.elements) if (e.parentId && ids.has(e.parentId) && !ids.has(e.id)) { ids.add(e.id); grew = true } }
      return s.elements.filter((e) => ids.has(e.id)).map((e) => ({ ...JSON.parse(JSON.stringify(e)), x: e.x + 24, y: e.y + 24 }))
    }
    // a slide with the new ids and group ids named by where they first
    // appear, a copy's derived hash left out: two decks made the same way
    // read the same
    const canon = (sl, base) => {
      const old = new Set(base.elements.map((e) => e.id))
      const oldG = new Set(base.elements.map((e) => e.groupId).filter(Boolean))
      const ids = new Map(), gs = new Map()
      const id = (x) => old.has(x) ? x : ids.get(x) ?? ids.set(x, 'N' + ids.size).get(x)
      for (const e of sl.elements) id(e.id)
      return JSON.stringify(sl.elements.map((e) => {
        const c = JSON.parse(JSON.stringify(e))
        c.id = id(c.id)
        if (c.parentId) c.parentId = id(c.parentId)
        if (c.groupId && !oldG.has(c.groupId)) c.groupId = gs.get(c.groupId) ?? gs.set(c.groupId, 'G' + gs.size).get(c.groupId)
        for (const k of ['from', 'to']) if (c[k]) c[k].el = id(c[k].el)
        if (c.component) delete c.component.sig
        return canon0(c)
      }))
    }
    const canon0 = (x) => Array.isArray(x) ? x.map(canon0) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => [k, canon0(x[k])])) : x
    // the same structure two ways: repeated in a reply, and Ctrl+D on it
    const both = async (i, top, pick, label) => {
      const before = await deck()
      const reply = JSON.parse(before); reply.slides[i].elements.push(...subtree(d0.slides[i], top))
      await review(reply)
      const viaReply = (await apply()).slides[i]
      await undo(before)
      await toSlide(i)
      // a click selects the outermost frame; each double-click goes one in
      const xy = await pick()
      await u.mouse.click(...xy); await u.waitForTimeout(250)
      for (let k = 0; k < 3 && !(await u.evaluate((t) => window.bento.selection.includes(t), top[0])); k++) { await u.mouse.dblclick(...xy); await u.waitForTimeout(250) }
      const sel = await u.evaluate(() => window.bento.selection)
      await u.keyboard.press('Control+d'); await u.waitForTimeout(400)
      const viaDup = JSON.parse(await deck()).slides[i]
      const back = await undo(before)
      const a = canon(viaReply, d0.slides[i]), b = canon(viaDup, d0.slides[i])
      ok(a === b && viaReply.elements.length > d0.slides[i].elements.length, `${label}: the reply's copy is what Ctrl+D on [${sel.join(', ')}] makes (ids and group ids aside)${a === b ? '' : ' — first difference at ' + [...a].findIndex((ch, k) => ch !== b[k]) + ': ' + a.slice([...a].findIndex((ch, k) => ch !== b[k]) - 80, [...a].findIndex((ch, k) => ch !== b[k]) + 80) + ' ‖ ' + b.slice([...a].findIndex((ch, k) => ch !== b[k]) - 80, [...a].findIndex((ch, k) => ch !== b[k]) + 80)}`)
      ok(back, '   and one undo restores the deck')
      return viaReply
    }
    const at = async (id) => u.evaluate((x) => { const r = document.querySelector(`.ed-stage-scale [data-el-id="${x}"]`).getBoundingClientRect(); return [r.right - 6, r.top + r.height / 2] }, id)
    const box = (id) => u.evaluate((x) => { const r = document.querySelector(`.ed-stage-scale [data-el-id="${x}"]`)?.getBoundingClientRect(); return r && { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) } }, id)
    const inside = (a, b) => a && b && a.l >= b.l - 1 && a.t >= b.t - 1 && a.r <= b.r + 1 && a.b <= b.b + 1
    // 1. "add a fourth stat on slide 3": sd-stat-2 and its three children
    {
      const kids = d0.slides[2].elements.filter((e) => e.parentId === 'sd-stat-2').map((e) => e.id)
      await toSlide(2)
      const was = await Promise.all(['sd-stat-2', ...kids].map(box))
      const before = await deck()
      const reply = JSON.parse(before); reply.slides[2].elements.push(...subtree(d0.slides[2], ['sd-stat-2']))
      const lines = await review(reply)
      const after = (await apply()).slides[2]
      const copy = after.elements.find((e) => e.parentId === 'sd-stats' && !d0.slides[2].elements.some((o) => o.id === e.id))
      const copyKids = after.elements.filter((e) => copy && e.parentId === copy.id)
      await toSlide(2)
      const now = await Promise.all(['sd-stat-2', ...kids].map(box))
      const cb = copy && await box(copy.id)
      const kb = await Promise.all(copyKids.map((e) => box(e.id)))
      ok(lines.includes(`Slides changed (1): ${slideName(reply, 2)}`) && copy && copyKids.length === 3 && after.elements.filter((e) => e.parentId === 'sd-stat-2').length === 3,
        `a frame repeated with its children: the copy is a fourth column of sd-stats holding three children of its own; sd-stat-2 keeps its three (${copyKids.length} in the copy)`)
      // the row now shares its width among four columns, as after Ctrl+D
      ok(cb && cb.l >= now[0].r && kb.length === 3 && kb.every((k) => inside(k, cb) && !inside(k, now[0])) && now.slice(1).every((k) => inside(k, now[0])) && now[0].r <= was[0].r,
        `on screen: the fourth column is right of the third and holds its own three children; the third still holds its three, none overprinted (${JSON.stringify(now[0])} | ${JSON.stringify(cb)})`)
      ok(await undo(before), 'one undo restores the deck')
    }
    // 2-5. the reply's copy against Ctrl+D on the same structure
    await both(2, ['sd-stat-2'], () => at('sd-stat-2'), 'a frame with its children (slide 3)')
    const pair = d0.slides[2].elements.filter((e) => e.groupId && !e.parentId)
    const pairCopy = await both(2, pair.map((e) => e.id), () => at(pair[pair.length - 1].id), 'a grouped pair (slide 3)')
    const pc = pairCopy.elements.slice(-pair.length)
    ok(pc.length === 2 && pc[0].groupId === pc[1].groupId && pc[0].groupId !== pair[0].groupId, '   the pair\'s copy is a group of its own')
    const card = await both(16, ['sd-card-2'], () => at('sd-card-2'), 'a component copy (a card on slide 17) with its children')
    const cc = card.elements.slice(-4)
    ok(cc.every((e) => e.component && !e.component.main && e.groupId === cc[0].groupId) && cc[0].groupId !== d0.slides[16].elements.find((e) => e.id === 'sd-card-2').groupId && cc.slice(1).every((e) => e.parentId === cc[0].id),
      '   the card\'s copy is one instance of its own: one group, its children in its own frame')
    const mainTop = d0.slides[0].elements.find((e) => e.id === 'sd-hint')
    await both(0, ['sd-hint'], () => at('sd-hint'), 'a component main with its children (slide 1)')
    // 6. the main element alone, repeated: a copy, not a member of the main's group
    {
      const before = await deck()
      const reply = JSON.parse(before); reply.slides[0].elements.push({ ...JSON.parse(JSON.stringify(mainTop)), x: mainTop.x + 24 })
      await review(reply)
      const after = await apply()
      const e = after.slides[0].elements.at(-1)
      const mains = (d) => d.slides.flatMap((x) => x.elements).filter((y) => y.component?.main).length
      ok(e.id !== 'sd-hint' && e.component && !e.component.main && e.groupId !== mainTop.groupId && mains(after) === mains(d0),
        `the main's top element repeated alone: a copy under its own id, in a group of its own, not the main's (${e.groupId === mainTop.groupId ? 'main\'s group' : 'own group'})`)
      ok(await undo(before), 'one undo restores the deck')
    }
    // 7. two boxes and the connector between them, repeated: the copy joins the copies;
    //    a connector that is not repeated stays on the first box
    {
      const before = await deck()
      const reply = JSON.parse(before)
      const sh = (id, x) => ({ id, type: 'shape', shape: 'rect', x, y: 470, w: 100, h: 60, fill: '#d33', stroke: '#000', strokeWidth: 0, radius: 0 })
      const ln = (id, from, to) => ({ id, type: 'shape', shape: 'line', x: 200, y: 500, w: 300, h: 1, fill: 'none', stroke: '#000', strokeWidth: 2, radius: 0, from: { el: from }, ...(to ? { to: { el: to } } : {}) })
      reply.slides[1].elements.push(sh('ka', 100), sh('kb', 500), ln('kl', 'ka', 'kb'), ln('kq', 'ka'))
      reply.slides[1].elements.push(sh('ka', 100 + 24), sh('kb', 500 + 24), ln('kl', 'ka', 'kb'))
      const lines = await review(reply)
      const els = (await apply()).slides[1].elements
      const [a2, b2, l2] = els.slice(-3)
      ok(l2.from?.el === a2.id && l2.to?.el === b2.id && a2.id !== 'ka' && b2.id !== 'kb' && els.find((e) => e.id === 'kl').from.el === 'ka' && els.find((e) => e.id === 'kq').from.el === 'ka',
        `two boxes and the arrow between them, repeated: the copied arrow joins the copied boxes (${l2.from?.el} → ${l2.to?.el}); the first arrow, and one that was not repeated, stay on the first boxes`)
      ok(!lines.some((x) => /share the id/.test(x)), '   no finding about two elements with one id')
      ok(await undo(before), 'one undo restores the deck')
    }
    ok(uerrors.length === 0, `no page errors${uerrors.length ? ': ' + uerrors.join(' | ') : ''}`)
    await dc.close()
  })
} finally {
  await browser.close()
}
console.log(`\n${checks - failures}/${checks} checks passed`)
if (failures) process.exit(1)
