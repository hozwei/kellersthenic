// Eigene Einheiten und laufende Einheit (Paket A der Fertigstellung; 06_Eigene_Einheiten, 06_Einheit §4–§5, 06_Grifftraining):
// reine Funktionen für App und Tests. Feste Kennungen der Sätze, Übungen einer Vorlage beim Start, Wiederholen mit bestätigten
// Änderungen, kurze Version, Dauer und Widersprüche der Vorschau, Tausch, „Zu schwer“, Zusammenfassung, neue Fassung.
import { blockMinuten, WECHSEL_MINUTEN } from './coach/planung.js'
import { mitFestemTeil } from './coach/aufbau.js'
import { dosierungAlt, gemachtesSoll, messgroessePasst, zaehltAnders } from './coach/gemacht.js'
import { sollAusStufe } from './coach/katalog.js'
import { musterVon } from './coach/muster.js'

const BESTAETIGT = ['erledigt', 'zu_einfach']

/**
 * Griffe je Seite des MonkeyTail (Geraete.md, Abschnitt Klettern, Fotos 3073–3076 vom 18.12.2026). Nur montierte Teile;
 * die Texte stehen in der Sprachdatei (einheiten.griff.<schlüssel>).
 */
export const GRIFFE = {
  1: ['bm_leiste_32', 'bm_leiste_13', 'bm_mitte_51', 'bm_mitte_25', 'bm_pocket3_38', 'bm_pocket3_19', 'bm_pocket2', 'bm_mono', 'bm_sloper_45', 'bm_sloper_35', 'bm_sloper_20'],
  2: ['t10_mono', 't10_pocket2'],
  3: ['wg_breit', 'wg_rund', 'wg_hochkant', 'wg_schraeg'],
  4: ['lb_l_35', 'lb_m_27', 'lb_s_19']
}

/**
 * Feste Kennung eines Satzes aus Übung der Einheit, Satznummer und Seite (L8, L16): Derselbe Vorgang auf zwei Geräten ergibt
 * dieselbe Zeile, der Abgleich führt beide zusammen statt zwei Einträge anzulegen. UUID Version 8 aus SHA-256.
 */
export async function satzId(euId, nr, seite = null) {
  const daten = new TextEncoder().encode(`ks-satz:${euId}:${nr}:${seite || '-'}`)
  const b = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', daten)).slice(0, 16)
  b[6] = (b[6] & 0x0f) | 0x80
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/**
 * Übungen einer Vorlage beim Start: je Übungsblock eine Übung der Einheit mit dem Index ihres Blocks (einheit_uebung.heute.block).
 * Hinweise vor einer Übung (Aufbau, Griff, Seite) werden ihre Notiz, damit der Timer sie beim Vorbereiten zeigt, ebenso eine Pause davor
 * (Text aus pause). Hinweise nach der letzten Übung gelten für das Ende (schluss); eine Pause danach hat nichts mehr vor sich.
 * @param {any[]} [bloecke]
 * @param {{stelle?: (i: number) => number, pause?: (s: number) => string | null}} [opt] stelle: Index in der Vorlage, wenn bloecke nur ein Teil davon ist
 * @returns {{uebungen: {block: number, b: any, notiz: string | null}[], schluss: string | null}}
 */
export function uebungenAusBloecken(bloecke = [], { stelle = (i) => i, pause = () => null } = {}) {
  const uebungen = []
  let hinweise = [], sekunden = 0
  bloecke.forEach((b, i) => {
    if (b.art === 'hinweis' && b.text?.trim()) hinweise.push(b.text.trim())
    if (b.art === 'pause') sekunden += b.dauer_s || 0
    if (b.art !== 'uebung') return
    const davor = sekunden ? pause(sekunden) : null
    uebungen.push({ block: stelle(i), b, notiz: [davor, ...hinweise].filter(Boolean).join(' · ').slice(0, 1000) || null })
    hinweise = []; sekunden = 0
  })
  return { uebungen, schluss: hinweise.join('\n').slice(0, 2000) || null }
}

const gleich = (a, b) => JSON.stringify(sortiert(a)) === JSON.stringify(sortiert(b))
function sortiert(v) {
  if (Array.isArray(v)) return v.map(sortiert)
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, sortiert(v[k])]))
  return v
}

