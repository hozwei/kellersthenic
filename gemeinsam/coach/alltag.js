// Alltag des Coachs (Fachkonzept 01, 02_Geraeteprofil, 02_Ziele, 04, 05, 07): „Heute frei“, heute nicht verfügbare Geräte,
// Wunschtage, Zeitfenster und Häufigkeit, Rückblick der letzten sieben Tage, Trainingserfolge je Ziel und die Liste der
// zurückgestellten Ausführungen. Reine Funktionen wie der übrige Coach; laufen unverändert im Browser und im Server.
import { datumPlus, lokal, ms, STUNDE } from './zeit.js'
import { stand } from './entwicklung.js'
import { zielnutzen } from './ziele.js'

const BESTAETIGT = ['erledigt', 'zu_einfach']
const begonnen = (u) => u.saetze > 0 || !!u.antwort

/** Gerätefunktionen für den Einstieg „Nur mit dem eigenen Körper und Alltagshilfen“ (02_Geraeteprofil: Fläche, Wand, Stuhl). */
export const ALLTAGSHILFEN = ['wand', 'stufe', 'tisch_kante']

/** Trainingserfolge, ab denen „Klappt noch nicht“ die Wahl „Andere Vorbereitung / Ziel präzisieren / So weitermachen“ anbietet (07 §3). */
export const ZIEL_ERFOLGE_MIN = 2
/** Zeitraum für diese Trainingserfolge in Tagen (Entwurfswert). */
export const ZIEL_ERFOLGE_TAGE = 28
/** Rückblick in lokalen Tagen einschließlich heute (05 §4). */
export const RUECKBLICK_TAGE = 7

/**
 * Was für heute gilt (Zeile `heute` in coach_zustand): „Heute frei“ und heute nicht verfügbare Geräte. Die Angabe gilt nur am
 * lokalen Tag, an dem sie gesetzt wurde; danach ist sie leer, ohne dass jemand sie löschen muss.
 * daten = {ab, frei?, geraete?: [uuid]} → {frei: boolean, geraete: [uuid]}
 */
export function heuteZustand(daten, { jetzt, zone }) {
  if (!daten?.ab || lokal(daten.ab, zone).datum !== lokal(jetzt, zone).datum) return { frei: false, geraete: [] }
  return { frei: !!daten.frei, geraete: Array.isArray(daten.geraete) ? daten.geraete : [] }
}

/**
 * Neue Daten der Zeile `heute`: Felder ändern und den Rest nur übernehmen, wenn er von heute ist (ein „Heute frei“ von gestern
 * wird nicht mit einem heute abgewählten Gerät wiederbelebt).
 */
export function heuteSetzen(alt, felder, { jetzt, zone }) {
  const h = heuteZustand(alt, { jetzt, zone })
  const neu = { frei: h.frei, geraete: h.geraete, ...felder }
  return { ab: new Date(ms(jetzt)).toISOString(), frei: !!neu.frei, geraete: [...new Set(neu.geraete || [])] }
}

/**
 * Verfügbare Ausführungen je Ort ohne die heute nicht verfügbaren Geräte (02_Geraeteprofil: „nur für heute und nur für mich“).
 * bedarf je Ort: {anbieter: {funktion: [geraet_id]}, alternativen: [[funktion]], uebungen: {uebung_id: [index in alternativen]}}
 * (nur die heute gewählten, nicht gesperrten Geräte und die Alternativen, die damit gehen). Eine Ausführung bleibt, wenn eine
 * ihrer Alternativen ganz von Geräten erfüllt wird, die heute da sind. Ohne Bedarf für einen Ort bleibt seine Liste unverändert.
 */
export function ohneGeraete(verfuegbarJeOrt, bedarfJeOrt, geraete) {
  const weg = new Set(geraete || [])
  if (!weg.size) return verfuegbarJeOrt
  const r = {}
  for (const [ort, ids] of Object.entries(verfuegbarJeOrt || {})) {
    const b = bedarfJeOrt?.[ort]
    if (!b) { r[ort] = ids; continue }
    const da = (f) => (b.anbieter?.[f] || []).some(g => !weg.has(g))
    r[ort] = ids.filter(id => {
      const alts = b.uebungen?.[id]
      if (!alts) return true
      return alts.some(i => (b.alternativen[i] || []).every(da))
    })
  }
  return r
}

