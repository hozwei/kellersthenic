// Paket E1 (Steuerung Nr. 4b, Coach): „Heute frei“ mit Reihenfolge, Rückfrage zum ungeklärten Bouldertag, Erklärung
// „zwischen zwei Bouldertagen“, andere Aktivität mit Intensität und Bereichen, Wunschtage/Zeitfenster/Häufigkeit, Rückblick
// sieben Tage, persönlicher Abstand, Ablehnung und Neubewertung, Datum nach langer Lücke, Ziel erreicht, „Andere Vorbereitung“,
// heute nicht verfügbare Geräte. Reine Funktionen, ohne Datenbank.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as C from '../gemeinsam/coach/index.js'
import * as A from '../gemeinsam/coach/alltag.js'
import { belegeSeitAblehnung, stand } from '../gemeinsam/coach/entwicklung.js'
import { abstandPruefen } from '../gemeinsam/coach/abstaende.js'
import { aktivitaetsklasse } from '../gemeinsam/coach/belastung.js'
import { geprueft } from './hilfe.js'

const ZONE = 'Europe/Berlin'
const JETZT = '2026-12-16T18:00:00+01:00' // Mittwoch
let nr = 0
function uebung(id, o = {}) {
  const d = {
    id, art: o.art || 'Kraft', belastungsart: 'Dynamisch mit kontrollierter Umkehr', seite: 'Beidseitig gleichzeitig',
    muskeln: { primaer: o.primaer || ['latissimus'], sekundaer: [], stabilisierend: [] },
    umgebung: { geraet: 'none' }, training: {}, verbindungen: [], sicherheit: { pruefung: 'NICHT_BEWERTET' }, bouldern: { nutzen: 'x' }
  }
  return { id, name: o.name || id, grund_id: o.grund_id || 'GRU-' + String(900 + ++nr), grunduebung: o.grunduebung || o.grund_id || null, level: 1,
    muskeln_primaer: d.muskeln.primaer, muskeln_sekundaer: [], animation: { id: 'x', genau: true }, coach: C.coachMerkmale(geprueft(d, o.pr || {})) }
}
const ziel = (art, rang = 1, mehr = {}) => ({ id: 'z' + rang, art, rang, aktiv: true, ...mehr })
function einheit(id, beginn, uebungen, ende) {
  return { id, quelle: 'coach', begonnen_am: beginn, beendet_am: ende === undefined ? new Date(new Date(beginn).getTime() + 30 * 60000).toISOString() : ende,
    uebungen: uebungen.map((u, i) => ({ id: id + '-' + i, uebung_id: u.id, soll: u.soll || { saetze: 2, wiederholungen: 6, pause_s: 120 }, saetze: u.saetze ?? 2, ...(u.eingetragen ? { eingetragen: u.eingetragen } : {}),
      antwort: 'antwort' in u ? u.antwort : 'erledigt', angebot: u.angebot || null, letzter_satz: null })) }
}
const ein = (id, beginn, u, soll, antwort = 'erledigt', mehr = {}) => einheit(id, beginn, [{ ...u, soll, antwort, ...mehr }])
function plan(katalog, mehr = {}) {
  return C.entscheide({
    jetzt: JETZT, zone: ZONE, aktion: 'vorschlag', minuten: 25, profil: { bouldern: true }, ziele: [ziel('kraft')],
    sporttage: [], einheiten: [], tests: [], katalog: { version: '1.30', uebungen: katalog }, verfuegbar: katalog.map(u => u.id), ...mehr
  })
}
const zustand = (zeilen) => C.zustandAusZeilen(zeilen.map(([schluessel, daten]) => ({ daten: { schluessel, daten } })))
const ids = (r) => (r.einheit?.uebungen || []).map(u => u.uebung_id)
const block = (r, id) => r.einheit?.uebungen.find(u => u.uebung_id === id)
const REG = { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 }
const LEICHT = { stufe: 'leicht', saetze: 1, wiederholungen: 5 }

