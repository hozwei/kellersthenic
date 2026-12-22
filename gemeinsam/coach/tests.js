// Grund- und Zusatztests (Fachkonzept 03_Ausgangslage, 03_Grundtest, 03_Zusatztests, 03_Testkarten, 03_A2_Zugkraft,
// 03_A2_Einstiegsgewicht, 03_Testauswertung). Ausführung und Vergleichbarkeit sind getrennt: ein Ergebnis kann gültig sein,
// ohne mit dem letzten vergleichbar zu sein. Läuft unverändert in App und Server.
import { lokal, ms } from './zeit.js'
import { zuJungFuerFinger } from './vorgabe.js'

/** Der gemeinsame Grundtest: drei Aufgaben für alle, rund 14 Minuten; jede Aufgabe ist freiwillig. */
export const GRUNDTEST = [
  { test: 'knie_wand', einheit: 'cm', seiten: true, bedingungen: [], braucht: ['wand', 'massband'] },
  { test: 'wandliegestuetz', einheit: 'wdh', max: 5, bedingungen: ['fussabstand_cm', 'anstrengung', 'gleich_wie_letztes'], braucht: ['wand'] },
  { test: 'aufstehen_30s', einheit: 'wdh', sekunden: 30, bedingungen: ['sitzhoehe_cm', 'zaehlweise', 'anstrengung'], braucht: ['wand', 'stuhl'] }
]
export const GRUNDTEST_MINUTEN = 14
/** Vorlauf vor dem Startton des 30-Sekunden-Timers (03_Grundtest, Abschnitt 5, Schritt 3). */
export const VORLAUF_SEKUNDEN = 5
export const STATUS = ['abgeschlossen', 'teilweise', 'unsicher', 'ausgelassen', 'abgebrochen']
/** Gründe für ein vorzeitiges Ende oder eine fehlende Messung (Status je Aufgabe mit Grund, 03_Grundtest Regel 3). */
export const GRUENDE = ['warnzeichen', 'kontrolle', 'unterbrochen', 'hilfsmittel_fehlt', 'nicht_messbar', 'zeit', 'keine_lust', 'anderer']
export const HILFSMITTEL = ['wand', 'stuhl', 'massband']
/** Selbsteinschätzung beim Start ohne Test (03_Ausgangslage „Ohne Test anfangen“). */
export const EINSCHAETZUNG = ['regelmaessig', 'gelegentlich', 'kaum', 'weiss_nicht']

/**
 * Die 14 Testkarten (03_Testkarten). minuten: [von, bis] für die Karte nach geeigneter Vorbereitung, null = Dauer offen.
 * ueb: Bezug im Katalog (Gerätewahl); ohne_geraet: auch ohne passende Ausführung möglich. koerperlich: Befinden,
 * Tagesregel und Abbruch gelten (B1–B4 sind Rückblicke nach einem ohnehin unternommenen Versuch). wert: Messgröße oder null;
 * ergebnisse: Auswahl nach dem Versuch (je Variante möglich). vergleich: Bedingungen, die eine Reihe festlegen.
 * richtung: höher = besser, null = beschreibend (keine Bestwerte). bereiche: belastete Bereiche (Erholung, 05). finger: Hängen am
 * Griffbrett, wie jede Fingerarbeit nur für Erwachsene.
 */
