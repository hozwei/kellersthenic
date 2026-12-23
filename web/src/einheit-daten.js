// Alles, was eine Einheit auf dem Gerät ändert: starten, Sätze, Antworten, Reihenfolge, Tausch, beenden. Ohne Oberfläche.
import { t } from './sprache.js'
import { aendern, alle, anlegen, anlegenAlle, holen, speichern, speichernAlle, uuid7 } from './speicher.js'
import { indexLesen, vorabLaden } from './offline.js'
import { heuteMerken } from './tagespruefung.js'
import { beschwerdenMelden } from './zustand.js'
import { laeuftNoch } from './einheit-stand.jsx'
import { fragen, melden } from './seite.jsx'
import { jetztIso, sekunden } from './worte.js'
import { satzId, uebungenAusBloecken } from '../../gemeinsam/einheiten.js'
import { SATZ_MAX, passendesEnde } from '../../gemeinsam/ablauf.js'

/** Grenzen wie im Schema des Servers (server/module/abgleich.js); außerhalb wird begrenzt statt abgelehnt. */
export const GRENZEN = { saetze: [1, 20, true], wiederholungen: [0, 1000, true], last_kg: [-500, 1000, false], dauer_s: [0, 86400, true], pause_s: [0, 3600, true] }
export function begrenzt(feld, v) {
  if (v === null || v === undefined) return null
  const [min, max, ganz] = GRENZEN[feld], x = Math.min(max, Math.max(min, v))
  return ganz ? Math.round(x) : Math.round(x * 100) / 100
}
const online = () => navigator.onLine !== false
const laden = (ids) => { const l = ids.filter(Boolean); if (l.length && online()) vorabLaden(l).catch(() => {}) }

// ---- Start ----
/** Die Einheit, die gerade läuft (höchstens eine zur Zeit). */
export async function laufendeEinheit() {
  return (await alle('einheit')).filter(laeuftNoch).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))[0] || null
}
/** Was in einer Einheit auf dem Gerät steht, frisch gelesen: Zeiten ihrer Sätze und Antworten; leer heißt auch ohne Notiz. */
async function eingetragen(id) {
  const e = await holen('einheit', id), uebungen = (await alle('einheit_uebung')).filter(u => u.daten.einheit_id === id), eus = new Set(uebungen.map(u => u.id))
  const zeiten = [...(await alle('satz')).filter(s => eus.has(s.daten.einheit_uebung_id)).map(s => s.daten.erledigt_am), ...(await alle('rueckmeldung')).filter(r => eus.has(r.id)).map(r => r.geaendert_geraet)].filter(Boolean)
  return { e, zeiten, leer: !zeiten.length && !e?.daten.notiz && !uebungen.some(u => u.daten.notiz) }
}
/** Läuft schon eine Einheit, entscheidet die Person: weitertrainieren (dorthin), beenden oder nichts. Ergebnis: Darf eine neue beginnen? */
async function platzFuerNeue() {
  const e = await laufendeEinheit()
  if (!e) return true
  const w = await fragen({ titel: t('einheit.laeuft_titel'), text: t('einheit.laeuft_frage', { name: e.daten.name || t('training.frei_name') }), ja: t('einheit.weiter'), weitere: [{ wert: 'neu', text: t('einheit.beenden_neu') }] })
  if (w === true) location.hash = '#einheit/' + e.id
  if (w !== 'neu') return false
  // Ohne einen Eintrag bleibt von ihr nichts übrig, sonst endet sie mit dem, was bestätigt ist; eine liegen gebliebene mit ihrem letzten Eintrag.
  const { zeiten, leer } = await eingetragen(e.id)
  await (!leer ? einheitBeenden(e.id, new Date(passendesEnde(e.daten.begonnen_am, zeiten, Date.now())).toISOString()) : einheitLoeschen(e.id))
  return true
}
/**
 * Neue Einheit; aus einer Vorlage mit Kopie ihrer Übungen (die Vorlage bleibt unverändert), sonst ein freies Training, auf Wunsch mit
 * ersten Übungen (dazu: [{uebung_quelle, uebung_id, name, soll}]) und eigenem Namen. plan: die heute geplanten Blöcke [{b, i}] mit dem Index i des Blocks
 * in der Vorlage; jede Übung merkt sich ihren Block (heute.block), vorlage_version ist die Fassung beim Start. Ohne Vorlage (noch einmal
 * trainieren) sind es Blöcke wie dort, mit ihren Hinweisen und Pausen. Ergebnis: Kennung, null, wenn die Person bei der laufenden Einheit bleibt.
 */
