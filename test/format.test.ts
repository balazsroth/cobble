import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, serialize, COLORS, type Node, type Page } from '../src/format.ts'
import { toNumber, toDate, visibleRows, summarize, type Table } from '../src/table-model.ts'

const page = (content: Node[], title = 'Teszt'): Page => ({ title, wide: false, extra: [], doc: { type: 'doc', content } })
const T = (text: string, ...m: string[]): Node => (m.length ? { type: 'text', text, marks: m.map(type => ({ type })) } : { type: 'text', text })
const P = (...content: Node[]): Node => (content.length ? { type: 'paragraph', content } : { type: 'paragraph' })
const same = (n: Node[]) => assert.deepEqual(parse(serialize(page(n))).doc.content, n)

test('szövegként minden különleges jel önmaga marad', () => {
  for (const s of ['# nem cím', '- nem lista', '1. nem lista', '2026. december 28.', '> nem idézet', '| a | b |', '---', '```', '~~~x', '[ ] nem pipa', '[!doboz|kék]',
    '2 * 3 * 4', 'a_b_c _x_', '**x**', 'a == b == c', '~~~~', '[a](b)', '![a](http://b)', '<!-- oszlopok -->', '<u>x</u>', 'C:\\mappa\\', '`kód`', '\\', '[kép-1]: data:image/png;base64,AA', '&nbsp; & <b>'])
    same([P(T(s))]), same([{ type: 'bulletList', content: [{ type: 'listItem', content: [P(T(s))] }] }]), same([{ type: 'heading', attrs: { level: 1 }, content: [T(s)] }])
})
test('üres bekezdések megmaradnak', () => { same([P(), P(T('a')), P(), P(), P(T('b'))]) })
test('fejléc: cím, szélesség, ismeretlen sorok', () => {
  const src = '---\ncobble: 1\ncím: "Lista: \\"új\\""\nszéles: igen\ntags: [iskola]\n---\n\nSzia\n'
  const p = parse(src)
  assert.equal(p.title, 'Lista: "új"'); assert.equal(p.wide, true); assert.equal(serialize(p), src)
  assert.throws(() => parse('---\ncobble: 99\n---\n'), /újabb/)
})
test('veszélyes címek kimaradnak', () => {
  assert.deepEqual(parse('[x](javascript:alert)').doc.content, [P(T('[x](javascript:alert)'))])
  assert.equal(parse('![x](javascript:alert)').doc.content![0].type, 'paragraph')
})
test('beágyazott kép a fájl végére kerül', () => {
  const im = (alt: string): Node => ({ type: 'image', attrs: { src: 'data:image/png;base64,AAAA', alt, width: 320 } })
  const t = serialize(page([im('a|b]'), P(T('szöveg')), im('c')]))
  assert.equal(t.match(/base64/g)!.length, 1); assert.ok(t.indexOf('base64') > t.indexOf('szöveg'))
  same([im('a|b]'), P(T('szöveg')), im('c')]); same([{ type: 'image', attrs: { src: 'képek/50% (új) kép.png', alt: '', width: null } }])
})
test('más programból jövő Markdown', () => {
  const d = parse('# Cím #\n\n* a\n\t* b\n* [x] c\n\nx **f*d*** _y_ snake_case\n\n> [!warning] Figyelj\n> szöveg\n\n|a|b|\n|-|:-:|\n|1|2\n').doc.content!
  assert.deepEqual(d.map(n => n.type), ['heading', 'bulletList', 'taskList', 'paragraph', 'box', 'smartTable'])
  assert.equal(d[1].content![0].content![1].type, 'bulletList')
  assert.deepEqual(d[3].content, [T('x '), T('f', 'bold'), T('d', 'bold', 'italic'), T(' '), T('y', 'italic'), T(' snake_case')])
  assert.equal(d[4].attrs!.color, 'sárga'); assert.deepEqual(d[5].attrs!.rows, [['1', '2']])
})
test('táblázat: számok, dátum, szűrés, rendezés, összegzés', () => {
  assert.deepEqual(['1 234,5 Ft', '1.234,5', '1.234.567', '-3', 'x', '12.5', '€ 9', '1a2'].map(toNumber), [1234.5, 1234.5, 1234567, -3, null, 12.5, 9, null])
  assert.deepEqual(['2026. 2. 3.', '2026-02-30', '2026-12-28'].map(toDate), ['2026-02-03', null, '2026-12-28'])
  const t: Table = { cols: [{ name: 'Mi', type: 'tag', filter: { op: 'has', value: 'ÉTEL' } }, { name: 'Ár', type: 'number', sort: 'desc', sum: 'sum' }], rows: [['étel', '100'], ['étel, ital', '900,5'], ['ital', '5'], ['étel', '']] }
  assert.deepEqual(visibleRows(t), [1, 0, 3]); assert.equal(summarize(t, 1, visibleRows(t)).replace(/\s/g, ''), '1000,5')
})

