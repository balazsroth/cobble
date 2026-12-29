import './style.css'
import { checkDoc, copyText, createLap, type Lap } from './editor.ts'
import { parse, serialize, type Node, type Page } from './format.ts'
import { FORMAT, TOUR } from './samples.ts'
import { isNative, native } from './native.ts'
import { BrowserStore, EmbedStore, EXT, OURS, FileStore, FolderStore, canPersist, embedFor, fileName, kv, zip, type Entry, type Store } from './store.ts'
import { scrollbars } from './scrollbars.ts'
import { closePopover, h, icon, iconBtn, initTips, openMenu, toast, type MenuEntry } from './ui.ts'

const w = window as any
const inClaude = typeof w.claude?.use === 'function'
const canFiles = isNative || !inClaude && 'showOpenFilePicker' in window && window.top === window
/** Lapok, amiket az oldallal együtt kaptunk (a Cobble skill teszi bele). */
const given: { name: string; text: string }[] = (() => { try { return JSON.parse(document.getElementById('cobble-docs')?.textContent || '[]') } catch { return [] } })()

const browser = new BrowserStore()
let store: Store = browser
let entries: Entry[] = []
let cur: Entry | null = null
let page: Page | null = null
let lap: Lap | null = null
let source = false
let dirty = false
let timer = 0
let saving: Promise<void> = Promise.resolve()

// ---------------------------------------------------------------- váz

const search = h('input', { class: 'input', type: 'text', placeholder: 'Keresés', 'aria-label': 'Keresés a lapokban', on: { input: () => drawList() } })
const listIn = h('div', { class: 'pages-in' }), listEl = h('nav', { class: 'pages', 'aria-label': 'Lapok' }, listIn)
const where = h('button', { type: 'button', class: 'where', 'aria-haspopup': 'menu', on: { click: (e: MouseEvent) => whereMenu(e.currentTarget as Element) } })
const brand = isNative ? [h('div', { class: 'brand', 'data-drag': '' }, h('img', { src: `./ikon-${[24, 30, 36, 48].find(n => n >= Math.round(24 * devicePixelRatio)) ?? 48}.svg`, alt: '', draggable: 'false' }), 'Cobble')] : []
const side = h('aside', { class: 'side', id: 'side' }, ...brand, where, h('label', { class: 'search' }, h('span', { html: icon('search') }), search), h('div', { class: 'pagesw' }, listEl, scrollbars(listEl).y),
  h('button', { type: 'button', class: 'newp', on: { click: () => void newPage() } }, h('span', { html: icon('plus') }), 'Új lap'))
const status = h('span', { class: 'status', role: 'status' })
const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Nézet' })
for (const [v, l] of [[false, 'Lap'], [true, 'Szöveg']] as const) {
  const r = h('input', { type: 'radio', name: 'view', on: { change: () => void setSource(v) } })
  r.checked = !v
  seg.append(h('label', {}, r, h('span', {}, l)))
}
const undo = iconBtn('undo', 'Visszavonás (Ctrl+Z)', () => lap?.editor.chain().focus().undo().run()), redo = iconBtn('redo', 'Újra (Ctrl+Y)', () => lap?.editor.chain().focus().redo().run())
/** Az exe saját ablakgombjai. */
const winBtn = (name: string, label: string, d: string, run: () => unknown) => h('button', { type: 'button', class: 'wb wb-' + name, 'aria-label': label, tabindex: '-1', html: `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="${d}"/></svg>`, on: { click: () => void run() } })
const MAX = 'M.5.5h9v9h-9z', RESTORE = 'M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2'
const maxBtn = winBtn('max', 'Teljes méret', MAX, () => native.window.toggle())
const winBtns = isNative ? [h('div', { class: 'wbs' }, winBtn('min', 'Kis méret', 'M0 5h10', () => native.window.minimize()), maxBtn, winBtn('close', 'Bezárás', 'M.5.5l9 9M9.5.5l-9 9', () => native.window.close()))] : []
const top = h('header', { class: 'top', 'data-drag': '' },
  iconBtn('side', 'Lapok listája', () => toggleSide(), '', { 'aria-controls': 'side' }), status, h('span', { class: 'grow' }), undo, redo, seg,
  iconBtn('more', 'A lap műveletei', e => pageMenu(e.currentTarget as Element), '', { 'aria-haspopup': 'menu' }),
  ...(inClaude ? ['people', 'comment', 'share'].map(x => document.createElement('claude-' + x)) : []), ...winBtns)
