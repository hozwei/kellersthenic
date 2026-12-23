// Der Weg in Einheiten: runde Zahlen als nächste Marke. Er zählt nur, was trainiert wurde; Pausen nehmen nichts weg.
const MARKEN = [1, 5, 10, 25, 50, 75, 100]
/** Die n-te Marke; nach der letzten festen alle 50. */
const marke = (i) => (i < MARKEN.length ? MARKEN[i] : 100 + (i - MARKEN.length + 1) * 50)
/**
 * Vier Marken um die nächste herum: {marken, naechste, fehlen, anteil}; anteil (0 bis 1) ist die Strecke von der ersten bis zur letzten der vier.
 * @param {number} n Zahl der Einheiten
 */
export function wegStand(n) {
  let i = 0
  while (marke(i) <= n) i++
  const ab = Math.max(0, i - 2), marken = [0, 1, 2, 3].map(k => marke(ab + k)), naechste = marke(i), davor = i > ab ? marke(i - 1) : naechste
  const anteil = n < marken[0] ? 0 : (i - 1 - ab + (n - davor) / (naechste - davor)) / 3
  return { marken, naechste, fehlen: naechste - n, anteil: Math.min(1, Math.max(0, anteil)) }
}
