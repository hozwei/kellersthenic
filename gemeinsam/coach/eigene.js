// Eigene Übungen der Benutzer (Anforderung A9) in derselben Form wie Ausführungen des Katalogs, gemeinsam für Server und
// App: Geräteprüfung (welche Funktionen nötig sind, an welchen Orten), Merkmale für den Coach und die Anzeige.
// Eigene Übungen haben keine fachlich geprüften Bereiche und keine Dosierung aus dem Katalog. Der Coach wählt sie deshalb
// nie selbst aus (waehlbar: false); sie kommen nur auf ausdrückliche Wahl in Vorlagen und freies Training. Für die
// frühere Belastung zählen sie mit den aus ihren Muskeln abgeleiteten Bereichen wie jede Katalogübung (Annahme, siehe
// katalog.js), ohne Muskeln vorsichtig in allen Bereichen.
import { coachMerkmale, BEREICHE } from './katalog.js'

/** Art der Arbeit (Schlüssel) → Wort im Stil des Katalogs, aus dem coachMerkmale die Klasse liest. */
export const ARTEN = { kraft: 'Kraft', kraftausdauer: 'Kraftausdauer', halten: 'Halteübung', beweglichkeit: 'Beweglichkeit', balance: 'Balance', ausdauer: 'Ausdauer' }
export const SEITEN = { beidseitig: 'Beidseitig', je_seite: 'Je Seite' }
export const ORTE = ['drinnen', 'draussen']

/** Gehaltene Geräte belasten den Griff mit (wie im Katalog), Hängegeräte ebenso. */
const HALTEN = new Set(['kurzhanteln', 'sz_hantel', 'langhantel_frei', 'kettlebell', 'hantelscheiben', 'medizinball'])
const HAENGEN = new Set(['klimmzugstange', 'niedrige_stange', 'reck', 'sprossenwand', 'holzgriffe', 'ringe', 'drehboard', 'giboard', 'giboard_duo'])

/**
 * Kompakte Zeile für bewerten() (geraete.js): eine Alternative mit allen gewählten Funktionen (leer = ohne Gerät),
 * Ortsstatus aus drinnen/draußen. An Orten mit Katalogbezug gilt keller = drinnen, garten = draußen.
 * e: {funktionen, orte}
 */
export function eigeneZeile(e) {
  const orte = e.orte?.length ? e.orte : ORTE
  const s = (o) => (orte.includes(o) ? 'Grundsätzlich möglich' : 'Nicht vorgesehen')
  return {
    liste: 'Auswahl', keller: s('drinnen'), garten: s('draussen'),
    ort_moeglich: orte.map(o => (o === 'drinnen' ? 'drinnen' : 'draußen')), alternativen: [[...new Set(e.funktionen || [])]], bank_zusatz: []
  }
}

/** Merkmale für den Coach (nur für die frühere Belastung; nie wählbar). e: Zeile mit daten, muskeln_primaer, muskeln_sekundaer, funktionen. */
export function eigeneMerkmale(e) {
  const d = e.daten || {}
  const f = e.funktionen || []
  const geraet = f.some(x => HAENGEN.has(x)) ? 'bar' : f.some(x => HALTEN.has(x)) ? 'kurzhanteln' : null
  const m = coachMerkmale({
    id: e.id, art: ARTEN[d.art] || 'Kraft', belastungsart: d.art === 'halten' ? 'Statisch' : 'Dynamisch', seite: SEITEN[d.seite] || null,
    muskeln: { primaer: e.muskeln_primaer || [], sekundaer: e.muskeln_sekundaer || [], stabilisierend: [] }, umgebung: { geraet },
    training: {}, verbindungen: [], sicherheit: {}, bouldern: {}
  })
  // Ohne Muskeln und ohne Gerät ist nichts bekannt: vorsichtig in allen Bereichen (wie eine unbekannte Katalog-ID).
  if (!m.bereiche.length) m.bereiche = [...BEREICHE]
  return { ...m, eigene: true, geprueft: false, schwerer: [], leichter: [] }
}

/** Anzeige in der App in der Form von fuerApp (server/module/offline.js); eigene: true, ohne Animation. */
export function eigeneFuerApp(e) {
  const d = e.daten || {}
  return {
    id: e.id, name: e.name, eigene: true, status: e.status, version: null,
    ordnung: { grund_id: null, grunduebung: null, variante: null, bereich: null },
    art: d.art ?? null, level: d.level ?? null, technik: d.technik ?? null, seite: SEITEN[d.seite] ?? null, aliase: d.aliase || [],
    muskeln: { primaer: e.muskeln_primaer || [], sekundaer: e.muskeln_sekundaer || [] }, funktionen: e.funktionen || [], orte: e.orte || [],
    voraussetzung: d.voraussetzung ?? null, umgebung: { platz: d.platz ?? null }, start: d.start ?? null,
    phasen: (d.phasen || []).map(p => ({ nr: p.nr, phase: p.phase, bewegung: p.bewegung ?? null, tempo: p.tempo ?? null, atmung: p.atmung ?? null })),
    dos: d.dos || [], donts: d.donts || [], stufen: d.stufen || [], wechselkriterium: d.wechselkriterium ?? null,
    sicherheit: { abbruch: d.abbruch ?? null, allgemein: null }, training: d.training ?? null
  }
}

/** Zeile der Übersicht (Liste, Auswahl im Training, Coach) einer eigenen Übung. */
export function eigeneUebersicht(e) {
  return {
    id: e.id, name: e.name, eigene: true, status: e.status, grund_id: null, grunduebung: null, variante: null, bereich: null,
    level: e.daten?.level ?? null, technik: e.daten?.technik ?? null, geraet: null, funktionen: e.funktionen?.length ? e.funktionen : ['ohne'], muskeln_primaer: e.muskeln_primaer || [], muskeln_sekundaer: e.muskeln_sekundaer || [],
    animation: null, liste: 'Auswahl', training: e.daten?.training ?? null, coach: eigeneMerkmale(e)
  }
}
