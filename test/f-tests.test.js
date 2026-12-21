// Paket F (Steuerung 4b): Tests nach Fachkonzept 03 – erster Start, Grundtest (Befinden, Warnzeichen, Status, Hilfsmittel),
// Zusatzkarten A1–B7, A2 geführt, Testauswertung; Tagesregel auch für Zusatzkarten; Abgleich mit Migration 0014.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../gemeinsam/coach/tests.js'
import { entscheide, eingabeAusZeilen, belastungsereignisse } from '../gemeinsam/coach/planung.js'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'

const uuid = () => crypto.randomUUID()
const zeile = (test, wert, gemessen_am, mehr = {}) => ({ id: uuid(), test, wert, gemessen_am, status: 'abgeschlossen', seite: null, durchgang_id: null, bedingungen: {}, einheit: 'wdh', ...mehr })

test('Grundtest: Befinden, Hilfsmittel (G02) und Warnzeichen stoppt den Durchgang (G11)', () => {
  assert.equal(T.befinden('bereit'), 'aufgaben')
  assert.equal(T.befinden('nicht'), 'ende')
  assert.equal(T.befinden('unsicher'), 'vorschau')
  assert.equal(T.befinden(null), 'frage')
  assert.deepEqual(T.fehlendeHilfsmittel(['wand']), ['knie_wand', 'wandliegestuetz', 'aufstehen_30s'], 'ohne Wand entfallen alle drei')
  assert.deepEqual(T.fehlendeHilfsmittel(['stuhl']), ['aufstehen_30s'])
  assert.deepEqual(T.fehlendeHilfsmittel(['massband']), ['knie_wand'])
  assert.deepEqual(T.fehlendeHilfsmittel([]), [])
  const d = uuid()
  const knie = zeile('knie_wand', 6, '2026-12-21T10:00:00Z', { durchgang_id: d, seite: 'links', einheit: 'cm' })
  assert.equal(T.durchgangGestoppt([knie], d), false)
  const schmerz = zeile('wandliegestuetz', null, '2026-12-21T10:05:00Z', { durchgang_id: d, status: 'abgebrochen', bedingungen: { abbruchgrund: 'warnzeichen', teilwert: 3 } })
  assert.equal(T.durchgangGestoppt([knie, schmerz], d), true)
  assert.equal(T.durchgangGestoppt([knie, schmerz], uuid()), false, 'ein anderer Durchgang ist frei')
  assert.equal(T.gueltig(knie), true, 'erfasste Abstände bleiben erhalten')
  assert.equal(T.gueltig(schmerz), false, 'abgebrochener Versuch ohne Leistungsbewertung')
  assert.equal(T.VORLAUF_SEKUNDEN > 0, true, 'Vorlauf vor dem Startton')
})

test('Status je Aufgabe: teilweise, unsicher, Probe und Selbstauskunft sind keine Messwerte (G06, Z01)', () => {
  assert.equal(T.gueltig(zeile('wandliegestuetz', 3, '2026-12-21T10:00:00Z', { status: 'teilweise' })), false)
  assert.equal(T.gueltig(zeile('knie_wand', null, '2026-12-21T10:00:00Z', { status: 'unsicher' })), false)
  assert.equal(T.gueltig(zeile('zusatz_A2', 20, '2026-12-21T10:00:00Z', { bedingungen: { probe: true, wdh: 3 } })), false)
  assert.equal(T.gueltig(zeile('zusatz_A2', 8, '2026-12-21T10:00:00Z', { bedingungen: { quelle: 'selbst' } })), false)
  assert.equal(T.gueltig(zeile('einschaetzung', null, '2026-12-21T10:00:00Z', { bedingungen: { quelle: 'selbst', einschaetzung: 'kaum' } })), false)
  assert.equal(T.gueltig(zeile('zusatz_B1', null, '2026-12-21T10:00:00Z', { bedingungen: { passage: 'Blau', ergebnis: 'direkt' } })), true, 'Auswahlkarte mit Ergebnis')
})

