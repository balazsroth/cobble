---
name: cobble
description: Cobble (.cobble) lapok írása, olvasása és módosítása, meg megnyitása az oldalsávban. Használd, ha .cobble vagy .lapka fájlról, Cobble lapról vagy a Cobble appról van szó.
---

# Cobble

A `.cobble` Balázs saját jegyzetformátuma: Markdown alapú sima szöveg pipákkal, színes szövegdobozokkal, egymás melletti oszlopokkal és okos táblázatokkal. A Cobble app nyitja meg (Windowsos exe, vagy https://cobble-note.netlify.app).

## Olvasás

Olvasd be szövegként, mint egy `.md` fájlt. A `lapka: 1` fejlécű és `.lapka` végű régi fájl ugyanez a formátum. A fájl végén lévő `[kép-1]: data:image/...` sorok beágyazott képek: hagyd ki őket az olvasásból, módosításkor viszont maradjanak érintetlenül.

## Írás

```
---
cobble: 1
cím: Heti terv
---

Rövid bevezető, **félkövér**, *dőlt*, ==kiemelt==, `kód`, [link](https://pelda.hu).

<!-- oszlopok -->

> [!doboz|kék]
> **Cél**
> A bal oldali doboz.

<!-- oszlop -->

> [!doboz|sárga]
> **Figyelj rá**
> A jobb oldali doboz.

<!-- /oszlopok -->

## Teendők

- [x] Kész feladat
- [ ] Nyitott feladat
  - [ ] alfeladat

<!-- tábla: szöveg | címke | szám, összeg | dátum | pipa, darab -->
| Mit | Típus | Ár (Ft) | Határidő | Kész |
| --- | --- | ---: | --- | --- |
| Füzet | iskola | 450 | 2027-01-08 | [ ] |
| Toll | iskola, írószer | 300 | 2027-01-08 | [x] |
```

Szabályok, amiket könnyű elrontani:

- A lap címe a fejlécben van. A szövegben ne ismételd meg `#` címsorként, a szakaszok `##` szinttel kezdődjenek.
- Ha a címben kettőspont van, tedd idézőjelbe: `cím: "Terv: január"`.
- Két blokk között pontosan egy üres sor legyen.
- Dobozszínek: szürke, kék, zöld, sárga, piros. Más nincs.
- Oszlopok csak a legfelső szinten lehetnek, listában vagy dobozban nem. 2 vagy 3 oszlop az ideális.
- A `tábla:` megjegyzés közvetlenül a táblázat fölött áll, üres sor nélkül, és minden oszlophoz tartozik egy típus: szöveg, szám, pipa, címke, dátum.
- Összesítés a típus után: összeg, átlag, legkisebb, legnagyobb, darab. Rendezés: növekvő vagy csökkenő.
- Dátum: ÉÉÉÉ-HH-NN. Szám: tizedesvessző is jó. Több címke vesszővel. Pipa: `[x]` vagy `[ ]`.
- Cellában a `|` elé `\` kell, az új sor `<br>`.
- Más HTML-t ne írj bele, mert sima szövegként jelenik meg.

A teljes leírás (szűrők, képek, különleges jelek): `formatum.md`.

A lap legyen jól használható: pipa a teendőknek, táblázat az összehasonlításnak, doboz csak a tényleg fontosnak. Ne legyen minden dobozban.

## Módosítás

Csak azt a részt írd át, amit kell, a többit hagyd betűre pontosan úgy. Az ismeretlen fejlécsorok (például `tags:`) is maradjanak.

## Ellenőrzés

Írás és módosítás után mindig futtasd, és javítsd, amit jelez:

```
node scripts/cobble.mjs ellenoriz "Heti terv.cobble"
```

Ha nincs Node, nézd át a fenti szabályokat kézzel, és szólj, hogy a program nem futott le.

## Átadás

1. **Megnyitás az oldalsávban.** A Claude alkalmazás magától nem ismeri a `.cobble` fájlt, ezért készíts belőle oldalt a szerkesztővel:
   ```
   node scripts/cobble.mjs nezet "Heti terv.cobble" -o heti-terv.html
   ```
   A kapott HTML fájlt tedd közzé artifactként `index.html` néven, a lap címével és a `downloads` képességgel, hogy letölthető legyen. Több lap is mehet egybe, ezek a bal oldali listában jelennek meg. Ha a lap változik, ugyanazt az artifactot frissítsd. Az artifactban végzett módosítások csak az ő böngészőjében vannak meg, te nem látod őket: ha onnan kell folytatni, kérd el a letöltött fájlt.
2. **A fájl maga.** Küldd el a `.cobble` fájlt is.
3. **Közvetlenül az appba.** Ha elérsz egy mappát a számítógépén, amit a Cobble használ (alapból `Dokumentumok\Cobble`), írd oda. Az app pár másodperc múlva magától megmutatja a bal oldali listában. Meglévő lapot csak akkor írj felül, ha ezt kérte.

Ha artifactot nem tudsz készíteni, küldd el a `.cobble` fájlt, és írd meg, hogy a https://cobble-note.netlify.app oldalon a „Fájl megnyitása” menüvel nyílik meg.
