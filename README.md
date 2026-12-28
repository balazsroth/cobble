# Cobble

Blokkos szerkesztő saját, olvasható fájlformátummal (`.cobble`). A formátum leírása: [FORMATUM.md](FORMATUM.md).

## Indítás

Node.js 22 vagy újabb kell hozzá.

```
npm install
npm run dev
```

A kiírt `http://localhost:...` címet Chrome-ban vagy Edge-ben nyisd meg.

## Telepítés appként

```
npm run build
npm run preview
```

A megnyíló oldalt a címsor telepítés gombjával teheted a gépre. Telepítve a `.cobble` fájlok dupla kattintásra is megnyithatók vele. Ehhez a kiszolgálónak futnia kell legalább az első indításkor, ezért tartós használathoz jobb feltenni a `dist` mappát egy tárhelyre (például Netlify).

## Frissítés

* **Weboldal:** minden, ami a `main` ágra kerül, magától kikerül a https://cobble-note.netlify.app címre. Hibás teszt esetén a régi változat marad.
* **Windows app:** írd át a verziót a `src-tauri/tauri.conf.json` fájlban, töltsd fel, majd a GitHubon az Actions fül Windows telepítő sorában nyomd meg a Run workflow gombot. A GitHub megépíti, kipróbálja, és kiteszi a telepítőt a skillel együtt a Releases oldalra.

## Parancsok

| Parancs | Mit csinál |
| --- | --- |
| `npm test` | A formátum tesztjei, 10 000 véletlen lappal |
| `npm run build` | Kész app a `dist` mappába |
| `npm run exe` | Windowsos telepítő (Windowson futtatva, Rust kell hozzá) |
| `npm run skill` | Frissíti a `skill/cobble` mappát az aktuális szerkesztővel |
| `npm run egyfajl` | Az egész app egyetlen HTML fájlban, a `dist-egyfajl` mappába |

## Felépítés

| Fájl | Feladata |
| --- | --- |
| `src/format.ts` | A `.cobble` fájl olvasása és írása |
| `src/table-model.ts` | A táblázat számításai: szűrés, rendezés, összegzés |
| `src/table-view.ts` | A táblázat felülete |
| `src/editor.ts` | Blokkok, / menü, húzás, formázás |
| `src/store.ts` | Hol vannak a lapok: böngésző, mappa, egy fájl |
| `src/main.ts` | Oldalsáv, mentés, megnyitás, letöltés |
| `src/native.ts` | Híd a Windows-fájlokhoz |
| `src-tauri/` | A Windowsos app (Rust) és a telepítő (`windows/telepito.nsi`) |
| `skill/cobble/` | A Claude skill |

Az exe alapból a `Dokumentumok\Cobble` mappát használja. A mappába kívülről írt lapok maguktól megjelennek.
