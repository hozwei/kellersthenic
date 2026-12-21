// Entscheidungsablauf (Fachkonzept 08_Entscheidungsablauf, Abschnitt 2): aus Profil, Zielen, Sporttagen, Verlauf,
// Geräteauswahl und Katalog die Entscheidung für jetzt. Gleiche Eingaben ergeben dieselbe Entscheidung; jede Entscheidung
// nennt Regelversion, Katalogstand und den maßgeblichen Grund. Läuft unverändert im Browser und im Server.
import { BOULDER_BEREICHE, REGELN, STD, endgrenze, pruefzeiten, tagesentscheidung, boulderklasse, ereignisStunden, terminPasst, zeitbedarf, aktivitaetsklasse } from './belastung.js'
import { datumPlus, lokal, ms, STUNDE, tagesbeginn } from './zeit.js'
import { zielnutzen, zieleNachRang } from './ziele.js'
import { familienOrdnen, naechsteVariante } from './abwechslung.js'
import { stand as stufenStand, vorgabeListe, belegeSeitAblehnung } from './entwicklung.js'
import { heuteZustand } from './alltag.js'
import { verlaufAehnlich, abstandPruefen } from './abstaende.js'
import { leichtereStufen, BEREICHE, klassenBei, sollAusStufe, hoechste, NUR_HINWEIS, stufeAusSoll } from './katalog.js'
const BESTAETIGT = ['erledigt', 'zu_einfach']
import { testHinweis, GRUNDTEST, testBereiche, koerperlich, karte, warnzeichenHeute } from './tests.js'

export const REGELVERSION = '1.7'
/** Fester Teil jeder Einheit in Minuten (Aufwärmen, Aufbau, Ausklang), wie in den Beispielen von 04/06 (Entwurfswert). */
export const FIX_MINUTEN = 12
export const WECHSEL_MINUTEN = 1
const SEKUNDEN_JE_WDH = 4
const EINRICHTEN_S = 60
const MAX_BLOECKE = 4
const U = REGELN.umfang
/** Nach mehr als 14 Tagen ohne Termin beginnt eine Ausführung wieder mit der Stufe leicht (dosierung.rueckkehr; Annahme, Verfahren 8). */
export const RUECKKEHR_TAGE = 14
/** Stufe hoch nur für trainingserfahrene Personen mit konkretem Kraftziel (06_Einheit „Kennenlernen und längerfristiges Training“). */
const HOCH_ERFAHRUNG = ['regelmaessig', 'erfahren']
const HOCH_ZIELE = ['kraft', 'bouldern']

/** Zeitbedarf eines Blocks in ganzen Minuten: Sätze, Satzpausen (keine Verkürzung, V21/V26), Einrichten. */
export function blockMinuten(soll) {
  const saetze = soll.saetze || 1
  const wdh = soll.wiederholungen != null || soll.wdh_saetze?.length ? vorgabeListe(soll) : null
  const seiten = soll.seitenweise ? 2 : 1
  // Intervall (Hänge mit Entlastung, 06_Grifftraining): je Satz Hänge × Haltezeit und (Hänge − 1) × Entlastung; die
  // Satzpause ersetzt die Entlastung am Satzende (wie gemeinsam/timer.js).
  const iv = soll.intervall
  const arbeit = (i) => (wdh ? (wdh[i] ?? wdh.at(-1)) * SEKUNDEN_JE_WDH
    : iv ? (iv.haenge || 1) * (soll.dauer_s || 7) + Math.max(0, (iv.haenge || 1) - 1) * (iv.entlastung_s || 0) : (soll.dauer_s || 30)) * seiten
  let s = EINRICHTEN_S
  for (let i = 0; i < saetze; i++) s += arbeit(i) + (i < saetze - 1 ? (soll.pause_s ?? U.satzpause_sekunden.regulaer) : 0)
  return Math.ceil(s / 60)
}

/** Verlauf aus den Zeilen der App oder des Servers ({tabelle: [{id, daten}]}, ohne Grabsteine). */
export function verlaufAusZeilen(z) {
  const rm = new Map((z.rueckmeldung || []).map(r => [r.id, r.daten.wert]))
  const rmZeit = new Map((z.rueckmeldung || []).map(r => [r.id, r.geaendert_geraet || null]))
  const saetze = new Map()
  for (const s of z.satz || []) {
    const l = saetze.get(s.daten.einheit_uebung_id) || []
    l.push(s.daten); saetze.set(s.daten.einheit_uebung_id, l)
  }
  const angebote = new Map()
  for (const e of z.entscheidung || []) {
    if (!e.daten.einheit_id) continue
    const liste = e.daten.daten?.angebote
    if (!Array.isArray(liste)) continue
    for (const a of liste) if (a && typeof a === 'object' && typeof a.uebung_id === 'string') angebote.set(e.daten.einheit_id + ':' + a.uebung_id, a)
  }
  const uebungen = new Map()
  for (const u of z.einheit_uebung || []) {
    const l = uebungen.get(u.daten.einheit_id) || []
    const s = saetze.get(u.id) || []
    l.push({ id: u.id, uebung_id: u.daten.uebung_id, name: u.daten.name ?? null, soll: u.daten.soll || {}, reihenfolge: u.daten.reihenfolge, saetze: s.length,
      letzter_satz: s.map(x => x.erledigt_am).reduce((a, x) => (x && (!a || ms(x) > ms(a)) ? x : a), null), rueckmeldung_am: rmZeit.get(u.id) || null,
      antwort: rm.get(u.id) || null })
    uebungen.set(u.daten.einheit_id, l)
  }
  return (z.einheit || []).map(e => ({
    id: e.id, quelle: e.daten.quelle, begonnen_am: e.daten.begonnen_am, beendet_am: e.daten.beendet_am,
    uebungen: (uebungen.get(e.id) || []).sort((a, b) => a.reihenfolge - b.reihenfolge).map(u => ({ ...u, angebot: angebote.get(e.id + ':' + u.uebung_id) || null }))
  })).sort((a, b) => ms(a.begonnen_am) - ms(b.begonnen_am))
}

const begonnen = (u) => u.saetze > 0 || !!u.antwort

