// Coach im Server: Vorschlag aus der Datenbank, Entscheidung als abgeglichene Zeile, Start mit Quelle „coach“, neue Tabellen
// im Abgleich (Ziel, Sporttag, Test, Zustand, Entscheidung), Bouldertag, Rechte und ein Katalog-Update ohne Löschung (V10).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { umgebung, anfrage, anmelden, adminCookie, geprueft } from './hilfe.js'
import { importieren } from '../server/katalog/import.js'
import { COACH_GRENZEN } from '../server/module/coach.js'

const uuid = () => crypto.randomUUID()
const eintrag = (id, grund, primaer, extra = {}) => geprueft({
  id, name: 'Übung ' + id.slice(-3), level: 1, technik: 1, seite: 'Beidseitig gleichzeitig', art: 'Kraft', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer, sekundaer: [], stabilisierend: [] }, sicherheit: { pruefung: 'NICHT_BEWERTET' },
  umgebung: { geraet: 'none', keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: ['drinnen'], bank: null },
  phasen: [], ordnung: { grund_id: grund, grunduebung: grund, bereich: 'Test', variante: 'V', liste: 'Auswahl', reihenfolge: Number(id.slice(4)) }, ...extra
}, extra.pr || {})
async function katalog(liste, version = '1.0') {
  const o = await mkdtemp(join(tmpdir(), 'ks-coach-kat-'))
  await writeFile(join(o, 'Katalog.json'), JSON.stringify(liste))
  await writeFile(join(o, 'Grunduebungen.json'), JSON.stringify({ version, stand: '2026-12-20', grunduebungen: [], archiv: [] }))
  await writeFile(join(o, 'Begriffe.json'), JSON.stringify({ muskel: { latissimus: 'Latissimus', quadrizeps: 'Quadrizeps' } }))
  return o
}
const LISTE = [eintrag('UEB-000001', 'GRU-001', ['latissimus']), eintrag('UEB-000002', 'GRU-002', ['quadrizeps']), eintrag('UEB-000003', 'GRU-002', ['quadrizeps'])]

