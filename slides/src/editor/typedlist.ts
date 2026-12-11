// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
/**
 * Typing "- " or "* " at the start of a line starts a REAL list at once
 * (discussion #711). It used to type a bullet glyph that only became a list
 * when the box lost focus, so Enter could not continue it. The browser's own
 * list editing now does the rest: Enter in an item starts the next one at the
 * same level, Enter in an empty item ends the list (or outdents a nested
 * one), and Tab / Shift+Tab are listindent.ts as before.
 *
 * Two spaces or more before the marker open a nested list. Typed inside an
 * item that already exists, the marker is not a second bullet (that painted
 * the item's own bullet AND a glyph, #711): it is dropped, and an indented
 * one nests the item. Table cells, inline wrappers and code boxes return
 * null and keep the glyph path in markdown.ts, which commit still converts
 * (bullets.ts), as it does pasted text and decks saved before this.
 */
import { indentItem, keepUnsettled, nodeAtPath, offsetOf, outdentItem, placeAt, pointAt, rememberStep, shiftList, spotsOf, touchesGlyphs } from './listindent.ts'

const BLOCK = new Set(['DIV', 'P', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'PRE', 'TABLE'])
const isZw = (n: Node) => n.nodeType === Node.TEXT_NODE && /^[​]*$/.test((n as Text).data)

/** What ⌘Z needs to take the conversion back. */
export interface ListUndo { root: HTMLElement; before: string; after: string; caret: number }

export function typedListAtCaret(node: Text, off: number): ListUndo | null {
  const m = node.data.slice(0, off).match(/^([  ]{2,})?[-*][  ]$/)
  if (!m) return null
  const root = node.parentElement?.closest<HTMLElement>('.bento-text-inner')
  if (!root || root.classList.contains('bento-code') || root.contentEditable !== 'true') return null
  const parent = node.parentNode as HTMLElement
  const inItem = parent.tagName === 'LI'
  if (!(parent === root || (parent.tagName === 'DIV' && parent.parentNode === root) || inItem)) return null
  // the marker must open its line: nothing but caret spacers before it
  let first: Node = node
  while (first.previousSibling && isZw(first.previousSibling)) first = first.previousSibling
  const prev = first.previousSibling
  if (prev && !(prev.nodeName === 'BR' || BLOCK.has(prev.nodeName))) return null

  const before = root.innerHTML
  const caret = offsetOf(root, node, off)
  const indented = !!m[1]
  node.data = node.data.slice(off)
  for (let n = first; n !== node;) { const next = n.nextSibling!; n.parentNode!.removeChild(n); n = next }

  if (inItem) {
    const r = document.createRange()
    r.setStart(parent, 0); r.collapse(true)
    if (indented) shiftList(root, r, 1)
    keepOpen(parent)
    land(parent)
    return { root, before, after: root.innerHTML, caret }
  }

  // the line: this node and what follows it up to the next <br> or block
  const line: Node[] = []
  for (let n: Node | null = node; n && n.nodeName !== 'BR' && !(n instanceof HTMLElement && BLOCK.has(n.tagName)); n = n.nextSibling) line.push(n)
  const li = document.createElement('li')
  const wholeDiv = parent !== root && line.length === parent.childNodes.length
  const anchor: Node = wholeDiv ? parent : line[0]
  const after = anchor === parent ? parent.nextSibling : line[line.length - 1].nextSibling
  // a <br> either side ends a line the list now makes redundant (bullets.ts
  // drops the same ones at commit, so the live box matches what is saved)
  if (after?.nodeName === 'BR') after.remove()
  if (anchor.previousSibling?.nodeName === 'BR') anchor.previousSibling.remove()
  const host = anchor.parentNode!
  const mark = document.createComment('')
  host.insertBefore(mark, anchor)
  li.append(...line)
  if (wholeDiv) parent.remove()

  const tail = mark.previousSibling
  let list: HTMLElement | null = tail instanceof HTMLElement && tail.tagName === 'UL' ? tail : null
  if (!indented) {
    if (!list) { list = document.createElement('ul'); host.insertBefore(list, mark) }
    list.append(li)
  } else {
    if (!list) {
      list = document.createElement('ul')
      list.append(document.createElement('li'))
      host.insertBefore(list, mark)
    }
    const owner = list.lastElementChild as HTMLElement
    let sub = owner.lastElementChild as HTMLElement | null
    if (!sub || sub.tagName !== 'UL') { sub = document.createElement('ul'); owner.append(sub) }
    sub.append(li)
  }
  mark.remove()
  keepOpen(li)
  land(li)
  return { root, before, after: root.innerHTML, caret }
}