export const ZUSATZKARTEN = {
  A1: { gruppe: 'A', koerperlich: true, minuten: [6, 10], ohne_geraet: true, ueb: ['UEB-000268', 'UEB-000269'], varianten: ['gehen', 'crosstrainer', 'rudergeraet'],
    wert: { einheit: 'min', max: 600 }, felder: ['strecke_m', 'pausen', 'stufe', 'frequenz', 'anstrengung'], nur: { stufe: ['crosstrainer', 'rudergeraet'], frequenz: ['crosstrainer', 'rudergeraet'] },
    vergleich: ['variante', 'strecke_m', 'stufe'], richtung: null, bereiche: [] },
  A2: { gruppe: 'A', koerperlich: true, minuten: [3, 5], erste_minuten: [10, 15], ohne_geraet: false, ueb: ['UEB-000296', 'UEB-000297', 'UEB-000390', 'UEB-000043', 'UEB-000336'],
    varianten: ['latzug', 'schraeghang', 'rudern', 'klimmzug', 'klimmzug_unterstuetzt'], wert: { einheit: 'kg', max: 500 }, felder: [], vergleich: ['variante', 'geraet', 'griff', 'sitz', 'unterstuetzung', 'endregel'],
    richtung: 'hoeher', bereiche: ['zug', 'schulter', 'finger_griff'], gefuehrt: true },
  A3: { gruppe: 'A', koerperlich: true, minuten: [2, 3], ohne_geraet: true, ueb: ['UEB-000201', 'UEB-000003'], varianten: ['knie', 'boden', 'andere'],
    wert: { einheit: 'wdh', max: 5 }, felder: ['anstrengung'], vergleich: ['variante'], richtung: null, bereiche: ['druck', 'schulter'] },
  A4: { gruppe: 'A', koerperlich: true, minuten: [2, 4], ohne_geraet: true, ueb: ['UEB-000110', 'UEB-000228'], varianten: ['unterarm', 'seit'], seiten: ['seit'],
    wert: { einheit: 's', max: 600, grenze: 'zeitgrenze_s' }, felder: ['zeitgrenze_s', 'anstrengung'], vergleich: ['variante', 'zeitgrenze_s'], richtung: 'hoeher', bereiche: ['rumpf'] },
  A5: { gruppe: 'A', koerperlich: true, minuten: [2, 3], ohne_geraet: true, ueb: ['UEB-000215', 'UEB-000216', 'UEB-001036'], varianten: ['huefte', 'huefte_einbeinig', 'waden', 'waden_einbeinig'],
    seiten: ['huefte_einbeinig', 'waden_einbeinig'], wert: { einheit: 'wdh', max: 5 }, felder: ['unterstuetzung', 'anstrengung'], vergleich: ['variante', 'unterstuetzung'], richtung: null, bereiche: ['beine'] },
  A6: { gruppe: 'A', koerperlich: true, minuten: [2, 3], ohne_geraet: true, ueb: [], varianten: ['linie', 'alltag'], wert: null, felder: ['schritte'],
    ergebnisse: ['ohne_halt', 'kurzer_kontakt', 'mehrfach_halt', 'durchgehend_halt', 'vorzeitig_beendet'], vergleich: ['variante', 'schritte'], richtung: null, bereiche: [] },
  A7: { gruppe: 'A', koerperlich: true, minuten: [2, 3], ohne_geraet: true, ueb: [], varianten: ['knie_sitz', 'wandmarke'], seiten: ['knie_sitz', 'wandmarke'], wert: null, felder: [],
    ergebnisse: ['erreicht', 'mit_ausweichen', 'nicht_erreicht', 'unsicher'], vergleich: ['variante'], richtung: null, bereiche: [] },
  B1: { gruppe: 'B', koerperlich: false, minuten: [1, 1], ohne_geraet: true, ueb: [], varianten: [], wert: null, felder: ['passage'], seiten_frei: true,
    ergebnisse: ['direkt', 'nachgesetzt', 'umgestellt', 'nicht_erreicht', 'unklar'], vergleich: ['passage'], richtung: null, bereiche: [] },
  B2: { gruppe: 'B', koerperlich: false, minuten: [1, 1], ohne_geraet: true, ueb: [], varianten: [], wert: null, felder: ['passage'], seiten_frei: true,
    ergebnisse: ['gehalten', 'ungewollt_geloest', 'bewusst_geloest', 'nicht_erreicht', 'unklar'], vergleich: ['passage'], richtung: null, bereiche: [] },
  B3: { gruppe: 'B', koerperlich: false, koerperlich_bei: ['sprossenwand'], minuten: [1, 3], ohne_geraet: true, ueb: ['UEB-001024'], varianten: ['wand', 'sprossenwand'], seiten: ['sprossenwand'],
    wert: null, felder: ['passage'], nur: { passage: ['wand'] }, ergebnisse: { wand: ['ja', 'nein', 'unklar'], sprossenwand: ['kontrolliert', 'mit_ausweichen', 'nicht_erreicht', 'unsicher'] },
    ergebnis2: { wand: ['gelungen', 'nicht_gelungen', 'nicht_versucht'] }, vergleich: ['variante', 'passage'], richtung: null, bereiche: [] },
  B4: { gruppe: 'B', koerperlich: false, minuten: [1, 1], ohne_geraet: true, ueb: [], varianten: [], wert: null, felder: ['passage'],
    ergebnisse: ['plan_umgesetzt', 'andere_loesung', 'offen', 'nicht_erreicht', 'keine_idee'], vergleich: ['passage'], richtung: null, bereiche: [] },
  B5: { gruppe: 'B', koerperlich: true, minuten: null, ohne_geraet: false, ueb: ['UEB-000344'], varianten: [], vertraut: true, wert: { einheit: 's', max: 600, grenze: 'zeitgrenze_s' },
    felder: ['geraet', 'griff', 'armwinkel', 'unterstuetzung', 'zeitgrenze_s', 'anstrengung'], ergebnisse: ['grenze_erreicht', 'frueher_beendet', 'unklar'],
    vergleich: ['geraet', 'griff', 'armwinkel', 'unterstuetzung', 'zeitgrenze_s'], richtung: 'hoeher', bereiche: ['zug', 'schulter', 'finger_griff'] },
  B6: { gruppe: 'B', koerperlich: true, finger: true, minuten: null, ohne_geraet: false, ueb: ['UEB-001051', 'UEB-001053', 'UEB-001054'], varianten: [], vertraut: true, wert: { einheit: 's', max: 600, grenze: 'zeitgrenze_s' },
    felder: ['griff', 'tiefe_mm', 'griffart', 'unterstuetzung', 'zeitgrenze_s', 'anstrengung'], ergebnisse: ['grenze_erreicht', 'frueher_beendet', 'unklar'],
    vergleich: ['griff', 'tiefe_mm', 'griffart', 'unterstuetzung', 'zeitgrenze_s'], richtung: 'hoeher', bereiche: ['finger_griff', 'zug', 'schulter'] },
  B7: { gruppe: 'B', koerperlich: true, finger: true, minuten: null, ohne_geraet: false, ueb: ['UEB-001051', 'UEB-001053', 'UEB-001054'], varianten: [], vertraut: true, wert: { einheit: 'anzahl', max: 50, grenze: 'soll' },
    felder: ['griff', 'tiefe_mm', 'griffart', 'unterstuetzung', 'soll', 'halte_s', 'pause_s', 'anstrengung'], ergebnisse: null,
    vergleich: ['griff', 'tiefe_mm', 'griffart', 'unterstuetzung', 'soll', 'halte_s', 'pause_s'], richtung: 'hoeher', bereiche: ['finger_griff', 'zug', 'schulter'] }
}
export const ZUSATZCODES = Object.keys(ZUSATZKARTEN)
/** Bedingungen, die zum Vergleich gehören (gleiche Werte = gleiche Reihe). Die Anstrengung bleibt eine Beobachtung. */
const VERGLEICH = { knie_wand: [], wandliegestuetz: ['fussabstand_cm'], aufstehen_30s: ['sitzhoehe_cm', 'zaehlweise'] }
/**
 * Bewertungsrichtung (Bestwert) nur, wo ein höherer Wert eindeutig besser ist: mehr Bewegungsweite ist kein allgemeines
 * Ziel (Knie zur Wand, 03_Grundtest Abschnitt 3), bei fünf gedeckelten Wiederholungen gibt es keinen Bestwert.
 */
