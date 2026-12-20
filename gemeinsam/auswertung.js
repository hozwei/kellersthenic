// Auswertung der eigenen Daten für Verlaufskurven in der App und den Bericht (PDF, CSV): Reihen je Übung, Test und Messart,
// Übersicht und Rückblick nach Fachkonzept 07_Jahresrueckblick. Gemeinsam für Server und App, ohne Abhängigkeit.
// Eingabe wie beim Coach: {tabelle: [{id, daten}]} ohne Grabsteine.
import { lokal } from './coach/zeit.js'

const ms = (x) => new Date(x).getTime()
const imZeitraum = (tag, von, bis) => (!von || tag >= von) && (!bis || tag <= bis)

/** Farben der Kurven (geprüft auf Weiß: Helligkeit, Sättigung, Farbsehschwäche, Kontrast); Text bleibt in Textfarbe. */
export const KURVENFARBEN = ['#6D4ED8', '#C2410C']

/**
 * Verlauf je Übung: je Einheit ein Punkt mit Summe der Wiederholungen, höchster Last, Summe der Dauer, Zahl der Sätze und
 * der Rückmeldung. Schlüssel: Quelle und ID (freie Aktivitäten nach Namen). Nur Einheiten mit erfassten Sätzen.
 */
export function uebungsReihen(z, { zone = 'Europe/Berlin', von = null, bis = null } = {}) {
  const einheiten = new Map((z.einheit || []).map(e => [e.id, e.daten]))
  const saetze = new Map()
  for (const s of z.satz || []) { const l = saetze.get(s.daten.einheit_uebung_id) || []; l.push(s.daten); saetze.set(s.daten.einheit_uebung_id, l) }
  const rm = new Map((z.rueckmeldung || []).map(r => [r.id, r.daten.wert]))
  const reihen = new Map()
  for (const u of z.einheit_uebung || []) {
    const e = einheiten.get(u.daten.einheit_id)
    const s = saetze.get(u.id) || []
    if (!e || !s.length) continue
    const tag = lokal(e.begonnen_am, zone).datum
    if (!imZeitraum(tag, von, bis)) continue
    const d = u.daten
    const schluessel = d.uebung_quelle + ':' + (d.uebung_id || d.name.toLowerCase())
    if (!reihen.has(schluessel)) reihen.set(schluessel, { schluessel, quelle: d.uebung_quelle, uebung_id: d.uebung_id, name: d.name, punkte: [] })
    const r = reihen.get(schluessel)
    r.name = d.name
    const summe = (k) => s.reduce((a, x) => (x[k] == null ? a : (a ?? 0) + Number(x[k])), null)
    const lasten = s.map(x => x.last_kg).filter(x => x != null).map(Number)
    r.punkte.push({ tag, zeit: e.begonnen_am, einheit_id: u.daten.einheit_id, saetze: s.length, wdh: summe('wiederholungen'), dauer_s: summe('dauer_s'),
      last_max: lasten.length ? Math.max(...lasten) : null, antwort: rm.get(u.id) || null })
  }
  for (const r of reihen.values()) r.punkte.sort((a, b) => ms(a.zeit) - ms(b.zeit))
  return [...reihen.values()].sort((a, b) => b.punkte.length - a.punkte.length || a.name.localeCompare(b.name, 'de'))
}

/** Testreihen je Aufgabe und Seite (nur abgeschlossene oder teilweise Messungen mit Wert; 03_Testauswertung). */
export function testReihen(z, { zone = 'Europe/Berlin', von = null, bis = null } = {}) {
  const reihen = new Map()
  for (const t of z.test_ergebnis || []) {
    const d = t.daten
    if (d.wert == null || !['abgeschlossen', 'teilweise'].includes(d.status)) continue
    const tag = lokal(d.gemessen_am, zone).datum
    if (!imZeitraum(tag, von, bis)) continue
    const k = d.test + ':' + (d.seite || '')
    if (!reihen.has(k)) reihen.set(k, { schluessel: k, test: d.test, seite: d.seite || null, einheit: d.einheit || null, punkte: [] })
    reihen.get(k).punkte.push({ tag, zeit: d.gemessen_am, wert: Number(d.wert), status: d.status })
  }
  for (const r of reihen.values()) r.punkte.sort((a, b) => ms(a.zeit) - ms(b.zeit))
  return [...reihen.values()].sort((a, b) => a.schluessel.localeCompare(b.schluessel))
}

