// A szerkesztő: blokktípusok, / menü, fogantyú, formázósáv.

import { Editor, Extension, Node, getSchema, mergeAttributes, wrappingInputRule } from '@tiptap/core'
import { Fragment, type Node as PMNode, type Schema } from '@tiptap/pm/model'
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { canJoin } from '@tiptap/pm/transform'
import type { EditorView } from '@tiptap/pm/view'
import StarterKit from '@tiptap/starter-kit'
import { OrderedList, TaskItem, TaskList } from '@tiptap/extension-list'
import Highlight from '@tiptap/extension-highlight'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { Placeholder } from '@tiptap/extensions'
import { createLowlight } from 'lowlight'
import bash from 'highlight.js/lib/languages/bash'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import css from 'highlight.js/lib/languages/css'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import markdown from 'highlight.js/lib/languages/markdown'
import python from 'highlight.js/lib/languages/python'
import rust from 'highlight.js/lib/languages/rust'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import { COLORS, safeHref, safeSrc, type Node as DocNode } from './format.ts'
import { clone, cut, isItem, isList, ITEM, kids, LIST, pack } from './blocks.ts'
import { blockSel, blockSelectPlugin, clearBlocks, dragSelect, duplicateBlocks, listLike, mark as markBlocks, removeBlocks, replaceBlocks } from './block-select.ts'
import { TableView } from './table-view.ts'
import type { Table } from './table-model.ts'
import { closePopover, h, icon, iconBtn, menuList, openMenu, place, scrollPop, toast, type MenuEntry } from './ui.ts'

const lowlight = createLowlight({ bash, cpp, csharp, css, java, javascript, json, markdown, python, rust, sql, typescript, xml })
const LANGS: [string, string][] = [['', 'Sima szöveg'], ['bash', 'Bash'], ['cpp', 'C++'], ['csharp', 'C#'], ['css', 'CSS'], ['xml', 'HTML'], ['java', 'Java'], ['javascript', 'JavaScript'], ['json', 'JSON'], ['markdown', 'Markdown'], ['python', 'Python'], ['rust', 'Rust'], ['sql', 'SQL'], ['typescript', 'TypeScript']]

/** A képek helyét a tár adja meg; a szerkesztő csak ezt a két függvényt ismeri. */
export interface Images { url(src: string): Promise<string | null>; save(file: File): Promise<string> }

// ---------------------------------------------------------------- blokktípusok

const Box = Node.create({
  name: 'box', group: 'block', content: '(paragraph|heading|bulletList|orderedList|taskList|codeBlock|blockquote|image|smartTable|horizontalRule|box)+', defining: true,
  addAttributes: () => ({ color: { default: 'szürke', parseHTML: el => el.getAttribute('data-c') ?? 'szürke', renderHTML: a => ({ 'data-c': a.color }) } }),
  parseHTML: () => [{ tag: 'div[data-box]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-box': '', class: 'box' }), 0],
})
const Column = Node.create({
  name: 'column', content: '(paragraph|heading|bulletList|orderedList|taskList|codeBlock|blockquote|image|smartTable|horizontalRule|box)+', isolating: true,
  parseHTML: () => [{ tag: 'div[data-col]' }],
  renderHTML: () => ['div', { 'data-col': '', class: 'col' }, 0],
})
const Columns = Node.create({
  name: 'columns', content: 'column{2,}', isolating: true,
  parseHTML: () => [{ tag: 'div[data-cols]' }],
  renderHTML: () => ['div', { 'data-cols': '', class: 'cols' }, 0],
})

function tableFromHtml(el: HTMLElement): Table | false {
  const trs = [...el.querySelectorAll('tr')]
  if (!trs.length) return false
  const grid = trs.map(tr => [...tr.children].map(td => (td.textContent ?? '').trim()))
  const n = Math.max(...grid.map(r => r.length))
  if (!n) return false
  return { cols: Array.from({ length: n }, (_, k) => ({ name: grid[0][k] ?? '', type: 'text' as const })), rows: grid.slice(1).map(r => Array.from({ length: n }, (_, k) => r[k] ?? '')) }
}
const SmartTable = Node.create({
  name: 'smartTable', group: 'block', atom: true, isolating: true,
  addAttributes: () => ({ cols: { default: [], rendered: false }, rows: { default: [], rendered: false } }),
  parseHTML: () => [
    { tag: 'div[data-table]', getAttrs: el => { try { const t = JSON.parse(el.getAttribute('data-table')!); return Array.isArray(t.cols) && t.cols.length && Array.isArray(t.rows) ? { cols: t.cols, rows: t.rows } : false } catch { return false } } },
    { tag: 'table', getAttrs: el => tableFromHtml(el) as any },
  ],
  renderHTML: ({ node }) => {
    const { cols, rows } = node.attrs as Table
    return ['div', { 'data-table': JSON.stringify({ cols, rows }) }, ['table', {}, ['tbody', {}, ['tr', {}, ...cols.map(c => ['th', {}, c.name])], ...rows.map(r => ['tr', {}, ...r.map(v => ['td', {}, v])])]]] as any
  },
  addNodeView: () => ({ node, view, getPos }) => new TableView(node, view, getPos as () => number | undefined),
})

