import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
// A skill mindig az aktuális szerkesztőt és formátumleírást viszi magával.
mkdirSync('skill/cobble/assets', { recursive: true })
copyFileSync('dist-egyfajl/index.html', 'skill/cobble/assets/nezet.html')
writeFileSync('skill/cobble/formatum.md', readFileSync('FORMATUM.md'))
