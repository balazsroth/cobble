// Közös felületi elemek: ikonok, menük, üzenetek, tooltip.

const PATHS: Record<string, string> = {
  plus: 'M12 5v14M5 12h14', grip: 'M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01', text: 'M5 6h14M12 6v13', h1: 'M4 6v12M12 6v12M4 12h8M17 10l3-2v10',
  h2: 'M4 6v12M11 6v12M4 12h7M15.5 10.5a2.3 2.3 0 1 1 4 1.6L15 18h5', h3: 'M4 6v12M11 6v12M4 12h7M15.5 8.5H20l-2.7 3.4a3 3 0 1 1-2 5.1',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', ol: 'M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 14.5a1.3 1.3 0 1 1 2.3.8L4 18.5h2.6',
  check: 'M4 4h16v16H4zM8 12l3 3 5-6', box: 'M4 5h16v14H4zM8 10h8M8 14h5', table: 'M4 5h16v14H4zM4 10h16M10 5v14', cols: 'M4 5h7v14H4zM13 5h7v14h-7z',
  cols3: 'M3 5h4.6v14H3zM9.7 5h4.6v14H9.7zM16.4 5H21v14h-4.6z', image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4L15 13l5 5M15.5 9h.01', code: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
  quote: 'M5 5v14M10 8h9M10 12h9M10 16h5', line: 'M4 12h16', trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13M10 11v5M14 11v5', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', left: 'M19 12H5M11 6l-6 6 6 6', right: 'M5 12h14M13 6l6 6-6 6', chev: 'M6 9l6 6 6-6', prev: 'M15 6l-6 6 6 6', next: 'M9 6l6 6-6 6',
  more: 'M5 12h.01M12 12h.01M19 12h.01', menu: 'M4 6h16M4 12h16M4 18h16', side: 'M4 5h16v14H4zM9.5 5v14', page: 'M6 3h8l4 4v14H6zM14 3v4h4', folder: 'M3 6h6l2 2h10v11H3z', open: 'M12 15V4M8 8l4-4 4 4M4 15v5h16v-5',
  save: 'M12 4v11M8 11l4 4 4-4M4 15v5h16v-5', search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20', browser: 'M3 5h18v14H3zM3 9h18M6 7h.01', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2', number: 'M9 4L7 20M17 4l-2 16M4 9h16M3.5 15h16', tag: 'M4 4h8l8 8-8 8-8-8zM8 8h.01', date: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  filter: 'M4 6h16M7 12h10M10 18h4', sum: 'M18 5H6l6 7-6 7h12', x: 'M6 6l12 12M18 6L6 18', ok: 'M5 12.5l4.5 4.5L19 7.5', wide: 'M8 8l-4 4 4 4M16 8l4 4-4 4M4 12h16', turn: 'M4 8h13l-3-3M20 16H7l3 3', edit: 'M4 20l1-4L16 5l3 3L8 19z', file: 'M6 3h8l4 4v14H6zM9 12h6M9 16h4',
}
export const icon = (n: string): string => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n] ?? ''}"/></svg>`

import { scrollbars } from './scrollbars.ts'

type Child = globalThis.Node | string | null | undefined | false
type Props = Record<string, any>
/** Elem készítése. `on` eseménykezelők, `html` csak saját ikonhoz, minden más attribútum. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'html') el.innerHTML = v
    else if (k === 'on') for (const [e, f] of Object.entries(v)) el.addEventListener(e, f as EventListener)
    else if (k === 'value') (el as any).value = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of kids) if (c) el.append(c)
  return el
}
export const iconBtn = (ic: string, label: string, run: (e: MouseEvent) => void, cls = '', extra: Props = {}) =>
  h('button', { type: 'button', class: 'btn btn--ghost btn--icon ' + cls, 'aria-label': label, 'data-tip': label, html: icon(ic), on: { click: run }, ...extra })

// ---------------------------------------------------------------- lebegő panel és menü

type Anchor = Element | DOMRect
const rectOf = (a: Anchor) => (a instanceof Element ? a.getBoundingClientRect() : a)
export function place(el: HTMLElement, a: Anchor, side: 'below' | 'right' = 'below') {
  const r = rectOf(a), w = el.offsetWidth, ht = el.offsetHeight, m = 8
  let x = side === 'right' ? r.right + 6 : r.left, y = side === 'right' ? r.top : r.bottom + 6
  if (y + ht > innerHeight - m) y = side === 'right' ? innerHeight - ht - m : r.top - ht - 6 >= m ? r.top - ht - 6 : innerHeight - ht - m
  el.style.left = Math.max(m, Math.min(x, innerWidth - w - m)) + 'px'
  el.style.top = Math.max(m, y) + 'px'
}

let closeCurrent: (() => void) | null = null
export const closePopover = () => closeCurrent?.()

/** Lebegő doboz, aminek a tartalma saját sávval görög. */
export function scrollPop(cls: string, ...body: HTMLElement[]): HTMLElement {
  const inner = h('div', { class: 'pop-in' }, ...body), sc = h('div', { class: 'pop-s' }, inner)
  return h('div', { class: 'pop ' + cls }, sc, scrollbars(sc).y)
}

