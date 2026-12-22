// @ts-nocheck
// Coach-Oberfläche, Testkarten und Auswertung am echten Katalog (Code-Review 22.12.2026, R4): Angaben für heute, Testdurchgang,
// Wiedereinstieg, zwei Abstände je Übung, seitenweise Übungen, belegte Zuwächse, Seitenbefund und Testdauer.
import { test as pruefe } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as C from '../gemeinsam/coach/index.js'
import * as A from '../gemeinsam/coach/alltag.js'
import * as AW from '../gemeinsam/auswertung.js'
import * as T from '../gemeinsam/coach/tests.js'
import * as Z from '../gemeinsam/coach/ziele.js'

const DATEI = new URL('../katalog/Katalog.json', import.meta.url)
const skip = !existsSync(DATEI) && 'katalog/ fehlt'
const test = (name, fn) => pruefe(name, { skip }, fn)
const uebungen = skip ? [] : JSON.parse(readFileSync(DATEI, 'utf8')).map(d => ({ id: d.id, name: d.name, grund_id: d.ordnung?.grund_id, grunduebung: d.ordnung?.grunduebung ?? null, level: d.level?.wert ?? d.level ?? null,
  muskeln_primaer: d.muskeln?.primaer || [], muskeln_sekundaer: d.muskeln?.sekundaer || [], waehlbar: d.ordnung?.liste === 'Auswahl', coach: C.coachMerkmale(d) }))
const alleIds = uebungen.filter(u => u.waehlbar).map(u => u.id)
const ZONE = 'Europe/Berlin'
let n = 0
const zeile = (daten, id = 'zeile-' + String(++n).padStart(6, '0'), geaendert_geraet = null) => ({ id, geaendert_geraet, daten })
const leer = () => Object.fromEntries(['profil', 'ziel', 'sporttag', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'test_ergebnis', 'coach_zustand', 'entscheidung'].map(k => [k, []]))
const planen = (z, { jetzt, anfrage, verfuegbar = alleIds }) => C.entscheide(C.eingabeAusZeilen(z, { uebungen, verfuegbar, version: '1.33', jetzt, zone: ZONE, anfrage: { aktion: 'vorschlag', ort_fehlt: false, heute: {}, ...anfrage } }))
const jetzt = '2026-12-16T18:00:00+01:00'
const vor = (min) => new Date(new Date(jetzt).getTime() - min * 60000).toISOString()
const std = (h) => vor(h * 60)
const kat = new Map(uebungen.map(u => [u.id, u]))

