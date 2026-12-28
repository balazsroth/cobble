// Az első indításkor megjelenő két lap.

export const TOUR = `---
cobble: 1
cím: Kirándulás a Pilisbe
---

Mintalap: írd át nyugodtan, vagy töröld. Új blokkhoz nyomj / jelet egy üres sorban, áthelyezéshez húzd a sor elején lévő fogantyút.

<!-- oszlopok -->

> [!doboz|zöld]
> **Útvonal**
> Dömös, Rám-szakadék, Dobogókő. A hosszát és az időt írd ide.

<!-- oszlop -->

> [!doboz|sárga]
> **Fontos**
> A Rám-szakadék egyirányú: *lentről felfelé* kell végigmenni. Indulás előtt nézzük meg, járható-e.

<!-- /oszlopok -->

## Teendők

- [x] Időpont egyeztetése
- [ ] Buszmenetrend megnézése
  - [ ] odaút Dömösig
  - [ ] vissza Dobogókőről
- [ ] Túrabakancs és esőkabát

## Mit vigyünk?

<!-- tábla: szöveg | címke | szám, összeg | dátum | pipa, darab -->
| Mit | Típus | Ár (Ft) | Meddig | Megvan |
| --- | --- | ---: | --- | --- |
| Szendvics, 4 darab | étel | 2400 | 2027-04-16 | [ ] |
| Forró tea | étel | 600 | 2027-04-17 | [ ] |
| Elsősegélycsomag | felszerelés | 4900 | 2027-04-10 | [x] |
| Fejlámpa | felszerelés | 5500 | 2027-04-10 | [x] |
| Buszjegyek | utazás | 3600 | 2027-04-17 | [ ] |

Az oszlop nevére kattintva rendezhetsz, szűrhetsz, és összesítést kérhetsz.
`

export const FORMAT = `---
cobble: 1
cím: A .cobble fájl belülről
---

A \`.cobble\` fájl sima szöveg, ==Markdown alapon==. Bármelyik szövegszerkesztő megnyitja, és egy AI is el tudja olvasni. A fenti **Szöveg** gombbal ennek a lapnak a nyers változatát is megnézheted.

## Ami a sima Markdownból jön

Címsorok, listák, \`- [ ]\` pipák, idézetek, kódblokkok, táblázatok és képek.

## Ami új benne

A szövegdoboz ugyanaz az írásmód, mint az Obsidian kiemelése:

\`\`\`markdown
> [!doboz|kék]
> Ez egy kék szövegdoboz.
\`\`\`

A táblázat fölötti megjegyzés mondja meg, melyik oszlop milyen típusú:

\`\`\`markdown
<!-- tábla: szöveg | szám, összeg | pipa -->
| Mit | Ár | Kész |
| --- | ---: | --- |
| Tej | 450 | [x] |
\`\`\`

Az egymás melletti oszlopokat is megjegyzések választják el, ezért más programban egyszerűen egymás alatt jelennek meg:

\`\`\`markdown
<!-- oszlopok -->

Bal oldal

<!-- oszlop -->

Jobb oldal

<!-- /oszlopok -->
\`\`\`
`
