// Alle Prüffälle des Fachkonzepts gegen gemeinsam/coach/ (ohne Datenbank). Die JSON-Dateien legt
// werkzeuge/arbeitskopie.sh nach fachkonzept/ (aus Trainingsalgorithmus/); ohne sie werden die Fälle übersprungen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as C from '../gemeinsam/coach/index.js'
import { anforderungen, bewerten } from '../gemeinsam/coach/geraete.js'
import { geprueft } from './hilfe.js'

const ORDNER = new URL('../fachkonzept/', import.meta.url)
const da = existsSync(new URL('08_Prueffaelle.json', ORDNER))
const lesen = (n) => JSON.parse(readFileSync(new URL(n, ORDNER), 'utf8'))
const ohne = !da && 'fachkonzept/ fehlt (arbeitskopie.sh legt es an)'
const P = da ? lesen('08_Prueffaelle.json') : null
const EF = da ? lesen('08_Erholungsfaelle.json') : null
const UW = da ? lesen('08_Uebungswechsel.json') : null

test('Regeln: die Kopie im Code entspricht 05_Belastungsregeln.json des Fachkonzepts', { skip: ohne }, () => {
  assert.deepEqual(C.REGELN, lesen('05_Belastungsregeln.json'))
  assert.equal(P.regelversion, C.REGELVERSION)
})

test('Prüffälle T: Tagesentscheidung (14)', { skip: ohne }, () => {
  for (const f of P.tag) assert.equal(C.tagesentscheidung(f.angaben), f.soll, f.id)
  assert.equal(P.tag.length, 14)
})

test('Prüffälle M: Zeitbedarf der Einheit (10)', { skip: ohne }, () => {
  for (const f of P.zeit) assert.deepEqual(C.zeitbedarf(f), [f.soll_minuten, f.passt], f.id)
  assert.equal(P.zeit.length, 10)
})

test('Prüffälle R: bestätigte Menge einer Rückmeldung (6)', { skip: ohne }, () => {
  for (const f of P.rueckmeldung) assert.deepEqual(C.bestaetigteMenge(f.antwort, f.anzeige), [f.bestaetigte_summe, f.neue_last], f.id)
})

test('Prüffälle E: zeitliche Prüfbarkeit nach Erholung (14)', { skip: ohne }, () => {
  for (const f of P.erholung) {
    const ereignis = { ende: f.letztes_ende, abschlusstipp: f.erster_abschlusstipp, tag: f.tag, zone: f.zone }
    assert.equal(C.erholungPruefbar(ereignis, f.wiederholen, f.regel), f.zeitlich_pruefbar, f.id)
  }
})

test('Prüffälle B: Zeitansatz früherer Ereignisse (10)', { skip: ohne }, () => {
  for (const f of P.ereignis) assert.equal(C.ereignisStunden(f), f.stunden, f.id)
})

test('Prüffälle F: Abstand zu einem späteren Termin (6)', { skip: ohne }, () => {
  for (const f of P.termine) assert.equal(C.terminPasst(f), f.passt, f.id)
})

test('Prüffälle W: Anfrage zwischen zwei Bouldertagen (8)', { skip: ohne }, () => {
  for (const f of P.zwischen_terminen) assert.deepEqual(C.zwischenTerminen(f), [f.abstand_vorher_ok, f.abstand_nachher_ok, f.passt], f.id)
})

test('Prüffälle S: freiwilliger nächster Schritt (18)', { skip: ohne }, () => {
  for (const f of P.steigerung) assert.deepEqual(C.steigerung(f), f.soll, f.id)
})

// Gerätefälle an festen Merkmalen. Die Plattform verallgemeinert die Schalter aus dem Keller des Betreibers zu Funktionen je Ort
// (Konzept 7a); Bestand und Zuordnung der Schalter entsprechen dem Gerätebestand (Geraete.md). Eine Bauteilsperre ist
// in der Plattform eine gemeinsame Sperre am Gerät und ergibt „nicht verfügbar“ (P06; im Konzept „gesperrt am Ort“).
const SCHALTER = {
  bank: 'keller:bank', kabel_oben: 'keller:kabel_oben', fussgewichte: 'keller:bank_beinmodul', klimmzug_maxxus: 'keller:klimmzugstange',
  dips_gornation: 'keller:dipbarren', gefuehrt: 'keller:gefuehrte_stange', sz_keller: 'keller:sz_hantel', kurzhanteln_keller: 'keller:kurzhanteln',
  butterfly: 'keller:butterfly', sprossenwand_artimex: 'keller:sprossenwand', holzgriffe_artimex: 'keller:holzgriffe', turnringe: 'keller:ringe',
  baender: 'keller:baender', klimmzug_artimex: 'keller:klimmzugstange', giboard: 'keller:giboard', kettlebell_keller: 'keller:kettlebell',
  tolymp_cross: 'garten:reck', drehboard: 'keller:drehboard'
}
const BESTAND = {
  // Kraftstation samt langer Zugstange (Merkmale wie Katalog 1.6, P08); Stationshalter 45/46 gemeinsam gesperrt.
  keller: ['gefuehrte_stange', 'butterfly', 'kabel_oben', 'kabel_unten', 'klimmzugstange', 'bank', 'bank_curlpult', 'bank_beinmodul', 'zugstange_kabel',
    'sprossenwand', 'holzgriffe', 'ringe', 'kurzhanteln', 'sz_hantel', 'baender', 'giboard', 'dipbarren', 'drehboard', 'kettlebell'],
  garten: ['reck', 'klimmzugstange', 'niedrige_stange', 'dipbarren', 'sprossenwand', 'kurzhanteln']
}
const GESPERRT = { keller: ['station_dipgriffe'] }
const SOLL = { WEITER_PRUEFEN: 'verfuegbar', NICHT_GEWAEHLT: 'nicht_gewaehlt', NICHT_VERFUEGBAR: 'nicht_verfuegbar', GESPERRT_AM_ORT: 'gesperrt_am_ort', ZUORDNUNG_OFFEN: 'zuordnung_offen', NICHT_IN_AUSWAHL: 'nicht_in_auswahl' }

function geraetefall(f) {
  const m = { liste: 'Auswahl', keller: 'Aufbau prüfen', garten: 'Nicht vorgesehen', ...f.merkmale }
  const ort = f.ort || 'keller'
  const umgebung = { geraet: m.geraet, kraftstation: { station: m.station, griff: m.griff }, sprossenwand: { station: m.sprossen_station }, band: { anker: m.band_anker },
    ...(m.bank_stufe !== undefined ? { bank: { stufe: m.bank_stufe, curlpult: !!m.curlpult } } : {}) }
  const { alternativen, bankZusatz } = anforderungen({ umgebung })
  const gewaehlt = new Set(f.gewaehlt.map(s => SCHALTER[s]))
  const funktionen = new Map()
  for (const fn of BESTAND[ort]) funktionen.set(fn, { bestand: true, gesperrt: false, gewaehlt: gewaehlt.has(ort + ':' + fn) })
  for (const fn of GESPERRT[ort] || []) funktionen.set(fn, { bestand: true, gesperrt: true, gewaehlt: true })
  return bewerten({ liste: m.liste, keller: m.keller, garten: m.garten, ort_moeglich: null, alternativen, bank_zusatz: bankZusatz }, { katalog_ort: ort, art: ort === 'keller' ? 'drinnen' : 'draußen' }, funktionen).status
}

test('Prüffälle P: Gerätewahl an Merkmalen (28)', { skip: ohne }, () => {
  for (const f of P.geraete) {
    const soll = f.id === 'P06' ? 'nicht_verfuegbar' : SOLL[f.soll]
    assert.equal(geraetefall(f), soll, f.id)
  }
  assert.equal(P.geraete.length, 28)
})

// Persönliche Abstände: Beispielreihe A/L (08_Erholungsfaelle.json).
test('Prüffälle ZB: zeitliche Zuordnung (28)', { skip: ohne }, () => {
  for (const f of EF.zeitzuordnung) assert.equal(C.zeitzuordnung(f), f.soll, f.id)
})

function erholungsreihe(f) {
  const basis = new Map(EF.beobachtungen.map(b => [b.id, b]))
  if (f.zusatz) basis.set(f.zusatz.id, f.zusatz)
  const stufe = f.stufe || EF.vorlage.stufe
  return f.folge.map((id, rang) => {
    const b = basis.get(id)
    const folgestart = new Date(new Date(b.folgestart).getTime() + (f.verschiebung_min?.[id] || 0) * 60000)
    const h = f.stunden?.[id] ?? b.stunden
    return { id, kombination: 'latzug', rang, folgestart: folgestart.toISOString(), lokal: C.lokal(folgestart, 'Europe/Berlin'), min_h: h, max_h: h, stufe, antwort: f.antworten?.[id] ?? b.antwort }
  })
}

test('Prüffälle MA: Muster einer Kombination (24)', { skip: ohne }, () => {
  for (const f of EF.muster) {
    const r = C.muster(erholungsreihe(f), { auswertung: f.auswertung || EF.vorlage.auswertung })
    assert.equal(r ? r.angebot_h : null, f.angebot_h, f.id)
  }
})

test('Prüffälle WA: einmalige Wahl und wirksame Grenze (20)', { skip: ohne }, () => {
  for (const f of EF.entscheidung) {
    const angenommen = f.zustand === 'angenommen' && f.gleiche_kombination !== false
    const r = C.wahl({
      erprobung: true, basis_h: 48, angebot_h: 72, heute_h: f.abstand_h, angenommen, andere_grenze_h: f.andere_frist_h, neu: f.zustand === 'neu',
      normal: f.normal, muster_gueltig: f.muster_aktuell !== false && !f.dosis_angepasst, heute_im_muster: f.gleiche_kombination !== false,
      zeit_und_art_klar: f.zeit_eindeutig, erleichterung_offen: f.erleichterung_offen, bouldertag: f.bouldertag
    })
    assert.deepEqual([r.anzeige, r.grenze_h, r.zeit_ok], [f.anzeige, f.wirksam_h, f.zeit_ok], f.id)
  }
})

test('Abstände: ohne aktivierte Erprobung erscheint nie eine Pausenfrage, eine angenommene Grenze gilt trotzdem', () => {
  assert.equal(C.wahl({ heute_h: 54, neu: true }).anzeige, false)
  assert.equal(C.wahl({ heute_h: 54, angenommen: true }).grenze_h, 72)
})

// Wechselnde Übungen (08_Uebungswechsel.json).
function wechselreihe(f) {
  const basisH = f.basis_h ?? 48
  const ANTWORT = { S: 'zu_schwer', E: 'erledigt', Z: 'zu_einfach' }
  const raus = new Set([...(f.ausschluss || []), ...(f.andere_vorgabe || []), ...(f.andere_quelle || []),
    ...Object.keys(f.gleiche_folge_wie || {}).map(Number), ...Object.keys(f.gleiche_quelle_wie || {}).map(Number)])
  const start0 = new Date('2026-06-06T16:00:00Z').getTime() // Samstag 18 Uhr in Berlin, alle zwei Wochen
  const liste = []
  for (let i = 0; i < f.varianten.length; i++) {
    const pos = i + 1
    if (raus.has(pos)) continue
    const spanne = f.spanne_h?.[pos]
    const h = f.fenster[i] === 'K' ? basisH + 6 : basisH + 30
    const zeit = new Date(start0 + i * 14 * 86400000 + (f.tag_plus?.[pos] || 0) * 86400000 + (f.minute_plus?.[pos] || 0) * 60000)
    liste.push({ id: 'U' + pos, kombination: f.varianten[i], rang: pos, folgestart: zeit.toISOString(), lokal: C.lokal(zeit, 'Europe/Berlin'),
      min_h: spanne ? spanne[0] + (basisH - 48) : h, max_h: spanne ? spanne[1] + (basisH - 48) : h, stufe: basisH === 72 ? 'hoch' : 'regulaer', antwort: ANTWORT[f.antworten[i]] })
  }
  return { liste, auswertung: new Date(start0 + f.varianten.length * 14 * 86400000).toISOString() }
}

