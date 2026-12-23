// Unterziele im Server (Migration 0017): Abgleich zweier Geräte ohne Netz (am Ende ist nur eines aktiv, nichts geht verloren), Prüfung der Felder,
// der Vorschlag des Servers plant das aktive und reagiert auf das Abhaken, Export und Löschen mit dem Konto.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { umgebung, anfrage, anmelden, adminCookie, geprueft } from './hilfe.js'
import * as C from '../gemeinsam/coach/index.js'

const uuid = () => crypto.randomUUID()
const eintrag = (id, grund, primaer) => geprueft({ id, name: 'Übung ' + id.slice(-3), level: 2, technik: 1, seite: 'Beidseitig gleichzeitig', art: 'Kraft', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer, sekundaer: [], stabilisierend: [] }, sicherheit: { pruefung: 'NICHT_BEWERTET' }, umgebung: { geraet: 'none', keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: ['drinnen'], bank: null },
  phasen: [], ordnung: { grund_id: grund, grunduebung: grund, bereich: 'Test', variante: 'V', liste: 'Auswahl', reihenfolge: Number(id.slice(4)) } }, {})
async function katalog(liste) {
  const o = await mkdtemp(join(tmpdir(), 'ks-uz-kat-'))
  await writeFile(join(o, 'Katalog.json'), JSON.stringify(liste))
  await writeFile(join(o, 'Grunduebungen.json'), JSON.stringify({ version: '1.0', stand: '2026-12-23', grunduebungen: [], archiv: [] }))
  await writeFile(join(o, 'Begriffe.json'), JSON.stringify({ muskel: { latissimus: 'Latissimus', brust: 'Brust', bauch: 'Bauch' } }))
  return o
}
const ZUG = 'UEB-000801', DRUCK = 'UEB-000802', RUMPF = 'UEB-000803'

