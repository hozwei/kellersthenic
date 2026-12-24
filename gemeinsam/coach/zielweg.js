// Weg zu einer Zielübung (06_Einheit §1: die Zielbewegung oder ein vorbereitender Schritt mit eigenem Verlauf). Je Niveau ein Schritt:
// ein Lernschritt des Katalogs, sonst dieselbe Bewegung in derselben Richtung; zuletzt die Zielübung selbst. Dran ist der nächste
// offene Schritt. Ist er auch leicht zu schwer, geht es mit dem davor weiter, bis der an neuen Tagen bestätigt ist; gibt es keinen
// leichteren, hilft dieselbe Bewegung in einer anderen Richtung. Über einen zurückgestellten Schritt springt der Weg nie einfach hinweg.
// Dieselbe Rechnung für den Coach und für die Anzeige beim Ziel.
import { REGELN } from './belastung.js'
import { zielniveau } from './aufbau.js'
import { leichtereStufen } from './katalog.js'
import { musterVon } from './muster.js'
import { lokal, ms } from './zeit.js'

const W = REGELN.zielweg, BESTAETIGT = ['erledigt', 'zu_einfach']
const regulaer = (t) => (t.soll?.stufe ?? 'regulaer') !== 'leicht'

/** Termine je Übung aus dem Verlauf (verlaufAusZeilen), älteste zuerst: Map Kennung → [{start, antwort, soll}]. */
export function termineAus(einheiten = []) {
  const je = new Map()
  for (const e of einheiten) for (const u of e.uebungen) if (u.uebung_id && (u.antwort || u.saetze > 0)) je.set(u.uebung_id, [...(je.get(u.uebung_id) || []), { start: e.begonnen_am, antwort: u.antwort, soll: u.soll }])
  return je
}

/** Lernschritte rückwärts von der Zielübung: Kennung → wie viele Schritte davor. */
function schritteDavor(id, leichter) {
  const tiefe = new Map([[id, 0]]), offen = [id]
  while (offen.length) {
    const x = offen.shift(), t = tiefe.get(x)
    if (t < W.lernschritte_zurueck_max) for (const y of leichter.get(x) || []) if (!tiefe.has(y)) { tiefe.set(y, t + 1); offen.push(y) }
  }
  return tiefe
}

/**
 * id: Zielübung, uebungen: Übersicht mit coach-Merkmalen, termine: Map Kennung → Termine, geht(u): spricht auf Dauer nichts gegen die
 * Übung (Geräte, Prüfung, Beschwerden, Auflagen)? wartet(u): fehlt der Zielübung nur noch eine Bestätigung im Profil?
 * zurueckgestellt(u): war sie zweimal nacheinander zu schwer (dann geht sie auch nicht)? Ergebnis: null
 * (Übung unbekannt oder nicht mehr im Katalog) oder {ziel, moeglich, bereit, geschafft, jetzt, schritte: [{u, stand, tage}]}. stand: 'geschafft', 'jetzt',
 * 'schwer' oder 'offen'; tage: bestätigte Tage; jetzt: Index des Schritts, der dran ist (-1: keiner). moeglich: Schlägt der Coach die
 * Zielübung selbst vor? Sonst endet sein Weg beim Schritt davor. bereit: Sie wäre dran, und nur ihre Bestätigung fehlt; bis dahin
 * bleibt es beim Schritt davor. geschafft: Die Zielübung selbst sitzt.
 */
