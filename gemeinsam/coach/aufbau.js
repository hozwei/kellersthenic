// Aufbau der Einheit (Fachkonzept 1.8: 06_Einheit Abschnitt 1, 10_Belastung_und_Abwechslung Abschnitt 4, 07_Entwicklung):
// Bewegungsmuster statt einzelner Grundübungen, Stammübungen mit planvollem Wechsel, Zielniveau, neue Übungen, Reihenfolge.
// Reine Funktionen: gleiche Eingaben ergeben dieselbe Einheit, kein Zufall, keine Uhr.
import { REGELN } from './belastung.js'
import { ERGAENZUNGEN, GRUNDBEWEGUNGEN } from './muster.js'
import { datumPlus, ms } from './zeit.js'

const A = REGELN.aufbau
const W = REGELN.abwechslung
const BESTAETIGT = ['erledigt', 'zu_einfach']

/** Wert einer Stufentabelle [[ab, wert], …] (aufsteigend) für t. */
export const stufenwert = (tabelle, t) => tabelle.reduce((w, [ab, wert]) => (t >= ab ? wert : w), tabelle[0][1])

/** Fester Teil einer Einheit in Minuten (Aufwärmen, Aufbau, Ausklang) nach der verfügbaren Zeit; ohne Angabe der volle Wert. */
export const festerTeil = (minuten) => stufenwert(A.fester_teil_minuten, Number.isFinite(minuten) ? minuten : Infinity)
/** Höchstzahl der Übungen nach der verfügbaren Zeit. */
export const bloeckeMax = (minuten) => stufenwert(A.bloecke_max, Number.isFinite(minuten) ? minuten : 0)

/** Dauer einer ganzen Einheit aus der Arbeitszeit (Blöcke und Wechsel): der kleinste feste Teil, der zur Summe passt. */
export function mitFestemTeil(arbeit) {
  for (const [ab, fix] of A.fester_teil_minuten) {
    const naechste = A.fester_teil_minuten.find(([x]) => x > ab)
    if (!naechste || arbeit + fix < naechste[0]) return { minuten: arbeit + fix, fix }
  }
  return { minuten: arbeit, fix: 0 }
}

/**
 * Zielniveau (Level 1 bis 4 des Katalogs) für neue Übungen eines Musters: Ausgangswert aus der Erfahrung, danach aus dem Verlauf.
 * Zweimal „Zu einfach“ in der normalen Vorgabe hebt um eins, eine bestätigte schwerere Übung hebt auf ihr Level, „Zu schwer“
 * schon in der leichten Stufe oder zweimal nacheinander in der normalen senkt unter ihr Level. termine: [{level, stufe, antwort}] chronologisch.
 */
export function zielniveau(termine, erfahrung) {
  const je = W.niveau_je_erfahrung
  let ziel = je[erfahrung] ?? je.neu
  let einfach = 0, schwer = 0
  for (const t of termine) {
    const level = t.level ?? ziel
    const leicht = t.stufe === 'leicht'
    if (t.antwort === 'zu_schwer') {
      einfach = 0
      if (leicht || ++schwer >= 2) { ziel = Math.max(1, Math.min(ziel, level - 1)); schwer = 0 }
      continue
    }
    if (t.antwort) schwer = 0
    if (t.antwort === 'zu_einfach' && !leicht && level >= ziel) {
      ziel = Math.max(ziel, level)
      if (++einfach >= 2) { ziel = Math.min(4, ziel + 1); einfach = 0 }
    } else if (t.antwort === 'erledigt' && !leicht) {
      einfach = 0
      ziel = Math.max(ziel, Math.min(4, level))
    }
  }
  return ziel
}

/** Ab wie vielen bestätigten Terminen eine Stammübung Platz für die nächste macht. */
export const terminBisWechsel = (erfahrung) => W.stammuebung_bestaetigte_termine_bis_zum_wechsel[erfahrung] ?? W.stammuebung_bestaetigte_termine_bis_zum_wechsel.neu

/**
 * Laufender Abschnitt einer Ausführung: aufeinanderfolgende Termine ohne Lücke von mehr als stammuebung_tage.
 * termine: [{tag, antwort, start}] chronologisch. Ergebnis {aktiv, bestaetigt (verschiedene Tage), letzter} oder null ohne Termin.
 */
export function abschnittVon(termine, heute) {
  if (!termine?.length) return null
  const lang = W.stammuebung_tage
  let i = termine.length - 1
  while (i > 0 && datumPlus(termine[i - 1].tag, lang) >= termine[i].tag) i--
  const lauf = termine.slice(i)
  return {
    aktiv: datumPlus(termine.at(-1).tag, lang) >= heute,
    bestaetigt: new Set(lauf.filter(x => BESTAETIGT.includes(x.antwort)).map(x => x.tag)).size,
    letzter: ms(termine.at(-1).start)
  }
}