/** An item with nothing in it needs a <br> or it has no line to hold a caret. */
function keepOpen(li: HTMLElement) {
  for (const c of [...li.childNodes]) if (c.nodeType === Node.TEXT_NODE && !(c as Text).data) c.remove()
  if (![...li.childNodes].some((c) => c.nodeName !== 'UL' && c.nodeName !== 'OL' && !isZw(c))) li.prepend(document.createElement('br'))
}

function land(li: HTMLElement) {
  const r = document.createRange()
  const t = li.firstChild
  if (t instanceof Text) r.setStart(t, 0); else r.setStart(li, 0)
  r.collapse(true)
  const sel = document.getSelection()
  sel?.removeAllRanges(); sel?.addRange(r)
}

/** ⌘Z straight after the conversion: the typed marker comes back. Only while
 *  the box is exactly as the conversion left it. */
export function undoTypedList(u: ListUndo): boolean {
  if (!u.root.isConnected || u.root.innerHTML !== u.after) return false
  u.root.innerHTML = u.before
  placeAt(u.root, u.caret)
  return true
}

/** Enter in an EMPTY nested item outdents it one level. The browser's own
 *  version lifts the item out of its list and strands the rest as a bare
 *  list inside a list, so this does it with the same move Shift+Tab makes.
 *  An empty top-level item is left to the browser, which ends the list. */
export function enterInEmptyNested(root: HTMLElement): boolean {
  const sel = document.getSelection()
  if (!sel?.isCollapsed || !sel.anchorNode || !root.contains(sel.anchorNode)) return false
  const li = (sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode.parentElement)?.closest('li')
  if (!li || !root.contains(li) || li.parentElement?.parentElement?.tagName !== 'LI') return false
  if ((li.textContent ?? '').replace(/\u200b/g, '') || li.querySelector('ul,ol')) return false
  const r = document.createRange()
  r.selectNodeContents(li); r.collapse(true)
  return shiftList(root, r, -1, true)
}

// ── Tab and Shift+Tab on lines (canvas.ts) ──────────────────────────────
//
// A line, for Tab, is what the reader sees as one line. A list item (any
// depth) is one. Outside lists a line is a run of text between line breaks,
// in the box itself or in a line block (<div>, <p>, a heading): a <br> ends
// one wherever it sits, even inside bold or a coloured span (liftBreaks), and
// a block starts and ends one. Every line the selection covers (with the
// caret, the caret's line) moves exactly one level: Tab makes a plain line a
// first-level item and nests an item under the one before it; Shift+Tab
// un-nests an item and makes a first-level item a plain line. Nothing else
// changes, the same text stays selected, and ⌘Z straight after restores the
// box and the selection exactly (undoIndent).
//
// Two rules come from the list itself (listindent.ts): an item carries its
// sub-items along, so a selected sub-item of a selected item rides with it
// instead of moving twice; and the first item of a list has nothing to nest
// under, so Tab leaves it where it is.

/** A line block that stays around its text inside the item, so a heading
 *  keeps its size and weight; a <div> or <p> line gives its text to the
 *  item (a <p> inside an item would add a paragraph's margins). */
const KEEP = new Set(['H1', 'H2', 'H3', 'PRE'])
const isBlock = (n: Node | null): n is HTMLElement => n instanceof HTMLElement && BLOCK.has(n.tagName)
const isList = (n: Node | null): n is HTMLElement => n instanceof HTMLElement && (n.tagName === 'UL' || n.tagName === 'OL')
const breaksLine = (n: Node) => n.nodeName === 'BR' || isBlock(n)
/** Collapsible white space and caret spacers: html source newlines between
 *  blocks, say, which take no room. (A no-break space takes room, so it is
 *  not: between two lists it is a line of its own.) */
const unseen = (s: string) => /^[ \t\n\r\f\u200b]*$/.test(s)
/** Nothing to read: any white space, the no-break space included (the
 *  browser types one for a space next to a letter, and into an empty
 *  bullet), and caret spacers. A line of only such characters is empty. */
