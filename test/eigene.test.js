// Eigene Übungen (Etappe 5): anlegen über den Abgleich, Regeln für den Besitzer, Sichtbarkeit, Prüfung durch Admins mit
// Protokoll, Nutzung in Einheiten und Vorlagen, Coach wählt sie nie selbst, Export als CSV (ZIP) und PDF.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { umgebung, anfrage, anmelden, adminCookie, geprueft } from './hilfe.js'
import { eigeneMerkmale, eigeneZeile } from '../gemeinsam/coach/eigene.js'
import { bewerten } from '../gemeinsam/coach/geraete.js'
import { BEREICHE } from '../gemeinsam/coach/katalog.js'
import { rueckblickDaten, uebungsReihen, achse } from '../gemeinsam/auswertung.js'

const uuid = () => crypto.randomUUID()
const eintrag = (id, grund, primaer) => geprueft({
  id, name: 'Übung ' + id.slice(-3), level: 1, technik: 1, seite: 'Beidseitig gleichzeitig', art: 'Kraft', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer, sekundaer: [], stabilisierend: [] }, sicherheit: { pruefung: 'NICHT_BEWERTET' },
  umgebung: { geraet: 'none', keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: ['drinnen'], bank: null },
  phasen: [], ordnung: { grund_id: grund, grunduebung: grund, bereich: 'Test', variante: 'V', liste: 'Auswahl', reihenfolge: Number(id.slice(4)) }
}, {})
async function katalog() {
  const o = await mkdtemp(join(tmpdir(), 'ks-eigene-kat-'))
  await writeFile(join(o, 'Katalog.json'), JSON.stringify([eintrag('UEB-000001', 'GRU-001', ['quadrizeps']), eintrag('UEB-000002', 'GRU-002', ['bauch'])]))
  await writeFile(join(o, 'Grunduebungen.json'), JSON.stringify({ version: '1.0', stand: '2026-12-20', grunduebungen: [], archiv: [] }))
  await writeFile(join(o, 'Begriffe.json'), JSON.stringify({ muskel: { latissimus: 'Latissimus', bizeps: 'Bizeps', quadrizeps: 'Quadrizeps', bauch: 'Bauch' } }))
  return o
}
const uebung = (extra = {}) => ({
  name: 'Handtuchrudern', status: 'privat', muskeln_primaer: ['latissimus'], muskeln_sekundaer: ['bizeps'], funktionen: [], orte: ['drinnen'],
  daten: { art: 'kraft', seite: 'beidseitig', level: 2, technik: 2, start: 'Handtuch um die Türklinke', phasen: [{ nr: 1, phase: 'Ziehen', bewegung: 'zur Brust', atmung: 'Ausatmen' }, { nr: 2, phase: 'Lösen', atmung: 'Einatmen' }],
    dos: ['Schultern tief'], training: { saetze: 3, wiederholungen: 10 } },
  ...extra
})

