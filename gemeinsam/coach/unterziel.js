// Unterziele (Fachkonzept 17_Unterziel): eine Fertigkeit oder ein Zielwert neben dem Hauptziel, etwa die Human Flag oder 10 Klimmzüge am
// Stück. Bis zu zehn offene je Person, höchstens eines aktiv; nur dieses plant der Coach. Für bekannte Fertigkeiten gibt es einen Weg aus
// mehreren Strängen (fertigkeiten.json: Zug, Druck, Rumpf …) mit einem belegten Kriterium je Schritt, für jede andere Übung den Weg aus
// zielweg.js. Reine Funktionen: dieselbe Rechnung für den Coach und für die Anzeige.
import F from './fertigkeiten.json' with { type: 'json' }
import { REGELN } from './belastung.js'
import { zielniveau } from './aufbau.js'
import { vorgabeListe } from './entwicklung.js'
import { lokal, ms, STUNDE } from './zeit.js'

const R = REGELN.unterziel, W = REGELN.zielweg, BESTAETIGT = ['erledigt', 'zu_einfach']
export const FERTIGKEITEN = F.fertigkeiten
export const FERTIGKEIT_QUELLEN = F.quellen
export const UNTERZIELE_MAX = R.offen_max
const JE_UEBUNG = new Map(F.fertigkeiten.map(f => [f.uebung, f]))
/** Die bekannte Fertigkeit zu einer Zielübung, sonst null. */
export const fertigkeitZu = (uebungId) => JE_UEBUNG.get(uebungId) ?? null
/** Termin mit Ergebnis, das nicht „Zu schwer“ war. */
const gelungen = (t) => BESTAETIGT.includes(t.antwort) || (t.saetze > 0 && t.antwort !== 'zu_schwer')
const regulaer = (t) => (t.soll?.stufe ?? 'regulaer') !== 'leicht'

// ---- Liste: Reihenfolge, das aktive, das nächste ----
/** Offene Unterziele in der Reihenfolge der Person. liste: [{id, rang, aktiviert_am, geschafft_am, …}] */
export const offeneUnterziele = (liste) => liste.filter(u => !u.geschafft_am).sort((a, b) => a.rang - b.rang || (a.id < b.id ? -1 : 1))
/**
 * Das aktive Unterziel oder null: das zuletzt aktivierte. So ist auch dann nur eines aktiv, wenn zwei Geräte ohne Netz verschiedene
 * aktiviert haben und beide Angaben nach dem Abgleich dastehen; die anderen ruhen, ihr Stand bleibt.
 */
export const aktivesUnterziel = (liste) => liste.filter(u => !u.geschafft_am && u.aktiviert_am)
  .reduce((a, u) => (!a || ms(u.aktiviert_am) > ms(a.aktiviert_am) || (ms(u.aktiviert_am) === ms(a.aktiviert_am) && u.id > a.id) ? u : a), null)
/** Was nach einem geschafften von selbst drankommt: das nächste offene in der Liste, nach dem letzten wieder das erste. */
export function naechstesUnterziel(liste, id) {
  const alle = [...liste].sort((a, b) => a.rang - b.rang || (a.id < b.id ? -1 : 1)), i = alle.findIndex(u => u.id === id)
  return [...alle.slice(i + 1), ...alle.slice(0, Math.max(0, i))].find(u => !u.geschafft_am && u.id !== id) ?? null
}
/**
 * Änderungen, die dieses Unterziel (mit null keines) aktiv machen: [{id, felder}]. Die anderen bleiben unberührt, denn die spätere Zeit gilt: So
 * trifft ein zweites Gerät, das inzwischen ein anderes abgehakt oder ergänzt hat, nie dieselbe Zeile. Nur „keines“ leert alle Zeiten.
 */