const title = h('textarea', { class: 'title', rows: 1, placeholder: 'Névtelen', 'aria-label': 'A lap címe', spellcheck: 'false' })
const body = h('div', { class: 'body' })
const src = h('textarea', { class: 'src', 'aria-label': 'A fájl szövege', spellcheck: 'false', hidden: true })
const sheet = h('div', { class: 'sheet' }, title, body)
const main = h('main', {}, sheet, h('div', { class: 'srcw' }, src, scrollbars(src).y))
const scrim = h('div', { class: 'scrim', on: { click: () => toggleSide(false) } })
document.getElementById('app')!.append(side, scrim, h('div', { class: 'work' }, top, h('div', { class: 'mainw' }, main, scrollbars(main).y)))
initTips()

const narrow = () => matchMedia('(max-width:820px)').matches
const pref = { get: (k: string) => { try { return localStorage.getItem('lapka-' + k) } catch { return null } }, set: (k: string, v: string) => { try { localStorage.setItem('lapka-' + k, v) } catch { /* nem baj */ } }, del: (k: string) => { try { localStorage.removeItem('lapka-' + k) } catch { /* nem baj */ } } }
function toggleSide(on?: boolean) {
  const cls = narrow() ? 'side-on' : 'side-off'
  const c = document.body.classList
  c.toggle(cls, on === undefined ? undefined : narrow() ? on : !on)
  if (!narrow()) pref.set('side', c.contains('side-off') ? 'off' : 'on')
}
if (pref.get('side') === 'off') document.body.classList.add('side-off')

// ---------------------------------------------------------------- lista

const titleOf = (e: Entry): string => {
  const m = e.text.slice(0, 2000).match(/^---\n[\s\S]*?^cím:[ \t]*(.*)$/m)
  if (!m) return e.name
  const t = m[1].trim()
  if (t.startsWith('"')) try { return JSON.parse(t) || 'Névtelen' } catch { /* marad */ }
  return t || 'Névtelen'
}
function drawList() {
  const q = search.value.trim().toLocaleLowerCase('hu')
  const hits = entries.filter(e => !q || titleOf(e).toLocaleLowerCase('hu').includes(q) || e.text.replace(/data:image\/\S+/g, '').toLocaleLowerCase('hu').includes(q))
  listIn.replaceChildren(...hits.map(e => {
    const folder = e.id.includes('/') ? e.id.slice(0, e.id.lastIndexOf('/')) : ''
    return h('button', { type: 'button', class: 'pg', 'aria-current': e === cur ? 'page' : undefined, on: { click: () => void open(e) } }, h('span', { html: icon('page') }), h('span', { class: 'pg-t' }, titleOf(e)), folder ? h('small', {}, folder) : null)
  }))
  if (!hits.length) listIn.append(h('p', { class: 'empty' }, q ? 'Nincs ilyen lap.' : 'Még nincs lap. Hozz létre egyet lent.'))
  where.replaceChildren(h('span', { html: icon(store.kind === 'browser' ? 'browser' : store.kind === 'folder' ? 'folder' : store.kind === 'embed' ? 'page' : 'file') }), h('span', { class: 'where-t' }, store.label), h('span', { html: icon('chev') }))
}

// ---------------------------------------------------------------- mentés

function say(s: string, bad = false) { status.textContent = s; status.classList.toggle('bad', bad) }
function touch() {
  dirty = true
  say('Mentés…')
  clearTimeout(timer)
  timer = window.setTimeout(() => void flush(), 500)
}
const currentText = (): string => {
  if (source || !lap || !page) return src.value
  page.doc = lap.editor.getJSON() as Node
  return serialize(page)
}
/** Sorban ment, így két írás sosem ér össze. */
function flush(): Promise<void> {
  clearTimeout(timer)
  if (!dirty || !cur) return saving
  const e = cur, text = currentText(), st = store
  dirty = false
  return (saving = saving.then(async () => {
    try {
      const other = await st.changed(e)
      if (other !== null) return conflict(st, e, text, other)
      await st.write(e, text)
      pref.del('draft')
      if (!dirty && cur === e) say(st.kind === 'browser' && !(await canPersist()) ? 'Ez a böngésző nem őrzi meg a lapot' : 'Mentve', st.kind === 'browser' && !(await canPersist()))
    } catch (err) {
      if (cur === e) { dirty = true; say('Nincs mentve', true) }
      toast(`Nem sikerült menteni: ${(err as Error).message}`, [{ label: 'Újra', run: () => { dirty = true; void flush() } }])
    }
  }))
}
function conflict(st: Store, e: Entry, mine: string, theirs: string) {
  say('Nincs mentve', true)
  toast('Ezt a fájlt közben egy másik program is módosította.', [
    { label: 'Az enyém maradjon', run: () => void st.write(e, mine).then(() => { say('Mentve'); drawList() }) },
    { label: 'A másikat kérem', run: () => { e.text = theirs; dirty = false; if (cur === e) show(e); say('Mentve') } },
  ], true)
}
// Bezáráskor az utolsó fél másodperc sem veszhet el.
addEventListener('pagehide', () => { if (dirty && cur && store.kind === 'browser') pref.set('draft', JSON.stringify({ id: cur.id, text: currentText() })) })
document.addEventListener('visibilitychange', () => { if (document.hidden) void flush() })
addEventListener('beforeunload', e => { if (dirty && !isNative && (store.kind === 'folder' || store.kind === 'file')) { void flush(); e.preventDefault() } })

