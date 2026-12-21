// Entwicklung (Fachkonzept 07_Entwicklung, 10_Belastung_und_Abwechslung): freiwilliger nächster Schritt nach zweimal
// „Zu einfach“, leichtere Fortsetzung nach „Zu schwer“, Zurückstellen und Angebotssperre, Jahresrückblick ohne Körperdaten.
import { REGELN } from './belastung.js'
import { ms } from './zeit.js'

const S = REGELN.steigerung
const A = REGELN.anpassung
const SPERREN = ['gleicher_tag', 'letzte_vorgabe_verkuerzt', 'letzte_pause_deutlich_laenger', 'veraenderung_bestaetigt', 'schritt_abgelehnt', 'bereich_muede', 'geraet_gesperrt']

/**
 * Angebot für einen kleinen Schritt (Gruppe „steigerung“): die letzten zwei vergleichbaren Termine an verschiedenen
 * lokalen Tagen mit gleicher, vollständig bestätigter Vorgabe jeweils „Zu einfach“ → eine Wiederholung mehr in genau einem
 * Satz (der erste, der unter dem Höchstwert liegt). Tests und Grifftraining nie automatisch. Ergebnis neue Vorgabe oder null.
 * f = {folge: ['zu_einfach', …], vorgabe: [6, 6], maximum_pro_satz: 7, aktivitaet, <sperren>}
 */
export function steigerung(f) {
  if (['a2_test', 'fingerboard', 'test', 'grifftraining', 'halten'].includes(f.aktivitaet)) return null
  for (const s of SPERREN) if (f[s]) return null
  const n = S.vergleichbare_folgetermine
  const letzte = f.folge.slice(-n)
  if (letzte.length < n || letzte.some(x => x !== S.signal)) return null
  const vorgabe = [...(f.vorgabe || [6, 6])]
  const hoechst = f.maximum_pro_satz ?? 7
  for (let i = 0; i < vorgabe.length; i++) {
    if (vorgabe[i] < hoechst) { vorgabe[i] += S.wiederholungen_zusaetzlich_gesamt_wenn_passend; return vorgabe }
  }
  return null
}

/** Vorgabe als Liste je Satz aus dem Soll einer Übung der Einheit (ohne Soll: null). */
export function vorgabeListe(soll) {
  if (!soll || typeof soll !== 'object') return null
  if (Array.isArray(soll.wdh_saetze) && soll.wdh_saetze.length) return [...soll.wdh_saetze]
  // Zeit- und Halteaufgaben: Dauer je Satz als Vorgabe (vergleichbar, aber keine Wiederholungssteigerung).
  const wert = soll.wiederholungen ?? soll.dauer_s
  if (wert == null) return null
  return Array.from({ length: soll.saetze || 1 }, () => wert)
}
const gleicheVorgabe = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Stand einer Ausführung aus ihren Terminen (chronologisch, je Termin: {tag (lokales Datum), soll, antwort, angebot?:
 * {von, zu, angenommen}}). Doppelte Rückmeldungen am selben Tag zählen einmal (V08).
 * Ergebnis: {letzte_bestaetigt (Vorgabe), offen_schwer, zurueckgestellt, leichter (Vorgabe für die leichtere Fortsetzung),
 *            angebot (neue Vorgabe oder null), gesperrte_uebergaenge}
 */