test('Kraft mit Fokus: Hauptmuskel hebt an, ohne Bezug bleibt es Krafttraining, Dehnung zählt nichts', () => {
  const ziel = { art: 'kraft', fokus: ['bizeps'] }
  const kraft = uebungen.filter(u => u.waehlbar && ['kraft', 'halten'].includes(u.coach.art) && u.coach.arbeit !== 'schnellkraft')
  const n = (l) => [...new Set(l.map(u => Z.zielnutzen(u, ziel)))].sort()
  assert.deepEqual(n(kraft.filter(u => u.muskeln_primaer.includes('bizeps'))), [3])
  assert.deepEqual(n(kraft.filter(u => !u.muskeln_primaer.includes('bizeps'))), [2])
  assert.deepEqual(n(uebungen.filter(u => u.waehlbar && u.coach.art === 'beweglichkeit' && u.muskeln_primaer.includes('bizeps'))), [0])
})
test('erster Baustein des Vorschlags trifft den Fokusmuskel mit Krafttraining', () => {
  for (const m of ['bizeps', 'brust', 'latissimus', 'gesaess_gross'].filter(m => uebungen.some(u => u.muskeln_primaer?.includes(m)))) {
    const z = leer(); z.profil.push(zeile({ bouldern: false, auflagen: [] })); z.ziel.push(zeile({ art: 'kraft', fokus: [m], rang: 1, aktiv: true, abschluss: null, text: null }))
    const r = planen(z, { jetzt, anfrage: { minuten: 40 } })
    const u = kat.get(r.einheit?.uebungen?.[0]?.uebung_id)
    assert.ok(u, m + ': ' + r.art)
    assert.ok(['kraft', 'halten', 'kraftausdauer'].includes(u.coach.art) && u.muskeln_primaer.includes(m), m + ': ' + u.name + ' (' + u.coach.art + ', ' + u.muskeln_primaer + ')')
  }
})
test('Beschwerden und müde Bereiche von heute gelten ohne Angabe in der Anfrage weiter, morgen nicht mehr', () => {
  const z = (heute, ab = vor(60)) => { const x = leer(); x.profil.push(zeile({ bouldern: false, auflagen: [] })); x.ziel.push(zeile({ art: 'kraft', fokus: [], rang: 1, aktiv: true, abschluss: null, text: null })); x.coach_zustand.push(zeile({ schluessel: 'heute', daten: { ab, frei: false, geraete: [], ...heute } })); return x }
  assert.equal(planen(z({ beschwerden: true }), { jetzt, anfrage: { minuten: 40 } }).art, 'STOPP')
  const r = planen(z({ muede: ['beine'] }), { jetzt, anfrage: { minuten: 40 } })
  assert.ok(r.einheit.uebungen.every(b => !kat.get(b.uebung_id).coach.bereiche.includes('beine')), JSON.stringify(r.einheit.uebungen.map(b => kat.get(b.uebung_id).name)))
  assert.notEqual(planen(z({ beschwerden: true }, std(26)), { jetzt, anfrage: { minuten: 40 } }).art, 'STOPP')
})
test('„Andere Einheit“ bleibt gewählt, wenn danach „Kenne ich schon“, eine Auflage oder eine Antwort neu planen lässt', () => {
  const z = leer(); z.profil.push(zeile({ bouldern: false, auflagen: [] })); z.ziel.push(zeile({ art: 'kraft', fokus: [], rang: 1, aktiv: true, abschluss: null, text: null }))
  const ids = (r) => r.einheit.uebungen.map(b => b.uebung_id), heute = { ausnahme: 'training_heute' }
  const erste = { minuten: 30, ort_id: 'o', ziel_id: null, heute }, a = planen(z, { jetzt, anfrage: erste })
  const andere = A.anfrageErneut(erste, { andere: ids(a) }), b = planen(z, { jetzt, anfrage: andere })
  assert.ok(ids(b).length && !ids(b).some(id => ids(a).includes(id)), 'keine Übung von eben')
  const neu = b.einheit.uebungen.find(x => x.kennbar).uebung_id
  z.coach_zustand.push(zeile({ schluessel: 'bekannt:' + neu, daten: { ab: jetzt } }))
  assert.deepEqual(A.anfrageErneut(andere), { ...erste, andere: ids(a) })
  const c = planen(z, { jetzt, anfrage: A.anfrageErneut(andere) })
  assert.deepEqual(ids(c), ids(b)); assert.equal(c.einheit.uebungen.find(x => x.uebung_id === neu).art, 'bekannt')
})
test('Schwäche ohne Muskel: der Coach plant den ganzen Körper und sagt es, statt nie etwas vorzuschlagen', () => {
  const z = leer(); z.profil.push(zeile({ bouldern: false, auflagen: null })); z.ziel.push(zeile({ art: 'schwaeche', fokus: [], rang: 1, aktiv: true, abschluss: null, text: 'Griff' }))
  const r = planen(z, { jetzt, anfrage: { minuten: 40 } })
  assert.equal(r.art, 'VORSCHLAG')
  assert.ok(r.hinweise.some(h => h.schluessel === 'coach.hinweis.ziel_ohne_bereich'))
})
test('erste Seite einer Karte sperrt die zweite im selben Durchgang nicht; anderer Durchgang und Vortag sperren weiter', () => {
  const erg = (d, seite, min) => zeile({ durchgang_id: d, test: 'zusatz_A4', seite, wert: 30, einheit: 's', status: 'abgeschlossen', bedingungen: { variante: 'seitstuetz' }, gemessen_am: vor(min), einheit_uebung_id: null, notiz: null })
  const p = (d, zeilen) => { const z = leer(); z.profil.push(zeile({ bouldern: false })); z.test_ergebnis = zeilen; return planen(z, { jetzt, anfrage: { aktion: 'test', minuten: 15, tests: ['zusatz_A4'], durchgang_id: d } }).aufgaben[0].moeglich }
  assert.equal(p('d-1', [erg('d-1', 'links', 2)]), true)
  assert.equal(p('d-2', [erg('d-1', 'links', 2)]), false)
  assert.equal(p('d-1', [erg('d-1', 'links', 60 * 20)]), false)
})
test('Seitenunterschied aus dem jüngsten Wert je Seite', () => {
  const k = (seite, wert, min) => ({ id: seite + min, durchgang_id: 'd', test: 'knie_wand', seite, wert, einheit: 'cm', status: 'abgeschlossen', bedingungen: { gleich_wie_letztes: 'ja' }, gemessen_am: vor(min) })
  assert.equal(T.seitenunterschied([k('links', 9.1, 30), k('rechts', 10.3, 29), k('links', 9, 5), k('rechts', 10, 4)], 'd'), 1)
})
test('neuer Vergleichsabschnitt hebt „zurückgestellt“ nicht auf', () => {
  const u = kat.get('UEB-000337'); const z = leer(); z.profil.push(zeile({ bouldern: false, auflagen: [] }))
  z.ziel.push(zeile({ art: 'kraft', fokus: [], rang: 1, aktiv: true, abschluss: null, text: null }))
  for (const tage of [24, 17, 10]) { const e = 'e' + tage; z.einheit.push(zeile({ quelle: 'coach', begonnen_am: std(tage * 24), beendet_am: std(tage * 24 - 0.5), name: 'T' }, e)); z.einheit_uebung.push(zeile({ einheit_id: e, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: u.id, name: u.name, soll: { stufe: 'leicht', saetze: 1, wiederholungen: 5 } }, e + '-0')); z.rueckmeldung.push(zeile({ wert: 'zu_schwer' }, e + '-0')) }
  const pr = () => planen(z, { jetzt, anfrage: { minuten: 40, pruefen: [u.id] } })
  const liste = () => A.zurueckgestellte({ einheiten: C.verlaufAusZeilen(z), zustand: C.zustandAusZeilen(z.coach_zustand), zone: ZONE }).map(x => x.uebung_id)
  const vorher = [pr().pruefung[u.id], liste()]
  assert.deepEqual(liste(), [u.id])
  z.coach_zustand.push(zeile({ schluessel: 'abschnitt', daten: { ab: jetzt } }))
  assert.deepEqual([pr().pruefung[u.id], liste()], vorher)
  assert.ok(pr().eignung[u.id].hinweise.some(h => /zurueckgestellt/.test(JSON.stringify(h))), JSON.stringify(pr().eignung[u.id]))
})
test('zweiter Abstand derselben Übung hebt den ersten nicht auf', () => {
  const zug = uebungen.find(u => u.waehlbar && u.coach.bereiche.includes('zug') && u.coach.dosierung && u.muskeln_primaer.includes('latissimus') && u.coach.pruefung === 'GEPRUEFT' && u.coach.klasse === 'regulaer')
  const z = leer(); z.profil.push(zeile({ bouldern: true, auflagen: [] })); z.ziel.push(zeile({ art: 'schwaeche', fokus: ['latissimus'], rang: 1, aktiv: true, abschluss: null, text: null }))
  z.sporttag.push(zeile({ art: 'bouldern', datum: C.lokal(std(80), ZONE).datum, beginn: null, ende: std(80), status: 'stattgefunden', intensitaet: 'regulaer', gemeldet_am: std(80), bereiche: [] }))
  const pr = () => planen(z, { jetzt, anfrage: { minuten: 40, pruefen: [zug.id] }, verfuegbar: [zug.id] }).eignung?.[zug.id]?.grund
  z.coach_zustand = [zeile({ schluessel: 'abstand:' + zug.id, daten: { angenommen: true, grenze_h: 96, vorbelastung: 'bouldern', ab: jetzt } })]
  const eins = pr(); assert.ok(eins)
  z.coach_zustand = [zeile({ schluessel: 'abstand:' + zug.id, daten: { angenommen: true, grenze_h: 72, vorbelastung: 'training', ab: jetzt, weitere: [{ grenze_h: 96, vorbelastung: 'bouldern', ab: jetzt }] } })]
  assert.deepEqual(pr(), eins)
  assert.equal(C.zustandAusZeilen(z.coach_zustand).abstaende.length, 2)
})
const einseitig = uebungen.find(x => x.waehlbar && x.coach.seitenweise && x.coach.dosierung)
const verlauf = (termine) => { // [tag, soll, wdh je Seite oder null, antwort]
  const z = leer()
  termine.forEach(([tag, soll, wdh, antwort = 'erledigt'], i) => {
    const e = 'e' + i, eu = 'u' + i
    z.einheit.push(zeile({ quelle: 'coach', begonnen_am: tag + 'T18:00:00+01:00', beendet_am: tag + 'T18:30:00+01:00', name: 'T' }, e))
    z.einheit_uebung.push(zeile({ einheit_id: e, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: einseitig.id, name: einseitig.name, soll }, eu))
    if (antwort) z.rueckmeldung.push(zeile({ wert: antwort }, eu))
    if (wdh) for (let nr = 1; nr <= soll.saetze; nr++) for (const [seite, w] of Object.entries(wdh)) z.satz.push(zeile({ einheit_uebung_id: eu, nr, seite: seite === 'beide' ? null : seite, wiederholungen: w, last_kg: soll.last_kg ?? null, dauer_s: null, erledigt_am: tag + 'T18:10:00+01:00' }))
  })
  return z
}
const rb = (z) => AW.rueckblickDaten(z, { zone: ZONE, von: '2026-01-01', bis: '2026-12-31' })
test('seitenweise: gleiche Leistung ist kein Fortschritt, mehr Leistung in jeder Reihenfolge einer; Sätze zählen je Nummer', () => {
  const s8 = { saetze: 3, wiederholungen: 8, seitenweise: true }, s9 = { ...s8, wiederholungen: 9 }
  const gleich = verlauf([['2026-12-01', s8, null], ['2026-12-08', s8, { links: 8, rechts: 8 }]])
  assert.deepEqual(rb(gleich).fortschritt, [])
  assert.equal(rb(gleich).saetze, 6)
  assert.equal(rb(verlauf([['2026-12-01', s8, { links: 8, rechts: 8 }], ['2026-12-08', s9, null]])).fortschritt[0]?.veraenderung, 3)
  assert.equal(rb(verlauf([['2026-12-01', s8, null], ['2026-12-08', s9, { links: 9, rechts: 9 }]])).fortschritt[0]?.veraenderung, 3)
})
test('belegter Zuwachs bleibt, wenn danach die Last steigt; der gewählte Höhepunkt auch', () => {
  const s = (n, kg) => ({ saetze: 2, wdh_saetze: n, last_kg: kg })
  const z = verlauf([['2026-05-04', s([6, 6], 30), null], ['2026-10-06', s([7, 6], 30), null], ['2026-10-13', s([6, 6], 32.5), null]])
  const r = rb(z)
  assert.equal(r.fortschritt[0]?.veraenderung, 1); assert.equal(r.fortschritt[0]?.last_kg, 30)
  assert.ok(AW.hoehepunktAufloesen({ art: 'uebung', ref: 'katalog:' + einseitig.id }, r))
})
test('gewählter Testwert bleibt nach einem schwächeren Tag, gelöscht verschwindet er', () => {
  const erg = (id, tag, wert) => ({ id, daten: { test: 'aufstehen_30s', seite: null, wert, einheit: 'wdh', status: 'abgeschlossen', gemessen_am: tag + 'T10:00:00Z', bedingungen: {} } })
  const z = leer(); z.test_ergebnis = [erg('t1', '2026-02-10', 12), erg('t2', '2026-10-10', 16), erg('t3', '2026-12-10', 12)]
  const h = { art: 'test', ref: AW.testReihen(z)[0].schluessel }, x = AW.hoehepunktAufloesen(h, rb(z))
  assert.deepEqual([x?.test.erster.wert, x?.test.letzter.wert], [12, 16])
  z.test_ergebnis.splice(1, 1); assert.equal(AW.hoehepunktAufloesen(h, rb(z)), null)
})
test('Fokus zählt nur bei Kraft, Schwäche und eigenem Ziel', () => {
  for (const art of ['ausdauer', 'beweglichkeit', 'gewicht', 'halten']) for (const u of uebungen) assert.equal(Z.zielnutzen(u, { art, fokus: ['bizeps'] }), Z.zielnutzen(u, { art, fokus: [] }), art + ' ' + u.name)
})
test('anderer Aufbau: im Rückblick kein Vergleich', () => {
  const erg = (tag, wert, b) => zeile({ durchgang_id: 'd' + tag, test: 'wandliegestuetz', seite: null, wert, einheit: 'wdh', status: 'abgeschlossen', bedingungen: b, gemessen_am: tag + 'T10:00:00+01:00', einheit_uebung_id: null, notiz: null })
  const z = leer(); z.test_ergebnis.push(erg('2026-02-10', 4, {}), erg('2026-10-10', 5, { gleich_wie_letztes: 'anders' }))
  assert.ok(rb(z).tests.every(x => x.veraenderung === null), JSON.stringify(rb(z).tests))
  z.test_ergebnis = [erg('2026-02-10', 4, {}), erg('2026-10-10', 5, { gleich_wie_letztes: 'ja' })]
  assert.equal(rb(z).tests[0].veraenderung, 1)
})
test('Differenzen gerundet', () => {
  const k = (seite, wert, tag, d) => ({ id: d + seite, durchgang_id: d, test: 'knie_wand', seite, wert, einheit: 'cm', status: 'abgeschlossen', bedingungen: { gleich_wie_letztes: 'ja' }, gemessen_am: tag + 'T10:00:00+01:00' })
  assert.equal(T.seitenunterschied([k('links', 9.1, '2026-12-01', 'a'), k('rechts', 10.3, '2026-12-01', 'a')], 'a'), 1.2)
  assert.equal(T.vergleich(k('links', 10.3, '2026-12-16', 'b'), [k('links', 9.1, '2026-12-01', 'a')]).differenz, 1.2)
})
test('nur Einheiten mit bestätigter Übung zählen', () => {
  const s = { saetze: 1, wiederholungen: 8 }
  const r = rb(verlauf([['2026-12-01', s, null], ['2026-12-02', s, null, null], ['2026-12-03', s, null, null]]))
  assert.deepEqual([r.einheiten, r.trainingstage], [1, 1])
})
test('Rahmen einmal: zwei Grundaufgaben und zwei Karten dauern nicht länger als der ganze Grundtest mit denselben Karten', () => {
  const teil = T.testDauer({ einzeln: 2, karten: ['A3', 'A4'] }), ganz = T.testDauer({ grund: true, karten: ['A3', 'A4'] })
  assert.ok(teil.bis > 0 && teil.bis <= ganz.bis && teil.von <= ganz.von, JSON.stringify([teil, ganz]))
  assert.deepEqual(T.testDauer({ einzeln: 1, karten: ['A3'] }), { von: 11, bis: 13, offen: false })
  assert.deepEqual(T.testDauer({ einzeln: 1 }), { von: 8, bis: 9, offen: false })
})
test('Seitenbefund je Variante', () => {
  const erg = (d, tag, min, variante, seite, wert) => zeile({ durchgang_id: d, test: 'zusatz_A5', seite, wert, einheit: 'wdh', status: 'abgeschlossen', bedingungen: { variante, ausfuehrung: 'wie_vereinbart' }, gemessen_am: tag + 'T10:0' + min + ':00+01:00' })
  const huefte = (d, tag, ab) => [erg(d, tag, ab, 'huefte_einbeinig', 'links', 3), erg(d, tag, ab + 1, 'huefte_einbeinig', 'rechts', 5)]
  const waden = (d, tag, ab) => [erg(d, tag, ab, 'waden_einbeinig', 'links', 5), erg(d, tag, ab + 1, 'waden_einbeinig', 'rechts', 5)]
  const bef = (...teile) => T.seitenBefund(teile.flat().map(r => ({ id: r.id, ...r.daten })), 'zusatz_A5', { zone: ZONE, durchgang_id: 'd2' })
  const nur = bef(huefte('d1', '2026-11-10', 0), huefte('d2', '2026-12-01', 0))
  assert.equal(nur?.seite, 'links', 'ohne Waden schon kein Befund: Testdaten prüfen')
  // Waden im selben Durchgang nach der Hüfte (wie in der App) und davor
  assert.deepEqual(bef(huefte('d1', '2026-11-10', 0), waden('d1', '2026-11-10', 4), huefte('d2', '2026-12-01', 0), waden('d2', '2026-12-01', 4)), nur)
  assert.deepEqual(bef(waden('d1', '2026-11-10', 0), huefte('d1', '2026-11-10', 4), waden('d2', '2026-12-01', 0), huefte('d2', '2026-12-01', 4)), nur)
})
