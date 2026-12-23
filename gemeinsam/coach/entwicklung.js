// Entwicklung (Fachkonzept 07_Entwicklung, 10_Belastung_und_Abwechslung): freiwilliger nächster Schritt nach zweimal
// „Zu einfach“ oder mehreren gleichen bestätigten Terminen, leichtere Fortsetzung nach „Zu schwer“, Zurückstellen und
// Angebotssperre, Jahresrückblick ohne Körperdaten. Aus dem Stand und der Dosierung macht vorgabe.js die nächste Vorgabe.
import { REGELN } from './belastung.js'
import { ms } from './zeit.js'

const S = REGELN.steigerung
const A = REGELN.anpassung
const SPERREN = ['gleicher_tag', 'letzte_vorgabe_verkuerzt', 'letzte_pause_deutlich_laenger', 'veraenderung_bestaetigt', 'schritt_abgelehnt', 'bereich_muede', 'geraet_gesperrt']

/** Eine Wiederholung mehr in genau einem Satz: der erste, der unter dem Höchstwert liegt. Ergebnis neue Vorgabe oder null. */
export function eineMehr(vorgabe, hoechst = 7) {
  const neu = [...vorgabe]
  for (let i = 0; i < neu.length; i++) if (neu[i] < hoechst) { neu[i] += S.wiederholungen_zusaetzlich_gesamt_wenn_passend; return neu }
  return null
}

/** Etwas länger halten, je Satz gleich: bis 10 s eine Sekunde, bis 20 s zwei, darüber fünf (steigerung.halten_sekunden_je_satz). */
export function laengerHalten(vorgabe, hoechst) {
  const t = Math.min(...vorgabe)
  const plus = S.halten_sekunden_je_satz.find(([bis]) => t <= bis)?.[1] ?? 5
  const neu = Math.min(hoechst, t + plus)
  return neu > t ? vorgabe.map(() => neu) : null
}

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
  return eineMehr(f.vorgabe || [6, 6], f.maximum_pro_satz ?? 7)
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
const ZWEI = REGELN.umfang.vertraute_kraftarbeit_orientierung_saetze
/** Sätze der normalen Stufe ohne den zusätzlichen: zwei; verlangt die Prüfung mehr (Halten, Griffbrett), ihre Mindestzahl. */
export const grundsaetze = (dosierung) => Math.max(ZWEI, dosierung?.stufen?.regulaer?.saetze[0] ?? 0)
/**
 * Vorgabe ohne den dritten Satz: In der normalen Stufe hängt er nur an der Zeit des Tages (06_Einheit Abschnitt 1, Schritt 8). Zwei
 * und drei Sätze mit denselben Wiederholungen zählen deshalb für den nächsten Schritt als dieselbe Vorgabe. saetze: grundsaetze().
 */
export const grundVorgabe = (soll, saetze = ZWEI) => { const v = vorgabeListe(soll); return v && soll.stufe === 'regulaer' ? v.slice(0, saetze) : v }
/** Dieselbe Last: nur verschieden, wenn beide Termine ein Gewicht haben und es sich unterscheidet. */
const gleicheLast = (a, b) => a == null || b == null || a === b

/**
 * Schlüssel eines Übergangs für die Angebotssperre (anpassung.uebergangsschluessel). Beim Lastschritt gehört das Gewicht davor
 * dazu: Nach 12 kg zu scheitern sagt nichts über den Schritt nach 20 kg.
 */
export const uebergang = (von, zu, art = null, kg = null) => JSON.stringify(art === 'last' ? [von, zu, 'last', kg ?? null] : [von, zu])

/**
 * Stand einer Ausführung aus ihren Terminen (chronologisch, je Termin: {tag (lokales Datum), soll, antwort, kg? (höchstes
 * eingetragenes Gewicht), angebot?: {von, zu, angenommen, art}}). Doppelte Rückmeldungen am selben Tag zählen einmal (V08).
 * Ergebnis: {letzte_bestaetigt (Vorgabe), letzte_kg, offen_schwer, zurueckgestellt, leichter (Vorgabe für die leichtere
 *            Fortsetzung), angebot (neue Vorgabe oder null), signal (zweimal „Zu einfach“), oft (so viele gleiche bestätigte
 *            Termine, dass der Coach auch ohne Signal fragt), gleiche (Zahl dieser Termine), gesperrte_uebergaenge, gescheitert
 *            (Vorgaben, aus denen ein Schritt zu schwer war und seitdem nicht gelungen ist)}
 * @param {any[]} termine
 * @param {{maximum_pro_satz?: number, sperren?: Record<string, any>, neubewertung_ab?: string|null, saetze?: number}} [o] saetze: grundsaetze()
 */
