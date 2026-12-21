// Auswertung der eigenen Daten für Verlaufskurven in der App und den Bericht (PDF, CSV): Reihen je Übung, Test und Messart,
// Übersicht und Rückblick nach Fachkonzept 07_Jahresrueckblick. Gemeinsam für Server und App, ohne Abhängigkeit.
// Eingabe wie beim Coach: {tabelle: [{id, daten}]} ohne Grabsteine.
import { lokal } from './coach/zeit.js'
import { gueltig, reihenMerkmale, richtung } from './coach/tests.js'

/** FNV-1a (32 Bit) als Hex, für kurze stabile Schlüssel. */
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 } return h.toString(16).padStart(8, '0') + s.length.toString(16) }
/** Verbessert nur bei eindeutiger Bewertungsrichtung (03_Testauswertung; nicht Knie zur Wand, gedeckelte Wiederholungen). */
export const testVerbessert = (x) => x.veraenderung !== null && x.veraenderung !== undefined && richtung(x.test) === 'hoeher' && x.veraenderung > 0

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

/**
 * Testreihen je Aufgabe, Seite, festlegenden Bedingungen (Variante, Gerät, Endregel …; Karten in coach/tests.js) und Einheit
 * (03_Testauswertung). Grundtest: abgeschlossene oder teilweise Messungen mit Wert. Zusatzkarten: nur gültige Messungen
 * (gueltig: keine Probe, keine Selbstauskunft, keine veränderte Ausführung, keine Teilserie), damit z. B. A2 Latzug (kg) und
 * Klimmzug (Wdh.) nie in einer Reihe stehen (Review F, Befund 2). Ohne festlegende Bedingungen bleibt der Schlüssel „test:seite“.
 */
export function testReihen(z, { zone = 'Europe/Berlin', von = null, bis = null } = {}) {
  const reihen = new Map()
  for (const t of z.test_ergebnis || []) {
    const d = t.daten
    if (d.wert == null || d.test === 'einschaetzung' || d.bedingungen?.probe || d.bedingungen?.quelle === 'selbst') continue
    if (String(d.test).startsWith('zusatz_') ? !gueltig(d) : !['abgeschlossen', 'teilweise'].includes(d.status)) continue
    const tag = lokal(d.gemessen_am, zone).datum
    if (!imZeitraum(tag, von, bis)) continue
    const merkmale = reihenMerkmale(d)
    const zusatz = [...merkmale.map(([a, b]) => a + '=' + b), ...(String(d.test).startsWith('zusatz_') && d.einheit ? ['einheit=' + d.einheit] : [])]
    // Höchstens 200 Zeichen (Bezug eines Höhepunkts); ein längerer Schlüssel endet mit einer Prüfsumme des ganzen, damit lange
    // Freitexte (B5–B7) nie zwei Reihen zusammenlegen.
    const voll = d.test + ':' + (d.seite || '') + (zusatz.length ? '|' + zusatz.join(',') : '')
    const k = voll.length <= 200 ? voll : voll.slice(0, 186) + '#' + fnv(voll)
    if (!reihen.has(k)) reihen.set(k, { schluessel: k, test: d.test, seite: d.seite || null, einheit: d.einheit || null, variante: d.bedingungen?.variante || null, merkmale, punkte: [] })
    reihen.get(k).punkte.push({ tag, zeit: d.gemessen_am, wert: Number(d.wert), status: d.status })
  }
  for (const r of reihen.values()) r.punkte.sort((a, b) => ms(a.zeit) - ms(b.zeit))
  return [...reihen.values()].sort((a, b) => a.schluessel.localeCompare(b.schluessel))
}

/** Messart → Gruppe der Körperdaten im Profil (profil.messwerte; Fachkonzept 07_Entwicklung §4). */
export const messGruppe = (art) => (art === 'gewicht' ? 'gewicht' : art === 'umfang' || art.startsWith('umfang_') ? 'umfang' : 'weitere')
/** Schlüssel einer vergleichbaren Messreihe: Art, eigene Messstelle (ohne Groß-/Kleinschreibung und doppelte Leerzeichen) und Seite. */
export const messSchluessel = (d) => [d.art, String(d.stelle ?? '').replace(/\s+/g, ' ').trim().toLowerCase(), d.seite || ''].join(':')