const unread = (s: string) => /^[\s\u200b]*$/.test(s)
/** Takes no room: a comment (the selection pins below) or unseen text. */
const blank = (n: Node | null) => !!n && (n.nodeType === Node.COMMENT_NODE || (n.nodeType === Node.TEXT_NODE && unseen((n as Text).data)))
const indexIn = (n: Node) => Array.prototype.indexOf.call(n.parentNode!.childNodes, n) as number

function itemOf(root: HTMLElement, n: Node): HTMLLIElement | null {
  const li = (n instanceof Element ? n : n.parentElement)?.closest('li')
  return li && root.contains(li) ? (li as HTMLLIElement) : null
}

/** The block a plain line lives in: the box itself, or a line block in it. */
function hostOf(root: HTMLElement, n: Node): HTMLElement {
  let h = n.parentElement
  while (h && h !== root && !BLOCK.has(h.tagName)) h = h.parentElement
  return h ?? root
}

/** n, or its ancestor that is a child of host. */
function topIn(host: Node, n: Node): Node {
  while (n.parentNode !== host) n = n.parentNode!
  return n
}

/** An element holding nothing that shows is replaced by what it holds. */
function dissolveIfBlank(el: HTMLElement) {
  if ([...el.childNodes].every(blank)) el.replaceWith(...el.childNodes)
}

/** A <br> inside an inline wrapper (bold, a span, a link) still ends the
 *  line, so every wrapper on n's line that holds one is split there:
 *  `<b>One<br>Two</b>` becomes `<b>One</b><br><b>Two</b>`, which looks the
 *  same and lets each line move on its own. Text nodes are moved, never
 *  remade, so a selection in them holds. */
function liftBreaks(root: HTMLElement, n: Node) {
  const host = hostOf(root, n)
  for (;;) {
    const br = lineAt(root, n).nodes.flatMap((c) => (c instanceof HTMLElement ? [...c.querySelectorAll('br')] : [])).find((b) => hostOf(root, b) === host)
    if (!br) return
    let wrap = br.parentNode as HTMLElement
    while (wrap !== host) {
      const up = wrap.parentNode as HTMLElement
      const rest = wrap.cloneNode(false) as HTMLElement
      while (br.nextSibling) rest.append(br.nextSibling)
      wrap.after(br, rest)
      dissolveIfBlank(rest)
      dissolveIfBlank(wrap)
      wrap = up
    }
  }
}

/** The plain line around n: its nodes in its host and the <br> that ends it. */
function lineAt(root: HTMLElement, n: Node): { host: HTMLElement; nodes: ChildNode[]; ender: ChildNode | null } {
  const host = hostOf(root, n)
  const kids = host.childNodes
  let s = indexIn(topIn(host, n))
  let e = s + 1
  while (s > 0 && !breaksLine(kids[s - 1])) s--
  while (e < kids.length && !breaksLine(kids[e])) e++
  return { host, nodes: Array.prototype.slice.call(kids, s, e), ender: kids[e]?.nodeName === 'BR' ? kids[e] : null }
}

/** The plain line around n becomes a first-level item where it stood, in a
 *  list right above it or, failing that, right below it (bulleted or
 *  numbered); a list of the same kind right below then carries on in it. The
 *  lines before and after it in the same block stay in copies of that block.
 *  Returns what must not be left empty (the item, or the heading in it). */
function lineToItem(root: HTMLElement, n: Node): HTMLElement {
  const { host, nodes, ender } = lineAt(root, n)
  const li = document.createElement('li')
  const mark = document.createComment('')
  let keep: HTMLElement = li
  if (host === root) {
    host.insertBefore(mark, nodes[0])
    li.append(...nodes)
    ender?.remove()
  } else {
    const kids = [...host.childNodes]
    const s = kids.indexOf(nodes[0])
    const head = kids.slice(0, s)
    const tail = kids.slice(s + nodes.length + (ender ? 1 : 0))
    ender?.remove()
    if (head.length) { const b = host.cloneNode(false) as HTMLElement; b.append(...head); host.before(b); dissolveIfBlank(b) }
    if (tail.length) { const a = host.cloneNode(false) as HTMLElement; a.append(...tail); host.after(a); dissolveIfBlank(a) }
    host.before(mark)
    if (KEEP.has(host.tagName)) { li.append(host); keep = host } else { li.append(...host.childNodes); host.remove() }
  }
  const parent = mark.parentNode!
  let prev = mark.previousSibling
  while (prev && blank(prev)) prev = prev.previousSibling
  let next = mark.nextSibling
  while (next && blank(next)) next = next.nextSibling
  if (isList(parent)) parent.insertBefore(li, mark)
  else if (isList(prev)) {
    prev.append(li)
    if (isList(next) && next.tagName === prev.tagName) { prev.append(...next.childNodes); next.remove() }
  } else if (isList(next)) next.prepend(li)
  else { const ul = document.createElement('ul'); ul.append(li); parent.insertBefore(ul, mark) }
  mark.remove()
  return keep
}

