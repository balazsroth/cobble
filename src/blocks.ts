// Több blokk (sor) együttes kijelölése és mozgatása. Itt csak a dokumentum számít, az egér és a billentyűk a block-select.ts-ben vannak.
//
// Egység: egy blokk vagy egy listaelem. Tároló: ami egységeket tart (a lap, egy oszlop, egy doboz, egy idézet, egy listaelem).

import { Fragment, type Node as PMNode } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'

export const LIST = ['bulletList', 'orderedList', 'taskList'], ITEM = ['listItem', 'taskItem']
export const isList = (n: PMNode) => LIST.includes(n.type.name)
export const isItem = (n: PMNode) => ITEM.includes(n.type.name)
export const kids = (n: PMNode): PMNode[] => { const a: PMNode[] = []; n.forEach(c => { a.push(c) }); return a }
export const clone = (n: PMNode): PMNode => n.type.create(n.attrs, isList(n) ? kids(n).map(clone) : n.content)
const endOf = (doc: PMNode, p: number) => p + doc.nodeAt(p)!.nodeSize

/** Az egység tárolójának helye; a lapé -1. */
export function containerOf(doc: PMNode, p: number): number {
  const $p = doc.resolve(p), d = isList($p.parent) ? $p.depth - 1 : $p.depth
  return d ? $p.before(d) : -1
}
/** A tároló egységei sorban, a listák elemenként. */
export function units(doc: PMNode, c: number): number[] {
  const node = c < 0 ? doc : doc.nodeAt(c)!, out: number[] = []
  node.forEach((n, off, i) => {
    const p = c + 1 + off
    if (isItem(node) && !i) return // a listaelem saját szövege magához az elemhez tartozik
    if (isList(n)) n.forEach((_, o) => { out.push(p + 1 + o) })
    else out.push(p)
  })
  return out
}
function chain(doc: PMNode, p: number): [number, number][] {
  const $s = doc.resolve(p)
  if (isItem($s.parent) && $s.index() === 0) p = $s.before()
  const out: [number, number][] = []
  for (;;) {
    const c = containerOf(doc, p)
    out.push([p, c])
    if (c < 0) return out
    p = doc.nodeAt(c)!.type.name === 'column' ? doc.resolve(c).before() : c
  }
}
/** Két blokk közti egységek a legbelső közös tárolóban. */
export function range(doc: PMNode, a: number, h: number): { a: number; h: number; blocks: number[] } {
  const other = chain(doc, h)
  for (const [u, c] of chain(doc, a)) {
    const v = other.find(x => x[1] === c)
    if (!v) continue
    const all = units(doc, c), i = all.indexOf(u), j = all.indexOf(v[0])
    return { a: u, h: v[0], blocks: all.slice(Math.min(i, j), Math.max(i, j) + 1) }
  }
  return { a, h: a, blocks: [a] }
}

const merge = (a: PMNode[]) => a.reduce<PMNode[]>((o, n) => {
  const p = o[o.length - 1]
  if (p && isList(n) && p.type === n.type) o[o.length - 1] = p.copy(p.content.append(n.content)); else o.push(n)
  return o
}, [])
/** A kijelölt egységek önálló blokkokként; az egymás melletti listaelemek közös listába kerülnek. */
export function pack(doc: PMNode, blocks: number[]): PMNode[] {
  return merge(blocks.map(p => { const n = doc.nodeAt(p)!; return isItem(n) ? doc.resolve(p).parent.type.create(null, n) : n }))
}

/** Kijelölt egységek törlése. Kiürült lista nem marad, kiürült tárolóba üres bekezdés kerül. */
export function cut(tr: Transaction, blocks: number[]) {
  const doc = tr.doc, c = containerOf(doc, blocks[0]), node = c < 0 ? doc : doc.nodeAt(c)!, set = new Set(blocks)
  if (!isItem(node) && units(doc, c).every(p => set.has(p))) return void tr.replaceWith(c + 1, c + 1 + node.content.size, doc.type.schema.nodes.paragraph.create())
  const spans: [number, number][] = []
  node.forEach((n, off) => {
    const p = c + 1 + off
    if (!isList(n)) { if (set.has(p)) spans.push([p, p + n.nodeSize]); return }
    const mine: number[] = []
    n.forEach((_, o) => { if (set.has(p + 1 + o)) mine.push(p + 1 + o) })
    if (mine.length === n.childCount) spans.push([p, p + n.nodeSize])
    else if (mine.length) spans.push([mine[0], endOf(doc, mine[mine.length - 1])])
  })
  for (const [a, b] of spans.reverse()) tr.delete(a, b)
}

/** A kijelölt egységek helyére újak kerülnek; a félig kijelölt lista kettéválik. Az új egységek helyével tér vissza. */
export function rebuild(tr: Transaction, blocks: number[], make: (packed: PMNode[]) => PMNode[]): number[] {
  const doc = tr.doc, c = containerOf(doc, blocks[0]), node = c < 0 ? doc : doc.nodeAt(c)!, all = units(doc, c), at = all.indexOf(blocks[0]), set = new Set(blocks)
  const list = kids(node), out: PMNode[] = []
  let from = -1, to = -1, done = false, p = c + 1
  const put = () => { if (!done) { done = true; out.push(...make(pack(doc, blocks))) } }
  // A szomszédos blokkok is bekerülnek, hogy az összeérő listák egybeforrjanak.
  const hit = list.map(n => { const q = p; p += n.nodeSize; let y = set.has(q); if (isList(n)) n.forEach((_, o) => { if (set.has(q + 1 + o)) y = true }); return y })
  const i0 = Math.max(isItem(node) ? 1 : 0, hit.indexOf(true) - 1), i1 = Math.min(list.length - 1, hit.lastIndexOf(true) + 1)
  p = c + 1
  list.forEach((n, i) => {
    if (i === i0) from = p
    if (i >= i0 && i <= i1) {
      to = p + n.nodeSize
      if (!hit[i]) out.push(n)
      else if (!isList(n)) put()
      else {
        const a: PMNode[] = [], b: PMNode[] = []
        n.forEach((it, o) => { if (!set.has(p + 1 + o)) (done || [...set].some(x => x < p + 1 + o) ? b : a).push(it) })
        if (a.length) out.push(n.copy(Fragment.from(a)))
        put()
        if (b.length) out.push(n.copy(Fragment.from(b)))
      }
    }
    p += n.nodeSize
  })
  tr.replaceWith(from, to, merge(out))
  const now = units(tr.doc, c)
  return now.slice(at, at + blocks.length + now.length - all.length)
}