test('E1 Heute frei: Reihenfolge nach 01 (vor Zeit, Profil und Bouldertag), eine Zusatzanfrage hebt es nicht auf', () => {
  const f = (a) => C.tagesentscheidung({ aktion: 'vorschlag', zeit: 25, ...a, heute_frei: true })
  assert.equal(f({}), 'FREI')
  assert.equal(f({ zeit: null }), 'FREI', 'vor der Zeitfrage')
  assert.equal(f({ zeit: 0 }), 'FREI')
  assert.equal(f({ profil: 'ohne_bouldern' }), 'FREI', 'vor dem Profil ohne Bouldern')
  assert.equal(f({ bouldern: 'heute', ausnahme: 'training_heute' }), 'FREI', 'die Ausnahme gilt nur für den Bouldertag')
  assert.equal(f({ bouldern: 'morgen' }), 'FREI')
  assert.equal(f({ akute_beschwerden: true }), 'STOPP', 'Stopp bleibt zuerst')
  assert.equal(f({ aktion: 'verlauf' }), 'NUR_ANSICHT')
  // Ohne „Heute frei“: am Bouldertag keine Frage nach der Zeit (01 Zeile 3 vor Zeile 5, Fall 03)
  const g = (a) => C.tagesentscheidung({ aktion: 'vorschlag', ...a })
  assert.equal(g({ zeit: null, bouldern: 'heute' }), 'BOULDERFREIHALTEN')
  assert.equal(g({ zeit: null, bouldern: 'heute', ausnahme: 'training_heute' }), 'ZEIT_ERFRAGEN')
  assert.equal(g({ zeit: null, bouldern: 'heute', profil: 'ohne_bouldern' }), 'ZEIT_ERFRAGEN')
  assert.equal(g({ zeit: 0, bouldern: 'heute' }), 'KEINE_ZEIT')
})

test('E1 Heute frei: gespeichert für den lokalen Tag, aufhebbar, morgen leer; gleich in der Planung', () => {
  const u = uebung('UEB-000501')
  const h = (ab, frei = true) => zustand([['heute', { ab, frei }]])
  assert.equal(plan([u], { zustand: h('2026-12-16T07:00:00+01:00') }).art, 'FREI')
  assert.equal(plan([u], { zustand: h('2026-12-16T07:00:00+01:00', false) }).art, 'VORSCHLAG', 'aufgehoben')
  assert.equal(plan([u], { zustand: h('2026-12-15T23:30:00+01:00') }).art, 'VORSCHLAG', 'von gestern gilt nicht')
  // heuteSetzen übernimmt den Rest nur von heute (ein „frei“ von gestern lebt nicht wieder auf)
  const alt = { ab: '2026-12-15T09:00:00+01:00', frei: true, geraete: ['a'] }
  assert.deepEqual(A.heuteSetzen(alt, { geraete: ['b'] }, { jetzt: JETZT, zone: ZONE }), { ab: new Date(JETZT).toISOString(), frei: false, geraete: ['b'] })
  const heute = { ab: '2026-12-16T09:00:00+01:00', frei: true, geraete: ['a'] }
  assert.deepEqual(A.heuteSetzen(heute, { geraete: ['a', 'b', 'b'] }, { jetzt: JETZT, zone: ZONE }).geraete, ['a', 'b'])
  assert.equal(A.heuteSetzen(heute, { geraete: [] }, { jetzt: JETZT, zone: ZONE }).frei, true)
})

test('E1 Rückfrage: ungeklärter Bouldertag, der heute etwas sperrt, wird einmal erfragt; Antwort „Unklar“ beendet die Frage', () => {
  const zug = uebung('UEB-000511', { primaer: ['latissimus'] })
  const gestern = [{ id: 'b1', art: 'bouldern', datum: '2026-12-15', status: 'geplant', beginn: null, ende: null, intensitaet: null, gemeldet_am: null }]
  const r = plan([zug], { sporttage: gestern })
  assert.deepEqual(r.rueckfrage, { sporttag_id: 'b1', datum: '2026-12-15', gestern: true })
  assert.equal(r.ausgeschlossen.bereich?.anzahl, 1, 'bis zur Antwort vorsichtig wie stattgefunden')
  assert.equal(plan([zug], { sporttage: gestern, zustand: zustand([['rueckfrage:b1', { antwort: 'unklar' }]]) }).rueckfrage, undefined)
  assert.equal(plan([zug], { sporttage: gestern, zustand: zustand([['rueckfrage:b1', { gezeigt: '2026-12-16T17:00:00+01:00' }]]) }).rueckfrage, undefined, 'einmal gefragt')
  assert.equal(plan([zug], { sporttage: [{ ...gestern[0], status: 'ausgefallen' }] }).rueckfrage, undefined)
  assert.equal(plan([zug], { sporttage: [{ ...gestern[0], status: 'stattgefunden' }] }).rueckfrage, undefined)
  // Sperrt er nichts mehr (vor vier Tagen), fragt der Coach nicht
  assert.equal(plan([zug], { sporttage: [{ ...gestern[0], datum: '2026-12-12' }] }).rueckfrage, undefined)
  // Profil ohne Bouldern: keine Frage
  assert.equal(plan([zug], { sporttage: gestern, profil: { bouldern: false } }).rueckfrage, undefined)
})