/** A top-level item becomes a plain line where it stood: the items after it
 *  carry on as a list of their own below, a list nested in it follows the
 *  line. An item that holds one line block (a heading Tab made an item)
 *  gives that block back as the line. Returns the line (null when the item
 *  had no line of its own, only a nested list, which simply moves out). */
function toLine(li: HTMLElement): HTMLElement | null {
  const list = li.parentElement!
  const own: Node[] = []
  const nested: Node[] = []
  for (const c of [...li.childNodes]) (isList(c) ? nested : own).push(c)
  const solid = own.filter((c) => !blank(c))
  const rest: Element[] = []
  for (let s = li.nextElementSibling; s; s = s.nextElementSibling) rest.push(s)
  const tail = rest.length ? document.createElement(list.tagName.toLowerCase()) : null
  if (tail) tail.append(...rest)
  let line: HTMLElement | null = null
  if (!solid.length && nested.length) list.after(...own, ...nested, ...(tail ? [tail] : []))
  else if (solid.length === 1 && isBlock(solid[0]) && !/^(UL|OL|LI)$/.test(solid[0].nodeName)) {
    line = solid[0] as HTMLElement
    list.after(...own, ...nested, ...(tail ? [tail] : []))
  } else {
    line = document.createElement('div')
    line.append(...own)
    list.after(line, ...nested, ...(tail ? [tail] : []))
  }
  li.remove()
  if (!list.children.length) list.replaceWith(...list.childNodes)
  return line
}

/** A line or item with nothing left in it needs a <br>, or it has no height
 *  to hold a caret. */
function fillEmpty(el: HTMLElement) {
  const hollow = (c: Node) => c.nodeType === Node.COMMENT_NODE || (c.nodeType === Node.TEXT_NODE && !(c as Text).data) || isList(c)
  if (el.isConnected && [...el.childNodes].every(hollow)) el.prepend(document.createElement('br'))
}

/** Shift+Tab on a first-level bullet with the caret (canvas.ts): the item
 *  becomes a plain line where it stood (toLine). ⌘Z straight after takes the
 *  step back. Anything but a top-level item is left alone. */
export function itemToLine(root: HTMLElement): boolean {
  const sel = document.getSelection()
  if (!sel?.rangeCount) return false
  const range = sel.getRangeAt(0)
  const start = range.startContainer
  const li = itemOf(root, start)
  const list = li?.parentElement
  if (!li || !isList(list ?? null) || itemOf(root, list!)) return false
  const before = root.innerHTML
  const caret = offsetOf(root, start, range.startOffset)
  const spots = spotsOf(root, before, sel)
  const pins = [pinAt(start, range.startOffset)]
  const line = toLine(li)
  restore(root, pins, [caret], false)
  if (line) fillEmpty(line)
  rememberStep(root, before, caret, undefined, spots)
  return true
}

// ── the selection across the move ──
// A boundary in a text node is kept as that node (text nodes are moved,
// never remade); one between nodes is pinned with an empty comment that
// moves with its neighbours and is taken out afterwards.

type Pin = { node: Node; off: number }

/** An edge between nodes (in a list between two items, in the box between
 *  two lines, at the start of bold) is put at the same place in the text
 *  beside it: the start of what follows for a start edge, the end of what
 *  comes before for an end edge (the other side when there is nothing on
 *  that one). It then travels with its line; pinned where it was, it stayed
 *  behind in the old list when the item moved. White space that takes no
 *  room is passed over. An edge stops at a <br> on its own side of it, or
 *  in an empty element, which move with their line. Which lines count is
 *  read before this (countedLines), so settling never changes it. */
