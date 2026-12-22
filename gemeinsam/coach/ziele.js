// Ziele (Fachkonzept 02_Ziele): ein Hauptziel und nach Wichtigkeit geordnete Nebenziele. Die Reihenfolge drückt
// Wichtigkeit aus, keine feste Aufteilung der Minuten. Der Zielbezug einer Ausführung kommt aus Art, Bereichen und
// Muskeln (persönlicher Fokus bei „Schwäche ausgleichen“, „Kraft aufbauen“ oder einem eigenen Ziel).

export const ZIELARTEN = ['kraft', 'gewicht', 'schwaeche', 'ausdauer', 'beweglichkeit', 'gleichgewicht', 'bouldern', 'eigenes']

/** Zusatztests je Ziel (03_Testkarten, 03_Zusatztests): Ziele und Geräte fließen erst hier ein. */
export const ZUSATZTESTS = {
  kraft: ['A2', 'A3', 'A4', 'A5'], gewicht: ['A1'], schwaeche: ['A5', 'A6', 'A7'], ausdauer: ['A1'], beweglichkeit: ['A7'],
  gleichgewicht: ['A6'], bouldern: ['A2', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7'], eigenes: []
}

/** Gegenseite beim Ziel „Bouldern“: drückende Muskeln und das Schulterblatt, die beim Klettern wenig arbeiten (06 §1, Tabelle). */
const GEGENSEITE = ['brust', 'trizeps', 'rotatoren', 'saegemuskel', 'schulter_vorn', 'schulter_mitte']
export const istGegenseite = (u) => !!u.muskeln_primaer?.some(m => GEGENSEITE.includes(m)) && u.coach?.art !== 'beweglichkeit'

/**
 * Art, nach der geplant wird: „Schwäche ausgleichen“ und eigene Ziele richten sich nach ihrem Fokus. Ohne Körperbereich plant der Coach
 * wie bei „Kraft aufbauen“ den ganzen Körper (mit Hinweis), statt nie etwas vorzuschlagen.
 */
export const wirkendeArt = (ziel) => (['schwaeche', 'eigenes'].includes(ziel?.art) && !ziel.fokus?.length ? 'kraft' : ziel?.art)

/** Nutzen aus der Art der Arbeit, ohne persönlichen Fokus. */
function grundnutzen(u, art) {
  const c = u.coach
  const haupt = c.haupt?.length ? c.haupt : c.bereiche || []
  const ausdauernd = c.art === 'ausdauer' || (c.art === 'kraftausdauer' && haupt.some(b => b !== 'finger_griff'))
  switch (art) {
    // Sprünge und Schwünge tragen zur Kraft bei; Bewegungskontrolle ist am Rumpf die übliche Kraftarbeit.
    case 'kraft': return c.arbeit === 'schnellkraft' ? 1 : c.art === 'kraft' || c.art === 'halten' ? 2 : c.art === 'kontrolle' ? (haupt.includes('rumpf') ? 2 : 1) : c.art === 'kraftausdauer' ? 1 : 0
    case 'gewicht': return ausdauernd ? 2 : c.art === 'kraft' ? 1 : 0
    // Kraft füllt die Zeit neben der Ausdauer; reine Griffkraft-Ausdauer bringt den Kreislauf nicht in Gang.
    case 'ausdauer': return ausdauernd ? 2 : ['kraft', 'halten', 'kontrolle'].includes(c.art) ? 1 : 0
    case 'beweglichkeit': return c.art === 'beweglichkeit' ? 2 : 0
    case 'gleichgewicht': return c.art === 'balance' ? 2 : c.art === 'kontrolle' ? 1 : 0
    // Zug, griffintensive Arbeit (Hängen, Fingerbeuger), Rumpf und die Gegenseite; das bloße Halten einer Hantel zählt nicht als Griffziel.
    case 'bouldern':
      if (c.art === 'beweglichkeit') return c.bouldern ? 1 : 0
      return haupt.includes('zug') || c.griff_haupt || haupt.includes('rumpf') || istGegenseite(u) ? 2 : c.bouldern ? 1 : 0
    default: return 0
  }
}

/** Zielarten mit persönlichem Muskelfokus (Formular). Ein übrig gebliebener Fokus an einem anderen Ziel zählt nicht. */
export const MIT_FOKUS = ['kraft', 'schwaeche', 'eigenes']

/**
 * Nutzen einer Ausführung für ein Ziel: 3 = passt direkt und trifft den persönlichen Fokus, 2 = passt direkt, 1 = trägt bei,
 * 0 = kein Bezug. „Schwäche ausgleichen“ und eigene Ziele richten sich nur nach dem Fokus. Bei „Kraft aufbauen“ hebt er passende
 * Übungen um eine Stufe an, ohne andere abzuwerten: Mit Schwerpunkt Beine trainiert der Coach weiter den ganzen Körper.
 * u = Zeile der Übersicht mit coach-Merkmalen, ziel = {art, fokus?: [Muskelschlüssel]}
 */
export function zielnutzen(u, ziel) {
  if (!u.coach) return 0
  const fokus = MIT_FOKUS.includes(ziel.art) ? ziel.fokus || [] : []
  const direkt = fokus.length > 0 && !!u.muskeln_primaer?.some(m => fokus.includes(m))
  const art = wirkendeArt(ziel)
  if (art === 'schwaeche' || art === 'eigenes') return direkt ? 2 : u.muskeln_sekundaer?.some(m => fokus.includes(m)) ? 1 : 0
  const n = grundnutzen(u, art)
  return n > 0 && direkt ? n + 1 : n
}

/** Aktive Ziele nach Rang (Rang 1 = Hauptziel). */
export const zieleNachRang = (ziele) => ziele.filter(z => z.aktiv !== false && !z.abschluss).sort((a, b) => a.rang - b.rang || (a.id < b.id ? -1 : 1))
