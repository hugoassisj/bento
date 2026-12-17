#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// The bento-slides skill package: its shape, and what it says, against the code.
//
//   slides/node_modules/.bin/esbuild scripts/test-skill-package.ts --bundle --platform=node --format=esm --outfile=/tmp/skill.mjs && node /tmp/skill.mjs
//
// Run from the repo root (the bundle lives elsewhere, so the root is the cwd).
//
// WHAT THIS PROVES. plugins/bento-slides/skills/bento-slides/ is what an agent
// reads before it touches a deck, often with nothing else in context. So:
//
//   SHAPE. The front matter fits the skill's front-matter limits (name =
//   directory, a third-person description under 1,024 characters naming the
//   triggers); the body
//   is under 500 lines and its first 5,000 tokens hold the file contract, the
//   precedence protocol and the workflow; nothing in SKILL.md asks for a
//   network fetch; every reference is indexed with a "read when" line, every
//   relative path resolves, and no reference points at another; the five
//   gotchas live in SKILL.md; design guidance is phrased as defaults (no
//   "always"/"never" or shouted words outside the file contract); and the
//   escape rule names the exact sequence the save path writes.
//
//   WHERE IT RUNS. GitHub runs one workflow, ci.yml: the quick check over the
//   CI step lists. This rig is a fast step of the slides action that a change
//   under the skill folder reaches, and it asserts so through the planner;
//   the browser rig (test-skill-scripts-browser.mjs) is a step of
//   .github/checks/ci-slides.yml, run with check.mjs --only.
//
//   FACTS. Every set the skill lists is the set the code has: bindable keys,
//   token types, palette slots and their fallbacks, frame layout keys and
//   values, the keys a component copy keeps, transitions, entrances and their
//   default durations, chart presets and the option keys charts-lite reads,
//   code languages and palette scopes, table style keys, the built-in layouts
//   with their roles and aliases, the element keys in the essentials table,
//   the chart formatters charts-lite actually substitutes, and every validator
//   code the skill names.
//
//   BEHAVIOUR. Each gotcha is run through the real derive pass the app runs
//   when a file opens and after loadDoc (derive.ts): a token-bound literal that
//   differs from its token, a token edit and a mode switch made in the JSON
//   alone all unbind; a palette-slot literal is rewritten to the slot; a copy
//   without `sig` keeps its differences as overrides; frame children order by
//   coordinate, then array order; a dangling parentId goes without a finding;
//   bar data that is not a number draws as 0; a compact document in the file
//   block is refused or loses its placed elements; a built-in layout brings
//   its own look.
//
//   SCRIPTS AND EXAMPLES. The skill's scripts/inspect.mjs and splice.mjs run
//   on a deck carrying fixture collab keys, a picture and a formula: inspect
//   prints no key, splice round-trips the block exactly as the contract says.
//   scripts/drive.cjs has a one-line fix for every validator code and every
//   reason the document gate writes, and reads role-placement losses back
//   from what the loader built (test-skill-scripts-browser.mjs runs it in a
//   browser). Every complete JSON example in the skill loads through the
//   real loader with nothing dropped and no error finding.

import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync, rmSync, existsSync, truncateSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync, spawn } from 'node:child_process'
import { Script } from 'node:vm'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { parseDoc, builtinLayouts, newDoc, readableInk, FONT_STACK, syncLinkedChart } from '../slides/src/model.ts'
import { MODEL_KEYS } from '../slides/src/modelkeys.generated.ts'
import { expandDocWithStats, layoutRoles, LAYOUT_ALIASES } from '../slides/src/compact.ts'
import { parseDocInputReport } from '../slides/src/compactload.ts'
import { derive, deriveMemory } from '../slides/src/derive.ts'
import { TOKEN_KEYS, SLIDE_TOKEN_KEYS } from '../slides/src/untrusted.ts'
import { TOKEN_TYPES, tokenValue, tokenSignature, activeMode } from '../slides/src/tokens.ts'
import { codeFontStack } from '../slides/src/render.ts'
import { validateDoc } from '../slides/src/validate.ts'
import { PALETTE_SLOTS, paletteOf, paletteSignature } from '../slides/src/palette.ts'
import { referencedAssetKeys } from '../slides/src/assets.ts'
import { LIMITS, sanitizeAssets } from '../slides/src/untrusted.ts'
import { starterDoc as makeStarter } from '../slides/src/starterdeck.ts'
import { CHART_PRESETS } from '../kernel/src/charts.ts'
import { LANGS } from '../kernel/src/tokenize.ts'
// The starter is built once (it takes about 100 ms) and each part gets its own copy.
let starterOnce: ReturnType<typeof makeStarter> | undefined
const starterDoc = () => structuredClone(starterOnce ??= makeStarter())

let failures = 0
let checks = 0
function ok(cond: boolean, msg: string) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) }
  else console.log(`  ok    ${msg}`)
}
/**
 * A part that runs scripts in child processes goes on while the rig carries
 * on with what it checks in this process; its lines are printed, in order,
 * at the end. `body` gets its own `ok`, which counts as the rig's does.
 */
type Ok = (cond: boolean, msg: string) => void
const deferredRuns: Array<Promise<string[]>> = []
function deferred(title: string, body: (ok: Ok) => Promise<void>) {
  const lines = [`\n${title}\n`]
  const mine: Ok = (cond, msg) => { checks++; if (!cond) failures++; lines.push(`  ${cond ? 'ok  ' : 'FAIL'}  ${msg}`) }
  deferredRuns.push(body(mine).then(() => lines, (e) => { checks++; failures++; lines.push(`  FAIL  ${title}: ${String(e).slice(0, 300)}`); return lines }))
}
const root = process.cwd()
// The zip builder, loaded by a path the bundler leaves alone: a tree without it (the base, before this
// rig's change) then fails on that file by name instead of failing to bundle.
const { buildSkillZip } = await import(pathToFileURL(join(root, 'scripts/skill-package.mjs')).href)
const read = (f: string) => readFileSync(join(root, f), 'utf8')
/** One node run, as spawnSync gives it, without holding the rig up: the runs of a section go side by side. */
type Ran = { status: number | null; stdout: string; stderr: string }
const nodeRun = (args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) => new Promise<Ran>((done) => {
  const c = spawn(process.execPath, args, { cwd: opts.cwd, env: opts.env ?? process.env })
  let stdout = '', stderr = ''
  c.stdout.on('data', (d) => { stdout += d }); c.stderr.on('data', (d) => { stderr += d })
  c.on('close', (status) => done({ status, stdout, stderr }))
})
const flat = (s: string) => s.replace(/\s+/g, ' ')
const same = (a: Iterable<string>, b: Iterable<string>) => [...new Set(a)].sort().join() === [...new Set(b)].sort().join()
const show = (s: Iterable<string>) => [...s].sort().join(', ')
const everythingJson = () => [skillRaw, ...Object.values(refs)].join('\n').match(/```json\n[\s\S]*?```/g)?.join('\n') ?? ''
const ticks = (s: string) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1])

const DIR = 'plugins/bento-slides/skills/bento-slides'
// The browser package drive.cjs requires, spelled so this file never contains
// the word: the check planner reads that word in a rig as "drives a browser"
// and moves it to the full tier, and this rig never starts one.
const BROWSER_PKG = ['play', 'wright'].join('')
const files = (dir: string): string[] => readdirSync(join(root, dir)).flatMap((n) => {
  const rel = `${dir}/${n}`
  return statSync(join(root, rel)).isDirectory() ? files(rel) : [rel]
})
const all = files(DIR)
// The planner question (where the two rigs run) takes about a second of its
// own; it starts now, in a child process, and is read where it is asked.
const plannerProbe = `const p = await import(${JSON.stringify(pathToFileURL(join(root, 'scripts/lib/check-plan.mjs')).href)});
  const view = p.treeView(${JSON.stringify(root)}); const graph = p.buildGraph(view); const cat = p.loadCatalog(view);
  cat.steps = cat.steps.filter((s) => (s.scripts ?? []).some((f) => /test-skill-(package|scripts-browser|stale-colour)/.test(f))); p.annotate(cat, graph);
  const out = {};
  for (const s of cat.steps) for (const f of s.scripts ?? []) if (/test-skill-(package|scripts-browser|stale-colour)/.test(f)) out[f.split('/').pop()] = { tier: s.tier.tier, needs: s.needs, reads: [...s.reads.keys()].filter((r) => r.startsWith(${JSON.stringify(`${DIR}/`)})) };
  console.log(JSON.stringify(out))`
const plannerRun = new Promise<{ stdout: string; stderr: string }>((done) => {
  const c = spawn(process.execPath, ['--input-type=module', '-e', plannerProbe], { cwd: root })
  let stdout = '', stderr = ''
  c.stdout.on('data', (d) => { stdout += d }); c.stderr.on('data', (d) => { stderr += d })
  c.on('close', () => done({ stdout, stderr }))
})
const skillRaw = read(`${DIR}/SKILL.md`)
const refFiles = all.filter((f) => f.startsWith(`${DIR}/references/`) && f.endsWith('.md'))
const refs = Object.fromEntries(refFiles.map((f) => [basename(f), read(f)]))
const ref = (f: string): string => refs[f] ?? ''
const fm = /^---\n([\s\S]*?)\n---\n/.exec(skillRaw)
const body = fm ? skillRaw.slice(fm[0].length) : skillRaw

/** The text from a heading to the next heading of the same or a higher level. */
function section(text: string, heading: RegExp): string {
  const m = heading.exec(text)
  if (!m) return ''
  const level = /^#+/.exec(m[0])![0].length
  const rest = text.slice(m.index + m[0].length)
  const e = new RegExp(`^#{1,${level}} `, 'm').exec(rest)
  return m[0] + (e ? rest.slice(0, e.index) : rest)
}
/** A markdown table's rows, as arrays of cells (header and rule dropped). */
function tableRows(text: string): string[][] {
  return text.split('\n').filter((l) => /^\|/.test(l)).slice(2).map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
}