/**
 * Messreihen der Körperdaten (07_Entwicklung §4): je Art, Messstelle und Seite eine eigene Reihe, nie verrechnet.
 * Ausgangswert nur bei einer einzigen sichtbaren Messung überhaupt; start/seit_start: erster Wert vor dem Zeitraum.
 * Ausgeblendete Werte fehlen; gruppen (Liste aus profil.messwerte) lässt nur eingeschaltete Gruppen zu (null = alle).
 * Je Reihe die Messbedingungen der Punkte; abweichend: erster und letzter Punkt haben verschiedene Bedingungen.
 */
export function messReihen(z, { zone = 'Europe/Berlin', von = null, bis = null, gruppen = null, mitAusgeblendeten = false, vollstaendig = true } = {}) {
  const reihen = new Map()
  // Sichtbare Werte je Reihe über alle Zeit: Ausgangswert heißt nur eine einzige Messung überhaupt (07_Entwicklung §4)
  const gesamt = new Map()
  for (const m of z.messwert || []) if (!m.daten.ausgeblendet) gesamt.set(messSchluessel(m.daten), (gesamt.get(messSchluessel(m.daten)) || []).concat(m))
  for (const m of z.messwert || []) {
    const d = m.daten
    if ((d.ausgeblendet && !mitAusgeblendeten) || (gruppen && !gruppen.includes(messGruppe(d.art)))) continue
    const tag = lokal(d.gemessen_am, zone).datum
    if (!imZeitraum(tag, von, bis)) continue
    const k = messSchluessel(d)
    if (!reihen.has(k)) reihen.set(k, { schluessel: k, art: d.art, stelle: d.stelle ?? null, seite: d.seite ?? null, einheit: d.einheit, punkte: [] })
    reihen.get(k).punkte.push({ id: m.id, tag, zeit: d.gemessen_am, wert: Number(d.wert), bedingung: d.bedingung ?? null, ausgeblendet: !!d.ausgeblendet })
  }
  for (const r of reihen.values()) {
    r.punkte.sort((a, b) => ms(a.zeit) - ms(b.zeit))
    // Anzeige mit der Schreibweise der jüngsten Messung
    const jung = (z.messwert || []).filter(m => messSchluessel(m.daten) === r.schluessel).sort((a, b) => ms(b.daten.gemessen_am) - ms(a.daten.gemessen_am))[0]
    if (jung) r.stelle = jung.daten.stelle ? String(jung.daten.stelle).replace(/\s+/g, ' ').trim() : null
    const a = r.punkte[0], b = r.punkte.at(-1)
    const alle = (gesamt.get(r.schluessel) || []).sort((x, y) => ms(x.daten.gemessen_am) - ms(y.daten.gemessen_am))
    // vollstaendig: false, wenn nur der Zeitraum gelesen ist (Export); dann bleibt offen, ob es frühere Werte gibt
    r.ausgangswert = vollstaendig && r.punkte.length === 1 && alle.length <= 1
    // Erster Wert seit Beginn, wenn er vor dem Zeitraum liegt (Jahresrückblick: „seit Beginn“ getrennt ausweisen)
    const st = alle[0]
    r.start = vollstaendig && st && ms(st.daten.gemessen_am) < ms(a.zeit) ? { zeit: st.daten.gemessen_am, wert: Number(st.daten.wert) } : null
    r.seit_start = r.start ? Math.round((b.wert - r.start.wert) * 100) / 100 : null
    r.veraenderung = r.punkte.length > 1 ? Math.round((b.wert - a.wert) * 100) / 100 : null
    r.bedingung_abweichend = r.punkte.length > 1 && (a.bedingung || '') !== (b.bedingung || '')
  }
  return [...reihen.values()].sort((a, b) => a.schluessel.localeCompare(b.schluessel, 'de'))
}

const BESTAETIGT = ['erledigt', 'zu_einfach']
/** Soll-Felder, die nur den Umfang beschreiben; alle übrigen (Pause, Intervall, Seitenweise, Griff, Seite, Neigung …) müssen gleich sein. */
const UMFANG = ['saetze', 'wiederholungen', 'wdh_saetze', 'dauer_s', 'last_kg', 'strecke_m', 'stufe']
const bedingungen = (soll) => JSON.stringify(Object.keys(soll || {}).filter(k => !UMFANG.includes(k)).sort().map(k => [k, soll[k]]))

/**
 * Bestätigte Termine je Übung für den Fortschritt: mit erfassten Sätzen deren Summe, sonst (nur die drei Knöpfe benutzt)
 * der angezeigte Umfang aus dem Soll, den „Erledigt“ und „Zu einfach“ bestätigen (07 §1). Sätze seitenweiser Übungen zählen
 * je Satznummer einmal.
 */