export function zielweg(id, { uebungen, termine = new Map(), erfahrung = null, zone, geht = (_u) => true, wartet = (_u) => false, zurueckgestellt = (_u) => false, leichter = leichtereStufen(uebungen) }) {
  const ziel = uebungen.find(u => u.id === id)
  if (!ziel?.coach || ziel.entfallen) return null
  const m = musterVon(ziel), hoch = ziel.level ?? 3, tiefe = schritteDavor(id, leichter)
  const brauchbar = (u) => u.waehlbar !== false && !!u.coach?.geprueft && !!u.coach.dosierung, frei = (u) => brauchbar(u) && geht(u)
  // Je Niveau der beste Schritt: schon Geübtes, dann der nächste Lernschritt, dieselbe Grundübung, dasselbe Gerät.
  const guete = (u) => [termine.has(u.id) ? 0 : 1, tiefe.get(u.id) ?? 99, u.grund_id === ziel.grund_id ? 0 : 1, (u.coach.geraet ?? null) === (ziel.coach.geraet ?? null) ? 0 : 1, u.animation ? 0 : 1]
  // Ein Lernschritt auf dem Niveau der Zielübung (oder darüber) steht direkt vor ihr.
  const stufe = (u) => (u.id === id ? hoch : Math.min(u.level ?? hoch - 1, hoch - .5))
  const besser = (a, b) => { const x = guete(a), y = guete(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i]; return a.id < b.id }
  const je = new Map(), bewegung = [], zurueck = []
  for (const u of uebungen) {
    if (u.id === id || !u.coach) continue
    const n = musterVon(u), gleich = n.muster === m.muster && n.linie === m.linie
    if (n.muster === m.muster && termine.has(u.id)) bewegung.push(u)
    if (!tiefe.has(u.id) && !(gleich && (u.level ?? hoch) < hoch)) continue
    if (zurueckgestellt(u)) zurueck.push(u)
    if (frei(u) && (!je.has(stufe(u)) || besser(u, je.get(stufe(u))))) je.set(stufe(u), u)
  }
  const offen = brauchbar(ziel) && !geht(ziel) && wartet(ziel), moeglich = offen || frei(ziel), weg = [...je].sort((a, b) => a[0] - b[0]).map(([, u]) => u)
  if (moeglich) { weg.push(ziel); if (termine.has(id)) bewegung.push(ziel) }

  const T = (u) => termine.get(u.id) || []
  /** Tage, an denen eine Übung in der normalen Stufe bestätigt ist, nach einem Zeitpunkt. */
  const tageVon = (u, ab = -Infinity) => [...new Set(T(u).filter(t => BESTAETIGT.includes(t.antwort) && regulaer(t) && ms(t.start) > ab).map(t => lokal(t.start, zone).datum))]
  const tage = (u, ab) => tageVon(u, ab).length
  const zuletztSchwer = (u) => { const l = T(u).filter(t => t.antwort).at(-1); return l?.antwort === 'zu_schwer' ? l : null }
  /** Auch in der leichten Stufe zu schwer: Hier geht es erst nach dem Schritt davor weiter. */
  const wand = (u) => { const l = zuletztSchwer(u); return !!l && !regulaer(l) }
  // Hürden: Schritte, die zuletzt auch leicht zu schwer waren oder zurückgestellt sind. Fehlt unter der leichtesten ein Schritt oder neben
  // einer zurückgestellten ein gleich schwerer, kommt dieselbe Bewegung in einer anderen Richtung dazu, möglichst nah darunter.
  const huerden = [...zurueck, ...weg.filter(wand)].sort((a, b) => stufe(a) - stufe(b)), gescheitert = bewegung.filter(u => wand(u) || zurueckgestellt(u))
  const ersatz = (passt) => {
    const x = uebungen.filter(u => u.coach && (u.level ?? hoch) < hoch && passt(stufe(u)) && musterVon(u).muster === m.muster && frei(u) && !gescheitert.includes(u))
      .reduce((a, u) => (!a || stufe(u) > stufe(a) || (stufe(u) === stufe(a) && besser(u, a)) ? u : a), null)
    if (x) { weg.push(x); weg.sort((a, b) => stufe(a) - stufe(b)) }
    return x
  }
  const tief = huerden.length ? stufe(huerden[0]) : -Infinity, unter = Math.min(tief, ...gescheitert.map(stufe))
  if (huerden.length && !weg.some(u => stufe(u) < tief) && !ersatz(s => s < unter)) ersatz(s => s < tief)
  for (const h of zurueck) if (!weg.some(u => stufe(u) === stufe(h))) ersatz(s => s === stufe(h))
  if (!weg.length) return { ziel, moeglich, bereit: false, geschafft: false, schritte: [], jetzt: -1 }
  const geschafft = weg.map(u => !zuletztSchwer(u) && tage(u) >= W.bestaetigte_tage_bis_zum_naechsten_schritt
    && (tage(u) >= W.bestaetigte_tage_ohne_zu_einfach || T(u).some(t => t.antwort === 'zu_einfach' && regulaer(t))))
  const niveau = zielniveau(bewegung.flatMap(u => T(u).map(t => ({ level: u.level, stufe: t.soll?.stufe ?? 'regulaer', antwort: t.antwort, start: t.start }))).sort((a, b) => ms(a.start) - ms(b.start)), erfahrung)
  const letzter = weg.length - 1, oben = geschafft.lastIndexOf(true)
  const begonnen = weg.map((u, i) => [i, T(u).at(-1)?.start]).filter(x => x[1]).sort((a, b) => ms(b[1]) - ms(a[1]))[0]?.[0] ?? -1
  const einstieg = begonnen >= 0 ? begonnen : Math.max(0, weg.map(u => (u.level ?? 1) <= niveau).lastIndexOf(true))
  let jetzt = Math.min(letzter, Math.max(oben + 1, geschafft[einstieg] ? 0 : einstieg))
  const schwer = weg.findIndex(wand)
  for (const h of huerden) {
    if (jetzt < 0 || stufe(weg[jetzt]) < stufe(h)) break
    // Es zählt, was seit dem letzten „Zu schwer“ auf diesem Niveau bestätigt ist. Mindestens gleich Schweres nimmt die Hürde.
    const seit = Math.max(-Infinity, ...[h, ...gescheitert.filter(u => stufe(u) === stufe(h))].flatMap(T).filter(t => t.antwort === 'zu_schwer').map(t => ms(t.start)))
    if (new Set(bewegung.filter(u => stufe(u) >= stufe(h)).flatMap(u => tageVon(u, seit))).size >= W.bestaetigte_tage_nach_zu_schwer) continue
    const davor = weg.map(u => stufe(u) < stufe(h)).lastIndexOf(true)
    // Ist neben einer zurückgestellten Übung nichts gleich Schweres da, wäre der nächste Schritt noch schwerer: Dann mehr Tage davor.
    const noetig = weg.some(u => stufe(u) === stufe(h)) ? W.bestaetigte_tage_nach_zu_schwer : W.bestaetigte_tage_ohne_zu_einfach
    if (davor >= 0 && tage(weg[davor], seit) < noetig) jetzt = davor
    // Gibt es gar nichts Leichteres, bleibt nur ein neuer Versuch; nach dem Zurückstellen, oder wenn auch Leichteres zu schwer war, keiner.
    else if (davor < 0 && (!weg.includes(h) || gescheitert.some(u => stufe(u) < stufe(h)))) jetzt = -1
    else if (weg.includes(h)) jetzt = weg.indexOf(h)
  }
  const bereit = offen && jetzt === letzter
  if (bereit) jetzt--
  // Übersprungene leichtere Schritte gehören nicht zum Weg dieser Person.
  const ab = Math.max(0, Math.min(jetzt, ...weg.map((u, i) => (T(u).length ? i : Infinity))))
  return { ziel, moeglich, bereit, geschafft: moeglich && geschafft[letzter], jetzt: jetzt - ab, schritte: weg.map((u, i) => ({ u, tage: tage(u), stand: i === jetzt ? 'jetzt' : i === schwer ? 'schwer' : i < jetzt || geschafft[i] ? 'geschafft' : 'offen' })).slice(ab) }
}
