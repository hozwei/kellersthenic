// Unterziele auf dem Gerät: Zeilen, Weg (gerechnet wie im Coach), anlegen, aktivieren, abhaken, ordnen, entfernen. Ändert sich, welches aktiv
// ist, plant der Coach einen offenen Vorschlag von heute sofort neu. Jede Änderung gibt zurück, wie man sie rückgängig macht.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { aendern, alle, speichern, speichernAlle, uuid7 } from './speicher.js'
import { useVerlauf, useWert, useZeilen } from './bestand.js'
import { indexLesen } from './offline.js'
import { lokalPlanen, planErneuern } from './coach-plan.js'
import { jetztIso, sekunden, zahlText } from './worte.js'
import { FERTIGKEITEN, UNTERZIELE_MAX, abhaken, aktivesUnterziel, aktivieren, offeneUnterziele } from '../../gemeinsam/coach/index.js'

const flach = (zeilen) => zeilen.map(z => ({ id: z.id, ...z.daten }))
const lesen = async () => flach(await alle('unterziel'))
/** {liste, offen (in ihrer Reihenfolge), aktiv, geschafft (neueste zuerst), voll}; null, solange geladen wird. */
export function useUnterziele() {
  const zeilen = useZeilen('unterziel')
  return useMemo(() => {
    if (!zeilen) return null
    const liste = flach(zeilen), offen = offeneUnterziele(liste)
    return { liste, offen, aktiv: aktivesUnterziel(liste), geschafft: liste.filter(u => u.geschafft_am).sort((a, b) => (a.geschafft_am < b.geschafft_am ? 1 : -1)), voll: offen.length >= UNTERZIELE_MAX }
  }, [zeilen])
}
/** Wege aller Unterziele: {wege: {id: Weg}}; {fehlt: true} ohne Katalog auf dem Gerät. */
export function useWege() {
  const abhaengig = [useZeilen('unterziel'), useZeilen('profil'), useZeilen('coach_zustand'), useVerlauf(), useWert(indexLesen)], [d, setD] = useState(null)
  useEffect(() => {
    let an = true
    if (abhaengig.slice(0, 4).every(Boolean)) lokalPlanen({ aktion: 'verlauf', unterziel_wege: true }).then(x => { if (an) setD(x || { fehlt: true }) }, () => { if (an) setD({ fehlt: true }) })
    return () => { an = false }
  }, abhaengig)
  return d
}

/** Die Ausführung, die eine Marke meint: „frei ohne Fußhilfe“. */
export const formText = (form) => t('unterziel.form.' + form)
/** Marke als Text: „8 am Stück“, „3 × 8 Wdh. je Seite“, „45 s je Seite“, „5 am Stück mit 40 kg“, „8 am Stück, frei ohne Fußhilfe“. */
export function markeText(k) {
  const n = k.saetze > 1 ? k.saetze + '\u00a0×\u00a0' : '', kg = k.last_kg != null ? ' ' + t('unterziel.mit_kg', { n: zahlText(k.last_kg) }) : '', seite = k.je_seite ? ' ' + t('training.seitenweise') : ''
  if (k.form) return markeText({ ...k, form: null }) + ', ' + formText(k.form)
  if (k.dauer_s != null) return n + sekunden(k.dauer_s) + seite + kg
  return (k.saetze > 1 ? n + t('training.wdh_n', { n: k.wiederholungen }) : k.wiederholungen > 1 && !k.je_seite ? t('unterziel.am_stueck', { n: k.wiederholungen }) : t(k.wiederholungen === 1 ? 'unterziel.wdh_1' : 'training.wdh_n', { n: k.wiederholungen })) + seite + kg
}
/** Bester Satz bisher: „bisher 6“, „bisher 30 s“. */
export const bisherText = (k, best) => (best?.satz ? t('unterziel.bisher', { was: k.dauer_s != null ? sekunden(best.satz) : best.satz }) : '')

const schreiben = async (aenderungen) => {
  const vorher = new Map((await lesen()).map(u => [u.id, u]))
  if (aenderungen.length) await speichernAlle(aenderungen.map(a => ({ tabelle: 'unterziel', id: a.id, felder: a.felder })))
  // Zurück nur in den Feldern, die geändert wurden: Was die Person inzwischen am selben Unterziel abgehakt hat, bleibt.
  return () => speichernAlle(aenderungen.map(a => ({ tabelle: 'unterziel', id: a.id, felder: Object.fromEntries(Object.keys(a.felder).map(k => [k, vorher.get(a.id)?.[k] ?? null])) })))
}
/** Wer aktiv ist, hat sich geändert: offenen Vorschlag neu planen. neu: ob es einen gab. */
const mitPlan = async (zurueck) => { const neu = await planErneuern(); return { neu, zurueck: async () => { await zurueck(); await planErneuern() } } }