/** Zeit zum Aktivieren: nie vor einer schon gespeicherten, sonst bliebe nach einem Gerät mit vorgehender Uhr das alte aktiv. */
const zuletztAktiv = (liste, jetzt) => new Date(Math.max(ms(jetzt), ...liste.filter(u => u.aktiviert_am).map(u => ms(u.aktiviert_am) + 1))).toISOString()
export const aktivieren = (liste, id, jetzt) => (id === null ? liste.filter(u => u.aktiviert_am).map(u => ({ id: u.id, felder: { aktiviert_am: null } }))
  : aktivesUnterziel(liste)?.id === id ? [] : [{ id, felder: { aktiviert_am: zuletztAktiv(liste, jetzt) } }])
/** Geschafft: abhaken, und war es das aktive, wird das nächste von selbst aktiv. Ergebnis {aenderungen, naechstes}. */
export function abhaken(liste, id, jetzt) {
  const danach = aktivesUnterziel(liste)?.id === id ? naechstesUnterziel(liste, id) : null
  return { aenderungen: [{ id, felder: { geschafft_am: jetzt, aktiviert_am: null } }, ...(danach ? [{ id: danach.id, felder: { aktiviert_am: zuletztAktiv(liste, jetzt) } }] : [])], naechstes: danach }
}
/** Name mit Zielwert: „10 × Klimmzug“, „Seitstütz, 60 s“; eine Fertigkeit mit ihrem üblichen Zielwert heißt nur wie sie. */
export function unterzielName(u) {
  const f = fertigkeitZu(u.uebung_id)?.zielwert, kg = u.last_kg != null ? ` (${String(u.last_kg).replace('.', ',')} kg)` : ''
  if (!kg && f && (f.wiederholungen ?? null) === (u.wiederholungen ?? null) && (f.dauer_s ?? null) === (u.dauer_s ?? null)) return u.wiederholungen > 1 ? `${u.wiederholungen} × ${u.name}` : u.name
  const dauer = u.dauer_s >= 120 && u.dauer_s % 60 === 0 ? `${u.dauer_s / 60} min` : `${u.dauer_s} s`
  return u.wiederholungen != null ? (u.wiederholungen > 1 ? `${u.wiederholungen} × ` : '') + u.name + kg : `${u.name}, ${dauer}${kg}`
}

// ---- Zielwerte ----
export const zielwertVon = (z) => ({ ...(z.wiederholungen != null ? { wiederholungen: z.wiederholungen } : { dauer_s: z.dauer_s }), ...(z.last_kg != null ? { last_kg: z.last_kg } : {}), saetze: z.saetze || 1, je_seite: !!z.je_seite })
const messwert = (k) => k.wiederholungen ?? k.dauer_s
/**
 * Bester Wert eines Termins für ein Kriterium {wiederholungen | dauer_s, saetze, je_seite, last_kg}: so viel wurde in der verlangten Zahl von
 * Sätzen mindestens geschafft, bei „je Seite“ auf der schwächeren. Ohne eingetragene Sätze gilt der bestätigte Plan. „Zu schwer“ zählt nicht.
 */