const Picture = (images: Images) => Node.create({
  name: 'image', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ src: { default: '' }, alt: { default: '' }, width: { default: null, parseHTML: el => { const w = parseInt(el.getAttribute('width') ?? '', 10); return w > 0 ? w : null } } }),
  parseHTML: () => [{ tag: 'img[src]', getAttrs: el => (safeSrc(el.getAttribute('src') ?? '') ? null : false) }],
  renderHTML: ({ HTMLAttributes }) => ['img', HTMLAttributes],
  addNodeView: () => ({ node: first, view, getPos }) => {
    let node = first
    const img = h('img', { alt: '', draggable: 'false' }), grip = h('span', { class: 'img-r', 'aria-hidden': 'true' })
    const alt = h('input', { class: 'img-alt', placeholder: 'Képaláírás', 'aria-label': 'Képaláírás' }), miss = h('div', { class: 'img-miss' })
    const frame = h('div', { class: 'img-f' }, img, miss, grip), dom = h('figure', { class: 'img', contenteditable: 'false' }, frame, alt)
    const set = (a: object) => { const p = getPos(); if (p !== undefined) view.dispatch(view.state.tr.setNodeMarkup(p, undefined, { ...node.attrs, ...a })) }
    const fail = () => { img.hidden = true; miss.hidden = false; miss.textContent = `A kép nem tölthető be: ${String(node.attrs.src).slice(0, 80)}` }
    const paint = () => {
      frame.style.width = node.attrs.width ? node.attrs.width + 'px' : ''
      if (alt.value !== node.attrs.alt) alt.value = node.attrs.alt ?? ''
      img.alt = node.attrs.alt ?? ''
    }
    const load = async () => { img.hidden = false; miss.hidden = true; const u = await images.url(node.attrs.src).catch(() => null); if (u) img.src = u; else fail() }
    img.addEventListener('error', fail)
    alt.addEventListener('input', () => set({ alt: alt.value }))
    alt.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const p = getPos(); if (p !== undefined) { view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(p + node.nodeSize)))); view.focus() } } })
    grip.addEventListener('pointerdown', e => {
      e.preventDefault()
      const x0 = e.clientX, w0 = frame.offsetWidth, max = dom.offsetWidth
      let w = w0
      grip.setPointerCapture(e.pointerId)
      const mv = (m: PointerEvent) => { w = Math.round(Math.max(80, Math.min(max, w0 + m.clientX - x0))); frame.style.width = w + 'px' }
      grip.addEventListener('pointermove', mv)
      grip.addEventListener('lostpointercapture', () => { grip.removeEventListener('pointermove', mv); if (w !== w0) set({ width: w }) }, { once: true })
    })
    paint(); void load()
    return {
      dom,
      update(n: PMNode) { if (n.type !== node.type) return false; const src = n.attrs.src !== node.attrs.src; node = n; paint(); if (src) void load(); return true },
      stopEvent: (e: Event) => e.target === alt || e.target === grip,
      ignoreMutation: () => true,
      selectNode: () => dom.classList.add('sel'), deselectNode: () => dom.classList.remove('sel'),
    }
  },
})

const Code = CodeBlockLowlight.extend({
  addNodeView() {
    return ({ node: first, view, getPos }: any) => {
      let node = first as PMNode
      const code = h('code'), lang = h('button', { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-haspopup': 'menu' })
      const label = () => { const l = node.attrs.language ?? ''; lang.textContent = LANGS.find(x => x[0] === l)?.[1] ?? l; lang.insertAdjacentHTML('beforeend', icon('chev')) }
      lang.addEventListener('click', () => openMenu(lang, LANGS.map(([v, l]) => ({ label: l, checked: (node.attrs.language ?? '') === v, run: () => { const p = getPos(); if (p !== undefined) view.dispatch(view.state.tr.setNodeMarkup(p, undefined, { ...node.attrs, language: v || null })) } }))))
      const bar = h('div', { class: 'code-h', contenteditable: 'false' }, lang, iconBtn('copy', 'Kód másolása', () => copyText(node.textContent), 'btn--sm'))
      label()
      return { dom: h('div', { class: 'code' }, bar, h('pre', { spellcheck: 'false' }, code)), contentDOM: code, update(n: PMNode) { if (n.type !== node.type) return false; node = n; label(); return true }, stopEvent: (e: Event) => bar.contains(e.target as globalThis.Node), ignoreMutation: (m: any) => !code.contains(m.target) }
    }
  },
}).configure({ lowlight, defaultLanguage: null })

export async function copyText(s: string) {
  try { await navigator.clipboard.writeText(s); toast('Kimásolva.') } catch { toast('A böngésző nem engedte a másolást.') }
}

// Csak az "1. " kezd számozott listát, így a "2026. december" szöveg marad.
const Ordered = OrderedList.extend({ addInputRules() { return [wrappingInputRule({ find: /^1\.\s$/, type: this.type })] } })

// Oszlopok csak a dokumentum legfelső szintjén állhatnak.
const Doc = Node.create({ name: 'doc', topNode: true, content: '(block|columns)+' })

function extensions(images: Images) {
  return [
    StarterKit.configure({
      document: false, codeBlock: false, orderedList: false, heading: { levels: [1, 2, 3] }, dropcursor: { width: 3, color: 'var(--accent)', class: 'dropc' }, trailingNode: { node: 'paragraph', notAfter: ['paragraph'] },
      link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: 'https', isAllowedUri: u => !!safeHref(u ?? ''), HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } },
    }),
    Doc,
    Ordered, TaskList, TaskItem.configure({ nested: true }), Highlight, Code, Box, Columns, Column, SmartTable, Picture(images),
    Placeholder.configure({ includeChildren: true, placeholder: ({ node }) => (node.type.name === 'heading' ? 'Címsor' : node.type.name === 'paragraph' ? 'Írj, vagy nyomj / jelet' : '') }),
  ]
}

const noImages: Images = { url: async () => null, save: async () => '' }
let schema: Schema | null = null
/** Hibát dob, ha a beolvasott tartalom nem rakható ki a szerkesztőben. */
export const checkDoc = (doc: DocNode): void => { schema ??= getSchema(extensions(noImages)); schema.nodeFromJSON(doc).check() }

