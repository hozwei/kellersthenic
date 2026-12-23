// Vorgabe einer Ausführung für heute (Fachkonzept 1.8: 06_Einheit Abschnitt 2, 07_Entwicklung Abschnitt 2) aus ihren Terminen, dem
// Stand (entwicklung.js) und der geprüften Dosierung des Katalogs. Reine Funktionen: kein Zugriff auf Termine anderer Übungen,
// auf Fristen oder auf die Zeit; das prüft planung.js, bevor ein Angebot erscheint.
//
// Drei Arten von Angeboten:
//   vorgewählt  Wechsel von der leichten zur normalen Stufe nach einer bestätigten leichten Ausführung an einem früheren Tag und die
//               ersten Ausdauerminuten: das ist der geplante Aufbau, abwählbar, kein zusätzlicher Schritt.
//   freiwillig  ein Schritt nach zweimal „Zu einfach“ oder nach mehreren gleichen bestätigten Terminen: eine Wiederholung mehr,
//               etwas länger halten, das nächste Gewicht, fünf Minuten länger, Stufe hoch.
//   alternativ  der zweite passende Schritt, zwischen denen die Person wählt (nie beide zugleich).
// Der dritte Satz ist kein Schritt der Übung, sondern nutzt die Zeit des Tages: Geplant wird mit zwei Sätzen, planung.js ergänzt den
// dritten, wenn nach der Auswahl Zeit bleibt (dritter: 'bestaetigt' oder 'moeglich').
import { REGELN } from './belastung.js'
import { sollAusStufe } from './katalog.js'
import { messgroessePasst, OHNE_SCHRITT } from './gemacht.js'
import { ausdauerStand, belegeSeitAblehnung, eineMehr, grundsaetze, grundVorgabe, laengerHalten, uebergang, vorgabeListe } from './entwicklung.js'

const S = REGELN.steigerung
const U = REGELN.umfang
const BESTAETIGT = ['erledigt', 'zu_einfach']
const bestaetigt = (x) => BESTAETIGT.includes(x.antwort)
/** Finger und Griffbrett: nie automatisch steigern (bouldern.automatische_fingerlast_aus_kraftregeln). */
export const nurFinger = (c) => c.arbeit === 'finger' || (c.auflagen || []).includes('A-FINGER')
/** Fingerbelastung am Griffbrett nur für Erwachsene (06_Grifftraining §1). Bekannt ist nur das Geburtsjahr, also erst ab dem Jahr, in dem jemand 19 wird. */
export const zuJungFuerFinger = (geburtsjahr, datum) => !!geburtsjahr && Number(datum.slice(0, 4)) - geburtsjahr <= 18
/** „Kenne ich schon“ ersetzt das Kennenlernen nur, wo die Prüfung keine leichtere Ausführung und keine Griffbretterfahrung voraussetzt. */
const kennbar = (c) => !!c.dosierung?.stufen?.regulaer && !nurFinger(c) && !(c.auflagen || []).some(a => ['A-VORSTUFE', 'A-SPRUNG', 'A-SCHNELL'].includes(a))

/** Leere Felder entfernen; das Soll geht so an die App und in die Datenbank. */
const sauber = (soll) => { for (const k of Object.keys(soll)) if (soll[k] === null || soll[k] === undefined) delete soll[k]; return soll }

/** Gewicht der letzten bestätigten Ausführung, sonst der letzten überhaupt. */
const letztesGewicht = (termine) => {
  for (const nur of [true, false]) for (let i = termine.length - 1; i >= 0; i--) if (termine[i].kg != null && (!nur || bestaetigt(termine[i]))) return termine[i].kg
  return null
}

/**
 * Ausdauer: fünf Minuten zum Kennenlernen, dann in Schritten von fünf Minuten bis 30. Bis zur normalen Stufe sind die Schritte
 * vorgewählt, danach fragt der Coach nach zwei bestätigten Terminen. hoechstens: freie Minuten für diesen Block; reicht die Zeit
 * nicht, gilt eine kürzere Runde, ohne den Stand zu senken.
 */
