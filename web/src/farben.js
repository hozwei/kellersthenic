// Hell oder dunkel: wie das Gerät oder fest gewählt, auf diesem Gerät gemerkt. Die dunklen Farben stehen nur einmal im Stylesheet, unter
// „prefers-color-scheme: dark“. Wer fest wählt, für den tauscht die App genau diese Bedingung im geladenen Stylesheet gegen eine, die immer
// oder nie zutrifft; eine zweite Fassung der Farben gibt es nicht. Ebenso in der 3D-Ansicht im Rahmen (gleicher Ursprung, eigenes Stylesheet).
export const FARBEN = 'ks.farben', FARBWAHL = ['geraet', 'hell', 'dunkel']
const GERAET = '(prefers-color-scheme: dark)', IMMER = '(min-width: 0.01px)', NIE = '(min-width: 99999px)'
const BEDINGUNG = /\(\s*prefers-color-scheme\s*:\s*dark\s*\)|\(\s*min-width\s*:\s*(?:0\.01|99999)px\s*\)/g

export const farbwahl = () => { try { const w = localStorage.getItem(FARBEN); return FARBWAHL.includes(w) ? w : 'geraet' } catch { return 'geraet' } }
export const farbwahlSetzen = (w) => { try { if (w === 'geraet') localStorage.removeItem(FARBEN); else localStorage.setItem(FARBEN, w) } catch {} }

/** Stellt ein Dokument (die App oder die 3D-Ansicht im Rahmen) auf die Wahl ein. Ergebnis: true, wenn sich dabei eine Regel geändert hat. */
export function farbenAnwenden(dokument = document) {
  const wahl = farbwahl(), soll = { hell: NIE, dunkel: IMMER }[wahl] || GERAET
  let neu = false
  const stellen = (regeln) => {
    for (const r of regeln) {
      const alt = r.media?.mediaText, text = alt?.replace(BEDINGUNG, soll)
      if (text !== alt) { r.media.mediaText = text; neu = true }
      if (r.cssRules) stellen(r.cssRules)
    }
  }
  for (const blatt of dokument.styleSheets) try { stellen(blatt.cssRules) } catch { /* fremdes Stylesheet, etwa von einer Erweiterung */ }
  // Auch Rollbalken, Datumsfelder und andere Teile des Browsers
  dokument.documentElement.style.colorScheme = { hell: 'light', dunkel: 'dark' }[wahl] || ''
  return neu
}
