// Aufbau vor dem ersten Satz aus den Angaben des Katalogs (umgebung): Bankstufe, Station, Griff, Bandfarbe, Höhe, Abstand.
// Der Server legt ihn den Übungsdaten der App bei (offline.js), die Oberfläche zeigt daraus eine kurze Zeile oder die ganze Karte.

/** Angaben je Gerät in der Reihenfolge der Anzeige: [Kennung, Feld]. Texte dazu: aufbau.<Kennung>. */
const FELDER = {
  kraftstation: [['station', 'station'], ['griff', 'griff']],
  langhantel: [['griff', 'griff']],
  kurzhantel: [['anzahl', 'anzahl'], ['griff', 'griff']],
  kettlebell: [['griff', 'griff']],
  band: [['farbe', 'farbe'], ['anker', 'anker'], ['hoehe', 'hoehe']],
  ringe: [['griff', 'griff'], ['hoehe', 'ringhoehe']],
  drehboard: [['element', 'griffelement'], ['griff', 'griff'], ['hoehe', 'hoehe']],
  sprossenwand: [['griff', 'griff'], ['hoehe', 'hoehe']],
  dipbarren: [['griff', 'griff'], ['hoehe', 'hoehe'], ['abstand', 'holmabstand']],
  parallettes: [['griff', 'griff'], ['hoehe', 'hoehe'], ['abstand', 'abstand']]
}
/** Kurz genug für eine Zeile in der laufenden Einheit. */
export const AUFBAU_KURZ = ['station', 'element', 'farbe', 'griff']
const text = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null)
const zahl = (v) => (Number.isFinite(v) ? v : null)

/**
 * Ergebnis {bank?: {stufe, lehne, sitz, curlpult}, angaben: [[kennung, wert]], text?}, null ohne Angaben.
 * @param {any} u umgebung einer Ausführung
 */
export function aufbauAus(u) {
  if (!u || typeof u !== 'object') return null
  /** @type {any} */
  const a = { angaben: [] }
  if (Number.isInteger(u.bank?.stufe)) a.bank = { stufe: u.bank.stufe, lehne: zahl(u.bank.neigung_grad), sitz: zahl(u.bank.sitz_grad), curlpult: u.bank.curlpult === true }
  let lang = null
  for (const [geraet, felder] of Object.entries(FELDER)) {
    const g = u[geraet]
    if (!g || typeof g !== 'object') continue
    for (const [kennung, feld] of felder) {
      const w = zahl(g[feld]) !== null ? String(g[feld]) : text(g[feld], 200)
      if (w && !a.angaben.some(([k]) => k === kennung)) a.angaben.push([kennung, w])
    }
    lang ??= text(g.aufbau, 600)
  }
  // Der Platzbedarf steht schon für sich auf der Seite
  if (lang && lang !== text(u.platz, 600)) a.text = lang
  return a.bank || a.angaben.length || a.text ? a : null
}