function ausdauer({ coach, termine, heute, pause, seit, schritte, hoechstens = Infinity, uebertrag = 0 }) {
  const dos = coach.dosierung
  const L = dos.stufen.leicht.bereich, R = (dos.stufen.regulaer ?? dos.stufen.leicht).bereich
  const max = Math.min(R[1], S.ausdauer_minuten_max)
  const stufe = (m) => (dos.stufen.regulaer && m >= R[0] ? 'regulaer' : 'leicht')
  const runde = (m) => {
    const min = Math.max(L[0], Math.min(m, Math.floor(hoechstens)))
    return { ...sollAusStufe(dos, stufe(min)), dauer_s: min * 60 }
  }
  // Wer auf einem anderen Gerät schon länger durchhält, beginnt mit zwei Dritteln davon statt wieder bei fünf Minuten.
  const beginn = Math.max(L[0], Math.min(L[1], Math.floor(uebertrag * S.ausdauer_uebertrag_auf_anderes_geraet / S.ausdauer_minuten) * S.ausdauer_minuten))
  if (!termine.length) return { soll: runde(beginn), art: 'kennenlernen' }
  const letzte = termine.at(-1)
  if (pause) return { soll: runde(beginn), art: 'rueckkehr', zuletzt: letzte.tag }
  const st = ausdauerStand(termine.filter(x => seit === null || new Date(x.start).getTime() >= seit))
  if (st.minuten === null) return { soll: runde(L[0]), art: letzte.antwort === 'zu_schwer' ? 'rueckkehr' : 'wieder' }
  const r = { soll: runde(st.minuten), art: 'vertraut' }
  const naechste = st.minuten + S.ausdauer_minuten
  // Nach „Zu schwer“ wie bei Sätzen erst nach zwei neuen bestätigten Tagen wieder hinauf (07 §2).
  const schwer = termine.map(x => x.antwort === 'zu_schwer').lastIndexOf(true)
  const zuFrueh = schwer >= 0 && new Set(termine.slice(schwer + 1).filter(bestaetigt).map(x => x.tag)).size < S.nach_zu_schwer_bestaetigte_tage_bis_zum_naechsten_versuch
  if (!schritte || zuFrueh || naechste > max || naechste > hoechstens) return r
  const angebot = { art: 'dauer', soll: { ...sollAusStufe(dos, stufe(naechste)), dauer_s: naechste * 60 } }
  if (naechste <= R[0] && st.minuten < R[0]) {
    const abgelehnt = belegeSeitAblehnung(termine, vorgabeListe(angebot.soll))
    if (st.letzter !== heute && !(abgelehnt.abgelehnt && abgelehnt.belege < 2)) r.angebot = { ...angebot, vorgewaehlt: true }
  } else if (st.belege >= S.ausdauer_frage_nach_bestaetigten_terminen) r.angebot = angebot
  return r
}

/**
 * Vorgabe für heute.
 * e = { u (Zeile der Übersicht), termine (chronologisch: {tag, start, soll (gemacht), geplant (Stufe im Plan), antwort, angebot, kg}), stand (stand()), heute (lokales
 *       Datum), pause (nach langer Pause wieder leicht), seit (Beginn der letzten Rückkehr in ms oder null), schritte (heute sind
 *       Schritte erlaubt), neubewertung_ab, hoch (Stufe hoch erlaubt), erfahrung, hoechstens (freie Minuten, nur Ausdauer),
 *       leichtere_stufe (leichtere Ausführung aus den Lernschritten), uebertrag (nur Ausdauer: zuletzt bestätigte Minuten auf einem
 *       anderen Gerät), bekannt („Kenne ich schon“) }
 * Ergebnis { soll, art: kennenlernen|bekannt|vertraut|rueckkehr|leichter|wieder, zuletzt?, zuletzt_kg?, angebot?, alternativ?, fertig?, dritter?,
 *            kennbar? („Kenne ich schon“ ist möglich), ursache? (bei rueckkehr: pause|zu_schwer|abbruch) }
 * angebot/alternativ = {art: stufe|schritt|last|dauer, soll, vorgewaehlt?}; fertig: hier geht es nicht mehr weiter.
 */