/**
 * Soll aus den bestätigten Sätzen (06_Einheit §4: angezeigte oder vorher korrigierte Werte sind bestätigt). Je Satznummer zählt
 * bei „je Seite“ die schwächere Seite; Last und Dauer: der kleinste erfasste Wert (kein stilles Steigern). Ein Satz mit 0 zählt nirgends.
 * Geplante Sätze, die nicht eingetragen sind, gelten wie angezeigt, höchstens so viel wie der schwächste eingetragene (wie im Coach,
 * gemacht.js). Ohne Sätze bleibt es bei der Vorgabe. Mit Intervall sind die Wiederholungen die Hänge je Satz.
 */
/** @param {Record<string, any>} soll @param {Record<string, any>[]} saetze @returns {Record<string, any>} */
export function bestaetigtesSoll(soll = {}, saetze = []) {
  if (!saetze.length) return { ...soll }
  const jeNr = new Map()
  for (const s of saetze) { const l = jeNr.get(s.nr) || []; l.push(s); jeNr.set(s.nr, l) }
  const minimum = (werte) => { const w = werte.filter(x => x !== null && x !== undefined); return w.length ? Math.min(...w) : null }
  const wert = (n, feld) => minimum(jeNr.get(n).map(s => s[feld]))
  const nrn = [...jeNr.keys()].filter(n => wert(n, 'wiederholungen') !== 0 && wert(n, 'dauer_s') !== 0).sort((a, b) => a - b)
  if (!nrn.length) return { ...soll }
  /** @type {Record<string, any>} */
  const neu = { ...soll, saetze: Math.min(20, Math.max(nrn.length, soll.saetze || 0)) }
  const wdh = nrn.map(n => wert(n, 'wiederholungen'))
  if (wdh.every(x => x !== null)) {
    const kleinste = Math.min(...wdh)
    for (let i = wdh.length; i < neu.saetze; i++) wdh.push(Math.min(soll.wdh_saetze?.[i] ?? soll.wiederholungen ?? kleinste, kleinste))
    wdh.length = neu.saetze
    if (soll.intervall) neu.intervall = { ...soll.intervall, haenge: Math.max(1, Math.min(50, kleinste)) }
    else if (new Set(wdh).size === 1) { neu.wiederholungen = wdh[0]; delete neu.wdh_saetze }
    else { neu.wdh_saetze = wdh; neu.wiederholungen = Math.max(...wdh) }
  }
  const gezaehlt = nrn.flatMap(n => jeNr.get(n))
  const last = minimum(gezaehlt.map(s => s.last_kg))
  if (last !== null) neu.last_kg = last
  const dauer = minimum(gezaehlt.map(s => s.dauer_s))
  if (dauer !== null) neu.dauer_s = dauer
  if (neu.saetze <= 1) delete neu.pause_s
  return neu
}

/**
 * Wiederholen „Mit meinen bestätigten Änderungen“ (06_Eigene_Einheiten Schritt 7): bestätigte Istwerte aus „Erledigt“ und
 * „Zu einfach“ und bestätigte getauschte Ausführungen der letzten Einheit dieser Vorlage. „Zu schwer“, Ausgelassenes und
 * Unbestätigtes ändern nichts; frei hinzugefügte Übungen (ohne Block) auch nicht. Nur wenn die letzte Einheit mit der heutigen
 * Fassung gestartet wurde (sonst passen die Blöcke nicht zusammen). Ergebnis: {bloecke, aenderungen} oder null ohne Änderung.
 * letzte: {vorlage_version, uebungen: [{id, daten}], saetze: [{daten}], rueckmeldungen: Map eu-id → wert}
 */
export function wiederholenPlan(vorlage, letzte) {
  if (!letzte || (letzte.vorlage_version ?? null) !== (vorlage.fassung ?? 1)) return null
  const bloecke = structuredClone(vorlage.bloecke || [])
  const aenderungen = []
  const erledigt = new Set()
  for (const u of letzte.uebungen) {
    const h = u.daten.heute || {}
    const i = h.block
    const b = Number.isInteger(i) ? bloecke[i] : null
    if (!b || b.art !== 'uebung' || h.ausgelassen || erledigt.has(i)) continue
    if (!BESTAETIGT.includes(letzte.rueckmeldungen.get(u.id))) continue
    erledigt.add(i)
    const saetze = letzte.saetze.filter(s => s.daten.einheit_uebung_id === u.id).map(s => s.daten)
    const soll = bestaetigtesSoll(u.daten.soll || {}, saetze)
    const getauscht = (u.daten.uebung_quelle || 'frei') !== (b.uebung_quelle || 'frei') || (u.daten.uebung_id ?? null) !== (b.uebung_id ?? null)
    if (!getauscht && gleich(soll, b.soll || {})) continue
    const vorher = { name: b.name, soll: b.soll || {} }
    const neu = { art: 'uebung', uebung_quelle: u.daten.uebung_quelle, name: u.daten.name, soll }
    if (u.daten.uebung_id) neu.uebung_id = u.daten.uebung_id
    bloecke[i] = neu
    aenderungen.push({ index: i, art: getauscht ? 'tausch' : 'werte', vorher, nachher: { name: neu.name, soll } })
  }
  return aenderungen.length ? { bloecke, aenderungen } : null
}