export function terminWert(u, k) {
  if (u.antwort === 'zu_schwer') return 0
  const feld = k.wiederholungen != null ? 'wiederholungen' : 'dauer_s', n = k.saetze || 1
  const plan = () => (BESTAETIGT.includes(u.antwort) && (feld === 'dauer_s' ? u.soll?.dauer_s != null && !u.soll?.intervall : u.soll?.wiederholungen != null || u.soll?.wdh_saetze?.length)
    ? (vorgabeListe(u.soll) || []).map(w => ({ [feld]: w, last_kg: u.soll.last_kg ?? u.kg ?? null })) : [])
  const saetze = (u.eingetragen?.length ? u.eingetragen : plan()).filter(s => Number(s[feld]) > 0 && (k.last_kg == null || Number(s.last_kg ?? 0) >= k.last_kg))
  const nter = (l) => l.map(s => Number(s[feld])).sort((a, b) => b - a)[n - 1] ?? 0
  const seiten = ['links', 'rechts'].map(x => saetze.filter(s => !s.seite || s.seite === x))
  return k.je_seite || saetze.some(s => s.seite) ? Math.min(...seiten.map(nter)) : nter(saetze)
}
/** Bestes aus dem Verlauf mehrerer gleichwertiger Übungen: {wert (für das Kriterium), satz (in einem einzelnen Satz), am} oder null. */
export function bester(ids, k, einheiten) {
  let b = null
  for (const e of einheiten) for (const u of e.uebungen) if (ids.includes(u.uebung_id)) {
    const wert = terminWert(u, k), satz = (k.saetze || 1) > 1 ? terminWert(u, { ...k, saetze: 1 }) : wert
    if (satz > 0 && (!b || wert > b.wert || (wert === b.wert && satz > b.satz))) b = { wert, satz: Math.max(satz, b?.satz ?? 0), am: e.begonnen_am }
    else if (b && satz > b.satz) b.satz = satz
  }
  return b
}
export const erfuellt = (b, k) => !!b && b.wert >= messwert(k)
/** Beginn der ersten Einheit, in der eine der Übungen ihre Marke erreicht hat. marke(id): Kriterium dieser Übung. */
const erstmals = (ids, marke, einheiten) => einheiten.filter(e => ids.some(id => erfuellt(bester([id], marke(id), [e]), marke(id)))).map(e => e.begonnen_am).sort((a, b) => ms(a) - ms(b))[0] ?? null

// ---- Weg ----
/**
 * Weg zu einem Unterziel.
 * z: {uebung_id, wiederholungen | dauer_s, last_kg, koennen: {Kennung: Zeit}}; k: {uebungen: Map, einheiten, erfahrung, zone,
 * geht(u): spricht auf Dauer nichts gegen die Übung, weg(id): Weg nach zielweg.js für Übungen ohne eigenen Weg}.
 * Ergebnis null (Übung unbekannt oder nicht mehr im Katalog) oder {ziel, art: 'fertigkeit' | 'uebung', straenge, geschafft, gesamt, bereit}. Ein Strang:
 * {id, offen, fertig, jetzt, schritte}; ein Schritt: {u, ids, kriterium, best, erreicht_am (erste Einheit mit der Marke), stand, wieder? (geschafft und noch einmal dran), hand, fraglich, tage, geht, ziel?}. stand: 'geschafft', 'jetzt'
 * oder 'offen'; jetzt: Index des Schritts, der dran ist (−1: keiner). bereit: Alles vor der Zielübung sitzt.
 */
export function unterzielWeg(z, k) {
  const u = k.uebungen.get(z.uebung_id)
  if (!u || u.entfallen) return null
  const f = fertigkeitZu(z.uebung_id), kriterium = { ...zielwertVon(z), je_seite: !!(u.coach?.dosierung?.je_seite ?? u.coach?.seitenweise ?? f?.zielwert.je_seite) }
  const ziel = { u, ids: [u.id], kriterium, best: bester([u.id], kriterium, k.einheiten), geht: k.geht(u), ziel: true, form: f?.form?.[1] ?? null }
  const straenge = f ? straengeAus(f, ziel, z, k) : [strangAusZielweg(k.weg(z.uebung_id), ziel, k)]
  const vorher = straenge.flatMap(s => s.schritte.filter(x => !x.ziel))
  return { ziel, art: f ? 'fertigkeit' : 'uebung', fertigkeit: f, straenge, geschafft: vorher.filter(x => x.stand === 'geschafft').length, gesamt: vorher.length + 1, bereit: vorher.every(x => x.stand === 'geschafft') }
}

