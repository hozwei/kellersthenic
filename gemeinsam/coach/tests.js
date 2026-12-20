// Grund- und Zusatztests (Fachkonzept 03_Grundtest, 03_Testkarten, 03_Zusatztests, 03_Testauswertung). Ausführung und
// Vergleichbarkeit sind getrennt: ein Ergebnis kann gültig sein, ohne mit dem letzten vergleichbar zu sein.

/** Der gemeinsame Grundtest: drei Aufgaben für alle, rund 14 Minuten; jede Aufgabe ist freiwillig. */
export const GRUNDTEST = [
  { test: 'knie_wand', einheit: 'cm', seiten: true, bedingungen: [], braucht: ['wand'] },
  { test: 'wandliegestuetz', einheit: 'wdh', max: 5, bedingungen: ['fussabstand_cm', 'anstrengung', 'gleich_wie_letztes'], braucht: ['wand'] },
  { test: 'aufstehen_30s', einheit: 'wdh', sekunden: 30, bedingungen: ['sitzhoehe_cm', 'zaehlweise', 'anstrengung'], braucht: ['wand', 'stuhl'] }
]
export const GRUNDTEST_MINUTEN = 14
export const STATUS = ['abgeschlossen', 'teilweise', 'unsicher', 'ausgelassen', 'abgebrochen']
/** Bedingungen, die zum Vergleich gehören (gleiche Werte = gleiche Reihe). Die Anstrengung bleibt eine Beobachtung. */
const VERGLEICH = { knie_wand: [], wandliegestuetz: ['fussabstand_cm'], aufstehen_30s: ['sitzhoehe_cm', 'zaehlweise'] }

/** Gültiger Messwert? Nur abgeschlossene Aufgaben; ein unterbrochener 30-s-Versuch hat keinen Wert (G08), keine Hochrechnung. */
export const gueltig = (t) => t.status === 'abgeschlossen' && t.wert !== null && t.wert !== undefined

/**
 * Vergleich eines neuen Ergebnisses mit der letzten passenden Messung desselben Profils (03_Grundtest, Regel 4).
 * Ergebnis {art: 'erster'|'vergleich'|'neue_reihe'|'ohne_wert', frueher?, differenz?}
 */
export function vergleich(neu, frueher) {
  if (!gueltig(neu)) return { art: 'ohne_wert' }
  if (neu.bedingungen?.gleich_wie_letztes && neu.bedingungen.gleich_wie_letztes !== 'ja' && neu.test === 'wandliegestuetz') return { art: 'neue_reihe' }
  const schluessel = VERGLEICH[neu.test] || []
  const passend = frueher.filter(t => t.id !== neu.id && t.test === neu.test && (t.seite ?? null) === (neu.seite ?? null) && gueltig(t) &&
    new Date(t.gemessen_am) < new Date(neu.gemessen_am) && schluessel.every(k => (t.bedingungen?.[k] ?? null) === (neu.bedingungen?.[k] ?? null)))
    .sort((a, b) => new Date(b.gemessen_am).getTime() - new Date(a.gemessen_am).getTime())
  const gleicheAufgabe = frueher.some(t => t.id !== neu.id && t.test === neu.test && (t.seite ?? null) === (neu.seite ?? null) && gueltig(t))
  if (!passend.length) return { art: gleicheAufgabe ? 'neue_reihe' : 'erster' }
  return { art: 'vergleich', frueher: { id: passend[0].id, wert: passend[0].wert, gemessen_am: passend[0].gemessen_am, anstrengung: passend[0].bedingungen?.anstrengung ?? null }, differenz: Number(neu.wert) - Number(passend[0].wert) }
}

/** Seitenunterschied bei Knie zur Wand: nur aus beiden Werten desselben Durchgangs (G03, G04). */
export function seitenunterschied(ergebnisse, durchgangId) {
  const l = ergebnisse.find(t => t.durchgang_id === durchgangId && t.test === 'knie_wand' && t.seite === 'links' && gueltig(t))
  const r = ergebnisse.find(t => t.durchgang_id === durchgangId && t.test === 'knie_wand' && t.seite === 'rechts' && gueltig(t))
  return l && r ? Math.abs(Number(l.wert) - Number(r.wert)) : null
}

/** A2 (Zugkraft): ohne bestätigtes kontrolliertes Absetzen bei gehaltenem Griff keine Freigabe und kein Loslassversuch (V15). */
export const a2Freigabe = ({ absetzen_kontrolliert }) => absetzen_kontrolliert === true

/**
 * Testhinweis: einmal dezent nach einer bestätigten Pause oder Veränderung (neuer Vergleichsabschnitt), nicht aus einem
 * einzelnen Messwert wie einem höheren Gewicht (V13).
 */
export function testHinweis({ abschnitt_ab, hinweis_gezeigt, tests = [] }) {
  if (!abschnitt_ab || (hinweis_gezeigt && new Date(hinweis_gezeigt) >= new Date(abschnitt_ab))) return false
  return !tests.some(t => new Date(t.gemessen_am) >= new Date(abschnitt_ab))
}
