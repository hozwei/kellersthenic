// Fachkonzept 1.8, Lücken aus der Prüfung vom 22.12.2026: Schritte nach „Zu schwer“, Beschwerden und geschonte Bereiche, Termine,
// „Kenne ich schon“, Weglassen und Tauschen, Testaufgaben, Fingerarbeit (ohne Datenbank).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as C from '../gemeinsam/coach/index.js'
import { zielErfolge } from '../gemeinsam/coach/alltag.js'
import { geprueft } from './hilfe.js'

const ZONE = 'Europe/Berlin', KATALOG_DATEI = new URL('../katalog/Katalog.json', import.meta.url), ohneKatalog = !existsSync(KATALOG_DATEI) && 'katalog/ fehlt'

let nr = 700
function uebung(id, o = {}) {
  const d = { id, art: o.art || 'Kraft', belastungsart: 'Dynamisch mit kontrollierter Umkehr', seite: 'Beidseitig gleichzeitig',
    muskeln: { primaer: o.primaer || ['latissimus'], sekundaer: o.sekundaer || [], stabilisierend: [] }, umgebung: { geraet: o.geraet || 'none', ...(o.station ? { kraftstation: { station: o.station } } : {}) },
    training: {}, verbindungen: o.verbindungen || [], sicherheit: { pruefung: 'NICHT_BEWERTET' }, bouldern: { nutzen: 'x' } }
  return { id, name: o.name || id, grund_id: o.grund_id || 'GRU-' + (++nr), grunduebung: null, level: o.level ?? 2, muskeln_primaer: d.muskeln.primaer, muskeln_sekundaer: d.muskeln.sekundaer,
    animation: null, waehlbar: true, coach: C.coachMerkmale(geprueft(d, o.pr || {})) }
}
const ziel = (art, rang = 1, mehr = {}) => ({ id: 'z' + rang, art, rang, aktiv: true, ...mehr })
const LEICHT = { stufe: 'leicht', saetze: 1, wiederholungen: 5, pause_s: 90 }
const REG = (w = 8, saetze = 2, mehr = {}) => ({ stufe: 'regulaer', saetze, wiederholungen: w, pause_s: 120, ...mehr })
const ein = (id, beginn, u, soll, antwort = 'erledigt', mehr = {}) => ({ id, quelle: 'coach', begonnen_am: beginn, beendet_am: new Date(new Date(beginn).getTime() + 30 * 60000).toISOString(),
  uebungen: [{ id: id + '-0', uebung_id: u.id, soll, saetze: soll.saetze, antwort, angebot: null, letzter_satz: null, ...mehr }] })
const JETZT = '2026-12-16T18:00:00+01:00'
const plan = (katalog, mehr = {}) => C.entscheide({ jetzt: JETZT, zone: ZONE, aktion: 'vorschlag', minuten: 30, profil: { bouldern: false, erfahrung: 'etwas' }, ziele: [ziel('kraft')],
  sporttage: [], einheiten: [], tests: [], katalog: { version: '1.33', uebungen: katalog }, verfuegbar: katalog.map(u => u.id), ...mehr })
const block = (r, id) => r.einheit?.uebungen.find(u => u.uebung_id === id)
const ids = (r) => (r.einheit?.uebungen || []).map(u => u.uebung_id)
const tage = (n, ab = '2026-12-14') => Array.from({ length: n }, (_, i) => C.datumPlus(ab, -2 * (n - 1 - i)) + 'T18:00:00+01:00')
const zustand = (...zeilen) => C.zustandAusZeilen(zeilen.map(([schluessel, daten]) => ({ daten: { schluessel, daten } })))
const AB = '2026-12-01T10:00:00+01:00'