/**
 * Soll einer früheren Einheit für heute: Hat ein neuer Katalog die Dosierung der Übung seitdem geändert, gilt sie (coach/gemacht.js), das Gewicht
 * bleibt, außer die Zahlen von damals zählen heute etwas anderes (zaehltAnders). Eigene Einheiten der Person bleiben, wie sie sind. Ohne Katalogstand (früher Nachgetragenes) gilt das nur bei anderer Messgröße. einheit: ihre Daten, katalog: Map id → {coach}
 */
export const sollFuerHeute = (einheit, katalog) => (id, soll) => {
  const c = katalog?.get(id)?.coach
  const alt = dosierungAlt(einheit.katalogstand, c) || (einheit.katalogstand == null && !!c?.dosierung_seit && !messgroessePasst(soll, c))
  if (einheit.quelle === 'vorlage' || !alt) return soll
  const y = { ...gemachtesSoll(soll, [], c, true, false), ...(soll.last_kg != null ? { last_kg: soll.last_kg } : {}) }
  if (zaehltAnders(soll, [], c, false)) delete y.last_kg
  // Die leichte Stufe hat oft nur einen Satz und nennt dann keine Pause; mit mehr Sätzen gilt ihre aus dem Katalog.
  const pause = c.dosierung?.stufen?.[y.stufe]?.pause_s
  return y.pause_s == null && pause != null && (y.saetze || 1) > 1 ? { ...y, pause_s: pause } : y
}

/**
 * Blöcke einer schon trainierten Einheit („Noch einmal“, „Als Vorlage speichern“): in ihrer Reihenfolge, ohne Ausgelassenes; Bestätigtes
 * mit den eingetragenen Werten, sonst wie geplant. Eine Notiz kommt als Hinweis vor ihre Übung.
 * uebungen: [{id, daten}], rueckmeldungen: Map eu-id → wert, saetze: [{daten}], heute: Soll von damals für heute (sollFuerHeute)
 */
export function bloeckeAusEinheit(uebungen, rueckmeldungen, saetze, heute = (_id, soll) => soll) {
  const aus = []
  for (const { id, daten: u } of [...uebungen].sort((a, b) => a.daten.reihenfolge - b.daten.reihenfolge)) {
    const eigene = saetze.filter(s => s.daten.einheit_uebung_id === id).map(s => s.daten)
    if (u.heute?.ausgelassen && !eigene.length) continue
    const soll = BESTAETIGT.includes(rueckmeldungen.get(id)) ? bestaetigtesSoll(u.soll || {}, eigene) : { ...u.soll }
    delete soll.last_ab // „schwerer als …“ war ein einmaliger Schritt
    if (u.notiz) aus.push({ art: 'hinweis', text: u.notiz.slice(0, 500) })
    aus.push({ art: 'uebung', uebung_quelle: u.uebung_quelle, ...(u.uebung_id ? { uebung_id: u.uebung_id } : {}), name: u.name, soll: u.uebung_quelle === 'katalog' ? heute(u.uebung_id, soll) : soll })
  }
  return aus.slice(0, 60)
}

/**
 * Art von Blöcken aus einer trainierten Einheit („Noch einmal“, „Als eigene Einheit behalten“): Grifftraining bleibt Grifftraining, sonst fiele
 * die Prüfung der freien Griffarbeit für heute weg. vorlage: Daten der Vorlage von damals; ohne sie zeigt es eine freie Übung mit Hängen,
 * Seite oder Griff des Boards.
 */
