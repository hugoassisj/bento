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
// "asset:<key>"); it prints what it wrote and which elements, layouts and fonts
// use the key (an asset nothing uses is dropped by the app's next save), and
// refuses a file too big for the app to keep. --data-uri may come anywhere. On failure
// it prints {"error", "fix"} to stderr, exits 1 (2 for a usage error) and
// leaves the deck as it was.
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const fail = (error, fix, code = 1) => { console.error(JSON.stringify({ error, fix })); process.exit(code) }
// whatever is left unforeseen still ends in one line of JSON, never a stack trace
process.on('uncaughtException', (e) => fail(`splice.mjs could not write this deck (${String(e && e.message).split('\n')[0]})`, 'The deck is left as it was; check that doc.json is a full bento/slides document and the deck a .bento.html file.'))
const args = process.argv.slice(2)
if (args.includes('-h') || args.includes('--help')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('// SPDX')[0].trim())
  process.exit(0)
}
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k)
// flags may come anywhere; what is left is positional: deck doc.json, or deck key file with --asset
const dataUri = args.includes('--data-uri')
const asset = args.includes('--asset')
const unknown = args.find((a) => a.startsWith('--') && a !== '--asset' && a !== '--data-uri')
if (unknown) fail(`unknown option ${unknown}`, 'Run: node splice.mjs deck.bento.html doc.json, or node splice.mjs deck.bento.html --asset <key> <file> [--data-uri]', 2)
if (dataUri && !asset) fail('--data-uri goes with --asset', 'Run: node splice.mjs deck.bento.html --asset <key> <file> --data-uri', 2)
const pos = args.filter((a) => a !== '--asset' && a !== '--data-uri')
const [file, json] = asset ? [pos[0], undefined] : pos
if (!file || (!asset && !json)) fail('splice.mjs needs the deck and the document', 'Run: node splice.mjs deck.bento.html doc.json (or --asset <key> <file>)', 2)
const [key, assetFile] = asset ? [pos[1], pos[2]] : []
if (asset && (!key || !assetFile)) fail('--asset needs a key and a file', 'Run: node splice.mjs deck.bento.html --asset logo logo.svg', 2)
if (pos.length > (asset ? 3 : 2)) fail(`splice.mjs takes ${asset ? 'the deck, a key and a file' : 'the deck and the document'}, not ${pos.length} names (${pos.join(' ')})`, 'Run: node splice.mjs deck.bento.html doc.json, or node splice.mjs deck.bento.html --asset <key> <file> [--data-uri]', 2)
/** A file's size, or {error, fix} naming why it cannot be used: missing, a directory. */
const sizeOf = (f) => {
  let st
  try { st = statSync(f) } catch { fail(`${f} does not exist`, 'Pass the deck\'s .bento.html and the file you wrote.') }
  if (st.isDirectory()) fail(`${f} is a directory, not a file`, 'Pass the deck\'s .bento.html and the file you wrote, each a file.')
  return st.size
}
const readText = (f) => { try { return readFileSync(f, 'utf8') } catch (e) { fail(`${f} could not be read (${e.code || String(e.message).split('\n')[0]})`, 'Check that the file is readable (its permissions and size); the deck is left as it was.') } }
sizeOf(file)
const otherSize = sizeOf(json ?? assetFile)
const html = readText(file)
const block = /(<script[^>]*\bid="bento-doc"[^>]*>)([\s\S]*?)<\/script>/.exec(html)
if (!block) fail(`${file} has no #bento-doc block: it is not a bento file`, 'Pass a .bento.html deck, or copy the app the skill bundles (assets/Bento_Slides.bento.html).')
let old = {}
try { old = block[2].trim() ? JSON.parse(block[2]) : {} } catch (e) {
  fail(`the deck's #bento-doc block is not JSON (${e.message}): writing over it would lose its collab and docId`, 'Do not write into this file: ask the user for an intact copy of the deck.')
}
// a block holding null, a number or a list is no document: the app opens its starter deck, and there is nothing to keep
if (!isObj(old)) old = {}
if (old.format === 'bento/enc') fail('the deck is password-protected: it cannot be edited as JSON', 'Ask the user to open it and remove the password first.')
if (old.format !== undefined && typeof old.format !== 'string') fail(`the deck's "format" is ${JSON.stringify(old.format)}, not a string: writing over it could lose another app's document`, 'Do not write into this file: ask the user for the deck as the app saved it.')
if (old.format && old.format !== 'bento/slides') fail(`the deck is a ${old.format} document, not bento/slides`, 'This skill is for bento/slides decks only.')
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
    // the app keeps an asset key of 1 to 200 characters without quotes or < > { } ;, and never "__proto__" (untrusted.ts sanitizeAssets)
    if (!/^[^\s"'<>{};]{1,200}$/.test(key) || key.startsWith('asset:')) fail(`"${key}" is not usable as an asset key`, 'Use the bare key, without "asset:", spaces, quotes or < > { } ;: --asset logo logo.svg.')
    if (key === '__proto__') fail('"__proto__" is not usable as an asset key: the app drops it', 'Pick an ordinary name: --asset logo logo.svg.')
    const ext = (assetFile.split('.').pop() || '').toLowerCase()
    const MIME = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', woff2: 'font/woff2', woff: 'font/woff', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4' }
    if (!MIME[ext]) fail(`.${ext} is not a file type the deck embeds`, `Use one of ${Object.keys(MIME).map((e) => '.' + e).join(' ')}.`)
    const markup = ext === 'svg' && !dataUri
    // the app's document gate (loadDoc, which drive.cjs uses) drops an asset longer than 32 MiB characters
    const LIMIT = 32 * 1024 * 1024, stored = markup ? otherSize : 4 * Math.ceil(otherSize / 3) + `data:${MIME[ext]};base64,`.length
    if (stored > LIMIT) fail(`${assetFile} is too big to embed: it would be ${stored.toLocaleString('en')} characters in the deck, and the app's document gate (loadDoc, which drive.cjs uses) drops an asset over ${LIMIT.toLocaleString('en')} (32 MiB${markup ? '' : ', about 24 MB of file once base64 grows it by a third'})`, 'Use a smaller file (a smaller or recompressed image, a shorter or lower-bitrate clip, a simplified drawing), or for a clip leave it out of the deck and link to it (media src as a URL).')
    let bytes
    try { bytes = readFileSync(assetFile) } catch (e) { fail(`${assetFile} could not be read (${e.code || String(e.message).split('\n')[0]})`, 'Check that the file is readable; the deck is left as it was.') }
    const text = bytes.toString('utf8')
    if (markup && !/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(text)) fail(`${assetFile} does not start with <svg>: it is not svg markup`, 'Pass the drawing\'s .svg file itself.')
    const value = markup ? text : `data:${MIME[ext]};base64,${bytes.toString('base64')}`
    const assets = isObj(old.assets) ? old.assets : {}
    const replaced = own(assets, key)
    // every form the format names an asset in, as the app's save counts them (slides/src/assets.ts
    // referencedAssetKeys): image src, media src and poster, embed view and doc as "asset:<key>";
    // svg asset, code grammarAssetId and themeAssetId, fonts[].asset as the bare key; slides and layouts
    const usedBy = [], wants = new Set()
    const ref = `asset:${key}`
    for (const where of ['slides', 'layouts']) for (const sl of (Array.isArray(old[where]) ? old[where] : []).filter(isObj)) {
      for (const e of (Array.isArray(sl.elements) ? sl.elements : []).filter(isObj)) {
        const by = { image: [['src', ref, 'data']], media: [['src', ref, 'data'], ['poster', ref, 'data']], svg: [['asset', key, 'svg']],
          code: [['grammarAssetId', key, 'any'], ['themeAssetId', key, 'any']], embed: [['view', ref, 'svg'], ['doc', ref, 'any']] }[e.type] || []
        for (const [k, v, form] of by) if (e[k] === v) { usedBy.push(`${where === 'layouts' ? 'layout ' : ''}${sl.id}/${e.id} (${e.type}${k === 'src' || k === 'asset' ? '' : ` ${k}`})`); wants.add(form) }
      }
    }
    for (const f of (Array.isArray(old.fonts) ? old.fonts : []).filter(isObj)) if (f.asset === key) { usedBy.push(`fonts/${f.family}`); wants.add('data') }
    // the form each use reads: an svg element draws raw markup, a picture, clip or font needs a data URI
    if (markup && wants.has('data')) fail(`"${key}" is used by a picture, clip or font, which needs a data URI, and ${assetFile} would go in as svg markup`, `Add --data-uri: node splice.mjs ${file} --asset ${key} ${assetFile} --data-uri`)
    if (!markup && wants.has('svg')) fail(`"${key}" is drawn by an svg element (or an embed's view), which needs raw svg markup, and ${assetFile} would go in as a data URI`, ext === 'svg' ? `Leave out --data-uri: node splice.mjs ${file} --asset ${key} ${assetFile}` : 'Pass a .svg file for this key, or point an image element at another key for this picture.')
    write({ ...old, assets: { ...assets, [key]: value } })
    console.log(JSON.stringify({ written: file, asset: key, replaced, form: markup ? 'svg markup' : 'data URI', bytes: value.length, usedBy,
      ...(usedBy.length ? {} : { note: `nothing in the deck names "${key}" yet: point an element at it (an svg element's "asset": "${key}", or an image's "src": "asset:${key}"), or the app's next save drops it` }) }))
    process.exit(0)
  }
  let doc
  try { doc = JSON.parse(readText(json)) } catch (e) { fail(`${json} is not JSON (${e.message})`, 'Write one JSON document to the file: no code fences, comments or trailing commas.') }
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
