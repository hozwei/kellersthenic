// S3-5: Eine fehlende Datei ist ein Fehler (404, bei der 3D-Ansicht 410) und nie die Startseite der App; Seiten der App behalten den Rückfall.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { umgebung } from './hilfe.js'

test('Fehlende Dateien (alte Namen nach einem Update) kommen als Fehler, Seiten als Startseite', async (t) => {
  const o = mkdtempSync(join(tmpdir(), 'ks-3d-')); writeFileSync(join(o, 'index.html'), '<!doctype html><title>3D</title>'); writeFileSync(join(o, 'stil.0123456789ab.css'), 'body{}')
  const u = await umgebung({ KS_MODELLE_ORDNER: o }); t.after(() => u.ende())
  const holen = async (url) => { const r = await u.app.inject({ method: 'GET', url }); return [r.statusCode, String(r.headers['content-type']).split(';')[0]] }
  for (const p of ['/', '/anmelden', '/anmelden?fehler=oidc.fehler', '/irgendwas']) assert.deepEqual(await holen(p), [200, 'text/html'], p)
  assert.deepEqual(await holen('/3d/'), [200, 'text/html']); assert.deepEqual(await holen('/3d/stil.0123456789ab.css'), [200, 'text/css'])
  for (const p of ['/app.000000000000.js', '/stil.000000000000.css?x=1', '/favicon.ico']) assert.equal((await holen(p))[0], 404, p)
  // 3D-Ansicht: 410, und nie zwischengespeichert (Chromium behält eine 410 sonst; nach einem Rückweg fehlte die Datei weiter)
  for (const p of ['/3d/stil.000000000000.css', '/3d/Uebungen/x_maennlich.000000000000.bew.bin', '/3d/gibtsnicht']) {
    const r = await u.app.inject({ method: 'GET', url: p }); assert.equal(r.statusCode, 410, p); assert.equal(r.headers['cache-control'], 'no-store', p)
  }
})