// Véletlen lapok: amit kiírunk, azt ugyanúgy kell visszaolvasni.
let seed = 7
const rnd = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >>> 8) % n
const pick = <X,>(a: readonly X[]): X => a[rnd(a.length)]
const BITS = ['alma', 'b', ' ', '*', '**', '_', '`', '``', '~', '=', '==', '[', '](', ')', '\\', '|', '<', '<br>', '-', '#', '1.', '!', '>', 'ű', '😀', ' - ', '<!--', '-->', ':', 'x_y']
const str = (n = 6) => Array.from({ length: 1 + rnd(n) }, () => pick(BITS)).join('')
const inline = (): Node[] => Array.from({ length: 1 + rnd(5) }, () => {
  if (rnd(9) === 0) return { type: 'hardBreak' }
  const n: Node = { type: 'text', text: str() }
  if (rnd(6) === 0) n.marks = [{ type: 'code' }]
  else {
    const m = ['bold', 'italic', 'strike', 'underline', 'highlight'].filter(() => rnd(4) === 0).map(type => ({ type }) as { type: string; attrs?: object })
    if (rnd(6) === 0) m.push({ type: 'link', attrs: { href: 'https://a.hu/' + rnd(3) } })
    if (m.length) n.marks = m
  }
  return n
})
const cell = (): string => pick(['', 'a', '1,5', 'a|b', 'c\nd', '\\', '<br>', '[x]', '-', str()])
/** Két szomszédos, azonos fajta lista a Markdownban egy lista, ezért közéjük vonal kerül. */
const apart = (a: Node[]) => a.flatMap((n, i) => (i && n.type === a[i - 1].type && n.type.endsWith('List') ? [{ type: 'horizontalRule' }, n] : [n]))
const block = (d: number): Node => {
  const kids = (n = 3) => apart(Array.from({ length: 1 + rnd(n) }, () => block(d - 1)))
  switch (rnd(d > 0 ? 12 : 5)) {
    case 0: case 1: return P(...inline())
    case 2: return P()
    case 3: return { type: 'heading', attrs: { level: 1 + rnd(3) }, content: inline() }
    case 4: return { type: 'codeBlock', attrs: { language: pick([null, 'js']) }, content: [T(pick(['a\n\n  b ', '```\nx\n```', '\tx\n', '<!-- oszlop -->', '# x\n- y']))] }
    case 5: return { type: 'horizontalRule' }
    case 6: return { type: 'box', attrs: { color: pick(COLORS) }, content: kids() }
    case 7: return { type: 'blockquote', content: kids() }
    case 8: return { type: 'smartTable', attrs: { cols: [{ name: str(3), type: 'text', filter: { op: 'has', value: str() } }, { name: '', type: 'check', sum: 'count' }, { name: 'Ár', type: 'number', filter: { op: '>=', value: '3' }, sum: 'avg', sort: 'asc' }], rows: Array.from({ length: rnd(4) }, () => [cell(), pick(['x', '']), cell()]) } }
    default: {
      const type = pick(['bulletList', 'orderedList', 'taskList'])
      return { type, ...(type === 'orderedList' ? { attrs: { start: 1 + rnd(12) } } : {}), content: Array.from({ length: 1 + rnd(3) }, () => ({ type: type === 'taskList' ? 'taskItem' : 'listItem', ...(type === 'taskList' ? { attrs: { checked: !!rnd(2) } } : {}), content: [rnd(5) ? P(...inline()) : P(), ...(rnd(2) ? kids(2) : [])] })) }
    }
  }
}
test('10 000 véletlen lap: kiírás és visszaolvasás után ugyanaz', () => {
  for (let i = 0; i < 10000; i++) {
    const blocks = apart(Array.from({ length: 1 + rnd(1 + i / 2000) }, () => block(i < 3000 ? 0 : i < 6000 ? 1 : 2)))
    if (i > 6000 && rnd(3) === 0) blocks.push({ type: 'columns', content: [0, 1].map(() => ({ type: 'column', content: apart([block(1), block(1)]) })) })
    // Az első kiírás rendbe teszi a felesleges szóközöket, onnantól semmi nem változhat.
    const one = serialize(page(blocks)), p1 = parse(one), two = serialize(p1)
    assert.equal(two, one, `szöveg, ${i}. lap\n${JSON.stringify(blocks)}`)
    assert.equal(plain(p1.doc), plain({ type: 'doc', content: blocks }), `tartalom, ${i}. lap\n${one}`)
  }
})
/** A látható szöveg és a formázás, a szóközök nélkül. */
const plain = (n: Node): string =>
  n.type === 'text' ? [...n.text!].filter(c => !/\s/.test(c)).map(c => c + (n.marks ?? []).map(m => m.type[0] + (m.attrs?.href ?? '')).sort().join('')).join('')
    : n.type === 'smartTable' ? JSON.stringify(n.attrs).replace(/\s|\\n/g, '')
      : n.type === 'hardBreak' ? ''
        : (n.type === 'paragraph' || n.type === 'column' ? '' : n.type + JSON.stringify(n.attrs ?? {})) + (n.content ?? []).map(plain).join('')
