// Hol vannak a lapok? Három tár van, ugyanazzal a felülettel. A későbbi .exe egy negyedik lesz (Tauri fájlrendszer).

import type { Images } from './editor.ts'

export interface Entry { id: string; name: string; text: string; time: number }
export interface Store extends Images {
  kind: 'browser' | 'folder' | 'file' | 'embed'
  label: string
  list(): Promise<Entry[]>
  create(name: string, text: string): Promise<Entry>
  write(e: Entry, text: string): Promise<void>
  rename(e: Entry, name: string): Promise<void>
  remove(e: Entry): Promise<void>
  /** Ha a fájlt közben más program módosította, az új szövege; különben null. */
  changed(e: Entry): Promise<string | null>
}

export const EXT = '.cobble'
/** A program régi neve Lapka volt; az akkori fájlok is megnyílnak. */
export const OURS = /\.(cobble|lapka)$/i
export const fileName = (title: string): string =>
  title.normalize('NFC').replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 80).trim() || 'Névtelen'
const unique = (name: string, used: (n: string) => boolean) => { let n = name; for (let i = 2; used(n.toLocaleLowerCase('hu')); i++) n = `${name} ${i}`; return n }

// ---------------------------------------------------------------- IndexedDB

const db = new Promise<IDBDatabase | null>(ok => {
  try {
    // A tárhely neve szándékosan a régi, hogy az átnevezés előtti lapok is megmaradjanak.
    const r = indexedDB.open('lapka', 1)
    r.onupgradeneeded = () => { r.result.createObjectStore('pages', { keyPath: 'id' }); r.result.createObjectStore('kv') }
    r.onsuccess = () => ok(r.result)
    r.onerror = r.onblocked = () => ok(null)
  } catch { ok(null) }
})
const req = async <T>(name: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> => {
  const d = await db
  if (!d) return undefined
  return new Promise((ok, no) => { const tx = d.transaction(name, mode), r = fn(tx.objectStore(name)); tx.oncomplete = () => ok(r.result); tx.onerror = tx.onabort = () => no(tx.error ?? new Error('A böngésző tárhelye nem írható.')) })
}
export const kv = { get: <T>(k: string) => req<T>('kv', 'readonly', s => s.get(k)).catch(() => undefined), set: (k: string, v: unknown) => req('kv', 'readwrite', s => s.put(v, k)).catch(() => undefined) }
export const canPersist = async () => !!(await db)

// ---------------------------------------------------------------- képek

const MAX = 2000
/** A szövegbe ágyazott kép mérete számít, ezért a nagy fotókat kicsinyíti. */
async function toDataUrl(f: Blob): Promise<string> {
  let b = f
  if (f.size > 600_000 && /^image\/(png|jpeg|webp)$/.test(f.type)) {
    const bmp = await createImageBitmap(f), k = Math.min(1, MAX / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const small = await new Promise<Blob | null>(r => c.toBlob(r, 'image/webp', 0.86))
    if (small && small.size < f.size) b = small
  }
  return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(b) })
}
const embedded: Images = { url: async s => (/^(data:image\/|https?:)/i.test(s) ? s : null), save: toDataUrl }

// ---------------------------------------------------------------- 1. a böngésző tárhelye

export class BrowserStore implements Store {
  kind = 'browser' as const
  label = 'Ebben a böngészőben'
  private all: Entry[] = []
  url = embedded.url
  save = embedded.save
  async list() { this.all = ((await req<Entry[]>('pages', 'readonly', s => s.getAll()).catch(() => undefined)) ?? this.all).sort((a, b) => a.name.localeCompare(b.name, 'hu', { numeric: true })); return [...this.all] }
  private put(e: Entry) { return req('pages', 'readwrite', s => s.put({ ...e })) }
  async create(name: string, text: string) {
    const e: Entry = { id: crypto.randomUUID?.() ?? String(Date.now() + Math.random()), name: unique(fileName(name), n => this.all.some(x => x.name.toLocaleLowerCase('hu') === n)), text, time: Date.now() }
    this.all.push(e)
    await this.put(e)
    return e
  }
  async write(e: Entry, text: string) { e.text = text; e.time = Date.now(); await this.put(e) }
  async rename(e: Entry, name: string) { e.name = unique(fileName(name), n => this.all.some(x => x !== e && x.name.toLocaleLowerCase('hu') === n)); await this.put(e) }
  async remove(e: Entry) { this.all = this.all.filter(x => x !== e); await req('pages', 'readwrite', s => s.delete(e.id)) }
  async changed() { return null }
}

// ---------------------------------------------------------------- 2. valódi mappa a gépen