// ---------------------------------------------------------------- blokkműveletek

type Kind = 'paragraph' | 'h1' | 'h2' | 'h3' | 'bulletList' | 'orderedList' | 'taskList' | 'box' | 'blockquote' | 'codeBlock'
export const KINDS: { kind: Kind; label: string; icon: string; keys: string }[] = [
  { kind: 'paragraph', label: 'Szöveg', icon: 'text', keys: 'bekezdés paragraph text' },
  { kind: 'h1', label: 'Nagy címsor', icon: 'h1', keys: 'cím heading h1' },
  { kind: 'h2', label: 'Közepes címsor', icon: 'h2', keys: 'cím heading h2' },
  { kind: 'h3', label: 'Kis címsor', icon: 'h3', keys: 'cím heading h3' },
  { kind: 'taskList', label: 'Pipálható lista', icon: 'check', keys: 'pipa teendő todo checklist feladat' },
  { kind: 'bulletList', label: 'Felsorolás', icon: 'list', keys: 'lista pontok bullet' },
  { kind: 'orderedList', label: 'Számozott lista', icon: 'ol', keys: 'lista számok number' },
  { kind: 'box', label: 'Szövegdoboz', icon: 'box', keys: 'doboz callout keret' },
  { kind: 'blockquote', label: 'Idézet', icon: 'quote', keys: 'quote' },
  { kind: 'codeBlock', label: 'Kód', icon: 'code', keys: 'code program' },
]

function build(s: Schema, blocks: PMNode[], kind: Kind): PMNode[] {
  const n = s.nodes, inline = (b: PMNode) => (b.type.name === 'codeBlock' ? (b.textContent ? Fragment.from(s.text(b.textContent.replace(/\n/g, ' '))) : Fragment.empty) : b.content)
  if (kind === 'box') return [n.box.create({}, blocks)]
  if (kind === 'blockquote') return [n.blockquote.create(null, blocks.filter(b => b.type.name !== 'columns'))]
  if (kind === 'codeBlock') { const t = blocks.map(b => b.textBetween(0, b.content.size, '\n', x => (x.type.name === 'hardBreak' ? '\n' : ''))).join('\n'); return [n.codeBlock.create(null, t ? s.text(t) : undefined)] }
  if (LIST.includes(kind)) {
    const it = kind === 'taskList' ? n.taskItem : n.listItem, items: PMNode[][] = []
    for (const b of blocks) { if (b.isTextblock) items.push([n.paragraph.create(null, inline(b))]); else if (items.length) items[items.length - 1].push(b); else items.push([n.paragraph.create(), b]) }
    return [n[kind].create(null, items.map(c => it.create(null, c)))]
  }
  return blocks.map(b => (!b.isTextblock ? b : kind === 'paragraph' ? n.paragraph.create(null, inline(b)) : n.heading.create({ level: +kind[1] }, inline(b))))
}

function convert(ed: Editor, pos: number, kind: Kind) {
  const { state, view } = ed, s = state.schema, node = state.doc.nodeAt(pos)
  if (!node) return
  let from = pos, to = pos + node.nodeSize, out: PMNode[]
  if (ITEM.includes(node.type.name)) {
    const $p = state.doc.resolve(pos), list = $p.parent, i = $p.index()
    from = $p.before(); to = $p.after()
    const mid = build(s, kids(node), kind), all = kids(list)
    out = [...(i ? [list.copy(Fragment.from(all.slice(0, i)))] : []), ...mid, ...(i < all.length - 1 ? [list.type.create(list.type.name === 'orderedList' ? { start: 1 } : null, all.slice(i + 1))] : [])]
  } else {
    const src = ['box', 'blockquote'].includes(node.type.name) ? kids(node) : LIST.includes(node.type.name) ? kids(node).flatMap(kids) : [node]
    out = build(s, src, kind)
  }
  const tr = state.tr
  try { tr.replaceWith(from, to, out); tr.doc.check() } catch { return toast('Ezt a blokkot itt nem lehet így átalakítani.') }
  let end = from + out.reduce((a, b) => a + b.nodeSize, 0)
  for (const p of [end, from]) { const $p = tr.doc.resolve(p); if ($p.nodeBefore && $p.nodeBefore.type === $p.nodeAfter?.type && LIST.includes($p.nodeBefore.type.name) && canJoin(tr.doc, p)) tr.join(p) }
  // A kurzor az átalakított szöveg végére kerül.
  const text = node.textContent
  let at = from + 1
  tr.doc.nodesBetween(from, Math.min(end, tr.doc.content.size), (n, p) => { if (n.isTextblock && n.textContent && text.includes(n.textContent) && text.endsWith(n.textContent)) at = p + n.nodeSize - 1 })
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(at, tr.doc.content.size))))
  view.dispatch(tr.scrollIntoView())
  view.focus()
}

function move(ed: Editor, pos: number, dir: -1 | 1): boolean {
  const { state, view } = ed, $p = state.doc.resolve(pos), node = state.doc.nodeAt(pos), i = $p.index()
  if (!node || (dir < 0 ? i === 0 : i >= $p.parent.childCount - 1)) return false
  const other = $p.parent.child(i + dir)
  const at = dir < 0 ? pos - other.nodeSize : pos + other.nodeSize
  const sel = state.selection.from - pos
  const tr = state.tr.delete(pos, pos + node.nodeSize).insert(at, node)
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(Math.max(at, at + sel), tr.doc.content.size))))
  view.dispatch(tr.scrollIntoView())
  return true
}
/** Egyszerre több kijelölt sor átalakítása. */
function convertMany(ed: Editor, blocks: number[], kind: Kind) {
  const open = (n: PMNode): PMNode[] => (isList(n) ? kids(n).flatMap(kids) : ['box', 'blockquote'].includes(n.type.name) ? kids(n) : [n])
  try { replaceBlocks(ed, blocks, p => build(ed.schema, p.flatMap(open), kind)) } catch { toast('Ezeket itt nem lehet így átalakítani.') }
}

