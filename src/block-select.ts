// Notion-szerű kijelölés: több sor egyszerre, kékkel. Egérrel a szövegből vagy a margóról húzva, billentyűzettel Esc és Shift+nyilak.

import type { Editor } from '@tiptap/core'
import { Fragment, Slice, type Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { blocksToText, type Node as DocNode } from './format.ts'
import { clone, containerOf, cut, isItem, isList, pack, range, rebuild, units } from './blocks.ts'
import { h } from './ui.ts'

export interface BlockSel { a: number; h: number; blocks: number[] }
const key = new PluginKey<BlockSel | null>('blockSel')
export const blockSel = (ed: Editor): BlockSel | null => key.getState(ed.state) ?? null
export const mark = (tr: Transaction, blocks: number[]) => (blocks.length ? tr.setSelection(TextSelection.near(tr.doc.resolve(blocks[0] + 1))) : tr).setMeta(key, blocks.length ? { a: blocks[0], h: blocks[blocks.length - 1], blocks } : null)
const same = (x: BlockSel | null, y: BlockSel | null) => x === y || (!!x && !!y && x.a === y.a && x.h === y.h && x.blocks.length === y.blocks.length)

function set(ed: Editor, s: BlockSel | null, scroll = false) {
  if (!same(blockSel(ed), s)) ed.view.dispatch(ed.state.tr.setMeta(key, s).setMeta('addToHistory', false))
  if (s && scroll) (ed.view.nodeDOM(s.h) as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' })
}
export const clearBlocks = (ed: Editor) => set(ed, null)

/** A kurzort tartalmazó egység. */
function here(ed: Editor): number {
  const $f = ed.state.selection.$from, p = $f.depth ? $f.before() : $f.pos
  return range(ed.state.doc, p, p).a
}
function caret(ed: Editor, p: number, end: boolean) {
  const n = ed.state.doc.nodeAt(p)!, $p = ed.state.doc.resolve(end ? p + n.nodeSize - 1 : p + 1)
  ed.view.dispatch(ed.state.tr.setMeta(key, null).setSelection(TextSelection.near($p, end ? -1 : 1)))
}

export function removeBlocks(ed: Editor, blocks: number[]) {
  const tr = ed.state.tr
  cut(tr, blocks)
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(Math.max(0, blocks[0] - 1), tr.doc.content.size)), -1))
  ed.view.dispatch(tr)
  ed.view.focus()
}
export function duplicateBlocks(ed: Editor, blocks: number[]) {
  const tr = ed.state.tr, now = rebuild(tr, blocks, p => [...p, ...p.map(clone)])
  ed.view.dispatch(mark(tr, now.slice(now.length / 2)))
}
export function replaceBlocks(ed: Editor, blocks: number[], make: (p: PMNode[]) => PMNode[]) {
  const tr = ed.state.tr, now = rebuild(tr, blocks, make)
  tr.doc.check()
  ed.view.dispatch(mark(tr, now))
  ed.view.focus()
}
function shift(ed: Editor, s: BlockSel, dir: -1 | 1) {
  const doc = ed.state.doc, all = units(doc, containerOf(doc, s.blocks[0])), i = all.indexOf(s.blocks[0]), n = s.blocks.length, other = all[dir < 0 ? i - 1 : i + n]
  if (other === undefined) return
  const tr = ed.state.tr, me = pack(doc, s.blocks), it = pack(doc, [other])
  const now = rebuild(tr, dir < 0 ? [other, ...s.blocks] : [...s.blocks, other], () => (dir < 0 ? [...me, ...it] : [...it, ...me]))
  ed.view.dispatch(mark(tr, dir < 0 ? now.slice(0, n) : now.slice(1)))
  set(ed, blockSel(ed), true)
}
function toClipboard(ed: Editor, s: BlockSel, data: DataTransfer) {
  const nodes = pack(ed.state.doc, s.blocks), { dom } = ed.view.serializeForClipboard(new Slice(Fragment.from(nodes), 0, 0))
  data.clearData()
  data.setData('text/html', dom.innerHTML)
  data.setData('text/plain', blocksToText(nodes.map(n => n.toJSON() as DocNode)))
}

