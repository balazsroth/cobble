# A .cobble formátum, 1. változat

A `.cobble` fájl UTF-8 kódolású szöveg. Az alapja Markdown, a többletet úgy írja le, hogy más Markdown program is olvasható eredményt adjon belőle.

## Fejléc

```
---
cobble: 1
cím: Kirándulás a Pilisbe
széles: igen
---
```

`cobble` a formátum száma (a legelső fájlokban még `lapka` volt a neve, ezek is megnyílnak), `cím` a lap címe, `széles` elhagyható. Az ismeretlen sorokat (például Obsidian `tags:`) a program változatlanul megőrzi.

## Blokkok

| Blokk | Írásmód |
| --- | --- |
| Címsor | `# `, `## `, `### ` |
| Felsorolás, számozás | `- elem`, `1. elem`, a beljebb lévő elem behúzva |
| Pipálható lista | `- [ ] teendő`, `- [x] kész` |
| Idézet | `> szöveg` |
| Kód | három `` ` `` jel között, a nyelv nevével |
| Elválasztó | `---` |
| Szövegdoboz | `> [!doboz\|kék]`, alatta `> ` sorok. Színek: szürke, kék, zöld, sárga, piros |
| Oszlopok | `<!-- oszlopok -->`, közöttük `<!-- oszlop -->`, a végén `<!-- /oszlopok -->` |
| Kép | `![aláírás\|szélesség](képek/foto.jpg)` |

Két blokk között egy üres sor van. Minden további két üres sor egy szándékosan üresen hagyott bekezdés.

## Szövegen belül

`**félkövér**`, `*dőlt*`, `~~áthúzott~~`, `==kiemelt==`, `<u>aláhúzott</u>`, `` `kód` ``, `[link](https://...)`. A `\` jel utáni különleges karakter sima szöveg.

## Okos táblázat

A sima Markdown táblázat fölött egy megjegyzés adja meg az oszlopok típusát, sorrendben, `|` jellel elválasztva:

```
<!-- tábla: szöveg | címke, szűrő tartalmaz "étel" | szám, összeg, csökkenő | dátum | pipa, darab -->
| Mit | Típus | Ár | Mikor | Kész |
| --- | --- | ---: | --- | --- |
| Szendvics | étel, közös | 2400 | 2027-04-16 | [ ] |
```

* Típusok: `szöveg`, `szám`, `pipa`, `címke`, `dátum`. Megjegyzés nélkül minden oszlop szöveg.
* Összesítés: `összeg`, `átlag`, `legkisebb`, `legnagyobb`, `darab`.
* Rendezés: `növekvő` vagy `csökkenő`. A sorok a fájlban az eredeti sorrendben maradnak.
* Szűrő: `szűrő tartalmaz "érték"`, vagy `=`, `>=`, `<=`.
* Cellában a `\`, `|` és `<` elé `\` kerül, az új sor `<br>`.

## Képek

Mappában dolgozva a kép külön fájl a `képek` mappában. Ha a lap egyetlen fájl (letöltve vagy böngészőben tárolva), a kép a fájl végén van, hogy a szöveg fent olvasható maradjon:

```
![Naplemente](#kép-1)

[kép-1]: data:image/webp;base64,...
```
