// Daten der Übungsliste. Die App holt die ganze Liste mit der Bewertung je Ort einmal (GET /katalog/uebungen?status=alle);
// Umfang, Filter, Suche und Reihenfolge rechnet sie selbst, mit denselben Funktionen wie der Server (gemeinsam/uebungsliste.js).
// Ohne Netz kommt dieselbe Liste aus der Übersicht auf dem Gerät.
import { useEffect, useState } from 'preact/hooks'
import { api, ohneServer, schreibstand } from './api.js'
import { begriffeLesen, indexLesen, uebersichtLesen, uebungDaten } from './offline.js'
import { useWert } from './bestand.js'
import { alle, ereignisse, offenFuer } from './speicher.js'
import { anOrt } from '../../gemeinsam/uebungsliste.js'
import { eigeneUebersicht } from '../../gemeinsam/coach/eigene.js'

/** Zuletzt geholte Liste: {fuer (Konto), stand (Schreibanfragen bis dahin), um, daten: {orte, zeilen(ort)}} */
let gemerkt = null
// Eigene Übungen kommen über den Abgleich; ohne Angabe der Zeilen kann jede Tabelle betroffen sein.
ereignisse.addEventListener('geaendert', (e) => { const zeilen = /** @type {CustomEvent} */ (e).detail.zeilen; if (!zeilen || zeilen.some(z => z.tabelle === 'eigene_uebung')) gemerkt = null })

/** Die zuletzt geholte Liste, solange sie stimmt: dasselbe Konto, seither auf diesem Gerät nichts an Geräten, Orten, Katalog oder eigenen Übungen geändert. */
export function gemerkteListe() {
  if (gemerkt && (gemerkt.fuer !== offenFuer() || gemerkt.stand !== schreibstand())) gemerkt = null
  return gemerkt?.daten ?? null
}
/** Alter der gezeigten Liste in ms (Änderungen an anderen Geräten sieht die App erst nach dem nächsten Holen). */
export const listeAlter = () => (gemerkt ? Date.now() - gemerkt.um : Infinity)

export async function listeHolen() {
  const fuer = offenFuer(), stand = schreibstand(), um = Date.now()
  const { orte, uebungen } = await api('/katalog/uebungen?status=alle')
  const daten = { orte, zeilen: (ort) => anOrt(uebungen, ort) }
  if (fuer && fuer === offenFuer() && stand === schreibstand()) gemerkt = { fuer, stand, um, daten }
  return daten
}

/** Ohne Netz: Liste aus der Übersicht auf dem Gerät, bewertet mit dem zuletzt geladenen Stand der eigenen Geräteauswahl. */
export async function listeVomGeraet() {
  const [u, ix] = await Promise.all([uebersichtLesen(), indexLesen()])
  if (!u || !ix) return null
  // Eigene Übungen: die eigenen vom Gerät, freigegebene aus dem Index (Bewertung des Servers; neue ohne Bewertung gelten als verfügbar).
  const meine = (await alle('eigene_uebung').catch(() => [])).map(z => ({ id: z.id, mein: true, ...z.daten }))
  const ids = new Set(meine.map(x => x.id)), bekannt = new Set((ix.eigene?.uebungen || []).map(x => x.id))
  const eigene = [...meine, ...(ix.eigene?.uebungen || []).filter(x => !ids.has(x.id) && x.status === 'freigegeben').map(x => ({ ...x, mein: false }))]
  const zeilen = (ort) => {
    // Mit Ort: dort verfügbar oder nicht; anderswo Verfügbares zählt als „mit weiteren Geräten“
    const bewertung = (x) => {
      const hier = new Set(ort ? x?.verfuegbar_je_ort?.[ort] || [] : x?.verfuegbar || [])
      const weitere = new Set([...(x?.nicht_gewaehlt || []), ...(x?.verfuegbar || [])])
      return (id) => (hier.has(id) ? 'verfuegbar' : weitere.has(id) ? 'nicht_gewaehlt' : 'nicht_verfuegbar')
    }
    const katalog = bewertung(ix), selbst = bewertung(ix.eigene)
    return [...u.uebungen.map(x => ({ ...x, status: katalog(x.id), aufbau: false, orte: [] })),
      ...eigene.map(x => ({ ...eigeneUebersicht(x), eigene: { status: x.status, mein: x.mein }, status: bekannt.has(x.id) ? selbst(x.id) : 'verfuegbar', aufbau: false, orte: [] }))]
  }
  return { orte: ix.orte || [], zeilen, offline: true }
}

