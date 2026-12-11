#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
// Replace from JSON… takes a chatbot's reply: the repairs and the reasons.
//
//   node scripts/test-slides-pastejson.ts
//
// WHAT THIS PROVES (slides/src/editor/pastejson.ts):
//   1. A reply in a Markdown fence, after a sentence, or with trailing commas
//      comes out as the same document, and every repair is named.
//   2. The repairs only REMOVE characters: the cleaned JSON is a subsequence of
//      the pasted text, so no content is ever invented.
//   3. Strings are data: `}`, `,]`, fences and escaped quotes inside a string
//      are never repaired.
//   4. A reply cut off ANYWHERE — every prefix of a dense document (with a
//      \u escape and a closing tag in its strings), the starter deck's JSON
//      at a seeded sample of places (around every character in each context,
//      "</" among them, inside a long string, plus CUTS drawn at random: 200,
//      3000 in the sweep), and in an unclosed fence — is refused as cut off, never as a
//      syntax error and never closed up; a real syntax error names its line and column in
//      the text as pasted; nothing, prose, a non-document and a document with
//      no slides each get their own reason.
//   5. The summary counts slides added, removed and changed by id, and edited
//      elements, ignoring key order.
//   6. The summary is true for the whole document: a new slide order names the
//      slides that move; a changed title, slide size and theme, pictures and
//      other assets added, replaced and removed (and how many of the removed
//      ones the new deck still uses), fonts added, changed and removed (and how
//      many are still named), and any other document key each show up. `none`
//      is set only when nothing but identity and the `modified` stamp differs.
//   7. A long name (the new title) is cut as a person counts characters, with
//      an ellipsis: never inside an emoji, a flag or a letter with its accent.
//   8. A reply that repeats a slide's id (a chatbot's "duplicate slide 3"):
//      repeatedSlides finds every later slide with an id seen before, the
//      first keeps it. Even given the repeat unrenamed, the summary counts it
//      as added (never as a change or a move of the slide it copies), and
//      never says nothing would change beside a changed count; a live deck
//      that already holds two slides with one id has its second removed, at
//      its own place.
//   9. freshRepeats gives every repeated id a fresh one with the editor's
//      prefixes: a slide, an element within its slide or layout (an id shared
//      across slides is left: it morphs), a layout (beside the other layouts
//      and the slides), a comment thread or reply. The first holder keeps the
//      id, so a connector, a frame child and a comment still name it; a copy's
//      elements are handed to `adopt`, a layout's are not. Afterwards nothing
//      is repeated; a reply with no repeat is left exactly as it was. The
//      summary counts an element repeat, renamed or not, and one already in
//      the live deck, as one element each.
//  10. The elements repeated on one slide or layout are copies made together
//      (the k-th repeat of each id, as one set), each handed renamed, with the
//      ids it copies, to `regroup` (the editor's freshGroups, checked against
//      Ctrl+D in the dialog rig), then to `adopt`: a frame and its children
//      are one copy, a block copied twice is two, a grouped pair or an
//      instance is one, a main element repeated alone is a copy of one. An
//      arrow copied with every box it is attached to joins the copies; one
//      copied with only one of its boxes, and every reference from outside,
//      stays on the first. A live deck holding a slide twice, replaced by
//      itself with the second renamed, is the same slide under a new id, not
//      one removed and one added; an element twice on a live slide, renamed,
//      is one change.

import { cleanPastedJson, clipText, docRejection, freshRepeats, repeatedSlides, summarizeReplace, same, lineCol, type Cleaned } from '../slides/src/editor/pastejson.ts'
import { starterDoc } from '../slides/src/starterdeck.ts'

let checks = 0
let failures = 0
function ok(cond: boolean, msg: string) {
  checks++
  if (!cond) { failures++; console.log(`  FAIL  ${msg}`) } else console.log(`  ok    ${msg}`)
}
const subsequence = (small: string, big: string): boolean => {
  let j = 0
  for (let i = 0; i < big.length && j < small.length; i++) if (big[i] === small[j]) j++
  return j === small.length
}
const parsesTo = (c: Cleaned, want: unknown): boolean => {
  if (c.error) return false
  try { return same(JSON.parse(c.json), want) } catch { return false }
}

const deck = starterDoc()
const full = JSON.stringify(deck)
const pretty = JSON.stringify(deck, null, 2)

console.log('\n1. Repairs a chatbot reply needs\n')
const table: [string, string, string[], unknown][] = [
  ['plain JSON', full, [], deck],
  ['pretty-printed JSON', pretty, [], deck],
  ['a ```json fence', '```json\n' + full + '\n```', ['fence'], deck],
  ['a bare ``` fence, CRLF line ends', '```\r\n' + pretty.replace(/\n/g, '\r\n') + '\r\n```\r\n', ['fence'], deck],
  ['a ~~~ fence', '~~~json\n' + pretty + '\n~~~', ['fence'], deck],
  ['a sentence, then a fence', 'Here is your updated deck:\n\n```json\n' + pretty + '\n```', ['fence', 'prose'], deck],
  ['a fence, then a sentence', '```json\n' + full + '\n```\n\nLet me know if you want more changes!', ['fence', 'prose'], deck],
  ['a shell snippet fence first, the JSON fence second', 'Run:\n```bash\nls {a,b}\n```\nThen paste:\n```json\n' + full + '\n```', ['fence', 'prose'], deck],
  ['prose around bare JSON', 'Sure! {curly} braces aside, here it is: ' + full + ' Hope this helps.', ['prose'], deck],
  ['a trailing comma before the last }', full.replace(/\}$/, ',}'), ['commas'], deck],
  ['trailing commas in arrays and objects, pretty', pretty.replace(/\n(\s*)\]/g, ',\n$1]').replace(/("title": "[^"]*")\n/, '$1,\n'), ['commas'], deck],
]
for (const [name, text, repaired, want] of table) {
  const c = cleanPastedJson(text)
  ok(parsesTo(c, want) && JSON.stringify(c.repaired) === JSON.stringify(repaired), `${name}: loads, repairs named ${JSON.stringify(c.repaired)}${c.error ? ' ERROR ' + JSON.stringify(c.error) : ''}`)
  ok(subsequence(c.json, text), `${name}: the cleaned text only removes characters`)
}
{
  const c = cleanPastedJson('{"a":[1,2,],"b":{"c":3,},}')
  ok(c.commas === 3 && c.json === '{"a":[1,2],"b":{"c":3}}', `three trailing commas removed and counted (${c.commas}: ${c.json})`)
}