/** Egy vagy több blokk áthelyezése a `to` helyre, egyetlen visszavonható lépésben. */
function relocate(ed: Editor, from: number[], to: number) {
  const { state, view } = ed, { doc } = state, last = from[from.length - 1], $to = doc.resolve(to), n = state.schema.nodes
  if (to >= from[0] && to <= last + doc.nodeAt(last)!.nodeSize) return
  const intoList = isList($to.parent), it = $to.parent.type.name === 'taskList' ? n.taskItem : n.listItem
  const as = (x: PMNode) => (x.type === it ? x : it.create(null, x.content))
  const packed = pack(doc, from), put = intoList ? packed.flatMap(x => (isList(x) ? kids(x).map(as) : [x])) : packed
  const tr = state.tr.insert(to, put)
  cut(tr, from.map(p => tr.mapping.map(p)))
  let at = tr.mapping.slice(1).map(to, -1)
  const size = put.reduce((x, y) => x + y.nodeSize, 0)
  for (const p of [at + size, at]) {
    const $p = tr.doc.resolve(p)
    if ($p.nodeBefore && $p.nodeBefore.type === $p.nodeAfter?.type && isList($p.nodeBefore)) { tr.join(p); if (p === at) at -= 1 }
  }
  try { tr.doc.check() } catch { return toast('Ide nem lehet áthelyezni.') }
  if (from.length > 1) {
    // Az áthelyezett sorok kijelölve maradnak.
    const mine = new Set(put.flatMap(x => (isList(x) ? kids(x) : [x]))), now: number[] = []
    tr.doc.descendants((x, p) => { if (!mine.has(x)) return true; now.push(p); return false })
    markBlocks(tr, now)
  }
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(at + 1, tr.doc.content.size))))
  view.dispatch(tr)
  view.focus()
}

/** Az a blokk (vagy listaelem), amelyikben a kurzor áll. */
function currentBlock(ed: Editor): number | null {
  const { selection } = ed.state
  if (selection instanceof NodeSelection) return selection.from
  const $f = selection.$from
  for (let d = $f.depth; d > 0; d--) {
    const p = $f.node(d - 1).type.name
    if (ITEM.includes($f.node(d).type.name)) return $f.before(d)
    if (['doc', 'column', 'box', 'blockquote'].includes(p)) return $f.before(d)
  }
  return null
}

// ---------------------------------------------------------------- / menü

interface SlashItem { label: string; icon: string; keys: string; run: (ed: Editor) => void }
const cell = (type: string) => ({ type: 'paragraph', ...(type ? { content: [{ type: 'text', text: type }] } : {}) })
const newTable = () => ({ type: 'smartTable', attrs: { cols: [{ name: 'Név', type: 'text' }, { name: 'Címke', type: 'tag' }, { name: 'Kész', type: 'check' }], rows: [['', '', ''], ['', '', ''], ['', '', '']] } })

function slashItems(ed: Editor, pickImage: () => void): SlashItem[] {
  const top = ed.state.selection.$from.depth === 1
  const put = (node: any, inside = false) => () => {
    const from = ed.state.selection.$from.before()
    ed.chain().focus().insertContent(node).run()
    if (inside) ed.commands.setTextSelection(from + 3)
    else if (node.type === 'smartTable') setTimeout(() => ed.view.dom.querySelectorAll('.tbl').forEach(t => { const p = ed.view.posAtDOM(t, 0); if (Math.abs(p - from) <= 1) t.querySelector<HTMLElement>('textarea')?.focus() }))
  }
  return [
    ...KINDS.map(k => ({ ...k, run: (e: Editor) => { const p = currentBlock(e); if (p !== null) convert(e, p, k.kind) } })),
    { label: 'Okos táblázat', icon: 'table', keys: 'tábla table adatbázis', run: put(newTable()) },
    ...(top ? [2, 3].map(n => ({ label: `${n} oszlop`, icon: n === 2 ? 'cols' : 'cols3', keys: 'oszlopok columns egymás mellett hasáb', run: put({ type: 'columns', content: Array.from({ length: n }, () => ({ type: 'column', content: [cell('')] })) }, true) })) : []),
    { label: 'Kép', icon: 'image', keys: 'image fotó', run: pickImage },
    { label: 'Elválasztó', icon: 'line', keys: 'vonal hr divider', run: e => void e.chain().focus().setHorizontalRule().run() },
  ]
}