export function stand(termine, { maximum_pro_satz = 7, sperren = {}, neubewertung_ab = null, saetze = ZWEI } = {}) {
  // sperren kann auch aktivitaet enthalten (z. B. 'halten'): dann nie ein automatischer Schritt
  const grund = (soll) => grundVorgabe(soll, saetze)
  const t = []
  for (const x of termine) {
    // Ein Termin je lokalem Tag und Vorgabe: ein zweites Öffnen desselben Ergebnisses ist keine zweite Bestätigung.
    const vorher = t.at(-1)
    // Dabei geht „Zu schwer“ vor, und ein späterer Termin ohne Rückmeldung oder ohne Angebot löscht die frühere Angabe nicht.
    if (vorher && vorher.tag === x.tag && gleicheVorgabe(grund(vorher.soll), grund(x.soll))) {
      const antwort = vorher.antwort === 'zu_schwer' || x.antwort === 'zu_schwer' ? 'zu_schwer' : (x.antwort ?? vorher.antwort)
      t[t.length - 1] = { ...vorher, ...x, antwort, angebot: x.angebot ?? vorher.angebot, kg: x.kg ?? vorher.kg }
      continue
    }
    t.push(x)
  }
  let letzteBestaetigt = null
  let letzteKg = null
  const bestaetigt = []
  let schwerInFolge = 0
  let offen = false
  const versuche = new Map()
  // Auch ein gescheiterter Schritt zählt ohne den dritten Satz (außer er war selbst der Schritt): Angeboten wird er mit den Grundsätzen.
  const uebergangVon = ({ soll, angebot: a }) => {
    const kurz = (l, st) => (st === 'regulaer' && a.art !== 'satz' && Array.isArray(l) ? l.slice(0, saetze) : l)
    const vorher = a.art !== 'stufe' ? soll?.stufe : soll?.stufe === 'hoch' ? 'regulaer' : 'leicht'
    return uebergang(kurz(a.von, vorher), kurz(a.zu, soll?.stufe), a.art, letzteKg)
  }
  // Ein angenommener Lastschritt beginnt eine neue Reihe, auch wenn niemand das Gewicht einträgt.
  let reihe = 0
  const reiheVon = new Map()
  // Bewusste Neubewertung (07 §2): Zurückstellen und gesperrte Übergänge zählen erst ab hier neu; zwei neue Belege und die
  // ausdrückliche Wahl bleiben nötig (das Angebot liest unten nur die Folge danach).
  const nachNeu = (x) => !neubewertung_ab || !x.start || ms(x.start) >= ms(neubewertung_ab)
  for (const x of t) {
    const v = grund(x.soll)
    if (x.angebot?.angenommen && x.angebot.art === 'last') reihe++
    reiheVon.set(x, reihe)
    if (x.antwort === 'erledigt' || x.antwort === 'zu_einfach') {
      // Gelingt ein Schritt, zählen frühere Fehlversuche desselben Schritts nicht mehr (07 §2): gesperrt wird nur, was nie gelang.
      if (x.angebot?.angenommen) versuche.delete(uebergangVon(x))
      const gemacht = vorgabeListe(x.soll)
      for (const k of [...versuche.keys()]) { const [, zu, art] = JSON.parse(k); if (art !== 'last' && (gleicheVorgabe(zu, gemacht) || gleicheVorgabe(zu, v))) versuche.delete(k) }
      letzteBestaetigt = v
      if (x.kg != null) letzteKg = x.kg
      if (v && !bestaetigt.some(b => gleicheVorgabe(b, v))) bestaetigt.push(v)
      schwerInFolge = 0
      offen = false
    } else if (x.antwort === 'zu_schwer') {
      if (nachNeu(x)) schwerInFolge++
      offen = true
      if (x.angebot?.angenommen && nachNeu(x)) {
        const k = uebergangVon(x)
        versuche.set(k, (versuche.get(k) || 0) + 1)
      }
    }
  }
  // Leichtere Fortsetzung: die zuletzt bestätigte Vorgabe, die leichter ist als die zu schwere (keine größeren Sprünge).
  let leichter = null
  const zuletzt = t.at(-1)
  if (offen && zuletzt) {
    const schwer = grund(zuletzt.soll)
    const summe = (v) => (v || []).reduce((a, b) => a + b, 0)
    leichter = [...bestaetigt].reverse().find(b => summe(b) < summe(schwer)) || null
  }
  const zurueckgestellt = schwerInFolge >= A.direkt_nacheinander_zu_schwer_trotz_erleichterung_bis_zum_zurueckstellen
  const gesperrt = [...versuche].filter(([, n]) => n >= A.angenommene_aufstiege_mit_zu_schwer_bis_zur_angebotssperre).map(([k]) => k)
  // Vorgaben, aus denen ein Schritt schon einmal zu schwer war und seitdem nicht gelungen ist.
  const gescheitert = [...versuche.keys()].map(k => JSON.parse(k)[0])
  // Angebot nur aus der Folge nach der letzten Ablehnung und nur mit gleicher Vorgabe.
  let angebot = null
  // signal: die Bedingungen für einen Schritt sind erfüllt (zweimal „Zu einfach“ an verschiedenen Tagen, keine Sperre),
  // auch wenn innerhalb der Stufe kein Schritt mehr bleibt (dann kann eine eigene höhere Stufe infrage kommen, 07).
  // oft: genug gleiche bestätigte Termine an verschiedenen Tagen, um auch ohne „Zu einfach“ nach einem Schritt zu fragen.
  let signal = false, oft = false, gleiche = 0
  if (!offen && letzteBestaetigt) {
    let ab = 0
    // Neu zählen nach einer Ablehnung (ein abgewählter dritter Satz ist keine), nach jedem „Zu schwer“ (07 §2) und ab der heutigen Dosierung:
    // Termine unter einer älteren (alt) sind auf sie gebracht, aber so nie trainiert worden.
    t.forEach((x, i) => { if ((x.angebot && x.angebot.angenommen === false && x.angebot.art !== 'satz') || x.antwort === 'zu_schwer' || x.alt || !nachNeu(x)) ab = i + 1 })
    const letzter = [...t].reverse().find(x => (x.antwort === 'erledigt' || x.antwort === 'zu_einfach') && gleicheVorgabe(grund(x.soll), letzteBestaetigt))
    const folge = t.slice(ab).filter(x => gleicheVorgabe(grund(x.soll), letzteBestaetigt) && reiheVon.get(x) === reiheVon.get(letzter) && gleicheLast(x.kg, letzter?.kg))
    const verschiedeneTage = new Set(folge.slice(-2).map(x => x.tag)).size === 2
    const f = { folge: folge.map(x => x.antwort), vorgabe: letzteBestaetigt, maximum_pro_satz, gleicher_tag: !verschiedeneTage, ...sperren }
    signal = steigerung({ ...f, vorgabe: letzteBestaetigt.map(() => 0), maximum_pro_satz: 1 }) !== null
    const neu = steigerung(f)
    if (neu && !gesperrt.includes(uebergang(letzteBestaetigt, neu))) angebot = neu
    gleiche = new Set(folge.filter(x => x.antwort === 'erledigt' || x.antwort === 'zu_einfach').map(x => x.tag)).size
    oft = gleiche >= S.frage_nach_gleichen_bestaetigten_terminen_ohne_signal && !sperren.bereich_muede
  }
  return { letzte_bestaetigt: letzteBestaetigt, letzte_kg: letzteKg, offen_schwer: offen, zurueckgestellt, leichter, angebot, signal, oft, gleiche, gesperrte_uebergaenge: gesperrt, gescheitert, termine: t.length }
}