/** Messreihen je Art (Körperdaten: nur zeigen, wenn die Person es möchte). */
export function messReihen(z, { zone = 'Europe/Berlin', von = null, bis = null } = {}) {
  const reihen = new Map()
  for (const m of z.messwert || []) {
    const d = m.daten
    const tag = lokal(d.gemessen_am, zone).datum
    if (!imZeitraum(tag, von, bis)) continue
    if (!reihen.has(d.art)) reihen.set(d.art, { art: d.art, einheit: d.einheit, punkte: [] })
    reihen.get(d.art).punkte.push({ tag, zeit: d.gemessen_am, wert: Number(d.wert) })
  }
  for (const r of reihen.values()) r.punkte.sort((a, b) => ms(a.zeit) - ms(b.zeit))
  return [...reihen.values()]
}

/**
 * Übersicht und Rückblick für einen Zeitraum (07_Jahresrueckblick): Einheiten, Trainingstage und Übungen werden getrennt
 * gezählt; bestätigt ist eine Übung mit einer der drei Rückmeldungen. Erreichte Ziele zählen einmal. Bei Tests erster und
 * letzter Wert im Zeitraum, dazu der erste Wert überhaupt (seit dem Start). Fehlende Daten bleiben offen, nie null.
 */
export function rueckblickDaten(z, { zone = 'Europe/Berlin', von = null, bis = null } = {}) {
  const im = (iso) => imZeitraum(lokal(iso, zone).datum, von, bis)
  const einheiten = (z.einheit || []).filter(e => im(e.daten.begonnen_am))
  const ids = new Set(einheiten.map(e => e.id))
  const uebungen = (z.einheit_uebung || []).filter(u => ids.has(u.daten.einheit_id))
  const uIds = new Set(uebungen.map(u => u.id))
  const rm = (z.rueckmeldung || []).filter(r => uIds.has(r.id))
  const rmIds = new Set(rm.map(r => r.id))
  const bestaetigtE = new Set(uebungen.filter(u => rmIds.has(u.id)).map(u => u.daten.einheit_id))
  const saetze = (z.satz || []).filter(s => uIds.has(s.daten.einheit_uebung_id))
  const tage = new Set(einheiten.filter(e => bestaetigtE.has(e.id)).map(e => lokal(e.daten.begonnen_am, zone).datum))
  const boulder = (z.sporttag || []).filter(s => s.daten.art === 'bouldern' && s.daten.status === 'stattgefunden' && imZeitraum(s.daten.datum, von, bis))
  const tests = testReihen(z, { zone, von, bis })
  const alleTests = new Map(testReihen(z, { zone }).map(r => [r.schluessel, r]))
  return {
    einheiten: einheiten.length, trainingstage: tage.size, uebungen_bestaetigt: rm.length, saetze: saetze.length, bouldertage: new Set(boulder.map(s => s.daten.datum)).size,
    rueckmeldungen: { erledigt: rm.filter(r => r.daten.wert === 'erledigt').length, zu_einfach: rm.filter(r => r.daten.wert === 'zu_einfach').length, zu_schwer: rm.filter(r => r.daten.wert === 'zu_schwer').length },
    erreichte_ziele: (z.ziel || []).filter(x => x.daten.abschluss && im(x.daten.abschluss)).map(x => ({ id: x.id, art: x.daten.art, text: x.daten.text, am: x.daten.abschluss })),
    aktive_ziele: (z.ziel || []).filter(x => x.daten.aktiv && !x.daten.abschluss).sort((a, b) => a.daten.rang - b.daten.rang).map(x => ({ id: x.id, art: x.daten.art, text: x.daten.text, rang: x.daten.rang })),
    tests: tests.map(r => {
      const start = alleTests.get(r.schluessel).punkte[0]
      const erster = r.punkte[0], letzter = r.punkte.at(-1)
      return { test: r.test, seite: r.seite, einheit: r.einheit, erster, letzter: r.punkte.length > 1 ? letzter : null,
        veraenderung: r.punkte.length > 1 ? letzter.wert - erster.wert : null, start: start.zeit !== erster.zeit ? start : null,
        seit_start: start.zeit !== erster.zeit ? letzter.wert - start.wert : null }
    })
  }
}

/** Zahl im deutschen Format (Komma, höchstens zwei Nachkommastellen). */
export function zahlDe(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return ''
  return String(Math.round(Number(v) * 100) / 100).replace('.', ',')
}

/** Schöne Achsenwerte (1, 2, 5 × 10^n) zwischen min und max, etwa n Stück. */
export function achse(min, max, n = 4) {
  if (min === max) { const d = Math.abs(min) || 1; min -= d / 2; max += d / 2 }
  const roh = (max - min) / n
  const p = 10 ** Math.floor(Math.log10(roh))
  const schritt = [1, 2, 5, 10].map(f => f * p).find(s => s >= roh)
  const a = Math.floor(min / schritt) * schritt, b = Math.ceil(max / schritt) * schritt
  const werte = []
  for (let x = a; x <= b + schritt / 2; x += schritt) werte.push(Math.round(x * 1e6) / 1e6)
  return { min: a, max: b, werte }
}