function bestaetigteTermine(z, zone) {
  const einheiten = new Map((z.einheit || []).map(e => [e.id, e.daten]))
  const saetze = new Map()
  for (const s of z.satz || []) { const l = saetze.get(s.daten.einheit_uebung_id) || []; l.push(s.daten); saetze.set(s.daten.einheit_uebung_id, l) }
  const rm = new Map((z.rueckmeldung || []).map(r => [r.id, r.daten.wert]))
  const reihen = new Map()
  for (const u of z.einheit_uebung || []) {
    const e = einheiten.get(u.daten.einheit_id)
    if (!e || !BESTAETIGT.includes(rm.get(u.id))) continue
    const d = u.daten, soll = d.soll || {}
    const s = saetze.get(u.id) || []
    let p
    if (s.length) {
      const summe = (k) => s.reduce((a, x) => (x[k] == null ? a : (a ?? 0) + Number(x[k])), null)
      const lasten = s.map(x => x.last_kg).filter(x => x != null).map(Number)
      p = { saetze: new Set(s.map(x => x.nr)).size, wdh: summe('wiederholungen'), dauer_s: summe('dauer_s'), last: lasten.length ? Math.max(...lasten) : null }
    } else {
      const n = soll.wdh_saetze?.length || soll.saetze || 1
      const wdh = soll.wdh_saetze ? soll.wdh_saetze.reduce((a, b) => a + b, 0) : soll.wiederholungen != null ? soll.wiederholungen * n : null
      p = { saetze: n, wdh, dauer_s: soll.dauer_s != null ? soll.dauer_s * n : null, last: soll.last_kg ?? null }
    }
    const k = d.uebung_quelle + ':' + (d.uebung_id || d.name.toLowerCase())
    if (!reihen.has(k)) reihen.set(k, { schluessel: k, quelle: d.uebung_quelle, uebung_id: d.uebung_id, name: d.name, punkte: [] })
    const r = reihen.get(k)
    r.name = d.name
    r.punkte.push({ ...p, tag: lokal(e.begonnen_am, zone).datum, zeit: e.begonnen_am, bedingungen: bedingungen(soll) })
  }
  for (const r of reihen.values()) r.punkte.sort((a, b) => ms(a.zeit) - ms(b.zeit))
  return [...reihen.values()]
}

/**
 * Fortschritt in Worten je Übung (07_Jahresrueckblick, „Was besser geworden ist“): verglichen werden nur bestätigte Termine
 * („Erledigt“ oder „Zu einfach“; „Zu schwer“ belegt keine Zahl) derselben Ausführung mit derselben Zahl Sätze, derselben
 * höchsten Last und denselben übrigen Vorgaben (Pause, Intervall, Griff, Seite, Neigung …). Maß: Wiederholungen, sonst Dauer.
 * Ergebnis: erster und letzter vergleichbarer Termin im Zeitraum, dazu der erste vergleichbare seit Beginn (start, nur wenn
 * er vor dem Zeitraum liegt und die Daten vollständig sind). Nur Zuwächse: Rückgänge sind kein „besser“.
 */
export function uebungsFortschritt(z, { zone = 'Europe/Berlin', von = null, bis = null, vollstaendig = true } = {}) {
  const out = []
  for (const r of bestaetigteTermine(z, zone)) {
    const imZr = r.punkte.filter(p => imZeitraum(p.tag, von, bis))
    const letzter = imZr.at(-1)
    if (!letzter) continue
    const mass = letzter.wdh !== null ? 'wdh' : letzter.dauer_s !== null ? 'dauer_s' : null
    if (!mass) continue
    const gleich = (p) => p[mass] !== null && p.saetze === letzter.saetze && (p.last ?? null) === (letzter.last ?? null) && p.bedingungen === letzter.bedingungen
    const erster = imZr.find(gleich)
    const start = vollstaendig ? r.punkte.find(gleich) : null
    const diff = letzter[mass] - erster[mass]
    const seit = start && start.zeit !== erster.zeit ? letzter[mass] - start[mass] : null
    if (!(diff > 0) && !(seit > 0)) continue
    out.push({ schluessel: r.schluessel, quelle: r.quelle, uebung_id: r.uebung_id, name: r.name, mass, last_kg: letzter.last ?? null, saetze: letzter.saetze,
      erster: { tag: erster.tag, wert: erster[mass] }, letzter: { tag: letzter.tag, wert: letzter[mass] }, veraenderung: diff > 0 ? diff : null,
      start: seit > 0 ? { tag: start.tag, wert: start[mass] } : null, seit_start: seit > 0 ? seit : null })
  }
  return out.sort((a, b) => (b.veraenderung ?? 0) - (a.veraenderung ?? 0) || a.name.localeCompare(b.name, 'de'))
}

