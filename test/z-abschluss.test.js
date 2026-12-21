// Paket Z (Abschluss vor 0.11.0): Testreihen trennen Varianten und Einheiten (Review F, Befund 2), Höhepunkt mit neuem
// Schlüssel, Sprachschlüssel der Einheiten.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { testReihen, rueckblickDaten, hoehepunktAufloesen } from '../gemeinsam/auswertung.js'

const zeile = (id, d) => ({ id, daten: { seite: null, status: 'abgeschlossen', bedingungen: {}, notiz: null, ...d } })
const am = (tag) => `2026-${tag}T10:00:00Z`

test('Testreihen: A2-Varianten, Probe, Teilserie und Selbstauskunft nie in einer Reihe', () => {
  const z = { test_ergebnis: [
    zeile('1', { test: 'zusatz_A2', wert: 30, einheit: 'kg', gemessen_am: am('11-01'), bedingungen: { variante: 'latzug', geraet: 'latzug', griff: 'breit' } }),
    zeile('2', { test: 'zusatz_A2', wert: 35, einheit: 'kg', gemessen_am: am('12-01'), bedingungen: { variante: 'latzug', geraet: 'latzug', griff: 'breit' } }),
    zeile('3', { test: 'zusatz_A2', wert: 3, einheit: 'wdh', gemessen_am: am('12-02'), bedingungen: { variante: 'klimmzug', endregel: 'offen' } }),
    zeile('4', { test: 'zusatz_A2', wert: 40, einheit: 'kg', gemessen_am: am('12-03'), bedingungen: { variante: 'latzug', geraet: 'latzug', griff: 'breit', probe: true } }),
    zeile('5', { test: 'zusatz_A2', wert: 45, einheit: 'kg', status: 'teilweise', gemessen_am: am('12-04'), bedingungen: { variante: 'latzug', geraet: 'latzug', griff: 'breit' } }),
    zeile('6', { test: 'zusatz_A2', wert: 50, einheit: 'kg', gemessen_am: am('12-05'), bedingungen: { variante: 'latzug', geraet: 'latzug', griff: 'breit', ausfuehrung: 'veraendert' } }),
    zeile('7', { test: 'knie_wand', seite: 'links', wert: 8, einheit: 'cm', status: 'teilweise', gemessen_am: am('12-01') }),
    zeile('8', { test: 'einschaetzung', wert: 1, gemessen_am: am('12-01'), bedingungen: { quelle: 'selbst' } })
  ] }
  const r = testReihen(z, { zone: 'UTC' })
  const a2 = r.filter(x => x.test === 'zusatz_A2')
  assert.equal(a2.length, 2, JSON.stringify(a2.map(x => x.schluessel)))
  const latzug = a2.find(x => x.variante === 'latzug'), klimm = a2.find(x => x.variante === 'klimmzug')
  assert.deepEqual(latzug.punkte.map(p => p.wert), [30, 35], 'nur gültige Messungen, keine Probe, Teilserie oder veränderte Ausführung')
  assert.equal(latzug.einheit, 'kg'); assert.equal(klimm.einheit, 'wdh')
  assert.deepEqual(klimm.punkte.map(p => p.wert), [3])
  // Grundtest: Schlüssel unverändert „test:seite“, teilweise bleibt mit Wert (03_Testauswertung)
  assert.deepEqual(r.find(x => x.test === 'knie_wand').schluessel, 'knie_wand:links')
  assert.equal(r.some(x => x.test === 'einschaetzung'), false)
  // Rückblick und Höhepunkt mit dem neuen Schlüssel
  const rb = rueckblickDaten(z, { zone: 'UTC', von: '2026-01-01', bis: '2026-12-31' })
  const t = rb.tests.find(x => x.variante === 'latzug')
  assert.equal(t.veraenderung, 5)
  const h = hoehepunktAufloesen({ art: 'test', ref: t.schluessel }, rb)
  assert.equal(h?.test?.schluessel, t.schluessel)
})

test('Sprachdateien: Einheiten der Testreihen und Varianten im PDF', () => {
  const web = JSON.parse(readFileSync(new URL('../web/sprachen/de.json', import.meta.url)))
  const server = JSON.parse(readFileSync(new URL('../server/sprachen/de.json', import.meta.url)))
  for (const e of ['kg', 's', 'min', 'cm', 'wdh', 'anzahl']) {
    assert.ok(web['auswertung.einheit.' + e], 'web ' + e); assert.ok(server['export.einheit.' + e], 'server ' + e)
  }
  for (const k of Object.keys(web).filter(k => k.startsWith('tests.var.'))) assert.ok(server['export.var.' + k.slice(10)], k)
  // L17: Sicherheitshinweis statt Pflicht
  assert.ok(web['coach.hinweis_hilfe'] && web['einheiten.eignung.hilfe'] && web['uebung.pruefung.auflagen_hinweis_hilfe'])
})