export function vorgabeAus(e) {
  const c = e.u.coach, dos = c.dosierung, T = e.termine, s = e.stand
  if (dos?.messgroesse === 'dauer_min') return ausdauer({ ...e, coach: c })
  const letzte = T.at(-1)
  const pauseAlt = c.klasse === 'leicht' ? 60 : U.satzpause_sekunden.regulaer
  const einSatz = U.anfaengliches_kennenlernen_hoechstens_pro_aufgabe_saetze
  const kennenlernen = () => ({ soll: dos ? sollAusStufe(dos, 'leicht', { hoechstens_saetze: einSatz }) : { ...c.dosis, saetze: Math.min(c.dosis.saetze || 1, einSatz), pause_s: pauseAlt }, art: 'kennenlernen' })
  // Neu im Verlauf, aber der Person vertraut: gleich an der Untergrenze der normalen Stufe, ohne Gewicht (das wählt sie selbst).
  if (!T.length) return !kennbar(c) ? kennenlernen() : e.bekannt ? { soll: sauber(sollAusStufe(dos, 'regulaer')), art: 'bekannt' } : { ...kennenlernen(), kennbar: true }
  // Zählten die Wiederholungen damals etwas anderes (gemacht.js, zaehltAnders), ist das Gewicht dazu nur ein Hinweis, keine Vorgabe.
  const kg = letztesGewicht(T), kgVorgabe = letztesGewicht(T.filter(x => !x.fremd))
  const mitKg = (r) => { if (kg != null) r.zuletzt_kg = kg; for (const x of [r.soll, r.angebot?.soll, r.alternativ?.soll]) if (x) sauber(x); return r }
  /** Mehrere Sätze ohne Angabe (eigene Einheit, korrigierte Sätze): die Pause der Stufe. */
  const mitPause = (soll) => { if (soll.pause_s == null && (soll.saetze || 1) > 1) soll.pause_s = dos?.stufen?.[soll.stufe ?? 'regulaer']?.pause_s ?? pauseAlt; return soll }
  // Nach langer Lücke das Datum der letzten passenden Ausführung zeigen (07 §3); wieder mit Stufe leicht.
  if (e.pause) return mitKg({ soll: sollAusStufe(dos, 'leicht'), art: 'rueckkehr', ursache: 'pause', zuletzt: letzte.tag })
  const leichterTermin = s.leichter && [...T].reverse().find(x => bestaetigt(x) && JSON.stringify(vorgabeListe(x.soll)) === JSON.stringify(s.leichter))
  // Nach „Zu schwer“ mit Dosierung (dosierung.rueckkehr, Verfahren 5): wieder Stufe leicht; eine schon bestätigte leichtere
  // Vorgabe nur, wenn sie selbst in Stufe leicht liegt. Ohne Dosierung die leichtere bestätigte Vorgabe (05 nach_zu_schwer).
  if (s.offen_schwer && dos && !e.leichtere_stufe) {
    if (leichterTermin && leichterTermin.soll.stufe === 'leicht' && (leichterTermin.soll.saetze || 1) <= dos.stufen.leicht.saetze[1]) return mitKg({ soll: mitPause(ohneLast(leichterTermin.soll)), art: 'leichter' })
    // War schon die leichte Stufe zu schwer, nie mit mehr Sätzen als dort weiter (Halten: ein Satz zum Kennenlernen, sonst zwei oder drei).
    const nur = letzte.soll?.stufe === 'leicht' ? { hoechstens_saetze: letzte.soll.saetze || 1 } : {}
    return mitKg({ soll: sollAusStufe(dos, 'leicht', nur), art: 'rueckkehr', ursache: 'zu_schwer' })
  }
  if (s.offen_schwer && s.leichter) return mitKg({ soll: leichterTermin ? mitPause(ohneLast(leichterTermin.soll)) : sollAus(s.leichter, c, pauseAlt, letzte?.soll), art: 'leichter' })
  // Vertraut nur mit einer bestätigten Vorgabe seit der letzten Rückkehr nach langer Pause: ältere Vorgaben gelten nach der
  // Rückkehr in Stufe leicht erst wieder über eine bestätigte leichte Ausführung (sonst unten „wie zuletzt“ in leicht).
  const l = s.letzte_bestaetigt ? [...T].reverse().find(bestaetigt) : null
  if (l && (e.seit === null || e.seit === undefined || new Date(l.start).getTime() >= e.seit)) return vertraut(e, l, kgVorgabe, pauseAlt, mitKg, mitPause)
  // Begonnen ohne Rückmeldung und nie bestätigt: Sind alle Sätze eingetragen, fehlt nur die Antwort, also dieselbe Vorgabe noch einmal
  // ohne Schritt. Nach einem Abbruch in höherer Stufe wieder mit leicht (Verfahren 5).
  if (!e.leichtere_stufe && dos && !letzte.vollstaendig && (letzte.soll?.stufe ?? 'regulaer') !== 'leicht') return mitKg({ soll: sollAusStufe(dos, 'leicht'), art: 'rueckkehr', ursache: 'abbruch' })
  if (!e.leichtere_stufe) {
    const soll = mitPause(ohneLast(letzte.soll))
    if (kgVorgabe != null) soll.last_kg = kgVorgabe
    return mitKg({ soll, art: 'wieder' })
  }
  return mitKg(kennenlernen())
}