type Dir = FileSystemDirectoryHandle
const IMG_DIR = 'képek'
export class FolderStore implements Store {
  kind = 'folder' as const
  label: string
  private files = new Map<Entry, { dir: Dir; path: string[]; h: FileSystemFileHandle }>()
  private urls = new Map<string, string>()
  private root: Dir
  constructor(root: Dir) { this.root = root; this.label = root.name }

  async list() {
    // Újraolvasáskor a változatlan lapok ugyanazok az objektumok maradnak.
    const old = new Map([...this.files.keys()].map(e => [e.id, e]))
    const next: typeof this.files = new Map(), out: Entry[] = []
    const walk = async (dir: Dir, path: string[]) => {
      for await (const [n, h] of (dir as any).entries() as AsyncIterable<[string, FileSystemHandle]>) {
        if (out.length >= 1000 || n.startsWith('.') || n === 'node_modules') continue
        if (h.kind === 'directory') { if (path.length < 4) await walk(h as Dir, [...path, n]) }
        else if (OURS.test(n)) {
          const f = await (h as FileSystemFileHandle).getFile(), id = [...path, n].join('/')
          const e = old.get(id) ?? { id, name: n.replace(OURS, ''), text: '', time: -1 }
          if (e.time !== f.lastModified) { e.text = await f.text(); e.time = f.lastModified }
          next.set(e, { dir, path, h: h as FileSystemFileHandle })
          out.push(e)
        }
      }
    }
    await walk(this.root, [])
    for (const [e, f] of this.files) if (!old.has(e.id)) next.set(e, f) // ami olvasás közben jött létre
    this.files = next
    return out.sort((a, b) => a.id.localeCompare(b.id, 'hu', { numeric: true }))
  }
  private async has(dir: Dir, n: string) { try { await dir.getFileHandle(n); return true } catch (e) { return (e as DOMException).name === 'TypeMismatchError' } }
  private async free(dir: Dir, name: string, ext = EXT) { let n = name; for (let i = 2; await this.has(dir, n + ext); i++) n = `${name} ${i}`; return n }
  private async put(e: Entry, text: string) {
    const f = this.files.get(e)!, w = await f.h.createWritable()
    await w.write(text); await w.close()
    e.text = text
    e.time = (await f.h.getFile()).lastModified
  }
  async create(name: string, text: string) {
    const n = await this.free(this.root, fileName(name)), h = await this.root.getFileHandle(n + EXT, { create: true })
    const e: Entry = { id: n + EXT, name: n, text, time: 0 }
    this.files.set(e, { dir: this.root, path: [], h })
    await this.put(e, text)
    return e
  }
  write(e: Entry, text: string) { return this.put(e, text) }
  async rename(e: Entry, name: string) {
    const f = this.files.get(e)!, want = fileName(name)
    if (want === e.name) return
    // Előbb elkészül az új fájl, csak utána tűnik el a régi.
    const sameFile = want.toLocaleLowerCase('hu') === e.name.toLocaleLowerCase('hu')
    if (sameFile) return
    const n = await this.free(f.dir, want), old = f.h.name, h = await f.dir.getFileHandle(n + EXT, { create: true })
    f.h = h
    await this.put(e, e.text)
    e.name = n
    e.id = [...f.path, n + EXT].join('/')
    await f.dir.removeEntry(old)
  }
  async remove(e: Entry) { const f = this.files.get(e)!; await f.dir.removeEntry(f.h.name); this.files.delete(e) }
  async changed(e: Entry) { const f = await this.files.get(e)!.h.getFile(); if (f.lastModified === e.time) return null; e.time = f.lastModified; const t = await f.text(); return t === e.text ? null : t }

