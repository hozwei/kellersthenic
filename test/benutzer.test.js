import { test } from 'node:test'
import assert from 'node:assert/strict'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'

test('Benutzerverwaltung und Rollen', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const { rows: [chef] } = await pool.query(`SELECT id FROM benutzer WHERE name = 'chef'`)

  // anlegen mit erzeugtem Passwort
  const neu = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'Anna' } })
  assert.equal(neu.status, 201)
  assert.equal(neu.json.benutzer.rolle, 'benutzer')
  assert.equal(neu.json.benutzer.passwort_aendern, true)
  assert.ok(neu.json.passwort.length >= 15)
  assert.equal((await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'Doppelt' } })).status, 409)
  assert.equal((await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'Anna Groß', anzeigename: 'X' } })).status, 400)
  assert.equal((await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'bert', anzeigename: 'B', extra: 1 } })).status, 400, 'unbekannte Felder abgelehnt')
  const annaId = neu.json.benutzer.id

  // Benutzer darf keine Admin-Routen
  let anna = await anmelden(app, 'anna', neu.json.passwort)
  anna = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: anna, daten: { alt: neu.json.passwort, neu: 'Blaues-Fahrrad-41' } })).cookie
  for (const [m, p] of [['GET', '/api/v1/benutzer'], ['POST', '/api/v1/benutzer'], ['GET', '/api/v1/sicherungen'], ['PATCH', `/api/v1/benutzer/${chef.id}`]]) {
    const r = await anfrage(app, m, p, { cookie: anna, daten: m === 'GET' ? undefined : { rolle: 'benutzer' } })
    assert.equal(r.status, 403, `${m} ${p}`)
  }

  // erster Admin ist geschützt, auch vor anderen Admins
  const zumAdmin = await anfrage(app, 'PATCH', `/api/v1/benutzer/${annaId}`, { cookie: admin, daten: { rolle: 'admin' } })
  assert.equal(zumAdmin.json.rolle, 'admin')
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: anna })).status, 401, 'Rollenwechsel beendet Sitzungen')
  anna = await anmelden(app, 'anna', 'Blaues-Fahrrad-41')
  assert.equal((await anfrage(app, 'PATCH', `/api/v1/benutzer/${chef.id}`, { cookie: anna, daten: { rolle: 'benutzer' } })).json.fehler, 'benutzer.erster_admin')
  assert.equal((await anfrage(app, 'PATCH', `/api/v1/benutzer/${chef.id}`, { cookie: anna, daten: { aktiv: false } })).json.fehler, 'benutzer.erster_admin')
  assert.equal((await anfrage(app, 'DELETE', `/api/v1/benutzer/${chef.id}`, { cookie: anna })).json.fehler, 'benutzer.erster_admin')
  assert.equal((await anfrage(app, 'POST', `/api/v1/benutzer/${chef.id}/passwort`, { cookie: anna })).json.fehler, 'benutzer.erster_admin_passwort', 'kein Übernehmen über Passwort-Reset')
  assert.equal((await anfrage(app, 'PATCH', `/api/v1/benutzer/${chef.id}`, { cookie: anna, daten: { anzeigename: 'Der Chef' } })).json.anzeigename, 'Der Chef')

  // Admin stuft sich selbst herab (erlaubt, es bleibt der erste Admin)
  const selbst = await anfrage(app, 'PATCH', `/api/v1/benutzer/${annaId}`, { cookie: anna, daten: { rolle: 'benutzer' } })
  assert.equal(selbst.json.rolle, 'benutzer')
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: anna })).json.rolle, 'benutzer', 'eigene Sitzung bleibt')

  // Passwort zurücksetzen, deaktivieren, löschen
  const pw = await anfrage(app, 'POST', `/api/v1/benutzer/${annaId}/passwort`, { cookie: admin })
  assert.equal(pw.status, 200)
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: anna })).status, 401)
  const aus = await anfrage(app, 'PATCH', `/api/v1/benutzer/${annaId}`, { cookie: admin, daten: { aktiv: false } })
  assert.equal(aus.json.aktiv, false)
  assert.equal((await anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: pw.json.passwort } })).status, 401)
  assert.equal((await anfrage(app, 'DELETE', `/api/v1/benutzer/${chef.id}`, { cookie: admin })).status, 409)
  assert.equal((await anfrage(app, 'DELETE', `/api/v1/benutzer/${annaId}`, { cookie: admin })).status, 204)
  assert.equal((await anfrage(app, 'GET', '/api/v1/benutzer', { cookie: admin })).json.length, 1)

  const { rows: prot } = await pool.query("SELECT aktion FROM protokoll WHERE aktion NOT LIKE 'anmeldung.%' ORDER BY id")
  assert.deepEqual(prot.map(r => r.aktion), ['benutzer.erster_admin', 'passwort.geaendert', 'totp.eingerichtet', 'benutzer.angelegt', 'passwort.geaendert', 'totp.eingerichtet', 'benutzer.rolle', 'benutzer.rolle', 'benutzer.passwort_zurueckgesetzt', 'benutzer.deaktiviert', 'benutzer.geloescht'])
})