test('Nach „Zu schwer“ kommt der nächste Schritt erst nach zwei neuen bestätigten Tagen', () => {
  const u = uebung('UEB-000701', { primaer: ['quadrizeps'] })
  const [t1, t2, t3, t4, t5] = tage(5)
  const bis = [ein('a', t1, u, LEICHT, 'zu_einfach'), ein('b', t2, u, REG(10)), ein('c', t3, u, REG(11), 'zu_schwer')]
  const eins = block(plan([u], { einheiten: [...bis, ein('d', t4, u, REG(10), 'zu_einfach')] }), u.id)
  assert.equal(eins.angebot, undefined, 'ein bestätigter Tag reicht nicht')
  const zwei = block(plan([u], { einheiten: [...bis, ein('d', t4, u, REG(10), 'zu_einfach'), ein('e', t5, u, REG(10), 'zu_einfach')] }), u.id)
  assert.ok(zwei.angebot, 'nach dem zweiten kommt er wieder')
})

test('„Kenne ich schon“ überspringt den Satz zum Kennenlernen, Aufheben bringt ihn zurück', () => {
  const u = uebung('UEB-000702', { primaer: ['quadrizeps'] })
  const neu = block(plan([u]), u.id)
  assert.equal(neu.art, 'kennenlernen'); assert.equal(neu.kennbar, true); assert.equal(neu.soll.saetze, 1)
  const bekannt = block(plan([u], { zustand: zustand(['bekannt:' + u.id, { ab: AB }]) }), u.id)
  assert.equal(bekannt.art, 'bekannt'); assert.equal(bekannt.soll.stufe, 'regulaer'); assert.ok(bekannt.soll.saetze >= 2)
  assert.equal(block(plan([u], { zustand: zustand(['bekannt:' + u.id, { ab: AB, aus: true }]) }), u.id).art, 'kennenlernen')
  // Fingerarbeit und Übungen mit Vorstufe, Sprung oder Schnellkraft fragen das nicht: Dort bleibt der leichte Einstieg.
  const sprung = uebung('UEB-000703', { primaer: ['quadrizeps'], pr: { auflagen: ['A-SPRUNG'] } })
  assert.equal(block(plan([sprung], { profil: { erfahrung: 'erfahren', auflagen: ['A-SPRUNG'] } }), sprung.id)?.kennbar, undefined)
  // Eine ältere Rückmeldung geht vor: „Zu schwer“ setzt „bekannt“ außer Kraft.
  assert.notEqual(block(plan([u], { zustand: zustand(['bekannt:' + u.id, { ab: AB }]), einheiten: [ein('a', tage(1)[0], u, REG(), 'zu_schwer')] }), u.id).art, 'bekannt')
})

test('Zweimal hintereinander weggelassen oder getauscht: eine andere Übung kommt dran', () => {
  const a = uebung('UEB-000704', { primaer: ['quadrizeps'], grund_id: 'GRU-001' }), b = uebung('UEB-000705', { primaer: ['quadrizeps'], grund_id: 'GRU-002' })
  const [t1, t2, t3] = tage(3)
  const gut = [ein('a', t1, a, LEICHT)], weg = (id, t) => ein(id, t, a, REG(), null, { saetze: 0, ausgelassen: true })
  assert.ok(ids(plan([a, b], { minuten: 12, einheiten: [...gut, weg('b', t2)] })).includes(a.id), 'einmal weggelassen: noch einmal anbieten')
  const zwei = plan([a, b], { minuten: 12, einheiten: [...gut, weg('b', t2), weg('c', t3)] })
  assert.deepEqual(ids(zwei), [b.id])
})

test('Ganzer Körperbereich geschont: nichts, was ihn belastet oder zum Ziel hat', () => {
  const zug = uebung('UEB-000706', { primaer: ['latissimus'], sekundaer: ['bizeps'] }), beine = uebung('UEB-000707', { primaer: ['quadrizeps'] })
  assert.ok(ids(plan([zug, beine])).includes(zug.id))
  const r = plan([zug, beine], { profil: { bouldern: false, erfahrung: 'etwas', einschraenkungen: ['zug'] } })
  assert.deepEqual(ids(r), [beine.id]); assert.equal(r.ausgeschlossen.einschraenkung.anzahl, 1)
})

