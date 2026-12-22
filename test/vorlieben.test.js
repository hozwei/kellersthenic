// Favoriten, bleibende Übungsnotizen und offene Beschwerden (Schlüssel in coach_zustand, Migration 0015).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { unzipSync, strFromU8 } from 'fflate'
import { adminCookie, anfrage, umgebung } from './hilfe.js'
import { zeilenLesen } from '../server/module/coach.js'

test('Vorlieben: abgleichen, im Export, der Coach liest keine Notizen; offene Beschwerden halten Vorschläge an', async (t) => {
  const { app, pool, ende } = await umgebung(); t.after(ende)
  const cookie = await adminCookie(app)
  const eigene = randomUUID()
  const schicken = async (schluessel, daten, o = {}) => {
    const id = o.id || randomUUID()
    const r = await anfrage(app, 'POST', '/api/v1/abgleich', { cookie, daten: { seit: 0, aenderungen: [{ tabelle: 'coach_zustand', id, version_basis: o.v ?? null, daten: { schluessel, daten }, geaendert_geraet: new Date().toISOString(), geloescht: false }] } })
    return { id, status: r.status, ergebnis: r.json.ergebnisse?.[0] }
  }
  const ab = new Date().toISOString()
  for (const [s, d] of [['favorit:UEB-000001', { ab }], ['favorit:UEB-000002', { ab, aus: true }], ['favorit:' + eigene, { ab }], ['notiz:UEB-000001', { text: 'Griff eng; Bank Stufe 3', ab }]]) {
    const r = await schicken(s, d)
    assert.equal(r.status, 200); assert.ok(['uebernommen', 'neu', 'ok'].includes(r.ergebnis.status) || r.ergebnis.version > 0, s + ' ' + JSON.stringify(r.ergebnis))
  }
  assert.equal((await schicken('favorit:GRU-001', { ab })).ergebnis.status, 'abgelehnt', 'nur Übungen, keine Grundübungen')
  assert.equal((await schicken('notiz:UEB-000003', { text: 'x'.repeat(501) })).ergebnis.status, 'abgelehnt')

  const { rows: [b] } = await pool.query(`SELECT id FROM benutzer WHERE name = 'chef'`)
  const gelesen = (await zeilenLesen(pool, b.id)).coach_zustand.map(z => z.daten.schluessel)
  assert.deepEqual(gelesen, [], 'der Coach braucht weder Favoriten noch Notizen')

  const vorschlag = async () => (await anfrage(app, 'POST', '/api/v1/coach/vorschlag', { cookie, daten: { aktion: 'vorschlag', minuten: 30, zone: 'Europe/Berlin' } })).json.entscheidung
  assert.notEqual((await vorschlag()).daten.art, 'STOPP')
  const s = await schicken('beschwerden', { ab })
  const d = await vorschlag()
  assert.equal(d.daten.art, 'STOPP'); assert.equal(d.daten.grund, 'coach.grund.beschwerden_offen')
  await schicken('beschwerden', { ab, aus: true }, { id: s.id, v: s.ergebnis.version ?? 1 })
  assert.notEqual((await vorschlag()).daten.art, 'STOPP', 'aufgehoben')

  const r = await app.inject({ method: 'GET', url: '/api/v1/export/csv?bereiche=training&zone=Europe/Berlin', headers: { cookie } })
  const text = strFromU8(unzipSync(new Uint8Array(r.rawPayload))['favoriten_notizen.csv']).split('\r\n')
  assert.equal(text.filter(x => /;ja;/.test(x)).length, 2, text.join('\n'))
  assert.ok(text.some(x => x.startsWith('UEB-000001;') && x.endsWith(';ja;"Griff eng; Bank Stufe 3"')), text.join('\n'))
  assert.ok(!text.some(x => x.startsWith('UEB-000002')), 'aufgehobener Favorit fehlt')
})