// Integrations-Review (Paket Z): M1 heute nicht verfügbare Geräte, M2 Stufe der Vorlage im Prüfmodus, M3 Warnzeichen sperrt
// auch das Training, N2 alle CSV-Spalten übersetzt
import { verfuegbarAmTag } from '../gemeinsam/coach/alltag.js'
import { entscheide, eingabeAusZeilen } from '../gemeinsam/coach/planung.js'

const ZONE = 'Europe/Berlin'
const leer = () => ({ profil: [{ id: 'p', daten: { bouldern: true } }], ziel: [], sporttag: [], einheit: [], einheit_uebung: [], satz: [], rueckmeldung: [], test_ergebnis: [], entscheidung: [], coach_zustand: [] })

test('M1: „Heute nicht verfügbar“ wirkt auf jede Prüfung über verfuegbarAmTag', () => {
  const jetzt = new Date().toISOString()
  const ORT = '11111111-1111-4111-8111-111111111111', STANGE = '22222222-2222-4222-8222-222222222222'
  const ix = { verfuegbar: ['UEB-000701', 'UEB-000702'], verfuegbar_je_ort: { [ORT]: ['UEB-000701', 'UEB-000702'] },
    heute_geraete: { je: { [ORT]: { anbieter: { bar: [STANGE] }, alternativen: [['bar']], uebungen: { 'UEB-000701': [0] } } } } }
  const zustand = [{ id: 'c', daten: { schluessel: 'heute', daten: { ab: jetzt, frei: false, geraete: [STANGE] } } }]
  assert.deepEqual(verfuegbarAmTag(ix, zustand, ORT, { jetzt, zone: ZONE }), ['UEB-000702'])
  assert.deepEqual(verfuegbarAmTag(ix, zustand, null, { jetzt, zone: ZONE }), ['UEB-000702'])
  assert.deepEqual(verfuegbarAmTag(ix, [], ORT, { jetzt, zone: ZONE }), ['UEB-000701', 'UEB-000702'], 'ohne Angabe für heute unverändert')
})

test('M2: Prüfmodus rechnet den Abstand zum Bouldertermin mit der Stufe der Vorlage', () => {
  const jetztMs = Date.parse('2026-12-16T18:00:00+01:00'), jetzt = new Date(jetztMs).toISOString()
  const beginn = new Date(jetztMs + 60 * 3600e3)
  const coach = { bereiche: ['finger_griff'], last: { finger_griff: { leicht: 'regulaer', regulaer: 'regulaer', hoch: 'hoch' } }, klasse: 'regulaer', geprueft: true, pruefung: 'GEPRUEFT',
    dosierung: { messgroesse: 'haltezeit_s', einstieg: 'leicht', stufen: { leicht: { saetze: [1, 1], bereich: [5, 8], pause_s: 90 }, regulaer: { saetze: [2, 3], bereich: [8, 10], pause_s: 120 }, hoch: { saetze: [3, 3], bereich: [10, 12], pause_s: 180 } } },
    aus: [], klaeren: [], auflagen: [], griff_haupt: true }
  const uebungen = [{ id: 'UEB-000901', name: 'Hängen', grund_id: 'GRU-901', level: 1, coach, waehlbar: true }]
  const z = { ...leer(), sporttag: [{ id: 's1', daten: { art: 'bouldern', name: null, datum: beginn.toLocaleDateString('sv-SE', { timeZone: ZONE }), beginn: beginn.toISOString(), ende: null, status: 'geplant', intensitaet: null, gemeldet_am: null, notiz: null } }] }
  const pr = (stufen) => entscheide(eingabeAusZeilen(z, { uebungen, verfuegbar: ['UEB-000901'], version: null, jetzt, zone: ZONE,
    anfrage: { aktion: 'vorschlag', minuten: 30, heute: {}, pruefen: ['UEB-000901'], pruefen_stufen: stufen } })).eignung['UEB-000901']
  assert.equal(pr(null).sperrt, false, 'Stufe des Coachs (leicht/regulär, 48 h) passt vor den Termin in 60 h')
  const hoch = pr({ 'UEB-000901': 'hoch' })
  assert.equal(hoch.sperrt, true, JSON.stringify(hoch))
  assert.equal(hoch.grund.schluessel, 'einheiten.eignung.termin')
})

