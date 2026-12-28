// A .cobble formátum olvasása és írása.
// A formátum Markdown, ezért a fájl bármelyik szövegszerkesztőben olvasható. Leírás: FORMATUM.md

import { SUM_NAMES, TYPE_NAMES, toDate, type Col, type ColType, type Filter, type Op, type Sum, type Table } from './table-model.ts'

export interface Mark { type: string; attrs?: Record<string, any> }
export interface Node { type: string; attrs?: Record<string, any>; content?: Node[]; text?: string; marks?: Mark[] }
export interface Page { title: string; wide: boolean; extra: string[]; doc: Node }

/** A fejléc első sora a formátum száma. A program régi neve, a `lapka:` is érvényes. */
export const VERSION = 1
export const COLORS = ['szürke', 'kék', 'zöld', 'sárga', 'piros'] as const
export type Color = (typeof COLORS)[number]

// ---------------------------------------------------------------- sorokon belüli formázás

type Set1 = Record<string, any> // jelnév → true, link → cím
const TOKENS: Record<string, string> = { bold: '**', italic: '*', strike: '~~', highlight: '==' }
const PUNCT = /[!-/:-@[-`{-~]/

export function safeHref(h: string): string | null {
  const s = h.trim()
  if (/^(https?:|mailto:|tel:)/i.test(s)) return s
  return /^[a-z][a-z0-9+.-]*:/i.test(s) || !s ? null : s
}
export const safeSrc = (s: string): boolean => /^(https?:\/\/|data:image\/)/i.test(s) || !/^[a-z][a-z0-9+.-]*:/i.test(s)
const encUrl = (u: string) => u.replace(/[\s()<>\\]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase())

/** Egy bekezdés sorai; a sortörés új sor lesz. */
function inlineLines(content: Node[] = []): string[] {
  const lines: { ch: string; m: Set1 }[][] = [[]]
  for (const n of content) {
    if (n.type === 'hardBreak') { lines.push([]); continue }
    const m: Set1 = {}
    for (const k of n.marks ?? []) {
      if (k.type === 'link') { const h = safeHref(k.attrs?.href ?? ''); if (h) m.link = encUrl(h) }
      else m[k.type] = true
    }
    for (const part of (n.text ?? '').split(/(\n)/)) {
      if (part === '\n') lines.push([])
      else for (const ch of part) lines[lines.length - 1].push({ ch, m: { ...m } })
    }
  }
  return lines.map(emitLine)
}

function emitLine(cs: { ch: string; m: Set1 }[]): string {
  while (cs.length && /\s/.test(cs[0].ch)) cs.shift()
  while (cs.length && /\s/.test(cs[cs.length - 1].ch)) cs.pop()
  // A formázás széléről kikerül a szóköz, mert a Markdown nem engedi ("** félkövér**").
  for (const k of ['link', 'bold', 'italic', 'strike', 'highlight', 'underline', 'code']) {
    for (let i = 0; i < cs.length;) {
      if (!cs[i].m[k]) { i++; continue }
      let j = i
      while (j < cs.length && cs[j].m[k] === cs[i].m[k] && (k === 'link' || cs[j].m.link === cs[i].m.link)) j++
      let a = i, b = j - 1
      while (a <= b && /\s/.test(cs[a].ch)) delete cs[a++].m[k]
      while (b >= a && /\s/.test(cs[b].ch)) delete cs[b--].m[k]
      i = j
    }
  }
  const plain = cs.map(c => c.ch).join('')
  const hasLink = plain.includes('](') || cs.some(c => c.m.link)
  let out = ''
  const open: string[] = []
  const len = (k: string, i: number) => { let j = i; while (j < cs.length && cs[j].m[k] === cs[i].m[k]) j++; return j }
  const start = (k: string) => (k === 'link' ? '[' : k === 'underline' ? '<u>' : TOKENS[k])
  let link: string | null = null
  const end = (k: string) => { if (k !== 'link') return k === 'underline' ? '</u>' : TOKENS[k]; const l = link; link = null; return `](${l})` }

  for (let i = 0; i <= cs.length; i++) {
    const m = i < cs.length ? cs[i].m : {}
    // A link határán minden formázás lezárul és újranyílik, így a jelek mindig párban maradnak.
    const edge = i > 0 && m.link !== cs[i - 1].m.link
    for (let k = open.length - 1; k >= 0; k--) {
      const key = open[k]
      if (edge || !m[key]) { out += end(key); open.splice(k, 1) }
    }
    if (i === cs.length) break
    const fresh = Object.keys(m).filter(k => k !== 'code' && !open.includes(k) && (k in TOKENS || k === 'link' || k === 'underline'))
    fresh.sort((a, b) => +(b === 'link') - +(a === 'link') || len(b, i) - len(a, i))
    for (const k of fresh) { if (k === 'link') link = m.link; out += start(k); open.push(k) }
    if (m.code) {
      const j = len('code', i)
      const t = cs.slice(i, j).map(c => c.ch).join('')
      const run = Math.max(0, ...(t.match(/`+/g) ?? []).map(x => x.length))
      const f = '`'.repeat(run + 1)
      out += run ? `${f} ${t} ${f}` : f + t + f
      i = j - 1
      continue
    }
    const c = cs[i].ch, nx = cs[i + 1]?.ch ?? '', pv = cs[i - 1]?.ch ?? ''
    const esc =
      c === '\\' || c === '*' || c === '`' ||
      (c === '!' && ((m.link && out.endsWith('[')) || cs[i + 1]?.m.link !== m.link)) ||
      ((c === '[' || c === ']') && hasLink) ||
      ((c === '~' || c === '=') && (nx === c || pv === c || m.strike || m.highlight || cs[i + 1]?.m.strike || cs[i + 1]?.m.highlight || out.endsWith(c))) ||
      (c === '_' && !(/[\p{L}\p{N}]/u.test(pv) && /[\p{L}\p{N}]/u.test(nx))) ||
      (c === '<' && /[a-z/!]/i.test(nx))
    out += esc ? '\\' + c : c
  }
  return out
}