export const artAus = (bloecke, vorlage = null) => (vorlage?.art === 'grifftraining'
  || bloecke.some(b => b.art === 'uebung' && (b.uebung_quelle || 'frei') === 'frei' && (b.soll?.intervall || b.soll?.board_seite || b.soll?.griff)) ? 'grifftraining' : 'einheit')

/** Ist der Zeitbedarf eines Übungsblocks bekannt? Ohne Wiederholungen, Haltezeit oder Dauer: „Dauer offen“. */
const dauerBekannt = (soll = {}) => soll.wiederholungen != null || !!soll.wdh_saetze?.length || soll.dauer_s != null

/**
 * Dauer der ganzen Einheit wie beim Vorschlag (06_Eigene_Einheiten Schritt 3): fester Teil, je Übung blockMinuten, Wechsel
 * zwischen Übungen, Pausenblöcke. offen: Blöcke ohne bekannten Zeitbedarf (gerechnet wird trotzdem, als Untergrenze).
 */
export function vorlageDauer(bloecke = []) {
  const uebungen = bloecke.map((b, i) => ({ b, i })).filter(x => x.b.art === 'uebung')
  let minuten = 0
  const offen = []
  for (const { b, i } of uebungen) {
    if (!dauerBekannt(b.soll)) offen.push(i)
    minuten += blockMinuten(b.soll || {})
  }
  minuten += Math.max(0, uebungen.length - 1) * WECHSEL_MINUTEN
  minuten += Math.ceil(bloecke.filter(b => b.art === 'pause').reduce((a, b) => a + (b.dauer_s || 0), 0) / 60)
  // Der feste Teil (Aufwärmen, Aufbau, Ausklang) wächst wie beim Vorschlag mit der Länge der Einheit.
  if (uebungen.length) minuten = mitFestemTeil(minuten).minuten
  return { minuten, offen }
}

/**
 * Widersprüche eines Übungsblocks (06_Eigene_Einheiten Schritt 3): 0 geplante Wiederholungen ist keine Arbeitsaufgabe (0 kg
 * Zusatzlast ist zulässig), Wiederholungen je Satz passen nicht zur Satzzahl, mehrere Hänge ohne Entlastung oder ohne
 * Haltezeit, Griff ohne Seite des Boards. Ergebnis: Liste von Schlüsseln (einheiten.widerspruch.<schlüssel>).
 */
export function widersprueche(soll = {}) {
  const w = []
  const wdh = soll.wdh_saetze?.length ? soll.wdh_saetze : soll.wiederholungen != null ? [soll.wiederholungen] : null
  if (wdh && wdh.every(x => x === 0) && !soll.intervall) w.push('null_wdh')
  if (soll.wdh_saetze?.length && soll.saetze && soll.wdh_saetze.length !== soll.saetze) w.push('wdh_saetze')
  if (soll.dauer_s === 0 && soll.wiederholungen == null && !soll.wdh_saetze?.length) w.push('null_dauer')
  if (soll.intervall && soll.dauer_s == null) w.push('intervall_ohne_haltezeit')
  if (soll.intervall && soll.intervall.haenge > 1 && !soll.intervall.entlastung_s) w.push('intervall_ohne_entlastung')
  if (soll.griff && !soll.board_seite) w.push('griff_ohne_seite')
  if (soll.griff && soll.board_seite && !GRIFFE[soll.board_seite]?.includes(soll.griff)) w.push('griff_falsche_seite')
  return w
}

/**
 * Wiederholungen aus dem Text eines Felds: eine Zahl für alle Sätze oder eine je Satz („10“, „10, 8, 6“, „10 + 8 + 6“). null: nicht lesbar,
 * etwa eine Spanne („8 bis 12“) oder „3x8“; daraus wird nie still etwas anderes.
 * @returns {number[] | null}
 */
export function wdhLesen(text) {
  const s = String(text ?? '').trim().replace(/[\s,;+]+$/, '')
  if (!s) return []
  return /^\d+(?:[\s,;+]+\d+)*$/.test(s) ? s.split(/[\s,;+]+/).map(x => Math.min(1000, Number(x))).slice(0, 20) : null
}

/**
 * Kurze Version bei knapper Zeit (06_Eigene_Einheiten, Sonderfälle): Übungen von hinten entfernen, bis die Einheit in die
 * Minuten passt; mit einer Übung gehen die Hinweise und eine Pause direkt davor (ihr Aufbau). Vorbereitung früherer Blöcke
 * bleibt, die erste Übung nie. Ergebnis: {bloecke, entfernt: [Index], minuten} oder null (passt schon oder nie).
 */
