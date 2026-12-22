// Tabellen im Arbeitsspeicher (je Fenster): Jede Tabelle wird einmal aus IndexedDB gelesen und danach mit den Zeilen aus dem
// Ereignis 'geaendert' nachgeführt. Vorher las jede Stelle der Seite bei jeder Änderung ihre ganze Tabelle neu (nach drei Jahren
// Training 13.000 Zeilen je bestätigtem Satz).
// Die Listen sind geteilt: Niemand ändert sie oder ihre Zeilen (sortieren nur auf einer Kopie). Schreibt ein anderes Fenster
// desselben Kontos, meldet es die Tabellen über den Kanal; sie werden dann neu gelesen, in einem verdeckten Fenster erst beim
// Zurückkommen.
import { useEffect, useState } from 'preact/hooks'
import { alle, ereignisse, offenFuer, verbindung } from './speicher.js'

/** tabelle → {v: Verbindung, zeilen: Liste oder null, lauf: laufendes Lesen, nachtrag: Änderungen währenddessen, alt: neu lesen, hoerer} */
const stand = new Map()

function eintrag(tabelle) {
  let s = stand.get(tabelle)
  if (!s) stand.set(tabelle, s = { v: verbindung(), zeilen: null, lauf: null, nachtrag: [], alt: false, hoerer: new Set() })
  // Anderes Konto, abgemeldet oder geleert: Der alte Inhalt gehört nicht mehr hierher.
  if (s.v !== verbindung()) Object.assign(s, { v: verbindung(), zeilen: null, lauf: null, alt: false })
  return s
}

/** Änderungen {id, geloescht, …} in eine nach id sortierte Liste übernehmen (die letzte Fassung je id gilt); Ergebnis ist eine neue Liste. */
export function nachfuehren(liste, aenderungen) {
  if (!aenderungen.length) return liste
  const je = new Map(aenderungen.map(z => [z.id, z]))
  const neu = [...je.values()].filter(z => !z.geloescht).sort((a, b) => (a.id < b.id ? -1 : 1))
  const aus = []
  let i = 0
  for (const z of liste) {
    while (i < neu.length && neu[i].id < z.id) aus.push(neu[i++])
    if (!je.has(z.id)) aus.push(z)
  }
  while (i < neu.length) aus.push(neu[i++])
  return aus
}

/** Derselbe Inhalt: gleiche Zeilen in gleicher Fassung (rev zählt eigene Änderungen, version und fremd die des Servers). */
const gleich = (a, b) => a.length === b.length && a.every((x, i) => { const y = b[i]; return x.id === y.id && x.rev === y.rev && x.version === y.version && x.fremd === y.fremd && x.abgelehnt === y.abgelehnt && x.geaendert_geraet === y.geaendert_geraet })

function setzen(s, zeilen) {
  if (!s.zeilen || !gleich(s.zeilen, zeilen)) s.zeilen = zeilen
  for (const h of [...s.hoerer]) h(s.zeilen)
}

/** War eine Tabelle nicht lesbar (der Browser verliert die Verbindung mitten im Lesen), kommt der nächste Versuch nach 200 ms, nach 1 s, dann alle 5 s. */
const NOCHMAL_MS = [200, 1000, 5000]
let versuche = 0, uhr = null
const nochmal = () => { uhr ??= setTimeout(() => { uhr = null; auffrischen() }, NOCHMAL_MS[Math.min(versuche++, NOCHMAL_MS.length - 1)]) }

function lesen(tabelle, s) {
  if (s.lauf) return
  const v = s.v
  s.alt = false
  s.nachtrag = []
  const lauf = s.lauf = alle(tabelle).catch(() => null).then(z => {
    if (s.lauf !== lauf) return
    if (v !== verbindung()) return auffrischen()
    s.lauf = null
    // Nicht lesbar heißt nicht leer: Die bisherige Liste bleibt stehen, ohne eine steht weiter „Lädt …“ da.
    if (!z) { s.alt = true; nochmal(); return }
    versuche = 0
    // Was seit dem Beginn des Lesens geschrieben wurde, kann im Ergebnis fehlen: in derselben Reihenfolge nachtragen.
    setzen(s, nachfuehren(z, s.nachtrag))
    if (s.alt) auffrischen()
  })
}

/** Liest, was gerade gezeigt wird und fehlt, überholt ist oder noch aus einer anderen Datenbank stammt (nur im sichtbaren Fenster). */
function auffrischen() {
  if (document.visibilityState === 'hidden') return
  for (const tabelle of stand.keys()) { const s = eintrag(tabelle); if (s.hoerer.size && (s.alt || !s.zeilen)) lesen(tabelle, s) }
}

/** Diese Tabellen (ohne Angabe: alle) können überholt sein: gezeigte neu lesen, die übrigen vergessen. */
function veraltet(tabellen) {
  for (const tabelle of tabellen || [...stand.keys()]) {
    const s = stand.get(tabelle)
    if (s?.hoerer.size) s.alt = true
    else stand.delete(tabelle)
  }
  auffrischen()
}

let kanal = null
let gestartet = false
function starten() {
  if (gestartet) return
  gestartet = true
  ereignisse.addEventListener('geaendert', (e) => {
    const zeilen = e.detail?.zeilen
    const je = new Map()
    for (const z of zeilen || []) { if (!je.has(z.tabelle)) je.set(z.tabelle, []); je.get(z.tabelle).push(z) }
    if (!zeilen || je.size) kanal?.postMessage({ benutzer: offenFuer(), tabellen: zeilen ? [...je.keys()] : null })
    if (!zeilen) return veraltet()
    for (const [tabelle, liste] of je) {
      const s = stand.get(tabelle)
      if (!s || s.v !== verbindung()) continue
      if (s.lauf) s.nachtrag.push(...liste)
      if (s.zeilen) setzen(s, nachfuehren(s.zeilen, liste))
    }
    auffrischen()
  })
  if (typeof BroadcastChannel === 'function') {
    kanal = new BroadcastChannel('ks-zeilen')
    kanal.onmessage = ({ data }) => { if (data?.benutzer && data.benutzer === offenFuer()) veraltet(data.tabellen) }
  }
  // Ein Fenster mit einer älteren Fassung der App (Update bei offener Seite) meldet nichts über den Kanal: beim Zurückkommen neu
  // lesen. Der Wechsel in den Rahmen der 3D-Ansicht zählt nicht. Ist der Inhalt gleich, zeichnet sich nichts neu.
  let verlassen = false
  addEventListener('blur', () => { verlassen = document.activeElement?.tagName !== 'IFRAME' })
  addEventListener('focus', () => { if (verlassen) { verlassen = false; veraltet() } })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { verlassen = false; veraltet() } })
  addEventListener('pageshow', (e) => { if (e.persisted) veraltet() })
}

/** hoerer(zeilen) bekommt den Stand der Tabelle und jede Änderung. Ergebnis: abbestellen. */
export function abonnieren(tabelle, hoerer) {
  starten()
  const s = eintrag(tabelle)
  s.hoerer.add(hoerer)
  if (s.zeilen && !s.alt) hoerer(s.zeilen)
  else lesen(tabelle, s)
  return () => { s.hoerer.delete(hoerer) }
}

/** Zeilen einer Tabelle (nach id, ohne gelöschte), aktualisiert bei jeder Änderung; null, solange sie noch nicht gelesen sind. */
export function useZeilen(tabelle) {
  const [z, setZ] = useState(() => { const s = eintrag(tabelle); return s.alt ? null : s.zeilen })
  useEffect(() => abonnieren(tabelle, setZ), [tabelle])
  return z
}
