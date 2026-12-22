// App-Dateien und 3D-Ansicht sind öffentlich: Sie fragen die Datenbank nicht und kommen auch, wenn sie gerade fehlt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { adminCookie, umgebung } from './hilfe.js'

test('Dateien lesen keine Sitzung; die API liest sie weiter bei jeder Anfrage', async (t) => {
  const modelle = await mkdtemp(join(tmpdir(), 'ks-modelle-'))
  await writeFile(join(modelle, 'index.html'), '<!doctype html><title>3D</title>')
  const u = await umgebung({ KS_MODELLE_ORDNER: modelle })
  t.after(() => u.ende())
  const cookie = await adminCookie(u.app)
  const echt = u.pool.query
  t.after(() => { u.pool.query = echt })
  const holen = (url) => u.app.inject({ method: 'GET', url, headers: { cookie } })
  u.pool.query = async () => { throw new Error('Datenbank nicht erreichbar') }
  for (const url of ['/', '/sw.js', '/icon.svg', '/app.webmanifest', '/3d/', '/3d/index.html', '/uebungen/irgendwas']) {
    const r = await holen(url)
    assert.equal(r.statusCode, 200, url)
    assert.equal(r.headers['set-cookie'], undefined, url)
  }
  assert.equal((await holen('/api/v1/ich')).statusCode, 500)
  let abfragen = 0
  u.pool.query = function (...a) { abfragen++; return echt.apply(this, a) }
  assert.equal((await holen('/api/v1/ich')).statusCode, 200)
  assert.ok(abfragen >= 1)
  assert.equal((await u.app.inject({ method: 'GET', url: '/api/v1/ich' })).statusCode, 401, 'ohne Cookie keine Auskunft')
})
