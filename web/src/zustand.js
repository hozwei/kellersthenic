// Zustand des Coachs in der App (Tabelle coach_zustand, je Schlüssel eine Zeile): Angaben für heute, Wünsche, offene Beschwerden,
// Favoriten, Notizen und Ausgeblendetes. Alles liegt zuerst auf dem Gerät; der Abgleich führt die Zeilen über ihren Schlüssel zusammen.
import { useMemo } from 'preact/hooks'
import { alle, speichern, uuid7 } from './speicher.js'
import { useVerlauf, useZeilen } from './bestand.js'
import { jetztIso, zone } from './worte.js'
import { lokalZuZeit, zustandAusZeilen } from '../../gemeinsam/coach/index.js'
import { datumPlus } from '../../gemeinsam/coach/zeit.js'
import { heuteSetzen, heuteZustand, wunschStand } from '../../gemeinsam/coach/alltag.js'

// Lesen und Schreiben einer Zeile laufen hintereinander: Zwei schnelle Tipps legen sonst zwei Zeilen mit demselben Schlüssel an
// oder überschreiben sich mit einem alten Stand.
let kette = Promise.resolve()
const nacheinander = (fn) => (kette = kette.then(fn, fn))
const zeileVon = async (schluessel) => (await alle('coach_zustand')).find(x => x.daten.schluessel === schluessel)
/** Daten aus dem gespeicherten Stand berechnen und schreiben, in einem Schritt der Kette. Ergebnis: die Daten von vorher (für „Rückgängig“). */
export function zustandBerechnen(schluessel, fn) {
  return nacheinander(async () => {
    const z = await zeileVon(schluessel), alt = z?.daten.daten
    const neu = fn(alt)
    if (neu !== undefined) await speichern('coach_zustand', z?.id || uuid7(), { schluessel, daten: neu })
    return alt
  })
}
export const zustandSchreiben = (schluessel, daten) => zustandBerechnen(schluessel, () => daten)

// ---- Heute ----
export function heuteAendern(felder) {
  const o = { jetzt: jetztIso(), zone: zone() }
  // Mit einer Funktion auf dem gespeicherten Stand von heute ändern (zwei schnelle Tipps auf Geräte gehen nicht verloren).
  return zustandBerechnen('heute', (alt) => heuteSetzen(alt, typeof felder === 'function' ? felder(heuteZustand(alt, o)) : felder, o))
}
/** Angaben von heute nach allen begonnenen Änderungen (die letzte Eingabe zählt mit). */
export const heuteStand = () => nacheinander(async () => heuteZustand((await zeileVon('heute'))?.daten.daten, { jetzt: jetztIso(), zone: zone() }))
/** Zustand des Coachs aus den Zeilen der App (für Anzeigen, nicht für die Planung). */
export function useAlltag() {
  const zeilen = useZeilen('coach_zustand')
  if (!zeilen) return null
  const z = zustandAusZeilen(zeilen)
  return { z, heute: heuteZustand(z.heute, { jetzt: jetztIso(), zone: zone() }) }
}
/** Stand der Wünsche (Zeitfenster heute, gewünschte Häufigkeit). */
export function useWunschstand(wunsch) {
  const einheiten = useVerlauf()
  return einheiten ? wunschStand(wunsch, { einheiten, jetzt: jetztIso(), zone: zone() }) : null
}
/**
 * Endzeit eines Sporttags aus „HH:MM“: leer löscht sie; vor dem Beginn (ohne Beginn vor 5 Uhr) zählt sie zur Nacht danach.
 * Ergebnis {ende} oder {fehler: Textschlüssel}.
 */
export function endeAus(s, text) {
  if (!text) return { ende: null }
  const [h, m] = text.split(':').map(Number)
  if (!/^\d{2}:\d{2}$/.test(text)) return { fehler: 'alltag.boulder.ungueltig' }
  let zeit = new Date(lokalZuZeit(s.daten.datum, zone(), h, m))
  if (s.daten.beginn ? zeit < new Date(s.daten.beginn) : h < 5) zeit = new Date(lokalZuZeit(datumPlus(s.daten.datum, 1), zone(), h, m))
  return zeit.getTime() > Date.now() ? { fehler: 'alltag.boulder.zukunft' } : { ende: zeit.toISOString() }
}

// ---- Offene Beschwerden: Der Coach plant erst wieder, wenn die Person sie aufhebt ----
export const beschwerdenMelden = (grund = 'training') => zustandBerechnen('beschwerden', (alt) => (alt?.ab && !alt.aus ? undefined : { ab: jetztIso(), grund }))
export const beschwerdenGeklaert = () => zustandBerechnen('beschwerden', (alt) => (alt?.ab ? { ...alt, aus: true } : undefined))

// ---- Favoriten und Notizen je Übung (Kennung aus dem Katalog oder einer eigenen Übung) ----
export const favoritSetzen = (id, an) => zustandBerechnen('favorit:' + id, (alt) => (alt || an ? { ab: alt?.ab && !alt.aus ? alt.ab : jetztIso(), ...(an ? {} : { aus: true }) } : undefined))
/** Beschwerde mit einer Fachperson besprochen: Übungen mit „vorher abklären“ sind dafür offen. */
export const abgeklaertSetzen = (id, an) => zustandBerechnen('abgeklaert:' + id, (alt) => (alt || an ? { ab: jetztIso(), ...(an ? {} : { aus: true }) } : undefined))
/** Menge der Favoriten. */
export function useFavoriten() {
  const z = useZeilen('coach_zustand')
  return useMemo(() => new Set((z || []).filter(x => x.daten.schluessel?.startsWith('favorit:') && x.daten.daten?.ab && !x.daten.daten.aus).map(x => x.daten.schluessel.slice(8))), [z])
}
export const notizSetzen = (id, text) => zustandBerechnen('notiz:' + id, (alt) => (alt || text.trim() ? { text: text.trim().slice(0, 500), ab: jetztIso() } : undefined))
/** Eigene Notiz zu einer Übung, leer ohne. */
export function useNotiz(id) {
  const z = useZeilen('coach_zustand')
  return (id && z?.find(x => x.daten.schluessel === 'notiz:' + id)?.daten.daten?.text) || ''
}

// ---- Ausgeblendete Ausführungen und Grundübungen (UEB-…, GRU-…) ----
export const ausblendenSetzen = (id, aus) => zustandBerechnen('ausblenden:' + id, (alt) => (alt || aus ? { ...(alt || {}), aus } : undefined))
/** Menge der ausgeblendeten Kennungen. */
export function useAusgeblendet() {
  const z = useZeilen('coach_zustand')
  return useMemo(() => new Set((z || []).filter(x => x.daten.schluessel?.startsWith('ausblenden:') && x.daten.daten?.aus).map(x => x.daten.schluessel.slice(11))), [z])
}
/** Ist eine Katalogübung ausgeblendet (selbst oder ihre Grundübung)? */
export const istAusgeblendet = (menge, id, grundId) => menge.has(id) || (!!grundId && menge.has(grundId))
