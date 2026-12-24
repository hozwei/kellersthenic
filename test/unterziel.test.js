// Unterziele (Fachkonzept 17_Unterziel): höchstens eines aktiv, Reihenfolge und Abhaken, Zielwerte aus den Sätzen, der Weg in Strängen, ein Block
// je Einheit neben dem Hauptziel, Prüfsatz, Erhalten; die Daten der Fertigkeiten gegen den mitgelieferten Katalog. Ohne Datenbank.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as C from '../gemeinsam/coach/index.js'
import { zielniveau } from '../gemeinsam/coach/aufbau.js'

const ZONE = 'Europe/Berlin', DATEI = new URL('../katalog/Katalog.json', import.meta.url), ohneKatalog = !existsSync(DATEI) && 'katalog/ fehlt'
const T1 = '2026-12-01T10:00:00Z', T2 = '2026-12-02T10:00:00Z', T3 = '2026-12-03T10:00:00Z', JETZT = '2026-12-16T17:00:00.000Z'
const uz = (id, rang, mehr = {}) => ({ id, uebung_id: 'UEB-000043', name: 'Klimmzug', wiederholungen: 10, dauer_s: null, last_kg: null, rang, aktiviert_am: null, geschafft_am: null, koennen: {}, ...mehr })
const mit = (liste, aenderungen) => liste.map(u => ({ ...u, ...aenderungen.find(a => a.id === u.id)?.felder }))

test('Höchstens eines ist aktiv: das zuletzt aktivierte, auch wenn zwei Geräte ohne Netz verschiedene aktiviert haben', () => {
  const liste = [uz('a', 1, { aktiviert_am: T1 }), uz('b', 2, { aktiviert_am: T3 }), uz('c', 3, { aktiviert_am: T2 })]
  assert.equal(C.aktivesUnterziel(liste).id, 'b')
  assert.equal(C.aktivesUnterziel([...liste].reverse()).id, 'b', 'unabhängig von der Reihenfolge der Zeilen')
  const gleich = [uz('a', 1, { aktiviert_am: T1 }), uz('b', 2, { aktiviert_am: T1 })]
  assert.equal(C.aktivesUnterziel(gleich).id, C.aktivesUnterziel([...gleich].reverse()).id)
  assert.equal(C.aktivesUnterziel([uz('a', 1)]), null)
  // Aktivieren fasst nur die eine Zeile an; „keines“ leert alle, sonst käme ein älteres zurück
  assert.deepEqual(C.aktivieren(liste, 'a', JETZT), [{ id: 'a', felder: { aktiviert_am: JETZT } }])
  assert.deepEqual(C.aktivieren(liste, 'b', JETZT), [], 'schon aktiv')
  // Das andere Gerät ging zehn Minuten vor: Der neue Wechsel gilt trotzdem
  const vor = [uz('a', 1, { aktiviert_am: '2026-12-16T17:10:00.000Z' }), uz('b', 2)]
  assert.equal(C.aktivesUnterziel(mit(vor, C.aktivieren(vor, 'b', JETZT))).id, 'b')
  assert.equal(C.aktivesUnterziel(mit(liste, C.aktivieren(liste, null, JETZT))), null)
})

test('Abhaken macht das nächste der Liste aktiv, nach dem letzten wieder das erste offene; ein ruhendes abhaken ändert das aktive nicht', () => {
  const liste = [uz('a', 1, { geschafft_am: T1 }), uz('b', 2), uz('c', 3, { aktiviert_am: T1 }), uz('d', 4)]
  let r = C.abhaken(liste, 'c', JETZT), neu = mit(liste, r.aenderungen)
  assert.equal(r.naechstes.id, 'd'); assert.equal(C.aktivesUnterziel(neu).id, 'd'); assert.equal(neu[2].geschafft_am, JETZT)
  r = C.abhaken(neu, 'd', JETZT); neu = mit(neu, r.aenderungen)
  assert.equal(C.aktivesUnterziel(neu).id, 'b', 'das geschaffte erste wird übersprungen')
  r = C.abhaken(neu, 'b', JETZT); assert.equal(r.naechstes, null); assert.equal(C.aktivesUnterziel(mit(neu, r.aenderungen)), null)
  assert.equal(C.abhaken(liste, 'd', JETZT).naechstes, null); assert.equal(C.aktivesUnterziel(mit(liste, C.abhaken(liste, 'd', JETZT).aenderungen)).id, 'c')
  assert.deepEqual(C.offeneUnterziele(liste).map(u => u.id), ['b', 'c', 'd'])
})

const satz = (nr, w, mehr = {}) => ({ nr, wiederholungen: w, dauer_s: null, ...mehr }), halte = (nr, s, seite) => ({ nr, wiederholungen: null, dauer_s: s, ...(seite ? { seite } : {}) })
test('Zielwert aus den eingetragenen Sätzen: am Stück, mehrere Sätze, schwächere Seite, Gewicht; „Zu schwer“ zählt nicht', () => {
  const u = (eingetragen, antwort = 'erledigt', soll = {}) => ({ uebung_id: 'x', antwort, soll, eingetragen }), am = { wiederholungen: 10 }
  assert.equal(C.terminWert(u([satz(1, 10), satz(2, 7)]), am), 10)
  assert.equal(C.terminWert(u([satz(1, 10), satz(2, 7)]), { ...am, saetze: 2 }), 7, 'zwei Sätze: das schafft der zweite')
  assert.equal(C.terminWert(u([satz(1, 10)], 'zu_schwer'), am), 0)
  assert.equal(C.terminWert(u([satz(1, 10)], null), am), 10, 'ohne Rückmeldung zählt, was dasteht')
  assert.equal(C.terminWert(u([halte(1, 50, 'links'), halte(1, 41, 'rechts')]), { dauer_s: 45, je_seite: true }), 41)
  assert.equal(C.terminWert(u([halte(1, 50, 'links')]), { dauer_s: 45, je_seite: true }), 0, 'eine Seite allein reicht nicht')
  assert.equal(C.terminWert(u([satz(1, 8, { last_kg: 30 }), satz(2, 5, { last_kg: 40 })]), { wiederholungen: 5, last_kg: 40 }), 5)
  // Nur „Erledigt“ getippt: Der Plan gilt als bestätigt
  assert.equal(C.terminWert(u([], 'erledigt', { saetze: 3, dauer_s: 20 }), { dauer_s: 20, saetze: 3 }), 20)
  assert.equal(C.terminWert(u([], null, { saetze: 3, dauer_s: 20 }), { dauer_s: 20 }), 0)
  const b = C.bester(['x'], { dauer_s: 20, saetze: 3 }, [{ begonnen_am: T1, uebungen: [u([halte(1, 25), halte(2, 15)])] }])
  assert.deepEqual(b, { wert: 0, satz: 25, am: T1 }); assert.equal(C.erfuellt(b, { dauer_s: 20, saetze: 3 }), false)
})