/**
 * Text-Bausteine für „Fortschritt in Worten“: Schlüssel und Werte für die Sprachdatei (App: fortschritt.*, Server:
 * export.fortschritt.*). „eine Wiederholung mehr“, „drei Sekunden länger“; Rückgänge werden nur sachlich genannt.
 */
export function fortschrittWorte(f, feld = 'veraenderung') {
  const d = f[feld]
  if (d === null || d === undefined || d === 0) return null
  const n = Math.abs(Math.round(d * 100) / 100)
  const art = f.mass === 'wdh' ? 'wdh' : 'dauer'
  return { schluessel: `${art}_${d > 0 ? 'mehr' : 'weniger'}${n === 1 ? '_eins' : ''}`, werte: { n: zahlDe(n) } }
}

/**
 * Übersicht und Rückblick für einen Zeitraum (07_Jahresrueckblick): Einheiten, Trainingstage und Übungen werden getrennt
 * gezählt; bestätigt ist eine Übung mit einer der drei Rückmeldungen. Erreichte Ziele zählen einmal. Bei Tests erster und
 * letzter Wert im Zeitraum, dazu der erste Wert überhaupt (seit dem Start). Fehlende Daten bleiben offen, nie null.
 */
export function rueckblickDaten(z, { zone = 'Europe/Berlin', von = null, bis = null, vollstaendig = true } = {}) {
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
    erreichte_ziele: erreichteZiele(z, im),
    // Aktive Ziele (07_Jahresrueckblick §4): Kriterium (beobachtung, „Erreicht, wenn …“) und Ausgangswert getrennt; als letzter
    // Stand zählt nur ein datierter Erfolg (ziel.erfolge, Paket E1), sonst bleibt der Stand offen.
    aktive_ziele: (z.ziel || []).filter(x => x.daten.aktiv && !x.daten.abschluss).sort((a, b) => a.daten.rang - b.daten.rang).map(x => {
      const e = (x.daten.erfolge || []).filter(f => f?.am).sort((a, b) => ms(a.am) - ms(b.am)).at(-1)
      return { id: x.id, art: x.daten.art, text: x.daten.text, rang: x.daten.rang, kriterium: x.daten.beobachtung || null, ausgangswert: x.daten.ausgangswert || null,
        stand: e ? { am: lokal(e.am, zone).datum, kriterium: e.kriterium || null } : null }
    }),
    // Boulderkachel und Boulderabschnitte nur mit Boulderbezug: Bouldertage im Zeitraum oder „Ich bouldere“ im Profil
    boulderbezug: boulder.length > 0 || z.profil?.[0]?.daten?.bouldern === true,
    wiedereinstieg: wiedereinstieg(z, { zone, von, bis, vollstaendig }),
    fortschritt: uebungsFortschritt(z, { zone, von, bis, vollstaendig }),
    tests: tests.map(r => {
      const start = alleTests.get(r.schluessel).punkte[0]
      const erster = r.punkte[0], letzter = r.punkte.at(-1)
      return { schluessel: r.schluessel, test: r.test, seite: r.seite, einheit: r.einheit, variante: r.variante, merkmale: r.merkmale, erster, letzter: r.punkte.length > 1 ? letzter : null,
        veraenderung: r.punkte.length > 1 ? letzter.wert - erster.wert : null, start: start.zeit !== erster.zeit ? start : null,
        seit_start: start.zeit !== erster.zeit ? letzter.wert - start.wert : null }
    })
  }
}

/**
 * Erreichte Ziele im Zeitraum: abgeschlossene (abschluss) und die Erfolge beibehaltener oder weiterentwickelter Ziele
 * (ziel.erfolge aus Paket E1; „ein weiterentwickeltes Ziel behält seinen früheren Erfolg“). Je Ziel und Tag einmal.
 */