export function kurzeVersion(bloecke = [], minuten) {
  if (!(minuten > 0) || vorlageDauer(bloecke).minuten <= minuten) return null
  const weg = new Set()
  const uebungen = bloecke.map((b, i) => ({ b, i })).filter(x => x.b.art === 'uebung').map(x => x.i)
  for (let k = uebungen.length - 1; k >= 1; k--) {
    const i = uebungen[k]
    weg.add(i)
    for (let j = i - 1; j >= 0 && (bloecke[j].art === 'hinweis' || bloecke[j].art === 'pause'); j--) weg.add(j)
    const rest = bloecke.filter((_, j) => !weg.has(j))
    const d = vorlageDauer(rest).minuten
    if (d <= minuten) return { bloecke: rest, entfernt: [...weg].sort((a, b) => a - b), minuten: d }
  }
  return null
}

/** Reihenfolge beim Tauschen: dieselbe Grundübung, dieselbe Bewegung, dieselben Bereiche, dieselbe Art Arbeit am selben Hauptbereich. */
export const TAUSCH_STUFEN = ['grund', 'muster', 'bereiche', 'aehnlich']
/** Wie nah eine andere Ausführung kommt: eine der TAUSCH_STUFEN, 'ziel' (nur dieselbe Zielart) oder null. */
export function tauschStufe(aktuell, z) {
  const a = aktuell.merkmale || aktuell.coach, b = z.merkmale || z.coach
  if (aktuell.grund_id && z.grund_id === aktuell.grund_id) return 'grund'
  if (!a?.bereiche?.length || !b?.bereiche?.length) return null
  const klasse = (a.klasse ?? null) === (b.klasse ?? null), haupt = (m) => (m.haupt?.length ? m.haupt : m.bereiche)
  const bewegung = (x, m) => musterVon({ grund_id: x.grund_id, coach: m }).muster
  if (klasse && a.art && a.art === b.art && bewegung(aktuell, a) === bewegung(z, b)) return 'muster'
  if (klasse && [...a.bereiche].sort().join() === [...b.bereiche].sort().join()) return 'bereiche'
  if (a.art !== b.art) return null
  return klasse && haupt(b).some(x => haupt(a).includes(x)) ? 'aehnlich' : 'ziel'
}
/**
 * Kandidaten für „Heute tauschen“ (06_Einheit §5): das Nächste zuerst, in jeder Stufe das ähnlichste Niveau; nie die aktuelle, nie
 * für heute verworfene (kein Kreis). Eignung prüft der Aufrufer (Coach).
 * zeilen: Übersicht [{id, grund_id, level, merkmale|coach}]
 */
export function tauschKandidaten(aktuell, zeilen, { verworfen = [], hoechstens = 12, stufen = TAUSCH_STUFEN } = {}) {
  const aus = new Set([aktuell.id, ...verworfen]), level = aktuell.level ?? 0
  // Bei derselben Bewegung geht dieselbe Richtung vor: für den Latzug erst der Klimmzug, dann das Rudern.
  const linie = (z) => musterVon({ grund_id: z.grund_id, coach: z.merkmale || z.coach }).linie, hier = linie(aktuell)
  return zeilen.filter(z => !aus.has(z.id)).map(z => ({ id: z.id, rang: stufen.indexOf(tauschStufe(aktuell, z)), quer: linie(z) === hier ? 0 : 1, level: z.level ?? 0 })).filter(x => x.rang >= 0)
    .sort((a, b) => a.rang - b.rang || a.quer - b.quer || Math.abs(a.level - level) - Math.abs(b.level - level) || a.level - b.level).slice(0, hoechstens).map(x => x.id)
}

/**
 * Soll einer getauschten Ausführung (06_Einheit §5: eine andere Ausführung beginnt eine eigene Reihe, keine geerbte Last):
 * mit Dosierung aus dem Katalog die Stufe leicht (Kennenlernen, höchstens ein Satz). Ohne Dosierung keine automatische Menge
 * (06_Eigene_Einheiten, Sonderfälle): leeres Soll, die Person trägt ein, was sie macht.
 */