test('Name mit Zielwert', () => {
  assert.equal(C.unterzielName(uz('a', 1)), '10 × Klimmzug')
  assert.equal(C.unterzielName(uz('a', 1, { wiederholungen: 1 })), 'Klimmzug')
  assert.equal(C.unterzielName({ uebung_id: 'UEB-001033-A01', name: 'Human Flag', dauer_s: 5 }), 'Human Flag')
  assert.equal(C.unterzielName({ uebung_id: 'UEB-001033-A01', name: 'Human Flag', dauer_s: 10 }), 'Human Flag, 10 s')
  assert.equal(C.unterzielName({ uebung_id: 'UEB-000810', name: 'Bankdrücken', wiederholungen: 5, last_kg: 62.5 }), '5 × Bankdrücken (62,5 kg)')
  assert.equal(C.unterzielName({ uebung_id: 'x', name: 'Crosstrainer', dauer_s: 1800 }), 'Crosstrainer, 30 min')
})

// ---- Mit dem mitgelieferten Katalog ----
let kat = null
function katalog() {
  if (kat) return kat
  const roh = JSON.parse(readFileSync(DATEI, 'utf8'))
  const zeilen = roh.map(d => ({ id: d.id, name: d.name, grund_id: d.ordnung?.grund_id, grunduebung: d.ordnung?.grunduebung, level: d.level, muskeln_primaer: d.muskeln?.primaer || [], muskeln_sekundaer: d.muskeln?.sekundaer || [],
    animation: null, waehlbar: d.ordnung?.liste === 'Auswahl', coach: C.coachMerkmale(d) }))
  const l = C.leichtereStufen(zeilen)
  for (const u of zeilen) u.coach.leichter = l.get(u.id) || []
  return (kat = { roh: new Map(roh.map(d => [d.id, d])), zeilen, je: new Map(zeilen.map(u => [u.id, u])), da: roh.filter(d => d.ordnung?.liste === 'Auswahl' && ['keller', 'garten'].some(o => !/Gerät fehlt|Gesperrt|Nicht vorgesehen/.test(d.umgebung[o] || ''))).map(d => d.id) })
}
const AUFLAGEN = ['A-VORSTUFE', 'A-HILFE', 'A-ANLEITUNG', 'A-ABLAGE', 'A-FIXPUNKT']
const ziel = (art, rang = 1) => ({ id: 'z' + rang, art, rang, aktiv: true })
const plan = (mehr = {}) => C.entscheide({ jetzt: JETZT, zone: ZONE, aktion: 'vorschlag', minuten: 30, profil: { bouldern: true, erfahrung: 'etwas', auflagen: AUFLAGEN }, ziele: [ziel('bouldern')], unterziele: [], sporttage: [], einheiten: [], tests: [],
  zustand: C.zustandAusZeilen([]), katalog: { version: '1.42', uebungen: katalog().zeilen }, verfuegbar: katalog().da, ...mehr })
const FLAGGE = { id: 'u1', uebung_id: 'UEB-001033-A01', name: 'Human Flag', wiederholungen: null, dauer_s: 5, last_kg: null, rang: 1, aktiviert_am: T1, geschafft_am: null, koennen: {} }
const block = (r) => r.einheit?.uebungen.filter(b => b.unterziel) || []
const weg = (u, mehr = {}) => plan({ aktion: 'verlauf', minuten: null, unterziel_wege: true, unterziele: [u], ...mehr }).wege[u.id]
const strang = (w, id) => w.straenge.find(s => s.id === id)
const ein = (beginn, uebungen) => ({ id: 'e' + beginn, quelle: 'coach', begonnen_am: beginn, beendet_am: new Date(Date.parse(beginn) + 18e5).toISOString(),
  uebungen: uebungen.map(([id, soll, mehr = {}], i) => ({ id: `e${beginn}-${i}`, uebung_id: id, soll, saetze: soll.saetze || 1, antwort: 'erledigt', angebot: null, letzter_satz: null, ...mehr })) })
/** n Einheiten im Abstand von zwei bis drei Tagen nach den eigenen Vorschlägen; alles „Erledigt“. */
function verlauf(n, mehr, antwort = () => ({})) {
  const einheiten = [], plaene = []
  for (let i = 0, t = Date.parse('2026-09-07T16:00:00Z'); i < n; i++, t += [2, 2, 3][i % 3] * 864e5) {
    const r = plan({ einheiten, jetzt: new Date(t).toISOString(), ...mehr })
    plaene.push(r)
    if (r.art === 'VORSCHLAG') einheiten.push(ein(new Date(t).toISOString(), r.einheit.uebungen.map(b => [b.uebung_id, b.angebot_vorgewaehlt ? b.angebot_soll : b.soll, { ...(b.unterziel ? { unterziel: b.unterziel.id } : {}), ...(b.unterziel?.probe ? { probe: true } : {}), ...antwort(b, i) }])))
  }
  return { plaene, einheiten }
}