function settle(node: Node, off: number, forward: boolean): { node: Node; off: number } {
  for (let guard = 0; guard < 64; guard++) {
    if (node.nodeType === Node.TEXT_NODE || !node.childNodes.length) return { node, off }
    const kids = node.childNodes
    const look = (from: number, step: 1 | -1) => {
      for (let i = from; i >= 0 && i < kids.length; i += step) if (!blank(kids[i])) return { c: kids[i], fwd: step > 0 }
      return null
    }
    const hit = forward ? look(off, 1) ?? look(off - 1, -1) : look(off - 1, -1) ?? look(off, 1)
    if (!hit) return { node, off }
    const { c, fwd } = hit
    // never across a break: before it going forward, after it going back
    if (c.nodeName === 'BR') return { node, off: indexIn(c) + (fwd ? 0 : 1) }
    if (c.nodeType === Node.TEXT_NODE) return { node: c, off: fwd ? 0 : (c as Text).data.length }
    if (c.nodeType !== Node.ELEMENT_NODE) return { node, off }
    node = c
    off = fwd ? 0 : c.childNodes.length
  }
  return { node, off }
}

/** Put the selection's edges into the text beside them (settle), keeping
 *  its direction, before Tab moves anything (canvas.ts). It looks the same. */
export function settleSelection(root: HTMLElement) {
  keepUnsettled(null)
  const sel = document.getSelection()
  if (!sel?.rangeCount) return
  const range = sel.getRangeAt(0)
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return
  if (range.startContainer.nodeType === Node.TEXT_NODE && range.endContainer.nodeType === Node.TEXT_NODE) return
  const backward = !range.collapsed && !(sel.anchorNode === range.startContainer && sel.anchorOffset === range.startOffset)
  const a = settle(range.startContainer, range.startOffset, true)
  const b = range.collapsed ? a : settle(range.endContainer, range.endOffset, false)
  // never turn the edges round (an end settled before its start)
  const probe = document.createRange()
  probe.setStart(a.node, a.off)
  if (probe.comparePoint(b.node, b.off) < 0) return
  keepUnsettled(root, () => {
    if (backward) sel.setBaseAndExtent(b.node, b.off, a.node, a.off)
    else sel.setBaseAndExtent(a.node, a.off, b.node, b.off)
  })
}

function pinAt(node: Node, off: number): Pin {
  if (node.nodeType === Node.TEXT_NODE) return { node, off }
  const c = document.createComment('')
  node.insertBefore(c, node.childNodes[off] ?? null)
  return { node: c, off: -1 }
}

/** Put the selection back at the pins (in the same direction), taking the
 *  pin comments out; a pin the move lost falls back to its text offset. */
function restore(root: HTMLElement, pins: Pin[], offsets: number[], backward: boolean) {
  const at = pins.map((p) => {
    if (p.off >= 0) return root.contains(p.node) ? { node: p.node, off: Math.min(p.off, (p.node as Text).data.length) } : null
    if (!root.contains(p.node)) return null
    return { node: p.node.parentNode!, off: indexIn(p.node), pin: p.node }
  })
  // each comment pin's offset as if the other pins were already gone
  for (const x of at) if (x && 'pin' in x) x.off -= at.filter((y) => y && 'pin' in y && y !== x && y.node === x.node && y.off < x.off).length
  for (const p of pins) if (p.off < 0) (p.node as ChildNode).remove()
  const pts = at.map((x, i) => x ?? pointAt(root, offsets[i], i === 0 && pins.length > 1))
  const sel = document.getSelection()
  const [a, b] = [pts[0], pts[pts.length - 1]]
  if (!sel || !a || !b) { placeAt(root, offsets[0]); return }
  if (backward) sel.setBaseAndExtent(b.node, b.off, a.node, a.off)
  else sel.setBaseAndExtent(a.node, a.off, b.node, b.off)
}

/** The characters of t inside the range, as [from, to). */
function covered(range: Range, t: Text): [number, number] {
  if (!range.intersectsNode(t)) return [0, 0]
  const from = range.startContainer === t ? range.startOffset : range.comparePoint(t, 0) >= 0 ? 0 : t.data.length
  const to = range.endContainer === t ? range.endOffset : range.comparePoint(t, t.data.length) <= 0 ? t.data.length : 0
  return [from, Math.max(from, to)]
}

