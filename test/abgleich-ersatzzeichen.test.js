// Freigegebene eigene Übung: halbes Emoji und Schaltsekunde brechen den Abgleich nicht ab: unterlegene Fassung einer freigegebenen eigenen Übung, die PostgreSQL nicht als JSON oder Zeit annimmt
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { umgebung, anfrage, anmelden, adminCookie, geprueft } from './hilfe.js'

const uuid = () => crypto.randomUUID()
const eintrag = (id, grund, primaer) => geprueft({
  id, name: 'Übung ' + id.slice(-3), level: 1, technik: 1, seite: 'Beidseitig gleichzeitig', art: 'Kraft', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer, sekundaer: [], stabilisierend: [] }, sicherheit: { pruefung: 'NICHT_BEWERTET' },
  umgebung: { geraet: 'none', keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: ['drinnen'], bank: null },
  phasen: [], ordnung: { grund_id: grund, grunduebung: grund, bereich: 'Test', variante: 'V', liste: 'Auswahl', reihenfolge: Number(id.slice(4)) }
}, {})
async function katalog() {
  const o = await mkdtemp(join(tmpdir(), 'ks-gegen-kat-'))
  await writeFile(join(o, 'Katalog.json'), JSON.stringify([eintrag('UEB-000001', 'GRU-001', ['latissimus'])]))
  await writeFile(join(o, 'Grunduebungen.json'), JSON.stringify({ version: '1.0', stand: '2026-12-20', grunduebungen: [], archiv: [] }))
  await writeFile(join(o, 'Begriffe.json'), JSON.stringify({ muskel: { latissimus: 'Latissimus', bizeps: 'Bizeps' } }))
  return o
}
const uebung = (extra = {}) => ({ name: 'Handtuchrudern', status: 'eingereicht', muskeln_primaer: ['latissimus'], muskeln_sekundaer: [], funktionen: [], orte: [], daten: { art: 'kraft', dos: ['Schultern tief'] }, ...extra })
const HALB = 'x'.repeat(20) + '\ud83d' // so entsteht es beim Kürzen mitten in einem Emoji

test('Freigegebene eigene Übung: halbes Emoji und Schaltsekunde brechen den Abgleich nicht ab', async (t) => {
  const u = await umgebung({}, { katalog: await katalog() })
  t.after(() => u.ende())
  const { app } = u
  const admin = await adminCookie(app)
  const r0 = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'Anna' } })
  const c0 = await anmelden(app, 'anna', r0.json.passwort)
  const anna = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c0, daten: { alt: r0.json.passwort, neu: 'Training-Passwort-9' } })).cookie
  const ab = (aenderungen) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie: anna, daten: { seit: 0, aenderungen } })
  const mess = () => ({ tabelle: 'messwert', id: uuid(), daten: { art: 'gewicht', wert: 70, einheit: 'kg', gemessen_am: '2026-12-20T07:00:00.000Z', notiz: null } })
  const freigegeben = async () => {
    const id = uuid()
    const r = await ab([{ tabelle: 'eigene_uebung', id, daten: uebung() }])
    const version = r.json.ergebnisse[0].zeile.version
    const p = await anfrage(app, 'POST', `/api/v1/eigene/${id}/pruefung`, { cookie: admin, daten: { aktion: 'freigeben', version } })
    assert.equal(p.status, 200, p.body)
    return { id, version }
  }
  const faelle = {
    'halbes Ersatzzeichen im Namen': (f) => ({ tabelle: 'eigene_uebung', id: f.id, version_basis: f.version, daten: uebung({ name: HALB }) }),
    'halbes Ersatzzeichen in den Hinweisen': (f) => ({ tabelle: 'eigene_uebung', id: f.id, version_basis: f.version, daten: uebung({ daten: { art: 'kraft', dos: [HALB] } }) }),
    'Gerätezeit mit Schaltsekunde': (f) => ({ tabelle: 'eigene_uebung', id: f.id, version_basis: f.version, daten: uebung({ name: 'Neu' }), geaendert_geraet: '2016-12-31T23:59:60Z' })
  }
  for (const [name, bau] of Object.entries(faelle)) await t.test(name, async () => {
    const f = await freigegeben()
    const korb = [bau(f), mess()]
    const r = await ab(korb)
    assert.equal(r.status, 200, r.body)
    // Nur der eine Eintrag ist abgelehnt, der andere kommt an
    assert.deepEqual(r.json.ergebnisse.map(e => e.fehler ?? e.status), ['abgleich.freigegeben', 'ok'])
    if (name.startsWith('Gerätezeit')) return
    assert.equal(r.json.ergebnisse[0].gewinner, 'server')
    // Die unterlegene Fassung bleibt erhalten (mit Ersatzzeichen statt des halben Emojis)
    const k = (await anfrage(app, 'GET', '/api/v1/ich/konflikte', { cookie: anna })).json.filter(x => x.zeile_id === f.id)
    assert.ok(k.some(x => JSON.stringify(x.unterlegen).includes('x'.repeat(20) + '\ufffd')), 'unterlegene Fassung fehlt')
  })
  await t.test('zum Vergleich: dieselben Werte ohne Freigabe', async () => {
    const id = uuid()
    const r = await ab([{ tabelle: 'eigene_uebung', id, daten: uebung({ name: HALB }) }, { tabelle: 'eigene_uebung', id: uuid(), daten: uebung({ daten: { art: 'kraft', dos: [HALB] } }) }, { ...mess(), geaendert_geraet: '2016-12-31T23:59:60Z' }, mess()])
    assert.equal(r.status, 200, r.body)
    assert.ok(r.json.ergebnisse.every(e => e.status === 'ok'), JSON.stringify(r.json.ergebnisse.map(e => e.fehler)))
  })
})