/** Vereinigung der Listen je Ort (Vorschlag ohne gewählten Ort). */
export const vereinigt = (jeOrt) => [...new Set(Object.values(jeOrt || {}).flat())]

const uhr = (s) => { const m = /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null }

/**
 * Wunschtage, Zeitfenster und Häufigkeit (04 „Wie Zeit und Häufigkeit wirken“): freiwillig, nie eine Pflicht und kein Limit.
 * wunsch = {tage: [0–6, 0 = Sonntag], fenster: [{tag, von: 'HH:MM', bis: 'HH:MM'}], haeufigkeit: 1–7 | null}
 * Häufigkeit: Tage mit mindestens einer bestätigten Arbeitsübung von Montag bis Sonntag in der Zeitzone; zwei Einheiten am
 * selben Tag zählen einmal. Zeitfenster: das gerade laufende Fenster begrenzt die angebotenen Minuten (bei überlappenden das
 * späteste Ende, nichts doppelt), sonst das nächste von heute.
 * Ergebnis {wunschtag, woche_tage, haeufigkeit, erreicht, fenster: {von, bis, rest}|null, naechstes: {von, bis}|null}
 */
export function wunschStand(wunsch, { einheiten = [], jetzt, zone }) {
  const w = wunsch || {}
  const l = lokal(jetzt, zone)
  const montag = datumPlus(l.datum, -((l.wochentag + 6) % 7))
  const tage = new Set()
  for (const e of einheiten) {
    const d = lokal(e.begonnen_am, zone).datum
    if (d < montag || d > l.datum || ms(e.begonnen_am) > ms(jetzt)) continue
    if (e.uebungen.some(u => BESTAETIGT.includes(u.antwort))) tage.add(d)
  }
  const heute = (w.fenster || []).filter(f => f.tag === l.wochentag && uhr(f.von) !== null && uhr(f.bis) !== null && uhr(f.bis) > uhr(f.von))
  const laufend = heute.filter(f => uhr(f.von) <= l.minuten && l.minuten < uhr(f.bis))
  let fenster = null
  if (laufend.length) {
    const bis = Math.max(...laufend.map(f => uhr(f.bis)))
    const von = Math.min(...laufend.map(f => uhr(f.von)))
    const text = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
    fenster = { von: text(von), bis: text(bis), rest: bis - l.minuten }
  }
  const naechstes = heute.filter(f => uhr(f.von) > l.minuten).sort((a, b) => uhr(a.von) - uhr(b.von))[0] || null
  const haeufigkeit = Number.isInteger(w.haeufigkeit) && w.haeufigkeit >= 1 && w.haeufigkeit <= 7 ? w.haeufigkeit : null
  return {
    wunschtag: (w.tage || []).includes(l.wochentag), hat_wunschtage: (w.tage || []).length > 0, woche_tage: tage.size, haeufigkeit,
    erreicht: haeufigkeit !== null && tage.size >= haeufigkeit, fenster, naechstes: naechstes && { von: naechstes.von, bis: naechstes.bis }
  }
}

/**
 * Rückblick der letzten sieben lokalen Tage einschließlich heute (05 §4): bestätigte Arbeitssätze und Arbeitstage je
 * Bewegungsfamilie; mögliche Arbeit mit unbekannter Menge („Zu schwer“, begonnen ohne Antwort) getrennt; Bouldern und andere
 * Aktivitäten eigens. Keine halben Sätze, kein Auffüllen, keine Wertung.
 * katalog: Map id → {grund_id, grunduebung, name}
 */
