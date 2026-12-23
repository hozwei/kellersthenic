// Was der Coach je Ausführung aus dem Katalog liest (15_Katalog_Anforderungen). Seit Katalog 1.33 (Schritt 3e) sind
// K1, K2, K3 und K11 im Katalog: „geprüft, mit Belegen“ (Uebungskatalog/11_Fachliche_Pruefung/00_Verfahren.md),
// keine Freigabe durch eine Fachperson und keine medizinische Freigabe. Der Coach liest
//   sicherheit.pruefung + sicherheit.einsatz (Ergebnis, Auflagen, Ausschluss- und Klärungsfilter),
//   belastung[] (Bereich, Rolle, Hauptarbeit, Belastungsklasse je Dosierstufe),
//   dosierung (Messgröße, je Seite, Stufen leicht/regulär/hoch, Intervall),
//   vergleichsgruppe.kennung (gemeinsamer Pausenvergleich, 05_Uebungswechsel).
// Nur für Ausführungen ohne Prüfung (NICHT_BEWERTET) und eigene Übungen leitet der Coach die Bereiche weiter aus den
// Muskeln ab (Annahme); solche Ausführungen schlägt er nie automatisch vor, sie zählen nur als frühere Belastung.

/** Muskeln je Körperbereich; ein Muskel darf zu mehreren gehören. */
export const MUSKEL_BEREICH = {
  finger_griff: ['fingerbeuger_tief', 'fingerbeuger_oberfl', 'unterarmbeuger', 'handbeuger_ulnar', 'handbeuger_radial', 'daumenadduktor', 'daumengegensteller'],
  zug: ['latissimus', 'bizeps', 'brachialis', 'oberarmspeiche', 'rautenmuskeln', 'schulter_hinten'],
  schulter: ['schulter_vorn', 'schulter_mitte', 'schulter_hinten', 'rotatoren', 'saegemuskel', 'trapez'],
  druck: ['brust', 'trizeps', 'schulter_vorn'],
  beine: ['quadrizeps', 'gesaess', 'beinbeuger', 'waden', 'adduktoren', 'abduktoren', 'hueftbeuger', 'schienbein', 'fibularis'],
  rumpf: ['bauch', 'bauch_seite', 'rueckenstrecker', 'quadratus_lumborum'],
  // Nur Halsmuskeln; zählt nicht als Schulter vor dem Bouldertag (Verfahren Abschnitt 4).
  nacken: ['hals']
}
export const BEREICHE = Object.keys(MUSKEL_BEREICH)
/** Ergebnisse der fachlichen Prüfung, die automatische Vorschläge erlauben (mit Auflage erst nach Bestätigung). */
export const GEPRUEFT = ['GEPRUEFT', 'GEPRUEFT_MIT_AUFLAGE']
/** Auflagen des Verfahrens (Abschnitt 2); der Text steht im Katalog (sicherheit.einsatz.auflagen[].text). */
export const AUFLAGEN = ['A-HILFE', 'A-ANLEITUNG', 'A-VORSTUFE', 'A-FINGER', 'A-SPRUNG', 'A-SCHNELL', 'A-ABLAGE', 'A-FIXPUNKT']
/** Station „Geführte Stange als Fixpunkt“: Der ganze Körper hängt oder stützt an einer Stange, die nicht dafür gebaut ist. Ohne bestätigte
 * Sicherung kein Vorschlag (02_Geraeteprofil: „Ohne belegte Eignung der Verriegelung … gesperrt“). Der Text steht hier, weil die Auflage
 * aus der Station folgt und nicht aus der einzelnen Übung. */
const FIXPUNKT = 'Geführte Stange als Fixpunkt'
export const FIXPUNKT_TEXT = 'Nur, wenn deine geführte Stange unabhängig vom normalen Haken gegen Drehen, Abheben und Lösen gesichert ist.'
/** Auflagen, die nur als Sicherheitshinweis erscheinen und keine Bestätigung verlangen (L17, Entscheidung vom 21.12.2026:
 * „Hinweis statt Pflicht“): der Coach schlägt die Übung auch allein vor und zeigt den Hinweis. */
