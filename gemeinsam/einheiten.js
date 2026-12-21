// Eigene Einheiten und laufende Einheit (Paket A der Fertigstellung; 06_Eigene_Einheiten, 06_Einheit §4–§5, 06_Grifftraining):
// reine Funktionen für App und Tests. Feste Kennungen der Sätze, Übungen einer Vorlage beim Start, Wiederholen mit bestätigten
// Änderungen, kurze Version, Dauer und Widersprüche der Vorschau, Tausch, „Zu schwer“, Zusammenfassung, neue Fassung.
import { blockMinuten, FIX_MINUTEN, WECHSEL_MINUTEN } from './coach/planung.js'
import { sollAusStufe } from './coach/katalog.js'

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
 * Hinweise vor einer Übung (Aufbau, Griff, Seite) werden ihre Notiz, damit der Timer sie beim Vorbereiten zeigt.
 */
export function uebungenAusBloecken(bloecke = []) {
  const aus = []
  let hinweise = []
  bloecke.forEach((b, i) => {
    if (b.art === 'hinweis' && b.text?.trim()) hinweise.push(b.text.trim())
    if (b.art === 'uebung') { aus.push({ block: i, b, notiz: hinweise.join(' · ').slice(0, 1000) || null }); hinweise = [] }
  })
  return aus
}

const gleich = (a, b) => JSON.stringify(sortiert(a)) === JSON.stringify(sortiert(b))
function sortiert(v) {
  if (Array.isArray(v)) return v.map(sortiert)
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, sortiert(v[k])]))
  return v
}

/**
 * Soll aus den bestätigten Sätzen (06_Einheit §4: angezeigte oder vorher korrigierte Werte sind bestätigt). Je Satznummer zählt
 * bei „je Seite“ die schwächere Seite; Last und Dauer: der kleinste erfasste Wert (kein stilles Steigern). Ohne Sätze bleibt es
 * bei der Vorgabe. Mit Intervall sind die Wiederholungen die Hänge je Satz.
 */
