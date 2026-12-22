// Eigene Geräteauswahl auf dem Weg zum Server. Sie gehört nicht der Seite „Meine Geräte“: Wer gleich „Fertig“ tippt, verlöre sie sonst, wenn das Netz
// gerade fehlt. Was der Server noch nicht hat, liegt gemerkt auf dem Gerät und geht spätestens nach dem nächsten geglückten Abgleich hinaus.
import { api, ohneServer } from './api.js'
import { status, zustand } from './abgleich.js'
import { vorbereiten } from './offline.js'
import { metaSchreiben } from './speicher.js'
import { jetztIso } from './worte.js'

const MERKER = 'ks.geraetewahl'
/** 'neu', sobald sich etwas ändert; detail: {d} Antwort des Servers wie GET /geraete, {fehler} nicht angekommen oder abgelehnt, leer: eben gewählt. */
export const wahlEreignisse = new EventTarget()
const rufen = (detail = {}) => wahlEreignisse.dispatchEvent(new CustomEvent('neu', { detail }))

/** Was der Server noch nicht hat: Map Funktion → [gewählt, Gerätezeit]. */
export function offeneWahl() { try { return new Map(JSON.parse(localStorage.getItem(MERKER))) } catch { return new Map() } }
const merken = (m) => { try { if (m.size) localStorage.setItem(MERKER, JSON.stringify([...m])); else localStorage.removeItem(MERKER) } catch {} }
/** Bestand (wie GET /geraete) mit der offenen Auswahl. */
export function mitOffenerWahl(d) {
  const m = offeneWahl()
  if (!d || !m.size) return d
  return { ...d, orte: d.orte.map(o => ({ ...o, geraete: o.geraete.map(g => ({ ...g, funktionen: g.funktionen.map(f => (m.has(f.id) ? { ...f, gewaehlt: m.get(f.id)[0] } : f)) })) })) }
}

let uhr = 0, laeuft = false
/** Jeder Tipp gilt sofort in der Anzeige und geht kurz darauf gebündelt an den Server. */
export function waehlen(ids, wert) {
  const m = offeneWahl(), am = jetztIso()
  for (const id of ids) m.set(id, [wert, am])
  merken(m); rufen()
  clearTimeout(uhr); uhr = setTimeout(wahlSenden, 500)
}
/** Offene Auswahl senden. leise: neuer Versuch im Hintergrund, über den bei fehlender Verbindung niemand etwas erfahren muss. */
export async function wahlSenden({ leise = false } = {}) {
  clearTimeout(uhr)
  const teil = [...offeneWahl()]
  if (laeuft || !teil.length) return
  laeuft = true
  // Erledigt ist nur, was seither nicht noch einmal geändert wurde.
  const erledigt = () => { const m = offeneWahl(); for (const [id, w] of teil) if (String(m.get(id)) === String(w)) m.delete(id); merken(m) }
  try {
    const d = await api('/ich/geraeteauswahl', { methode: 'PUT', daten: { auswahl: teil.map(([id, [gewaehlt, am]]) => ({ ausfuehrung_id: id, gewaehlt, geaendert_geraet: am })) } })
    laeuft = false; erledigt()
    metaSchreiben('geraete', d).catch(() => {}); rufen({ d })
    vorbereiten().catch(() => {}) // Übungsliste und Coach auf dem Gerät auffrischen
    await wahlSenden()
  } catch (fehler) {
    laeuft = false
    if (fehler.schluessel === 'abgleich.anderes_konto') return
    if (!ohneServer(fehler)) erledigt()
    else if (leise) return
    rufen({ fehler })
  }
}
// Ein geglückter Abgleich zeigt, dass der Server wieder da ist.
status.addEventListener('status', () => { if (zustand.zuletzt && !zustand.laeuft && !zustand.fehler) wahlSenden({ leise: true }) })