test('Prüffälle UV: Muster bei wechselnden Übungen (40)', { skip: ohne }, () => {
  for (const f of UW.musterfaelle) {
    const { liste, auswertung } = wechselreihe(f)
    const r = C.muster(liste, { auswertung })
    assert.equal(r ? r.kombinationen.join('') : null, f.soll, f.id)
    if (r && f.basis_h === 72) assert.equal(r.angebot_h, 96, f.id + ' Angebot')
  }
  assert.equal(UW.musterfaelle.length, 40)
})

test('Prüffälle UV: die echten Beispiele UR01–UR08 ergeben ABC', { skip: ohne }, () => {
  const liste = UW.beobachtungen.map((b, i) => ({ id: b.id, kombination: b.variante, rang: i, folgestart: b.folgestart, lokal: C.lokal(b.folgestart, 'Europe/Berlin'),
    min_h: b.stunden, max_h: b.stunden, stufe: 'regulaer', antwort: b.antwort }))
  assert.equal(C.muster(liste, { auswertung: UW.auswertung }).kombinationen.join(''), 'ABC')
})

test('Prüffälle UW: Wahl bei wechselnden Übungen (20)', { skip: ohne }, () => {
  for (const f of UW.wahlfaelle) {
    const w = { ...UW.standard_wahl, ...f }
    const muster = 'ABC'
    const angenommen = !!w.angenommen && w.angenommen.includes(w.heute) && !(w.alte_annahme_angefordert && !w.muster_gueltig)
    const r = C.wahl({
      erprobung: true, basis_h: w.basis_h, heute_h: w.heute_h, angenommen, andere_grenze_h: w.andere_grenze_h, neu: !w.gezeigt && !w.einzeln_gezeigt,
      muster_gueltig: w.muster_gueltig, heute_im_muster: muster.includes(w.heute), gleiche_vorgabe: w.gleiche_vorgabe, sonst_passend: w.sonst_passend,
      zeit_und_art_klar: w.zeit_und_art_klar, erleichterung_offen: w.erleichterung_offen, bouldertag: w.bouldertag
    })
    assert.deepEqual([r.anzeige, r.grenze_h], [f.anzeige, f.grenze_h], f.id)
  }
})

// ---------- Verläufe V01–V26 und Abnahmen aus 08 Abschnitt 7 ----------
const ZONE = 'Europe/Berlin'
let nr = 0
function uebung(id, o = {}) {
  const d = {
    id, art: o.art || 'Kraft', belastungsart: o.belastungsart || 'Dynamisch mit kontrollierter Umkehr', seite: o.seite || 'Beidseitig gleichzeitig',
    muskeln: { primaer: o.primaer || ['latissimus'], sekundaer: o.sekundaer || [], stabilisierend: o.stabil || [] },
    umgebung: { geraet: o.geraet || 'none' }, training: {}, verbindungen: o.verbindungen || [], sicherheit: { pruefung: 'NICHT_BEWERTET' }, bouldern: { nutzen: 'x' }
  }
  return { id, name: o.name || id, grund_id: o.grund_id || 'GRU-' + String(++nr).padStart(3, '0'), grunduebung: o.grund_id || null, level: o.level ?? 1,
    muskeln_primaer: d.muskeln.primaer, muskeln_sekundaer: d.muskeln.sekundaer, animation: o.animation === undefined ? { id: 'x', genau: true } : o.animation,
    coach: C.coachMerkmale(o.pr === 'NICHT_BEWERTET' ? d : geprueft(d, o.pr || {})) }
}
const ziel = (art, rang = 1, mehr = {}) => ({ id: 'z' + rang, art, rang, aktiv: true, ...mehr })
function einheit(id, beginn, uebungen, ende) {
  return { id, quelle: 'coach', begonnen_am: beginn, beendet_am: ende === undefined ? new Date(new Date(beginn).getTime() + 30 * 60000).toISOString() : ende,
    uebungen: uebungen.map((u, i) => ({ id: id + '-' + i, uebung_id: u.id, soll: u.soll || { saetze: 2, wiederholungen: 6, pause_s: 120 }, saetze: u.saetze ?? 2, antwort: 'antwort' in u ? u.antwort : 'erledigt', angebot: u.angebot || null, letzter_satz: null })) }
}
function plan(katalog, mehr = {}) {
  return C.entscheide({
    jetzt: '2026-12-16T18:00:00+01:00', zone: ZONE, aktion: 'vorschlag', minuten: 25, profil: { bouldern: true }, ziele: [ziel('kraft')],
    sporttage: [], einheiten: [], tests: [], katalog: { version: '1.30', uebungen: katalog }, verfuegbar: katalog.map(u => u.id), ...mehr
  })
}

test('V01: Heute gebouldert zweimal für denselben Termin ist ein Ereignis ohne Dauer', () => {
  const geplant = [{ id: 's1', art: 'bouldern', datum: '2026-12-16', status: 'geplant' }]
  const a = C.heuteGebouldert(geplant, { jetzt: '2026-12-16T19:00:00+01:00', zone: ZONE })
  assert.equal(a.aktion, 'bestaetigen'); assert.equal(a.id, 's1'); assert.equal(a.daten.ende, undefined)
  const b = C.heuteGebouldert([a.daten], { jetzt: '2026-12-16T21:00:00+01:00', zone: ZONE })
  assert.equal(b.aktion, 'unveraendert')
  const r = plan([uebung('UEB-000001')], { sporttage: [a.daten] })
  assert.equal(r.art, 'BOULDERFREIHALTEN', 'kein neuer Trainingsvorschlag')
})

test('V02: spontanes Bouldern während laufender Einheit pausiert, bestätigte Übungen bleiben', () => {
  const l = einheit('e1', '2026-12-16T17:00:00+01:00', [{ id: 'UEB-1' }, { id: 'UEB-2' }, { id: 'UEB-3', saetze: 0, antwort: null }], null)
  const r = C.boulderMeldungFolgen({ entscheidungen: [{ id: 'd1', art: 'VORSCHLAG', zeit: '2026-12-16T16:50:00+01:00', einheit_id: null }, { id: 'd0', art: 'VORSCHLAG', zeit: '2026-12-15T16:50:00+01:00' }],
    einheiten: [l], jetzt: '2026-12-16T17:30:00+01:00', zone: ZONE })
  assert.deepEqual(r, { zurueckziehen: ['d1'], pausieren: ['e1'], erhalten: 2 })
})

test('V03 und V20: Vorlage mit abgewählter Bank und Überschneidung von Latzug und Fingerfolge', () => {
  const latzug = uebung('UEB-000296', { grund_id: 'GRU-026', primaer: ['latissimus'], sekundaer: ['bizeps'], stabil: ['unterarmbeuger'] })
  const latzug2 = uebung('UEB-000297', { grund_id: 'GRU-026', primaer: ['latissimus'], stabil: ['unterarmbeuger'] })
  const finger = uebung('UEB-000500', { grund_id: 'GRU-090', art: 'Griffkraft', primaer: ['fingerbeuger_tief'], geraet: 'drehboard' })
  const katalog = new Map([latzug, latzug2, finger].map(u => [u.id, u]))
  const v = { bloecke: [{ art: 'uebung', uebung_quelle: 'katalog', uebung_id: 'UEB-000296' }, { art: 'pause' }, { art: 'uebung', uebung_quelle: 'katalog', uebung_id: 'UEB-000500' }] }
  const ohneBank = C.vorlagePruefen(v, { katalog, verfuegbar: new Set(['UEB-000297', 'UEB-000500']), nichtGewaehlt: new Set(['UEB-000296']) })
  assert.equal(ohneBank.bloecke[0].status, 'nicht_gewaehlt'); assert.deepEqual(ohneBank.bloecke[0].tausch, ['UEB-000297']); assert.equal(ohneBank.start_moeglich, false)
  const beide = C.vorlagePruefen(v, { katalog, verfuegbar: new Set(['UEB-000296', 'UEB-000500']) })
  assert.deepEqual(beide.ueberschneidung, [{ a: 0, b: 2, bereiche: ['finger_griff'] }]); assert.equal(beide.start_moeglich, false)
})

test('Grifftraining-Vorlage: freier Griffblock nach Latzug ist eine Überschneidung, zwei freie Griffblöcke nicht', () => {
  const latzug = uebung('UEB-000296', { grund_id: 'GRU-026', primaer: ['latissimus'], sekundaer: ['bizeps'], stabil: ['unterarmbeuger'] })
  const katalog = new Map([[latzug.id, latzug]])
  const frei = (name) => ({ art: 'uebung', uebung_quelle: 'frei', name })
  const v = { art: 'grifftraining', bloecke: [{ art: 'uebung', uebung_quelle: 'katalog', uebung_id: 'UEB-000296' }, frei('Linebreaker 35 mm')] }
  assert.deepEqual(C.vorlagePruefen(v, { katalog, verfuegbar: new Set(['UEB-000296']) }).ueberschneidung, [{ a: 0, b: 1, bereiche: ['finger_griff'] }])
  assert.deepEqual(C.vorlagePruefen({ ...v, art: 'einheit' }, { katalog, verfuegbar: new Set(['UEB-000296']) }).ueberschneidung, [], 'nur in Grifftraining-Vorlagen')
  const zwei = { art: 'grifftraining', bloecke: [frei('35 mm'), frei('27 mm')] }
  assert.equal(C.vorlagePruefen(zwei, { katalog, verfuegbar: new Set() }).start_moeglich, true)
})

test('V04: geeignete Variante ohne 3D-Szene zeigt die Anleitung mit Kennzeichnung', () => {
  const r = plan([uebung('UEB-000010', { animation: null })])
  assert.equal(r.art, 'VORSCHLAG'); assert.equal(r.einheit.uebungen[0].ansicht, 'fehlt')
})

test('V05: nur das zweite Nebenziel hat eine geeignete Aufgabe', () => {
  const kat = [uebung('UEB-000020', { art: 'Beweglichkeit', primaer: ['beinbeuger'] })]
  const ziele = [ziel('kraft', 1), ziel('gleichgewicht', 2), ziel('beweglichkeit', 3)]
  const r = plan(kat, { ziele })
  assert.equal(r.art, 'NEBENZIEL_ANBIETEN'); assert.equal(r.nebenziel.rang, 3); assert.equal(r.ziel.art, 'kraft')
  const w = plan(kat, { ziele, ziel_id: 'z3' })
  assert.equal(w.art, 'VORSCHLAG'); assert.equal(w.einheit.uebungen[0].uebung_id, 'UEB-000020')
})

test('V06 und V24: Bewegungsmuster nach Rückblick und längster Nichtverwendung', () => {
  const a = uebung('UEB-000030', { grund_id: 'GRU-A', primaer: ['quadrizeps'] })
  const b = uebung('UEB-000031', { grund_id: 'GRU-B', primaer: ['brust'] })
  // V06: gleich viele Tage im Rückblick (keine), A vor 10 Tagen, B vor 20 Tagen → B
  let r = plan([a, b], { minuten: 17, einheiten: [einheit('x1', '2026-11-26T18:00:00+01:00', [b]), einheit('x2', '2026-12-06T18:00:00+01:00', [a])] })
  assert.equal(r.einheit.uebungen[0].uebung_id, 'UEB-000031')
  // V24: A mit zwei bestätigten Tagen im Rückblick, B ohne Eintrag → B, auch wenn A länger zurückliegt
  r = plan([a, b], { minuten: 10, einheiten: [einheit('y1', '2026-12-11T10:00:00+01:00', [a]), einheit('y2', '2026-12-12T10:00:00+01:00', [a])] })
  assert.deepEqual(ids(r), ['UEB-000031'])
  assert.deepEqual(C.musterOrdnen([{ id: 'knie', rang: 0, tage7: 2, zuletzt: 5 }, { id: 'druck', rang: 0, tage7: 0, zuletzt: 9 }]).map(f => f.id), ['druck', 'knie'])
})