const LINE_START = /^(#{1,6}(\s|$)|[-+](\s|$)|\d+[.)](\s|$)|>|~~~|-{3,}\s*$|\||!\[|\[!|\[[ xX]\](\s|$)|\[[^\]]+\]:)/
/** Sor eleji különleges jel semlegesítése, hogy a sima szöveg sima szöveg maradjon. */
function guard(line: string): string {
  if (!LINE_START.test(line)) return line
  const d = line.match(/^\d+/)
  return d ? d[0] + '\\' + line.slice(d[0].length) : '\\' + line
}

function parseInline(lines: string[]): Node[] {
  const out: Node[] = []
  lines.forEach((l, i) => {
    if (i) out.push({ type: 'hardBreak' })
    out.push(...parseSpan(l.trim(), {}))
  })
  // A szomszédos, azonos formázású darabok összevonása.
  const key = (n: Node) => JSON.stringify(n.marks ?? [])
  return out.reduce<Node[]>((a, n) => {
    const p = a[a.length - 1]
    if (p && n.type === 'text' && p.type === 'text' && key(p) === key(n)) p.text! += n.text!
    else a.push(n)
    return a
  }, [])
}

const ORDER = ['link', 'bold', 'code', 'italic', 'strike', 'underline', 'highlight']
function toMarks(st: Set1): Mark[] {
  return ORDER.filter(k => st[k]).map(k => (k === 'link' ? { type: 'link', attrs: { href: st.link } } : { type: k }))
}

/** Az első, nem semlegesített előfordulás helye; a kódrészleteket átugorja. */
function findFree(s: string, tok: string, from: number, ok: (i: number) => boolean = () => true): number {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue }
    if (s[i] === '`' && tok[0] !== '`') {
      const f = s.slice(i).match(/^`+/)![0], e = closeCode(s, i + f.length, f.length)
      if (e >= 0) { i = e + f.length - 1; continue }
    }
    if (s.startsWith(tok, i) && ok(i)) return i
  }
  return -1
}
/** A legközelebbi csillagsor, ami egy dőlt (páratlan) vagy félkövér (legalább kettő) részt lezárhat. */
function hasStar(s: string, from: number, bold: boolean): boolean {
  for (let i = from; (i = findFree(s, '*', i)) >= 0;) {
    const n = s.slice(i).match(/^\*+/)![0].length
    if ((bold ? n >= 2 : n % 2 === 1) && !/\s/.test(s[i - 1] ?? ' ')) return true
    i += n
  }
  return false
}
function closeCode(s: string, from: number, n: number): number {
  const re = /`+/g
  re.lastIndex = from
  for (let m; (m = re.exec(s));) if (m[0].length === n) return m.index
  return -1
}

function parseSpan(s: string, st: Set1): Node[] {
  const out: Node[] = []
  let buf = ''
  const flush = (extra?: Set1) => {
    if (!buf) return
    const marks = toMarks({ ...st, ...extra })
    out.push(marks.length ? { type: 'text', text: buf, marks } : { type: 'text', text: buf })
    buf = ''
  }
  const word = (c?: string) => !!c && /[\p{L}\p{N}]/u.test(c)
  const space = (c?: string) => !c || /\s/.test(c)
  let i = 0
  const toggle = (k: string, tok: string, n = tok.length): boolean => {
    if (st[k]) { if (space(s[i - 1])) return false; flush(); delete st[k]; i += n; return true }
    if (space(s[i + n]) || !(tok[0] === '*' ? hasStar(s, i + n, k === 'bold') : findFree(s, tok, i + n) >= 0)) return false
    flush(); st[k] = true; i += n
    return true
  }
  while (i < s.length) {
    const c = s[i]
    if (c === '\\' && i + 1 < s.length && PUNCT.test(s[i + 1])) { buf += s[i + 1]; i += 2; continue }
    if (c === '`') {
      const f = s.slice(i).match(/^`+/)![0], e = closeCode(s, i + f.length, f.length)
      if (e >= 0) {
        flush()
        let t = s.slice(i + f.length, e)
        if (/^ .*[^ ].* $/.test(t) || (t.startsWith(' `') && t.endsWith('` '))) t = t.slice(1, -1)
        buf = t
        // A kód jel mellett más formázás nem állhat.
        const keep = { ...st }
        for (const k in st) delete st[k]
        flush({ code: true })
        Object.assign(st, keep)
        i = e + f.length
        continue
      }
      buf += f; i += f.length; continue
    }
    if (c === '*') {
      const run = s.slice(i).match(/^\*+/)![0].length
      if (run >= 3) {
        const canClose = !space(s[i - 1]), canOpen = !space(s[i + 3])
        const okB = st.bold ? canClose : canOpen && hasStar(s, i + 3, true)
        const okI = st.italic ? canClose : canOpen && (hasStar(s, i + 3, false) || hasStar(s, i + 3, true))
        if (okB && okI) { flush(); for (const k of ['bold', 'italic']) st[k] ? delete st[k] : (st[k] = true); i += 3; continue }
      }
      if (run >= 2 && toggle('bold', '**')) continue
      if ((run === 1 || st.italic) && toggle('italic', '*')) continue
    }
    if (c === '~' && s[i + 1] === '~' && toggle('strike', '~~')) continue
    if (c === '=' && s[i + 1] === '=' && toggle('highlight', '==')) continue
    if (c === '<') {
      if (s.startsWith('</u>', i) && st.underline) { flush(); delete st.underline; i += 4; continue }
      if (s.startsWith('<u>', i) && findFree(s, '</u>', i + 3) >= 0) { flush(); st.underline = true; i += 3; continue }
      const auto = s.slice(i).match(/^<(https?:\/\/[^\s<>]+)>/)
      if (auto) { flush(); buf = auto[1]; flush({ link: auto[1] }); i += auto[0].length; continue }
    }
    if (c === '_' && s[i + 1] !== '_') {
      if (st.italic === '_' ? !word(s[i + 1]) && !space(s[i - 1]) : false) { flush(); delete st.italic; i++; continue }
      if (!st.italic && !word(s[i - 1]) && !space(s[i + 1]) && findFree(s, '_', i + 1, j => !word(s[j + 1]) && !space(s[j - 1])) > i + 1) {
        flush(); st.italic = '_'; i++; continue
      }
    }
    if (c === '[' && !st.link) {
      const e = findFree(s, ']', i + 1)
      const m = e > i && s.slice(e).match(/^\]\(([^()\s]*)\)/)
      const h = m && safeHref(m[1])
      if (m && h) {
        flush(); st.link = h
        out.push(...parseSpan(s.slice(i + 1, e), st))
        delete st.link
        i = e + m[0].length
        continue
      }
    }
    buf += c; i++
  }
  flush()
  return out
}

// ---------------------------------------------------------------- táblázat

const invert = <T extends string>(o: Record<T, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k])) as Record<string, T>
const TYPES = invert<ColType>(TYPE_NAMES), SUMS = invert<Sum>(SUM_NAMES)
const cellOut = (s: string) => s.trim().replace(/[\\|<]/g, '\\$&').replace(/\r?\n/g, '<br>')
const quote = (s: string) => JSON.stringify(s).replace(/\|/g, '\\u007c').replace(/--/g, '-\\u002d').replace(/>/g, '\\u003e')

function tableOut(t: Table): string {
  const spec = t.cols.map(c => {
    let s = TYPE_NAMES[c.type]
    if (c.sum) s += `, ${SUM_NAMES[c.sum]}`
    if (c.sort) s += `, ${c.sort === 'asc' ? 'növekvő' : 'csökkenő'}`
    if (c.filter) s += `, szűrő ${c.filter.op === 'has' ? 'tartalmaz' : c.filter.op} ${quote(c.filter.value)}`
    return s
  })
  const row = (r: string[]) => `| ${r.join(' | ')} |`
  return [
    ...(spec.every(s => s === 'szöveg') ? [] : [`<!-- tábla: ${spec.join(' | ')} -->`]),
    row(t.cols.map(c => cellOut(c.name))),
    row(t.cols.map(c => (c.type === 'number' ? '---:' : '---'))),
    ...t.rows.map(r => row(t.cols.map((c, k) => (c.type === 'check' ? (r[k] === 'x' ? '[x]' : '[ ]') : cellOut(r[k] ?? ''))))),
  ].join('\n')
}

function splitRow(line: string): string[] {
  const s = line.trim().replace(/^\|/, '')
  const cells = ['']
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length && PUNCT.test(s[i + 1])) cells[cells.length - 1] += s[++i]
    else if (s[i] === '|') cells.push('')
    else if (/^<br\s*\/?>/i.test(s.slice(i, i + 6))) { cells[cells.length - 1] += '\n'; i = s.indexOf('>', i) }
    else cells[cells.length - 1] += s[i]
  }
  if (cells.length > 1 && !cells[cells.length - 1].trim()) cells.pop()
  return cells.map(c => c.trim())
}

function parseSpec(s: string, col: Col) {
  const m = s.match(/^\s*([^\s,]+)/)
  if (m && TYPES[m[1]]) col.type = TYPES[m[1]]
  const f = s.match(/,\s*szűrő\s+(=|>=|<=|tartalmaz)\s*("(?:[^"\\]|\\.)*")/)
  if (f) {
    try {
      const op = f[1] === 'tartalmaz' ? 'has' : f[1]
      col.filter = { op: op as Op, value: JSON.parse(f[2]) } as Filter
    } catch { /* hibás szűrő: kimarad */ }
  }
  for (const w of s.replace(f?.[0] ?? '', '').split(',').slice(1).map(x => x.trim())) {
    if (SUMS[w]) col.sum = SUMS[w]
    if (w === 'növekvő') col.sort = 'asc'
    if (w === 'csökkenő') col.sort = 'desc'
  }
}
const isSep = (l?: string) => !!l && l.includes('-') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l)

// ---------------------------------------------------------------- blokkok írása

const indent = (s: string, n: number) => s.split('\n').map((l, i) => (i && l ? ' '.repeat(n) + l : l)).join('\n')
const LISTS = new Set(['bulletList', 'orderedList', 'taskList'])

function itemOut(marker: string, item: Node, pad = marker.length + 1): string {
  const body = indent(blocksOut(item.content ?? [], true), pad)
  return marker + (body && body[0] !== '\n' ? ' ' : '') + body
}

function blockOut(n: Node): string {
  switch (n.type) {
    case 'paragraph': {
      // Az üres sor a bekezdésen belül új bekezdést jelentene, ezért eleve úgy írjuk.
      return inlineLines(n.content).filter((l, _, a) => l || a.length === 1).map(guard).join('\n')
    }
    case 'heading': return `${'#'.repeat(n.attrs?.level ?? 1)} ${inlineLines((n.content ?? []).map(x => (x.type === 'hardBreak' ? { type: 'text', text: ' ' } : x)))[0].replace(/(^|\s)(#+)$/, '$1\\$2')}`.trim()
    case 'bulletList': return (n.content ?? []).map(i => itemOut('-', i)).join('\n')
    case 'orderedList': return (n.content ?? []).map((i, k) => itemOut(`${(n.attrs?.start ?? 1) + k}.`, i)).join('\n')
    case 'taskList':
      return (n.content ?? []).map(i => itemOut(`- [${i.attrs?.checked ? 'x' : ' '}]`, i, 2)).join('\n')
    case 'blockquote': return prefix(blocksOut(n.content ?? []))
    case 'box': return `> [!doboz|${n.attrs?.color ?? 'szürke'}]\n${prefix(blocksOut(n.content ?? []))}`
    case 'columns':
      return ['<!-- oszlopok -->', (n.content ?? []).map(c => blocksOut(c.content ?? [])).join('\n\n<!-- oszlop -->\n\n'), '<!-- /oszlopok -->'].join('\n\n')
    case 'codeBlock': {
      const t = (n.content ?? []).map(x => x.text ?? '').join('')
      const f = '`'.repeat(Math.max(3, ...(t.match(/`{3,}/g) ?? []).map(x => x.length + 1)))
      return `${f}${(n.attrs?.language ?? '').replace(/[\s`]/g, '')}\n${t}\n${f}`
    }
    case 'horizontalRule': return '---'
    case 'image': {
      const alt = (n.attrs?.alt ?? '').trim().replace(/\s+/g, ' ').replace(/[\\[\]|]/g, '\\$&')
      const src: string = n.attrs?.src ?? ''
      return `![${alt}${n.attrs?.width ? `|${n.attrs.width}` : ''}](${/^(data:|#)/.test(src) ? src : encUrl(/^[a-z]+:/i.test(src) ? src : src.replace(/%/g, '%25'))})`
    }
    case 'smartTable': return tableOut(n.attrs as unknown as Table)
    default: return ''
  }
}
const prefix = (s: string) => s.split('\n').map(l => (l ? `> ${l}` : '>')).join('\n')

function blocksOut(nodes: Node[], tight = false): string {
  const list = [...nodes]
  let out = '', last = ''
  list.forEach((n, i) => {
    if (i) {
      const p = list[i - 1]
      const glue = tight && LISTS.has(n.type) && p.type === 'paragraph' && (last ? (n.attrs?.start ?? 1) === 1 : i === 1)
      out += glue ? '\n' : '\n\n'
    }
    out += last = blockOut(n)
  })
  return out.replace(/\n+$/, '') // a záró üres bekezdéseknek nincs nyoma a fájlban
}

/** Néhány blokk Markdown szövege, például a vágólapra. */
export const blocksToText = (nodes: Node[]): string => blocksOut(nodes)

// ---------------------------------------------------------------- blokkok olvasása

const MARKER = /^( {0,3})([-*+]|\d{1,3}[.)])( +|$)/
const para = (content: Node[] = []): Node => (content.length ? { type: 'paragraph', content } : { type: 'paragraph' })
const isHr = (l: string) => /^ {0,3}([-*_])( *\1){2,} *$/.test(l)
const isFence = (l: string) => l.match(/^ {0,3}(`{3,}|~{3,})([^`]*)$/)
const IMG = /^!\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)\s*$/
const BOX = /^\[!([^\]|]+)(?:\|([^\]]*))?\][+-]?\s*(.*)$/
const CALLOUT: Record<string, Color> = {
  info: 'kék', note: 'kék', abstract: 'kék', todo: 'kék', tip: 'zöld', success: 'zöld', check: 'zöld',
  question: 'sárga', warning: 'sárga', caution: 'sárga', attention: 'sárga',
  danger: 'piros', error: 'piros', failure: 'piros', bug: 'piros', quote: 'szürke', example: 'szürke',
}
const interrupts = (l: string) => { const m = l.match(MARKER); return !!m && (!/\d/.test(m[2]) || parseInt(m[2], 10) === 1) }
const startsBlock = (l: string, next?: string) =>
  /^ {0,3}(#{1,6}(\s|$)|>)/.test(l) || interrupts(l) || isHr(l) || !!isFence(l) || /^\s*<!--/.test(l) || IMG.test(l.trim()) || (l.trim().startsWith('|') && isSep(next))

function parseBlocks(lines: string[], refs: Record<string, string>, top = false): Node[] {
  const out: Node[] = []
  let i = 0
  let spec: string[] | null = null
  while (i < lines.length) {
    let k = 0
    while (i < lines.length && !lines[i].trim()) { k++; i++ }
    if (i >= lines.length) break
    // Két blokk között egy üres sor jár; minden további kettő egy szándékosan üres bekezdés.
    const empties = out.length ? Math.floor((k - 1) / 2) : Math.floor(k / 2)
    for (let e = 0; e < empties; e++) out.push(para())

    const l = lines[i], t = l.trim()

    const fence = isFence(l)
    if (fence) {
      const body: string[] = []
      const pad = l.match(/^ */)![0].length
      for (i++; i < lines.length; i++) {
        const c = lines[i].trim()
        if (c.length >= fence[1].length && c === fence[1][0].repeat(c.length)) break
        body.push(lines[i].replace(new RegExp(`^ {0,${pad}}`), ''))
      }
      i++
      const text = body.join('\n'), language = fence[2].trim().split(/\s/)[0] || null
      out.push({ type: 'codeBlock', attrs: { language }, ...(text ? { content: [{ type: 'text', text }] } : {}) })
      continue
    }

    const com = t.match(/^<!--\s*(.*?)\s*-->$/)
    if (com) {
      if (com[1].startsWith('tábla:') && lines[i + 1]?.trim().startsWith('|') && isSep(lines[i + 2])) { spec = com[1].slice(6).split('|'); i++; continue }
      if (com[1] === 'oszlopok') {
        const end = columnsEnd(lines, i)
        if (end > 0) {
          const cols = splitColumns(lines.slice(i + 1, end)).map(c => parseBlocks(c, refs))
          if (top && cols.length > 1) out.push({ type: 'columns', content: cols.map(c => ({ type: 'column', content: c.length ? c : [para()] })) })
          else out.push(...cols.flat())
          i = end + 1
          continue
        }
      }
      if (/^(\/?oszlopok|oszlop)$/.test(com[1])) { i++; continue }
      out.push(para([{ type: 'text', text: t }]))
      i++
      continue
    }

    const h = l.match(/^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/)
    if (h) {
      const c = parseInline([h[2] ?? ''])
      out.push({ type: 'heading', attrs: { level: Math.min(3, h[1].length) }, ...(c.length ? { content: c } : {}) })
      i++
      continue
    }
    if (isHr(l)) { out.push({ type: 'horizontalRule' }); i++; continue }

    if (/^ {0,3}>/.test(l)) {
      const q: string[] = []
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) q.push(lines[i++].replace(/^ {0,3}> ?/, ''))
      const b = q[0].match(BOX)
      if (b) {
        const kind = b[1].trim().toLowerCase(), color = COLORS.find(c => c === b[2]?.trim()) ?? CALLOUT[kind] ?? 'szürke'
        const title = kind !== 'doboz' && !b[3] ? '' : b[3]
        const inner = parseBlocks(q.slice(1), refs)
        const head = title ? [para(parseInline([title]).map(n => (n.type === 'text' && !n.marks ? { ...n, marks: [{ type: 'bold' }] } : n)))] : []
        out.push({ type: 'box', attrs: { color }, content: head.concat(inner).length ? head.concat(inner) : [para()] })
      } else {
        const inner = parseBlocks(q, refs)
        out.push({ type: 'blockquote', content: inner.length ? inner : [para()] })
      }
      continue
    }

    if (t.startsWith('|') && isSep(lines[i + 1])) {
      const cols: Col[] = splitRow(l).map(name => ({ name, type: 'text' }))
      spec?.forEach((s, c) => cols[c] && parseSpec(s, cols[c]))
      spec = null
      const rows: string[][] = []
      for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
        const cells = splitRow(lines[i])
        rows.push(cols.map((c, n) => {
          const v = cells[n] ?? ''
          return c.type === 'check' ? (/^\[x\]$/i.test(v) ? 'x' : '') : c.type === 'date' ? toDate(v) ?? v : v
        }))
      }
      out.push({ type: 'smartTable', attrs: { cols, rows } })
      continue
    }

    const img = t.match(IMG)
    if (img) {
      const [, alt, w] = img[1].match(/^((?:\\.|[^|\\])*)(?:\|(\d+)(?:x\d+)?)?/)!
      const ref = img[2].startsWith('#') ? refs[img[2].slice(1)] : undefined
      let src = ref ?? img[2]
      if (!ref && !/^[a-z]+:/i.test(src)) try { src = decodeURIComponent(src) } catch { /* marad, ahogy van */ }
      if (safeSrc(src)) {
        out.push({ type: 'image', attrs: { src, alt: alt.replace(/\\(.)/g, '$1'), width: w ? +w : null } })
        i++
        continue
      }
    }

    if (MARKER.test(l)) { i = parseList(lines, i, refs, out); continue }

    const p = [l]
    for (i++; i < lines.length && lines[i].trim() && !startsBlock(lines[i], lines[i + 1]); i++) p.push(lines[i])
    out.push(para(parseInline(p.map(x => x.trim().replace(/(?<!\\)((?:\\\\)*)\\$/, '$1')))))
  }
  return out
}

/** Kódblokkon belüli jelzést nem vesz figyelembe. */
function scan(lines: string[], from: number, fn: (c: string, i: number) => boolean | void) {
  let f = ''
  for (let i = from; i < lines.length; i++) {
    const m = isFence(lines[i].trimStart())
    if (f) { const c = lines[i].trim(); if (c.length >= f.length && c === f[0].repeat(c.length)) f = ''; continue }
    if (m) { f = m[1]; continue }
    const c = lines[i].match(/^<!--\s*(\/?oszlopok|oszlop)\s*-->\s*$/)
    if (c && fn(c[1], i)) return
  }
}
function columnsEnd(lines: string[], start: number): number {
  let depth = 0, end = -1
  scan(lines, start, (c, i) => {
    if (c === 'oszlopok') depth++
    if (c === '/oszlopok' && --depth === 0) { end = i; return true }
  })
  return end
}
function splitColumns(lines: string[]): string[][] {
  const cuts = [-1]
  let depth = 0
  scan(lines, 0, (c, i) => { if (c === 'oszlopok') depth++; else if (c === '/oszlopok') depth--; else if (!depth) cuts.push(i) })
  cuts.push(lines.length)
  // A jelzés melletti egy-egy üres sor a formátumhoz tartozik, nem a tartalomhoz.
  return cuts.slice(1).map((c, n) => {
    const part = lines.slice(cuts[n] + 1, c)
    if (part.length && !part[0].trim()) part.shift()
    return part
  })
}

function parseList(lines: string[], i: number, refs: Record<string, string>, out: Node[]): number {
  const kind = (l: string) => { const m = l.match(MARKER); return !m || isHr(l) ? '' : /\d/.test(m[2]) ? 'orderedList' : /^\[[ xX]\]( |$)/.test(l.slice(m[0].length)) ? 'taskList' : 'bulletList' }
  const type = kind(lines[i]), items: Node[] = []
  const start = parseInt(lines[i].match(MARKER)![2], 10)
  while (i < lines.length && kind(lines[i]) === type) {
    const m = lines[i].match(MARKER)!
    const width = m[1].length + m[2].length + 1
    let first = lines[i].slice(m[0].length), checked = false
    if (type === 'taskList') { checked = first[1] !== ' '; first = first.slice(4) }
    const body = [first]
    for (i++; i < lines.length;) {
      if (!lines[i].trim()) {
        let j = i
        while (j < lines.length && !lines[j].trim()) j++
        if (j < lines.length && lines[j].search(/\S/) >= width) { while (i < j) { body.push(''); i++ } continue }
        break
      }
      if (lines[i].search(/\S/) >= Math.min(width, 2)) { body.push(lines[i].slice(Math.min(width, lines[i].search(/\S/)))); i++; continue }
      if (!startsBlock(lines[i], lines[i + 1]) && !MARKER.test(lines[i])) { body.push(lines[i]); i++; continue }
      break
    }
    let content = parseBlocks(body, refs)
    if (content[0]?.type !== 'paragraph') content = [para(), ...content]
    items.push({ type: type === 'taskList' ? 'taskItem' : 'listItem', ...(type === 'taskList' ? { attrs: { checked } } : {}), content })
    // Laza lista: az elemek közti egy üres sor még ugyanaz a lista.
    if (i < lines.length && !lines[i].trim() && lines[i + 1] !== undefined && kind(lines[i + 1]) === type) i++
  }
  out.push({ type, ...(type === 'orderedList' ? { attrs: { start } } : {}), content: items })
  return i
}

// ---------------------------------------------------------------- a teljes fájl

const yamlOut = (s: string) => (/^[\p{L}\p{N}][^:#"'\\]*$/u.test(s) && s.trim() === s && !/^(true|false|null|yes|no|\d[\d.,-]*)$/i.test(s) ? s : JSON.stringify(s))
const yamlIn = (s: string) => {
  const t = s.trim()
  if (/^".*"$/.test(t)) try { return String(JSON.parse(t)) } catch { /* sima szöveg */ }
  return /^'.*'$/.test(t) ? t.slice(1, -1).replace(/''/g, "'") : t
}

/** A lap szövege. A beágyazott képek a fájl végére kerülnek, hogy a szöveg fent olvasható maradjon. */
export function serialize(p: Page): string {
  const imgs: string[] = []
  const swap = (n: Node): Node => {
    if (n.type === 'image' && String(n.attrs?.src).startsWith('data:')) {
      let k = imgs.indexOf(n.attrs!.src)
      if (k < 0) k = imgs.push(n.attrs!.src) - 1
      return { ...n, attrs: { ...n.attrs, src: `#kép-${k + 1}` } }
    }
    return n.content ? { ...n, content: n.content.map(swap) } : n
  }
  const nodes = swap(p.doc).content ?? []
  const head = ['---', `cobble: ${VERSION}`, `cím: ${yamlOut(p.title)}`, ...(p.wide ? ['széles: igen'] : []), ...p.extra, '---']
  const body = blocksOut(nodes)
  const tail = imgs.map((d, k) => `[kép-${k + 1}]: ${d}`).join('\n')
  return head.join('\n') + '\n' + (body ? `\n${body}\n` : '') + (tail ? `\n${tail}\n` : '')
}

export function parse(text: string, fallbackTitle = ''): Page {
  let lines = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n')
  const page: Page = { title: fallbackTitle, wide: false, extra: [], doc: { type: 'doc' } }
  const end = lines[0]?.trim() === '---' ? lines.findIndex((l, i) => i > 0 && l.trim() === '---') : -1
  if (end > 0) {
    for (const l of lines.slice(1, end)) {
      const m = l.match(/^(cobble|lapka|cím|széles):\s*(.*)$/)
      if (!m) page.extra.push(l)
      else if (m[1] === 'cím') page.title = yamlIn(m[2])
      else if (m[1] === 'széles') page.wide = /^(igen|true)$/i.test(m[2].trim())
      else if (+m[2] > VERSION) throw new Error(`Ez a fájl újabb formátumú (${m[2]}), mint amit ez a Cobble ismer (${VERSION}).`)
    }
    lines = lines.slice(end + 1)
  }
  const refs: Record<string, string> = {}
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^\[(kép-\d+)\]:\s*(data:image\/\S+)\s*$/)
    if (m) { refs[m[1]] = m[2]; lines.pop() } else if (!lines[i].trim()) lines.pop()
    else break
  }
  if (lines[0] !== undefined && !lines[0].trim()) lines.shift()
  // A sor eleji tabulátor behúzás; a kódblokkokban minden marad, ahogy van.
  let fence = ''
  lines = lines.map(l => {
    const f = l.match(/^[\s>]*(?:[-*+] |\d+[.)] )*(`{3,}(?!.*`)|~{3,})/)
    if (f) fence = !fence ? f[1] : f[1].startsWith(fence) ? '' : fence
    return fence ? l : l.replace(/^[ \t]+/, x => x.replace(/\t/g, '    '))
  })
  const content = parseBlocks(lines, refs, true)
  page.doc.content = content.length ? content : [para()]
  return page
}