export const NUR_HINWEIS = ['A-HILFE']
export const STUFEN = ['leicht', 'regulaer', 'hoch']
const RANG = { leicht: 0, regulaer: 1, hoch: 2 }
export const hoechste = (klassen) => klassen.reduce((a, k) => (RANG[k] > RANG[a] ? k : a), 'leicht')
/** Geräte, die mit den Händen gehalten werden: belasten den Griff auch bei einer Beinübung (V16). */
const HALTEN = new Set(['kurzhanteln', 'load', 'kettlebell', 'sz_hantel', 'langhantel_frei', 'scheiben', 'ball'])
/** Geräte, an denen sich die Last in Stufen ändern lässt (freie Gewichte, Kabelzug mit Zusatzscheiben). Nur dort gibt es am oberen
 * Ende einer Stufe den nächsten Lastschritt (07_Entwicklung, „Wie groß ist ein Schritt?“). */
const LASTBAR = new Set(['kurzhanteln', 'kettlebell', 'sz_hantel', 'langhantel_frei', 'scheiben', 'load', 'maxxus_81'])
/** Stationen der Kraftstation, an denen der eigene Körper die Last ist (Stange nur als fester Griff). */
const KOERPERLAST = ['Fester Klimmzugrahmen', FIXPUNKT]
/** Geräte zum Hängen oder Greifen. */
const HAENGEN = new Set(['bar', 'lowbar', 'ringe', 'sprossenwand', 'drehboard', 'tolymp', 'grip', 'giboard_1', 'giboard_2'])

/** Art der Arbeit aus der Klasse der fachlichen Prüfung (Verfahren Abschnitt 5). Das freie Feld „art“ des Katalogs gilt nur ohne
 * Prüfung: dort heißt auch Dehnen, Balance oder Bewegungskontrolle oft „Kraft“. */
const ART_AUS_KLASSE = { kraft: 'kraft', kraft_klein: 'kraft', schnellkraft: 'kraft', halten: 'halten', finger: 'halten', kraftausdauer: 'kraftausdauer', ausdauer: 'ausdauer',
  balance: 'balance', kontrolle: 'kontrolle', mobil: 'beweglichkeit', dehnen: 'beweglichkeit' }

/** Art der Arbeit für Klasse, Dosis und Zielbezug (ohne Prüfung). */
function artKlasse(art, geraet) {
  const a = String(art || '').toLowerCase()
  if (geraet === 'crosstrainer' || geraet === 'rudergeraet') return 'ausdauer'
  if (a.startsWith('beweglichkeit')) return 'beweglichkeit'
  if (a.includes('balance') || a.includes('gleichgewicht') || a === 'bewegungskontrolle') return 'balance'
  if (a.includes('halte')) return 'halten'
  if (a.includes('ausdauer')) return 'kraftausdauer'
  return 'kraft'
}

const zahlAus = (v) => {
  if (typeof v === 'number') return v
  const m = typeof v === 'string' && v.match(/\d+/)
  return m ? Number(m[0]) : null
}
const paar = (x) => (Array.isArray(x) && x.length === 2 && x.every(n => Number.isFinite(n) && n >= 0) ? [x[0], x[1]] : null)

/** Dosierung aus dem Katalog in kompakter, geprüfter Form (ungültige Stufen fallen weg); null ohne nutzbare Stufe. */
function dosierungLesen(d) {
  if (!d || typeof d !== 'object' || !['wiederholungen', 'haltezeit_s', 'dauer_min'].includes(d.messgroesse)) return null
  const stufen = {}
  for (const s of STUFEN) {
    const x = d.stufen?.[s]
    const saetze = paar(x?.saetze), bereich = paar(x?.bereich)
    if (saetze && bereich && saetze[0] >= 1) stufen[s] = { saetze, bereich, pause_s: Number.isFinite(x.pause_s) ? x.pause_s : null }
  }
  if (!stufen.leicht) return null
  const iv = d.intervall
  const intervall = iv && paar(iv.wiederholungen) && Number.isFinite(iv.entlastung_s) ? { wiederholungen: paar(iv.wiederholungen), entlastung_s: iv.entlastung_s } : null
  return { messgroesse: d.messgroesse, je_seite: !!d.je_seite, stufen, ...(intervall ? { intervall } : {}) }
}