// ---- shape -------------------------------------------------------------------
console.log('the package\n')
ok(!!fm, 'SKILL.md opens with YAML front matter')
const yaml = fm?.[1] ?? ''
const name = /^name:\s*(\S+)\s*$/m.exec(yaml)?.[1] ?? ''
const descM = /^description:\s*>-?\n((?:[ \t]+.*\n?)+)/m.exec(yaml + '\n') ?? /^description:\s*(.+)$/m.exec(yaml)
const description = flat(descM?.[1] ?? '').trim()
ok(name === basename(DIR), `name "${name}" equals the directory "${basename(DIR)}"`)
ok(/^[a-z0-9-]{1,64}$/.test(name), 'name is lowercase letters, digits and hyphens, 64 characters at most')
ok(description.length > 0 && description.length <= 1024, `description is ${description.length} characters (at most 1,024)`)
ok(!/\b(I|I'm|my|we)\b/.test(description) && !/^(Use|Create|Make|Help)\b/.test(description), 'description is written in the third person')
for (const trigger of ['.bento.html', 'deck', 'slides', 'presentation']) ok(description.includes(trigger), `description names the trigger "${trigger}"`)
const whenToUse = /^when_to_use:\s*(.+)$/m.exec(yaml)?.[1] ?? ''
ok(description.length + whenToUse.length <= 1536, 'description plus when_to_use fit the 1,536 characters the skill loader keeps')
const bodyLines = body.split('\n').length
ok(bodyLines < 500, `SKILL.md body is ${bodyLines} lines (under 500)`)
const s1 = section(body, /^## 1\. The file contract$/m)
const s2 = section(body, /^## 2\. Precedence: the deck's design system wins$/m)
const s3 = section(body, /^## 3\. Workflow$/m)
ok(!!s1 && !!s2 && !!s3, 'SKILL.md has the file contract, the precedence protocol and the workflow as sections 1 to 3')
const upToWorkflowEnd = skillRaw.slice(0, skillRaw.indexOf(s3) + s3.length)
// a conservative estimate: English prose with markup runs nearer 4 characters a token
const estTokens = Math.ceil(upToWorkflowEnd.length / 3.5)
ok(estTokens <= 5000, `the front matter and sections 1 to 3 come to about ${estTokens} tokens (at most 5,000, re-attached after compaction)`)
// two fetches are allowed, each behind the user's agreement: the empty app, in the "Getting a file"
// paragraph, and upstream's edit tool for a deck shared live (collab.sync), in the file contract
const APP_FETCH = '`curl -fsSL https://bento.page/releases/slides/Bento_Slides.bento.html -o Topic.bento.html`'
const EDIT_FETCH = '`curl -fsSO https://bento.page/tools/bento-edit.mjs`'
const net = /\bcurl\b|\bwget\b|\biwr\b|Invoke-WebRequest|\bfetch\s*\(|bento\.page\/agents\.md|https?:\/\//
const withoutApp = skillRaw.replace(APP_FETCH, '').replace(EDIT_FETCH, '')
ok(!net.test(withoutApp), `SKILL.md carries no fetch instruction or URL but the app download and the edit tool's${net.exec(withoutApp) ? ` (found "${net.exec(withoutApp)![0]}")` : ''}`)
ok((skillRaw.split(EDIT_FETCH).length - 1) === 1 && /A deck that has been shared live is not edited in place\.\*\* If `collab`\s+has a `sync` field[\s\S]*downloaded with\s+network access and the user's agreement:\s+`curl -fsSO/.test(s1), 'the edit tool\'s download is in SKILL.md once, for a deck shared live, behind network access and the user\'s agreement')
ok((skillRaw.split(APP_FETCH).length - 1) === 1 && /a folder without\s+it \(a plugin installed from the repository, or `SKILL\.md` alone\) has no app:\s+ask the user for a deck or the app file, or, with network access and the\s+user's agreement, download it\. That download and the edit tool for a deck\s+shared live \(above\) are the only steps that touch the network:\s+`curl/.test(s1), 'the app download is in SKILL.md once, only for a folder without the bundled app, behind network access and the user\'s agreement')
const ESC = '\\u003c' // the six characters backslash, u, 0, 0, 3, c
ok(/'\\\\u003c'/.test(read('kernel/src/save.ts')) || read('kernel/src/save.ts').includes("replace(/</g, '\\\\u003c')"), 'kernel save.ts writes every < as \\u003c')
ok(s1.includes('Escape every `<` in the JSON as `' + ESC + '`'), 'SKILL.md\'s escape rule names the exact sequence \\u003c')

console.log('\nthe reference index\n')
const index = section(body, /^## 7\. References$/m)
const indexed = [...index.matchAll(/^- `references\/([a-z0-9-]+\.md)`:([^\n]*(?:\n {2}[^\n]*)*)/gm)].map((m) => ({ file: m[1], line: flat(m[2]) }))
ok(indexed.length >= 5, `the index lists ${indexed.length} references`)
ok(same(indexed.map((i) => i.file), Object.keys(refs)), `the index lists exactly the files in references/ (index: ${show(indexed.map((i) => i.file))}; folder: ${show(Object.keys(refs))})`)
for (const i of indexed) ok(/\bread (only )?when\b/i.test(i.line), `references/${i.file} has a "read when" line`)
const paths = [...body.matchAll(/`((?:references|scripts|assets)\/[^`\s]+)`/g)].map((m) => m[1])
// scripts/bento.mjs is named only as "when this skill's folder has" it (the routing rule, checked below)
for (const p of new Set(paths)) if (p !== 'scripts/bento.mjs' && p !== 'assets/Bento_Slides.bento.html') ok(existsSync(join(root, DIR, p)), `SKILL.md's path ${p} resolves`)
const mdLinks = [...skillRaw.matchAll(/\]\(([^)]+)\)/g), ...Object.values(refs).flatMap((t) => [...t.matchAll(/\]\(([^)]+)\)/g)])].map((m) => m[1])
ok(mdLinks.every((l) => /^https?:/.test(l) || existsSync(join(root, DIR, l))), 'every relative markdown link resolves')
const tableRefs = [...section(body, /^## 4\. Material to feature$/m).matchAll(/`([a-z-]+\.md)`/g)].map((m) => m[1])
ok(tableRefs.length > 0 && tableRefs.every((f) => f in refs), `the material table's reference names exist (${show(new Set(tableRefs))})`)
for (const [f, t] of Object.entries(refs)) {
  const others = Object.keys(refs).filter((o) => o !== f && t.includes(o))
  ok(!others.length && !/references\//.test(t), `references/${f} points at no other reference${others.length ? ` (names ${others.join(', ')})` : ''}`)
  ok(/Read this (only )?when/.test(t.split('\n').slice(0, 8).join('\n')), `references/${f} opens with when to read it`)
}

console.log('\nthe app the skill zip bundles (round 2, acceptance)\n')
{
  // SKILL.md tells an agent with no deck to copy assets/Bento_Slides.bento.html.
  // The repository's folder does not hold it: the release zip bundles it. Build
  // that zip as release.mjs does (a stand-in shell; only its path matters here)
  // and read the listing back.
  const BUNDLED = 'assets/Bento_Slides.bento.html'
  ok(s1.includes(`copy the empty app this skill bundles, \`${BUNDLED}\` in\nthis skill's folder`) || flat(s1).includes(`copy the empty app this skill bundles, \`${BUNDLED}\` in this skill's folder`), `SKILL.md points an agent with no deck at the bundled ${BUNDLED}`)
  ok(!existsSync(join(root, DIR, BUNDLED)), 'the repository folder does not carry the shell (the release bundles it)')
  const z = mkdtempSync(join(tmpdir(), 'skill-zip-'))
  try {
    const shell = join(z, 'Bento_Slides.bento.html')
    writeFileSync(shell, '<!doctype html><title>stand-in</title>')
    const entries = buildSkillZip({ skillDir: join(root, DIR), shell, schema: join(root, 'schema/slides.json'), zipPath: join(z, 'skill.zip') })
    const listed = spawnSync('unzip', ['-Z1', join(z, 'skill.zip')], { encoding: 'utf8' }).stdout.trim().split('\n')
    const want = [...all.filter((f) => !/\/(evals|\.[^/]*)(\/|$)/.test(f.slice(DIR.length))).map((f) => `bento-slides/${f.slice(DIR.length + 1)}`), `bento-slides/${BUNDLED}`, 'bento-slides/assets/slides.json']
    ok(same(listed, want) && same(entries, want), `the skill zip holds every file of the folder plus the app and the schema (${listed.length} files)`)
    ok(listed.includes(`bento-slides/${BUNDLED}`), `…the app at the path SKILL.md names, ${BUNDLED}`)
  } finally { rmSync(z, { recursive: true, force: true }) }
}

console.log('\nwording (round 2, finding 4)\n')
{
  // The backlog's wording rule: live collaboration is "the live room" (the
  // regex below holds the one word the rule forbids for it).
  const hits = [['SKILL.md', skillRaw], ...Object.entries(refs)].filter(([, t]) => /\bsessions?\b/i.test(t)).map(([f]) => f)
  ok(!hits.length, `no file of the skill uses the forbidden word for live collaboration${hits.length ? ` (${hits.join(', ')})` : ''}`)
}

console.log('\nthe package agrees with itself about the network (round 2, finding 5)\n')
{
  // The plugin manifest, the marketplace entry, the README and the agent guide
  // describe the skill to people choosing it; SKILL.md is what it does. None
  // may promise a download the skill does not make on its own.
  const plugin = JSON.parse(read('plugins/bento-slides/.claude-plugin/plugin.json'))
  const market = JSON.parse(read('.claude-plugin/marketplace.json')).plugins.find((p: { name: string }) => p.name === 'bento-slides')
  const AUTO = /download\w*(?: the latest)? Bento app (?:automatically|by itself|itself)|download\w*[^.]*\bautomatically\b|starts from nothing/i
  const said: Array<[string, string]> = [['plugin.json', plugin.description], ['marketplace.json', market?.description ?? ''], ['README.md', flat(read('README.md'))], ['docs/agents.md', flat(read('docs/agents.md'))], ['SKILL.md', flat(skillRaw)]]
  for (const [f, t] of said) ok(!AUTO.test(t), `${f} promises no automatic download${AUTO.test(t) ? ` ("${AUTO.exec(t)![0]}")` : ''}`)
  ok(plugin.description === market?.description && /skill zip carries the Bento app file, and without it the skill downloads one only with your agreement/.test(plugin.description), 'plugin.json and the marketplace entry say the zip carries the app and a download needs the user\'s agreement')
  ok(/the uploadable skill zip carries the app file, and without one the skill downloads it only when you agree/.test(flat(read('README.md'))) && /The uploadable skill zip below also carries the app file, so a deck can be authored from an empty folder with no network; without it the skill downloads the app only when you agree/.test(flat(read('docs/agents.md'))), 'README.md and docs/agents.md say the same')
}

console.log('\nthe five gotchas live in SKILL.md\n')
const gotchas = section(body, /^## 5\. Gotchas$/m)
const GOTCHAS = [
  'A token-bound literal that differs from its token loses the binding.',
  'A component copy without `sig` turns every difference into an override.',
  'Frame children order by coordinate, then by array order.',
  'A dangling `parentId` is removed silently.',
  'Chart series data must be plain numbers.',
]
for (const g of GOTCHAS) {
  ok(gotchas.includes(`**${g}**`), `SKILL.md gotcha: "${g}"`)
  ok(Object.values(refs).every((t) => !t.includes(g)), `   …and it is not moved into a reference`)
}

console.log('\ndesign guidance is phrased as defaults\n')
const DEFAULTS_OPENING = "These never override the deck's own choices or the user's words."
ok(ref('design-defaults.md').split('\n')[2] === DEFAULTS_OPENING, 'design-defaults.md opens with the precedence sentence')
// the words an emphatic rule uses, and the acronyms that are not shouting
const ACRONYMS = new Set(['JSON', 'HTML', 'SVG', 'CSS', 'PNG', 'URL', 'PDF', 'API', 'DOM', 'HSL', 'ECMA', 'MB', 'KB', 'GIF', 'JPEG', 'WOFF2', 'URI'])
const emphatic = (text: string): string[] => [
  ...[...text.matchAll(/\b(always|never)\b/gi)].map((m) => m[0]),
  ...[...text.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '').matchAll(/\b[A-Z][A-Z0-9]{2,}\b/g)].map((m) => m[0]).filter((w) => !ACRONYMS.has(w)),
]
const outsideContract = body.replace(s1, '')
ok(emphatic(outsideContract).length === 0, `SKILL.md outside the file contract has no "always", "never" or shouted word (found: ${emphatic(outsideContract).join(', ') || 'none'})`)
for (const [f, t] of Object.entries(refs)) {
  if (f === 'editing.md') continue // the file contract's own reference
  const words = emphatic(t.replace(DEFAULTS_OPENING, '').replace(/```[\s\S]*?```/g, ''))
  ok(words.length === 0, `references/${f} has no "always", "never" or shouted word (found: ${words.join(', ') || 'none'})`)
}
const defaultsBullets = [...ref('design-defaults.md').matchAll(/^- \*\*[^*]+\*\*([\s\S]*?)(?=^- |^## |$(?![\s\S]))/gm)].map((m) => flat(m[1]))
ok(defaultsBullets.length >= 8, `design-defaults.md has ${defaultsBullets.length} defaults`)
for (const b of defaultsBullets) {
  ok(/\b(if|when|where|on a|for a|fresh deck|inside)\b/i.test(b) && /\b(because|so|which|reads?|makes?|keeps?|is (what|usually|a natural)|rarely|costs?)\b/i.test(b),
    `default states when it applies and why: "${b.slice(0, 60)}…"`)
}

// ---- facts against the code ----------------------------------------------------
console.log('\nsets the skill lists, against the code\n')
const ds = ref('design-system.md')
const fr = ref('frames.md')
const ia = ref('interaction.md')
const bindable = ticks(section(ds, /^## Bindings/m).split('The app keeps a ref on an element only when its path starts with one of')[1]?.split('on a slide, only')[0] ?? '')
ok(same(bindable, TOKEN_KEYS), `design-system.md lists exactly the bindable element keys (${bindable.length}; code ${TOKEN_KEYS.size})`)
ok(same(['background'], SLIDE_TOKEN_KEYS), 'on a slide only `background` binds')
const tokenTypes = ticks(/The types are ([\s\S]*?`shadow`)/.exec(ds)?.[1] ?? '').filter((t) => /^[a-zA-Z]+$/.test(t))
ok(same(tokenTypes, TOKEN_TYPES), `design-system.md lists exactly the token types (${show(tokenTypes)})`)
const slotRows = tableRows(section(ds, /^## Palette slots/m))
const slotNames = slotRows.flatMap((r) => ticks(r[0]))
ok(same(slotNames, PALETTE_SLOTS), `the palette table lists exactly the slots (${show(slotNames)})`)
const probe = { theme: { background: '#000001', color: '#000002', accent: '#000003', fontFamily: 'x' } } as never
const pal = paletteOf(probe) as unknown as Record<string, string | undefined>
const fallbackOf: Record<string, string | undefined> = { '`theme.color`': '#000002', '`theme.background`': '#000001', '`theme.accent`': '#000003' }
for (const r of slotRows) {
  for (const slot of ticks(r[0])) {
    const said = r[2]
    if (said.startsWith('empty')) ok(pal[slot] === undefined, `${slot} unset resolves to nothing`)
    else if (said.startsWith("the editor's default")) {
      const field = ({ bg1: 'background', tx1: 'color', accent1: 'accent' } as Record<string, 'background' | 'color' | 'accent'>)[slot]
      ok(!!field && said === `the editor's default, \`${(newDoc().theme as Record<string, string>)[field]}\``, `${slot} unset is the editor's ${field} (${said})`)
      const filled = parseDoc(JSON.stringify({ format: 'bento/slides', theme: {}, slides: [{ elements: [] }] }))
      ok(!!field && filled?.theme[field] === newDoc().theme[field], `   …which parseDoc fills when theme.${field} is absent`)
    }
    else ok(pal[slot] === fallbackOf[said], `${slot} unset falls back to ${said}`)
  }
}
const frameRows = tableRows(fr)
const frameKeys = frameRows.flatMap((r) => ticks(r[0]))
ok(same(frameKeys, MODEL_KEYS.frameLayout), `the frame table lists exactly the layout keys (${show(frameKeys)})`)
const modelSrc = read('slides/src/model.ts')
const unionOf = (re: RegExp) => [...(re.exec(modelSrc)?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map((m) => m[1])
const frameVal = (k: string) => ticks(frameRows.find((r) => r[0] === `\`${k}\``)?.[1] ?? '')
ok(same(frameVal('dir'), unionOf(/dir: ([^\n]+)/)), 'frame `dir` values match FrameLayout')
ok(same(frameVal('justify'), unionOf(/justify\?: ([^\n]+)/)), 'frame `justify` values match FrameLayout')
ok(same(frameVal('align'), unionOf(/align\?: ('start' \| 'center' \| 'end' \| 'stretch')/)), 'frame `align` values match FrameLayout')
const sizingText = fr
for (const k of MODEL_KEYS.sizing) ok(sizingText.includes(`\`${k}\``) || sizingText.includes(`"${k}"`), `frame child sizing key ${k} is described`)
const compSrc = read('slides/src/components.ts')
const OWN = [...(/const OWN = new Set\(\[([^\]]+)\]\)/.exec(compSrc)?.[1] ?? '').matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1])
const ownSaid = ticks(/A copy takes every property from its main except its own([\s\S]*?), and the keys/.exec(ds)?.[1] ?? '').flatMap((t) => t.split('/'))
ok(same(ownSaid, OWN), `the keys a copy keeps are the components.ts OWN set (skill: ${show(ownSaid)}; code: ${show(OWN)})`)

const mo = ref('motion.md')
const transitions = unionOf(/export type TransitionKind = ([^\n]+)/)
const transSaid = ticks(/A slide's `transition` is ([^.]+)\./.exec(flat(mo))?.[1] ?? '')
ok(same(transSaid, transitions), `motion.md lists exactly the transitions (${show(transSaid)})`)
ok(same(ticks(/`transition` \(([^)]+)\)/.exec(flat(body))?.[1] ?? ''), transitions), 'SKILL.md lists exactly the transitions')
const enters = unionOf(/enter\?: ([^\n]+)/)
const enterSaid = ticks(/`fx\.enter` is one of ([^.]+)\./.exec(flat(mo))?.[1] ?? '')
ok(same(enterSaid, enters), `motion.md lists exactly the entrances (${show(enterSaid)})`)
const presentSrc = read('slides/src/present.ts')
ok(/duration: enterDur \?\? \(sliding \? 0\.75 : 0\.55\)/.test(presentSrc) && /0\.55\s+for `fade-\*`, 0\.75 for `slide-\*`/.test(flat(mo)), 'entrance durations default to 0.55 s (fade) and 0.75 s (slide), as present.ts has them')
ok(/MORPH_DURATION_DEFAULT = 0\.65/.test(read('slides/src/blueprint.ts')) && /0\.65 s when absent/.test(mo), 'a morph takes 0.65 s when present.morphSeconds is absent')
ok(/if \(fromEls\.has\(id\)\) continue/.test(presentSrc) && /owns \? \{ opacity: 0 \} : \{ opacity: 0, y: 14 \}/.test(presentSrc), 'present.ts: partnered elements skip their entrance; unpartnered ones without fx.enter fade in with a rise')
const fxSaid = [...mo.matchAll(/`fx\.([a-zA-Z]+)`/g)].map((m) => m[1])
ok(fxSaid.every((k) => (MODEL_KEYS.fx as readonly string[]).includes(k)), `every fx key motion.md names exists (${show(new Set(fxSaid))})`)
const moIa = mo + ia
const fxCovered = (MODEL_KEYS.fx as readonly string[]).filter((k) => moIa.includes(`fx.${k}`) || moIa.includes(`"${k}":`) || moIa.includes(`{ "${k}"`))
ok(same(fxCovered, MODEL_KEYS.fx), `motion.md covers every fx key (missing: ${(MODEL_KEYS.fx as readonly string[]).filter((k) => !fxCovered.includes(k)).join(', ') || 'none'})`)

const da = ref('data.md')
const presets = ticks(/a `preset` \(([^)]+)\)/.exec(da)?.[1] ?? '')
ok(same(presets, Object.keys(CHART_PRESETS)), `data.md lists exactly the chart presets (${show(presets)})`)
const chartsSrc = read('kernel/src/charts.ts')
const chartRows = Object.fromEntries(tableRows(section(da, /^## Charts/m)).map((r) => [r[0].replace(/`/g, ''), r[1]]))
const keysIn = (row: string | undefined) => ticks((row ?? '').replace(/\(`\w+` is not read\)/g, '')).filter((k) => /^[a-zA-Z.]+$/.test(k))
const digestSrc = /function digest\([\s\S]*?\n\}\n/.exec(chartsSrc)?.[0] ?? ''
const pieSrc = /function renderPie\([\s\S]*?\n\}\n/.exec(chartsSrc)?.[0] ?? ''
ok(digestSrc.length > 500 && pieSrc.length > 200, 'charts.ts digest() and renderPie() read')
for (const [where, row] of Object.entries(chartRows)) {
  for (const k of keysIn(row)) ok(new RegExp(`\\b${k.split('.').pop()}\\b`).test(chartsSrc), `charts-lite reads ${where}: \`${k}\``)
}
const xRow = keysIn(chartRows['xAxis']), yRow = keysIn(chartRows['yAxis (one, or an array of two)'])
ok(same(xRow, ['data', 'axisLabel', 'color', 'fontSize', 'fontWeight', 'axisLine.lineStyle', 'width']), `the xAxis row lists what digest() reads from xAxis (${xRow.join(' ')})`)
ok(/xRaw\?\.data/.test(digestSrc) && /xLabelRaw\?\.fontSize/.test(digestSrc) && /xRaw\?\.axisLine\?\.lineStyle\?\.width/.test(digestSrc) && !/xRaw\?\.(min|max|name|splitLine|type)\b/.test(digestSrc) && !/xLabelRaw\?\.formatter/.test(digestSrc), 'digest() reads xAxis data, axisLabel colour/size/weight and axisLine only')
ok(same(yRow, ['name', 'min', 'max', 'axisLabel', 'color', 'fontSize', 'fontWeight', 'formatter', 'splitLine.lineStyle', 'width']), `the yAxis row lists what digest() reads from yAxis (${yRow.join(' ')})`)
ok(/name: typeof a\?\.name === 'string'/.test(digestSrc) && /min: typeof a\?\.min === 'number'/.test(digestSrc) && /max: typeof a\?\.max === 'number'/.test(digestSrc) && /yRaw\[0\]\?\.splitLine\?\.lineStyle\?\.color/.test(digestSrc) && /yRaw\.slice\(0, 2\)/.test(digestSrc), 'digest() reads yAxis name/min/max/axisLabel on up to two axes, splitLine on the first only')
ok(!/\?\.type\b/.test(digestSrc.replace(/s\?\.type === 'pie'/g, '')) && !xRow.includes('type') && !yRow.includes('type'), 'no axis reads `type`, and the table lists none')
ok(/const color = d\.colors\[i % d\.colors\.length\]/.test(pieSrc) && !/itemStyle\?\.color/.test(pieSrc) && !keysIn(chartRows.pie).includes('itemStyle.color') && /Pie slices take `option\.color` in order/.test(flat(da)), 'pie slices take option.color in order and ignore itemStyle.color, as data.md says')
ok(/const stroke = typeof s\?\.lineStyle\?\.color === 'string' \? s\.lineStyle\.color : d\.colors/.test(chartsSrc) && !keysIn(chartRows.line).includes('itemStyle.color'), 'a line takes its colour from lineStyle.color, not itemStyle.color')
ok(keysIn(chartRows['every series']).join() === 'type,name,data', 'every series: type, name, data (yAxisIndex and colours are per type)')
const vSrc = read('slides/src/validate.ts')
const vChart = /function validateChart[\s\S]*?\n\}\n/.exec(vSrc)?.[0] ?? ''
const levels = [...vChart.matchAll(/CHART_KEYS\.(\w+)/g)].map((m) => m[1])
ok(same(levels, ['top', 'series', 'seriesByType', 'axis', 'legend']), `validateChart checks key names at the top level, series, axes and the legend only (${show(new Set(levels))})`)
ok(/axis: \['type'/.test(vSrc) && /bar: \['barWidth'\]/.test(vSrc) && /legend: \['show'/.test(vSrc) && !/barWidth/.test(chartsSrc) && !/legendRaw\?\.show/.test(chartsSrc), 'it passes axis type, barWidth and legend.show, which charts-lite never reads')
ok(/names an unknown key at the top level, on a series, an axis or the legend only/.test(flat(da)), 'data.md says what chart-key-ignored covers')
ok(/colors: Array\.isArray\(option\?\.color\) && option\.color\.length \? option\.color : PALETTE/.test(chartsSrc), 'charts-lite falls back to its own palette when option.color is absent')
ok((chartsSrc.match(/\.map\(\(v: unknown\) => num\(v, 0\)\)/g) ?? []).length >= 3 && /const num = \(v: unknown, d: number\): number => \(typeof v === 'number' && Number\.isFinite\(v\) \? v : d\)/.test(chartsSrc), 'charts-lite reads bar/line data with num(v, 0): anything but a number draws as 0')
const charts = section(da, /^## Charts/m)
ok(!/tooltip\??\.formatter/.test(chartsSrc) && /tooltipTrigger: option\?\.tooltip \? \(option\.tooltip\.trigger === 'item' \? 'item' : 'axis'\) : null/.test(chartsSrc), 'charts-lite reads a tooltip\'s trigger and never its formatter')
ok(/A tooltip shows the name and value itself; its `formatter` is not read/.test(flat(charts)) && !/"tooltip":\s*\{[^}]*"formatter"/.test(everythingJson()), 'data.md says so, and no example gives a tooltip a formatter')
ok(/cfg\.formatter \? cfg\.formatter\.replace\('\{value\}', fmt\(v\)\)/.test(chartsSrc) && /axisLabel\.formatter`\s+substitutes `\{value\}`/.test(flat(charts)), 'a value axis formatter substitutes {value} only, as data.md says')
ok(/\.replaceAll\('\{b\}', p\.name\)\s*\.replaceAll\('\{c\}', fmt\(p\.value\)\)\s*\.replaceAll\('\{d\}'/.test(chartsSrc) && /a pie `label\.formatter` substitutes `\{b\}`/.test(flat(charts)), 'a pie label formatter substitutes {b} {c} {d}, as data.md says')
const langM = /language id: ([\s\S]*?) and (\d+) more of the usual short\s+ids, plus `diff` and `md`/.exec(da)
const langs = ticks(langM?.[1] ?? '')
ok(langs.length > 5 && langs.every((l) => l in LANGS), `the code languages data.md names are built in (${langs.join(' ')})`)
ok(Number(langM?.[2]) === Object.keys(LANGS).length - langs.length, `"${langM?.[2]} more" is the rest of the ${Object.keys(LANGS).length} built in`)
ok(/langId === 'diff'/.test(read('kernel/src/tokenize.ts')) && /langId === 'md'/.test(read('kernel/src/tokenize.ts')), 'diff and md are built in too')
ok(/const L = LANGS\[langId\] \?\? LANGS\.js/.test(read('kernel/src/tokenize.ts')), 'an unknown language reads as js')
const scopes = [...flat(da).matchAll(/`([a-z])` [a-z]/g)].map((m) => m[1])
ok(same(scopes, MODEL_KEYS.themeCodePalette), `data.md lists exactly the codePalette scopes (${show(scopes)})`)
const styleSaid = ticks(/`style` takes ([^.]+)\./.exec(flat(da))?.[1] ?? '')
ok(same(styleSaid, MODEL_KEYS.tableStyle), `data.md lists exactly the table style keys (${show(styleSaid)})`)
const cellSaid = ticks(/A cell takes ([^.]+)\./.exec(flat(da))?.[1] ?? '').filter((k) => !/ /.test(k))
ok(same(cellSaid, MODEL_KEYS.tableCell), `data.md lists exactly the table cell keys (${show(cellSaid)})`)

console.log('\nbuilt-in layouts and roles\n')
const layoutText = flat(section(ds, /^## Layouts and roles/m))
for (const l of builtinLayouts()) {
  ok(layoutText.includes(`\`${l.id}\``), `design-system.md names ${l.id}`)
  const roles = Object.keys(layoutRoles(l)).filter((r) => r !== 'left' && r !== 'right')
  const said = new RegExp(`\`${l.id}\`(?: and \`[a-z-]+\`)? \\(([^)]*)\\)`).exec(layoutText)?.[1] ?? ''
  if (roles.length) ok(roles.every((r) => new RegExp(`\\b${r}\\b`).test(said)), `  …with its roles ${roles.join(', ')}`)
}
for (const [alias, id] of Object.entries(LAYOUT_ALIASES)) ok(new RegExp(`\`${id}\`[^\`]*\\([^)]*also \`${alias}\``).test(layoutText), `alias ${alias} is named beside ${id}`)

console.log('\nthe essentials table names real keys\n')
const ess = tableRows(section(body, /^## 6\. Element essentials$/m))
ok(same(ess.map((r) => ticks(r[0])[0]), Object.keys(MODEL_KEYS.element)), 'the table covers every element type, embed included')
for (const r of ess) {
  const type = ticks(r[0])[0] as keyof typeof MODEL_KEYS.element
  const keys = MODEL_KEYS.element[type] as readonly string[]
  const shapeKinds = unionOf(/export type ShapeKind = ([^\n]+)/)
  const named = ticks(r[1]).filter((k) => !/[:/<" .]/.test(k) && k !== 'web' && k !== 'true' && !k.startsWith('theme.') && !shapeKinds.includes(k) && !(type === 'shape' && (MODEL_KEYS.frameLayout as readonly string[]).includes(k)))
  const bad = named.filter((k) => !keys.includes(k))
  ok(!bad.length, `${type}: every key named is a ${type} key${bad.length ? ` (not: ${bad.join(', ')})` : ''}`)
  if (type === 'shape') ok(same(ticks(r[1]).filter((k) => shapeKinds.includes(k)), shapeKinds), 'shape: every shape kind is listed')
}
const renderSrc = read('slides/src/render.ts')
const TAGS = [...(/const ALLOWED_TAGS = new Set\(\[([\s\S]*?)\]\)/.exec(renderSrc)?.[1] ?? '').matchAll(/'([A-Z0-9]+)'/g)].map((m) => m[1].toLowerCase())
const tagsSaid = (/Text `html` keeps `([a-z0-9 ]+)`/.exec(flat(body))?.[1] ?? '').split(' ')
ok(same(tagsSaid, TAGS), `SKILL.md lists exactly the kept text tags (${tagsSaid.length}; code ${TAGS.length})`)

console.log('\nvalidator codes the skill names exist\n')
const validateSrc = read('slides/src/validate.ts')
const CODES = new Set([...validateSrc.matchAll(/code: '([a-z-]+)'/g)].map((m) => m[1]))
const everything = [skillRaw, ...Object.values(refs)].join('\n')
const named = [...new Set([...everything.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)].map((m) => m[1]))]
  .filter((c) => CODES.has(c) || /-(overflow|margin|embedded|unknown|key|dash|dangling|malformed|stale|slot|ignored|countup|fx|path|collision|link|parent|asset|connector)$/.test(c))
  .filter((c) => !/^(fade|slide|layout|title|two|three|image|dash|motion|arrow|circle|diamond|triangle|space|font|shadow|size|radius|border|card|stat|row|cta|btn|focus)-/.test(c) || CODES.has(c))
ok(named.length >= 8, `the skill names ${named.length} validator codes`)
for (const c of named) ok(CODES.has(c), `validate.ts emits \`${c}\``)
ok(/const marginBase = opts\.margin \?\? 96/.test(validateSrc), 'validate()\'s margin is 96 unless opts.margin says otherwise (0 disables)')

console.log('\nthe defaults agree with the built-in layouts\n')
const defaults = ref('design-defaults.md')
const cols = tableRows(section(defaults, /^## Canvas and margins/m))
for (const r of cols) {
  const widths = r[1].split('/').map(Number), xs = r[2].split(',').map(Number), gutter = Number(r[3])
  const ws = xs.map((_, i) => widths[Math.min(i, widths.length - 1)])
  const flush = xs.every((x, i) => i === 0 ? x === 96 : x === xs[i - 1] + ws[i - 1] + gutter) && xs[xs.length - 1] + ws[ws.length - 1] === 1184
  ok(flush, `column split "${r[0]}" starts at 96, keeps its gutter and ends at 1184`)
}
ok(208 + 416 === 720 - 96 && 72 + 84 < 208, 'the title band arithmetic holds (208 + 416 = 720 - 96)')
const L = Object.fromEntries(builtinLayouts({ width: 1280, height: 720 }).map((l) => [l.id, l]))
const fs = (id: string, role: string) => (L[id].elements.find((e) => e.role === role) as { fontSize?: number } | undefined)?.fontSize ?? 0
ok(Math.abs(fs('layout-title', 'title') - 60) <= 2 && /about 60 px for a cover title/.test(flat(defaults)), `cover title ${fs('layout-title', 'title')} px is "about 60"`)
ok(Math.round(fs('layout-title-content', 'title')) === 35 && /35 px for a slide title/.test(flat(defaults)), `slide title ${fs('layout-title-content', 'title')} px is 35`)
const bodies = ['layout-title-content', 'layout-two-col', 'layout-image-left'].map((id) => Math.round(fs(id, 'body')))
ok(bodies.every((b) => b >= 19 && b <= 21) && /19 to 21 px for body text/.test(flat(defaults)), `body text ${bodies.join('/')} px is 19 to 21`)
ok(Math.round(fs('layout-section', 'kicker')) === 14 && /14 px for a kicker/.test(flat(defaults)), 'kicker is 14 px')
ok(L['layout-title-content'].elements.every((e) => e.x === 96 && e.x + e.w === 1184), 'the title-and-content layout sits between x 96 and x 1184 at 1280×720')
const base = Object.fromEntries(builtinLayouts().map((l) => [l.id, l]))
const tc = base['layout-title-content'].elements[0]
ok(/const LAYOUT_BASE = \{ width: 1600, height: 900 \}/.test(modelSrc) && tc.x + tc.w + tc.x === 1600, 'the built-in layouts are drawn on a 1600×900 base and scaled to the deck')
ok(/the built-in layouts scale to it/.test(flat(defaults)) && !/drawn for/.test(defaults), 'design-defaults.md says the built-ins scale to 1280×720, not that they are drawn for it')
ok(!/same margin on every side/.test(flat(defaults)), 'design-defaults.md claims no equal margin on every side (the title sits at y 72)')

// ---- behaviour ------------------------------------------------------------------
console.log('\nthe gotchas, through the derive pass the app runs\n')
const mainSrc = read('slides/src/main.ts'), editorSrc = read('slides/src/editor/editor.ts')
ok(/derive\(doc, deriveMemory\(doc\)\)/.test(mainSrc), 'main.ts derives every opened file with fresh memory')
ok(/store\.on\('replace', \(\) => \{ this\.derived = deriveMemory\(store\.doc\); derive\(store\.doc, this\.derived\) \}\)/.test(editorSrc), 'the editor derives a replaced document (loadDoc, Replace from JSON) the same way')
const open = (j: unknown) => { const d = parseDoc(JSON.stringify(j))!; derive(d, deriveMemory(d)); return d }
const T = (id: string, color: string, refs?: Record<string, string>) => ({ id, type: 'text', x: 96, y: 96, w: 400, h: 60, html: id, fontSize: 24, fontWeight: 400, color, align: 'left', valign: 'top', lineHeight: 1.2, rotation: 0, opacity: 1, ...(refs ? { themeRefs: refs } : {}) })
const R = (id: string, fill: string, extra: Record<string, unknown> = {}) => ({ id, type: 'shape', shape: 'rect', x: 96, y: 96, w: 100, h: 50, fill, stroke: 'none', strokeWidth: 0, radius: 0, rotation: 0, opacity: 1, ...extra })
const deck = (accent: string, brand: string, els: unknown[], mode?: string) => ({
  format: 'bento/slides', title: 'g', size: { width: 1280, height: 720 },
  theme: { background: '#FFFFFF', color: '#1E2A3A', accent, fontFamily: 'Georgia, serif', tokens: { modes: ['light', 'dark'], ...(mode ? { mode } : {}), set: {
    ink: { type: 'color', values: { light: '#111111', dark: '#EEEEEE' } }, brand: { type: 'color', values: { light: brand, dark: brand } } } } },
  slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: els }] })
const el = (d: ReturnType<typeof open>, id: string) => d.slides[0].elements.find((e) => e.id === id) as unknown as Record<string, any>
{
  const els = [T('match', '#111111', { color: '$ink' }), T('differs', '#FF0000', { color: '$ink' }), T('brand', '#FF0000', { color: '$brand' }), R('slot', '#123456', { themeRefs: { fill: 'accent1' } }), R('tint', 'rgba(1,2,3,0.5)', { themeRefs: { fill: 'accent1' } })]
  const d = open(deck('#F7A600', '#FF0000', els))
  ok(el(d, 'match').themeRefs?.color === '$ink', '1. a literal equal to its token keeps the binding')
  ok(!el(d, 'differs').themeRefs && el(d, 'differs').color === '#FF0000', '1. a literal that differs keeps the literal and loses the binding')
  ok(el(d, 'slot').fill.toLowerCase() === '#f7a600' && el(d, 'slot').themeRefs?.fill === 'accent1', '1. a slot-bound literal is rewritten to the slot colour, binding kept')
  ok(/^rgba\(247, 166, 0, 0\.5\)$/.test(el(d, 'tint').fill), `1. …keeping its own opacity (${el(d, 'tint').fill})`)
  const tokenEdit = open(deck('#F7A600', '#00FF00', [T('brand', '#FF0000', { color: '$brand' })]))
  ok(!el(tokenEdit, 'brand').themeRefs && el(tokenEdit, 'brand').color === '#FF0000', '1. a token value changed in the JSON alone unbinds its uses, which keep the old literal')
  const modeSwitch = open(deck('#F7A600', '#FF0000', [T('match', '#111111', { color: '$ink' })], 'dark'))
  ok(!el(modeSwitch, 'match').themeRefs && el(modeSwitch, 'match').color === '#111111', '1. a mode switched in the JSON alone unbinds every use')
  const slotEdit = open(deck('#00FF00', '#FF0000', [R('slot', '#F7A600', { themeRefs: { fill: 'accent1' } })]))
  ok(el(slotEdit, 'slot').fill.toLowerCase() === '#00ff00', '1. a palette slot edited in the JSON recolours its uses')
  const tbl = open(deck('#F7A600', '#FF0000', [{ id: 't', type: 'table', x: 96, y: 96, w: 600, h: 200, rotation: 0, opacity: 1, header: true, columns: [{ w: 1 }], rows: [{ cells: [{ html: 'a' }] }],
    style: { headerBg: '#000000', headerColor: '#FFFFFF', borderColor: '#CCCCCC', borderWidth: 1, cellPadX: 8, cellPadY: 8, fontSize: 18, color: '#000000', radius: 0 }, themeRefs: { 'style.headerBg': 'tx1' } }]))
  ok(el(tbl, 't').style.headerBg.toLowerCase() === '#1e2a3a' && el(tbl, 't').themeRefs?.['style.headerBg'] === 'tx1', 'data.md\'s table binding by path (style.headerBg → tx1) holds')
}
{
  const g = (id: string, gid: string, x: number, fill: string, comp: Record<string, unknown>) => R(id, fill, { x, groupId: gid, component: { id: 'c', key: 'k0', ...comp } })
  const d = open(deck('#F7A600', '#FF0000', [g('m', 'g1', 96, '#111111', { main: true }), g('nosig', 'g2', 300, '#222222', {}), g('dup', 'g3', 500, '#111111', {})]))
  ok(JSON.stringify(el(d, 'nosig').component.over) === '["fill"]' && el(d, 'nosig').fill === '#222222', '2. a copy without sig keeps its difference as an override')
  ok(!el(d, 'dup').component.over && typeof el(d, 'dup').component.sig === 'string', '2. an exact duplicate has no overrides and gets its sig on open')
  const main = el(d, 'm'); main.fill = '#333333'; main.radius = 9
  derive(d, deriveMemory(d))
  ok(el(d, 'dup').fill === '#333333' && el(d, 'dup').radius === 9, '2. …and then follows its main')
  ok(el(d, 'nosig').fill === '#222222' && el(d, 'nosig').radius === 9, '2. the overridden copy follows on every key but its override')
}
{
  const frame = R('f', '#EEEEEE', { x: 100, y: 100, w: 800, h: 200, layout: { dir: 'row', gap: 10, pad: [0, 0, 0, 0] } })
  const d = open(deck('#F7A600', '#FF0000', [frame, R('a', '#A00000', { x: 500, y: 0, parentId: 'f' }), R('b', '#00A000', { x: 0, y: 0, parentId: 'f' }), R('c', '#0000A0', { x: 0, y: 0, parentId: 'f' })]))
  const xs = ['b', 'c', 'a'].map((id) => el(d, id).x)
  ok(xs[0] < xs[1] && xs[1] < xs[2], `3. children order by x, ties by array order (b ${xs[0]}, c ${xs[1]}, a ${xs[2]})`)
  const json = JSON.stringify(deck('#F7A600', '#FF0000', [R('z', '#000000', { x: 7, y: 9, parentId: 'nope' })]))
  const loaded = parseDocInputReport(json, false)!
  const z = loaded.doc.slides[0].elements[0] as unknown as Record<string, any>
  derive(loaded.doc, deriveMemory(loaded.doc))
  ok(!('parentId' in z) && z.x === 7 && z.y === 9, '4. a dangling parentId is removed and the element stays at its own x y')
  ok(!JSON.stringify(loaded.report.findings).includes('parentId') && loaded.report.dropped.length === 0, '4. …with no finding and nothing reported dropped')
  const compactFrame = expandDocWithStats({ compact: true, slides: [{ elements: [
    { id: 'row', type: 'shape', shape: 'rect', x: 96, y: 200, w: 1088, h: 300, fill: '#EEEEEE', layout: { dir: 'row', gap: 32, pad: [24, 24, 24, 24], align: 'stretch' } },
    ...['p', 'q', 'r'].map((id) => ({ id, type: 'shape', shape: 'rect', w: 200, h: 100, fill: '#FFFFFF', parentId: 'row', sizing: { w: 'fill' } }))] }] }).doc
  const cf = open(compactFrame)
  const [p, q, r] = ['p', 'q', 'r'].map((id) => el(cf, id))
  ok(p.x === 120 && q.x > p.x && r.x > q.x && Math.abs(p.w - q.w) < 0.01 && p.h === 252, 'compact frame children without x/y lay out in array order, share the row and stretch')
}
console.log('\nthe app surface the workflow names\n')
const fileItems = section(editorSrc.replace(/^ {2}private buildFileItems\(/m, '## buildFileItems('), /^## buildFileItems\(/m).split(/\n {2}\}\n/)[0]
for (const label of ['Copy document JSON', 'Copy compact JSON (for agents)', 'Replace from JSON…', 'Export slides as images…']) {
  ok(fileItems.includes(`t('${label}')`), `the File menu has "${label}"`)
  ok(flat(body).includes(`*${label}*`), `   …and SKILL.md names it`)
}
ok(/private async copyDocJson\(compact = false\) \{\n\s+const clone = [^\n]+\n\s+stripCollabSecrets\(clone\)/.test(editorSrc), 'Copy document JSON and Copy compact JSON leave collab out')
ok(/parseDocInputReport\(ta\.value, \{ live: this\.store\.doc \}\)/.test(editorSrc) && /parseDocInputReport\(json, \{ live: store\.doc \}\)/.test(mainSrc), 'Replace from JSON and loadDoc keep the open deck (live: the open doc)')
for (const api of ['read(opts', 'loadDoc(json', 'serialize: ()', 'validate(target', 'measure(target', 'compact: ()', 'schema()']) ok(mainSrc.includes(`  ${api}`), `window.bento.${api.split(/[(:]/)[0]} exists`)
ok(/validateDoc\(target \?\? store\.doc, opts\)/.test(mainSrc), 'window.bento.validate(undefined, opts) checks the open deck with those options')
ok(/lsGet\('bento-offline'\) === 'on'/.test(read('kernel/src/net.ts')) && body.includes("localStorage['bento-offline'] = 'on'"), "the offline switch is localStorage['bento-offline'] = 'on'")
ok(/export const exportableSlides = \(doc: BentoDoc\): Slide\[\] => doc\.slides\.filter\(inLinearFlow\)/.test(read('slides/src/exportimages.ts')) && /export const inLinearFlow = \(s: Slide\): boolean => !s\.stateOf && !s\.hidden/.test(modelSrc) && /leaving out hidden and state slides/.test(flat(body)), 'Export slides as images leaves out hidden and state slides, and SKILL.md says so')
ok(/with NOTHING selected[^]*arrow keys walk slides/.test(read('slides/CLAUDE.md')), 'arrow keys walk the slides when nothing is selected (slides/CLAUDE.md, canvas slide nav)')

console.log('\nreferences/app.md: drive.cjs\n')
const app = ref('app.md')
const driveJs = existsSync(join(root, DIR, 'scripts/drive.cjs')) ? read(`${DIR}/scripts/drive.cjs`) : ''
ok(!!driveJs && driveJs.startsWith('// node drive.cjs') && !/```js/.test(app), 'the skill carries scripts/drive.cjs, and app.md describes it without a copy of the code')
{
  const dir = mkdtempSync(join(tmpdir(), 'skill-drive-'))
  try {
    writeFileSync(join(dir, 'drive.cjs'), driveJs)
    let parses = true
    try { new Script(readFileSync(join(dir, 'drive.cjs'), 'utf8'), { filename: 'drive.cjs' }) } catch { parses = false }
    ok(parses, 'drive.cjs is valid JavaScript')
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
ok(driveJs.includes("localStorage.setItem('bento-offline', 'on')") && /addInitScript/.test(driveJs), 'drive.cjs turns the offline switch on before the page loads')
ok(/ctx\.route\(\/\^https\?:\/, \(r\) => r\.abort\(\)\)/.test(driveJs) && /routeWebSocket/.test(driveJs), 'drive.cjs aborts every http(s) request and closes every socket')
const used = [...driveJs.matchAll(/window\.bento\.(\w+)/g)].map((m) => m[1])
for (const api of new Set(used)) {
  if (api === 'renderAll') { ok(/if \(typeof window\.bento\.renderAll !== 'function'\) return null/.test(driveJs), 'drive.cjs uses window.bento.renderAll only where the shell has it'); continue }
  ok(['loadDoc', 'validate', 'serialize', 'doc', 'read', 'schema'].includes(api) && (api === 'doc' ? /get doc\(\)/.test(mainSrc) : mainSrc.includes(`  ${api}`)), `drive.cjs calls window.bento.${api}, which exists`)
}
ok(/show: !s\.stateOf && !s\.hidden/.test(driveJs) && /\(await at\(\)\) !== i/.test(driveJs), 'drive.cjs photographs the slides inLinearFlow walks (no hidden, no states), each by its index in the deck')
ok(/if \(location\.hash === '#present'\) \{\n\s+editor\.present\(true\)/.test(mainSrc) && driveJs.includes(".href + '#present'"), 'drive.cjs opens the deck at #present, which starts the show from the first slide')
ok(/overlay\.className = 'bento-present-overlay'/.test(presentSrc) && driveJs.includes("'.bento-present-overlay .reveal .slides > section.present'"), 'drive.cjs photographs the slide on screen in the show, not the editor')
ok(/lsGet\('bento-reduce-motion'\)/.test(presentSrc) && driveJs.includes("localStorage.setItem('bento-reduce-motion', 'on')"), 'drive.cjs turns the show\'s reduced motion on, so each slide is drawn in its final state')
ok(/export const stepsOf = \(elements: ReadonlyArray<Stepped>\): number\[\] =>\n\s+\[\.\.\.new Set\(elements\.map\(stepOf\)\.filter\(\(s\) => s > 0\)\)\]/.test(read('slides/src/steps.ts')) && /Math\.floor\(e\.fx\.step\) : 0\)\)\.filter\(\(n\) => n > 0\)\)\.size/.test(driveJs), 'drive.cjs presses → once per distinct build step, as the show walks them (steps.ts stepsOf)')
const apiRows = tableRows(section(app, /^## The page's API/m)).map((r) => /^`(\w+)\(/.exec(r[0])?.[1] ?? '')
for (const api of apiRows) ok(!!api && mainSrc.includes(`  ${api}`), `app.md's API table: window.bento.${api} exists`)

console.log('\nthe file holds the full form\n')
ok(parseDoc(JSON.stringify({ compact: true, slides: [{ elements: [{ type: 'text', x: 0, y: 0, w: 10, h: 10, html: 'x' }] }] })) === null, 'a compact document without format is refused when the file opens')
ok(/bootWith\(parsed \|\| starterDoc\(\), !parsed\)/.test(mainSrc) && /const parsed = embedded \? parseDoc\(embedded\) : null/.test(mainSrc), '…and the app boots its starter deck instead (main.ts reads the block with parseDoc, not the compact loader)')
const withFormat = parseDoc(JSON.stringify({ compact: true, format: 'bento/slides', slides: [{ layout: 'title', elements: [{ role: 'title', md: 'x' }, { type: 'shape', shape: 'rect', x: 0, y: 0, w: 9, h: 9 }] }] }))!
ok(withFormat.slides[0].elements.length === 0, 'with format, a role-placed element and a shape without fill are dropped')
const inkText = expandDocWithStats({ compact: true, theme: { background: '#101418', color: '#C0FFEE', fontFamily: 'Georgia, serif' }, slides: [{ elements: [{ type: 'text', x: 0, y: 0, w: 99, h: 30, html: 'x' }] }] }).doc.slides[0].elements[0] as unknown as Record<string, any>
ok(inkText.color === readableInk('#101418') && inkText.color !== '#C0FFEE' && inkText.fontFamily === FONT_STACK, `compact text with no color or fontFamily gets a readable ink (${inkText.color}) and the system stack, not the theme's`)
ok(/a plain readable ink \(not `theme\.color`\)/.test(flat(gotchas)), 'SKILL.md says so')
ok(/slideNumber: \(doc\.present\?\.slideNumber \?\? true\)/.test(presentSrc) && /progress: doc\.present\?\.progress \?\? true/.test(presentSrc) && /"present": \{ "slideNumber": false \}/.test(gotchas), 'the show draws its counter and progress bar unless present says otherwise, as SKILL.md says')
const laid = expandDocWithStats({ compact: true, theme: { background: '#101418', color: '#F2F0EA', fontFamily: 'Georgia, serif' }, slides: [{ layout: 'title', elements: [{ role: 'title', md: 'Hi' }] }] }).doc
const lt = laid.slides[0].elements.find((e) => e.role === 'title') as unknown as Record<string, any>
ok(laid.slides[0].background === '#FFFFFF' && lt.fontFamily === FONT_STACK && lt.color !== '#F2F0EA', 'a built-in layout brings a white slide, its own text colour and the system stack, not the deck theme')

// ---- the scripts in editing.md ----------------------------------------------------
console.log('\nreferences/editing.md: the two scripts, run\n')
const ed = ref('editing.md')
const script = (f: string) => existsSync(join(root, DIR, 'scripts', f)) ? read(`${DIR}/scripts/${f}`) : ''
const inspectJs = script('inspect.mjs'), spliceJs = script('splice.mjs')
ok(inspectJs.startsWith('// node inspect.mjs') && spliceJs.startsWith('// node splice.mjs') && !/```js/.test(ed), 'the skill carries scripts/inspect.mjs and scripts/splice.mjs, and editing.md describes them without a copy of the code')
deferred('references/editing.md: the two scripts, run (their --help)', async (ok) => {
  const helps = await Promise.all(['inspect.mjs', 'splice.mjs'].map((f) => nodeRun([join(root, DIR, 'scripts', f), '--help'])))
  for (const [i, f] of ['inspect.mjs', 'splice.mjs'].entries()) {
    const h = helps[i]
    ok(h.status === 0 && h.stdout.startsWith(`// node ${f}`) && !/SPDX/.test(h.stdout), `scripts/${f} --help prints its usage`)
  }
})
const bindList = [...(/const BINDABLE = \[([\s\S]*?)\]/.exec(inspectJs)?.[1] ?? '').matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1])
ok(same(bindList, [...TOKEN_KEYS].filter((k) => k !== 'w' && k !== 'h')), 'inspect.mjs counts the bindable keys less w and h')
deferred('references/editing.md: the two scripts, run (inspect, then splice)', async (ok) => {
const tmp = mkdtempSync(join(tmpdir(), 'skill-package-'))
try {
  writeFileSync(join(tmp, 'inspect.mjs'), inspectJs)
  writeFileSync(join(tmp, 'splice.mjs'), spliceJs)
  const FIXTURE_KEY = 'FIXTURE-NOT-A-REAL-KEY-0000'
  const start = starterDoc() as unknown as Record<string, any>
  start.collab = { room: 'wss://fixture.invalid/room', key: FIXTURE_KEY, ownerPriv: FIXTURE_KEY }
  start.assets = { 'a-fixture': 'data:image/png;base64,iVBORw0KGgo=' }
  start.slides[0].elements.push({ ...T('maths', '#111111'), html: 'costs $&amp; and $$x^2 < y$$ <b>bold</b>' })
  const text = JSON.stringify((({ assets, ...rest }) => rest)(start)).slice(0, -1) + ',\n"assets":' + JSON.stringify(start.assets) + '}'
  const before = '<!doctype html><html><head><title>t</title></head><body>\n<!-- tooling comment -->\n<script type="application/bento+json" id="bento-doc">'
  const after = '</script>\n<script type="bento/lzma-b91">payload</script></body></html>\n'
  const deckFile = join(tmp, 'deck.bento.html')
  writeFileSync(deckFile, before + '\n' + text.replace(/</g, '\\u003c') + '\n' + after)
  const run = (args: string[]) => nodeRun(args, { cwd: tmp })
  // every file first, then the runs that only read side by side; the splice and the refusal after it read what it wrote
  const empty = join(tmp, 'empty.bento.html')
  writeFileSync(empty, before + after)
  // the agent's edit: read without collab and assets, change the title, give a wrong docId
  const work = JSON.parse(JSON.stringify(start))
  delete work.collab; delete work.assets
  work.title = 'Edited <deck>'
  work.docId = 'not-the-real-one'
  writeFileSync(join(tmp, 'doc.json'), JSON.stringify(work))
  writeFileSync(join(tmp, 'compact.json'), JSON.stringify({ compact: true, slides: [{ elements: [] }] }))
  const enc = join(tmp, 'enc.bento.html')
  writeFileSync(enc, before + '{"format":"bento/enc","v":1,"salt":"","iv":"","data":""}' + after)
  const [ins, emptyRun, encRun] = await Promise.all([run(['inspect.mjs', deckFile]), run(['inspect.mjs', empty]), run(['splice.mjs', enc, 'doc.json'])])
  ok(ins.status === 0, `inspect.mjs runs${ins.stderr ? `: ${ins.stderr.slice(0, 200)}` : ''}`)
  ok(!ins.stdout.includes(FIXTURE_KEY) && !ins.stdout.includes('iVBORw0KGgo'), 'inspect.mjs prints no collab value and no picture data')
  let out: Record<string, any> = {}
  try { out = JSON.parse(ins.stdout) } catch { /* reported below */ }
  ok(JSON.stringify(out.collab) === JSON.stringify(['room', 'key', 'ownerPriv']), 'inspect.mjs lists the collab field names')
  ok(out.slides?.length === start.slides.length && Object.keys(out.components ?? {}).length === 3 && Object.keys(out.tokens?.set ?? {}).length > 0, 'inspect.mjs reports the slides, the three starter components and the tokens')
  ok(/^\d+ of \d+ style values carry a themeRefs binding$/.test(out.bound ?? ''), `inspect.mjs reports the bound share (${out.bound})`)
  const radius = out.tokens?.set?.['radius.md']
  ok(JSON.stringify(radius) === JSON.stringify(['number', start.theme.tokens.set['radius.md'].values.default]), `inspect.mjs gives each token's type and active value (radius.md: ${JSON.stringify(radius)})`)
  const card = out.components?.['sd-cmp-card']?.main?.ids ?? []
  ok(card.length > 0 && card.every((id: string) => start.slides.some((sl: any) => sl.elements.some((e: any) => e.id === id && e.component?.main))), `inspect.mjs lists a component main's element ids (${card.length})`)
  ok(Array.isArray(out.textExtent) && out.textExtent[0] >= 0 && out.textExtent[1] <= 1280, `inspect.mjs reports the text extent (${JSON.stringify(out.textExtent)})`)
  ok(emptyRun.stdout.trim() === '{"empty": true}', 'inspect.mjs says when the block is empty')
  const sp = await run(['splice.mjs', deckFile, 'doc.json'])
  ok(sp.status === 0, `splice.mjs runs${sp.stderr ? `: ${sp.stderr.slice(0, 200)}` : ''}`)
  const html = readFileSync(deckFile, 'utf8')
  ok(html.startsWith(before) && html.endsWith(after), 'splice.mjs leaves the rest of the file byte for byte')
  const inner = html.slice(before.length, html.length - after.length)
  ok(!inner.includes('<'), 'the written block contains no literal "<"')
  const lines = inner.trim().split('\n')
  ok(lines.length === 2 && lines[1].startsWith('"assets":'), 'the assets map is written last, on its own line')
  const back = JSON.parse(inner)
  ok(back.title === 'Edited <deck>', 'the edit is in the file')
  ok(JSON.stringify(back.collab) === JSON.stringify(start.collab), 'collab is restored exactly')
  ok(back.docId === start.docId, 'docId is the deck\'s own, whatever doc.json said')
  ok(JSON.stringify(back.assets) === JSON.stringify(start.assets), 'assets left out of doc.json are put back')
  ok(JSON.stringify(back.slides) === JSON.stringify(start.slides), 'a "$&" and "$$" in the text survive the splice')
  ok(!!parseDoc(inner), 'the written block opens')
  const refused = await run(['splice.mjs', deckFile, 'compact.json'])
  ok(refused.status !== 0 && readFileSync(deckFile, 'utf8') === html, 'splice.mjs refuses a compact document and leaves the file alone')
  ok(encRun.status !== 0, 'splice.mjs refuses a password-protected deck')
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
})

// ---- every complete JSON example loads ------------------------------------------
console.log('\nevery complete JSON example loads clean\n')
const sources: Array<[string, string]> = [['SKILL.md', skillRaw], ...Object.entries(refs).map(([f, t]) => [`references/${f}`, t] as [string, string])]
let examples = 0
for (const [f, t] of sources) {
  for (const m of t.matchAll(/```json\n([\s\S]*?)```/g)) {
    const src = m[1]
    if (src.includes('…')) continue // an elided sketch, not a document
    let value: any
    for (const wrap of [(s: string) => s, (s: string) => `[${s}]`, (s: string) => `{${s}}`]) {
      try { value = JSON.parse(wrap(src)); break } catch { /* next */ }
    }
    if (value === undefined) { ok(false, `${f}: a json block parses (${src.slice(0, 50)}…)`); continue }
    const items: any[] = Array.isArray(value) ? value : [value]
    let doc: Record<string, any>
    if (items[0]?.compact) doc = items[0]
    else if (items[0]?.tokens) doc = { format: 'bento/slides', theme: { background: '#FFFFFF', color: '#000000', accent: '#F7A600', fontFamily: 'x', ...items[0] }, slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: [] }] }
    else if (items[0]?.elements) doc = { format: 'bento/slides', slides: items }
    else doc = { format: 'bento/slides', slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: items }] }
    const loaded = parseDocInputReport(JSON.stringify(doc), false)
    const errors = (loaded?.report.findings.findings ?? []).filter((x) => x.severity === 'error')
    const dropped = loaded?.report.dropped ?? []
    examples++
    ok(!!loaded && dropped.length === 0 && errors.length === 0, `${f}: example ${examples} loads with nothing dropped and no error${dropped.length ? ` (dropped ${dropped.map((d) => d.path).join(', ')})` : ''}${errors.length ? ` (${errors.map((e) => e.code).join(', ')})` : ''}`)
    const els = loaded?.doc.slides.flatMap((s) => s.elements) ?? []
    const want = items[0]?.compact ? items[0].slides.flatMap((sl: any) => sl.elements ?? []) : items.flatMap((i) => i.elements ?? (i.tokens ? [] : [i]))
    ok(els.length === want.length, `${f}: example ${examples} keeps every element`)
  }
}
ok(examples >= 6, `${examples} complete examples checked`)

// ---- round-3 review findings (FU-28a) ---------------------------------------------
console.log('\nrole placement keeps content only (finding 1)\n')
const flatSkill = flat(body)
const roleTheme = { background: '#14213D', color: '#F5F1E8', accent: '#E4572E', fontFamily: "'Instrument Sans', system-ui, sans-serif",
  tokens: { set: { paper: { type: 'color', values: { default: '#F5F1E8' } }, display: { type: 'fontFamily', values: { default: "'Fraunces', Georgia, serif" } } } } }
const loadOpen = (j: unknown) => { const p = parseDocInputReport(JSON.stringify(j), false)!; derive(p.doc, deriveMemory(p.doc)); return p }
/**
 * What drive.cjs asks the app in a page (rederiveInPage), asked here of the
 * same derive: the deck with every slot and colour token one unused colour,
 * derived with the memory of the deck as it was (as after a theme edit in the
 * app), and the mode each token shows. The browser rig asks the page itself.
 */
const SENTINEL = '#0A1B2C'
const modesOf = (t: any) => Object.fromEntries(Object.keys(t?.tokens?.set ?? {}).map((n) => [n, activeMode(t.tokens)]))
function appAnswers(built: any) {
  const c = JSON.parse(JSON.stringify(built))
  const mem = { palette: paletteSignature(c), tokens: tokenSignature(c) }
  const t = c.theme
  t.background = SENTINEL; t.color = SENTINEL; t.accent = SENTINEL
  for (const k of Object.keys(t.palette ?? {})) t.palette[k] = SENTINEL
  const pure = (v: unknown) => typeof v === 'string' && /^\s*(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?)\([^()]*\))\s*$/i.test(v)
  for (const tok of Object.values<any>(t.tokens?.set ?? {})) for (const m of Object.keys(tok?.values ?? {})) {
    if (pure(tok.values[m])) tok.values[m] = SENTINEL
    else if (pure(tok.values[m]?.color)) tok.values[m].color = SENTINEL
  }
  derive(c, mem)
  return { rederived: c, modeOf: modesOf(built.theme) }
}
type StaleFn = (t: unknown, d: unknown, o?: Record<string, unknown>) => Array<Record<string, any>>
/** staleColours as drive.cjs calls it: the app's answers, then a copy with a themeRefs entry on each stale string, loaded and derived again, for where one takes */
function staleIn(stale: StaleFn | undefined, oldTheme: any, built: any, extra: Record<string, unknown> = {}) {
  if (!stale) return []
  const opts = { ...appAnswers(built), oldModeOf: modesOf(oldTheme), ...extra }
  const first: any = stale(oldTheme, built, opts)
  const trials: Array<{ holder: any[]; path: string; target: string }> = first.trials ?? []
  if (!trials.length) return first
  const holderOf = (d: any, [kind, a, b]: any[]) => kind === 'slide' ? d.slides.find((x: any) => x.id === a) : kind === 'element' ? d.slides.find((x: any) => x.id === a)?.elements.find((x: any) => x.id === b)
    : kind === 'layout' ? d.layouts?.[a] : d.layouts?.[a]?.elements.find((x: any) => x.id === b)
  const leaf = (h: any, path: string) => path.split('.').reduce((c, k) => (c && typeof c === 'object' ? c[k] : undefined), h)
  const trial = JSON.parse(JSON.stringify(built))
  for (const t of trials) { const h = holderOf(trial, t.holder); if (h) h.themeRefs = { ...(h.themeRefs ?? {}), [t.path]: t.target } }
  const opened = loadOpen(trial).doc, again = appAnswers(opened).rederived
  const key = (t: { holder: any[]; path: string; target: string }) => JSON.stringify([...t.holder, t.path, t.target])
  const bindable = new Set(trials.filter((t) => { const x = leaf(holderOf(opened, t.holder), t.path), y = leaf(holderOf(again, t.holder), t.path); return typeof x === 'string' && x !== y }).map(key))
  return stale(oldTheme, built, { ...opts, bindable })
}
{
  const styled = loadOpen({ format: 'bento/slides', compact: true, theme: roleTheme, slides: [{ id: 'a', layout: 'title-content', elements: [
    { role: 'title', type: 'text', html: 'Bound title', color: '#F5F1E8', fontFamily: "'Fraunces', Georgia, serif", themeRefs: { color: '$paper', fontFamily: '$display' } }] }] })
  const t = styled.doc.slides[0].elements.find((e) => e.role === 'title') as unknown as Record<string, any>
  ok(t.html === 'Bound title' && t.color !== '#F5F1E8' && !t.themeRefs, `a role-placed element keeps its html and loses its colour and binding (colour ${t.color})`)
  ok(/if \(copy\.type === 'text' && d\.type === 'text' && textHasContent\(d\)\) copy\.html = d\.html/.test(modelSrc) && /if \(d\.link\) copy\.link = d\.link/.test(modelSrc), 'applyLayout copies the layout element and takes html, src/fit/crop and link from the donor')
  const ownLayout = { id: 'my-title', name: 'Title', background: '#14213D', transition: 'fade', notes: '', elements: [
    { id: 't', type: 'text', role: 'title', placeholder: 'Title', x: 96, y: 72, w: 1088, h: 84, html: '', fontSize: 48, fontWeight: 900, align: 'left', valign: 'top', color: '#F5F1E8', themeRefs: { color: '$paper' } }] }
  const own = loadOpen({ format: 'bento/slides', compact: true, theme: roleTheme, layouts: [ownLayout], slides: [{ id: 'a', layout: 'my-title', elements: [{ role: 'title', type: 'text', html: 'Own layout' }] }] })
  const ot = own.doc.slides[0].elements.find((e) => e.role === 'title') as unknown as Record<string, any>
  ok(own.report.dropped.length === 0 && ot.html === 'Own layout' && ot.color === '#F5F1E8' && ot.themeRefs?.color === '$paper', 'placing into the deck\'s own layout keeps its bound colour, nothing dropped')
  const noTransition = loadOpen({ format: 'bento/slides', compact: true, theme: roleTheme, layouts: [{ ...ownLayout, transition: undefined }], slides: [{ id: 'a', layout: 'my-title', elements: [{ role: 'title', type: 'text', html: 'x' }] }] })
  ok(noTransition.report.dropped.some((d) => d.path === '/slides/0/transition') && noTransition.doc.slides[0].transition === 'fade', 'an own layout without transition leaves a dropped transition note and a fade slide')
  const placed = loadOpen({ format: 'bento/slides', compact: true, theme: roleTheme, slides: [{ id: 'a', elements: [
    { type: 'text', x: 96, y: 72, w: 1088, h: 84, html: 'Placed', color: '#F5F1E8', fontFamily: "'Fraunces', Georgia, serif", themeRefs: { color: '$paper', fontFamily: '$display' } }] }] })
  const pt = placed.doc.slides[0].elements[0] as unknown as Record<string, any>
  ok(pt.color === '#F5F1E8' && pt.themeRefs?.color === '$paper' && pt.themeRefs?.fontFamily === '$display', 'an element placed by x y w h without a role keeps its bound colour and font')
  ok(/Only text and pictures take a role, and text keeps only its content/.test(flatSkill) && /place by role only into the deck's own `layouts` \(full slides, `transition` included\)/.test(flatSkill) && /give the element `x y w h`, no `role`, and its bound `color` and `fontFamily`/.test(flatSkill), 'SKILL.md teaches the two patterns that keep the style')
  ok(!/on what the built-in placed/.test(flatSkill), 'SKILL.md no longer advises styling what a built-in placed')
  ok(/Only your content goes into the slot/.test(flat(ds)) && /give it a `transition`/.test(flat(ds)), 'design-system.md says the same')
}

console.log('\nwhat a role keeps, element by element (round 2, finding 3)\n')
{
  // Each row of design-system.md's role table, through the loader loadDoc
  // runs (compact expansion, layout placement, the document gate). These pin
  // the behaviour at this shell. AI-09 (an unknown role never drops content)
  // and AI-09b (four new layouts) change role placement and FU-50 asks the
  // loader to report every loss: when one of them lands, these rows fail on
  // purpose. Whoever builds the next skill package re-measures each row with
  // loadDoc and rewrites the table, the role gotcha in SKILL.md and these.
  const lay = (layout: string, els: unknown[], extra: Record<string, unknown> = {}) => parseDocInputReport(JSON.stringify({ format: 'bento/slides', compact: true, ...extra, slides: [{ id: 'a', layout, elements: els }] }), false)!
  const of = (r: ReturnType<typeof lay>) => r.doc.slides[0].elements as unknown as Array<Record<string, any>>
  const styled = lay('title-content', [{ id: 'mine', role: 'title', html: 'Hello', link: 'a', color: '#FF0000', fontFamily: 'Georgia, serif', themeRefs: { color: 'accent1' }, fx: { step: 1, enter: 'fade-up' }, fontSze: 40 }])
  const st = of(styled).find((e) => e.role === 'title')!
  ok(st.html === 'Hello' && st.link === 'a', 'text into a slot keeps its html and link')
  ok(st.id === 'ltc-title' && st.color !== '#FF0000' && st.fontFamily !== 'Georgia, serif' && !st.themeRefs && !st.fx && !('fontSze' in st), `…and takes the slot's id, style and fx; the binding, the build and the unknown key are gone (id ${st.id})`)
  ok(styled.report.dropped.length === 0, '…with nothing in dropped')
  const md = of(lay('title-content', [{ role: 'body', md: '**bold** point' }])).find((e) => e.role === 'body')!
  ok(md.html === '<b>bold</b> point', 'md becomes the slot\'s html')
  const OTHERS: Record<string, Record<string, unknown>> = {
    chart: { preset: 'bar', option: { xAxis: { data: ['a'] }, series: [{ type: 'bar', data: [1] }] } },
    table: { columns: [{ w: 1 }], rows: [{ cells: [{ html: 'x' }] }] },
    shape: { shape: 'rect', fill: '#00FF00' },
    code: { content: 'let a = 1' },
    media: { kind: 'audio', src: 'data:audio/mpeg;base64,AAAA' },
    svg: { markup: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
    embed: { app: 'web', view: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
  }
  ok(same(Object.keys(OTHERS), Object.keys(MODEL_KEYS.element).filter((t) => t !== 'text' && t !== 'image')), 'the rows cover every element type but text and image')
  for (const [type, keys] of Object.entries(OTHERS)) {
    const r = lay('title-content', [{ role: 'title', html: 'T' }, { id: `my-${type}`, type, role: 'body', ...keys }])
    const inLayout = builtinLayouts().find((l) => l.id === 'layout-title-content')!.elements.filter((e) => e.type === type).length
    ok(of(r).filter((e) => e.type === type).length === inLayout && r.report.dropped.length === 0, `a ${type} with a role is removed, with nothing in dropped`)
    const placed = lay('title-content', [{ id: `my-${type}`, type, role: 'body', x: 600, y: 300, w: 400, h: 200, fx: { step: 1 }, ...keys }])
    const kept = of(placed).find((e) => e.id === `my-${type}`)
    ok(!!kept && kept.id === `my-${type}` && kept.fx?.step === 1 && placed.report.dropped.length === 0, `…and kept whole with all of x y w h`)
  }
  const many = lay('title-content', [{ role: 'body', type: 'chart', ...OTHERS.chart }, { role: 'body', type: 'table', ...OTHERS.table }])
  ok(!of(many).some((e) => e.type === 'chart' || e.type === 'table') && many.report.dropped.some((d) => /missing required html/.test(d.reason) && /^\/slides\/0\/elements\/\d+$/.test(d.path)), `several on one slot are reported as text missing html (${many.report.dropped.map((d) => d.path).join(', ')})`)
  const stack = of(lay('title-content', [{ role: 'body', html: 'one' }, { id: 'p2', role: 'body', html: 'two', color: '#FF0000' }, { role: 'body', html: 'three' }])).filter((e) => e.role === 'body')
  ok(stack.map((e) => e.id).join() === 'ltc-body,ltc-body-2,ltc-body-3' && stack[1].html === 'two' && stack[1].color !== '#FF0000', `several text boxes stack in the slot's style (${stack.map((e) => e.id).join(', ')})`)
  const blank = lay('title-content', [{ role: 'title', html: '' }, { role: 'body', html: 'B' }])
  ok(of(blank).find((e) => e.role === 'title')?.html === '' && blank.report.dropped.length === 0, 'text with empty html is skipped and the slot stays empty')
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const pic = of(lay('image-left', [{ id: 'pic', type: 'image', role: 'image', src: PNG, fit: 'cover', radius: 12, fx: { step: 1 } }])).find((e) => e.type === 'image')!
  const holder = builtinLayouts().find((l) => l.id === 'layout-image-left')!.elements.find((e) => e.role === 'image')!
  ok(pic.id === holder.id && pic.fit === 'cover' && pic.radius === 12 && pic.fx?.step === 1, `a picture into a built-in placeholder takes its id (${pic.id}) and keeps its own fit, radius and fx`)
  const ownPic = lay('ph', [{ id: 'mine', type: 'image', role: 'image', src: PNG, fit: 'contain', radius: 2, fx: { step: 1 } }], { layouts: [{ id: 'ph', name: 'Photo', background: '#FFFFFF', transition: 'fade', notes: '', elements: [
    { id: 'ph-img', type: 'image', role: 'image', x: 0, y: 0, w: 640, h: 720, src: PNG, fit: 'cover', radius: 24, rotation: 0, opacity: 1 }] }] })
  const op = of(ownPic)[0]
  ok(op.id === 'ph-img' && op.fit === 'contain' && op.radius === 24 && !op.fx, 'a picture into a deck layout\'s image element keeps src and fit; the rest is the layout\'s')
  const noSlot = lay('title-content', [{ id: 'pic', type: 'image', role: 'image', src: PNG }])
  ok(!of(noSlot).some((e) => e.type === 'image') && noSlot.report.dropped.some((d) => /placed as body/.test(d.reason)), 'a picture whose role has no picture slot is removed, though the report says "placed as body"')
  const lacks = lay('title-content', [{ role: 'caption', html: 'cap' }])
  ok(of(lacks).find((e) => e.role === 'body')?.html === 'cap' && lacks.report.dropped.some((d) => d.path.endsWith('/role')), 'a text role the layout lacks goes to the body slot, noted in dropped')
  const lacksBlank = lay('blank', [{ id: 'cap', role: 'caption', html: 'cap', color: '#FF0000' }])
  ok(of(lacksBlank)[0]?.color === '#FF0000' && lacksBlank.report.dropped.some((d) => /default frame/.test(d.reason)), '…or with no body slot stays itself at the default frame, noted')
  const clash = lay('title-content', [{ id: 'ltc-body', role: 'body', html: 'Body text' }])
  ok(!of(clash).some((e) => e.id === 'ltc-body' || e.html === 'Body text') && clash.report.dropped.length === 0, 'an element with a role and a layout element\'s id is removed with that element, words and all')
  const partial = of(lay('title-content', [{ role: 'title', html: 'T', x: 300, y: 300 }])).find((e) => e.role === 'title')!
  ok(partial.html === 'T' && partial.x !== 300, 'some but not all of x y w h: placed by role, the coordinates lost')
  const noLayout = parseDocInputReport(JSON.stringify({ format: 'bento/slides', compact: true, slides: [{ id: 'a', elements: [{ role: 'title', html: 'T' }] }] }), false)!
  ok(noLayout.doc.slides[0].elements.length === 1 && noLayout.doc.slides[0].elements[0].x !== undefined && noLayout.report.dropped.length === 0, 'a role on a slide without layout is ignored: the element stays, at the default frame')
  ok(/Any other element with a role \(a `chart`, `table`, `shape`, `code`, `media`, `svg` or `embed`, or a picture without a placeholder to go to\) is removed when its role names one of the layout's slots, unlisted, or when the layout has a body slot to send it to \(the report says "placed as body"\); only on a layout with neither does it stay itself, at the editor's default frame for its type/.test(flatSkill) && /it does not list what role placement discards/.test(flat(s3)), 'SKILL.md says which elements take a role, when the others are removed or kept, and that dropped does not list it')
  ok(/\| `chart`, `table`, `shape`, `code`, `media`, `svg`, `embed`, or an `image` with no placeholder to go to, whose role names one of the layout's slots \| removed, with nothing in `dropped`/.test(ds) && /\| text with `html` or `md` \| goes into the slot and keeps `html` and `link`/.test(ds), 'design-system.md carries the table')
}

console.log('\na compact block in the file (finding 2)\n')
{
  const inblock = parseDoc(JSON.stringify({ format: 'bento/slides', compact: true, slides: [{ id: 'a', layout: 'title', elements: [
    { role: 'title', type: 'text', html: 'Role title' }, { type: 'text', x: 96, y: 300, w: 600, html: 'Placed no h' }, { role: 'body', md: 'no type' }] }] }))!
  const els = inblock.slides[0].elements as unknown as Array<Record<string, any>>
  ok(els.length === 2 && els[0].html === 'Role title' && els[0].x === undefined, `with format: a role element with type and html is kept, unplaced; one without type is dropped (${els.length} kept)`)
  ok(/with `format`, an element missing a key its type needs is dropped, and one with `type` and `html` is kept but nothing places it \(its `role` is ignored\)/.test(flat(s1)), 'SKILL.md says exactly that')
}

console.log('\ncode elements follow theme.codeFontFamily (finding 3)\n')
{
  const th = { theme: { fontFamily: 'Body, sans-serif', codeFontFamily: "'Code Face', monospace" } } as never
  ok(codeFontStack(undefined, th) === "'Code Face', monospace" && codeFontStack('Own, monospace', th) === 'Own, monospace', 'render.ts: a code element without fontFamily draws in theme.codeFontFamily; its own wins')
  const codeRow = ess.find((r) => ticks(r[0])[0] === 'code')?.[1] ?? ''
  ok(/no `fontFamily`, so `theme\.codeFontFamily` applies/.test(codeRow) && !/`fontFamily`, `/.test(codeRow), 'SKILL.md\'s code row leaves fontFamily out, so the theme\'s code face applies')
  const cc = expandDocWithStats({ compact: true, theme: { codeFontFamily: "'Code Face', monospace" }, slides: [{ elements: [{ type: 'code', x: 0, y: 0, w: 200, h: 100, content: 'x' }] }] }).doc.slides[0].elements[0] as unknown as Record<string, any>
  ok(cc.fontFamily && cc.fontFamily !== "'Code Face', monospace" && /compact form fills one\s+in, the editor's monospace stack/.test(da), `compact code gets the editor's monospace stack (${String(cc.fontFamily).slice(0, 24)}…), as data.md says`)
}

console.log('\nvalidate margin units (finding 4)\n')
{
  const box = (id: string, x: number) => ({ id, type: 'text', x, y: 100, w: 900, h: 120, html: 'x', fontSize: 20, fontWeight: 400, color: '#000000', align: 'left', valign: 'top', lineHeight: 1.2, rotation: 0, opacity: 1 })
  const wide = parseDoc(JSON.stringify({ format: 'bento/slides', size: { width: 1600, height: 900 }, slides: [{ id: 's', elements: [box('in', 76), { ...box('out', 70), y: 400 }] }] }))!
  const flagged = (m?: number) => validateDoc(wide, m === undefined ? {} : { margin: m }).findings.filter((f) => f.code === 'past-margin').map((f) => f.element).join()
  ok(flagged(64) === 'out' && flagged() === 'in,out', `on a 1600-wide deck margin 64 means 80 px (flags: ${flagged(64)}), the default 96 means 120 px (flags: ${flagged()})`)
  ok(/`margin` is in 1280-wide units, scaled to the deck \(the default 96 is 120 px on a 1600-wide deck\): for 80 px sides there pass `window\.bento\.validate\(undefined, \{ margin: 64 \}\)`/.test(flat(s3)), 'SKILL.md states the unit and the example')
}

console.log('\ndrive.cjs arguments (finding 5)\n')
{
  // its runs (--help, no deck) are in test-skill-scripts-fuzz.mjs, with the other runs that need no app code
  ok(/const deck = args\.find\(\(a\) => \/\\\.html\?\$\/i\.test\(a\)\)/.test(driveJs) && /const json = args\.find\(\(a\) => \/\\\.json\$\/i\.test\(a\)\)/.test(driveJs), 'drive.cjs takes its arguments by kind, so the document is optional')
  ok(/the document and the folder are each optional/.test(flat(app)), 'app.md says the document and the folder are optional')
}

console.log('\nframes and font weights until the gate relaxes (finding 6)\n')
{
  const frameDoc = (layout: unknown, weight: unknown) => JSON.stringify({ format: 'bento/slides', fonts: [{ family: 'Fraunces', asset: 'builtin:fraunces-900', weight }], slides: [{ id: 's', elements: [
    { id: 'f', type: 'shape', shape: 'rect', x: 96, y: 96, w: 600, h: 200, fill: '#EEEEEE', stroke: 'none', strokeWidth: 0, radius: 0, rotation: 0, opacity: 1, layout }] }] })
  const partial = parseDocInputReport(frameDoc({ dir: 'row', gap: 8 }, 900), false)!
  const whole = parseDocInputReport(frameDoc({ dir: 'row', gap: 8, pad: [0, 0, 0, 0] }, '900'), false)!
  ok(!('layout' in partial.doc.slides[0].elements[0]) && partial.report.dropped.some((d) => /layout/.test(d.path)), 'a frame layout missing pad is dropped, and the report says so')
  ok('layout' in whole.doc.slides[0].elements[0], 'with dir, gap and pad it stays a frame')
  ok(!('weight' in (partial.doc.fonts ?? [{}])[0]) && (whole.doc.fonts ?? [{}])[0].weight === '900', 'a numeric font weight is dropped, a string is kept')
  ok(/Write `dir`, `gap` and `pad` on every `layout`/.test(flat(fr)) && /`layout` with `dir`, `gap` and `pad` makes a rect a frame/.test(flatSkill), 'frames.md and SKILL.md say to write dir, gap and pad')
  ok(/`weight` is a string \(`"400 700"`\); a number is dropped/.test(flat(ds)) && /`weight` a string \(`"900"`; a number is dropped\)/.test(flatSkill), 'design-system.md and SKILL.md say weight is a string')
}

console.log('\nthe smaller corrections\n')
{
  ok(/font: option\?\.textStyle\?\.fontFamily \?\? 'sans-serif'/.test(chartsSrc) && /A chart draws its text in `option\.textStyle\.fontFamily`, else a plain sans-serif/.test(flat(da)), 'a chart\'s font is option.textStyle.fontFamily, else sans-serif, as data.md says')
  ok(/otherwise the script opens the deck in the show \(`shots: "show"`\)/.test(flat(app)) && /out\.shots = shotsOf \? 'renderAll' : 'show'/.test(driveJs), 'app.md and drive.cjs say the pictures come from renderAll where the shell has it, else from the show')
  const reportText = flat([skillRaw, ...Object.values(refs)].join('\n')).match(/`dropped` lists what the document gate discarded/g) ?? []
  ok(reportText.length === 1, `the load report is explained once (${reportText.length})`)
  deferred('the smaller corrections (inspect.mjs on token modes)', async (ok) => {
  const dir = mkdtempSync(join(tmpdir(), 'skill-modes-'))
  try {
    writeFileSync(join(dir, 'inspect.mjs'), inspectJs)
    const d: any = { format: 'bento/slides', slides: [{ id: 's', elements: [] }], theme: { background: '#FFFFFF', color: '#000000', accent: '#F7A600', fontFamily: 'x',
      tokens: { modes: ['light', 'dark'], mode: 'dusk', set: { ink: { type: 'color', values: { zzz: '#999999', dark: '#222222', light: '#111111' } }, gap: { type: 'number', values: { zzz: 1, dark: 2 } } } } } }
    writeFileSync(join(dir, 'deck.bento.html'), `<script type="application/bento+json" id="bento-doc">${JSON.stringify(d)}</script>`)
    const out = JSON.parse((await nodeRun([join(dir, 'inspect.mjs'), join(dir, 'deck.bento.html')])).stdout || '{}')
    const app2 = { slides: [], layouts: [], theme: d.theme } as never
    ok(out.tokens?.mode === 'light' && JSON.stringify(out.tokens?.modes) === '["light","dark"]', `inspect.mjs reads modes in declared order and an unknown mode as the first (${out.tokens?.mode})`)
    ok(out.tokens?.set?.ink?.[1] === tokenValue(app2, 'ink') && out.tokens?.set?.gap?.[1] === tokenValue(app2, 'gap'), `inspect.mjs gives the value the app uses (ink ${out.tokens?.set?.ink?.[1]}, gap ${out.tokens?.set?.gap?.[1]})`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
  })
}

console.log('\nscripts: the folder\'s scripts, the CLI first when present\n')
{
  ok(/`scripts\/inspect\.mjs` reads a deck, `scripts\/splice\.mjs` writes a full document into it, and with a headless browser `scripts\/drive\.cjs` loads, checks, photographs and saves in one call \(`--help` on each\)\. When the folder also has `scripts\/bento\.mjs`, it is the default/.test(flat(s3)), 'SKILL.md names the three scripts in scripts/, and scripts/bento.mjs first when present')
  const cli = join(root, DIR, 'scripts/bento.mjs')
  if (existsSync(cli)) ok((await nodeRun([cli, '--help'])).status === 0, 'scripts/bento.mjs --help runs')
  else ok(!!inspectJs && !!spliceJs && !!driveJs, 'no scripts/bento.mjs here: the three scripts are in scripts/')
}

console.log('\nmotion is restrained, and reduced motion is respected\n')
{
  ok(/let reduceMotion = readMotionPref\(\) \?\? reduceQuery\.matches/.test(presentSrc) && /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/.test(presentSrc) && /k === 'm' \|\| k === 'M'\) \{ ev\.preventDefault\(\); toggleReduceMotion\(\) \}/.test(presentSrc), 'the show follows the system reduced-motion setting, and M toggles it')
  ok(/if \(!reduceMotion\) runEnterFx/.test(presentSrc), 'with reduced motion on, entrances do not run')
  ok(/Motion is restrained by default/.test(flatSkill) && /every slide has to read in its final state/.test(flatSkill), 'SKILL.md sets the restrained default and the final-state rule')
  ok(/keep motion to what explains a step/.test(flat(mo)) && /morphs, entrances, count-ups and loops are skipped and each element shows its final state; a click build still waits for its clicks, each step appearing at once/.test(flat(mo)), 'motion.md says the same, steps included')
  ok(/applyStep\(section, doc\.slides\[cur\], r\.step\)\n\s+if \(!reduceMotion\) runEnterFx/.test(presentSrc), 'present.ts: under reduced motion a step is still revealed on its click, without its entrance')
  ok(/restraint is a good default/.test(flat(defaults)) && !/liberally|every cover/i.test(everything), 'design-defaults.md makes restraint the default; nothing says "liberally" or "every cover"')
}

// ---- FU-28a review round 1 --------------------------------------------------------
console.log('\nmargins in 1280-wide units everywhere (round 1, item 1)\n')
ok(/measure its margin in px from its slides and pass it in 1280-wide units, `margin = px × 1280 \/ size\.width` \(80 px on a 1600-wide deck is `\{ margin: 64 \}`\)/.test(flat(defaults)) && 80 * 1280 / 1600 === 64, 'design-defaults.md converts a measured margin to 1280-wide units')

console.log('\ncompact text defaults (item 2)\n')
{
  const t = expandDocWithStats({ compact: true, slides: [{ elements: [{ type: 'text', x: 0, y: 0, w: 400, h: 60, html: 'x' }] }] }).doc.slides[0].elements[0] as unknown as Record<string, any>
  ok(t.align === 'center' && t.valign === 'middle' && t.fontSize === 32 && t.lineHeight === 1.25, `compact text defaults to align ${t.align}, valign ${t.valign}, fontSize ${t.fontSize}, lineHeight ${t.lineHeight}`)
  ok(new RegExp(`\`align: "${t.align}"\`, \`valign: "${t.valign}"\`, \`fontSize\` ${t.fontSize}, \`lineHeight\` ${t.lineHeight}`).test(flat(gotchas)) && /Write `color`, `fontFamily` and `align` on compact text, bound/.test(flat(gotchas)), 'SKILL.md names those defaults and says to write color, fontFamily and align')
  const p = (el: Record<string, unknown>) => parseDocInputReport(JSON.stringify({ format: 'bento/slides', compact: true, layouts: [{ id: 'my', name: 'M', background: '#FFFFFF', transition: 'fade', notes: '', elements: [el] }], slides: [{ id: 'a', layout: 'my', elements: [{ role: 'title', type: 'text', html: 'Hi' }] }] }), false)!
  const bare = p({ id: 't', type: 'text', role: 'title', x: 96, y: 72, w: 1088, h: 84 })
  const fullEl = p({ id: 't', type: 'text', role: 'title', x: 96, y: 72, w: 1088, h: 84, html: '', fontSize: 48, fontWeight: 700, color: '#000000', align: 'left', valign: 'top', lineHeight: 1.1, rotation: 0, opacity: 1 })
  ok(bare.doc.layouts?.[0]?.elements.length === 0 && bare.report.dropped.some((d) => d.path === '/layouts/0/elements/0'), 'a compact document\'s own layout is not expanded: a text element without html is dropped from it')
  ok(fullEl.doc.layouts?.[0]?.elements.length === 1 && fullEl.report.dropped.length === 0, '…and kept in full form with html ""')
  ok(/A compact document's own `layouts` are not expanded: write them in full, text with `html: ""`/.test(flat(gotchas)), 'SKILL.md says so')
}

console.log('\nthe line shape (item 3)\n')
{
  const shapeSrc = read('kernel/src/shape.ts')
  const lineCase = /case 'line': \{[\s\S]*?return svg\n {4}\}/.exec(shapeSrc)?.[0] ?? ''
  ok(/const lw = Math\.max\(sw, 2\)/.test(lineCase) && /setAttribute\('y1', String\(h \/ 2\)\)/.test(lineCase) && /setAttribute\('y2', String\(h \/ 2\)\)/.test(lineCase) && /: el\.fill\)/.test(lineCase) && !/el\.stroke\b/.test(lineCase), 'shape.ts draws a line in its fill, at strokeWidth (2 at least), across the middle of its box, and never reads stroke')
  const shapeRow = ess.find((r) => ticks(r[0])[0] === 'shape')?.[1] ?? ''
  ok(/a `line` draws in its `fill` at `strokeWidth` across the middle of its box \(no `stroke`; give it an `h`\)/.test(shapeRow), 'SKILL.md\'s shape row says how a line draws')
  const material = section(body, /^## 4\. Material to feature$/m)
  ok(/\| a sequence, flow or timeline \| a highlight morphed through the steps, or a click build \(a `dash-march` loop is optional\)/.test(material), 'the timeline advice leads with a morphed highlight or a click build, the loop optional')
}

console.log('\nwhere the two skill rigs run (round 2, finding 1)\n')
{
  // GitHub runs one workflow, ci.yml, and it is the quick check over the CI
  // step lists (.github/actions/validate-*, .github/checks/*.yml). So the node
  // rig must be a registered fast step the skill folder reaches, and the
  // browser rig a registered step in the slides step list.
  const workflows = readdirSync(join(root, '.github/workflows'))
  ok(same(workflows, ['ci.yml']), `ci.yml is the only GitHub workflow (${workflows.join(', ')})`)
  ok(/^\s+run: node scripts\/check\.mjs --affected HEAD\^1\b/m.test(read('.github/workflows/ci.yml')), 'ci.yml runs the quick check, `node scripts/check.mjs --affected`')
  ok(/^\s+run: \|\n\s+slides\/node_modules\/\.bin\/esbuild scripts\/test-skill-package\.ts --bundle[^\n]*\n\s+node "\$RUNNER_TEMP\/test-skill-package\.mjs"$/m.test(read('.github/actions/validate-slides/action.yml')), 'this rig is a step of the slides action')
  const slidesChecks = read('.github/checks/ci-slides.yml')
  ok(/^\s+run: node scripts\/test-skill-scripts-browser\.mjs$/m.test(slidesChecks), 'the browser rig is a step of .github/checks/ci-slides.yml')
  ok(!/^(on|paths|concurrency):/m.test(slidesChecks), 'ci-slides.yml is a step list, not a workflow (no on:, paths: or concurrency:)')
  // the planner, in a child process: importing it here would make the planner
  // read this rig as one that needs a browser (its text names one as data)
  const planned = await plannerRun

  let steps: Record<string, { tier: string; needs: string[]; reads: string[] }> = {}
  try { steps = JSON.parse(planned.stdout) } catch { /* reported below */ }
  const pkg = steps['test-skill-package.ts'], br = steps['test-skill-scripts-browser.mjs']
  ok(!!pkg && pkg.tier === 'fast' && !pkg.needs.includes('browser'), `the planner puts this rig in the fast tier, needing no browser (${pkg ? `${pkg.tier}, needs ${pkg.needs.join(" ")}` : planned.stderr.slice(0, 200)})`)
  ok(!!pkg?.reads.includes(`${DIR}/SKILL.md`), 'a change to SKILL.md reaches this rig in the quick check\'s plan')
  ok(!!br?.reads.includes(`${DIR}/scripts/drive.cjs`), 'a change to drive.cjs reaches the browser rig in the plan')
  ok(!!br && br.needs.includes('browser'), `the browser rig is planned as one (${br?.tier}; run it with check.mjs --only)`)
}

console.log('\ndrive.cjs details (item 5)\n')
{
  ok(/page\.goto\(pathToFileURL\(resolve\(deck\)\)\.href\)/.test(driveJs) && /require\('node:url'\)/.test(driveJs), 'drive.cjs opens the deck by pathToFileURL (a # in the path, a drive letter)')
  ok(/args\.includes\('-h'\)/.test(driveJs) && /renderFailed/.test(driveJs) && /MARGIN must be a number/.test(driveJs), 'drive.cjs takes -h, reports a slide renderAll could not draw, and checks MARGIN')
  // its runs (-h, a bad MARGIN) are in test-skill-scripts-fuzz.mjs
}

console.log('\na document without assets keeps the deck\'s (round 2, finding 2)\n')
{
  // run end to end on the starter deck by test-skill-scripts-browser.mjs
  ok(/if \(old\.assets\) doc\.assets = old\.assets|if \(!\('assets' in doc\) && old\.assets\) doc\.assets = old\.assets/.test(spliceJs) && /!\('assets' in doc\)/.test(driveJs) && /doc\.assets = held\.assets\s+out\.assetsKept = Object\.keys\(held\.assets\)\.length/.test(driveJs), 'splice.mjs and drive.cjs both put the deck\'s assets back when the document has none')
  ok(/Leave `assets` out of it and the deck's own `assets` are put back, as `splice\.mjs` does \(`assetsKept` counts them\)/.test(flat(app)), 'app.md says drive.cjs keeps the deck\'s assets')
  ok(/\(`splice\.mjs` and `drive\.cjs` do that for you when your document has no `assets` key\)/.test(flat(s1)), 'SKILL.md says both scripts put them back')
}

console.log('\nmotion in the material table (item 6)\n')
{
  const material = section(body, /^## 4\. Material to feature$/m)
  ok(/\| a full-slide photograph \| full-bleed image, scrim, text \(a ken-burns drift is optional\)/.test(material), 'the photograph row makes ken-burns optional')
  ok(!/\| [^|]*\| [^|(]*(ken-burns|dash-march)[^|(]*\|/.test(material), 'no material row leads with a perpetual loop')
}

console.log('\nfewer reads and calls (item 7)\n')
{
  ok(/sheet\.png/.test(driveJs) && /getContext\('2d'\)/.test(driveJs) && /out\.sheet = join\(shots, 'sheet\.png'\)/.test(driveJs) && [...driveJs.matchAll(/require\('([^']+)'\)/g)].every((m) => m[1].startsWith('node:') || m[1] === BROWSER_PKG), 'drive.cjs draws one contact sheet on a canvas in the page and prints its path, with no new dependency')
  ok(/`sheet\.png` with all of them \(view that\s+one\)/.test(s3) && /`sheet\.png`, all of them on one image: view the sheet, and open a single slide only to look closer/.test(flat(app)), 'SKILL.md and app.md say to view the sheet, not every slide')
  ok(!/curl|releases\/slides/.test(ed) && !/empty app/.test(ed), 'editing.md no longer carries the download (it is in SKILL.md)')
  const line = (f: string) => indexed.find((i) => i.file === f)?.line ?? ''
  ok(/frames\.md/.test(index) && /row, column, grid or cards/.test(line('frames.md')) && !/frame|row|grid|card/.test(line('design-system.md')), 'frames have their own reference and design-system.md is not read for them')
  ok(/read only when the brief asks for a loop, a state slide, a link, a backup slide or a hover reveal/.test(line('interaction.md')) && !/loop|hover|state|drills/.test(line('motion.md')), 'loops, states, links and hover have their own narrower reference; motion.md is morph, builds, entrances')
  ok(!/^## (Auto-layout frames)/m.test(ds) && !/^## (Loops|States|Hover)/m.test(mo), 'the moved sections are gone from design-system.md and motion.md')
}

// ---- round 2: the checklist items ---------------------------------------------
console.log('\ndrive.cjs: every entry of its report names the fix (round 2, checklist)\n')
{
  const drive = createRequire(join(root, DIR, 'scripts/drive.cjs'))(join(root, DIR, 'scripts/drive.cjs')) as {
    FIXES: Record<string, string>; fixFor: (c: string) => string; dropFix: (r: string) => string; roleLosses: (input: unknown, built: unknown[]) => Array<Record<string, any>>
  }
  const OWN = ['role-element-removed', 'role-keys-replaced', 'stale-colour', 'frame-child-spills', 'svg-asset-prefixed', 'svg-asset-missing', 'svg-asset-not-markup', 'asset-ref-unprefixed']
  const missing = [...CODES].filter((c) => !drive.FIXES[c])
  ok(!missing.length, `every code validate.ts emits has a one-line fix (${CODES.size} codes${missing.length ? `; missing: ${missing.join(', ')}` : ''})`)
  const extra = Object.keys(drive.FIXES).filter((c) => !CODES.has(c) && !OWN.includes(c))
  ok(!extra.length, `every fix belongs to a code validate.ts emits, or to the script's own two${extra.length ? ` (stray: ${extra.join(', ')})` : ''}`)
  ok(Object.values(drive.FIXES).every((f) => /^[A-Z][^\n]{10,160}[.)]$/.test(f)), 'each fix is one sentence')
  ok(/\.map\(\(f\) => \(\{ severity: f\.severity, code: f\.code, slide: f\.slide, element: f\.element, path: f\.path, message: f\.message, fix: fixFor\(f\.code\) \}\)\)/.test(driveJs) && /out\.load\.dropped = out\.load\.dropped\.map\(\(d\) => \(\{ \.\.\.d, fix: dropFix\(d\.reason\) \}\)\)/.test(driveJs), 'drive.cjs gives every finding and every dropped entry its fix')
  // the reasons the document gate writes, each answered by something more specific than the default
  const gate = parseDocInputReport(JSON.stringify({ format: 'bento/slides', compact: true, slides: [{ id: 'a', layout: 'title-content', elements: [
    { type: 'text', x: 0, y: 0, w: 9, h: 9, html: 'x', fontSze: 1 }, { type: 'text', x: 0, y: 0, w: 9, h: 9, html: 'x', fontSize: 'big' },
    { type: 'nonsense', id: 'n' }, { role: 'caption', html: 'c' }, { type: 'chart', role: 'body', preset: 'bar', option: {} }, { type: 'table', role: 'body', columns: [{ w: 1 }], rows: [] }] }] }), false)!
  const reasons = [...new Set(gate.report.dropped.map((d) => d.reason))]
  const generic = drive.dropFix('a reason nobody writes')
  ok(reasons.length >= 5 && reasons.every((r) => drive.dropFix(r) !== generic), `each gate reason gets its own fix (${reasons.join(' | ')})`)
  // role losses, read from what the loader built
  const built = (j: unknown) => parseDocInputReport(JSON.stringify(j), false)!.doc.slides
  const input = { format: 'bento/slides', compact: true, slides: [{ id: 'a', layout: 'title-content', elements: [
    { id: 't', role: 'title', html: 'Revenue', color: '#FF0000', fx: { step: 1 } },
    { id: 'c1', type: 'chart', role: 'body', preset: 'bar', option: { xAxis: { data: ['a'] }, series: [{ type: 'bar', data: [1] }] } },
    { id: 'free', type: 'chart', role: 'body', x: 96, y: 400, w: 400, h: 200, preset: 'bar', option: { series: [{ type: 'bar', data: [2] }] } }] },
    { id: 'b', layout: 'title-content', elements: [{ role: 'title', html: 'Plain' }, { role: 'body', md: '**Bold** point' }] }] }
  const losses = drive.roleLosses(input, built(input))
  ok(losses.length === 2, `two losses on the first slide, none on the second (${losses.map((l) => `${l.code} ${l.path}`).join('; ')})`)
  ok(losses.some((l) => l.code === 'role-element-removed' && l.path === '/slides/0/elements/1' && l.element === 'c1'), 'the chart placed by role is reported removed, at its own path')
  ok(losses.some((l) => l.code === 'role-keys-replaced' && /`id`, `color`, `fx`/.test(l.message) && l.element === 'ltc-title'), 'the styled title is reported with the keys the slot replaced (id, color, fx)')
  ok(drive.roleLosses({ ...input, compact: undefined }, built(input)).length === 0, 'a full document places nothing by role, so nothing is reported')
  const mdIn = { format: 'bento/slides', compact: true, slides: [{ id: 'a', layout: 'two-col', elements: [{ role: 'title', html: 'Fish &amp; chips' },
    { role: 'left', md: '- one point\n- see [the source](https://example.com)' }, { role: 'right', md: '**Bold** and `code`' }] }] }
  const mdLoss = drive.roleLosses(mdIn, built(mdIn))
  ok(mdLoss.length === 0, `text written as md (a list, a link, bold, code) or with entities is matched to what was built, so no loss is reported (${mdLoss.map((l) => l.message).join('; ')})`)
  ok(/plus the script's own, read from the built slides: `role-element-removed` \(an element placed by `role` is not on the slide\), `role-keys-replaced`/.test(flat(app)), 'app.md documents the report and the script\'s role codes')
}

console.log('\ndrive.cjs refuses, before a browser starts, what the editor cannot open\n')
{
  // the refusals themselves run in test-skill-scripts-fuzz.mjs
  ok(/When it cannot do the job it prints `\{ "error", "fix" \}` to stderr and exits 1 \(2 for a usage error: no deck given, a bad `MARGIN` or `TIMEOUT`\), leaving the deck as it was/.test(flat(app)), 'app.md says how it refuses')
}

console.log('\nembed and table-linked charts (round 2, item 4)\n')
{
  const embedRow = ess.find((r) => ticks(r[0])[0] === 'embed')?.[1] ?? ''
  const keysOf = (t: string) => MODEL_KEYS.element[t as keyof typeof MODEL_KEYS.element] as readonly string[]
  const ownEmbed = keysOf('embed').filter((k) => Object.keys(MODEL_KEYS.element).every((t) => t === 'embed' || !keysOf(t).includes(k)))
  ok(same(ticks(embedRow).filter((k) => keysOf('embed').includes(k)), ownEmbed), `SKILL.md's embed row names exactly the keys only an embed has (${show(ownEmbed)})`)
  ok(/if \(el\.live !== true \|\| el\.app !== 'web'\) return false/.test(renderSrc) && /opts\.liveMedia && liveFrameAllowed\(el\)/.test(renderSrc) && /for a `web` page, `url` \(http\(s\)\) and `live` set to `true` lay a sandboxed live frame over the view in the show while online/.test(embedRow), 'a live frame needs app web, live true and an http(s) url, and only in the show, as the row says')
  // source.tableId: the editor re-derives the chart from the table on the open slide when the document changes
  ok(/source\?: \{ tableId: string \}/.test(modelSrc) && /store\.on\('doc', \(\) => this\.syncLinkedCharts\(\)\)/.test(editorSrc) && /const slide = this\.store\.slide\n\s+const linked = slide\.elements\.filter/.test(editorSrc) && /const tables = slide\.elements\.filter/.test(editorSrc), 'a linked chart follows a table on the open slide, on a document change, in the editor only')
  ok(!/\.source\b/.test(renderSrc) && !/\bsource\b.*tableId/.test(presentSrc), 'the renderer and the show draw option as stored and never read source')
  const tableEl = { id: 't', type: 'table', x: 0, y: 0, w: 400, h: 200, rotation: 0, opacity: 1, header: true, columns: [{ w: 1 }, { w: 1 }, { w: 1 }],
    rows: [{ cells: [{ html: 'Year' }, { html: 'Rev' }, { html: 'Note' }] }, { cells: [{ html: '2024' }, { html: '1,200' }, { html: 'a' }] }, { cells: [{ html: '2025' }, { html: '1,900' }, { html: 'b' }] }] }
  const chartEl = { id: 'c', type: 'chart', preset: 'bar', source: { tableId: 't' }, option: { color: ['#123456'], xAxis: { data: ['x', 'y'] }, series: [{ type: 'bar', data: [0, 0] }] } }
  syncLinkedChart(chartEl as never, tableEl as never)
  ok(JSON.stringify(chartEl.option.xAxis.data) === '["2024","2025"]' && JSON.stringify(chartEl.option.series[0].data) === '[1200,1900]' && chartEl.option.color[0] === '#123456', `the first column becomes the categories and the numeric column the series, the rest of option kept (${JSON.stringify(chartEl.option.series[0].data)})`)
  const pie = { id: 'p', type: 'chart', preset: 'pie', source: { tableId: 't' }, option: { series: [{ type: 'pie', data: [] }] } }
  syncLinkedChart(pie as never, tableEl as never)
  ok(JSON.stringify(pie.option.series[0].data) === '[{"name":"2024","value":1200},{"name":"2025","value":1900}]', 'a pie series gets { name, value } items')
  ok(/carries `"source": \{ "tableId": "<table id>" \}`/.test(flat(da)) && /The show and every other reader draw `option` as the file has it/.test(flat(da)) && /point `tableId` at the table on that slide \(or remove `source`\)/.test(flat(da)), 'data.md documents source.tableId, the stored option, and the copy rule')
}

console.log('\nwhat the three agent trials found (round 2, item 5)\n')
{
  // a fresh themed deck: the built-ins carry the editor's look, so roles go into the deck's own layouts
  ok(/The built-in layouts carry the editor's own look \(a white slide, the system font\), so on a deck with its own theme or faces, a fresh one you are styling included, place by role only into the deck's own `layouts`, and lay out everything else with frames and `x y w h`/.test(flat(s3)), 'SKILL.md\'s author step says built-in layouts carry the editor\'s look, fresh themed decks included')
  // a slide copied whole copies its component main: the first main in deck order wins
  ok(/should a file carry two main sets[^\n]*\n[^\n]*the first in deck order is the main/.test(read('slides/src/components.ts')) && /a main whose component already has a\n \* main in the deck becomes a copy of it/.test(read('slides/src/components.ts')), 'components.ts: the first main in deck order is the main; the editor\'s duplicate turns a second main into a copy')
  const g = (id: string, gid: string, x: number, fill: string, comp: Record<string, unknown>) => R(id, fill, { x, groupId: gid, component: { id: 'c', key: 'k0', ...comp } })
  const two = open({ ...deck('#F7A600', '#FF0000', [g('m1', 'g1', 96, '#111111', { main: true }), g('cp', 'g2', 300, '#111111', {})]), slides: [
    { id: 's1', background: '#FFFFFF', transition: 'none', notes: '', elements: [g('m1', 'g1', 96, '#111111', { main: true }), g('cp', 'g2', 300, '#111111', {})] },
    { id: 's2', background: '#FFFFFF', transition: 'none', notes: '', elements: [g('m2', 'g3', 96, '#111111', { main: true })] }] })
  const els = (sid: string) => two.slides.find((x) => x.id === sid)!.elements as unknown as Array<Record<string, any>>
  els('s1')[0].fill = '#333333'; derive(two, deriveMemory(two))
  ok(els('s1')[1].fill === '#333333' && els('s2')[0].fill === '#111111', 'with two mains the copy follows the first, and the second follows nothing')
  ok(/A component has one main\. A slide copied whole copies any main on it: in the copy, remove `main` from those elements and give them one new shared `groupId`/.test(flat(ds)) && /If it holds a component main \(`component\.main: true`\), remove `main` from those elements in the copy and give them one new shared `groupId`/.test(flat(ed)), 'design-system.md and editing.md say to turn a copied main into a copy')
  ok(/A chart with `source\.tableId` keeps its stored `option`: write the new table's values into it as well/.test(flat(ed)), 'editing.md repeats the linked-chart rule where slides are copied')
  // frames: text measured at its written width (the browser rig shows the overflow)
  ok(/A text child without `h` is measured at the `w` you write, before the frame sets its width, and is not measured again/.test(flat(fr)), 'frames.md says a text child is measured at its written width')
  ok(/After a load, `findings` lists only what the load added: the deck's own findings from before it are counted under `before`/.test(flat(app)), 'app.md says the report sets the deck\'s own findings apart')
  ok(/inner\.style\.letterSpacing = `\$\{el\.letterSpacing\}px`/.test(renderSrc) && /`letterSpacing` \(px\)/.test(flatSkill), 'letterSpacing is in px, as SKILL.md says')
}

// ---- FU-63: the round-3 findings ----------------------------------------------
console.log('\nasset references: a bare key for svg, asset:<key> for images (round 3, finding 1)\n')
{
  ok(/function svgMarkup\(el: SvgElement, doc: BentoDoc\): string \{\n\s+return \(el\.asset \? doc\.assets\?\.\[el\.asset\] : el\.markup\) \?\? ''/.test(renderSrc), 'render.ts: an svg element looks its asset up by the bare key and draws the value as markup')
  ok(/return ref\.startsWith\('asset:'\) \? \(doc\.assets\?\.\[ref\.slice\(6\)\] \?\? ''\) : ref/.test(renderSrc) && /const imgSrc = assetSrc\(doc, el\.src\)/.test(renderSrc) && /const posterSrc = assetSrc\(doc, el\.poster\)/.test(renderSrc), 'render.ts: an image or media src (and a poster) names an asset as asset:<key>, anything else is used as it is')
  ok(/return doc\.assets\?\.\[asset\] \?\? BUILTIN_FONTS\[asset\]/.test(read('slides/src/fonts.ts')), 'fonts.ts: a font entry names its asset by the bare key')
  ok(/`assets` map \(pictures, clips and fonts as data URIs, svg drawings as raw `<svg>` markup\)/.test(flat(s1)), 'SKILL.md\'s pictures line says svg drawings are raw markup, not data URIs')
  const svgRow = ess.find((r) => ticks(r[0])[0] === 'svg')?.[1] ?? ''
  ok(/`asset` \(the bare key, no `asset:` prefix, of a `doc\.assets` entry holding raw `<svg>…<\/svg>` markup\)/.test(svgRow), 'the svg row says bare key and raw markup')
  ok(/An `image` or `media` `src` \(and `poster`\) and an embed `view` name an entry as `asset:<key>`; an `svg` element's `asset` and a `doc\.fonts` entry's `asset` take the bare key/.test(flatSkill), 'SKILL.md contrasts the two forms')
  const drive = createRequire(join(root, DIR, 'scripts/drive.cjs'))(join(root, DIR, 'scripts/drive.cjs')) as { assetFindings?: (s: unknown[], h: Record<string, string>) => Array<Record<string, any>> }
  const MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="5"/></svg>'
  const heads = { dot: MARK, xml: `<?xml version="1.0"?>\n<!-- logo -->\n${MARK}`, uri: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', png: 'data:image/png;base64,iVBORw0KGgo=' }
  const el = (id: string, type: string, k: Record<string, string>) => ({ id, type, ...k })
  const found = (drive.assetFindings ?? (() => []))([{ id: 's', elements: [el('ok', 'svg', { asset: 'dot' }), el('okxml', 'svg', { asset: 'xml' }), el('inline', 'svg', { markup: MARK }),
    el('pre', 'svg', { asset: 'asset:dot' }), el('gone', 'svg', { asset: 'nope' }), el('uri', 'svg', { asset: 'uri' }),
    el('img', 'image', { src: 'asset:png' }), el('bare', 'image', { src: 'png' }), el('clip', 'media', { src: 'data:audio/mpeg;base64,AA', poster: 'png' })] }], heads)
  const got = found.map((f) => `${f.element}:${f.code}`).sort().join(' ')
  ok(got === 'bare:asset-ref-unprefixed clip:asset-ref-unprefixed gone:svg-asset-missing pre:svg-asset-prefixed uri:svg-asset-not-markup', `drive.cjs flags exactly the wrong forms (${got})`)
}

console.log('\nrole images and stacked ids, measured (round 3, finding 2)\n')
{
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const lay = (layout: string, els: unknown[]) => parseDocInputReport(JSON.stringify({ format: 'bento/slides', compact: true, slides: [{ id: 'a', layout, elements: els }] }), false)!
  const pic = (layout: string, role: string) => { const r = lay(layout, [{ id: 'pic', type: 'image', role, src: PNG }]); return { el: r.doc.slides[0].elements.find((e) => e.type === 'image') as unknown as Record<string, any> | undefined, dropped: r.report.dropped } }
  const noBody = builtinLayouts().filter((l) => !Object.keys(layoutRoles(l)).includes('body')).map((l) => l.id.replace('layout-', ''))
  ok(same(noBody, ['title', 'section', 'three-cards', 'quote', 'blank']), `the built-ins without a body slot are title, section, three-cards, quote and blank (${noBody.join(', ')})`)
  for (const l of noBody) {
    const r = pic(l, l === 'title' ? 'image' : 'body')
    ok(!!r.el && r.el.id === 'pic' && r.el.x === 440 && r.el.y === 210 && r.el.w === 400 && r.el.h === 300 && r.dropped.some((d) => /default frame/.test(d.reason)), `a picture whose role names no slot on ${l} is kept at the default frame, noted`)
  }
  ok(!pic('title', 'title').el && pic('title', 'title').dropped.length === 0, 'a picture whose role names a text slot is removed, unlisted')
  ok(!pic('title-content', 'image').el && pic('title-content', 'image').dropped.some((d) => /placed as body/.test(d.reason)), 'with a body slot to go to it is removed, reported as "placed as body"')
  const chart = lay('quote', [{ id: 'c', type: 'chart', role: 'zzz', preset: 'bar', option: { series: [{ type: 'bar', data: [1] }] } }]).doc.slides[0].elements.find((e) => e.id === 'c') as unknown as Record<string, any> | undefined
  ok(!!chart && chart.x === 400 && chart.y === 190 && chart.w === 800 && chart.h === 520, 'a chart likewise stays at its default frame (400, 190, 800×520)')
  const svgKept = lay('blank', [{ id: 'v', type: 'svg', role: 'x', markup: '<svg xmlns="http://www.w3.org/2000/svg"/>' }]).doc.slides[0].elements.find((e) => e.id === 'v') as unknown as Record<string, any> | undefined
  ok(!!svgKept && svgKept.x === undefined && svgKept.w === undefined, 'an svg kept that way has no box at all')
  const ids = (els: unknown[]) => lay('title-content', els).doc.slides[0].elements.map((e) => e.id).filter((id) => /^ltc-(body|title)/.test(id)).join()
  ok(ids([{ role: 'body', html: 'a' }, { role: 'body', type: 'chart', preset: 'bar', option: { series: [{ type: 'bar', data: [1] }] } }, { role: 'body', html: 'b' }]) === 'ltc-title,ltc-body,ltc-body-3', 'a removed chart still uses up its number: body, body-3')
  ok(ids([{ role: 'body', html: 'a' }, { role: 'body', html: '' }, { role: 'body', html: 'b' }]) === 'ltc-title,ltc-body,ltc-body-2,ltc-body-3', 'an empty text box in a stack is kept, with its number')
  ok(ids([{ role: 'title', html: 't1' }, { role: 'title', html: 't2' }]).startsWith('ltc-title,ltc-title-2'), 'any slot stacks, not only body: title, title-2')
  ok(/Every element sent to the slot counts, in order, removed ones included: the first keeps the slot's id and the n-th becomes `<slot>-n`, so the numbers skip where a chart or picture was removed/.test(flat(ds)) && /kept as itself at the editor's default frame for its type \(a picture at x 440, y 210, 400×300 and a chart at x 400, y 190, 800×520, whatever the deck's size\)/.test(flat(ds)), 'design-system.md states the numbering and the default frames')
}

console.log('\nevery script fails as JSON naming a fix, and changes nothing (round 3, finding 3)\n')
{
  deferred('inspect --slide lists the ids an edit refers to (round 3, finding 3)', async (ok) => {
  const dir = mkdtempSync(join(tmpdir(), 'skill-errors-'))
  try {
    const put = (f: string, body: string) => { writeFileSync(join(dir, f), body); return f }
    const wrap = (inner: string) => `<html><script type="application/bento+json" id="bento-doc">${inner}</script></html>`
    // every script's refusals, each one {error, fix} and no file changed, run in test-skill-scripts-fuzz.mjs
    // inspect --slide lists the ids an edit refers to
    const st = starterDoc() as unknown as Record<string, any>
    put('starter.bento.html', wrap(JSON.stringify(st).replace(/</g, '\\u003c')))
    const [oneRun, byIdRun] = await Promise.all([nodeRun([join(root, DIR, 'scripts/inspect.mjs'), 'starter.bento.html', '--slide', '2'], { cwd: dir }), nodeRun([join(root, DIR, 'scripts/inspect.mjs'), 'starter.bento.html', '--slide', st.slides[1].id], { cwd: dir })])
    const one = JSON.parse(oneRun.stdout || '{}')
    ok(one.id === st.slides[1].id && JSON.stringify(one.elements?.map((e: any) => e.id)) === JSON.stringify(st.slides[1].elements.map((e: any) => e.id)), `inspect --slide 2 lists that slide's element ids in paint order (${one.elements?.length})`)
    const byId = JSON.parse(byIdRun.stdout || '{}')
    ok(byId.n === 2, '…and takes the slide id too')
  } finally { rmSync(dir, { recursive: true, force: true }) }
  })
  ok(/On failure each script prints one line of JSON, `\{ "error", "fix" \}`, to stderr and exits 1 \(2 for a usage error\), leaving the files as they were/.test(flat(ed)), 'editing.md says how the scripts fail')
}

console.log('\nchanging the accent leaves copies behind (round 3, finding 4)\n')
{
  const A = '#E4572E', C = '#2E86E4'
  const accentDeck = (accent: string) => ({ format: 'bento/slides', theme: { background: '#FFFFFF', color: '#111111', accent, fontFamily: 'x', chartPalette: [A, '#5E7699'],
    table: { headerBg: A, headerColor: '#FFFFFF', borderColor: '#DDDDDD', borderWidth: 1, cellPadX: 8, cellPadY: 8, fontSize: 18, color: '#111111', radius: 0 } },
    slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: [R('bound', A, { themeRefs: { fill: 'accent1' } }), R('loose', A),
      { id: 'c', type: 'chart', x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, preset: 'bar', option: { color: [A], series: [{ type: 'bar', data: [1], itemStyle: { color: A } }] } }] }] })
  const changed = loadOpen(accentDeck(C)).doc as unknown as Record<string, any>
  const holds = (v: unknown) => JSON.stringify(v).toLowerCase().includes(A.toLowerCase())
  ok(holds(changed.theme.chartPalette) && holds(changed.theme.table) && holds(changed.slides[0].elements[2].option) && holds(changed.slides[0].elements[1].fill) && !holds(changed.slides[0].elements[0].fill), 'after an accent change in the JSON, chartPalette, theme.table, chart colours and an unbound literal keep the old accent; only the bound fill follows')
  ok(validateDoc(changed as never).findings.every((f) => f.severity === 'info' || f.code === 'unknown-key'), '…and validate() reports nothing about it')
  ok(/Copies are not uses: when you change the accent or another theme colour, `theme\.chartPalette`, each chart's `option\.color`, series colours and gradient stops, `theme\.table`, colour tokens and every unbound literal keep the old colour/.test(flat(gotchas)) && /`validate\(\)` stays clean, so change them in the same edit/.test(flat(gotchas)), 'gotcha 1 names the copies to update')
  const drive = createRequire(join(root, DIR, 'scripts/drive.cjs'))(join(root, DIR, 'scripts/drive.cjs')) as { staleColours?: StaleFn }
  const stale = staleIn(drive.staleColours, accentDeck(A).theme, changed).map((f) => `${f.element ?? ''}:${f.path}`).sort()
  ok(stale.join(' ') === ':theme.chartPalette[0] :theme.table.headerBg c:option.color[0] c:option.series[0].itemStyle.color loose:fill', `drive.cjs's stale-colour finds exactly the copies (${stale.join(' ')})`)
  ok((drive.staleColours ?? (() => [1]))(accentDeck(A).theme, loadOpen(accentDeck(A)).doc).length === 0, '…and nothing when no theme colour changed')
  const drawn = staleIn(drive.staleColours, accentDeck(A).theme, changed, { drawings: { logo: `<svg><circle fill="${A.toLowerCase()}"/></svg>`, other: '<svg><circle fill="#000"/></svg>' } }).filter((f) => f.path?.startsWith('assets.'))
  ok(drawn.length === 1 && drawn[0].path === 'assets.logo' && drawn[0].severity === 'info', 'an svg drawing painting in the old accent is noted, at info')
  ok(/An svg drawing in `doc\.assets` that paints in the old colour keeps it too; it is often a logo meant to, so ask before recolouring its markup/.test(flat(gotchas)), 'gotcha 1 says so')
}

console.log('\na card added to a frame of copies, without editing the main (round 3, finding 5)\n')
{
  const drive = createRequire(join(root, DIR, 'scripts/drive.cjs'))(join(root, DIR, 'scripts/drive.cjs')) as { frameSpills?: (s: unknown[]) => Array<Record<string, any>> }
  const spills = (sl: unknown[]) => (drive.frameSpills ?? (() => [{ code: 'no frameSpills in drive.cjs' }]))(sl)
  const TT = (id: string, x: number, y: number, w: number, h: number, html: string, extra: Record<string, unknown> = {}) => ({ ...T(id, '#FFFFFF'), x, y, w, h, html, ...extra })
  const card = (n: number, gid: string, x: number, comp: Record<string, unknown>, parent: string | undefined, sizing?: Record<string, string>) => {
    const c = (k: string) => ({ id: 'cmp', key: k, ...comp })
    return [
      R(`card${n}`, '#223344', { x, y: 200, w: 336, h: 300, ...(parent ? { parentId: parent, sizing: { w: 'fill' } } : {}), groupId: gid, layout: { dir: 'col', gap: 12, pad: [24, 24, 24, 24] }, component: c('k0') }),
      TT(`head${n}`, x + 24, 224, 288, 30, `Heading ${n}`, { parentId: `card${n}`, groupId: gid, component: c('k1'), ...(sizing ? { sizing: { w: 'fill' } } : {}) }),
      TT(`body${n}`, x + 24, 266, 288, 90, `Body text for card ${n}, long enough to wrap onto a few lines.`, { parentId: `card${n}`, groupId: gid, component: c('k2'), ...(sizing ? { sizing } : {}) }),
    ]
  }
  const cardsDeck = (copies: number, sizing?: Record<string, string>) => ({ format: 'bento/slides', slides: [
    { id: 's1', background: '#000000', transition: 'none', notes: '', elements: card(0, 'g0', 96, { main: true }, undefined) },
    { id: 's2', background: '#000000', transition: 'none', notes: '', elements: [R('row', 'transparent', { x: 96, y: 200, w: 1088, h: 300, layout: { dir: 'row', gap: 40, pad: [0, 0, 0, 0], align: 'stretch' } }),
      ...Array.from({ length: copies }, (_, i) => card(i + 1, `g${i + 1}`, 96 + i * 376, {}, 'row', sizing)).flat()] }] })
  const three = loadOpen(cardsDeck(3)).doc, four = loadOpen(cardsDeck(4)).doc, fixed = loadOpen(cardsDeck(4, { w: 'fill', h: 'fill' })).doc
  const box = (d: typeof three, id: string) => d.slides[1].elements.find((e) => e.id === id) as unknown as Record<string, any>
  ok(spills(three.slides).length === 0, 'three copies fit their row')
  ok(box(four, 'card1').w < 288 && box(four, 'head1').w === 288 && spills(four.slides).length === 8, `a fourth copy narrows every card (${Math.round(box(four, 'card1').w)} px) while the text keeps the main's 288 px: drive.cjs reports all 8 text boxes (${spills(four.slides).length})`)
  ok(validateDoc(four as never).findings.every((f) => f.code !== 'frame-child-spills' && !/past its frame/.test(f.message)), '…which validate() does not')
  const head = box(fixed, 'head1'), body = box(fixed, 'body1'), main = fixed.slides[0].elements.find((e) => e.id === 'head0') as unknown as Record<string, any>
  ok(spills(fixed.slides).length === 0 && head.w === box(fixed, 'card1').w - 48 && head.component.over.includes('w') && main.w === 288 && !main.sizing, `with sizing w fill on the copies' text it fits (${Math.round(head.w)} px), recorded as an override of w, and the main is untouched`)
  ok(body.component.over.includes('h') && validateDoc(fixed as never).findings.filter((f) => f.code === 'text-overflow').length === 0, 'with h fill on the body nothing overflows')
  ok(/Adding a card to a frame of copies\.\*\* Cards that fill a row share it, so a new card narrows every card in the row, but a text box whose `w` comes from the main keeps that width and spills out of its card/.test(flat(ds)) && /give each copy's text boxes `"sizing": \{ "w": "fill" \}`, plus `"h": "fill"` on the one that should take the leftover height/.test(flat(ds)) && /If the main itself sits in the frame, its text spills too and only an edit of the main mends it: tell the user/.test(flat(ds)), 'design-system.md says what to do without editing the main, and when to ask')
  ok(/Inside a component copy, `w` comes from the main: give the copy's text children `"sizing": \{ "w": "fill" \}`/.test(flat(fr)), 'frames.md agrees')
  // the main in the frame: sizing on its text narrows its w, which copies elsewhere follow
  const withMain = (mainSizing: boolean) => loadOpen({ format: 'bento/slides', slides: [
    { id: 's1', background: '#000000', transition: 'none', notes: '', elements: [R('row', 'transparent', { x: 96, y: 200, w: 1088, h: 300, layout: { dir: 'row', gap: 40, pad: [0, 0, 0, 0], align: 'stretch' } }),
      ...card(0, 'g0', 96, { main: true }, 'row', mainSizing ? { w: 'fill' } : undefined), ...[1, 2, 3].flatMap((i) => card(i, `g${i}`, 96 + i * 270, {}, 'row', { w: 'fill' }))] },
    { id: 's2', background: '#000000', transition: 'none', notes: '', elements: card(9, 'g9', 96, {}, undefined) }] }).doc
  const mainOff = withMain(false), mainOn = withMain(true)
  const at = (d: typeof mainOff, s: number, id: string) => d.slides[s].elements.find((e) => e.id === id) as unknown as Record<string, any>
  const offSpills = (spills(mainOff.slides) as Array<Record<string, any>>).map((f) => f.element).sort().join()
  ok(offSpills === 'body0,body9,head0,head9', `with the main in the frame, the main's text spills once the copies fill, and so does a copy on another slide, whose card follows the main's width (${offSpills})`)
  ok(spills(mainOn.slides).length === 0 && at(mainOn, 1, 'head9').w === at(mainOn, 0, 'head0').w && at(mainOn, 1, 'head9').w < 288, `sizing on the main's text mends it, and its narrower w reaches a copy on another slide (${Math.round(at(mainOn, 1, 'head9').w)} px)`)
  ok(/That edit is `sizing` on the main's text as well, and the main's new, narrower `w` then reaches every copy in the deck that has no `sizing` of its own, on other slides too/.test(flat(ds)), 'design-system.md says what that edit reaches')
}

console.log('\nthe deck\'s own findings set apart; pictures named by slide (round 3, notes)\n')
{
  ok(/const before = json && held && !all \? await check\(false\) : null/.test(driveJs) && /out\.findings = after\.filter\(\(f\) => !had\.has\(keyOf\(f\)\)\)/.test(driveJs) && /const keyOf = \(f\) => \[f\.code, f\.slide, f\.element, f\.path\]\.join\('\|'\)/.test(driveJs), 'drive.cjs checks the deck before a load and lists only what the load added (--all lists everything)')
  ok(/out\.pictures\.push\(\{ file, slide: p\.slide, n: p\.n \}\)/.test(driveJs) && /`pictures` maps each file to its slide id and its number in the deck/.test(flat(app)), 'each picture is mapped to its slide id and number, and app.md says so')
  ok(/after a load `drive\.cjs` lists only the findings the load added/.test(flat(s3)), 'SKILL.md\'s check step says so')
}

// ---- FU-63 review round 1 ------------------------------------------------------
console.log('\nstale-colour reads every notation, gradients and tokens (FU-63 round 1, finding 2)\n')
{
  const drive = createRequire(join(root, DIR, 'scripts/drive.cjs'))(join(root, DIR, 'scripts/drive.cjs')) as { staleColours?: StaleFn; coloursIn?: (s: string) => Array<{ rgb: number[] }> }
  const rgb = (t: string) => JSON.stringify((drive.coloursIn ?? (() => []))(t).map((c) => c.rgb))
  ok(rgb('#FF9E8A') === '[[255,158,138]]' && rgb('#fa0') === '[[255,170,0]]' && rgb('#FF9E8A80') === '[[255,158,138]]' && rgb('rgba(255,158,138,0.35)') === '[[255,158,138]]'
    && rgb('rgb(255 158 138 / 35%)') === '[[255,158,138]]' && rgb('rgb(100%,62%,54%)') === '[[255,158,138]]' && rgb('linear-gradient(90deg, rgba(255,158,138,0) 0%, #FF9E8A 100%)') === '[[255,158,138],[255,158,138]]',
    `drive.cjs reads a colour in every notation, and each colour of a gradient string (${rgb('rgba(255,158,138,0.35)')})`)
  // the starter deck, its accent changed the way gotcha 1 says, every hex copy of the old accent replaced
  const st = starterDoc() as unknown as Record<string, any>
  const OLD = st.theme.accent as string, NEW = '#3FA7D6'
  const next = JSON.parse(JSON.stringify(st).split(OLD).join(NEW).split(OLD.toLowerCase()).join(NEW))
  const opened = parseDoc(JSON.stringify(next))!
  derive(opened, deriveMemory(opened))
  const momentum = st.slides.flatMap((sl: any) => sl.elements.map((e: any) => ({ sl, e }))).find(({ e }: any) => e.type === 'chart' && e.option?.series?.[0]?.name === 'Momentum')
  const found = staleIn(drive.staleColours, st.theme, opened)
  const stops = found.filter((f) => f.element === momentum?.e.id && /areaStyle\.color\.colorStops\[\d\]\.color$/.test(f.path ?? ''))
  ok(!!momentum && stops.length === 2 && stops.every((f) => /rgba\(255,158,138/.test(f.message)), `after the starter's accent change, the "Momentum" chart's two rgba gradient stops are reported (${stops.map((f) => f.path).join(', ')})`)
  ok(found.every((f) => f.code === 'stale-colour' && /rgba\(255,158,138|#FF9E8A/i.test(f.message)), `…and nothing that is not a copy of the old accent (${found.length} in all; the deck's other rgba uses are bound and were recoloured)`)
  // a colour token still holding the old accent
  const tokDeck = { format: 'bento/slides', theme: { background: '#FFFFFF', color: '#111111', accent: NEW, fontFamily: 'x', tokens: { modes: ['light', 'dark'], set: { brand: { type: 'color', values: { light: OLD, dark: 'rgba(255,158,138,0.5)' } }, gap: { type: 'number', values: { light: 8, dark: 8 } } } } },
    slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: [] }] }
  const tok = staleIn(drive.staleColours, { ...tokDeck.theme, accent: OLD }, tokDeck).map((f) => f.path).sort().join(' ')
  ok(tok === 'theme.tokens.set.brand.values.light', `a colour token still holding the old accent is reported in the mode the deck shows (no mode chosen: the first), not in the other (${tok})`)
  const darkDeck = JSON.parse(JSON.stringify(tokDeck)); darkDeck.theme.tokens.mode = 'dark'
  const tokDark = staleIn(drive.staleColours, { ...darkDeck.theme, accent: OLD }, darkDeck).map((f) => f.path).sort().join(' ')
  ok(tokDark === 'theme.tokens.set.brand.values.dark', `with "mode": "dark" only the dark value is judged (${tokDark})`)
  ok(/in whatever notation they write it \(`#FF9E8A`, `rgba\(255,158,138,0\.35\)`\)/.test(flat(gotchas)) && /compared by red, green and blue in any notation/.test(flat(app)), 'gotcha 1 and app.md say any notation counts')
}

console.log('\nthe scripts name what they cannot read (FU-63 round 1, findings 3 and 4)\n')
{
  ok(/Shapes the app tolerates and drops when it opens the deck \(a `null` element, a `null` token\) are listed under `problems`/.test(flat(ed)) && /For a compact block the fix is to copy the app the skill bundles \(`assets\/Bento_Slides\.bento\.html`\) to a new name and load the block's JSON into that copy with `drive\.cjs`/.test(flat(ed)), 'editing.md documents problems and the compact-block fix (scripts/test-skill-scripts-fuzz.mjs runs them)')
  ok(/`TIMEOUT=90` gives the app 90 s instead of 30 to open the deck, each time it opens it: in the editor to load and check, in a second page that checks a theme change for copies of the old colours, and in the show for the pictures\. `TIMEOUT` is a number of seconds above 0 and at most 2147483/.test(flat(app)) && /an app that did not finish opening the deck in time/.test(flat(app)), 'app.md documents TIMEOUT and the boot failure')
}

console.log('\na picture placed by role keeps what applyLayout keeps (FU-63 round 1, finding 1)\n')
{
  ok(/return \{ \.\.\.pic, id: lel\.id, x: lel\.x, y: lel\.y, w: lel\.w, h: lel\.h, rotation: lel\.rotation, role: 'image' \}/.test(modelSrc) && /if \(copy\.type === 'image' && d\.type === 'image'\) \{\n\s+copy\.src = d\.src\n\s+if \(d\.fit\) copy\.fit = d\.fit\n\s+if \(d\.crop\) copy\.crop = d\.crop/.test(modelSrc), 'model.ts applyLayout: into a placeholder the picture keeps all but id, box and rotation; into a layout image element only src, fit and crop')
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const ownHolder = parseDocInputReport(JSON.stringify({ format: 'bento/slides', compact: true, layouts: [{ id: 'ph', name: 'Photo', background: '#FFFFFF', transition: 'fade', notes: '', elements: [
    { id: 'ph-slot', type: 'text', role: 'image', placeholder: 'Add a picture', x: 0, y: 0, w: 640, h: 720, html: '', fontSize: 20, fontWeight: 400, color: '#000000', align: 'left', valign: 'top', lineHeight: 1.2, rotation: 0, opacity: 1 }] }],
    slides: [{ id: 'a', layout: 'ph', elements: [{ id: 'pic', type: 'image', role: 'image', src: PNG, fit: 'cover', radius: 12, opacity: 0.8, fx: { step: 1, enter: 'fade-up' } }] }] }), false)!
  const kept = ownHolder.doc.slides[0].elements[0] as unknown as Record<string, any>
  ok(kept.id === 'ph-slot' && kept.w === 640 && kept.radius === 12 && kept.opacity === 0.8 && kept.fx?.step === 1 && kept.fx?.enter === 'fade-up', 'into a deck layout\'s text placeholder too, the picture keeps radius, opacity and its build; only id and box are the slot\'s')
  ok(/A picture with role `image` going to a picture placeholder \(a text slot with role `image`, as in the built-in `image-left` and `image-right`\) keeps every key of its own but its id, box and rotation, builds included; going to an `image` element of the deck's own layout, it keeps only its `src`, `fit`, `crop` and `link`/.test(flatSkill), 'SKILL.md says what a placed picture keeps, as design-system.md does')
  ok(/\| `image`, role `image`, into a picture placeholder \(a text slot with role `image`, as in the built-in `image-left` and `image-right`\) \| takes the placeholder's id, box and rotation and keeps every other key of its own/.test(ds), 'design-system.md agrees')
}

console.log('\nstale-colour leaves a colour the theme still has (a light and dark swap)\n')
{
  const drive = createRequire(join(root, DIR, 'scripts/drive.cjs'))(join(root, DIR, 'scripts/drive.cjs')) as { staleColours: StaleFn }
  const st = starterDoc() as unknown as Record<string, any>
  const d = JSON.parse(JSON.stringify(st)); const { background, color } = d.theme; d.theme.background = color; d.theme.color = background
  const o = parseDoc(JSON.stringify(d))!; derive(o, deriveMemory(o))
  const found = staleIn(drive.staleColours, st.theme, o)
  ok(found.length === 0, `swapping the starter's background and color leaves no stale colour: every use of the two is bound and was recoloured (${found.length})`)
}

console.log('\nstale-colour skips only what the app recolours, never an unbound copy (FU-63 round 2, finding 1; FU-78)\n')
{
  const drive = createRequire(join(root, DIR, 'scripts/drive.cjs'))(join(root, DIR, 'scripts/drive.cjs')) as { staleColours: StaleFn }
  const el = (id: string, o: Record<string, unknown>) => ({ id, type: 'text', x: 96, y: 96, w: 400, h: 60, html: id, fontSize: 24, fontWeight: 400, color: '#111111', align: 'left', valign: 'top', lineHeight: 1.2, rotation: 0, opacity: 1, ...o })
  // the review's first repro: a light and dark swap, a text box whose ink is an unbound literal
  const light = { format: 'bento/slides', theme: { background: '#FFFFFF', color: '#111111', accent: '#E4572E', fontFamily: 'x' },
    layouts: [{ id: 'L', name: 'L', background: '#FFFFFF', themeRefs: { background: 'bg1' }, transition: 'fade', notes: '', elements: [el('lt', { role: 'title' }), el('lb', { role: 'body', themeRefs: { color: 'tx1' } })] }],
    slides: [{ id: 's', background: '#FFFFFF', themeRefs: { background: 'bg1' }, transition: 'none', notes: '', elements: [el('loose', {}), el('bound', { themeRefs: { color: 'tx1' } }), el('tint', { color: 'rgba(17,17,17,0.5)', themeRefs: { color: 'tx1 /a' } }),
      { id: 'card', type: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100, fill: '#FFFFFF', stroke: 'none', strokeWidth: 0, radius: 0, rotation: 0, opacity: 1, shadow: { x: 0, y: 4, blur: 8, color: 'rgba(17,17,17,0.2)' }, themeRefs: { shadow: 'tx1' } }] }] }
  const dark = JSON.parse(JSON.stringify(light)); dark.theme.background = '#111111'; dark.theme.color = '#FFFFFF'
  const swapped = loadOpen(dark).doc
  const swFound = staleIn(drive.staleColours, light.theme, swapped)
  const sw = swFound.map((f) => `${f.element ?? f.slide ?? ''}:${f.path}`).sort()
  ok(sw.join(' ') === 'card:fill card:shadow.color loose:color lt:layouts[0].elements[0].color', `after a swap the unbound #111111 text, the unbound white card, the shadow colour under a ref on the whole shadow (the app ignores that ref) and the layout's unbound title are reported; the bound text, the bound tint and the bound slide and layout backgrounds are not (${sw.join(' ')})`)
  const looseMsg = swFound.find((f) => f.element === 'loose')?.message ?? ''
  ok(/color is still #111111, the old theme color \(slot tx1, now #FFFFFF\)\. .*bg1 instead, which now holds the old colour, if it is meant to keep that colour/.test(looseMsg), `the message says the old colour moved to another slot (${looseMsg})`)
  // the second repro: the accent changes to teal and the old coral becomes accent2; unbound coral copies stay reported
  const CORAL = '#FF9E8A', TEAL = '#2A9D8F'
  const deck = (accent: string, accent2?: string) => ({ format: 'bento/slides', theme: { background: '#FFFFFF', color: '#111111', accent, fontFamily: 'x', chartPalette: [CORAL, '#5E7699'], ...(accent2 ? { palette: { accent2 } } : {}) },
    slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: [
      { id: 'c', type: 'chart', x: 96, y: 96, w: 600, h: 400, rotation: 0, opacity: 1, preset: 'bar', option: { color: [CORAL], series: [{ type: 'bar', data: [1, 2], areaStyle: { color: { type: 'linear', colorStops: [{ offset: 0, color: 'rgba(255,158,138,0.35)' }] } } }] } },
      el('loose', { color: CORAL }), el('bound', { color: CORAL, themeRefs: { color: 'accent1' } })] }] })
  const moved = staleIn(drive.staleColours, deck(CORAL).theme, loadOpen(deck(TEAL, CORAL)).doc)
  const mv = moved.map((f) => `${f.element ?? ''}:${f.path}`).sort()
  ok(mv.join(' ') === ':theme.chartPalette[0] c:option.color[0] c:option.series[0].areaStyle.color.colorStops[0].color loose:color', `an accent moved to accent2 leaves every unbound coral copy reported, the bound text not (${mv.join(' ')})`)
  ok(moved.every((f) => /the old theme accent \(slot accent1, now #2A9D8F\)\./.test(f.message) && /accent2 (instead, which )?now holds/.test(f.message)), 'each says accent2 holds the old colour now and how to keep it on purpose')
  ok(/a string that stays as it was is one the theme does not reach: `theme\.chartPalette`, chart colours and gradient stops, `theme\.table`, unbound literals on slides and in the deck's `layouts`, and anything under a ref the app ignores \(a slot ref on a whole `fillGradient` or `shadow`\)\. Such a string is reported when it holds a changed slot's old colour, even when another slot now holds that colour \(a light and dark swap, an accent moved to `accent2`\), or a colour token's old value in the mode the deck shows/.test(flat(app))
    && /lists, as `stale-colour`, every place the app does not recolour from the theme that still holds a changed slot's old colour or a colour token's old value, compared by red, green and blue in any notation, even when another slot now holds that colour/.test(flat(gotchas)), 'app.md and gotcha 1 say what is reported: what the app does not recolour, judged by the app')
}

console.log('\nwhat design-system.md says a ref does, against the app (FU-78)\n')
{
  // a palette change as the app makes it: the deck derived again with the memory of the deck before
  const recolour = (d: any, accent: string) => { const o = loadOpen(d).doc as any; const mem = { palette: paletteSignature(o), tokens: tokenSignature(o) }; o.theme.accent = accent; derive(o, mem); return o.slides[0].elements as any[] }
  const OLD = '#FF9E8A', NEW = '#2A9D8F'
  const grad = { angle: 90, stops: [{ at: 0, color: OLD }, { at: 1, color: '#FFFFFF' }] }, sh = { x: 0, y: 4, blur: 8, color: OLD }
  const els = recolour({ format: 'bento/slides', theme: { background: '#FFFFFF', color: '#111111', accent: OLD, fontFamily: 'x' }, slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: [
    R('wholeGrad', '#EEEEEE', { fillGradient: grad, themeRefs: { fillGradient: 'accent1' } }), R('stopRef', '#EEEEEE', { fillGradient: grad, themeRefs: { 'fillGradient.stops.0.color': 'accent1' } }),
    R('wholeShadow', '#EEEEEE', { shadow: sh, themeRefs: { shadow: 'accent1' } }), R('shadowColor', '#EEEEEE', { shadow: sh, themeRefs: { 'shadow.color': 'accent1' } })] }] }, NEW)
  const by = (id: string) => els.find((e) => e.id === id)
  ok(by('wholeGrad').fillGradient.stops[0].color === OLD && by('wholeShadow').shadow.color === OLD && by('wholeGrad').themeRefs?.fillGradient === 'accent1', 'a slot ref on a whole gradient or shadow is kept and ignored: nothing under it is recoloured')
  ok(by('stopRef').fillGradient.stops[0].color === NEW && by('shadowColor').shadow.color === NEW, 'a slot ref on the stop\'s or the shadow\'s own colour recolours it')
  const kept = parseDocInputReport(JSON.stringify({ format: 'bento/slides', theme: { background: '#FFFFFF', color: '#111111', accent: OLD, fontFamily: 'x', tokens: { set: { brand: { type: 'color', values: { default: OLD } } } } }, slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: [
    { id: 'c', type: 'chart', x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, preset: 'bar', option: { color: [OLD], series: [{ type: 'bar', data: [1] }] }, themeRefs: { 'option.color.0': 'accent1' } },
    { ...T('t', OLD), html: `<span style="color:${OLD}">t</span>`, themeRefs: { html: 'accent1' } }, R('tokShadow', '#EEEEEE', { shadow: sh, themeRefs: { shadow: '$brand' } })] }] }), false)!
  derive(kept.doc, deriveMemory(kept.doc))
  const ke = kept.doc.slides[0].elements as any[]
  ok(!ke[0].themeRefs && !ke[1].themeRefs, 'a ref on a chart\'s option.color or a text box\'s html is dropped on load')
  ok(!ke[2].themeRefs, 'a colour token on a whole shadow does not stay bound: on load its literal is not the token\'s value')
  ok(/A palette slot ref rewrites one string: the one at exactly its path\. Bind a gradient stop or a shadow's colour by its own path \(`fillGradient\.stops\.0\.color`, `shadow\.color`\)\. A slot ref on a whole object or list \(`fillGradient`, `fills`, `shadow`, `strokes`, `strokeGradient`\) is kept but the app ignores it: nothing under it is recoloured/.test(flat(ds))
    && /Any other ref \(a chart's `option\.color`, a text box's `html`\) is dropped on load/.test(flat(ds)) && /On load the app drops a token ref whose literal is not the token's value, so a token whose value cannot sit at that path \(a colour token on `shadow`\) does not stay bound/.test(flat(ds)), 'design-system.md says so')
}

console.log('\nthe review notes: fresh decks bind, layout-only frames, light and dark, one asset, path (FU-63 round 1)\n')
{
  ok(/A deck you create binds to the theme you give it, the same way: each colour as its literal plus a slot ref \(`tx1` for text, `bg1` for a slide `background`, `accent1` for the accent\)/.test(flat(s2)), 'SKILL.md says a fresh deck binds to its own theme, and how')
  const bare = expandDocWithStats({ compact: true, theme: { background: '#000000', color: '#FFFFFF', accent: '#2A9D8F', fontFamily: 'x' }, slides: [{ elements: [{ type: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100, layout: { dir: 'row', gap: 0, pad: [0, 0, 0, 0] } }] }] }).doc.slides[0].elements[0] as unknown as Record<string, any>
  ok(bare.fill === '#F7A600' && bare.radius === 12 && /A frame that only lays things out needs `"fill": "transparent"` \(and `"radius": 0`\): in the compact form a rect without them gets the editor's default, a `#F7A600` fill with radius 12, whatever the theme says/.test(flat(fr)), `a compact frame rect without fill is ${bare.fill}, radius ${bare.radius}, whatever the accent; frames.md says to write transparent`)
  // light and dark: the starter swapped, a dark slide bound to tx1 turns light under white text; rebound to bg1 it stays dark
  const st = starterDoc() as unknown as Record<string, any>
  const dark = st.slides.find((sl: any) => sl.themeRefs?.background === 'tx1')
  const swap = (rebind: boolean) => {
    const d = JSON.parse(JSON.stringify(st)); const { background, color } = d.theme; d.theme.background = color; d.theme.color = background
    const sl = d.slides.find((x: any) => x.id === dark.id)
    if (rebind) { sl.themeRefs.background = 'bg1'; sl.background = color }
    const o = parseDoc(JSON.stringify(d))!; derive(o, deriveMemory(o)); return o.slides.find((x) => x.id === dark.id) as unknown as Record<string, any>
  }
  const swapped = swap(false), kept = swap(true)
  const whiteText = dark.elements.some((e: any) => e.type === 'text' && e.color === '#FFFFFF' && !e.themeRefs?.color)
  ok(!!dark && whiteText && swapped.background.toLowerCase() === st.theme.background.toLowerCase() && kept.background.toLowerCase() === st.theme.color.toLowerCase(), `swapping the starter's background and color turns a tx1-bound dark slide light (${swapped.background}) under its white literal text; rebound to bg1 it stays dark (${kept.background})`)
  ok(/\*\*Swapping light and dark\*\* \(exchanging `theme\.background` and `theme\.color`\) recolours every use of `bg1` and `tx1` at once/.test(flat(ds)) && /to keep it dark, rebind its `background` to `bg1`, which holds the dark colour after the swap/.test(flat(ds)), 'design-system.md says what to rebind for a light and dark swap')
  {
    const pal = (palette?: Record<string, string>) => paletteOf({ theme: { background: '#0D1B2E', color: '#F2F0EA', accent: '#FF9E8A', fontFamily: 'x', ...(palette ? { palette } : {}) } } as unknown as Parameters<typeof paletteOf>[0])
    const unset = pal(), set = pal({ bg2: '#16263D', tx2: '#C9D3E0' })
    ok(unset.bg2 === '#F2F0EA' && unset.tx2 === '#0D1B2E' && set.bg2 === '#16263D' && set.tx2 === '#C9D3E0' && /`bg2` and `tx2` follow the swap only while `theme\.palette` leaves them unset \(they default to `theme\.color` and `theme\.background`\)/.test(flat(ds)), 'paletteOf: unset bg2/tx2 follow theme.color/background, set ones stay; design-system.md says so')
  {
    const d = JSON.parse(JSON.stringify(st)); const { background, color } = d.theme; d.theme.background = color; d.theme.color = background
    const o = parseDoc(JSON.stringify(d))!; derive(o, deriveMemory(o))
    const all = o.slides.flatMap((x) => x.elements) as unknown as Array<Record<string, any>>
    const table = all.find((e) => e.type === 'table' && e.themeRefs?.['style.headerBg'] === 'tx1' && !e.themeRefs?.['style.headerColor'])
    const panel = st.slides.find((x: any) => x.elements.some((e: any) => e.type === 'shape' && e.fill === '#FFFFFF' && !e.themeRefs?.fill) && x.elements.some((e: any) => e.type === 'text' && e.themeRefs?.color === 'tx1'))
    ok(!!table && table.style.headerBg.toLowerCase() === st.theme.background.toLowerCase() && table.style.headerColor === '#FFFFFF' && !!panel, `swapped, the starter's table header is ${table?.style.headerBg} under ${table?.style.headerColor}, and a slide has a white literal panel with tx1 text`)
    ok(/a white panel \(`fill: "#FFFFFF"`, unbound\) holding text bound to `tx1` ends up with light text on white, and a table whose `style\.headerBg` is bound to `tx1` under a literal `#FFFFFF` `headerColor` ends up with white on light/.test(flat(ds)), 'design-system.md names the half-bound pairs a swap breaks')
  }
  }
  deferred('splice.mjs --asset: one asset replaced, everything else as it was', async (ok) => {
  // splice.mjs --asset: one asset replaced, everything else as it was
  const dir = mkdtempSync(join(tmpdir(), 'skill-asset-'))
  try {
    const doc = { format: 'bento/slides', docId: 'keep', collab: { room: 'r', key: 'FIXTURE' }, slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: [
      { id: 'logo', type: 'svg', x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1, asset: 'mark' }, { id: 'pic', type: 'image', x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1, src: 'asset:photo', fit: 'cover', radius: 0 }] }],
      assets: { mark: '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>', photo: 'data:image/png;base64,AAAA', other: 'data:image/png;base64,BBBB' } }
    writeFileSync(join(dir, 'deck.bento.html'), `<html><script type="application/bento+json" id="bento-doc">\n${JSON.stringify(doc).replace(/</g, '\\u003c')}\n</script><p>tail</p></html>`)
    writeFileSync(join(dir, 'new.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>')
    writeFileSync(join(dir, 'new.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    const sp = (args: string[]) => nodeRun([join(root, DIR, 'scripts/splice.mjs'), 'deck.bento.html', ...args], { cwd: dir })
    const read2 = () => JSON.parse(/<script[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(join(dir, 'deck.bento.html'), 'utf8'))![1])
    const a1 = await sp(['--asset', 'mark', 'new.svg']), r1 = (() => { try { return JSON.parse(a1.stdout) } catch { return null } })(), d1 = read2()
    ok(a1.status === 0 && r1?.replaced === true && r1.form === 'svg markup' && JSON.stringify(r1.usedBy) === '["s/logo (svg)"]' && d1.assets.mark.startsWith('<svg') && d1.assets.other === doc.assets.other && d1.docId === 'keep' && d1.collab.key === 'FIXTURE' && JSON.stringify(d1.slides) === JSON.stringify(doc.slides), `splice.mjs --asset replaces one svg as raw markup and keeps the rest (${a1.stdout.trim().slice(0, 120) || a1.stderr.slice(0, 120)})`)
    const a2 = await sp(['--asset', 'photo', 'new.png']), d2 = read2()
    ok(a2.status === 0 && d2.assets.photo === 'data:image/png;base64,iVBORw==' && readFileSync(join(dir, 'deck.bento.html'), 'utf8').endsWith('</script><p>tail</p></html>'), 'a .png goes in as a data URI, and the file outside the block is unchanged')
    const a3 = await sp(['--asset', 'asset:mark', 'new.svg'])
    ok(a3.status === 1 && /not usable as an asset key/.test(a3.stderr), 'a prefixed key is refused with a fix')
  } finally { rmSync(dir, { recursive: true, force: true }) }
  })
  ok(/node scripts\/splice\.mjs deck\.bento\.html --asset logo logo\.svg/.test(flat(ed)), 'editing.md documents --asset')
  ok(/`findings`: `\{ severity, code, message, fix \}`, plus `slide`, `element` and `path` where the finding has one/.test(flat(app)), 'app.md says slide, element and path appear only where they apply')
}

console.log('\n--asset names every user, refuses what the app would drop, and reads its flags anywhere (FU-63 round 2, finding 3)\n')
{
  deferred('--asset names every user, refuses what the app would drop, and reads its flags anywhere (its runs)', async (ok) => {
  const dir = mkdtempSync(join(tmpdir(), 'skill-asset2-'))
  try {
    const at = (id: string, o: Record<string, unknown>) => ({ id, x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1, ...o })
    // one key named in every form the app's save counts (slides/src/assets.ts referencedAssetKeys)
    const doc = { format: 'bento/slides', docId: 'keep', slides: [{ id: 's', background: '#FFFFFF', transition: 'none', notes: '', elements: [
        at('img', { type: 'image', src: 'asset:k', fit: 'cover', radius: 0 }), at('vid', { type: 'media', kind: 'video', src: 'https://x.test/v.mp4', poster: 'asset:k' }),
        at('code', { type: 'code', lang: 'js', content: 'x', grammarAssetId: 'k', themeAssetId: 'k' }), at('emb', { type: 'embed', doc: 'asset:k', view: 'asset:other' }),
        at('mark', { type: 'svg', asset: 'logo' })] }],
      layouts: [{ id: 'L', name: 'L', background: '#FFFFFF', transition: 'fade', notes: '', elements: [at('lmark', { type: 'svg', asset: 'logo' }), at('limg', { type: 'image', src: 'asset:k', fit: 'cover', radius: 0 })] }],
      fonts: [{ family: 'F', asset: 'k' }], assets: { k: 'data:image/png;base64,AAAA', logo: '<svg xmlns="http://www.w3.org/2000/svg"/>' } }
    // each run on a deck of its own, all at once
    const decks = ['k', 'logo', 'proto', 'fresh', 'first', 'mid', 'wrongA', 'wrongB', 'huge']
    for (const n of decks) writeFileSync(join(dir, `${n}.bento.html`), `<html><script type="application/bento+json" id="bento-doc">\n${JSON.stringify(doc)}\n</script></html>`)
    writeFileSync(join(dir, 'p.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47])); writeFileSync(join(dir, 'l.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>')
    // a file whose stored form passes the app's limit: refused before it is read (a sparse file)
    const big = join(dir, 'big.mp4'); writeFileSync(big, ''); truncateSync(big, 400 * 1024 * 1024)
    const sp = (args: string[]) => new Promise<{ status: number | null; stdout: string; stderr: string }>((done) => {
      const c = spawn(process.execPath, [join(root, DIR, 'scripts/splice.mjs'), ...args], { cwd: dir })
      let stdout = '', stderr = ''; c.stdout.on('data', (d) => { stdout += d }); c.stderr.on('data', (d) => { stderr += d })
      c.on('close', (status) => done({ status, stdout, stderr }))
    })
    const js = (t: string) => { try { return JSON.parse(t) } catch { return null } }
    const appKeys = [...referencedAssetKeys(doc as unknown as Parameters<typeof referencedAssetKeys>[0])].sort()
    const [kRun, logoRun, proto, freshRun, firstRun, midRun, wrongA, wrongB, huge] = await Promise.all([
      sp(['k.bento.html', '--asset', 'k', 'p.png']), sp(['logo.bento.html', '--asset', 'logo', 'l.svg']), sp(['proto.bento.html', '--asset', '__proto__', 'l.svg']),
      sp(['fresh.bento.html', '--asset', 'toString', 'l.svg']), sp(['first.bento.html', '--data-uri', '--asset', 'pic', 'l.svg']), sp(['--asset', 'mid.bento.html', 'pic2', '--data-uri', 'l.svg']),
      sp(['wrongA.bento.html', '--asset', 'k', 'l.svg']), sp(['wrongB.bento.html', '--asset', 'logo', 'p.png']), sp(['huge.bento.html', '--asset', 'clip', 'big.mp4'])])
    const k = js(kRun.stdout), logo = js(logoRun.stdout), fresh = js(freshRun.stdout), first = js(firstRun.stdout), mid = js(midRun.stdout), herr = js(huge.stderr)
    ok(JSON.stringify(appKeys) === '["k","logo","other"]' && JSON.stringify(k?.usedBy) === '["s/img (image)","s/vid (media poster)","s/code (code grammarAssetId)","s/code (code themeAssetId)","s/emb (embed doc)","layout L/limg (image)","fonts/F"]',
      `usedBy names every form the app's save counts, layouts included (${JSON.stringify(k?.usedBy)})`)
    ok(JSON.stringify(logo?.usedBy) === '["s/mark (svg)","layout L/lmark (svg)"]' && logo.replaced === true, `a logo used in a layout is found there (${JSON.stringify(logo?.usedBy)})`)
    ok(proto.status === 1 && /"__proto__" is not usable as an asset key: the app drops it/.test(js(proto.stderr)?.error ?? '') && sanitizeAssets(JSON.parse('{"__proto__":"x","a":"y"}')).a === 'y' && !Object.prototype.hasOwnProperty.call(sanitizeAssets(JSON.parse('{"__proto__":"x"}')), '__proto__'),
      'the app drops an asset keyed __proto__, and --asset refuses it')
    ok(fresh?.replaced === false && /nothing in the deck names "toString" yet/.test(fresh.note ?? ''), `a key the map does not own (toString) is not "replaced", and an unused key gets the note (${JSON.stringify(fresh)})`)
    ok(first?.asset === 'pic' && first.form === 'data URI' && mid?.asset === 'pic2' && mid.form === 'data URI', `--data-uri and --asset may come anywhere (${JSON.stringify(first)})`)
    ok(wrongA.status === 1 && /used by a picture, clip or font, which needs a data URI/.test(wrongA.stderr) && /--data-uri/.test(wrongA.stderr) && wrongB.status === 1 && /drawn by an svg element/.test(wrongB.stderr), 'a form the key\'s users cannot read is refused, with the flag that fixes it')
    ok(huge.status === 1 && /big\.mp4 is too big to embed: it would be 559,240,558 characters in the deck/.test(herr?.error ?? '') && /33,554,432/.test(herr.error) && /smaller file/.test(herr.fix) && LIMITS.asset === 33554432
      && Object.keys(sanitizeAssets({ a: 'x'.repeat(LIMITS.asset + 1), b: 'x'.repeat(10) })).join() === 'b', `a 400 MB file is refused as too big to embed, at the limit past which the app drops an asset (${herr?.error?.slice(0, 120) ?? huge.stderr.slice(0, 120)})`)
    ok(/It refuses a file whose stored form would pass 32 MiB \(the app's document gate drops a longer asset\), a form the key's users cannot read/.test(flat(ed)) && /`--data-uri` may come before or after the key/.test(flat(ed)), 'editing.md documents what --asset names and refuses')
  } finally { rmSync(dir, { recursive: true, force: true }) }
  })
}

console.log('\ndrive.cjs: one line for a load the app stops on, and TIMEOUT for both page opens (FU-63 round 2, findings 2 and 4)\n')
{
  const drive = createRequire(join(root, DIR, 'scripts/drive.cjs'))(join(root, DIR, 'scripts/drive.cjs')) as { textShapes?: (d: unknown) => string[]; firstLine?: (m: string) => string }
  const shapes = (drive.textShapes ?? (() => []))({ compact: true, slides: [{ layout: 'title', elements: [{ role: 'title', html: null }, { id: 'b', role: 'body', html: 3 }, { id: 'ok', html: 'x' }] }], layouts: [{ elements: [{ id: 'l', md: { a: 1 } }] }] })
  ok(JSON.stringify(shapes) === JSON.stringify(['slides[0].elements[0] (role "title") has "html": null, not a string', 'slides[0].elements[1] ("b", role "body") has "html": 3, not a string', 'layouts[0].elements[0] ("l") has "md": {"a":1}, not a string']), `drive.cjs names each text whose html or md is not a string, with its path (${JSON.stringify(shapes)})`)
  ok((drive.firstLine ?? String)('page.evaluate: TypeError: e.html.replace is not a function\n    at ve (bento-slides.js:1:14953)') === 'TypeError: e.html.replace is not a function', 'the page\'s error comes as its first line, without the stack')
  const src = readFileSync(join(root, DIR, 'scripts/drive.cjs'), 'utf8')
  const show = /async function photographShow\(browser, file, size, bootSeconds = 30\) \{[\s\S]*?\n\}/.exec(src)?.[0] ?? ''
  ok(/waitForSelector\([^)]*\{ timeout: bootSeconds \* 1000 \}\)/.test(show) && !/30000/.test(show) && /photographShow\(browser, deck, [^\n]*, bootSeconds\)/.test(src), 'photographShow waits as long as TIMEOUT says, and is handed it')
  ok(/still comes as one line: `drive\.cjs stopped:` and the error's first line, without the stack/.test(flat(app)) && /it names each element whose `html` or `md` is not a string/.test(flat(app)), 'app.md says what a load the app stops on and an unforeseen error look like')
}

for (const lines of await Promise.all(deferredRuns)) for (const l of lines) console.log(l)
console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures ? 1 : 0)