/** Anlegen; ohne aktives ist das neue gleich aktiv. w: {uebung_id, name, wiederholungen | dauer_s, last_kg}. Ergebnis {id, aktiv, zurueck}. */
export async function unterzielAnlegen(w) {
  const liste = await lesen(), id = uuid7(), aktiv = !aktivesUnterziel(liste)
  await speichern('unterziel', id, { uebung_id: w.uebung_id, name: w.name.slice(0, 120), wiederholungen: w.wiederholungen ?? null, dauer_s: w.wiederholungen != null ? null : w.dauer_s, last_kg: w.last_kg ?? null,
    rang: Math.min(1000, Math.max(0, ...liste.map(u => u.rang)) + 1), aktiviert_am: aktiv ? jetztIso() : null, geschafft_am: null, koennen: {} })
  const weg = () => speichern('unterziel', id, null, { loeschen: true })
  return { id, aktiv, ...(aktiv ? await mitPlan(weg) : { neu: false, zurueck: weg }) }
}
/** Dieses aktiv machen, das bisherige ruht; null: keines. */
export const unterzielAktiv = async (id) => mitPlan(await schreiben(aktivieren(await lesen(), id, jetztIso())))
/** Geschafft; war es das aktive, ist das nächste der Liste dran. Ergebnis {naechstes, neu, zurueck}. */
export async function unterzielGeschafft(id) {
  const { aenderungen, naechstes } = abhaken(await lesen(), id, jetztIso())
  return { naechstes, ...await mitPlan(await schreiben(aenderungen)) }
}
/** Ein geschafftes wieder aufnehmen: Es ruht, bis die Person es aktiviert (ohne aktives gleich). */
export async function unterzielDoch(id) {
  const liste = await lesen()
  return mitPlan(await schreiben([{ id, felder: { geschafft_am: null, aktiviert_am: aktivesUnterziel(liste) ? null : jetztIso() } }]))
}
export async function unterzielEntfernen(id) {
  const liste = await lesen(), u = liste.find(x => x.id === id), { id: _, ...daten } = u
  const { aenderungen } = abhaken(liste, id, jetztIso()), andere = await schreiben(aenderungen.filter(a => a.id !== id))
  await speichern('unterziel', id, null, { loeschen: true })
  return mitPlan(async () => { await speichern('unterziel', id, daten); await andere() })
}
/** In der Reihenfolge der offenen um einen Platz nach vorn. */
export async function unterzielVor(id) {
  const offen = offeneUnterziele(await lesen()), i = offen.findIndex(u => u.id === id)
  if (i > 0) await speichernAlle([[offen[i].id, offen[i - 1].rang], [offen[i - 1].id, offen[i].rang === offen[i - 1].rang ? offen[i].rang + 1 : offen[i].rang]].map(([x, rang]) => ({ tabelle: 'unterziel', id: x, felder: { rang } })))
}
/** Einen Schritt des Wegs selbst abhaken („Kann ich schon“) oder das zurücknehmen. */
let hakenReihe = Promise.resolve() // hintereinander: Zwei schnelle Tipps lesen sonst denselben Stand, und einer geht verloren
export const schrittKoennen = (...a) => { const p = hakenReihe.then(() => hakenSetzen(...a)); hakenReihe = p.catch(() => {}); return p }
async function hakenSetzen(id, uebungId, an) {
  const u = (await lesen()).find(x => x.id === id), koennen = { ...(u?.koennen || {}) }
  if (an) koennen[uebungId] = jetztIso(); else delete koennen[uebungId]
  await aendern('unterziel', id, { koennen })
  if (aktivesUnterziel(await lesen())?.id === id) await planErneuern()
}
export const zielwertAendern = async (id, w) => { await aendern('unterziel', id, w); if (aktivesUnterziel(await lesen())?.id === id) await planErneuern() }

/** Name einer bekannten Fertigkeit zu einer Zielübung, sonst null. */
export const fertigkeitName = (uebungId) => { const f = FERTIGKEITEN.find(x => x.uebung === uebungId); return f ? t('unterziel.fertigkeit.' + f.id) : null }
