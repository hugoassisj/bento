// node splice.mjs deck.bento.html doc.json   (-h, --help)
// Writes the FULL document in doc.json into the deck's block. The deck's own
// collab and docId are kept whatever doc.json says; its assets are put back
// when doc.json has no "assets" key. Escapes every "<", keeps the assets map
// on the last line, and leaves the rest of the file byte for byte.
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const [file, json] = process.argv.slice(2)
if (!file || !json || file === '-h' || file === '--help') {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('// SPDX')[0].trim())
  process.exit(file === '-h' || file === '--help' ? 0 : 2)
}
const html = readFileSync(file, 'utf8')
const block = /(<script[^>]*\bid="bento-doc"[^>]*>)([\s\S]*?)<\/script>/.exec(html)
if (!block) throw new Error('no #bento-doc block: not a bento file')
const old = block[2].trim() ? JSON.parse(block[2]) : {}
if (old.format === 'bento/enc') throw new Error('password-protected deck: it cannot be edited as JSON')
const doc = JSON.parse(readFileSync(json, 'utf8'))
if (doc.compact || doc.format !== 'bento/slides' || !doc.slides?.length) {
  throw new Error('not a full bento/slides document (a compact one goes in through the app: loadDoc or Replace from JSON)')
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