test('Erster Start und Testhinweis: Einschätzung ist kein Test', () => {
  assert.equal(T.einstiegOffen({ ziele: [], tests: [] }), false, 'erst nach der Zielwahl')
  assert.equal(T.einstiegOffen({ ziele: [{ aktiv: true }], tests: [] }), true)
  assert.equal(T.einstiegOffen({ ziele: [{ aktiv: true }], tests: [{ test: 'einschaetzung' }] }), false, 'Direkt starten merkt sich die Wahl')
  const ab = '2026-12-01T00:00:00Z'
  assert.equal(T.testHinweis({ abschnitt_ab: ab, tests: [{ test: 'einschaetzung', gemessen_am: '2026-12-02T00:00:00Z' }] }), true)
  assert.equal(T.testHinweis({ abschnitt_ab: ab, tests: [{ test: 'knie_wand', gemessen_am: '2026-12-02T00:00:00Z' }] }), false, 'Fall 05: nach einem selbst begonnenen Test kein Hinweis')
})

test('Zusatzkarten: alle 14, Bereiche, Vorschlag nach Zielen und Geräten, Boulderbezug getrennt', () => {
  assert.deepEqual(T.ZUSATZCODES, ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7'])
  assert.deepEqual(T.testBereiche('zusatz_A2'), ['zug', 'schulter', 'finger_griff'])
  assert.deepEqual(T.testBereiche('wandliegestuetz'), ['druck', 'schulter'])
  assert.equal(T.koerperlich('zusatz_B1'), false, 'B1–B4 sind Rückblicke')
  assert.equal(T.koerperlich('zusatz_B3', 'wand'), false)
  assert.equal(T.koerperlich('zusatz_B3', 'sprossenwand'), true, 'Heimvariante ist eine körperliche Aufgabe')
  const zuordnung = { kraft: ['A2', 'A3', 'A4', 'A5'], bouldern: ['A2', 'B1', 'B5'], gleichgewicht: ['A6'] }
  const v = T.zusatzVorschlag({ ziele: [{ art: 'gleichgewicht', rang: 1, aktiv: true }, { art: 'kraft', rang: 2, aktiv: true }], verfuegbar: ['UEB-000201'], zuordnung })
  assert.deepEqual(v.vorschlag.map(x => x.code), ['A6', 'A3', 'A4', 'A5'], 'Zielreihenfolge entscheidet; A2 ohne Kraftstation nicht im Vorschlag')
  assert.equal(v.weitere.find(x => x.code === 'A2').geraet, false, 'A2 bleibt unter „Andere Bereiche“ sichtbar')
  const mitLatzug = T.zusatzVorschlag({ ziele: [{ art: 'kraft', rang: 1 }], verfuegbar: ['UEB-000296-A01'], zuordnung })
  assert.equal(mitLatzug.vorschlag[0].code, 'A2', 'Varianten-ID zählt als Gerät')
  const bouldern = T.zusatzVorschlag({ ziele: [{ art: 'bouldern', rang: 1 }], verfuegbar: [], zuordnung, profil: { bouldern: true } })
  assert.deepEqual(bouldern.vorschlag.map(x => x.code), ['B1'], 'B5 ohne Gerät nicht vorgeschlagen; B1 ohne Gerät möglich')
  const ohneZiel = T.zusatzVorschlag({ ziele: [{ art: 'kraft', rang: 1 }], verfuegbar: [], zuordnung: { kraft: ['B1'] } })
  assert.deepEqual(ohneZiel.vorschlag, [], 'Boulderkarten nur mit Ziel Bouldern im Vorschlag')
})

test('Vorschau der Gesamtdauer: Vorbereitung einmal, Wechsel, offene Dauer', () => {
  assert.deepEqual(T.testDauer({ grund: true }), { von: 14, bis: 14, offen: false })
  assert.deepEqual(T.testDauer({ karten: ['A3'] }), { von: 5 + 2 + 1, bis: 10 + 3 + 1, offen: false })
  assert.deepEqual(T.testDauer({ grund: true, karten: ['A3', 'A4'] }), { von: 14 + 2 + 2 + 2 + 1, bis: 14 + 3 + 4 + 2 + 1, offen: false }, 'Vorbereitung im Grundtest enthalten')
  assert.deepEqual(T.testDauer({ karten: ['B1'] }), { von: 1 + 1, bis: 1 + 1, offen: false }, 'Beobachtung ohne Vorbereitung')
  assert.equal(T.testDauer({ karten: ['A3', 'B6'] }).offen, true, 'B6 ohne Zeitangabe: kein gesicherter Gesamtwert')
  assert.deepEqual(T.testDauer({ karten: ['A2'], erste: ['A2'] }), { von: 5 + 10 + 1, bis: 10 + 15 + 1, offen: false }, 'erste Lastwahl braucht mehr Zeit')
})

test('Vergleich: Zusatzkarten mit eigenen Reihen, Auswahlkarten nebeneinander (Z05, B1)', () => {
  const a = zeile('zusatz_A3', 5, '2026-11-01T10:00:00Z', { bedingungen: { variante: 'knie', anstrengung: 'mittel' } })
  const b = zeile('zusatz_A3', 3, '2026-12-01T10:00:00Z', { bedingungen: { variante: 'boden' } })
  assert.equal(T.vergleich(b, [a]).art, 'neue_reihe', 'drei Bodenliegestütze nach fünf Knieliegestützen: kein Rückgang um zwei')
  const c = zeile('zusatz_A3', 5, '2026-12-10T10:00:00Z', { bedingungen: { variante: 'knie', anstrengung: 'leicht' } })
  const v = T.vergleich(c, [a, b])
  assert.equal(v.art, 'vergleich'); assert.equal(v.differenz, 0); assert.equal(v.frueher.anstrengung, 'mittel')
  const b1a = zeile('zusatz_B1', null, '2026-12-01T18:00:00Z', { bedingungen: { passage: 'Blauer Boulder', ergebnis: 'nachgesetzt' } })
  const b1b = zeile('zusatz_B1', null, '2026-12-08T18:00:00Z', { bedingungen: { passage: 'Blauer Boulder', ergebnis: 'direkt' } })
  const vb = T.vergleich(b1b, [b1a])
  assert.equal(vb.kategorie, true); assert.equal(vb.frueher.ergebnis, 'nachgesetzt')
  const umgeschraubt = zeile('zusatz_B1', null, '2026-12-15T18:00:00Z', { bedingungen: { passage: 'Gelber Boulder', ergebnis: 'direkt' } })
  assert.equal(T.vergleich(umgeschraubt, [b1a, b1b]).art, 'neue_reihe', 'neue Passage: eigene Reihe, alter Erfolg bleibt')
})

test('Testauswertung: seit Einstieg, Wiedereinstieg, letztem Test und Bestwert (03_Testauswertung §1, Fall 09)', () => {
  const r = [zeile('aufstehen_30s', 9, '2026-02-10T10:00:00Z', { bedingungen: { sitzhoehe_cm: 45, zaehlweise: 'selbst' } }),
    zeile('aufstehen_30s', 14, '2026-05-10T10:00:00Z', { bedingungen: { sitzhoehe_cm: 45, zaehlweise: 'selbst' } }),
    zeile('aufstehen_30s', 10, '2026-10-10T10:00:00Z', { bedingungen: { sitzhoehe_cm: 45, zaehlweise: 'selbst' } }),
    zeile('aufstehen_30s', 20, '2026-06-01T10:00:00Z', { bedingungen: { sitzhoehe_cm: 50, zaehlweise: 'selbst' } })]
  const neu = zeile('aufstehen_30s', 12, '2026-12-10T10:00:00Z', { bedingungen: { sitzhoehe_cm: 45, zaehlweise: 'selbst' } })
  const a = T.auswertung(neu, r, { abschnitt_ab: '2026-09-01T00:00:00Z' })
  assert.equal(a.erster.wert, 9, 'gestiegen seit dem Start')
  assert.equal(a.letzter.wert, 10)
  assert.equal(a.wiedereinstieg.wert, 10, 'erster vergleichbarer Test nach der bestätigten Pause')
  assert.deepEqual([a.bestwert.wert, a.bestwert.art], [14, 'darunter'], 'anderer Stuhl zählt nicht zum Bestwert')
  assert.equal(T.auswertung({ ...neu, wert: 14 }, r).bestwert.art, 'erneut')
  assert.equal(T.auswertung({ ...neu, wert: 15 }, r).bestwert.art, 'neu')
  assert.equal(T.auswertung(r[0], []).erster, null, 'erste Messung ist ein Ausgangswert')
  const nachPause = T.auswertung(neu, r.slice(0, 2), { abschnitt_ab: '2026-09-01T00:00:00Z' })
  assert.equal(nachPause.wiedereinstieg.heute, true, 'die heutige Messung ist die erste nach dem Wiedereinstieg')
  assert.equal(T.auswertung(zeile('zusatz_A1', 6, '2026-12-10T10:00:00Z', { bedingungen: { variante: 'gehen' } }), [zeile('zusatz_A1', 7, '2026-11-10T10:00:00Z', { bedingungen: { variante: 'gehen' } })]).bestwert, null, 'A1 ohne Bewertungsrichtung: kein Bestwert')
})

test('Seitenbefund über mehrere Termine (03_Testauswertung §2)', () => {
  const paar = (d, tag, l, r, bed = {}) => [zeile('knie_wand', l, tag + 'T10:00:00Z', { durchgang_id: d, seite: 'links', einheit: 'cm', bedingungen: bed }),
    zeile('knie_wand', r, tag + 'T10:01:00Z', { durchgang_id: d, seite: 'rechts', einheit: 'cm', bedingungen: bed })]
  const d1 = uuid(), d2 = uuid(), d3 = uuid()
  const zwei = [...paar(d1, '2026-08-10', 6, 8), ...paar(d2, '2026-10-10', 7, 9)]
  const b = T.seitenBefund(zwei, 'knie_wand')
  assert.equal(b.seite, 'links', 'links an beiden Terminen kleiner')
  assert.deepEqual(b.termine.map(x => x.datum), ['2026-08-10', '2026-10-10'])
  assert.equal(T.seitenBefund(paar(d1, '2026-08-10', 6, 8), 'knie_wand'), null, 'ein Termin genügt nicht')
  assert.equal(T.seitenBefund([...paar(d1, '2026-10-10', 6, 8), ...paar(d3, '2026-10-10', 6, 9).map(x => ({ ...x, gemessen_am: x.gemessen_am.replace('T10', 'T15') }))], 'knie_wand'), null, 'zwei Versuche desselben Tages genügen nicht')
  assert.equal(T.seitenBefund([...paar(d1, '2026-08-10', 6, 8), ...paar(d2, '2026-10-10', 9, 7)], 'knie_wand'), null, 'Richtungswechsel: kein einseitiges Ziel')
  const nurRechts = [...zwei, zeile('knie_wand', 9, '2026-12-10T10:00:00Z', { durchgang_id: d3, seite: 'rechts', einheit: 'cm' })]
  assert.equal(T.seitenBefund(nurRechts, 'knie_wand', { durchgang_id: d3 }), null, 'Teilwiederholung erzeugt keinen alten Hinweis neu')
  assert.equal(T.seitenunterschied(zwei, d1), 2)
})

test('A2 geführt: Vorauswahl, Probe, Eintrag (03_A2_Zugkraft, 03_A2_Einstiegsgewicht)', () => {
  const aufbau = { variante: 'latzug', geraet: 'MAXXUS 8.1', griff: 'MOST GRIP mittel', sitz: 'Bank 0' }
  assert.equal(T.a2Vorauswahl({ frueher: [], aufbau }).art, 'erstmal', 'E01: kein Wert aus einer anderen Person oder Variante')
  const fuenf = zeile('zusatz_A2', 20, '2026-03-12T10:00:00Z', { einheit: 'kg', bedingungen: { ...aufbau, wdh: 5, anstrengung: 'mittel', ausfuehrung: 'wie_vereinbart' } })
  const probe = zeile('zusatz_A2', null, '2026-03-12T09:50:00Z', { einheit: 'kg', status: 'teilweise', bedingungen: { ...aufbau, probe: true, wdh: 3, last_kg: 40 } })
  const v = T.a2Vorauswahl({ frueher: [fuenf, probe], aufbau })
  assert.deepEqual([v.art, v.letzter.wert, v.letzter.gemessen_am], ['vorschlag', 20, '2026-03-12T10:00:00Z'], 'letzter Fünfersatz mit Datum, die Probe bestimmt nichts')
  assert.equal(T.a2Vorauswahl({ frueher: [fuenf], aufbau: { ...aufbau, griff: 'breit' } }).art, 'erstmal', 'E10/Z05: anderer Griff, eigene Reihe')
  assert.equal(T.a2Vorauswahl({ frueher: [fuenf], aufbau, abschnitt_ab: '2026-06-01T00:00:00Z' }).art, 'leer', 'nach bestätigter Pause bleibt das Lastfeld leer')
  const schwer = { ...fuenf, id: uuid(), gemessen_am: '2026-04-01T10:00:00Z', bedingungen: { ...fuenf.bedingungen, anstrengung: 'schwer' } }
  assert.equal(T.a2Vorauswahl({ frueher: [fuenf, schwer], aufbau }).art, 'leer', 'E07: nach schwerem Satz keine Vorauswahl')
  const teil = { ...fuenf, id: uuid(), gemessen_am: '2026-04-02T10:00:00Z', status: 'teilweise', bedingungen: { ...fuenf.bedingungen, wdh: 3, teilwert: 3 } }
  assert.equal(T.a2Vorauswahl({ frueher: [fuenf, teil], aufbau }).art, 'leer', 'Z04: Teilserie, letzte vollständige bleibt Vergleich, Last neu beurteilen')

  assert.equal(T.a2NachProbe({ beschwerden: true }), 'abbruch', 'E08')
  assert.equal(T.a2NachProbe({ beschwerden: false, kontrolle: 'unsicher' }), 'einweisung', 'E05')
  assert.equal(T.a2NachProbe({ beschwerden: false, kontrolle: 'ja', geraet_auffaellig: true }), 'geraet', 'E12')
  assert.equal(T.a2NachProbe({ beschwerden: false, kontrolle: 'ja', gefuehl: 'sehr_leicht' }), 'pause', 'E03: sehr leicht, dieselbe Einstellung')
  assert.equal(T.a2NachProbe({ beschwerden: false, kontrolle: 'ja', gefuehl: 'stark' }), 'offen', 'E04')
  assert.equal(T.a2NachProbe({ beschwerden: false, kontrolle: 'ja', gefuehl: 'unklar' }), 'kennenlernen')

  const e02 = T.a2Eintrag({ last_kg: 0, wdh: 5, anstrengung: 'mittel', ausfuehrung: 'wie_vereinbart', aufbau })
  assert.deepEqual([e02.status, e02.wert, e02.einheit, e02.einstieg], ['abgeschlossen', 0, 'kg', true], 'E02: ohne Zusatzscheiben = 0 ist gültig')
  const e06 = T.a2Eintrag({ last_kg: 0, wdh: 2, anstrengung: 'mittel', ausfuehrung: 'wie_vereinbart', stoppgrund: 'unsicher_naechste', aufbau })
  assert.deepEqual([e06.status, e06.bedingungen.teilwert, e06.einstieg], ['teilweise', 2, false], 'E06: zwei Testzüge sind eine Teilserie')
  assert.equal(T.a2Eintrag({ last_kg: 20, wdh: 5, anstrengung: 'schwer', ausfuehrung: 'wie_vereinbart', aufbau }).einstieg, false, 'E07')
  assert.equal(T.a2Eintrag({ last_kg: 20, wdh: 5, anstrengung: 'leicht', ausfuehrung: 'wie_vereinbart', kontrollverlust: true, aufbau }).status, 'abgebrochen', 'E13: Kontrollverlust hat Vorrang')
  assert.equal(T.a2Eintrag({ last_kg: 20, wdh: 3, stoppgrund: 'beschwerden', aufbau }).bedingungen.abbruchgrund, 'warnzeichen', 'Z11')
  assert.equal(T.a2Eintrag({ last_kg: null, wdh: 5, anstrengung: 'leicht', ausfuehrung: 'wie_vereinbart', aufbau }).wert, null, 'unbekannte Beladung bleibt leer')
  const kz = T.a2Eintrag({ wdh: 15, anstrengung: 'mittel', ausfuehrung: 'wie_vereinbart', stoppgrund: 'unsicher_naechste', aufbau: { variante: 'klimmzug', geraet: 'MAXXUS', griff: 'Quergriff' } })
  assert.deepEqual([kz.status, kz.wert, kz.einheit], ['abgeschlossen', 15, 'wdh'], 'Z07: 15 bleiben dokumentiert, nach oben offen')
  assert.equal(T.a2Eintrag({ wdh: 10, ausfuehrung: 'wie_vereinbart', stoppgrund: 'unterbrochen', aufbau: { variante: 'klimmzug' } }).status, 'teilweise', 'unterbrochene Serie ist Teilbeobachtung')
  assert.equal(T.a2Freigabe({ absetzen_kontrolliert: false }), false)
  // Probe nie Bestwert: eine Probe mit höherer Last ändert weder Vergleich noch Bestwert
  const neu = zeile('zusatz_A2', 25, '2026-12-10T10:00:00Z', { einheit: 'kg', bedingungen: { ...aufbau, wdh: 5, anstrengung: 'mittel', ausfuehrung: 'wie_vereinbart' } })
  const a = T.auswertung(neu, [fuenf, { ...probe, wert: 40 }])
  assert.deepEqual([a.letzter.wert, a.bestwert.art], [20, 'neu'])
})

test('Tagesregel und Belastung auch für Zusatzkarten (03_Testkarten „Prüfen“)', () => {
  const jetzt = '2026-12-21T10:00:00+01:00', zone = 'Europe/Berlin'
  const z = { profil: [{ id: uuid(), daten: { bouldern: true } }], sporttag: [{ id: uuid(), daten: { art: 'bouldern', datum: '2026-12-22', status: 'geplant', beginn: null, ende: null } }] }
  const e = (tests, heute = {}) => entscheide(eingabeAusZeilen(z, { uebungen: [], verfuegbar: [], version: '1.0', jetzt, zone, anfrage: { aktion: 'test', minuten: 30, tests, heute } }))
  const vortag = e(['knie_wand', 'zusatz_A2', 'zusatz_A3', 'zusatz_B1'])
  assert.equal(vortag.art, 'TEST')
  const je = Object.fromEntries(vortag.aufgaben.map(a => [a.test, a]))
  assert.equal(je.zusatz_A2.moeglich, false, 'vor dem Bouldertag bleiben Griff, Zug und Schultern frei')
  assert.equal(je.zusatz_A2.grund, 'bouldern')
  assert.equal(je.zusatz_A3.moeglich, false, 'Druck mit Schulter ebenfalls')
  assert.equal(je.knie_wand.moeglich, true)
  assert.equal(je.zusatz_B1, undefined, 'Beobachtung ohne körperliche Aufgabe wird nicht geprüft')
  assert.equal(e(['zusatz_A5'], { akute_beschwerden: true }).art, 'STOPP')
  assert.equal(e(undefined).aufgaben.length, 3, 'ohne Auswahl der Grundtest')
  const ev = belastungsereignisse({ einheiten: [], sporttage: [], tests: [{ id: 'x', test: 'zusatz_A2', status: 'abgeschlossen', bedingungen: { anstrengung: 'schwer' }, gemessen_am: '2026-12-20T10:00:00Z' }], katalog: new Map(), jetzt, zone, profilOhneBouldern: false })
  assert.deepEqual(ev[0].bereiche, ['zug', 'schulter', 'finger_griff'], 'schwerer A2-Test belastet die Zugbereiche')
})

test('Abgleich: Zusatzkarten, A2-Probe, Selbsteinschätzung (Migration 0014) und Grenzen des Schemas', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const r0 = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'fiona', anzeigename: 'Fiona' } })
  const c0 = await anmelden(app, 'fiona', r0.json.passwort)
  const cookie = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c0, daten: { alt: r0.json.passwort, neu: 'Training-Passwort-9' } })).cookie
  const ab = (aenderungen) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie, daten: { seit: 0, aenderungen } })
  const jetzt = new Date().toISOString(), d = uuid()
  const basis = { durchgang_id: d, seite: null, einheit_uebung_id: null, notiz: null, gemessen_am: jetzt }
  const r = await ab([
    { tabelle: 'test_ergebnis', id: uuid(), daten: { ...basis, test: 'einschaetzung', wert: null, einheit: null, status: 'abgeschlossen', durchgang_id: null, notiz: 'Radfahren', bedingungen: { quelle: 'selbst', einschaetzung: 'gelegentlich' } } },
    { tabelle: 'test_ergebnis', id: uuid(), daten: { ...basis, test: 'zusatz_A2', wert: null, einheit: 'kg', status: 'teilweise', bedingungen: { variante: 'latzug', geraet: 'MAXXUS 8.1', griff: 'MOST GRIP mittel', sitz: 'Bank 0', probe: true, wdh: 3, last_kg: 0 } } },
    { tabelle: 'test_ergebnis', id: uuid(), daten: { ...basis, test: 'zusatz_A2', wert: 0, einheit: 'kg', status: 'abgeschlossen', bedingungen: { variante: 'latzug', geraet: 'MAXXUS 8.1', griff: 'MOST GRIP mittel', sitz: 'Bank 0', wdh: 5, anstrengung: 'mittel', ausfuehrung: 'wie_vereinbart' } } },
    { tabelle: 'test_ergebnis', id: uuid(), daten: { ...basis, test: 'zusatz_B7', wert: 3, einheit: 'anzahl', status: 'abgeschlossen', bedingungen: { griff: 'Beastmaker 20 mm', tiefe_mm: 20, griffart: 'offen', unterstuetzung: 'Füße am Boden', soll: 4, halte_s: 7, pause_s: 3, anstrengung: 'mittel' } } },
    { tabelle: 'test_ergebnis', id: uuid(), daten: { ...basis, test: 'zusatz_B3', wert: null, einheit: null, status: 'abgeschlossen', bedingungen: { variante: 'wand', passage: 'Gelb', ergebnis: 'ja', ergebnis2: 'nicht_versucht' } } },
    { tabelle: 'test_ergebnis', id: uuid(), daten: { ...basis, test: 'knie_wand', seite: 'links', wert: null, einheit: 'cm', status: 'abgebrochen', bedingungen: { abbruchgrund: 'warnzeichen', hinweis: 'spaeter', nebenziel_id: uuid() } } }
  ])
  assert.equal(r.status, 200)
  assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'ok', 'ok', 'ok', 'ok', 'ok'])
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM test_ergebnis WHERE test = 'einschaetzung'`)).rows[0].n, 1, 'Migration 0014 lässt die Einschätzung zu')
  const falsch = await ab([
    { tabelle: 'test_ergebnis', id: uuid(), daten: { ...basis, test: 'zusatz_A8', wert: 1, einheit: 'wdh', status: 'abgeschlossen', bedingungen: {} } },
    { tabelle: 'test_ergebnis', id: uuid(), daten: { ...basis, test: 'zusatz_A1', wert: 6, einheit: 'min', status: 'abgeschlossen', bedingungen: { unbekannt: 1 } } },
    { tabelle: 'test_ergebnis', id: uuid(), daten: { ...basis, test: 'zusatz_A2', wert: 20, einheit: 'kg', status: 'abgeschlossen', bedingungen: { stoppgrund: 'rekord' } } },
    { tabelle: 'test_ergebnis', id: uuid(), daten: { ...basis, test: 'einschaetzung', wert: null, einheit: null, status: 'abgeschlossen', bedingungen: { quelle: 'geraten' } } }
  ])
  assert.deepEqual(falsch.json.ergebnisse.map(e => e.status), ['abgelehnt', 'abgelehnt', 'abgelehnt', 'abgelehnt'])
  // Die Datenbank prüft das Muster selbst (auch ohne den Abgleich)
  await assert.rejects(pool.query(`INSERT INTO test_ergebnis (id, benutzer_id, test, status, gemessen_am) SELECT $1, id, 'beliebig', 'abgeschlossen', now() FROM benutzer LIMIT 1`, [uuid()]))
})

test('Review: Warnzeichen sperrt den Tag, Belastung aus Zusatzkarten, Bouldertermin, A2 klären, Vergleichsregeln', () => {
  const jetzt = '2026-12-21T18:00:00+01:00', zone = 'Europe/Berlin'
  const warn = zeile('wandliegestuetz', null, '2026-12-21T10:00:00Z', { status: 'abgebrochen', durchgang_id: uuid(), bedingungen: { abbruchgrund: 'warnzeichen' } })
  assert.equal(T.warnzeichenHeute([warn], jetzt, zone), true)
  assert.equal(T.warnzeichenHeute([warn], '2026-12-22T09:00:00+01:00', zone), false, 'am nächsten Tag wieder frei')
  const plan = (z, tests, jetztX = jetzt) => entscheide(eingabeAusZeilen(z, { uebungen: [], verfuegbar: [], version: null, jetzt: jetztX, zone, anfrage: { aktion: 'test', minuten: 20, tests } }))
  const mitWarn = { test_ergebnis: [{ id: warn.id, daten: warn }] }
  assert.equal(plan(mitWarn, ['zusatz_A2']).art, 'STOPP', 'neuer Durchgang am selben Tag: kein weiterer Versuch')
  // Eine mittlere A2-Serie und eine Probe belasten den Zug (regulär), ein Grundtest nur bei „schwer“
  const ev = belastungsereignisse({ einheiten: [], sporttage: [], katalog: new Map(), jetzt, zone, profilOhneBouldern: false, tests: [
    { id: 'a', test: 'zusatz_A2', status: 'teilweise', bedingungen: { probe: true, wdh: 3 }, gemessen_am: '2026-12-21T15:00:00Z' },
    { id: 'b', test: 'zusatz_A2', status: 'abgeschlossen', bedingungen: { anstrengung: 'mittel', wdh: 5 }, gemessen_am: '2026-12-21T15:10:00Z' },
    { id: 'c', test: 'wandliegestuetz', status: 'abgeschlossen', bedingungen: { anstrengung: 'mittel' }, gemessen_am: '2026-12-21T15:10:00Z' }] })
  assert.deepEqual(ev.map(x => x.id), ['a', 'b'])
  const a2 = plan({ test_ergebnis: [{ id: 'b', daten: { test: 'zusatz_A2', status: 'abgeschlossen', wert: 20, bedingungen: { anstrengung: 'mittel', wdh: 5 }, gemessen_am: '2026-12-21T15:10:00Z' } }] }, ['zusatz_B6'])
  assert.equal(a2.aufgaben[0].moeglich, false, 'nach A2 vor 2 h ist B6 noch nicht frei')
  // Bouldern übermorgen 10:00 (40 h): Zugaufgaben nicht, Knie zur Wand schon
  const termin = { profil: [{ id: 'p', daten: { bouldern: true } }], sporttag: [{ id: 's', daten: { art: 'bouldern', datum: '2026-12-23', beginn: '2026-12-23T10:00:00+01:00', ende: null, status: 'geplant' } }] }
  const t2 = Object.fromEntries(plan(termin, ['zusatz_A2', 'knie_wand']).aufgaben.map(a => [a.test, a]))
  assert.deepEqual([t2.zusatz_A2.moeglich, t2.zusatz_A2.grund, t2.knie_wand.moeglich], [false, 'termin', true])
  // A2: nach einem Abbruch (auch in einer Probe) erst klären
  const aufbau = { variante: 'latzug', geraet: 'MAXXUS 8.1', griff: 'mittel' }
  const probe = zeile('zusatz_A2', null, '2026-12-20T10:00:00Z', { status: 'teilweise', bedingungen: { ...aufbau, probe: true, wdh: 2, abbruchgrund: 'geraet' } })
  const k = T.a2Vorauswahl({ frueher: [probe], aufbau })
  assert.deepEqual([k.art, k.grund, k.danach], ['klaeren', 'geraet', 'erstmal'])
  // veränderte Ausführung ist kein Vergleichs- oder Bestwert; Klimmzug nur bei gleicher Endregel vergleichen (Z08)
  const veraendert = T.a2Eintrag({ last_kg: 35, wdh: 5, anstrengung: 'mittel', ausfuehrung: 'veraendert', aufbau })
  assert.equal(T.gueltig({ test: 'zusatz_A2', ...veraendert }), false)
  const kz = { variante: 'klimmzug', geraet: 'MAXXUS', griff: 'Quergriff' }
  const offen15 = { id: 'k1', test: 'zusatz_A2', gemessen_am: '2026-11-01T10:00:00Z', ...T.a2Eintrag({ wdh: 15, ausfuehrung: 'wie_vereinbart', stoppgrund: 'unsicher_naechste', aufbau: kz }) }
  const geplant10 = { id: 'k2', test: 'zusatz_A2', gemessen_am: '2026-12-01T10:00:00Z', ...T.a2Eintrag({ wdh: 10, ausfuehrung: 'wie_vereinbart', stoppgrund: 'geplant', aufbau: kz }) }
  assert.notEqual(T.vergleich(geplant10, [offen15]).art, 'vergleich', 'keine Meldung „fünf weniger“')
  assert.equal(T.a2Klimmzug('schraeghang'), true, 'Schräghangzug ohne Kilogramm')
  // Aufbau „anders“: weder neue Reihe mit altem Einstieg noch späterer Vergleichswert
  const feb = zeile('wandliegestuetz', 5, '2026-02-01T10:00:00Z', { bedingungen: { gleich_wie_letztes: 'ja' } })
  const mai = zeile('wandliegestuetz', 5, '2026-05-01T10:00:00Z', { bedingungen: { gleich_wie_letztes: 'anders' } })
  const jun = zeile('wandliegestuetz', 5, '2026-06-01T10:00:00Z', { bedingungen: { gleich_wie_letztes: 'ja' } })
  assert.equal(T.auswertung(mai, [feb]).erster, null)
  assert.equal(T.vergleich(jun, [feb, mai]).frueher.id, feb.id, 'die Messung mit anderem Aufbau dient nicht als Vergleich')
  assert.equal(T.auswertung(zeile('knie_wand', 8, '2026-12-01T10:00:00Z', { seite: 'links' }), [zeile('knie_wand', 6, '2026-11-01T10:00:00Z', { seite: 'links' })]).bestwert, null, 'mehr Bewegungsweite ist kein Bestwert')
  assert.equal(T.testHinweis({ abschnitt_ab: '2026-12-01T00:00:00Z', tests: [{ test: 'zusatz_A2', gemessen_am: '2026-12-05T00:00:00Z', bedingungen: { quelle: 'selbst' } }] }), true)
})
