// Baut die App nach web/dist: Dateien mit Prüfsumme im Namen, index.html ohne.
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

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
await copyFile(hier + 'schrift/Manrope-Lizenz.txt', dist + 'schrift/Manrope-Lizenz.txt')
await copyFile(hier + 'app.webmanifest', dist + 'app.webmanifest')
const html = (await readFile(hier + 'index.html', 'utf8')).replace('%APP%', appName).replace('%STIL%', stilName)
await writeFile(dist + 'index.html', html)
// Service Worker: legt die Seite und alle App-Dateien beim Einrichten ab; die Version ändert sich mit jeder App-Datei.
const kern = ['/', '/' + appName, '/' + stilName, '/schrift/' + schriftName, '/icon.svg', '/app.webmanifest']
const sw = (await readFile(hier + 'sw.js', 'utf8')).replace("'@KERN@'", JSON.stringify(kern)).replace('@VERSION@', kurz(Buffer.from(kern.join() + html)))
await writeFile(dist + 'sw.js', sw)
console.log(`web/dist: ${appName} (${(js.length / 1024).toFixed(1)} KB), ${stilName}, Sprachen: ${sprachen.map(n => n.slice(0, -5)).join(', ')}`)