export function tauschSoll(zeile) {
  const dos = (zeile?.merkmale || zeile?.coach)?.dosierung
  return (dos ? sollAusStufe(dos, 'leicht', { hoechstens_saetze: 1 }) : null) || eigenesSoll(zeile) || {}
}
/** Vorgabe aus den Angaben zu einer eigenen Übung (Sätze, Wiederholungen oder Dauer, Pause, je Seite); ohne Angaben null. */
function eigenesSoll(zeile) {
  const x = zeile?.training
  if (!x?.wiederholungen && !x?.dauer_s) return null
  return { saetze: x.saetze || 1, ...(x.wiederholungen ? { wiederholungen: x.wiederholungen } : { dauer_s: x.dauer_s }),
    ...(x.pause_s === undefined || x.pause_s === null ? {} : { pause_s: x.pause_s }), ...(zeile.coach?.seitenweise ? { seitenweise: true } : {}) }
}
/**
 * Vorgabe einer Übung, die eben in eine Vorlage kommt: leichte Stufe des Katalogs mit zwei Sätzen, bei eigenen Übungen ihre
 * Angaben, sonst 2 × 8. Beim Grifftraining bleibt die Haltezeit offen (06_Grifftraining: nie eine automatische Menge).
 */
export function vorlageSoll(zeile, griff = false) {
  if (griff) return { saetze: 1 }
  const dos = (zeile?.merkmale || zeile?.coach)?.dosierung, soll = dos && sollAusStufe(dos, 'leicht', { hoechstens_saetze: 2 })
  if (!soll) return eigenesSoll(zeile) || { saetze: 2, wiederholungen: 8 }
  // Eine Dauer in Minuten bleibt ein Durchgang
  if (dos.messgroesse === 'dauer_min') return { ...soll, saetze: 1 }
  const pause_s = soll.pause_s ?? dos.stufen.leicht.pause_s
  return { ...soll, saetze: Math.max(2, soll.saetze), ...(pause_s == null ? {} : { pause_s }) }
}

/**
 * „Zu schwer“ (06_Einheit §5): übrige offene Übungen, die dieselben Bereiche belasten. Leichte Ausführungen und Übungen ohne
 * bekannte Bereiche (frei) bleiben, sie sind ein unabhängiger Teil. merkmale(eu) → {bereiche, klasse} oder null.
 */
export function zuSchwerBetroffen(schwer, offene, merkmale) {
  const m0 = merkmale(schwer)
  if (!m0?.bereiche?.length) return []
  return offene.filter(eu => eu.id !== schwer.id).filter(eu => {
    const m = merkmale(eu)
    return m && m.klasse !== 'leicht' && (m.bereiche || []).some(b => m0.bereiche.includes(b))
  }).map(eu => eu.id)
}

/**
 * „Als neue Version speichern“ aus der laufenden Einheit (06_Eigene_Einheiten, Tabelle): nur der noch offene Rest übernimmt die
 * Änderungen von heute (getauschte Ausführung, ausgelassen = entfernt); abgeschlossene Blöcke bleiben wie in der Vorlage.
 * Frei hinzugefügte offene Übungen kommen ans Ende. Hinweise und Pausen bleiben; ein Hinweis direkt vor einer entfernten Übung geht mit.
 */
export function neueFassungBloecke(vorlage, uebungen, rueckmeldungen, saetzeJe = new Map()) {
  const bloecke = structuredClone(vorlage.bloecke || [])
  const weg = new Set()
  const offen = (u) => !rueckmeldungen.has(u.id) && !(saetzeJe.get(u.id) > 0)
  const dazu = []
  for (const u of [...uebungen].sort((a, b) => a.daten.reihenfolge - b.daten.reihenfolge)) {
    if (!offen(u)) continue
    const h = u.daten.heute || {}
    const i = Number.isInteger(h.block) && bloecke[h.block]?.art === 'uebung' ? h.block : null
    const neu = { art: 'uebung', uebung_quelle: u.daten.uebung_quelle, name: u.daten.name, soll: u.daten.soll || {}, ...(u.daten.uebung_id ? { uebung_id: u.daten.uebung_id } : {}) }
    if (i === null) { if (!h.ausgelassen) dazu.push(neu); continue }
    if (h.ausgelassen) { weg.add(i); for (let j = i - 1; j >= 0 && bloecke[j].art === 'hinweis'; j--) weg.add(j) } else bloecke[i] = neu
  }
  return [...bloecke.filter((_, j) => !weg.has(j)), ...dazu].slice(0, 60)
}