test('E1 zwischen zwei Bouldertagen: Erklärung mit Hinweis zum Ergänzen nur bei fehlenden Angaben', () => {
  const zug = uebung('UEB-000521', { primaer: ['latissimus'] })
  // Vertraut in Stufe regulär, damit der Block vor dem Termin regulär rechnet
  const verlauf = [ein('v', '2026-12-08T18:00:00+01:00', zug, REG)]
  const montag = { id: 'b1', art: 'bouldern', datum: '2026-12-14', status: 'stattgefunden', beginn: null, ende: null, intensitaet: null, gemeldet_am: '2026-12-14T20:00:00+01:00' }
  const freitag = { id: 'b2', art: 'bouldern', datum: '2026-12-18', status: 'geplant', beginn: '2026-12-18T20:00:00+01:00', ende: null, intensitaet: null, gemeldet_am: null }
  const r = plan([zug], { sporttage: [montag, freitag], einheiten: verlauf })
  assert.deepEqual(r.zwischen, { tag: '2026-12-14', sporttag_id: 'b1', termin: '2026-12-18', ergaenzbar: true })
  const ergaenzt = plan([zug], { sporttage: [{ ...montag, intensitaet: 'sehr_fordernd', ende: '2026-12-14T19:30:00+01:00' }, freitag], einheiten: verlauf })
  assert.equal(ergaenzt.zwischen?.ergaenzbar, false)
  // Kürzerer Abstand: Termin am Donnerstag 19 Uhr liegt vor dem Ende der Frist (Do 20 Uhr)
  const donnerstag = { ...freitag, id: 'b3', datum: '2026-12-17', beginn: '2026-12-17T19:00:00+01:00' }
  assert.equal(plan([zug], { sporttage: [montag, donnerstag], einheiten: verlauf, jetzt: '2026-12-15T18:00:00+01:00' }).zwischen?.termin, '2026-12-17')
  // Ohne späteren Termin: nur die Frist danach, keine Erklärung „zwischen“
  assert.equal(plan([zug], { sporttage: [montag], einheiten: verlauf }).zwischen, undefined)
})

test('E1 andere Aktivität: Intensität und Bereiche zählen als Belastung, leicht und ohne Bereiche nicht (mit Hinweis)', () => {
  assert.equal(aktivitaetsklasse('leicht'), null); assert.equal(aktivitaetsklasse('regulaer'), 'regulaer')
  assert.equal(aktivitaetsklasse('sehr_fordernd'), 'hoch'); assert.equal(aktivitaetsklasse(null), 'hoch', 'ohne Angabe die höhere Klasse (05 §4)')
  const zug = uebung('UEB-000531', { primaer: ['latissimus'] }), bein = uebung('UEB-000532', { primaer: ['quadrizeps'] })
  const verlauf = [ein('v', '2026-12-08T18:00:00+01:00', zug, REG), ein('w', '2026-12-09T18:00:00+01:00', bein, REG)]
  const lauf = (mehr) => ({ id: 'a1', art: 'andere', name: 'Rudern', datum: '2026-12-16', status: 'stattgefunden', ende: null, gemeldet_am: '2026-12-16T10:00:00+01:00', intensitaet: 'regulaer', bereiche: ['zug'], ...mehr })
  const r = plan([zug, bein], { sporttage: [lauf()], einheiten: verlauf })
  assert.ok(!ids(r).includes('UEB-000531'), 'Zug 48 h nach regulärer Aktivität gesperrt')
  assert.equal(r.ausgeschlossen.bereich.beispiel.art, 'andere')
  assert.ok(ids(plan([zug, bein], { sporttage: [lauf({ intensitaet: 'leicht' })], einheiten: verlauf })).includes('UEB-000531'), 'leicht zählt nicht')
  const ohne = plan([zug, bein], { sporttage: [lauf({ bereiche: [] })], einheiten: verlauf })
  assert.ok(ids(ohne).includes('UEB-000531'))
  assert.ok(ohne.hinweise.some(h => h.schluessel === 'alltag.hinweis.andere_ohne_bereich'))
  // Nur geplant: keine Belastung, keine Tagessperre. Vorbei ist sie nach ihrer Uhrzeit; ohne Uhrzeit kann sie heute noch kommen, dann bleiben nur ihre Bereiche frei.
  const geplant = (beginn) => ids(plan([zug, bein], { sporttage: [lauf({ status: 'geplant', gemeldet_am: null, beginn })], einheiten: verlauf }))
  assert.ok(geplant('2026-12-16T10:00:00+01:00').includes('UEB-000531'))
  assert.deepEqual(geplant(null), ['UEB-000532'])
  // Sehr fordernd: 72 h
  const hoch = C.belastungsereignisse({ einheiten: [], sporttage: [lauf({ intensitaet: 'sehr_fordernd' })], tests: [], katalog: new Map(), jetzt: JETZT, zone: ZONE })
  assert.equal(hoch[0].stunden, 72); assert.deepEqual(hoch[0].bereiche, ['zug'])
})