test('V07 und V08: Schritt nach zweimal „Zu einfach“ an getrennten Tagen, nicht nach zweimal Öffnen', () => {
  const s = { saetze: 2, wiederholungen: 6 }
  // V07: dazwischen ein anderer Griff (andere Ausführung, eigene Reihe)
  assert.deepEqual(C.stand([{ tag: '2026-12-10', soll: s, antwort: 'zu_einfach' }, { tag: '2026-12-14', soll: s, antwort: 'zu_einfach' }]).angebot, [7, 6])
  // V08: ein Termin, zweimal geöffnet
  assert.equal(C.stand([{ tag: '2026-12-10', soll: s, antwort: 'zu_einfach' }, { tag: '2026-12-10', soll: s, antwort: 'zu_einfach' }]).angebot, null)
})

test('V09: neue Variante an den gesperrten Stationshaltern bleibt ausgeschlossen', { skip: ohne }, () => {
  const f = { merkmale: { geraet: 'maxxus_81', station: 'Dip- und Liegestützgriffe' }, gewaehlt: ['dips_gornation', 'gefuehrt'] }
  assert.equal(geraetefall(f), 'nicht_verfuegbar')
})

test('V11: eine Messung als Test und Training ist eine Belastung', () => {
  const k = new Map([['UEB-1', uebung('UEB-1', { primaer: ['trizeps', 'brust'] })]])
  const ev = C.belastungsereignisse({ einheiten: [einheit('e', '2026-12-14T18:00:00+01:00', [{ id: 'UEB-1' }])],
    tests: [{ id: 't', test: 'wandliegestuetz', status: 'abgeschlossen', einheit_uebung_id: 'e-0', gemessen_am: '2026-12-14T18:10:00+01:00', bedingungen: { anstrengung: 'schwer' } }],
    katalog: k, jetzt: '2026-12-16T18:00:00+01:00', zone: ZONE })
  assert.equal(ev.length, 1)
})

test('V12: unterbrochener Timer lässt den Umfang offen', () => {
  assert.deepEqual(C.bestaetigteMenge('abgebrochen', [10, 10]), [null, false])
})

test('V13: ein höheres Gewicht allein löst keinen Testhinweis aus', () => {
  assert.equal(C.testHinweis({ abschnitt_ab: null, tests: [] }), false)
  const r = plan([uebung('UEB-000040')])
  assert.ok(!r.hinweise.some(h => h.schluessel === 'coach.hinweis.test'))
  assert.equal(C.testHinweis({ abschnitt_ab: '2026-12-01T00:00:00Z', tests: [] }), true, 'nach bestätigter Pause einmal')
  assert.equal(C.testHinweis({ abschnitt_ab: '2026-12-01T00:00:00Z', hinweis_gezeigt: '2026-12-02T00:00:00Z' }), false)
})

test('V14: Rückblick ohne Körperdaten, wenn nicht gewünscht', () => {
  const r = C.rueckblick({ einheiten: [{ bestaetigt: true, tag: '2026-12-01' }], messwerte: [{ art: 'gewicht', wert: 80 }] })
  assert.equal(r.messwerte, undefined); assert.equal(r.trainingstage, 1)
  assert.equal(C.rueckblick({ messwerte: [1] }, { koerperdaten: true }).messwerte.length, 1)
})

test('V15: ohne bestätigtes kontrolliertes Absetzen keine Freigabe bei A2', () => {
  assert.equal(C.a2Freigabe({ absetzen_kontrolliert: undefined, aufschlag_beobachtet: true }), false)
})