const RICHTUNG = { knie_wand: null, wandliegestuetz: null, aufstehen_30s: 'hoeher' }
/** Richtung für den Seitenvergleich („links wiederholt kleiner“ beschreibt nur die Werte, 03_Testauswertung §2). */
const SEITEN_RICHTUNG = { knie_wand: 'hoeher', zusatz_A4: 'hoeher', zusatz_A5: 'hoeher' }
const GRUND_BEREICHE = { knie_wand: [], wandliegestuetz: ['druck', 'schulter'], aufstehen_30s: ['beine'] }
/**
 * Was eine Aufgabe außer ihren Bereichen fordert: Gelenke und Körperstellen als Beschwerden (Kennungen des Katalogs), abgeleitet aus dem
 * beschriebenen Ablauf (03_Grundtest, 03_Testkarten), und ihre Muskeln. Brustdruck und Schwindel sperren jede körperliche Aufgabe, eine
 * akute Verstauchung jede im Stand oder mit Fußstütz.
 */
const STUETZ = { beschwerden: ['B-S', 'B-E', 'B-H'], muskeln: ['brust', 'trizeps', 'schulter_vorn'] }
const ZUG = { beschwerden: ['B-S', 'B-E', 'B-H', 'B-F', 'B-N'], muskeln: ['latissimus', 'bizeps', 'brachialis', 'oberarmspeiche', 'fingerbeuger_tief', 'fingerbeuger_oberfl'] }
const SCHUTZ = {
  knie_wand: { beschwerden: ['B-A', 'B-K'], muskeln: ['waden'] }, wandliegestuetz: { beschwerden: ['B-A', ...STUETZ.beschwerden], muskeln: STUETZ.muskeln },
  aufstehen_30s: { beschwerden: ['B-A', 'B-K', 'B-G', 'B-L'], muskeln: ['quadrizeps', 'gesaess'] },
  zusatz_A1: { beschwerden: ['B-A', 'B-K', 'B-G'], muskeln: [] }, zusatz_A2: ZUG, zusatz_A3: { beschwerden: ['B-A', 'B-L', 'B-N', ...STUETZ.beschwerden], muskeln: [...STUETZ.muskeln, 'bauch'] },
  zusatz_A4: { beschwerden: ['B-A', 'B-S', 'B-E', 'B-L', 'B-N'], muskeln: ['bauch', 'bauch_seite'] }, zusatz_A5: { beschwerden: ['B-A', 'B-K', 'B-G', 'B-L'], muskeln: ['gesaess', 'beinbeuger', 'waden'] },
  zusatz_A6: { beschwerden: ['B-A'], muskeln: [] }, zusatz_A7: { beschwerden: ['B-S', 'B-G', 'B-L'], muskeln: [] }, zusatz_B3: { beschwerden: ['B-A', 'B-G'], muskeln: [] },
  zusatz_B5: ZUG, zusatz_B6: ZUG, zusatz_B7: ZUG
}
export const testSchutz = (test) => { const s = SCHUTZ[test]; return s ? { beschwerden: ['B-C', 'B-D', ...s.beschwerden], muskeln: s.muskeln } : { beschwerden: [], muskeln: [] } }