/** Zuletzt bestätigte Vorgabe und was als Nächstes möglich ist. */
function vertraut(e, l, kg, pauseAlt, mitKg, mitPause) {
  const c = e.u.coach, dos = c.dosierung, s = e.stand, T = e.termine, gs = grundsaetze(dos)
  const stufe = l.soll.stufe ?? (dos ? 'regulaer' : null)
  // Unter dem Bereich der geplanten Stufe geblieben (07 §1 „Letzter bestätigter Umfang“): Das Gemachte ist die Vorgabe, für Pause und Erholung
  // in der geplanten Stufe. Deren Untergrenze steht danach nur zur Wahl.
  const rahmen = stufe === 'leicht' ? dos?.stufen[l.geplant] : null, knapp = !!rahmen && messgroessePasst(l.soll, c) && vorgabeListe(l.soll).some(w => w < rahmen.bereich[0])
  const soll = mitPause(zweiSaetze({ ...ohneLast(l.soll), ...(knapp ? { stufe: l.geplant, pause_s: null } : {}) }, gs))
  if (kg != null) soll.last_kg = kg
  /** @type {any} */
  const r = { soll, art: 'vertraut' }
  if (e.leichtere_stufe || !e.schritte) return mitKg(r)
  const vorgabe = vorgabeListe(soll)
  const wdh = soll.wiederholungen != null || !!soll.wdh_saetze?.length
  const einSchritt = (neu) => ({ art: 'schritt', soll: wdh ? { ...soll, wdh_saetze: neu, saetze: neu.length, wiederholungen: Math.max(...neu) } : { ...soll, dauer_s: neu[0] } })
  if (!dos) { if (s.angebot) r.angebot = einSchritt(s.angebot); return mitKg(r) }

  const offen = (o) => !s.gesperrte_uebergaenge.includes(uebergang(vorgabe, vorgabeListe(o.soll), o.art, kg))
  // Nach einer bewussten Neubewertung braucht auch der Wechsel der Stufe zwei neue bestätigte Termine (07 §2).
  const neueBelege = e.neubewertung_ab ? new Set(T.filter(x => new Date(x.start) >= new Date(e.neubewertung_ab) && bestaetigt(x)).map(x => x.tag)).size : 2
  // Abgelehnt: erst nach zwei neuen passenden Rückmeldungen wieder anbieten (07 §2), nicht schon beim nächsten Termin.
  const zurueckgewiesen = (neu) => { const a = belegeSeitAblehnung(T, vorgabeListe(neu), gs); return a.abgelehnt && a.belege < 2 }
  // Die hohe Stufe heißt weniger Wiederholungen mit mehr Gewicht (07 „Wie groß ist ein Schritt?“ 4); in die normale geht es mit dem bisherigen.
  const ausStufe = (st) => { const x = sollAusStufe(dos, st); if (kg != null) x[st === 'hoch' ? 'last_ab' : 'last_kg'] = kg; return x }

  if (stufe === 'leicht') {
    // Sieht schon die leichte Stufe mehrere Sätze vor (Halten, Griffbrett), kommt nach dem Kennenlernsatz zuerst sie ganz, dann die normale.
    let voll = soll
    while (!knapp && (voll.saetze || 1) < dos.stufen.leicht.saetze[0]) voll = mitSatz(voll)
    if (voll !== soll) voll.pause_s ??= dos.stufen.leicht.pause_s ?? pauseAlt
    if ((voll === soll && !dos.stufen.regulaer && !knapp) || neueBelege < 2) return mitKg(r)
    const o = knapp ? einSchritt(vorgabe.map(w => Math.max(w, rahmen.bereich[0]))) : voll === soll ? { art: 'stufe', soll: ausStufe('regulaer') } : { art: 'satz', soll: sauber(voll) }
    // Nach „Zu schwer“ erst nach zwei neuen bestätigten Terminen an verschiedenen Tagen wieder hinauf (07 §2).
    const schwer = T.map(x => x.antwort === 'zu_schwer').lastIndexOf(true)
    const zuFrueh = schwer >= 0 && new Set(T.slice(schwer + 1).filter(bestaetigt).map(x => x.tag)).size < S.nach_zu_schwer_bestaetigte_tage_bis_zum_naechsten_versuch
    // Fingerarbeit steigt nie von selbst: die normale Stufe erst nach mehreren gleichen Terminen, und jeder Schritt als offene Frage.
    const reif = nurFinger(c) && o.art === 'stufe' ? s.oft : l.tag !== e.heute
    // Beginnt die normale Stufe genau dort, wo man steht, gibt es nichts zu fragen: Es ist schon die normale.
    if (reif && !zuFrueh && o.art === 'stufe' && !nurFinger(c) && JSON.stringify(vorgabeListe(o.soll)) === JSON.stringify(vorgabe)) { Object.assign(soll, { stufe: o.soll.stufe }, o.soll.pause_s != null ? { pause_s: o.soll.pause_s } : {}); return mitKg(r) }
    if (reif && !zuFrueh && offen(o) && !zurueckgewiesen(o.soll)) r.angebot = nurFinger(c) || knapp ? o : { ...o, vorgewaehlt: true }
    else if (!offen(o)) r.fertig = true
    return mitKg(r)
  }
  // Dritter Satz, wenn die Zeit reicht: nach genügend bestätigten Terminen in der normalen Stufe, nie bei Finger- und Dehnarbeit.
  const normal = T.filter(y => bestaetigt(y) && !y.alt && y.soll?.stufe === 'regulaer')
  if (stufe === 'regulaer' && !nurFinger(c) && !OHNE_SCHRITT.includes(c.arbeit) && vorgabe && (soll.saetze || 1) < (dos.stufen.regulaer?.saetze[1] ?? 0)) {
    if (normal.slice(-3).some(y => (y.soll.saetze || 1) > (soll.saetze || 1))) r.dritter = 'bestaetigt'
    else if (new Set(normal.map(y => y.tag)).size >= (REGELN.steigerung.dritter_satz_nach_bestaetigten_terminen[e.erfahrung] ?? 4)) {
      const zu = vorgabeListe(mitSatz(soll))
      // War aus derselben Vorgabe schon ein kleinerer Schritt zu schwer, ist ein ganzer Satz mehr kein Ersatz dafür.
      const zuViel = (s.gescheitert || []).some(x => JSON.stringify(x) === JSON.stringify(vorgabe))
      if (!zuViel && !s.gesperrte_uebergaenge.includes(uebergang(vorgabe, zu, 'satz')) && !zurueckgewiesen(mitSatz(soll))) r.dritter = 'moeglich'
    }
  }
  // Eine eigene Vorgabe in anderer Messgröße läuft weiter, aber ohne Schritte: Die Grenzen der Stufe gelten dort nicht.
  if (nurFinger(c) || OHNE_SCHRITT.includes(c.arbeit) || !vorgabe || neueBelege < 2 || !(s.signal || s.oft) || !messgroessePasst(soll, c)) return mitKg(r)

  const x = dos.stufen[stufe] ?? dos.stufen.regulaer ?? dos.stufen.leicht
  const mehr = wdh ? eineMehr(vorgabe, x.bereich[1]) : laengerHalten(vorgabe, x.bereich[1])
  const untergrenze = () => { const y = { ...soll, stufe, wiederholungen: x.bereich[0] }; delete y.wdh_saetze; return y }
  const auswahl = []
  // Stufe hoch nur für Erfahrene mit Kraftziel: am oberen Ende der normalen Stufe, mit verstellbarem Gewicht auch nach genügend
  // gleichen Terminen (dort ist das Gewicht die Steigerung, nicht die Zahl der Wiederholungen).
  const termineRegulaer = new Set(T.filter(y => bestaetigt(y) && !y.alt && (y.soll?.stufe ?? 'regulaer') === 'regulaer').map(y => y.tag)).size
  if (stufe === 'regulaer' && dos.stufen.hoch && e.hoch && s.signal && (!mehr || (c.lastbar && termineRegulaer >= S.frage_nach_gleichen_bestaetigten_terminen_ohne_signal))) auswahl.push({ art: 'stufe', soll: ausStufe('hoch') })
  if (mehr) auswahl.push(einSchritt(mehr))
  // Nächstes Gewicht: am oberen Ende oder wenn zweimal mehr als genug Reserve blieb; Wiederholungen wieder am unteren Ende.
  if (wdh && c.lastbar && (!mehr || s.signal)) {
    const y = untergrenze()
    delete y.last_kg
    if (kg != null) y.last_ab = kg
    auswahl.push({ art: 'last', soll: y })
  }
  // Ist der kleine Schritt nach zwei Fehlversuchen gesperrt, sind mehr Gewicht und die hohe Stufe kein Ersatz dafür
  // (anpassung.groessere_spruenge_als_ersatz).
  const frei = mehr && !offen(einSchritt(mehr)) ? [] : auswahl.filter(offen)
  if (frei[0]) r.angebot = frei[0]
  if (frei[1]) r.alternativ = frei[1]
  // Zweimal „Zu einfach“ und kein Schritt mehr übrig: Zeit für eine schwerere Übung (10 Abschnitt 4).
  if (!frei.length && s.signal) r.fertig = true
  return mitKg(r)
}