/**
 * Stand einer Ausdaueraufgabe (07 §2 „Ausdauer“): die längste bestätigte Dauer seit dem letzten „Zu schwer“ und an wie vielen
 * verschiedenen Tagen sie seit der letzten Ablehnung bestätigt ist. Eine wegen wenig Zeit kürzere Runde senkt den Stand nicht.
 * termine wie bei stand(). Ergebnis {minuten: Zahl|null, belege, letzter (Tag der letzten Bestätigung dieser Dauer)}
 */
export function ausdauerStand(termine) {
  let minuten = null, tage = new Set(), letzter = null
  for (const x of termine) {
    const m = Math.round((x.soll?.dauer_s ?? 0) / 60)
    if (x.antwort === 'zu_schwer') { minuten = null; tage = new Set(); letzter = null; continue }
    if (x.angebot && x.angebot.angenommen === false) tage = new Set()
    if (x.antwort !== 'erledigt' && x.antwort !== 'zu_einfach') continue
    if (minuten === null || m > minuten) { minuten = m; tage = new Set([x.tag]); letzter = x.tag }
    else if (m === minuten) { tage.add(x.tag); letzter = x.tag }
  }
  return { minuten, belege: tage.size, letzter }
}

/**
 * Abgelehntes Stufenangebot (07 §2 „Wenn die Person ablehnt“): dasselbe Angebot erst nach zwei neuen passenden Rückmeldungen
 * wieder. termine: [{tag, soll, antwort, angebot}] chronologisch, zu: Vorgabe des Angebots. Ergebnis {abgelehnt, belege}:
 * abgelehnt, wenn ein Termin dieses Angebot abgelehnt hat; belege = verschiedene lokale Tage danach mit „Erledigt“ oder
 * „Zu einfach“ bei derselben Vorgabe wie beim abgelehnten Termin.
 */
export function belegeSeitAblehnung(termine, zu, saetze = ZWEI) {
  const k = JSON.stringify(zu)
  let i = -1
  termine.forEach((x, j) => { if (x.angebot && x.angebot.angenommen === false && JSON.stringify(x.angebot.zu) === k) i = j })
  if (i < 0) return { abgelehnt: false, belege: 0 }
  const vorgabe = JSON.stringify(grundVorgabe(termine[i].soll, saetze))
  const tage = new Set(termine.slice(i + 1).filter(x => (x.antwort === 'erledigt' || x.antwort === 'zu_einfach') && JSON.stringify(grundVorgabe(x.soll, saetze)) === vorgabe).map(x => x.tag))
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
