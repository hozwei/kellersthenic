// Entscheidungsablauf (Fachkonzept 08_Entscheidungsablauf, Abschnitt 2): aus Profil, Zielen, Sporttagen, Verlauf,
// Geräteauswahl und Katalog die Entscheidung für jetzt. Gleiche Eingaben ergeben dieselbe Entscheidung; jede Entscheidung
// nennt Regelversion, Katalogstand und den maßgeblichen Grund. Läuft unverändert im Browser und im Server.
import { ANTEIL_MIT, BOULDER_BEREICHE, REGELN, STD, TOLERANZ_H, endgrenze, pruefzeiten, tagesentscheidung, boulderklasse, ereignisStunden, terminPasst, zeitbedarf, aktivitaetsklasse } from './belastung.js'
import { datumPlus, lokal, ms, STUNDE, tagesbeginn } from './zeit.js'
import { wirkendeArt, zielnutzen, zieleNachRang } from './ziele.js'
import { abschnittVon, bloeckeMax, einheitOrdnen, festerTeil, kombinierbar, musterOrdnen, neuOrdnen, stammPlaetze, terminBisWechsel, zielniveau, stufenwert } from './aufbau.js'
import { ERGAENZUNGEN, GRUNDBEWEGUNGEN, musterVon } from './muster.js'
import { ausdauerStand, grundsaetze, stand as stufenStand, vorgabeListe } from './entwicklung.js'
import { mitSatz, nurFinger, vorgabeAus, zuJungFuerFinger } from './vorgabe.js'
import { zielweg } from './zielweg.js'
import { aktivesUnterziel, kandidaten, probeFaellig, saetzeFuerMarke, unterzielWeg } from './unterziel.js'
import { belastungsstufe, dosierungAlt, gemachtesSoll, jetztLeichter, messgroessePasst, stufeHeute, terminHeute, vollstaendig } from './gemacht.js'
import { NACHT_BIS } from './aktionen.js'
import { heuteZustand, termineJeUebung } from './alltag.js'
import { verlaufAehnlich, abstandPruefen } from './abstaende.js'
import { leichtereStufen, BEREICHE, MUSKEL_BEREICH, klassenBei, hoechste, NUR_HINWEIS, stufeAusSoll } from './katalog.js'
import { testHinweis, GRUNDTEST, GRUNDTEST_MINUTEN, testBereiche, testSchutz, koerperlich, karte, warnzeichenHeute } from './tests.js'

const BESTAETIGT = ['erledigt', 'zu_einfach']
export const REGELVERSION = '1.9'
export const WECHSEL_MINUTEN = 1
const SEKUNDEN_JE_WDH = 4
const EINRICHTEN_S = 60
const U = REGELN.umfang
const W = REGELN.wiedereinstieg
const A = REGELN.aufbau
const RU = REGELN.unterziel
/** „Ziel“ des Unterziels neben den Nummern der Ziele (reihe): Es zählt wie ein Kraftziel. */
const UZ = -1
/** Nach mehr als 14 Tagen ohne die Übung beginnt sie wieder mit der Stufe leicht (dosierung.rueckkehr; Annahme, Verfahren 8), außer das
 * Bewegungsmuster wurde weiter trainiert (dann erst nach 28 Tagen). */
export const RUECKKEHR_TAGE = W.leicht_nach_tagen_ohne_die_uebung
/** Stufe hoch nur für trainingserfahrene Personen mit konkretem Kraftziel (06_Einheit „Kennenlernen und längerfristiges Training“). */
const HOCH_ERFAHRUNG = ['regelmaessig', 'erfahren']
const HOCH_ZIELE = ['kraft', 'bouldern']
/** Muster mit überwiegend ausdauernder Arbeit (Ziele „Gewicht verlieren“ und „Ausdauer“). */
const AUSDAUERND = ['ausdauer', 'kraftausdauer']
/** Ziele, für die eine Übung mit verstellbarem Gewicht je Muster dabei sein soll: Nur dort lässt sich die Last weiter steigern. */
const LAST_ZIELE = ['kraft', 'bouldern']
/** Beim Ziel „Bouldern“ zuerst: Zug, Griff, Rumpf und das Drücken als Gegenseite. */
const BOULDER_MUSTER = ['zug', 'griff', 'rumpf', 'druck']
/** Danach: Beine und Hüfte (Antreten, hohe Tritte) und die übrige Gegenseite; Gleichgewicht und Übriges zuletzt. */
const BOULDER_DAZU = ['knie', 'huefte', 'schulter', 'rotatoren', 'arme_strecken', 'plus_druck', 'unterarm']
const GEGEN_MUSTER = ['druck', 'schulter', 'rotatoren', 'arme_strecken', 'plus_druck']
/** Gründe, die eine Stammübung nicht nur heute ausschließen: dann braucht das Muster eine andere. */
const DAUERHAFT = new Set(['geraet', 'ausgeblendet', 'nicht_freigegeben', 'ungeprueft', 'dosierung_fehlt', 'beschwerde', 'klaeren', 'einschraenkung', 'zurueckgestellt', 'auflage', 'vorstufe', 'alter'])
/** So viele „Zu schwer“ in sieben Tagen, und der Coach bietet eine Woche lang keine Schritte an. */
const RUHIG = REGELN.steigerung.keine_schritte_nach_zu_schwer
/** So oft nacheinander ausgelassen oder getauscht, und eine Übung macht einer anderen Platz (10 §4). */
const GEMIEDEN = REGELN.abwechslung.ausgelassen_oder_getauscht_in_folge_bis_zum_wechsel
/** Zusatzkarten in diesem Stand waren Arbeit, auch als Probe oder Abbruch. */
const KARTE_GEMACHT = ['abgeschlossen', 'teilweise', 'unsicher', 'abgebrochen']
/** So viele neue Übungen dürfen neben laufender Arbeit in dieselbe Einheit. */
const NEU_DAZU = REGELN.abwechslung.neue_uebungen_zusaetzlich_zur_arbeit_je_einheit_max
/** Kürzere Zeiten, mit denen es noch passen kann, wenn vor dem nächsten Termin nicht genug Abstand bleibt. */
const KUERZER = [60, 45, 30, 20]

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
    // Gewicht des Termins: das leichteste der eingetragenen Sätze (12 Wiederholungen mit 10 kg und 8 mit 12,5 kg ergeben sonst beim
    // nächsten Mal 12 mit 12,5 kg), ohne eingetragene Sätze das mit „Erledigt“ oder „Zu einfach“ bestätigte aus dem Plan.
    const kg = s.map(x => Number(x.last_kg)).filter((x, i) => s[i].last_kg != null && Number.isFinite(x))
    const planKg = !s.length && BESTAETIGT.includes(rm.get(u.id)) && u.daten.soll?.last_kg != null ? Number(u.daten.soll.last_kg) : null
    l.push({ id: u.id, uebung_id: u.daten.uebung_id, name: u.daten.name ?? null, soll: u.daten.soll || {}, reihenfolge: u.daten.reihenfolge, saetze: s.length,
      eingetragen: s.map(x => ({ nr: x.nr, wiederholungen: x.wiederholungen ?? null, dauer_s: x.dauer_s ?? null, ...(x.seite ? { seite: x.seite } : {}), ...(x.last_kg != null ? { last_kg: Number(x.last_kg) } : {}) })),
      kg: kg.length ? Math.min(...kg) : planKg, verworfen: u.daten.heute?.verworfen || [], ausgelassen: !!u.daten.heute?.ausgelassen, ...(u.daten.heute?.unterziel ? { unterziel: u.daten.heute.unterziel } : {}), ...(u.daten.heute?.probe ? { probe: true } : {}),
      letzter_satz: s.map(x => x.erledigt_am).reduce((a, x) => (x && (!a || ms(x) > ms(a)) ? x : a), null), rueckmeldung_am: rmZeit.get(u.id) || null,
      antwort: rm.get(u.id) || null })
    uebungen.set(u.daten.einheit_id, l)
  }
  return (z.einheit || []).map(e => ({
    id: e.id, quelle: e.daten.quelle, begonnen_am: e.daten.begonnen_am, beendet_am: e.daten.beendet_am, katalogstand: e.daten.katalogstand ?? null,
    uebungen: (uebungen.get(e.id) || []).sort((a, b) => a.reihenfolge - b.reihenfolge).map(u => ({ ...u, angebot: angebote.get(e.id + ':' + u.uebung_id) || null }))
  })).sort((a, b) => ms(a.begonnen_am) - ms(b.begonnen_am))
}

const begonnen = (u) => u.saetze > 0 || !!u.antwort