export const karte = (test) => (typeof test === 'string' && test.startsWith('zusatz_') ? ZUSATZKARTEN[test.slice(7)] || null : null)
/** Belastete Bereiche einer Testaufgabe (Erholung und Prüfung vor dem Test). */
export const testBereiche = (test) => GRUND_BEREICHE[test] || karte(test)?.bereiche || []
/** Körperliche Aufgabe? (Befinden, Tagesregel, Abbruch; B3 nur in der Heimvariante an der Sprossenwand.) */
export const koerperlich = (test, variante = null) => { const k = karte(test); return k ? (k.koerperlich || (k.koerperlich_bei || []).includes(variante)) : test !== 'einschaetzung' }
const vergleichsSchluessel = (test) => VERGLEICH[test] || karte(test)?.vergleich || []
export const richtung = (test) => RICHTUNG[test] ?? karte(test)?.richtung ?? null

/**
 * Gültiger Messwert? Nur abgeschlossene Aufgaben aus einem Test oder bestätigten Training; nie eine Probe (A2) oder eine
 * Selbsteinschätzung. Ein unterbrochener 30-s-Versuch hat keinen Wert (G08), keine Hochrechnung. Auswahlkarten zählen mit Ergebnis.
 */
export const gueltig = (t) => t.status === 'abgeschlossen' && !t.bedingungen?.probe && t.bedingungen?.quelle !== 'selbst' && t.test !== 'einschaetzung' &&
  // Eine veränderte oder unsichere Ausführung (A2) ist dokumentiert, aber kein Vergleichs- oder Bestwert (03_A2_Zugkraft).
  !(t.bedingungen?.ausfuehrung && t.bedingungen.ausfuehrung !== 'wie_vereinbart') &&
  ((t.wert !== null && t.wert !== undefined) || !!t.bedingungen?.ergebnis)
/** Aufbau ungeklärt oder anders als beim letzten Mal: die Messung bleibt im Verlauf, dient aber nicht als früherer Vergleichswert. */
export const aufbauUnklar = (t) => !!t.bedingungen?.gleich_wie_letztes && t.bedingungen.gleich_wie_letztes !== 'ja'
const vergleichbar = (t) => gueltig(t) && !aufbauUnklar(t)
const gleicheReihe = (a, b) => a.test === b.test && (a.seite ?? null) === (b.seite ?? null) && vergleichsSchluessel(a.test).every(k => (a.bedingungen?.[k] ?? null) === (b.bedingungen?.[k] ?? null))
const rund = (x) => Math.round(x * 100) / 100
const zeitAb = (a, b) => ms(a.gemessen_am) - ms(b.gemessen_am)
/** Bedingungen, die eine Reihe festlegen (Variante, Gerät, Endregel …), als [schlüssel, wert] ohne leere Werte; für Auswertung und PDF. */
export const reihenMerkmale = (t) => vergleichsSchluessel(t.test).map(k => [k, t.bedingungen?.[k] ?? null]).filter(([, v]) => v !== null && v !== '')

/**
 * Vergleich eines neuen Ergebnisses mit der letzten passenden Messung desselben Profils (03_Grundtest, Regel 4).
 * Ergebnis {art: 'erster'|'vergleich'|'neue_reihe'|'ohne_wert', frueher?, differenz?, kategorie?}
 */
export function vergleich(neu, frueher) {
  if (!gueltig(neu)) return { art: 'ohne_wert' }
  if (neu.bedingungen?.gleich_wie_letztes && neu.bedingungen.gleich_wie_letztes !== 'ja' && neu.test === 'wandliegestuetz') return { art: 'neue_reihe' }
  const passend = frueher.filter(t => t.id !== neu.id && vergleichbar(t) && gleicheReihe(t, neu) && ms(t.gemessen_am) < ms(neu.gemessen_am)).sort((a, b) => zeitAb(b, a))
  const gleicheAufgabe = frueher.some(t => t.id !== neu.id && t.test === neu.test && (t.seite ?? null) === (neu.seite ?? null) && gueltig(t))
  if (!passend.length) return { art: gleicheAufgabe ? 'neue_reihe' : 'erster' }
  const f = passend[0]
  const frueherKurz = { id: f.id, wert: f.wert ?? null, gemessen_am: f.gemessen_am, anstrengung: f.bedingungen?.anstrengung ?? null, ergebnis: f.bedingungen?.ergebnis ?? null }
  if (neu.wert === null || neu.wert === undefined || f.wert === null || f.wert === undefined) return { art: 'vergleich', kategorie: true, frueher: frueherKurz }
  return { art: 'vergleich', frueher: frueherKurz, differenz: rund(Number(neu.wert) - Number(f.wert)) }
}

/**
 * Testauswertung einer Messung (03_Testauswertung §1): seit dem Einstieg, seit dem Wiedereinstieg (erste vergleichbare
 * Messung nach einer bestätigten Pause), seit dem letzten Test und persönlicher Bestwert (nur mit Bewertungsrichtung).
 * Zahlenreihen der vergleichbaren Messungen vor der neuen. Ergebnis null ohne gültigen Zahlenwert.
 */
