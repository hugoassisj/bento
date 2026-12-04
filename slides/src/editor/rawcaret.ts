// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The Bento authors
/**
 * Where a click lands in a box that shows fields or maths (FH-03).
 *
 * Such a box is drawn RESOLVED ("Page 3 of 12", a typeset formula) and edited
 * as SOURCE ("Page {{page}} of {{pages}}", "$E=mc^2$"). The switch happens as
 * the box opens, so the clicked point is aimed at text that has just moved:
 * used as-is it put the caret inside a token, and the next key broke it
 * (`{{pageZ}}`, `$E=mc^2Z$`). So the click is read on the resolved view, as a
 * character offset, and carried over to the source only where that is
 * exact: plain text before, between or after tokens. A click on a field's
 * value or in a formula has no exact source position, and a caret inside a
 * token would break it, so there the caller puts the caret at the end, as it
 * does for a click off the text.
 *
 * "Exact" is checked, not assumed, so no field or maths parser is copied
 * here: a marker put at the candidate source offset must come out of the
 * renderer exactly at the clicked offset, everything else must render as it
 * did, and the marker must sit neither in a formula nor inside a {{…}}.
 */
import { pointAt } from './listindent.ts'

/** Private use, and not the maths renderer's own placeholder (U+E000). */
const MARK = '\uE001'
/** Candidates rendered before giving up (each one is a render of the box). */
const TRIES = 32

/**
 * The source position for a click `at` characters into `shown` (the
 * resolved view's text), in `inner`, which now holds the source. `forward`:
 * the click sat at the start of a text node, so a boundary between two nodes
 * resolves to the later one. `render` is the html → html the canvas draws a
 * text box with. Null when there is no exact position.
 */
export function sourceCaret(inner: HTMLElement, shown: string, at: number, forward: boolean, render: (html: string) => string): { node: Text; off: number } | null {
  const box = document.createElement('div')
  const textOf = (html: string) => { box.innerHTML = html; return box.textContent ?? '' }
  // the view must be what this source renders now, or offsets mean nothing
  if (textOf(render(inner.innerHTML)) !== shown) return null
  const src = inner.textContent ?? ''
  const tokens = [...src.matchAll(/\{\{[^{}]*\}\}/g)].map((m) => [m.index!, m.index! + m[0].length])
  // cheap first: how much of the text either side of the click is the text
  // either side of s (both ends of the text count as agreeing); the best
  // agreeing candidates are rendered, best first
  const agree = (s: number) => {
    let l = 0, r = 0
    while (l < 8 && l < s && l < at && src[s - l - 1] === shown[at - l - 1]) l++
    while (r < 8 && s + r < src.length && at + r < shown.length && src[s + r] === shown[at + r]) r++
    return l + r + (s === 0 && at === 0 ? 1 : 0) + (s === src.length && at === shown.length ? 1 : 0)
  }
  const candidates: [number, number][] = []
  for (let s = 0; s <= src.length; s++) {
    if (tokens.some(([a, b]) => a < s && s < b)) continue
    const score = agree(s)
    if (score) candidates.push([score, s])
  }
  candidates.sort((x, y) => y[0] - x[0] || Math.abs(x[1] - at) - Math.abs(y[1] - at))
  for (const [, s] of candidates.slice(0, TRIES)) {
    const copy = inner.cloneNode(true) as HTMLElement
    const p = pointAt(copy, s, forward)
    if (p) p.node.insertData(p.off, MARK)
    else copy.append(MARK)
    const out = textOf(render(copy.innerHTML))
    const i = out.indexOf(MARK)
    if (i !== at || out.slice(0, i) + out.slice(i + 1) !== shown) continue
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
    let inFormula = true
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!(n as Text).data.includes(MARK)) continue
      inFormula = !!n.parentElement?.closest('math, .bento-math-miss')
      break
    }
    if (inFormula) continue
    return pointAt(inner, s, forward)
  }
  return null
}
