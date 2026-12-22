// Haltbarkeit der Dateien mit Prüfsumme im Namen: Der Server (Cache-Control) und der Service Worker der App (web/sw.js) müssen
// dieselben Namen erkennen, auch die mit zwei Endungen (Bewegung und Formen der 3D-Ansicht).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { umgebung } from './hilfe.js'

test('3D-Dateien mit Prüfsumme im Namen bleiben liegen, alle anderen fragt der Browser nach', async (t) => {
  const modelle = await mkdtemp(join(tmpdir(), 'ks-modelle-'))
  await mkdir(join(modelle, 'Uebungen'))
  const fest = ['technik.0123456789ab.js', 'Uebungen/x_maennlich.0123456789ab.form.bin', 'Uebungen/x_maennlich.0123456789ab.bew.bin', 'Uebungen/x.0123456789ab.glb']
  const lose = ['index.html', 'app.webmanifest', 'offline.json', 'Uebungen/x_maennlich.form.bin']
  for (const n of [...fest, ...lose]) { await writeFile(join(modelle, n), 'Inhalt ' + n); await writeFile(join(modelle, n + '.gz'), gzipSync('Inhalt ' + n)) }
  const u = await umgebung({ KS_MODELLE_ORDNER: modelle })
  t.after(() => u.ende())
  const muster = (await readFile(new URL('../web/sw.js', import.meta.url), 'utf8')).match(/^const GEPRUEFT = \/(.+)\/$/m)
  assert.ok(muster, 'Muster in web/sw.js')
  const imCache = new RegExp(muster[1])
  for (const [namen, kopf, treffer] of [[fest, 'public, max-age=31536000, immutable', true], [lose, 'no-cache', false]]) {
    for (const n of namen) for (const packen of ['gzip', 'identity']) {
      const r = await u.app.inject({ method: 'GET', url: '/3d/' + n, headers: { 'accept-encoding': packen } })
      assert.equal(r.statusCode, 200, n); assert.equal(r.headers['content-encoding'], packen === 'gzip' ? 'gzip' : undefined, n)
      assert.equal(r.headers['cache-control'], kopf, `${n} (${packen})`)
      assert.equal(imCache.test('/3d/' + n), treffer, `${n} im Service Worker`)
    }
  }
})

test('Übungsdateien, die nur gepackt im Modell-Paket liegen, kommen mit und ohne gzip richtig an', async (t) => {
  const modelle = await mkdtemp(join(tmpdir(), 'ks-modelle-'))
  await mkdir(join(modelle, 'Uebungen'))
  await writeFile(join(modelle, 'index.html'), '<!doctype html><title>3D</title>')
  const inhalt = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251)), name = 'kh_curl_maennlich.0123456789ab.form.bin'
  await writeFile(join(modelle, 'Uebungen', name + '.gz'), gzipSync(inhalt))
  const u = await umgebung({ KS_MODELLE_ORDNER: modelle })
  t.after(() => u.ende())
  const holen = (url, packen, method = 'GET') => u.app.inject({ method, url, headers: packen ? { 'accept-encoding': packen } : {} })
  for (const packen of ['gzip, deflate, br', 'br, gzip;q=0.5', '*', 'identity', 'br', null]) {
    const r = await holen('/3d/Uebungen/' + name, packen), gepackt = r.headers['content-encoding'] === 'gzip'
    assert.equal(r.statusCode, 200, String(packen))
    assert.equal(gepackt, /gzip|\*/.test(packen || ''), String(packen))
    assert.deepEqual(gepackt ? gunzipSync(r.rawPayload) : r.rawPayload, inhalt, String(packen))
    assert.equal(r.headers['content-type'], 'application/octet-stream', String(packen))
    assert.equal(r.headers['cache-control'], 'public, max-age=31536000, immutable', String(packen))
    assert.match(r.headers.vary || '', /accept-encoding/i, String(packen))
    assert.ok(r.headers['content-security-policy'], String(packen))
  }
  assert.equal((await holen('/3d/Uebungen/' + name, 'identity', 'HEAD')).statusCode, 200)
  // Fehlende Dateien und Pfade nach oben bleiben, was sie waren
  for (const p of ['/3d/Uebungen/fehlt.0123456789ab.form.bin', '/3d/Uebungen/..%2findex.0123456789ab.bin']) for (const packen of ['gzip', 'identity']) assert.ok([404, 410].includes((await holen(p, packen)).statusCode), p)
})
