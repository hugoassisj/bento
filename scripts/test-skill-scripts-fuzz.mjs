// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// The skill's scripts never answer a deck with a stack trace.
//
//     node scripts/test-skill-scripts-fuzz.mjs [count] [seed]
//     FUZZ_COUNT=200 node scripts/test-skill-scripts-fuzz.mjs   (the sweep's depth)
//
// The bento-slides skill's scripts (inspect.mjs, splice.mjs, drive.cjs) read
// whatever an agent hands them. A deck the app opens can still hold shapes
// the format does not have (a null element, a null token, a layouts entry
// without elements, a block that is JSON null), and every such path must end
// in a result or in one line of JSON, {"error", "fix"}, never in a Node stack
// trace (FU-63 review round 1, finding 3).
//
// Rows: the curated cases the review found, each run through all three
// scripts with the problem named; then a seeded fuzzer that mutates a small
// deck (one to three values set to null, [], {}, "", 0, -1, "x", true, or
// removed) and runs every variant through inspect (outline and --slide 1),
// splice (as the deck, and as the document) and drive.cjs. drive.cjs runs with
// no browser package reachable, so it stops after its own checks with
// {"error", "fix"}: this rig starts no browser. Last, the two checks drive.cjs
// runs on what the agent wrote (doc.json, the block's theme) take the same
// fuzzed documents in this process.

import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir, availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const DIR = join(root, 'plugins/bento-slides/skills/bento-slides/scripts')
// four variants in the quick check keep it near a second idle and under 5 s on a busy machine; the sweep runs more (scripts/lib/test-tiers.mjs)
const COUNT = Number(process.argv[2] ?? process.env.FUZZ_COUNT ?? 4)
let seed = Number(process.argv[3] ?? 20261203)
let checks = 0
let failures = 0
function ok(cond, msg) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
const pick = (a) => a[Math.floor(rnd() * a.length)]
const T = (id, o = {}) => ({ id, type: 'text', x: 96, y: 96, w: 400, h: 60, html: id, fontSize: 24, fontWeight: 400, color: '#111111', align: 'left', valign: 'top', lineHeight: 1.2, rotation: 0, opacity: 1, ...o })
const base = () => ({ format: 'bento/slides', title: 't', size: { width: 1280, height: 720 }, docId: 'd1', collab: { room: 'fixture', key: 'FIXTURE' },
  theme: { background: '#FFFFFF', color: '#111111', accent: '#F7A600', fontFamily: 'x', palette: { accent2: '#123456' }, chartPalette: ['#F7A600'],
    tokens: { modes: ['light', 'dark'], mode: 'light', set: { ink: { type: 'color', values: { light: '#111111', dark: '#EEEEEE' } } } } },
  fonts: [{ family: 'F', asset: 'builtin:fraunces-900', weight: '900' }],
  layouts: [{ id: 'L', name: 'L', background: '#FFFFFF', transition: 'fade', notes: '', elements: [T('lt', { role: 'title' })] }],
  slides: [{ id: 's1', background: '#FFFFFF', transition: 'none', notes: '', elements: [T('a', { themeRefs: { color: '$ink' }, fx: { step: 1 } }),
    { id: 'f', type: 'shape', shape: 'rect', x: 0, y: 0, w: 500, h: 200, fill: '#EEEEEE', stroke: 'none', strokeWidth: 0, radius: 0, rotation: 0, opacity: 1, layout: { dir: 'row', gap: 8, pad: [0, 0, 0, 0] } },
    T('c', { parentId: 'f', groupId: 'g', component: { id: 'cmp', key: 'k0', main: true } }), { id: 'v', type: 'svg', x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1, asset: 'logo' }] },
  { id: 's2', background: '#000000', transition: 'morph', notes: '', stateOf: 's1', elements: [T('a')] }],
  assets: { logo: '<svg xmlns="http://www.w3.org/2000/svg"/>' } })