test('Unterziele im Server', async (t) => {
  const u = await umgebung({}, { katalog: await katalog([eintrag(ZUG, 'GRU-024', ['latissimus']), eintrag(DRUCK, 'GRU-014', ['brust']), eintrag(RUMPF, 'GRU-044', ['bauch'])]) })
  t.after(() => u.ende())
  const { app, pool } = u, admin = await adminCookie(app)
  const r0 = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'carla', anzeigename: 'carla' } }), c0 = await anmelden(app, 'carla', r0.json.passwort)
  const id = r0.json.benutzer.id, cookie = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c0, daten: { alt: r0.json.passwort, neu: 'Training-Passwort-9' } })).cookie
  const ab = async (aenderungen, seit = 0) => (await anfrage(app, 'POST', '/api/v1/abgleich', { cookie, daten: { seit, aenderungen } })).json
  const uz = (uebung_id, rang, mehr = {}) => ({ uebung_id, name: 'Übung ' + uebung_id.slice(-3), wiederholungen: 10, dauer_s: null, last_kg: null, rang, aktiviert_am: null, geschafft_am: null, koennen: {}, ...mehr })
  const zeilen = (r) => r.aenderungen.filter(x => x.tabelle === 'unterziel').map(x => ({ id: x.id, version: x.version, ...x.daten }))
  const [a, b, c] = [uuid(), uuid(), uuid()], T = (m) => `2026-12-20T10:${String(m).padStart(2, '0')}:00.000Z`

  await t.test('Felder: genau eine Messgröße, Kennung aus dem Katalog, abgehakte Schritte nur mit Zeit', async () => {
    const r = await ab([
      { tabelle: 'unterziel', id: a, daten: uz(ZUG, 1, { aktiviert_am: T(0) }), geaendert_geraet: T(0) }, { tabelle: 'unterziel', id: b, daten: uz(DRUCK, 2), geaendert_geraet: T(0) }, { tabelle: 'unterziel', id: c, daten: uz(RUMPF, 3, { wiederholungen: null, dauer_s: 60, koennen: { [RUMPF]: T(0) } }), geaendert_geraet: T(0) },
      { tabelle: 'unterziel', id: uuid(), daten: uz(ZUG, 4, { dauer_s: 5 }) }, { tabelle: 'unterziel', id: uuid(), daten: uz(ZUG, 4, { wiederholungen: null }) }, { tabelle: 'unterziel', id: uuid(), daten: uz('x', 4) },
      { tabelle: 'unterziel', id: uuid(), daten: uz(ZUG, 4, { koennen: { x: T(0) } }) }, { tabelle: 'unterziel', id: uuid(), daten: uz(ZUG, 4, { koennen: { [ZUG]: 'ja' } }) }, { tabelle: 'unterziel', id: uuid(), daten: uz(ZUG, 4, { name: ' ' }) }])
    assert.deepEqual(r.ergebnisse.map(e => e.status), ['ok', 'ok', 'ok', ...Array(6).fill('abgelehnt')])
    await assert.rejects(pool.query(`INSERT INTO unterziel (id, benutzer_id, uebung_id, name, wiederholungen, dauer_s, rang) VALUES ($1, $2, $3, 'x', 5, 5, 1)`, [uuid(), id, ZUG]))
    assert.equal(C.aktivesUnterziel(zeilen(r)).id, a)
  })

  await t.test('Zwei Geräte ohne Netz: Eines aktiviert b, das andere hakt a ab. Danach ist auf beiden dasselbe aktiv, und das Abhaken bleibt', async () => {
    const stand = zeilen(await ab([]))
    /** Ein Gerät ändert auf seinem Stand und gleicht später ab. */
    const geraet = (aenderungen, zeit) => aenderungen.map(({ id: x, felder }) => { const { id: _, version, ...daten } = stand.find(y => y.id === x); return { tabelle: 'unterziel', id: x, version_basis: version, daten: { ...daten, ...felder }, geaendert_geraet: zeit } })
    const handy = geraet(C.aktivieren(stand, b, T(5)), T(5)), tablet = geraet(C.abhaken(stand, a, T(7)).aenderungen, T(7))
    assert.deepEqual(tablet.map(x => x.id), [a, b], 'nach a kommt b')
    const nachher = async (erst, dann) => { await ab(erst); return zeilen(await ab(dann)) }
    const l = await nachher(tablet, handy)
    assert.ok(l.find(x => x.id === a).geschafft_am, 'das Abhaken geht nicht verloren'); assert.equal(C.aktivesUnterziel(l).id, b)
    // Beide aktivieren gleichzeitig verschiedene: beide Zeiten stehen da, die spätere gilt
    const s2 = zeilen(await ab([])), je = (x, zeit) => { const { id: _, version, ...daten } = s2.find(y => y.id === x); return { tabelle: 'unterziel', id: x, version_basis: version, daten: { ...daten, aktiviert_am: zeit }, geaendert_geraet: zeit } }
    await ab([je(c, T(20))]); const l2 = zeilen(await ab([je(b, T(15))]))
    assert.equal(l2.filter(x => x.aktiviert_am).length, 2); assert.equal(C.aktivesUnterziel(l2).id, c, 'nie zwei aktive')
  })

  await t.test('Der Server plant das aktive Unterziel und nach dem Abhaken das nächste; die Einheit merkt sich, wozu die Übung dient', async () => {
    await ab([{ tabelle: 'ziel', id: uuid(), daten: { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } }])
    const vorschlag = async () => (await anfrage(app, 'POST', '/api/v1/coach/vorschlag', { cookie, daten: { zone: 'Europe/Berlin', aktion: 'vorschlag', minuten: 45 } })).json.entscheidung.daten.daten
    let d = await vorschlag()
    assert.equal(d.art, 'VORSCHLAG'); assert.equal(d.unterziel.id, c); assert.equal(d.unterziel.dabei, true)
    assert.deepEqual(d.einheit.uebungen.filter(x => x.unterziel).map(x => [x.uebung_id, x.unterziel.id, x.unterziel.kriterium.dauer_s]), [[RUMPF, c, 60]])
    const l = zeilen(await ab([])), neu = C.abhaken(l, c, new Date().toISOString()).aenderungen
    await ab(neu.map(({ id: x, felder }) => { const { id: _, version, ...daten } = l.find(y => y.id === x); return { tabelle: 'unterziel', id: x, version_basis: version, daten: { ...daten, ...felder } } }))
    d = await vorschlag(); assert.equal(d.unterziel.id, b); assert.equal(d.einheit.uebungen.find(x => x.unterziel).uebung_id, DRUCK)
    const e = uuid(), eu = (heute) => ({ tabelle: 'einheit_uebung', id: uuid(), daten: { einheit_id: e, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: DRUCK, uebung_version: null, name: 'x', soll: {}, notiz: null, heute } })
    const r = await ab([{ tabelle: 'einheit', id: e, daten: { quelle: 'coach', vorlage_id: null, vorlage_version: null, name: null, ort_id: null, begonnen_am: new Date().toISOString(), beendet_am: null, regelversion: '1.9', katalogstand: '1', notiz: null } },
      eu({ block: 0, unterziel: b, probe: { wert: 12, saetze: 1 } }), eu({ unterziel: 'x' })])
    assert.deepEqual(r.ergebnisse.map(x => x.status), ['ok', 'ok', 'abgelehnt'])
  })

  await t.test('Export mit unterziele.csv; mit dem Konto verschwinden auch die Unterziele', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/export/csv?bereiche=ziele', headers: { cookie } })
    const zip = unzipSync(new Uint8Array(r.rawPayload)), csv = strFromU8(zip['unterziele.csv'])
    assert.match(csv, /Rang;Name;Wiederholungen/); assert.equal(csv.trim().split('\r\n').length, 4); assert.match(csv, /Übung 802;10;;;ja;/)
    await anfrage(app, 'DELETE', '/api/v1/benutzer/' + id, { cookie: admin })
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM unterziel')).rows[0].n, 0)
  })
})