test('E1 Wunschtage, Zeitfenster, Häufigkeit: freiwillig, Woche Montag bis Sonntag, ein Tag zählt einmal', () => {
  const u = uebung('UEB-000541')
  const e = (id, beginn, antwort = 'erledigt') => einheit(id, beginn, [{ ...u, antwort }])
  const einheiten = [e('a', '2026-12-14T08:00:00+01:00'), e('b', '2026-12-14T19:00:00+01:00'), e('c', '2026-12-15T18:00:00+01:00', 'zu_schwer'),
    e('d', '2026-12-13T18:00:00+01:00'), e('f', '2026-12-16T09:00:00+01:00')]
  const w = { tage: [1, 3], fenster: [{ tag: 3, von: '17:30', bis: '18:40' }, { tag: 3, von: '18:00', bis: '18:20' }, { tag: 3, von: '20:00', bis: '21:00' }], haeufigkeit: 3 }
  const s = A.wunschStand(w, { einheiten, jetzt: '2026-12-16T18:15:00+01:00', zone: ZONE })
  assert.equal(s.woche_tage, 2, 'Montag zweimal = 1, Dienstag nur „Zu schwer“, Sonntag gehört zur Vorwoche, Mittwoch = 1')
  assert.equal(s.erreicht, false); assert.equal(s.wunschtag, true)
  assert.deepEqual(s.fenster, { von: '17:30', bis: '18:40', rest: 25 }, 'überlappende Fenster nicht doppelt, spätestes Ende')
  assert.deepEqual(s.naechstes, { von: '20:00', bis: '21:00' })
  assert.equal(A.wunschStand({ ...w, haeufigkeit: 2 }, { einheiten, jetzt: '2026-12-16T18:15:00+01:00', zone: ZONE }).erreicht, true)
  const leer = A.wunschStand(null, { einheiten, jetzt: JETZT, zone: ZONE })
  assert.equal(leer.haeufigkeit, null); assert.equal(leer.fenster, null); assert.equal(leer.hat_wunschtage, false)
})

test('E1 Rückblick sieben Tage: bestätigte Sätze und Tage je Körperbereich', () => {
  const a = uebung('UEB-000551', { grund_id: 'GRU-551', grunduebung: 'Latzug' }), b = uebung('UEB-000552', { grund_id: 'GRU-551', grunduebung: 'Latzug' })
  const s = (n, seiten = 1) => ({ saetze: n * seiten, eingetragen: Array.from({ length: n * seiten }, (_, i) => ({ nr: Math.floor(i / seiten) + 1, wiederholungen: 6, dauer_s: null })) })
  const einheiten = [
    einheit('x', '2026-12-10T18:00:00+01:00', [{ ...a, ...s(3) }]),
    einheit('y', '2026-12-12T18:00:00+01:00', [{ ...b, ...s(2, 2), soll: { saetze: 2, wiederholungen: 6, seitenweise: true } }]),
    einheit('z', '2026-12-14T18:00:00+01:00', [{ ...a, antwort: 'zu_schwer' }]),
    einheit('alt', '2026-12-09T18:00:00+01:00', [{ ...a, ...s(9) }]),
    einheit('ohne', '2026-12-15T18:00:00+01:00', [{ ...a, saetze: 0, antwort: 'erledigt', soll: { saetze: 2, wiederholungen: 6 } }])
  ]
  // Je Bereich: Hauptarbeit und Mitarbeit getrennt; der Satz links/rechts zählt einmal, „zu schwer“ bleibt offen.
  const mit = (u) => ({ ...u, coach: { ...u.coach, bereiche: ['rumpf', 'zug'], haupt: ['zug'] } })
  const woche = { einheiten, ab: '2026-12-10', bis: '2026-12-16', zone: ZONE }
  const bereiche = A.bereichsSaetze({ ...woche, katalog: new Map([[a.id, mit(a)], [b.id, mit(b)]]) })
  assert.deepEqual(bereiche, [{ bereich: 'zug', haupt: 7, mit: 0, tage: 3 }, { bereich: 'rumpf', haupt: 0, mit: 7, tage: 0 }])
  const dehnen = { ...a, coach: { ...a.coach, art: 'beweglichkeit' } }
  assert.deepEqual(A.bereichsSaetze({ ...woche, katalog: new Map([[a.id, dehnen]]) }), [], 'Dehnen sind keine Kraftsätze')
  const kontrolle = { ...mit(a), coach: { ...mit(a).coach, art: 'kontrolle' } }
  assert.equal(A.bereichsSaetze({ ...woche, katalog: new Map([[a.id, kontrolle]]) }).length, 2, 'langsame, kontrollierte Kraftarbeit zählt mit')
})