/** A mappát más is írhatja (Obsidian, egy AI agent). Az új és módosult lapok maguktól megjelennek. */
let looking = false
async function refresh() {
  const st = store, e = cur
  if (looking || dirty || document.hidden || (st.kind !== 'folder' && st.kind !== 'file')) return
  looking = true
  try {
    await saving
    if (st.kind === 'file') {
      const t = e && await st.changed(e)
      if (t !== null && e && cur === e && !dirty) { e.text = t!; show(e); drawList(); toast('A fájl máshol módosult, betöltöttem az új változatot.') }
      return
    }
    const was = entries.map(x => x.id + x.time).join('|'), text = e?.text
    const l = await st.list()
    if (store !== st || dirty) return
    // Közben létrehozott lap ne tűnjön el a listából.
    if (l.map(x => x.id + x.time).join('|') === was) return
    entries = l
    if (cur && !l.includes(cur)) { toast(`„${titleOf(cur)}” fájlját máshol törölték vagy átnevezték.`); cur = null; if (l[0]) await open(l[0]); else blankView() }
    else if (cur && cur === e && cur.text !== text) { show(cur); toast('A lap máshol módosult, betöltöttem az új változatot.') }
    else if (!cur && l[0]) await open(l[0])
    drawList()
  } catch { /* a mappa épp nem elérhető, legközelebb újra próbálja */ } finally { looking = false }
}
addEventListener('focus', () => void refresh())
setInterval(() => void refresh(), 3000)

// ---------------------------------------------------------------- lap megnyitása