/** Frühere Belastungen als Ereignisse mit Bereichen und Zeitansatz (05, 08). */
export function belastungsereignisse({ einheiten = [], sporttage = [], tests = [], katalog, jetzt, zone, profilOhneBouldern }) {
  const ev = []
  const k = katalog
  for (const e of einheiten) {
    if (ms(e.begonnen_am) > ms(jetzt)) continue
    const teile = e.uebungen.filter(begonnen)
    if (!teile.length) continue // vor körperlicher Arbeit ausgelassen
    // Ohne Ende: letzte erfasste Zeit (Satz oder Rückmeldung) als obere Grenze, sonst Beginn des Folgetags (nie der Beginn der Einheit).
    // Die Zeit der Rückmeldung zählt höchstens bis zum Beginn des Folgetags: eine spätere Korrektur verlängert die Frist nicht.
    const tagE = lokal(e.begonnen_am, zone).datum
    const folgetag = tagesbeginn(datumPlus(tagE, 1), zone)
    const zeitVon = (u) => Math.max(u.letzter_satz ? ms(u.letzter_satz) : -Infinity, u.rueckmeldung_am ? Math.min(ms(u.rueckmeldung_am), folgetag) : -Infinity)
    const letzteMs = Math.max(...teile.map(zeitVon))
    const letzte = letzteMs === -Infinity ? null : new Date(letzteMs).toISOString()
    for (const u of teile) {
      // Freie Aktivitäten haben keine bekannten Bereiche (Hinweis in der Entscheidung); eine Katalog-ID ohne Merkmale
      // (entfallen, unbekannt) zählt vorsichtig in allen Bereichen.
      if (!u.uebung_id) continue
      const c = k.get(u.uebung_id)?.coach || { bereiche: BEREICHE, klasse: 'regulaer' }
      // Klasse je Bereich aus der fachlichen Prüfung bei der Stufe des Solls (ohne Stufe: regulär); leichte Bereiche zählen nicht.
      const jeKlasse = new Map()
      for (const [b, kl] of klassenBei(c, u.soll?.stufe)) { if (!jeKlasse.has(kl)) jeKlasse.set(kl, []); jeKlasse.get(kl).push(b) }
      let n = 0
      for (const [kl, bereiche] of jeKlasse) {
        const x = { art: 'training', id: e.id + ':' + u.id + (n++ ? ':' + kl : ''), einheit_uebung_id: u.id, uebung_id: u.uebung_id, bereiche, klasse: kl, tag: tagE, zone,
          ende: e.beendet_am || null, abschlusstipp: e.beendet_am ? null : letzte }
        // Nach Beginn ohne Abschluss: plausible Klasse der Aufgabe, ohne Istmenge („Zu schwer“ ändert die Klasse nicht).
        x.stunden = ereignisStunden({ aktivitaet: 'kraft', klasse: kl })
        ev.push(x)
      }
    }
  }
  if (!profilOhneBouldern) {
    const heute = lokal(jetzt, zone).datum
    for (const s of sporttage) {
      if (s.art !== 'bouldern' || s.status === 'ausgefallen') continue
      const vergangen = s.datum < heute || (s.datum === heute && (s.status === 'stattgefunden' || (s.ende && ms(s.ende) <= ms(jetzt))))
      if (!vergangen) continue
      const klasse = boulderklasse(s.intensitaet ?? null)
      // Vor einem geplanten Beginn gemeldet: der Beginn ist die frühere Grenze nicht, also die spätere von beiden.
      const tipp = s.gemeldet_am && s.beginn && ms(s.beginn) > ms(s.gemeldet_am) ? s.beginn : s.gemeldet_am
      ev.push({ art: 'bouldern', id: s.id, bereiche: BOULDER_BEREICHE, klasse, stunden: ereignisStunden({ aktivitaet: 'bouldern', intensitaet: s.intensitaet ?? null }), ende: s.ende, abschlusstipp: tipp, tag: s.datum, zone,
        unbestaetigt: s.status !== 'stattgefunden', meldung: !s.ende && !!s.gemeldet_am, ergaenzbar: !s.ende || !s.intensitaet })
    }
  }
  // Andere selbst gewählte Aktivität (05 §3, 04): nur tatsächlich stattgefunden, mit den angegebenen Bereichen und der Klasse
  // aus der Intensität; ohne Bereiche oder ausdrücklich leicht keine Belastung (Hinweis in der Entscheidung), keine Tagessperre.
  {
    const heute = lokal(jetzt, zone).datum
    for (const s of sporttage) {
      if (s.art !== 'andere' || s.status !== 'stattgefunden' || s.datum > heute) continue
      const klasse = aktivitaetsklasse(s.intensitaet ?? null)
      const bereiche = (s.bereiche || []).filter(b => BEREICHE.includes(b))
      if (!klasse || !bereiche.length) continue
      ev.push({ art: 'andere', id: s.id, bereiche, klasse, stunden: STD[klasse], ende: s.ende, abschlusstipp: s.gemeldet_am, tag: s.datum, zone })
    }
  }
  const imVerlauf = new Set(einheiten.flatMap(e => e.uebungen.map(u => u.id)))
  for (const t of tests) {
    if (t.einheit_uebung_id && imVerlauf.has(t.einheit_uebung_id)) continue // dieselbe Messung im Training: eine Belastung (V11)
    // Grundtest: nur eine schwere Aufgabe belastet. Körperliche Zusatzkarten: jede durchgeführte Arbeit zählt als regulär,
    // auch Probe, Teilserie und Abbruch (03_A2_Zugkraft „ein Vorgang mit ihrer tatsächlichen Belastung“, 03_Testkarten B5–B7).
    if (karte(t.test) ? !['abgeschlossen', 'teilweise', 'unsicher', 'abgebrochen'].includes(t.status) : (!['abgeschlossen', 'teilweise'].includes(t.status) || t.bedingungen?.anstrengung !== 'schwer')) continue
    const bereiche = testBereiche(t.test)
    if (bereiche.length) ev.push({ art: 'test', id: t.id, bereiche, klasse: 'regulaer', stunden: STD.regulaer, ende: t.gemessen_am, tag: lokal(t.gemessen_am, zone).datum, zone })
  }
  return ev
}

/** Termine der Person ab jetzt, an denen Griff, Zug und Schultern frei bleiben sollen (eigene Sporttage, Voreinstellung Bouldern). */
function kuenftigeTermine(sporttage, jetzt, zone) {
  const heute = lokal(jetzt, zone).datum
  return sporttage.filter(s => s.art === 'bouldern' && s.status !== 'ausgefallen' && s.status !== 'stattgefunden' && s.datum >= heute)
    .map(s => ({ ...s, beginn_ms: s.beginn ? ms(s.beginn) : tagesbeginn(s.datum, zone) }))
    .filter(s => s.beginn_ms > ms(jetzt) || s.datum > heute)
}

/** Zustand des Coachs aus den Zeilen coach_zustand ({schluessel, daten}). */
export function zustandAusZeilen(zeilen = []) {
  const z = { ausgeblendet: new Set(), abstaende: [], abschnitt_ab: null, test_hinweis: null, heute: null, wunsch: null, rueckfragen: new Set(), neubewertung: new Map() }
  for (const r of zeilen) {
    const d = r.daten || r
    if (d.schluessel?.startsWith('ausblenden:') && d.daten?.aus) z.ausgeblendet.add(d.schluessel.slice(11))
    else if (d.schluessel?.startsWith('abstand:') && d.daten?.angenommen) z.abstaende.push({ uebung_id: d.schluessel.slice(8), ...d.daten })
    else if (d.schluessel === 'abschnitt' && d.daten?.ab) z.abschnitt_ab = d.daten.ab
    else if (d.schluessel === 'test_hinweis' && d.daten?.gezeigt) z.test_hinweis = d.daten.gezeigt
    // Paket E1: Angaben für heute, Wünsche, beantwortete Rückfragen, bewusste Neubewertung einer Ausführung.
    else if (d.schluessel === 'heute') z.heute = d.daten || null
    else if (d.schluessel === 'wunsch') z.wunsch = d.daten || null
    // Die Rückfrage kommt einmal (01 Zeile 6): gezeigt oder beantwortet beendet sie; ohne Antwort bleibt der Termin vorsichtig offen.
    else if (d.schluessel?.startsWith('rueckfrage:') && (d.daten?.antwort || d.daten?.gezeigt)) z.rueckfragen.add(d.schluessel.slice(11))
    else if (d.schluessel?.startsWith('neubewertung:') && d.daten?.ab) z.neubewertung.set(d.schluessel.slice(13), d.daten.ab)
  }
  return z
}

/**
 * Zeitraum des Verlaufs, den der Coach liest (er blickt höchstens 365 Tage zurück). App und Server schneiden in
 * eingabeAusZeilen gleich zu, damit beide mit demselben Verlauf planen; der Server liest dafür einen Tag mehr aus der Datenbank.
 */
export const VERLAUF_TAGE = 400

/** Eingabe des Coachs aus Zeilen, Übersicht und Verfügbarkeit (Server und App bauen sie gleich).
 * z: {tabelle: [{id, geaendert_geraet, daten}]} ohne Grabsteine; anfrage: {aktion, minuten, ziel_id, heute}. */
export function eingabeAusZeilen(z, { uebungen, verfuegbar, version, jetzt, zone, anfrage }) {
  const profil = z.profil?.[0]?.daten || {}
  const l = (t) => z[t] || []
  const ab = ms(jetzt) - VERLAUF_TAGE * 24 * STUNDE
  const abTag = datumPlus(lokal(jetzt, zone).datum, -VERLAUF_TAGE)
  return {
    jetzt, zone, aktion: anfrage.aktion, minuten: anfrage.minuten ?? null, ziel_id: anfrage.ziel_id ?? null, heute: anfrage.heute || {},
    profil: { bouldern: profil.bouldern, einschraenkungen: profil.einschraenkungen || [], beschwerden: profil.beschwerden || [], auflagen: profil.auflagen || [], erfahrung: profil.erfahrung ?? null },
    ziele: l('ziel').map(x => ({ id: x.id, ...x.daten })), sporttage: l('sporttag').map(x => ({ id: x.id, ...x.daten })).filter(s => !(s.datum < abTag)),
    einheiten: verlaufAusZeilen(z).filter(e => !(ms(e.begonnen_am) < ab)),
    tests: l('test_ergebnis').map(x => ({ id: x.id, ...x.daten })).filter(t => !(ms(t.gemessen_am) < ab)), zustand: zustandAusZeilen(l('coach_zustand')),
    katalog: { version, uebungen }, verfuegbar, ort_fehlt: !!anfrage.ort_fehlt, testauswahl: Array.isArray(anfrage.tests) ? anfrage.tests : null, pruefen: anfrage.pruefen || null, pruefen_stufen: anfrage.pruefen_stufen || null, pruefen_griff_frei: !!anfrage.pruefen_griff_frei
  }
}