test('E1 persönlicher Abstand: prüfen ab derselben Endgrenze, nur gewählte Art der Vorbelastung, keine Addition', () => {
  const zug = uebung('UEB-000561', { primaer: ['latissimus'] })
  const montag = { id: 'b1', art: 'bouldern', datum: '2026-12-14', status: 'stattgefunden', ende: '2026-12-14T12:00:00+01:00', intensitaet: 'regulaer', gemeldet_am: '2026-12-14T13:00:00+01:00' }
  const ev = C.belastungsereignisse({ einheiten: [], sporttage: [montag], tests: [], katalog: new Map(), jetzt: JETZT, zone: ZONE })
  const p = abstandPruefen({ vorbelastung: 'bouldern', grenze_h: 72 }, ['zug'], ev, C.endgrenze)
  assert.equal(new Date(p.ab).toISOString(), '2026-12-17T11:00:00.000Z', 'Mittwoch 12 Uhr + 72 h, nicht 48 + 72')
  assert.equal(abstandPruefen({ vorbelastung: 'training', grenze_h: 72 }, ['zug'], ev, C.endgrenze).ab, null)
  assert.equal(abstandPruefen({ vorbelastung: 'bouldern', grenze_h: 72 }, ['beine'], ev, C.endgrenze).ab, null)
  // In der Planung: 54 h nach dem Bouldern sperrt der Abstand (Grundregel 48 h für regulär wäre erfüllt)
  const verlauf = [ein('v', '2026-12-05T18:00:00+01:00', zug, REG)]
  const ohne = plan([zug], { sporttage: [montag], einheiten: verlauf })
  assert.ok(ids(ohne).includes('UEB-000561'))
  const mit = plan([zug], { sporttage: [montag], einheiten: verlauf, zustand: zustand([['abstand:UEB-000561', { angenommen: true, grenze_h: 72, vorbelastung: 'bouldern' }]]) })
  assert.equal(mit.ausgeschlossen.abstand.anzahl, 1)
  assert.equal(mit.ausgeschlossen.abstand.beispiel.ab, '2026-12-17T11:00:00.000Z')
  // Zurückgenommen: wieder die Grundregel
  assert.ok(ids(plan([zug], { sporttage: [montag], einheiten: verlauf, zustand: zustand([['abstand:UEB-000561', { angenommen: false }]]) })).includes('UEB-000561'))
})

