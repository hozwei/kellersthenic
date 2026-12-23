// Auslieferung der App-Dateien (web/dist): gepackt nach Accept-Encoding, gleicher Inhalt, Kopfzeilen, Bedingte Anfragen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { umgebung } from './hilfe.js'

const dist = new URL('../web/dist/', import.meta.url)

test('Symbol der installierten App: iOS findet ein PNG, das Manifest nennt kein SVG', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const manifest = JSON.parse(await readFile(new URL('app.webmanifest', dist), 'utf8')), seite = await readFile(new URL('index.html', dist), 'utf8')
  // Mit einem SVG im Manifest zeichnet iOS statt des Symbols nur einen Buchstaben (WebKit-Fehler 256429)
  assert.ok(manifest.icons.length >= 3 && manifest.icons.every(i => i.type === 'image/png'), JSON.stringify(manifest.icons))
  const bilder = [...manifest.icons.map(i => [i.src, Number(i.sizes.split('x')[0])]), [seite.match(/rel="apple-touch-icon" href="([^"]+)"/)[1], 180], ['/apple-touch-icon.png', 180]]
  for (const [url, breite] of bilder) {
    const r = await u.app.inject({ method: 'GET', url })
    assert.equal(r.statusCode, 200, url); assert.equal(r.headers['content-type'], 'image/png', url)
    assert.deepEqual([r.rawPayload.readUInt32BE(16), r.rawPayload.readUInt32BE(20)], [breite, breite], url)
  }
})

test('App-Dateien: Brotli oder gzip, wenn der Browser es annimmt, sonst ungepackt; der Inhalt ist derselbe', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const holen = (url, headers = {}) => u.app.inject({ method: 'GET', url, headers })
  const namen = (await readdir(dist, { recursive: true })).filter(n => /\.(js|css|html|svg|webmanifest|txt|woff2)$/.test(n))
  assert.ok(namen.some(n => /^app\./.test(n)) && namen.some(n => /^stil\./.test(n)))
  for (const name of namen) {
    const roh = await readFile(new URL(name, dist))
    const pfad = name === 'index.html' ? '/' : '/' + name
    const klar = await holen(pfad)
    assert.equal(klar.statusCode, 200, name)
    assert.equal(klar.headers['content-encoding'], undefined)
    assert.ok(klar.rawPayload.equals(roh), name)
    const br = await holen(pfad, { 'accept-encoding': 'gzip, deflate, br' })
    const gz = await holen(pfad, { 'accept-encoding': 'gzip, deflate' })
    for (const r of [br, gz]) {
      assert.equal(r.statusCode, 200)
      assert.equal(r.headers['content-type'], klar.headers['content-type'], `${name}: Typ wie ungepackt`)
      assert.equal(r.headers['cache-control'], klar.headers['cache-control'], `${name}: Haltbarkeit wie ungepackt`)
      assert.match(String(r.headers.vary), /accept-encoding/i)
    }
    if (name.endsWith('.woff2')) { assert.equal(br.headers['content-encoding'], undefined); assert.ok(br.rawPayload.equals(roh)); continue }
    assert.equal(br.headers['content-encoding'], 'br'); assert.equal(gz.headers['content-encoding'], 'gzip')
    assert.ok(brotliDecompressSync(br.rawPayload).equals(roh), name); assert.ok(gunzipSync(gz.rawPayload).equals(roh), name)
    assert.ok(br.rawPayload.length < roh.length && gz.rawPayload.length < roh.length)
    assert.equal(/\.[0-9a-f]{12}\./.test(name) ? 'public, max-age=31536000, immutable' : 'no-cache', br.headers['cache-control'])
    // HEAD meldet dasselbe wie GET (Verfügbarkeitsprüfungen), auch für die Startseite
    const kopf = await u.app.inject({ method: 'HEAD', url: pfad, headers: { 'accept-encoding': 'br' } })
    assert.deepEqual([kopf.statusCode, kopf.headers['content-encoding'], kopf.headers['content-length'], kopf.rawPayload.length], [200, 'br', String(br.rawPayload.length), 0], name)
    // Unverändert: 304 mit der Marke derselben Fassung
    assert.equal((await holen(pfad, { 'accept-encoding': 'br', 'if-none-match': br.headers.etag })).statusCode, 304)
  }
  // Die gepackten Dateien selbst sind keine eigenen Adressen, und unbekannte Pfade der App geben weiter die Seite aus.
  const app = namen.find(n => /^app\./.test(n))
  assert.ok(!(await holen(`/${app}.br`)).rawPayload.equals(await readFile(new URL(app + '.br', dist))))
  const seite = await holen('/uebungen/irgendwas', { 'accept-encoding': 'br' })
  assert.equal(seite.headers['content-encoding'], 'br')
  assert.ok(brotliDecompressSync(seite.rawPayload).equals(await readFile(new URL('index.html', dist))))
})