function slashMenu(ed: () => Editor, pickImage: () => void) {
  let el: HTMLElement | null = null, items: SlashItem[] = [], act = 0, range = { from: 0, to: 0 }, dismissed = -1, shown = ''
  const close = () => { el?.remove(); el = null }
  const pick = (i: number) => {
    const it = items[i]
    close()
    if (!it) return
    ed().chain().focus().deleteRange(range).run()
    // A menü elemei a törlés utáni állapotra készülnek.
    slashItems(ed(), pickImage).find(x => x.label === it.label)?.run(ed())
  }
  const paint = () => {
    el!.querySelector('.pop-in')!.replaceChildren(menuList(items.map((it, i) => ({ label: it.label, icon: it.icon, run: () => pick(i) })), () => {}, false))
    const b = el!.querySelectorAll<HTMLElement>('.mi')
    b.forEach((x, i) => { x.tabIndex = -1; x.classList.toggle('act', i === act); x.onpointerdown = e => e.preventDefault(); x.onpointermove = () => { b.forEach(y => y.classList.toggle('act', y === x)); act = i } })
    b[act]?.scrollIntoView({ block: 'nearest' })
  }
  return new Plugin({
    key: new PluginKey('slash'),
    view: () => ({
      update(view: EditorView) {
        const { $from, empty } = view.state.selection
        const before = $from.parent.isTextblock ? $from.parent.textBetween(0, $from.parentOffset, '\n', '\ufffc') : ''
        const m = empty && $from.parent.type.name !== 'codeBlock' && view.hasFocus() && before.match(/(?:^|\s)\/([\p{L}\d ]{0,20})$/u)
        if (!m) { dismissed = -1; return close() }
        const start = $from.pos - m[1].length - 1
        if (dismissed === start) return close()
        range = { from: start, to: $from.pos }
        const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
        const q = norm(m[1].trim())
        items = slashItems(ed(), pickImage).filter(i => !q || norm(i.label + ' ' + i.keys).split(' ').some(w => w.startsWith(q)) || norm(i.label).startsWith(q))
        if (!items.length) return close()
        // Ha a szöveg nem változott, a menü marad, ahogy van, így a görgetés sem ugrik vissza.
        const sig = `${start}/${m[1]}`
        if (el && sig === shown) return
        shown = sig
        if (!el) { closePopover(); act = 0; el = scrollPop('pop--slash'); el.addEventListener('pointerdown', e => e.preventDefault()); el.addEventListener('mousedown', e => e.preventDefault()); document.body.append(el) }
        act = Math.min(act, items.length - 1)
        if (q) act = 0
        paint()
        const c = view.coordsAtPos(start)
        place(el, new DOMRect(c.left, c.top, 0, c.bottom - c.top))
      },
      destroy: close,
    }),
    props: {
      handleKeyDown(_v, e) {
        if (!el) return false
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { act = (act + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; paint(); return true }
        if (e.key === 'Enter' || e.key === 'Tab') { pick(act); return true }
        if (e.key === 'Escape') { dismissed = range.from; close(); return true }
        return false
      },
      handleDOMEvents: { blur: () => { setTimeout(close, 150); return false } },
    },
  })
}

// ---------------------------------------------------------------- fogantyú

/** A mutató alatti legbelső blokk; listáknál az elem, oszlopoknál az oszlop tartalma. */
function blockAt(ed: Editor, x: number, y: number, reach: number): number | null {
  const walk = (parent: PMNode, start: number, across: boolean): number | null => {
    let best: number | null = null, dist = reach
    parent.forEach((child, off) => {
      const p = start + off, d = ed.view.nodeDOM(p)
      if (!(d instanceof HTMLElement)) return
      const r = d.getBoundingClientRect()
      const gap = Math.max(r.top - y, y - r.bottom, 0)
      if (across && (x < r.left - 28 || x > r.right)) return
      if (gap < dist) { dist = gap; best = p }
    })
    if (best === null) return null
    const n = ed.state.doc.nodeAt(best)!, t = n.type.name, d = ed.view.nodeDOM(best) as HTMLElement
    if (t === 'columns') return walk(n, best + 1, true) ?? best
    if (t === 'column') return walk(n, best + 1, false)
    if (LIST.includes(t)) return walk(n, best + 1, false) ?? best
    if (ITEM.includes(t)) {
      let sub: number | null = null
      n.forEach((c, off) => { const e = ed.view.nodeDOM(best! + 1 + off); if (LIST.includes(c.type.name) && e instanceof HTMLElement && y >= e.getBoundingClientRect().top) sub = walk(c, best! + 2 + off, false) })
      return sub ?? best
    }
    // A doboznál a bal széle magát a dobozt fogja meg, a belseje a tartalmát.
    if ((t === 'box' || t === 'blockquote') && x > d.getBoundingClientRect().left + 6) return walk(n, best + 1, false) ?? best
    return best
  }
  return walk(ed.state.doc, 0, false)
}

function handle(ed: Editor, host: HTMLElement) {
  let pos: number | null = null, dragging = false
  const plus = iconBtn('plus', 'Új blokk alá', () => {
    if (pos === null) return
    const n = ed.state.doc.nodeAt(pos)
    if (!n) return
    const empty = n.type.name === 'paragraph' && !n.content.size, at = empty ? pos : pos + n.nodeSize
    const c = ed.chain().focus()
    if (!empty) c.insertContentAt(at, { type: 'paragraph' })
    c.setTextSelection(at + 1).insertContent('/').run()
  }, 'btn--xs')
  const grip = iconBtn('grip', 'Húzd az áthelyezéshez, kattints a műveletekhez', () => menu(), 'btn--xs grip', { draggable: 'true', 'aria-haspopup': 'menu' })
  const el = h('div', { class: 'handle', hidden: true }, plus, grip)
  host.append(el)

  const show = (p: number | null) => {
    pos = p
    const dom = p === null ? null : (ed.view.nodeDOM(p) as HTMLElement | null)
    if (!dom || !(dom instanceof HTMLElement)) { el.hidden = true; return }
    const nested = ed.state.doc.resolve(p!).depth > 0
    plus.hidden = nested
    el.hidden = false
    const r = dom.getBoundingClientRect(), b = host.getBoundingClientRect(), name = ed.state.doc.nodeAt(p!)!.type.name
    const first = ['box', 'columns', 'smartTable', 'image', 'codeBlock', 'horizontalRule'].includes(name) ? null : dom.querySelector('p,h1,h2,h3') ?? dom
    const line = first ? parseFloat(getComputedStyle(first).lineHeight) || 24 : 28, top = (first ?? dom).getBoundingClientRect().top
    el.style.top = top - b.top + (line - 28) / 2 + 'px'
    const shift = name === 'listItem' ? 22 : 0
    el.style.left = Math.max(0, r.left - b.left - el.offsetWidth - (nested ? 0 : 4) - shift) + 'px'
  }
  const find = (x: number, y: number, reach = 14) => blockAt(ed, x, y, reach)
  const touch = matchMedia('(hover:none)').matches
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || dragging || e.buttons || document.querySelector('.pop') || el.contains(e.target as globalThis.Node)) return
    show(find(e.clientX, e.clientY))
  }
  const hide = () => { if (!dragging && !document.querySelector('.pop')) el.hidden = true }
  host.addEventListener('pointermove', onMove)
  const leave = (e: PointerEvent) => { if (e.pointerType !== 'touch') hide() }
  host.addEventListener('pointerleave', leave)
  ed.on('selectionUpdate', () => { if (touch && ed.isFocused) show(currentBlock(ed)) })
  // Érintésnél a fókusz a szövegben marad, különben a billentyűzet bezárulna és elugrana a lap.
  el.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') e.preventDefault() })
  el.addEventListener('mousedown', e => { if (touch) e.preventDefault() })
  ed.on('update', () => (touch ? show(currentBlock(ed)) : hide()))

  grip.addEventListener('dragstart', e => {
    if (pos === null || !e.dataTransfer) return
    const s = blockSel(ed)
    source = s?.blocks.includes(pos) ? s.blocks : [pos]
    if (s && source.length === 1) clearBlocks(ed)
    e.dataTransfer.clearData()
    e.dataTransfer.setData('text/plain', source.map(p => ed.state.doc.nodeAt(p)!.textContent).join('\n'))
    e.dataTransfer.effectAllowed = 'move'
    if (source.length > 1) {
      const tag = h('div', { class: 'dragn' }, `${source.length} sor`)
      document.body.append(tag)
      e.dataTransfer.setDragImage(tag, -8, 10)
      setTimeout(() => tag.remove())
    } else e.dataTransfer.setDragImage(ed.view.nodeDOM(pos) as HTMLElement, 0, 0)
    dragging = true
    document.body.classList.add('dragging')
  })
  // Saját célzás: a blokk felső vagy alsó fele dönt, nem az, hogy a sorban hol áll az egér.
  let source: number[] = [], target: number | null = null
  const line = h('div', { class: 'dropl', hidden: true })
  host.append(line)
  const over = (e: DragEvent) => {
    if (!dragging) return
    e.preventDefault(); e.stopPropagation()
    const doc = ed.state.doc, last = source[source.length - 1]
    let p = find(e.clientX, e.clientY, Infinity)
    target = null
    line.hidden = true
    if (p === null || (p >= source[0] && p < last + doc.nodeAt(last)!.nodeSize)) return
    // Oszlopsor csak a legfelső szintre, nem listaelem csak a lista mellé kerülhet.
    const $p = doc.resolve(p)
    if ($p.depth && source.some(q => doc.nodeAt(q)!.type.name === 'columns')) p = $p.before(1)
    else if (isItem(doc.nodeAt(p)!) && !listLike(doc, source)) { let d = $p.depth; while (d > 1 && (LIST.includes($p.node(d - 1).type.name) || ITEM.includes($p.node(d - 1).type.name))) d--; p = $p.before(d) }
    const r = (ed.view.nodeDOM(p) as HTMLElement).getBoundingClientRect(), b = host.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2
    if (p < source[0] && p + doc.nodeAt(p)!.nodeSize > last) return // a kijelölés önmagába nem kerülhet
    target = after ? p + doc.nodeAt(p)!.nodeSize : p
    line.hidden = false
    line.style.cssText = `left:${r.left - b.left}px;width:${r.width}px;top:${(after ? r.bottom + 3 : r.top - 5) - b.top}px`
  }
  const drop = (e: DragEvent) => {
    if (!dragging) return
    e.preventDefault(); e.stopPropagation()
    line.hidden = true
    if (target !== null) relocate(ed, source, target)
  }
  host.addEventListener('dragover', over, true)
  host.addEventListener('drop', drop, true)
  grip.addEventListener('dragend', () => { dragging = false; target = null; line.hidden = true; document.body.classList.remove('dragging'); el.hidden = true })

  function menu() {
    if (pos === null) return
    const many = blockSel(ed)
    if (many && many.blocks.length > 1 && many.blocks.includes(pos)) {
      const b = many.blocks
      return void openMenu(grip, [
        { head: `${b.length} sor kijelölve` },
        { label: 'Átalakítás', icon: 'turn', run: () => void openMenu(grip, KINDS.map(k => ({ label: k.label, icon: k.icon, run: () => convertMany(ed, b, k.kind) }))) },
        { label: 'Másolat', icon: 'copy', hint: 'Ctrl+D', run: () => { duplicateBlocks(ed, b); ed.view.focus() } },
        'sep',
        { label: 'Törlés', icon: 'trash', hint: 'Del', danger: true, run: () => removeBlocks(ed, b) },
      ], () => { if (!touch) el.hidden = true })
    }
    clearBlocks(ed)
    const p = pos, n = ed.state.doc.nodeAt(p)!, t = n.type.name, $p = ed.state.doc.resolve(p)
    const can = !['smartTable', 'image', 'horizontalRule', 'columns'].includes(t)
    const set = (a: object) => ed.view.dispatch(ed.state.tr.setNodeMarkup(p, undefined, { ...n.attrs, ...a }))
    const inCol = $p.depth && $p.node(1)?.type.name === 'columns' ? $p.before(1) : t === 'columns' ? p : null
    const cols = inCol === null ? null : ed.state.doc.nodeAt(inCol)!
    const entries: MenuEntry[] = [
      ...(t === 'box' ? [{ head: 'Doboz színe' }, ...COLORS.map(c => ({ label: c[0].toUpperCase() + c.slice(1), swatch: c, checked: n.attrs.color === c, run: () => set({ color: c }) })), 'sep' as const] : []),
      t === 'image' && n.attrs.width && { label: 'Eredeti méret', icon: 'wide', run: () => set({ width: null }) },
      can && { label: 'Átalakítás', icon: 'turn', run: () => void openMenu(grip, [...KINDS.map(k => ({ label: k.label, icon: k.icon, run: () => convert(ed, p, k.kind) }))]) },
      { label: 'Másolat', icon: 'copy', run: () => { const m = ed.state.doc.nodeAt(p)!; ed.view.dispatch(ed.state.tr.insert(p + m.nodeSize, clone(m))) } },
      { label: 'Feljebb', icon: 'up', disabled: $p.index() === 0, run: () => void move(ed, p, -1) },
      { label: 'Lejjebb', icon: 'down', disabled: $p.index() >= $p.parent.childCount - 1, run: () => void move(ed, p, 1) },
      ...(cols && inCol !== null ? ['sep' as const,
        { label: 'Új oszlop', icon: 'cols', disabled: cols.childCount >= 4, run: () => ed.view.dispatch(ed.state.tr.insert(inCol + cols.nodeSize - 1, ed.schema.nodes.column.create(null, ed.schema.nodes.paragraph.create()))) },
        { label: 'Oszlopok egymás alá', icon: 'list', run: () => { const out: PMNode[] = []; cols.forEach(c => { c.forEach(b => { out.push(b) }) }); ed.view.dispatch(ed.state.tr.replaceWith(inCol, inCol + cols.nodeSize, out)) } }] : []),
      'sep',
      { label: 'Törlés', icon: 'trash', danger: true, run: () => removeBlocks(ed, [p]) },
    ]
    openMenu(grip, entries, () => { if (!touch) el.hidden = true })
  }
  return () => { host.removeEventListener('pointermove', onMove); host.removeEventListener('pointerleave', leave); host.removeEventListener('dragover', over, true); host.removeEventListener('drop', drop, true); el.remove() }
}