test('E1 „Bei der bisherigen Stufe bleiben“: abgelehntes Stufenangebot erst nach zwei neuen passenden Rückmeldungen wieder', () => {
  const u = uebung('UEB-000571')
  const abgelehnt = { uebung_id: 'UEB-000571', von: [5], zu: [8, 8], art: 'stufe', angenommen: false }
  const basis = [ein('a', '2026-12-08T18:00:00+01:00', u, LEICHT), ein('b', '2026-12-10T18:00:00+01:00', u, LEICHT, 'erledigt', { angebot: abgelehnt })]
  assert.equal(block(plan([u], { einheiten: basis }), 'UEB-000571').angebot, undefined, 'direkt danach nicht')
  const eins = [...basis, ein('c', '2026-12-12T18:00:00+01:00', u, LEICHT)]
  assert.equal(block(plan([u], { einheiten: eins }), 'UEB-000571').angebot, undefined, 'eine neue Rückmeldung reicht nicht')
  const gleicherTag = [...eins, ein('d', '2026-12-12T19:00:00+01:00', u, LEICHT)]
  assert.equal(block(plan([u], { einheiten: gleicherTag }), 'UEB-000571').angebot, undefined, 'zweimal am selben Tag zählt einmal')
  const zwei = [...eins, ein('e', '2026-12-14T18:00:00+01:00', u, LEICHT, 'zu_einfach')]
  assert.equal(block(plan([u], { einheiten: zwei }), 'UEB-000571').angebot_art, 'stufe', 'nach zwei neuen wieder')
  // Ohne Wahl (offen gelassen) ist es keine Ablehnung
  const offen = [ein('a', '2026-12-08T18:00:00+01:00', u, LEICHT), ein('b', '2026-12-10T18:00:00+01:00', u, LEICHT, 'erledigt', { angebot: { ...abgelehnt, angenommen: undefined } })]
  assert.equal(block(plan([u], { einheiten: offen }), 'UEB-000571').angebot_art, 'stufe')
  assert.deepEqual(belegeSeitAblehnung([], [8, 8]), { abgelehnt: false, belege: 0 })
})

test('E1 Neubewertung: Zurückstellen und gesperrter Übergang zählen neu, zwei Belege und die Wahl bleiben nötig', () => {
  const T = (tag, antwort, soll = [6, 6], angebot) => ({ tag, start: tag + 'T18:00:00+01:00', soll: { saetze: 2, wiederholungen: soll[0], wdh_saetze: soll }, antwort, angebot })
  const schwer = [T('2026-12-01', 'erledigt'), T('2026-12-03', 'zu_schwer', [5, 5]), T('2026-12-05', 'zu_schwer', [5, 5])]
  assert.equal(stand(schwer).zurueckgestellt, true)
  assert.equal(stand(schwer, { neubewertung_ab: '2026-12-06T00:00:00+01:00' }).zurueckgestellt, false)
  assert.equal(stand(schwer, { neubewertung_ab: '2026-12-06T00:00:00+01:00' }).offen_schwer, true, 'die Schwierigkeit bleibt offen')
  const auf = { von: [6, 6], zu: [7, 6], angenommen: true }
  const ueb = [T('2026-12-01', 'zu_einfach'), T('2026-12-02', 'zu_einfach'), T('2026-12-03', 'zu_schwer', [7, 6], auf), T('2026-12-04', 'erledigt'),
    T('2026-12-05', 'zu_schwer', [7, 6], auf), T('2026-12-06', 'zu_einfach'), T('2026-12-07', 'zu_einfach')]
  const s = stand(ueb)
  assert.equal(s.gesperrte_uebergaenge.length, 1); assert.equal(s.angebot, null)
  const n = stand(ueb, { neubewertung_ab: '2026-12-05T20:00:00+01:00' })
  assert.equal(n.gesperrte_uebergaenge.length, 0); assert.deepEqual(n.angebot, [7, 6], 'zwei neue „Zu einfach“ nach der Neubewertung')
  assert.equal(stand(ueb, { neubewertung_ab: '2026-12-06T20:00:00+01:00' }).angebot, null, 'nur ein Beleg nach der Neubewertung')
  // Liste der zurückgestellten Ausführungen für die Oberfläche
  const u = uebung('UEB-000581')
  const verlauf = [ein('a', '2026-12-01T18:00:00+01:00', u, REG), ein('b', '2026-12-03T18:00:00+01:00', u, LEICHT, 'zu_schwer'), ein('c', '2026-12-05T18:00:00+01:00', u, LEICHT, 'zu_schwer')]
  assert.deepEqual(A.zurueckgestellte({ einheiten: verlauf, zustand: zustand([]), zone: ZONE }), [{ uebung_id: 'UEB-000581', zurueckgestellt: true, gesperrt: 0, seit: '2026-12-05' }])
  assert.deepEqual(A.zurueckgestellte({ einheiten: verlauf, zustand: zustand([['neubewertung:UEB-000581', { ab: '2026-12-06T08:00:00+01:00' }]]), zone: ZONE }), [])
  assert.equal(plan([u], { einheiten: verlauf }).art, 'KEIN_BAUSTEIN')
  const nb = zustand([['neubewertung:UEB-000581', { ab: '2026-12-06T08:00:00+01:00' }]])
  const neuEin = plan([u], { einheiten: verlauf, zustand: nb })
  assert.equal(neuEin.art, 'VORSCHLAG'); assert.equal(block(neuEin, 'UEB-000581').art, 'kennenlernen', 'neuer Einstieg')
  // Eigene Übungen (UUID) erscheinen nicht in der Liste
  const eigen = { id: '0190a0a0-0000-7000-8000-000000000001' }
  assert.deepEqual(A.zurueckgestellte({ einheiten: [ein('e1', '2026-12-01T18:00:00+01:00', eigen, REG), ein('e2', '2026-12-03T18:00:00+01:00', eigen, LEICHT, 'zu_schwer'), ein('e3', '2026-12-05T18:00:00+01:00', eigen, LEICHT, 'zu_schwer')], zustand: zustand([]), zone: ZONE }), [])
  // Gesperrter Stufenwechsel leicht → regulär: nach der Neubewertung erst mit zwei neuen bestätigten Terminen wieder
  const w = uebung('UEB-000582')
  const aufW = { uebung_id: 'UEB-000582', von: [5], zu: [8, 8], art: 'stufe', angenommen: true }
  const gesperrt = [ein('a', '2026-12-01T18:00:00+01:00', w, LEICHT), ein('b', '2026-12-03T18:00:00+01:00', w, REG, 'zu_schwer', { angebot: aufW }),
    ein('c', '2026-12-05T18:00:00+01:00', w, LEICHT), ein('d', '2026-12-07T18:00:00+01:00', w, REG, 'zu_schwer', { angebot: aufW }), ein('e', '2026-12-09T18:00:00+01:00', w, LEICHT)]
  const nw = (ab) => zustand([['neubewertung:UEB-000582', { ab }]])
  assert.equal(block(plan([w], { einheiten: gesperrt }), 'UEB-000582').angebot, undefined, 'gesperrt')
  assert.equal(block(plan([w], { einheiten: gesperrt, zustand: nw('2026-12-10T08:00:00+01:00') }), 'UEB-000582').angebot, undefined, 'ohne neue Belege')
  const zweiNeu = [...gesperrt, ein('f', '2026-12-11T18:00:00+01:00', w, LEICHT), ein('g', '2026-12-13T18:00:00+01:00', w, LEICHT)]
  assert.equal(block(plan([w], { einheiten: zweiNeu, zustand: nw('2026-12-10T08:00:00+01:00') }), 'UEB-000582').angebot_art, 'stufe')
})