test('Fertigkeiten: jede Übung steht im Katalog, die Messgröße passt, jede Marke hat eine Quelle, und kein freigegebener Schritt steht hinter einem gesperrten', { skip: ohneKatalog }, () => {
  const { roh } = katalog(), ids = new Set()
  const d = JSON.parse(readFileSync(new URL('../web/sprachen/de.json', import.meta.url), 'utf8'))
  for (const f of C.FERTIGKEITEN) {
    assert.ok(!ids.has(f.id) && !ids.has(f.uebung), f.id); ids.add(f.id); ids.add(f.uebung)
    if (f.form) { assert.ok(f.form[0] <= roh.get(f.uebung).stufen.length, f.id); assert.ok(d['unterziel.form.' + f.form[1]], f.id) }
    for (const h of f.hinweise || []) assert.ok(d['unterziel.hinweis.' + h], h)
    for (const z of f.ziel_stufen) assert.ok(d['unterziel.stufe.' + z.id], z.id)
    assert.ok(roh.has(f.uebung), f.id); assert.ok(d['unterziel.fertigkeit.' + f.id], 'Name: ' + f.id)
    for (const s of f.straenge) {
      assert.ok(d['unterziel.strang.' + s.id], 'Strang: ' + s.id)
      for (const [a, n] of Object.entries(s.ab || {})) assert.ok(n >= 1 && n <= f.straenge.find(x => x.id === a).schritte.length, f.id + '/' + s.id)
      let gesperrt = false
      for (const x of s.schritte) for (const id of x.uebungen) {
        const u = roh.get(id), o = `${f.id}/${s.id}/${id}`, dos = u?.dosierung, nein = u?.sicherheit?.pruefung === 'NICHT_FREIGEGEBEN'
        assert.equal(u?.ordnung?.liste, 'Auswahl', o); assert.ok(x.quelle.length && x.beleg, o); assert.ok(!gesperrt || nein, o); gesperrt ||= nein
        const form = x.form?.[id]
        if (form) { assert.ok(form[0] >= 1 && form[0] <= u.stufen.length, o + ' Stufe'); assert.ok(d['unterziel.form.' + form[1]], o + ' ' + form[1]) }
        for (const q of x.quelle) assert.ok(q === 'KATALOG' || C.FERTIGKEIT_QUELLEN[q]?.url.startsWith('https://'), o + ' ' + q)
        if (!dos) continue
        const k = x.kriterium_je?.[id] ?? x.kriterium
        assert.equal(dos.messgroesse === 'haltezeit_s', k.dauer_s != null, o); assert.equal(!!dos.je_seite, !!k.je_seite, o)
        // Nie mehr als das Doppelte des Geplanten, bei mehreren Sätzen gar nicht darüber
        const oben = dos.stufen.regulaer.bereich[1], w = k.dauer_s ?? k.wiederholungen
        assert.ok(w <= oben * ((k.saetze || 1) > 1 ? 1 : 2), `${o}: ${w} bei ${oben}`)
        // Über der normalen Stufe hilft nur ein Prüfsatz: Dehnen, Mobilität und Griffe am Board bekommen ihn dort nie, Fingerarbeit steigt auch nicht von selbst
        const arbeit = u.sicherheit.einsatz.klasse
        if (w > oben) assert.ok(!['dehnen', 'mobil', 'finger', 'balance'].includes(arbeit), `${o}: ${w} über ${oben} ist für ${arbeit} nie erreichbar`)
      }
    }
  }
})

test('Weg zur Human Flag: vier Stränge, eigene Angaben und Verlauf zählen, die Haltung beginnt nach dem Seitstütz, das Ziel bleibt gesperrt sichtbar', { skip: ohneKatalog }, () => {
  let w = weg(FLAGGE)
  assert.equal(w.art, 'fertigkeit'); assert.deepEqual(w.straenge.map(s => s.id), ['zug', 'druck', 'rumpf_seite', 'haltung'])
  assert.equal(w.geschafft, 0); assert.equal(w.gesamt, 11); assert.equal(strang(w, 'haltung').offen, false)
  const ende = strang(w, 'haltung').schritte.at(-1)
  assert.equal(ende.id, FLAGGE.uebung_id); assert.equal(ende.ziel, true); assert.equal(ende.geht, false); assert.equal(ende.grund.schluessel, 'einheiten.eignung.nicht_freigegeben')
  // Wer den schwereren Schritt kann, kann auch die davor
  w = weg({ ...FLAGGE, koennen: { 'UEB-000043': T1, 'UEB-000228': T1 } })
  assert.deepEqual(strang(w, 'zug').schritte.map(s => s.stand), ['geschafft', 'geschafft', 'geschafft']); assert.equal(strang(w, 'zug').fertig, true)
  assert.equal(strang(w, 'haltung').offen, true); assert.equal(w.geschafft, 6)
  // Aus dem Verlauf: 45 s auf beiden Seiten
  const e = ein(T2, [['UEB-000228', { stufe: 'regulaer', saetze: 2, dauer_s: 30, seitenweise: true }, { eingetragen: [halte(1, 46, 'links'), halte(1, 45, 'rechts')] }]])
  w = weg(FLAGGE, { einheiten: [e] })
  assert.equal(strang(w, 'rumpf_seite').schritte[2].stand, 'geschafft'); assert.equal(strang(w, 'rumpf_seite').schritte[2].best.satz, 45); assert.equal(strang(w, 'rumpf_seite').fertig, true)
  // Bewusster Neubeginn: Frühere Angaben zählen nicht mehr
  w = weg({ ...FLAGGE, koennen: { 'UEB-000043': T1 } }, { einheiten: [e], zustand: C.zustandAusZeilen([{ daten: { schluessel: 'abschnitt', daten: { ab: T3 } } }]) })
  assert.equal(w.geschafft, 0)
})