export function blockSelectPlugin(ed: () => Editor) {
  return new Plugin<BlockSel | null>({
    key,
    state: { init: () => null, apply: (tr, old) => { const m = tr.getMeta(key); return m !== undefined ? m : tr.docChanged ? null : old } },
    props: {
      attributes: (state): Record<string, string> => (key.getState(state) ? { class: 'has-blocks' } : {}),
      decorations: state => { const s = key.getState(state); return s ? DecorationSet.create(state.doc, s.blocks.map(p => Decoration.node(p, p + state.doc.nodeAt(p)!.nodeSize, { class: 'bsel' }))) : null },
      handleTextInput: () => !!blockSel(ed()),
      handleDOMEvents: {
        copy(_v, e) { const s = blockSel(ed()); if (!s || !e.clipboardData) return false; e.preventDefault(); toClipboard(ed(), s, e.clipboardData); return true },
        cut(_v, e) { const s = blockSel(ed()); if (!s || !e.clipboardData) return false; e.preventDefault(); toClipboard(ed(), s, e.clipboardData); removeBlocks(ed(), s.blocks); return true },
        // A beillesztés a kijelölt sorok helyére kerül.
        paste(v) {
          const s = blockSel(ed())
          if (!s) return false
          const tr = v.state.tr, now = rebuild(tr, s.blocks, () => [v.state.schema.nodes.paragraph.create()])
          v.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(now[0] + 1))))
          return false
        },
      },
      handleKeyDown(v, e) {
        if (document.querySelector('.pop--slash')) return false
        const E = ed(), s = blockSel(E), mod = e.ctrlKey || e.metaKey, dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, doc = v.state.doc
        if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a') {
          // Első nyomásra a sor szövege, másodikra az egész lap.
          const { $from, $to, from, to } = v.state.selection
          if (!s && $from.parent.isTextblock && $from.sameParent($to) && $from.parent.content.size && (from > $from.start() || to < $from.end())) { v.dispatch(v.state.tr.setSelection(TextSelection.create(doc, $from.start(), $from.end()))); return true }
          const all = units(doc, -1)
          set(E, { a: all[0], h: all[all.length - 1], blocks: all })
          return true
        }
        if (!s) {
          if (e.key === 'Escape') { const p = here(E); set(E, { a: p, h: p, blocks: [p] }); return true }
          if (dir && e.shiftKey && !mod && !e.altKey && v.state.selection instanceof TextSelection && v.endOfTextblock(dir < 0 ? 'up' : 'down')) {
            const p = here(E), all = units(doc, containerOf(doc, p)), q = all[all.indexOf(p) + dir]
            set(E, range(doc, p, q ?? p), true)
            return true
          }
          return false
        }
        if (dir && e.altKey && e.shiftKey) { shift(E, s, dir); return true }
        if (dir && !mod && !e.altKey) {
          const all = units(doc, containerOf(doc, s.h)), q = all[all.indexOf(s.h) + dir] ?? s.h
          set(E, range(doc, e.shiftKey ? s.a : q, q), true)
          return true
        }
        if (e.key === 'Backspace' || e.key === 'Delete') { removeBlocks(E, s.blocks); return true }
        if (e.key === 'Escape') { caret(E, s.h, true); return true }
        if (e.key === 'Enter') { caret(E, s.blocks[s.blocks.length - 1], true); return true }
        if (mod && e.key.toLowerCase() === 'd') { duplicateBlocks(E, s.blocks); return true }
        if (mod) return false
        return e.key.length === 1 || e.key === 'Tab'
      },
    },
  })
}

