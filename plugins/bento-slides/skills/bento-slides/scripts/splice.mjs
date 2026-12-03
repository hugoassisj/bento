// node splice.mjs deck.bento.html doc.json   (-h, --help)
// Writes the FULL document in doc.json into the deck's block. The deck's own
// collab and docId are kept whatever doc.json says; its assets are put back
// when doc.json has no "assets" key. Escapes every "<", keeps the assets map
// on the last line, and leaves the rest of the file byte for byte. On failure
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
const [file, json] = args
if (!file || !json) fail('splice.mjs needs the deck and the document', 'Run: node splice.mjs deck.bento.html doc.json', 2)
for (const f of [file, json]) if (!existsSync(f)) fail(`${f} does not exist`, 'Pass the deck\'s .bento.html and the JSON file you wrote.')
const html = readFileSync(file, 'utf8')
const block = /(<script[^>]*\bid="bento-doc"[^>]*>)([\s\S]*?)<\/script>/.exec(html)
if (!block) fail(`${file} has no #bento-doc block: it is not a bento file`, 'Pass a .bento.html deck, or copy the app the skill bundles (assets/Bento_Slides.bento.html).')
let old = {}
try { old = block[2].trim() ? JSON.parse(block[2]) : {} } catch (e) {
  fail(`the deck's #bento-doc block is not JSON (${e.message}): writing over it would lose its collab and docId`, 'Do not write into this file: ask the user for an intact copy of the deck.')
}
if (old && old.format === 'bento/enc') fail('the deck is password-protected: it cannot be edited as JSON', 'Ask the user to open it and remove the password first.')
if (old && old.format && old.format !== 'bento/slides') fail(`the deck is a ${old.format} document, not bento/slides`, 'This skill is for bento/slides decks only.')
let doc
try { doc = JSON.parse(readFileSync(json, 'utf8')) } catch (e) { fail(`${json} is not JSON (${e.message})`, 'Write one JSON document to the file: no code fences, comments or trailing commas.') }
if (doc && doc.compact) fail(`${json} is a compact document: the file always holds the full form`, 'Load it through the app instead: node drive.cjs deck.bento.html doc.json (or window.bento.loadDoc).')
if (!doc || typeof doc !== 'object' || doc.format !== 'bento/slides' || !Array.isArray(doc.slides) || !doc.slides.length) {
  fail(`${json} is not a full bento/slides document`, 'Write an object with "format": "bento/slides" and a non-empty "slides" array, every element with its full key set.')
}
delete doc.collab
if (old.collab) doc.collab = old.collab
if (old.docId) doc.docId = old.docId
if (!('assets' in doc) && old.assets) doc.assets = old.assets
const { assets, ...rest } = doc
let text = JSON.stringify(rest)
if (assets !== undefined) text = `${text.slice(0, -1)},\n"assets":${JSON.stringify(assets)}}`
text = text.replace(/</g, '\\u003c')
const start = block.index + block[1].length
writeFileSync(file, `${html.slice(0, start)}\n${text}\n${html.slice(start + block[2].length)}`)