// ---- Eine Übung und die Namen dazu ----
let geholt = null
/** Namen von Muskeln, Geräten, Beschwerden, Auflagen und Belegen: vom Gerät, beim ersten Start vom Server; null, solange geladen wird. */
export function useBegriffe() {
  const vomGeraet = useWert(begriffeLesen)
  const [b, setB] = useState(null)
  useEffect(() => { if (!vomGeraet) (geholt ??= api('/katalog/begriffe').catch(() => { geholt = null; return null })).then(setB) }, [!vomGeraet])
  return vomGeraet || b
}
/**
 * Eine Übung des Katalogs: sofort aus dem Block auf dem Gerät, danach mit den Angaben des Servers (Orte, Anpassung).
 * Ergebnis {d: {uebung, orte, animation, version, …, offline?}, fehler, neu()}; eine späte Antwort zu einer anderen Kennung zählt nicht.
 * bleibt: Die bisherige Übung steht da, bis die neue geladen ist.
 */
export function useUebung(id, bleibt = false) {
  const [s, setS] = useState({ id, d: null, fehler: null })
  const [mal, setMal] = useState(0)
  useEffect(() => {
    let an = true
    const setzen = (x) => { if (an) setS(alt => ({ id, d: null, fehler: null, ...(alt.id === id ? alt : {}), ...x })) }
    let vomServer = false
    const geraet = uebungDaten(id).catch(() => null).then(o => {
      if (o?.daten && !vomServer) setzen({ d: { uebung: o.daten, orte: [], animation: o.zeile.animation, version: o.daten.version, offline: true } })
      return !!o?.daten
    })
    api('/katalog/uebungen/' + encodeURIComponent(id)).then(d => { vomServer = true; setzen({ d, fehler: null }) }, async fehler => { if (!(await geraet) || !ohneServer(fehler)) setzen({ fehler }) })
    return () => { an = false }
  }, [id, mal])
  // Ein anderer Griff in der 3D-Ansicht wechselt die Ausführung auf derselben Seite: Die bisherige bleibt stehen, bis die neue da ist.
  const zeigen = s.id === id || (s.d && (bleibt || history.state?.ohneScroll))
  return { ...(zeigen ? s : { d: null, fehler: null }), neu: () => setMal(n => n + 1) }
}

/** Leichtere, schwerere und ähnliche Ausführungen derselben Grundübung, je höchstens drei, die nächstliegenden zuerst. hier: verfügbare Kennungen. */
export function verwandte(u, alleZeilen, hier) {
  const stufe = (x) => x.level ?? 0
  const l = alleZeilen.filter(x => x.grund_id && x.grund_id === u.grund_id && x.id !== u.id && hier.has(x.id))
  const nah = (a, b) => Math.abs(stufe(a) - stufe(u)) - Math.abs(stufe(b) - stufe(u)) || Number(b.varianten_id === u.varianten_id) - Number(a.varianten_id === u.varianten_id)
  const gruppe = (f) => l.filter(f).sort(nah).slice(0, 3)
  return { leichter: gruppe(x => stufe(x) < stufe(u)), schwerer: gruppe(x => stufe(x) > stufe(u)), aehnlich: gruppe(x => stufe(x) === stufe(u)) }
}