test('Je Einheit höchstens ein Block für das Unterziel, nur für das aktive; Gesperrtes schlägt der Coach nie vor', { skip: ohneKatalog }, () => {
  const ruhend = { ...FLAGGE, id: 'u2', uebung_id: 'UEB-000084', name: 'Pistole', dauer_s: null, wiederholungen: 1, aktiviert_am: null, rang: 2 }
  const { plaene } = verlauf(30, { unterziele: [FLAGGE, ruhend] }), { je } = katalog()
  for (const r of plaene) {
    assert.equal(r.art, 'VORSCHLAG'); assert.ok(block(r).length <= 1); assert.ok(block(r).every(b => b.unterziel.id === 'u1'))
    assert.ok(r.einheit.uebungen.some(b => !b.unterziel), 'das Hauptziel behält Platz'); assert.ok(r.einheit.minuten <= 30)
    assert.ok(r.einheit.uebungen.every(b => je.get(b.uebung_id).coach.pruefung !== 'NICHT_FREIGEGEBEN'))
  }
  assert.ok(plaene.filter(r => block(r).length).length >= 28, 'ab 30 Minuten fast immer dabei')
  assert.ok(new Set(plaene.flatMap(block).map(b => b.unterziel.strang)).size >= 3, 'die Stränge wechseln sich ab')
  assert.equal(plan().einheit.uebungen.some(b => b.unterziel), false); assert.equal(plan().unterziel, undefined)
})

test('Unter 30 Minuten einmal in der Woche; mit einem Nebenziel teilen sie sich den Platz, ab 45 Minuten haben beide einen', { skip: ohneKatalog }, () => {
  const kurz = verlauf(24, { minuten: 20, unterziele: [FLAGGE] }).plaene.filter(r => block(r).length).length
  assert.ok(kurz >= 7 && kurz <= 12, `20 min: ${kurz} von 24`)
  const ziele = [ziel('bouldern'), ziel('beweglichkeit', 2)], hat = (r) => r.einheit.uebungen.some(b => b.muster.startsWith('mobil_'))
  const lang = verlauf(12, { minuten: 45, ziele, unterziele: [FLAGGE] }).plaene
  assert.ok(lang.filter(r => block(r).length && hat(r)).length >= 10, 'ab 45 Minuten beide')
  const halb = verlauf(18, { minuten: 30, ziele, unterziele: [FLAGGE] }).plaene
  assert.ok(halb.filter(hat).length >= 6 && halb.filter(r => block(r).length).length >= 6, `30 min: ${halb.filter(hat).length} und ${halb.filter(r => block(r).length).length}`)
})

test('Erholung, Vortag und Bouldertag gelten auch für das Unterziel; geht ein Strang nicht, kommt ein anderer', { skip: ohneKatalog }, () => {
  const boulder = (datum) => ({ id: 's' + datum, art: 'bouldern', datum, status: 'geplant', beginn: null, ende: null, intensitaet: null })
  const morgen = plan({ unterziele: [FLAGGE], sporttage: [boulder('2026-12-17')] })
  for (const b of block(morgen)) assert.ok(!katalog().je.get(b.uebung_id).coach.bereiche.some(x => C.BOULDER_BEREICHE.includes(x)), b.name)
  assert.equal(block(morgen)[0]?.unterziel.strang, 'rumpf_seite', 'vor dem Bouldern der Rumpf')
  assert.equal(plan({ unterziele: [FLAGGE], sporttage: [boulder('2026-12-16')] }).art, 'BOULDERFREIHALTEN')
  // Beschwerden an der Schulter: nichts, was die Prüfung dafür ausschließt oder klären lässt
  const weh = plan({ unterziele: [FLAGGE], profil: { bouldern: true, erfahrung: 'etwas', auflagen: AUFLAGEN, beschwerden: ['B-S'] } })
  for (const b of block(weh)) { const c = katalog().je.get(b.uebung_id).coach; assert.ok(![...(c.aus || []), ...(c.klaeren || [])].includes('B-S')) }
})

test('Prüfsatz: erst wenn die normale Stufe sitzt und höchstens alle drei Wochen; erreicht die Person die Marke, kommt der nächste Schritt', { skip: ohneKatalog }, () => {
  const { plaene } = verlauf(36, { unterziele: [FLAGGE] })
  const je = new Map()
  plaene.forEach((r, i) => { for (const b of block(r).filter(x => x.unterziel.probe)) je.set(b.uebung_id, [...(je.get(b.uebung_id) || []), Date.parse(r.zeit)]) })
  assert.ok(je.size >= 2)
  for (const l of je.values()) for (let i = 1; i < l.length; i++) assert.ok(l[i] - l[i - 1] >= 21 * 864e5)
  // Beim Prüfen gelingen 12: Der Strang „Druck“ geht weiter
  const gut = verlauf(24, { unterziele: [FLAGGE] }, (b) => (b.unterziel?.probe && b.uebung_id === 'UEB-001287' ? { eingetragen: [satz(1, 12)] } : {})).plaene.flatMap(block).filter(b => b.unterziel.strang === 'druck')
  assert.equal(gut.at(-1).uebung_id, 'UEB-000031')
})

test('Fertiger Strang: Der letzte Schritt bleibt zum Erhalten, höchstens einmal in der Woche und nie zweimal nacheinander', { skip: ohneKatalog }, () => {
  const u = { ...FLAGGE, koennen: { 'UEB-000043': T1, 'UEB-001288': T1, 'UEB-000228': T1 } }
  const w = weg(u); assert.equal(w.geschafft, 9); assert.equal(strang(w, 'haltung').jetzt, 0)
  const bl = verlauf(24, { unterziele: [{ ...u, koennen: Object.fromEntries(Object.keys(u.koennen).map(k => [k, '2026-09-01T00:00:00Z'])) }] }).plaene.map(r => block(r)[0]?.unterziel)
  assert.ok(bl.filter(b => b && !b.erhalten).every(b => b.strang === 'haltung'))
  assert.ok(bl.filter(b => b && !b.erhalten).length >= 8, 'die Haltung kommt weiter dran')
  assert.ok(bl.some(b => b?.erhalten))
})

