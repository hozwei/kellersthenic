// Baut die App nach web/dist: Dateien mit Prüfsumme im Namen, index.html ohne.
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

const hier = fileURLToPath(new URL('.', import.meta.url))
const dist = hier + 'dist/'
const kurz = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12)

await rm(dist, { recursive: true, force: true })
await mkdir(dist + 'schrift', { recursive: true })
// Alle Sprachdateien in web/sprachen/ kommen in die App (Modul „ks:sprachen“); eine weitere Sprache ist nur eine weitere Datei.
const sprachen = (await readdir(hier + 'sprachen')).filter(n => /^[a-z]{2}(-[A-Z]{2})?\.json$/.test(n)).sort()
const sprachModul = {
  name: 'sprachen',
  setup(b) {
    b.onResolve({ filter: /^ks:sprachen$/ }, () => ({ path: 'ks:sprachen', namespace: 'sprachen' }))
    b.onLoad({ filter: /.*/, namespace: 'sprachen' }, () => ({
      resolveDir: hier + 'sprachen', loader: 'js',
      contents: sprachen.map((n, i) => `import s${i} from './${n}'`).join('\n') + `\nexport default { ${sprachen.map((n, i) => `${JSON.stringify(n.slice(0, -5))}: s${i}`).join(', ')} }`
    }))
  }
}
const r = await build({
  entryPoints: [hier + 'src/main.jsx'], bundle: true, format: 'esm', minify: true, write: false, target: 'es2022',
  jsx: 'automatic', jsxImportSource: 'preact', legalComments: 'eof', loader: { '.json': 'json' }, plugins: [sprachModul]
})
const js = r.outputFiles[0].contents
const appName = `app.${kurz(js)}.js`
await writeFile(dist + appName, js)
const schrift = await readFile(hier + 'schrift/Manrope.woff2')
const schriftName = `Manrope.${kurz(schrift)}.woff2`
await writeFile(dist + 'schrift/' + schriftName, schrift)
const css = (await readFile(hier + 'stil.css', 'utf8')).replace('./schrift/Manrope.woff2', `/schrift/${schriftName}`)
const stilName = `stil.${kurz(css)}.css`
await writeFile(dist + stilName, css)
await copyFile(hier + 'icon.svg', dist + 'icon.svg')
// PNG-Symbole der installierten App (werkzeuge/symbole.py): iOS nimmt kein SVG, Android braucht eines mit sicherer Zone
await mkdir(dist + 'symbole', { recursive: true })
for (const n of await readdir(hier + 'symbole')) if (n.endsWith('.png')) await copyFile(hier + 'symbole/' + n, dist + 'symbole/' + n)
// iOS sucht das Bild für den Home-Bildschirm auch unter diesem festen Namen. Ein SVG gehört nicht ins Manifest: iOS kann es dort nicht
// zeichnen und nimmt dann nur einen Buchstaben als Symbol (WebKit-Fehler 256429, 23.12.2026).
await copyFile(hier + 'symbole/apple-touch-icon.png', dist + 'apple-touch-icon.png')
await copyFile(hier + 'schrift/Manrope-Lizenz.txt', dist + 'schrift/Manrope-Lizenz.txt')
await copyFile(hier + 'app.webmanifest', dist + 'app.webmanifest')
const html = (await readFile(hier + 'index.html', 'utf8')).replace('%APP%', appName).replace('%STIL%', stilName)
await writeFile(dist + 'index.html', html)
// Service Worker: legt die Seite und alle App-Dateien beim Einrichten ab; die Version ändert sich mit jeder App-Datei und mit jeder
// Fassung der App: Die App startet mit der abgelegten Seite samt deren Kopfzeilen (CSP), eine neue Fassung legt sie neu ab.
const fassung = JSON.parse(await readFile(hier + '../package.json', 'utf8')).version
const kern = ['/', '/' + appName, '/' + stilName, '/schrift/' + schriftName, '/icon.svg', '/app.webmanifest']
const sw = (await readFile(hier + 'sw.js', 'utf8')).replace("'@KERN@'", JSON.stringify(kern)).replace('@VERSION@', kurz(Buffer.from(kern.join() + html + fassung)))
await writeFile(dist + 'sw.js', sw)
// Texte zusätzlich gepackt ablegen (.br, .gz); der Server gibt die passende Fassung aus (server/app.js, preCompressed). Gepackt wird
// so nur einmal beim Bau, dafür mit der besten Stufe. Brotli bieten Browser nur über https an, gzip immer. Die Schrift ist schon gepackt.
for (const name of (await readdir(dist, { recursive: true })).filter(n => /\.(js|css|html|svg|webmanifest|txt)$/.test(n))) {
  const roh = await readFile(dist + name)
  await writeFile(dist + name + '.br', await promisify(brotliCompress)(roh, { params: { [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT } }))
  await writeFile(dist + name + '.gz', await promisify(gzip)(roh, { level: 9 }))
}
console.log(`web/dist: ${appName} (${(js.length / 1024).toFixed(1)} KB), ${stilName}, Sprachen: ${sprachen.map(n => n.slice(0, -5)).join(', ')}`)