/** Stränge einer bekannten Fertigkeit. Die Zielübung steht am Ende des Strangs „haltung“, sonst des ersten. */
function straengeAus(f, ziel, z, k) {
  const am = f.straenge.find(s => s.id === 'haltung') ?? f.straenge[0], koennen = z.koennen || {}
  const roh = f.straenge.map(s => {
    // Gleichwertige Ausführungen: die schon trainierte, sonst die erste, die mit den Geräten geht, sonst die erste.
    const schritte = s.schritte.map(x => {
      const da = x.uebungen.map(id => k.uebungen.get(id)).filter(Boolean), trainiert = (u) => k.einheiten.some(e => e.uebungen.some(y => y.uebung_id === u.id && (y.antwort || y.saetze > 0)))
      const gehen = da.filter(k.geht)
      // Die App weiß nicht, in welcher Ausführung jemand geübt hat. Meint die Marke eine schwerere als die erste, fragt sie nach (fraglich).
      // Eine gleichwertige Übung kann ihre eigene Marke haben (kriterium_je), wenn sie anders zählt: Sekunden halten oder Lösungen.
      const marke = (id) => ({ saetze: 1, je_seite: false, ...(x.kriterium_je?.[id] ?? x.kriterium) }), geschafft = (ids) => ids.some(id => erfuellt(bester([id], marke(id), k.einheiten), marke(id)))
      // Zählen die Übungen des Schritts verschieden, steht die da, mit der die Marke geschafft ist, sonst die schon trainierte.
      const u = (x.kriterium_je && gehen.find(y => geschafft([y.id]))) || (gehen.find(trainiert) ?? gehen[0] ?? da[0])
      const kriterium = marke(u?.id), best = bester(x.uebungen.filter(id => JSON.stringify(marke(id)) === JSON.stringify(kriterium)), kriterium, k.einheiten)
      const sitzt = geschafft(x.uebungen), sicher = sitzt && geschafft(x.uebungen.filter(id => !(x.form?.[id]?.[0] > 1)))
      // Gefragt wird nach der Ausführung, die offen ist, auch wenn heute eine andere Übung des Schritts dasteht.
      const form = (u && x.form?.[u.id]?.[1]) ?? (sitzt && !sicher ? Object.values(x.form).find(y => y[0] > 1)?.[1] : null)
      return u && { u, ids: x.uebungen, kriterium: { ...kriterium, ...(form ? { form } : {}) }, best, erreicht_am: sitzt ? erstmals(x.uebungen, marke, k.einheiten) : null, sicher, fraglich: sitzt && !sicher, geht: gehen.length > 0, hand: koennen[x.uebungen[0]] ?? null }
    }).filter(Boolean)
    return { id: s.id, ab: s.ab || {}, von_vorn: !!s.von_vorn, schritte: s === am ? [...schritte, ziel] : schritte }
  })
  for (const s of roh) {
    // Wer den schwereren Schritt kann, kann auch die davor.
    const kann = s.schritte.map(x => !x.ziel && (!!x.hand || x.sicher)), oben = kann.lastIndexOf(true)
    s.oben = oben
    s.schritte = s.schritte.map((x, i) => ({ ...x, stand: i <= oben ? 'geschafft' : 'offen', ...(i <= oben ? { fraglich: false } : {}) }))
  }
  const fertigBis = new Map(roh.map(s => [s.id, s.oben + 1]))
  return roh.map(({ ab, oben, ...s }) => {
    const T = s.schritte.map(x => k.einheiten.flatMap(e => e.uebungen.filter(y => x.ids.includes(y.uebung_id) && (y.antwort || y.saetze > 0)).map(y => ({ start: e.begonnen_am, soll: y.soll, antwort: y.antwort, saetze: y.saetze }))))
    // Begonnen heißt: ein Schritt vor der Zielübung ist gelungen. Ein eigener Versuch an der Zielübung oder „Zu schwer“ überspringt nichts.
    const begonnen = T.some((t, i) => !s.schritte[i].ziel && t.some(gelungen)), grundlage = Object.entries(ab).every(([a, n]) => (fertigBis.get(a) ?? 0) >= n), offen = oben >= 0 || begonnen || grundlage
    // zuletzt: Selbst Abgehaktes zählt wie trainiert, erhalten wird es frühestens eine Woche danach.
    return { ...s, offen, grundlage: grundlage && Object.keys(ab).length > 0, ...dran(s, T, oben, k),
      zuletzt: Math.max(-Infinity, ...T.flat().map(t => ms(t.start)), ...s.schritte.filter(x => x.hand).map(x => ms(x.hand))) }
  // War der nächste Schritt noch zu schwer, ist ein geschaffter wieder dran. Geschafft bleibt er, sonst liefe der Fortschritt rückwärts.
  }).map(s => ({ ...s, schritte: s.schritte.map((x, i) => (i === s.jetzt && s.offen ? (x.stand === 'geschafft' ? { ...x, wieder: true } : { ...x, stand: 'jetzt' }) : x)) }))
}
/**
 * Welcher Schritt eines Strangs dran ist: der erste nach dem letzten geschafften, ohne Verlauf der letzte, der zum Niveau der Person passt.
 * War er schon in der leichten Stufe zu schwer, geht es mit dem davor weiter, bis der an neuen Tagen bestätigt ist (wie zielweg.js).
 */