console.log('\n2. Strings are data\n')
const strings: [string, string, unknown, number][] = [
  ['`}` and `,]` inside a string', '{"a":"x,]}","b":[1,],}', { a: 'x,]}', b: [1] }, 2],
  ['an escaped quote then `,}`', '{"a":"he said \\",}\\"","b":2}', { a: 'he said ",}"', b: 2 }, 0],
  ['a fence and a brace inside a string', '{"md":"```json\\n{\\"x\\":1,}\\n```"}', { md: '```json\n{"x":1,}\n```' }, 0],
  ['unicode escapes and a backslash at a string end', '{"a":"\\u00e9\\\\","b":[]}', { a: 'é\\', b: [] }, 0],
]
for (const [name, text, want, commas] of strings) {
  const c = cleanPastedJson(text)
  ok(parsesTo(c, want) && c.commas === commas, `${name}: ${c.error ? JSON.stringify(c.error) : c.json}`)
}

console.log('\n3. Cut off anywhere is "cut off"\n')
{
  // every token kind, and in its strings a \u escape (JSON.stringify never
  // writes one for é: put in by hand) and a closing tag
  const small = JSON.stringify({ format: 'bento/slides', title: 'Q3 "best" \\ year', n: -12.5e+3, t: true, f: false, z: null, u: 'é', slides: [{ id: 's1', elements: [{ id: 'e1', html: '<b>a,]}</b>' }, {}] }, []] })
    .replace('"é"', '"\\u00e9"')
  const bad: string[] = []
  for (let k = 1; k < small.length; k++) {
    const e = cleanPastedJson(small.slice(0, k)).error
    if (e?.code !== 'cut-off') bad.push(`${k}:${e?.code ?? 'accepted'}`)
  }
  ok(!bad.length, `every one of ${small.length - 1} prefixes of a dense document is refused as cut off${bad.length ? ' — ' + bad.slice(0, 6).join(' ') : ''}`)
  // The starter deck, a real document (markup with escapes, deep nesting,
  // numbers), cut at a seeded sample: just before and just after the first
  // place of every distinct character in each of these contexts: between
  // tokens, inside a string, right after a backslash, right after "<" in a
  // string. So a cut inside a number, a literal, a key, a value, an escape
  // and just after the "</" of a closing tag are all among them, with one
  // 301 characters into the first string longer than that, and CUTS more places drawn from SEED. Each
  // cut costs a parse of the prefix (a cut near the end costs the most), so
  // the quick check draws 200 (the loop then costs about a fifth of the 3000
  // even places it had); the sweep draws 3000 (scripts/lib/test-tiers.mjs
  // sweepEnv). A failure prints each place with the text just before it.
  const CUTS = Number(process.env.CUTS ?? 200)
  const SEED = Number(process.env.SEED ?? 20261203) >>> 0
  let state = SEED
  const rnd = () => { // mulberry32
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const cuts = new Set<number>()
  const first = new Map<string, number>()
  let inString = false, escaped = false, opened = 0, long = -1
  for (let i = 0; i < full.length; i++) {
    // a character right after "<" in a string is a context of its own: a
    // cut just after "</" of a closing tag is among the places
    const c = full[i], key = (escaped ? 'escape ' : inString ? (full[i - 1] === '<' ? 'tag ' : 'string ') : 'json ') + c
    if (!first.has(key)) first.set(key, i)
    if (escaped) escaped = false
    else if (inString) {
      if (c === '\\') escaped = true
      else if (c === '"') { inString = false; if (long < 0 && i - opened > 302) long = opened + 302 }
    } else if (c === '"') { inString = true; opened = i }
  }
  for (const i of first.values()) for (const k of [i, i + 1]) if (k >= 1 && k < full.length) cuts.add(k)
  if (long > 0) cuts.add(long) // 301 characters into a long string (an svg asset)
  const fixed = cuts.size
  while (cuts.size < fixed + CUTS) cuts.add(1 + Math.floor(rnd() * (full.length - 1)))
  const wrong = [...cuts].filter((k) => cleanPastedJson(full.slice(0, k)).error?.code !== 'cut-off')
  ok(wrong.length === 0, `the starter deck cut at ${cuts.size} places (${fixed} around the first place of each of ${first.size} characters in context, ${CUTS} drawn from seed ${SEED}): all refused as cut off${wrong.length ? ' — not at ' + wrong.slice(0, 6).map((k) => `${k} (…${JSON.stringify(full.slice(Math.max(0, k - 24), k))})`).join(' ') : ''}`)
  const at60 = cleanPastedJson('Here you go:\n```json\n' + pretty.slice(0, Math.floor(pretty.length * 0.6)))
  ok(at60.error?.code === 'cut-off' && at60.json === '', 'cut at 60% inside a fence the reply never closed: cut off, nothing to apply')
  const closedFence = cleanPastedJson('```json\n' + pretty.slice(0, Math.floor(pretty.length * 0.6)) + '\n```')
  ok(closedFence.error?.code === 'cut-off', 'cut at 60% with the fence closed after it: still cut off')
}

console.log('\n4. Reasons\n')
{
  const text = 'Here it is:\n```json\n{\n  "format": "bento/slides",\n  "title": "x"\n  "slides": []\n}\n```'
  const e = cleanPastedJson(text).error
  ok(e?.code === 'syntax' && e.line === 6 && e.col === 3, `a missing comma: syntax error at line 6, column 3 of the pasted text (${JSON.stringify(e)})`)
  const e2 = cleanPastedJson('{"a": 1, "b": tru, "c": 2}').error
  ok(e2?.code === 'syntax' && e2.line === 1 && e2.col === 15, `a misspelt literal mid-text is a syntax error, not a cut-off (${JSON.stringify(e2)})`)
  const e3 = cleanPastedJson('{"a": "line one\nline two"}').error
  ok(e3?.code === 'syntax' && e3.line === 1, `a raw line break inside a string is a syntax error (${JSON.stringify(e3)})`)
  const e4 = cleanPastedJson("{'a': 1}").error
  ok(e4?.code === 'syntax' && e4.col === 2, `single quotes: syntax error at column 2 (${JSON.stringify(e4)})`)
  ok(cleanPastedJson('').error?.code === 'empty' && cleanPastedJson(' \n\t ').error?.code === 'empty', 'nothing (or only white space): empty')
  ok(cleanPastedJson('Sorry, I cannot help with that.').error?.code === 'no-json', 'prose with no object: no JSON found')
  ok(cleanPastedJson('[1, 2, 3]').error?.code === 'no-json', 'an array: no JSON object found')
  const hello = cleanPastedJson('{"hello": "world"}')
  ok(!hello.error && docRejection(hello.json).code === 'not-document', '{"hello": "world"} parses, and is not a document')
  ok(docRejection('{"format":"bento/spaces","pages":[]}').code === 'not-document', 'another bento format: not a bento/slides document')
  ok(docRejection('{"format":"bento/slides","slides":[]}').code === 'no-slides', 'a slides document with no slides: no slides')
  ok(docRejection('{"compact":true}').code === 'no-slides', 'a compact document with no slides: no slides')
  ok(docRejection('{"format":"bento/slides","slides":[{"id":"s1","elements":[]}]}').code === 'no-slides', 'a document every slide of which the gate refused: no usable slides')
  ok(lineCol('ab\ncd', 4).line === 2 && lineCol('ab\ncd', 4).col === 2, 'lineCol is 1-based')
}

console.log('\n5. The summary\n')
{
  const live = { slides: [
    { id: 'a', elements: [{ id: 'x', v: 1 }, { id: 'y', v: 1 }] },
    { id: 'b', elements: [{ id: 'x', v: 1 }] },
    { id: 'c', elements: [] },
  ] }
  const next = { slides: [
    { elements: [{ v: 2, id: 'x' }, { id: 'z', v: 1 }], id: 'a' }, // x edited, y removed, z added
    { elements: [{ v: 1, id: 'x' }], id: 'b' }, // same, keys reordered
    { id: 'd', elements: [] },
  ] }
  const s = summarizeReplace(live, next)
  ok(s.before === 3 && s.after === 3, 'slide counts before and after')
  ok(JSON.stringify(s.added) === '["d"]' && JSON.stringify(s.removed) === '["c"]' && JSON.stringify(s.changed) === '["a"]', `added d, removed c, changed a only — key order ignored (${JSON.stringify(s)})`)
  ok(s.elements === 3, `three element changes on slide a: edited, removed, added (${s.elements})`)
  const resig = { slides: [{ id: 'a', elements: [{ id: 'x', component: { id: 'c', key: 'k0', sig: 'abc' } }] }] }
  const resigned = { slides: [{ id: 'a', elements: [{ id: 'x', component: { key: 'k0', id: 'c', sig: 'xyz' } }] }] }
  ok(!summarizeReplace(resig, resigned).changed.length, 'a component copy whose derived sig was recomputed is not a change')
  ok(summarizeReplace(resig, { slides: [{ id: 'a', elements: [{ id: 'x', component: { id: 'c', key: 'k1', sig: 'abc' } }] }] }).changed.length === 1, '…but any other change to it is')
  ok(!same({ a: 1, sig: 2 }, { a: 1, sig: 3 }), 'sig is only skipped inside a component')
  const self = summarizeReplace(deck, JSON.parse(full))
  ok(!self.added.length && !self.removed.length && !self.changed.length && self.elements === 0, 'the deck against its own JSON: no changes')
  ok(self.none, 'the deck against its own JSON: nothing in the document differs')
  const half = JSON.parse(full)
  half.slides = half.slides.slice(0, Math.ceil(half.slides.length / 2))
  const h = summarizeReplace(deck, half)
  ok(h.removed.length === deck.slides.length - half.slides.length && h.removed[0] === deck.slides[half.slides.length].id, `half the slides: ${h.removed.length} removed, named by id`)
}

console.log('\n6. The summary is true for the whole document\n')
{
  const reply = (fn: (d: any) => void) => { const d = JSON.parse(full); fn(d); return summarizeReplace(deck, d) }
  const n = deck.slides.length
  const ids = deck.slides.map((s) => s.id)
  const quiet = (s: ReturnType<typeof summarizeReplace>) => !s.added.length && !s.removed.length && !s.changed.length && !s.elements

  const rev = reply((d) => { d.slides.reverse() })
  ok(!rev.none && rev.moved.length === n - 1 && quiet(rev), `slides reversed: not "no changes" — ${rev.moved.length} of ${n} slides move, none is added, removed or edited`)
  const last = reply((d) => { d.slides.push(d.slides.splice(1, 1)[0]) })
  ok(!last.none && JSON.stringify(last.moved) === JSON.stringify([ids[1]]), `slide 2 put last: one slide moves, and it is that one (${JSON.stringify(last.moved)})`)
  const swap = reply((d) => { [d.slides[3], d.slides[4]] = [d.slides[4], d.slides[3]] })
  ok(swap.moved.length === 1 && ids.slice(3, 5).includes(swap.moved[0]), `two neighbours swapped: one slide moves (${JSON.stringify(swap.moved)})`)
  const cut = reply((d) => { d.slides.splice(2, 3); d.slides.reverse() })
  ok(cut.removed.length === 3 && cut.moved.length === n - 4, `three removed and the rest reversed: 3 removed, ${cut.moved.length} of the ${n - 3} kept move`)
  const drop = reply((d) => { d.slides.splice(2, 3) })
  ok(drop.removed.length === 3 && !drop.moved.length, 'three removed, order kept: nothing moves')

  const theme = reply((d) => { d.theme.background = '#ff00ff'; d.theme.color = '#00ff00' })
  ok(!theme.none && JSON.stringify(theme.theme) === '["background","color"]' && quiet(theme), `theme colours changed: named by key (${JSON.stringify(theme.theme)})`)
  const slot = reply((d) => { d.theme.palette = { ...d.theme.palette, accent2: '#010203', hlink: '#040506' } })
  ok(!slot.none && JSON.stringify(slot.theme) === '["palette.accent2","palette.hlink"]', `palette slots changed: named slot by slot (${JSON.stringify(slot.theme)})`)
  const noPalette = reply((d) => { delete d.theme.palette })
  ok(!noPalette.none && noPalette.theme.length > 0 && noPalette.theme.every((k) => k.startsWith('palette.')), `the palette removed: every slot it had (${noPalette.theme.length})`)
  const tokens = reply((d) => { delete d.theme.tokens })
  ok(!tokens.none && JSON.stringify(tokens.theme) === '["tokens"]', 'a theme key removed is a theme change')
  const size = reply((d) => { d.size = { width: 720, height: 1280 } })
  ok(!size.none && size.size === '1280×720 → 720×1280', `slide size changed: ${size.size}`)
  const title = reply((d) => { d.title = 'Another title' })
  ok(!title.none && title.title === 'Another title', `title changed: ${title.title}`)
  ok(reply((d) => { delete d.title }).title === '', 'a title the reply left out is a change too')

  const na = Object.keys(deck.assets ?? {}).length
  const noAssets = reply((d) => { delete d.assets })
  ok(!noAssets.none && noAssets.assets.removed === na && noAssets.assets.used > 0 && noAssets.assets.used <= na, `assets deleted: ${noAssets.assets.removed} removed, ${noAssets.assets.used} of them still used by the slides`)
  const picLive = JSON.parse(full)
  picLive.assets = { ...picLive.assets, photo: 'data:image/png;base64,AAAA', spare: 'data:image/png;base64,BBBB', face: 'data:font/woff2;base64,CCCC' }
  picLive.slides[0].elements.push({ id: 'pic', type: 'image', src: 'asset:photo', x: 0, y: 0, w: 10, h: 10 })
  picLive.fonts = [...picLive.fonts, { family: 'Own Face', asset: 'face' }]
  const pic = (fn: (d: any) => void) => { const d = JSON.parse(JSON.stringify(picLive)); fn(d); return summarizeReplace(picLive, d) }
  const lost = pic((d) => { delete d.assets.photo })
  ok(lost.assets.removed === 1 && lost.assets.used === 1 && quiet(lost), 'a picture’s bytes removed while its slide still shows it: 1 removed, 1 still in use, no slide counted as changed')
  const spare = pic((d) => { delete d.assets.spare })
  ok(!spare.none && spare.assets.removed === 1 && spare.assets.used === 0, 'an asset nothing uses removed: 1 removed, 0 still in use')
  const both = pic((d) => { delete d.assets.photo; d.slides[0].elements.pop() })
  ok(both.assets.removed === 1 && both.assets.used === 0 && both.changed.length === 1, 'the picture and its bytes removed together: not in use, and the slide is counted as changed')
  const face = pic((d) => { delete d.assets.face })
  ok(face.assets.used === 1, 'the bytes of a font the deck still lists: still in use')
  const swapped = pic((d) => { d.assets.photo = 'data:image/png;base64,ZZZZ'; d.assets.extra = '<svg/>' })
  ok(!swapped.none && swapped.assets.changed === 1 && swapped.assets.added === 1 && swapped.assets.removed === 0, 'a picture replaced under the same key and one added: 1 replaced, 1 added')

  const nf = (deck.fonts ?? []).length
  const noFonts = reply((d) => { delete d.fonts })
  ok(!noFonts.none && noFonts.fonts.removed.length === nf && noFonts.fonts.used === nf, `fonts removed: ${JSON.stringify(noFonts.fonts.removed)}, ${noFonts.fonts.used} still named by the theme or the slides`)
  const unusedFont = pic((d) => { d.fonts.pop() })
  ok(JSON.stringify(unusedFont.fonts.removed) === '["Own Face"]' && unusedFont.fonts.used === 0, 'a font nothing names removed: 1 removed, 0 still in use')
  const rich = pic((d) => { d.slides[1].elements.find((e: any) => e.type === 'text').html = '<span style="font-family: &quot;Own Face&quot;, serif">x</span>'; d.fonts.pop() })
  ok(rich.fonts.used === 1, 'a font named only in the inline style of a text: still in use')
  const said = pic((d) => { d.slides[1].elements.find((e: any) => e.type === 'text').html = 'Set in Own Face'; d.fonts.pop() })
  ok(said.fonts.used === 0, 'a font only mentioned in a sentence is not in use')
  const refaced = pic((d) => { d.fonts[0] = { ...d.fonts[0], weight: '400' }; d.fonts.push({ family: 'New Face', asset: 'builtin:x' }) })
  ok(!refaced.none && JSON.stringify(refaced.fonts.changed) === JSON.stringify([picLive.fonts[0].family]) && JSON.stringify(refaced.fonts.added) === '["New Face"]', 'a face changed and a family added: each named')

  const other = reply((d) => { d.meta = { author: 'Someone' }; d.present = { controls: false }; d.layouts = [d.slides[0]] })
  ok(!other.none && JSON.stringify(other.other.sort()) === '["layouts","meta","present"]', `other document keys that differ are named (${JSON.stringify(other.other)})`)
  const ident = reply((d) => { d.docId = 'foreign'; d.collab = { room: 'r', key: 'k' }; d.readonly = true; d.template = true; d.modified = '2000-01-01T00:00:00.000Z' })
  ok(ident.none, 'identity, capability and the modified stamp are not content: nothing to apply')
  const reordered = JSON.parse(full)
  const keysBack = Object.fromEntries(Object.keys(reordered).reverse().map((k) => [k, reordered[k]]))
  ok(summarizeReplace(deck, keysBack as typeof deck).none, 'the document’s keys in another order: nothing differs')
  for (const [name, s] of Object.entries({ rev, last, theme, size, title, noAssets, noFonts, other, spare, swapped, refaced })) ok(!s.none, `${name}: never "nothing would change"`)
}

console.log('\n7. A long name is cut with an ellipsis, never inside a character\n')
{
  const long = 'The plan for the quarter that the whole team agreed on in October, with dates and owners'
  ok(long.length > 80 && clipText(long, 80) === long.slice(0, 79) + '…', `a ${long.length}-character title: 79 characters and an ellipsis ("…${clipText(long, 80).slice(-12)}")`)
  ok(clipText('x'.repeat(80), 80) === 'x'.repeat(80) && clipText('Short', 80) === 'Short', 'a title of 80 characters or fewer is shown whole, with no ellipsis')
  const family = '👨‍👩‍👧‍👦'
  const fam = clipText('a'.repeat(78) + family + 'bcd', 80)
  ok(fam === 'a'.repeat(78) + family + '…', `an emoji of seven code points at the cut stays whole (${JSON.stringify(fam.slice(-12))})`)
  const flags = clipText('🇧🇷'.repeat(90), 80)
  ok(flags === '🇧🇷'.repeat(79) + '…', 'flags are counted one each and never split into letters')
  const accents = clipText('e\u0301'.repeat(90), 80)
  ok(accents === 'e\u0301'.repeat(79) + '…', 'a letter with a combining accent is one character')
  ok(![...clipText('a'.repeat(79) + '😀'.repeat(5), 80)].some((c) => /[\uD800-\uDFFF]/.test(c)), 'no lone surrogate is ever left')
}

console.log('\n8. A slide that repeats an earlier one\'s id\n')
{
  const copyOf = (i: number) => JSON.parse(JSON.stringify(deck.slides[i]))
  // the reviewer's case 1: slide 3 again, same id, right after it
  const twice = JSON.parse(full); twice.slides.splice(3, 0, copyOf(2))
  ok(JSON.stringify(repeatedSlides(twice)) === '[3]' && JSON.stringify(repeatedSlides(JSON.parse(full))) === '[]', `slide 3 copied right after itself: the copy (place 3) is the repeat, the original keeps its id (${JSON.stringify(repeatedSlides(twice))})`)
  const a = summarizeReplace(deck, twice)
  ok(a.after === a.before + 1 && JSON.stringify(a.added) === JSON.stringify([deck.slides[2].id]) && !a.changed.length && !a.moved.length && !a.removed.length && !a.none,
    `…summarised as one slide added, nothing changed, moved or removed, and never "nothing would change" (${a.before} → ${a.after}, added ${a.added.length}, none ${a.none})`)
  // the reviewer's case 2: slide 3 copied to the end, its text changed
  const atEnd = JSON.parse(full); const c = copyOf(2)
  const tx = c.elements.find((e: { type: string }) => e.type === 'text'); tx.html = 'The copy'
  atEnd.slides.push(c)
  const b = summarizeReplace(deck, atEnd)
  ok(JSON.stringify(repeatedSlides(atEnd)) === JSON.stringify([atEnd.slides.length - 1]) && b.added.length === 1 && !b.changed.length && !b.moved.length && b.elements === 0 && !b.none,
    `slide 3 copied to the end with its text changed: one slide added; slide 3 neither changed nor moved (changed ${b.changed.length}, moved ${b.moved.length})`)
  // three copies, a repeat with a reorder, and a repeat whose original is gone
  const three = JSON.parse(full); three.slides.push(copyOf(2), copyOf(2), copyOf(2))
  ok(repeatedSlides(three).length === 3 && summarizeReplace(deck, three).added.length === 3, 'three copies of slide 3: three repeats, three added')
  const reordered = JSON.parse(full); reordered.slides.reverse(); reordered.slides.push(copyOf(5))
  const r = summarizeReplace(deck, reordered)
  ok(repeatedSlides(reordered).length === 1 && r.added.length === 1 && r.moved.length === deck.slides.length - 1, `a repeat with every slide in reverse: one added, ${r.moved.length} moved`)
  const goneFirst = JSON.parse(full); goneFirst.slides.splice(2, 1); goneFirst.slides.push(copyOf(2), copyOf(2))
  const g = summarizeReplace(deck, goneFirst)
  ok(JSON.stringify(repeatedSlides(goneFirst)) === JSON.stringify([goneFirst.slides.length - 1]) && JSON.stringify(g.moved) === JSON.stringify([deck.slides[2].id]) && g.added.length === 1 && !g.removed.length && !g.changed.length,
    'slide 3 taken from its place and two copies put at the end: the first copy is slide 3, moved; the second is added')
  // a live deck that already holds two slides with one id (applied before this check)
  const dup = JSON.parse(full); dup.slides.splice(3, 0, copyOf(2))
  const fixed = JSON.parse(full)
  const d = summarizeReplace(dup, fixed)
  ok(JSON.stringify(d.removedAt) === '[3]' && d.removed.length === 1 && !d.added.length && !d.changed.length && !d.moved.length && !d.renewed?.length && !d.none, `a live deck with slide 3 twice, against the deck without the second: the second removed, at its own place, and no slide moved (${JSON.stringify(d.removedAt)}, moved ${d.moved.length})`)
  const first10 = JSON.parse(full); first10.slides = first10.slides.slice(0, 10)
  ok(summarizeReplace(deck, JSON.parse(full)).none && JSON.stringify(summarizeReplace(deck, first10).removedAt) === JSON.stringify(deck.slides.slice(10).map((_, i) => 10 + i)), 'with no repeat: the deck against itself changes nothing, and removed slides are named where they are')
}

console.log('\n9. Every other id a reply repeats\n')
{
  let k = 0
  const fresh = (p: string) => `${p}-new${k++}`
  type El = { id: string; type: string; x?: number; parentId?: string; from?: { el: string }; to?: { el: string } }
  type Sl = { id: string; elements: El[]; comments?: Array<{ id: string; elementId?: string; replies?: Array<{ id: string }> }> }
  const once = (xs: Array<{ id: string }> = []) => new Set(xs.map((x) => x.id)).size === xs.length
  const clean = (d: { slides: Sl[]; layouts?: Sl[] }) => once(d.slides) && once([...d.slides, ...(d.layouts ?? [])]) &&
    [...d.slides, ...(d.layouts ?? [])].every((x) => once(x.elements) && once(x.comments) && (x.comments ?? []).every((c) => once(c.replies)))
  // the reviewer's case 3: an element of slide 2 copied on slide 2, id and all,
  // with a frame child, a connector and a comment naming it
  const reply = JSON.parse(full) as { slides: Sl[]; layouts?: Sl[] }
  const s2 = reply.slides[1]
  const box: El = { id: 'box', type: 'shape', x: 10 }
  s2.elements.push(box, { id: 'kid', type: 'text', parentId: 'box' }, { id: 'wire', type: 'shape', from: { el: 'box' }, to: { el: 'kid' } }, { ...box, x: 400 }, { ...box, type: 'text', x: 800 })
  s2.comments = [{ id: 'c1', elementId: 'box', replies: [{ id: 'r1' }, { id: 'r1' }] }, { id: 'c1', elementId: 'box' }]
  const adopted: El[][] = []
  // the deck as it is: the box, its child, connector and comment, once
  const live = JSON.parse(JSON.stringify(reply)) as { slides: Sl[] }
  live.slides[1].elements = live.slides[1].elements.filter((e) => !(e.id === 'box' && e.x !== 10))
  live.slides[1].comments = [{ id: 'c1', elementId: 'box', replies: [{ id: 'r1' }] }]
  const got = freshRepeats(reply, fresh, { adopt: (els) => adopted.push(els as El[]) })
  const els = s2.elements
  ok(got.elements === 2 && els.filter((e) => e.id === 'box').length === 1 && els.find((e) => e.id === 'box')!.x === 10 && els.some((e) => e.x === 400 && e.id === 's-new0') && els.some((e) => e.x === 800 && e.id === 't-new1'),
    `two copies of an element on slide 2: the first keeps "box", the copies get "s-…" and "t-…", the editor's prefix for their type (${els.filter((e) => e.x === 400 || e.x === 800).map((e) => e.id).join(', ')})`)
  ok(els.find((e) => e.id === 'kid')!.parentId === 'box' && els.find((e) => e.id === 'wire')!.from!.el === 'box' && s2.comments![0].elementId === 'box',
    'the frame child, the connector and the comment still name the first')
  ok(got.comments === 2 && s2.comments![0].id === 'c1' && s2.comments![1].id === 'cmt-new2' && s2.comments![0].replies![1].id === 'cmt-new3',
    'a comment thread and a reply repeated: the repeats get "cmt-…"')
  ok(adopted.length === 2 && adopted.every((a) => a.length === 1 && (a[0].x === 400 || a[0].x === 800)), 'each element copy is handed to adopt (one main per component), alone')
  ok(clean(reply) && summarizeReplace(live, reply).elements === 2 && JSON.stringify(summarizeReplace(live, reply).changed) === JSON.stringify([s2.id]),
    'afterwards no id is repeated anywhere; against the deck with the box once, slide 2 changed, two elements (the copies)')
  // an element id shared ACROSS slides is the morph idiom: left alone
  const morph = JSON.parse(full) as { slides: Sl[] }
  morph.slides[3].elements.push({ ...morph.slides[2].elements[0] })
  const asIs = JSON.stringify(morph)
  const none = freshRepeats(morph, fresh)
  ok(JSON.stringify(morph) === asIs && !none.slides && !none.elements && !none.layouts && !none.comments, 'an element id on two slides (it morphs) and a reply with no repeat: nothing renamed, the reply as it was')
  // layouts: one twice, one with a slide's id, an element twice in a layout
  const ly = JSON.parse(full) as { slides: Sl[]; layouts?: Sl[] }
  const L = (id: string): Sl => ({ id, elements: [{ id: 'a', type: 'shape' }, { id: 'b', type: 'text' }] })
  ly.layouts = [L('layout-a'), L('layout-a'), L(ly.slides[2].id)]
  ly.layouts[0].elements.push({ id: 'a', type: 'image' })
  const adoptedL: El[][] = []
  const gl = freshRepeats(ly, fresh, { adopt: (e) => adoptedL.push(e as El[]) })
  ok(gl.layouts === 2 && ly.layouts[0].id === 'layout-a' && /^layout-new/.test(ly.layouts[1].id) && /^layout-new/.test(ly.layouts[2].id) && ly.slides[2].id === JSON.parse(full).slides[2].id,
    `a layout twice and a layout with slide 3's id: the first and the slide keep theirs, the repeats get "layout-…" (${ly.layouts.map((l) => l.id).join(', ')})`)
  ok(gl.elements === 1 && /^i-new/.test(ly.layouts[0].elements[2].id) && !adoptedL.length && clean(ly), 'an element twice in a layout gets "i-…" and is not adopted (components live on slides); nothing repeated')
  // a slide repeat: renamed and its elements adopted, its own element repeats too
  const sl = JSON.parse(full) as { slides: Sl[] }
  const cp = JSON.parse(JSON.stringify(sl.slides[2])) as Sl
  cp.elements.push({ ...cp.elements[0] })
  sl.slides.push(cp)
  const adoptedS: El[][] = []
  const gs = freshRepeats(sl, fresh, { adopt: (e) => adoptedS.push(e as El[]) })
  ok(gs.slides === 1 && gs.elements === 1 && /^slide-new/.test(cp.id) && adoptedS[0] === cp.elements && clean(sl), 'a slide repeated with an element repeated on it: the slide gets "slide-…" and goes to adopt whole, its element repeat a fresh id')
  // the summary, given repeats it was not spared
  const raw = JSON.parse(full) as { slides: Sl[] }
  raw.slides[1].elements.push({ ...raw.slides[1].elements[0], x: 999 })
  const u = summarizeReplace(deck, raw)
  ok(u.elements === 1 && u.changed.length === 1 && !u.none, `an element repeated and not renamed: one element, slide 2 changed (${u.elements})`)
  const twin = JSON.parse(full) as { slides: Sl[] }
  twin.slides[1].elements.push({ ...twin.slides[1].elements[0] })
  ok(summarizeReplace(twin, JSON.parse(JSON.stringify(twin))).none && summarizeReplace(twin, JSON.parse(full)).elements === 1,
    'a live deck already holding an element twice: against itself nothing changes; against the deck without the second, one element')
}

console.log('\n10. Elements repeated together are one copy, handed to the editor\'s regrouping\n')
{
  let k = 0
  const fresh = (p: string) => `${p}-n${k++}`
  type El = { id: string; type: string; x?: number; parentId?: string; groupId?: string; from?: { el: string }; to?: { el: string }; component?: { id: string; key: string; main?: boolean } }
  // what freshRepeats hands to `regroup` (the editor passes freshGroups, which
  // the dialog rig checks against Ctrl+D): the copies, renamed, and what they
  // copy, old ids, in the same order
  let calls: Array<{ els: El[]; from: string[] }> = []
  const regroup = (els: unknown[], from: readonly unknown[]) => { calls.push({ els: els as El[], from: (from as El[]).map((o) => o.id) }) }
  const doc = (els: El[]) => ({ slides: [{ id: 's1', elements: els }] })
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))
  const fromIds = () => calls.map((c) => c.from.join(' ')).join(' | ')
  // "add a fourth stat": a frame and its three children, copied with their ids
  const stat: El[] = [{ id: 'row', type: 'shape' }, { id: 'st', type: 'shape', parentId: 'row' }, { id: 'n', type: 'text', parentId: 'st' }, { id: 'c', type: 'text', parentId: 'st' }, { id: 'bar', type: 'shape', parentId: 'st' }]
  const d1 = doc([...clone(stat), ...clone(stat.slice(1))])
  calls = []
  freshRepeats(d1, fresh, { regroup })
  const e1 = d1.slides[0].elements
  ok(calls.length === 1 && fromIds() === 'st n c bar' && calls[0].els.every((e, i) => e === e1[5 + i] && e.id !== calls[0].from[i]) && e1.slice(1, 5).map((e) => e.id).join(' ') === 'st n c bar',
    `a frame repeated with its children: one copy of four (${fromIds()}), renamed, handed to regroup together with the ids it copies; the first frame and children keep theirs`)
  const d1b = doc([...clone(stat), clone(stat[2])])
  calls = []
  freshRepeats(d1b, fresh, { regroup })
  ok(calls.length === 1 && fromIds() === 'n' && d1b.slides[0].elements[5].parentId === 'st', 'a child repeated alone: a copy of one (its frame was not copied), still naming the first frame')
  const d2 = doc([...clone(stat), ...clone(stat.slice(1)), ...clone(stat.slice(1))])
  calls = []
  freshRepeats(d2, fresh, { regroup })
  const e2 = d2.slides[0].elements
  ok(calls.length === 2 && fromIds() === 'st n c bar | st n c bar' && calls[0].els[0] === e2[5] && calls[1].els[0] === e2[9],
    `the block copied twice: two copies of four, in order (${fromIds()})`)
  const pair: El[] = [{ id: 'pa', type: 'shape', groupId: 'g1' }, { id: 'pb', type: 'text', groupId: 'g1' }]
  const d3 = doc([...clone(pair), ...clone(pair)])
  calls = []
  freshRepeats(d3, fresh, { regroup })
  ok(calls.length === 1 && fromIds() === 'pa pb', 'a grouped pair repeated: one copy of two, so its group is one fresh group')
  const card: El[] = [{ id: 'cf', type: 'shape', groupId: 'gc', component: { id: 'cmp', key: 'k0' } }, { id: 'ch', type: 'text', parentId: 'cf', groupId: 'gc', component: { id: 'cmp', key: 'k1' } }]
  const adopted: unknown[][] = []
  const order: string[] = []
  const d4 = doc([...clone(card), ...clone(card)])
  calls = []
  freshRepeats(d4, fresh, { regroup: (e, f) => { order.push('regroup'); regroup(e, f) }, adopt: (els) => { order.push('adopt'); adopted.push(els) } })
  ok(calls.length === 1 && adopted.length === 1 && adopted[0].length === 2 && adopted[0][0] === calls[0].els[0] && order.join() === 'regroup,adopt',
    'a component instance copied whole: one copy of two, regrouped, then adopted together (one instance of its own)')
  const d5 = doc([{ id: 'm', type: 'shape', groupId: 'gm', component: { id: 'cmp', key: 'k0', main: true } }, { id: 'm2', type: 'text', groupId: 'gm' }, { id: 'm', type: 'shape', groupId: 'gm', component: { id: 'cmp', key: 'k0', main: true } }])
  calls = []
  freshRepeats(d5, fresh, { regroup })
  ok(calls.length === 1 && fromIds() === 'm', 'a main element repeated alone: a copy of one, so it leaves the main\'s group')
  const ly = { slides: [], layouts: [{ id: 'L', elements: [...clone(pair), ...clone(pair)] }] }
  calls = []
  const adoptedL: unknown[] = []
  freshRepeats(ly, fresh, { regroup, adopt: (e) => adoptedL.push(e) })
  ok(calls.length === 1 && fromIds() === 'pa pb' && !adoptedL.length, 'in a layout: regrouped the same way, never adopted')
  // connectors: joined to the copies only when every end it has was copied with it
  const sh = (id: string): El => ({ id, type: 'shape' })
  const ln = (id: string, from?: string, to?: string): El => ({ id, type: 'shape', ...(from ? { from: { el: from } } : {}), ...(to ? { to: { el: to } } : {}) })
  const d6 = doc([sh('a'), sh('b'), ln('l', 'a', 'b'), ln('one', 'a'), sh('a'), sh('b'), ln('l', 'a', 'b'), ln('one', 'a')])
  freshRepeats(d6, fresh)
  const e6 = d6.slides[0].elements
  const [a2, b2, l2, o2] = e6.slice(4, 8)
  const d7 = doc([sh('a'), sh('b'), ln('half', 'a', 'b'), sh('a'), ln('half', 'a', 'b')])
  freshRepeats(d7, fresh)
  const [a3, h3] = d7.slides[0].elements.slice(3)
  ok(l2.from!.el === a2.id && l2.to!.el === b2.id && o2.from!.el === a2.id && e6[2].from!.el === 'a' && e6[2].to!.el === 'b',
    `two boxes and the arrow between them, and a one-ended arrow, repeated: the copies join the copied boxes (${l2.from!.el} → ${l2.to!.el}); the first arrow stays on the first boxes`)
  ok(h3.from!.el === 'a' && h3.to!.el === 'b' && a3.id !== 'a', 'an arrow repeated with only one of its two boxes stays on the first boxes (its other end was not copied)')
  // the summary of a live deck that already holds a repeat, given the reply unchanged
  const copyOf = (i: number) => JSON.parse(JSON.stringify(deck.slides[i]))
  const dup = JSON.parse(full); dup.slides.splice(3, 0, copyOf(2))
  const same1 = JSON.parse(JSON.stringify(dup)); same1.slides[3].id = 'slide-renamed'
  const r = summarizeReplace(dup, same1)
  ok(JSON.stringify(r.renewed) === '["slide-renamed"]' && !r.added.length && !r.removed.length && !r.changed.length && !r.moved.length && !r.none,
    `a live deck holding slide 3 twice, replaced by itself with the second renamed: the same slide under a new id (renewed ${r.renewed?.length}), nothing added, removed, changed or moved, never "nothing would change"`)
  const edited = JSON.parse(JSON.stringify(same1)); edited.slides[3].notes = 'edited'
  const re = summarizeReplace(dup, edited)
  ok(!re.renewed?.length && re.added.length === 1 && re.removed.length === 1, 'the same, but the renamed one edited: it is a slide removed and one added (not the same slide)')
  const elDup = JSON.parse(full); elDup.slides[1].elements.push(JSON.parse(JSON.stringify(elDup.slides[1].elements[0])))
  const elFix = JSON.parse(JSON.stringify(elDup)); elFix.slides[1].elements.at(-1).id = 'renamed-el'
  const ee = summarizeReplace(elDup, elFix)
  ok(ee.elements === 1 && ee.changed.length === 1, `a live slide holding an element twice, the second renamed: one element changed, not two (${ee.elements})`)
}

console.log(`\n${checks - failures}/${checks} checks passed`)
if (failures) process.exit(1)