/** Egyszerre egy panel lehet nyitva. Kívülre kattintva vagy Escape-re bezár, a fókusz visszakerül. */
export function popover(anchor: Anchor, body: HTMLElement, opts: { onClose?: () => void; cls?: string; focus?: HTMLElement } = {}): () => void {
  closeCurrent?.()
  const back = document.activeElement as HTMLElement | null
  const el = scrollPop(opts.cls ?? '', body)
  document.body.append(el)
  const btn = anchor instanceof Element && anchor.matches('button') ? anchor : null
  btn?.setAttribute('aria-expanded', 'true')
  place(el, anchor)
  const outside = (e: Event) => { if (!el.contains(e.target as globalThis.Node) && !(btn && btn.contains(e.target as globalThis.Node))) close() }
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true) } }
  const scroll = (e: Event) => { if (!el.contains(e.target as globalThis.Node)) close() }
  const close = (refocus = false) => {
    if (closeCurrent !== close) return
    closeCurrent = null
    el.remove()
    btn?.setAttribute('aria-expanded', 'false')
    document.removeEventListener('pointerdown', outside, true)
    document.removeEventListener('keydown', esc, true)
    removeEventListener('scroll', scroll, true)
    opts.onClose?.()
    if (refocus && back?.isConnected) back.focus({ preventScroll: true })
  }
  closeCurrent = close
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('keydown', esc, true)
  if (matchMedia('(hover:hover)').matches) addEventListener('scroll', scroll, true)
  ;(opts.focus ?? el.querySelector<HTMLElement>('input,button'))?.focus({ preventScroll: true })
  return close
}

export interface Item { label: string; hint?: string; icon?: string; swatch?: string; checked?: boolean; danger?: boolean; disabled?: boolean; run: () => void; keep?: boolean }
export type MenuEntry = Item | 'sep' | { head: string } | { el: HTMLElement } | false | undefined

/** hoverFocus: az egér alatti menüpont kapja a fókuszt. A / menünél nem szabad, mert ott a fókusz a szövegben marad. */
export function menuList(entries: MenuEntry[], done: () => void, hoverFocus = true): HTMLElement {
  const list = h('div', { class: 'menu', role: 'menu' })
  for (const e of entries) {
    if (!e) continue
    if (e === 'sep') list.append(h('hr'))
    else if ('head' in e) list.append(h('div', { class: 'menu-head' }, e.head))
    else if ('el' in e) list.append(e.el)
    else list.append(h('button', {
      type: 'button', role: e.checked === undefined ? 'menuitem' : 'menuitemradio', 'aria-checked': e.checked === undefined ? undefined : String(e.checked),
      class: 'mi' + (e.danger ? ' mi--danger' : ''), disabled: e.disabled,
      on: { click: () => { if (!e.keep) done(); e.run() }, pointermove: (ev: Event) => { const t = ev.currentTarget as HTMLElement; if (hoverFocus && document.activeElement !== t && !(document.activeElement instanceof HTMLInputElement)) t.focus({ preventScroll: true }) } },
    }, e.swatch ? h('i', { class: 'sw', 'data-c': e.swatch }) : e.icon ? h('span', { class: 'mi-ic', html: icon(e.icon) }) : null, h('span', { class: 'mi-t' }, e.label), e.hint ? h('small', {}, e.hint) : null, e.checked ? h('span', { class: 'mi-ok', html: icon('ok') }) : null))
  }
  list.addEventListener('keydown', e => {
    const b = [...list.querySelectorAll<HTMLElement>('.mi:not([disabled])')], i = b.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length + (i < 0 && e.key === 'ArrowUp' ? 1 : 0)) % b.length]?.focus() }
    if (e.key === 'Home' && i >= 0) { e.preventDefault(); b[0].focus() }
    if (e.key === 'End' && i >= 0) { e.preventDefault(); b[b.length - 1].focus() }
  })
  return list
}
export function openMenu(anchor: Anchor, entries: MenuEntry[], onClose?: () => void): () => void {
  let close = () => {}
  const list = menuList(entries, () => close())
  close = popover(anchor, list, { onClose, focus: list.querySelector<HTMLElement>('input,[aria-checked=true],.mi:not([disabled])') ?? undefined })
  return close
}

// ---------------------------------------------------------------- üzenetek

let toastEl: HTMLElement | null = null, toastTimer = 0
export function toast(msg: string, actions: { label: string; run: () => void }[] = [], sticky = false) {
  toastEl?.remove()
  clearTimeout(toastTimer)
  const el = h('div', { class: 'toast', role: 'status' }, h('span', {}, msg), ...actions.map(a => h('button', { type: 'button', on: { click: () => { el.remove(); a.run() } } }, a.label)))
  toastEl = el
  document.body.append(el)
  if (!sticky) toastTimer = window.setTimeout(() => el.remove(), actions.length ? 8000 : 4000)
}

// ---------------------------------------------------------------- tooltip

export function initTips() {
  const tip = h('div', { class: 'tip', role: 'tooltip', popover: 'manual' })
  document.body.append(tip)
  let cur: HTMLElement | null = null, timer = 0, last = 0
  const hide = () => { clearTimeout(timer); if (cur) { cur = null; last = Date.now(); tip.hidePopover?.() } }
  const show = (el: HTMLElement) => {
    hide()
    if (!el.dataset.tip || !el.isConnected) return
    cur = el
    tip.textContent = el.dataset.tip
    tip.showPopover?.()
    const r = el.getBoundingClientRect(), down = r.bottom + 8
    tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 8)) + 'px'
    tip.style.top = (down + tip.offsetHeight < innerHeight - 8 ? down : r.top - tip.offsetHeight - 8) + 'px'
  }
  document.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch') return
    const el = (e.target as Element).closest?.<HTMLElement>('[data-tip]') ?? null
    if (el === cur) return
    clearTimeout(timer)
    if (el) timer = window.setTimeout(() => show(el), Date.now() - last < 300 ? 0 : 450)
    else hide()
  })
  document.addEventListener('focusin', e => { const el = (e.target as Element).closest?.<HTMLElement>('[data-tip]'); if (el && (e.target as Element).matches(':focus-visible')) show(el) })
  for (const ev of ['focusout', 'pointerdown', 'keydown', 'dragstart']) document.addEventListener(ev, hide, true)
  addEventListener('scroll', hide, true)
}