function dran(s, T, oben, k) {
  const n = s.schritte.length, letzte = n - 1
  if (oben >= letzte) return { jetzt: -1, fertig: true }
  const tage = (i, ab = -Infinity) => new Set(T[i].filter(t => BESTAETIGT.includes(t.antwort) && regulaer(t) && ms(t.start) > ab).map(t => lokal(t.start, k.zone).datum)).size
  const niveau = zielniveau(T.flatMap((l, i) => l.map(t => ({ level: s.schritte[i].u.level, stufe: t.soll?.stufe ?? 'regulaer', antwort: t.antwort, start: t.start }))).sort((a, b) => ms(a.start) - ms(b.start)), k.erfahrung)
  const begonnen = T.map((l, i) => [i, s.schritte[i].ziel ? null : l.filter(gelungen).at(-1)?.start]).filter(x => x[1]).sort((a, b) => ms(b[1]) - ms(a[1]))[0]?.[0] ?? -1
  // Die Zielübung kommt nie als Einstieg: Vor ihr steht mindestens ein geschaffter Schritt. Kraft sagt nichts über Beweglichkeit: Solche
  // Stränge (von_vorn) beginnen immer beim ersten Schritt.
  // Übersprungen wird nur, was davor durchgehend zum Niveau passt: Ein schwererer Schritt gilt nie ungeübt als geschafft.
  let passend = 0
  for (const [i, x] of s.schritte.entries()) { if (x.ziel || (x.geht && (x.u.level ?? 1) > niveau)) break; if (x.geht) passend = i }
  const einstieg = begonnen >= 0 ? begonnen : s.von_vorn ? 0 : passend
  let jetzt = Math.min(letzte, Math.max(oben + 1, einstieg))
  while (jetzt > 0) {
    const l = T[jetzt].filter(t => t.antwort).at(-1)
    if (!(l?.antwort === 'zu_schwer' && !regulaer(l)) || tage(jetzt - 1, ms(l.start)) >= W.bestaetigte_tage_nach_zu_schwer) break
    jetzt--
  }
  return { jetzt, fertig: false }
}
/** Übung ohne eigenen Weg: die Schritte aus zielweg.js als ein Strang, die Zielübung mit dem Zielwert am Ende. */
function strangAusZielweg(w, ziel, k) {
  const davor = (w?.schritte || []).filter(s => s.u.id !== ziel.u.id).map(s => ({ u: s.u, ids: [s.u.id], kriterium: null, best: null, tage: s.tage, geht: true, hand: null, stand: s.stand === 'geschafft' ? 'geschafft' : s.stand === 'jetzt' ? 'jetzt' : 'offen' }))
  // bereit: Nur eine Bestätigung im Profil fehlt noch. Dann ist die Zielübung dran, und die App fragt danach; geplant wird der Schritt davor.
  const selbst = w?.bereit || w?.schritte[w.jetzt]?.u.id === ziel.u.id || !davor.length
  if (selbst) for (const s of davor) s.stand = 'geschafft'
  const schritte = [...davor, { ...ziel, stand: selbst ? 'jetzt' : 'offen' }], jetzt = schritte.findIndex(s => s.stand === 'jetzt')
  const ids = new Set(schritte.map(s => s.u.id)), T = k.einheiten.filter(e => e.uebungen.some(y => ids.has(y.uebung_id) && (y.antwort || y.saetze > 0)))
  // zielweg.js nennt keinen Schritt, wenn auch der leichteste zu schwer war: Dann plant der Coach hier nichts.
  return { id: 'weg', offen: jetzt >= 0, fertig: false, jetzt, schritte, zuletzt: Math.max(-Infinity, ...T.map(e => ms(e.begonnen_am))) }
}

