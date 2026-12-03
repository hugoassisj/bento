// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// A document block that does not load is said so, never swapped for the starter deck.
//
//   npm run build:single --prefix slides && node scripts/test-slides-unreadable-doc-browser.mjs
//
// WHAT THIS PROVES, in the packaged document opened from disk. Up to 1.3.0 a
// #bento-doc block that failed to parse (a truncated write, a trailing comma)
// or that parsed but was not a full bento/slides document (the compact form an
// agent writes) booted the Showcase starter in its place, with no word. The
// user saw the demo and believed their work gone; and where the file came with
// a writable handle (an installed app, a native host's launchQueue) the first
// auto-save wrote the starter over it. Now slides holds to the load contract
// draw, form, mail and talk hold to: only an empty block becomes the starter;
// anything else is refused with a card. Checked here, per case:
//   1. a truncated block, a trailing comma, a pretty-printed block with a
//      leading newline, a compact document, a wrong format, a deck with no
//      slides, JSON that is not an object: the card, not the editor;
//      window.bento is the published stub (`refused`, `unreadable`, the parse
//      result with the suite's `err`, and `compact` only when Open it can
//      expand it); the loader counted it as mounted (no failure card); the card
//      names the reason, with line and column for broken JSON, counted in the
//      text Copy and Download hand out, and marks the character there;
//   2. the card is an alertdialog named by its heading and described by the
//      reason and the "Nothing has been changed" line, focus is inside it, and
//      Escape leaves it up;
//   3. the card's controls are exactly Copy and Download (plus Open it for a
//      compact document): nothing on it leads into an editor that could save
//      over the file;
//   4. every control used, then ⌘S, typing and ⌘S again, past the auto-save
//      delay: no save picker is ever requested (its options are recorded and
//      must stay empty), nothing is written through the file's launch handle
//      (a fake host handle on the file, as home/bridge.js vends; the picker
//      answers like a host that hands back the open file without a dialog), no
//      request reaches a host bridge, nothing goes to IndexedDB;
//   5. Copy puts the exact block text on the clipboard, Download saves exactly
//      that text, and the file on disk is unchanged;
//   6. the compact case offers Open it, which loads the one-slide deck;
//   7. an encrypted file whose decrypted document does not load gets the same
//      card after the right password, not "Wrong password"; a wrong password
//      still says so; an encrypted valid deck opens;
//   8. an empty block (and one holding only whitespace) still boots the
//      starter with no card, and a valid document boots as before.
// Mutation: boot `parsed || starterDoc()` again in main.ts and 1–6 go red.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

let checks = 0
let failures = 0
function ok(cond, msg) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}
const shell = readFileSync(new URL('../slides/dist-single/Bento_Slides.bento.html', import.meta.url), 'utf8')
const EMPTY = 'id="bento-doc"></script>'
if (!shell.includes(EMPTY)) { console.log('FAIL  the built shell has no empty #bento-doc block'); process.exit(1) }
const dir = mkdtempSync(join(tmpdir(), 'bento-unreadable-'))

const TRUNCATED = '{"format":"bento/slides","version":1,"title":"My real deck","slides":[{"id":"s1","elements":[{"id":"a","type":"text","x":10'
const TRAILING = '{"format":"bento/slides","version":1,"title":"My real deck","slides":[{"id":"s1","elements":[]},]}'
const COMPACT = '{"compact":true,"title":"My real deck","slides":[{"layout":"title","title":"Hello"}]}'
// pretty-printed, as an agent or an editor writes it, with the leading
// newline and indent the block keeps: positions are counted in the text the
// card hands out (Copy, Download), not in a trimmed copy of it
const PRETTY = '\n  {\n  "format": "bento/slides",\n  "version": 1,\n  "slides": [ {"id":"s1","elements":[]}, ]\n}\n'
const PRETTY_AT = PRETTY.indexOf(', ]') + 2
const PRETTY_LINE = PRETTY.slice(0, PRETTY_AT).split('\n').length
const PRETTY_COLUMN = PRETTY_AT - PRETTY.lastIndexOf('\n', PRETTY_AT - 1)
const VALID = '{"format":"bento/slides","version":1,"title":"My real deck","size":{"w":1280,"h":720},"slides":[{"id":"s1","elements":[]}]}'
const OTHER_FORMAT = '{"format":"bento/draw","version":1,"title":"A drawing","pages":[]}'
const NO_SLIDES = '{"format":"bento/slides","version":1,"title":"My real deck","slides":[]}'
const NOT_OBJECT = '[{"format":"bento/slides"}]'