/** Dasselbe Soll mit einem Satz mehr. */
export function mitSatz(soll) {
  const y = { ...soll, saetze: (soll.saetze || 1) + 1 }
  if (soll.wdh_saetze?.length) y.wdh_saetze = [...soll.wdh_saetze, soll.wdh_saetze.at(-1)]
  return y
}
/** Vorgabe der normalen Stufe ohne den dritten Satz (saetze: grundsaetze). */
function zweiSaetze(soll, saetze) {
  const v = grundVorgabe(soll, saetze)
  if (!v || soll.stufe !== 'regulaer' || v.length >= (soll.saetze || 1)) return soll
  const y = { ...soll, saetze: v.length }
  if (soll.wdh_saetze?.length) { y.wdh_saetze = v; y.wiederholungen = Math.max(...v) }
  return y
}

/** Soll ohne die Angaben eines früheren Lastschritts. */
function ohneLast(soll) {
  const r = { ...soll }
  delete r.last_kg
  delete r.last_ab
  return r
}

function sollAus(vorgabe, c, pause, letztes = {}) {
  if (letztes?.wiederholungen == null && letztes?.dauer_s != null) return { saetze: vorgabe.length, dauer_s: vorgabe[0], pause_s: pause }
  return { saetze: vorgabe.length, wiederholungen: vorgabe[0], ...(new Set(vorgabe).size > 1 ? { wdh_saetze: vorgabe } : {}), pause_s: pause }
}