test('Eine Übung ohne eigenen Weg: Schritte wie bei der Zielübung, der Zielwert steht am Ende', { skip: ohneKatalog }, () => {
  const u = { ...FLAGGE, uebung_id: 'UEB-000110', name: 'Planke', dauer_s: 60 }
  const w = weg(u); assert.equal(w.art, 'uebung'); assert.equal(w.straenge.length, 1)
  const ende = w.straenge[0].schritte.at(-1); assert.equal(ende.id, 'UEB-000110'); assert.equal(ende.kriterium.dauer_s, 60)
  const { plaene } = verlauf(12, { unterziele: [u] }); assert.ok(plaene.filter(r => block(r).length).length >= 10)
  assert.equal(plan({ unterziele: [{ ...FLAGGE, uebung_id: 'UEB-999999' }] }).unterziel.dabei, false)
})

test('Fehlt eine Bestätigung im Profil, bleibt es beim Schritt davor, und der Block nennt, was fehlt', { skip: ohneKatalog }, () => {
  const profil = { bouldern: false, erfahrung: 'etwas', auflagen: [] }, u = { ...FLAGGE, koennen: { 'UEB-001183': T1 } }
  const w = weg(u, { profil }), s = strang(w, 'rumpf_seite')
  assert.equal(s.schritte[2].stand, 'jetzt'); assert.equal(s.schritte[2].geht, false); assert.deepEqual(s.schritte[2].grund, { schluessel: 'einheiten.eignung.auflage', werte: { fehlt: ['A-VORSTUFE'] } })
  const { plaene } = verlauf(9, { unterziele: [{ ...u, koennen: { 'UEB-001183': '2026-09-01T00:00:00Z' } }], profil })
  assert.ok(plaene.flatMap(block).some(b => b.unterziel.strang === 'rumpf_seite' && b.unterziel.fehlt?.includes('A-VORSTUFE')))
})

test('Prüfsatz vor dem Bouldern: Auch ohne Stufe hoch gilt ihr Abstand', { skip: ohneKatalog }, () => {
  // Froschstand: Marke 20 s, die normale Stufe endet bei 10 s; alles andere auf dem Weg zum Handstand ist geschafft
  const f = C.FERTIGKEITEN.find(x => x.id === 'handstand'), frosch = f.straenge.find(x => x.id === 'gleichgewicht').schritte.findIndex(x => x.uebungen[0] === 'UEB-001272')
  const koennen = Object.fromEntries(f.straenge.flatMap(x => (x.id === 'gleichgewicht' ? x.schritte.slice(0, frosch) : x.schritte)).map(x => [x.uebungen[0], '2026-12-13T00:00:00Z']))
  const jetzt = '2026-12-14T17:00:00.000Z', soll = { stufe: 'regulaer', saetze: 3, dauer_s: 10, pause_s: 120 }, einheiten = ['01', '04', '07', '10'].map(t => ein(`2026-12-${t}T17:00:00.000Z`, [['UEB-001272', soll]]))
  const probe = (stunden) => {
    const beginn = new Date(Date.parse(jetzt) + (stunden + .5) * 3600000).toISOString()
    return block(plan({ jetzt, einheiten, ziele: [ziel('gewicht')], profil: { bouldern: true, erfahrung: 'etwas', auflagen: C.AUFLAGEN }, unterziele: [{ ...FLAGGE, uebung_id: f.uebung, name: 'Handstand', dauer_s: 10, koennen }], sporttage: [{ id: 's1', art: 'bouldern', datum: C.lokal(beginn, ZONE).datum, status: 'geplant', beginn, ende: null, intensitaet: null }] }))[0]
  }
  assert.ok(frosch > 0); assert.deepEqual([80, 60, 50].map(h => { const b = probe(h); return [b?.uebung_id, !!b?.unterziel.probe] }), [['UEB-001272', true], ['UEB-001272', false], ['UEB-001272', false]])
})

test('Einstieg in einen Strang: Ein schwererer Schritt wird nie ungeübt übersprungen', { skip: ohneKatalog }, () => {
  const level = new Map(katalog().zeilen.map(z => [z.id, z.level ?? 1]))
  for (const erfahrung of ['etwas', 'regelmaessig', 'erfahren']) for (const f of C.FERTIGKEITEN) {
    const w = weg({ ...FLAGGE, uebung_id: f.uebung, dauer_s: f.zielwert.dauer_s ?? null, wiederholungen: f.zielwert.wiederholungen ?? null }, { profil: { bouldern: true, erfahrung, auflagen: C.AUFLAGEN } })
    for (const s of w.straenge) {
      const jetzt = s.schritte.findIndex(x => x.stand === 'jetzt'), davor = jetzt < 0 ? [] : s.schritte.slice(0, jetzt).filter(x => x.geht)
      for (const x of davor) assert.ok(level.get(x.id) <= zielniveau([], erfahrung), `${f.id}/${s.id} bei ${erfahrung}: ${x.id} (Level ${level.get(x.id)}) übersprungen`)
    }
  }
})

test('Dehnen und Mobilität: Das obere Ende der normalen Stufe ist immer über einen Prüfsatz erreichbar', { skip: ohneKatalog }, () => {
  const je = new Map(katalog().zeilen.map(z => [z.id, z])), wo = { jetzt: JETZT, zone: ZONE }
  for (const [id, feld, plan_, marke] of [['UEB-001172', 'dauer_s', 15, 30], ['UEB-001231', 'wiederholungen', 3, 5]]) {
    const soll = { stufe: 'regulaer', saetze: 2, [feld]: plan_ }, tage = ['2026-12-01', '2026-12-04', '2026-12-07', '2026-12-10'].map(t => ein(t + 'T10:00:00Z', [[id, soll]]))
    const faellig = (m) => C.probeFaellig({ u: je.get(id), ids: [id], kriterium: { [feld]: m, saetze: 1 }, best: { wert: plan_, satz: plan_ } }, soll, tage, wo)
    assert.deepEqual([faellig(marke), faellig(marke * 2)], [true, false], id)
  }
})