export function auswertung(neu, frueher, { abschnitt_ab = null } = {}) {
  if (!gueltig(neu) || neu.wert === null || neu.wert === undefined) return null
  // Anderer oder ungeklärter Aufbau: eigener Ausgangswert, wie im Vergleich (03_Grundtest „Jede Angabe für sich prüfen“)
  if (aufbauUnklar(neu)) return { erster: null, letzter: null, wiedereinstieg: null, bestwert: null }
  const reihe = frueher.filter(t => t.id !== neu.id && vergleichbar(t) && t.wert !== null && t.wert !== undefined && gleicheReihe(t, neu) && ms(t.gemessen_am) < ms(neu.gemessen_am)).sort(zeitAb)
  const kurz = (t) => ({ id: t.id, wert: Number(t.wert), gemessen_am: t.gemessen_am })
  const w = Number(neu.wert)
  const r = { erster: reihe.length ? kurz(reihe[0]) : null, letzter: reihe.length ? kurz(reihe.at(-1)) : null, wiedereinstieg: null, bestwert: null }
  if (abschnitt_ab && reihe.some(t => ms(t.gemessen_am) < ms(abschnitt_ab))) {
    const nach = reihe.find(t => ms(t.gemessen_am) >= ms(abschnitt_ab))
    // Die neue Messung kann selbst die erste nach dem Wiedereinstieg sein.
    r.wiedereinstieg = nach ? kurz(nach) : { id: neu.id, wert: w, gemessen_am: neu.gemessen_am, heute: true }
  }
  const ri = richtung(neu.test)
  if (ri && reihe.length) {
    const best = reihe.reduce((a, b) => (ri === 'hoeher' ? (Number(b.wert) > Number(a.wert) ? b : a) : (Number(b.wert) < Number(a.wert) ? b : a)))
    const besser = ri === 'hoeher' ? w > Number(best.wert) : w < Number(best.wert)
    r.bestwert = { ...kurz(best), art: besser ? 'neu' : w === Number(best.wert) ? 'erneut' : 'darunter' }
  }
  return r
}

/** Seitenunterschied bei Knie zur Wand: nur aus beiden Werten desselben Durchgangs (G03, G04). */
export function seitenunterschied(ergebnisse, durchgangId) {
  const letzte = (seite) => ergebnisse.filter(t => t.durchgang_id === durchgangId && t.test === 'knie_wand' && t.seite === seite && gueltig(t)).sort(zeitAb).at(-1)
  const l = letzte('links'), r = letzte('rechts')
  return l && r ? rund(Math.abs(Number(l.wert) - Number(r.wert))) : null
}

/**
 * Seitenbefund über mehrere Termine (03_Testauswertung §2, Entwurf für den Seitenvergleich): das aktuelle vollständige
 * Paar einer Aufgabe und das letzte vergleichbare Paar von einem früheren Tag; nur bei gleicher Richtung an beiden
 * Terminen ein Befund. Ergebnis {test, seite (die schwächere), termine: [{datum, links, rechts}]} oder null.
 */
export function seitenBefund(ergebnisse, test, { zone = 'Europe/Berlin', durchgang_id = null } = {}) {
  const ri = SEITEN_RICHTUNG[test] ?? richtung(test)
  if (!ri) return null
  const paare = new Map()
  for (const t of ergebnisse) {
    if (t.test !== test || !t.seite || !t.durchgang_id || !gueltig(t) || t.wert === null || t.wert === undefined) continue
    const k = JSON.stringify([t.durchgang_id, ...vergleichsSchluessel(t.test).map(x => t.bedingungen?.[x] ?? null)])
    const p = paare.get(k) || { id: t.durchgang_id }
    if (!p[t.seite] || zeitAb(t, p[t.seite]) >= 0) p[t.seite] = t
    paare.set(k, p)
  }
  const ohneSeite = (t) => ({ ...t, seite: null })
  const voll = [...paare.values()].filter(p => p.links && p.rechts && gleicheReihe(ohneSeite(p.links), ohneSeite(p.rechts)))
    .map(p => ({ ...p, zeit: Math.max(ms(p.links.gemessen_am), ms(p.rechts.gemessen_am)) })).sort((a, b) => b.zeit - a.zeit)
  const schwaecher = (p) => { const d = Number(p.links.wert) - Number(p.rechts.wert); if (d === 0) return null; return (ri === 'hoeher' ? d < 0 : d > 0) ? 'links' : 'rechts' }
  // Ein Durchgang kann mehrere Paare haben (je Variante oder Unterstützung eines): jedes für sich mit dem früheren vergleichen
  for (const aktuell of voll.filter(p => p.id === (durchgang_id ?? voll[0].id))) {
    const tagA = lokal(aktuell.zeit, zone).datum
    const frueher = voll.find(p => p.zeit < aktuell.zeit && lokal(p.zeit, zone).datum !== tagA && gleicheReihe(ohneSeite(p.links), ohneSeite(aktuell.links)))
    const s = frueher && schwaecher(aktuell)
    if (s && s === schwaecher(frueher)) return { test, seite: s, termine: [frueher, aktuell].map(p => ({ datum: lokal(p.zeit, zone).datum, links: Number(p.links.wert), rechts: Number(p.rechts.wert), durchgang_id: p.id })) }
  }
  return null
}

