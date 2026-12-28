// A Cobble skill parancsa: ellenőrzés és oldalsávban megnyitható nézet. Ugyanazt az olvasót használja, mint az app.
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { COLORS, parse, serialize, type Node } from './format.ts'
import { SUM_NAMES, TYPE_NAMES, toDate, toNumber, type Table } from './table-model.ts'

const NAMES: Record<string, string> = { heading: 'címsor', paragraph: 'bekezdés', bulletList: 'felsorolás', orderedList: 'számozott lista', taskList: 'pipálható lista', blockquote: 'idézet', box: 'szövegdoboz', columns: 'oszlopsor', codeBlock: 'kód', horizontalRule: 'elválasztó', image: 'kép', smartTable: 'táblázat' }
const title = (f: string) => basename(f).replace(/\.[^.]+$/, '')

/** Olyan hibák, amiket az app csendben elnyelne, ezért a szerző nem venné észre. */
function check(file: string): string[] {
  const text = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n'), bad: string[] = [], p = parse(text, title(file))
  if (!/^---\n(?:.*\n)*?(cobble|lapka): *\d+ *\n(?:.*\n)*?---(\n|$)/.test(text)) bad.push('Hiányzik a fejléc (--- / cobble: 1 / cím: ... / ---).')
  let fence = '', open = 0, last = ''
  text.split('\n').forEach((raw, i) => {
    const l = raw.replace(/^[\s>]*/, ''), at = `${i + 1}. sor: `, f = l.match(/^(`{3,}|~{3,})/)
    if (fence) { if (f && f[1].startsWith(fence)) fence = ''; return }
    if (f) { fence = f[1]; return }
    const c = l.match(/^<!--\s*(.*?)\s*-->\s*$/)?.[1]
    if (c === 'oszlopok') { if (open || raw !== l) bad.push(at + 'oszlopok csak a lap legfelső szintjén lehetnek, egymásban nem.'); open++ }
    else if (c === '/oszlopok') { if (!open) bad.push(at + 'nyitó <!-- oszlopok --> nélkül zár.'); else open-- }
    else if (c === 'oszlop') { if (!open) bad.push(at + 'az <!-- oszlop --> csak <!-- oszlopok --> és <!-- /oszlopok --> között állhat.') }
    else if (c?.startsWith('tábla:')) {
      const known = new Set([...Object.values(SUM_NAMES), 'növekvő', 'csökkenő'])
      c.slice(6).split('|').forEach((s, k) => s.replace(/,?\s*szűrő\s+(=|>=|<=|tartalmaz)\s*"(?:[^"\\]|\\.)*"/, '').split(',').map(x => x.trim()).forEach((w, n) => {
        if (n ? !known.has(w) : !Object.values(TYPE_NAMES).includes(w)) bad.push(`${at}${k + 1}. oszlop: ismeretlen szó: "${w}".`)
      }))
      const head = text.split('\n')[i + 1]?.replace(/^[\s>]*/, '') ?? ''
      if (!head.startsWith('|')) bad.push(at + 'a tábla megjegyzés alatt rögtön a táblázatnak kell jönnie, üres sor nélkül.')
    } else if (c) bad.push(at + `ismeretlen megjegyzés, szövegként fog látszani: ${c}`)
    const b = l.match(/^\[!doboz(?:\|([^\]]*))?\]/)
    if (b && raw.trimStart().startsWith('>') && b[1] !== undefined && !COLORS.includes(b[1].trim() as any)) bad.push(`${at}ismeretlen dobozszín: ${b[1]}. Lehet: ${COLORS.join(', ')}.`)
  })
  if (fence) bad.push('Egy kódblokk nincs lezárva.')
  if (open) bad.push('Hiányzik a záró <!-- /oszlopok -->.')
  const walk = (n: Node) => {
    if (n.type === 'smartTable') {
      const t = n.attrs as unknown as Table
      t.rows.forEach((r, i) => t.cols.forEach((c, k) => {
        if (r[k]?.trim() && ((c.type === 'number' && toNumber(r[k]) === null) || (c.type === 'date' && toDate(r[k]) === null))) bad.push(`Táblázat, ${i + 1}. sor, ${c.name}: "${r[k]}" nem ${c.type === 'number' ? 'szám' : 'dátum (ÉÉÉÉ-HH-NN)'}.`)
      }))
    }
    n.content?.forEach(walk)
  }
  walk(p.doc)
  return bad
}

function main([cmd, ...rest]: string[]): number {
  const out = rest.indexOf('-o'), target = out >= 0 ? rest[out + 1] : '', files = rest.filter((_, i) => out < 0 || (i !== out && i !== out + 1))
  if (!files.length || !['ellenoriz', 'nezet', 'rendez'].includes(cmd) || (cmd === 'nezet' && !target)) {
    console.log('node cobble.mjs ellenoriz lap.cobble ...\nnode cobble.mjs rendez lap.cobble ...          (egységes formára írja át)\nnode cobble.mjs nezet lap.cobble ... -o nezet.html')
    return 2
  }
  if (cmd === 'ellenoriz') {
    let n = 0
    for (const f of files) {
      const bad = check(f), p = parse(readFileSync(f, 'utf8'), title(f)), count: Record<string, number> = {}
      const walk = (x: Node) => { if (NAMES[x.type]) count[NAMES[x.type]] = (count[NAMES[x.type]] ?? 0) + 1; if (x.type !== 'taskList' && x.type !== 'bulletList' && x.type !== 'orderedList') x.content?.forEach(walk) }
      walk(p.doc)
      console.log(`${bad.length ? 'HIBA' : 'Rendben'}: ${f} (cím: ${p.title}; ${Object.entries(count).map(([k, v]) => `${v} ${k}`).join(', ')})`)
      bad.forEach(b => console.log('  ' + b))
      n += bad.length
    }
    return n ? 1 : 0
  }
  if (cmd === 'rendez') { for (const f of files) writeFileSync(f, serialize(parse(readFileSync(f, 'utf8'), title(f)))); return 0 }
  const docs = files.map(f => {
    let text = readFileSync(f, 'utf8')
    // A mellékelt képek az oldalba kerülnek, mert a nézet nem éri el a mappát.
    const p = parse(text, title(f)), type: Record<string, string> = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp', '.svg': 'svg+xml' }
    let changed = false
    const walk = (n: Node) => {
      if (n.type === 'image' && !/^(data:|https?:)/i.test(n.attrs!.src)) {
        const path = resolve(dirname(f), n.attrs!.src), t = type[extname(path).toLowerCase()]
        if (t && !n.attrs!.src.split(/[\\/]/).includes('..')) try { n.attrs!.src = `data:image/${t};base64,${readFileSync(path).toString('base64')}`; changed = true } catch { console.log(`Nem található kép: ${n.attrs!.src}`) }
      }
      n.content?.forEach(walk)
    }
    walk(p.doc)
    if (changed) text = serialize(p)
    return { name: title(f), text }
  })
  const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'nezet.html'), 'utf8'), slot = /(<script type="application\/json" id="cobble-docs">)\[\](<\/script>)/
  if (!slot.test(page)) throw new Error('Hibás sablon: assets/nezet.html')
  const name = parse(docs[0].text, docs[0].name).title.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
  writeFileSync(target, page.replace(slot, (_, a, b) => a + JSON.stringify(docs).replace(/</g, '\\u003c') + b).replace('<title>Cobble</title>', () => `<title>${name}</title>`))
  console.log(`Kész: ${target}`)
  return 0
}
process.exitCode = main(process.argv.slice(2))
