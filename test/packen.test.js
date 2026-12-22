// Gepackte Antworten der API (server/packen.js): Verfahren, gleicher Inhalt, nur freigegebene Routen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { AB_BYTE, verfahren } from '../server/packen.js'
import { adminCookie, anfrage, umgebung } from './hilfe.js'

test('Verfahren nach Accept-Encoding', () => {
  assert.equal(verfahren('gzip, deflate, br'), 'br')
  assert.equal(verfahren('gzip, deflate'), 'gzip', 'http: Browser nennen Brotli nur über https')
  assert.equal(verfahren('BR;q=1.0, gzip;q=0.8'), 'br')
  assert.equal(verfahren('br;q=0, gzip'), 'gzip')
  assert.equal(verfahren('gzip;q=0.000, br;q=0'), null)
  for (const k of [undefined, '', 'identity', 'deflate', 'zstd']) assert.equal(verfahren(k), null, String(k))
})

test('Große Antworten kommen gepackt mit demselben Inhalt, kleine und Antworten mit Geheimnissen nie', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const cookie = await adminCookie(u.app)
  const holen = (url, kopf = {}) => u.app.inject({ method: 'GET', url, headers: { cookie, ...kopf } })
  await anfrage(u.app, 'POST', '/api/v1/orte', { cookie, daten: { name: 'Keller', standardgeraete: true } })
  for (const url of ['/api/v1/geraete', '/api/v1/katalog/begriffe', '/api/v1/offline']) {
    const klar = await holen(url)
    assert.equal(klar.statusCode, 200, url); assert.equal(klar.headers['content-encoding'], undefined); assert.equal(klar.headers.vary, 'Accept-Encoding')
    const br = await holen(url, { 'accept-encoding': 'gzip, deflate, br' })
    if (klar.body.length < AB_BYTE) { assert.equal(br.headers['content-encoding'], undefined, `${url}: klein, ungepackt`); continue }
    const gz = await holen(url, { 'accept-encoding': 'gzip, deflate' })
    assert.equal(br.headers['content-encoding'], 'br'); assert.equal(gz.headers['content-encoding'], 'gzip')
    assert.equal(brotliDecompressSync(br.rawPayload).toString(), klar.body); assert.equal(gunzipSync(gz.rawPayload).toString(), klar.body)
    assert.equal(Number(br.headers['content-length']), br.rawPayload.length)
    assert.equal(br.headers['content-type'], klar.headers['content-type']); assert.equal(br.headers['cache-control'], 'no-store')
    assert.ok(br.rawPayload.length < klar.rawPayload.length / 2, url)
  }
  assert.ok((await holen('/api/v1/geraete')).body.length > AB_BYTE)
  // Fehler bleiben ungepackt
  const fehler = await u.app.inject({ method: 'GET', url: '/api/v1/geraete', headers: { 'accept-encoding': 'br' } })
  assert.equal(fehler.statusCode, 401); assert.equal(fehler.headers['content-encoding'], undefined)

  // Feste Liste: Eine Route kommt nur nach Durchsicht hinzu (kein Passwort, Code, Schlüssel oder Token in der Antwort).
  assert.deepEqual([...new Set(u.app.routen.filter(r => r.config?.packen).map(r => r.url))].sort(), [
    '/api/v1/abgleich', '/api/v1/benutzer/:id/daten', '/api/v1/geraete', '/api/v1/katalog/begriffe', '/api/v1/katalog/uebungen',
    '/api/v1/katalog/uebungen/:id', '/api/v1/offline'])
})
