// A kész appból egyetlen HTML fájlt csinál (dist-egyfajl/index.html), hogy telepítés nélkül is továbbadható legyen.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
let html = readFileSync('dist/index.html', 'utf8')
html = html.replace(/<link rel="(icon|manifest|modulepreload)"[^>]*>\n?/g, '')
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/, (_, f) => `<style>${readFileSync('dist/' + f, 'utf8')}</style>`)
let js = ''
html = html.replace(/\s*<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/, (_, f) => { js = readFileSync('dist/' + f, 'utf8'); return '' })
html = html.replace('</body>', () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '\\x3C!--')}</script>\n</body>`)
mkdirSync('dist-egyfajl', { recursive: true })
writeFileSync('dist-egyfajl/index.html', html)
console.log('dist-egyfajl/index.html', Math.round(html.length / 1024) + ' kB')