const COPY = 'Copy the document text'
const DOWNLOAD = 'Download the document text'
const OPEN_IT = 'Open it'
const HEADING = 'This file could not be opened'

function fileWith(name, json) {
  const path = join(dir, `${name}.bento.html`)
  writeFileSync(path, shell.replace(EMPTY, `id="bento-doc">${json.replace(/</g, '\\u003c')}</script>`))
  return path
}

// A password envelope as kernel/src/save.ts encryptBody writes one (PBKDF2,
// AES-GCM); decryptEnvelope derives with the envelope's own `it`, so a low
// count keeps the rig quick without a different code path.
const PASS = 'correct horse 42'
async function envelope(json) {
  const { subtle } = webcrypto
  const salt = webcrypto.getRandomValues(new Uint8Array(16))
  const iv = webcrypto.getRandomValues(new Uint8Array(12))
  const it = 1000
  const material = await subtle.importKey('raw', new TextEncoder().encode(PASS), 'PBKDF2', false, ['deriveKey'])
  const key = await subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: it }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json)))
  const b64 = (b) => Buffer.from(b).toString('base64')
  return JSON.stringify({ format: 'bento/enc', v: 1, it, salt: b64(salt), iv: b64(iv), data: b64(ct) })
}

// Every way a document leaves the page, counted: a save picker (its options
// recorded), an IndexedDB write, the clipboard, a request to a host bridge,
// and writes through a launch handle on THIS file (the kernel adopts it when
// the file still holds the booted block). The picker answers as a host that
// hands back the open file without a dialog would (home/webext
// `wantsOpenFile`), so a save that did reach it would also write the file.
const INSTRUMENT = ({ file, name }) => {
  const rig = (window.__rig = { picker: [], idb: [], handleWrites: 0, clip: null, host: [] })
  const handle = {
    kind: 'file',
    name,
    async getFile() { return { text: async () => file, lastModified: 1, size: file.length } },
    async createWritable() { rig.handleWrites++; return { write: async () => {}, close: async () => {} } },
    async queryPermission() { return 'granted' },
    async requestPermission() { return 'granted' },
  }
  window.showSaveFilePicker = async (opts) => { rig.picker.push(JSON.parse(JSON.stringify(opts ?? {}))); return handle }
  Object.defineProperty(window, '__bentoHost', { configurable: true, value: Object.freeze({ ops: Object.freeze(['claim', 'write', 'backup', 'saveas', 'seal']) }) })
  // what a host bridge would be asked for. `seal.state` is the boot-time
  // notice that the document is or is not password-protected, never a save.
  window.addEventListener('message', (e) => {
    const d = e.data
    if (d && d.__bento_tray__ === true && d.dir === 'req' && d.op !== 'seal.state') rig.host.push(d.op)
  })
  for (const m of ['put', 'add']) {
    const orig = IDBObjectStore.prototype[m]
    IDBObjectStore.prototype[m] = function (...a) { rig.idb.push(this.name); return orig.apply(this, a) }
  }
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { rig.clip = t } } })
  // Chromium has a native launchQueue: replaced, not assigned (an assignment is ignored)
  Object.defineProperty(window, 'launchQueue', { configurable: true, value: { setConsumer(fn) { setTimeout(() => fn({ files: [handle] }), 0) } } })
  try {
    localStorage.setItem('bento-slideshow-started', '1')
    localStorage.setItem('bento-offline', 'on')
  } catch {}
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true })
async function open(path) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true })
  await ctx.route(/^https?:\/\//, (r) => r.abort())
  await ctx.routeWebSocket(/.*/, (ws) => ws.close())
  await ctx.addInitScript(INSTRUMENT, { file: readFileSync(path, 'utf8'), name: path.split('/').pop() })
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('dialog', (d) => d.accept())
  await p.goto('file://' + path)
  await p.waitForFunction(() => window.bento?.loader || /every loader path/.test(document.body?.innerText || ''), null, { timeout: 10000 }).catch(() => {})
  await p.waitForTimeout(500)
  return { ctx, p, errors }
}
const state = (p) => p.evaluate(() => {
  const card = document.querySelector('.ed-unreadable [role="alertdialog"]') || document.querySelector('.ed-unreadable')
  const byIds = (attr) => (card?.getAttribute(attr) || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? null)
  return {
    cards: document.querySelectorAll('.ed-unreadable').length,
    text: document.querySelector('.ed-unreadable')?.innerText || '',
    buttons: [...document.querySelectorAll('.ed-unreadable button')].map((b) => b.textContent),
    role: card?.getAttribute('role') ?? null,
    labelledBy: byIds('aria-labelledby'),
    describedBy: byIds('aria-describedby'),
    focusInCard: !!card && card.contains(document.activeElement) && document.activeElement !== card,
    editor: !!document.querySelector('.ed-topbar .ed-logo'),
    failCard: /every loader path/.test(document.body.innerText),
    splash: !!document.getElementById('bento-splash'),
    gates: document.querySelectorAll('.ed-pwcard').length,
    pwerr: document.querySelector('.ed-pwerr')?.textContent ?? '',
    refused: window.bento?.refused === true,
    unreadable: window.bento?.unreadable === true,
    compact: window.bento?.compact ?? null,
    hasDoc: !!window.bento?.doc,
    reason: window.bento?.reason ?? null,
    loader: window.bento?.loader?.path ?? null,
    mark: document.querySelector('.ed-unreadable mark')?.textContent ?? null,
    title: window.bento?.doc?.title ?? null,
    slides: window.bento?.doc?.slides?.length ?? 0,
    rig: { picker: window.__rig.picker.slice(), idb: window.__rig.idb.slice(), handleWrites: window.__rig.handleWrites, host: window.__rig.host.slice() },
  }
})
const booted = (p) => p.waitForFunction(() => window.bento?.doc && document.querySelector('.ed-topbar .ed-logo'), null, { timeout: 10000 }).then(() => true, () => false)