export async function einheitStarten({ vorlage = null, plan = null, heute = null, ort_id = null, dazu = [], name = null } = {}) {
  if (!(await platzFuerNeue())) return null
  const ix = await indexLesen(), id = uuid7()
  const zeilen = [{ tabelle: 'einheit', id, daten: {
    quelle: vorlage ? 'vorlage' : 'frei', vorlage_id: vorlage?.id ?? null, vorlage_version: vorlage ? (vorlage.daten.fassung || 1) : null,
    name: (vorlage?.daten.name ?? name ?? t('training.frei_name')).slice(0, 80), ort_id: vorlage?.daten.ort_id ?? ort_id, begonnen_am: jetztIso(), beendet_am: null,
    regelversion: null, katalogstand: ix?.katalog?.version ?? null, notiz: null
  } }]
  const teile = plan || (vorlage?.daten.bloecke || []).map((b, i) => ({ b, i }))
  const { uebungen, schluss } = uebungenAusBloecken(teile.map(x => x.b), { stelle: (j) => teile[j].i, pause: (s) => t('einheit.vorher_pause', { n: sekunden(s) }) })
  const bloecke = uebungen.map(({ block, b, notiz }) => ({ ...b, heute: vorlage ? { block } : {}, notiz }))
  // Hinweise nach der letzten Übung (Ausklang) stehen als Notiz an der Einheit.
  zeilen[0].daten.notiz = schluss
  for (const x of dazu) bloecke.push({ ...x, heute: {}, notiz: null })
  for (const [i, b] of bloecke.entries()) {
    const quelle = b.uebung_quelle || 'frei'
    zeilen.push({ tabelle: 'einheit_uebung', id: uuid7(), daten: { einheit_id: id, reihenfolge: i, uebung_quelle: quelle, uebung_id: quelle === 'frei' ? null : b.uebung_id,
      uebung_version: null, name: b.name.slice(0, 120), soll: b.soll || {}, notiz: b.notiz, heute: b.heute } })
  }
  // Einheit und Übungen in einem Schritt: nie eine halbe Einheit, und die Seiten zeichnen sich einmal.
  await speichernAlle(zeilen)
  await heuteMerken(id, heute)
  laden(bloecke.map(b => b.uebung_quelle === 'katalog' && b.uebung_id))
  location.hash = '#einheit/' + id
  return id
}

// ---- Sätze und Antworten ----
/** Zeile eines Satzes mit fester Kennung aus Übung, Nummer und Seite. */
const satzZeile = async (euId, nr, seite, werte, erledigt_am) => ({ tabelle: 'satz', id: await satzId(euId, nr, seite), daten: { einheit_uebung_id: euId, nr, seite: seite ?? null, strecke_m: null, erledigt_am,
  wiederholungen: begrenzt('wiederholungen', werte.wiederholungen), last_kg: begrenzt('last_kg', werte.last_kg), dauer_s: begrenzt('dauer_s', werte.dauer_s) } })
/** Neuer Satz. Gibt es ihn auf dem Gerät schon, bleibt er, wie er ist. */
export async function satzNeu(euId, nr, seite, werte, erledigt_am = jetztIso()) {
  if (nr > SATZ_MAX) return null
  const z = await satzZeile(euId, nr, seite, werte, erledigt_am)
  return anlegen('satz', z.id, z.daten)
}
/**
 * Ein Satz ist geschafft: je offene Seite eine Zeile, beide in einem Schritt mit derselben Zeit (sonst stünde kurz „rechts“ als nächster Satz
 * da). werte: für alle Seiten oder je Seite {links, rechts}.
 */
export async function satzBestaetigen(euId, nr, seiten, werte) {
  const zeit = jetztIso()
  if (nr <= SATZ_MAX) await anlegenAlle(await Promise.all(seiten.map(seite => satzZeile(euId, nr, seite, (seite && werte[seite]) || werte, zeit))))
}
export const satzAendern = (id, feld, wert) => aendern('satz', id, { [feld]: begrenzt(feld, wert) })
export const satzLoeschen = (id) => speichern('satz', id, null, { loeschen: true })
/** Antwort zu einer Übung; geschrieben wird nur, was sich ändert (eine Notiz dazu bleibt). null nimmt sie zurück. */
export async function antwortSetzen(euId, wert) {
  const da = await holen('rueckmeldung', euId), alt = da && !da.geloescht ? da.daten : null
  if ((alt?.wert ?? null) === wert) return
  await (wert === null ? speichern('rueckmeldung', euId, null, { loeschen: true }) : speichern('rueckmeldung', euId, { wert, notiz: alt?.notiz ?? null }))
}
export const antwortNotiz = async (euId, notiz) => { const da = await holen('rueckmeldung', euId); if (da && !da.geloescht) await aendern('rueckmeldung', euId, { notiz: notiz.trim() || null }) }

// ---- Reihenfolge und Tausch ----
export const auslassen = (eu, an = true) => aendern('einheit_uebung', eu.id, { heute: { ...(eu.daten.heute || {}), ausgelassen: an } })
const inReihe = async (liste) => { for (const [i, u] of liste.entries()) if (u.daten.reihenfolge !== i) await aendern('einheit_uebung', u.id, { reihenfolge: i }) }
/** Eine Übung ans Ende der offenen verschieben. */
export async function nachHinten(uebungen, eu, offen) {
  const letzte = Math.max(...uebungen.map((u, i) => (offen.has(u.id) ? i : -1)))
  const neu = uebungen.filter(u => u.id !== eu.id)
  neu.splice(letzte, 0, eu)
  await inReihe(neu)
}
/**
 * Heute tauschen: vor dem ersten Satz ersetzt die neue Übung die alte; danach bleibt die alte mit ihren bestätigten Teilen stehen
 * (Rest ausgelassen), und die neue kommt dahinter. x: {uebung_quelle, uebung_id, name, soll}. Ergebnis: Kennung der neuen Zeile.
 */