test('V16: am Vortag des Boulderns keine Beinübung mit schweren Kurzhanteln', () => {
  const mitHanteln = uebung('UEB-000050', { grund_id: 'GRU-K', primaer: ['quadrizeps', 'gesaess'], geraet: 'kurzhanteln', level: 1 })
  const ohneHanteln = uebung('UEB-000051', { grund_id: 'GRU-L', primaer: ['quadrizeps', 'gesaess'], level: 2 })
  const r = plan([mitHanteln, ohneHanteln], { sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-17', status: 'geplant' }] })
  assert.equal(r.tag, 'GRIFF_ZUG_SCHULTER_SCHONEN')
  assert.deepEqual(r.einheit.uebungen.map(u => u.uebung_id), ['UEB-000051'])
})

test('V17: hohe Griffarbeit Montag 20 Uhr, reguläre Dienstag 8 Uhr → Donnerstag 20 Uhr', () => {
  const p = C.pruefzeiten([
    { bereiche: ['finger_griff'], ende: '2026-12-14T20:00:00+01:00', stunden: 72 },
    { bereiche: ['finger_griff'], ende: '2026-12-15T08:00:00+01:00', stunden: 48 }
  ])
  assert.equal(new Date(p.get('finger_griff').ab).toISOString(), '2026-12-17T19:00:00.000Z')
})

test('V18: Griff lokal müde → keine Griffarbeit und keine Steigerung', () => {
  const griff = uebung('UEB-000060', { grund_id: 'GRU-G', primaer: ['fingerbeuger_tief'], geraet: 'drehboard' })
  const bein = uebung('UEB-000061', { grund_id: 'GRU-H', primaer: ['quadrizeps'] })
  const r = plan([griff, bein], { heute: { muede: ['finger_griff'] } })
  assert.deepEqual(r.einheit.uebungen.map(u => u.uebung_id), ['UEB-000061'])
  assert.equal(C.steigerung({ folge: ['zu_einfach', 'zu_einfach'], bereich_muede: true }), null)
})

test('V19: akute Beschwerden → Stopp ohne Ersatzaufgabe, Notruf-Hinweis', () => {
  const r = plan([uebung('UEB-000070')], { heute: { akute_beschwerden: true } })
  assert.equal(r.art, 'STOPP'); assert.equal(r.einheit, undefined); assert.deepEqual(r.hinweise.map(h => h.schluessel), ['coach.hinweis.notruf'])
})

test('V21 und V26: längere Satzpause wird nicht verkürzt; drei Sätze haben zwei Pausen', () => {
  assert.deepEqual(C.zeitbedarf({ bloecke: [9, 4], wechsel: [1], fix: 12, verfuegbar: 25 }), [26, false])
  assert.deepEqual(C.zeitbedarf({ bloecke: [9], fix: 12, verfuegbar: 25 }), [21, true])
  const zwei = C.blockMinuten({ saetze: 3, wiederholungen: 5, pause_s: 180 })
  assert.equal(zwei, Math.ceil((60 + 3 * 20 + 2 * 180) / 60))
})

test('V22: höchstens ein freiwilliger Schritt je Einheit, für das höher priorisierte Ziel', () => {
  const a = uebung('UEB-000080', { grund_id: 'GRU-M', primaer: ['latissimus'] })
  const b = uebung('UEB-000081', { grund_id: 'GRU-N', primaer: ['quadrizeps'] })
  const s = { saetze: 2, wiederholungen: 6, pause_s: 120 }
  const einh = [einheit('a1', '2026-12-08T18:00:00+01:00', [{ ...a, soll: s, antwort: 'zu_einfach' }, { ...b, soll: s, antwort: 'zu_einfach' }]),
    einheit('a2', '2026-12-11T18:00:00+01:00', [{ ...a, soll: s, antwort: 'zu_einfach' }, { ...b, soll: s, antwort: 'zu_einfach' }])]
  const r = plan([a, b], { minuten: 40, einheiten: einh })
  assert.equal(r.einheit.uebungen.length, 2)
  assert.equal(r.angebote.length, 1)
  assert.equal(r.einheit.uebungen.filter(u => u.angebot).length, 1)
  assert.equal(r.einheit.uebungen[0].angebot?.length, 2, 'Angebot beim ersten Block')
})

test('V23: leichter Test ergibt kein Trainingssignal', () => {
  assert.equal(C.steigerung({ folge: ['zu_einfach', 'zu_einfach'], aktivitaet: 'a2_test', vorgabe: [5] }), null)
})

test('V25: abgesagtes Bouldern entfernt die Vorsicht aus diesem Ereignis', () => {
  const zug = uebung('UEB-000090', { primaer: ['latissimus'] })
  const vermutet = { id: 's', art: 'bouldern', datum: '2026-12-15', status: 'geplant' }
  assert.equal(plan([zug], { sporttage: [vermutet] }).art, 'KEIN_BAUSTEIN', 'vermutet: Schutz wirkt')
  assert.equal(plan([zug], { sporttage: [{ ...vermutet, status: 'ausgefallen' }] }).art, 'VORSCHLAG')
})

test('V10: ein fehlender Eintrag einer Teillieferung löscht keinen Verlauf', () => {
  // Der Coach liest den Verlauf auch für Ausführungen, die nicht mehr in der Übersicht stehen; nichts wird gelöscht.
  const v = C.verlaufAusZeilen({ einheit: [{ id: 'e', daten: { quelle: 'coach', begonnen_am: '2026-12-01T10:00:00Z', beendet_am: null } }],
    einheit_uebung: [{ id: 'u', daten: { einheit_id: 'e', uebung_id: 'UEB-999999', soll: {}, reihenfolge: 0 } }] })
  assert.equal(v[0].uebungen[0].uebung_id, 'UEB-999999')
  assert.equal(plan([uebung('UEB-000100')], { einheiten: v }).art, 'VORSCHLAG')
})

test('Abnahme 08/7: Zu schwer, leichtere Stufe, Angebotssperre und Zurückstellen', () => {
  const s6 = { saetze: 2, wiederholungen: 6 }, s76 = { saetze: 2, wiederholungen: 7, wdh_saetze: [7, 6] }
  const hoch = { von: [6, 6], zu: [7, 6], angenommen: true }
  let t = [{ tag: '1', soll: s6, antwort: 'zu_einfach' }, { tag: '2', soll: s6, antwort: 'zu_einfach' }, { tag: '3', soll: s76, antwort: 'zu_schwer', angebot: hoch }]
  let s = C.stand(t)
  assert.deepEqual(s.leichter, [6, 6], 'nach „Zu schwer“ die leichtere bestätigte Vorgabe')
  t = [...t, { tag: '4', soll: s6, antwort: 'erledigt' }]
  s = C.stand(t)
  assert.deepEqual(s.letzte_bestaetigt, [6, 6], 'leichtere Stufe bestätigt, kein Beleg für die höhere')
  t = [...t, { tag: '5', soll: s6, antwort: 'zu_einfach' }, { tag: '6', soll: s6, antwort: 'zu_einfach' }]
  assert.deepEqual(C.stand(t).angebot, [7, 6], 'zweites Angebot')
  t = [...t, { tag: '7', soll: s76, antwort: 'zu_schwer', angebot: hoch }, { tag: '8', soll: s6, antwort: 'zu_einfach' }, { tag: '9', soll: s6, antwort: 'zu_einfach' }]
  assert.equal(C.stand(t).angebot, null, 'keine dritte automatische Frage für diesen Übergang')
  // Erleichterte Ausführung direkt wieder zu schwer → zurückstellen
  assert.equal(C.stand([{ tag: '1', soll: s76, antwort: 'zu_schwer' }, { tag: '2', soll: s6, antwort: 'zu_schwer' }]).zurueckgestellt, true)
  // Abgelehnter Schritt: Folge beginnt neu
  assert.equal(C.stand([{ tag: '1', soll: s6, antwort: 'zu_einfach' }, { tag: '2', soll: s6, antwort: 'zu_einfach', angebot: { von: [6, 6], zu: [7, 6], angenommen: false } }]).angebot, null)
})

test('Abnahme B: 25 Minuten mit Latzug und Ergänzung, ohne Zeit nur ein Block, Bouldern morgen ohne Zugarbeit', () => {
  const latzug = uebung('UEB-000296', { grund_id: 'GRU-026', primaer: ['latissimus'], sekundaer: ['bizeps'], stabil: ['unterarmbeuger'] })
  const knie = uebung('UEB-000110', { grund_id: 'GRU-001', primaer: ['quadrizeps', 'gesaess'] })
  const s = { saetze: 2, wiederholungen: 8, pause_s: 120 }
  const einh = [einheit('b1', '2026-12-01T18:00:00+01:00', [{ ...latzug, soll: s }]), einheit('b2', '2026-12-08T18:00:00+01:00', [{ ...knie, soll: s }])]
  const r = plan([latzug, knie], { minuten: 25, einheiten: einh })
  assert.equal(r.einheit.uebungen[0].uebung_id, 'UEB-000296', 'der letzte Latzug liegt am weitesten zurück')
  assert.ok(r.einheit.minuten <= 25)
  const knapp = plan([latzug, knie], { minuten: 12, einheiten: einh })
  assert.equal(knapp.einheit.uebungen.length, 1)
  const morgen = plan([latzug, knie], { minuten: 25, einheiten: einh, sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-17', status: 'geplant' }] })
  assert.deepEqual(morgen.einheit.uebungen.map(u => u.uebung_id), ['UEB-000110'])
  // Ohne Boulderbezug gelten fremde Termine nicht
  assert.equal(plan([latzug], { profil: { bouldern: false }, sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-16', status: 'geplant' }] }).art, 'VORSCHLAG')
})

test('Entscheidung nennt Regelversion, Katalogstand und Grund; gleiche Eingaben, gleiche Entscheidung', () => {
  const kat = [uebung('UEB-000120'), uebung('UEB-000121')]
  const a = plan(kat), b = plan(kat)
  assert.deepEqual(a, b)
  assert.equal(a.regelversion, C.REGELVERSION); assert.equal(a.katalogstand, '1.30'); assert.ok(a.grund.schluessel.startsWith('coach.grund.'))
  assert.ok(!a.hinweise.some(h => /geprueft/.test(h.schluessel)), 'kein Prüfhinweis im Vorschlag')
  assert.equal(plan(kat, { ziele: [] }).art, 'ZIEL_ERFRAGEN')
  assert.equal(plan(kat, { minuten: null }).art, 'ZEIT_ERFRAGEN')
  assert.equal(plan(kat, { verfuegbar: [] }).art, 'KEIN_BAUSTEIN')
  assert.equal(plan(kat, { verfuegbar: [] }).grund.werte.haeufigster, 'geraet')
})

test('Grundtest: Vergleich nur bei gleichen Bedingungen, Seitenunterschied nur aus einem Durchgang', () => {
  const t = (id, test, wert, tag, b = {}, mehr = {}) => ({ id, test, wert, status: 'abgeschlossen', gemessen_am: tag, bedingungen: b, ...mehr })
  const alt = t('a', 'aufstehen_30s', 9, '2026-02-10T10:00:00Z', { sitzhoehe_cm: 45, zaehlweise: 'selbst' })
  assert.deepEqual(C.vergleich(t('b', 'aufstehen_30s', 11, '2026-12-10T10:00:00Z', { sitzhoehe_cm: 45, zaehlweise: 'selbst' }), [alt]).differenz, 2)
  assert.equal(C.vergleich(t('c', 'aufstehen_30s', 11, '2026-12-10T10:00:00Z', { sitzhoehe_cm: 50, zaehlweise: 'selbst' }), [alt]).art, 'neue_reihe', 'G10')
  assert.equal(C.vergleich({ ...t('d', 'aufstehen_30s', 7, '2026-12-10T10:00:00Z'), status: 'abgebrochen' }, [alt]).art, 'ohne_wert', 'G08')
  assert.equal(C.vergleich(t('e', 'knie_wand', 6, '2026-12-10T10:00:00Z', {}, { seite: 'links' }), []).art, 'erster')
  const d = [t('l', 'knie_wand', 6, 'x', {}, { seite: 'links', durchgang_id: 'g' }), { ...t('r', 'knie_wand', null, 'x', {}, { seite: 'rechts', durchgang_id: 'g' }), status: 'unsicher' }]
  assert.equal(C.seitenunterschied(d, 'g'), null, 'G03')
  assert.equal(C.seitenunterschied([d[0], t('r2', 'knie_wand', 3, 'x', {}, { seite: 'rechts', durchgang_id: 'g' })], 'g'), 3)
})

test('Zeit: lokales Datum, Umstellung und Beginn des Folgetags', () => {
  assert.equal(C.lokal('2026-03-29T00:30:00Z', ZONE).datum, '2026-03-29')
  assert.equal(new Date(C.tagesbeginn('2026-03-29', ZONE)).toISOString(), '2026-03-28T23:00:00.000Z')
  assert.equal(new Date(C.tagesbeginn('2026-03-30', ZONE)).toISOString(), '2026-03-29T22:00:00.000Z')
  assert.equal(C.zoneGueltig('Europe/Berlin'), true); assert.equal(C.zoneGueltig('Mars/Olymp'), false)
})

// ---------- Ganzer Ablauf über entscheide() (Befunde der Prüfung, 20.12.2026) ----------
const zugU = () => uebung('UEB-000200', { grund_id: 'GRU-Z', primaer: ['latissimus'] })
const beinU = () => uebung('UEB-000201', { grund_id: 'GRU-B2', primaer: ['quadrizeps'] })
const ids = (r) => (r.einheit?.uebungen || []).map(u => u.uebung_id)

test('entscheide: Termin übermorgen ohne Uhrzeit hält Zugarbeit fern (48 h bis zum Beginn des Tages)', () => {
  // Vertraute Zugarbeit in Stufe regulär (Katalog 1.33: Hauptarbeit regulär → 48 h vor dem Termin)
  const vertraut = [einheit('v', '2026-12-10T18:00:00+01:00', [{ ...zugU(), soll: { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 } }])]
  const r = plan([zugU(), beinU()], { einheiten: vertraut, sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-18', status: 'geplant' }] })
  assert.deepEqual(ids(r), ['UEB-000201']); assert.equal(r.ausgeschlossen.termin.anzahl, 1)
  const mitZeit = plan([zugU(), beinU()], { einheiten: vertraut, sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-18', beginn: '2026-12-18T19:00:00+01:00', status: 'geplant' }] })
  assert.ok(ids(mitZeit).includes('UEB-000200'), 'mit Beginn 19 Uhr reichen 48 h')
  // Kennenlernen in Stufe leicht: Hauptarbeit leicht, kein Stundenwert (05, Verfahren Abschnitt 4); am Vortag schützt „schonen“
  const neu = plan([zugU(), beinU()], { sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-18', status: 'geplant' }] })
  assert.ok(ids(neu).includes('UEB-000200')); assert.equal(neu.einheit.uebungen.find(u => u.uebung_id === 'UEB-000200').stufe, 'leicht')
  assert.deepEqual(ids(plan([zugU(), beinU()], { sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-17', status: 'geplant' }] })), ['UEB-000201'])
})

test('entscheide: Frist aus früherem Training, auch für nicht wählbare oder unbekannte Ausführungen', () => {
  const zug = zugU(), bein = beinU()
  const versteckt = { ...uebung('UEB-000202', { grund_id: 'GRU-Z', primaer: ['latissimus'] }), waehlbar: false }
  const gestern = (u) => [einheit('g', '2026-12-15T18:00:00+01:00', [u])]
  assert.deepEqual(ids(plan([zug, bein], { einheiten: gestern(zug) })), ['UEB-000201'])
  assert.deepEqual(ids(plan([zug, bein, versteckt], { einheiten: gestern(versteckt) })), ['UEB-000201'], 'ausgeblendet oder nicht in der Auswahl zählt als Belastung')
  assert.equal(plan([zug, bein], { einheiten: gestern({ id: 'UEB-999998' }) }).art, 'KEIN_BAUSTEIN', 'unbekannte ID zählt vorsichtig in allen Bereichen')
  const frei = [{ ...einheit('f', '2026-12-15T18:00:00+01:00', []), uebungen: [{ id: 'f-0', uebung_id: null, soll: {}, saetze: 1, antwort: 'erledigt', letzter_satz: null }] }]
  const r = plan([zug, bein], { einheiten: frei })
  assert.ok(r.hinweise.some(h => h.schluessel === 'coach.hinweis.frei'))
})

test('entscheide: nicht beendete Einheit ohne Satzzeit zählt bis zum Folgetag, nicht ab Beginn', () => {
  const zug = zugU()
  const offen = [einheit('o', '2026-12-14T08:00:00+01:00', [{ ...zug, saetze: 0, antwort: 'erledigt' }], null)]
  // Ende = Beginn des 15.12., Frist 48 h → 17.12. 0 Uhr; am 16.12. 18 Uhr noch gesperrt
  assert.equal(plan([zug], { einheiten: offen }).art, 'KEIN_BAUSTEIN')
  assert.equal(plan([zug], { einheiten: offen, jetzt: '2026-12-17T00:00:00+01:00' }).art, 'VORSCHLAG')
})

test('entscheide: Heute gebouldert gestern zählt ab der Meldung, ohne Intensität 72 h (mit 4 h Spielraum für die Uhrzeit)', () => {
  const zug = zugU(), bein = beinU()
  const s = [{ id: 's', art: 'bouldern', datum: '2026-12-14', status: 'stattgefunden', gemeldet_am: '2026-12-14T20:00:00+01:00' }]
  assert.deepEqual(ids(plan([zug, bein], { sporttage: s, jetzt: '2026-12-17T15:59:00+01:00' })), ['UEB-000201'])
  assert.ok(ids(plan([zug, bein], { sporttage: s, jetzt: '2026-12-17T16:00:00+01:00' })).includes('UEB-000200'))
  // Vor dem geplanten Beginn gemeldet: der Beginn ist die Grenze
  const vorher = [{ id: 's', art: 'bouldern', datum: '2026-12-14', beginn: '2026-12-14T19:00:00+01:00', status: 'stattgefunden', gemeldet_am: '2026-12-14T10:00:00+01:00' }]
  assert.deepEqual(ids(plan([zug, bein], { sporttage: vorher, jetzt: '2026-12-17T14:30:00+01:00' })), ['UEB-000201'])
})

test('entscheide: angenommener persönlicher Abstand gilt nur für die benannte Variante', () => {
  const a = uebung('UEB-000210', { grund_id: 'GRU-R', primaer: ['latissimus'] }), b = uebung('UEB-000211', { grund_id: 'GRU-S', primaer: ['latissimus'] })
  const s = [{ id: 's', art: 'bouldern', datum: '2026-12-14', ende: '2026-12-14T12:00:00+01:00', intensitaet: 'regulaer', status: 'stattgefunden' }]
  const zustand = C.zustandAusZeilen([{ daten: { schluessel: 'abstand:UEB-000210', daten: { angenommen: true, grenze_h: 72, vorbelastung: 'bouldern' } } }])
  // 54 h nach dem Ende: Grundabstand 48 h erfüllt, persönliche 72 h für A nicht
  assert.deepEqual(ids(plan([a, b], { sporttage: s, zustand })), ['UEB-000211'])
  assert.equal(plan([a, b], { sporttage: s, zustand }).ausgeschlossen.abstand.anzahl, 1)
})

test('entscheide: lokales Datum hängt an der Zeitzone des Profils', () => {
  const s = [{ id: 's', art: 'bouldern', datum: '2026-12-17', status: 'geplant' }]
  const jetzt = '2026-12-17T03:00:00Z'
  assert.equal(plan([beinU()], { sporttage: s, jetzt, zone: 'Europe/Berlin' }).art, 'BOULDERFREIHALTEN')
  assert.equal(plan([beinU()], { sporttage: s, jetzt, zone: 'America/New_York' }).tag, 'GRIFF_ZUG_SCHULTER_SCHONEN')
})

test('entscheide: Test überspringt keine Schutzregel; Ort und Prüfung vor dem Start', () => {
  const r = plan([beinU()], { aktion: 'test', sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-17', status: 'geplant' }] })
  assert.equal(r.art, 'TEST')
  assert.deepEqual(r.aufgaben.map(a => [a.test, a.moeglich]), [['knie_wand', true], ['wandliegestuetz', false], ['aufstehen_30s', true]])
  assert.equal(plan([beinU()], { aktion: 'test', heute: { akute_beschwerden: true } }).art, 'STOPP')
  assert.equal(plan([beinU()], { ort_fehlt: true }).art, 'ORT_ERFRAGEN')
  const p = plan([zugU(), beinU()], { pruefen: ['UEB-000200', 'UEB-000201'], einheiten: [einheit('g', '2026-12-15T18:00:00+01:00', [zugU()])] })
  assert.deepEqual(p.pruefung, { 'UEB-000200': false, 'UEB-000201': true })
})

test('entscheide: Halteaufgaben bekommen nach zweimal „Zu einfach“ ein paar Sekunden mehr als freiwilligen Schritt; erledigte Ziele zählen nicht', () => {
  const h = uebung('UEB-000220', { art: 'Haltekraft', belastungsart: 'Haltearbeit mit kontrolliertem Ein- und Ausstieg', primaer: ['bauch'] })
  const s = { saetze: 2, dauer_s: 20, pause_s: 120 }
  const e = [einheit('h1', '2026-12-08T18:00:00+01:00', [{ ...h, soll: s, antwort: 'zu_einfach' }]), einheit('h2', '2026-12-11T18:00:00+01:00', [{ ...h, soll: s, antwort: 'zu_einfach' }])]
  const r = plan([h], { einheiten: e })
  assert.equal(r.einheit.uebungen[0].art, 'vertraut'); assert.equal(r.einheit.uebungen[0].soll.dauer_s, 20, 'die bisherige Vorgabe bleibt')
  assert.equal(r.einheit.uebungen[0].angebot_art, 'schritt'); assert.equal(r.einheit.uebungen[0].angebot_soll.dauer_s, 22); assert.ok(!r.einheit.uebungen[0].angebot_vorgewaehlt)
  assert.equal(plan([h], { ziele: [{ ...ziel('kraft'), abschluss: '2026-12-01T00:00:00Z' }] }).art, 'ZIEL_ERFRAGEN')
  assert.deepEqual(C.verlaufAusZeilen({ entscheidung: [{ id: 'd', daten: { einheit_id: 'e', daten: { angebote: 1 } } }, { id: 'd2', daten: { einheit_id: 'e', daten: { angebote: [null, 3] } } }] }), [], 'kaputte Angebote stürzen nicht ab')
})

// ---------- Schritt 3e: geprüfte Katalogfelder (Katalog 1.33, „geprüft, mit Belegen“) ----------
const KATALOG_DATEI = new URL('../katalog/Katalog.json', import.meta.url)
test('Katalog: Merkmale aus belastung, dosierung, Auflagen und Vergleichsgruppen für alle Ausführungen der Auswahl', { skip: !existsSync(KATALOG_DATEI) && 'katalog/ fehlt' }, () => {
  const k = JSON.parse(readFileSync(KATALOG_DATEI, 'utf8')).filter(d => d.ordnung?.liste === 'Auswahl')
  const m = k.map(d => [d, C.coachMerkmale(d)])
  const zahl = (f) => m.filter(([, c]) => f(c)).length
  assert.equal(k.length, 1171)
  assert.deepEqual([zahl(c => c.pruefung === 'GEPRUEFT'), zahl(c => c.pruefung === 'GEPRUEFT_MIT_AUFLAGE'), zahl(c => c.pruefung === 'NICHT_FREIGEGEBEN')], [692, 421, 58])
  assert.equal(zahl(c => c.geprueft && c.dosierung?.stufen.leicht && Object.keys(c.last).length), 1113, 'jede freigegebene mit Stufe leicht und belasteten Bereichen')
  assert.equal(zahl(c => c.geprueft && !c.bereiche.length), zahl(c => c.geprueft && Object.values(c.last).every(s => Object.values(s).every(k => k === 'leicht'))), 'nur leichte Arbeit: keine Schutzbereiche')
  assert.equal(zahl(c => c.pruefung === 'NICHT_FREIGEGEBEN' && !c.dosierung && !c.geprueft && Object.keys(c.last).length), 58, 'nicht freigegeben: Belastung ja, Dosierung nein')
  assert.equal(zahl(c => c.pruefung === 'GEPRUEFT_MIT_AUFLAGE' && c.auflagen.length), 421)
  assert.ok(m.every(([, c]) => c.auflagen.every(a => C.AUFLAGEN.includes(a))))
  assert.equal(zahl(c => c.last.nacken), 10, 'Bereich nacken')
  assert.equal(zahl(c => c.bereiche.includes('finger_griff') || c.last.finger_griff), m.filter(([d]) => d.belastung.some(b => b.bereich === 'finger_griff')).length)
  assert.equal(zahl(c => c.gruppe), 731, 'Vergleichsgruppen')
  // Seit Katalog 1.35: Wandlauf zählt den ganzen Weg, negativer Muscle-up bleibt unter zehn Wiederholungen je Einheit; beide ohne Stufe hoch
  for (const [id, oben] of [['UEB-001288', 5], ['UEB-001021-A02', 3]]) {
    const [, c] = m.find(([d]) => d.id === id), s = c.dosierung.stufen
    assert.deepEqual([c.arbeit, c.seitenweise, s.regulaer.saetze, s.regulaer.bereich[1], s.hoch ?? null], ['kraft', false, [2, 3], oben, null], id)
  }
  assert.equal(zahl(c => c.dosierung?.intervall), 1)
  // je Seite und Messgröße wie im Katalog; „Wechselseitig“ auf Zeit läuft in einem Durchgang und zählt einmal, außer bei einseitiger Last (Koffermarsch)
  assert.ok(m.every(([d, c]) => !c.dosierung || c.seitenweise === !!d.dosierung.je_seite))
  const aufZeit = m.filter(([d]) => d.seite === 'Wechselseitig' && ['haltezeit_s', 'dauer_min'].includes(d.dosierung?.messgroesse))
  assert.equal(aufZeit.length, 9)
  assert.deepEqual(aufZeit.filter(([d]) => d.dosierung.je_seite).map(([d]) => d.id), ['UEB-000552'])
  // Seit Katalog 1.37: Bewegung auf Zeit statt in Wiederholungen je Seite, ganze Durchgänge beim Schreibmaschinen-Liegestütz und beim Kopfneigen
  for (const id of ['UEB-000002', 'UEB-000012', 'UEB-000021', 'UEB-001314', 'UEB-001334', 'UEB-001343', 'UEB-001232']) {
    const [, c] = m.find(([d]) => d.id === id)
    assert.deepEqual([c.dosierung.messgroesse, c.seitenweise], [['UEB-001343', 'UEB-001232'].includes(id) ? 'wiederholungen' : 'haltezeit_s', false], id)
  }
  // Seit Katalog 1.39: Das Fersenlösen im Handstand zählt Lösungen je Seite und bleibt Haltearbeit; sechs Übungen mit weniger Wiederholungen, keine mit Stufe hoch
  for (const [id, arbeit, je, saetze, bereich] of [['UEB-001280', 'halten', true, [2, 3], [3, 3]], ['UEB-001313', 'kraft', false, [2, 3], [6, 10]], ['UEB-001230', 'mobil', false, [2, 2], [3, 5]],
    ['UEB-001119', 'kontrolle', false, [2, 3], [5, 8]], ['UEB-001348', 'kraft', false, [2, 3], [5, 8]], ['UEB-001284', 'kraft', false, [2, 3], [5, 8]], ['UEB-001350', 'kraft', false, [2, 2], [5, 8]]]) {
    const [, c] = m.find(([d]) => d.id === id), s = c.dosierung.stufen
    assert.deepEqual([c.dosierung.messgroesse, c.arbeit, c.seitenweise, s.regulaer.saetze, s.regulaer.bereich, s.hoch ?? null, c.dosierung_seit], ['wiederholungen', arbeit, je, saetze, bereich, null, '1.39'], id)
  }
  // Seit Katalog 1.41: 195 Dosierungen nach der Dauer eines Satzes und den Angaben im Text. 17 zählen Wiederholungen statt Haltezeit, Federn und die Standwaage auf der Line zählen Zeit; „hoch“ behalten nur Übungen mit einstellbarer Schwere
  const neu = m.filter(([, c]) => c.dosierung_seit === '1.41')
  assert.equal(neu.length, 193, 'zwei der 195 sind seit Katalog 1.43 gestrichen')
  assert.deepEqual(neu.filter(([, c]) => c.dosierung.stufen.hoch).map(([d]) => d.id).sort(), ['UEB-000372', 'UEB-000570', 'UEB-000802', 'UEB-001004', 'UEB-001005', 'UEB-001006', 'UEB-001011', 'UEB-001012', 'UEB-001131', 'UEB-001145'])
  for (const [id, art, arbeit, je, saetze, bereich] of [['UEB-001281', 'wiederholungen', 'halten', false, [2, 3], [4, 6]], ['UEB-001323', 'wiederholungen', 'kontrolle', true, [2, 3], [6, 10]],
    ['UEB-001162', 'haltezeit_s', 'mobil', false, [2, 2], [15, 20]], ['UEB-001188', 'haltezeit_s', 'mobil', true, [2, 2], [10, 15]], ['UEB-000643', 'wiederholungen', 'kraft_klein', false, [1, 2], [21, 21]],
    ['UEB-001018', 'wiederholungen', 'kraft', false, [2, 3], [6, 10]], ['UEB-001125', 'haltezeit_s', 'halten', false, [3, 4], [10, 15]],
    ['UEB-000254', 'haltezeit_s', 'balance', true, [2, 3], [8, 15]], ['UEB-000237', 'wiederholungen', 'balance', true, [2, 3], [2, 5]], ['UEB-000604', 'wiederholungen', 'kraft', false, [2, 3], [4, 6]], ['UEB-001165', 'wiederholungen', 'kontrolle', false, [2, 2], [3, 5]]]) {
    const [, c] = m.find(([d]) => d.id === id), s = c.dosierung.stufen.regulaer
    assert.deepEqual([c.dosierung.messgroesse, c.arbeit, c.seitenweise, s.saetze, s.bereich, c.dosierung_seit], [art, arbeit, je, saetze, bereich, '1.41'], id)
  }
  // Die leichtere Pistole mit Absenken ist nicht strenger dosiert als die schwereren einbeinigen Kniebeugen
  const oben = (id) => m.find(([d]) => d.id === id)[1].dosierung.stufen
  for (const id of ['UEB-001157', 'UEB-001299']) assert.deepEqual([oben(id).regulaer.bereich, oben(id).hoch ?? null], [oben('UEB-001297').regulaer.bereich, null], id)
  // Kreuzheben, Schulterheben und aufrechtes Rudern: Auch an Führung, Kabel und Band hängt die Last in den Händen, der Griff arbeitet mit
  const inDenHaenden = m.filter(([d, c]) => ['GRU-005', 'GRU-031', 'GRU-032'].includes(d.ordnung.grund_id) && c.geprueft && c.geraet !== 'none')
  assert.ok(inDenHaenden.length > 20 && inDenHaenden.every(([, c]) => c.last.finger_griff?.regulaer === 'regulaer'))
  for (const [d, c] of m) if (c.dosierung) { assert.equal(c.dosierung.messgroesse, d.dosierung.messgroesse) }
  // Belastungsklasse je Stufe wie im Katalog (höchste je Bereich)
  const d = k.find(x => x.id === 'UEB-001060'), c = C.coachMerkmale(d)
  assert.deepEqual(c.last.finger_griff, { leicht: 'regulaer', regulaer: 'regulaer' }, 'Finger am Board: schon leicht regulär')
  assert.deepEqual(Object.fromEntries(C.klassenBei(c, 'leicht')), { finger_griff: 'regulaer' })
})

const s3 = (o = {}) => uebung(o.id || 'UEB-000300', { grund_id: o.grund_id || 'GRU-300', primaer: o.primaer || ['latissimus'], sekundaer: o.sekundaer, art: o.art, belastungsart: o.belastungsart, pr: o.pr })
const ein = (id, beginn, u, soll, antwort = 'erledigt', ende) => einheit(id, beginn, [{ ...u, soll, antwort }], ende)
const blockVon = (r, id) => r.einheit?.uebungen.find(u => u.uebung_id === id)

test('3e: nicht freigegeben und ungeprüft nur Vorschau; selbst protokolliert zählt die Belastung', () => {
  const frei = s3({ id: 'UEB-000301' }), nf = s3({ id: 'UEB-000302', grund_id: 'GRU-302', pr: { pruefung: 'NICHT_FREIGEGEBEN' } }), nb = s3({ id: 'UEB-000303', grund_id: 'GRU-303', pr: 'NICHT_BEWERTET' })
  const r = plan([frei, nf, nb])
  assert.deepEqual(ids(r), ['UEB-000301'])
  assert.equal(r.ausgeschlossen.nicht_freigegeben.anzahl, 1); assert.equal(r.ausgeschlossen.ungeprueft.anzahl, 1)
  assert.equal(nf.coach.geprueft, false); assert.equal(nf.coach.dosierung, null); assert.deepEqual(nf.coach.bereiche, ['zug'])
  assert.equal(plan([nf, nb]).art, 'KEIN_BAUSTEIN')
  // Eine selbst protokollierte, nicht freigegebene Ausführung gestern sperrt den Zugbereich (Belastung aus belastung[])
  assert.deepEqual(ids(plan([frei, nf], { einheiten: [ein('g', '2026-12-15T18:00:00+01:00', nf, { saetze: 3, wiederholungen: 5 })] })), [])
})

test('3e: Auflagen erst nach einmaliger Bestätigung im Profil; Beschwerden gegen Ausschluss- und Klärungsfilter', () => {
  const a = s3({ id: 'UEB-000311', grund_id: 'GRU-311', pr: { auflagen: ['A-ANLEITUNG', 'A-ABLAGE'] } }), b = s3({ id: 'UEB-000312', grund_id: 'GRU-312', primaer: ['quadrizeps'], pr: { auflagen: ['A-ANLEITUNG'] } })
  const r = plan([a, b])
  assert.equal(r.art, 'KEIN_BAUSTEIN'); assert.equal(r.grund.werte.haeufigster, 'auflage')
  assert.deepEqual(r.fehlende_auflagen, { 'A-ANLEITUNG': 2, 'A-ABLAGE': 1 })
  const teil = plan([a, b], { profil: { bouldern: true, auflagen: ['A-ANLEITUNG'] } })
  assert.deepEqual(ids(teil), ['UEB-000312']); assert.deepEqual(teil.fehlende_auflagen, { 'A-ABLAGE': 1 })
  assert.deepEqual(blockVon(teil, 'UEB-000312').auflagen, ['A-ANLEITUNG'])
  const alle = plan([a, b], { profil: { bouldern: true, auflagen: ['A-ABLAGE', 'A-ANLEITUNG'] } })
  assert.deepEqual(ids(alle).sort(), ['UEB-000311', 'UEB-000312']); assert.deepEqual(alle.fehlende_auflagen, {})
  // L17 (21.12.2026, „Hinweis statt Pflicht“): A-HILFE verlangt keine Bestätigung, der Block trägt sie als Hinweis
  const h = s3({ id: 'UEB-000315', grund_id: 'GRU-315', primaer: ['quadrizeps'], pr: { auflagen: ['A-HILFE'] } })
  const hilfe = plan([h])
  assert.deepEqual(ids(hilfe), ['UEB-000315']); assert.deepEqual(hilfe.fehlende_auflagen, {})
  assert.deepEqual(blockVon(hilfe, 'UEB-000315').auflagen, ['A-HILFE'])
  const beide = plan([s3({ id: 'UEB-000316', grund_id: 'GRU-316', pr: { auflagen: ['A-HILFE', 'A-ABLAGE'] } })])
  assert.equal(beide.art, 'KEIN_BAUSTEIN'); assert.deepEqual(beide.fehlende_auflagen, { 'A-ABLAGE': 1 })
  // Beschwerdefilter aus „Das soll ich berücksichtigen“
  const f = s3({ id: 'UEB-000313', grund_id: 'GRU-313', pr: { aus: ['B-A'], klaeren: ['B-S'] } }), g = s3({ id: 'UEB-000314', grund_id: 'GRU-314', primaer: ['quadrizeps'] })
  const aus = plan([f, g], { profil: { bouldern: true, beschwerden: ['B-A'] } })
  assert.deepEqual(ids(aus), ['UEB-000314']); assert.deepEqual(aus.ausgeschlossen.beschwerde.beispiel, { filter: ['B-A'] })
  const kl = plan([f, g], { profil: { bouldern: true, beschwerden: ['B-S', 'B-K'] } })
  assert.deepEqual(ids(kl), ['UEB-000314']); assert.equal(kl.ausgeschlossen.klaeren.anzahl, 1)
  assert.ok(ids(plan([f, g], { profil: { bouldern: true, beschwerden: ['B-K'] } })).includes('UEB-000313'))
  // Über eingabeAusZeilen aus dem Profil des Abgleichs
  const e = C.eingabeAusZeilen({ profil: [{ id: 'p', daten: { bouldern: true, beschwerden: ['B-A'], auflagen: ['A-HILFE'], erfahrung: 'erfahren' } }] },
    { uebungen: [], verfuegbar: [], version: '1.33', jetzt: '2026-12-16T18:00:00+01:00', zone: ZONE, anfrage: { aktion: 'vorschlag' } })
  assert.deepEqual([e.profil.beschwerden, e.profil.auflagen, e.profil.erfahrung], [['B-A'], ['A-HILFE'], 'erfahren'])
})

test('3e: Dosierstufen: Einstieg leicht, freiwillig regulär, Schritt bis zum Höchstwert, hoch nur mit Erfahrung und Kraftziel', () => {
  const u = s3({ id: 'UEB-000321' })
  const neu = blockVon(plan([u]), 'UEB-000321')
  assert.equal(neu.art, 'kennenlernen'); assert.deepEqual(neu.soll, { stufe: 'leicht', saetze: 1, wiederholungen: 5 })
  // Leicht bestätigt (gestern): vertraut, Angebot Stufe regulär 2 × 8 mit 120 s
  const leicht = { stufe: 'leicht', saetze: 1, wiederholungen: 5 }
  const v = plan([u], { einheiten: [ein('a', '2026-12-13T18:00:00+01:00', u, leicht)] })
  const bl = blockVon(v, 'UEB-000321')
  assert.equal(bl.art, 'vertraut'); assert.deepEqual(bl.soll, leicht); assert.equal(bl.angebot_art, 'stufe')
  assert.deepEqual(bl.angebot_soll, { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 }); assert.deepEqual(v.angebote, [{ uebung_id: 'UEB-000321', von: [5], zu: [8, 8], art: 'stufe' }])
  // Am selben Tag bestätigt: noch kein Stufenangebot
  assert.equal(blockVon(plan([u], { einheiten: [ein('a', '2026-12-16T08:00:00+01:00', u, leicht)] }), 'UEB-000321').angebot, undefined)
  // Regulär: eine Wiederholung mehr nach zweimal „Zu einfach“, bis zum oberen Ende der Stufe (12)
  const reg = (w) => ({ stufe: 'regulaer', saetze: 2, wiederholungen: w[0], wdh_saetze: w, pause_s: 120 })
  const zweimal = (w) => [ein('b', '2026-12-08T18:00:00+01:00', u, reg(w), 'zu_einfach'), ein('c', '2026-12-11T18:00:00+01:00', u, reg(w), 'zu_einfach')]
  const schritt = blockVon(plan([u], { einheiten: zweimal([11, 11]) }), 'UEB-000321')
  assert.deepEqual(schritt.angebot, [12, 11]); assert.equal(schritt.angebot_art, 'schritt')
  assert.deepEqual(schritt.angebot_soll.wdh_saetze, [12, 11])
  // Oben angekommen: ohne Erfahrung kein weiterer Schritt; mit Erfahrung und Kraftziel die Stufe hoch (3 × 6, 180 s)
  assert.equal(blockVon(plan([u], { einheiten: zweimal([12, 12]) }), 'UEB-000321').angebot, undefined)
  const hoch = blockVon(plan([u], { einheiten: zweimal([12, 12]), profil: { bouldern: true, erfahrung: 'erfahren' } }), 'UEB-000321')
  assert.deepEqual(hoch.angebot_soll, { stufe: 'hoch', saetze: 3, wiederholungen: 6, pause_s: 180 })
  assert.equal(blockVon(plan([u], { einheiten: zweimal([12, 12]), profil: { bouldern: true, erfahrung: 'erfahren' }, ziele: [ziel('beweglichkeit')] }), 'UEB-000321'), undefined, 'kein Kraftziel')
  assert.equal(blockVon(plan([u], { einheiten: zweimal([12, 12]), profil: { bouldern: true, erfahrung: 'erfahren' }, heute: { muede: ['zug'] } }), 'UEB-000321'), undefined, 'müde: nicht ausgewählt')
  // Vertraute schwere Arbeit bleibt hoch mit 180 s
  const h = { stufe: 'hoch', saetze: 3, wiederholungen: 6, pause_s: 180 }
  assert.deepEqual(blockVon(plan([u], { einheiten: [ein('d', '2026-12-12T18:00:00+01:00', u, h)] }), 'UEB-000321').soll, h)
})

test('3e: Rückkehr zur Stufe leicht nach „Zu schwer“ und nach mehr als 14 Tagen', () => {
  const u = s3({ id: 'UEB-000331' })
  const reg = { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 }
  const schwer = blockVon(plan([u], { einheiten: [ein('a', '2026-12-12T18:00:00+01:00', u, reg, 'zu_schwer')] }), 'UEB-000331')
  assert.equal(schwer.art, 'rueckkehr'); assert.deepEqual(schwer.soll, { stufe: 'leicht', saetze: 1, wiederholungen: 5 })
  const lang = blockVon(plan([u], { einheiten: [ein('a', '2026-12-01T18:00:00+01:00', u, reg)] }), 'UEB-000331')
  assert.equal(lang.art, 'rueckkehr'); assert.equal(lang.stufe, 'leicht')
  assert.equal(blockVon(plan([u], { einheiten: [ein('a', '2026-12-03T18:00:00+01:00', u, reg)] }), 'UEB-000331').art, 'vertraut', '13 Tage')
})

test('3e: Fristen je Bereich nach der Stufe des Solls; Kennenlernen leicht ohne Frist; Nacken zählt nicht vor dem Bouldertag', () => {
  const pr = { belastung: [{ bereich: 'zug', rolle: 'ziehen', haupt: true, stufe: { leicht: 'leicht', regulaer: 'regulaer', hoch: 'hoch' } },
    { bereich: 'finger_griff', rolle: 'halten', haupt: false, stufe: { leicht: 'leicht', regulaer: 'regulaer', hoch: 'regulaer' } }] }
  const u = s3({ id: 'UEB-000341', pr })
  const kat = new Map([[u.id, u]])
  const ev = (soll) => C.belastungsereignisse({ einheiten: [{ id: 'e', begonnen_am: '2026-12-15T18:00:00+01:00', beendet_am: '2026-12-15T18:30:00+01:00', uebungen: [{ id: 'x', uebung_id: u.id, soll, saetze: 1, antwort: 'erledigt' }] }], katalog: kat, jetzt: '2026-12-16T18:00:00+01:00', zone: ZONE })
  assert.deepEqual(ev({ stufe: 'hoch' }).map(e => [e.bereiche, e.klasse, e.stunden]).sort(), [[['finger_griff'], 'regulaer', 48], [['zug'], 'hoch', 72]])
  assert.deepEqual(ev({ stufe: 'regulaer' }).map(e => [e.bereiche, e.stunden]), [[['finger_griff', 'zug'], 48]])
  assert.deepEqual(ev({ stufe: 'leicht' }), [], 'leicht: kein Stundenwert')
  assert.deepEqual(ev({}).map(e => e.klasse), ['regulaer'], 'ohne Stufe (Einheiten vor 3e): regulär')
  // Nacken: Halsübung am Vortag des Bouldertermins möglich, Schulterübung nicht
  const nacken = uebung('UEB-000342', { grund_id: 'GRU-342', primaer: ['hals'] }), schulter = uebung('UEB-000343', { grund_id: 'GRU-343', primaer: ['schulter_mitte'] })
  assert.deepEqual(nacken.coach.bereiche, ['nacken'])
  assert.deepEqual(ids(plan([nacken, schulter], { sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-17', status: 'geplant' }] })), ['UEB-000342'])
})

test('3e: Intervall und je Seite in Vorgabe und Zeitrechnung', () => {
  const dosierung = { messgroesse: 'haltezeit_s', je_seite: true, einstieg: 'leicht', stufen: { leicht: { saetze: [3, 4], bereich: [7, 7], pause_s: 180 }, regulaer: { saetze: [4, 5], bereich: [7, 7], pause_s: 180 }, hoch: null },
    intervall: { wiederholungen: [6, 6], entlastung_s: 3 } }
  const u = uebung('UEB-000351', { grund_id: 'GRU-351', art: 'Halteübung', belastungsart: 'Statisch', primaer: ['fingerbeuger_tief'], pr: { klasse: 'halten', dosierung } })
  assert.deepEqual(C.sollAusStufe(u.coach.dosierung, 'regulaer'), { stufe: 'regulaer', saetze: 4, dauer_s: 7, pause_s: 180, intervall: { haenge: 6, entlastung_s: 3 }, seitenweise: true })
  // Kennenlernen: ein Satz mit 6 Hängen à 7 s und 3 s Entlastung je Seite: 60 s Einrichten + 2 × 60 s → 3 min
  const b = blockVon(plan([u], { ziele: [ziel('bouldern')] }), 'UEB-000351')
  assert.deepEqual(b.soll, { stufe: 'leicht', saetze: 1, dauer_s: 7, intervall: { haenge: 6, entlastung_s: 3 }, seitenweise: true }); assert.equal(b.minuten, 3)
  assert.equal(C.blockMinuten({ saetze: 4, dauer_s: 7, pause_s: 180, intervall: { haenge: 6, entlastung_s: 3 } }), 14, '60 + 4 × (6 × 7 + 5 × 3) + 3 × 180 s: die Satzpause ersetzt die letzte Entlastung')
  assert.equal(C.blockMinuten({ saetze: 1, dauer_s: 5, intervall: { haenge: 6, entlastung_s: 6 } }), 2, '60 + 6 × 5 + 5 × 6 s (früher 60 + 6 × 11 s = 3 min)')
  assert.equal(C.blockMinuten({ saetze: 2, wiederholungen: 8, pause_s: 120, seitenweise: true }), 6, 'je Seite doppelt: 60 + 2 × 64 + 120 s = 308 s')
})

test('3e: Pausenvergleich nur in der Vergleichsgruppe des Katalogs, nicht über die ganze Grundübung', () => {
  const g = (id, gruppe) => uebung(id, { grund_id: 'GRU-360', primaer: ['latissimus'], pr: { gruppe } })
  const A = g('UEB-000361', 'VG-A'), B = g('UEB-000362', 'VG-A'), Cc = g('UEB-000363', 'VG-A'), D = g('UEB-000364', 'VG-D'), E = g('UEB-000365', 'VG-D')
  const reg = { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 }
  const boulder = (id, tag) => ({ id, art: 'bouldern', datum: tag, ende: tag + 'T12:00:00+01:00', intensitaet: 'regulaer', status: 'stattgefunden' })
  const sporttage = [boulder('b0', '2026-12-14'), boulder('b1', '2026-12-07'), boulder('b2', '2026-11-30'), boulder('b3', '2026-11-23'), boulder('b4', '2026-11-16'), boulder('b5', '2026-11-09')]
  const einheiten = [
    // Je eine frühere Bestätigung derselben Vorgabe außerhalb des Rückblicks von 180 Tagen: erst danach zählt eine Ausführung als
    // Routine (12, Abschnitt 3: der erste Einstieg scheidet aus); D und E mit ihrer Vorgabe ebenso.
    ein('v1', '2026-05-11T18:00:00+01:00', A, reg), ein('v2', '2026-05-12T18:00:00+01:00', B, reg), ein('v3', '2026-05-13T18:00:00+01:00', Cc, reg),
    ein('v4', '2026-05-14T18:00:00+01:00', D, reg), ein('v5', '2026-05-15T18:00:00+01:00', E, reg),
    ein('e1', '2026-12-09T18:00:00+01:00', A, reg), ein('e2', '2026-12-02T18:00:00+01:00', B, reg), ein('e3', '2026-11-25T18:00:00+01:00', Cc, reg),
    ein('e4', '2026-11-18T18:00:00+01:00', D, reg, 'zu_schwer'), ein('e5', '2026-11-11T18:00:00+01:00', E, reg, 'zu_schwer')]
  const r = plan([A, B, Cc, D, E], { sporttage, einheiten, verfuegbar: ['UEB-000361'] })
  const v = blockVon(r, 'UEB-000361').verlauf
  assert.ok(v?.gruppe, JSON.stringify(r.einheit?.uebungen))
  assert.deepEqual([v.gruppe.anzahl, v.gruppe.bestaetigt, v.gruppe.zu_schwer], [3, 3, 0], 'D und E (andere Gruppe derselben Grundübung) zählen nicht')
})

test('3e nach der Prüfung: Stufenangebot nur mit Abstand zum Termin, nicht nach Ablehnung; Abbruch und „Zu schwer“ wieder leicht', () => {
  const u = s3({ id: 'UEB-000371' })
  const leicht = { stufe: 'leicht', saetze: 1, wiederholungen: 5 }
  const vertraut = [ein('a', '2026-12-13T18:00:00+01:00', u, leicht)]
  // Bouldern übermorgen 18 Uhr, jetzt 23 Uhr: 43 h. Leicht passt (0 h), die Stufe regulär (48 h, 4 h Spielraum) wird nicht angeboten.
  const termin = [{ id: 's', art: 'bouldern', datum: '2026-12-18', beginn: '2026-12-18T18:00:00+01:00', status: 'geplant' }]
  const b = blockVon(plan([u], { einheiten: vertraut, sporttage: termin, jetzt: '2026-12-16T23:00:00+01:00' }), 'UEB-000371')
  assert.equal(b.art, 'vertraut'); assert.equal(b.angebot, undefined)
  assert.equal(blockVon(plan([u], { einheiten: vertraut, jetzt: '2026-12-16T20:00:00+01:00' }), 'UEB-000371').angebot_art, 'stufe', 'ohne Termin angeboten')
  // Abgelehnt: bis zum nächsten Termin nicht erneut
  const abgelehnt = [ein('a', '2026-12-13T18:00:00+01:00', u, leicht)]
  abgelehnt[0].uebungen[0].angebot = { von: [5], zu: [8, 8], angenommen: false }
  assert.equal(blockVon(plan([u], { einheiten: abgelehnt }), 'UEB-000371').angebot, undefined)
  // Begonnen und nach einem von zwei Sätzen ohne Rückmeldung abgebrochen, Stufe regulär nie bestätigt: wieder leicht
  const ab = [ein('a', '2026-12-13T18:00:00+01:00', u, { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 }, null)]
  ab[0].uebungen[0].saetze = 1
  assert.equal(blockVon(plan([u], { einheiten: ab }), 'UEB-000371').art, 'rueckkehr')
  // Alle geplanten Sätze eingetragen, nur die Antwort fehlt: dieselbe Vorgabe, kein Schritt
  ab[0].uebungen[0].saetze = 2
  const ganz = blockVon(plan([u], { einheiten: ab }), 'UEB-000371')
  assert.equal(ganz.art, 'wieder'); assert.equal(ganz.soll.wiederholungen, 8); assert.equal(ganz.angebot, undefined)
  // „Zu schwer“ in regulär trotz bestätigter leichterer regulärer Vorgabe: Stufe leicht (dosierung.rueckkehr)
  const r = (w) => ({ stufe: 'regulaer', saetze: 2, wiederholungen: w, pause_s: 120 })
  const schwer = [ein('a', '2026-12-10T18:00:00+01:00', u, r(10)), ein('b', '2026-12-13T18:00:00+01:00', u, r(11), 'zu_schwer')]
  assert.deepEqual(blockVon(plan([u], { einheiten: schwer }), 'UEB-000371').soll, { stufe: 'leicht', saetze: 1, wiederholungen: 5 })
})

test('3e nach der Prüfung: Schritt nur bei Messgröße Wiederholungen; A-VORSTUFE und A-FINGER aus Verlauf und Profil', () => {
  const halten = C.coachMerkmale(geprueft({ id: 'UEB-000381', art: 'Kraft', muskeln: { primaer: ['bauch'] }, umgebung: {} }, { klasse: 'halten' }))
  assert.equal(halten.schritt, false); assert.equal(halten.dynamisch, false)
  const d = geprueft({ id: 'UEB-000382', art: 'Kraft', muskeln: { primaer: ['latissimus'] }, umgebung: {} })
  d.sicherheit.einsatz.klasse = 'kontrolle'
  const k = C.coachMerkmale(d)
  assert.equal(k.schritt, true, 'Kontrolle mit Wiederholungen: Schritt ja'); assert.equal(k.dynamisch, false, 'kein gemeinsamer Vergleich')
  // A-VORSTUFE: bestätigt, aber ohne leichtere bestätigte Ausführung derselben Grundübung nicht automatisch
  const schwer = uebung('UEB-000383', { grund_id: 'GRU-383', level: 4, pr: { auflagen: ['A-VORSTUFE'] } })
  const leichter = uebung('UEB-000384', { grund_id: 'GRU-383', level: 2 })
  const p = { bouldern: true, auflagen: ['A-VORSTUFE'] }
  const r = plan([schwer], { profil: p })
  assert.equal(r.art, 'KEIN_BAUSTEIN'); assert.equal(r.ausgeschlossen.vorstufe.anzahl, 1)
  const mit = plan([schwer, leichter], { profil: p, verfuegbar: ['UEB-000383'], einheiten: [ein('l', '2026-12-10T18:00:00+01:00', leichter, { stufe: 'regulaer', saetze: 2, wiederholungen: 8 })] })
  assert.deepEqual(ids(mit), ['UEB-000383'])
  // A-FINGER nur mit Bouldern im Profil
  const f = uebung('UEB-000385', { grund_id: 'GRU-385', primaer: ['fingerbeuger_tief'], pr: { auflagen: ['A-FINGER'] } })
  assert.equal(plan([f], { profil: { bouldern: false, auflagen: ['A-FINGER'] } }).ausgeschlossen.vorstufe.anzahl, 1)
  assert.deepEqual(ids(plan([f], { profil: { bouldern: true, auflagen: ['A-FINGER'] }, ziele: [ziel('bouldern')] })), ['UEB-000385'])
})

// ---------- Code-Review (Etappe 7): Befunde C1–C10 ----------

test('Review C1: nach abgelehntem Schritt oder abgelehntem Stufenangebot ohne neue Stufe bleibt der Coach benutzbar', () => {
  const u = s3({ id: 'UEB-000391' })
  const reg = (w) => ({ stufe: 'regulaer', saetze: 2, wiederholungen: w, pause_s: 120 })
  const folge = (w, angebot) => {
    const h = [ein('a', '2026-12-08T18:00:00+01:00', u, reg(w), 'zu_einfach'), ein('b', '2026-12-10T18:00:00+01:00', u, reg(w), 'zu_einfach'), ein('c', '2026-12-12T18:00:00+01:00', u, reg(w))]
    h[2].uebungen[0].angebot = angebot
    return h
  }
  // Schritt [9, 8] angeboten, ohne Haken gestartet und erledigt: danach beginnt die Folge neu, es gibt keinen Schritt und keine Stufe
  const b = blockVon(plan([u], { einheiten: folge(8, { uebung_id: u.id, von: [8, 8], zu: [9, 8], art: 'schritt', angenommen: false }) }), 'UEB-000391')
  assert.equal(b.art, 'vertraut'); assert.deepEqual(b.vorgabe, [8, 8]); assert.equal(b.angebot, undefined)
  // Stufe hoch angeboten und abgelehnt: ohne neues Signal keine neue Stufe, trotzdem ein Vorschlag
  const r = plan([u], { einheiten: folge(12, { uebung_id: u.id, von: [12, 12], zu: [6, 6, 6], art: 'stufe', angenommen: false }), profil: { bouldern: true, erfahrung: 'erfahren' } })
  assert.equal(r.art, 'VORSCHLAG'); assert.deepEqual(blockVon(r, 'UEB-000391').vorgabe, [12, 12])
  assert.equal(C.vorgabeListe(null), null); assert.equal(C.vorgabeListe(undefined), null)
})

test('Review C2: der Verlauf bei ähnlichem Abstand wächst nicht mit dem Quadrat des Verlaufs', () => {
  const kat = ['latissimus', 'bizeps', 'trizeps', 'brust'].map((m, i) => uebung('UEB-00093' + i, { grund_id: 'GRU-930', primaer: [m] }))
  const einheiten = []
  const jetztMs = Date.parse('2026-12-16T17:00:00Z')
  for (let t = 400; t >= 3; t--) einheiten.push(einheit('e' + t, new Date(jetztMs - t * 86400000).toISOString(),
    Array.from({ length: 16 }, (_, j) => ({ id: kat[(t + j) % 4].id, soll: { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 } }))))
  const t0 = performance.now()
  const r = plan(kat, { einheiten, minuten: 90, jetzt: new Date(jetztMs).toISOString() })
  const dauer = performance.now() - t0
  assert.equal(r.art, 'VORSCHLAG')
  // 6.400 Einträge: vorher rund 20 s, jetzt unter 100 ms; die Grenze lässt Platz für langsame Rechner.
  assert.ok(dauer < 2000, `${dauer.toFixed(0)} ms`)
})

test('Review C3: nach unbestätigter Rückkehr bleibt es bei Stufe leicht; die Terminprüfung rechnet mit der geplanten Stufe', () => {
  const u = s3({ id: 'UEB-000392' })
  const reg = { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 }
  const leicht = { stufe: 'leicht', saetze: 1, wiederholungen: 5 }
  // Regulär bestätigt am 15.11., nach mehr als 14 Tagen am 11.12. Rückkehr in leicht mit Sätzen, ohne Rückmeldung
  const offen = [ein('a', '2026-11-15T18:00:00+01:00', u, reg), ein('b', '2026-12-11T18:00:00+01:00', u, leicht, null)]
  // Bouldern am 18.12. um 10 Uhr, Anfrage am 16.12. um 18 Uhr: 40 h. Vorher: regulär (48 h) vorgeschlagen.
  const termin = [{ id: 's', art: 'bouldern', datum: '2026-12-18', beginn: '2026-12-18T10:00:00+01:00', status: 'geplant' }]
  const b = blockVon(plan([u], { einheiten: offen, sporttage: termin }), 'UEB-000392')
  assert.equal(b.art, 'wieder'); assert.deepEqual(b.soll, leicht)
  assert.deepEqual(blockVon(plan([u], { einheiten: offen }), 'UEB-000392').soll, leicht, 'die alte Vorgabe gilt erst nach einer bestätigten leichten Ausführung')
  // Rückkehr bestätigt: vertraut leicht, das Stufenangebot regulär nur mit Abstand zum Termin
  const best = [ein('a', '2026-11-15T18:00:00+01:00', u, reg), ein('b', '2026-12-11T18:00:00+01:00', u, leicht)]
  const v = blockVon(plan([u], { einheiten: best }), 'UEB-000392')
  assert.equal(v.art, 'vertraut'); assert.deepEqual(v.soll, leicht); assert.equal(v.angebot_art, 'stufe')
  assert.equal(blockVon(plan([u], { einheiten: best, sporttage: termin }), 'UEB-000392').angebot, undefined)
  // Ohne Rückkehr (zuletzt regulär bestätigt, danach regulär ohne Rückmeldung) 40 h vor dem Termin: kein Baustein, Grund Termin
  const ohne = [ein('a', '2026-12-08T18:00:00+01:00', u, reg), ein('b', '2026-12-12T18:00:00+01:00', u, reg, null)]
  const k = plan([u], { einheiten: ohne, sporttage: termin })
  assert.ok(k.art !== 'VORSCHLAG' || blockVon(k, 'UEB-000392')?.stufe === 'leicht', JSON.stringify(k.einheit?.uebungen))
})

test('Review C4: der Coach liest in App und Server denselben Zeitraum des Verlaufs', () => {
  const zeilen = {
    einheit: [{ id: 'alt', daten: { quelle: 'frei', begonnen_am: '2025-11-01T18:00:00+01:00', beendet_am: '2025-11-01T18:30:00+01:00' } },
      { id: 'neu', daten: { quelle: 'frei', begonnen_am: '2026-12-01T18:00:00+01:00', beendet_am: '2026-12-01T18:30:00+01:00' } }],
    sporttag: [{ id: 's1', daten: { art: 'bouldern', datum: '2025-11-01', status: 'stattgefunden' } }, { id: 's2', daten: { art: 'bouldern', datum: '2026-12-01', status: 'stattgefunden' } }],
    test_ergebnis: [{ id: 't1', daten: { test: 'aufstehen_30s', gemessen_am: '2025-11-01T18:00:00+01:00' } }]
  }
  const e = C.eingabeAusZeilen(zeilen, { uebungen: [], verfuegbar: [], version: '1', jetzt: '2026-12-16T18:00:00+01:00', zone: ZONE, anfrage: { aktion: 'vorschlag' } })
  assert.equal(C.VERLAUF_TAGE, 400)
  assert.deepEqual(e.einheiten.map(x => x.id), ['neu']); assert.deepEqual(e.sporttage.map(x => x.id), ['s2']); assert.deepEqual(e.tests, [])
})

test('Review C5: die Zeit der Rückmeldung begrenzt eine offene Einheit, eine spätere Korrektur verlängert die Frist nicht', () => {
  const zug = zugU()
  const zeilen = (rmZeit, satzZeit) => ({
    einheit: [{ id: 'e', daten: { quelle: 'frei', begonnen_am: '2026-12-14T18:00:00+01:00', beendet_am: null } }],
    einheit_uebung: [{ id: 'u', daten: { einheit_id: 'e', uebung_id: zug.id, soll: { saetze: 2, wiederholungen: 6 }, reihenfolge: 0 } }],
    satz: satzZeit ? [{ id: 's', daten: { einheit_uebung_id: 'u', erledigt_am: satzZeit } }] : [],
    rueckmeldung: [{ id: 'u', geaendert_geraet: rmZeit, daten: { wert: 'erledigt' } }]
  })
  const kat = new Map([[zug.id, zug]])
  const ende = (z) => C.endgrenze(C.belastungsereignisse({ einheiten: C.verlaufAusZeilen(z), katalog: kat, jetzt: '2026-12-16T20:00:00+01:00', zone: ZONE })[0])
  assert.equal(ende(zeilen('2026-12-14T18:20:00+01:00')), Date.parse('2026-12-14T18:20:00+01:00'), '„Erledigt“ ohne Satz: Zeit der Rückmeldung')
  assert.equal(ende(zeilen('2026-12-15T10:00:00+01:00')), Date.parse('2026-12-15T00:00:00+01:00'), 'Korrektur am Folgetag: höchstens bis zum Beginn des Folgetags')
  assert.equal(ende(zeilen('2026-12-15T10:00:00+01:00', '2026-12-15T00:30:00+01:00')), Date.parse('2026-12-15T00:30:00+01:00'), 'ein Satz nach Mitternacht zählt')
  assert.equal(ende(zeilen(null)), Date.parse('2026-12-15T00:00:00+01:00'), 'ohne Zeit: Beginn des Folgetags')
})

test('Review C6: gleiche Vorgabe am selben Tag: „Zu schwer“ geht vor, ein Termin ohne Rückmeldung löscht nichts', () => {
  const s = { saetze: 2, wiederholungen: 8 }
  const t = (antwort, tag = '2026-12-14', angebot) => ({ tag, soll: s, antwort, angebot })
  assert.equal(C.stand([t('erledigt', '2026-12-10'), t('zu_schwer'), t(null)]).offen_schwer, true)
  assert.equal(C.stand([t('zu_schwer', '2026-12-12'), t('zu_schwer'), t(null)]).zurueckgestellt, true)
  assert.equal(C.stand([t('erledigt', '2026-12-10'), t('erledigt'), t('zu_schwer')]).offen_schwer, true, 'auch in umgekehrter Folge')
  const abgelehnt = { von: [8, 8], zu: [9, 8], angenommen: false }
  const st = C.stand([t('zu_einfach', '2026-12-08'), t('zu_einfach', '2026-12-10'), t('erledigt', '2026-12-14', abgelehnt), t(null, '2026-12-14')])
  assert.equal(st.angebot, null, 'die Ablehnung bleibt beim Zusammenlegen erhalten')
})

test('Review C7: Schreibweisen derselben Zone ergeben dieselbe Zeit; ungültige Zonen bleiben ungültig', () => {
  assert.deepEqual(C.lokal('2026-12-16T17:00:00Z', 'eUrOpE/BeRlIn'), C.lokal('2026-12-16T17:00:00Z', 'Europe/Berlin'))
  for (let i = 0; i < 600; i++) C.zoneGueltig((i % 2 ? '+' : '-') + String(Math.floor(i / 60) % 24).padStart(2, '0') + ':' + String(i % 60).padStart(2, '0'))
  assert.equal(C.zoneGueltig('Mars/Olymp'), false)
  assert.equal(C.lokal('2026-12-16T17:00:00Z', 'Europe/Berlin').stunde, 18)
})

test('Review C8: der Grundtest braucht kein Ziel, ein Vorschlag schon', () => {
  const u = s3({ id: 'UEB-000393' })
  const r = plan([u], { ziele: [], aktion: 'test' })
  assert.equal(r.art, 'TEST'); assert.ok(r.aufgaben.every(a => a.moeglich))
  assert.equal(plan([u], { ziele: [] }).art, 'ZIEL_ERFRAGEN')
})

test('Review C10: Routine nur mit vorher bestätigter Vorgabe; erster Einstieg, Erleichterung und angenommenes Angebot zählen nicht', () => {
  const g = (id) => uebung(id, { grund_id: 'GRU-395', primaer: ['latissimus'], pr: { gruppe: 'VG-395' } })
  const A = g('UEB-000395'), B = g('UEB-000396')
  const reg = { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 }
  const boulder = (id, tag) => ({ id, art: 'bouldern', datum: tag, ende: tag + 'T12:00:00+01:00', intensitaet: 'regulaer', status: 'stattgefunden' })
  const sporttage = ['2026-12-14', '2026-12-07', '2026-11-30', '2026-11-23'].map((d, i) => boulder('b' + i, d))
  // A heute vertraut; B dreimal im selben Fenster, aber jedes Mal ohne vorher bestätigte Vorgabe (erste Ausführung, dann jeweils eine andere)
  const r2 = (w) => ({ ...reg, wiederholungen: w })
  const einheiten = [ein('a0', '2026-05-10T18:00:00+01:00', A, reg), ein('a1', '2026-12-09T18:00:00+01:00', A, reg),
    ein('x1', '2026-12-02T18:00:00+01:00', B, r2(8)), ein('x2', '2026-11-25T18:00:00+01:00', B, r2(9)), ein('x3', '2026-11-18T18:00:00+01:00', B, r2(10))]
  einheiten.sort((p, q) => Date.parse(p.begonnen_am) - Date.parse(q.begonnen_am))
  const v = blockVon(plan([A, B], { sporttage, einheiten, verfuegbar: [A.id] }), A.id).verlauf
  assert.ok(v, 'die exakte frühere Antwort von A erscheint')
  assert.equal(v.gruppe, null, 'B zählt nicht als Routine, die Gruppe hat keine drei Routineaufgaben')
})