test('Coach im Server', async (t) => {
  const u = await umgebung({}, { katalog: await katalog(LISTE) })
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const neu = async (name) => {
    const r = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name, anzeigename: name } })
    const c = await anmelden(app, name, r.json.passwort)
    return { id: r.json.benutzer.id, cookie: (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c, daten: { alt: r.json.passwort, neu: 'Training-Passwort-9' } })).cookie }
  }
  const anna = await neu('anna'), bert = await neu('bert')
  const ab = (wer, aenderungen, seit = 0) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie: wer.cookie, daten: { seit, aenderungen } })
  const vorschlag = (wer, daten) => anfrage(app, 'POST', '/api/v1/coach/vorschlag', { cookie: wer.cookie, daten: { zone: 'Europe/Berlin', aktion: 'vorschlag', ...daten } })
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())

  await t.test('ohne Ziel fragt der Coach nach dem Ziel; Rechte und Eingaben', async () => {
    assert.equal((await anfrage(app, 'POST', '/api/v1/coach/vorschlag', { daten: { zone: 'Europe/Berlin', aktion: 'vorschlag' } })).status, 401)
    assert.equal((await vorschlag(anna, { zone: 'Mars/Olymp', minuten: 20 })).status, 400)
    assert.equal((await vorschlag(anna, { minuten: 20, ort_id: uuid() })).status, 400)
    const r = await vorschlag(anna, { minuten: 20 })
    assert.equal(r.status, 200)
    assert.equal(r.json.entscheidung.daten.art, 'ZIEL_ERFRAGEN')
    assert.equal(r.json.entscheidung.daten.regelversion, '1.8')
  })

  const ziel = uuid()
  await t.test('Ziel, Sporttag, Test und Zustand im Abgleich', async () => {
    const r = await ab(anna, [
      { tabelle: 'ziel', id: ziel, daten: { art: 'kraft', text: 'Stärker werden', beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } },
      { tabelle: 'sporttag', id: uuid(), daten: { art: 'bouldern', name: null, datum: '2027-01-05', beginn: null, ende: null, status: 'geplant', intensitaet: null, gemeldet_am: null, notiz: null } },
      { tabelle: 'coach_zustand', id: uuid(), daten: { schluessel: 'ausblenden:UEB-000003', daten: { aus: true } } },
      { tabelle: 'test_ergebnis', id: uuid(), daten: { durchgang_id: uuid(), test: 'aufstehen_30s', seite: null, wert: 11, einheit: 'wdh', status: 'abgeschlossen',
        bedingungen: { sitzhoehe_cm: 45, zaehlweise: 'selbst', anstrengung: 'mittel' }, gemessen_am: new Date().toISOString(), einheit_uebung_id: null, notiz: null } }
    ])
    assert.equal(r.status, 200)
    assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'ok', 'ok', 'ok'])
    assert.equal(r.json.aenderungen.find(z => z.tabelle === 'sporttag').daten.datum, '2027-01-05', 'Datum bleibt Text')
    // Derselbe Schlüssel mit anderer ID trifft die vorhandene Zeile
    const zweit = await ab(anna, [{ tabelle: 'coach_zustand', id: uuid(), daten: { schluessel: 'ausblenden:UEB-000003', daten: { aus: true } } }])
    assert.equal(zweit.json.ergebnisse[0].status, 'ok')
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM coach_zustand WHERE benutzer_id = $1`, [anna.id])).rows[0].n, 1)
    const falsch = await ab(anna, [{ tabelle: 'coach_zustand', id: uuid(), daten: { schluessel: 'beliebig', daten: {} } },
      { tabelle: 'ziel', id: uuid(), daten: { art: 'fliegen', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } },
      { tabelle: 'sporttag', id: uuid(), daten: { art: 'bouldern', name: null, datum: '2027-13-45', beginn: null, ende: null, status: 'geplant', intensitaet: null, gemeldet_am: null, notiz: null } }])
    assert.deepEqual(falsch.json.ergebnisse.map(e => e.status), ['abgelehnt', 'abgelehnt', 'abgelehnt'])
  })

  let entscheidung
  await t.test('Vorschlag mit Netz: Entscheidung gespeichert, ausgeblendete Übung bleibt draußen', async () => {
    const r = await vorschlag(anna, { minuten: 20 })
    entscheidung = r.json.entscheidung
    const d = entscheidung.daten
    assert.equal(d.art, 'VORSCHLAG')
    assert.equal(d.grund, d.daten.grund.schluessel)
    assert.equal(d.katalogstand, '1.0')
    const ids = d.daten.einheit.uebungen.map(x => x.uebung_id)
    assert.ok(ids.length >= 1 && !ids.includes('UEB-000003'))
    assert.ok(d.daten.einheit.minuten <= 20)
    const z = await ab(anna, [])
    assert.ok(z.json.aenderungen.some(x => x.tabelle === 'entscheidung' && x.id === entscheidung.id), 'kommt über den Abgleich auf jedes Gerät')
  })

  await t.test('Start als Einheit mit Quelle coach, Entscheidung bekommt die Einheit', async () => {
    const e = uuid(), eu = uuid()
    const plan = entscheidung.daten.daten.einheit.uebungen[0]
    const r = await ab(anna, [
      { tabelle: 'einheit', id: e, daten: { quelle: 'coach', vorlage_id: null, vorlage_version: null, name: 'Vorschlag', ort_id: null, begonnen_am: new Date().toISOString(), beendet_am: null, regelversion: '1.7', katalogstand: '1.0', notiz: null } },
      { tabelle: 'einheit_uebung', id: eu, daten: { einheit_id: e, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: plan.uebung_id, uebung_version: null, name: plan.name, soll: { ...plan.soll, wdh_saetze: [6, 5] }, notiz: null } },
      { tabelle: 'entscheidung', id: entscheidung.id, version_basis: entscheidung.version, daten: { ...entscheidung.daten, einheit_id: e } },
      { tabelle: 'test_ergebnis', id: uuid(), daten: { durchgang_id: null, test: 'wandliegestuetz', seite: null, wert: 5, einheit: 'wdh', status: 'abgeschlossen', bedingungen: {}, gemessen_am: new Date().toISOString(), einheit_uebung_id: eu, notiz: null } }
    ])
    assert.deepEqual(r.json.ergebnisse.map(x => x.status), ['ok', 'ok', 'ok', 'ok'])
    // Wird die Einheit gelöscht, bleiben Entscheidung und Messung erhalten (weiche Bezüge).
    const weg = await ab(anna, [{ tabelle: 'einheit', id: e, version_basis: 1, geloescht: true }])
    assert.equal(weg.json.ergebnisse[0].status, 'ok')
    const { rows: [d] } = await pool.query('SELECT geloescht_am, einheit_id FROM entscheidung WHERE id = $1', [entscheidung.id])
    assert.equal(d.geloescht_am, null); assert.equal(d.einheit_id, e)
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM test_ergebnis WHERE einheit_uebung_id = $1 AND geloescht_am IS NULL', [eu])).rows[0].n, 1)
  })

  await t.test('eine neue Anfrage ist eine neue Fassung des offenen Vorschlags von heute; Schema der Entscheidung', async () => {
    const a = (await vorschlag(anna, { minuten: 25 })).json.entscheidung
    const b2 = (await vorschlag(anna, { minuten: 30 })).json.entscheidung
    assert.equal(a.id, b2.id); assert.ok(b2.version > a.version); assert.equal(b2.daten.daten.anfrage.minuten, 30)
    const tief = {}; let x = tief; for (let i = 0; i < 20; i++) { x.a = {}; x = x.a }
    const r = await ab(anna, [
      { tabelle: 'entscheidung', id: uuid(), daten: { zeit: new Date().toISOString(), art: 'VORSCHLAG', regelversion: '1.7', katalogstand: null, grund: 'coach.grund.test', daten: { angebote: 1 }, einheit_id: null, zurueckgezogen_am: null } },
      { tabelle: 'entscheidung', id: uuid(), daten: { zeit: new Date().toISOString(), art: 'VORSCHLAG', regelversion: '1.7', katalogstand: null, grund: 'coach.grund.test', daten: { tief }, einheit_id: null, zurueckgezogen_am: null } }])
    assert.deepEqual(r.json.ergebnisse.map(e => e.fehler), ['abgleich.schema', 'abgleich.schema'])
    assert.equal((await vorschlag(anna, { minuten: 25 })).status, 200, 'der Coach bleibt benutzbar')
  })

  await t.test('„Andere Einheit“: Kennungen mit Zusatz (UEB-000985-A01) nimmt der Server wie die ohne, anderes nicht', async () => {
    const r = await vorschlag(anna, { minuten: 25, andere: ['UEB-000001', 'UEB-000985-A01'] })
    assert.equal(r.status, 200, r.body); assert.deepEqual(r.json.entscheidung.daten.daten.anfrage.andere, ['UEB-000001', 'UEB-000985-A01'])
    for (const x of ['UEB-1', 'UEB-000985-B01', uuid()]) assert.equal((await vorschlag(anna, { minuten: 25, andere: [x] })).status, 400, x)
  })

  await t.test('fremde Daten: Bert sieht und ändert Annas Entscheidung nicht', async () => {
    const r = await ab(bert, [{ tabelle: 'entscheidung', id: entscheidung.id, daten: { ...entscheidung.daten, zurueckgezogen_am: new Date().toISOString() } }])
    assert.equal(r.json.ergebnisse[0].fehler, 'abgleich.fremd')
    assert.ok(!(await ab(bert, [])).json.aenderungen.some(x => x.tabelle === 'entscheidung'))
    assert.equal((await vorschlag(bert, { minuten: 20 })).json.entscheidung.daten.art, 'ZIEL_ERFRAGEN')
  })

  await t.test('Bouldertag heute: Tag freihalten, auf ausdrückliche Anfrage nur Leichtes', async () => {
    await ab(anna, [{ tabelle: 'sporttag', id: uuid(), daten: { art: 'bouldern', name: null, datum: heute, beginn: null, ende: null, status: 'geplant', intensitaet: null, gemeldet_am: null, notiz: null } }])
    assert.equal((await vorschlag(anna, { minuten: 20 })).json.entscheidung.daten.art, 'BOULDERFREIHALTEN')
    const ausnahme = (await vorschlag(anna, { minuten: 20, heute: { ausnahme: 'training_heute' } })).json.entscheidung.daten
    assert.equal(ausnahme.daten.tag, 'NUR_LEICHT_UNABHAENGIG_PRUEFEN')
    assert.notEqual(ausnahme.art, 'VORSCHLAG', 'im Testkatalog gibt es nur Kraftübungen')
  })

  await t.test('V10: ein Update ohne eine frühere Übung löscht nichts', async () => {
    await importieren(pool, await katalog(LISTE.slice(0, 2), '1.1'), () => {})
    const { rows: [k] } = await pool.query(`SELECT im_image FROM katalog_uebung WHERE id = 'UEB-000003'`)
    assert.equal(k.im_image, false)
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM coach_zustand WHERE schluessel = 'ausblenden:UEB-000003'`)).rows[0].n, 1)
  })

  await t.test('Review C4: die Offline-Übersicht trägt die Merkmale nicht mehr mitgelieferter Ausführungen (wie der Katalog des Servers)', async () => {
    const o = await anfrage(app, 'GET', '/api/v1/offline', { cookie: anna.cookie })
    const ue = (await anfrage(app, 'GET', o.json.katalog.uebersicht, { cookie: anna.cookie })).json
    assert.ok(!ue.uebungen.some(x => x.id === 'UEB-000003'), 'nicht in der Liste')
    const w = ue.weitere.find(x => x.id === 'UEB-000003')
    assert.equal(w?.grund_id, 'GRU-002'); assert.deepEqual(w.merkmale.bereiche, ['beine'])
    assert.ok(!ue.weitere.some(x => x.id === 'UEB-000001'), 'sichtbare Ausführungen nur in der Liste')
  })

  await t.test('Review S3: zu viel Verlauf in den letzten Tagen: der Server plant nicht und füllt den Speicher nicht', async () => {
    const vorher = { ...COACH_GRENZEN }
    try {
      for (const k of ['uebungen', 'saetze']) {
        Object.assign(COACH_GRENZEN, vorher, { [k]: -1 })
        const r = await vorschlag(anna, { minuten: 20 })
        assert.equal(r.status, 400, k); assert.equal(r.json.fehler, 'coach.zu_viel_verlauf'); assert.match(r.json.meldung, /zu umfangreich/)
      }
    } finally { Object.assign(COACH_GRENZEN, vorher) }
    assert.equal((await vorschlag(anna, { minuten: 20 })).status, 200)
  })
})