test('Gleichwertige Übungen dürfen anders zählen: Handstand auf den Parallettes in Sekunden, Zehenlösen in Lösungen', { skip: ohneKatalog }, () => {
  const h = { ...FLAGGE, uebung_id: 'UEB-000040', dauer_s: 10 }, schritt = (id, soll) => strang(weg(h, { einheiten: [ein(T2, [[id, { stufe: 'regulaer', ...soll }]])] }), 'haltung').schritte.at(-2)
  for (const [id, soll, da] of [['UEB-001085', { saetze: 3, dauer_s: 10 }, true], ['UEB-001085', { saetze: 2, dauer_s: 10 }, false], ['UEB-001281', { saetze: 3, wiederholungen: 6 }, true], ['UEB-001281', { saetze: 3, wiederholungen: 5 }, false]]) {
    const s = schritt(id, soll)
    assert.deepEqual([s.id, s.stand === 'geschafft', s.kriterium.dauer_s ?? null], [id, da, id === 'UEB-001085' ? 10 : null], id + JSON.stringify(soll))
  }
})

test('Ein Schritt mit verschieden zählenden Übungen: Er zeigt die, mit der die Marke geschafft ist, und nennt den ersten Tag dazu', { skip: ohneKatalog }, () => {
  const h = { ...FLAGGE, uebung_id: 'UEB-000040', dauer_s: 10 }, planke = (t, s) => ein(t, [['UEB-000110', { stufe: 'regulaer', saetze: 2, dauer_s: s }]]), tippen = (t) => ein(t, [['UEB-001323', { stufe: 'regulaer', saetze: 2, wiederholungen: 10, seitenweise: true }]])
  const erster = (einheiten) => { const s = weg(h, { einheiten }).straenge.flatMap(x => x.schritte).find(x => x.ids.includes('UEB-001323')); return [s.id, s.stand === 'geschafft', s.erreicht_am, s.kriterium.dauer_s ?? s.kriterium.wiederholungen] }
  assert.deepEqual(erster([planke(T1, 15)]), ['UEB-000110', false, null, 30])
  assert.deepEqual(erster([planke(T1, 15), tippen(T2)]), ['UEB-001323', true, T2, 10], 'die Planke stand vorher da, geschafft ist das Antippen')
  assert.equal(erster([tippen(T1), planke(T3, 30)])[2], T1, 'die zweite Übung ist kein zweites erstes Mal'); assert.equal(erster([planke(T3, 30), tippen(T1)])[2], T1)
  // Auch bei gleicher Zählung bleibt es der erste Tag, nicht der beste
  assert.equal(erster([planke(T1, 30), planke(T3, 45)])[2], T1)
})

test('War der nächste Schritt zu schwer, ist der geschaffte davor wieder dran, bleibt aber geschafft', { skip: ohneKatalog }, () => {
  const s = { ...FLAGGE, uebung_id: 'UEB-001296', dauer_s: null, wiederholungen: 1 }, f = C.fertigkeitZu('UEB-001296').straenge.find(x => x.id === 'beine').schritte, k = f[0].kriterium
  const gut = ein(T1, [[f[0].uebungen[0], { stufe: 'regulaer', saetze: k.saetze || 1, wiederholungen: k.wiederholungen, seitenweise: true }]]), schwer = ein(T2, [[f[1].uebungen[0], { stufe: 'leicht', saetze: 1, wiederholungen: 5 }, { antwort: 'zu_schwer' }]])
  const vor = weg(s, { einheiten: [gut] }), nach = weg(s, { einheiten: [gut, schwer] }), x = strang(nach, 'beine').schritte[0]
  assert.ok(vor.geschafft >= 1); assert.equal(nach.geschafft, vor.geschafft, 'der Fortschritt sinkt nicht')
  assert.deepEqual([x.stand, x.wieder, strang(nach, 'beine').jetzt], ['geschafft', true, 0]); assert.equal(strang(vor, 'beine').schritte[0].wieder, undefined)
})

test('Meint eine Marke eine bestimmte Ausführung, hakt erst die Person ab: Die App weiß nicht, ob die Füße geholfen haben', { skip: ohneKatalog }, () => {
  const acht = ein(T2, [['UEB-000043', { stufe: 'regulaer', saetze: 2, wiederholungen: 5 }, { eingetragen: [satz(1, 8), satz(2, 5)] }]])
  let s = strang(weg(FLAGGE, { einheiten: [acht] }), 'zug').schritte[2]
  assert.equal(s.fraglich, true); assert.notEqual(s.stand, 'geschafft'); assert.equal(s.kriterium.form, 'frei'); assert.equal(s.best.satz, 8)
  s = strang(weg({ ...FLAGGE, koennen: { 'UEB-000043': T3 } }, { einheiten: [acht] }), 'zug').schritte[2]
  assert.equal(s.stand, 'geschafft'); assert.equal(s.fraglich, false)
  // Ohne eigene Ausführung zählt der Satz von selbst
  s = strang(weg(FLAGGE, { einheiten: [ein(T2, [['UEB-001087', { stufe: 'regulaer', saetze: 2, wiederholungen: 10 }, { eingetragen: [satz(1, 12)] }]])] }), 'zug').schritte[1]
  assert.equal(s.stand, 'geschafft'); assert.equal(s.fraglich, false)
})