  async save(f: File) {
    const dir = await this.root.getDirectoryHandle(IMG_DIR, { create: true })
    const ext = '.' + ({ 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' }[f.type] ?? f.type.slice(6)), base = fileName(f.name.replace(/\.[^.]+$/, '')).replace(/^image$/, 'kép')
    const n = (await this.free(dir, base, ext)) + ext, w = await (await dir.getFileHandle(n, { create: true })).createWritable()
    await w.write(f); await w.close()
    return `${IMG_DIR}/${n}`
  }
  /** A kép útja a mappa gyökeréhez képest értendő. */
  async file(src: string): Promise<File | null> {
    try {
      const p = src.split('/').filter(x => x && x !== '.')
      if (p.includes('..')) return null
      let d = this.root
      for (const x of p.slice(0, -1)) d = await d.getDirectoryHandle(x)
      return await (await d.getFileHandle(p[p.length - 1])).getFile()
    } catch { return null }
  }
  async url(src: string) {
    if (/^(data:|https?:)/i.test(src)) return embedded.url(src)
    if (!this.urls.has(src)) { const f = await this.file(src); if (!f) return null; this.urls.set(src, URL.createObjectURL(f)) }
    return this.urls.get(src)!
  }
}
/** Mappából letöltéskor a külön képek bekerülnek a fájlba, így az magában is teljes. */
export async function embedFor(store: Store, src: string): Promise<string> {
  if (!(store instanceof FolderStore) || /^(data:|https?:)/i.test(src)) return src
  const f = await store.file(src)
  return f ? toDataUrl(f) : src
}

// ---------------------------------------------------------------- 3. egyetlen megnyitott fájl

export class FileStore implements Store {
  kind = 'file' as const
  label: string
  url = embedded.url
  save = embedded.save
  private h: FileSystemFileHandle
  constructor(h: FileSystemFileHandle) { this.h = h; this.label = h.name }
  async list() { const f = await this.h.getFile(); return [{ id: this.h.name, name: this.h.name.replace(/\.[^.]+$/, ''), text: await f.text(), time: f.lastModified }] }
  async create(): Promise<Entry> { throw new Error('Egy megnyitott fájl mellé nem hozható létre új lap.') }
  async write(e: Entry, text: string) {
    const h = this.h as any
    if ((await h.queryPermission?.({ mode: 'readwrite' })) === 'prompt' && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Nincs engedély a fájl írására.')
    const w = await this.h.createWritable()
    await w.write(text); await w.close()
    e.text = text
    e.time = (await this.h.getFile()).lastModified
  }
  async rename() { /* a fájl neve marad, csak a cím változik */ }
  async remove() { throw new Error('A megnyitott fájlt a Fájlkezelőben tudod törölni.') }
  async changed(e: Entry) { const f = await this.h.getFile(); if (f.lastModified === e.time) return null; e.time = f.lastModified; const t = await f.text(); return t === e.text ? null : t }
}

// ---------------------------------------------------------------- 4. az oldalba tett lapok

/** Amikor Claude ad át lapokat: a szöveg az oldalban van, a módosítások ebben a böngészőben maradnak. */
export class EmbedStore implements Store {
  kind = 'embed' as const
  label = 'Kapott lapok'
  url = embedded.url
  save = embedded.save
  private docs: { name: string; text: string }[]
  private keep: Store
  constructor(docs: { name: string; text: string }[], keep: Store) { this.docs = docs; this.keep = keep }
  async list() {
    const out: Entry[] = []
    for (const [i, d] of this.docs.entries()) {
      const mine = await kv.get<{ base: string; text: string }>('embed:' + d.name)
      if (mine && mine.base !== d.text) {
        // Új változat érkezett. Ha a régibe beleírtak, az külön lapként megmarad.
        if (mine.text !== mine.base) await this.keep.create(`${d.name} (saját módosításaim)`, mine.text)
        await kv.set('embed:' + d.name, { base: d.text, text: d.text })
      }
      out.push({ id: `embed-${i}`, name: d.name, text: mine && mine.base === d.text ? mine.text : d.text, time: 0 })
    }
    return out
  }
  async create(): Promise<Entry> { throw new Error('Ide nem hozható létre új lap.') }
  async write(e: Entry, text: string) { e.text = text; await kv.set('embed:' + e.name, { base: this.docs[+e.id.slice(6)].text, text }) }
  async rename() { /* csak a cím változik */ }
  async remove() { throw new Error('A kapott lapot itt nem lehet törölni.') }
  async changed() { return null }
}

// ---------------------------------------------------------------- ZIP (tömörítés nélkül)

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
export function zip(files: { name: string; data: string }[]): Blob {
  const enc = new TextEncoder(), parts: Uint8Array<ArrayBuffer>[] = [], dir: Uint8Array<ArrayBuffer>[] = []
  const now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  let at = 0
  const head = (fields: [number, number][]) => { const v = new DataView(new ArrayBuffer(fields.reduce((a, f) => a + f[0], 0))); let o = 0; for (const [n, x] of fields) { n === 2 ? v.setUint16(o, x, true) : v.setUint32(o, x, true); o += n } return new Uint8Array(v.buffer) }
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.data)
    let c = 0xffffffff
    for (const b of data) c = CRC[(c ^ b) & 255] ^ (c >>> 8)
    const common: [number, number][] = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, (c ^ 0xffffffff) >>> 0], [4, data.length], [4, data.length], [2, name.length], [2, 0]]
    const local = head([[4, 0x04034b50], ...common])
    parts.push(local, name, data)
    dir.push(head([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), name)
    at += local.length + name.length + data.length
  }
  const size = dir.reduce((a, b) => a + b.length, 0)
  return new Blob([...parts, ...dir, head([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]])], { type: 'application/zip' })
}