const VALUES = [null, [], {}, '', 0, -1, 'x', true, '__delete__', [null], { a: null }, { toString: 1 }]
function mutate(doc, values = VALUES) {
  const paths = []
  const walk = (v, p) => { paths.push(p); if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], [...p, k]) }
  walk(doc, [])
  for (let i = 1 + Math.floor(rnd() * 3); i > 0; i--) {
    const p = pick(paths.filter((q) => q.length))
    let o = doc
    for (const k of p.slice(0, -1)) o = o && typeof o === 'object' ? o[k] : undefined
    if (!o || typeof o !== 'object') continue
    const v = pick(values), k = p[p.length - 1]
    if (v === '__delete__') { if (Array.isArray(o)) o.splice(Number(k), 1); else delete o[k] } else o[k] = JSON.parse(JSON.stringify(v))
  }
  return doc
}

const work = mkdtempSync(join(tmpdir(), 'skill-fuzz-'))
const wrap = (j) => `<html><script type="application/bento+json" id="bento-doc">${j === undefined ? '' : JSON.stringify(j).replace(/</g, '\\u003c')}</script></html>`
const put = (f, text) => { writeFileSync(join(work, f), text); return f }
put('doc.json', JSON.stringify((({ collab, ...d }) => d)(base())))
// no browser package reachable from here: drive.cjs ends after its own checks
const env = { ...process.env, NODE_PATH: '', HOME: work }
delete env.MARGIN
delete env.TIMEOUT
const run = (script, args, extra = {}) => new Promise((done) => {
  const c = spawn(process.execPath, [join(DIR, script), ...args], { cwd: work, env: { ...env, ...extra } })
  let out = '', err = ''
  c.stdout.on('data', (d) => { out += d }); c.stderr.on('data', (d) => { err += d })
  c.on('close', (status) => done({ script, args, status, out, err }))
})
/** A result: exit 0 with JSON or nothing on stdout, or exit 1/2 with one {error, fix} line. */
function verdict(r) {
  if (r.status === 0) {
    if (r.script === 'drive.cjs') return 'drive.cjs finished without a browser'
    if (r.err !== '') return `exit 0 with stderr: ${r.err.slice(0, 120)}`
    if (r.out === '') return ''
    try { JSON.parse(r.out); return '' } catch { return `exit 0 with non-JSON output: ${r.out.slice(0, 120)}` }
  }
  if (/\n\s+at /.test(r.err)) return `a stack trace: ${r.err.split('\n').slice(0, 2).join(' | ').slice(0, 200)}`
  try {
    const e = JSON.parse(r.err.trim())
    return (r.status === 1 || r.status === 2) && typeof e.error === 'string' && e.error && typeof e.fix === 'string' && e.fix.length > 10 ? '' : `exit ${r.status}, ${r.err.slice(0, 120)}`
  } catch { return `exit ${r.status}, not JSON: ${r.err.slice(0, 160)}` }
}
const parsed = (s) => { try { return JSON.parse(s) } catch { return null } }

