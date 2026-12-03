// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// The skill's browser script, run as an agent runs it.
//
// references/app.md in the bento-slides skill carries drive.cjs: one call that
// opens a deck with the app's network off, loads a document, prints the load
// report and findings, writes a picture per slide and saves the deck. This rig
// extracts that script verbatim and runs it against the built shell:
//
//   - `--help` prints the usage;
//   - deck + pictures, no document (arguments go by kind, so none is empty),
//     the deck in a folder whose name has a `#`: one picture per slide in the
//     show plus one contact sheet, the deck left byte for byte;
//   - a compact document built from the skill's own examples, the arguments
//     in another order: nothing dropped, no error finding, the deck saved,
//     and the saved deck reopens with the same findings;
//   - the starter deck with two slides added by a document that has no
//     `assets` key (as the skill says to parse): its 7 assets are kept, as
//     splice.mjs keeps them; a new deck written into the empty app inherits
//     nothing from the app's own starter deck.
//
// drive.cjs itself aborts every http(s) request, closes every socket and turns
// the app's offline switch on; the rig adds no network of its own.
//
// Run: (cd slides && npm run build:single) && node scripts/test-skill-scripts-browser.mjs
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

let checks = 0
let failures = 0
function ok(cond, msg) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const REFS = join(root, 'plugins/bento-slides/skills/bento-slides/references')
const shell = join(root, 'slides/dist-single/Bento_Slides.bento.html')
const fence = (file, lang) => [...readFileSync(join(REFS, file), 'utf8').matchAll(new RegExp('```' + lang + '\\n([\\s\\S]*?)```', 'g'))].map((m) => m[1])
const drive = fence('app.md', 'js').find((c) => c.startsWith('// node drive.cjs'))
ok(!!drive, 'app.md carries drive.cjs')