/** Egérrel: a szövegből másik sorba húzva sorokat jelöl, a margóról húzva kijelölő téglalapot rajzol. */
export function dragSelect(ed: Editor, host: HTMLElement, blockAt: (x: number, y: number) => number | null) {
  const main = host.closest('main')!, box = h('div', { class: 'lasso', hidden: true })
  main.append(box)
  let mode: '' | 'text' | 'box' = '', x0 = 0, y0 = 0, x = 0, y = 0, from: number | null = null, textFrom = -1, moved = false, raf = 0, ended = 0

  const update = () => {
    const doc = ed.state.doc
    if (mode === 'box') {
      const b = main.getBoundingClientRect(), t = Math.min(y0, y - b.top + main.scrollTop), btm = Math.max(y0, y - b.top + main.scrollTop), l = Math.max(0, Math.min(x0, x - b.left)), r = Math.min(main.clientWidth, Math.max(x0, x - b.left))
      box.hidden = false
      box.style.cssText = `left:${l}px;top:${t}px;width:${r - l}px;height:${btm - t}px`
      const hit = units(doc, -1).filter(p => { const d = ed.view.nodeDOM(p); if (!(d instanceof HTMLElement)) return false; const q = d.getBoundingClientRect(), top = q.top - b.top + main.scrollTop; return top < btm && top + q.height > t })
      const up = y - b.top + main.scrollTop < y0
      set(ed, hit.length ? { a: hit[up ? hit.length - 1 : 0], h: hit[up ? 0 : hit.length - 1], blocks: hit } : null)
      return
    }
    const to = blockAt(x, y)
    if (from === null || to === null) return
    const self = range(doc, from, from).a, s = range(doc, from, to)
    if (range(doc, to, to).a === self) {
      if (!moved) return // egy soron belül a szokásos szövegkijelölés dolgozik
      const at = ed.view.posAtCoords({ left: x, top: y })
      ed.view.dispatch(ed.state.tr.setMeta(key, null).setSelection(at && textFrom >= 0 ? TextSelection.between(doc.resolve(textFrom), doc.resolve(at.pos)) : ed.state.selection))
      return
    }
    if (!moved) { moved = true; document.body.classList.add('blocking'); getSelection()?.removeAllRanges() }
    set(ed, s)
  }
  const auto = () => {
    raf = requestAnimationFrame(auto)
    if (!moved) return
    const b = main.getBoundingClientRect(), v = y < b.top + 40 ? y - b.top - 40 : y > b.bottom - 40 ? y - b.bottom + 40 : 0, old = main.scrollTop
    if (v) { main.scrollTop += Math.max(-18, Math.min(18, v / 3)); if (main.scrollTop !== old) update() }
  }
  const move = (e: PointerEvent) => {
    if (!e.buttons) return up()
    x = e.clientX; y = e.clientY
    if (mode === 'box' && !moved) { const b = main.getBoundingClientRect(); if (Math.hypot(x - b.left - x0, y - b.top + main.scrollTop - y0) < 5) return; moved = true; document.body.classList.add('blocking') }
    update()
  }
  function up() {
    cancelAnimationFrame(raf)
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
    box.hidden = true
    const did = moved
    mode = ''; moved = false
    if (!did) return
    ended = performance.now()
    // A böngésző saját egérkezelése után kerül vissza a fókusz, különben felülírná a kijelölést.
    setTimeout(() => {
      document.body.classList.remove('blocking')
      const s = blockSel(ed)
      if (s) ed.view.dispatch(ed.state.tr.setSelection(TextSelection.near(ed.state.doc.resolve(s.blocks[0] + 1))))
      ed.view.focus()
    })
  }
  const down = (e: PointerEvent) => {
    const t = e.target as Element
    if (t.closest('.handle,.pop,.toast,.top,.sb')) return
    const s = blockSel(ed), doc = ed.view.dom, inside = doc.contains(t) && t !== doc
    if (s && e.shiftKey && inside && !e.button) {
      const p = blockAt(e.clientX, e.clientY)
      if (p !== null) { e.preventDefault(); set(ed, range(ed.state.doc, s.a, p)); ed.view.focus(); return }
    }
    if (s) set(ed, null)
    if (e.button || e.pointerType === 'touch' || !main.contains(t)) return
    const b = main.getBoundingClientRect()
    if (e.clientX > b.left + main.clientWidth) return // a lap görgetősávja
    x = e.clientX; y = e.clientY; x0 = x - b.left; y0 = y - b.top + main.scrollTop
    if (inside) {
      if (t.closest('.tbl,.img,.code-h,button,input,textarea,label')) return
      mode = 'text'
      from = blockAt(x, y)
      textFrom = ed.view.posAtCoords({ left: x, top: y })?.pos ?? -1
    } else {
      if (t.closest('button,input,textarea')) return
      mode = 'box'
      e.preventDefault()
      ;(document.activeElement as HTMLElement | null)?.blur()
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
    raf = requestAnimationFrame(auto)
  }
  document.addEventListener('pointerdown', down, true)
  return { justEnded: () => performance.now() - ended < 80, destroy() { up(); document.removeEventListener('pointerdown', down, true); box.remove() } }
}
/** Mind listaelem vagy lista, ezért másik listába is illik. */
export const listLike = (doc: PMNode, blocks: number[]) => blocks.every(p => { const n = doc.nodeAt(p)!; return isItem(n) || isList(n) })