test('gemeinsam: Merkmale und Geräteprüfung eigener Übungen, Auswertung', () => {
  const m = eigeneMerkmale({ id: 'x', daten: { art: 'kraft' }, muskeln_primaer: ['latissimus'], muskeln_sekundaer: [], funktionen: ['klimmzugstange'] })
  assert.ok(m.bereiche.includes('zug') && m.bereiche.includes('finger_griff'), 'Zug und Griff am Hängegerät')
  assert.equal(m.eigene, true)
  assert.deepEqual(eigeneMerkmale({ id: 'y', daten: {}, muskeln_primaer: [], muskeln_sekundaer: [], funktionen: [] }).bereiche, BEREICHE, 'ohne Muskeln vorsichtig alle Bereiche')
  assert.equal(eigeneMerkmale({ id: 'z', daten: { art: 'beweglichkeit' }, muskeln_primaer: ['bauch'], funktionen: [] }).klasse, 'leicht')
  const keller = { katalog_ort: 'keller', art: 'drinnen' }, garten = { katalog_ort: 'garten', art: 'draussen' }, frei = { katalog_ort: null, art: 'draussen' }
  const f = new Map([['klimmzugstange', { bestand: true, gesperrt: false, gewaehlt: true }]])
  assert.equal(bewerten(eigeneZeile({ funktionen: [], orte: [] }), keller, new Map()).status, 'verfuegbar')
  assert.equal(bewerten(eigeneZeile({ funktionen: [], orte: ['drinnen'] }), garten, new Map()).status, 'gesperrt_am_ort')
  assert.equal(bewerten(eigeneZeile({ funktionen: [], orte: ['drinnen'] }), frei, new Map()).status, 'gesperrt_am_ort')
  assert.equal(bewerten(eigeneZeile({ funktionen: ['klimmzugstange'], orte: [] }), keller, f).status, 'verfuegbar')
  assert.equal(bewerten(eigeneZeile({ funktionen: ['ringe'], orte: [] }), keller, f).status, 'nicht_verfuegbar')
  assert.deepEqual(achse(3, 17).werte, [0, 5, 10, 15, 20])
  // Rückblick: getrennte Zählungen, erster und letzter Wert, seit dem Start
  const z = {
    einheit: [{ id: 'e1', daten: { begonnen_am: '2026-02-01T10:00:00Z' } }, { id: 'e2', daten: { begonnen_am: '2026-03-01T10:00:00Z' } }],
    einheit_uebung: [{ id: 'u1', daten: { einheit_id: 'e1', uebung_quelle: 'eigene', uebung_id: 'x', name: 'A' } }, { id: 'u2', daten: { einheit_id: 'e2', uebung_quelle: 'eigene', uebung_id: 'x', name: 'A' } }],
    satz: [{ id: 's1', daten: { einheit_uebung_id: 'u1', wiederholungen: 6, last_kg: null } }, { id: 's2', daten: { einheit_uebung_id: 'u2', wiederholungen: 7, last_kg: 5 } }, { id: 's3', daten: { einheit_uebung_id: 'u2', wiederholungen: 6, last_kg: 7.5 } }],
    rueckmeldung: [{ id: 'u2', daten: { wert: 'zu_einfach' } }],
    test_ergebnis: [
      { id: 't0', daten: { test: 'aufstehen_30s', seite: null, wert: 8, einheit: 'wdh', status: 'abgeschlossen', gemessen_am: '2025-12-10T10:00:00Z' } },
      { id: 't1', daten: { test: 'aufstehen_30s', seite: null, wert: 11, einheit: 'wdh', status: 'abgeschlossen', gemessen_am: '2026-02-10T10:00:00Z' } },
      { id: 't2', daten: { test: 'aufstehen_30s', seite: null, wert: 21, einheit: 'wdh', status: 'abgeschlossen', gemessen_am: '2026-12-10T10:00:00Z' } },
      { id: 't3', daten: { test: 'aufstehen_30s', seite: null, wert: 99, einheit: 'wdh', status: 'unsicher', gemessen_am: '2026-12-11T10:00:00Z' } }],
    ziel: [], sporttag: []
  }
  const r = rueckblickDaten(z, { von: '2026-01-01', bis: '2026-12-31' })
  assert.equal(r.einheiten, 2); assert.equal(r.trainingstage, 1); assert.equal(r.uebungen_bestaetigt, 1); assert.equal(r.saetze, 3)
  assert.equal(r.tests[0].erster.wert, 11); assert.equal(r.tests[0].letzter.wert, 21); assert.equal(r.tests[0].veraenderung, 10); assert.equal(r.tests[0].seit_start, 13)
  const reihe = uebungsReihen(z)[0]
  assert.deepEqual(reihe.punkte.map(p => [p.wdh, p.last_max]), [[6, null], [13, 7.5]])
})