export async function uebungTauschen(eu, x, angefangen) {
  const heute = eu.daten.heute || {}
  const verworfen = [...new Set([...(heute.verworfen || []), ...(eu.daten.uebung_id ? [eu.daten.uebung_id] : [])])].slice(-20)
  const neu = { uebung_quelle: x.uebung_quelle, uebung_id: x.uebung_id ?? null, uebung_version: null, name: x.name.slice(0, 120), soll: x.soll || {} }
  if (x.uebung_quelle === 'katalog') laden([x.uebung_id])
  // Der Ersatz gehört nicht zum Weg des Unterziels: Die Marke bleibt bei der getauschten.
  const { unterziel: _, probe: __, ...rest } = heute
  if (!angefangen) { await aendern('einheit_uebung', eu.id, { ...neu, heute: { ...rest, verworfen } }); return eu.id }
  await aendern('einheit_uebung', eu.id, { heute: { ...heute, ausgelassen: true } })
  for (const y of (await alle('einheit_uebung')).filter(z => z.daten.einheit_id === eu.daten.einheit_id && z.daten.reihenfolge > eu.daten.reihenfolge)) await aendern('einheit_uebung', y.id, { reihenfolge: Math.min(1000, y.daten.reihenfolge + 1) })
  const id = uuid7()
  await speichern('einheit_uebung', id, { einheit_id: eu.daten.einheit_id, reihenfolge: Math.min(1000, eu.daten.reihenfolge + 1), ...neu, notiz: eu.daten.notiz ?? null, heute: { block: heute.block ?? null, verworfen } })
  return id
}
/** Eine Übung ans Ende der Einheit. Ergebnis: ihre Kennung. */
export async function uebungDazu(einheitId, x) {
  const da = (await alle('einheit_uebung')).filter(u => u.daten.einheit_id === einheitId), id = uuid7()
  await speichern('einheit_uebung', id, { einheit_id: einheitId, reihenfolge: Math.min(1000, Math.max(-1, ...da.map(u => u.daten.reihenfolge)) + 1), uebung_quelle: x.uebung_quelle, uebung_id: x.uebung_id ?? null, uebung_version: null, name: x.name.slice(0, 120), soll: x.soll || {}, notiz: null, heute: {} })
  if (x.uebung_quelle === 'katalog') laden([x.uebung_id])
  return id
}
export const uebungWeg = (id) => speichern('einheit_uebung', id, null, { loeschen: true })

// ---- Ende ----
export const einheitBeenden = (id, zeit = jetztIso()) => aendern('einheit', id, { beendet_am: zeit })
/** Beschwerden im Training: Die Einheit endet, und der Coach plant erst wieder, wenn die Person sie als geklärt meldet. */
export async function wegenBeschwerdenBeenden(id) { await beschwerdenMelden('training'); await einheitBeenden(id) }
export const einheitLoeschen = (id) => speichern('einheit', id, null, { loeschen: true })
/** Zeiten der Einträge einer Einheit (useEinheit): ihre Sätze und Antworten. */
export const eintraege = ({ saetze, antworten }) => [...[...saetze.values()].flat().map(z => z.daten.erledigt_am), ...[...antworten.values()].map(r => r.geaendert_geraet)].filter(Boolean)
/** Noch nichts eingetragen: Dann gibt es nichts zu beenden, nur abzubrechen. Für die Beschriftung; entschieden wird in einheitSchliessen. */
export const nochLeer = (x) => !eintraege(x).length && !x.e.daten.notiz && !x.uebungen.some(u => u.daten.notiz)
/**
 * „Einheit beenden“, von überall. Ohne einen Eintrag wird sie abgebrochen und verschwindet. Liegt der letzte Eintrag lange zurück, war sie vorher zu
 * Ende: Dann fragt die App nach der Zeit, statt Stunden mitzuzählen. Sonst endet sie jetzt, und ihre Zusammenfassung erscheint.
 */
export async function einheitSchliessen(id) {
  const { e, zeiten, leer } = await eingetragen(id), hier = location.hash.startsWith('#einheit/'), jetzt = Date.now()
  if (!e) return
  if (leer) { await einheitLoeschen(id); melden(t('einheit.abgebrochen')); if (hier) location.replace('#training'); return }
  if (passendesEnde(e.daten.begonnen_am, zeiten, jetzt) < jetzt) { location.hash = '#einheit/' + id + '/ende'; return }
  await einheitBeenden(id)
  if (!hier) location.hash = '#einheit/' + id
}