export function rueckblickSieben({ einheiten = [], sporttage = [], katalog = new Map(), jetzt, zone }) {
  const heute = lokal(jetzt, zone).datum
  const ab = datumPlus(heute, -(RUECKBLICK_TAGE - 1))
  const im = (d) => d >= ab && d <= heute
  const familien = new Map()
  for (const e of einheiten) {
    const tag = lokal(e.begonnen_am, zone).datum
    if (!im(tag) || ms(e.begonnen_am) > ms(jetzt)) continue
    for (const u of e.uebungen) {
      if (!begonnen(u)) continue
      const k = u.uebung_id ? katalog.get(u.uebung_id) : null
      const id = k?.grund_id || u.uebung_id || 'frei'
      const f = familien.get(id) || { id, name: k?.grunduebung || k?.name || u.name || null, frei: !u.uebung_id, saetze: 0, tage: new Set(), offen: 0 }
      if (BESTAETIGT.includes(u.antwort)) {
        // Je Seite ein Satz in der Datenbank: zwei Zeilen sind ein Arbeitssatz. Ohne Zeilen gilt der bestätigte angezeigte Umfang.
        const seiten = u.soll?.seitenweise ? 2 : 1
        f.saetze += u.saetze > 0 ? Math.ceil(u.saetze / seiten) : (u.soll?.saetze || 1)
        f.tage.add(tag)
      } else f.offen++
      familien.set(id, f)
    }
  }
  const liste = [...familien.values()].map(f => ({ ...f, tage: f.tage.size }))
    .sort((a, b) => b.saetze - a.saetze || b.tage - a.tage || String(a.name).localeCompare(String(b.name)))
  const sport = sporttage.filter(s => s.status === 'stattgefunden' && im(s.datum)).sort((a, b) => (a.datum < b.datum ? -1 : 1))
  return {
    ab, bis: heute, familien: liste,
    bouldern: sport.filter(s => s.art === 'bouldern').map(s => ({ datum: s.datum, intensitaet: s.intensitaet ?? null })),
    andere: sport.filter(s => s.art === 'andere').map(s => ({ datum: s.datum, name: s.name ?? null, intensitaet: s.intensitaet ?? null }))
  }
}

/**
 * Termine je Ausführung aus dem Verlauf (wie im Entscheidungsablauf): nur der Vergleichsabschnitt, nur begonnene Übungen.
 * Ergebnis Map uebung_id → [{tag, soll, antwort, angebot, start}]
 */
export function termineJeUebung(einheiten, { abschnitt_ab = null, zone }) {
  const je = new Map()
  for (const x of [...einheiten].sort((a, b) => ms(a.begonnen_am) - ms(b.begonnen_am))) {
    if (abschnitt_ab && ms(x.begonnen_am) < ms(abschnitt_ab)) continue
    const tag = lokal(x.begonnen_am, zone).datum
    for (const u of x.uebungen) {
      if (!u.uebung_id || !begonnen(u)) continue
      const l = je.get(u.uebung_id) || []
      l.push({ tag, soll: u.soll, antwort: u.antwort, angebot: u.angebot, start: x.begonnen_am })
      je.set(u.uebung_id, l)
    }
  }
  return je
}

/**
 * Ausführungen, die zurückgestellt sind oder einen gesperrten Übergang haben (07 §2, „Die Einstellung zur Neubewertung bleibt
 * bei der Variante erreichbar“). zustand: zustandAusZeilen. Ergebnis [{uebung_id, zurueckgestellt, gesperrt: n, seit}]
 */
export function zurueckgestellte({ einheiten = [], zustand, zone }) {
  const r = []
  for (const [id, T] of termineJeUebung(einheiten, { abschnitt_ab: zustand?.abschnitt_ab, zone })) {
    if (!/^UEB-/.test(id)) continue // eigene Übungen wählt der Coach nie; eine Neubewertung hätte keine Wirkung
    const s = stand(T, { neubewertung_ab: zustand?.neubewertung?.get(id) ?? null })
    if (s.zurueckgestellt || s.gesperrte_uebergaenge.length) r.push({ uebung_id: id, zurueckgestellt: s.zurueckgestellt, gesperrt: s.gesperrte_uebergaenge.length, seit: T.at(-1).tag })
  }
  return r.sort((a, b) => (a.seit < b.seit ? 1 : -1))
}

/**
 * Trainingserfolge für ein Ziel (07 §3 „Das persönliche Ziel entwickelt sich anders als die Übung“): verschiedene lokale Tage
 * der letzten ZIEL_ERFOLGE_TAGE mit einer bestätigten Ausführung, die direkt zum Ziel passt (zielnutzen 2).
 */
