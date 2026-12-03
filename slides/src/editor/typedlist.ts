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
import { indentItem, offsetOf, outdentItem, pointAt, rememberStep, shiftList, touchesGlyphs, placeAt } from './listindent.ts'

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

/**
 * Tab on a plain line (canvas.ts): the caret's line becomes a first-level
 * bullet, exactly what typing "- " at its start makes, because that is what
 * it does: the marker is put at the line's start and converted by
 * typedListAtCaret. The caret stays where it was in the text, and ⌘Z
 * straight after takes the step back (undoIndent). A line the typed marker
 * would not convert (a heading, a table cell) is left alone.
 */
export function lineToList(root: HTMLElement): boolean {
  const sel = document.getSelection()
  if (!sel?.rangeCount) return false
  const range = sel.getRangeAt(0)
  if (!root.contains(range.startContainer)) return false
  const before = root.innerHTML
  const caret = offsetOf(root, range.startContainer, range.startOffset)
  const keep = range.startContainer instanceof Text ? { node: range.startContainer, off: range.startOffset } : null
  // the caret as a child index of its line's host: the box, or a line <div> in it
  let host: Node = range.startContainer
  let at = range.startOffset
  const index = (n: Node) => Array.prototype.indexOf.call(n.parentNode!.childNodes, n) as number
  if (host instanceof Text) { at = index(host); host = host.parentNode! }
  while (host !== root && !(host instanceof HTMLDivElement && host.parentNode === root)) {
    if (host instanceof HTMLElement && BLOCK.has(host.tagName)) return false
    at = index(host)
    host = host.parentNode!
  }
  // an empty line <div> holds only the <br> that gives it height
  if (host !== root && [...host.childNodes].every((c) => c.nodeName === 'BR' || isZw(c))) {
    (host as HTMLElement).replaceChildren()
    at = 0
  }
  let start = at
  const kids = host.childNodes
  while (start > 0 && kids[start - 1] && kids[start - 1].nodeName !== 'BR' && !(kids[start - 1] instanceof HTMLElement && BLOCK.has((kids[start - 1] as HTMLElement).tagName))) start--
  const marker = document.createTextNode('-\u00a0')
  host.insertBefore(marker, kids[start] ?? null)
  if (!typedListAtCaret(marker, 2)) {
    root.innerHTML = before
    placeAt(root, caret)
    return false
  }
  if (keep && keep.node.isConnected && root.contains(keep.node)) {
    const r = document.createRange()
    r.setStart(keep.node, Math.min(keep.off, keep.node.data.length)); r.collapse(true)
    sel.removeAllRanges(); sel.addRange(r)
  }
  rememberStep(root, before, caret)
  return true
}

/**
 * Shift+Tab on a first-level bullet (canvas.ts): the item becomes a plain
 * line where it stood. The items after it carry on as a list of their own
 * below, and a list nested in the item follows the line. ⌘Z straight after
 * takes the step back. Anything but a top-level item is left alone.
 */
export function itemToLine(root: HTMLElement): boolean {
  const sel = document.getSelection()
  if (!sel?.rangeCount) return false
  const range = sel.getRangeAt(0)
  const start = range.startContainer
  const li = (start instanceof Element ? start : start.parentElement)?.closest('li')
  const list = li?.parentElement
  if (!li || !list || !root.contains(li) || !/^(UL|OL)$/.test(list.tagName) || root.contains(list.parentElement?.closest('li') ?? null)) return false
  const before = root.innerHTML
  const caret = offsetOf(root, start, range.startOffset)
  const keep = start instanceof Text ? { node: start, off: range.startOffset } : null
  const line = toLine(li)
  const r = document.createRange()
  if (keep && keep.node.isConnected && line.contains(keep.node)) r.setStart(keep.node, Math.min(keep.off, keep.node.data.length))
  else r.setStart(line, 0)
  r.collapse(true)
  sel.removeAllRanges(); sel.addRange(r)
  rememberStep(root, before, caret)
  return true
}

/** A top-level item becomes a plain line where it stood: the items after it
 *  carry on as a list of their own below, a list nested in it follows. */
function toLine(li: HTMLElement): HTMLDivElement {
  const list = li.parentElement!
  const line = document.createElement('div')
  const nested: Node[] = []
  for (const c of [...li.childNodes]) {
    if (c.nodeName === 'UL' || c.nodeName === 'OL') nested.push(c)
    else line.append(c)
  }
  if (![...line.childNodes].some((c) => !isZw(c))) line.append(document.createElement('br'))
  const rest: Element[] = []
  for (let s = li.nextElementSibling; s; s = s.nextElementSibling) rest.push(s)
  const tail = rest.length ? document.createElement(list.tagName.toLowerCase()) : null
  if (tail) tail.append(...rest)
  list.after(line, ...nested, ...(tail ? [tail] : []))
  li.remove()
  if (!list.children.length) list.remove()
  return line
}

const breaksLine = (n: Node) => n.nodeName === 'BR' || (n instanceof HTMLElement && BLOCK.has(n.tagName))

/** The plain line a text node sits on, as the box (or the line <div> in it)
 *  and the node its line starts with; null inside any other block. */