test('Beschwerden: „vorher klären“ gibt „abgeklärt“ frei, ein Ausschluss bleibt', () => {
  const u = uebung('UEB-000708', { primaer: ['quadrizeps'], pr: { klaeren: ['B-L'], aus: ['B-A'] } })
  const mit = (beschwerden, ...z) => plan([u], { profil: { bouldern: false, erfahrung: 'etwas', beschwerden }, zustand: zustand(...z) })
  assert.equal(mit(['B-L']).art, 'KEIN_BAUSTEIN'); assert.ok(mit(['B-L']).ausgeschlossen.klaeren)
  assert.deepEqual(ids(mit(['B-L'], ['abgeklaert:B-L', { ab: AB }])), [u.id])
  assert.equal(mit(['B-L'], ['abgeklaert:B-L', { ab: AB, aus: true }]).art, 'KEIN_BAUSTEIN')
  assert.ok(mit(['B-A'], ['abgeklaert:B-A', { ab: AB }]).ausgeschlossen.beschwerde)
})

test('Geführte Stange als Fixpunkt: erst nach der Bestätigung, dann ohne Gewichtsangabe', () => {
  const u = uebung('UEB-000709', { primaer: ['brust'], station: 'Geführte Stange als Fixpunkt' })
  assert.ok(u.coach.auflagen.includes('A-FIXPUNKT')); assert.equal(u.coach.lastbar, false)
  const ohne = plan([u]); assert.equal(ohne.art, 'KEIN_BAUSTEIN'); assert.deepEqual(ohne.fehlende_auflagen, { 'A-FIXPUNKT': 1 })
  assert.deepEqual(ids(plan([u], { profil: { bouldern: false, erfahrung: 'etwas', auflagen: ['A-FIXPUNKT'] } })), [u.id])
})

