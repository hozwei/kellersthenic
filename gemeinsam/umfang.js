// Geleisteter Umfang einer Übung (06_Einheit Abschnitt 5, 07_Entwicklung Abschnitt 1): eine Regel für Verlauf, Kurven, Rückblick,
// Zusammenfassung und Export, damit überall dieselbe Zahl steht. Ohne Abhängigkeit, gemeinsam für Server und App.

const BESTAETIGT = ['erledigt', 'zu_einfach']
const zahl = (x) => (x === null || x === undefined || x === '' ? null : Number(x))
const kleinste = (l) => { const w = l.filter(x => x !== null); return w.length ? Math.min(...w) : null }

/**
 * Eingetragene Sätze gehen vor; ohne sie gilt bei „Erledigt“ und „Zu einfach“ der angezeigte Umfang. „Zu schwer“ und Unbeantwortetes
 * belegen ohne eingetragene Sätze keine Zahl (null). Links und rechts sind ein Satz, es zählt die schwächere Seite.
 * @param {Record<string, any> | null | undefined} soll
 * @param {{nr?: number, wiederholungen?: any, dauer_s?: any, last_kg?: any}[] | null | undefined} saetze
 * @param {string | null | undefined} antwort
 * @returns {{quelle: 'erfasst' | 'bestaetigt', werte: {wdh: number | null, dauer_s: number | null, last: number | null}[], saetze: number, wdh: number | null, dauer_s: number | null, last: number | null} | null}
 */
export function umfang(soll, saetze, antwort) {
  const x = soll || {}
  /** @type {{wdh: number | null, dauer_s: number | null, last: number | null}[]} */
  let werte
  if (saetze?.length) {
    const je = new Map()
    saetze.forEach((s, i) => { const k = s.nr ?? i + 1; if (!je.has(k)) je.set(k, []); je.get(k).push(s) })
    werte = [...je].sort((a, b) => a[0] - b[0]).map(([, l]) => ({
      wdh: kleinste(l.map(s => zahl(s.wiederholungen))), dauer_s: kleinste(l.map(s => zahl(s.dauer_s))), last: kleinste(l.map(s => zahl(s.last_kg)))
    }))
  } else if (BESTAETIGT.includes(antwort || '')) {
    const n = Math.max(1, Math.min(20, x.wdh_saetze?.length || x.saetze || 1))
    werte = Array.from({ length: n }, (_, i) => ({ wdh: zahl(x.wdh_saetze?.[i] ?? x.wiederholungen), dauer_s: zahl(x.dauer_s), last: zahl(x.last_kg) }))
  } else return null
  const summe = (/** @type {'wdh' | 'dauer_s'} */ k) => werte.reduce((a, w) => (w[k] === null ? a : (a ?? 0) + w[k]), /** @type {number | null} */ (null))
  const lasten = werte.map(w => w.last).filter(l => l !== null)
  return { quelle: saetze?.length ? 'erfasst' : 'bestaetigt', werte, saetze: werte.length, wdh: summe('wdh'), dauer_s: summe('dauer_s'), last: lasten.length ? Math.max(...lasten) : null }
}
