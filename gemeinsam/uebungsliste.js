// Filter und Reihenfolge der Übungsliste, gemeinsam für Server (GET /katalog/uebungen) und App (rechnet auf der einmal geholten
// Liste, mit und ohne Netz): dieselbe Auswahl liefert überall dieselben Übungen in derselben Reihenfolge.

import { suchrang } from './suche.js'
import { MUSKEL_BEREICH } from './coach/katalog.js'

export const SORTIERUNGEN = ['katalog', 'name', 'stufe', 'technik']
export const RICHTUNGEN = ['auf', 'ab']
export const STUFEN = [1, 2, 3, 4, 5]
/** Geräteschlüssel für Übungen, die ganz ohne Gerät gehen. */
export const OHNE_GERAET = 'ohne'

/**
 * Gerätefunktionen einer Ausführung für den Filter „Gerät“: alle Funktionen aller Alternativen; `ohne`, wenn eine Alternative
 * nur den eigenen Körper braucht. Ohne bekannte Zuordnung leer.
 * @param {string[][]|null} alternativen @param {string[]} [zusatz]
 */
export function geraeteMerkmale(alternativen, zusatz = []) {
  if (!alternativen) return []
  const alle = [...new Set([...alternativen.flat(), ...zusatz])]
  return alternativen.some(a => !a.length) && !zusatz.length ? [OHNE_GERAET, ...alle] : alle
}

/** Stufen aus „1,3“ oder [1, 3]; leer = alle. */
export const stufenLesen = (w) => (Array.isArray(w) ? w : String(w ?? '').split(',')).map(Number).filter(n => STUFEN.includes(n))

/**
 * @param {any} u Zeile mit name, bereich, level, technik, geraet, funktionen, animation, muskeln_*
 * @param {{q?: string, muskel?: string, rolle?: string, bereich?: string, geraet?: string, funktion?: string, region?: string[], stufe?: any, technik?: any, animation?: any}} f
 */
export function passt(u, f) {
  if (f.muskel && !(u.muskeln_primaer.includes(f.muskel) || (f.rolle !== 'primaer' && u.muskeln_sekundaer.includes(f.muskel)))) return false
  if (f.region?.length && !f.region.some(r => /** @type {Record<string, string[]>} */ (MUSKEL_BEREICH)[r]?.some(m => u.muskeln_primaer.includes(m)))) return false
  if (f.bereich && u.bereich !== f.bereich) return false
  if (f.geraet && u.geraet !== f.geraet) return false
  if (f.funktion && !u.funktionen?.includes(f.funktion)) return false
  const stufe = stufenLesen(f.stufe), technik = stufenLesen(f.technik)
  if (stufe.length && !stufe.includes(u.level)) return false
  if (technik.length && !technik.includes(u.technik)) return false
  if ((f.animation === true || f.animation === 'true') && !u.animation) return false
  const s = f.q?.trim()
  return !s || suchrang(u, s) > 0
}

const namen = new Intl.Collator('de', { numeric: true, sensitivity: 'base' })
/**
 * Reihenfolge der Liste. Gleiche Werte bleiben in der Reihenfolge des Katalogs, Übungen ohne Angabe stehen in beiden
 * Richtungen am Ende. Mit Suchwort und ohne gewählte Sortierung stehen die besten Treffer zuerst. Die Eingabe bleibt unverändert.
 * @template T @param {T[]} liste @param {string} [nach] @param {string} [richtung] @param {string} [q] Suchwort @returns {T[]}
 */
export function sortieren(liste, nach = 'katalog', richtung = 'auf', q = '') {
  const v = richtung === 'ab' ? -1 : 1
  if (nach === 'katalog' && q?.trim()) return liste.map((u, i) => ({ u, i, r: suchrang(u, q) })).sort((a, b) => b.r - a.r || v * (a.i - b.i)).map(x => x.u)
  if (nach === 'name') return [...liste].sort((a, b) => v * namen.compare(/** @type {any} */ (a).name, /** @type {any} */ (b).name))
  if (nach === 'stufe' || nach === 'technik') {
    const wert = (/** @type {any} */ u) => (nach === 'stufe' ? u.level : u.technik) ?? null
    return [...liste].sort((a, b) => {
      const x = wert(a), y = wert(b)
      return x === y ? 0 : x === null ? 1 : y === null ? -1 : v * (x - y)
    })
  }
  return v < 0 ? [...liste].reverse() : [...liste]
}

/**
 * Zeilen der ganzen Liste für einen Ort: dessen Bewertung statt der besten über alle Orte, wie GET /katalog/uebungen?ort=….
 * Eigene Übungen kennen keinen Aufbau. Ohne Ort unverändert.
 * @param {any[]} zeilen @param {string} [ort]
 */
export function anOrt(zeilen, ort) {
  if (!ort) return zeilen
  return zeilen.map(u => {
    const o = u.orte.find((/** @type {any} */ x) => x.ort_id === ort)
    return o ? { ...u, status: o.status, aufbau: !u.eigene && o.aufbau, orte: [o] } : u
  })
}

/** Umfang (status), Filter, Suche und Reihenfolge auf der ganzen Liste (mit Ort nach anOrt). @param {any[]} zeilen @param {any} f */
export const auswaehlen = (zeilen, f) => sortieren(zeilen.filter(u => (f.status === 'alle' || u.status === f.status) && passt(u, f)), f.sortierung, f.richtung, f.q)