/** Bereiche aus den Muskeln (nur ohne Prüfung): erheblich beteiligte Muskeln, Griff auch beim Halten und Hängen. */
export function bereicheAusMuskeln(d) {
  const m = d.muskeln || {}
  const erheblich = new Set([...(m.primaer || []), ...(m.sekundaer || [])])
  const stabil = new Set(m.stabilisierend || [])
  const geraet = d.umgebung?.geraet
  const bereiche = []
  for (const [b, liste] of Object.entries(MUSKEL_BEREICH)) {
    if (liste.some(x => erheblich.has(x)) || (b === 'finger_griff' && (liste.some(x => stabil.has(x)) || HALTEN.has(geraet) || HAENGEN.has(geraet)))) bereiche.push(b)
  }
  const primaer = new Set(m.primaer || [])
  const haupt = Object.entries(MUSKEL_BEREICH).filter(([, liste]) => liste.some(x => primaer.has(x))).map(([b]) => b)
  return { bereiche, haupt, griff: MUSKEL_BEREICH.finger_griff.some(x => erheblich.has(x)) || HAENGEN.has(geraet) }
}

/**
 * Merkmale für den Coach aus einer Ausführung des Katalogs (ganze Ausführung oder die Felder, die bestand.js liest).
 * bereiche: alle Bereiche mit nicht nur leichter Arbeit in irgendeiner Stufe (Schutzregeln, Müdigkeit, Bouldertag);
 * last: Bereich → {Dosierstufe → Belastungsklasse} (Fristen nach der tatsächlich geplanten oder ausgeführten Stufe);
 * haupt: Bereiche mit Hauptarbeit (belastung[].haupt), sonst Bereiche der primären Muskeln: Nebenarbeit braucht nur die halbe Frist;
 * arbeit: Klasse der Prüfung (kraft, kraft_klein, halten, …), null ohne Prüfung; lastbar: Last in Stufen einstellbar;
 * klasse: höchste Klasse bei regulärer Dosis; dosierung: Stufen aus dem Katalog (null ohne Prüfung oder nicht freigegeben);
 * dosierung_seit: Katalogversion, mit der sich die Dosierung zuletzt geändert hat, sonst null (frühere Termine: gemacht.js, dosierungAlt).
 */