/** Wie viele Stammübungen ein Muster gerade verträgt: eine, bei häufigem Training zwei (dann wechseln sie sich ab). */
export function stammPlaetze({ tage7 = 0, tage14 = 0 }) {
  const z = W.zweite_stammuebung_ab_arbeitstagen
  return tage7 >= z.in_7_tagen || tage14 >= z.in_14_tagen ? W.stammuebungen_je_muster_max : 1
}

/**
 * Reihenfolge der Muster für ein Ziel (06 Abschnitt 1, Schritt 3 und 4): Zielbezug, dann die wenigsten Arbeitstage in sieben
 * Tagen, dann am längsten nicht dran, dann die feste Reihenfolge. gruppen: [{id, rang, tage7, zuletzt}] mit rang = Zielbezug
 * (0 zuerst). Gleichstand am Ende nach der Kennung.
 */
const FEST = [...GRUNDBEWEGUNGEN, ...ERGAENZUNGEN]
const fest = (id) => { const i = FEST.indexOf(id); return i < 0 ? FEST.length : i }
export const musterOrdnen = (gruppen) => [...gruppen].sort((a, b) =>
  a.rang - b.rang || a.tage7 - b.tage7 || (a.zuletzt ?? -Infinity) - (b.zuletzt ?? -Infinity) || fest(a.id) - fest(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

/**
 * Neue Übungen eines Musters nach Eignung (10 Abschnitt 4). kandidaten: [{u, linie}], k: {ziel (Niveau), linien (Set der schon
 * vertretenen Linien), nachfolger (Set), getauscht (Map id → Zahl), zurueck (Set der Grundübungen einer früheren Vorbereitung),
 * familien (Map grund_id → Starts), zuletzt (Map id → ms), geraete (Set der Geräte dieser Einheit), last (Übungen mit
 * verstellbarem Gewicht bevorzugen), hoch (Stufe hoch bevorzugen)}.
 * Ein weit entferntes Niveau zählt vor der Linie: Wer beginnt, bekommt keine schwere Übung, nur weil sie eine andere Richtung hat.
 */
export function neuOrdnen(kandidaten, k) {
  const wert = ({ u, linie }) => {
    const level = u.level ?? k.ziel
    const abstand = Math.abs(level - k.ziel) + (level > k.ziel ? 0.5 : 0)
    return [
      k.zurueck?.has(u.grund_id || u.id) ? 1 : 0,
      Math.min(3, k.getauscht?.get(u.id) ?? 0),
      abstand > 1 ? 1 : 0,
      k.linien?.has(linie) ? 1 : 0,
      k.nachfolger?.has(u.id) ? 0 : 1,
      abstand,
      k.last && !u.coach?.lastbar ? 1 : 0,
      k.hoch && !u.coach?.dosierung?.stufen?.hoch ? 1 : 0,
      k.familien?.get(u.grund_id || u.id) ?? 0,
      k.zuletzt?.get(u.id) ?? 0,
      !k.geraete?.size || k.geraete.has(u.coach?.geraet ?? null) ? 0 : 1
    ]
  }
  // Bei Gleichstand die Grundübung mit der kleineren Nummer, dann die beständige Kennung: kein Würfeln beim erneuten Öffnen.
  return kandidaten.map(x => ({ x, w: wert(x), f: x.u.grund_id || '', id: x.u.id })).sort((a, b) => {
    for (let i = 0; i < a.w.length; i++) if (a.w[i] !== b.w[i]) return a.w[i] - b.w[i]
    return a.f < b.f ? -1 : a.f > b.f ? 1 : a.id < b.id ? -1 : 1
  }).map(y => y.x)
}

/** Platz eines Blocks in der Einheit (JSON aufbau.reihenfolge_in_der_einheit): Frisches und Großes zuerst, Ruhiges am Ende. */
export function platz(b, hauptziel) {
  const m = b.muster
  if (m.startsWith('mobil_')) return hauptziel === 'beweglichkeit' ? 0 : 9
  if (m === 'ausdauer') return hauptziel === 'ausdauer' ? 0 : 8
  if (m === 'balance') return 1
  if (m === 'sprung') return 2
  if (m === 'griff') return 3
  if (m === 'kraftausdauer') return 7
  if (m === 'rumpf') return 5
  return b.grund ? 4 : 6
}
/** Blöcke in die Reihenfolge der Einheit bringen; bei gleichem Platz bleibt die Reihenfolge der Auswahl, Neues nach Vertrautem. */
export const einheitOrdnen = (bloecke, hauptziel) => bloecke.map((b, i) => ({ b, i })).sort((x, y) =>
  platz(x.b, hauptziel) - platz(y.b, hauptziel) || Number(x.b.rolle === 'neu') - Number(y.b.rolle === 'neu') || x.i - y.i).map(x => x.b)

/** Ist zwischen zwei Mustern im selben Bereich eine gemeinsame Einheit vorgesehen (JSON umfang.kombinationen)? */
export const kombinierbar = (bereich, a, b, minuten) => REGELN.umfang.kombinationen.some(k =>
  k.bereich === bereich && k.muster.includes(a) && k.muster.includes(b) && a !== b && minuten >= k.ab_minuten)