/** Everything a person can do on the card that is not Open it, then every way
 *  a save is asked for, then long enough for an auto-save to have run. Returns
 *  the clipboard and the downloaded text. */
async function useTheCard(p) {
  let clip = null
  let downloaded = null
  let name = ''
  const copy = p.getByRole('button', { name: COPY })
  if (await copy.count()) {
    await copy.click()
    await p.waitForTimeout(200)
    clip = await p.evaluate(() => window.__rig.clip)
  }
  const download = p.getByRole('button', { name: DOWNLOAD })
  if (await download.count()) {
    const dl = p.waitForEvent('download', { timeout: 5000 })
    await download.click()
    const d = await dl
    const saved = join(dir, 'download.json')
    await d.saveAs(saved)
    downloaded = readFileSync(saved, 'utf8')
    name = d.suggestedFilename()
  }
  await p.keyboard.press('Control+s')
  await p.keyboard.type('x')
  await p.keyboard.press('Delete')
  await p.keyboard.press('Control+s')
  await p.waitForTimeout(4000) // the editor's auto-save runs 2.5 s after an edit
  return { clip, downloaded, name }
}

/** The card's checks, shared by a plain file and an unlocked encrypted one. */
async function checkCard(p, path, before, json, expect) {
  let s = await state(p)
  ok(s.cards === 1 && !s.editor, `the card, not the editor (${s.cards} card(s); ${s.editor ? `editor mounted on "${s.title}", ${s.slides} slides` : 'no editor'})`)
  ok(s.refused && s.unreadable && !s.hasDoc && s.reason?.ok === false && s.reason?.err === expect.err && (expect.detail === undefined || s.reason?.detail === expect.detail),
    `window.bento is the refused stub with err "${expect.err}" (refused: ${s.refused}, unreadable: ${s.unreadable}, reason: ${JSON.stringify(s.reason)})`)
  ok(s.compact === !!expect.compact, `the stub says whether Open it can expand it (compact: ${s.compact})`)
  // (behind a password the loader decided at the gate, on the locked stub)
  ok((s.loader || expect.unlocked) && !s.failCard && !s.splash, `the loader counted it mounted (path ${s.loader}; failure card: ${s.failCard}; splash left: ${s.splash})`)
  ok(s.text.startsWith(HEADING) && expect.reason.test(s.text), `the card names the reason (${JSON.stringify(s.text.split('\n').filter(Boolean).slice(0, 2).join(' / ').slice(0, 160))})`)
  ok(expect.compact ? /Nothing has been changed\./.test(s.text) : /Nothing has been changed\. Close this tab rather than saving over it\./.test(s.text),
    'the card says nothing has been changed' + (expect.compact ? '' : ', and to close the tab rather than save over it'))
  if (expect.mark) ok(s.mark === expect.mark && PRETTY[PRETTY_AT] === expect.mark, `the excerpt marks the character at the error (${JSON.stringify(s.mark)}, expected ${JSON.stringify(expect.mark)} at line ${PRETTY_LINE}, column ${PRETTY_COLUMN} of the downloaded text)`)
  if (expect.line) ok(s.reason?.line === expect.line && s.reason?.column === expect.column, `the stub carries the position (line ${s.reason?.line}, column ${s.reason?.column})`)

  // what a screen reader is given when focus lands
  ok(s.role === 'alertdialog' && (await p.getByRole('alertdialog', { name: HEADING }).count()) === 1, `an alertdialog named by its heading (role ${s.role}, labelled by ${JSON.stringify(s.labelledBy)})`)
  ok(s.describedBy.length === 2 && expect.reason.test(s.describedBy[0] ?? '') && /^Nothing has been changed/.test(s.describedBy[1] ?? ''),
    `described by the reason and the "Nothing has been changed" line (${JSON.stringify(s.describedBy).slice(0, 160)})`)
  ok(s.focusInCard, 'focus is on a control inside the card')
  await p.keyboard.press('Escape')
  ok((await state(p)).cards === 1, 'Escape leaves the card up')

  // nothing on the card leads into an editor that could save over the file
  const want = expect.compact ? [OPEN_IT, COPY, DOWNLOAD] : [COPY, DOWNLOAD]
  ok(JSON.stringify(s.buttons) === JSON.stringify(want), `the card's controls are exactly ${want.join(', ')} (${JSON.stringify(s.buttons)})`)

  const used = await useTheCard(p) // ⌘S and the wait run whether or not a card came up
  ok(used.clip === json, `Copy puts the exact document text on the clipboard (${used.clip === null ? 'nothing' : used.clip.length + ' chars'})`)
  ok(used.downloaded === json && /\.json$/.test(used.name), `Download saves exactly the document text (${used.name || 'no download'})`)
  s = await state(p)
  ok(s.rig.picker.length === 0, `no save picker is ever requested, ⌘S and the auto-save delay included (options asked for: ${JSON.stringify(s.rig.picker)})`)
  ok(s.rig.handleWrites === 0 && s.rig.host.length === 0 && s.rig.idb.length === 0,
    `nothing written while the card is shown (launch handle ${s.rig.handleWrites}, host bridge ${JSON.stringify(s.rig.host)}, IndexedDB ${JSON.stringify(s.rig.idb)})`)
  ok(s.cards === 1 && !s.editor, 'the card is still up and no editor mounted')
  ok(readFileSync(path, 'utf8') === before, 'the file on disk is unchanged')
}