function erreichteZiele(z, im) {
  const out = [], gesehen = new Set()
  for (const x of z.ziel || []) {
    const zeiten = [...(x.daten.erfolge || []).filter(f => f?.am).map(f => ({ am: f.am, kriterium: f.kriterium || null })), ...(x.daten.abschluss ? [{ am: x.daten.abschluss, kriterium: x.daten.beobachtung || null }] : [])]
    for (const f of zeiten) {
      if (!im(f.am)) continue
      const k = x.id + ':' + String(f.am).slice(0, 10)
      if (gesehen.has(k)) continue
      gesehen.add(k)
      out.push({ id: x.id, ref: k, art: x.daten.art, text: x.daten.text, am: f.am, kriterium: f.kriterium })
    }
  }
  return out.sort((a, b) => ms(a.am) - ms(b.am))
}

/**
 * Wiedereinstieg als Meilenstein (07_Jahresrueckblick §3): nur nach einer bestätigten Pause (coach_zustand „abschnitt“,
 * Coach: „Ich fange nach einer Pause wieder an“) die erste Einheit danach mit bestätigter Übung, wenn sie im Zeitraum liegt.
 * Aus einer Lücke im Protokoll allein entsteht kein Wiedereinstieg.
 */
export function wiedereinstieg(z, { zone = 'Europe/Berlin', von = null, bis = null, vollstaendig = true } = {}) {
  const ab = (z.coach_zustand || []).find(c => c.daten.schluessel === 'abschnitt')?.daten?.daten?.ab
  if (!ab) return null
  // Sind die Einheiten nur ab dem Zeitraum gelesen (Export), lässt sich die erste Einheit nach einer früheren Pause nicht belegen.
  if (!vollstaendig && von && lokal(ab, zone).datum < von) return null
  const bestaetigt = new Set((z.rueckmeldung || []).filter(r => BESTAETIGT.includes(r.daten.wert) || r.daten.wert === 'zu_schwer').map(r => r.id))
  const mitRm = new Set((z.einheit_uebung || []).filter(u => bestaetigt.has(u.id)).map(u => u.daten.einheit_id))
  const e = (z.einheit || []).filter(x => mitRm.has(x.id) && ms(x.daten.begonnen_am) >= ms(ab)).sort((a, b) => ms(a.daten.begonnen_am) - ms(b.daten.begonnen_am))[0]
  if (!e) return null
  const tag = lokal(e.daten.begonnen_am, zone).datum
  return imZeitraum(tag, von, bis) ? { tag, einheit_id: e.id, pause_ab: lokal(ab, zone).datum } : null
}

/**
 * Eigener Höhepunkt (07_Jahresrueckblick §1) aus profil.hoehepunkte: nur wenn der Zeitraum in einem Kalenderjahr liegt
 * (von und bis bzw. heute im selben Jahr). Ergebnis {jahr, art, ref, text} oder null; Text erst mit hoehepunktAufloesen.
 */
export function hoehepunktFuer(z, { von = null, bis = null, heute }) {
  const jahr = (bis || heute || '').slice(0, 4)
  if (!jahr || !von || von.slice(0, 4) !== jahr) return null
  const h = z.profil?.[0]?.daten?.hoehepunkte?.[jahr]
  return h?.art ? { jahr, ...h } : null
}

/**
 * Höhepunkt zum aktuellen Stand auflösen (07_Jahresrueckblick: Korrekturen und gelöschte Werte vor der nächsten Anzeige
 * berücksichtigen): gespeichert sind nur Art und Bezug; der Text entsteht bei jeder Anzeige neu aus dem Rückblick r. Fehlt der
 * Bezug (Wert gelöscht, korrigiert, kein Zuwachs mehr), gibt es keinen Höhepunkt (null). Eigener Text bleibt, wie er ist.
 */
export function hoehepunktAufloesen(h, r) {
  if (!h) return null
  if (h.art === 'eigener') return h.text ? { art: 'eigener', text: h.text } : null
  if (h.art === 'ziel') { const g = r.erreichte_ziele.find(x => x.ref === h.ref); return g ? { art: 'ziel', ziel: g } : null }
  if (h.art === 'test') { const x = r.tests.find(y => y.schluessel === h.ref && testVerbessert(y)); return x ? { art: 'test', test: x } : null }
  if (h.art === 'uebung') { const f = r.fortschritt.find(y => y.schluessel === h.ref && y.veraenderung > 0); return f ? { art: 'uebung', fortschritt: f } : null }
  if (h.art === 'wiedereinstieg') return r.wiedereinstieg?.tag === h.ref ? { art: 'wiedereinstieg', wiedereinstieg: r.wiedereinstieg } : null
  return null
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
