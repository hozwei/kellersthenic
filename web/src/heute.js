// „Heute verwenden“ (06_Eigene_Einheiten Schritt 5) und Prüfung in der laufenden Einheit: dieselbe Tagesprüfung, Erholung,
// Gerätewahl und Eignung wie beim Vorschlag, mit demselben Coach auf dem Gerät (auch ohne Netz). Paket A der Fertigstellung.
import { alle } from './speicher.js'
import { indexLesen, uebersichtLesen } from './offline.js'
import { alleEigenen } from './eigene-daten.js'
import { eingabeAusZeilen, entscheide } from '../../gemeinsam/coach/planung.js'
import { verfuegbarAmTag, eigeneAmTag } from '../../gemeinsam/coach/alltag.js'

/** Verfügbar heute (ohne heute nicht verfügbare Geräte): eine Quelle für Vorschlag, „Heute verwenden“, Tausch und Testkarten (Review M1). */
export const verfuegbarHeute = (ix, zustand, ort_id = null) => verfuegbarAmTag(ix, zustand, ort_id, { jetzt: new Date().toISOString(), zone: zone() })
/** Wie verfuegbarHeute, liest den Zustand selbst aus dem Speicher. */
export async function verfuegbarHeuteLesen(ix, ort_id = null) { return verfuegbarHeute(ix, await alle('coach_zustand'), ort_id) }

const TABELLEN = ['profil', 'ziel', 'sporttag', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'test_ergebnis', 'coach_zustand', 'entscheidung']
/** Dieselben gemerkten Minuten wie „Training vorschlagen“ (coach.jsx). */
const MINUTEN = 'ks.coach.minuten'

export const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin' } catch { return 'Europe/Berlin' } }
export function minutenLesen() { try { return Number(localStorage.getItem(MINUTEN)) || 25 } catch { return 25 } }
export function minutenMerken(m) { try { localStorage.setItem(MINUTEN, String(m)) } catch {} }

/** Zeilen der App wie im Server ({id, geaendert_geraet, daten}). */
async function zeilenLesen() {
  const z = {}
  for (const tab of TABELLEN) z[tab] = (await alle(tab)).map(r => ({ id: r.id, geaendert_geraet: r.geaendert_geraet ?? null, daten: r.daten }))
  return z
}

/** Übersicht für den Coach wie in coach.jsx (lokalPlanen) und im Server (coachUebersicht): Katalog mit Merkmalen und eigene Übungen. */
export async function coachUebungen(u, ix) {
  return [...u.uebungen.filter(x => x.merkmale).map(({ merkmale, ...x }) => ({ ...x, coach: merkmale, waehlbar: (x.liste ?? 'Auswahl') === 'Auswahl' })),
    ...(u.weitere || []).filter(x => x.merkmale).map(({ merkmale, ...x }) => ({ ...x, coach: merkmale, waehlbar: false })), ...(await alleEigenen(ix))]
}

/**
 * Prüfung für heute: ids (Katalog oder eigene) mit Minuten, Ort und Angaben für heute ({muede, akute_beschwerden, ausnahme});
 * ohneEinheit: laufende Einheit, die nicht als frühere Belastung zählt.
 * griffFrei: freie Blöcke einer Grifftraining-Vorlage als Griffarbeit prüfen (Ergebnis unter eignung['frei:griff']).
 * Ergebnis: Entscheidung des Coachs (art PRUEFUNG mit eignung je ID, sonst der Tagesentscheid wie STOPP oder BOULDERFREIHALTEN).
 * Ohne Katalog auf dem Gerät gilt der Tagesentscheid trotzdem (er braucht keinen Katalog); dann ist ohneKatalog gesetzt, und
 * die Oberfläche sperrt Blöcke aus Katalog und eigenen Übungen, weil ihre Eignung nicht prüfbar ist.
 */
export async function heutePruefen({ ids, stufen = null, minuten, ort_id = null, heute = {}, ohneEinheit = null, griffFrei = false }) {
  const [z, u, ix] = await Promise.all([zeilenLesen(), uebersichtLesen(), indexLesen()])
  if (!u || !ix) {
    return { ...entscheide(eingabeAusZeilen(z, { uebungen: [], verfuegbar: [], version: null, jetzt: new Date().toISOString(), zone: zone(),
      anfrage: { aktion: 'vorschlag', minuten, ort_fehlt: false, heute, pruefen: [...new Set(ids)], pruefen_stufen: stufen, pruefen_griff_frei: griffFrei } })), ohneKatalog: true }
  }
  // In der laufenden Einheit (Tausch) zählt sie selbst nicht als frühere Belastung: ihr Plan war schon geprüft, und eine eben
  // bestätigte Übung sperrte sonst jede Alternative im selben Bereich.
  if (ohneEinheit) {
    const eus = new Set(z.einheit_uebung.filter(r => r.daten.einheit_id === ohneEinheit).map(r => r.id))
    z.einheit = z.einheit.filter(r => r.id !== ohneEinheit)
    z.einheit_uebung = z.einheit_uebung.filter(r => !eus.has(r.id))
    z.satz = z.satz.filter(r => !eus.has(r.daten.einheit_uebung_id))
    z.rueckmeldung = z.rueckmeldung.filter(r => !eus.has(r.id))
  }
  const verfuegbar = verfuegbarHeute(ix, z.coach_zustand, ort_id)
  const uebungen = await coachUebungen(u, ix)
  // Eine eben angelegte eigene Übung kennt der Server noch nicht (keine Bewertung der Geräte): sie sperrt nichts (wie die
  // Vorlagenprüfung in training.jsx); bekannte nur mit der Bewertung des Servers.
  const bekannt = new Set((ix.eigene?.uebungen || []).map(x => x.id))
  const eigeneOrt = ort_id && ix.eigene?.verfuegbar_je_ort?.[ort_id] ? ix.eigene.verfuegbar_je_ort[ort_id] : ix.eigene?.verfuegbar || []
  const eigeneVerfuegbar = [...eigeneAmTag(ix, z.coach_zustand, ort_id, eigeneOrt, { jetzt: new Date().toISOString(), zone: zone() }), ...uebungen.filter(x => x.eigene && !bekannt.has(x.id)).map(x => x.id)]
  // Eigene Übungen sind nie automatisch wählbar; ihre Geräte prüft der Index (verfügbar je Ort, wenn die Einheit einen hat).
  return entscheide(eingabeAusZeilen(z, {
    uebungen, verfuegbar: [...verfuegbar, ...eigeneVerfuegbar], version: ix.katalog?.version ?? null, jetzt: new Date().toISOString(), zone: zone(),
    anfrage: { aktion: 'vorschlag', minuten, ort_fehlt: false, heute, pruefen: [...new Set(ids)], pruefen_stufen: stufen, pruefen_griff_frei: griffFrei }
  }))
}

/** Angaben für heute beim Start einer Einheit (müde, Beschwerden, Ausnahme am Bouldertag) für spätere Prüfungen derselben Einheit. */
export function heuteMerken(einheitId, heute) { try { sessionStorage.setItem('ks.heute.' + einheitId, JSON.stringify(heute || {})) } catch {} }
export function heuteLesen(einheitId) { try { return JSON.parse(sessionStorage.getItem('ks.heute.' + einheitId) || '{}') || {} } catch { return {} } }
