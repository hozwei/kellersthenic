// Schreibanfragen einer Person warten an ihrer Sperre, ohne die Poolverbindungen aller zu belegen
import { test } from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'

const frist = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r({ status: 'keine Antwort in ' + ms + ' ms' }), ms).unref())])

test('Sperre je Person: andere kommen weiter dran', async (t) => {
  const u = await umgebung()
  const halter = new pg.Client({ ...u.e.db, database: u.db.name })
  t.after(async () => { await halter.end(); await u.ende() })
  const { app } = u
  const admin = await adminCookie(app)
  const neu = async (name) => {
    const r = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name, anzeigename: name } })
    const c = await anmelden(app, name, r.json.passwort)
    return { id: r.json.benutzer.id, cookie: (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c, daten: { alt: r.json.passwort, neu: 'Training-Passwort-9' } })).cookie }
  }
  const anna = await neu('anna'), bert = await neu('bert')
  const vb = await anfrage(app, 'POST', '/api/v1/verbindungen', { cookie: admin, daten: { name: 'App', richtung: 'beide', benutzer: [anna.id] } })
  await anfrage(app, 'PATCH', '/api/v1/verbindungen/' + vb.json.verbindung.id, { cookie: admin, daten: { aktiv: true } })
  const token = { authorization: 'Bearer ' + vb.json.token }
  const wege = {
    'POST /abgleich': () => anfrage(app, 'POST', '/api/v1/abgleich', { cookie: anna.cookie, daten: { seit: 0, aenderungen: [] } }),
    'POST /coach/vorschlag': () => anfrage(app, 'POST', '/api/v1/coach/vorschlag', { cookie: anna.cookie, daten: { aktion: 'vorschlag', zone: 'Europe/Berlin' } }),
    'PUT /ich/geraeteauswahl': () => anfrage(app, 'PUT', '/api/v1/ich/geraeteauswahl', { cookie: anna.cookie, daten: { auswahl: [] } }),
    'GET /verbindung/…/aenderungen': () => anfrage(app, 'GET', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, { origin: null, kopf: token }),
    'POST /verbindung/…/aenderungen': () => anfrage(app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, { origin: null, kopf: token, daten: { aenderungen: [] } })
  }
  // Eine lange Schreibanfrage derselben Person: Sperre der Person von außen gehalten
  await halter.connect()
  for (const [name, los] of Object.entries(wege)) await t.test(name, async () => {
    await halter.query(`SELECT pg_advisory_lock(hashtextextended('abgleich:' || $1::text, 0))`, [anna.id])
    let gesund, ich, laeufe
    try {
      laeufe = Array.from({ length: 20 }, los)
      await new Promise(r => setTimeout(r, 500))
      ;[gesund, ich] = await Promise.all([frist(anfrage(app, 'GET', '/api/v1/gesundheit'), 3000), frist(anfrage(app, 'GET', '/api/v1/ich', { cookie: bert.cookie }), 3000)])
    } finally { await halter.query(`SELECT pg_advisory_unlock(hashtextextended('abgleich:' || $1::text, 0))`, [anna.id]) }
    const st = (await Promise.all(laeufe)).map(r => r.status)
    const zahl = st.reduce((a, s) => ({ ...a, [s]: (a[s] || 0) + 1 }), {})
    assert.equal(gesund.status, 200, 'Gesundheit antwortet')
    assert.equal(ich.status, 200, 'andere Person bekommt eine Antwort')
    assert.ok((zahl[200] || 0) >= 6 && Object.keys(zahl).every(s => ['200', '429'].includes(s)), JSON.stringify(zahl))
  })
})