try {
  for (const [label, json, expect] of [
    ['a truncated block', TRUNCATED, { reason: /not valid JSON \(line 1, column 124\)/, err: 'json', line: 1, column: 124 }],
    ['a trailing comma', TRAILING, { reason: /not valid JSON \(line 1, column 97\)/, err: 'json', line: 1, column: 97 }],
    ['a pretty-printed block with a leading newline', PRETTY,
      { reason: new RegExp(`not valid JSON \\(line ${PRETTY_LINE}, column ${PRETTY_COLUMN}\\)`), err: 'json', line: PRETTY_LINE, column: PRETTY_COLUMN, mark: ']' }],
    ['a compact document', COMPACT, { reason: /compact document/, err: 'format', detail: '', compact: true }],
    ['a compact document after a no-break space', '\u00A0' + COMPACT, { reason: /compact document/, err: 'format', detail: '', compact: true }],
    ['another app’s document', OTHER_FORMAT, { reason: /its format is “bento\/draw”/, err: 'format', detail: 'bento/draw' }],
    ['a deck with no slides', NO_SLIDES, { reason: /has no slides/, err: 'shape', detail: 'slides' }],
    ['JSON that is not an object', NOT_OBJECT, { reason: /names no format/, err: 'shape', detail: 'object' }],
  ]) {
    console.log(`\n${label}\n`)
    const path = fileWith(label.replace(/\W+/g, '-'), json)
    const before = readFileSync(path, 'utf8')
    const { ctx, p, errors } = await open(path)
    await checkCard(p, path, before, json, expect)
    if (expect.compact) {
      const btn = p.getByRole('button', { name: OPEN_IT, exact: true })
      const offered = (await btn.count()) === 1
      ok(offered, 'the compact document is offered: Open it')
      if (offered) await btn.click()
      const up = await booted(p)
      const s = await state(p)
      ok(up && s.title === 'My real deck' && s.slides === 1 && s.cards === 0, `Open it loads the deck ("${s.title}", ${s.slides} slide(s), ${s.cards} card(s))`)
    }
    ok(errors.length === 0, `no page error${errors.length ? ' — ' + errors[0].slice(0, 120) : ''}`)
    await ctx.close()
  }

  // An encrypted file: the password opens the envelope; what is inside is the
  // file's document, read as a plain one is.
  const unlock = async (p, pass) => {
    await p.locator('.ed-pwcard input').fill(pass)
    await p.locator('.ed-pwcard button').click()
    await p.waitForTimeout(1200)
  }
  {
    console.log('\nan encrypted file whose document does not load\n')
    const path = fileWith('encrypted-trailing', await envelope(TRAILING))
    const before = readFileSync(path, 'utf8')
    const { ctx, p, errors } = await open(path)
    let s = await state(p)
    ok(s.gates === 1 && s.cards === 0 && s.loader && !s.failCard, `the password gate first, counted mounted (${s.gates} gate(s), ${s.cards} card(s), loader path ${s.loader})`)
    await unlock(p, 'not the password')
    s = await state(p)
    ok(/Wrong password/.test(s.pwerr) && s.gates === 1 && s.cards === 0, `a wrong password still says so (${JSON.stringify(s.pwerr)})`)
    await unlock(p, PASS)
    s = await state(p)
    ok(s.gates === 0 && !/Wrong password/.test(s.pwerr), `the right password is not called wrong (${s.gates} gate(s) left, ${JSON.stringify(s.pwerr)})`)
    await checkCard(p, path, before, TRAILING, { reason: /not valid JSON \(line 1, column 97\)/, err: 'json', line: 1, column: 97, unlocked: true })
    ok(errors.length === 0, `no page error${errors.length ? ' — ' + errors[0].slice(0, 120) : ''}`)
    await ctx.close()
  }
  {
    console.log('\nan encrypted valid deck\n')
    const { ctx, p, errors } = await open(fileWith('encrypted-valid', await envelope(VALID)))
    await unlock(p, PASS)
    const up = await booted(p)
    const s = await state(p)
    ok(up && s.cards === 0 && s.title === 'My real deck' && s.slides === 1, `it opens ("${s.title}", ${s.slides} slide(s), ${s.cards} card(s))`)
    ok(errors.length === 0, `no page error${errors.length ? ' — ' + errors[0].slice(0, 120) : ''}`)
    await ctx.close()
  }

  for (const [label, json, title, slides] of [
    ['an empty block', '', 'Bento Slides Showcase', null],
    ['a block holding only whitespace', '\n   \n', 'Bento Slides Showcase', null],
    ['a valid document', VALID, 'My real deck', 1],
  ]) {
    console.log(`\n${label}\n`)
    const { ctx, p, errors } = await open(fileWith(label.replace(/\W+/g, '-'), json))
    const up = await booted(p)
    const s = await state(p)
    ok(up && s.cards === 0 && !s.unreadable && s.title === title && (slides === null || s.slides === slides),
      `boots as before ("${s.title}", ${s.slides} slides, ${s.cards} card(s))`)
    if (slides) {
      // the instrument sees a save when there is one: the same ⌘S on a deck
      // that opened reaches the file (through its launch handle, or a picker)
      await p.keyboard.press('Control+s')
      await p.waitForTimeout(1500)
      const r = (await state(p)).rig
      ok(r.handleWrites + r.picker.length > 0, `the counters see a real save (⌘S on the open deck: ${r.handleWrites} handle write(s), picker ${JSON.stringify(r.picker)})`)
    }
    ok(errors.length === 0, `no page error${errors.length ? ' — ' + errors[0].slice(0, 120) : ''}`)
    await ctx.close()
  }
} finally {
  await browser.close()
}
console.log(`\n${checks - failures}/${checks} checks passed`)
if (failures) process.exit(1)