test('E1 nach langer Lücke: Datum der letzten passenden Ausführung, Rückkehr zu leicht bleibt', () => {
  const u = uebung('UEB-000591')
  const b = block(plan([u], { einheiten: [ein('a', '2026-12-01T18:00:00+01:00', u, REG)] }), 'UEB-000591')
  assert.equal(b.art, 'rueckkehr'); assert.equal(b.zuletzt, '2026-12-01'); assert.equal(b.stufe, 'leicht')
  assert.equal(block(plan([u], { einheiten: [ein('a', '2026-12-12T18:00:00+01:00', u, REG, 'zu_schwer')] }), 'UEB-000591').zuletzt, undefined, 'Rückkehr nach „Zu schwer“ ohne Datum')
})

test('E1 Ziel erreicht: Abschließen, Beibehalten, Weiterentwickeln; Erfolge bleiben mit Datum', () => {
  const z = { art: 'eigenes', beobachtung: 'Schuhe im Stehen', ausgangswert: 'links meist festhalten', erfolge: [] }
  const jetzt = '2026-12-16T18:00:00+01:00'
  const ab = A.zielErreicht(z, 'abschliessen', { jetzt })
  assert.equal(ab.aktiv, false); assert.equal(ab.abschluss, '2026-12-16T17:00:00.000Z')
  assert.deepEqual(ab.erfolge, [{ am: '2026-12-16T17:00:00.000Z', kriterium: 'Schuhe im Stehen', ausgangswert: 'links meist festhalten' }])
  assert.deepEqual(Object.keys(A.zielErreicht(z, 'beibehalten', { jetzt })), ['erfolge'])
  const w = A.zielErreicht(z, 'weiterentwickeln', { jetzt, neu: { beobachtung: 'Socken im Stehen', ausgangswert: 'Schuhe gehen' } })
  assert.equal(w.beobachtung, 'Socken im Stehen'); assert.equal(w.ausgangswert, 'Schuhe gehen'); assert.equal(w.abschluss, undefined)
  const voll = { ...z, erfolge: Array.from({ length: 20 }, (_, i) => ({ am: '2026-01-' + String(i + 1).padStart(2, '0') + 'T10:00:00.000Z' })) }
  assert.equal(A.zielErreicht(voll, 'beibehalten', { jetzt }).erfolge.length, 20, 'höchstens 20')
  // Abgeschlossene Ziele zählen nicht mehr für die Planung
  assert.equal(C.zieleNachRang([{ id: 'a', rang: 1, aktiv: false, abschluss: ab.abschluss }]).length, 0)
})