export function zielErfolge(ziel, { einheiten = [], katalog = new Map(), jetzt, zone }) {
  const tage = new Set()
  for (const e of einheiten) {
    if (ms(jetzt) - ms(e.begonnen_am) > ZIEL_ERFOLGE_TAGE * 24 * STUNDE || ms(e.begonnen_am) > ms(jetzt)) continue
    for (const u of e.uebungen) {
      const k = u.uebung_id && katalog.get(u.uebung_id)
      if (k && BESTAETIGT.includes(u.antwort) && zielnutzen(k, ziel) === 2) tage.add(lokal(e.begonnen_am, zone).datum)
    }
  }
  return tage.size
}

/**
 * Ziel erreicht (02_Ziele, 03_Testauswertung §4, 07 §3): Abschließen, Beibehalten oder Weiterentwickeln. Jeder Erfolg bleibt
 * mit Datum, Kriterium und Ausgangswert erhalten (höchstens die letzten 20). Ergebnis: die geänderten Felder des Ziels.
 * wahl: 'abschliessen' | 'beibehalten' | 'weiterentwickeln'; neu (nur beim Weiterentwickeln): {beobachtung, ausgangswert}
 */
/** @param {any} ziel @param {string} wahl @param {{jetzt: any, neu?: {beobachtung?: string|null, ausgangswert?: string|null}}} o */
export function zielErreicht(ziel, wahl, { jetzt, neu = {} }) {
  const am = new Date(ms(jetzt)).toISOString()
  const erfolge = [...(ziel.erfolge || []), { am, kriterium: ziel.beobachtung ?? null, ausgangswert: ziel.ausgangswert ?? null }].slice(-20)
  if (wahl === 'abschliessen') return { erfolge, abschluss: am, aktiv: false }
  if (wahl === 'weiterentwickeln') return { erfolge, beobachtung: neu.beobachtung ?? ziel.beobachtung ?? null, ausgangswert: neu.ausgangswert ?? null }
  return { erfolge }
}

/**
 * Verfügbare Ausführungen am Ort (oder an allen Orten) ohne die heute nicht verfügbaren Geräte (02: nur für heute und nur für
 * mich), wie im Server (bedarfJeOrt + ohneGeraete). ix: Offline-Index ({verfuegbar, verfuegbar_je_ort, heute_geraete}); zustand:
 * Zeilen von coach_zustand. Eine Quelle für Vorschlag, „Heute verwenden“, „Heute tauschen“ und Testkarten (Integrations-Review M1).
 */
export function verfuegbarAmTag(ix, zustand, ort_id, { jetzt, zone }) {
  const bekannt = !!(ort_id && ix.verfuegbar_je_ort?.[ort_id])
  let verfuegbar = bekannt ? ix.verfuegbar_je_ort[ort_id] : ix.verfuegbar || []
  const ohne = heuteOhne(zustand, { jetzt, zone })
  if (ohne.length && ix.heute_geraete?.je && ix.verfuegbar_je_ort && Object.keys(ix.verfuegbar_je_ort).length) {
    // Unbekannter Ort (z. B. gelöscht): wie ohne Ort alle Orte, nicht leer
    const jeOrt = bekannt ? { [ort_id]: ix.verfuegbar_je_ort[ort_id] } : ix.verfuegbar_je_ort
    verfuegbar = vereinigt(ohneGeraete(jeOrt, ix.heute_geraete.je, ohne))
  }
  return verfuegbar
}
const heuteOhne = (zustand, z) => heuteZustand((zustand || []).find(r => r.daten?.schluessel === 'heute')?.daten.daten, z).geraete

/**
 * Eigene Übungen, die heute trotz der heute nicht verfügbaren Geräte gehen: jede benötigte Funktion braucht am Ort noch einen
 * Anbieter (ix.eigene.uebungen[].funktionen, Bedarf je Ort aus ix.heute_geraete). ids: verfügbare eigene Übungen.
 */
export function eigeneAmTag(ix, zustand, ort_id, ids, { jetzt, zone }) {
  const weg = new Set(heuteOhne(zustand, { jetzt, zone }))
  const je = ix.heute_geraete?.je
  if (!weg.size || !je) return ids
  const orte = ort_id && je[ort_id] ? [ort_id] : Object.keys(je)
  const funk = new Map((ix.eigene?.uebungen || []).map(x => [x.id, x.funktionen || []]))
  return ids.filter(id => {
    const f = funk.get(id)
    if (!f || !orte.length) return true
    return orte.some(o => f.every(fn => (je[o].anbieter?.[fn] || []).some(g => !weg.has(g))))
  })
}