/** Frühere Belastungen als Ereignisse mit Bereichen und Zeitansatz (05, 08). */
export function belastungsereignisse({ einheiten = [], sporttage = [], tests = [], katalog, jetzt, zone, profilOhneBouldern }) {
  const ev = []
  const k = katalog
  // Die Meldung eines Sporttags grenzt sein Ende nur ein, wenn sie am selben Tag oder in der Nacht danach kam. Später gemeldet oder
  // beantwortet („Ja, war bouldern“) ist nur das Datum bekannt: Dann gilt der Beginn des Folgetags (05 §4 „Ab wann wird gerechnet?“ 2).
  const gemeldet = (s) => (s.gemeldet_am && ms(s.gemeldet_am) < tagesbeginn(datumPlus(s.datum, 1), zone) + NACHT_BIS * STUNDE ? s.gemeldet_am : null)
  for (const e of einheiten) {
    if (ms(e.begonnen_am) > ms(jetzt)) continue
    const teile = e.uebungen.filter(begonnen)
    if (!teile.length) continue // vor körperlicher Arbeit ausgelassen
    // Ohne Ende: letzte erfasste Zeit (Satz oder Rückmeldung) als obere Grenze, sonst Beginn des Folgetags (nie der Beginn der Einheit).
    // Die Zeit der Rückmeldung zählt höchstens bis zum Beginn des Folgetags: eine spätere Korrektur verlängert die Frist nicht. Ebenso ein
    // später nachgetragener Satz oder ein später eingetragenes Ende: höchstens der Folgetag, über Mitternacht zwölf Stunden nach dem Beginn.
    const tagE = lokal(e.begonnen_am, zone).datum
    const folgetag = tagesbeginn(datumPlus(tagE, 1), zone)
    const grenze = Math.max(folgetag, ms(e.begonnen_am) + 12 * STUNDE)
    const zeitVon = (u) => Math.max(u.letzter_satz ? Math.min(ms(u.letzter_satz), grenze) : -Infinity, u.rueckmeldung_am ? Math.min(ms(u.rueckmeldung_am), folgetag) : -Infinity)
    const letzteMs = Math.max(...teile.map(zeitVon))
    const letzte = letzteMs === -Infinity ? null : new Date(letzteMs).toISOString()
    // Erst Tage später beendet oder fortgesetzt und noch einmal beendet: Die Belastung endete mit dem letzten Eintrag, nicht mit dem Tippen.
    const ende = e.beendet_am && letzte && lokal(e.beendet_am, zone).datum > lokal(letzte, zone).datum ? letzte
      : e.beendet_am ? new Date(Math.min(ms(e.beendet_am), grenze)).toISOString() : null
    for (const u of teile) {
      // Freie Aktivitäten haben keine bekannten Bereiche (Hinweis in der Entscheidung); eine Katalog-ID ohne Merkmale
      // (entfallen, unbekannt) zählt vorsichtig in allen Bereichen.
      if (!u.uebung_id) continue
      const c = k.get(u.uebung_id)?.coach || { bereiche: BEREICHE, klasse: 'regulaer' }
      // Klasse je Bereich aus der fachlichen Prüfung bei der geplanten Stufe, höher bei mehr eingetragenen Sätzen oder Umfang (ohne
      // Angabe: regulär); leichte Bereiche zählen nicht.
      const jeKlasse = new Map()
      for (const [b, kl] of klassenBei(c, u.antwort || u.soll?.stufe ? belastungsstufe(u.soll, u.eingetragen, c, dosierungAlt(e.katalogstand, c)) : null, { frueher: true })) { if (!jeKlasse.has(kl)) jeKlasse.set(kl, []); jeKlasse.get(kl).push(b) }
      let n = 0
      for (const [kl, bereiche] of jeKlasse) {
        const x = { art: 'training', id: e.id + ':' + u.id + (n++ ? ':' + kl : ''), einheit_uebung_id: u.id, uebung_id: u.uebung_id, bereiche, klasse: kl, tag: tagE, zone,
          ende, abschlusstipp: ende ? null : letzte }
        // Bereiche mit Hauptarbeit: nur dort gilt die ganze Frist. Ruhige Ausdauer fordert keinen Bereich so (05 „ausdauer“);
        // ohne Angabe (ältere Merkmale, unbekannte Übung) zählen vorsichtig alle Bereiche als Hauptarbeit.
        const haupt = c.arbeit === 'ausdauer' ? [] : c.haupt
        if (haupt) x.haupt = bereiche.filter(b => haupt.includes(b))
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
      const am = gemeldet(s), tipp = am && s.beginn && ms(s.beginn) > ms(am) ? s.beginn : am
      ev.push({ art: 'bouldern', id: s.id, bereiche: BOULDER_BEREICHE, klasse, stunden: ereignisStunden({ aktivitaet: 'bouldern', intensitaet: s.intensitaet ?? null }), ende: s.ende, abschlusstipp: tipp, tag: s.datum, zone,
        unbestaetigt: s.status !== 'stattgefunden', meldung: !s.ende && !!am, ergaenzbar: !s.ende || !s.intensitaet })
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
      ev.push({ art: 'andere', id: s.id, bereiche, klasse, stunden: STD[klasse], ende: s.ende, abschlusstipp: gemeldet(s), tag: s.datum, zone })
    }
  }
  const imVerlauf = new Set(einheiten.flatMap(e => e.uebungen.map(u => u.id)))
  for (const t of tests) {
    if (t.einheit_uebung_id && imVerlauf.has(t.einheit_uebung_id)) continue // dieselbe Messung im Training: eine Belastung (V11)
    // Grundtest: nur eine schwere Aufgabe belastet. Körperliche Zusatzkarten: jede durchgeführte Arbeit zählt als regulär,
    // auch Probe, Teilserie und Abbruch (03_A2_Zugkraft „ein Vorgang mit ihrer tatsächlichen Belastung“, 03_Testkarten B5–B7).
    if (karte(t.test) ? !KARTE_GEMACHT.includes(t.status) : (!['abgeschlossen', 'teilweise'].includes(t.status) || t.bedingungen?.anstrengung !== 'schwer')) continue
    const bereiche = testBereiche(t.test)
    if (bereiche.length) ev.push({ art: 'test', id: t.id, bereiche, klasse: 'regulaer', stunden: STD.regulaer, ende: t.gemessen_am, tag: lokal(t.gemessen_am, zone).datum, zone })
  }
  return ev
}

/** Termine der Person ab jetzt, an denen Griff, Zug und Schultern frei bleiben sollen (eigene Sporttage, Voreinstellung Bouldern). */
function kuenftigeTermine(sporttage, jetzt, zone) {
  const heute = lokal(jetzt, zone).datum
  return sporttage.filter(s => s.art === 'bouldern' && s.status !== 'ausgefallen' && s.status !== 'stattgefunden' && s.datum >= heute)
    .map(s => ({ ...s, uhrzeit: !!s.beginn, beginn_ms: s.beginn ? ms(s.beginn) : tagesbeginn(s.datum, zone) }))
    .filter(s => s.beginn_ms > ms(jetzt) || s.datum > heute)
}

/**
 * Geplante andere Aktivitäten ab jetzt, die Körperbereiche mehr als leicht fordern sollen (Bergtour, Kletterkurs): Arbeit in denselben
 * Bereichen endet mit ihrer Frist davor (04, 05 §3). Ohne Angabe zur Intensität oder zu den Bereichen keine Wirkung. offen: heute ohne
 * Uhrzeit; sie steht noch bevor, bis sie als erledigt eingetragen oder gelöscht ist.
 */
function kuenftigeAndere(sporttage, jetzt, zone) {
  const heute = lokal(jetzt, zone).datum
  return sporttage.filter(s => s.art === 'andere' && s.status === 'geplant' && s.datum >= heute && s.intensitaet && aktivitaetsklasse(s.intensitaet))
    .map(s => ({ ...s, bereiche: (s.bereiche || []).filter(b => BEREICHE.includes(b)), uhrzeit: !!s.beginn, offen: !s.beginn && s.datum === heute, beginn_ms: s.beginn ? ms(s.beginn) : tagesbeginn(s.datum, zone) }))
    .filter(s => s.bereiche.length && (s.offen || s.beginn_ms > ms(jetzt)))
}

/** Zustand des Coachs aus den Zeilen coach_zustand ({schluessel, daten}). */
export function zustandAusZeilen(zeilen = []) {
  const z = { ausgeblendet: new Set(), abstaende: [], abschnitt_ab: null, test_hinweis: null, heute: null, wunsch: null, beschwerden_ab: null, rueckfragen: new Set(), neubewertung: new Map(), bekannt: new Map(), abgeklaert: new Set() }
  for (const r of zeilen) {
    const d = r.daten || r
    if (d.schluessel?.startsWith('ausblenden:') && d.daten?.aus) z.ausgeblendet.add(d.schluessel.slice(11))
    // Je Vorbelastung ein eigener Abstand; weitere stehen in daten.weitere (ältere Stände lesen den ersten).
    else if (d.schluessel?.startsWith('abstand:') && d.daten?.angenommen) { const { weitere = [], ...erster } = d.daten; for (const a of [erster, ...weitere]) z.abstaende.push({ uebung_id: d.schluessel.slice(8), ...a }) }
    else if (d.schluessel === 'abschnitt' && d.daten?.ab) z.abschnitt_ab = d.daten.ab
    else if (d.schluessel === 'test_hinweis' && d.daten?.gezeigt) z.test_hinweis = d.daten.gezeigt
    // Paket E1: Angaben für heute, Wünsche, beantwortete Rückfragen, bewusste Neubewertung einer Ausführung.
    else if (d.schluessel === 'heute') z.heute = d.daten || null
    else if (d.schluessel === 'wunsch') z.wunsch = d.daten || null
    // Beschwerden beim Training oder noch ärztlich zu klären: gilt, bis die Person es aufhebt (`aus`)
    else if (d.schluessel === 'beschwerden' && d.daten?.ab && !d.daten.aus) z.beschwerden_ab = d.daten.ab
    // Die Rückfrage kommt einmal (01 Zeile 6): gezeigt oder beantwortet beendet sie; ohne Antwort bleibt der Termin vorsichtig offen.
    else if (d.schluessel?.startsWith('rueckfrage:') && (d.daten?.antwort || d.daten?.gezeigt)) z.rueckfragen.add(d.schluessel.slice(11))
    else if (d.schluessel?.startsWith('neubewertung:') && d.daten?.ab) z.neubewertung.set(d.schluessel.slice(13), d.daten.ab)
    // „Kenne ich schon“ (04: „Was ist dir vertraut?“) und eine ärztlich abgeklärte Beschwerde aus dem Profil, bis die Person es zurücknimmt.
    else if (d.schluessel?.startsWith('bekannt:') && d.daten?.ab && !d.daten.aus) z.bekannt.set(d.schluessel.slice(8), d.daten.ab)
    else if (d.schluessel?.startsWith('abgeklaert:') && d.daten?.ab && !d.daten.aus) z.abgeklaert.add(d.schluessel.slice(11))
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
  const zustand = zustandAusZeilen(l('coach_zustand'))
  // Müde, „lieber ruhig“ und akute Beschwerden aus der Zeile „heute“ gelten für jede Anfrage des Tages (Vorschlag, Start, Tausch, Test), bis die Person sie zurücknimmt.
  const tag = heuteZustand(zustand.heute, { jetzt, zone }), a = anfrage.heute || {}
  const heute = { ...a, ...(tag.muede ? { muede: [...new Set([...(a.muede || []), ...tag.muede])] } : {}), ...(tag.beschwerden ? { akute_beschwerden: true } : {}), ...(tag.ruhig ? { ruhig: true } : {}) }
  return {
    jetzt, zone, aktion: anfrage.aktion, minuten: anfrage.minuten ?? null, ziel_id: anfrage.ziel_id ?? null, heute, durchgang_id: anfrage.durchgang_id ?? null,
    profil: { bouldern: profil.bouldern, einschraenkungen: profil.einschraenkungen || [], beschwerden: profil.beschwerden || [], auflagen: profil.auflagen || [], erfahrung: profil.erfahrung ?? null, geburtsjahr: profil.geburtsjahr ?? null },
    // Sporttage in ihrer zeitlichen Folge: Welcher in einer Erklärung steht, hängt sonst an der Reihenfolge der Zeilen (App und Server lesen anders).
    ziele: l('ziel').map(x => ({ id: x.id, ...x.daten })), unterziele: l('unterziel').map(x => ({ id: x.id, ...x.daten })), sporttage: l('sporttag').map(x => ({ id: x.id, ...x.daten })).filter(s => !(s.datum < abTag))
      .sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : ms(a.beginn || 0) - ms(b.beginn || 0) || (a.id < b.id ? -1 : 1))),
    einheiten: verlaufAusZeilen(z).filter(e => !(ms(e.begonnen_am) < ab)),
    tests: l('test_ergebnis').map(x => ({ id: x.id, ...x.daten })).filter(t => !(ms(t.gemessen_am) < ab)), zustand,
    katalog: { version, uebungen }, verfuegbar, ort_fehlt: !!anfrage.ort_fehlt, testauswahl: Array.isArray(anfrage.tests) ? anfrage.tests : null, pruefen: anfrage.pruefen || null, pruefen_stufen: anfrage.pruefen_stufen || null, pruefen_griff_frei: !!anfrage.pruefen_griff_frei, zielweg: anfrage.zielweg ?? null, unterziel_wege: !!anfrage.unterziel_wege,
    andere: Array.isArray(anfrage.andere) ? anfrage.andere : null
  }
}

const grund = (schluessel, werte = {}) => ({ schluessel, werte })
/** Wurde die Rückfrage zu diesem Termin schon beantwortet („Unklar“; Ja und Nein ändern den Termin selbst)? */
const zustandRueckfrage = (z, id) => !!z?.rueckfragen?.has(id)
/** Zeitraum vor „Andere Vorbereitung versuchen“, dessen Familien danach zurücktreten (07 §3; Entwurfswert). */
const VORBEREITUNG_TAGE = 56

/**
 * Die Entscheidung für eine Anfrage.
 * e = {jetzt, zone, aktion: 'vorschlag'|'test'|'verlauf', minuten, ziel_id, heute: {frei, akute_beschwerden, muede: [],
 *      ausnahme, ruhig}, profil: {bouldern, einschraenkungen}, ziele, sporttage, einheiten (verlaufAusZeilen), tests, zustand
 *      (zustandAusZeilen), katalog: {version, uebungen}, verfuegbar: [ids], andere: [ids] („Andere Einheit“: heute schon gezeigt)}
 */
export function entscheide(e) {
  // „Andere Einheit“: die eben gezeigten Übungen treten für diese Anfrage zurück. Bleibt ohne sie nichts, gilt der gewohnte Vorschlag. Das
  // gilt ebenso für die kürzere und für die ruhige Einheit (unten).
  const rechnen = (x) => {
    const d = entscheideFuer(x)
    if (d.art !== 'VORSCHLAG' || !e.andere?.length) return d
    const neu = entscheideFuer({ ...x, ohne: new Set(e.andere) })
    return neu.art === 'VORSCHLAG' ? neu : { ...d, hinweise: [...d.hinweise, grund('coach.hinweis.keine_andere')] }
  }
  /** @type {any} */
  const r = rechnen(e)
  // Scheitert es nur an der Zeit: die kürzeste Zeit nennen, mit der etwas passt.
  if (r.art === 'KEIN_BAUSTEIN' && r.grund.werte?.haeufigster === 'zeit') {
    for (let m = e.minuten + 1; m <= 30; m++) if (entscheideFuer({ ...e, minuten: m }).art === 'VORSCHLAG') { r.grund.werte.minuten_noetig = m; break }
    return r
  }
  if (r.art !== 'KEIN_BAUSTEIN') return r
  // Nur der Abstand zum nächsten Termin fehlt: Eine kürzere Einheit endet früher und kann noch passen.
  if (['termin', 'termin_andere'].includes(r.grund.werte?.haeufigster)) for (const m of KUERZER) {
    if (m >= e.minuten) continue
    /** @type {any} */
    const k = rechnen({ ...e, minuten: m })
    if (k.art === 'VORSCHLAG') return { ...k, hinweise: [...k.hinweise, grund('coach.hinweis.kuerzer', { minuten: k.einheit.minuten })] }
  }
  // Alles Passende braucht heute noch Erholung oder Abstand zum nächsten Termin: ruhige Beweglichkeit hat keine Frist (05 §3
  // „Leicht“) und passt immer. Sie ist ein Angebot für heute, kein Ziel, und zählt nirgends als Kraftarbeit.
  const wegen = r.grund.werte?.haeufigster
  if (!['bereich', 'termin', 'termin_andere', 'vortag', 'bouldertag'].includes(wegen)) return r
  const ruhig = rechnen({ ...e, ziel_id: null, unterziele: [], ziele: [{ id: r.ziel.id, art: 'beweglichkeit', rang: 1, fokus: [], aktiv: true, abschluss: null }] })
  if (ruhig.art !== 'VORSCHLAG') return r
  // Auch die ruhige Einheit nennt das aktive Unterziel: Daran erkennt die App, ob sie noch zum Stand passt.
  const u = aktivesUnterziel(e.unterziele || [])
  return { ...ruhig, ...(u ? { unterziel: { id: u.id, uebung_id: u.uebung_id, name: u.name ?? u.uebung_id, dabei: false } } : {}), erholung: true, grund: grund(wegen === 'bereich' ? 'coach.grund.erholung' : 'coach.grund.ruhig_termin', { ziel: r.ziel.art }), ziel: { ...r.ziel, gewaehlt: r.ziel.id === e.ziel_id }, ausgeschlossen: r.ausgeschlossen, fehlende_auflagen: r.fehlende_auflagen }
}