// ---------------------------------------------------------------- formázósáv

function bubble(ed: Editor) {
  const el = h('div', { class: 'bubble', hidden: true, role: 'toolbar', 'aria-label': 'Formázás' })
  document.body.append(el)
  let down = false, linking = false
  const mark = (name: string, label: string, html: string, run: () => void) => {
    const b = h('button', { type: 'button', class: 'bb bb--' + name, 'aria-label': label, 'data-tip': label, html, on: { pointerdown: (e: Event) => e.preventDefault(), click: run } })
    b.dataset.m = name
    return b
  }
  const bar = () => [
    mark('bold', 'Félkövér (Ctrl+B)', 'F', () => ed.chain().focus().toggleBold().run()), mark('italic', 'Dőlt (Ctrl+I)', 'D', () => ed.chain().focus().toggleItalic().run()),
    mark('underline', 'Aláhúzott (Ctrl+U)', 'A', () => ed.chain().focus().toggleUnderline().run()), mark('strike', 'Áthúzott', 'S', () => ed.chain().focus().toggleStrike().run()),
    mark('highlight', 'Kiemelés', 'K', () => ed.chain().focus().toggleHighlight().run()), mark('code', 'Kód', icon('code'), () => ed.chain().focus().toggleCode().run()), mark('link', 'Link (Ctrl+K)', icon('link'), edit),
  ]
  function edit() {
    linking = true
    const input = h('input', { class: 'input', placeholder: 'https://', value: ed.getAttributes('link').href ?? '', 'aria-label': 'Link címe', inputmode: 'url' })
    const done = () => {
      const v = input.value.trim(), href = v && (safeHref(/^[a-z]+:/i.test(v) ? v : 'https://' + v))
      linking = false
      if (v && !href) toast('Ez nem használható link.')
      const c = ed.chain().focus().extendMarkRange('link')
      if (href) c.setLink({ href }).run(); else if (!v) c.unsetLink().run()
      upd()
    }
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done() } if (e.key === 'Escape') { e.preventDefault(); linking = false; ed.commands.focus(); upd() } })
    el.replaceChildren(input, h('button', { type: 'button', class: 'btn btn--primary btn--sm', on: { click: done } }, 'Kész'))
    el.hidden = false
    pos()
    input.focus()
  }
  const pos = () => {
    const { from, to } = ed.state.selection, a = ed.view.coordsAtPos(from), b = ed.view.coordsAtPos(to, -1), w = el.offsetWidth
    const mid = a.top === b.top ? (a.left + b.left) / 2 : a.left + w / 2
    el.style.left = Math.max(8, Math.min(mid - w / 2, innerWidth - w - 8)) + 'px'
    const above = matchMedia('(hover:none)').matches ? -1 : a.top - el.offsetHeight - 8
    el.style.top = (above > 56 ? above : Math.min(b.bottom + 8, innerHeight - el.offsetHeight - 8)) + 'px'
  }
  function upd() {
    if (linking || down) return
    const { selection } = ed.state, text = selection instanceof TextSelection && !selection.empty && selection.$from.parent.type.name !== 'codeBlock' && ed.state.doc.textBetween(selection.from, selection.to).trim()
    const href = selection.empty && ed.isActive('link') ? safeHref(ed.getAttributes('link').href ?? '') : null
    if (!ed.isFocused || (!text && !href)) { el.hidden = true; return }
    if (text) {
      if (!el.querySelector('.bb--bold')) el.replaceChildren(...bar())
      el.querySelectorAll<HTMLElement>('.bb').forEach(b => b.classList.toggle('on', ed.isActive(b.dataset.m!)))
    } else {
      el.replaceChildren(h('a', { class: 'bb-a', href: href!, target: '_blank', rel: 'noopener noreferrer' }, href!.replace(/^https?:\/\//, '')), iconBtn('edit', 'Link szerkesztése', edit, 'btn--sm'), iconBtn('x', 'Link törlése', () => ed.chain().focus().extendMarkRange('link').unsetLink().run(), 'btn--sm'))
    }
    el.hidden = false
    pos()
  }
  const onDown = (e: Event) => { if (!el.contains(e.target as globalThis.Node)) { down = true; if (linking) { linking = false; el.hidden = true } } }
  const onUp = () => { if (down) { down = false; setTimeout(upd) } }
  document.addEventListener('pointerdown', onDown, true)
  document.addEventListener('pointerup', onUp, true)
  document.addEventListener('pointercancel', onUp, true)
  const onScroll = () => { if (!el.hidden && !linking) pos() }
  addEventListener('scroll', onScroll, true)
  ed.on('transaction', upd); ed.on('focus', upd); ed.on('blur', () => setTimeout(() => { if (!linking && !el.contains(document.activeElement)) el.hidden = true }))
  return { edit, destroy() { for (const [t, f] of [['pointerdown', onDown], ['pointerup', onUp], ['pointercancel', onUp]] as const) document.removeEventListener(t, f, true); removeEventListener('scroll', onScroll, true); el.remove() } }
}

// ---------------------------------------------------------------- összerakás

export interface Lap { editor: Editor; destroy(): void }

export function createLap(host: HTMLElement, doc: DocNode, images: Images, onChange: () => void, onTop: () => void): Lap {
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml', multiple: true, hidden: true })
  const addImages = async (files: File[], at?: number) => {
    let pos = at ?? editor.state.selection.from
    for (const f of files) {
      try {
        const src = await images.save(f)
        editor.chain().insertContentAt(Math.min(pos, editor.state.doc.content.size), { type: 'image', attrs: { src, alt: '' } }).run()
        pos = editor.state.selection.to
      } catch (e) { toast(`A kép nem menthető: ${(e as Error).message}`) }
    }
  }
  file.addEventListener('change', () => { void addImages([...(file.files ?? [])]); file.value = '' })
  const pics = (l?: DataTransfer | null) => [...(l?.files ?? [])].filter(f => f.type.startsWith('image/'))
  let bub: ReturnType<typeof bubble> | null = null

  const keys = Extension.create({
    name: 'cobbleKeys',
    addKeyboardShortcuts() {
      const mv = (d: -1 | 1) => () => { const p = currentBlock(editor); return p !== null && move(editor, p, d) }
      return {
        'Alt-Shift-ArrowUp': mv(-1), 'Alt-Shift-ArrowDown': mv(1),
        'Mod-k': () => { if (editor.state.selection.empty && !editor.isActive('link')) return false; bub?.edit(); return true },
        ArrowUp: () => { const { $from, empty } = editor.state.selection; if (empty && $from.index(0) === 0 && $from.depth === 1 && editor.view.endOfTextblock('up')) { onTop(); return true } return false },
      }
    },
    addProseMirrorPlugins: () => [slashMenu(() => editor, () => file.click())],
  })
  const blockKeys = Extension.create({ name: 'blockSelect', priority: 1000, addProseMirrorPlugins: () => [blockSelectPlugin(() => editor)] })
  const editor: Editor = new Editor({
    element: host, content: doc as any, extensions: [...extensions(images), keys, blockKeys],
    editorProps: {
      attributes: { class: 'doc', 'aria-label': 'A lap tartalma', role: 'textbox', 'aria-multiline': 'true' },
      handlePaste(view, e) {
        const f = pics(e.clipboardData)
        if (f.length && !e.clipboardData?.getData('text/plain')) { void addImages(f); return true }
        // Táblázat Excelből vagy sima szövegből: tabulátorral tagolt sorok.
        const t = e.clipboardData?.getData('text/plain') ?? '', rows = t.replace(/\r/g, '').trimEnd().split('\n').map(l => l.split('\t'))
        if (!e.clipboardData?.getData('text/html') && view.state.selection.$from.parent.type.name === 'paragraph' && rows.length > 1 && rows.every(r => r.length > 1 && r.length === rows[0].length)) {
          editor.commands.insertContent({ type: 'smartTable', attrs: { cols: rows[0].map(name => ({ name, type: 'text' })), rows: rows.slice(1) } })
          return true
        }
        return false
      },
      handleDrop(view, e) {
        const f = pics((e as DragEvent).dataTransfer)
        if (!f.length || view.dragging) return false
        const at = view.posAtCoords({ left: (e as DragEvent).clientX, top: (e as DragEvent).clientY })
        void addImages(f, at?.pos)
        return true
      },
    },
    onUpdate: onChange,
  })
  host.append(file)
  const off = handle(editor, host)
  bub = bubble(editor)
  const drag = dragSelect(editor, host, (x, y) => blockAt(editor, x, y, Infinity))
  // Az üres terület kattintásra a lap végére teszi a kurzort.
  const tail = (e: MouseEvent) => { if (e.target === host && !drag.justEnded() && e.clientY > (editor.view.dom.lastElementChild?.getBoundingClientRect().bottom ?? 0)) editor.commands.focus('end') }
  host.addEventListener('click', tail)
  return { editor, destroy() { host.removeEventListener('click', tail); closePopover(); drag.destroy(); off(); bub?.destroy(); editor.destroy(); host.replaceChildren() } }
}