/** Does a line of these texts count for a selection? With something to read
 *  on it: when the selection covers one of its characters from its first
 *  readable character to its last, white space between them included,
 *  whichever node or wrapper holds it; white space before the first or
 *  after the last never counts. Empty (nothing to read: no text, white space
 *  or a no-break space only, a <br>): when the selection covers what it
 *  holds, so a selection made in it counts and one ending at its start does
 *  not. Null for an empty line holding nothing at all. */
function lineCounts(range: Range, texts: Text[], brs: Element[]): boolean | null {
  const chars: [Text, number][] = []
  for (const t of texts) for (let i = 0; i < t.data.length; i++) if (t.data[i] !== '\u200b') chars.push([t, i])
  const readable = (c: [Text, number]) => !/\s/.test(c[0].data[c[1]])
  const first = chars.findIndex(readable)
  const spans = new Map(texts.map((t) => [t, covered(range, t)]))
  const hit = (c: [Text, number]) => { const [a, b] = spans.get(c[0])!; return c[1] >= a && c[1] < b }
  if (first >= 0) {
    let last = chars.length - 1
    while (!readable(chars[last])) last--
    return chars.slice(first, last + 1).some(hit)
  }
  if (!chars.length && !brs.length) return null
  return chars.some(hit) || brs.some((br) => range.comparePoint(br.parentNode!, indexIn(br)) >= 0 && range.comparePoint(br.parentNode!, indexIn(br) + 1) <= 0)
}

/**
 * The lines a selection makes Tab act on: the plain lines (each by a text
 * node on it) and the items, by lineCounts. An item is one line however many
 * <br> it holds; one holding nothing at all (not even a <br>, or only a
 * nested list) counts when the selection starts at or before it and ends
 * after its start. Empty plain lines are left out: Tab never makes an empty
 * bullet out of a selection. Taken from the range as the author made it, so
 * settling its edges (settleSelection) cannot change the answer.
 */
export function countedLines(root: HTMLElement, range: Range): { plain: Text[]; items: HTMLLIElement[] } {
  const plain: Text[] = []
  const items: HTMLLIElement[] = []
  // plain lines: runs of text between breaks, blocks and lists
  let run: Text[] = []
  const end = () => {
    if (run.length && lineCounts(range, run, [])) {
      const t = run.find((x) => !unread(x.data))
      if (t) plain.push(t)
    }
    run = []
  }
  const walk = (n: Node) => {
    for (const c of n.childNodes) {
      if (c instanceof Text) { if (c.data.length) run.push(c) }
      else if (c.nodeName === 'BR' || isList(c)) end()
      else if (isBlock(c)) { end(); walk(c); end() }
      else if (c instanceof HTMLElement) walk(c)
    }
  }
  walk(root)
  end()
  // items, each with what is its own (not its sub-items')
  const probe = document.createRange()
  for (const li of root.querySelectorAll('li')) {
    const own = (n: Node) => itemOf(root, n) === li
    const texts: Text[] = []
    const w = document.createTreeWalker(li, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) if (n.data.length && own(n)) texts.push(n)
    const brs = [...li.querySelectorAll('br')].filter(own)
    let counts = lineCounts(range, texts, brs)
    if (counts === null) {
      probe.setStart(range.startContainer, range.startOffset)
      counts = probe.comparePoint(li, 0) >= 0
      probe.setStart(range.endContainer, range.endOffset)
      counts = counts && probe.comparePoint(li, 0) < 0
    }
    if (counts) items.push(li as HTMLLIElement)
  }
  return { plain, items }
}

/**
 * Tab / Shift+Tab with text selected, or Tab with the caret on a plain line
 * (canvas.ts): every line the selection covers moves one level (see the
 * section comment above). With a selection, the lines are countedLines,
 * taken from `given` (the selection as the author made it, before
 * settleSelection moved its edges) when there is one; the selection now in
 * place is only where the edges are pinned. With the caret, its line moves
 * even when empty: Tab on an empty line starts a bullet there, as typing "- "
 * does. False when nothing moved, with the caret in a list (listindent.ts
 * does that), and on typed bullet glyphs (shiftList).
 */
