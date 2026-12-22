// Unterlegene Fassungen bleiben begrenzt
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'

const uuid = () => crypto.randomUUID()
const entscheidung = (inhalt) => ({ zeit: '2026-12-20T07:00:00.000Z', art: 'VORSCHLAG', regelversion: '1.7', katalogstand: '1.33', grund: 'test.grund', daten: { x: inhalt }, einheit_id: null, zurueckgezogen_am: null })

test('Unterlegene Fassungen bleiben begrenzt', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const r0 = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'Anna' } })
  const annaId = r0.json.benutzer.id
  const c0 = await anmelden(app, 'anna', r0.json.passwort)
  const anna = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c0, daten: { alt: r0.json.passwort, neu: 'Training-Passwort-9' } })).cookie
  const ab = (aenderungen) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie: anna, daten: { seit: 0, aenderungen } })
  const id = uuid()
  const neu = await ab([{ tabelle: 'entscheidung', id, daten: entscheidung('klein'), geaendert_geraet: '2026-12-20T08:00:00.000Z' }])
  assert.equal(neu.json.ergebnisse[0].status, 'ok', neu.body)
  const alt = (inhalt) => ab([{ tabelle: 'entscheidung', id, version_basis: null, daten: entscheidung(inhalt), geaendert_geraet: '2026-12-01T08:00:00.000Z' }])

  await t.test('eine übergroße Fassung wird abgelehnt statt gespeichert', async () => {
    const r = await alt('a'.repeat(1_000_000))
    const { rows: [g] } = await pool.query('SELECT coalesce(max(octet_length(unterlegen::text)), 0)::int AS n FROM abgleich_konflikt WHERE benutzer_id = $1', [annaId])
    assert.equal(r.json.ergebnisse[0].fehler, 'abgleich.schema')
    assert.ok(g.n < 100_000)
  })
  await t.test('die Ansichten sind nach Byte begrenzt', async () => {
    for (let i = 0; i < 60; i++) assert.equal((await alt(String(i).padStart(4, '0') + 'b'.repeat(50_000))).json.ergebnisse[0].status, 'konflikt')
    const r = await anfrage(app, 'GET', '/api/v1/ich/konflikte', { cookie: anna })
    const a = await anfrage(app, 'GET', `/api/v1/benutzer/${annaId}/daten`, { cookie: admin })
    assert.ok(r.json.length >= 1 && r.body.length < 1_200_000)
    assert.ok(a.json.konflikte.length >= 1 && a.body.length < 1_400_000)
    // Nach „gesehen“ folgen die nächsten: keine Fassung geht verloren
    await anfrage(app, 'POST', '/api/v1/ich/konflikte/gesehen', { cookie: anna, daten: { ids: r.json.map(x => x.id) } })
    const n = await anfrage(app, 'GET', '/api/v1/ich/konflikte', { cookie: anna })
    assert.ok(n.json.length >= 1 && !n.json.some(x => r.json.some(y => y.id === x.id)))
  })
})
