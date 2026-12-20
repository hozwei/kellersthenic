import { test } from 'node:test'
import assert from 'node:assert/strict'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'
import { VERSION } from '../server/version.js'

test('Anmeldung, Passwortpflicht, Sitzungen, Herkunft', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u

  assert.equal((await anfrage(app, 'GET', '/api/v1/ich')).status, 401)
  const falsch = await anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'falsch-falsch' } })
  assert.equal(falsch.status, 401)
  assert.equal(falsch.json.fehler, 'anmeldung.falsch')
  const unbekannt = await anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'niemand', passwort: 'x' } })
  assert.equal(unbekannt.json.fehler, 'anmeldung.falsch', 'gleiche Antwort für unbekannte Namen')

  // fremde oder fehlende Herkunft
  assert.equal((await anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Start-Passwort-1' }, origin: 'https://boese.example' })).status, 403)
  assert.equal((await anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Start-Passwort-1' }, origin: null })).status, 403)

  const c1 = await anmelden(app, 'chef', 'Start-Passwort-1')
  assert.match(c1, /^ks=/, 'ohne https kein __Host-Präfix')
  const ich = await anfrage(app, 'GET', '/api/v1/ich', { cookie: c1 })
  assert.equal(ich.json.passwort_aendern, true)
  assert.equal(ich.json.passwort_hash, undefined, 'kein Hash in Antworten')
  assert.equal((await anfrage(app, 'GET', '/api/v1/benutzer', { cookie: c1 })).json.fehler, 'fehler.passwort_aendern')

  // Passwortregeln
  for (const [neu, fehler] of [['kurz', 'passwort.zu_kurz'], ['1234567890', 'passwort.zu_haeufig'], ['Start-Passwort-1', 'passwort.gleich']]) {
    const r = await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c1, daten: { alt: 'Start-Passwort-1', neu } })
    assert.equal(r.json.fehler, fehler)
  }
  assert.equal((await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c1, daten: { alt: 'falsch', neu: 'Gut-Genug-123' } })).json.fehler, 'passwort.alt_falsch')

  const c2 = await anmelden(app, 'chef', 'Start-Passwort-1')
  const w = await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c1, daten: { alt: 'Start-Passwort-1', neu: 'Eigenes-Passwort-2' } })
  assert.equal(w.status, 200)
  assert.ok(w.cookie && w.cookie !== c1, 'neue Sitzung nach Passwortwechsel')
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: c1 })).status, 401, 'alte Sitzung beendet')
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: c2 })).status, 401, 'andere Sitzung beendet')
  assert.equal((await anfrage(app, 'GET', '/api/v1/benutzer', { cookie: w.cookie })).status, 200)

  // Token liegt nur als Hash in der Datenbank
  const token = w.cookie.split('=')[1]
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM sitzung WHERE token_hash = $1::bytea', [Buffer.from(token)])
  assert.equal(rows[0].n, 0)

  const ab = await anfrage(app, 'POST', '/api/v1/abmeldung', { cookie: w.cookie })
  assert.equal(ab.status, 200)
  assert.match([].concat(ab.headers['set-cookie']).join(), /ks=;.*HttpOnly.*SameSite=Lax/i, 'Cookie mit gleichen Optionen gelöscht')
  // X-Forwarded-For wird ohne KS_PROXY ignoriert
  await anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'falsch' }, kopf: { 'x-forwarded-for': '6.6.6.6' } })
  const { rows: v } = await pool.query(`SELECT adresse FROM anmeldeversuch`)
  assert.equal(v[0].adresse, '127.0.0.1')
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: w.cookie })).status, 401)
})

test('Sperre nach Fehlversuchen', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  for (let i = 0; i < 5; i++) await anfrage(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'falsch' + i } })
  const r = await anfrage(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Start-Passwort-1' } })
  assert.equal(r.status, 429)
  assert.equal(r.json.fehler, 'anmeldung.gesperrt')
  assert.match(r.json.meldung, /1 Minuten/)
})

test('Gesundheit, Kopfzeilen, App-Auslieferung', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const g = await anfrage(u.app, 'GET', '/api/v1/gesundheit')
  assert.deepEqual(g.json, { ok: true, version: VERSION })
  assert.match(VERSION, /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/, 'Version aus package.json')
  assert.match(g.headers['content-security-policy'], /default-src 'self'/)
  assert.match(g.headers['content-security-policy'], /frame-ancestors 'none'/)
  assert.equal(g.headers['x-content-type-options'], 'nosniff')
  const start = await anfrage(u.app, 'GET', '/irgendwo/tief')
  assert.equal(start.status, 200)
  assert.match(start.body, /<div id="app">/)
  assert.equal(start.headers['cache-control'], 'no-cache')
  const api = await anfrage(u.app, 'GET', '/api/v1/gibtsnicht')
  assert.equal(api.status, 404)
  const admin = await adminCookie(u.app)
  assert.ok(admin)
})