function entscheideFuer(e) {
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
  // Offene Beschwerden (beim Training gestoppt oder noch ärztlich zu klären) halten Vorschläge, Prüfung und Tests an, bis sie geklärt sind.
  if (e.aktion !== 'verlauf' && e.zustand?.beschwerden_ab) return ende('STOPP', grund('coach.grund.beschwerden_offen', { seit: lokal(e.zustand.beschwerden_ab, zone).datum }), { hinweise: [grund('coach.hinweis.notruf')] })
  if (tag === 'NUR_ANSICHT' && !e.zielweg && !e.unterziel_wege) return ende('NUR_ANSICHT', grund('coach.grund.ansicht'))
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
  /** Art, nach der je Ziel geplant wird (Ziele ohne Körperbereich wie „Kraft aufbauen“). */
  const arten = reihe.map(wirkendeArt)

  const katalog = new Map((e.katalog?.uebungen || []).map(u => [u.id, u]))
  const leichter = leichtereStufen(e.katalog?.uebungen || [])
  const verfuegbar = new Set(e.verfuegbar || [])
  const zustand = e.zustand || zustandAusZeilen([])
  const einheiten = e.einheiten || []
  const start = ms(jetzt)
  // Test: Ergebnisse desselben offenen Durchgangs (heute) sperren dessen übrige Aufgaben und zweite Seiten nicht; ein Durchgang zählt als eine Belastung.
  const tests = e.aktion === 'test' && e.durchgang_id ? (e.tests || []).filter(x => !(x.durchgang_id === e.durchgang_id && lokal(x.gemessen_am, zone).datum === heuteDatum)) : e.tests
  const ereignisse = belastungsereignisse({ einheiten, sporttage, tests, katalog, jetzt, zone, profilOhneBouldern: ohneBouldern })
  // Fristen je Bereich (05 §4): die ganze nur, wenn er vorher und jetzt Hauptarbeit leistet, sonst ihr Anteil. Bei bekannter Uhrzeit
  // gehen feste Wochentage zur gleichen Zeit (Toleranz).
  const pruef = pruefzeiten(ereignisse, { toleranz: TOLERANZ_H })
  const pruefMit = pruefzeiten(ereignisse, { rolle: 'mit', toleranz: TOLERANZ_H })
  /** Ist es ein Hauptbereich dieser Ausführung (nicht nur Mitarbeit, keine ruhige Ausdauer)? Gilt für die Frist in jeder Stufe: Auch das
   * leichte Kennenlernen wartet, bis ein eben trainierter Hauptbereich erholt ist. */
  const istHaupt = (c, b) => c.arbeit !== 'ausdauer' && (!c.haupt || c.haupt.includes(b))
  /** Passt Arbeit mit diesem Ende vor einen künftigen Termin? Toleranz nur bei bekanntem Beginn; ein offener kann gleich danach beginnen. */
  const passtVor = (t, bis, klasse, anteil = 1) => terminPasst({ ende: bis, klasse, termin: t.offen ? bis : t.beginn_ms, termin_tag: null, zone, anteil, toleranz: t.uhrzeit ? TOLERANZ_H : 0 })
  const termine = ohneBouldern ? [] : kuenftigeTermine(sporttage, jetzt, zone)
  const andereTermine = kuenftigeAndere(sporttage, jetzt, zone)
  // Ein vergangener, ungeklärter Bouldertermin, der jetzt einen Bereich sperrt (01 Zeile 6, 04): einmal gezielt nachfragen
  // („Warst du gestern wie geplant bouldern?“). Bis zur Antwort und bei „Unklar“ zählt er vorsichtig wie stattgefunden.
  {
    const offen = [...pruef.values()].map(p => p.ereignis).filter(v => v.art === 'bouldern' && v.unbestaetigt && !zustandRueckfrage(e.zustand, v.id))
      .filter(v => [...pruef.values()].some(p => p.ereignis === v && p.ab > ms(jetzt)))
      .sort((a, b) => (a.tag < b.tag ? 1 : -1))[0]
    if (offen) basis.rueckfrage = { sporttag_id: offen.id, datum: offen.tag, gestern: offen.tag === datumPlus(heuteDatum, -1) }
  }
  // Bereiche, die noch auf ihre volle Frist warten (Anzeige „Schulter: frühestens morgen, 18 Uhr“).
  const warten = BEREICHE.map(b => ({ b, p: pruef.get(b) })).filter(x => x.p && x.p.ab > start)
  if (warten.length) basis.bereiche_ab = warten.map(({ b, p }) => ({ bereich: b, ab: new Date(p.ab).toISOString(), art: p.ereignis.art, tag: p.ereignis.tag }))
  const muede = new Set(e.heute?.muede || [])
  const einschraenkung = new Set(profil.einschraenkungen || [])
  const beschwerden = new Set(profil.beschwerden || [])
  // Ganze Körperbereiche schonen (statt einzelner Muskeln): nichts, was sie in irgendeiner Stufe fordert.
  const bereicheSchonen = BEREICHE.filter(b => einschraenkung.has(b))
  const abgeklaert = e.zustand?.abgeklaert ?? new Set()
  const bestaetigt = new Set(profil.auflagen || [])
  const fehlendeAuflagen = {}
  const zuJung = zuJungFuerFinger(profil.geburtsjahr, heuteDatum)
  // Ein angeforderter Test überspringt keine Schutzregel (01, 08): jede gewählte Aufgabe (Grundtest, Zusatzkarten) mit ihren
  // Bereichen prüfen. Beobachtungen ohne körperliche Aufgabe (B1–B4) prüft die App gar nicht erst, B3 nur wegen ihrer Heimvariante.
  if (e.aktion === 'test') {
    const auswahl = (e.testauswahl?.length ? e.testauswahl : GRUNDTEST.map(a => a.test)).filter(x => koerperlich(x) || karte(x)?.koerperlich_bei)
    const aufgaben = auswahl.map(test => ({ test })).map(a => {
      const bereiche = testBereiche(a.test)
      const frueh = bereiche.map(b => pruef.get(b)).filter(p => p && p.ab > ms(jetzt))
      // Aufgaben eines Durchgangs sperren einander nicht (zweite Seite), außer eine andere ermüdende Zusatzaufgabe hat eben dieselben Bereiche
      // gefordert: Dann bleibt diese für einen späteren Tag offen (03_Testkarten).
      const eben = !karte(a.test) || !e.durchgang_id ? null : (e.tests || []).filter(x => x.durchgang_id === e.durchgang_id && x.test !== a.test && karte(x.test) && KARTE_GEMACHT.includes(x.status) && testBereiche(x.test).some(b => bereiche.includes(b))).at(-1)
      if (eben) frueh.push({ ab: ms(eben.gemessen_am) + (STD.regulaer - TOLERANZ_H) * STUNDE })
      // Künftige Bouldertermine wie beim Training (05: auch ein angehängter Test hält den Abstand ein)
      const testEnde = ms(jetzt) + (e.minuten || GRUNDTEST_MINUTEN) * 60000
      // Beschwerden und geschonte Muskeln oder Bereiche aus dem Profil gelten für jede Aufgabe einzeln (03_Grundtest §1).
      const schutz = testSchutz(a.test), akut = ['B-A', 'B-C']
      const weh = schutz.beschwerden.filter(b => beschwerden.has(b) && (akut.includes(b) || !abgeklaert.has(b)))
      const terminZuNah = bereiche.some(b => BOULDER_BEREICHE.includes(b)) && termine.some(x => !passtVor(x, testEnde, 'regulaer'))
      const grundA = weh.length ? 'beschwerde' : schutz.muskeln.some(m => einschraenkung.has(m)) || bereiche.some(b => bereicheSchonen.includes(b)) ? 'schonen'
        : zuJung && karte(a.test)?.finger ? 'alter'
        : (tag === 'GRIFF_ZUG_SCHULTER_SCHONEN' || tag === 'NUR_LEICHT_UNABHAENGIG_PRUEFEN') && bereiche.some(b => BOULDER_BEREICHE.includes(b)) ? 'bouldern'
        : terminZuNah ? 'termin'
        : bereiche.some(b => muede.has(b)) || (muede.has('allgemein') && bereiche.length) ? 'muede' : frueh.length ? 'bereich' : null
      return { test: a.test, moeglich: !grundA, grund: grundA, ...(weh.length ? { beschwerden: weh } : {}), ab: frueh.length ? new Date(Math.max(...frueh.map(p => p.ab))).toISOString() : null }
    })
    return ende('TEST', grund(tag === 'NUR_LEICHT_UNABHAENGIG_PRUEFEN' ? 'coach.grund.test_bouldertag' : 'coach.grund.test'), { test_minuten: GRUNDTEST_MINUTEN, aufgaben })
  }
  // Die Prüfung vor dem Start (Vorschlag, eigene Vorlage) braucht kein Ziel: Eignung hängt nicht vom Ziel ab (Paket A).
  if (!ziele.length && !e.pruefen && !e.zielweg && !e.unterziel_wege) return ende('ZIEL_ERFRAGEN', grund('coach.grund.ziel_fehlt'))

  // Verlauf je Ausführung (nur der Vergleichsabschnitt zählt für Stufen und Abwechslung).
  const imAbschnitt = einheiten.filter(x => !zustand.abschnitt_ab || ms(x.begonnen_am) >= ms(zustand.abschnitt_ab))
  // Vor einem bewussten Neubeginn schon gemacht: Sie beginnen wieder locker, sind aber nicht „neu“.
  const vorNeubeginn = new Set(zustand.abschnitt_ab ? einheiten.filter(x => ms(x.begonnen_am) < ms(zustand.abschnitt_ab)).flatMap(x => x.uebungen.filter(u => BESTAETIGT.includes(u.antwort)).map(u => u.uebung_id)) : [])
  const termineJe = new Map()
  const gemacht = new Map()
  // Niedrigstes bestätigtes Niveau je Grundübung (für die Auflage A-VORSTUFE).
  const vorstufe = new Map()
  // In den letzten Wochen heute getauschte Übungen: Als Neues kommen sie später dran.
  const getauscht = new Map()
  // So oft zuletzt nacheinander geplant, aber ausgelassen oder getauscht (zählt nirgends als Training, ändert nur die Reihenfolge).
  const gemieden = new Map()
  let schwerSieben = 0
  for (const x of imAbschnitt) {
    const tagX = lokal(x.begonnen_am, zone).datum
    const alter = start - ms(x.begonnen_am)
    for (const u of x.uebungen) {
      for (const id of [...(u.verworfen || []), ...(u.ausgelassen && !begonnen(u) && u.uebung_id ? [u.uebung_id] : [])]) {
        if (alter <= VORBEREITUNG_TAGE * 24 * STUNDE) getauscht.set(id, (getauscht.get(id) || 0) + 1)
        gemieden.set(id, (gemieden.get(id) || 0) + 1)
      }
      if (!u.uebung_id || !begonnen(u)) continue
      gemieden.delete(u.uebung_id)
      const l = termineJe.get(u.uebung_id) || []
      // Hat ein neuer Katalog die Dosierung seitdem geändert, zählt der Termin in der heutigen (gemacht.js).
      const ganz = vollstaendig(u), coach = katalog.get(u.uebung_id)?.coach, { alt, fremd, soll, angebot } = terminHeute(x, u, coach)
      // Für „bei ähnlichem Abstand zuletzt“ zählt, was damals wirklich gemacht wurde, in den Zahlen von damals.
      gemacht.set(u, alt ? gemachtesSoll(u.soll, u.eingetragen, null) : soll)
      l.push({ tag: tagX, soll, geplant: fremd ? soll?.stufe : alt ? stufeHeute(u.soll, u.eingetragen, coach) : u.soll?.stufe ?? (messgroessePasst(u.soll, coach, u.eingetragen) ? null : soll?.stufe) ?? belastungsstufe(u.soll, u.eingetragen, coach), ...(alt ? { alt, fremd, damals: vorgabeListe(u.soll), neu_leicht: jetztLeichter(u.soll, coach) } : {}), antwort: u.antwort, angebot, start: x.begonnen_am, einheit_id: x.id, kg: u.kg ?? null, vollstaendig: ganz })
      termineJe.set(u.uebung_id, l)
      const f = katalog.get(u.uebung_id)?.grund_id || u.uebung_id
      if (BESTAETIGT.includes(u.antwort)) vorstufe.set(f, Math.min(vorstufe.get(f) ?? Infinity, katalog.get(u.uebung_id)?.level ?? Infinity))
      if (u.antwort === 'zu_schwer' && alter <= RUHIG.tage * 24 * STUNDE) schwerSieben++
    }
  }
  /** Sätze der normalen Stufe einer Ausführung für ihren Stand (entwicklung.js). */
  const saetzeVon = (id) => grundsaetze(katalog.get(id)?.coach?.dosierung)
  // Bewusste Neubewertung einer zurückgestellten Ausführung (07 §2, 10 §1): ein geklärter neuer Einstieg; die Termine davor
  // zählen für ihre Vorgabe nicht mehr (die Belastung bleibt). Ohne Termin danach gilt sie überall als neu, also auch ohne leere Liste.
  // Bei nur gesperrtem Übergang bleibt die bestätigte Stufe (stand()).
  for (const [id, abNeu] of zustand.neubewertung || new Map()) {
    const T = termineJe.get(id)
    if (!T?.length) continue
    const vorher = T.filter(x => ms(x.start) < ms(abNeu))
    if (!vorher.length || !stufenStand(vorher, { saetze: saetzeVon(id) }).zurueckgestellt) continue
    const danach = T.filter(x => ms(x.start) >= ms(abNeu))
    if (danach.length) termineJe.set(id, danach); else termineJe.delete(id)
  }

  // Verlauf je Bewegungsmuster (06 Abschnitt 1): Trainingstage, letzter Einsatz und Rückmeldungen für das Zielniveau. Beim Gleichgewicht
  // zählt jede Linie für sich, sonst bestünde eine Einheit dafür aus einer einzigen Übung.
  // Ohne Rudergerät oder Crosstrainer tragen mehrere Übungen mit dem eigenen Gewicht die Ausdauer: Dann zählt auch dort jede Linie für sich.
  const ausdauerZiel = arten.some(a => a === 'ausdauer' || a === 'gewicht')
  const ohneAusdauergeraet = ausdauerZiel && ![...katalog.values()].some(u => u.coach?.art === 'ausdauer' && u.waehlbar !== false && verfuegbar.has(u.id))
  const musterCache = new Map()
  const musterZu = (u) => {
    let m = musterCache.get(u.id)
    if (!m) { const x = musterVon(u); m = { ...x, id: x.muster === 'balance' || (x.muster === 'kraftausdauer' && ohneAusdauergeraet) ? x.muster + ':' + x.linie : x.muster }; musterCache.set(u.id, m) }
    return m
  }
  const musterVerlauf = new Map()
  for (const [id, T] of termineJe) {
    const u = katalog.get(id)
    if (!u?.coach || !T.length) continue
    const m = musterZu(u).id
    const v = musterVerlauf.get(m) || { ids: [], tage: new Set(), termine: [], zuletzt: null }
    v.ids.push(id)
    for (const t of T) {
      v.tage.add(t.tag)
      v.termine.push({ level: u.level, stufe: t.soll?.stufe, antwort: t.antwort, ms: ms(t.start), tag: t.tag })
      v.zuletzt = Math.max(v.zuletzt ?? -Infinity, ms(t.start))
    }
    musterVerlauf.set(m, v)
  }
  for (const v of musterVerlauf.values()) {
    v.termine.sort((x, y) => x.ms - y.ms)
    v.tage = [...v.tage].sort()
    // Lokale Kalendertage samt heute (05 §4), nicht Stunden: Das Training vom letzten Montag zählt am Montag darauf nicht mehr.
    const seit = (n) => new Set(v.termine.filter(t => BESTAETIGT.includes(t.antwort) && t.tag >= datumPlus(heuteDatum, 1 - n)).map(t => t.tag)).size
    v.tage7 = seit(U.rueckblick_tage); v.tage14 = seit(2 * U.rueckblick_tage)
  }
  const LEER = { ids: [], tage: [], termine: [], zuletzt: null, tage7: 0, tage14: 0 }
  const verlaufVon = (m) => musterVerlauf.get(m) || LEER

  // Zurückgestellte Ausführungen und gesperrte Übergänge bleiben über einen Wiedereinstieg hinweg (10 §2); nur eine Neubewertung hebt sie auf.
  const davor = zustand.abschnitt_ab ? termineJeUebung(einheiten.filter(x => ms(x.begonnen_am) < ms(zustand.abschnitt_ab)), { zone, katalog }) : null
  const staende = new Map()
  const bestaetigterTermin = (id) => [...(termineJe.get(id) || [])].reverse().find(t => BESTAETIGT.includes(t.antwort))
  const standVon = (id) => {
    const c = katalog.get(id)?.coach
    // Höchstwert je Satz aus dem Bereich der Stufe der zuletzt bestätigten Vorgabe (dosierung), sonst wie bisher 7.
    const max = c?.dosierung?.stufen?.[bestaetigterTermin(id)?.soll?.stufe ?? 'regulaer']?.bereich?.[1]
    if (staende.has(id)) return staende.get(id)
    const s = stufenStand(termineJe.get(id) || [], { maximum_pro_satz: max ?? 7, saetze: saetzeVon(id), sperren: { bereich_muede: (c?.bereiche || []).some(b => muede.has(b)), ...(c && !c.dosierung && !(c.schritt ?? c.dynamisch) ? { aktivitaet: 'halten' } : {}) }, neubewertung_ab: zustand.neubewertung?.get(id) ?? null })
    const frueher = davor?.get(id)
    if (frueher) {
      const abNeu = zustand.neubewertung?.get(id)
      const alt = stufenStand([...frueher, ...(termineJe.get(id) || [])].filter(x => !abNeu || ms(x.start) >= ms(abNeu)), { saetze: saetzeVon(id) })
      s.zurueckgestellt ||= alt.zurueckgestellt
      s.gesperrte_uebergaenge = [...new Set([...s.gesperrte_uebergaenge, ...alt.gesperrte_uebergaenge])]
      if (s.angebot && s.gesperrte_uebergaenge.includes(JSON.stringify([s.letzte_bestaetigt, s.angebot]))) s.angebot = null
    }
    staende.set(id, s)
    return s
  }
  /**
   * Lange Pause vor einem Tag: mehr als RUECKKEHR_TAGE ohne diese Ausführung. Wurde ihr Bewegungsmuster in dieser Zeit weiter
   * trainiert, erst nach 28 Tagen. Dehnen, Mobilisieren, Balance und Bewegungskontrolle beginnen nie von vorn (07 §3).
   */
  const pauseVor = (u, letzterTag, bis) => {
    if (!u.coach?.dosierung || W.gilt_nicht_fuer.includes(u.coach.arbeit) || datumPlus(letzterTag, RUECKKEHR_TAGE) >= bis) return false
    if (datumPlus(letzterTag, W.ausser_wenn_das_muster_weiter_trainiert_wurde_bis_tage) < bis) return true
    const muster = verlaufVon(musterZu(u).id).tage.filter(t => t < bis).at(-1)
    return !muster || datumPlus(muster, RUECKKEHR_TAGE) < bis
  }
  /** Beginn der letzten Rückkehr einer Ausführung (erster Termin nach einer langen Pause), sonst null. */
  const rueckkehrSeit = (u) => {
    const T = termineJe.get(u.id) || []
    for (let i = T.length - 1; i > 0; i--) if (pauseVor(u, T[i - 1].tag, T[i].tag)) return ms(T[i].start)
    return null
  }
  // Heute keine Schritte: müde, „Heute lieber ruhig“ oder mehrere Übungen in dieser Woche zu schwer (05 §5).
  const ruhigeWoche = schwerSieben >= RUHIG.anzahl
  const schritteHeute = !e.heute?.ruhig && !muede.has('allgemein') && !ruhigeWoche
  const hochErlaubt = (zi) => HOCH_ERFAHRUNG.includes(profil.erfahrung) && (zi === UZ || HOCH_ZIELE.includes(arten[zi]))
  /** Längste bestätigte Ausdauer der letzten 28 Tage mit einer anderen Übung, in Minuten (Übertrag auf das neue Gerät). */
  const ausdauerSonst = (id) => {
    let m = 0
    for (const [x, T] of termineJe) {
      if (x === id || katalog.get(x)?.coach?.art !== 'ausdauer') continue
      const jung = T.filter(t => datumPlus(t.tag, W.ausser_wenn_das_muster_weiter_trainiert_wurde_bis_tage) >= heuteDatum)
      m = Math.max(m, ausdauerStand(jung).minuten ?? 0)
    }
    return m
  }
  const plaene = new Map()
  /** „Kenne ich schon“ gilt, bis die Person danach bewusst neu beginnt: mit einem Wiedereinstieg oder einer Neubewertung dieser Übung. */
  const istBekannt = (id) => { const ab = zustand.bekannt?.get(id); return !!ab && ![zustand.abschnitt_ab, zustand.neubewertung?.get(id)].some(x => x && ms(x) > ms(ab)) }
  /** Vorgabe einer Ausführung für heute (vorgabe.js), ohne Prüfung von Fristen, Terminen und Zeit. */
  const planVon = (u, zi = 0, { leichtere_stufe = false, hoechstens = Infinity } = {}) => {
    const hoch = hochErlaubt(zi)
    const k = `${u.id}|${hoch}|${leichtere_stufe}|${hoechstens}`
    if (!plaene.has(k)) {
      const T = termineJe.get(u.id) || []
      plaene.set(k, vorgabeAus({ u, termine: T, stand: standVon(u.id), heute: heuteDatum, pause: !!T.length && pauseVor(u, T.at(-1).tag, heuteDatum), seit: rueckkehrSeit(u),
        schritte: schritteHeute && !(u.coach.bereiche || []).some(b => muede.has(b)), neubewertung_ab: zustand.neubewertung?.get(u.id) ?? null, hoch,
        erfahrung: profil.erfahrung, hoechstens, leichtere_stufe, bekannt: istBekannt(u.id), uebertrag: u.coach.art === 'ausdauer' ? ausdauerSonst(u.id) : 0 }))
    }
    return plaene.get(k)
  }
  /** Stufe, mit der eine Ausführung heute mindestens geplant würde (für den Abstand zum nächsten Termin). */
  // Im Prüfmodus einer Vorlage zählt die höhere von Vorlagenstufe (pruefen_stufen) und Coach-Stufe (Review M2): eine Angabe der
  // Vorlage schwächt die Terminprüfung nie ab, eine höhere verschärft sie.
  const stufePlan = (u) => {
    const coach = u.coach?.dosierung ? planVon(u).soll.stufe ?? 'regulaer' : null
    // Angabe der Vorlage: Stufe aus dem Soll ({stufe} oder abgeleitet aus Sätzen und Umfang, stufeAusSoll)
    const s = e.pruefen && e.pruefen_stufen?.[u.id]
    const v = typeof s === 'string' ? s : s && typeof s === 'object' ? (['leicht', 'regulaer', 'hoch'].includes(s.stufe) ? s.stufe : stufeAusSoll(u.coach?.dosierung, s)) : null
    if (!['leicht', 'regulaer', 'hoch'].includes(v)) return coach
    return coach ? hoechste([coach, v]) : v
  }
  /**
   * Erster künftiger Termin, vor den Arbeit in dieser Stufe nicht passt, sonst null: ein Bouldertermin (Griff, Zug, Schultern), sonst eine
   * geplante andere Aktivität mit denselben Bereichen. Mitarbeit braucht nur den Anteil der Frist. voll: Die Stufe zählt auch, wenn die
   * Übung sie nicht hat (Prüfsatz ohne Stufe hoch).
   */
  const terminKonflikt = (c, stufe, bis, voll = false) => {
    if (!termine.length && !andereTermine.length) return null
    const kl = klassenBei(c, stufe ?? undefined, { frueher: voll })
    const zuNah = (t, bereiche) => (c.bereiche || []).some(b => bereiche.includes(b) && !passtVor(t, bis, kl.get(b) || 'leicht', istHaupt(c, b) ? 1 : ANTEIL_MIT))
    return termine.find(t => zuNah(t, BOULDER_BEREICHE)) || andereTermine.find(t => zuNah(t, t.bereiche)) || null
  }
  /** Schlüssel und Werte zu einem solchen Termin (Ausschlussgrund). */
  const terminGrund = (t) => (t.art === 'andere' ? ['termin_andere', { tag: t.datum, name: t.name || null }] : ['termin', { tag: t.datum }])

  /** Stufe eines geplanten Solls für den Abstand zum Termin; in fremder Messgröße vorsichtig wie beim Start (pruefen_stufen). */
  const stufeVon = (c, soll) => (c.dosierung && !messgroessePasst(soll, c) ? hoechste([soll.stufe ?? 'regulaer', stufeAusSoll(c.dosierung, soll)]) : soll.stufe)
  // Eignung je Ausführung; für alle anderen den Grund merken.
  const ausgeschlossen = {}
  // fuersZiel: dieselbe Zählung nur für Übungen, die zu einem Ziel passen (für den genannten Grund).
  /** @type {Record<string, {anzahl: number}>} */
  const fuersZiel = {}
  const merk = (k, info, u = null) => {
    ausgeschlossen[k] = ausgeschlossen[k] || { anzahl: 0, beispiel: info }; ausgeschlossen[k].anzahl++
    if (!u || reihe.some(z => zielnutzen(u, z) > 0)) { fuersZiel[k] = fuersZiel[k] || { anzahl: 0 }; fuersZiel[k].anzahl++ }
  }
  const nurLeicht = tag === 'NUR_LEICHT_UNABHAENGIG_PRUEFEN'
  const schonen = tag === 'GRIFF_ZUG_SCHULTER_SCHONEN'
  const geeignet = []
  /** Zielübungen, deren Schritt davor bestätigt ist. */
  const vorbereitet = new Set()
  // Warum eine schon trainierte Ausführung heute nicht geht: vorübergehend (Erholung, Termin) oder dauerhaft (Gerät, Beschwerde).
  const gesperrtWegen = new Map()
  let zwischen = null
  /** Was eine Ausführung nur heute ausschließt: Bouldertag und Vortag, müde Bereiche, Erholung, persönlicher Abstand, nächster Termin. */
  function heuteGrund(u, c, hinweise) {
    const boulderTeil = c.bereiche.filter(b => BOULDER_BEREICHE.includes(b))
    // Auch leichte Hauptarbeit an Griff, Zug oder Schultern (Armrotation, Schulterdehnen) bleibt am Bouldertag und am Tag davor weg; am
    // Bouldertag selbst kommt nur, was schon bestätigt ist (05 §3: „nur Vertrautes und Leichtes“).
    const boulderHaupt = [...new Set([...boulderTeil, ...(c.haupt || []).filter(b => BOULDER_BEREICHE.includes(b))])]
    // Bei einer ausdrücklichen Wahl (hinweise) sperrt nur, was über „leicht“ hinausgeht.
    const frei = hinweise ? boulderTeil : boulderHaupt
    if (nurLeicht && (c.klasse !== 'leicht' || frei.length || (!hinweise && !(termineJe.get(u.id) || []).some(t => BESTAETIGT.includes(t.antwort))))) return ['bouldertag']
    if (schonen && frei.length) return ['vortag', { bereiche: frei }]
    if (muede.has('allgemein') && (c.klasse !== 'leicht' || !termineJe.has(u.id))) return ['muede']
    if (c.klasse !== 'leicht' && c.bereiche.some(b => muede.has(b))) return ['muede', { bereiche: c.bereiche.filter(b => muede.has(b)) }]
    if (c.klasse !== 'leicht') {
      const frueh = c.bereiche.map(b => ({ b, p: (istHaupt(c, b) ? pruef : pruefMit).get(b) })).filter(x => x.p && x.p.ab > start)
      if (frueh.length) {
        const x = frueh.reduce((a, b) => (b.p.ab > a.p.ab ? b : a))
        // Gesperrt nach dem letzten und vor dem nächsten Bouldertag (04 „Wenn zwischen zwei Bouldertagen wenig Platz bleibt“):
        // erklären und, falls Angaben fehlen, auf das Ergänzen des Eintrags hinweisen (nie zum Passendmachen auffordern).
        // „Zu kurz“ heißt: auch nach Ablauf der Frist passt der Block nicht mehr vor den nächsten Termin (04: 72 h danach, die
        // Dauer und 48 h davor sind zusammen länger als der Abstand zwischen beiden Bouldertagen).
        const boulderFrueh = frueh.filter(y => y.p.ereignis.art === 'bouldern' && BOULDER_BEREICHE.includes(y.b))
        if (!hinweise && boulderFrueh.length && boulderTeil.length && !zwischen) {
          const v = boulderFrueh.reduce((a, b) => (b.p.ab > a.p.ab ? b : a)).p
          const t = terminKonflikt(c, stufePlan(u), v.ab + Math.max(e.minuten || 0, 1) * 60000)
          if (t && t.art !== 'andere') zwischen = { tag: v.ereignis.tag, sporttag_id: v.ereignis.id, termin: t.datum, ergaenzbar: !!v.ereignis.ergaenzbar }
        }
        return ['bereich', { bereich: x.b, ab: new Date(x.p.ab).toISOString(), art: x.p.ereignis.art, tag: x.p.ereignis.tag, klasse: x.p.ereignis.klasse }]
      }
      // Ausdrücklich gewählter persönlicher Abstand gilt nur für die benannte Kombination.
      const pa = zustand.abstaende.filter(a => a.uebung_id === u.id).map(a => ({ a, ab: abstandPruefen(a, c.bereiche, ereignisse, endgrenze).ab }))
        .filter(x => x.ab !== null && x.ab > start).sort((a, b) => b.ab - a.ab)[0]
      if (pa) return ['abstand', { grenze_h: pa.a.grenze_h, ab: new Date(pa.ab).toISOString() }]
      // Ende der Einheit als obere Grenze: verfügbare Zeit (die Einheit dauert höchstens so lange, 04 „W“).
      const t = terminKonflikt(c, stufePlan(u), start + (e.minuten || 0) * 60000)
      if (t) return terminGrund(t)
    }
    return null
  }
  /**
   * Grund, warum eine Ausführung heute nicht automatisch passt ([schlüssel, info]), sonst null. Mit `hinweise` (Prüfung einer
   * ausdrücklichen Wahl, 06_Eigene_Einheiten Schritt 5; Paket A) sind Gründe ohne Sicherheitsbezug nur ein Hinweis: sie kommen
   * in die Liste, und die Prüfung läuft weiter, damit eine spätere Sperre (Beschwerde, Erholung, Bouldertermin) nicht verdeckt wird.
   */
  function eignungsGrund(u, hinweise = null, nurDauer = false) {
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
    // Ärztlich abgeklärt hebt nur das „vorher klären“ auf, nie den Ausschluss darüber.
    const klaeren = (c.klaeren || []).filter(b => beschwerden.has(b) && !abgeklaert.has(b))
    if (klaeren.length) return ['klaeren', { filter: klaeren }]
    if ([...(u.muskeln_primaer || []), ...(u.muskeln_sekundaer || [])].some(m => einschraenkung.has(m))) return ['einschraenkung']
    if (bereicheSchonen.some(b => c.bereiche.includes(b) || c.haupt?.includes(b) || u.muskeln_primaer?.some(m => MUSKEL_BEREICH[b].includes(m)))) return ['einschraenkung']
    if (nurFinger(c) && zuJung && (r = nur('alter'))) return r
    if (!nurDauer && (r = heuteGrund(u, c, hinweise))) return r
    const st = standVon(u.id)
    if (st.zurueckgestellt && (r = nur('zurueckgestellt'))) return r
    // Auflagen zuletzt: nur Ausführungen, die sonst passen würden, zählen für die Frage nach der Bestätigung.
    const fehlt = (c.auflagen || []).filter(a => !bestaetigt.has(a) && !NUR_HINWEIS.includes(a))
    if (fehlt.length && (r = nur('auflage', { fehlt }))) return r
    if (hinweise && (c.auflagen || []).includes('A-HILFE')) hinweise.push(grund('einheiten.eignung.hilfe'))
    // Bestätigt heißt nicht erfüllt, wo der Verlauf es zeigen kann: A-VORSTUFE verlangt eine bestätigte leichtere Ausführung
    // derselben Grundübung, einen bestätigten Lernschritt dorthin oder diese selbst, A-FINGER regelmäßiges Bouldern im Profil.
    if ((c.auflagen || []).includes('A-VORSTUFE') && !(termineJe.get(u.id) || []).some(t => BESTAETIGT.includes(t.antwort)) &&
      !((vorstufe.get(u.grund_id || u.id) ?? Infinity) < (u.level ?? 0)) && !(leichter.get(u.id) || []).some(id => (termineJe.get(id) || []).some(t => BESTAETIGT.includes(t.antwort))) && !vorbereitet.has(u.id) && (r = nur('vorstufe'))) return r
    if ((c.auflagen || []).includes('A-FINGER') && profil.bouldern !== true && (r = nur('vorstufe', { finger: true }))) return r
    return null
  }
  // Weg zur Zielübung (zielweg.js): Dafür zählt nur, was eine Ausführung auf Dauer ausschließt, nicht die Erholung von heute. Fehlt der
  // Zielübung bloß eine Bestätigung, bleibt sie am Ende des Weges stehen, und die App fragt danach. Der bestätigte Schritt davor gilt für
  // sie als leichtere Ausführung (A-VORSTUFE).
  const dauerGrund = (u) => (u.coach && u.waehlbar !== false ? eignungsGrund(u, null, true) : ['nicht_freigegeben'])
  function wegZu(id) {
    const rechnen = () => zielweg(id, { uebungen: [...katalog.values()], termine: termineJe, erfahrung: profil.erfahrung, zone, leichter, geht: u => !dauerGrund(u), zurueckgestellt: u => standVon(u.id).zurueckgestellt,
      wartet: u => { const r = dauerGrund(u); return r?.[0] === 'auflage' || (r?.[0] === 'vorstufe' && !r[1]?.finger) } })
    const w = rechnen()
    if (!w?.bereit || dauerGrund(w.ziel)?.[0] !== 'vorstufe') return w
    vorbereitet.add(id)
    return rechnen()
  }
  if (e.zielweg) {
    const w = wegZu(e.zielweg), g = w && dauerGrund(w.ziel)
    return ende('ZIELWEG', grund('coach.grund.ansicht'), { zielweg: w && { id: w.ziel.id, name: w.ziel.name, moeglich: w.moeglich, bereit: w.bereit, geschafft: w.geschafft, jetzt: w.jetzt, grund: g ? grund('einheiten.eignung.' + g[0], g[1] || {}) : null,
      schritte: w.schritte.map(({ u, stand, tage }) => ({ id: u.id, name: u.name, level: u.level ?? null, stand, tage })) } })
  }
  const wege = reihe.map(z => (z.uebung_id ? wegZu(z.uebung_id) : null))
  /** Weg zu einem Unterziel (unterziel.js) aus dem laufenden Vergleichsabschnitt. Ein geschaffter Schritt gilt für den nächsten als Vorstufe,
   * für den ersten Schritt eines späteren Strangs die Grundlage, die dieser Strang verlangt. */
  function wegZumUnterziel(z) {
    const ab = zustand.abschnitt_ab ? ms(zustand.abschnitt_ab) : -Infinity
    const koennen = Object.fromEntries(Object.entries(z.koennen || {}).filter(([, am]) => ms(am) >= ab))
    const rechnen = () => unterzielWeg({ ...z, koennen }, { uebungen: katalog, einheiten: imAbschnitt, erfahrung: profil.erfahrung, zone, geht: u => !dauerGrund(u), weg: wegZu })
    const w = rechnen()
    if (w?.art !== 'fertigkeit') return w
    const vorher = vorbereitet.size
    for (const s of w.straenge) s.schritte.forEach((x, i) => { if (x.hand || (i > 0 ? s.schritte[i - 1].stand === 'geschafft' : s.grundlage)) for (const id of x.ids) vorbereitet.add(id) })
    return vorbereitet.size > vorher ? rechnen() : w
  }
  if (e.unterziel_wege) {
    // Jedes Unterziel für sich: Was die Person bei einem abgehakt hat, macht beim anderen keinen Schritt planbar.
    const grundstand = new Set(vorbereitet), fuerSich = (z) => { const w = kurz(wegZumUnterziel(z)); vorbereitet.clear(); for (const id of grundstand) vorbereitet.add(id); return w }
    const warum = (u) => { const g = dauerGrund(u); return g ? grund('einheiten.eignung.' + g[0], g[1] || {}) : null }
    const schritt = (x) => ({ id: x.u.id, ids: x.ids, schluessel: x.ids[0], name: x.u.name, level: x.u.level ?? null, kriterium: x.kriterium, best: x.best, erreicht_am: x.erreicht_am ?? null, tage: x.tage ?? null, stand: x.stand, ...(x.wieder ? { wieder: true } : {}), hand: x.hand ?? null, fraglich: !!x.fraglich, ...(x.form ? { form: x.form } : {}), geht: x.geht, grund: x.geht ? null : warum(x.u), ziel: !!x.ziel })
    const kurz = (w) => w && { art: w.art, fertigkeit: w.fertigkeit?.id ?? null, name: w.ziel.u.name, geschafft: w.geschafft, gesamt: w.gesamt, bereit: w.bereit, ziel: schritt(w.ziel),
      straenge: w.straenge.map(s => ({ id: s.id, offen: s.offen, fertig: s.fertig, jetzt: s.jetzt, schritte: s.schritte.map(schritt) })) }
    return ende('UNTERZIELE', grund('coach.grund.ansicht'), { wege: Object.fromEntries((e.unterziele || []).map(z => [z.id, fuerSich(z)])) })
  }
  const unterziel = aktivesUnterziel(e.unterziele || []), uWeg = unterziel && wegZumUnterziel(unterziel)
  for (const u of katalog.values()) {
    if (!u.coach || u.waehlbar === false) continue
    const r = eignungsGrund(u)
    if (!r) { geeignet.push(u); continue }
    if (termineJe.has(u.id)) gesperrtWegen.set(u.id, r[0])
    if (r[0] === 'auflage') { merk('auflage', undefined, u); for (const a of r[1].fehlt) fehlendeAuflagen[a] = (fehlendeAuflagen[a] || 0) + 1; continue }
    merk(r[0], r[1], u)
  }

  if (zwischen) basis.zwischen = zwischen

  // Prüfung vor dem Start (08: „vor dem Start aktuellen Stand nochmals abgleichen“): sind die geplanten Ausführungen noch geeignet?
  // pruefung: automatisch geeignet ja/nein (wie beim Vorschlag). eignung: je Ausführung der Grund (Paket A, „Heute verwenden“):
  // sperrt bei Sicherheitsgründen (Gerät, Prüfung, Beschwerden, Erholung, Bouldertag, Termin), sonst nur Hinweise für eine
  // ausdrückliche Wahl (ungeprüft, Auflage, ausgeblendet, nicht automatisch wählbar). Eine Übung, die es im Katalog nicht mehr gibt, sperrt;
  // die unbekannte Kennung einer eigenen (eben angelegt, noch nicht bewertet) ist nur ein Hinweis.
  if (e.pruefen) {
    const ok = new Set(geeignet.map(u => u.id))
    const eignung = {}
    for (const id of e.pruefen) {
      const u = katalog.get(id)
      if (u ? u.entfallen : /^UEB-/.test(id)) { eignung[id] = { sperrt: true, grund: grund('einheiten.eignung.entfallen'), hinweise: [] }; continue }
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
      eignung[u.id] = r ? { sperrt: true, grund: grund('einheiten.eignung.' + r[0], r[1] || {}), hinweise: [] } : { sperrt: false, grund: null, hinweise: zuJung ? [grund('einheiten.eignung.alter')] : [] }
    }
    // Vorgabe des Coachs je Übung (Hinzufügen, Tauschen, Direktstart): dieselbe wie im Vorschlag, ohne Steigerung.
    const vorgaben = {}
    for (const id of e.pruefen) if (katalog.get(id)?.coach?.dosierung) { const { soll, art, zuletzt_kg } = planVon(katalog.get(id)); vorgaben[id] = { soll, art, ...(zuletzt_kg != null ? { zuletzt_kg } : {}) } }
    return ende('PRUEFUNG', grund('coach.grund.pruefung'), { pruefung: Object.fromEntries(e.pruefen.map(id => [id, ok.has(id)])), eignung, vorgaben })
  }

  // ---- Muster und Zielbezug (06 Abschnitt 1, Schritt 2 bis 4) ----
  const gruppen = new Map()
  for (const u of geeignet) {
    if (e.ohne?.has(u.id)) continue
    const nutzen = reihe.map(z => zielnutzen(u, z))
    if (!nutzen.some(n => n > 0)) continue
    const m = musterZu(u)
    const g = gruppen.get(m.id) || { id: m.id, muster: m.muster, kandidaten: [], nutzen: reihe.map(() => 0) }
    g.kandidaten.push({ u, linie: m.linie, nutzen })
    g.nutzen = g.nutzen.map((n, i) => Math.max(n, nutzen[i]))
    gruppen.set(m.id, g)
  }
  if (![...gruppen.values()].some(g => g.nutzen[0] > 0)) {
    const neben = reihe.slice(1).findIndex((z, i) => [...gruppen.values()].some(g => g.nutzen[i + 1] > 0))
    if (neben >= 0 && !gewaehlt) {
      const z = reihe[neben + 1]
      return ende('NEBENZIEL_ANBIETEN', grund('coach.grund.nur_nebenziel', { ziel: reihe[0].art, neben: z.art }), { ziel: { id: reihe[0].id, art: reihe[0].art }, nebenziel: { id: z.id, art: z.art, text: z.text || null, rang: z.rang }, ausgeschlossen, fehlende_auflagen: fehlendeAuflagen })
    }
    return keinBaustein()
  }
  function keinBaustein() {
    return ende('KEIN_BAUSTEIN', grund('coach.grund.kein_baustein', { haeufigster: haeufigster(fuersZiel) || haeufigster(ausgeschlossen) }), { ziel: { id: reihe[0].id, art: reihe[0].art }, ausgeschlossen, fehlende_auflagen: fehlendeAuflagen })
  }
  // „Andere Vorbereitung versuchen“ beim Hauptziel (07 §3): Grundübungen, mit denen bis zu dieser Wahl dafür trainiert wurde, treten
  // zurück (bleiben aber möglich, wenn sonst nichts passt). Kein Ziel wird herabgestuft.
  const vorbereitung = reihe[0]?.vorbereitung_ab ? ms(reihe[0].vorbereitung_ab) : null
  const zurueck = new Set()
  if (vorbereitung) for (const [id, T] of termineJe) {
    if (T.some(t => ms(t.start) < vorbereitung && ms(t.start) >= vorbereitung - VORBEREITUNG_TAGE * 24 * STUNDE)) zurueck.add(katalog.get(id)?.grund_id || id)
  }

  // ---- Zeit ----
  const fix = festerTeil(e.minuten)
  const netto = (e.minuten || 0) - fix
  const hoechstens = bloeckeMax(e.minuten)
  /** Freie Minuten für einen Ausdauerblock: beim Hauptziel fast die ganze Zeit, beim Gewicht die Hälfte, als Nebenziel ein Drittel. */
  const ausdauerZeit = (zi) => {
    // Ein Unterziel auf einem Ausdauergerät dient zugleich einem Hauptziel Ausdauer oder Gewicht und bekommt dann dessen Zeit.
    const art = arten[zi === UZ && ['ausdauer', 'gewicht'].includes(arten[0]) ? 0 : zi]
    if (zi > 0) return Math.max(5, Math.floor(netto * A.ausdauer_anteil_als_nebenziel))
    return art === 'ausdauer' ? netto - 1 : art === 'gewicht' ? Math.max(5, e.minuten < 30 ? netto - 6 : Math.floor(netto / 2)) : Math.max(5, Math.floor(netto * A.ausdauer_anteil_als_nebenziel))
  }

  // ---- Reihenfolge der Muster für ein Ziel ----
  // 0 = trifft den persönlichen Fokus, 1 = Grundstock des Ziels, darüber Ergänzungen.
  const rang = (art, g, zi) => {
    if (g.nutzen[zi] >= 3) return 0
    const grundbewegung = GRUNDBEWEGUNGEN.includes(g.muster), ergaenzung = ERGAENZUNGEN.includes(g.muster)
    if (art === 'kraft') return grundbewegung ? 1 : ergaenzung ? 2 : 3
    if (art === 'gewicht' || art === 'ausdauer') return AUSDAUERND.includes(g.muster) || grundbewegung ? 1 : ergaenzung ? 2 : 3
    if (art === 'bouldern') return BOULDER_MUSTER.includes(g.muster) && g.nutzen[zi] >= 2 ? 1 : BOULDER_DAZU.includes(g.muster) ? 2 : 3
    return Math.max(1, 3 - g.nutzen[zi])
  }
  // Wer den Grundstock in sieben Tagen schon oft genug trainiert hat, bekommt zuerst eine Ergänzung.
  const satt = (art, g) => ['kraft', 'gewicht', 'bouldern'].includes(art) && verlaufVon(g.id).tage7 >= A.grundstock_satt_ab_arbeitstagen_in_7_tagen
  const ausdauerndId = (id) => AUSDAUERND.includes(id.split(':')[0])
  const letzter = (test) => Math.max(-Infinity, ...[...musterVerlauf].filter(([id]) => test(id)).map(([, v]) => v.zuletzt ?? -Infinity))
  /** Gehört ein Muster zum Grundstock des Ziels? 'satt': ja, aber diese Woche schon oft genug dran. */
  const kern = (g, zi) => { const r = rang(arten[zi], g, zi); return r === 0 ? 'ja' : r > 1 ? null : satt(arten[zi], g) ? 'satt' : 'ja' }
  const ordnungen = new Map()
  function ordnung(zi) {
    if (ordnungen.has(zi)) return ordnungen.get(zi)
    const art = arten[zi]
    const l = musterOrdnen([...gruppen.values()].filter(g => g.nutzen[zi] > 0).map(g => ({ g, id: g.muster, rang: kern(g, zi) === 'satt' ? 2 : rang(art, g, zi), tage7: verlaufVon(g.id).tage7, zuletzt: verlaufVon(g.id).zuletzt }))).map(x => x.g)
    // Zwei Seiten, die beide in jede Einheit gehören, wenn zwei Blöcke passen: beim Gewicht Ausdauer und Kraft (zuerst, was länger
    // nicht dran war), beim Bouldern nach dem ersten Block die Gegenseite.
    const paar = (a, b) => [a, b, ...l.filter(g => g !== a && g !== b)].filter(Boolean)
    let r = l
    if (art === 'gewicht') {
      const ausdauer = l.find(g => AUSDAUERND.includes(g.muster)), kraft = l.find(g => !AUSDAUERND.includes(g.muster))
      r = letzter(ausdauerndId) <= letzter(id => GRUNDBEWEGUNGEN.includes(id)) ? paar(ausdauer, kraft) : paar(kraft, ausdauer)
    } else if (art === 'ausdauer') r = [...l.filter(g => AUSDAUERND.includes(g.muster)), ...l.filter(g => !AUSDAUERND.includes(g.muster))]
    else if (art === 'bouldern' && l.length && !GEGEN_MUSTER.includes(l[0].muster)) r = paar(l[0], l.find(g => GEGEN_MUSTER.includes(g.muster) && g.nutzen[zi] >= 2))
    ordnungen.set(zi, r)
    return r
  }

  // ---- Auswahl innerhalb eines Musters (10 Abschnitt 4) ----
  const geeignetJe = new Map(geeignet.map(u => [u.id, u]))
  const bis = terminBisWechsel(profil.erfahrung)
  // Auch, wenn „Zu schwer“ noch der leichten Stufe einer älteren Dosierung galt und die heutige kleiner ist: Die kennt die Person nicht.
  const zurStufeLeicht = (u) => { const l = (termineJe.get(u.id) || []).at(-1); return !!u.coach.dosierung && ((l?.soll?.stufe ?? 'regulaer') !== 'leicht' || !!l?.neu_leicht) }
  /** Nach „Zu schwer“ schon in der leichten Stufe: weiter nur mit einer leichteren Ausführung aus den Lernschritten. */
  const zuSchwer = (u) => { const s = standVon(u.id); return s.offen_schwer && !s.leichter && !zurStufeLeicht(u) }
  /** Leichtere Ausführung desselben Musters aus den Lernschritten, die nicht selbst gerade zu schwer war. */
  const leichtereZu = (u) => (leichter.get(u.id) || []).map(id => geeignetJe.get(id)).find(x => x && !e.ohne?.has(x.id) && musterZu(x).id === musterZu(u).id && !standVon(x.id).offen_schwer) || null
  /** Zweimal nacheinander ausgelassen oder getauscht: macht einer anderen Platz, bleibt aber möglich. */
  const wirdGemieden = (id) => (gemieden.get(id) || 0) >= GEMIEDEN
  // Passt der anstehende Wechsel in die normale Stufe nicht mehr vor den nächsten Bouldertermin, bringt der leichte Satz nichts Neues:
  // Das Muster ruht, solange etwas anderes möglich ist (notfalls: sonst bliebe die Einheit leer).
  let notfalls = false
  const stockt = (u, zi) => { const a = planVon(u, zi).angebot; return !notfalls && !!a?.vorgewaehlt && !!terminKonflikt(u.coach, a.soll.stufe, start + (e.minuten || 0) * 60000) }
  /** Stammübungen eines Musters, die am längsten zurückliegende zuerst; auch die, die heute nur vorübergehend nicht gehen. Was bei „Andere
   * Einheit“ schon zu sehen war, tritt zurück (mitGezeigten: es zählt trotzdem, weil es weiterläuft). */
  function stammVon(g, zi, mitGezeigten = false) {
    const v = verlaufVon(g.id)
    const r = []
    for (const id of v.ids) {
      if (!mitGezeigten && e.ohne?.has(id)) continue
      const u = katalog.get(id)
      const sperre = geeignetJe.has(id) ? (stockt(u, zi) ? 'termin' : null) : gesperrtWegen.get(id) ?? 'geraet'
      if (DAUERHAFT.has(sperre) || zielnutzen(u, reihe[zi]) !== g.nutzen[zi]) continue
      const a = abschnittVon(termineJe.get(id), v.tage.at(-1))
      if (!a?.aktiv || (vorbereitung && a.letzter < vorbereitung)) continue
      const statt = !sperre && zuSchwer(u) ? leichtereZu(u) : null
      // Ohne leichtere Ausführung, oder wenn sie seitdem schon dran war (dann läuft sie selbst weiter), ist diese Übung abgelöst.
      if (!sperre && zuSchwer(u) && (!statt || ms(termineJe.get(statt.id)?.at(-1)?.start ?? 0) > a.letzter)) continue
      r.push({ u, statt, sperre, linie: musterZu(u).linie, a,
        // Fingerarbeit am Griffbrett löst nie etwas von allein ab: Ein anderer Griff ist eine neue Belastung, die sich die Person aussucht.
        fertig: wirdGemieden(id) || (!nurFinger(u.coach) && (a.bestaetigt >= bis || !!planVon(u, zi).fertig)) })
    }
    return r.sort((x, y) => x.a.letzter - y.a.letzter || (x.u.id < y.u.id ? -1 : 1))
  }
  /** Neue Übungen eines Musters nach Eignung (aufbau.js: neuOrdnen); laufend: seine Stammübungen, die weiterlaufen; abgeloest: die eben
   * abgeschlossenen, denen möglichst eine andere Richtung folgt. */
  function neueVon(g, zi, laufend, abgeloest = []) {
    const belegtDurch = new Set([...laufend.map(x => x.u.id), ...bloecke.map(b => b.uebung_id)])
    for (const x of stammVon(g, zi)) belegtDurch.add(x.u.id) // auch die gerade abgeschlossene ist nicht neu
    // Was schon in der leichten Stufe zu schwer war, setzt so lange aus wie eine Lücke, die einen Abschnitt beendet (10 §1: „vorerst“). Danach zählt es
    // wieder mit, wegen des gesunkenen Zielniveaus hinter Leichterem. Beim zweiten Mal wird es zurückgestellt.
    const kand = g.kandidaten.filter(k => k.nutzen[zi] === g.nutzen[zi] && !belegtDurch.has(k.u.id) && !(zuSchwer(k.u) && abschnittVon(termineJe.get(k.u.id), heuteDatum)?.aktiv))
    const v = verlaufVon(g.id)
    const familien = new Map(), zuletzt = new Map(), nachfolger = new Set()
    for (const id of v.ids) {
      const u = katalog.get(id), T = termineJe.get(id)
      familien.set(u.grund_id || id, (familien.get(u.grund_id || id) || 0) + T.length)
      zuletzt.set(id, ms(T.at(-1).start))
      if (T.some(t => BESTAETIGT.includes(t.antwort) && (t.soll?.stufe ?? 'regulaer') !== 'leicht')) for (const x of u.coach.schwerer || []) nachfolger.add(x)
    }
    const last = LAST_ZIELE.includes(arten[zi]) && profil.erfahrung !== 'neu' && profil.erfahrung && !laufend.some(x => x.u.coach.lastbar)
    return neuOrdnen(kand, { last, ziel: zielniveau(v.termine, profil.erfahrung), linien: new Set([...laufend, ...abgeloest].map(x => x.linie)), nachfolger, getauscht, zurueck, familien, zuletzt,
      geraete: new Set(bloecke.map(b => katalog.get(b.uebung_id).coach.geraet ?? null)), hoch: hochErlaubt(zi) })
  }
  /** Laufende Ergänzungen eines Ziels: nur so viele nebeneinander, dass jede wiederkommt (aufbau.ergaenzungen_laufend_max). */
  let neueErgaenzungen = false, neuDazu = 0
  const laeuftIn = (g, zi) => stammVon(g, zi, true).some(x => !x.fertig)
  const ergaenzungenVoll = (zi) => ordnung(zi).filter(g => !kern(g, zi) && laeuftIn(g, zi)).length >= stufenwert(A.ergaenzungen_laufend_max, e.minuten || 0)
  /** Was ein Muster heute hergibt, beste Wahl zuerst: laufende Stammübung, sonst eine neue Übung, sonst eine abgeschlossene. */
  function auswahlVon(g, zi) {
    const stamm = stammVon(g, zi)
    const laufend = stamm.filter(x => !x.fertig)
    const bereit = laufend.filter(x => !x.sperre)
    if (bereit.length) return bereit.map(x => ({ ...x, rolle: 'stamm' }))
    if (laufend.length) return [] // Die Übung dieses Musters braucht heute noch Erholung oder Abstand: das Muster ruht.
    const ersetzt = stamm.find(x => x.fertig)?.u ?? null
    // Neues nur, wenn es weitergeht: Eine Ergänzung beginnt erst nach den laufenden und nur, wenn dafür ein Platz frei ist. Ohne
    // jeden anderen Block bliebe die Einheit sonst leer.
    if (bloecke.some(b => !b.unterziel) && !kern(g, zi) && (!neueErgaenzungen || (!ersetzt && !laeuftIn(g, zi) && ergaenzungenVoll(zi)))) return []
    // Ruhig heißt: nur Bekanntes, wie es war.
    const neue = schritteHeute || notfalls ? neueVon(g, zi, [], stamm.filter(x => x.fertig)) : []
    return [...neue.slice(0, 40).map(k => ({ u: k.u, rolle: 'neu', ersetzt })), ...stamm.filter(x => x.fertig && !x.sperre).map(x => ({ ...x, rolle: 'stamm' }))]
  }

  // ---- Blöcke ----
  const bloecke = []
  const erledigt = new Set()
  const schritteHoechstens = () => (e.minuten >= A.zweiter_schritt_ab_minuten ? REGELN.steigerung.schritte_pro_einheit_max_ab_45_minuten : REGELN.steigerung.schritte_pro_einheit_max)
  let schritteFrei = schritteHoechstens()
  const arbeitsMinuten = () => bloecke.reduce((a, b) => a + b.minuten, 0) + Math.max(0, bloecke.length - 1) * WECHSEL_MINUTEN
  const freiwillig = (o) => !!o && !o.vorgewaehlt
  const wirksam = (b) => (b.angebot_vorgewaehlt ? b.angebot_soll.stufe : b.soll.stufe)

  /** Block einer Ausführung mit Vorgabe, Angeboten und Zeitbedarf; null, wenn er vor keinen Bouldertermin passt. */
  function blockAus(g, zi, w, { ohneAngebot = false } = {}) {
    const u = w.statt || w.u, c = u.coach
    const plan = planVon(u, zi, { leichtere_stufe: !!w.statt, hoechstens: c.dosierung?.messgroesse === 'dauer_min' ? ausdauerZeit(zi) : Infinity })
    const soll = { ...plan.soll }
    if (c.seitenweise) soll.seitenweise = true
    for (const k of Object.keys(soll)) if (soll[k] === null || soll[k] === undefined) delete soll[k]
    const ende = (x) => start + Math.max(e.minuten || 0, blockMinuten(x)) * 60000
    // Abstand zum nächsten Bouldertermin mit dem Soll, das tatsächlich geplant ist (die Eignung oben rechnet mit derselben
    // Vorgabe; hier zählt vor allem die leichtere Ausführung aus den Lernschritten).
    const konflikt = terminKonflikt(c, stufeVon(c, soll), ende(soll))
    if (konflikt) { merk(...terminGrund(konflikt)); return null }
    // Ein Angebot erscheint nur, wenn auch die neue Stufe vor den nächsten Termin passt (07 §2: Zeit und Erholung vorher prüfen).
    let angebote = [plan.angebot, plan.alternativ].filter(o => o && !ohneAngebot && !(o.soll.stufe !== soll.stufe && terminKonflikt(c, o.soll.stufe, ende(o.soll))))
    if (schritteFrei <= 0) angebote = angebote.filter(o => !freiwillig(o))
    const feld = (o) => { const x = { ...o.soll }; if (c.seitenweise) x.seitenweise = true; return { angebot: vorgabeListe(x), angebot_soll: x, angebot_art: o.art } }
    // Der heutige Termin ist der nächste nach den bestätigten; eine abgeschlossene Übung oder ihr leichterer Ersatz zählt nicht mit.
    const stamm = w.a && !w.fertig && !w.statt ? { n: w.a.bestaetigt + 1, bis } : null
    // Hat der Katalog die Übung seit dem letzten bestätigten Termin anders gezählt oder dosiert, sagt „Warum?“ das dazu.
    const letzter = plan.art === 'vertraut' ? termineJe.get(u.id)?.findLast(x => BESTAETIGT.includes(x.antwort)) : null
    const umgestellt = !!letzter?.alt && (letzter.fremd || JSON.stringify(letzter.damals) !== JSON.stringify(vorgabeListe(soll)))
    return {
      uebung_id: u.id, name: u.name, familie: u.grund_id || u.id, grunduebung: u.grunduebung || null, muster: g.muster, rolle: w.rolle, soll,
      minuten: Math.max(blockMinuten(soll), ...angebote.map(o => blockMinuten({ ...o.soll, ...(c.seitenweise ? { seitenweise: true } : {}) }))),
      art: w.statt ? 'leichtere_stufe' : plan.art, vorgabe: vorgabeListe(soll), stufe: soll.stufe ?? null,
      ...(plan.ursache && !w.statt ? { ursache: plan.ursache } : umgestellt && !w.statt ? { ursache: 'umgestellt' } : {}), ...(plan.art === 'kennenlernen' && vorNeubeginn.has(u.id) ? { neubeginn: true } : {}), ...(plan.kennbar && !w.statt ? { kennbar: true } : {}),
      ...(angebote[0] ? feld(angebote[0]) : {}), ...(angebote[0]?.vorgewaehlt ? { angebot_vorgewaehlt: true } : {}), ...(angebote[1] ? { alternativ: feld(angebote[1]) } : {}),
      fortsetzung: w.rolle === 'stamm', ...(stamm ? { stamm } : {}), ...(w.ersetzt ? { ersetzt: w.ersetzt.name } : {}),
      ...(plan.zuletzt ? { zuletzt: plan.zuletzt } : {}), ...(plan.zuletzt_kg != null ? { zuletzt_kg: plan.zuletzt_kg } : {}),
      ansicht: u.animation ? (u.animation.genau ? 'genau' : 'grunduebung') : 'fehlt', pruefung: c.pruefung, auflagen: c.auflagen || [], bereiche: c.bereiche, lastbar: !!c.lastbar,
      ...(plan.dritter && !w.statt ? { dritter: plan.dritter } : {})
    }
  }
  const linieVon = (b) => musterZu(katalog.get(b.uebung_id))
  /** Bereiche mit Hauptarbeit und alle nicht nur leicht beteiligten Bereiche eines Blocks. */
  const arbeitVon = (b) => {
    const c = katalog.get(b.uebung_id).coach, kl = klassenBei(c, wirksam(b) ?? undefined)
    return { haupt: [...kl.keys()].filter(x => istHaupt(c, x)), beteiligt: [...kl.keys()], grund: linieVon(b).grund }
  }
  /**
   * Überschneidung in der Einheit (06 Abschnitt 1, Schritt 6): je Bereich ein Block mit Hauptarbeit. Ausnahmen: die benannten
   * Kombinationen (umfang.kombinationen) und, wenn genug Zeit ist, eine Ergänzung nach der Grundbewegung im selben Bereich.
   */
  function vertraegt(b) {
    const n = arbeitVon(b)
    // Griffarbeit mit Hauptlast nie neben weiterer fordernder Griffarbeit, wie in einer eigenen Einheit (aktionen.js vorlagePruefen). Beides
    // wechselt sich von Einheit zu Einheit ab, weil zuerst drankommt, was länger zurückliegt.
    const griffHaupt = (x) => !!katalog.get(x.uebung_id).coach.griff_haupt
    if (n.beteiligt.includes('finger_griff') && bloecke.some(y => arbeitVon(y).beteiligt.includes('finger_griff') && (griffHaupt(b) || griffHaupt(y)))) return false
    for (const x of n.haupt) {
      // Zwei Übungen desselben Musters aus verschiedenen Linien nur in langen Einheiten (siehe unten, Schritt 4).
      const andere = bloecke.filter(y => arbeitVon(y).haupt.includes(x) && !(y.muster === b.muster && n.grund))
      if (!andere.length || andere.every(y => kombinierbar(x, b.muster, y.muster, e.minuten))) continue
      if (andere.length > 1 || e.minuten < U.ergaenzung_nach_grundbewegung_im_selben_bereich_ab_minuten || (n.grund && arbeitVon(andere[0]).grund)) return false
    }
    // Mitarbeit in vielen Blöcken: begrenzt für Griff, Schulter und Arme; Rumpf und Beine stützen bei fast jeder freien Übung mit.
    return n.beteiligt.every(x => bloecke.filter(y => arbeitVon(y).beteiligt.includes(x)).length < (U.bloecke_mit_beteiligung_je_bereich_max[x] ?? Infinity))
  }
  /** Fingerarbeit am Griffbrett braucht ein längeres Aufwärmen (Katalog: 10 bis 15 Minuten); es kommt einmal zum festen Teil dazu. */
  const mitFingern = (liste) => liste.some(b => nurFinger(katalog.get(b.uebung_id).coach) && katalog.get(b.uebung_id).coach.griff_haupt)
  const festDazu = (liste) => (mitFingern(liste) ? U.aufwaermen_zusaetzlich_vor_fingerarbeit_minuten : 0)
  const zeitMit = (b, grenze) => zeitbedarf({ bloecke: [...bloecke.map(x => x.minuten), b.minuten], wechsel: bloecke.map(() => WECHSEL_MINUTEN), fix: fix + festDazu([...bloecke, b]), verfuegbar: grenze })
  function aufnehmen(b, g, grenze) {
    if (bloecke.some(x => x.uebung_id === b.uebung_id)) return false // etwa als leichterer Ersatz einer anderen Stammübung schon dabei
    const [gesamt, passt] = zeitMit(b, grenze)
    if (!passt) { if (!bloecke.length) merk('zeit', { minuten: gesamt }); return false }
    if (!vertraegt(b)) return false
    if (b.angebot && !b.angebot_vorgewaehlt) schritteFrei--
    bloecke.push(b); erledigt.add(g.id)
    return true
  }
  /** Muster eines Ziels der Reihe nach aufnehmen, solange Zeit und Platz reichen. */
  function fuellen(zi, grenze, { rolle = null, hoechstensBloecke = hoechstens, muster = ordnung(zi) } = {}) {
    let n = 0
    for (const g of muster) {
      if (bloecke.length >= hoechstensBloecke) break
      if (erledigt.has(g.id)) continue
      for (const w of auswahlVon(g, zi)) {
        if (neueErgaenzungen && w.rolle === 'neu' && neuDazu >= NEU_DAZU && bloecke.some(x => x.rolle !== 'neu')) continue
        const b = blockAus(g, zi, rolle && w.rolle === 'stamm' ? { ...w, rolle } : w)
        if (!b) continue
        if (b.rolle === 'stamm' && !kern(g, zi)) b.rolle = 'ergaenzung'
        if (aufnehmen(b, g, grenze)) { n++; if (neueErgaenzungen && w.rolle === 'neu') neuDazu++; break }
      }
    }
    return n
  }

  /**
   * Zielübung (zielweg.js): der Schritt, der auf dem Weg dorthin dran ist, als ein Block je Einheit vor allem anderen und ohne die Grenze
   * der Stammübungen. Fristen, Beschwerden, Geräte und Auflagen gelten wie sonst; braucht er heute Erholung, plant der Coach ohne ihn.
   */
  function wegBlock(zi, rolle = null) {
    const w = wege[zi]
    const u = w?.schritte[w.jetzt]?.u
    if (!u || !geeignetJe.has(u.id) || e.ohne?.has(u.id) || bloecke.length >= hoechstens || (!schritteHeute && !termineJe.has(u.id))) return false
    const m = musterZu(u), b = erledigt.has(m.id) ? null : blockAus({ id: m.id, muster: m.muster }, zi, { u, rolle: rolle || (termineJe.has(u.id) ? 'stamm' : 'neu') })
    return !!b && aufnehmen(Object.assign(b, { zielweg: { ziel: reihe[zi].id, uebung_id: w.ziel.id, name: w.ziel.name, ...(w.bereit ? { fehlt: dauerGrund(w.ziel)?.[1]?.fehlt || [] } : {}) } }), m, e.minuten)
  }

  /**
   * Unterziel (17_Unterziel): ein Schritt aus einem seiner Stränge, höchstens ein Block je Einheit. Fristen, Beschwerden, Geräte und Auflagen
   * gelten wie sonst; geht der erste Strang heute nicht, kommt der nächste. erste: der Block, den das Hauptziel mindestens braucht.
   */
  function unterzielBlock(erste = null) {
    if (!uWeg || bloecke.length >= hoechstens) return false
    for (const x of kandidaten(uWeg, jetzt)) {
      const u = x.schritt.u, m = geeignetJe.has(u.id) ? musterZu(u) : null
      if (!m || e.ohne?.has(u.id) || erledigt.has(m.id) || (!schritteHeute && !termineJe.has(u.id))) continue
      const b = blockAus({ id: m.id, muster: m.muster }, UZ, { u, rolle: 'unterziel' })
      const freihalten = !erste || (u.coach.art === 'ausdauer' && katalog.get(erste.uebung_id).coach.art === 'ausdauer') ? 0 : erste.minuten + WECHSEL_MINUTEN
      if (!b || !zeitMit(b, e.minuten - freihalten)[1]) continue
      const naechster = x.strang.schritte[x.strang.jetzt], g = naechster && !naechster.geht ? dauerGrund(naechster.u) : null
      // Ein Prüfsatz kann mehr sein als geplant: Er braucht vor dem nächsten Termin den Abstand der hohen Stufe.
      const probe = schritteHeute && probeFaellig(x.schritt, b.soll, imAbschnitt, { jetzt, zone }) && !terminKonflikt(u.coach, 'hoch', start + (e.minuten || 0) * 60000, true)
      Object.assign(b, { unterziel: { id: unterziel.id, uebung_id: unterziel.uebung_id, name: unterziel.name ?? uWeg.ziel.u.name, strang: x.strang.id, schritt: x.index + 1, von: x.strang.schritte.length, kriterium: x.schritt.kriterium, best: x.schritt.best?.satz ?? null,
        ...(x.erhalten ? { erhalten: true } : {}), ...(probe ? { probe: true } : {}), ...(g?.[0] === 'auflage' ? { fehlt: g[1].fehlt } : {}) } })
      // Ein Versuch je Übung: kein weiterer Schritt daneben.
      if (probe) for (const k of ['angebot', 'angebot_soll', 'angebot_art', 'angebot_vorgewaehlt', 'alternativ', 'dritter']) delete b[k]
      const saetze = saetzeFuerMarke(x.schritt, b.soll, u.coach, probe)
      if (saetze > (b.soll.saetze || 1)) {
        while (b.soll.saetze < saetze) b.soll = mitSatz(b.soll)
        // Ein Angebot in derselben Stufe behält so viele Sätze: Wer es annimmt, soll die Marke noch erreichen können.
        const heben = (x) => { while (x && x.stufe === b.soll.stufe && (x.saetze || 1) < saetze) x = mitSatz(x); return x }
        for (const a of [b, b.alternativ]) if (a?.angebot_soll) { a.angebot_soll = heben(a.angebot_soll); a.angebot = vorgabeListe(a.angebot_soll) }
        b.vorgabe = vorgabeListe(b.soll); b.minuten = Math.max(b.minuten, ...[b.soll, b.angebot_soll, b.alternativ?.angebot_soll].filter(Boolean).map(blockMinuten)); delete b.dritter
        if (!zeitMit(b, e.minuten - freihalten)[1]) continue
      }
      if (aufnehmen(b, m, e.minuten)) return true
    }
    return false
  }

  // Nebenziele (02_Ziele, 06 Abschnitt 1): ab 30 Minuten gehört ein Platz dem Ziel, das am längsten nichts bekommen hat, bei weniger
  // Zeit nur, wenn es eine Woche her ist. Trifft schon ein Block des Hauptziels das Nebenziel, ist es bedient.
  const bedient = (zi) => bloecke.some(b => (wege[zi]?.schritte[wege[zi].jetzt] ? b.zielweg?.ziel === reihe[zi].id : zielnutzen(katalog.get(b.uebung_id), reihe[zi]) >= 2))
  // Ein Nebenziel mit Zielübung bedient nur ein Schritt ihres Wegs, nicht jede Übung, die ihm auch nützt.
  const zuletztFuer = (zi) => {
    const weg = new Set((wege[zi]?.schritte || []).map(s => s.u.id))
    return Math.max(-Infinity, ...[...termineJe].filter(([id]) => { const u = katalog.get(id); return weg.size ? weg.has(id) : u?.coach && zielnutzen(u, reihe[zi]) >= 2 }).map(([, T]) => ms(T.at(-1).start)))
  }
  const nebenziele = reihe.map((z, zi) => ({ zi, zuletzt: zi ? zuletztFuer(zi) : 0 })).slice(1)
    .filter(x => ordnung(x.zi).length && (e.minuten >= A.nebenziel_ab_minuten || start - x.zuletzt >= (A.nebenziel_bei_weniger_zeit_nach_tagen * 24 - TOLERANZ_H) * STUNDE))
    .sort((a, b) => a.zuletzt - b.zuletzt || a.zi - b.zi)
  let reserve = 0
  for (const { zi } of nebenziele) {
    const b = ordnung(zi).flatMap(g => auswahlVon(g, zi).slice(0, 1).map(w => blockAus(g, zi, w))).find(Boolean)
    if (b && fix + b.minuten <= e.minuten) { reserve = b.minuten + WECHSEL_MINUTEN; break }
  }
  // 0 · die Zielübung des Hauptziels, danach die des Nebenziels, das an der Reihe ist: Später wäre ihr Muster in langen Einheiten schon
  // vom Grundstock belegt.
  wegBlock(0)
  // Das Unterziel teilt sich diesen Platz mit den Nebenzielen, bis die Zeit für beide reicht: zuerst, was länger nicht dran war. Unter 30
  // Minuten kommt es wie sie nur nach einer Woche dran. Das Hauptziel behält immer Zeit für mindestens eine Übung.
  const geteilt = (e.minuten || 0) < RU.mit_nebenziel_ab_minuten, uZuletzt = Math.max(-Infinity, ...einheiten.filter(x => unterziel && x.uebungen.some(u => u.unterziel === unterziel.id && begonnen(u))).map(x => ms(x.begonnen_am)))
  const uDarf = !!uWeg && (e.minuten >= A.nebenziel_ab_minuten || start - uZuletzt >= (A.nebenziel_bei_weniger_zeit_nach_tagen * 24 - TOLERANZ_H) * STUNDE) && (!geteilt || !nebenziele.length || uZuletzt <= nebenziele[0].zuletzt)
  const erste = uDarf && !bloecke.length ? ordnung(0).flatMap(g => auswahlVon(g, 0).slice(0, 1).map(w => blockAus(g, 0, w))).find(Boolean) : null
  if (uDarf && unterzielBlock(erste) && geteilt) { reserve = 0; nebenziele.length = 0 }
  if (reserve && wege[nebenziele[0].zi]?.schritte.length && wegBlock(nebenziele[0].zi, 'nebenziel')) reserve = 0
  /** Der Block des Unterziels zählt nicht als Übung für das Hauptziel. */
  const fremde = () => bloecke.filter(b => b.unterziel).length
  // 1 · Grundstock des Hauptziels mit der Zeit, die das Nebenziel übrig lässt; passt so gar nichts, bekommt das Hauptziel alles.
  const grundstock = ordnung(0).filter(g => kern(g, 0) === 'ja')
  if (!fuellen(0, e.minuten - reserve, { muster: grundstock, hoechstensBloecke: hoechstens - (reserve ? 1 : 0) }) && !fuellen(0, e.minuten - reserve, { hoechstensBloecke: 1 + fremde() }) && reserve) fuellen(0, e.minuten, { hoechstensBloecke: 1 + fremde() })
  // Zu wenig Zeit oder Abstand für die nächste Stufe: dieselben Übungen in der bisherigen, kürzeren Vorgabe.
  notfalls = true
  if (bloecke.length === fremde()) for (const g of ordnung(0)) {
    if (auswahlVon(g, 0).some(w => { const b = blockAus(g, 0, w, { ohneAngebot: true }); return b && aufnehmen(b, g, e.minuten) })) break
  }
  // Passt nur etwas fürs Unterziel und dient das dem Hauptziel nicht, gibt es wie ohne Unterziel keinen Vorschlag.
  if (!bloecke.length || (bloecke.length === fremde() && !bedient(0))) return keinBaustein()
  notfalls = false
  // 2 · Nebenziel, 3 · die zweite Stammübung eines Musters kennenlernen.
  if (reserve) for (const { zi } of nebenziele) {
    if (bedient(zi)) continue
    if (wegBlock(zi, 'nebenziel') || fuellen(zi, e.minuten, { rolle: 'nebenziel', hoechstensBloecke: Math.min(hoechstens, bloecke.length + 1) })) break
  }
  if (bloecke.length < hoechstens && schritteHeute && !bloecke.some(b => b.rolle === 'neu')) {
    for (const g of ordnung(0)) {
      if (!kern(g, 0)) continue
      const laufend = stammVon(g, 0).filter(x => !x.fertig)
      // Ein Muster, das oft trainiert wird, verträgt eine zweite Stammübung; kurz vor dem Wechsel lernt man schon die nächste kennen.
      if (!laufend.length || laufend.filter(x => x.a.bestaetigt < bis - 1).length >= stammPlaetze(verlaufVon(g.id))) continue
      if (neueVon(g, 0, laufend).slice(0, 10).some(k => { const b = blockAus(g, 0, { u: k.u, rolle: 'neu' }); return b && aufnehmen(b, g, e.minuten) })) break
    }
  }
  // 4 · laufende Ergänzungen und, was diese Woche schon oft dran war; in langen Einheiten Erfahrener eine zweite Übung je Muster.
  fuellen(0, e.minuten)
  if (e.minuten >= A.zweite_uebung_je_muster.ab_minuten && A.zweite_uebung_je_muster.erfahrung.includes(profil.erfahrung)) {
    let frei = A.zweite_uebung_je_muster.je_einheit_max
    for (const g of ordnung(0)) {
      const erste = bloecke.find(b => b.muster === g.muster && linieVon(b).grund && b.rolle !== 'neu')
      if (!erste || !kern(g, 0) || frei <= 0 || bloecke.length >= hoechstens) continue
      for (const x of stammVon(g, 0).filter(y => !y.fertig && !y.sperre && y.u.id !== erste.uebung_id && y.linie !== linieVon(erste).linie)) {
        const b = blockAus(g, 0, { ...x, rolle: 'stamm' })
        if (b && aufnehmen(b, g, e.minuten)) { frei--; break }
      }
    }
  }
  // 5 · übrige Ziele, zuerst das Unterziel.
  if (!bloecke.some(b => b.unterziel)) unterzielBlock()
  for (let zi = 1; zi < reihe.length; zi++) fuellen(zi, e.minuten, { rolle: 'nebenziel' })
  // 6 · Restzeit: ein dritter Satz, zuerst bei den Grundbewegungen und dort, wo er schon bestätigt ist; neue sind vorgewählt.
  let neueSaetze = schritteHoechstens()
  const stelle = (b) => (linieVon(b).grund ? 0 : 2) + (b.dritter === 'bestaetigt' ? 0 : 1)
  for (const b of bloecke.filter(x => x.dritter).sort((x, y) => stelle(x) - stelle(y))) {
    const neu = b.dritter === 'moeglich'
    if (neu && (b.angebot || neueSaetze <= 0)) continue
    // Ein Schritt in derselben Stufe bekommt ihn auch; die hohe Stufe hat ihre eigene geprüfte Satzzahl.
    // Aus einem Satz werden zwei: Jetzt braucht es die Pause der Stufe.
    const satzMehr = (x) => { const y = mitSatz(x); y.pause_s ??= katalog.get(b.uebung_id)?.coach?.dosierung?.stufen?.[y.stufe]?.pause_s; return y }
    const soll = satzMehr(b.soll), mehr = b.angebot && !neu ? [b, b.alternativ].filter(Boolean).map(({ angebot_soll: x }) => (x.stufe === soll.stufe ? satzMehr(x) : x)) : []
    const minuten = Math.max(blockMinuten(soll), ...mehr.map(blockMinuten))
    if (arbeitsMinuten() - b.minuten + minuten + fix + festDazu(bloecke) > e.minuten) continue
    b.minuten = minuten
    if (neu) { neueSaetze--; Object.assign(b, { angebot: vorgabeListe(soll), angebot_soll: soll, angebot_art: 'satz', angebot_vorgewaehlt: true }); continue }
    b.soll = soll; b.vorgabe = vorgabeListe(soll)
    if (mehr[0]) { b.angebot_soll = mehr[0]; b.angebot = vorgabeListe(mehr[0]) }
    if (mehr[1]) { b.alternativ.angebot_soll = mehr[1]; b.alternativ.angebot = vorgabeListe(mehr[1]) }
  }
  for (const b of bloecke) delete b.dritter
  // 7 · eine neue Ergänzung, wenn dann immer noch Zeit ist (neben laufender Arbeit höchstens eine neue Übung je Einheit).
  neueErgaenzungen = true
  for (let zi = 0; zi < reihe.length; zi++) fuellen(zi, e.minuten, zi ? { rolle: 'nebenziel' } : {})
  for (const b of bloecke) delete b.dritter

  const haupt = bloecke.find(b => !b.unterziel) ?? bloecke[0]
  const reihenfolge = einheitOrdnen(bloecke.map(b => ({ b, muster: b.muster, grund: linieVon(b).grund, rolle: b.rolle })), arten[0]).map(x => x.b)
  bloecke.splice(0, bloecke.length, ...reihenfolge)
  const angebote = bloecke.filter(b => b.angebot).map(b => ({ uebung_id: b.uebung_id, von: b.vorgabe, zu: b.angebot, art: b.angebot_art }))
  const mehrFest = festDazu(bloecke), summe = arbeitsMinuten() + fix + mehrFest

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
    const vorgabe = vorgabeListe(gemacht.get(u) ?? u.soll), k = JSON.stringify(vorgabe)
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
    // eingetragene), auch der vorige Termin derselben Ausführung. Stabile Sortierung nach der Endgrenze, Suche nach der Obergrenze.
    const liste = mitGrenze.filter(({ x }) => x.bereiche.some(y => c.bereiche.includes(y))).sort((a, z) => a.g - z.g)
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

  /** Das aktive Unterziel in dieser Einheit: dabei oder warum heute nicht (der Grund des Schritts, der dran wäre; platz: Er passte, war aber nicht an der Reihe). */
  function unterzielStand() {
    const x = uWeg && kandidaten(uWeg, jetzt)[0], g = x && !geeignetJe.has(x.schritt.u.id) ? eignungsGrund(x.schritt.u) : null
    const dabei = bloecke.some(b => b.unterziel)
    return { id: unterziel.id, uebung_id: unterziel.uebung_id, name: unterziel.name ?? uWeg?.ziel.u.name ?? unterziel.uebung_id, dabei, ...(!dabei && g ? { grund: grund('einheiten.eignung.' + g[0], g[1] || {}) } : {}), ...(!dabei && !g && x ? { platz: true } : {}) }
  }
  const zielZiel = reihe[0]
  const hinweise = []
  // Kein eigener Hinweis zur Prüfung im Vorschlag (Entscheidung vom 20.12.2026); die Angabe steht auf der Übungsseite.
  if (einheiten.some(x => start - ms(x.begonnen_am) < STD.hoch * STUNDE && x.uebungen.some(u => !u.uebung_id && begonnen(u)))) hinweise.push(grund('coach.hinweis.frei'))
  // Am Bouldertag kein Hinweis auf den Test (04); er bleibt für die nächste Anfrage erhalten.
  if (!(bouldertermin(heuteDatum) && !ohneBouldern) && testHinweis({ abschnitt_ab: zustand.abschnitt_ab, hinweis_gezeigt: zustand.test_hinweis, tests: e.tests })) hinweise.push(grund('coach.hinweis.test'))
  // Andere Aktivität in den letzten 72 h mit Intensität, aber ohne Körperbereiche: zählt nicht für die Erholung (05 §3).
  if (sporttage.some(s => s.art === 'andere' && s.status === 'stattgefunden' && aktivitaetsklasse(s.intensitaet ?? null) && !(s.bereiche || []).length
    && s.datum <= heuteDatum && s.datum >= datumPlus(heuteDatum, -3))) hinweise.push(grund('alltag.hinweis.andere_ohne_bereich'))
  if (ruhigeWoche) hinweise.push(grund('coach.hinweis.ruhige_woche'))
  if (arten[0] !== zielZiel.art) hinweise.push(grund('coach.hinweis.ziel_ohne_bereich'))
  if (arten[0] === 'ausdauer' && ohneAusdauergeraet) hinweise.push(grund('coach.hinweis.ausdauer_ohne_geraet'))
  // Der Bereich, der am längsten wartet, statt des erstbesten Beispiels: sonst nennt der Satz eine zu frühe Uhrzeit.
  const spaet = warten.length ? warten.reduce((x, y) => (y.p.ab > x.p.ab ? y : x)) : null
  const tagGrund = schonen ? grund('coach.grund.vortag') : nurLeicht ? grund('coach.grund.nur_leicht')
    : ausgeschlossen.bereich ? grund('coach.grund.bereich_frueh', spaet ? { bereich: spaet.b, ab: new Date(spaet.p.ab).toISOString(), art: spaet.p.ereignis.art, tag: spaet.p.ereignis.tag, klasse: spaet.p.ereignis.klasse } : ausgeschlossen.bereich.beispiel) : null
  const g = grund(`coach.grund.${haupt.art}`, { ziel: zielZiel.art, name: haupt.name, fortsetzung: haupt.fortsetzung })
  return ende('VORSCHLAG', g, {
    tag_grund: tagGrund, ziel: { id: zielZiel.id, art: zielZiel.art, gewaehlt: !!gewaehlt }, hinweise, ausgeschlossen, angebote, ...(unterziel ? { unterziel: unterzielStand() } : {}),
    fehlende_auflagen: fehlendeAuflagen,
    einheit: { minuten: summe, fix: fix + mehrFest, wechsel: WECHSEL_MINUTEN, aufwaermen: aufwaermen(fix, mehrFest, bloecke, katalog), uebungen: bloecke }
  })
}