test('M3: Warnzeichen im Test beendet auch Vorschlag und Prüfmodus des Tages', () => {
  const jetzt = '2026-12-21T18:00:00+01:00'
  const z = { ...leer(), ziel: [{ id: 'z', daten: { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } }],
    test_ergebnis: [{ id: 'w', daten: { test: 'wandliegestuetz', seite: null, wert: null, einheit: 'wdh', status: 'abgebrochen', gemessen_am: '2026-12-21T10:00:00Z', bedingungen: { abbruchgrund: 'warnzeichen', durchgang_id: 'd' } } }] }
  for (const anfrage of [{ aktion: 'vorschlag', minuten: 30 }, { aktion: 'vorschlag', minuten: 30, pruefen: ['UEB-000001'] }]) {
    const d = entscheide(eingabeAusZeilen(z, { uebungen: [], verfuegbar: [], version: null, jetzt, zone: ZONE, anfrage }))
    assert.equal(d.art, 'STOPP', JSON.stringify(anfrage)); assert.equal(d.grund.schluessel, 'tests.stopp_heute')
  }
  const morgen = entscheide(eingabeAusZeilen(z, { uebungen: [], verfuegbar: [], version: null, jetzt: '2026-12-22T09:00:00+01:00', zone: ZONE, anfrage: { aktion: 'vorschlag', minuten: 30 } }))
  assert.notEqual(morgen.art, 'STOPP', 'am nächsten Tag wieder frei')
})

test('N2: jede CSV-Spalte des Exports hat einen Text in der Sprachdatei', () => {
  const code = readFileSync(new URL('../server/module/export.js', import.meta.url), 'utf8')
  const server = JSON.parse(readFileSync(new URL('../server/sprachen/de.json', import.meta.url)))
  const spalten = [...code.matchAll(/csv\(\[([^\]]+)\]/g)].flatMap(m => [...m[1].matchAll(/'([a-z_0-9]+)'/g)].map(x => x[1]))
  assert.ok(spalten.length > 60, String(spalten.length))
  const fehlt = [...new Set(spalten)].filter(k => !server['export.spalte.' + k])
  assert.deepEqual(fehlt, [])
})

test('Nachprüfung: Stufe aus dem Soll der Vorlage, nie schwächer als die des Coachs; eigene Übungen heute; langer Schlüssel', async () => {
  const { stufeAusSoll } = await import('../gemeinsam/coach/katalog.js')
  const { eigeneAmTag } = await import('../gemeinsam/coach/alltag.js')
  const dos = { messgroesse: 'wiederholungen', stufen: { leicht: { saetze: [1, 2], bereich: [5, 8] }, regulaer: { saetze: [2, 3], bereich: [8, 12] }, hoch: { saetze: [3, 5], bereich: [12, 15] } } }
  assert.equal(stufeAusSoll(dos, { saetze: 1, wiederholungen: 6 }), 'leicht')
  assert.equal(stufeAusSoll(dos, { saetze: 3, wiederholungen: 10 }), 'regulaer')
  assert.equal(stufeAusSoll(dos, { saetze: 2, wiederholungen: 14 }), 'hoch')
  assert.equal(stufeAusSoll(null, { saetze: 3 }), null)
  // Eigene Übung braucht die heute fehlende Stange: fällt weg; ohne Angabe für heute bleibt sie
  const jetzt = new Date().toISOString(), ORT = '11111111-1111-4111-8111-111111111111', STANGE = '22222222-2222-4222-8222-222222222222'
  const ix = { heute_geraete: { je: { [ORT]: { anbieter: { bar: [STANGE], wand: [] } } } }, eigene: { uebungen: [{ id: 'e1', funktionen: ['bar'] }, { id: 'e2', funktionen: [] }] } }
  const zustand = [{ id: 'c', daten: { schluessel: 'heute', daten: { ab: jetzt, frei: false, geraete: [STANGE] } } }]
  assert.deepEqual(eigeneAmTag(ix, zustand, ORT, ['e1', 'e2'], { jetzt, zone: ZONE }), ['e2'])
  assert.deepEqual(eigeneAmTag(ix, [], ORT, ['e1', 'e2'], { jetzt, zone: ZONE }), ['e1', 'e2'])
  // Lange Freitexte: verschiedene Zeitgrenzen bleiben getrennte Reihen, Schlüssel höchstens 200 Zeichen
  const lang = 'x'.repeat(80)
  const b = (id, grenze, wert) => zeile(id, { test: 'zusatz_B5', wert, einheit: 's', gemessen_am: am('12-0' + id), bedingungen: { griff: lang, unterstuetzung: lang, griffart: 'y'.repeat(40), zeitgrenze_s: grenze } })
  const r = testReihen({ test_ergebnis: [b('1', 10, 5), b('2', 20, 6)] }, { zone: 'UTC' })
  assert.equal(r.length, 2); assert.ok(r.every(x => x.schluessel.length <= 200))
})