/**
 * Wie fühlst du dich heute? (03_Grundtest Abschnitt 1): „Bereit“ zeigt die Aufgaben, „Heute lieber nicht“ beendet die
 * Anfrage, „Unsicher“ zeigt nur die Vorschau mit dem Hinweis, die Eignung vor der Belastung fachlich zu klären.
 */
export const befinden = (antwort) => (antwort === 'bereit' ? 'aufgaben' : antwort === 'nicht' ? 'ende' : antwort === 'unsicher' ? 'vorschau' : 'frage')

/** Aufgaben des Grundtests, die ohne ein Hilfsmittel entfallen (G02); der Trainer ersetzt sie nicht. */
export const fehlendeHilfsmittel = (fehlt = []) => GRUNDTEST.filter(a => a.braucht.some(b => fehlt.includes(b))).map(a => a.test)

/** Ein Warnzeichen in einem Durchgang stoppt den ganzen Durchgang (Regel 1, G11); vorherige Ergebnisse bleiben. */
export const durchgangGestoppt = (ergebnisse, durchgangId) => !!durchgangId && ergebnisse.some(t => t.durchgang_id === durchgangId && t.bedingungen?.abbruchgrund === 'warnzeichen')
/**
 * Warnzeichen heute (lokaler Tag): keine weitere körperliche Testaufgabe an diesem Tag, auch nicht in einem neuen Durchgang
 * oder nach dem Neuladen (03_Grundtest Regel 1 „keine Ersatzbelastung“, 03_A2_Einstiegsgewicht §2 „kein weiterer Versuch an diesem Tag“).
 */
export const warnzeichenHeute = (ergebnisse = [], jetzt, zone = 'Europe/Berlin') => {
  const tag = lokal(jetzt, zone).datum
  return ergebnisse.some(t => t.bedingungen?.abbruchgrund === 'warnzeichen' && t.gemessen_am && lokal(t.gemessen_am, zone).datum === tag)
}

/**
 * Voraussichtliche Dauer einer Auswahl (03_Testkarten „Mehrere Bereiche ausgewählt“): Grundtest 14 min einschließlich
 * Vorbereitung; Zusatzkarten mit einmaliger Vorbereitung (5–10 min, entfällt mit dem Grundtest oder ohne körperliche
 * Karte), je 1 min Wechsel zwischen den Aufgaben und 1 min Abschluss. Fehlt eine Zeitangabe: offen (kein gesicherter
 * Gesamtwert). erste: Karten, die zum ersten Mal (mit Einweisung und Probe) gemacht werden.
 */
export function testDauer({ grund = false, einzeln = 0, karten = [], erste = [] } = {}) {
  // einzeln: Zahl gewählter Aufgaben, wenn nicht der ganze Grundtest gewählt ist (je 2–3 min, dazu einmal 6 min Rahmen)
  let von = grund ? GRUNDTEST_MINUTEN : einzeln ? 6 + 2 * einzeln : 0, bis = grund ? GRUNDTEST_MINUTEN : einzeln ? 6 + 3 * einzeln : 0, offen = false
  const liste = karten.filter(c => ZUSATZKARTEN[c])
  if (liste.some(c => ZUSATZKARTEN[c].koerperlich) && !grund && !einzeln) { von += 5; bis += 10 }
  for (const c of liste) {
    const k = ZUSATZKARTEN[c], m = erste.includes(c) && k.erste_minuten ? k.erste_minuten : k.minuten
    if (!m) { offen = true; continue }
    von += m[0]; bis += m[1]
  }
  if (liste.length) { const mit = grund || einzeln > 0, wechsel = liste.length + (mit ? 1 : 0) - 1, abschluss = einzeln && !grund ? 0 : 1; von += wechsel + abschluss; bis += wechsel + abschluss }
  return { von, bis, offen }
}

/**
 * „Was möchtest du heute wissen?“ (03_Zusatztests „Wie der Trainer auswählt“): passende Karten zuerst (Gerätewahl,
 * Zielreihenfolge); der Boulderbezug nur mit Ziel „bouldern“, Fingerarbeit nur für Erwachsene. Ergebnis {vorschlag: [...], weitere: [...]} je
 * {code, geraet: true|false, ziel_rang: n|null}. verfuegbar: Ausführungen der eigenen Gerätewahl (IDs oder Varianten-IDs); heute: lokales Datum.
 */