test('Eigene Übungen, Prüfung und Export', async (t) => {
  const u = await umgebung({}, { katalog: await katalog() })
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const neu = async (name) => {
    const r = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name, anzeigename: name.toUpperCase() } })
    const c = await anmelden(app, name, r.json.passwort)
    return { id: r.json.benutzer.id, cookie: (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c, daten: { alt: r.json.passwort, neu: 'Training-Passwort-9' } })).cookie }
  }
  const anna = await neu('anna'), bert = await neu('bert')
  const ab = async (wer, aenderungen, seit = 0) => { const r = await anfrage(app, 'POST', '/api/v1/abgleich', { cookie: wer.cookie, daten: { seit, aenderungen } }); assert.equal(r.status, 200, r.body); return r.json }
  const eins = async (wer, e) => (await ab(wer, [e])).ergebnisse[0]
  const id = uuid()
  let version

  await t.test('anlegen und Regeln für den Besitzer', async () => {
    assert.equal((await eins(anna, { tabelle: 'eigene_uebung', id: uuid(), daten: uebung({ status: 'freigegeben' }) })).fehler, 'abgleich.schema')
    assert.equal((await eins(anna, { tabelle: 'eigene_uebung', id: uuid(), daten: uebung({ status: 'eingereicht', muskeln_primaer: [] }) })).fehler, 'abgleich.muskeln_fehlen')
    assert.equal((await eins(anna, { tabelle: 'eigene_uebung', id: uuid(), daten: uebung({ muskeln_primaer: ['fantasie'] }) })).fehler, 'abgleich.schema')
    assert.equal((await eins(anna, { tabelle: 'eigene_uebung', id: uuid(), daten: uebung({ funktionen: ['raumschiff'] }) })).fehler, 'abgleich.schema')
    assert.equal((await eins(anna, { tabelle: 'eigene_uebung', id: uuid(), daten: { ...uebung(), daten: { art: 'kraft', fremd: 1 } } })).fehler, 'abgleich.schema')
    const r = await eins(anna, { tabelle: 'eigene_uebung', id, daten: uebung() })
    assert.equal(r.status, 'ok')
    assert.equal(r.zeile.daten.status, 'privat'); assert.equal(r.zeile.daten.eingereicht_am, null)
    // Bert sieht die private Übung nicht und kann sie nicht nutzen
    assert.equal((await anfrage(app, 'GET', '/api/v1/eigene/' + id, { cookie: bert.cookie })).status, 404)
    const e = uuid()
    const fremd = await ab(bert, [
      { tabelle: 'einheit', id: e, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: null, begonnen_am: new Date().toISOString(), beendet_am: null, regelversion: null, katalogstand: null, notiz: null } },
      { tabelle: 'einheit_uebung', id: uuid(), daten: { einheit_id: e, reihenfolge: 0, uebung_quelle: 'eigene', uebung_id: id, uebung_version: null, name: 'x', soll: {}, notiz: null } },
      { tabelle: 'einheit_uebung', id: uuid(), daten: { einheit_id: e, reihenfolge: 1, uebung_quelle: 'eigene', uebung_id: 'UEB-000001', uebung_version: null, name: 'x', soll: {}, notiz: null } }])
    // Fremde private Übung: der Eintrag wird eine freie Aktivität mit Namen (nichts geht verloren, nichts wird sichtbar)
    assert.equal(fremd.ergebnisse[1].status, 'ok')
    assert.deepEqual([fremd.ergebnisse[1].zeile.daten.uebung_quelle, fremd.ergebnisse[1].zeile.daten.uebung_id], ['frei', null])
    assert.equal(fremd.ergebnisse[2].fehler, 'abgleich.schema')
    // Vorlagenblöcke: Muster je Quelle, fremde private eigene Übung wird frei
    const v = await ab(bert, [
      { tabelle: 'vorlage', id: uuid(), daten: { name: 'A', art: 'einheit', ort_id: null, entwurf: false, notiz: null, bloecke: [{ art: 'uebung', uebung_quelle: 'katalog', uebung_id: id, name: 'x' }] } },
      { tabelle: 'vorlage', id: uuid(), daten: { name: 'B', art: 'einheit', ort_id: null, entwurf: false, notiz: null, bloecke: [{ art: 'uebung', uebung_quelle: 'eigene', uebung_id: id, name: 'x' }] } }])
    assert.equal(v.ergebnisse[0].fehler, 'abgleich.schema')
    assert.deepEqual(v.ergebnisse[1].zeile.daten.bloecke[0], { art: 'uebung', uebung_quelle: 'frei', name: 'x' })
    // Einreichen
    const s = await eins(anna, { tabelle: 'eigene_uebung', id, version_basis: r.zeile.version, daten: uebung({ status: 'eingereicht' }) })
    assert.equal(s.zeile.daten.status, 'eingereicht'); assert.ok(s.zeile.daten.eingereicht_am)
    version = s.zeile.version
    const liste = await anfrage(app, 'GET', '/api/v1/eigene/pruefung', { cookie: admin })
    assert.equal(liste.status, 200); assert.equal(liste.json.length, 1); assert.equal(liste.json[0].benutzer, 'ANNA')
    assert.equal((await anfrage(app, 'GET', '/api/v1/eigene/pruefung', { cookie: anna.cookie })).status, 403)
  })

  await t.test('ablehnen mit Begründung, Besitzer sieht sie, reicht neu ein', async () => {
    const pr = (daten, cookie = admin) => anfrage(app, 'POST', `/api/v1/eigene/${id}/pruefung`, { cookie, daten })
    assert.equal((await pr({ aktion: 'ablehnen', version }, anna.cookie)).status, 403)
    assert.equal((await pr({ aktion: 'ablehnen', version })).status, 400)
    assert.equal((await pr({ aktion: 'ablehnen', version: version + 5, begruendung: 'Bitte Phasen ergänzen' })).status, 409)
    const r = await pr({ aktion: 'ablehnen', version, begruendung: 'Bitte Phasen ergänzen' })
    assert.equal(r.status, 200, r.body)
    assert.equal(r.json.zeile.daten.status, 'abgelehnt')
    // Gerät kennt die Entscheidung nicht: Änderung abgelehnt, das Gerät bekommt die Fassung des Servers, seine bleibt als Konflikt
    const alt = await eins(anna, { tabelle: 'eigene_uebung', id, version_basis: version, daten: { ...uebung({ status: 'eingereicht', name: 'Offline geändert' }), begruendung: 'x', eingereicht_am: null } })
    assert.equal(alt.fehler, 'abgleich.geprueft')
    assert.equal(alt.zeile.daten.status, 'abgelehnt'); assert.equal(alt.zeile.daten.begruendung, 'Bitte Phasen ergänzen')
    const k = await anfrage(app, 'GET', '/api/v1/ich/konflikte', { cookie: anna.cookie })
    assert.equal(k.json.find(x => x.zeile_id === id).unterlegen.name, 'Offline geändert')
    const sync = await ab(anna, [])
    const z = sync.aenderungen.find(x => x.id === id)
    assert.equal(z.daten.begruendung, 'Bitte Phasen ergänzen')
    // Lesefelder darf die App mitsenden (werden nicht geschrieben); neu eingereicht leert die alte Begründung
    const s = await eins(anna, { tabelle: 'eigene_uebung', id, version_basis: z.version, daten: { ...uebung({ status: 'eingereicht', name: 'Handtuchrudern neu' }), begruendung: z.daten.begruendung, geprueft_am: z.daten.geprueft_am, eingereicht_am: null } })
    assert.equal(s.status, 'ok'); assert.equal(s.zeile.daten.status, 'eingereicht'); assert.equal(s.zeile.daten.begruendung, null); assert.equal(s.zeile.daten.geprueft_am, null)
    version = s.zeile.version
  })

  await t.test('freigeben mit Änderung; dann für alle sichtbar, nur Admin ändert', async () => {
    const r = await anfrage(app, 'POST', `/api/v1/eigene/${id}/pruefung`, { cookie: admin, daten: { aktion: 'freigeben', version, aenderung: { name: 'Rudern mit Handtuch' } } })
    assert.equal(r.status, 200, r.body)
    assert.equal(r.json.zeile.daten.status, 'freigegeben')
    const p = await anfrage(app, 'GET', `/api/v1/eigene/${id}/protokoll`, { cookie: admin })
    assert.deepEqual(p.json.map(x => x.aktion), ['eigene.freigegeben', 'eigene.abgelehnt'])
    assert.deepEqual(p.json[0].angaben.geaendert, ['name'])
    // Besitzer: weder ändern noch löschen
    const v = (await ab(anna, [])).aenderungen.find(x => x.id === id).version
    const f = await eins(anna, { tabelle: 'eigene_uebung', id, version_basis: v, daten: uebung({ status: 'privat' }) })
    assert.equal(f.fehler, 'abgleich.freigegeben'); assert.equal(f.zeile.daten.status, 'freigegeben')
    assert.equal((await eins(anna, { tabelle: 'eigene_uebung', id, version_basis: v, geloescht: true })).fehler, 'abgleich.freigegeben')
    // Bert sieht sie: Einzelansicht (ohne Begründung), Liste, Offline-Index
    const d = await anfrage(app, 'GET', '/api/v1/eigene/' + id, { cookie: bert.cookie })
    assert.equal(d.status, 200); assert.equal(d.json.uebung.name, 'Rudern mit Handtuch'); assert.equal(d.json.mein, false); assert.equal(d.json.begruendung, null)
    assert.equal(d.json.uebung.phasen[0].atmung, 'Ausatmen')
    const l = await anfrage(app, 'GET', '/api/v1/katalog/uebungen?status=alle', { cookie: bert.cookie })
    const zeile = l.json.uebungen.find(x => x.id === id)
    assert.deepEqual(zeile.eigene, { status: 'freigegeben', mein: false }); assert.equal(zeile.animation, null)
    assert.ok(!(await anfrage(app, 'GET', '/api/v1/katalog/uebungen?status=alle&muskel=quadrizeps', { cookie: bert.cookie })).json.uebungen.some(x => x.id === id))
    const ix = await anfrage(app, 'GET', '/api/v1/offline', { cookie: bert.cookie })
    assert.deepEqual(ix.json.eigene.uebungen.map(x => x.id), [id]); assert.ok(ix.json.eigene.verfuegbar.includes(id))
  })

  const einheit = uuid(), eu = uuid()
  await t.test('Bert nutzt die freigegebene Übung in Vorlage und Einheit; der Coach wählt sie nie selbst', async () => {
    const r = await ab(bert, [
      { tabelle: 'vorlage', id: uuid(), daten: { name: 'Tür', art: 'einheit', ort_id: null, entwurf: false, notiz: null, bloecke: [{ art: 'uebung', uebung_quelle: 'eigene', uebung_id: id, name: 'Rudern mit Handtuch', soll: { saetze: 2, wiederholungen: 10 } }] } },
      { tabelle: 'einheit', id: einheit, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: 'Abend', ort_id: null, begonnen_am: new Date(Date.now() - 3600e3).toISOString(), beendet_am: null, regelversion: null, katalogstand: null, notiz: null } },
      { tabelle: 'einheit_uebung', id: eu, daten: { einheit_id: einheit, reihenfolge: 0, uebung_quelle: 'eigene', uebung_id: id, uebung_version: null, name: '=HYPERLINK("x")', soll: { saetze: 2 }, notiz: null } },
      { tabelle: 'satz', id: uuid(), daten: { einheit_uebung_id: eu, nr: 1, seite: null, wiederholungen: 10, last_kg: 2.5, dauer_s: null, strecke_m: null, erledigt_am: new Date().toISOString() } },
      { tabelle: 'rueckmeldung', id: eu, daten: { wert: 'erledigt', notiz: null } },
      { tabelle: 'messwert', id: uuid(), daten: { art: 'gewicht', wert: 72.5, einheit: 'kg', gemessen_am: new Date().toISOString(), notiz: null } },
      { tabelle: 'ziel', id: uuid(), daten: { art: 'kraft', text: 'Stärker', beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } }])
    assert.deepEqual(r.ergebnisse.map(x => x.status), ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'])
    for (let i = 0; i < 3; i++) {
      const v = await anfrage(app, 'POST', '/api/v1/coach/vorschlag', { cookie: bert.cookie, daten: { zone: 'Europe/Berlin', aktion: 'vorschlag', minuten: 60 } })
      assert.equal(v.status, 200, v.body)
      assert.equal(v.json.entscheidung.daten.art, 'VORSCHLAG')
      assert.ok(v.json.entscheidung.daten.daten.einheit.uebungen.length > 0)
      assert.ok(!v.json.entscheidung.daten.daten.einheit.uebungen.some(x => x.uebung_id === id), 'keine eigene Übung im Vorschlag')
    }
  })

  await t.test('Export CSV (ZIP) und PDF; Rechte und Protokoll', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/export/csv?bereiche=training,fortschritt,profil,eigene&zone=Europe/Berlin', headers: { cookie: bert.cookie } })
    assert.equal(r.statusCode, 200, r.body)
    assert.equal(r.headers['content-type'], 'application/zip')
    assert.match(r.headers['content-disposition'], /attachment; filename="kellersthenic-bert-\d{4}-\d{2}-\d{2}\.zip"/)
    const dateien = unzipSync(new Uint8Array(r.rawPayload))
    assert.deepEqual(Object.keys(dateien).sort(), ['eigene_uebungen.csv', 'einheiten.csv', 'favoriten_notizen.csv', 'fortschritt.csv', 'messwerte.csv', 'profil.csv', 'saetze.csv', 'uebungen.csv', 'vorlagen.csv'])
    const saetze = strFromU8(dateien['saetze.csv'])
    assert.deepEqual([...dateien['saetze.csv'].slice(0, 3)], [0xEF, 0xBB, 0xBF], 'BOM')
    assert.match(saetze, /;10;2,5;/)
    assert.match(strFromU8(dateien['uebungen.csv']), /;"'=HYPERLINK\(""x""\)";/, 'Formel unschädlich')
    assert.match(strFromU8(dateien['messwerte.csv']), /Gewicht;72,5;kg/)
    assert.equal(strFromU8(dateien['eigene_uebungen.csv']).trim().split('\r\n').length, 1, 'Bert hat keine eigenen')
    const leer = unzipSync(new Uint8Array((await app.inject({ method: 'GET', url: '/api/v1/export/csv?bereiche=training&bis=2020-01-01', headers: { cookie: bert.cookie } })).rawPayload))
    assert.equal(strFromU8(leer['einheiten.csv']).trim().split('\r\n').length, 1, 'Zeitraum ohne Einheiten')
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/export/csv?von=2027-01-01&bis=2026-01-01', headers: { cookie: bert.cookie } })).statusCode, 400)
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/export/csv?bereiche=boese', headers: { cookie: bert.cookie } })).statusCode, 400)
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/export/csv?benutzer=' + anna.id, headers: { cookie: bert.cookie } })).statusCode, 403)
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/export/csv' })).statusCode, 401)
    // Admin für eine Person und für alle (Ordner je Person), jeder fremde Export im Protokoll
    const a = unzipSync(new Uint8Array((await app.inject({ method: 'GET', url: '/api/v1/export/csv?bereiche=eigene&benutzer=' + anna.id, headers: { cookie: admin } })).rawPayload))
    assert.match(strFromU8(a['eigene_uebungen.csv']), /Rudern mit Handtuch;freigegeben;Latissimus|Rudern mit Handtuch;freigegeben;latissimus/)
    const alle = unzipSync(new Uint8Array((await app.inject({ method: 'GET', url: '/api/v1/export/csv?bereiche=ziele&benutzer=alle', headers: { cookie: admin } })).rawPayload))
    assert.ok(['anna/ziele.csv', 'bert/ziele.csv', 'chef/ziele.csv'].every(n => n in alle))
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM protokoll WHERE aktion = 'export.fremd'`)
    assert.equal(rows[0].n, 3) // anna, dann anna und bert (chef selbst nicht)
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/export/pdf?bereiche=eigene', headers: { cookie: bert.cookie } })).statusCode, 200)
    // PDF: Schrift in zwei Schnitten eingebettet
    const p = await app.inject({ method: 'GET', url: '/api/v1/export/pdf?koerperdaten=ja', headers: { cookie: bert.cookie } })
    assert.equal(p.statusCode, 200, p.body)
    assert.equal(p.headers['content-type'], 'application/pdf')
    if (process.env.KS_PDF_AUSGABE) await writeFile(process.env.KS_PDF_AUSGABE, p.rawPayload)
    const pdf = p.rawPayload.toString('latin1')
    assert.ok(pdf.startsWith('%PDF-'))
    assert.ok((pdf.match(/\/FontFile2/g) || []).length >= 2, 'Regular und Bold eingebettet')
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/export/pdf?benutzer=alle', headers: { cookie: admin } })).statusCode, 400)
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/export/pdf?benutzer=' + bert.id, headers: { cookie: admin } })).statusCode, 200)
  })

  await t.test('Admin-Ansicht der Daten zählt eigene Übungen; Admin sieht private', async () => {
    const d = await anfrage(app, 'GET', `/api/v1/benutzer/${anna.id}/daten`, { cookie: admin })
    assert.equal(d.json.anzahl.eigene_uebung, 1)
    const p = uuid()
    await eins(bert, { tabelle: 'eigene_uebung', id: p, daten: uebung({ name: 'Privat' }) })
    assert.equal((await anfrage(app, 'GET', '/api/v1/eigene/' + p, { cookie: admin })).status, 200)
    assert.equal((await anfrage(app, 'GET', '/api/v1/eigene/pruefung?status=privat', { cookie: admin })).json.length, 1)
    assert.equal((await anfrage(app, 'GET', '/api/v1/eigene/' + p, { cookie: anna.cookie })).status, 404)
    const { rows } = await pool.query(`SELECT aktion FROM protokoll WHERE aktion IN ('eigene.angesehen', 'eigene.private_angesehen') ORDER BY id`)
    assert.deepEqual(rows.map(r => r.aktion), ['eigene.angesehen', 'eigene.private_angesehen'])
  })

  await t.test('Zurückgezogene Freigabe: offline erfasstes Training geht nicht verloren; gelöschte eigene sieht der Besitzer', async () => {
    const v = (await ab(anna, [])).aenderungen.find(x => x.id === id).version
    const r = await anfrage(app, 'POST', `/api/v1/eigene/${id}/pruefung`, { cookie: admin, daten: { aktion: 'ablehnen', version: v, begruendung: 'Zurückgezogen' } })
    assert.equal(r.status, 200)
    const e = uuid(), u2 = uuid()
    const x = await ab(bert, [
      { tabelle: 'einheit', id: e, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: null, begonnen_am: new Date().toISOString(), beendet_am: null, regelversion: null, katalogstand: null, notiz: null } },
      { tabelle: 'einheit_uebung', id: u2, daten: { einheit_id: e, reihenfolge: 0, uebung_quelle: 'eigene', uebung_id: id, uebung_version: null, name: 'Rudern mit Handtuch', soll: {}, notiz: null } },
      { tabelle: 'satz', id: uuid(), daten: { einheit_uebung_id: u2, nr: 1, seite: null, wiederholungen: 9, last_kg: null, dauer_s: null, strecke_m: null, erledigt_am: new Date().toISOString() } },
      { tabelle: 'rueckmeldung', id: u2, daten: { wert: 'erledigt', notiz: null } }])
    assert.deepEqual(x.ergebnisse.map(y => y.status), ['ok', 'ok', 'ok', 'ok'])
    assert.equal(x.ergebnisse[1].zeile.daten.name, 'Rudern mit Handtuch'); assert.equal(x.ergebnisse[1].zeile.daten.uebung_quelle, 'frei')
    // Besitzer löscht (jetzt erlaubt, abgelehnt) und sieht sie danach noch lesend
    const w = (await ab(anna, [])).aenderungen.find(y => y.id === id).version
    assert.equal((await eins(anna, { tabelle: 'eigene_uebung', id, version_basis: w, geloescht: true })).status, 'ok')
    const g = await anfrage(app, 'GET', '/api/v1/eigene/' + id, { cookie: anna.cookie })
    assert.equal(g.status, 200); assert.equal(g.json.geloescht, true)
    assert.equal((await anfrage(app, 'GET', '/api/v1/eigene/' + id, { cookie: bert.cookie })).status, 404)
  })
})