/** @param {Record<string, any>} soll @param {Record<string, any>[]} saetze @returns {Record<string, any>} */
export function bestaetigtesSoll(soll = {}, saetze = []) {
  if (!saetze.length) return { ...soll }
  const jeNr = new Map()
  for (const s of saetze) { const l = jeNr.get(s.nr) || []; l.push(s); jeNr.set(s.nr, l) }
  const nrn = [...jeNr.keys()].sort((a, b) => a - b)
  const minimum = (werte) => { const w = werte.filter(x => x !== null && x !== undefined); return w.length ? Math.min(...w) : null }
  /** @type {Record<string, any>} */
  const neu = { ...soll, saetze: Math.min(20, nrn.length) }
  const wdh = nrn.map(n => minimum(jeNr.get(n).map(s => s.wiederholungen)))
  if (wdh.every(x => x !== null)) {
    if (soll.intervall) neu.intervall = { ...soll.intervall, haenge: Math.max(1, Math.min(50, Math.min(...wdh))) }
    else if (new Set(wdh).size === 1) { neu.wiederholungen = wdh[0]; delete neu.wdh_saetze }
    else { neu.wdh_saetze = wdh; neu.wiederholungen = Math.max(...wdh) }
  }
  const last = minimum(saetze.map(s => s.last_kg))
  if (last !== null) neu.last_kg = last
  const dauer = minimum(saetze.map(s => s.dauer_s))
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

/** Ist der Zeitbedarf eines Übungsblocks bekannt? Ohne Wiederholungen, Haltezeit oder Dauer: „Dauer offen“. */
export const dauerBekannt = (soll = {}) => soll.wiederholungen != null || !!soll.wdh_saetze?.length || soll.dauer_s != null

/**
 * Dauer der ganzen Einheit wie beim Vorschlag (06_Eigene_Einheiten Schritt 3): fester Teil, je Übung blockMinuten, Wechsel
 * zwischen Übungen, Pausenblöcke. offen: Blöcke ohne bekannten Zeitbedarf (gerechnet wird trotzdem, als Untergrenze).
 */
export function vorlageDauer(bloecke = []) {
  const uebungen = bloecke.map((b, i) => ({ b, i })).filter(x => x.b.art === 'uebung')
  let minuten = uebungen.length ? FIX_MINUTEN : 0
  const offen = []
  for (const { b, i } of uebungen) {
    if (!dauerBekannt(b.soll)) offen.push(i)
    minuten += blockMinuten(b.soll || {})
  }
  minuten += Math.max(0, uebungen.length - 1) * WECHSEL_MINUTEN
  minuten += Math.ceil(bloecke.filter(b => b.art === 'pause').reduce((a, b) => a + (b.dauer_s || 0), 0) / 60)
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

/**
 * Kandidaten für „Heute tauschen“ (06_Einheit §5): zuerst dieselbe Grundübung (nächstes Niveau zuerst), dann Ausführungen mit
 * denselben belasteten Bereichen; nie die aktuelle, nie für heute verworfene (kein Kreis). Eignung prüft der Aufrufer (Coach).
 * zeilen: Übersicht [{id, grund_id, level, merkmale|coach}]
 */
export function tauschKandidaten(aktuell, zeilen, { verworfen = [], hoechstens = 12 } = {}) {
  const aus = new Set([aktuell.id, ...verworfen])
  const m = (z) => z.merkmale || z.coach || null
  const bereiche = (z) => [...(m(z)?.bereiche || [])].sort().join(',')
  const level = aktuell.level ?? 0
  const gleicheGrund = aktuell.grund_id ? zeilen.filter(z => z.grund_id === aktuell.grund_id && !aus.has(z.id))
    .sort((a, b) => Math.abs((a.level ?? 0) - level) - Math.abs((b.level ?? 0) - level) || (a.level ?? 0) - (b.level ?? 0)) : []
  const b0 = bereiche(aktuell)
  const gleicheBereiche = b0 ? zeilen.filter(z => !aus.has(z.id) && z.grund_id !== aktuell.grund_id && bereiche(z) === b0 && (m(z)?.klasse ?? null) === (m(aktuell)?.klasse ?? null)) : []
  return [...gleicheGrund, ...gleicheBereiche].slice(0, hoechstens).map(z => z.id)
}

/**
 * Soll einer getauschten Ausführung (06_Einheit §5: eine andere Ausführung beginnt eine eigene Reihe, keine geerbte Last):
 * mit Dosierung aus dem Katalog die Stufe leicht (Kennenlernen, höchstens ein Satz). Ohne Dosierung keine automatische Menge
 * (06_Eigene_Einheiten, Sonderfälle): leeres Soll, die Person trägt ein, was sie macht.
 */
export function tauschSoll(zeile) {
  const dos = (zeile?.merkmale || zeile?.coach)?.dosierung
  return (dos ? sollAusStufe(dos, 'leicht', { hoechstens_saetze: 1 }) : null) || {}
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
 * Zusammenfassung am Ende (06_Einheit §5): bestätigte Übungen, zu schwer, zu einfach, ausgelassen, ohne Rückmeldung.
 * uebungen: [{id, daten: {name, heute}}], rueckmeldungen: Map eu-id → wert, saetze: Map eu-id → Anzahl.
 */
export function zusammenfassung(uebungen, rueckmeldungen, saetze = new Map()) {
  const z = { bestaetigt: 0, zu_schwer: [], zu_einfach: [], ausgelassen: 0, ohne: 0 }
  for (const u of uebungen) {
    const w = rueckmeldungen.get(u.id)
    if (w === 'erledigt') z.bestaetigt++
    else if (w === 'zu_einfach') { z.bestaetigt++; z.zu_einfach.push(u.daten.name) }
    else if (w === 'zu_schwer') z.zu_schwer.push(u.daten.name)
    else if (u.daten.heute?.ausgelassen && !(saetze.get(u.id) > 0)) z.ausgelassen++
    else z.ohne++
  }
  return z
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