test('Prüfsatz nur in Reichweite und nie bei Fingern, Beweglichkeit und Übungen, die Hilfe brauchen', { skip: ohneKatalog }, () => {
  const { je } = katalog(), tage = [1, 4, 8, 11].map(t => `2026-12-${String(t).padStart(2, '0')}T10:00:00Z`), wo = { jetzt: JETZT, zone: ZONE }
  const faellig = (id, menge, marke, best = null) => {
    const u = je.get(id), halten = u.coach.dosierung.messgroesse === 'haltezeit_s', feld = halten ? 'dauer_s' : 'wiederholungen', soll = { stufe: 'regulaer', saetze: 2, [feld]: menge }
    return C.probeFaellig({ u, ids: [id], kriterium: { [feld]: marke, saetze: 1 }, best: best && { wert: best, satz: best } }, soll, tage.map(t => ein(t, [[id, soll]])), wo)
  }
  assert.equal(faellig('UEB-000043', 6, 12), true, 'oben in der normalen Stufe, doppelt so viel')
  assert.equal(faellig('UEB-000043', 3, 12), false, 'noch unten in der normalen Stufe')
  assert.equal(faellig('UEB-000043', 4, 12, 8), true, 'zwei Drittel sind schon geschafft')
  assert.equal(faellig('UEB-000003', 12, 50), false, 'eigener Zielwert weit über der Dosierung'); assert.equal(faellig('UEB-000003', 12, 50, 35), true)
  for (const [id, menge, marke] of [['UEB-001053', 10, 14], ['UEB-001134', 12, 20], ['UEB-001040', 6, 9], ['UEB-001239', 30, 50], ['UEB-001108', 8, 12]]) assert.equal(faellig(id, menge, marke), false, id)
  assert.equal(faellig('UEB-001087', 8, 12), false, 'zwei Drittel sind noch nicht eingetragen'); assert.equal(faellig('UEB-001087', 8, 12, 8), true, 'innerhalb der normalen Stufe auch mit Anleitung')
  assert.equal(faellig('UEB-001087', 12, 20, 14), false, 'darüber hinaus nicht')
})

test('Beweglichkeit beginnt immer beim ersten Schritt, auch mit viel Erfahrung', { skip: ohneKatalog }, () => {
  const u = { ...FLAGGE, uebung_id: 'UEB-001124-A03', name: 'Back Lever' }, w = weg(u, { profil: { bouldern: true, erfahrung: 'regelmaessig', auflagen: AUFLAGEN } })
  assert.equal(strang(w, 'beweglichkeit').jetzt, 0); assert.equal(strang(w, 'haltung').jetzt, 0); assert.ok(strang(w, 'zug').jetzt > 0)
})

test('Jeder freigegebene Schritt wird planbar, sobald die davor und die Grundlage des Strangs sitzen', { skip: ohneKatalog }, () => {
  const { je } = katalog(), fest = []
  for (const f of C.FERTIGKEITEN) for (const s of f.straenge) s.schritte.forEach((x, i) => {
    if (x.uebungen.every(id => je.get(id).coach.pruefung === 'NICHT_FREIGEGEBEN')) return
    const koennen = {}, bis = (t, n) => t.schritte.slice(0, n).forEach(y => { koennen[y.uebungen[0]] = T1 })
    bis(s, i); for (const [a, n] of Object.entries(s.ab || {})) bis(f.straenge.find(y => y.id === a), n)
    const w = weg({ ...FLAGGE, uebung_id: f.uebung, name: f.id, ...f.zielwert, koennen }, { profil: { bouldern: true, erfahrung: 'etwas', geburtsjahr: 1990, auflagen: [...AUFLAGEN, 'A-FINGER', 'A-SPRUNG', 'A-SCHNELL'] } }), y = strang(w, s.id).schritte[i]
    if (!y.geht) fest.push(`${f.id}/${s.id}/${i + 1} ${y.id} ${y.name}: ${y.grund?.schluessel}`)
  })
  assert.deepEqual(fest, [])
})

test('Prüfsatz: nicht auf einer leichten Vorgabe, nach „Zu schwer“ oder einer langen Pause, mit Zielgewicht erst nahe daran; ein ausgelassener zählt nicht', { skip: ohneKatalog }, () => {
  const { je } = katalog(), wo = { jetzt: JETZT, zone: ZONE }, tag = (t) => `2026-12-${String(t).padStart(2, '0')}T10:00:00Z`, soll = { stufe: 'regulaer', saetze: 2, wiederholungen: 6 }, id = 'UEB-000043'
  const am = (tage, mehr = {}) => tage.map(t => ein(t, [[id, soll, mehr[t] || {}]])), vier = [1, 4, 8, 11].map(tag)
  const faellig = (einheiten, s = soll, k = {}) => C.probeFaellig({ u: je.get(id), ids: [id], kriterium: { wiederholungen: 10, saetze: 1, ...k }, best: null }, s, einheiten, wo)
  assert.equal(faellig(am(vier)), true)
  assert.equal(faellig(am(vier), { stufe: 'leicht', saetze: 1, wiederholungen: 6 }), false, 'leichte Vorgabe')
  assert.equal(faellig(am(vier, { [tag(8)]: { antwort: 'zu_schwer' } })), false, 'erst ein Tag seit „Zu schwer“')
  assert.equal(faellig(am(['2026-09-01T10:00:00Z', '2026-09-04T10:00:00Z', '2026-09-08T10:00:00Z', '2026-09-11T10:00:00Z', tag(11)])), false, 'erst ein Tag seit der Pause')
  assert.equal(faellig(am([...vier, tag(14)], { [tag(14)]: { antwort: null, saetze: 0, probe: true } })), true, 'ausgelassen heißt nicht versucht')
  assert.equal(faellig(am([...vier, tag(14)], { [tag(14)]: { probe: true } })), false)
  assert.equal(faellig(am(vier), { ...soll, last_kg: 10 }, { last_kg: 60 }), false, 'sechsfache Last'); assert.equal(faellig(am(vier), { ...soll, last_kg: 55 }, { last_kg: 60 }), true)
})