const grund = (schluessel, werte = {}) => ({ schluessel, werte })
/** Wurde die Rückfrage zu diesem Termin schon beantwortet („Unklar“; Ja und Nein ändern den Termin selbst)? */
const zustandRueckfrage = (z, id) => !!z?.rueckfragen?.has(id)
/** Zeitraum vor „Andere Vorbereitung versuchen“, dessen Familien danach zurücktreten (07 §3; Entwurfswert). */
export const VORBEREITUNG_TAGE = 56

/**
 * Die Entscheidung für eine Anfrage.
 * e = {jetzt, zone, aktion: 'vorschlag'|'test'|'verlauf', minuten, ziel_id, heute: {frei, akute_beschwerden, muede: [],
 *      ausnahme}, profil: {bouldern, einschraenkungen}, ziele, sporttage, einheiten (verlaufAusZeilen), tests, zustand
 *      (zustandAusZeilen), katalog: {version, uebungen}, verfuegbar: [ids], erprobung}
 */
export function entscheide(e) {
  const jetzt = e.jetzt, zone = e.zone
  const heuteDatum = lokal(jetzt, zone).datum
  const morgen = datumPlus(heuteDatum, 1)
  const profil = e.profil || {}
  const ohneBouldern = profil.bouldern === false
  const sporttage = e.sporttage || []
  const bouldertermin = (d) => sporttage.some(s => s.art === 'bouldern' && s.datum === d && s.status !== 'ausgefallen')
  const basis = { regelversion: REGELVERSION, katalogstand: e.katalog?.version ?? null, zeit: new Date(ms(jetzt)).toISOString(), zone, aktion: e.aktion, minuten: e.minuten ?? null }
  // „Heute frei“ ist eine gespeicherte, aufhebbare Entscheidung für den lokalen Tag (01 Zeile 2, 04): gilt in App und Server gleich.
  const heuteFrei = !!e.heute?.frei || heuteZustand(e.zustand?.heute, { jetzt, zone }).frei
  const tag = tagesentscheidung({
    aktion: e.aktion, zeit: e.minuten, akute_beschwerden: !!e.heute?.akute_beschwerden, profil: ohneBouldern ? 'ohne_bouldern' : undefined,
    bouldern: ohneBouldern ? undefined : bouldertermin(heuteDatum) ? 'heute' : bouldertermin(morgen) ? 'morgen' : undefined,
    ausnahme: e.heute?.ausnahme, heute_frei: heuteFrei
  })
  const ende = (art, g, mehr = {}) => ({ ...basis, art, tag, grund: g, hinweise: [], ...mehr })
  // Ein Warnzeichen heute beendet alle körperlichen Testaufgaben dieses Tages (03_Grundtest Regel 1, G11) und bietet auch im
  // Training keine Ersatzbelastung an (03_Grundtest: „bietet keine Ersatzbelastung an und verweist zur Abklärung“; Review M3).
  if (e.aktion !== 'verlauf' && warnzeichenHeute(e.tests || [], jetzt, zone)) return ende('STOPP', grund('tests.stopp_heute'), { hinweise: [grund('coach.hinweis.notruf')] })
  if (tag === 'NUR_ANSICHT') return ende('NUR_ANSICHT', grund('coach.grund.ansicht'))
  if (tag === 'STOPP') return ende('STOPP', grund('coach.grund.stopp'), { hinweise: [grund('coach.hinweis.notruf')] })
  if (tag === 'ZEIT_ERFRAGEN') return ende('ZEIT_ERFRAGEN', grund('coach.grund.zeit_fehlt'))
  if (tag === 'KEINE_ZEIT') return ende('KEINE_ZEIT', grund('coach.grund.keine_zeit'))
  if (tag === 'FREI') return ende('FREI', grund('coach.grund.frei'))
  if (tag === 'BOULDERFREIHALTEN') return ende('BOULDERFREIHALTEN', grund('coach.grund.bouldertag'))
  if (e.ort_fehlt && e.aktion === 'vorschlag') return ende('ORT_ERFRAGEN', grund('coach.grund.ort_fehlt'))

  // Ohne Ziel kein Vorschlag; der Grundtest hängt nicht vom Ziel ab (03_Grundtest) und bleibt möglich (Prüfung unten).
  const ziele = zieleNachRang(e.ziele || [])
  const gewaehlt = e.ziel_id ? ziele.find(z => z.id === e.ziel_id) : null
  const reihe = gewaehlt ? [gewaehlt, ...ziele.filter(z => z !== gewaehlt)] : ziele

  const katalog = new Map((e.katalog?.uebungen || []).map(u => [u.id, u]))
  const leichter = leichtereStufen(e.katalog?.uebungen || [])
  const verfuegbar = new Set(e.verfuegbar || [])
  const zustand = e.zustand || zustandAusZeilen([])
  const einheiten = e.einheiten || []
  const start = ms(jetzt)
  const ereignisse = belastungsereignisse({ einheiten, sporttage, tests: e.tests, katalog, jetzt, zone, profilOhneBouldern: ohneBouldern })
  const pruef = pruefzeiten(ereignisse)
  const termine = ohneBouldern ? [] : kuenftigeTermine(sporttage, jetzt, zone)
  // Ein vergangener, ungeklärter Bouldertermin, der jetzt einen Bereich sperrt (01 Zeile 6, 04): einmal gezielt nachfragen
  // („Warst du gestern wie geplant bouldern?“). Bis zur Antwort und bei „Unklar“ zählt er vorsichtig wie stattgefunden.
  {
    const offen = [...pruef.values()].map(p => p.ereignis).filter(v => v.art === 'bouldern' && v.unbestaetigt && !zustandRueckfrage(e.zustand, v.id))
      .filter(v => [...pruef.values()].some(p => p.ereignis === v && p.ab > ms(jetzt)))
      .sort((a, b) => (a.tag < b.tag ? 1 : -1))[0]
    if (offen) basis.rueckfrage = { sporttag_id: offen.id, datum: offen.tag, gestern: offen.tag === datumPlus(heuteDatum, -1) }
  }
  const muede = new Set(e.heute?.muede || [])
  const einschraenkung = new Set(profil.einschraenkungen || [])
  const beschwerden = new Set(profil.beschwerden || [])
  const bestaetigt = new Set(profil.auflagen || [])
  const fehlendeAuflagen = {}
  // Ein angeforderter Test überspringt keine Schutzregel (01, 08): jede gewählte Aufgabe (Grundtest, Zusatzkarten) mit ihren
  // Bereichen prüfen. Beobachtungen ohne körperliche Aufgabe (B1–B4) prüft die App gar nicht erst.
  if (e.aktion === 'test') {
    const auswahl = (e.testauswahl?.length ? e.testauswahl : GRUNDTEST.map(a => a.test)).filter(x => koerperlich(x))
    const aufgaben = auswahl.map(test => ({ test })).map(a => {
      const bereiche = testBereiche(a.test)
      const frueh = bereiche.map(b => pruef.get(b)).filter(p => p && p.ab > ms(jetzt))
      // Künftige Bouldertermine wie beim Training (05: auch ein angehängter Test hält den Abstand ein)
      const testEnde = ms(jetzt) + (e.minuten || 14) * 60000
      const terminZuNah = bereiche.some(b => BOULDER_BEREICHE.includes(b)) && termine.some(x => !terminPasst({ ende: testEnde, klasse: 'regulaer', termin: x.beginn_ms, termin_tag: null, zone }))
      const grundA = (tag === 'GRIFF_ZUG_SCHULTER_SCHONEN' || tag === 'NUR_LEICHT_UNABHAENGIG_PRUEFEN') && bereiche.some(b => BOULDER_BEREICHE.includes(b)) ? 'bouldern'
        : terminZuNah ? 'termin'
        : bereiche.some(b => muede.has(b)) || (muede.has('allgemein') && bereiche.length) ? 'muede' : frueh.length ? 'bereich' : null
      return { test: a.test, moeglich: !grundA, grund: grundA, ab: frueh.length ? new Date(Math.max(...frueh.map(p => p.ab))).toISOString() : null }
    })
    return ende('TEST', grund(tag === 'NUR_LEICHT_UNABHAENGIG_PRUEFEN' ? 'coach.grund.test_bouldertag' : 'coach.grund.test'), { test_minuten: 14, aufgaben })
  }
  // Die Prüfung vor dem Start (Vorschlag, eigene Vorlage) braucht kein Ziel: Eignung hängt nicht vom Ziel ab (Paket A).
  if (!ziele.length && !e.pruefen) return ende('ZIEL_ERFRAGEN', grund('coach.grund.ziel_fehlt'))

  // Verlauf je Ausführung (nur der Vergleichsabschnitt zählt für Stufen und Abwechslung).
  const imAbschnitt = einheiten.filter(x => !zustand.abschnitt_ab || ms(x.begonnen_am) >= ms(zustand.abschnitt_ab))
  const termineJe = new Map()
  const startsJeFamilie = new Map()
  const letzteJeFamilie = new Map()
  const tageJeFamilie = new Map()
  // Niedrigstes bestätigtes Niveau je Grundübung (für die Auflage A-VORSTUFE).
  const vorstufe = new Map()
  for (const x of imAbschnitt) {
    const tagX = lokal(x.begonnen_am, zone).datum
    for (const u of x.uebungen) {
      if (!u.uebung_id || !begonnen(u)) continue
      const l = termineJe.get(u.uebung_id) || []
      l.push({ tag: tagX, soll: u.soll, antwort: u.antwort, angebot: u.angebot, start: x.begonnen_am, einheit_id: x.id })
      termineJe.set(u.uebung_id, l)
      const f = katalog.get(u.uebung_id)?.grund_id || u.uebung_id
      const s = startsJeFamilie.get(f) || []
      s.push(u.uebung_id); startsJeFamilie.set(f, s)
      letzteJeFamilie.set(f, Math.max(letzteJeFamilie.get(f) ?? 0, ms(x.begonnen_am)))
      if (BESTAETIGT.includes(u.antwort)) vorstufe.set(f, Math.min(vorstufe.get(f) ?? Infinity, katalog.get(u.uebung_id)?.level ?? Infinity))
      if ((u.antwort === 'erledigt' || u.antwort === 'zu_einfach') && start - ms(x.begonnen_am) <= U.rueckblick_tage * 24 * STUNDE) {
        const t = tageJeFamilie.get(f) || new Set(); t.add(tagX); tageJeFamilie.set(f, t)
      }
    }
  }
  // Bewusste Neubewertung einer zurückgestellten Ausführung (07 §2, 10 §1): ein geklärter neuer Einstieg; die Termine davor
  // zählen für ihre Vorgabe nicht mehr (die Belastung bleibt). Bei nur gesperrtem Übergang bleibt die bestätigte Stufe (stand()).
  for (const [id, abNeu] of zustand.neubewertung || new Map()) {
    const T = termineJe.get(id)
    if (!T?.length) continue
    const vorher = T.filter(x => ms(x.start) < ms(abNeu))
    if (vorher.length && stufenStand(vorher).zurueckgestellt) termineJe.set(id, T.filter(x => ms(x.start) >= ms(abNeu)))
  }
  const staende = new Map()
  const bestaetigterTermin = (id) => [...(termineJe.get(id) || [])].reverse().find(t => t.antwort === 'erledigt' || t.antwort === 'zu_einfach')
  const standVon = (id) => {
    const c = katalog.get(id)?.coach
    // Höchstwert je Satz aus dem Bereich der Stufe der zuletzt bestätigten Vorgabe (dosierung), sonst wie bisher 7.
    const max = c?.dosierung?.stufen?.[bestaetigterTermin(id)?.soll?.stufe ?? 'regulaer']?.bereich?.[1]
    if (!staende.has(id)) staende.set(id, stufenStand(termineJe.get(id) || [], { maximum_pro_satz: max ?? 7, sperren: { bereich_muede: (c?.bereiche || []).some(b => muede.has(b)), ...(c && !(c.schritt ?? c.dynamisch) ? { aktivitaet: 'halten' } : {}) }, neubewertung_ab: zustand.neubewertung?.get(id) ?? null }))
    return staende.get(id)
  }
  // Länger als RUECKKEHR_TAGE ohne Termin dieser Ausführung: wieder mit Stufe leicht (nur mit Dosierung aus dem Katalog).
  const langePause = (u) => { const l = (termineJe.get(u.id) || []).at(-1); return !!(u.coach?.dosierung && l && start - ms(l.start) > RUECKKEHR_TAGE * 24 * STUNDE) }
  /** Beginn der letzten Rückkehr einer Ausführung mit Dosierung: erster Termin nach mehr als RUECKKEHR_TAGE ohne Termin, sonst null. */
  const rueckkehrSeit = (u) => {
    if (!u.coach?.dosierung) return null
    const T = termineJe.get(u.id) || []
    for (let i = T.length - 1; i > 0; i--) if (ms(T[i].start) - ms(T[i - 1].start) > RUECKKEHR_TAGE * 24 * STUNDE) return ms(T[i].start)
    return null
  }
  /** Stufe, mit der eine Ausführung heute geplant würde (für den Abstand zum nächsten Termin): dieselbe Rechnung wie die Vorgabe. */
  // Im Prüfmodus einer Vorlage zählt die höhere von Vorlagenstufe (pruefen_stufen) und Coach-Stufe (Review M2): eine Angabe der
  // Vorlage schwächt die Terminprüfung nie ab, eine höhere verschärft sie.
  const stufePlan = (u) => {
    const coach = u.coach?.dosierung ? (vorgabeFuer(u, standVon(u.id), 0, false).soll.stufe ?? 'regulaer') : null
    // Angabe der Vorlage: Stufe aus dem Soll ({stufe} oder abgeleitet aus Sätzen und Umfang, stufeAusSoll)
    const s = e.pruefen && e.pruefen_stufen?.[u.id]
    const v = typeof s === 'string' ? s : s && typeof s === 'object' ? (['leicht', 'regulaer', 'hoch'].includes(s.stufe) ? s.stufe : stufeAusSoll(u.coach?.dosierung, s)) : null
    if (!['leicht', 'regulaer', 'hoch'].includes(v)) return coach
    return coach ? hoechste([coach, v]) : v
  }

  // Eignung je Ausführung; für alle anderen den Grund merken.
  const ausgeschlossen = {}
  const merk = (k, info) => { ausgeschlossen[k] = ausgeschlossen[k] || { anzahl: 0, beispiel: info }; ausgeschlossen[k].anzahl++ }
  const nurLeicht = tag === 'NUR_LEICHT_UNABHAENGIG_PRUEFEN'
  const schonen = tag === 'GRIFF_ZUG_SCHULTER_SCHONEN'
  const geeignet = []
  let zwischen = null
  /**
   * Grund, warum eine Ausführung heute nicht automatisch passt ([schlüssel, info]), sonst null. Mit `hinweise` (Prüfung einer
   * ausdrücklichen Wahl, 06_Eigene_Einheiten Schritt 5; Paket A) sind Gründe ohne Sicherheitsbezug nur ein Hinweis: sie kommen
   * in die Liste, und die Prüfung läuft weiter, damit eine spätere Sperre (Beschwerde, Erholung, Bouldertermin) nicht verdeckt wird.
   */
  function eignungsGrund(u, hinweise = null) {
    const nur = (k, info) => { if (!hinweise) return [k, info]; hinweise.push(grund('einheiten.eignung.' + k, info)); return null }
    let r
    const c = u.coach
    if (!verfuegbar.has(u.id)) return ['geraet']
    if ((zustand.ausgeblendet.has(u.id) || (u.grund_id && zustand.ausgeblendet.has(u.grund_id))) && (r = nur('ausgeblendet'))) return r
    // Fachliche Prüfung (K1): automatisch nur „geprüft“, mit Auflage erst nach Bestätigung (unten).
    if (c.pruefung === 'NICHT_FREIGEGEBEN') return ['nicht_freigegeben']
    if (!c.geprueft && (r = nur('ungeprueft'))) return r
    if (!c.dosierung && (r = nur('dosierung_fehlt'))) return r
    // Beschwerden aus „Das soll ich berücksichtigen“ gegen Ausschluss- und Klärungsfilter der Prüfung.
    const aus = (c.aus || []).filter(b => beschwerden.has(b))
    if (aus.length) return ['beschwerde', { filter: aus }]
    const klaeren = (c.klaeren || []).filter(b => beschwerden.has(b))
    if (klaeren.length) return ['klaeren', { filter: klaeren }]
    if ([...(u.muskeln_primaer || []), ...(u.muskeln_sekundaer || [])].some(m => einschraenkung.has(m))) return ['einschraenkung']
    const boulderTeil = c.bereiche.filter(b => BOULDER_BEREICHE.includes(b))
    if (nurLeicht && (c.klasse !== 'leicht' || boulderTeil.length)) return ['bouldertag']
    if (schonen && boulderTeil.length) return ['vortag', { bereiche: boulderTeil }]
    if (muede.has('allgemein') && (c.klasse !== 'leicht' || !termineJe.has(u.id))) return ['muede']
    if (c.klasse !== 'leicht' && c.bereiche.some(b => muede.has(b))) return ['muede', { bereiche: c.bereiche.filter(b => muede.has(b)) }]
    if (c.klasse !== 'leicht') {
      const frueh = c.bereiche.map(b => ({ b, p: pruef.get(b) })).filter(x => x.p && x.p.ab > start)
      if (frueh.length) {
        const x = frueh.reduce((a, b) => (b.p.ab > a.p.ab ? b : a))
        // Gesperrt nach dem letzten und vor dem nächsten Bouldertag (04 „Wenn zwischen zwei Bouldertagen wenig Platz bleibt“):
        // erklären und, falls Angaben fehlen, auf das Ergänzen des Eintrags hinweisen (nie zum Passendmachen auffordern).
        // „Zu kurz“ heißt: auch nach Ablauf der Frist passt der Block nicht mehr vor den nächsten Termin (04: 72 h danach, die
        // Dauer und 48 h davor sind zusammen länger als der Abstand zwischen beiden Bouldertagen).
        const boulderFrueh = frueh.filter(y => y.p.ereignis.art === 'bouldern' && BOULDER_BEREICHE.includes(y.b))
        if (!hinweise && boulderFrueh.length && boulderTeil.length && !zwischen) {
          const kl = klassenBei(c, stufePlan(u) ?? undefined)
          const v = boulderFrueh.reduce((a, b) => (b.p.ab > a.p.ab ? b : a)).p
          const ende = v.ab + Math.max(e.minuten || 0, 1) * 60000
          const t = termine.find(t => !terminPasst({ ende, klasse: hoechste(boulderTeil.map(b => kl.get(b) || 'leicht')), termin: t.beginn_ms, termin_tag: null, zone }))
          if (t) zwischen = { tag: v.ereignis.tag, sporttag_id: v.ereignis.id, termin: t.datum, ergaenzbar: !!v.ereignis.ergaenzbar }
        }
        return ['bereich', { bereich: x.b, ab: new Date(x.p.ab).toISOString(), art: x.p.ereignis.art, tag: x.p.ereignis.tag, klasse: x.p.ereignis.klasse }]
      }
      // Ausdrücklich gewählter persönlicher Abstand gilt nur für die benannte Kombination.
      const pa = zustand.abstaende.find(a => a.uebung_id === u.id)
      if (pa) {
        const p = abstandPruefen(pa, c.bereiche, ereignisse, endgrenze)
        if (p.ab !== null && p.ab > start) return ['abstand', { grenze_h: pa.grenze_h, ab: new Date(p.ab).toISOString() }]
      }
      // Ende der Einheit als obere Grenze: verfügbare Zeit (die Einheit dauert höchstens so lange, 04 „W“).
      const blockEnde = start + (e.minuten || 0) * 60000
      // Klasse der Boulderbereiche bei der Stufe, mit der die Ausführung heute geplant würde.
      const kl = klassenBei(c, stufePlan(u) ?? undefined)
      const klasseT = hoechste(boulderTeil.map(b => kl.get(b) || 'leicht'))
      const t = boulderTeil.length && termine.find(t => !terminPasst({ ende: blockEnde, klasse: klasseT, termin: t.beginn_ms, termin_tag: null, zone }))
      if (t) return ['termin', { tag: t.datum }]
    }
    const st = standVon(u.id)
    if (st.zurueckgestellt && (r = nur('zurueckgestellt'))) return r
    // Auflagen zuletzt: nur Ausführungen, die sonst passen würden, zählen für die Frage nach der Bestätigung.
    const fehlt = (c.auflagen || []).filter(a => !bestaetigt.has(a) && !NUR_HINWEIS.includes(a))
    if (fehlt.length && (r = nur('auflage', { fehlt }))) return r
    if (hinweise && (c.auflagen || []).includes('A-HILFE')) hinweise.push(grund('einheiten.eignung.hilfe'))
    // Bestätigt heißt nicht erfüllt, wo der Verlauf es zeigen kann: A-VORSTUFE verlangt eine bestätigte leichtere Ausführung
    // derselben Grundübung (oder diese selbst), A-FINGER regelmäßiges Bouldern im Profil.
    if ((c.auflagen || []).includes('A-VORSTUFE') && !(termineJe.get(u.id) || []).some(t => BESTAETIGT.includes(t.antwort)) &&
      !((vorstufe.get(u.grund_id || u.id) ?? Infinity) < (u.level ?? 0)) && (r = nur('vorstufe'))) return r
    if ((c.auflagen || []).includes('A-FINGER') && profil.bouldern !== true && (r = nur('vorstufe'))) return r
    return null
  }
  for (const u of katalog.values()) {
    if (!u.coach || u.waehlbar === false) continue
    const r = eignungsGrund(u)
    if (!r) { geeignet.push(u); continue }
    if (r[0] === 'auflage') { merk('auflage'); for (const a of r[1].fehlt) fehlendeAuflagen[a] = (fehlendeAuflagen[a] || 0) + 1; continue }
    merk(r[0], r[1])
  }

  if (zwischen) basis.zwischen = zwischen

  // Prüfung vor dem Start (08: „vor dem Start aktuellen Stand nochmals abgleichen“): sind die geplanten Ausführungen noch geeignet?
  // pruefung: automatisch geeignet ja/nein (wie beim Vorschlag). eignung: je Ausführung der Grund (Paket A, „Heute verwenden“):
  // sperrt bei Sicherheitsgründen (Gerät, Prüfung, Beschwerden, Erholung, Bouldertag, Termin), sonst nur Hinweise für eine
  // ausdrückliche Wahl (ungeprüft, Auflage, ausgeblendet, nicht automatisch wählbar). Unbekannte Kennung: nur Hinweis.
  if (e.pruefen) {
    const ok = new Set(geeignet.map(u => u.id))
    const eignung = {}
    for (const id of e.pruefen) {
      const u = katalog.get(id)
      if (!u) { eignung[id] = { sperrt: false, grund: null, hinweise: [grund('einheiten.eignung.unbekannt')] }; continue }
      const hinweise = []
      if (u.waehlbar === false) hinweise.push(grund('einheiten.eignung.nicht_waehlbar'))
      if (!u.coach) {
        hinweise.push(grund('einheiten.eignung.merkmale_fehlen'))
        eignung[id] = verfuegbar.has(id) ? { sperrt: false, grund: null, hinweise } : { sperrt: true, grund: grund('einheiten.eignung.geraet'), hinweise }
        continue
      }
      const r = eignungsGrund(u, hinweise)
      eignung[id] = r ? { sperrt: true, grund: grund('einheiten.eignung.' + r[0], r[1] || {}), hinweise } : { sperrt: false, grund: null, hinweise }
    }
    // Freie Blöcke einer Grifftraining-Vorlage (06_Grifftraining §4): als Griffarbeit mit Hauptlast prüfen, wie die
    // Überschneidung in aktionen.js:vorlagePruefen (Vortag, Bouldertag, Erholung der Finger, müde). Kennung „frei:griff“.
    if (e.pruefen_griff_frei) {
      const u = { id: 'frei:griff', name: '', grund_id: null, level: 0, muskeln_primaer: [], muskeln_sekundaer: [],
        coach: { bereiche: ['finger_griff'], klasse: 'regulaer', griff_haupt: true, geprueft: true, pruefung: 'GEPRUEFT', dosierung: null } }
      verfuegbar.add(u.id)
      const r = eignungsGrund(u, [])
      verfuegbar.delete(u.id)
      eignung[u.id] = r ? { sperrt: true, grund: grund('einheiten.eignung.' + r[0], r[1] || {}), hinweise: [] } : { sperrt: false, grund: null, hinweise: [] }
    }
    return ende('PRUEFUNG', grund('coach.grund.pruefung'), { pruefung: Object.fromEntries(e.pruefen.map(id => [id, ok.has(id)])), eignung })
  }

  // Familien und Zielbezug.
  const familien = new Map()
  for (const u of geeignet) {
    const f = u.grund_id || u.id
    const nutzen = reihe.map(z => zielnutzen(u, z))
    const alt = familien.get(f)
    if (!alt) familien.set(f, { id: f, varianten: [u], nutzen })
    else { alt.varianten.push(u); alt.nutzen = alt.nutzen.map((n, i) => Math.max(n, nutzen[i])) }
  }
  const fuerZiel = [...familien.values()].filter(f => f.nutzen[0] > 0)
  if (!fuerZiel.length) {
    const neben = reihe.slice(1).findIndex((z, i) => [...familien.values()].some(f => f.nutzen[i + 1] > 0))
    if (neben >= 0 && !gewaehlt) {
      const z = reihe[neben + 1]
      return ende('NEBENZIEL_ANBIETEN', grund('coach.grund.nur_nebenziel', { ziel: reihe[0].art, neben: z.art }), { ziel: { id: reihe[0].id, art: reihe[0].art }, nebenziel: { id: z.id, art: z.art, text: z.text || null, rang: z.rang }, ausgeschlossen, fehlende_auflagen: fehlendeAuflagen })
    }
    return ende('KEIN_BAUSTEIN', grund('coach.grund.kein_baustein', { haeufigster: haeufigster(ausgeschlossen) }), { ziel: { id: reihe[0].id, art: reihe[0].art }, ausgeschlossen, fehlende_auflagen: fehlendeAuflagen })
  }
  const geordnet = familienOrdnen([...familien.values()].filter(f => f.nutzen.some(n => n > 0)).map(f => ({
    ...f, tage: tageJeFamilie.get(f.id)?.size || 0, zuletzt: letzteJeFamilie.get(f.id) ?? null
  })))
  // „Andere Vorbereitung versuchen“ beim Hauptziel (07 §3): Familien, mit denen bis zu dieser Wahl dafür trainiert wurde,
  // treten zurück (bleiben aber möglich, wenn sonst nichts passt). Kein Ziel wird herabgestuft.
  const vorbereitung = reihe[0]?.vorbereitung_ab ? ms(reihe[0].vorbereitung_ab) : null
  if (vorbereitung) {
    const bisher = new Set()
    for (const x of imAbschnitt) if (ms(x.begonnen_am) < vorbereitung && ms(x.begonnen_am) >= vorbereitung - VORBEREITUNG_TAGE * 24 * STUNDE)
      for (const u of x.uebungen) if (u.uebung_id && begonnen(u)) bisher.add(katalog.get(u.uebung_id)?.grund_id || u.uebung_id)
    const neu = [...geordnet.filter(f => !bisher.has(f.id)), ...geordnet.filter(f => bisher.has(f.id))]
    geordnet.splice(0, geordnet.length, ...neu)
  }

  // Blöcke: Hauptblock aus der ersten passenden Familie für das Ziel, Ergänzungen nur bei freier Zeit, ohne zweiten Block
  // im selben Bereich (keine geprüfte gemeinsame Dosierung) und ohne Nachholen.
  const bloecke = []
  const angebote = []
  let summe = FIX_MINUTEN
  const belegt = new Set()
  for (const f of geordnet) {
    if (bloecke.length >= MAX_BLOECKE) break
    if (!bloecke.length && f.nutzen[0] <= 0) continue
    // Zielbezug des Blocks: beim Hauptblock das Ziel der Anfrage, bei Ergänzungen das ranghöchste Ziel mit Nutzen.
    const zi = bloecke.length ? f.nutzen.findIndex(n => n > 0) : 0
    const b = blockFuer(f, zi)
    if (!b) continue
    const dazu = b.minuten + (bloecke.length ? WECHSEL_MINUTEN : 0)
    const [gesamt, passt] = zeitbedarf({ bloecke: [...bloecke.map(x => x.minuten), b.minuten], wechsel: bloecke.map(() => WECHSEL_MINUTEN), fix: FIX_MINUTEN, verfuegbar: e.minuten })
    if (!passt) { if (!bloecke.length) merk('zeit', { minuten: gesamt }); continue }
    const c = katalog.get(b.uebung_id).coach
    if (bloecke.length && c.klasse !== 'leicht' && c.bereiche.some(x => belegt.has(x))) continue
    if (c.klasse !== 'leicht') c.bereiche.forEach(x => belegt.add(x))
    summe += dazu
    // Höchstens ein freiwilliger Schritt je Einheit, für den Block mit dem höchsten Rang (V22).
    if (b.angebot && !angebote.length) angebote.push({ uebung_id: b.uebung_id, von: b.vorgabe, zu: b.angebot, art: b.angebot_art })
    else { delete b.angebot; delete b.angebot_soll; delete b.angebot_art }
    bloecke.push(b)
  }
  if (!bloecke.length) return ende('KEIN_BAUSTEIN', grund('coach.grund.kein_baustein', { haeufigster: haeufigster(ausgeschlossen) }), { ziel: { id: reihe[0].id, art: reihe[0].art }, ausgeschlossen, fehlende_auflagen: fehlendeAuflagen })

  function blockFuer(f, zi) {
    // Nur Varianten mit dem vollen Nutzen der Familie für dieses Ziel sind gleich geeignet.
    const passend = f.varianten.filter(v => zielnutzen(v, reihe[zi]) === f.nutzen[zi])
    const st = new Map(passend.map(v => [v.id, standVon(v.id)]))
    // Nach „Zu schwer“ ohne bestätigte leichtere Vorgabe: Rückkehr zur Stufe leicht derselben Ausführung (dosierung.rueckkehr),
    // sonst eine leichtere Stufe aus den Lernschritten, sonst zurückstellen.
    const zurStufeLeicht = (v) => !!v.coach.dosierung && ((termineJe.get(v.id) || []).at(-1)?.soll?.stufe ?? 'regulaer') !== 'leicht'
    const varianten = passend.filter(v => !st.get(v.id).offen_schwer || st.get(v.id).leichter || zurStufeLeicht(v) || (leichter.get(v.id) || []).some(id => geeignet.some(g => g.id === id)))
    if (!varianten.length) return null
    const bevorzugt = new Map()
    for (const v of varianten) {
      const s = st.get(v.id)
      if (!REGELN.abwechslung.fortsetzung_nur_dynamische_kraft || v.coach.dynamisch) {
        if (s.offen_schwer) bevorzugt.set(v.id, 1)
        else if (s.angebot) bevorzugt.set(v.id, 2)
        else if ((termineJe.get(v.id) || []).at(-1)?.antwort === 'zu_einfach') bevorzugt.set(v.id, 3)
      }
    }
    const wahl = naechsteVariante(varianten.map(v => ({ id: v.id, aufwand: v.level ?? 0 })), startsJeFamilie.get(f.id) || [], bevorzugt)
    let u = varianten.find(v => v.id === wahl.id)
    let s = st.get(u.id)
    let leichtereStufe = false
    if (s.offen_schwer && !s.leichter && !zurStufeLeicht(u)) {
      u = (leichter.get(u.id) || []).map(id => geeignet.find(g => g.id === id)).find(Boolean)
      s = standVon(u.id); leichtereStufe = true
    }
    const v = vorgabeFuer(u, s, zi, leichtereStufe)
    const soll = v.soll
    if (u.coach.seitenweise) soll.seitenweise = true
    for (const k of Object.keys(soll)) if (soll[k] === null || soll[k] === undefined) delete soll[k]
    // Abstand zum nächsten Bouldertermin mit dem Soll, das tatsächlich geplant ist (die Eignung oben rechnet mit derselben
    // Vorgabe; hier zählt vor allem die leichtere Ausführung aus den Lernschritten).
    const konflikt = terminKonflikt(u.coach, soll)
    if (konflikt) { merk('termin', { tag: konflikt.datum }); return null }
    const minuten = blockMinuten(soll)
    const vorgabe = vorgabeListe(soll)
    return {
      uebung_id: u.id, name: u.name, familie: f.id, grunduebung: u.grunduebung || null, soll, minuten, art: leichtereStufe ? 'leichtere_stufe' : v.art, vorgabe,
      stufe: soll.stufe ?? null, angebot: v.angebot, angebot_soll: v.angebot_soll, angebot_art: v.angebot_art,
      fortsetzung: wahl.fortsetzung, position: wahl.position, ...(v.zuletzt ? { zuletzt: v.zuletzt } : {}),
      ansicht: u.animation ? (u.animation.genau ? 'genau' : 'grunduebung') : 'fehlt', pruefung: u.coach.pruefung, auflagen: u.coach.auflagen || [], bereiche: u.coach.bereiche
    }
  }

  /**
   * Vorgabe einer Ausführung aus Verlauf und Dosierung des Katalogs (06_Einheit, 07_Entwicklung, dosierung):
   * neu → Stufe leicht (Kennenlernen, höchstens ein Satz); nach mehr als 14 Tagen oder „Zu schwer“ in einer höheren Stufe →
   * Stufe leicht; vertraut → zuletzt bestätigte Vorgabe, dazu höchstens ein freiwilliger Schritt: eine Wiederholung mehr
   * innerhalb der Stufe (zweimal „Zu einfach“), leicht → regulär nach einer bestätigten leichten Ausführung an einem früheren
   * Tag, regulär → hoch nur am oberen Ende der Stufe, mit Erfahrung und Kraftziel (vertraute schwere Arbeit).
   */
  /** Erster künftiger Bouldertermin, vor den ein Block mit diesem Soll nicht passt (Klasse der Boulderbereiche bei seiner Stufe), sonst null. */
  function terminKonflikt(c, soll) {
    const boulder = (c.bereiche || []).filter(b => BOULDER_BEREICHE.includes(b))
    if (!boulder.length) return null
    const kl = klassenBei(c, soll.stufe)
    const klasse = hoechste(boulder.map(b => kl.get(b) || 'leicht'))
    const ende = start + Math.max(e.minuten || 0, blockMinuten(soll)) * 60000
    return termine.find(t => !terminPasst({ ende, klasse, termin: t.beginn_ms, termin_tag: null, zone })) || null
  }

  function vorgabeFuer(u, s, zi, leichtereStufe) {
    const c = u.coach, dos = c.dosierung
    const T = termineJe.get(u.id) || []
    const letzte = T.at(-1)
    const pauseAlt = c.klasse === 'leicht' ? 60 : U.satzpause_sekunden.regulaer
    const kennenlernen = () => (dos ? { soll: sollAusStufe(dos, 'leicht', { hoechstens_saetze: U.anfaengliches_kennenlernen_hoechstens_pro_aufgabe_saetze }), art: 'kennenlernen' }
      : { soll: { ...c.dosis, saetze: Math.min(c.dosis.saetze || 1, U.anfaengliches_kennenlernen_hoechstens_pro_aufgabe_saetze), pause_s: pauseAlt }, art: 'kennenlernen' })
    if (!T.length) return kennenlernen()
    // Nach langer Lücke das Datum der letzten passenden Ausführung zeigen (07 §3); Katalog-Regel: wieder mit Stufe leicht.
    if (langePause(u)) return { soll: sollAusStufe(dos, 'leicht'), art: 'rueckkehr', zuletzt: letzte.tag }
    const leichterTermin = s.leichter && [...T].reverse().find(x => BESTAETIGT.includes(x.antwort) && JSON.stringify(vorgabeListe(x.soll)) === JSON.stringify(s.leichter))
    // Nach „Zu schwer“ mit Dosierung (dosierung.rueckkehr, Verfahren 5): wieder Stufe leicht; eine schon bestätigte leichtere
    // Vorgabe nur, wenn sie selbst in Stufe leicht liegt. Ohne Dosierung die leichtere bestätigte Vorgabe (05 nach_zu_schwer).
    if (s.offen_schwer && dos && !leichtereStufe) {
      if (leichterTermin && leichterTermin.soll.stufe === 'leicht') return { soll: { ...leichterTermin.soll }, art: 'leichter' }
      return { soll: sollAusStufe(dos, 'leicht'), art: 'rueckkehr' }
    }
    if (s.offen_schwer && s.leichter) return { soll: leichterTermin ? { ...leichterTermin.soll } : sollAus(s.leichter, c, pauseAlt, letzte?.soll), art: 'leichter' }
    // Vertraut nur mit einer bestätigten Vorgabe seit der letzten Rückkehr nach langer Pause: ältere Vorgaben gelten nach der
    // Rückkehr in Stufe leicht erst wieder über eine bestätigte leichte Ausführung (sonst unten „wie zuletzt“ in leicht).
    const l = s.letzte_bestaetigt ? bestaetigterTermin(u.id) : null
    const seit = rueckkehrSeit(u)
    if (l && (seit === null || ms(l.start) >= seit)) {
      const stufe = l.soll.stufe ?? (dos ? 'regulaer' : null)
      const soll = { ...l.soll }
      if (soll.pause_s == null && (soll.saetze || 1) > 1) soll.pause_s = dos?.stufen?.[stufe]?.pause_s ?? pauseAlt
      const r = { soll, art: 'vertraut' }
      if (leichtereStufe) return r
      const vorgabe = vorgabeListe(soll)
      if (s.angebot) {
        r.angebot = s.angebot
        r.angebot_soll = { ...soll, wdh_saetze: s.angebot, saetze: s.angebot.length, wiederholungen: Math.max(...s.angebot) }
        r.angebot_art = 'schritt'
        return r
      }
      if (!dos || (c.bereiche || []).some(b => muede.has(b)) || muede.has('allgemein')) return r
      let neu = null
      // Nach einer bewussten Neubewertung braucht auch der Wechsel der Stufe zwei neue bestätigte Termine (07 §2).
      const abNeu = zustand.neubewertung?.get(u.id)
      const neueBelege = abNeu ? new Set(T.filter(x => ms(x.start) >= ms(abNeu) && BESTAETIGT.includes(x.antwort)).map(x => x.tag)).size : 2
      if (neueBelege < 2) neu = null
      else if (stufe === 'leicht' && dos.stufen.regulaer && l.tag !== heuteDatum) neu = sollAusStufe(dos, 'regulaer')
      else if (stufe === 'regulaer' && dos.stufen.hoch && s.signal && vorgabe && dos.stufen.regulaer && vorgabe.every(x => x >= dos.stufen.regulaer.bereich[1])
        && HOCH_ERFAHRUNG.includes(profil.erfahrung) && HOCH_ZIELE.includes(reihe[zi]?.art)) neu = sollAusStufe(dos, 'hoch')
      // Nicht anbieten: gesperrter Übergang, gerade abgelehnt (bis zum nächsten Termin) oder zu wenig Abstand zum nächsten Bouldertermin
      // mit der Klasse der neuen Stufe (die Prüfung oben rechnet mit der bisherigen).
      // Ohne neue Stufe (etwa nach einem abgelehnten Schritt innerhalb der Stufe) gibt es nichts abzulehnen.
      // Abgelehnt: erst nach zwei neuen passenden Rückmeldungen wieder anbieten (07 §2), nicht schon beim nächsten Termin.
      const ablehnung = neu ? belegeSeitAblehnung(T, vorgabeListe(neu)) : null
      const abgelehnt = !!ablehnung?.abgelehnt && ablehnung.belege < 2
      if (neu && !abgelehnt && !terminKonflikt(c, neu) && !s.gesperrte_uebergaenge.includes(JSON.stringify([vorgabe, vorgabeListe(neu)]))) {
        r.angebot = vorgabeListe(neu); r.angebot_soll = neu; r.angebot_art = 'stufe'
      }
      return r
    }
    // Begonnen ohne Rückmeldung (Abbruch) und nie bestätigt: in höherer Stufe wieder mit leicht (Verfahren 5), sonst wie zuletzt.
    if (!leichtereStufe && dos && (letzte.soll?.stufe ?? 'regulaer') !== 'leicht') return { soll: sollAusStufe(dos, 'leicht'), art: 'rueckkehr' }
    if (!leichtereStufe) return { soll: { ...letzte.soll }, art: 'wieder' }
    return kennenlernen()
  }

  // Verlauf bei ähnlichem Abstand (12): nur Erklärung, keine Rückwirkung auf die Auswahl. Jede Endgrenze wird einmal berechnet und
  // je Block sortiert durchsucht; frühere Ausführungen nur aus der Ausführung selbst und ihrer Vergleichsgruppe (mehr liest
  // verlaufAehnlich nicht). Sonst wüchse die Rechenzeit mit dem Quadrat des Verlaufs.
  const mitGrenze = bloecke.some(b => b.art === 'vertraut') ? ereignisse.map(x => ({ x, g: endgrenze(x) })) : []
  // Routine (12, Abschnitt 3; erholungsverlauf.ziel und .ausgeschlossen): eine dynamische Aufgabe mit einer schon vorher bestätigten
  // Vorgabe; der erste Einstieg, eine veränderte Dosis, eine Erleichterung direkt nach „Zu schwer“ und ein angenommenes Angebot zählen nicht.
  const frueherAlle = []
  const bisher = new Map()
  for (const x of [...imAbschnitt].sort((a, z) => ms(a.begonnen_am) - ms(z.begonnen_am))) for (const u of x.uebungen) {
    const ku = katalog.get(u.uebung_id)
    if (!ku || !begonnen(u)) continue
    const vorgabe = vorgabeListe(u.soll), k = JSON.stringify(vorgabe)
    const h = bisher.get(u.uebung_id) || { bestaetigt: new Set(), letzte: null }
    const routine = !!ku.coach?.dynamisch && h.bestaetigt.has(k) && h.letzte !== 'zu_schwer' && !u.angebot?.angenommen
    if (BESTAETIGT.includes(u.antwort)) h.bestaetigt.add(k)
    h.letzte = u.antwort
    bisher.set(u.uebung_id, h)
    // Gemeinsamer Vergleich nur innerhalb der Vergleichsgruppe des Katalogs (K11); ohne Gruppe nur die Ausführung selbst.
    frueherAlle.push({ uebung_id: u.uebung_id, familie: ku.coach?.gruppe || ku.id, vorgabe, antwort: u.antwort, start: x.begonnen_am, ab: ms(x.begonnen_am), routine })
  }
  for (const b of bloecke) {
    const c = katalog.get(b.uebung_id).coach
    if (!c.dynamisch || b.art !== 'vertraut') continue
    const familie = c.gruppe || b.uebung_id
    // Vorbelastung: das Ereignis in einem der Bereiche mit der spätesten Endgrenze bis zum Zeitpunkt (bei gleicher Grenze das zuerst
    // eingetragene), ohne frühere Termine derselben Ausführung. Stabile Sortierung nach der Endgrenze, Suche nach der Obergrenze.
    const liste = mitGrenze.filter(({ x }) => x.bereiche.some(y => c.bereiche.includes(y)) && (x.art !== 'training' || x.uebung_id !== b.uebung_id)).sort((a, z) => a.g - z.g)
    const vor = (t) => {
      let lo = 0, hi = liste.length
      while (lo < hi) { const m = (lo + hi) >> 1; if (liste[m].g <= t) lo = m + 1; else hi = m }
      let i = lo - 1
      if (i < 0) return null
      while (i > 0 && liste[i - 1].g === liste[i].g) i--
      const { x: v, g } = liste[i]
      return { schluessel: `${v.art}:${v.klasse}:${v.meldung ? 'meldung' : 'ende'}`, klasse: v.klasse, seit_h: (t - g) / STUNDE }
    }
    const frueher = frueherAlle.filter(f => f.uebung_id === b.uebung_id || f.familie === familie)
      .map(({ ab, ...f }) => ({ ...f, vorbelastung: vor(ab) }))
    const v = verlaufAehnlich({ uebung_id: b.uebung_id, familie, vorgabe: b.vorgabe, vorbelastung: vor(start) }, frueher, { jetzt })
    if (v) b.verlauf = v
  }

  const haupt = bloecke[0]
  const zielZiel = reihe[0]
  const hinweise = []
  // Kein eigener Hinweis zur Prüfung im Vorschlag (Entscheidung vom 20.12.2026); die Angabe steht auf der Übungsseite.
  if (einheiten.some(x => start - ms(x.begonnen_am) < STD.hoch * STUNDE && x.uebungen.some(u => !u.uebung_id && begonnen(u)))) hinweise.push(grund('coach.hinweis.frei'))
  if (testHinweis({ abschnitt_ab: zustand.abschnitt_ab, hinweis_gezeigt: zustand.test_hinweis, tests: e.tests })) hinweise.push(grund('coach.hinweis.test'))
  // Andere Aktivität in den letzten 72 h mit Intensität, aber ohne Körperbereiche: zählt nicht für die Erholung (05 §3).
  if (sporttage.some(s => s.art === 'andere' && s.status === 'stattgefunden' && aktivitaetsklasse(s.intensitaet ?? null) && !(s.bereiche || []).length
    && s.datum <= heuteDatum && s.datum >= datumPlus(heuteDatum, -3))) hinweise.push(grund('alltag.hinweis.andere_ohne_bereich'))
  const tagGrund = schonen ? grund('coach.grund.vortag') : nurLeicht ? grund('coach.grund.nur_leicht') : ausgeschlossen.bereich ? grund('coach.grund.bereich_frueh', ausgeschlossen.bereich.beispiel) : null
  const g = grund(`coach.grund.${haupt.art}`, { ziel: zielZiel.art, name: haupt.name, fortsetzung: haupt.fortsetzung })
  return ende('VORSCHLAG', g, {
    tag_grund: tagGrund, ziel: { id: zielZiel.id, art: zielZiel.art, gewaehlt: !!gewaehlt }, hinweise, ausgeschlossen, angebote,
    fehlende_auflagen: fehlendeAuflagen,
    einheit: { minuten: summe, fix: FIX_MINUTEN, wechsel: WECHSEL_MINUTEN, uebungen: bloecke.map(b => { for (const k of ['angebot', 'angebot_soll', 'angebot_art']) if (b[k] == null) delete b[k]; return b }) }
  })
}

function haeufigster(a) {
  let best = null
  for (const [k, v] of Object.entries(a)) if (k !== 'geraet' && (!best || v.anzahl > a[best].anzahl)) best = k
  return best || (a.geraet ? 'geraet' : null)
}

function sollAus(vorgabe, c, pause, letztes = {}) {
  if (letztes?.wiederholungen == null && letztes?.dauer_s != null) return { saetze: vorgabe.length, dauer_s: vorgabe[0], pause_s: pause }
  return { saetze: vorgabe.length, wiederholungen: vorgabe[0], ...(new Set(vorgabe).size > 1 ? { wdh_saetze: vorgabe } : {}), pause_s: pause }
}