/**
 * Der maßgebliche Grund, wenn nichts passt: zuerst, was nur heute gilt (Zeit, Erholung, Termine), dann, was an der Person oder ihren
 * Angaben liegt, zuletzt Geräte und Prüfung. Innerhalb einer Gruppe der häufigste. Auflagen gibt es immer viele; sie erklären nur etwas,
 * wenn sonst nichts im Weg ist.
 */
const GRUENDE = [['zeit'], ['bereich', 'termin', 'termin_andere', 'vortag', 'bouldertag', 'muede', 'abstand'], ['beschwerde', 'klaeren', 'einschraenkung', 'zurueckgestellt', 'ausgeblendet', 'alter'], ['auflage', 'vorstufe'], ['geraet']]
function haeufigster(a) {
  for (const g of [...GRUENDE, Object.keys(a)]) {
    const best = g.filter(k => a[k]).sort((x, y) => a[y].anzahl - a[x].anzahl)[0]
    if (best) return best
  }
  return null
}

/**
 * Was in den festen Teil vor der ersten Übung gehört (06 Abschnitt 2 „Aufwärmen“): lockere Bewegung, ein leichter Satz vor der
 * ersten fordernden Übung mit verstellbarem Gewicht und leichte Griffe vor Fingerarbeit. Der Rest ist Aufbau und Ausklang.
 */
function aufwaermen(fix, dazu, bloecke, katalog) {
  const c = (b) => katalog.get(b.uebung_id).coach
  const schwer = bloecke.find(b => b.lastbar && (b.angebot_vorgewaehlt ? b.angebot_soll.stufe : b.stufe) !== 'leicht')
  return { minuten: Math.ceil(fix / 2) + dazu, ...(schwer ? { leichter_satz: schwer.uebung_id } : {}), ...(bloecke.some(b => nurFinger(c(b)) || c(b).griff_haupt) ? { griff: true } : {}) }
}