/** @param {{ziele?: any[], verfuegbar?: string[], zuordnung?: Object<string, string[]>, profil?: {bouldern?: boolean, geburtsjahr?: number|null}, heute?: string|null}} e */
export function zusatzVorschlag({ ziele = [], verfuegbar = [], zuordnung = {}, profil = {}, heute = null }) {
  const da = new Set(verfuegbar)
  const hat = (id) => da.has(id) || [...da].some(v => v.startsWith(id + '-'))
  const rang = new Map()
  ziele.filter(z => z.aktiv !== false).sort((a, b) => (a.rang ?? 99) - (b.rang ?? 99)).forEach((z, i) => {
    for (const c of zuordnung[z.art] || []) if (!rang.has(c)) rang.set(c, i)
  })
  const alle = ZUSATZCODES.map(code => {
    const k = ZUSATZKARTEN[code]
    return { code, geraet: k.ohne_geraet || k.ueb.some(hat), ziel_rang: rang.has(code) ? rang.get(code) : null }
  })
  const boulderZiel = ziele.some(z => z.aktiv !== false && z.art === 'bouldern')
  const jung = !!heute && zuJungFuerFinger(profil.geburtsjahr, heute)
  const passt = (x) => x.geraet && x.ziel_rang !== null && !(jung && ZUSATZKARTEN[x.code].finger) && (ZUSATZKARTEN[x.code].gruppe === 'A' || (boulderZiel && profil.bouldern !== false))
  const vorschlag = alle.filter(passt).sort((a, b) => a.ziel_rang - b.ziel_rang || ZUSATZCODES.indexOf(a.code) - ZUSATZCODES.indexOf(b.code))
  return { vorschlag, weitere: alle.filter(x => !vorschlag.includes(x)) }
}

/** A2 (Zugkraft): ohne bestätigtes kontrolliertes Absetzen bei gehaltenem Griff keine Freigabe und kein Loslassversuch (V15). */
export const a2Freigabe = ({ absetzen_kontrolliert }) => absetzen_kontrolliert === true

const A2_AUFBAU = ['variante', 'geraet', 'griff', 'sitz', 'unterstuetzung']
/** Varianten mit Wiederholungen statt Last: freie und unterstützte Klimmzüge, Schräghangzug (keine Umrechnung in kg). */
const A2_WDH = ['klimmzug', 'klimmzug_unterstuetzt', 'schraeghang']
/**
 * A2 vor dem nächsten Satz (03_A2_Zugkraft „Was die App vor dem nächsten Latzug anzeigt“): letzter dokumentierter Satz
 * mit gleichem Aufbau, Datum immer dabei; Bestwert und die Last an der Maschine bestimmen nichts. Ergebnis
 * {art: 'erstmal'|'vorschlag'|'leer', letzter?}: „vorschlag“ = Last vorbelegen und fragen, ob sie heute noch passt;
 * „leer“ = letzten Eintrag als Verlauf zeigen, Lastfeld leer (Pause, Teilserie, schwer/unbekannt, veränderte Ausführung).
 */
export function a2Vorauswahl({ frueher = [], aufbau = {}, abschnitt_ab = null }) {
  const gleich = (t) => t.test === 'zusatz_A2' && !t.bedingungen?.probe && t.bedingungen?.quelle !== 'selbst' &&
    A2_AUFBAU.every(k => (t.bedingungen?.[k] ?? null) === (aufbau[k] ?? null)) && ['abgeschlossen', 'teilweise', 'unsicher', 'abgebrochen'].includes(t.status)
  const reihe = frueher.filter(gleich).sort((a, b) => zeitAb(b, a))
  // Letzter Abbruch an diesem Aufbau (Satz oder Probe): erst die Ursache klären, dann keine Lastvorauswahl (§4 „Zunächst die Ursache klären“).
  const zuletzt = frueher.filter(t => t.test === 'zusatz_A2' && t.bedingungen?.quelle !== 'selbst' && A2_AUFBAU.every(k => (t.bedingungen?.[k] ?? null) === (aufbau[k] ?? null))).sort((a, b) => zeitAb(b, a))[0]
  const grund = zuletzt?.bedingungen?.abbruchgrund
  if (['geraet', 'kontrolle', 'warnzeichen'].includes(grund)) return { art: 'klaeren', grund, danach: reihe.length ? 'leer' : 'erstmal', gemessen_am: zuletzt.gemessen_am }
  if (!reihe.length) return { art: 'erstmal' }
  const l = reihe[0], b = l.bedingungen || {}
  const letzter = { id: l.id, wert: l.wert ?? null, gemessen_am: l.gemessen_am, wdh: b.wdh ?? null, anstrengung: b.anstrengung ?? null, status: l.status }
  const pause = abschnitt_ab && ms(l.gemessen_am) < ms(abschnitt_ab)
  if (pause || l.status !== 'abgeschlossen' || b.wdh !== 5 || !['leicht', 'mittel'].includes(b.anstrengung) || b.ausfuehrung !== 'wie_vereinbart' || l.wert === null || l.wert === undefined) return { art: 'leer', letzter }
  return { art: 'vorschlag', letzter }
}

/**
 * Rückmeldung nach der Probe (03_A2_Einstiegsgewicht §2): Beschwerden beenden (kein weiterer Versuch heute), ein
 * auffälliges Gerät führt zur Prüfung, unsichere Kontrolle zur Einweisung; danach steuert der dritte Zug.
 * Ergebnis 'abbruch'|'geraet'|'einweisung'|'pause'|'offen'|'kennenlernen'.
 */