test('Ein misslungener eigener Versuch an der Zielübung überspringt keinen Schritt', { skip: ohneKatalog }, () => {
  const u = { ...FLAGGE, uebung_id: 'UEB-000040', name: 'Handstand', dauer_s: 10 }, versuch = ein(T2, [['UEB-000040', {}, { antwort: 'zu_schwer', eingetragen: [halte(1, 1)] }], ['UEB-001281', {}, { antwort: 'zu_schwer', eingetragen: [halte(1, 1)] }]])
  const vorher = weg(u), nachher = weg(u, { einheiten: [versuch] })
  assert.equal(strang(nachher, 'haltung').offen, false); assert.equal(strang(nachher, 'haltung').jetzt, strang(vorher, 'haltung').jetzt)
})

test('Ohne eigenen Weg fragt die App nach der fehlenden Bestätigung, wenn der Schritt davor sitzt', { skip: ohneKatalog }, () => {
  const profil = { bouldern: true, erfahrung: 'etwas', auflagen: [] }, { je, zeilen } = katalog()
  let gefunden = null
  for (const z of zeilen.filter(x => x.waehlbar && x.coach.auflagen?.includes('A-VORSTUFE') && x.coach.dosierung && !C.fertigkeitZu(x.id))) {
    const w = plan({ aktion: 'verlauf', minuten: null, zielweg: z.id, profil }).zielweg
    if (!w?.moeglich || w.schritte.length < 2) continue
    const davor = je.get(w.schritte.at(-2).id), m = davor.coach.dosierung.stufen.regulaer; if (!m) continue
    const soll = { stufe: 'regulaer', saetze: 2, [davor.coach.dosierung.messgroesse === 'haltezeit_s' ? 'dauer_s' : 'wiederholungen']: m.bereich[1] }
    const einheiten = [1, 4, 7, 10, 13].map(t => ein(`2026-12-${String(t).padStart(2, '0')}T10:00:00Z`, [[davor.id, soll]]))
    if (!plan({ aktion: 'verlauf', minuten: null, zielweg: z.id, profil, einheiten }).zielweg?.bereit) continue
    gefunden = { z, einheiten, davor }; break
  }
  const { z, einheiten } = gefunden, u = { ...FLAGGE, uebung_id: z.id, name: z.name, dauer_s: z.coach.dosierung.messgroesse === 'haltezeit_s' ? 60 : null, wiederholungen: z.coach.dosierung.messgroesse === 'haltezeit_s' ? null : 15 }
  const s = strang(weg(u, { profil, einheiten }), 'weg'), ende = s.schritte.at(-1)
  assert.equal(s.jetzt, s.schritte.length - 1); assert.equal(ende.geht, false); assert.equal(ende.grund.schluessel, 'einheiten.eignung.auflage'); assert.ok(ende.grund.werte.fehlt.includes('A-VORSTUFE'))
})

test('Die ruhige Einheit nennt das aktive Unterziel, sonst plante die App immer wieder neu', { skip: ohneKatalog }, () => {
  // Alle Bereiche brauchen heute noch Erholung
  const gestern = ein('2026-12-15T19:00:00Z', ['UEB-000043', 'UEB-000003', 'UEB-000060', 'UEB-000531', 'UEB-000110', 'UEB-000028', 'UEB-000215', 'UEB-000104'].map(id => { const d = katalog().je.get(id).coach.dosierung, h = d.stufen.hoch ? 'hoch' : 'regulaer'; return [id, { stufe: h, saetze: 3, [d.messgroesse === 'haltezeit_s' ? 'dauer_s' : 'wiederholungen']: d.stufen[h].bereich[1] }] }))
  let ruhig = null
  for (const art of ['gewicht', 'kraft', 'bouldern']) for (const minuten of [20, 30, 45, 60]) for (const sporttage of [[], [{ id: 's', art: 'bouldern', datum: '2026-12-17', status: 'geplant', beginn: null, ende: null, intensitaet: null }]]) {
    const r = plan({ ziele: [ziel(art)], minuten, einheiten: [gestern], sporttage, unterziele: [FLAGGE] }); if (r.art === 'VORSCHLAG' && r.erholung) ruhig ||= r
    if (r.art === 'VORSCHLAG') assert.equal(r.unterziel?.id, 'u1', `${art} ${minuten}`)
  }
  if (ruhig) assert.equal(ruhig.unterziel.dabei, false)
})

test('Marke erreicht, die Übung dazu geht heute nicht: Die Rückfrage nennt trotzdem deren Ausführung', { skip: ohneKatalog }, () => {
  const u = { ...FLAGGE, uebung_id: 'UEB-000059', name: 'Nordic Curl', dauer_s: null, wiederholungen: 1 }, soll = { stufe: 'regulaer', saetze: 3, wiederholungen: 8, pause_s: 90 }
  const einheiten = [ein(T2, [['UEB-000215', { stufe: 'regulaer', saetze: 2, wiederholungen: 20 }], ['UEB-001313', soll]])]
  const schritt = (mehr) => strang(weg(u, { einheiten, ...mehr }), 'beine').schritte.find(s => s.ids.includes('UEB-001313'))
  const da = schritt({}), weg_ = schritt({ verfuegbar: katalog().da.filter(id => id !== 'UEB-001313') })
  assert.deepEqual([da.id, da.fraglich, da.kriterium.form], ['UEB-001313', true, 'becken_oben'])
  assert.deepEqual([weg_.id, weg_.fraglich, weg_.kriterium.form], ['UEB-001018', true, 'becken_oben'])
  // Ohne offene Frage steht bei der anderen Übung keine fremde Ausführung
  assert.equal(strang(weg(u, { verfuegbar: katalog().da.filter(id => id !== 'UEB-001313') }), 'beine').schritte.find(s => s.id === 'UEB-001018').kriterium.form, undefined)
})