try {
  console.log('the cases the review found, named\n')
  const b = base()
  const nullEl = base(); nullEl.slides[0].elements.unshift(null)
  const nullTok = base(); nullTok.theme.tokens.set.ink = null
  const noLayoutEls = base(); delete noLayoutEls.layouts[0].elements
  const numHtml = base(); numHtml.slides[0].elements[0].html = 7
  put('null-element.bento.html', wrap(nullEl)); put('null-token.bento.html', wrap(nullTok)); put('layout-no-elements.bento.html', wrap(noLayoutEls))
  put('null-block.bento.html', wrap(null)); put('number-html.bento.html', wrap(numHtml)); put('compact.bento.html', wrap({ ...b, compact: true }))
  put('null-block-splice.bento.html', wrap(null))
  put('bad-layouts.json', JSON.stringify({ ...JSON.parse(readFileSync(join(work, 'doc.json'), 'utf8')), layouts: [{ id: 'L' }] }))
  put('target.bento.html', wrap(b))
  const ins = (f, extra = []) => run('inspect.mjs', [f, ...extra])
  // every run at once: each reads or writes a file of its own
  const [r1, r2, r3, r4, r5, r6, r7, r8, icRun, dcRun] = await Promise.all([ins('null-element.bento.html'), ins('null-token.bento.html'), ins('layout-no-elements.bento.html'),
    ins('null-block.bento.html'), ins('number-html.bento.html', ['--slide', '1']), run('splice.mjs', ['null-block-splice.bento.html', 'doc.json']),
    run('splice.mjs', ['target.bento.html', 'bad-layouts.json']), run('drive.cjs', ['layout-no-elements.bento.html']), ins('compact.bento.html'), run('drive.cjs', ['compact.bento.html'])])
  ok(r1.status === 0 && (parsed(r1.out)?.problems ?? []).some((p) => /slides\[0\]\.elements\[0\] is null, not an object: the app drops it/.test(p)), `inspect: a null element is listed under problems and the outline still comes (${parsed(r1.out)?.problems?.[0] ?? r1.err.slice(0, 100)})`)
  ok(r2.status === 0 && (parsed(r2.out)?.problems ?? []).some((p) => /theme\.tokens\.set\["ink"\] is null, not a token/.test(p)), 'inspect: a null token is listed under problems')
  ok(r3.status === 0 && (parsed(r3.out)?.problems ?? []).some((p) => /layouts\[0\] \("L"\) has no "elements" array: the app does not open a deck like this/.test(p)), 'inspect: a layouts entry without elements is listed, with the warning that the app does not open it')
  ok(r4.status === 1 && /the #bento-doc block holds null, not a document/.test(parsed(r4.err)?.error ?? ''), `inspect: a block holding null is named (${parsed(r4.err)?.error ?? r4.err.slice(0, 80)})`)
  ok(r5.status === 0 && verdict(r5) === '', 'inspect --slide: a text box whose html is a number reads as empty text')
  ok(r6.status === 0 && parsed(/<script[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(join(work, 'null-block-splice.bento.html'), 'utf8'))[1])?.slides?.length === 2, 'splice: a block holding null takes the document, as the empty app would')
  ok(r7.status === 1 && /layouts\[0\] has no "elements" array: the app does not open a deck like this/.test(parsed(r7.err)?.error ?? ''), 'splice: a document whose layouts entry has no elements is refused, the deck left as it was')
  ok(r8.status === 1 && /layouts\[0\] has no "elements" array: the app does not open a deck like this/.test(parsed(r8.err)?.error ?? ''), `drive: a layouts entry without elements is named before a browser starts (${parsed(r8.err)?.error ?? r8.err.slice(0, 80)})`)
  // finding 4: inspect's advice for a compact block is drive's
  const ic = parsed(icRun.err), dc = parsed(dcRun.err)
  ok(!!ic && !!dc && /copy the empty app \(assets\/Bento_Slides\.bento\.html\)/.test(ic.fix) && /copy the empty app \(assets\/Bento_Slides\.bento\.html\)/.test(dc.fix) && !/drive\.cjs deck\.bento\.html doc\.json/.test(ic.fix), `inspect and drive give the same advice for a compact block (${ic?.fix?.slice(0, 80)})`)

  console.log('\nthe cases the second review found, named (FU-63 round 2, findings 2 and 3)\n')
  mkdirSync(join(work, 'adir.bento.html'))
  const fmtObj = base(); fmtObj.format = { toString: 1 }
  put('format-object.bento.html', wrap(fmtObj)); put('asset-target.bento.html', wrap(b)); put('mark.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')
  const named = [
    ['inspect.mjs', ['adir.bento.html'], /^adir\.bento\.html is a directory, not a file$/], ['splice.mjs', ['adir.bento.html', 'doc.json'], /^adir\.bento\.html is a directory, not a file$/],
    ['splice.mjs', ['target.bento.html', 'adir.bento.html'], /^adir\.bento\.html is a directory, not a file$/], ['drive.cjs', ['adir.bento.html'], /^adir\.bento\.html is a directory, not a file$/],
    ['inspect.mjs', ['format-object.bento.html'], /"format" is \{"toString":1\}, not a string/], ['splice.mjs', ['format-object.bento.html', 'doc.json'], /"format" is \{"toString":1\}, not a string/],
    ['drive.cjs', ['format-object.bento.html'], /"format" is \{"toString":1\}, not a string/],
    ['splice.mjs', ['asset-target.bento.html', '--asset', '__proto__', 'mark.svg'], /"__proto__" is not usable as an asset key: the app drops it/],
  ]
  const namedRuns = await Promise.all(named.map(([s, a]) => run(s, a)))
  named.forEach(([s, a, want], i) => { const r = namedRuns[i]; ok(r.status === 1 && verdict(r) === '' && want.test(parsed(r.err)?.error ?? ''), `${s} ${a.join(' ')}: one {error, fix} naming it (${(parsed(r.err)?.error ?? r.err).slice(0, 90)})`) })
  // an object with its own "toString" key where a string or number belongs, at every spot inspect writes into text
  const odd = base(), O = { toString: 1 }
  odd.slides[0].elements[0].themeRefs.color = O; odd.slides[0].elements[2].component.id = O; odd.slides[0].elements[2].groupId = [O]; odd.slides[0].elements[2].x = O; odd.size.width = O
  put('to-string.bento.html', wrap(odd))
  const [o1, o2] = await Promise.all([run('inspect.mjs', ['to-string.bento.html']), run('inspect.mjs', ['to-string.bento.html', '--slide', '1'])])
  ok(o1.status === 0 && o2.status === 0 && verdict(o1) === '' && verdict(o2) === '' && /"component":"\{\\"toString\\":1\} main"/.test(o2.out), `inspect reads {"toString": 1} in a ref, a component id, a group, a box and the size as data, not as text to convert (${(o2.out || o2.err).slice(0, 80)})`)
  const [before, after] = await Promise.all([run('splice.mjs', ['asset-target.bento.html', '--data-uri', '--asset', 'pic', 'mark.svg']), run('splice.mjs', ['target.bento.html', '--asset', 'pic', 'mark.svg', '--data-uri'])])
  const rb = parsed(before.out), ra = parsed(after.out)
  ok(before.status === 0 && after.status === 0 && rb?.asset === 'pic' && ra?.asset === 'pic' && rb.form === 'data URI' && ra.form === 'data URI' && rb.replaced === false && /the app's next save drops it/.test(rb.note ?? ''), `--data-uri before or after the key; a key the map lacks is not "replaced", and an unused one gets the note (${before.out.slice(0, 80) || before.err.slice(0, 80)})`)

  // ---- runs that need no app code, moved here from test-skill-package.ts to keep that rig quick (FU-78) ----
  console.log('\nthe package rig\'s script runs: drive.cjs arguments, -h and MARGIN, refusals, every script\'s {error, fix}\n')
  const driveJs = readFileSync(join(DIR, 'drive.cjs'), 'utf8')
  const nodeRun = (args, opts = {}) => new Promise((done) => {
    const c = spawn(process.execPath, args, { cwd: opts.cwd, env: opts.env ?? process.env })
    let stdout = '', stderr = ''
    c.stdout.on('data', (d) => { stdout += d }); c.stderr.on('data', (d) => { stderr += d })
    c.on('close', (status) => done({ status, stdout, stderr }))
  })
  await Promise.all([(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skill-drive-args-'))
  try {
    writeFileSync(join(dir, 'drive.cjs'), driveJs)
    const env = { ...process.env, NODE_PATH: '' }
    const [help, none] = await Promise.all([nodeRun([join(dir, 'drive.cjs'), '--help'], { env }), nodeRun([join(dir, 'drive.cjs'), 'doc.json', 'shots'], { env })])
    ok(help.status === 0 && /any order/.test(help.stdout), '`drive.cjs --help` prints the usage and needs no browser package')
    ok(none.status === 2 && /no \.bento\.html/.test(none.stderr), 'without a deck it stops with exit 2 before loading a browser')
  } finally { rmSync(dir, { recursive: true, force: true }) }
  })(), (async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skill-drive-r1-'))
  try {
    writeFileSync(join(dir, 'drive.cjs'), driveJs)
    const env = { ...process.env, NODE_PATH: '' }
    const [h, bad] = await Promise.all([nodeRun([join(dir, 'drive.cjs'), '-h'], { env }), nodeRun([join(dir, 'drive.cjs'), 'deck.bento.html'], { env: { ...env, MARGIN: 'wide' } })])
    ok(h.status === 0, '`drive.cjs -h` prints the usage')
    ok(bad.status === 2 && /MARGIN must be a number/.test(bad.stderr), 'a MARGIN that is not a number stops with exit 2')
  } finally { rmSync(dir, { recursive: true, force: true }) }
  })(), (async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skill-drive-refuse-'))
  try {
    const put = (f, body) => { writeFileSync(join(dir, f), body); return f }
    const wrap = (j) => `<html><script type="application/bento+json" id="bento-doc">${JSON.stringify(j)}</script></html>`
    const env = { ...process.env, NODE_PATH: '' }
    const refuse = async (args) => { const r = await nodeRun([join(DIR, 'drive.cjs'), ...args], { cwd: dir, env }); let e = null; try { e = JSON.parse(r.stderr) } catch { /* below */ } return { status: r.status, e } }
    const cases = [
      ['a password-protected deck', [put('enc.bento.html', wrap({ format: 'bento/enc', v: 1 }))], /password-protected/],
      ['another app\'s document', [put('sp.bento.html', wrap({ format: 'bento/spaces', pages: [] }))], /bento\/spaces document/],
      ['a read-only player file', [put('ro.bento.html', wrap({ format: 'bento/slides', readonly: true, slides: [{ id: 's', elements: [] }] }))], /read-only player/],
      ['a file with no document block', [put('none.html', '<html></html>')], /no #bento-doc block/],
      ['a doc.json that is not JSON', [put('ok.bento.html', wrap({ format: 'bento/slides', slides: [{ id: 's', elements: [] }] })), put('bad.json', '```json\n{}\n```')], /is not JSON/],
    ]
    const refusals = await Promise.all(cases.map(([, args]) => refuse(args)))
    for (const [i, [what, , msg]] of cases.entries()) {
      const r = refusals[i]
      ok(r.status === 1 && msg.test(r.e?.error ?? '') && typeof r.e?.fix === 'string' && r.e.fix.length > 10, `${what}: refused with its reason and a fix (${r.e?.error ?? r.status})`)
    }
    ok(readFileSync(join(dir, 'ok.bento.html'), 'utf8') === wrap({ format: 'bento/slides', slides: [{ id: 's', elements: [] }] }), '…and the deck is left as it was')
  } finally { rmSync(dir, { recursive: true, force: true }) }
  })(), (async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skill-errors-'))
  try {
    const put = (f, body) => { writeFileSync(join(dir, f), body); return f }
    const wrap = (inner) => `<html><script type="application/bento+json" id="bento-doc">${inner}</script></html>`
    const full = JSON.stringify({ format: 'bento/slides', slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: [] }] })
    put('ok.bento.html', wrap(full)); put('doc.json', full)
    put('none.html', '<html></html>'); put('broken.bento.html', wrap('{"format": "bento/slides", "slides": [')); put('enc.bento.html', wrap('{"format":"bento/enc","v":1}'))
    put('compact.bento.html', wrap('{"compact":true,"format":"bento/slides","slides":[{"elements":[{"role":"title","md":"x"}]}]}')); put('spaces.bento.html', wrap('{"format":"bento/spaces","pages":[]}'))
    put('compact.json', '{"compact":true,"slides":[{"elements":[]}]}'); put('fenced.json', '```json\n{}\n```'); put('nodoc.json', '{"slides":[]}')
    const snapshot = () => readdirSync(dir).map((f) => `${f}:${readFileSync(join(dir, f), 'utf8')}`).join('\n')
    const before = snapshot()
    const env = { ...process.env, NODE_PATH: '', MARGIN: undefined }
    const cases = [
      ['inspect.mjs', [], 2, /no deck given/], ['inspect.mjs', ['nope.bento.html'], 1, /does not exist/], ['inspect.mjs', ['none.html'], 1, /no #bento-doc block/],
      ['inspect.mjs', ['broken.bento.html'], 1, /block is not JSON/], ['inspect.mjs', ['enc.bento.html'], 1, /password-protected/], ['inspect.mjs', ['spaces.bento.html'], 1, /bento\/spaces document/],
      ['inspect.mjs', ['compact.bento.html'], 1, /compact document/], ['inspect.mjs', ['ok.bento.html', '--slide', '9'], 1, /no slide 9/],
      ['splice.mjs', ['ok.bento.html'], 2, /needs the deck and the document/], ['splice.mjs', ['nope.bento.html', 'doc.json'], 1, /does not exist/], ['splice.mjs', ['ok.bento.html', 'nope.json'], 1, /does not exist/],
      ['splice.mjs', ['none.html', 'doc.json'], 1, /no #bento-doc block/], ['splice.mjs', ['broken.bento.html', 'doc.json'], 1, /block is not JSON/], ['splice.mjs', ['enc.bento.html', 'doc.json'], 1, /password-protected/],
      ['splice.mjs', ['spaces.bento.html', 'doc.json'], 1, /bento\/spaces document/], ['splice.mjs', ['ok.bento.html', 'compact.json'], 1, /compact document/],
      ['splice.mjs', ['ok.bento.html', 'fenced.json'], 1, /is not JSON/], ['splice.mjs', ['ok.bento.html', 'nodoc.json'], 1, /not a full bento\/slides document/],
      ['drive.cjs', [], 2, /no \.bento\.html given/], ['drive.cjs', ['doc.json', 'shots'], 2, /no \.bento\.html given/], ['drive.cjs', ['nope.bento.html'], 1, /does not exist/],
      ['drive.cjs', ['ok.bento.html', 'nope.json'], 1, /does not exist/], ['drive.cjs', ['ok.bento.html'], 2, /MARGIN must be a number/, { MARGIN: 'wide' }],
      ['drive.cjs', ['broken.bento.html', 'doc.json'], 1, /block is not JSON/], ['drive.cjs', ['compact.bento.html'], 1, /compact document/],
    ]
    const runAsync = (script, args, extra) => new Promise((done) => {
      const c = spawn(process.execPath, [join(DIR, script), ...args], { cwd: dir, env: { ...env, ...(extra ?? {}) } })
      let stdout = '', stderr = ''
      c.stdout.on('data', (d) => { stdout += d }); c.stderr.on('data', (d) => { stderr += d })
      c.on('close', (status) => done({ status, stdout, stderr }))
    })
    const results = await Promise.all(cases.map(([script, args, , , extra]) => runAsync(script, args, extra)))
    for (const [k, [script, args, code, msg]] of cases.entries()) {
      const r = results[k]
      let e = null
      try { e = JSON.parse(r.stderr.trim()) } catch { /* below */ }
      ok(r.status === code && !!e && msg.test(e.error) && typeof e.fix === 'string' && e.fix.length > 10 && !/\n\s+at /.test(r.stderr) && r.stdout === '', `${script} ${args.join(' ') || '(no arguments)'}: exit ${code}, {error, fix} (${e?.error ?? r.stderr.trim().split('\n')[0].slice(0, 80)})`)
    }
    ok(snapshot() === before, 'no file was changed by any of them')
  } finally { rmSync(dir, { recursive: true, force: true }) }
  })()])

  console.log('\nTIMEOUT at its extremes: one usage line, never a warning (FU-78)\n')
  // a browser wait is a 32-bit count of milliseconds: past 2,147,483 s Node prints a TimeoutOverflowWarning and waits 1 ms
  const bad = ['Infinity', '-Infinity', '3000000', '1e9', '2147484', '2147483.5', '1e400', 'NaN', '', 'abc', '0', '-1', '1e-400', '30s']
  const timeouts = await Promise.all([...bad, '2147483', ' 90 '].map((t) => run('drive.cjs', ['missing.bento.html'], { TIMEOUT: t })))
  bad.forEach((t, i) => { const r = timeouts[i], e = parsed(r.err.trim())
    ok(r.status === 2 && verdict(r) === '' && r.err.trim().split('\n').length === 1 && !/Warning/.test(r.err) && /^TIMEOUT must be a number of seconds above 0 and at most 2147483, not "/.test(e?.error ?? '') && /TIMEOUT=90/.test(e?.fix ?? ''),
      `TIMEOUT=${JSON.stringify(t)}: one usage {error, fix}, exit 2, no warning (${(e?.error ?? r.err).slice(0, 90)})`) })
  for (const [t, r] of [['2147483', timeouts[bad.length]], [' 90 ', timeouts[bad.length + 1]]]) {
    ok(r.status === 1 && /missing\.bento\.html does not exist/.test(parsed(r.err.trim())?.error ?? '') && !/Warning/.test(r.err), `TIMEOUT=${JSON.stringify(t)} is taken: drive.cjs goes on to the deck (${(parsed(r.err.trim())?.error ?? r.err).slice(0, 60)})`)
  }

  console.log(`\nfuzzed decks (${COUNT} variants, seed ${process.argv[3] ?? 20261203})\n`)
  const jobs = []
  for (let i = 0; i < COUNT; i++) {
    const doc = mutate(base())
    put(`d${i}.bento.html`, wrap(doc)); put(`s${i}.bento.html`, wrap(doc)); put(`m${i}.json`, JSON.stringify(doc))
    jobs.push(['inspect.mjs', [`d${i}.bento.html`]], ['inspect.mjs', [`d${i}.bento.html`, '--slide', '1']], ['splice.mjs', [`s${i}.bento.html`, 'doc.json']], ['splice.mjs', [`d${i}.bento.html`, `m${i}.json`]], ['drive.cjs', [`d${i}.bento.html`]])
  }
  const results = []
  const lanes = Math.max(4, availableParallelism())
  for (let i = 0; i < jobs.length; i += lanes) results.push(...await Promise.all(jobs.slice(i, i + lanes).map(([s, a]) => run(s, a))))
  for (const script of ['inspect.mjs', 'splice.mjs', 'drive.cjs']) {
    const mine = results.filter((r) => r.script === script)
    const bad = mine.map((r) => [r, verdict(r)]).filter(([, v]) => v)
    ok(!bad.length, `${script}: ${mine.length} runs, every one a result or one {error, fix} line${bad.length ? ` (${bad.length} not: ${bad[0][0].args.join(' ')}: ${bad[0][1]})` : ''}`)
    const generic = mine.filter((r) => /could not (read|write) this deck/.test(r.err))
    ok(!generic.length, `${script}: no run fell through to the catch-all message${generic.length ? ` (${generic[0].args.join(' ')}: ${generic[0].err.slice(0, 160)})` : ''}`)
  }
  // after the app has loaded the deck, drive.cjs runs its own checks in this
  // process: the deck the app read back is the app's, but two of them also take
  // what the agent wrote, as it wrote it (doc.json for the role check, the
  // block's theme for stale-colour), so those meet every fuzzed shape here
  console.log('\ndrive.cjs\'s own checks on what the agent wrote\n')
  const drive = createRequire(import.meta.url)(join(DIR, 'drive.cjs'))
  const built = base().slides, now = { ...base(), theme: { ...base().theme, accent: '#2A9D8F', color: '#222222' } }
  const placed = () => { const d = base(); d.compact = true; d.slides[0].layout = 'L'; d.slides[0].elements[0].fill = 'rgba(247,166,0,0.5)'
    d.slides[0].elements.push({ id: 'r', type: 'text', role: 'title', html: 'Hi', color: '#F7A600' }, { id: 'p', type: 'image', role: 'image', src: 'x', fit: 'cover' }); return d }
  const thrown = []
  for (let i = 0; i < Math.max(1000, COUNT * 25); i++) {
    const m = mutate(placed(), [...VALUES, '#F7A600', 'rgba(247,166,0', 'hsl(,,)', 'rgb(300%,x,1)'])
    // staleColours also takes the app's answers (the sentinel copy, each token's mode, where a binding took): fuzzed too
    const again = mutate(placed(), [...VALUES, '#F7A600', '#2A9D8F']), odd = pick([null, 7, 'x', [], { ink: 'light' }, { ink: 'nope', x: null }, { ink: { toString: 1 } }])
    const opts = pick([undefined, null, 7, { rederived: again }, { rederived: again, modeOf: odd, oldModeOf: odd }, { rederived: again.slides, bindable: pick([null, new Set(['x']), 'x']), drawings: pick([null, 'x', { a: '#F7A600' }, { b: 7 }]) }])
    const theme2 = pick([now, m, again, null, { ...now, theme: m.theme }])
    for (const [name, fn] of [['roleLosses(doc.json)', () => drive.roleLosses(m, built)], ['staleColours(block theme)', () => drive.staleColours(m.theme, now)], ['staleColours(block theme, app answers)', () => drive.staleColours(m.theme, theme2, opts)]]) {
      try { fn() } catch (e) { thrown.push(`${name}: ${String(e.message).slice(0, 100)} on ${JSON.stringify(m).slice(0, 160)}`) }
    }
  }
  ok(!thrown.length, `roleLosses and staleColours (with and without the app's answers) take ${Math.max(1000, COUNT * 25)} fuzzed documents without throwing${thrown.length ? ` (${thrown.length}: ${thrown[0]})` : ''}`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
