// Abwechslung (Fachkonzept 10_Belastung_und_Abwechslung, Regeln „abwechslung“): Familie = Grundübung, innerhalb der
// Familie ein Durchgang durch die gleich geeigneten Varianten; nur der tatsächliche Beginn zählt.
import { REGELN } from './belastung.js'

const W = REGELN.abwechslung

const nachAufwand = (a, b) => (a.aufwand ?? 0) - (b.aufwand ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/**
 * Nächste Variante einer Familie.
 * varianten: heute gleich geeignete [{id, aufwand}]; starts: tatsächlich begonnene IDs dieser Familie im
 * Vergleichsabschnitt (chronologisch); bevorzugt: Map id → Rang der Fortsetzung (1 Erleichterung, 2 Schritt, 3 leichte
 * Bestätigung). Ergebnis {id, position (1-basiert), durchgang, fortsetzung} oder null.
 * Regeln: erster Durchgang ungenutzte zuerst, Gleichstand nach Aufwand und Kennung; jeder Durchgang nimmt jede heute
 * wählbare Variante einmal; im 2., 4., … Durchgang bei gerader Anzahl ab 4 die nach letztem Einsatz sortierte Reihenfolge
 * paarweise tauschen (A B C D → B A D C), sonst nach letztem Einsatz; keine direkte Wiederholung, wenn eine Alternative
 * passt; an jeder 5. Position darf eine Fortsetzung vorrücken (nicht die letzten zwei begonnenen).
 */
export function naechsteVariante(varianten, starts = [], bevorzugt = new Map()) {
  if (!varianten.length) return null
  const ids = new Set(varianten.map(v => v.id))
  const zuletzt = new Map()
  let durchgang = 1
  let benutzt = new Set()
  let stand = new Map()
  starts.forEach((s, i) => {
    zuletzt.set(s, i)
    if (!ids.has(s)) return // heute nicht wählbar: zählt im Durchgang nicht
    benutzt.add(s)
    if (varianten.every(v => benutzt.has(v.id))) { durchgang++; benutzt = new Set(); stand = new Map(zuletzt) }
  })
  const position = starts.length + 1
  // Fortsetzung an jeder fünften Gelegenheit, nicht für die letzten zwei begonnenen Ausführungen.
  if (position % W.fortsetzung_jede_nte_position === 0 && bevorzugt.size) {
    const aus = new Set(starts.slice(-W.vorherige_positionen_ohne_bevorzugung))
    const f = varianten.filter(v => bevorzugt.has(v.id) && !aus.has(v.id)).sort((a, b) => bevorzugt.get(a.id) - bevorzugt.get(b.id) || nachAufwand(a, b))
    if (f.length) return { id: f[0].id, position, durchgang, fortsetzung: true }
  }
  const nie = durchgang === 1 ? -1 : Infinity // neue Varianten: im ersten Durchgang vorn, später hinten
  let ordnung = [...varianten].sort((a, b) => (stand.get(a.id) ?? nie) - (stand.get(b.id) ?? nie) || nachAufwand(a, b))
  const n = ordnung.length
  if (durchgang % 2 === 0 && n >= W.nachbarn_tauschen_ab_gerader_anzahl && n % 2 === 0) {
    const t = []
    for (let i = 0; i < n; i += 2) t.push(ordnung[i + 1], ordnung[i])
    ordnung = t
  }
  let offen = ordnung.filter(v => !benutzt.has(v.id))
  if (!offen.length) offen = ordnung
  const letzte = starts.at(-1)
  if (offen.length > 1 && offen[0].id === letzte) offen = [...offen.slice(1), offen[0]]
  else if (offen.length === 1 && offen[0].id === letzte && ordnung.length > 1) offen = ordnung.filter(v => v.id !== letzte)
  return { id: offen[0].id, position, durchgang, fortsetzung: false }
}

/**
 * Reihenfolge gleich geeigneter Familien (V06, V24): Nutzen für Hauptziel, dann Nebenziele der Reihe nach, dann weniger
 * bestätigte Arbeitstage im Rückblick (7 Tage, kein Wochenplan), dann am längsten unberücksichtigt, dann Kennung.
 * familien: [{id, nutzen: [n0, n1, …], tage: Zahl, zuletzt: ms|null}]
 */
export function familienOrdnen(familien) {
  return [...familien].sort((a, b) => {
    for (let i = 0; i < Math.max(a.nutzen.length, b.nutzen.length); i++) {
      const d = (b.nutzen[i] || 0) - (a.nutzen[i] || 0)
      if (d) return d
    }
    return a.tage - b.tage || (a.zuletzt ?? -Infinity) - (b.zuletzt ?? -Infinity) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  })
}