function growTitle() { title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px' }
new ResizeObserver(growTitle).observe(sheet)

function show(e: Entry) {
  lap?.destroy()
  lap = null
  page = null
  let err = ''
  if (!source) {
    try { const p = parse(e.text, e.name); checkDoc(p.doc); page = p } catch (x) { err = (x as Error).message }
  }
  const raw = source || !page
  src.hidden = !raw
  sheet.hidden = raw
  src.value = raw ? e.text : ''
  src.readOnly = !!err
  undo.disabled = redo.disabled = raw
  seg.querySelectorAll('input').forEach((r, i) => { r.checked = !!i === raw })
  if (err) toast(`Ez a fájl csak szövegként nyitható meg. ${err}`)
  if (page) {
    title.value = page.title
    sheet.classList.toggle('wide', page.wide)
    lap = createLap(body, page.doc, store, touch, () => title.focus())
    growTitle()
  }
  document.title = `${titleOf(e)} · Cobble`
}
async function open(e: Entry, focus = false) {
  if (narrow()) toggleSide(false)
  if (e === cur && lap) return
  await flush()
  closePopover()
  cur = e
  source = false
  show(e)
  main.scrollTop = 0
  say('Mentve')
  drawList()
  if (store.kind === 'browser') pref.set('last', e.id)
  if (focus) title.focus()
}
async function setSource(on: boolean) {
  if (!cur || source === on) return
  const text = dirty ? currentText() : cur.text
  if (!on) try { checkDoc(parse(text, cur.name).doc) } catch (x) { seg.querySelectorAll('input')[1].checked = true; return toast(`Így nem jeleníthető meg: ${(x as Error).message}`) }
  if (dirty) await flush()
  source = on
  cur.text = text
  show(cur)
  main.scrollTop = 0
}
/** Azonnal vált, így a gyors gépelés első betűi sem vesznek el. */
function focusDoc() { const e = lap?.editor; if (e) { e.commands.setTextSelection(1); e.view.focus() } }
title.addEventListener('input', () => { title.value = title.value.replace(/\n/g, ' '); if (page) page.title = title.value; growTitle(); touch() })
title.addEventListener('keydown', e => {
  if (e.key === 'Enter' || (e.key === 'ArrowDown' && title.selectionEnd === title.value.length)) { e.preventDefault(); focusDoc() }
})
title.addEventListener('blur', () => {
  const e = cur, st = store
  if (!e || !page || st.kind === 'file') return
  const want = page.title
  void flush().then(() => (saving = saving.then(async () => {
    // Csak akkor nevezi át a fájlt, ha a cím tényleg más lett.
    if (fileName(want) !== e.name.replace(/ \d+$/, '') && fileName(want) !== e.name) await st.rename(e, want).catch(x => toast(`A fájl nem nevezhető át: ${x.message}`))
    entries.sort((a, b) => a.id.includes('/') || b.id.includes('/') ? a.id.localeCompare(b.id, 'hu', { numeric: true }) : titleOf(a).localeCompare(titleOf(b), 'hu', { numeric: true }))
    drawList()
  })))
})
src.addEventListener('input', touch)

// ---------------------------------------------------------------- műveletek

const blank = (t: string) => serialize({ title: t, wide: false, extra: [], doc: { type: 'doc', content: [{ type: 'paragraph' }] } })
async function newPage(name = '', text = blank('')) {
  ;(document.activeElement as HTMLElement | null)?.blur()
  try {
    if (store.kind === 'file' || store.kind === 'embed') await use(await home(), false)
    await flush()
    const e = await store.create(name, text)
    entries.push(e)
    search.value = ''
    await open(e, !name)
    return e
  } catch (x) { toast(`Nem sikerült létrehozni a lapot: ${(x as Error).message}`) }
}
const blankView = () => { lap?.destroy(); lap = null; page = null; sheet.hidden = src.hidden = true; say('') }
/** Ahová új lap kerülhet, ha a mostani helyre nem. */
const home = async (): Promise<Store> => (isNative ? new FolderStore(await native.home()) : browser)
async function use(s: Store, openFirst = true): Promise<boolean> {
  await flush()
  try { const l = await s.list(); store = s; entries = l } catch (x) { toast(`Nem nyitható meg: ${(x as Error).message}`); return false }
  cur = null
  search.value = ''
  if (openFirst) {
    const e = entries.find(x => s.kind === 'browser' && x.id === pref.get('last')) ?? entries[0]
    if (e) await open(e)
    else blankView()
  }
  drawList()
  return true
}
async function removePage() {
  const e = cur
  if (!e) return
  try {
    clearTimeout(timer); dirty = false
    await saving
    const st = store, i = entries.indexOf(e)
    await st.remove(e)
    entries.splice(i, 1)
    cur = null
    const next = entries[Math.min(i, entries.length - 1)]
    if (next) await open(next); else { blankView(); drawList() }
    toast(`„${titleOf(e)}” törölve.`, [{ label: 'Visszavonás', run: () => { if (store === st) void newPage(e.name, e.text) } }])
  } catch (x) { toast((x as Error).message) }
}

/** A letöltött fájl önmagában is teljes: a mappában külön tárolt képek belekerülnek. */
async function fullText(e: Entry): Promise<string> {
  if (store.kind !== 'folder') return e.text
  const p = parse(e.text, e.name)
  const walk = async (n: Node): Promise<void> => { if (n.type === 'image') n.attrs!.src = await embedFor(store, n.attrs!.src); for (const c of n.content ?? []) await walk(c) }
  await walk(p.doc)
  return serialize(p)
}
async function download(name: string, data: string | Blob) {
  if (isNative) {
    try { await native.saveAs(name, typeof data === 'string' ? new Blob([data]) : data) } catch (x) { toast(`Nem sikerült menteni: ${x}`) }
    return
  }
  if (inClaude) {
    const d = await w.claude.use('downloads')
    if (!d) return toast('Itt nem lehet letölteni. A „Szöveg másolása” működik.')
    try { await d.save({ filename: name, data }) } catch (x) { if ((x as any)?.code !== 'declined') toast('A letöltés nem sikerült.') }
    return
  }
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: 'text/plain;charset=utf-8' }) : data)
  const a = h('a', { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
async function saveAs(kind: 'cobble' | 'md' | 'all') {
  await flush(); await saving
  if (kind === 'all') return download('Cobble.zip', zip(await Promise.all(entries.map(async e => ({ name: (store.kind === 'folder' ? e.id.replace(OURS, '') : e.name) + EXT, data: await fullText(e) })))))
  if (!cur) return
  const name = fileName(titleOf(cur)), text = await fullText(cur)
  if (kind === 'md') return download(name + '.md', text)
  // A Claude-ban futó oldal csak ismert fájltípust adhat le, ezért ott csomagolva jön.
  return inClaude ? download(name + '.zip', zip([{ name: name + EXT, data: text }])) : download(name + EXT, text)
}

function pageMenu(a: Element) {
  const on = !!cur
  openMenu(a, [
    !!page && { label: 'Széles lap', icon: 'wide', checked: page.wide, run: () => { page!.wide = !page!.wide; sheet.classList.toggle('wide', page!.wide); touch() } },
    !!page && 'sep',
    { label: 'Letöltés .cobble fájlként', hint: inClaude ? '.zip-ben' : '', icon: 'save', disabled: !on, run: () => void saveAs('cobble') },
    { label: 'Letöltés .md fájlként', hint: 'Obsidianhoz', icon: 'save', disabled: !on, run: () => void saveAs('md') },
    { label: 'Minden lap letöltése', hint: '.zip', icon: 'save', disabled: !entries.length, run: () => void saveAs('all') },
    { label: 'Szöveg másolása', icon: 'copy', disabled: !on, run: () => void copyText(dirty ? currentText() : cur!.text) },
    'sep',
    { label: 'Lap törlése', icon: 'trash', danger: true, disabled: !on || store.kind === 'file' || store.kind === 'embed', run: () => void removePage() },
  ])
}

const picker = h('input', { type: 'file', accept: '.cobble,.lapka,.md,.markdown,.txt', multiple: true, hidden: true, on: { change: () => { void importFiles([...(picker.files ?? [])]); picker.value = '' } } })
document.body.append(picker)
async function importFiles(files: File[]) {
  for (const f of files) {
    const name = f.name.replace(/\.[^.]+$/, '')
    let text = await f.text()
    try { const p = parse(text, name); checkDoc(p.doc); if (!/^---\n[\s\S]*?^(cobble|lapka):/m.test(text)) text = serialize(p) } catch (x) { toast(`${f.name}: ${(x as Error).message}`); continue }
    await newPage(name, text)
  }
}
async function openFile() {
  if (!canFiles) return picker.click()
  try {
    if (isNative) { const f = await native.pickFile(); return void (f && await openHandle(f)) }
    const [x] = await w.showOpenFilePicker({ types: [{ description: 'Cobble', accept: { 'text/x-cobble': [EXT, '.lapka'] } }, { description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown', '.txt'] } }] })
    await openHandle(x)
  } catch (e) { if ((e as Error).name !== 'AbortError') toast(`Nem nyitható meg: ${(e as Error).message}`) }
}
async function openHandle(x: FileSystemFileHandle) {
  // Más formátumból másolat készül, hogy az eredeti fájl ne változzon.
  if (OURS.test(x.name)) await use(new FileStore(x)); else await importFiles([await x.getFile()])
}
async function openFolder(saved?: FileSystemDirectoryHandle) {
  try {
    if (isNative) { const n = await native.pickFolder(); return void (n && await use(new FolderStore(n))) }
    const d = saved ?? (await w.showDirectoryPicker({ mode: 'readwrite', id: 'cobble' }))
    if (saved && (await (d as any).requestPermission({ mode: 'readwrite' })) !== 'granted') return
    if (await use(new FolderStore(d))) await kv.set('folder', d)
  } catch (e) { if ((e as Error).name !== 'AbortError') toast(`A mappa nem nyitható meg: ${(e as Error).message}`) }
}
async function whereMenu(a: Element) {
  const last = canFiles && !isNative ? await kv.get<FileSystemDirectoryHandle>('folder') : undefined
  const items: MenuEntry[] = [
    !!given.length && { label: 'Kapott lapok', icon: 'page', checked: store.kind === 'embed', run: () => { if (store.kind !== 'embed') void use(new EmbedStore(given, browser)) } },
    isNative ? store.kind !== 'folder' && { label: 'Saját lapok', icon: 'folder', run: () => void home().then(x => use(x)) }
      : { label: 'Ebben a böngészőben', icon: 'browser', checked: store.kind === 'browser', run: () => { if (store.kind !== 'browser') void use(browser) } },
    (store.kind === 'folder' || store.kind === 'file') && { label: store.label, icon: store.kind === 'folder' ? 'folder' : 'file', checked: true, run: () => {} },
    last && !(store.kind === 'folder' && store.label === last.name) && { label: last.name, hint: 'legutóbbi', icon: 'folder', run: () => void openFolder(last) },
    'sep',
    { label: 'Fájl megnyitása', icon: 'open', run: () => void openFile() },
    canFiles && { label: 'Mappa megnyitása', icon: 'folder', run: () => void openFolder() },
  ]
  openMenu(a, items)
}

document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return
  if (e.key === 's') { e.preventDefault(); void flush().then(() => { if (!dirty && cur) toast(store.kind === 'browser' ? 'Mentve ebben a böngészőben.' : 'Mentve a fájlba.') }) }
  if (e.key === 'o') { e.preventDefault(); void openFile() }
})
// Lapfájlok az ablakra húzva; a képeket a szerkesztő kezeli.
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() })
addEventListener('drop', e => {
  const f = [...(e.dataTransfer?.files ?? [])]
  if (!f.length) return
  e.preventDefault()
  const docs = f.filter(x => /\.(cobble|lapka|md|markdown|txt)$/i.test(x.name))
  if (docs.length) void importFiles(docs)
})

// ---------------------------------------------------------------- indulás

async function startNative() {
  document.documentElement.classList.add('exe')
  // A fejléc üres részénél fogva húzható az ablak, dupla kattintásra teljes méretű lesz.
  document.addEventListener('mousedown', e => {
    const t = e.target as Element
    if (e.button || !t.closest('[data-drag]') || t.closest('button,label,input')) return
    e.preventDefault(); closePopover(); (document.activeElement as HTMLElement | null)?.blur()
    void (e.detail === 2 ? native.window.toggle() : native.window.drag())
  })
  void native.window.onMaximized(on => {
    document.documentElement.classList.toggle('max', on)
    maxBtn.setAttribute('aria-label', on ? 'Előző méret' : 'Teljes méret'); maxBtn.querySelector('path')!.setAttribute('d', on ? RESTORE : MAX)
  })
  document.addEventListener('click', e => { const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]'); if (a && !a.closest('.doc')) { e.preventDefault(); void native.openUrl(a.href) } })
  await native.onOpenFile(f => void openHandle(f))
  await native.onClose(async () => { await flush(); await saving })
  const dir = new FolderStore(await native.home()), file = await native.launchFile()
  if (file) return openHandle(file)
  if (!(await dir.list()).length && !pref.get('seen')) { await dir.create('Kirándulás a Pilisbe', TOUR); await dir.create('A .cobble fájl belülről', FORMAT) }
  pref.set('seen', '1')
  await use(dir)
}
async function start() {
  if (isNative) return startNative()
  await browser.list()
  if (given.length) return void (await use(new EmbedStore(given, browser)))
  if (!pref.get('seen') && !(await kv.get('seen'))) {
    if (!(await browser.list()).length) { await browser.create('Kirándulás a Pilisbe', TOUR); await browser.create('A .cobble fájl belülről', FORMAT) }
    pref.set('seen', '1')
    void kv.set('seen', true)
    const first = (await browser.list()).find(e => e.text === TOUR)
    if (first) pref.set('last', first.id)
  }
  // Az átnevezés előtti mintalapok az új néven jelennek meg, ha senki nem írt beléjük.
  for (const e of await browser.list()) for (const t of [TOUR, FORMAT]) {
    if (e.text !== t.replaceAll('cobble', 'lapka')) continue
    await browser.write(e, t)
    if (t === FORMAT) await browser.rename(e, 'A .cobble fájl belülről')
  }
  const draft = pref.get('draft')
  if (draft) try { const d = JSON.parse(draft), e = (await browser.list()).find(x => x.id === d.id); if (e) await browser.write(e, d.text); pref.del('draft') } catch { /* hibás vázlat */ }
  let launched = false
  w.launchQueue?.setConsumer(async (p: any) => { if (p.files?.length) { launched = true; await openHandle(p.files[0]) } })
  // Ha egy .cobble fájlra kattintva indult, az a fájl nyílik meg.
  if (w.launchQueue) await new Promise(r => setTimeout(r, 60))
  if (!launched) await use(browser)
}
start().catch(x => toast(`Nem sikerült elindulni: ${(x as Error)?.message ?? x}`, [], true))
if (!inClaude && !isNative && !given.length && 'serviceWorker' in navigator && import.meta.env.PROD && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(() => {})