// ---- Auswahl für eine Einheit ----
/**
 * Schritte, mit denen die heutige Einheit dem Unterziel dienen kann, beste Wahl zuerst: [{strang, schritt, index, erhalten}]. Offene Stränge
 * wechseln sich ab, zuerst der am längsten nicht trainierte. Ein fertiger Strang (oder einer, dessen nächster Schritt nicht geplant werden darf)
 * hält seinen letzten Schritt: frühestens nach erhalten_nach_tagen und nie öfter als jedes zweite Mal.
 */
export function kandidaten(weg, jetzt) {
  const plan = weg.straenge.filter(s => s.offen).map(s => {
    const i = s.jetzt >= 0 && s.schritte[s.jetzt].geht ? s.jetzt : -1
    if (i >= 0) return { strang: s, index: i, erhalten: false }
    // Nicht planbar (nicht freigegeben, Gerät fehlt) oder fertig: der letzte Schritt davor, der geht
    const bis = s.jetzt >= 0 ? s.jetzt : s.schritte.length, davor = s.schritte.slice(0, bis).map(x => x.geht && !x.ziel).lastIndexOf(true)
    return davor >= 0 ? { strang: s, index: davor, erhalten: true } : null
  }).filter(Boolean).map(x => ({ ...x, schritt: x.strang.schritte[x.index] }))
  const alt = (a, b) => a.strang.zuletzt - b.strang.zuletzt, offen = plan.filter(x => !x.erhalten).sort(alt)
  const erhalten = plan.filter(x => x.erhalten && ms(jetzt) - x.strang.zuletzt >= R.erhalten_nach_tagen * 24 * STUNDE).sort(alt)
  if (!offen.length) return plan.sort(alt)
  const zuletzt = [...plan].sort((a, b) => alt(b, a))[0]
  return erhalten.length && !zuletzt.erhalten && zuletzt.strang.zuletzt > -Infinity ? [erhalten[0], ...offen, ...erhalten.slice(1)] : [...offen, ...erhalten]
}

/** So viele Sätze, wie die Marke verlangt, wenn die normale Stufe sie vorsieht: beim Prüfen und sobald der geplante Satz die Marke erreicht. */
export function saetzeFuerMarke(schritt, soll, coach, probe) {
  const k = schritt.kriterium, R = coach?.dosierung?.stufen?.regulaer, n = k?.saetze || 1
  return k && R && soll.stufe === 'regulaer' && n > (soll.saetze || 1) && n <= R.saetze[1] && (probe || Math.min(...(vorgabeListe(soll) || [0])) >= messwert(k)) ? n : soll.saetze || 1
}
/**
 * Prüfsatz: Die Marke eines Schritts liegt oft über der Dosierung, mit der der Coach plant (acht Klimmzüge am Stück, geplant sind drei bis
 * sechs). Sitzt die normale Stufe, schlägt er höchstens alle probe_nach_tagen vor, im ersten Satz die Marke zu versuchen. Nur in Reichweite:
 * zwei Drittel sind schon geschafft, oder der Plan ist am oberen Ende der normalen Stufe und die Marke höchstens doppelt so hoch. Über die
 * normale Stufe hinaus nie bei Beweglichkeit und Übungen, die Anleitung oder eine zweite Person brauchen; bei Fingerarbeit gar nicht.
 */
