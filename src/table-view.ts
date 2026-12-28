// Az okos táblázat a szerkesztőben. Minden változás a szerkesztő visszavonható lépése lesz.

import type { Node as PMNode } from '@tiptap/pm/model'
import type { EditorView, NodeView } from '@tiptap/pm/view'
import { TYPE_NAMES, SUM_NAMES, convertCell, summarize, tagsOf, toDate, toNumber, visibleRows, type Col, type ColType, type Filter, type Sum, type Table } from './table-model.ts'
import { scrollbars } from './scrollbars.ts'
import { closePopover, h, icon, iconBtn, menuList, openMenu, popover, type MenuEntry } from './ui.ts'

const TYPE_ICON: Record<ColType, string> = { text: 'text', number: 'number', check: 'check', tag: 'tag', date: 'date' }
const cap = (s: string) => s[0].toLocaleUpperCase('hu') + s.slice(1)
const HUES = ['kék', 'zöld', 'sárga', 'piros', 'lila', 'szürke']
const hue = (t: string) => HUES[[...t.toLocaleLowerCase('hu')].reduce((a, c) => (a * 31 + c.codePointAt(0)!) >>> 0, 7) % HUES.length]
const showDate = (s: string) => { const d = toDate(s); return d ? new Date(d + 'T00:00').toLocaleDateString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric' }) : s }
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export class TableView implements NodeView {
  dom = h('div', { class: 'tbl', contenteditable: 'false' })
  private t: Table
  private own = false
  private bars: ReturnType<typeof scrollbars> | null = null
  private stale = false
  /** Szűrés mellett is látszó, most felvett vagy most szerkesztett sorok. */
  private order: number[] = []
  private node: PMNode
  private view: EditorView
  private getPos: () => number | undefined

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node
    this.view = view
    this.getPos = getPos
    this.t = node.attrs as unknown as Table
    this.dom.addEventListener('focusout', () => setTimeout(() => {
      if (this.stale && this.dom.isConnected && !this.dom.contains(document.activeElement) && !document.querySelector('.pop')) this.render()
    }))
    this.render()
  }
  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false
    if (node.attrs !== this.node.attrs || node !== this.node) {
      const changed = node.attrs.rows !== this.t.rows || node.attrs.cols !== this.t.cols
      this.node = node
      this.t = node.attrs as unknown as Table
      if (this.own) this.sums()
      else if (changed) this.render()
    }
    return true
  }
  stopEvent(e: Event): boolean { return !/^(drag|drop)/.test(e.type) }
  ignoreMutation(): boolean { return true }
  selectNode() { this.dom.classList.add('sel') }
  deselectNode() { this.dom.classList.remove('sel') }

  /** keep: a felület már a jó értéket mutatja, nem kell újrarajzolni (gépelés közben). */
  private commit(t: Partial<Table>, keep = false) {
    const pos = this.getPos()
    if (pos === undefined) return
    this.own = keep
    if (keep) this.stale = true
    this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.t, ...t }))
    this.own = false
  }
  private setCell(r: number, c: number, v: string, keep = false) {
    if ((this.t.rows[r]?.[c] ?? '') === v) return
    this.commit({ rows: this.t.rows.map((row, i) => (i === r ? this.t.cols.map((_, k) => (k === c ? v : row[k] ?? '')) : row)) }, keep)
  }
  private setCol(c: number, patch: Partial<Col>, keep = false) {
    this.commit({ cols: this.t.cols.map((col, k) => (k === c ? { ...col, ...patch } : col)) }, keep)
  }

  destroy() { this.bars?.destroy() }

  private render() {
    this.stale = false
    const { t } = this
    const a = document.activeElement as HTMLElement | null
    const at = a && this.dom.contains(a) ? a.closest<HTMLElement>('[data-r]') : null
    const back = at ? [at.dataset.r, at.dataset.c] : null
    this.order = visibleRows(t)
    const hidden = t.rows.length - this.order.length

    const chips = t.cols.flatMap((c, k) => {
      if (!c.filter) return []
      const f = c.filter
      const what = c.type === 'check' ? (f.value === 'x' ? 'kész' : 'nincs kész') : `${f.op === '>=' ? '≥' : f.op === '<=' ? '≤' : f.op === '=' || c.type === 'tag' ? '=' : 'tartalmazza:'} ${c.type === 'date' ? showDate(f.value) : f.value}`
      return [h('span', { class: 'chip' }, h('button', { type: 'button', on: { click: (e: MouseEvent) => this.filterMenu(e.currentTarget as Element, k) } }, `${c.name || 'Névtelen'} ${what}`), h('button', { type: 'button', class: 'chip-x', 'aria-label': 'Szűrő törlése', html: icon('x'), on: { click: () => this.setCol(k, { filter: undefined }) } }))]
    })
    const head = h('tr', {}, h('td', { class: 'gut' }), ...t.cols.map((c, k) => h('th', { scope: 'col', class: 'c-' + c.type },
      h('button', { type: 'button', class: 'colh', 'aria-haspopup': 'menu', on: { click: (e: MouseEvent) => this.colMenu(e.currentTarget as Element, k) } },
        h('span', { class: 'colh-i', html: icon(TYPE_ICON[c.type]) }), h('span', { class: 'colh-t' }, c.name || 'Névtelen'), c.sort ? h('span', { class: 'colh-s', html: icon(c.sort === 'asc' ? 'up' : 'down') }) : null))),
      h('td', { class: 'addc' }, iconBtn('plus', 'Új oszlop', e => this.addColMenu(e.currentTarget as Element), 'btn--sm')))
    const body = h('tbody', {}, ...this.order.map(r => this.row(r)))
    if (!this.order.length) body.append(h('tr', {}, h('td', { class: 'gut' }), h('td', { class: 'none', colspan: t.cols.length }, hidden ? 'Minden sort elrejt a szűrő.' : 'Még nincs sor.')))
    const table = h('table', {}, h('thead', {}, head), body)
    if (t.cols.some(c => c.sum)) table.append(h('tfoot', {}, h('tr', {}, h('td', { class: 'gut' }), ...t.cols.map((c, k) => h('td', { class: 'c-' + c.type, 'data-sum': k })))))
    const was = this.dom.querySelector('.tbl-s'), left = was?.scrollLeft ?? 0, up = was?.scrollTop ?? 0
    const sc = h('div', { class: 'tbl-s' }, table)
    this.bars?.destroy()
    this.bars = scrollbars(sc)
    this.dom.replaceChildren(...(chips.length ? [h('div', { class: 'chips' }, h('span', { class: 'chips-i', html: icon('filter') }), ...chips, hidden ? h('small', {}, `${hidden} sor rejtve`) : null)] : []), h('div', { class: 'tbl-w' }, sc, this.bars.y), this.bars.x,
      h('button', { type: 'button', class: 'addr', on: { click: () => this.addRow() } }, h('span', { html: icon('plus') }), 'Új sor'))
    sc.scrollLeft = left
    sc.scrollTop = up
    this.sums()
    if (back) this.focusCell(+back[0]!, +back[1]!)
  }
  private sums() {
    this.dom.querySelectorAll<HTMLElement>('[data-sum]').forEach(td => {
      const k = +td.dataset.sum!, c = this.t.cols[k]
      td.replaceChildren(...(c?.sum ? [h('small', {}, SUM_NAMES[c.sum]), h('b', {}, summarize(this.t, k, this.order))] : []))
    })
  }

  private row(r: number): HTMLElement {
    return h('tr', {},
      h('td', { class: 'gut' }, h('button', { type: 'button', class: 'rowh', tabindex: '-1', 'aria-label': 'Sor műveletei', html: icon('grip'), on: { click: (e: MouseEvent) => this.rowMenu(e.currentTarget as Element, r) } })),
      ...this.t.cols.map((c, k) => h('td', { class: 'c-' + c.type }, this.cell(r, k, c))))
  }
  private cell(r: number, k: number, c: Col): HTMLElement {
    const v = this.t.rows[r][k] ?? '', d = { 'data-r': r, 'data-c': k }, label = `${c.name || 'Névtelen'}, ${this.order.indexOf(r) + 1}. sor`
    if (c.type === 'check') {
      const b = h('input', { type: 'checkbox', class: 'cb', ...d, 'aria-label': label, on: { change: () => this.setCell(r, k, b.checked ? 'x' : '', true) } })
      b.checked = v === 'x'
      b.addEventListener('keydown', e => this.keys(e, r, k, true))
      return h('label', { class: 'cell cell--cb' }, b)
    }
    if (c.type === 'tag' || c.type === 'date') {
      const b = h('button', { type: 'button', class: 'cell cell--btn', ...d, 'aria-label': `${label}: ${v || 'üres'}`, on: { click: () => (c.type === 'tag' ? this.tagMenu(b, r, k) : this.datePicker(b, v, x => this.setCell(r, k, x))) } },
        ...(c.type === 'tag' ? tagsOf(v).map(t => h('span', { class: 'tag', 'data-c': hue(t) }, t)) : [showDate(v)]))
      b.addEventListener('keydown', e => this.keys(e, r, k, true))
      return b
    }
    const ta = h('textarea', { rows: 1, ...d, 'aria-label': label, value: v, spellcheck: 'false', inputmode: c.type === 'number' ? 'decimal' : undefined })
    const wrap = h('div', { class: 'cell cell--t', 'data-v': v + ' ' }, ta)
    const bad = () => wrap.classList.toggle('bad', c.type === 'number' && !!ta.value.trim() && toNumber(ta.value) === null)
    bad()
    ta.addEventListener('input', () => { wrap.dataset.v = ta.value + ' '; bad(); this.setCell(r, k, ta.value, true) })
    ta.addEventListener('keydown', e => this.keys(e, r, k, false))
    ta.addEventListener('paste', e => {
      const s = e.clipboardData?.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '') ?? ''
      if (!s.includes('\t')) return
      e.preventDefault()
      this.pasteGrid(r, k, s.split('\n').map(l => l.split('\t')))
    })
    return wrap
  }
  private focusCell(r: number, c: number) { this.dom.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`)?.focus() }
  private keys(e: KeyboardEvent, r: number, c: number, button: boolean) {
    const i = this.order.indexOf(r), ta = e.target as HTMLTextAreaElement
    const go = (n: number) => { if (n >= 0 && n < this.order.length) { e.preventDefault(); this.focusCell(this.order[n], c) } }
    if (e.key === 'Enter' && !e.shiftKey && !button) { e.preventDefault(); i === this.order.length - 1 ? this.addRow(c) : go(i + 1) }
    else if (e.key === 'ArrowDown' && (button || !ta.value.slice(ta.selectionEnd).includes('\n'))) go(i + 1)
    else if (e.key === 'ArrowUp' && (button || !ta.value.slice(0, ta.selectionStart).includes('\n'))) go(i - 1)
    else if (e.key === 'Tab' && !e.shiftKey && i === this.order.length - 1 && c === this.t.cols.length - 1) { e.preventDefault(); this.addRow() }
    else if (e.key === 'Escape') { e.preventDefault(); ta.blur() }
  }
  private pasteGrid(r: number, c: number, grid: string[][]) {
    const rows = this.t.rows.map(x => [...x]), cols = [...this.t.cols]
    let i = this.order.indexOf(r)
    for (const line of grid) {
      const at = i < this.order.length ? this.order[i++] : rows.push(cols.map(() => '')) - 1
      line.forEach((v, n) => {
        while (cols.length <= c + n) cols.push({ name: `${cols.length + 1}. oszlop`, type: 'text' })
        rows[at][c + n] = convertCell(v.trim(), 'text', cols[c + n].type)
      })
    }
    this.commit({ cols, rows: rows.map(x => cols.map((_, k) => x[k] ?? '')) })
  }

  private addRow(c = 0) {
    // Szűrés mellett az új sor megkapja a szűrt értéket, különben rögtön eltűnne.
    const row = this.t.cols.map(col => (col.filter && (col.type === 'check' || col.type === 'tag' || col.filter.op !== 'has' || col.type === 'text') ? col.filter.value : ''))
    const r = this.t.rows.length
    this.commit({ rows: [...this.t.rows, row] })
    this.focusCell(r, c)
  }
  private rowMenu(a: Element, r: number) {
    const { rows, cols } = this.t, i = this.order.indexOf(r), sorted = cols.some(c => c.sort)
    const swap = (to: number) => { const n = [...rows]; [n[r], n[to]] = [n[to], n[r]]; this.commit({ rows: n }) }
    openMenu(a, [
      { label: 'Feljebb', icon: 'up', disabled: sorted || i === 0, run: () => swap(this.order[i - 1]) },
      { label: 'Lejjebb', icon: 'down', disabled: sorted || i === this.order.length - 1, run: () => swap(this.order[i + 1]) },
      { label: 'Másolat', icon: 'copy', run: () => this.commit({ rows: rows.flatMap((x, k) => (k === r ? [x, [...x]] : [x])) }) },
      'sep',
      { label: 'Sor törlése', icon: 'trash', danger: true, run: () => this.commit({ rows: rows.filter((_, k) => k !== r) }) },
    ])
  }

  private addColMenu(a: Element) {
    openMenu(a, [{ head: 'Új oszlop' }, ...(Object.keys(TYPE_NAMES) as ColType[]).map(type => ({ label: cap(TYPE_NAMES[type]), icon: TYPE_ICON[type], run: () => this.insertCol(this.t.cols.length, type) }))])
  }
  private insertCol(at: number, type: ColType = 'text') {
    this.commit({ cols: this.t.cols.toSpliced(at, 0, { name: cap(TYPE_NAMES[type]), type }), rows: this.t.rows.map(r => r.toSpliced(at, 0, '')) })
    const b = this.dom.querySelectorAll('.colh')[at]
    if (b) this.colMenu(b, at)
  }
  private moveCol(k: number, to: number) {
    const mv = <X>(a: X[]) => { const n = [...a]; n.splice(to, 0, ...n.splice(k, 1)); return n }
    this.commit({ cols: mv(this.t.cols), rows: this.t.rows.map(mv) })
  }
  private colMenu(a: Element, k: number) {
    const c = this.t.cols[k]
    const name = h('input', { class: 'input', value: c.name, 'aria-label': 'Oszlop neve', placeholder: 'Oszlop neve' })
    let next = c.name
    const save = () => { if (next !== this.t.cols[k]?.name) this.setCol(k, { name: next }) }
    name.addEventListener('input', () => { next = name.value })
    name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); closePopover() } })
    const sub = (fn: (el: Element) => void) => () => { save(); const el = this.dom.querySelectorAll('.colh')[k]; if (el) fn(el) }
    const sort = (dir?: 'asc' | 'desc') => () => { save(); this.commit({ cols: this.t.cols.map((x, i) => ({ ...x, sort: i === k ? dir : undefined })) }) }
    const entries: MenuEntry[] = [
      { el: h('div', { class: 'menu-in' }, name) },
      { label: 'Típus', hint: TYPE_NAMES[c.type], icon: TYPE_ICON[c.type], run: sub(el => this.typeMenu(el, k)) },
      { label: 'Összesítés', hint: c.sum ? SUM_NAMES[c.sum] : 'nincs', icon: 'sum', run: sub(el => this.sumMenu(el, k)) },
      { label: 'Szűrés', hint: c.filter ? 'bekapcsolva' : '', icon: 'filter', run: sub(el => this.filterMenu(el, k)) },
      'sep',
      { label: 'Növekvő sorrend', icon: 'up', checked: c.sort === 'asc', run: sort(c.sort === 'asc' ? undefined : 'asc') },
      { label: 'Csökkenő sorrend', icon: 'down', checked: c.sort === 'desc', run: sort(c.sort === 'desc' ? undefined : 'desc') },
      'sep',
      { label: 'Balra', icon: 'left', disabled: k === 0, run: () => { save(); this.moveCol(k, k - 1) } },
      { label: 'Jobbra', icon: 'right', disabled: k === this.t.cols.length - 1, run: () => { save(); this.moveCol(k, k + 1) } },
      { label: 'Új oszlop mellé', icon: 'plus', run: () => { save(); this.insertCol(k + 1) } },
      { label: 'Oszlop törlése', icon: 'trash', danger: true, disabled: this.t.cols.length === 1, run: () => this.commit({ cols: this.t.cols.toSpliced(k, 1), rows: this.t.rows.map(r => r.toSpliced(k, 1)) }) },
    ]
    openMenu(a, entries, save)
    if (matchMedia('(hover:hover)').matches) name.select()
  }
  private typeMenu(a: Element, k: number) {
    const c = this.t.cols[k]
    openMenu(a, (Object.keys(TYPE_NAMES) as ColType[]).map(type => ({
      label: cap(TYPE_NAMES[type]), icon: TYPE_ICON[type], checked: c.type === type,
      run: () => type !== c.type && this.commit({
        cols: this.t.cols.map((x, i) => (i === k ? { name: x.name, type, sort: x.sort, sum: x.sum === 'count' || type === 'number' ? x.sum : undefined } : x)),
        rows: this.t.rows.map(r => r.map((v, i) => (i === k ? convertCell(v, c.type, type) : v))),
      }),
    })))
  }
  private sumMenu(a: Element, k: number) {
    const c = this.t.cols[k], opts: (Sum | undefined)[] = [undefined, ...(c.type === 'number' ? (['sum', 'avg', 'min', 'max'] as Sum[]) : []), 'count']
    openMenu(a, opts.map(s => ({ label: s ? cap(SUM_NAMES[s]) : 'Nincs', checked: c.sum === s, run: () => this.setCol(k, { sum: s }) })))
  }
  private allTags(k: number): string[] { return [...new Set(this.t.rows.flatMap(r => tagsOf(r[k] ?? '')))].sort((x, y) => x.localeCompare(y, 'hu')) }

  private filterMenu(a: Element, k: number) {
    const c = this.t.cols[k], f = c.filter
    const set = (filter?: Filter) => this.setCol(k, { filter })
    const off: MenuEntry[] = f ? ['sep', { label: 'Szűrő törlése', icon: 'x', run: () => set() }] : []
    if (c.type === 'check') return void openMenu(a, [{ label: 'Kész', checked: f?.value === 'x', run: () => set({ op: '=', value: 'x' }) }, { label: 'Nincs kész', checked: !!f && f.value !== 'x', run: () => set({ op: '=', value: '' }) }, ...off])
    if (c.type === 'tag') {
      const tags = this.allTags(k)
      return void openMenu(a, [...(tags.length ? tags.map(t => ({ label: t, swatch: hue(t), checked: f?.value === t, run: () => set({ op: 'has', value: t }) })) : [{ head: 'Ebben az oszlopban még nincs címke.' }]), ...off])
    }
    let op = f?.op ?? (c.type === 'text' ? 'has' : '>=')
    const box = h('div', { class: 'form' })
    if (c.type !== 'text') {
      const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Feltétel' })
      for (const [o, l] of [['>=', c.type === 'date' ? 'ettől' : 'legalább'], ['<=', c.type === 'date' ? 'eddig' : 'legfeljebb'], ['=', 'pontosan']] as const) {
        const r = h('input', { type: 'radio', name: 'op', on: { change: () => { op = o } } })
        r.checked = op === o
        seg.append(h('label', {}, r, h('span', {}, l)))
      }
      box.append(seg)
    }
    if (c.type === 'date') {
      box.append(this.calendar(f?.value ?? '', v => { closePopover(); set(v ? { op, value: v } : undefined) }))
      return void popover(a, box)
    }
    const input = h('input', { class: 'input', value: f?.value ?? '', placeholder: c.type === 'number' ? 'Szám' : 'Tartalmazza ezt', 'aria-label': 'Szűrő értéke', inputmode: c.type === 'number' ? 'decimal' : undefined })
    const ok = () => { const v = input.value.trim(); closePopover(); set(v && (c.type !== 'number' || toNumber(v) !== null) ? { op, value: v } : undefined) }
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok() } })
    box.append(input, h('div', { class: 'row' }, f ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', on: { click: () => { closePopover(); set() } } }, 'Törlés') : null, h('button', { type: 'button', class: 'btn btn--primary btn--sm', on: { click: ok } }, 'Szűrés')))
    popover(a, box, { focus: input })
  }

  private tagMenu(a: Element, r: number, k: number) {
    let mine = tagsOf(this.t.rows[r][k] ?? '')
    const input = h('input', { class: 'input', placeholder: 'Keresés vagy új címke', 'aria-label': 'Címke' }), list = h('div')
    const lower = (s: string) => s.toLocaleLowerCase('hu')
    const toggle = (t: string) => {
      mine = mine.some(x => lower(x) === lower(t)) ? mine.filter(x => lower(x) !== lower(t)) : [...mine, t]
      this.setCell(r, k, mine.join(', '), true)
      a.replaceChildren(...mine.map(x => h('span', { class: 'tag', 'data-c': hue(x) }, x)))
      input.value = ''
      draw()
      input.focus()
    }
    const options = () => {
      const q = input.value.replace(/,/g, ' ').trim(), all = [...new Set([...this.allTags(k), ...mine])].filter(t => lower(t).includes(lower(q)))
      return { all, fresh: q && !all.some(t => lower(t) === lower(q)) ? q : '' }
    }
    const draw = () => {
      const { all, fresh } = options()
      list.replaceChildren(menuItems([...all.map(t => ({ label: t, swatch: hue(t), checked: mine.includes(t), keep: true, run: () => toggle(t) })), ...(fresh ? [{ label: `Új címke: ${fresh}`, icon: 'plus', keep: true, run: () => toggle(fresh) }] : [])]))
    }
    input.addEventListener('input', draw)
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); const { all, fresh } = options(); if (!input.value.trim()) closePopover(); else toggle(fresh || all.find(t => lower(t) === lower(input.value.trim())) || all[0]) }
      if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector<HTMLElement>('.mi')?.focus() }
    })
    draw()
    popover(a, h('div', {}, h('div', { class: 'menu-in' }, input), list), { focus: input, onClose: () => { if (this.dom.isConnected && this.t.cols.some(c => c.filter || c.sort)) this.render() } })
  }

  private datePicker(a: Element, v: string, done: (v: string) => void) {
    popover(a, h('div', { class: 'form' }, this.calendar(v, x => { closePopover(); done(x) })))
  }
  private calendar(v: string, done: (v: string) => void): HTMLElement {
    const sel = toDate(v), today = iso(new Date()), at = new Date((sel ?? today) + 'T00:00')
    at.setDate(1)
    const input = h('input', { class: 'input', value: sel ?? v, placeholder: 'ÉÉÉÉ-HH-NN', 'aria-label': 'Dátum', inputmode: 'numeric' }), grid = h('div', { class: 'cal' }), title = h('b')
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const d = toDate(input.value); if (d || !input.value.trim()) done(d ?? ''); else input.classList.add('bad') } })
    const draw = () => {
      title.textContent = at.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long' })
      const lead = (at.getDay() + 6) % 7, days = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate()
      grid.replaceChildren(...['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V'].map(d => h('small', {}, d)), ...Array.from({ length: lead }, () => h('i')),
        ...Array.from({ length: days }, (_, i) => { const d = iso(new Date(at.getFullYear(), at.getMonth(), i + 1)); return h('button', { type: 'button', class: d === sel ? 'on' : d === today ? 'now' : '', 'aria-label': showDate(d), on: { click: () => done(d) } }, String(i + 1)) }))
    }
    const step = (n: number) => { at.setMonth(at.getMonth() + n); draw() }
    draw()
    return h('div', { class: 'calw' }, input, h('div', { class: 'cal-h' }, iconBtn('prev', 'Előző hónap', () => step(-1), 'btn--sm'), title, iconBtn('next', 'Következő hónap', () => step(1), 'btn--sm')), grid,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', on: { click: () => done('') } }, 'Törlés'), h('button', { type: 'button', class: 'btn btn--sm', on: { click: () => done(today) } }, 'Ma')))
  }
}
const menuItems = (e: MenuEntry[]) => menuList(e, () => {})