export function stand(termine, { maximum_pro_satz = 7, sperren = {}, neubewertung_ab = null } = {}) {
  // sperren kann auch aktivitaet enthalten (z. B. 'halten'): dann nie ein automatischer Schritt
  const t = []
  for (const x of termine) {
    // Ein Termin je lokalem Tag und Vorgabe: ein zweites Öffnen desselben Ergebnisses ist keine zweite Bestätigung.
    const vorher = t.at(-1)
    // Dabei geht „Zu schwer“ vor, und ein späterer Termin ohne Rückmeldung oder ohne Angebot löscht die frühere Angabe nicht.
    if (vorher && vorher.tag === x.tag && gleicheVorgabe(vorgabeListe(vorher.soll), vorgabeListe(x.soll))) {
      const antwort = vorher.antwort === 'zu_schwer' || x.antwort === 'zu_schwer' ? 'zu_schwer' : (x.antwort ?? vorher.antwort)
      t[t.length - 1] = { ...vorher, ...x, antwort, angebot: x.angebot ?? vorher.angebot }
      continue
    }
    t.push(x)
  }
  let letzteBestaetigt = null
  const bestaetigt = []
  let schwerInFolge = 0
  let offen = false
  const uebergang = new Map()
  // Bewusste Neubewertung (07 §2): Zurückstellen und gesperrte Übergänge zählen erst ab hier neu; zwei neue Belege und die
  // ausdrückliche Wahl bleiben nötig (das Angebot liest unten nur die Folge danach).
  const nachNeu = (x) => !neubewertung_ab || !x.start || ms(x.start) >= ms(neubewertung_ab)
  for (const x of t) {
    const v = vorgabeListe(x.soll)
    if (x.antwort === 'erledigt' || x.antwort === 'zu_einfach') {
      letzteBestaetigt = v
      if (v && !bestaetigt.some(b => gleicheVorgabe(b, v))) bestaetigt.push(v)
      schwerInFolge = 0
      offen = false
    } else if (x.antwort === 'zu_schwer') {
      if (nachNeu(x)) schwerInFolge++
      offen = true
      if (x.angebot?.angenommen && nachNeu(x)) {
        const k = JSON.stringify([x.angebot.von, x.angebot.zu])
        uebergang.set(k, (uebergang.get(k) || 0) + 1)
      }
    }
  }
  // Leichtere Fortsetzung: die zuletzt bestätigte Vorgabe, die leichter ist als die zu schwere (keine größeren Sprünge).
  let leichter = null
  const zuletzt = t.at(-1)
  if (offen && zuletzt) {
    const schwer = vorgabeListe(zuletzt.soll)
    const summe = (v) => (v || []).reduce((a, b) => a + b, 0)
    leichter = [...bestaetigt].reverse().find(b => summe(b) < summe(schwer)) || null
  }
  const zurueckgestellt = schwerInFolge >= A.direkt_nacheinander_zu_schwer_trotz_erleichterung_bis_zum_zurueckstellen
  const gesperrt = [...uebergang].filter(([, n]) => n >= A.angenommene_aufstiege_mit_zu_schwer_bis_zur_angebotssperre).map(([k]) => k)
  // Angebot nur aus der Folge nach der letzten Ablehnung und nur mit gleicher Vorgabe.
  let angebot = null
  // signal: die Bedingungen für einen Schritt sind erfüllt (zweimal „Zu einfach“ an verschiedenen Tagen, keine Sperre),
  // auch wenn innerhalb der Stufe kein Schritt mehr bleibt (dann kann eine eigene höhere Stufe infrage kommen, 07).
  let signal = false
  if (!offen && letzteBestaetigt) {
    let ab = 0
    t.forEach((x, i) => { if ((x.angebot && x.angebot.angenommen === false) || !nachNeu(x)) ab = i + 1 })
    const folge = t.slice(ab).filter(x => gleicheVorgabe(vorgabeListe(x.soll), letzteBestaetigt))
    const verschiedeneTage = new Set(folge.slice(-2).map(x => x.tag)).size === 2
    const f = { folge: folge.map(x => x.antwort), vorgabe: letzteBestaetigt, maximum_pro_satz, gleicher_tag: !verschiedeneTage, ...sperren }
    signal = steigerung({ ...f, vorgabe: letzteBestaetigt.map(() => 0), maximum_pro_satz: 1 }) !== null
    const neu = steigerung(f)
    if (neu && !gesperrt.includes(JSON.stringify([letzteBestaetigt, neu]))) angebot = neu
  }
  return { letzte_bestaetigt: letzteBestaetigt, offen_schwer: offen, zurueckgestellt, leichter, angebot, signal, gesperrte_uebergaenge: gesperrt, termine: t.length }
}

/**
 * Abgelehntes Stufenangebot (07 §2 „Wenn die Person ablehnt“): dasselbe Angebot erst nach zwei neuen passenden Rückmeldungen
 * wieder. termine: [{tag, soll, antwort, angebot}] chronologisch, zu: Vorgabe des Angebots. Ergebnis {abgelehnt, belege}:
 * abgelehnt, wenn ein Termin dieses Angebot abgelehnt hat; belege = verschiedene lokale Tage danach mit „Erledigt“ oder
 * „Zu einfach“ bei derselben Vorgabe wie beim abgelehnten Termin.
 */
export function belegeSeitAblehnung(termine, zu) {
  const k = JSON.stringify(zu)
  let i = -1
  termine.forEach((x, j) => { if (x.angebot && x.angebot.angenommen === false && JSON.stringify(x.angebot.zu) === k) i = j })
  if (i < 0) return { abgelehnt: false, belege: 0 }
  const vorgabe = JSON.stringify(vorgabeListe(termine[i].soll))
  const tage = new Set(termine.slice(i + 1).filter(x => (x.antwort === 'erledigt' || x.antwort === 'zu_einfach') && JSON.stringify(vorgabeListe(x.soll)) === vorgabe).map(x => x.tag))
  return { abgelehnt: true, belege: tage.size }
}

/**
 * Daten für einen Rückblick (07_Jahresrueckblick): bestätigte Trainingstage, erreichte Ziele (einmal), Testwerte; Körperdaten
 * nur, wenn die Person sie sehen möchte (V14).
 */
export function rueckblick({ einheiten = [], ziele = [], tests = [], messwerte = [] }, { koerperdaten = false } = {}) {
  const tage = new Set(einheiten.filter(e => e.bestaetigt).map(e => e.tag))
  return {
    trainingstage: tage.size,
    erreichte_ziele: ziele.filter(z => z.abschluss).map(z => ({ id: z.id, text: z.text, am: z.abschluss })),
    tests: tests.length,
    ...(koerperdaten ? { messwerte } : {})
  }
}
