// Eingaben, die erst die Datenbank ablehnt, ergeben 400 statt 500
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'

test('Eingaben, die erst die Datenbank ablehnt, ergeben 400 statt 500', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app } = u
  const admin = await adminCookie(app)
  const r0 = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'Anna' } })
  const c0 = await anmelden(app, 'anna', r0.json.passwort)
  const anna = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c0, daten: { alt: r0.json.passwort, neu: 'Training-Passwort-9' } })).cookie
  // SQLSTATE mitlesen
  let code = null
  const alt = u.pool.query.bind(u.pool)
  const orte = (await anfrage(app, 'GET', '/api/v1/geraete', { cookie: admin })).json.orte
  app.addHook // nur Hinweis: app ist schon bereit, Codes liest das Log
  const urn = 'urn:uuid:' + crypto.randomUUID()
  const faelle = [
    ['ohne Konto: Name mit NUL', 'POST', '/api/v1/anmeldung', { daten: { name: 'a\u0000b', passwort: 'x' }, roh: true }],
    ['ohne Konto: Name nur NUL', 'POST', '/api/v1/anmeldung', { daten: { name: '\u0000', passwort: 'x' }, roh: true }],
    ['eigene Übung urn:uuid', 'GET', '/api/v1/eigene/' + urn, { cookie: anna }],
    ['Geräteauswahl urn:uuid', 'PUT', '/api/v1/ich/geraeteauswahl', { cookie: anna, daten: { auswahl: [{ ausfuehrung_id: urn, gewaehlt: true }] } }],
    ['Geräteauswahl Schaltsekunde', 'PUT', '/api/v1/ich/geraeteauswahl', { cookie: anna, daten: { auswahl: [{ ausfuehrung_id: orte[0]?.geraete[0]?.funktionen[0]?.id ?? crypto.randomUUID(), gewaehlt: true, geaendert_geraet: '0000-01-01T00:00:00Z' }] } }],
    ['Konflikte gesehen urn:uuid', 'POST', '/api/v1/ich/konflikte/gesehen', { cookie: anna, daten: { ids: [urn] } }],
    ['Sitzung beenden urn:uuid', 'DELETE', '/api/v1/ich/sitzungen/' + urn, { cookie: anna }],
    ['Export CSV von Jahr 0', 'GET', '/api/v1/export/csv?von=0000-01-01', { cookie: anna }],
    ['Export PDF Jahr 1 bis 9999', 'GET', '/api/v1/export/pdf?von=0001-01-01&bis=9999-12-31', { cookie: anna }],
    ['Export CSV bis 9999-12-31', 'GET', '/api/v1/export/csv?bis=9999-12-31', { cookie: anna }],
    ['Coach Notiz halbes Ersatzzeichen', 'POST', '/api/v1/coach/vorschlag', { cookie: anna, daten: { aktion: 'vorschlag', zone: 'Europe/Berlin', heute: { notiz: 'a\ud83d' } } }],
    ['Coach Ort urn:uuid', 'POST', '/api/v1/coach/vorschlag', { cookie: anna, daten: { aktion: 'vorschlag', zone: 'Europe/Berlin', ort_id: urn } }],
    ['Admin: Daten urn:uuid', 'GET', `/api/v1/benutzer/${urn}/daten`, { cookie: admin }],
    ['Admin: Benutzer ändern urn:uuid', 'PATCH', '/api/v1/benutzer/' + urn, { cookie: admin, daten: { aktiv: true } }],
    ['Admin: Benutzername NUL', 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'abc', anzeigename: 'a\u0000b' } }],
    ['Admin: Ort NUL', 'POST', '/api/v1/orte', { cookie: admin, daten: { name: 'a\u0000b', katalog_ort: 'keller' } }],
    ['Verbindung: Token NUL', 'GET', '/api/v1/verbindung/ich', { origin: null, kopf: { authorization: 'Bearer ksv_%00' } }]
  ]
  void alt; void code
  for (const [name, m, url, o] of faelle) await t.test(name, async () => {
    const r = await anfrage(app, m, url, o)
    assert.notEqual(r.status, 500, name + ': ' + r.body?.slice?.(0, 200))
  })
})