export function coachMerkmale(d) {
  const geraet = d.umgebung?.geraet
  const art = artKlasse(d.art, geraet)
  const halten = art === 'halten' || /halte|statisch/i.test(d.belastungsart || '')
  const pruefung = typeof d.sicherheit?.pruefung === 'string' ? d.sicherheit.pruefung : 'NICHT_BEWERTET'
  const einsatz = d.sicherheit?.einsatz || {}
  const belastung = (Array.isArray(d.belastung) ? d.belastung : []).filter(b => BEREICHE.includes(b?.bereich) && b.stufe && typeof b.stufe === 'object')
  const geprueft = GEPRUEFT.includes(pruefung) || pruefung === 'NICHT_FREIGEGEBEN'
  let bereiche, last, klasse, griffHaupt, haupt
  if (geprueft && belastung.length) {
    last = {}
    for (const b of belastung) {
      const s = {}
      for (const st of STUFEN) if (RANG[b.stufe[st]] !== undefined) s[st] = b.stufe[st]
      if (!Object.keys(s).length) continue
      // Doppelte Einträge eines Bereichs: je Stufe die höhere Klasse (vorsichtig im Zweifel).
      const alt = last[b.bereich] || {}
      for (const st of Object.keys(s)) alt[st] = alt[st] ? hoechste([alt[st], s[st]]) : s[st]
      last[b.bereich] = alt
    }
    bereiche = BEREICHE.filter(b => last[b] && Object.values(last[b]).some(k => k !== 'leicht'))
    const regulaer = Object.values(last).map(s => s.regulaer ?? s.leicht ?? 'leicht')
    klasse = hoechste(regulaer)
    griffHaupt = belastung.some(b => b.bereich === 'finger_griff' && b.haupt)
    haupt = BEREICHE.filter(b => belastung.some(x => x.bereich === b && x.haupt))
  } else {
    const a = bereicheAusMuskeln(d)
    bereiche = a.bereiche
    klasse = art === 'beweglichkeit' || art === 'balance' ? 'leicht' : 'regulaer'
    // Ohne geprüfte Stufen gilt für jede Dosis die Klasse der Art (wie vor 1.33).
    last = Object.fromEntries(bereiche.map(b => [b, { leicht: klasse, regulaer: klasse, hoch: klasse === 'leicht' ? 'leicht' : 'hoch' }]))
    griffHaupt = a.griff
    haupt = a.haupt
  }
  const dosierung = GEPRUEFT.includes(pruefung) && belastung.length ? dosierungLesen(d.dosierung) : null
  const t = d.training || {}
  // Entwurfsdosis nur für Ausführungen ohne Dosierung (frühere Belastung, Vorschau); nie für automatische Vorschläge.
  const dosis = art === 'ausdauer' ? { dauer_s: 600 }
    : art === 'beweglichkeit' ? { saetze: 2, dauer_s: 30 }
      : halten ? { saetze: 2, dauer_s: 20 }
        : { saetze: zahlAus(t.saetze) || 2, wiederholungen: zahlAus(t.wiederholungen) || 8 }
  const schwerer = (d.verbindungen || []).filter(v => v.lernschritt && v.lernschritt.ausgang === d.id && typeof v.lernschritt.ziel === 'string').map(v => v.lernschritt.ziel)
  const liste = (x, muster) => (Array.isArray(x) ? [...new Set(x.filter(k => typeof k === 'string' && muster.test(k)))] : [])
  // Art der Arbeit aus der Prüfung (Verfahren Abschnitt 3): gemeinsame Vergleiche nur für dynamische Kraft (kraft, kraft_klein);
  // ein Schritt um eine Wiederholung nur, wo die Messgröße Wiederholungen ist (nie bei Haltezeit, Dauer, Dehnen, Balance).
  const pklasse = dosierung && typeof einsatz.klasse === 'string' ? einsatz.klasse : null
  const dynAlt = !halten && (art === 'kraft' || art === 'kraftausdauer')
  const dynamisch = dosierung ? (pklasse ? ['kraft', 'kraft_klein'].includes(pklasse) : dynAlt && dosierung.messgroesse === 'wiederholungen') : dynAlt
  const schritt = dosierung ? dosierung.messgroesse === 'wiederholungen' && !['dehnen', 'mobil', 'balance', 'ausdauer'].includes(pklasse ?? '') : dynAlt
  const gruppe = typeof d.vergleichsgruppe?.kennung === 'string' && d.vergleichsgruppe.kennung ? d.vergleichsgruppe.kennung : null
  return {
    bereiche, haupt, last, klasse, art: ART_AUS_KLASSE[pklasse ?? ''] ?? art, arbeit: pklasse, lastbar: LASTBAR.has(geraet) && !KOERPERLAST.includes(d.umgebung?.kraftstation?.station), geraet: geraet ?? null,
    dynamisch, schritt, seitenweise: dosierung ? dosierung.je_seite : /je seite|wechselseitig/i.test(d.seite || ''),
    dosis, dosierung, dosierung_seit: dosierung && typeof d.dosierung.seit === 'string' ? d.dosierung.seit : null, schwerer: [...new Set(schwerer)],
    pruefung, geprueft: GEPRUEFT.includes(pruefung), auflagen: liste([...(einsatz.auflagen || []).map(a => a?.kennung), ...(d.umgebung?.kraftstation?.station === FIXPUNKT ? ['A-FIXPUNKT'] : [])], /^A-[A-Z]{2,20}$/),
    aus: liste(einsatz.ausschluss_filter, /^B-[A-Z]{1,3}$/), klaeren: liste(einsatz.vorher_klaeren_filter, /^B-[A-Z]{1,3}$/),
    grund: pruefung === 'NICHT_FREIGEGEBEN' && typeof einsatz.grund === 'string' ? einsatz.grund.slice(0, 400) : null,
    gruppe, bouldern: !!d.bouldern?.nutzen, griff_haupt: griffHaupt
  }
}

/**
 * Belastungsklasse je Bereich bei einer Dosierstufe (ohne leichte Bereiche). Unbekannte Stufe: regulär. frueher: Belastung aus dem
 * Verlauf; gibt es die Stufe hoch in der heutigen Dosierung nicht mehr, war Hauptarbeit damals trotzdem hoch.
 */
export function klassenBei(c, stufe, { frueher = false } = {}) {
  const st = STUFEN.includes(stufe) ? stufe : 'regulaer'
  const je = new Map()
  for (const b of c.bereiche || []) {
    const s = c.last?.[b]
    const k = s ? (s[st] ?? (frueher && st === 'hoch' && s.regulaer === 'regulaer' && c.haupt?.includes(b) ? 'hoch' : s.regulaer) ?? s.leicht ?? c.klasse) : c.klasse
    if (k && k !== 'leicht') je.set(b, k)
  }
  return je
}

