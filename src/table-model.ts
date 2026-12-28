// Az okos táblázat adatai és számításai. Nincs benne felület, ezért külön tesztelhető.

export type ColType = 'text' | 'number' | 'check' | 'tag' | 'date'
export type Sum = 'sum' | 'avg' | 'min' | 'max' | 'count'
export type Op = '=' | '>=' | '<=' | 'has'
export interface Filter { op: Op; value: string }
export interface Col { name: string; type: ColType; sum?: Sum; filter?: Filter; sort?: 'asc' | 'desc' }
export interface Table { cols: Col[]; rows: string[][] }

export const TYPE_NAMES: Record<ColType, string> = { text: 'szöveg', number: 'szám', check: 'pipa', tag: 'címke', date: 'dátum' }
export const SUM_NAMES: Record<Sum, string> = { sum: 'összeg', avg: 'átlag', min: 'legkisebb', max: 'legnagyobb', count: 'darab' }

/** "1 234,5 Ft" → 1234.5; ami nem szám, az null. A tizedesvessző és a tizedespont is jó. */
export function toNumber(s: string): number | null {
  const m = s.replace(/[\s\u00a0\u202f]/g, '').match(/^[^\d+\-.,]*([+-]?\d*(?:[.,]\d+)*)[^\d]*$/)
  if (!m || !/\d/.test(m[1])) return null
  let t = m[1]
  const seps = t.match(/[.,]/g) ?? []
  if (seps.length > 1) {
    // Az utolsó elválasztó csak akkor tizedesjel, ha más, mint a többi (1.234,5).
    const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','))
    const dec = seps.slice(0, -1).every(x => x !== t[last])
    t = dec ? t.slice(0, last).replace(/[.,]/g, '') + '.' + t.slice(last + 1) : t.replace(/[.,]/g, '')
  } else t = t.replace(',', '.')
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

const nf = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 2 })
export const formatNumber = (n: number): string => nf.format(n)

export const tagsOf = (s: string): string[] => s.split(',').map(t => t.trim()).filter(Boolean)

/** Csak a létező napot fogadja el, ÉÉÉÉ-HH-NN alakban. */
export function toDate(s: string): string | null {
  const m = s.trim().match(/^(\d{4})[-. ]+(\d{1,2})[-. ]+(\d{1,2})\.?$/)
  if (!m) return null
  const [y, mo, d] = [+m[1], +m[2], +m[3]]
  const dt = new Date(y, mo - 1, d)
  if (dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null
  return `${m[1]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function matches(cell: string, col: Col): boolean {
  const f = col.filter
  if (!f) return true
  if (col.type === 'check') return (cell === 'x') === (f.value === 'x')
  if (col.type === 'tag') return tagsOf(cell).some(t => t.toLocaleLowerCase('hu') === f.value.toLocaleLowerCase('hu'))
  if (col.type === 'number') {
    const a = toNumber(cell), b = toNumber(f.value)
    if (b === null) return true
    if (a === null) return false
    return f.op === '>=' ? a >= b : f.op === '<=' ? a <= b : a === b
  }
  if (col.type === 'date') {
    const a = toDate(cell), b = toDate(f.value)
    if (!b) return true
    if (!a) return false
    return f.op === '>=' ? a >= b : f.op === '<=' ? a <= b : a === b
  }
  return cell.toLocaleLowerCase('hu').includes(f.value.toLocaleLowerCase('hu'))
}

const collator = new Intl.Collator('hu', { numeric: true, sensitivity: 'base' })
function compare(a: string, b: string, type: ColType): number {
  if (type === 'number') return toNumber(a)! - toNumber(b)!
  if (type === 'date') return (toDate(a) ?? '').localeCompare(toDate(b) ?? '')
  return collator.compare(a, b)
}
const isBlank = (s: string, t: ColType) =>
  t === 'check' ? false : t === 'number' ? toNumber(s) === null : t === 'date' ? toDate(s) === null : !s.trim()

/** A látszó sorok eredeti sorszámai szűrés és rendezés után. Az adat sorrendje nem változik. */
export function visibleRows(t: Table): number[] {
  const idx = t.rows.map((_, i) => i).filter(i => t.cols.every((c, k) => matches(t.rows[i][k] ?? '', c)))
  const k = t.cols.findIndex(c => c.sort)
  if (k < 0) return idx
  const { type, sort } = t.cols[k]
  return idx.sort((a, b) => {
    const x = t.rows[a][k] ?? '', y = t.rows[b][k] ?? ''
    const bx = isBlank(x, type), by = isBlank(y, type)
    if (bx || by) return bx && by ? a - b : bx ? 1 : -1 // az üres mindig a végére kerül
    const c = compare(x, y, type)
    return (sort === 'desc' ? -c : c) || a - b
  })
}

export function summarize(t: Table, k: number, rows: number[]): string {
  const c = t.cols[k]
  if (!c.sum) return ''
  const cells = rows.map(i => t.rows[i][k] ?? '')
  if (c.sum === 'count') {
    if (c.type === 'check') return `${cells.filter(x => x === 'x').length} / ${cells.length}`
    return String(cells.filter(x => x.trim()).length)
  }
  const n = cells.map(toNumber).filter((x): x is number => x !== null)
  if (!n.length) return '0'
  const total = n.reduce((a, b) => a + b, 0)
  const v = c.sum === 'sum' ? total : c.sum === 'avg' ? total / n.length : c.sum === 'min' ? Math.min(...n) : Math.max(...n)
  return formatNumber(v)
}

/** Típusváltáskor a cellák is átalakulnak, amennyire lehet; ami nem értelmezhető, megmarad szövegnek. */
export function convertCell(v: string, from: ColType, to: ColType): string {
  if (from === to) return v
  if (to === 'check') return /^(x|igen|kész|true|1|\[x\])$/i.test(v.trim()) ? 'x' : ''
  if (from === 'check') return v === 'x' ? 'igen' : ''
  if (to === 'date') return toDate(v) ?? v
  return v
}