export function a2NachProbe({ beschwerden, kontrolle, geraet_auffaellig, gefuehl }) {
  if (beschwerden) return 'abbruch'
  if (geraet_auffaellig) return 'geraet'
  if (kontrolle !== 'ja') return 'einweisung'
  if (gefuehl === 'sehr_leicht' || gefuehl === 'gespuert') return 'pause'
  if (gefuehl === 'stark') return 'offen'
  return 'kennenlernen'
}

/** Gründe für das Ende einer A2-Serie (03_A2_Zugkraft §4 „Rückfrage nach dem Satz“). */
export const A2_STOPPGRUENDE = ['unsicher_naechste', 'geplant', 'griff_muede', 'unterbrochen', 'beschwerden', 'anderer']
export const a2Klimmzug = (variante) => A2_WDH.includes(variante)

/**
 * Eintrag eines A2-Satzes (03_A2_Einstiegsgewicht §4, erste passende Zeile): Warnzeichen, Kontrollverlust oder auffälliges
 * Gerät = Abbruch ohne Leistungsbewertung; unsichere Ausführung = „unsicher“; Latzug unter fünf = Teilserie; sonst
 * abgeschlossen. „ohne Zusatzscheiben“ = 0 ist gültig, eine unbekannte Beladung bleibt leer (dann keine Messung der Last).
 * Klimmzug: Wert = freie Wiederholungen, nach oben offen; eine Unterbrechung ist eine Teilbeobachtung.
 * Ergebnis {status, wert, einheit, bedingungen, einstieg} (einstieg: vorläufiges Einstiegsgewicht für den nächsten Termin).
 */
/** @param {{last_kg?: number|null, wdh: number, anstrengung?: string|null, ausfuehrung?: string|null, stoppgrund?: string|null, kontrollverlust?: boolean, geraet_auffaellig?: boolean, aufbau?: Object<string, any>}} e */
export function a2Eintrag({ last_kg = null, wdh, anstrengung = null, ausfuehrung = null, stoppgrund = null, kontrollverlust = false, geraet_auffaellig = false, aufbau = {} }) {
  const klimmzug = a2Klimmzug(aufbau.variante)
  const bed = { ...Object.fromEntries(A2_AUFBAU.filter(k => aufbau[k] !== undefined && aufbau[k] !== null && aufbau[k] !== '').map(k => [k, aufbau[k]])),
    wdh, ...(anstrengung ? { anstrengung } : {}), ...(ausfuehrung ? { ausfuehrung } : {}), ...(stoppgrund && (klimmzug || wdh < 5 || stoppgrund === 'beschwerden') ? { stoppgrund } : {}) }
  const einheit = klimmzug ? 'wdh' : 'kg'
  if (stoppgrund === 'beschwerden') return { status: 'abgebrochen', wert: null, einheit, bedingungen: { ...bed, abbruchgrund: 'warnzeichen' }, einstieg: false }
  if (kontrollverlust || geraet_auffaellig) return { status: 'abgebrochen', wert: null, einheit, bedingungen: { ...bed, abbruchgrund: geraet_auffaellig ? 'geraet' : 'kontrolle' }, einstieg: false }
  if (ausfuehrung === 'unsicher') return { status: 'unsicher', wert: null, einheit, bedingungen: bed, einstieg: false }
  // Nur bei gleicher Regel für das Ende vergleichbar (Z08): geplante Grenze und offene Serie sind getrennte Reihen.
  if (klimmzug) return { status: stoppgrund === 'unterbrochen' ? 'teilweise' : 'abgeschlossen', wert: wdh, einheit, bedingungen: { ...bed, endregel: stoppgrund === 'geplant' ? 'geplant' : 'offen' }, einstieg: false }
  if (last_kg === null || last_kg === undefined) return { status: 'unsicher', wert: null, einheit, bedingungen: bed, einstieg: false }
  if (wdh < 5) return { status: 'teilweise', wert: last_kg, einheit, bedingungen: { ...bed, teilwert: wdh }, einstieg: false }
  return { status: 'abgeschlossen', wert: last_kg, einheit, bedingungen: bed, einstieg: ['leicht', 'mittel'].includes(anstrengung) && ausfuehrung === 'wie_vereinbart' }
}

/**
 * Testhinweis: einmal dezent nach einer bestätigten Pause oder Veränderung (neuer Vergleichsabschnitt), nicht aus einem
 * einzelnen Messwert wie einem höheren Gewicht (V13). Eine Selbsteinschätzung ist kein Test.
 */
export function testHinweis({ abschnitt_ab, hinweis_gezeigt, tests = [] }) {
  if (!abschnitt_ab || (hinweis_gezeigt && new Date(hinweis_gezeigt) >= new Date(abschnitt_ab))) return false
  return !tests.some(t => t.test !== 'einschaetzung' && t.bedingungen?.quelle !== 'selbst' && new Date(t.gemessen_am) >= new Date(abschnitt_ab))
}

/** Erster Start (03_Ausgangslage): Wahl anbieten, solange es aktive Ziele, aber weder ein Testergebnis noch eine Einschätzung gibt. */
export const einstiegOffen = ({ ziele = [], tests = [] }) => ziele.some(z => z.aktiv !== false) && !tests.length