function lineOf(root: HTMLElement, t: Node): { host: Node; first: Node } | null {
  let n = t
  while (n.parentNode !== root && !(n.parentNode instanceof HTMLDivElement && n.parentNode.parentNode === root)) {
    n = n.parentNode!
    if (!n || n === root || (n instanceof HTMLElement && BLOCK.has(n.tagName))) return null
  }
  let first = n
  while (first.previousSibling && !breaksLine(first.previousSibling)) first = first.previousSibling
  return { host: n.parentNode!, first }
}

/** A selection boundary as a point in a text node, so it survives the lines
 *  being moved into (or out of) a list: text nodes move, they are not
 *  remade. A boundary between nodes goes to the next text (a start) or the
 *  previous one (an end). */
function textEdge(node: Node, off: number, texts: Text[], start: boolean): { node: Text; off: number } | null {
  if (node instanceof Text && node.data.length) return { node, off }
  const p = document.createRange()
  p.setStart(node, off)
  if (start) { for (const t of texts) if (p.comparePoint(t, 0) >= 0) return { node: t, off: 0 } }
  else for (let i = texts.length - 1; i >= 0; i--) if (p.comparePoint(texts[i], texts[i].data.length) <= 0) return { node: texts[i], off: texts[i].data.length }
  return null
}

/**
 * Tab / Shift+Tab with text selected (canvas.ts): EVERY line the selection
 * covers moves one level, and the same text stays selected, so what is typed
 * next replaces it, as it would have without the Tab. A plain line is the
 * level above a first-level bullet: Tab makes it one (what lineToList does
 * for the caret's line, joined to a list right before or after it),
 * Shift+Tab makes a first-level bullet a plain line again (itemToLine). A
 * bullet already in a list nests or un-nests (listindent.ts). Only lines with
 * a selected character count: a blank line, or one the selection merely
 * starts at the end of, stays as it is. ⌘Z straight after takes it back,
 * selection and all. False when nothing moved, and on typed bullet glyphs
 * (a table cell's), which stay with shiftList.
 */
export function shiftLines(root: HTMLElement, dir: 1 | -1): boolean {
  const sel = document.getSelection()
  if (!sel?.rangeCount || sel.isCollapsed) return false
  const range = sel.getRangeAt(0)
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer) || touchesGlyphs(root, range)) return false
  const texts: Text[] = []
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) if (n.data.length) texts.push(n)
  const a = textEdge(range.startContainer, range.startOffset, texts, true)
  const b = textEdge(range.endContainer, range.endOffset, texts, false)
  if (!a || !b) return false
  const backward = !(sel.anchorNode === range.startContainer && sel.anchorOffset === range.startOffset)
  const items: HTMLLIElement[] = []
  const lines: { host: Node; first: Node }[] = []
  for (let i = texts.indexOf(a.node), end = texts.indexOf(b.node); i >= 0 && i <= end; i++) {
    const t = texts[i]
    const picked = t.data.slice(t === a.node ? a.off : 0, t === b.node ? b.off : t.data.length)
    if (!picked.replace(/​/g, '')) continue
    const li = t.parentElement?.closest('li')
    if (li && root.contains(li)) { if (!items.includes(li)) items.push(li); continue }
    const line = lineOf(root, t)
    if (line && !lines.some((l) => l.first === line.first)) lines.push(line)
  }
  const before = root.innerHTML
  const from = offsetOf(root, a.node, a.off)
  const to = offsetOf(root, b.node, b.off)
  let moved = false
  if (dir > 0) {
    // lines first, top to bottom, so each joins the list the one above made
    const made: HTMLElement[] = []
    for (const line of lines) {
      const marker = document.createTextNode('- ')
      line.host.insertBefore(marker, line.first)
      if (!typedListAtCaret(marker, 2)) { marker.remove(); continue }
      if (line.first.parentElement) made.push(line.first.parentElement)
      moved = true
    }
    // a list straight after the new items carries on from them
    for (const li of made) {
      const list = li.parentElement
      let next = list?.nextSibling ?? null
      while (next && isZw(next)) next = next.nextSibling
      if (list?.tagName === 'UL' && next instanceof HTMLUListElement) { list.append(...next.children); next.remove() }
    }
    // then the bullets that were already there go one deeper
    for (const li of items) moved = indentItem(li) || moved
  } else {
    // bottom to top, so a later item never becomes an earlier one's child
    for (const li of [...items].reverse()) {
      const list = li.parentElement
      if (!list || !/^(UL|OL)$/.test(list.tagName)) continue
      if (root.contains(list.parentElement?.closest('li') ?? null)) moved = outdentItem(li) || moved
      else { toLine(li); moved = true }
    }
  }
  if (!moved) return false
  const p = a.node.isConnected && root.contains(a.node) ? a : pointAt(root, from, true)
  const q = b.node.isConnected && root.contains(b.node) ? b : pointAt(root, to)
  if (p && q) {
    if (backward) sel.setBaseAndExtent(q.node, q.off, p.node, p.off)
    else sel.setBaseAndExtent(p.node, p.off, q.node, q.off)
  } else placeAt(root, from)
  rememberStep(root, before, from, to)
  return true
}