/**
 * Vorgabe (Soll einer Übung der Einheit) aus einer Dosierstufe: untere Grenze von Sätzen und Bereich (vorsichtig im
 * Zweifel), Pause der Stufe, Messgröße, je Seite, Intervall. hoechstens_saetze begrenzt beim Kennenlernen (05 umfang).
 * @param {any} dosierung @param {string} stufe @param {{hoechstens_saetze?: number}} [opt]
 */
export function sollAusStufe(dosierung, stufe, { hoechstens_saetze } = {}) {
  const x = dosierung?.stufen?.[stufe]
  if (!x) return null
  const saetze = Math.max(1, Math.min(x.saetze[0], hoechstens_saetze ?? Infinity))
  const wert = x.bereich[0]
  const soll = { stufe, saetze }
  if (dosierung.messgroesse === 'wiederholungen') soll.wiederholungen = wert
  else if (dosierung.messgroesse === 'haltezeit_s') soll.dauer_s = wert
  else { soll.dauer_s = wert * 60; soll.saetze = 1 }
  if (x.pause_s != null && soll.saetze > 1) soll.pause_s = x.pause_s
  if (dosierung.intervall) soll.intervall = { haenge: dosierung.intervall.wiederholungen[0], entlastung_s: dosierung.intervall.entlastung_s }
  if (dosierung.je_seite) soll.seitenweise = true
  return soll
}

/**
 * Stufe eines frei eingetragenen Solls (Vorlage aus dem Editor, ohne Angabe der Stufe) aus der Dosierung: die höchste Stufe,
 * deren Untergrenze von Sätzen oder Umfang erreicht ist und die über der Obergrenze der Stufe darunter liegt. Ohne passende
 * Angabe leicht. Für den Abstand zum Bouldertermin im Prüfmodus (Review M2); null ohne Dosierung.
 * @param {any} dosierung @param {any} soll
 */
export function stufeAusSoll(dosierung, soll) {
  if (!dosierung?.stufen?.leicht || !soll) return null
  const wert = dosierung.messgroesse === 'wiederholungen' ? Math.max(Number(soll.wiederholungen) || 0, ...(Array.isArray(soll.wdh_saetze) ? soll.wdh_saetze.map(Number) : []))
    : dosierung.messgroesse === 'haltezeit_s' ? Number(soll.dauer_s) || 0 : (Number(soll.dauer_s) || 0) / 60
  const saetze = Number(soll.saetze) || 0
  // Nur Werte in einer anderen Messgröße (eigene Vorlage, frühere Dosierung): vorsichtig nach der Zahl der Sätze.
  const wdh = soll.wiederholungen != null || !!soll.wdh_saetze?.length
  if (dosierung.messgroesse === 'wiederholungen' ? !wdh && soll.dauer_s != null : wdh && soll.dauer_s == null) return stufeFremd(dosierung, saetze)
  let stufe = 'leicht', vorher = dosierung.stufen.leicht
  for (const s of ['regulaer', 'hoch']) {
    const x = dosierung.stufen[s]
    if (!x) continue
    if ((saetze >= x.saetze[0] && saetze > vorher.saetze[1]) || (wert >= x.bereich[0] && wert > vorher.bereich[1])) stufe = s
    vorher = x
  }
  return stufe
}

/** Stufe nach der Zahl der Sätze, wenn die Werte in einer anderen Messgröße stehen als die Dosierung. */
export function stufeFremd(dosierung, saetze) {
  const { regulaer: r, hoch: h } = dosierung.stufen
  return h && r && saetze >= h.saetze[0] && saetze > r.saetze[1] ? 'hoch' : r && saetze >= r.saetze[0] ? 'regulaer' : 'leicht'
}

/** Leichtere Stufen als Umkehrung der Lernschritte über die ganze Übersicht: id → [leichtere ids]. */
export function leichtereStufen(zeilen) {
  const je = new Map()
  for (const z of zeilen) for (const s of z.coach?.schwerer || []) { if (!je.has(s)) je.set(s, []); je.get(s).push(z.id) }
  return je
}
