// Was auf dem Gerät liegt, für die Anzeige: Werte aus dem Offline-Bestand, eigene Übungen, Katalogzeilen und der Verlauf wie im Coach.
// Katalog und Verlauf werden je Stand nur einmal gerechnet: Mehrere Teile einer Seite brauchen sie, und jede kleine Eingabe zeichnet neu.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { indexLesen, offlineEreignisse, uebersichtLesen } from './offline.js'
import { useZeilen } from './tabellen.js'
import { eigeneUebersicht } from '../../gemeinsam/coach/eigene.js'
import { verlaufAusZeilen } from '../../gemeinsam/coach/planung.js'

export { useZeilen }

/** Wert aus dem Offline-Bestand (Index, Übersicht, Begriffe), neu gelesen, sobald ein frischer Stand abgelegt ist; was schon im Speicher liegt, gilt sofort. */
export function useWert(lesen) {
  const [w, setW] = useState(() => lesen.sofort?.() ?? null)
  useEffect(() => {
    const laden = () => lesen().then(setW).catch(() => {})
    laden()
    offlineEreignisse.addEventListener('neu', laden)
    return () => offlineEreignisse.removeEventListener('neu', laden)
  }, [])
  return w
}

/** Eigene und für alle freigegebene Übungen mit der Bewertung des Servers (verfügbar, nicht gewählt); null, solange geladen wird. */
export function useEigene() {
  const meine = useZeilen('eigene_uebung')
  const ix = useWert(indexLesen)
  return useMemo(() => {
    if (!meine) return null
    const ids = new Set(meine.map(z => z.id))
    const liste = [
      ...meine.map(z => ({ id: z.id, mein: true, version: z.version, abgelehnt_abgleich: z.abgelehnt || null, ...z.daten })),
      ...(ix?.eigene?.uebungen || []).filter(x => !ids.has(x.id) && x.status === 'freigegeben').map(x => ({ ...x, mein: false }))
    ]
    return { liste, verfuegbar: new Set(ix?.eigene?.verfuegbar || []), nichtGewaehlt: new Set(ix?.eigene?.nicht_gewaehlt || []), bekannt: new Set((ix?.eigene?.uebungen || []).map(x => x.id)) }
  }, [meine, ix])
}
/** Für Coach, Vorlagenprüfung und Auswahl: Übersichtszeilen der eigenen Übungen (nie vom Coach wählbar). */
export const eigeneZeilen = (e) => (e?.liste || []).map(x => ({ ...eigeneUebersicht(x), waehlbar: false }))

const katalogJe = new WeakMap()
/** Übersicht des Katalogs als Map id → Zeile mit Merkmalen, auch nicht mehr mitgelieferte (Namen und Bereiche im Verlauf). */
export function useKatalog() {
  const u = useWert(uebersichtLesen)
  if (!u) return null
  if (katalogJe.has(u)) return katalogJe.get(u)
  const m = new Map()
  for (const x of u.uebungen) m.set(x.id, { ...x, coach: x.merkmale })
  for (const x of u.weitere || []) if (!m.has(x.id)) m.set(x.id, { ...x, coach: x.merkmale })
  katalogJe.set(u, m)
  return m
}
/**
 * Zeigt die App diese Übung? Ausgeblendete und nicht mehr mitgelieferte stehen in useKatalog nur ohne Namen, für die Rechnung mit dem Verlauf:
 * Angeboten, verlinkt oder aufgelistet werden sie nie. Eigene Übungen und ein noch nicht geladener Katalog schließen nichts aus.
 */
export const gibtEs = (katalog, id) => !katalog || !/^UEB-/.test(id || '') || !!katalog.get(id)?.name
/** Katalogzeilen und eigene Übungen für Vorschau, Prüfung und Tausch: id → Zeile (merkmale bzw. coach). */
export function useZeilenMap() {
  const u = useWert(uebersichtLesen)
  const eigene = useEigene()
  return useMemo(() => (u ? new Map([...u.uebungen, ...eigeneZeilen(eigene)].map(x => [x.id, x])) : null), [u, eigene])
}
export const merkmaleVon = (zeile) => zeile?.merkmale || zeile?.coach || null

const VERLAUF = ['einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'entscheidung']
const verlaufJe = new WeakMap()
/** Verlauf wie im Coach aus den Zeilen der App (gemeinsames Ergebnis: nur lesen, nie sortieren oder ändern). */
export function useVerlauf() {
  const tabs = VERLAUF.map(tab => useZeilen(tab))
  return useMemo(() => {
    if (tabs.some(x => !x)) return null
    const alt = verlaufJe.get(tabs[0])
    if (alt && tabs.every((x, i) => x === alt.tabs[i])) return alt.verlauf
    const verlauf = verlaufAusZeilen(Object.fromEntries(tabs.map((v, i) => [VERLAUF[i], v.map(r => ({ id: r.id, geaendert_geraet: r.geaendert_geraet ?? null, daten: r.daten }))])))
    verlaufJe.set(tabs[0], { tabs, verlauf })
    return verlauf
  }, tabs)
}