export function shiftLines(root: HTMLElement, dir: 1 | -1, given?: Range | null): boolean {
  const sel = document.getSelection()
  if (!sel?.rangeCount) return false
  const range = sel.getRangeAt(0)
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer) || touchesGlyphs(root, range)) return false
  const caretMode = range.collapsed
  const plain: Node[] = []
  const items: HTMLLIElement[] = []
  let caretPoint: { node: Node; off: number } | null = null
  if (caretMode) {
    if (dir < 0) return false
    // a caret between blocks belongs to the line block beside it
    let node: Node = range.startContainer
    let off = range.startOffset
    for (;;) {
      if (node instanceof Text) break
      const kid = node.childNodes[off]
      const prior = node.childNodes[off - 1]
      if (isBlock(kid ?? null) && !isList(kid)) { node = kid; off = 0 } else if (!kid && isBlock(prior ?? null) && !isList(prior)) { node = prior; off = prior.childNodes.length } else break
    }
    if (itemOf(root, node) || isList(node as Node)) return false
    caretPoint = { node, off }
  } else {
    const got = countedLines(root, given && !given.collapsed ? given : range)
    plain.push(...got.plain)
    items.push(...got.items)
    items.sort((x, y) => (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
  }
  if (dir > 0 ? !caretMode && !plain.length && !items.some((li) => li.previousElementSibling?.tagName === 'LI') : !items.length) return false

  const before = root.innerHTML
  const spots = spotsOf(root, before, sel)
  const backward = !caretMode && !(sel.anchorNode === range.startContainer && sel.anchorOffset === range.startOffset)
  const from = offsetOf(root, range.startContainer, range.startOffset)
  const to = offsetOf(root, range.endContainer, range.endOffset)
  // the end first, so pinning the start cannot shift it
  const endPin = caretMode ? null : pinAt(range.endContainer, range.endOffset)
  const startPin = caretMode ? pinAt(caretPoint!.node, caretPoint!.off) : pinAt(range.startContainer, range.startOffset)
  const pins = endPin ? [startPin, endPin] : [startPin]
  if (caretMode) plain.push(startPin.node)
  const fill: HTMLElement[] = []
  let moved = false
  if (dir > 0) {
    // plain lines first, top to bottom, each split out of any wrapper a <br>
    // runs through, so each joins the list the one above it made
    for (const n of plain) liftBreaks(root, n)
    const firsts = new Set<Node>()
    for (const n of plain) {
      if (!n.isConnected || itemOf(root, n)) continue
      const line = lineAt(root, n)
      // a line with nothing to read (white space between blocks) stays as it is
      if (!caretMode && unread(line.nodes.map((c) => c.textContent ?? '').join(''))) continue
      const first = line.nodes[0]
      if (firsts.has(first)) continue
      firsts.add(first)
      fill.push(lineToItem(root, n))
      moved = true
    }
    // then the items that were already there go one deeper; a sub-item of
    // one that moved has moved with it
    const went = new Set<HTMLLIElement>()
    for (const li of items) {
      let up = li.parentElement?.closest('li')
      while (up && !went.has(up as HTMLLIElement)) up = up.parentElement?.closest('li')
      if (up && root.contains(up)) continue
      if (indentItem(li)) { went.add(li); moved = true }
    }
  } else {
    // bottom to top, so a later item never becomes an earlier one's child;
    // a sub-item of a selected item moves out with it
    for (const li of [...items].reverse()) {
      let up = li.parentElement?.closest('li')
      while (up && !items.includes(up as HTMLLIElement)) up = up.parentElement?.closest('li')
      if (up && root.contains(up)) continue
      const list = li.parentElement
      if (!isList(list)) continue
      if (itemOf(root, list)) moved = outdentItem(li) || moved
      else {
        const line = toLine(li)
        if (line) fill.push(line)
        moved = true
      }
    }
  }
  if (!moved) {
    root.innerHTML = before
    const a = spots && nodeAtPath(root, spots.anchor)
    const f = spots && nodeAtPath(root, spots.focus)
    if (a && f) sel.setBaseAndExtent(a, spots!.anchor[spots!.anchor.length - 1], f, spots!.focus[spots!.focus.length - 1])
    else placeAt(root, from)
    return false
  }
  restore(root, pins, caretMode ? [from] : [from, to], backward)
  for (const el of fill) fillEmpty(el)
  rememberStep(root, before, from, caretMode ? undefined : to, spots)
  return true
}
