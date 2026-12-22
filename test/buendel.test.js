// S3-10: Was im Bündel der App an jeden Browser geht, steht unter „dependencies“. Nur diese Pakete prüfen npm audit --omit=dev (CI, nachts)
// und der Image-Scan; devDependencies sind reine Werkzeuge.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

test('Pakete im Bündel der App stehen unter dependencies', async () => {
  const wurzel = new URL('../', import.meta.url), pkg = JSON.parse(await readFile(new URL('package.json', wurzel), 'utf8'))
  const lock = JSON.parse(await readFile(new URL('package-lock.json', wurzel), 'utf8'))
  const r = await build({ entryPoints: [fileURLToPath(new URL('web/src/main.jsx', wurzel))], bundle: true, write: false, metafile: true, format: 'esm', target: 'es2022', jsx: 'automatic', jsxImportSource: 'preact',
    loader: { '.json': 'json' }, external: ['ks:sprachen'], logLevel: 'silent' })
  const pakete = new Set(Object.keys(r.metafile.inputs).map(p => p.match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1]).filter(Boolean))
  assert.ok(pakete.has('preact'), 'Metafile gelesen: ' + [...pakete])
  assert.deepEqual([...pakete].filter(n => !pkg.dependencies[n] || lock.packages['node_modules/' + n]?.dev).sort(), [], 'nur unter devDependencies, werden aber ausgeliefert')
})