// drive.cjs requires playwright by name; CI installs it outside the repo
const pw = process.env.PLAYWRIGHT_MODULE
const nodePath = [pw ? pw.replace(/[\\/]playwright[\\/][^\\/]+$/, '') : '', process.env.NODE_PATH ?? ''].filter(Boolean).join(':')
const dir = mkdtempSync(join(tmpdir(), 'skill-scripts-'))
const run = (...args) => spawnSync(process.execPath, [join(dir, 'drive.cjs'), ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_PATH: nodePath }, timeout: 120000 })
const report = (r) => { try { return JSON.parse(r.stdout) } catch { return null } }
try {
  writeFileSync(join(dir, 'drive.cjs'), drive)
  const help = run('--help')
  ok(help.status === 0 && /drive\.cjs deck\.bento\.html \[doc\.json\] \[shots-dir\]/.test(help.stdout), '--help prints the usage')
  ok(run('-h').status === 0, '-h prints it too')

  console.log('\na deck and a pictures folder, no document\n')
  mkdirSync(join(dir, 'q#4'))
  const deck = join(dir, 'q#4', 'deck.bento.html')
  copyFileSync(shell, deck)
  const look = run(deck, 'shots')
  const r1 = report(look)
  ok(look.status === 0 && !!r1, `runs with no document argument${look.stderr ? ` (${look.stderr.trim().slice(0, 200)})` : ''}`)
  const pngs = (d) => { try { return readdirSync(join(dir, d)).filter((f) => /^slide-\d+\.png$/.test(f)) } catch { return [] } }
  ok(pngs('shots').length >= 10, `one picture per slide in the show (${pngs('shots').length}, ${r1?.shots})`)
  const sheet = r1?.sheet ? readFileSync(join(dir, r1.sheet)) : Buffer.alloc(0)
  ok(r1?.sheet === join('shots', 'sheet.png') && sheet.subarray(1, 4).toString() === 'PNG' && sheet.readUInt32BE(16) > 1200, `one contact sheet, its path in the report (${r1?.sheet}, ${sheet.length ? sheet.readUInt32BE(16) + '×' + sheet.readUInt32BE(20) : 'none'})`)
  ok(r1 && (r1.shots === 'editor view' || r1.shots === 'slides'), 'the report says which kind of picture it wrote')
  ok(readFileSync(deck).equals(readFileSync(shell)), 'without a document the deck is left byte for byte')
  ok(r1 && !('load' in r1) && typeof r1.counts?.error === 'number', 'the report has findings and no load section')

  console.log('\na compact document from the skill\'s own examples, arguments reordered\n')
  const motion = JSON.parse(fence('motion.md', 'json')[0])
  const [chart, table] = fence('data.md', 'json').map((j) => JSON.parse(j))
  const doc = { ...motion, title: 'Skill examples', slides: [...motion.slides, { id: 's3', elements: [chart] }, { id: 's4', elements: [table] }] }
  writeFileSync(join(dir, 'doc.json'), JSON.stringify(doc))
  const load = run('shots2', 'doc.json', deck)
  const r2 = report(load)
  ok(load.status === 0 && !!r2, `loads the document${load.stderr ? ` (${load.stderr.trim().slice(0, 200)})` : ''}`)
  ok(r2 && Array.isArray(r2.load?.dropped) && r2.load.dropped.length === 0, `nothing dropped (${JSON.stringify(r2?.load?.dropped)})`)
  ok(r2 && r2.counts.error === 0 && r2.counts.warning === 0, `no error or warning finding (${JSON.stringify(r2?.counts)}: ${(r2?.findings ?? []).join('; ').slice(0, 300)})`)
  ok(pngs('shots2').length === 4, `four pictures for four slides (${pngs('shots2').length})`)
  const saved = readFileSync(deck, 'utf8')
  const block = /<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(saved)?.[1] ?? ''
  let back = null
  try { back = JSON.parse(block) } catch { /* reported below */ }
  ok(back?.title === 'Skill examples' && back.slides.length === 4 && !('compact' in back), 'the deck is saved with the full document')
  ok(!block.includes('<'), 'the saved block escapes every <')
  const again = report(run(deck))
  ok(again && JSON.stringify(again.counts) === JSON.stringify(r2?.counts), 'the saved deck reopens with the same findings')

  console.log('\nthe starter deck: a document without assets keeps the deck\'s pictures (round 2, finding 2)\n')
  // The skill says to parse a deck without its assets map; drive.cjs must put
  // the deck's own back when doc.json has none, exactly as splice.mjs does.
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const browser = await chromium.launch()
  let starterFile = '', starterDoc = null
  try {
    const ctx = await browser.newContext()
    await ctx.addInitScript(() => localStorage.setItem('bento-offline', 'on'))
    if (ctx.routeWebSocket) await ctx.routeWebSocket(/.*/, (ws) => ws.close())
    await ctx.route(/^https?:/, (r) => r.abort())
    const page = await ctx.newPage()
    await page.goto(pathToFileURL(shell).href)
    await page.waitForFunction(() => window.bento && window.bento.read)
    starterFile = await page.evaluate(() => window.bento.serialize())
    starterDoc = await page.evaluate(() => window.bento.read())
  } finally { await browser.close() }
  const starter = join(dir, 'Starter.bento.html')
  writeFileSync(starter, starterFile)
  const assetsIn = Object.keys(starterDoc?.assets ?? {})
  ok(assetsIn.length === 7, `the starter deck carries 7 assets (${assetsIn.length})`)
  const edit = JSON.parse(JSON.stringify(starterDoc))
  delete edit.assets
  const usesAsset = (e) => typeof e.asset === 'string' || (typeof e.src === 'string' && e.src.startsWith('asset:'))
  const pictured = edit.slides.find((sl) => sl.elements.some(usesAsset))
  for (const n of [1, 2]) edit.slides.push({ ...JSON.parse(JSON.stringify(pictured)), id: `added-${n}` })
  writeFileSync(join(dir, 'starter-edit.json'), JSON.stringify(edit))
  const kept = run(starter, 'starter-edit.json')
  const r3 = report(kept)
  const savedStarter = JSON.parse(/<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(starter, 'utf8'))?.[1] || '{}')
  const assetsOut = Object.keys(savedStarter.assets ?? {})
  ok(kept.status === 0 && savedStarter.slides?.length === starterDoc.slides.length + 2, `two slides added and saved (${savedStarter.slides?.length})${kept.stderr ? ` (${kept.stderr.trim().slice(0, 200)})` : ''}`)
  ok(assetsOut.length === 7 && assetsIn.every((k) => savedStarter.assets[k] === starterDoc.assets[k]), `7 assets in, 7 out, byte for byte (${assetsOut.length} out)`)
  ok(r3?.assetsKept === 7, `the report says the deck's assets were kept (assetsKept ${r3?.assetsKept})`)
  ok(!JSON.stringify(r3?.findings ?? []).includes('missing-asset'), 'no picture reference is left dangling (no missing-asset finding)')
  // an empty app's block has no assets, so nothing is handed on from its starter deck
  const fresh = join(dir, 'Fresh.bento.html')
  copyFileSync(shell, fresh)
  writeFileSync(join(dir, 'fresh.json'), JSON.stringify({ format: 'bento/slides', compact: true, slides: [{ id: 'one', elements: [{ type: 'text', x: 96, y: 96, w: 600, html: 'New' }] }] }))
  const fr = report(run(fresh, 'fresh.json'))
  const savedFresh = JSON.parse(/<script[^>]*\bid="bento-doc"[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(fresh, 'utf8'))?.[1] || '{}')
  ok(!!fr && !('assetsKept' in fr) && Object.keys(savedFresh.assets ?? {}).length === 0, `a new deck written into the empty app carries no assets (${Object.keys(savedFresh.assets ?? {}).length})`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
