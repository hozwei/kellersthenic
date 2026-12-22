// Verbindung nur zum Schreiben bekommt keine Inhalte
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'

const uuid = () => crypto.randomUUID()
const mess = (extra = {}) => ({ art: 'gewicht', wert: 80, einheit: 'kg', gemessen_am: '2026-12-20T07:00:00.000Z', notiz: null, ...extra })
const sport = (extra = {}) => ({ art: 'andere', name: 'Laufen', datum: '2026-12-19', beginn: null, ende: null, status: 'stattgefunden', intensitaet: null, gemeldet_am: null, notiz: null, ...extra })

test('Verbindung nur zum Schreiben bekommt keine Inhalte', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app } = u
  const admin = await adminCookie(app)
  const r0 = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'Anna' } })
  const anna = r0.json.benutzer.id
  const c0 = await anmelden(app, 'anna', r0.json.passwort)
  const cookie = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c0, daten: { alt: r0.json.passwort, neu: 'Training-Passwort-9' } })).cookie
  const v = await anfrage(app, 'POST', '/api/v1/verbindungen', { cookie: admin, daten: { name: 'Waage', richtung: 'schreiben', benutzer: [anna] } })
  const vid = v.json.verbindung.id
  await anfrage(app, 'PATCH', '/api/v1/verbindungen/' + vid, { cookie: admin, daten: { aktiv: true } })
  const kopf = { authorization: 'Bearer ' + v.json.token }
  const senden = (aenderungen) => anfrage(app, 'POST', `/api/v1/verbindung/benutzer/${anna}/aenderungen`, { origin: null, kopf, daten: { seit: 0, aenderungen } })
  const ab = (aenderungen) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie, daten: { seit: 0, aenderungen } })

  await t.test('Richtung schreiben: Konflikt liefert keine Inhalte der Person', async () => {
    const m = uuid(), s = uuid()
    let r = await senden([{ tabelle: 'messwert', id: m, version_basis: null, daten: mess(), geaendert_geraet: '2026-12-20T07:00:00.000Z' }, { tabelle: 'sporttag', id: s, version_basis: null, daten: sport(), geaendert_geraet: '2026-12-19T18:00:00.000Z' }])
    assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'ok'], r.body)
    r = await ab([{ tabelle: 'messwert', id: m, version_basis: 1, daten: mess({ notiz: 'GEHEIM-Messwert', bedingung: 'GEHEIM-Bedingung', wert: 77 }), geaendert_geraet: '2026-12-20T08:00:00.000Z' }, { tabelle: 'sporttag', id: s, version_basis: 1, daten: sport({ notiz: 'GEHEIM-Sporttag' }), geaendert_geraet: '2026-12-20T08:00:00.000Z' }])
    assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'ok'], r.body)
    assert.equal((await anfrage(app, 'GET', `/api/v1/verbindung/benutzer/${anna}/aenderungen`, { origin: null, kopf })).status, 403, 'Lesen gesperrt')
    r = await senden([{ tabelle: 'messwert', id: m, version_basis: null, geloescht: true, geaendert_geraet: '2000-01-01T00:00:00Z' }, { tabelle: 'sporttag', id: s, version_basis: null, geloescht: true, geaendert_geraet: '2000-01-01T00:00:00Z' }])
    // Spuren der Abfrage
    const k = await anfrage(app, 'GET', '/api/v1/ich/konflikte', { cookie })
    const p = (await u.pool.query(`SELECT aktion, angaben FROM protokoll WHERE angaben->>'verbindung' = $1 ORDER BY id DESC LIMIT 1`, [vid])).rows
    const stand = (await u.pool.query('SELECT version, geloescht_am, notiz FROM messwert WHERE id = $1', [m])).rows[0]
    assert.equal(r.json.ergebnisse[0].status, 'konflikt'); assert.equal(r.json.ergebnisse[0].gewinner, 'server')
    assert.equal(r.json.ergebnisse[0].zeile.version, 2, 'Version bleibt für das nächste Schreiben bekannt')
    assert.ok(!r.body.includes('GEHEIM'), 'keine Inhalte: ' + r.body)
    // auch der Weg über die Übernahme: ausgelassene Felder behalten ihren Wert auf dem Server
    r = await senden([{ tabelle: 'messwert', id: m, version_basis: 2, daten: mess(), geaendert_geraet: '2026-12-21T07:00:00.000Z' }])
    assert.equal(r.json.ergebnisse[0].status, 'ok')
    assert.ok(!r.body.includes('GEHEIM'), 'keine Inhalte: ' + r.body)
  })

  await t.test('nach Umstellen von beide auf schreiben: früher bekannte Zeilen der App', async () => {
    await anfrage(app, 'PATCH', '/api/v1/verbindungen/' + vid, { cookie: admin, daten: { richtung: 'beide' } })
    const m = uuid()
    await ab([{ tabelle: 'messwert', id: m, version_basis: null, daten: mess({ wert: 90 }), geaendert_geraet: '2026-12-20T08:00:00.000Z' }])
    const bekannt = (await anfrage(app, 'GET', `/api/v1/verbindung/benutzer/${anna}/aenderungen`, { origin: null, kopf })).json.aenderungen.find(z => z.id === m)
    assert.ok(bekannt, 'ID aus der Zeit mit Leserecht')
    await anfrage(app, 'PATCH', '/api/v1/verbindungen/' + vid, { cookie: admin, daten: { richtung: 'schreiben' } })
    await ab([{ tabelle: 'messwert', id: m, version_basis: 1, daten: mess({ wert: 91, notiz: 'GEHEIM-später' }), geaendert_geraet: '2026-12-22T08:00:00.000Z' }])
    const r = await senden([{ tabelle: 'messwert', id: m, version_basis: null, geloescht: true, geaendert_geraet: '2000-01-01T00:00:00Z' }])
    assert.ok(!r.body.includes('GEHEIM'), 'keine Inhalte: ' + r.body)
  })

  await t.test('Richtung beide: Konflikt liefert weiter die ganze Zeile', async () => {
    await anfrage(app, 'PATCH', '/api/v1/verbindungen/' + vid, { cookie: admin, daten: { richtung: 'beide' } })
    const m = uuid()
    await ab([{ tabelle: 'messwert', id: m, version_basis: null, daten: mess({ wert: 90 }), geaendert_geraet: '2026-12-20T08:00:00.000Z' }])
    const r = await senden([{ tabelle: 'messwert', id: m, version_basis: null, daten: mess({ wert: 70 }), geaendert_geraet: '2000-01-01T00:00:00Z' }])
    assert.equal(r.json.ergebnisse[0].status, 'konflikt'); assert.equal(r.json.ergebnisse[0].zeile.daten.wert, 90)
  })
})
