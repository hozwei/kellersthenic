// Ablauf einer laufenden Einheit, nur aus ihren Zeilen gerechnet: welcher Satz dran ist, wann die Pause endet, was schon fertig ist.
// Ohne Zustand und ohne Uhr: Nach einem Neustart, auf einem zweiten Gerät und nach einer Korrektur ergibt sich derselbe Stand.

export const SEITEN = ['links', 'rechts']
/** Seiten eines Satzes: bei „je Seite“ erst links, dann rechts, sonst eine ohne Angabe. */
export const seitenVon = (soll) => (soll?.seitenweise ? SEITEN : [null])
const RANG = { links: 1, rechts: 2 }
const ms = (zeit) => new Date(zeit).getTime()
/** Höchste Satznummer (Schema des Servers). */
export const SATZ_MAX = 100

/**
 * Sätze einer Übung nach Nummer: die geplanten und die erfassten (Lücken über dem Plan entstehen durch gelöschte Sätze und fehlen).
 * zeilen: [{id, daten: {nr, seite, …}}]. Ergebnis [{nr, geplant, zeilen, offen: [Seiten ohne Eintrag], fertig}].
 */
export function saetzeListe(soll, zeilen = []) {
  const je = new Map()
  for (const z of [...zeilen].sort((a, b) => (RANG[a.daten.seite] || 0) - (RANG[b.daten.seite] || 0) || (a.id < b.id ? -1 : 1))) je.set(z.daten.nr, [...(je.get(z.daten.nr) || []), z])
  const plan = soll?.saetze || 0, liste = []
  for (let nr = 1; nr <= Math.max(plan, 0, ...je.keys()); nr++) {
    const zs = je.get(nr) || []
    if (nr > plan && !zs.length) continue
    // Ein Eintrag ohne Seite gilt für beide (Übung war nicht „je Seite“ geplant oder wurde geändert).
    const offen = zs.length && (!soll?.seitenweise || zs.some(z => !z.daten.seite)) ? [] : seitenVon(soll).filter(s => !zs.some(z => (z.daten.seite ?? null) === s))
    liste.push({ nr, geplant: nr <= plan, zeilen: zs, offen, fertig: !offen.length })
  }
  return liste
}

/**
 * Stand einer Übung. art: 'ausgelassen'; 'satz' (nr und offene seiten; zusatz: über den Plan hinaus); 'antwort' (alle Sätze da, die
 * Antwort fehlt); 'fertig' (beantwortet, auch ohne einzelne Sätze). mehr: „Noch ein Satz“ ist gewählt.
 */
export function uebungStand({ soll, heute = null, zeilen = [], antwort = null, mehr = false }) {
  const liste = saetzeListe(soll, zeilen)
  if (heute?.ausgelassen) return { art: 'ausgelassen', liste }
  if (antwort && !mehr) return { art: 'fertig', liste, antwort }
  const offen = liste.find(s => !s.fertig)
  if (offen) return { art: 'satz', nr: offen.nr, seiten: offen.offen, zusatz: false, liste }
  const letzter = liste.at(-1)?.nr || 0
  if ((!liste.length || mehr) && letzter < SATZ_MAX) return { art: 'satz', nr: letzter + 1, seiten: seitenVon(soll), zusatz: liste.length > 0, liste }
  return { art: 'antwort', liste }
}

/**
 * Stand der ganzen Einheit. uebungen: Zeilen in ihrer Reihenfolge; saetze: Map Übung → Satzzeilen; antworten: Map Übung → Wert;
 * mehr: Kennung der Übung mit „Noch ein Satz“. Ergebnis {staende: Map, jetzt: Index der ersten offenen Übung oder -1, fertig: [Nummern]}.
 */
export function einheitStand(uebungen, saetze, antworten, mehr = null) {
  const staende = new Map(uebungen.map(u => [u.id, uebungStand({ soll: u.daten.soll, heute: u.daten.heute, zeilen: saetze.get(u.id), antwort: antworten.get(u.id) || null, mehr: mehr === u.id })]))
  const zu = (u) => ['fertig', 'ausgelassen'].includes(staende.get(u.id).art)
  return { staende, jetzt: uebungen.findIndex(u => !zu(u)), fertig: uebungen.flatMap((u, i) => (zu(u) ? [i + 1] : [])) }
}

/**
 * Pause nach dem zuletzt erfassten Satz der Einheit: {satz, uebung, nr, ab (ms), dauer (s) oder null ohne Vorgabe}; null ohne Satz.
 * Nach einem Satz, dem noch eine Seite fehlt, gibt es keine Pause.
 */
export function pauseVon(uebungen, saetze) {
  let letzter = null
  for (const u of uebungen) for (const z of saetze.get(u.id) || []) {
    if (z.daten.erledigt_am && (!letzter || ms(z.daten.erledigt_am) > ms(letzter.z.daten.erledigt_am))) letzter = { u, z }
  }
  if (!letzter) return null
  const { u, z } = letzter
  if (saetzeListe(u.daten.soll, saetze.get(u.id)).find(s => s.nr === z.daten.nr)?.fertig === false) return null
  return { satz: z.id, uebung: u.id, nr: z.daten.nr, ab: ms(z.daten.erledigt_am), dauer: Number.isInteger(u.daten.soll?.pause_s) ? u.daten.soll.pause_s : null }
}

/** Steht eine Zeit in Minuten im Feld (ab zwei, wenn der Plan volle nennt) oder in Sekunden? vorgabe: Sekunden, die am Anfang darin stehen. */
export const zeitInMinuten = (soll, vorgabe) => (vorgabe ?? 0) >= 120 && (soll?.dauer_s ?? 0) % 60 === 0

/** So lange nach dem letzten Eintrag endet eine Einheit noch „jetzt“; liegt er länger zurück, war sie mit ihm zu Ende. */
export const ENDE_FRIST_MS = 30 * 60_000
/** Passendes Ende (ms) für eine Einheit, die jetzt beendet wird. eintraege: Zeiten ihrer Sätze und Antworten. */
export function passendesEnde(beginn, eintraege, jetzt) {
  const letzter = Math.max(ms(beginn), ...eintraege.filter(Boolean).map(z => Math.min(ms(z), jetzt)))
  return jetzt - letzter > ENDE_FRIST_MS ? letzter : Math.max(letzter, jetzt)
}

/**
 * Vorgabe für einen Satz: Wiederholungen und Haltezeit aus dem Plan, das Gewicht aus dem vorigen Satz derselben Seite (heute
 * angepasst), sonst aus dem Plan. Ohne Plan gelten die Werte des vorigen Satzes.
 */
export function satzVorgabe(soll, zeilen = [], nr = 1, seite = null) {
  const s = soll || {}
  const vorher = zeilen.filter(z => z.daten.nr < nr && (seite === null || !z.daten.seite || z.daten.seite === seite)).sort((a, b) => b.daten.nr - a.daten.nr)[0]?.daten
  const zahl = (x) => (x === null || x === undefined || x === '' ? null : Number(x))
  return {
    wiederholungen: s.intervall ? s.intervall.haenge ?? null : zahl(s.wdh_saetze?.[nr - 1] ?? s.wiederholungen ?? (s.dauer_s == null ? vorher?.wiederholungen : null)),
    dauer_s: zahl(s.dauer_s ?? (s.wiederholungen == null && !s.wdh_saetze?.length ? vorher?.dauer_s : null)),
    last_kg: zahl(vorher?.last_kg ?? s.last_kg)
  }
}