test('E1 Ziel und Übung entwickeln sich verschieden: Trainingserfolge zählen, „Andere Vorbereitung“ lässt bisherige Familien zurücktreten', () => {
  const zug = uebung('UEB-000601', { grund_id: 'GRU-601', primaer: ['latissimus'] }), bein = uebung('UEB-000602', { grund_id: 'GRU-602', primaer: ['quadrizeps'] })
  const katalog = new Map([[zug.id, zug], [bein.id, bein]])
  const verlauf = [ein('a', '2026-12-02T18:00:00+01:00', zug, REG), ein('b', '2026-12-05T18:00:00+01:00', zug, REG, 'zu_einfach'), ein('c', '2026-12-05T19:00:00+01:00', zug, REG),
    ein('d', '2026-11-01T18:00:00+01:00', zug, REG)]
  assert.equal(A.zielErfolge(ziel('bouldern'), { einheiten: verlauf, katalog, jetzt: JETZT, zone: ZONE }), 2, 'verschiedene Tage der letzten 28 Tage')
  assert.equal(A.zielErfolge(ziel('beweglichkeit'), { einheiten: verlauf, katalog, jetzt: JETZT, zone: ZONE }), 0)
  // Ohne Wahl: ein Zugblock ist dabei; mit „Andere Vorbereitung“ seit 10.12. kommt zuerst die andere Familie
  const ohne = plan([zug, bein], { einheiten: verlauf, minuten: 25 })
  const mit = plan([zug, bein], { einheiten: verlauf, minuten: 25, ziele: [ziel('kraft', 1, { vorbereitung_ab: '2026-12-10T12:00:00+01:00' })] })
  assert.ok(ids(ohne).length >= 1)
  assert.equal(mit.einheit.uebungen[0].familie, 'GRU-602')
})

test('E1 heute nicht verfügbare Geräte: eine Alternative mit anderem Gerät bleibt, gleiche Funktion an zwei Geräten zählt', () => {
  const bedarf = { k: { anbieter: { klimmzugstange: ['g1', 'g2'], bank: ['g3'] }, alternativen: [['klimmzugstange'], ['bank'], []],
    uebungen: { 'UEB-1': [0], 'UEB-2': [1], 'UEB-3': [0, 1], 'UEB-4': [2] } } }
  const je = { k: ['UEB-1', 'UEB-2', 'UEB-3', 'UEB-4', 'UEB-5'], g: ['UEB-1'] }
  assert.equal(A.ohneGeraete(je, bedarf, []), je)
  assert.deepEqual(A.ohneGeraete(je, bedarf, ['g1']).k, ['UEB-1', 'UEB-2', 'UEB-3', 'UEB-4', 'UEB-5'], 'g2 hat die Stange auch')
  assert.deepEqual(A.ohneGeraete(je, bedarf, ['g1', 'g2']).k, ['UEB-2', 'UEB-3', 'UEB-4', 'UEB-5'])
  assert.deepEqual(A.ohneGeraete(je, bedarf, ['g1', 'g2', 'g3']).k, ['UEB-4', 'UEB-5'], 'ohne Gerät und ohne Bedarf bleiben')
  assert.deepEqual(A.ohneGeraete(je, bedarf, ['g1', 'g2']).g, ['UEB-1'], 'Ort ohne Bedarf unverändert')
  assert.deepEqual(A.vereinigt({ a: ['x', 'y'], b: ['y', 'z'] }), ['x', 'y', 'z'])
  assert.deepEqual(A.heuteZustand({ ab: '2026-12-16T01:00:00+01:00', geraete: ['g1'] }, { jetzt: JETZT, zone: ZONE }), { frei: false, geraete: ['g1'] })
  assert.deepEqual(A.heuteZustand({ ab: '2026-12-15T23:59:00+01:00', geraete: ['g1'] }, { jetzt: JETZT, zone: ZONE }), { frei: false, geraete: [] })
})
