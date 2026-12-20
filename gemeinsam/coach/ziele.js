// Ziele (Fachkonzept 02_Ziele): ein Hauptziel und nach Wichtigkeit geordnete Nebenziele. Die Reihenfolge drückt
// Wichtigkeit aus, keine feste Aufteilung der Minuten. Der Zielbezug einer Ausführung kommt aus Art, Bereichen und
// Muskeln (persönlicher Fokus bei „Schwäche ausgleichen“, „Kraft aufbauen“ oder einem eigenen Ziel).

export const ZIELARTEN = ['kraft', 'gewicht', 'schwaeche', 'ausdauer', 'beweglichkeit', 'gleichgewicht', 'bouldern', 'eigenes']

/** Zusatztests je Ziel (03_Testkarten, 03_Zusatztests): Ziele und Geräte fließen erst hier ein. */
export const ZUSATZTESTS = {
  kraft: ['A2', 'A3', 'A4', 'A5'], gewicht: ['A1'], schwaeche: ['A5', 'A6', 'A7'], ausdauer: ['A1'], beweglichkeit: ['A7'],
  gleichgewicht: ['A6'], bouldern: ['A2', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7'], eigenes: []
}

/**
 * Nutzen einer Ausführung für ein Ziel: 2 = passt direkt, 1 = trägt bei, 0 = kein Bezug.
 * u = Zeile der Übersicht mit coach-Merkmalen, ziel = {art, fokus?: [Muskelschlüssel]}
 */
export function zielnutzen(u, ziel) {
  const c = u.coach
  if (!c) return 0
  const fokus = ziel.fokus || []
  if (fokus.length) {
    if (u.muskeln_primaer?.some(m => fokus.includes(m))) return 2
    if (u.muskeln_sekundaer?.some(m => fokus.includes(m))) return 1
    if (ziel.art === 'schwaeche' || ziel.art === 'eigenes') return 0
  }
  switch (ziel.art) {
    case 'kraft': return c.art === 'kraft' || c.art === 'halten' ? 2 : c.art === 'kraftausdauer' ? 1 : 0
    case 'gewicht': return c.art === 'ausdauer' || c.art === 'kraftausdauer' ? 2 : c.bereiche.includes('beine') && c.art === 'kraft' ? 1 : c.art === 'kraft' ? 1 : 0
    case 'ausdauer': return c.art === 'ausdauer' ? 2 : c.art === 'kraftausdauer' ? 1 : 0
    case 'beweglichkeit': return c.art === 'beweglichkeit' ? 2 : 0
    case 'gleichgewicht': return c.art === 'balance' ? 2 : 0
    // Zug, griffintensive Arbeit (Hängen, Fingerbeuger) und Rumpf; das bloße Halten einer Hantel zählt nicht als Griffziel.
    case 'bouldern': return (c.bereiche.includes('zug') || c.griff_haupt || c.bereiche.includes('rumpf')) && c.art !== 'beweglichkeit' ? 2 : c.bouldern ? 1 : 0
    default: return 0
  }
}

/** Aktive Ziele nach Rang (Rang 1 = Hauptziel). */
export const zieleNachRang = (ziele) => ziele.filter(z => z.aktiv !== false && !z.abschluss).sort((a, b) => a.rang - b.rang || (a.id < b.id ? -1 : 1))