export function probeFaellig(schritt, soll, einheiten, { jetzt, zone }) {
  const k = schritt.kriterium, c = schritt.u.coach
  if (!k || soll.stufe !== 'regulaer' || erfuellt(schritt.best, k)) return false
  // Zählt der Katalog die Übung inzwischen anders (Sekunden statt Wiederholungen), sagt der alte Zielwert nichts über den Satz.
  if (c?.dosierung && (k.dauer_s != null) !== (c.dosierung.messgroesse !== 'wiederholungen')) return false
  // Mit Zielgewicht erst, wenn fast so viel aufliegt: Der Versuch ändert die Wiederholungen, nie die Last in einem Sprung.
  if (k.last_kg != null && (soll.last_kg ?? 0) < R.probe_ab_lastanteil * k.last_kg) return false
  const ziel = messwert(k), plan = Math.max(0, ...(vorgabeListe(soll) || [])), oben = c?.dosierung?.stufen?.regulaer?.bereich[1] ?? 0
  if (R.probe_nie.includes(schritt.u.id) || R.probe_nie_bei_arbeit.includes(c?.arbeit)) return false
  if (ziel > oben && (!R.probe_ueber_normal_bei_arbeit.includes(c?.arbeit) || R.probe_ueber_normal_nie_bei_auflage.some(a => c.auflagen?.includes(a)))) return false
  if (plan >= ziel && (soll.saetze || 1) >= (k.saetze || 1)) return false
  // Dehnen und Mobilität bekommen keine Schritte: Innerhalb der normalen Stufe ist der Versuch der einzige Weg zum oberen Ende.
  const ohneSchritte = ['dehnen', 'mobil'].includes(c?.arbeit) && ziel <= oben
  if (!(ohneSchritte || (schritt.best?.satz ?? 0) >= R.probe_ab_anteil * ziel || (plan >= oben && ziel <= R.probe_hoechstens_fach * oben))) return false
  const T = einheiten.flatMap(e => e.uebungen.filter(u => schritt.ids.includes(u.uebung_id) && (u.antwort || u.saetze > 0)).map(u => ({ start: e.begonnen_am, soll: u.soll, antwort: u.antwort, probe: !!u.probe })))
  if (T.at(-1)?.antwort === 'zu_schwer') return false
  if (T.some(t => t.probe && ms(jetzt) - ms(t.start) < R.probe_nach_tagen * 24 * STUNDE)) return false
  // Es zählt, was seit dem letzten „Zu schwer“ und der letzten langen Pause bestätigt ist.
  const ab = T.reduce((a, t, i) => (t.antwort === 'zu_schwer' ? i + 1 : i && ms(t.start) - ms(T[i - 1].start) > R.probe_pause_tage * 24 * STUNDE ? i : a), 0)
  if (!T.length || ms(jetzt) - ms(T.at(-1).start) > R.probe_pause_tage * 24 * STUNDE) return false
  const normal = T.slice(ab).filter(t => BESTAETIGT.includes(t.antwort) && regulaer(t)), tage = new Set(normal.map(t => lokal(t.start, zone).datum)).size
  return tage >= W.bestaetigte_tage_ohne_zu_einfach || (tage >= W.bestaetigte_tage_bis_zum_naechsten_schritt && normal.some(t => t.antwort === 'zu_einfach'))
}
