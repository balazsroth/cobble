// Az exe és a felület közti híd. A Windows-fájlok ugyanúgy viselkednek, mint a böngésző mappái, ezért a FolderStore és a FileStore változatlan.
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'

export const isNative = isTauri()
const base = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p
const join = (dir: string, n: string) => dir.replace(/[\\/]$/, '') + (dir.includes('\\') ? '\\' : '/') + n
const missing = () => new DOMException('Nincs ilyen fájl.', 'NotFoundError')
interface Stat { time: number; dir: boolean }
const stat = (path: string) => invoke<Stat | null>('stat', { path })
const read = (path: string) => invoke<ArrayBuffer>('read', { path })
const write = (path: string, data: Uint8Array) => invoke<void>('write', data, { headers: { path: encodeURIComponent(path) } })

class NativeFile {
  kind = 'file' as const
  path: string
  name: string
  constructor(path: string) { this.path = path; this.name = base(path) }
  async getFile(): Promise<File> {
    const s = await stat(this.path)
    if (!s) throw missing()
    // A lapok szövegét csak akkor olvassa be, ha tényleg kell, így a mappa figyelése gyors marad.
    if (/\.(cobble|lapka)$/i.test(this.name)) return { name: this.name, lastModified: s.time, text: async () => new TextDecoder().decode(await read(this.path)) } as File
    const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }[this.name.split('.').pop()!.toLowerCase()] ?? ''
    return new File([await read(this.path)], this.name, { lastModified: s.time, type })
  }
  async createWritable() {
    let data = new Uint8Array()
    return {
      write: async (d: string | Blob) => { data = typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(await d.arrayBuffer()) },
      close: () => write(this.path, data),
    }
  }
}
class NativeDir {
  kind = 'directory' as const
  path: string
  name: string
  constructor(path: string) { this.path = path; this.name = base(path) }
  async *entries(): AsyncGenerator<[string, NativeFile | NativeDir]> {
    for (const e of await invoke<{ name: string; dir: boolean }[]>('list', { path: this.path })) yield [e.name, e.dir ? new NativeDir(join(this.path, e.name)) : new NativeFile(join(this.path, e.name))]
  }
  async getFileHandle(n: string, o: { create?: boolean } = {}) {
    const p = join(this.path, n), s = await stat(p)
    if (s?.dir) throw new DOMException('Ez mappa.', 'TypeMismatchError')
    if (!s) { if (!o.create) throw missing(); await write(p, new Uint8Array()) }
    return new NativeFile(p)
  }
  async getDirectoryHandle(n: string, o: { create?: boolean } = {}) {
    const p = join(this.path, n)
    if (!(await stat(p))) { if (!o.create) throw missing(); await invoke('make_dir', { path: p }) }
    return new NativeDir(p)
  }
  /** A törölt fájl a Lomtárba kerül. */
  removeEntry(n: string) { return invoke<void>('remove', { path: join(this.path, n) }) }
}
const asDir = (p: string) => new NativeDir(p) as unknown as FileSystemDirectoryHandle
const asFile = (p: string) => new NativeFile(p) as unknown as FileSystemFileHandle

export const native = {
  /** A legutóbbi mappa, első indításkor a Dokumentumok/Cobble. */
  home: async () => asDir(await invoke<string>('home')),
  launchFile: async () => { const p = await invoke<string | null>('launch_file'); return p ? asFile(p) : null },
  pickFile: async () => { const p = await invoke<string | null>('pick_file'); return p ? asFile(p) : null },
  pickFolder: async () => { const p = await invoke<string | null>('pick_folder'); return p ? asDir(p) : null },
  saveAs: async (name: string, data: Blob) => invoke<boolean>('save_as', new Uint8Array(await data.arrayBuffer()), { headers: { name: encodeURIComponent(name) } }),
  openUrl: (url: string) => invoke<void>('open_url', { url }),
  /** Ha már fut az app, és egy másik fájlra kattintanak duplán. */
  onOpenFile: (f: (h: FileSystemFileHandle) => void) => listen<string>('open-file', e => f(asFile(e.payload))),
  onClose: (f: () => Promise<void>) => getCurrentWindow().onCloseRequested(f),
  /** Az ablaknak nincs Windows-kerete, a fejlécét az app rajzolja. */
  window: {
    minimize: () => getCurrentWindow().minimize(),
    toggle: () => getCurrentWindow().toggleMaximize(),
    close: () => getCurrentWindow().close(),
    drag: () => getCurrentWindow().startDragging(),
    onMaximized: async (f: (on: boolean) => void) => { const t = getCurrentWindow(), g = async () => f(await t.isMaximized()); await t.onResized(() => void g()); await g() },
  },
}