test('Bouldertag und Tag davor: von allein nichts, was Finger, Zug oder Schultern fordert; selbst gewählt geht Leichtes', () => {
  // Leichte Arbeit mit Hauptarbeit an der Schulter (Armrotation) und leichte Hüftarbeit
  const schulter = uebung('UEB-000710', { art: 'Beweglichkeit', primaer: ['rotatoren'], pr: { klasse: 'leicht' } }), huefte = uebung('UEB-000711', { art: 'Beweglichkeit', primaer: ['hueftbeuger'], pr: { klasse: 'leicht' } })
  assert.equal(schulter.coach.klasse, 'leicht')
  const profil = { bouldern: true, erfahrung: 'etwas' }, z = [ziel('beweglichkeit')]
  const davor = [{ id: 's', art: 'bouldern', datum: '2026-12-17', status: 'geplant' }]
  assert.deepEqual(ids(plan([schulter, huefte], { profil, ziele: z, sporttage: davor })), [huefte.id])
  const wahl = plan([schulter, huefte], { profil, ziele: z, sporttage: davor, pruefen: [schulter.id] })
  assert.equal(wahl.eignung[schulter.id].sperrt, false, 'die eigene Wahl von Leichtem bleibt frei')
  // Am Bouldertag selbst nur, was schon bestätigt ist
  const heute = { profil, ziele: z, sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-16', status: 'geplant' }], anfrage: { ausnahme: 'training_heute' } }
  assert.ok(!ids(plan([huefte], heute)).includes(huefte.id))
})

test('Geplante andere Aktivität: ihre Bereiche bleiben davor frei, Leichtes und fremde Bereiche zählen nicht', () => {
  const beine = uebung('UEB-000712', { primaer: ['quadrizeps'] }), brust = uebung('UEB-000713', { primaer: ['brust'] })
  const tour = (intensitaet, bereiche = ['beine']) => [{ id: 's', art: 'andere', name: 'Skitour', datum: '2026-12-17', beginn: '2026-12-17T09:00:00+01:00', status: 'geplant', intensitaet, bereiche }]
  const einheiten = [ein('a', tage(2)[0], beine, LEICHT), ein('b', tage(2)[0], brust, LEICHT), ein('c', '2026-12-13T18:00:00+01:00', beine, REG()), ein('d', '2026-12-13T19:00:00+01:00', brust, REG())]
  assert.deepEqual(ids(plan([beine, brust], { einheiten, sporttage: tour('sehr_fordernd') })), [brust.id])
  assert.equal(plan([beine, brust], { einheiten, sporttage: tour('leicht') }).einheit.uebungen.length, 2)
  assert.equal(plan([beine, brust], { einheiten, sporttage: tour('sehr_fordernd', []) }).einheit.uebungen.length, 2, 'ohne Bereiche zählt sie nicht')
  const e = plan([beine], { einheiten, sporttage: tour('sehr_fordernd'), pruefen: [beine.id] }).eignung[beine.id]
  assert.equal(JSON.stringify(e).includes('termin_andere'), true); assert.equal(JSON.stringify(e).includes('Skitour'), true)
})

test('Vor einem Bouldertermin passt nur eine kürzere Einheit: Der Coach schlägt sie vor und sagt es', () => {
  const zug = uebung('UEB-000714', { primaer: ['latissimus'] })
  // Termin in 48 Stunden und 10 Minuten nach dem Ende einer 30-Minuten-Einheit, für 60 Minuten reicht es (mit 4 h Spielraum) nicht mehr
  const termin = [{ id: 's', art: 'bouldern', datum: '2026-12-18', beginn: '2026-12-18T14:40:00+01:00', status: 'geplant' }]
  const mit = (minuten) => plan([zug], { minuten, profil: { bouldern: true, erfahrung: 'etwas' }, sporttage: termin, einheiten: [ein('a', '2026-12-10T18:00:00+01:00', zug, REG())], jetzt: '2026-12-16T18:00:00+01:00' })
  const lang = mit(60)
  assert.equal(lang.art, 'VORSCHLAG'); assert.ok(lang.minuten < 60, `${lang.minuten}`)
  assert.deepEqual(lang.hinweise.find(h => h.schluessel === 'coach.hinweis.kuerzer')?.werte, { minuten: lang.einheit.minuten })
})

test('„Heute gebouldert“ nach Mitternacht gilt für den Abend davor und bestätigt den offenen Termin', () => {
  const nachts = { jetzt: '2026-12-17T01:30:00+01:00', zone: ZONE }
  const neu = C.heuteGebouldert([], nachts)
  assert.equal(neu.gestern, true); assert.equal(neu.daten.datum, '2026-12-16')
  const offen = C.heuteGebouldert([{ id: 's', art: 'bouldern', datum: '2026-12-16', beginn: '2026-12-16T18:00:00+01:00', status: 'geplant' }], nachts)
  assert.equal(offen.id, 's'); assert.equal(offen.daten.status, 'stattgefunden')
  assert.equal(C.heuteGebouldert([{ id: 's', ...offen.daten }], nachts).aktion, 'unveraendert', 'zweimal getippt ändert nichts')
  assert.equal(C.heuteGebouldert([], { jetzt: '2026-12-17T06:00:00+01:00', zone: ZONE }).daten.datum, '2026-12-17')
  // Der Knopf auf „Heute“ zeigt denselben Tag, den die Meldung einträgt
  for (const uhr of ['00:30', '03:59', '04:00', '19:00']) { const o = { jetzt: `2026-12-17T${uhr}:00+01:00`, zone: ZONE }; assert.equal(C.boulderTag(o), C.heuteGebouldert([], o).daten.datum, uhr) }
  assert.equal(C.boulderTag(nachts), neu.daten.datum)
})

test('Testaufgaben: je Beschwerde und geschontem Muskel gesperrt, der Rest bleibt möglich', () => {
  const mit = (profil, ...z) => Object.fromEntries(C.entscheide({ jetzt: JETZT, zone: ZONE, aktion: 'test', minuten: 30, profil: { bouldern: false, ...profil }, ziele: [ziel('kraft')], sporttage: [], einheiten: [], tests: [], zustand: zustand(...z), katalog: { version: '1.33', uebungen: [] }, verfuegbar: [] }).aufgaben.map(a => [a.test, a.moeglich === false ? a.grund : true]))
  const knie = mit({ beschwerden: ['B-K'] })
  assert.equal(knie.knie_wand, 'beschwerde'); assert.equal(knie.aufstehen_30s, 'beschwerde'); assert.equal(knie.wandliegestuetz, true)
  assert.equal(mit({ beschwerden: ['B-K'] }, ['abgeklaert:B-K', { ab: AB }]).knie_wand, true)
  assert.equal(mit({ beschwerden: ['B-A'] }, ['abgeklaert:B-A', { ab: AB }]).knie_wand, 'beschwerde', 'Akutes bleibt gesperrt')
  assert.equal(mit({ einschraenkungen: ['waden'] }).knie_wand, 'schonen')
  assert.ok(Object.values(mit({ beschwerden: ['B-C'] })).every(x => x === 'beschwerde'))
})

test('Fingerarbeit am Griffbrett: fünf Minuten mehr Aufwärmen', () => {
  const finger = uebung('UEB-000715', { primaer: ['fingerbeuger_tief'], pr: { klasse: 'halten', auflagen: ['A-FINGER'] } }), beine = uebung('UEB-000716', { primaer: ['quadrizeps'] })
  const profil = { bouldern: true, erfahrung: 'erfahren', geburtsjahr: 1990, auflagen: ['A-FINGER'] }
  const mit = plan([finger, beine], { profil }), ohne = plan([beine], { profil })
  assert.ok(ids(mit).includes(finger.id)); assert.equal(mit.einheit.fix - ohne.einheit.fix, 5)
  assert.equal(mit.einheit.aufwaermen.minuten - ohne.einheit.aufwaermen.minuten, 5)
  assert.ok(mit.einheit.minuten <= 30)
})

test('Zielnutzen nach der geprüften Klasse: Aufsteigen mit Hanteln ist Kraft, Gleichgewicht und Dehnen sind es nicht', { skip: ohneKatalog }, () => {
  const k = new Map(JSON.parse(readFileSync(KATALOG_DATEI, 'utf8')).map(d => [d.id, d]))
  const art = (id) => C.coachMerkmale(k.get(id)).art
  assert.equal(art('UEB-000524'), 'kraft')
  for (const id of ['UEB-000030', 'UEB-000232', 'UEB-000234', 'UEB-000237', 'UEB-000241', 'UEB-001213', 'UEB-001219']) assert.notEqual(art(id), 'kraft', id)
})

// ---- Zielübung ----
const zugkette = () => {
  const mit = (id, level, mehr = {}) => uebung(id, { primaer: ['latissimus'], grund_id: 'GRU-010', level, ...mehr })
  const klimm = mit('UEB-000724', 4), negativ = mit('UEB-000723', 3), band = mit('UEB-000722', 2, { verbindungen: [{ lernschritt: { ausgang: 'UEB-000722', ziel: 'UEB-000724' } }] }), latzug = mit('UEB-000721', 2), hang = mit('UEB-000720', 1)
  return { klimm, negativ, band, latzug, hang, alle: [latzug, hang, negativ, klimm, band, uebung('UEB-000725', { primaer: ['quadrizeps'] }), uebung('UEB-000726', { primaer: ['brust'] })] }
}
const zumKlimmzug = [ziel('kraft', 1, { uebung_id: 'UEB-000724' })]

test('Zielübung: der Schritt nach dem eigenen Niveau zuerst, nach zwei bestätigten Tagen mit „Zu einfach“ der nächste, zuletzt sie selbst', () => {
  const k = zugkette(), mit = (einheiten, mehr = {}) => plan(k.alle, { ziele: zumKlimmzug, einheiten, ...mehr }), weg = (r) => r.einheit.uebungen.find(b => b.zielweg)
  const start = weg(mit([]))
  assert.equal(start.uebung_id, 'UEB-000722', 'der Lernschritt geht dem Latzug auf demselben Niveau vor')
  assert.deepEqual(start.zielweg, { ziel: 'z1', uebung_id: 'UEB-000724', name: 'UEB-000724' })
  const [t1, t2, t3, t4, t5] = tage(5)
  const band = [ein('a', t1, k.band, LEICHT), ein('b', t2, k.band, REG(8)), ein('c', t3, k.band, REG(9))]
  assert.equal(weg(mit(band)).uebung_id, 'UEB-000722', 'zweimal „Passt“ reicht noch nicht')
  const eins = [...band.slice(0, 2), ein('c', t3, k.band, REG(9), 'zu_einfach')]
  assert.equal(weg(mit(eins)).uebung_id, 'UEB-000723')
  const zwei = [...eins, ein('d', t4, k.negativ, REG(8), 'zu_einfach'), ein('e', t5, k.negativ, REG(9), 'zu_einfach')]
  assert.equal(weg(mit(zwei)).uebung_id, 'UEB-000724')
  // Ohne Zielübung bleibt die Auswahl, wie sie war
  assert.equal(plan(k.alle, {}).einheit.uebungen.some(b => b.zielweg), false)
})

test('Zielübung: auch leicht zu schwer, dann zurück zum Schritt davor, bis er neu bestätigt ist; die Fristen gelten weiter', () => {
  const k = zugkette(), [t1, t2, t3, t4, t5] = tage(5), mit = (einheiten, mehr = {}) => plan(k.alle, { ziele: zumKlimmzug, einheiten, ...mehr }), weg = (r) => r.einheit?.uebungen.find(b => b.zielweg)
  const bis = [ein('a', t1, k.negativ, REG(8), 'zu_einfach'), ein('b', t2, k.negativ, REG(9), 'zu_einfach'), ein('c', t3, k.klimm, LEICHT, 'zu_schwer')]
  assert.equal(weg(mit(bis)).uebung_id, 'UEB-000723')
  assert.equal(weg(mit([...bis, ein('d', t4, k.negativ, REG(9)), ein('e', t5, k.negativ, REG(9))])).uebung_id, 'UEB-000724', 'nach zwei neuen bestätigten Tagen ein neuer Versuch')
  // Gestern fordernd gezogen: heute kein Schritt, aber eine Einheit
  const gestern = mit([ein('a', '2026-12-15T20:00:00+01:00', k.band, REG(8))])
  assert.equal(gestern.art, 'VORSCHLAG'); assert.equal(weg(gestern), undefined)
  // „Andere Einheit“ lässt auch den Schritt weg
  assert.equal(weg(plan(k.alle, { ziele: zumKlimmzug, andere: ['UEB-000722'] })), undefined)
})

test('Zielübung mit Auflage: Bis zur Bestätigung geht es mit dem Schritt davor weiter, und der Block nennt, was fehlt', () => {
  const k = zugkette(), [t1, t2] = tage(2), mitAuflage = uebung('UEB-000724', { primaer: ['latissimus'], grund_id: 'GRU-010', level: 4, pr: { auflagen: ['A-VORSTUFE'] } })
  const alle = [k.negativ, mitAuflage], einheiten = [ein('a', t1, k.negativ, REG(8), 'zu_einfach'), ein('b', t2, k.negativ, REG(9), 'zu_einfach')]
  const mit = (auflagen) => plan(alle, { ziele: zumKlimmzug, einheiten, profil: { bouldern: false, erfahrung: 'etwas', auflagen } }).einheit.uebungen.find(b => b.zielweg)
  assert.equal(mit([]).uebung_id, 'UEB-000723'); assert.deepEqual(mit([]).zielweg.fehlt, ['A-VORSTUFE'])
  assert.equal(mit(['A-VORSTUFE']).uebung_id, 'UEB-000724'); assert.equal(mit(['A-VORSTUFE']).zielweg.fehlt, undefined)
})

test('Zielübung, die der Coach nicht selbst vorschlägt: Der Weg endet beim Schritt davor; Anzeige und Planung rechnen gleich', () => {
  const k = zugkette(), schwer = uebung('UEB-000729', { primaer: ['latissimus'], grund_id: 'GRU-010', level: 5, pr: { pruefung: 'NICHT_FREIGEGEBEN' } })
  const alle = [...k.alle, schwer]
  const w = C.zielweg('UEB-000729', { uebungen: alle, erfahrung: 'etwas', zone: ZONE })
  assert.equal(w.moeglich, false); assert.deepEqual(w.schritte.map(s => s.u.level), [2, 3, 4]); assert.equal(w.schritte[w.jetzt].stand, 'jetzt')
  const r = plan(alle, { ziele: [ziel('kraft', 1, { uebung_id: 'UEB-000729' })] }).einheit.uebungen.find(b => b.zielweg)
  assert.equal(r.uebung_id, w.schritte[w.jetzt].u.id)
  assert.equal(C.zielweg('UEB-999999', { uebungen: alle, zone: ZONE }), null)
  // Erreicht zählt nur die Zielübung selbst in der normalen Stufe
  const einheiten = [ein('a', '2026-12-10T18:00:00+01:00', k.band, REG()), ein('b', '2026-12-12T18:00:00+01:00', k.klimm, LEICHT), ein('c', '2026-12-14T18:00:00+01:00', k.klimm, REG())]
  assert.equal(zielErfolge(zumKlimmzug[0], { einheiten, katalog: new Map(alle.map(u => [u.id, u])), jetzt: JETZT, zone: ZONE }), 1)
})

test('Weg zur Zielübung abfragen: unabhängig von Tag, Erholung und Ziel; nennt, was die Übung sperrt', () => {
  const k = zugkette(), auflage = uebung('UEB-000724', { primaer: ['latissimus'], grund_id: 'GRU-010', level: 4, pr: { auflagen: ['A-VORSTUFE'] } }), [t1, t2] = tage(2)
  const finger = uebung('UEB-000719', { primaer: ['latissimus'], grund_id: 'GRU-011', level: 3, pr: { auflagen: ['A-FINGER'] } })
  const alle = [k.latzug, k.negativ, auflage, finger], frage = (id, mehr = {}) => plan(alle, { aktion: 'verlauf', minuten: null, ziele: [], zielweg: id, ...mehr })
  const start = frage('UEB-000724')
  assert.equal(start.art, 'ZIELWEG')
  assert.deepEqual(start.zielweg.schritte.map(x => [x.id, x.stand]), [['UEB-000721', 'jetzt'], ['UEB-000723', 'offen'], ['UEB-000724', 'offen']])
  assert.equal(start.zielweg.bereit, false); assert.deepEqual(start.zielweg.grund, { schluessel: 'einheiten.eignung.auflage', werte: { fehlt: ['A-VORSTUFE'] } })
  // Gerade trainiert (Erholung läuft) und offene Beschwerden ändern den Weg nicht.
  const einheiten = [ein('a', t1, k.negativ, REG(8), 'zu_einfach'), ein('b', t2, k.negativ, REG(9), 'zu_einfach')]
  const davor = frage('UEB-000724', { einheiten, zustand: zustand(['beschwerden', { ab: JETZT }]) }).zielweg
  assert.equal(davor.bereit, true); assert.deepEqual([davor.schritte[davor.jetzt].id, davor.schritte[davor.jetzt].tage], ['UEB-000723', 2])
  // Bestätigt: Der Schritt davor gilt als leichtere Ausführung, auch ohne gemeinsame Grundübung.
  const danach = frage('UEB-000724', { einheiten, profil: { bouldern: false, erfahrung: 'etwas', auflagen: ['A-VORSTUFE'] } }).zielweg
  assert.equal(danach.schritte[danach.jetzt].id, 'UEB-000724'); assert.equal(danach.grund, null)
  // Fingerarbeit ohne Bouldern im Profil: keine Frage der Bestätigung, der Weg endet davor.
  const f = frage('UEB-000719', { profil: { bouldern: false, erfahrung: 'etwas', auflagen: ['A-FINGER'] } }).zielweg
  assert.equal(f.moeglich, false); assert.equal(f.bereit, false); assert.equal(f.grund.schluessel, 'einheiten.eignung.vorstufe')
  assert.equal(frage('UEB-999999').zielweg, null)
})

test('Texte des Coachs mit echten Werten: ganze Sätze, keine offenen Platzhalter, Ein- und Mehrzahl', () => {
  const d = JSON.parse(readFileSync(new URL('../web/sprachen/de.json', import.meta.url), 'utf8'))
  const werte = { n: '3', name: 'Latzug', ziel: 'Kraft', neben: 'Beweglichkeit', bereich: 'Beine', bereiche: 'Beine, Rumpf', tag: 'Do., 17.12.', ab: 'Fr., 18.12., 18:00', art: 'Training', seit: 'Mo., 14.12.', minuten: '30',
    haeufigster: 'Bouldertag', grenze_h: '72', fehlt: 'Auflage', fortsetzung: '', datum: 'Do., 17.12.', termin: 'Sa., 19.12.' }
  const satz = (k) => d[k].replace(/\{([a-z_]+)\}/g, (x, w) => (w in werte ? werte[w] : x))
  const saetze = Object.keys(d).filter(k => /^(coach\.(grund|hinweis|blockgrund|ausgeschlossen)|einheiten\.eignung|tests\.gesperrt)\./.test(k))
  assert.ok(saetze.length > 90)
  assert.deepEqual(saetze.filter(k => satz(k).includes('{')), [], 'offene Platzhalter')
  // „… warten auf die Erholung desselben Bereichs, frühestens …“: Der Satz geht weiter, den Punkt setzt die App.
  assert.deepEqual(saetze.filter(k => !/[.!?]$/.test(satz(k)) && !/^coach\.ausgeschlossen\.bereich(_1)?$/.test(k)), [], 'ohne Satzzeichen')
  assert.deepEqual(saetze.filter(k => /\.\.|\s[.,;]|\s{2}/.test(d[k])), [], 'doppelte Zeichen')
  for (const k of saetze.filter(k => k.startsWith('coach.ausgeschlossen.') && !k.endsWith('_1'))) assert.ok(d[k + '_1'], k + '_1')
})

test('Verlauf bei ähnlichem Abstand: Montag und Mittwoch zur gleichen Uhrzeit liegen im ersten Zeitfenster', () => {
  const vor = (seit_h) => ({ schluessel: 'training:regulaer:ende', klasse: 'regulaer', seit_h })
  const frueher = [2, 4, 6].map(w => ({ uebung_id: 'UEB-000001', familie: 'a', vorgabe: [8, 8], antwort: 'erledigt', routine: w !== 6, start: `2026-11-${String(w).padStart(2, '0')}T17:00:00Z`, vorbelastung: vor(47.5) }))
  const v = C.verlaufAehnlich({ uebung_id: 'UEB-000001', familie: 'a', vorgabe: [8, 8], vorbelastung: vor(47.4) }, frueher, { jetzt: '2026-12-02T17:00:00Z' })
  assert.equal(v?.fenster, 0)
  assert.equal(C.verlaufAehnlich({ uebung_id: 'UEB-000001', familie: 'a', vorgabe: [8, 8], vorbelastung: vor(43) }, frueher, { jetzt: '2026-12-02T17:00:00Z' }), null, 'unter 44 Stunden plant der Coach nicht')
  if (v.gruppe) assert.ok(v.gruppe.davon_exakt <= v.gruppe.anzahl)
})
