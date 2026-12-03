// node splice.mjs deck.bento.html doc.json   (-h, --help)
// node splice.mjs deck.bento.html --asset <key> <file> [--data-uri]
// Writes the FULL document in doc.json into the deck's block. The deck's own
// collab and docId are kept whatever doc.json says; its assets are put back
// when doc.json has no "assets" key. Escapes every "<", keeps the assets map
// on the last line, and leaves the rest of the file byte for byte. --asset
// replaces (or adds) one entry of the deck's assets map from a file and keeps
// the rest of the document as it is: a .svg file is stored as raw <svg>
// markup (what an svg element's "asset" draws), any other file, or a .svg with
// --data-uri, as a data URI (what an image or media src names as
// "asset:<key>"); it prints what it wrote and which elements use the key. On failure
// it prints {"error", "fix"} to stderr, exits 1 (2 for a usage error) and
// leaves the deck as it was.
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const fail = (error, fix, code = 1) => { console.error(JSON.stringify({ error, fix })); process.exit(code) }
const args = process.argv.slice(2)
if (args.includes('-h') || args.includes('--help')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('// SPDX')[0].trim())
  process.exit(0)
}
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const asset = args[1] === '--asset'
const [file, json] = asset ? [args[0], undefined] : args
if (!file || (!asset && !json)) fail('splice.mjs needs the deck and the document', 'Run: node splice.mjs deck.bento.html doc.json (or --asset <key> <file>)', 2)
const [key, assetFile] = asset ? [args[2], args[3]] : []
if (asset && (!key || !assetFile)) fail('--asset needs a key and a file', 'Run: node splice.mjs deck.bento.html --asset logo logo.svg', 2)
for (const f of [file, json ?? assetFile]) if (!existsSync(f)) fail(`${f} does not exist`, 'Pass the deck\'s .bento.html and the file you wrote.')
const html = readFileSync(file, 'utf8')
const block = /(<script[^>]*\bid="bento-doc"[^>]*>)([\s\S]*?)<\/script>/.exec(html)
if (!block) fail(`${file} has no #bento-doc block: it is not a bento file`, 'Pass a .bento.html deck, or copy the app the skill bundles (assets/Bento_Slides.bento.html).')
let old = {}
try { old = block[2].trim() ? JSON.parse(block[2]) : {} } catch (e) {
  fail(`the deck's #bento-doc block is not JSON (${e.message}): writing over it would lose its collab and docId`, 'Do not write into this file: ask the user for an intact copy of the deck.')
}
// a block holding null, a number or a list is no document: the app opens its starter deck, and there is nothing to keep
if (!isObj(old)) old = {}
if (old.format === 'bento/enc') fail('the deck is password-protected: it cannot be edited as JSON', 'Ask the user to open it and remove the password first.')
if (old.format && old.format !== 'bento/slides') fail(`the deck is a ${String(old.format)} document, not bento/slides`, 'This skill is for bento/slides decks only.')
const write = (doc) => {
  const { assets, ...rest } = doc
  let text = JSON.stringify(rest)
  if (assets !== undefined) text = `${text.slice(0, -1)},\n"assets":${JSON.stringify(assets)}}`
  text = text.replace(/</g, '\\u003c')
  const start = block.index + block[1].length
  writeFileSync(file, `${html.slice(0, start)}\n${text}\n${html.slice(start + block[2].length)}`)
}
try {
  if (asset) {
    if (old.format !== 'bento/slides' || !Array.isArray(old.slides)) fail(`${file} holds no bento/slides document to add an asset to`, 'Write the document first (splice.mjs deck.bento.html doc.json), then the asset.')
    if (old.compact) fail('the deck\'s block holds a compact document, which the file never should', 'Copy the block\'s JSON to doc.json, copy the empty app (assets/Bento_Slides.bento.html) to a new name and run node drive.cjs that-copy.bento.html doc.json first.')
    if (!/^[^\s"]{1,200}$/.test(key) || key.startsWith('asset:')) fail(`"${key}" is not usable as an asset key`, 'Use the bare key, without "asset:" or spaces: --asset logo logo.svg.')
    const ext = (assetFile.split('.').pop() || '').toLowerCase()
    const MIME = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', woff2: 'font/woff2', woff: 'font/woff', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4' }
    if (!MIME[ext]) fail(`.${ext} is not a file type the deck embeds`, `Use one of ${Object.keys(MIME).map((e) => '.' + e).join(' ')}.`)
    const bytes = readFileSync(assetFile)
    const markup = ext === 'svg' && !args.includes('--data-uri')
    const text = bytes.toString('utf8')
    if (markup && !/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(text)) fail(`${assetFile} does not start with <svg>: it is not svg markup`, 'Pass the drawing\'s .svg file itself.')
    const value = markup ? text : `data:${MIME[ext]};base64,${bytes.toString('base64')}`
    const assets = isObj(old.assets) ? old.assets : {}
    const replaced = key in assets
    const usedBy = []
    for (const sl of old.slides.filter(isObj)) for (const e of (Array.isArray(sl.elements) ? sl.elements : []).filter(isObj)) {
      if (e.asset === key || [e.src, e.poster, e.view].includes(`asset:${key}`)) usedBy.push(`${sl.id}/${e.id} (${e.type})`)
    }
    for (const f of (Array.isArray(old.fonts) ? old.fonts : []).filter(isObj)) if (f.asset === key) usedBy.push(`fonts/${f.family}`)
    write({ ...old, assets: { ...assets, [key]: value } })
    console.log(JSON.stringify({ written: file, asset: key, replaced, form: markup ? 'svg markup' : 'data URI', bytes: value.length, usedBy }))
    process.exit(0)
  }
  let doc
  try { doc = JSON.parse(readFileSync(json, 'utf8')) } catch (e) { fail(`${json} is not JSON (${e.message})`, 'Write one JSON document to the file: no code fences, comments or trailing commas.') }
  if (isObj(doc) && doc.compact) fail(`${json} is a compact document: the file always holds the full form`, 'Load it through the app instead: node drive.cjs deck.bento.html doc.json (or window.bento.loadDoc).')
  if (!isObj(doc) || doc.format !== 'bento/slides' || !Array.isArray(doc.slides) || !doc.slides.length) {
    fail(`${json} is not a full bento/slides document`, 'Write an object with "format": "bento/slides" and a non-empty "slides" array, every element with its full key set.')
  }
  const badLayout = (Array.isArray(doc.layouts) ? doc.layouts : []).findIndex((l) => !isObj(l) || !Array.isArray(l.elements))
  if (badLayout >= 0) fail(`${json}'s layouts[${badLayout}] has no "elements" array: the app does not open a deck like this`, 'Give every layouts entry an "elements" array (an empty one is fine).')
  delete doc.collab
  if (old.collab) doc.collab = old.collab
  if (old.docId) doc.docId = old.docId
  if (!('assets' in doc) && old.assets) doc.assets = old.assets
  write(doc)
} catch (e) {
  fail(`splice.mjs could not write this deck (${e.message})`, 'The deck is left as it was; check that doc.json is a full bento/slides document and the deck a .bento.html file.')
}
