// Gerätefunktionen, Gerätetypen und die Regel, welche Funktionen eine Ausführung des Katalogs braucht (gemeinsam für Server
// und Browser; der Coach nutzt die persönliche Geräteauswahl als feste Grenze).
// Grundlage: Trainingsalgorithmus/02_Katalogregeln.json (Entwurf 1.2) und Begriffe.json, verallgemeinert für jede
// Installation: Eine Funktion ist etwas, das ein Gerät kann (Kabelzug oben, Trainingsbank, Klimmzugstange). Ein Gerät
// der Installation bietet eine oder mehrere Funktionen an einem Ort. Eine Ausführung braucht alle Funktionen einer
// ihrer Alternativen. Unbekannte Werte führen zu „Zuordnung offen“, nie zu einer stillen Freigabe.

/** @type {Record<string, {name: string, bereich: string}>} */
export const FUNKTIONEN = {
  wand: { name: 'Freie Wand', bereich: 'koerper' },
  kurzhanteln: { name: 'Kurzhanteln', bereich: 'gewichte' },
  sz_hantel: { name: 'SZ-Hantel', bereich: 'gewichte' },
  langhantel_frei: { name: 'Freie Langhantel', bereich: 'gewichte' },
  kettlebell: { name: 'Kettlebell', bereich: 'gewichte' },
  hantelscheiben: { name: 'Hantelscheiben als eigenes Gerät', bereich: 'gewichte' },
  medizinball: { name: 'Trainingsball', bereich: 'gewichte' },
  gefuehrte_stange: { name: 'Geführte Langhantel (Multipresse)', bereich: 'station' },
  butterfly: { name: 'Butterfly', bereich: 'station' },
  kabel_oben: { name: 'Oberer Kabelzug', bereich: 'station' },
  kabel_unten: { name: 'Unterer Kabelzug', bereich: 'station' },
  zugstange_kabel: { name: 'Lange Zugstange am Kabelzug', bereich: 'station' },
  aufnahme_langhantel: { name: 'Aufnahme für die freie Langhantel an der Station', bereich: 'station' },
  station_dipgriffe: { name: 'Dip- und Liegestützgriffe der Station', bereich: 'station' },
  bank: { name: 'Trainingsbank', bereich: 'station' },
  bank_curlpult: { name: 'Curlpult der Bank', bereich: 'station' },
  bank_beinmodul: { name: 'Beinmodul der Bank (Fußgewichte)', bereich: 'station' },
  crosstrainer: { name: 'Crosstrainer', bereich: 'ausdauer' },
  rudergeraet: { name: 'Rudergerät', bereich: 'ausdauer' },
  klimmzugstange: { name: 'Klimmzugstange', bereich: 'haengen' },
  niedrige_stange: { name: 'Niedrige feste Querstange', bereich: 'haengen' },
  reck: { name: 'Reck einer Outdoor-Anlage', bereich: 'haengen' },
  sprossenwand: { name: 'Sprossenwand', bereich: 'haengen' },
  holzgriffe: { name: 'Hängende Holzgriffe', bereich: 'haengen' },
  ringe: { name: 'Turnringe', bereich: 'haengen' },
  drehboard: { name: 'Hangboard (drehbar)', bereich: 'haengen' },
  dipbarren: { name: 'Dip-Barren', bereich: 'haengen' },
  parallettes: { name: 'Parallettes', bereich: 'haengen' },
  baender: { name: 'Widerstandsbänder', bereich: 'weitere' },
  giboard: { name: 'GIBOARD mit einem Band', bereich: 'weitere' },
  giboard_duo: { name: 'GIBOARD Duo mit zwei Bändern', bereich: 'weitere' },
  sprungbox: { name: 'Sprungbox', bereich: 'weitere' },
  stufe: { name: 'Feste Stufe', bereich: 'weitere' },
  tisch_kante: { name: 'Stabile Kante oder Tisch', bereich: 'weitere' },
  gleitscheiben: { name: 'Gleitscheiben', bereich: 'weitere' },
  gymnastikstab: { name: 'Gymnastikstab', bereich: 'weitere' }
}

/** Gerätetypen für den Bestand: Vorschlag der Funktionen beim Anlegen. Der Admin kann jede Funktion an- oder abwählen. */
export const TYPEN = {
  kurzhanteln: { name: 'Kurzhanteln', funktionen: ['kurzhanteln'] },
  sz_hantel: { name: 'SZ-Hantel', funktionen: ['sz_hantel'] },
  langhantel_frei: { name: 'Freie Langhantel', funktionen: ['langhantel_frei'] },
  kettlebell: { name: 'Kettlebell', funktionen: ['kettlebell'] },
  scheiben: { name: 'Hantelscheiben', funktionen: ['hantelscheiben'] },
  maxxus_81: { name: 'Kraftstation', funktionen: ['gefuehrte_stange', 'butterfly', 'kabel_oben', 'kabel_unten', 'klimmzugstange', 'bank', 'bank_curlpult', 'bank_beinmodul'] },
  bank: { name: 'Trainingsbank', funktionen: ['bank'] },
  crosstrainer: { name: 'Crosstrainer', funktionen: ['crosstrainer'] },
  rudergeraet: { name: 'Rudergerät', funktionen: ['rudergeraet'] },
  klimmzugstange: { name: 'Klimmzugstange', funktionen: ['klimmzugstange'] },
  sprossenwand: { name: 'Sprossenwand', funktionen: ['sprossenwand', 'klimmzugstange', 'holzgriffe'] },
  ringe: { name: 'Turnringe', funktionen: ['ringe'] },
  drehboard: { name: 'Hangboard', funktionen: ['drehboard'] },
  dipbarren: { name: 'Dip-Barren', funktionen: ['dipbarren'] },
  parallettes: { name: 'Parallettes', funktionen: ['parallettes'] },
  tolymp: { name: 'Outdoor-Anlage mit Reck', funktionen: ['reck', 'klimmzugstange', 'niedrige_stange', 'dipbarren', 'sprossenwand'] },
  baender: { name: 'Widerstandsbänder', funktionen: ['baender'] },
  giboard: { name: 'GIBOARD', funktionen: ['giboard'] },
  wand: { name: 'Freie Wand', funktionen: ['wand'] },
  stufe: { name: 'Feste Stufe', funktionen: ['stufe'] },
  tisch: { name: 'Stabile Kante oder Tisch', funktionen: ['tisch_kante'] },
  niedrige_stange: { name: 'Niedrige feste Querstange', funktionen: ['niedrige_stange'] },
  medizinball: { name: 'Trainingsball', funktionen: ['medizinball'] },
  sprungbox: { name: 'Sprungbox', funktionen: ['sprungbox'] },
  gleitscheiben: { name: 'Gleitscheiben', funktionen: ['gleitscheiben'] },
  gymnastikstab: { name: 'Gymnastikstab', funktionen: ['gymnastikstab'] },
  sonstiges: { name: 'Sonstiges Gerät', funktionen: [] }
}

const UEBERALL = ['drinnen', 'draussen'], DRINNEN = ['drinnen'], DRAUSSEN = ['draussen']
/**
 * Standardbestand: Jeder Ort beginnt mit allen Geräten, zu denen der Katalog dort Übungen hat, damit alle ohne Vorarbeit
 * des Admins auswählen können. Jede Funktion steht genau einmal (Bank und Klimmzugstange deshalb nicht noch einmal bei der
 * Kraftstation). Ausgewählt ist nichts; der Admin kann löschen, sperren und ergänzen. Die Reihenfolge gilt in der App.
 * @type {{typ: string, name: string, funktionen: string[], lage: string[]}[]}
 */
export const STANDARDGERAETE = [
  { typ: 'kurzhanteln', name: 'Kurzhanteln', funktionen: ['kurzhanteln'], lage: UEBERALL },
  { typ: 'kettlebell', name: 'Kettlebell', funktionen: ['kettlebell'], lage: DRINNEN },
  { typ: 'sz_hantel', name: 'SZ-Hantel', funktionen: ['sz_hantel'], lage: UEBERALL },
  { typ: 'langhantel_frei', name: 'Freie Langhantel', funktionen: ['langhantel_frei'], lage: DRAUSSEN },
  { typ: 'scheiben', name: 'Hantelscheiben als eigenes Gerät', funktionen: ['hantelscheiben'], lage: DRINNEN },
  { typ: 'medizinball', name: 'Trainingsball', funktionen: ['medizinball'], lage: UEBERALL },
  { typ: 'bank', name: 'Trainingsbank', funktionen: ['bank', 'bank_curlpult', 'bank_beinmodul'], lage: DRINNEN },
  { typ: 'bank', name: 'Trainingsbank', funktionen: ['bank'], lage: DRAUSSEN },
  { typ: 'maxxus_81', name: 'Kraftstation', funktionen: ['gefuehrte_stange', 'butterfly', 'kabel_oben', 'kabel_unten', 'zugstange_kabel'], lage: DRINNEN },
  { typ: 'klimmzugstange', name: 'Klimmzugstange', funktionen: ['klimmzugstange'], lage: UEBERALL },
  { typ: 'niedrige_stange', name: 'Niedrige feste Querstange', funktionen: ['niedrige_stange'], lage: UEBERALL },
  { typ: 'tolymp', name: 'Reck einer Outdoor-Anlage', funktionen: ['reck'], lage: DRAUSSEN },
  { typ: 'sprossenwand', name: 'Sprossenwand', funktionen: ['sprossenwand', 'holzgriffe'], lage: DRINNEN },
  { typ: 'sprossenwand', name: 'Sprossenwand', funktionen: ['sprossenwand'], lage: DRAUSSEN },
  { typ: 'ringe', name: 'Turnringe', funktionen: ['ringe'], lage: UEBERALL },
  { typ: 'drehboard', name: 'Hangboard', funktionen: ['drehboard'], lage: DRINNEN },
  { typ: 'dipbarren', name: 'Dip-Barren', funktionen: ['dipbarren'], lage: UEBERALL },
  { typ: 'parallettes', name: 'Parallettes', funktionen: ['parallettes'], lage: UEBERALL },
  { typ: 'crosstrainer', name: 'Crosstrainer', funktionen: ['crosstrainer'], lage: DRINNEN },
  { typ: 'rudergeraet', name: 'Rudergerät', funktionen: ['rudergeraet'], lage: DRINNEN },
  { typ: 'baender', name: 'Widerstandsbänder', funktionen: ['baender'], lage: UEBERALL },
  { typ: 'giboard', name: 'GIBOARD', funktionen: ['giboard'], lage: UEBERALL },
  { typ: 'sprungbox', name: 'Sprungbox', funktionen: ['sprungbox'], lage: DRAUSSEN },
  { typ: 'gleitscheiben', name: 'Gleitscheiben', funktionen: ['gleitscheiben'], lage: UEBERALL },
  { typ: 'gymnastikstab', name: 'Gymnastikstab', funktionen: ['gymnastikstab'], lage: UEBERALL },
  { typ: 'wand', name: 'Freie Wand', funktionen: ['wand'], lage: UEBERALL },
  { typ: 'stufe', name: 'Feste Stufe', funktionen: ['stufe'], lage: UEBERALL }
]

const STATION = {
  'Geführte Langhantel': ['gefuehrte_stange'],
  'Geführte Stange als Fixpunkt': ['gefuehrte_stange'],
  Butterfly: ['butterfly'],
  'Oberer Seilzug': ['kabel_oben'],
  'Unterer Seilzug': ['kabel_unten'],
  'Beinmodul der Bank': ['bank', 'bank_beinmodul'],
  'Curlpult der Bank': ['bank', 'bank_curlpult'],
  'Fester Klimmzugrahmen': ['klimmzugstange'],
  'Dip- und Liegestützgriffe': ['station_dipgriffe'],
  'Schwenkaufnahme 41': ['aufnahme_langhantel', 'langhantel_frei']
}
const CURLPULT_GRIFF = {
  'Freie SZ-Hantel': ['sz_hantel'],
  'ATIVAFIT-Kurzhantel': ['kurzhanteln'],
  'MAXXUS · Zugstange 48': ['kabel_unten', 'zugstange_kabel']
}
const SPROSSEN = {
  Sprossenwand: ['sprossenwand'], Deckenleiter: ['sprossenwand'],
  'Klimmzugstange am freien Ende': ['klimmzugstange'], 'Hängende Holzgriffe': ['holzgriffe']
}
const BANDANKER = {
  Sprossenwand: [['sprossenwand'], ['reck']],
  'Deckenleiter, Sprosse über den Ringen': [['sprossenwand']],
  Klimmzugstange: [['klimmzugstange']],
  'Turnringe, beide Gurte': [['ringe']],
  'Dip-Barren': [['dipbarren']],
  'TOLYMP-Reck': [['reck']],
  Füße: [[]], Hände: [[]]
}
/** Gerätewert → Alternativen. Ein leeres Array in einer Alternative heißt: nur der eigene Körper. */
const GERAET = {
  none: [[]], mark: [[]],
  kurzhanteln: [['kurzhanteln']], load: [['kurzhanteln']], sz_hantel: [['sz_hantel']], kettlebell: [['kettlebell']],
  langhantel_frei: [['langhantel_frei']], scheiben: [['hantelscheiben']], ball: [['medizinball']],
  crosstrainer: [['crosstrainer']], rudergeraet: [['rudergeraet']],
  ringe: [['ringe']], drehboard: [['drehboard']], dipbarren: [['dipbarren']], parallel: [['dipbarren']],
  parallettes: [['parallettes']], bars: [['parallettes']], tolymp: [['reck']],
  bar: [['klimmzugstange']], lowbar: [['niedrige_stange']], anchor: [['sprossenwand'], ['reck']], grip: [['sprossenwand'], ['reck']],
  giboard_1: [['giboard']], giboard_2: [['giboard_duo']], bench: [['bank']],
  wall: [['wand']], towelwall: [['wand']], walltowel: [['wand']],
  box: [['sprungbox']], step: [['stufe']], table: [['tisch_kante']], edge: [['tisch_kante']],
  slide: [['gleitscheiben']], rod: [['gymnastikstab']], stick: [['gymnastikstab']]
}

// Zusätzliche Funktionen für Ausführungen mit mehreren Geräten. Die Kennungen bleiben
// auch bei umbenannten Übungen und übersetzten Beschreibungen gleich.
const MIT_STUFE = new Set(['UEB-000086', 'UEB-000087', 'UEB-000090', 'UEB-000511', 'UEB-000524', 'UEB-000525', 'UEB-000526', 'UEB-000527', 'UEB-000543', 'UEB-000546', 'UEB-000591', 'UEB-000746', 'UEB-000781', 'UEB-000804', 'UEB-000805', 'UEB-000807', 'UEB-000808', 'UEB-001304'])
const MIT_ZUGSTANGE = new Set(['UEB-000299', 'UEB-000325', 'UEB-000326', 'UEB-000327', 'UEB-000329', 'UEB-000330', 'UEB-000333', 'UEB-000334', 'UEB-000358'])

const kreuz = (a, b) => a.flatMap(x => b.map(y => [...new Set([...x, ...y])]))

/**
 * Welche Funktionen braucht eine Ausführung? Ergebnis: Liste von Alternativen (jede eine Liste von Funktionen, alle nötig)
 * oder null, wenn ein Wert unbekannt ist (Zuordnung offen). `bank` und `bank_curlpult` aus der Bankangabe stehen
 * getrennt in `bankZusatz`, weil sie an Orten mit Katalogbezug „garten“ nicht gelten (dort beschreibt der Ortstext die Unterlage).
 * @param {any} e Ausführung aus Katalog.json
 * @returns {{alternativen: string[][] | null, bankZusatz: string[]}}
 */
export function anforderungen(e) {
  const u = e.umgebung || {}
  let alt
  if (u.geraet === 'maxxus_81') {
    const st = u.kraftstation?.station
    alt = STATION[st] ? [STATION[st]] : null
    if (alt && st === 'Curlpult der Bank') {
      const g = CURLPULT_GRIFF[u.kraftstation?.griff]
      alt = g ? [[...alt[0], ...g]] : null
    }
  } else if (u.geraet === 'sprossenwand') {
    const st = u.sprossenwand?.station
    alt = st == null ? [['sprossenwand']] : (SPROSSEN[st] ? [SPROSSEN[st]] : null)
  } else if (u.geraet === 'baender') {
    const anker = u.band?.anker
    const a = anker == null ? [[]] : BANDANKER[anker]
    alt = a ? kreuz([['baender']], a) : null
  } else {
    alt = GERAET[u.geraet] ?? null
  }
  if (alt && MIT_STUFE.has(e.id)) alt = kreuz(alt, [['stufe']])
  if (alt && MIT_ZUGSTANGE.has(e.id)) alt = kreuz(alt, [['zugstange_kabel']])
  const bankZusatz = []
  if (u.bank && u.bank.stufe !== undefined && u.bank.stufe !== null) bankZusatz.push('bank')
  if (u.bank?.curlpult === true) bankZusatz.push('bank', 'bank_curlpult')
  if (alt) for (const a of alt) for (const f of a) if (!FUNKTIONEN[f]) alt = null
  return { alternativen: alt, bankZusatz: [...new Set(bankZusatz)] }
}

/** Ortsstatus des Katalogs → Ergebnis. Gilt nur an Orten mit Katalogbezug (keller, garten). */
const ORTSSTATUS = {
  Gesperrt: 'gesperrt_am_ort', 'Nicht vorgesehen': 'gesperrt_am_ort',
  'Gerät fehlt': 'nicht_verfuegbar', 'Zwei Bänder fehlen': 'nicht_verfuegbar',
  'Grundsätzlich möglich': 'weiter', 'Aufbau prüfen': 'aufbau'
}
/** Was am beschriebenen Keller und Garten des Katalogs nicht steht. Ihr „Gerät fehlt“ heißt bei diesen Geräten nur das; hat der Ort
 * der Installation das Gerät im Bestand, entscheiden Bestand und Auswahl. Bei allen anderen Geräten bleibt die Angabe bestehen
 * (dort fehlt z. B. eine Ablage mit Sicherung). */
const NICHT_AM_KATALOGORT = {
  keller: ['tisch_kante', 'stufe', 'sprungbox', 'medizinball', 'gleitscheiben', 'gymnastikstab', 'niedrige_stange', 'zugstange_kabel'],
  garten: ['tisch_kante', 'stufe', 'sprungbox', 'medizinball', 'gymnastikstab', 'bank', 'parallettes']
}
/** Ergebnisse vom günstigsten zum ungünstigsten. Unter mehreren Aufbauten und mehreren Orten gilt das günstigste.
 * Geprüft wird in der Reihenfolge von `vorrang` der Katalogregeln (Liste, Ort, Bestand, Zuordnung, Auswahl). */
export const STATUS = ['verfuegbar', 'nicht_gewaehlt', 'nicht_verfuegbar', 'gesperrt_am_ort', 'zuordnung_offen', 'nicht_in_auswahl']

/**
 * Status einer Ausführung an einem Ort für eine Person.
 * @param {{liste: string, keller: string, garten: string, ort_moeglich: string[]|null, alternativen: string[][]|null, bank_zusatz: string[]}} u kompakte Zeile
 * @param {{katalog_ort: string|null, art: string}} ort
 * @param {Map<string, {bestand: boolean, gesperrt: boolean, gewaehlt: boolean}>} funktionen Funktionen an diesem Ort
 * @returns {{status: string, aufbau: boolean, fehlt?: string[]}}
 */
export function bewerten(u, ort, funktionen) {
  if (u.liste !== 'Auswahl') return { status: 'nicht_in_auswahl', aufbau: false }
  let aufbau = false
  if (ort.katalog_ort) {
    const s = ORTSSTATUS[u[ort.katalog_ort]]
    if (!s) return { status: 'zuordnung_offen', aufbau: false }
    const nurGeraet = s === 'nicht_verfuegbar' && u.alternativen?.some(a => a.some(f => NICHT_AM_KATALOGORT[ort.katalog_ort].includes(f)))
    if (s !== 'weiter' && s !== 'aufbau' && !nurGeraet) return { status: s, aufbau: false }
    aufbau = s === 'aufbau'
  } else if (u.ort_moeglich?.length) {
    const passt = u.ort_moeglich.some(o => ort.art === 'drinnen' ? o === 'drinnen' : o.startsWith('draußen'))
    if (!passt) return { status: 'gesperrt_am_ort', aufbau: false }
  }
  if (!u.alternativen) return { status: 'zuordnung_offen', aufbau }
  const zusatz = ort.katalog_ort === 'garten' ? [] : u.bank_zusatz
  let best = null
  for (const a of u.alternativen) {
    const noetig = [...new Set([...a, ...zusatz])]
    const ohneBestand = noetig.filter(f => !funktionen.get(f)?.bestand)
    const gesperrt = noetig.filter(f => funktionen.get(f)?.bestand && funktionen.get(f).gesperrt)
    const ungewaehlt = noetig.filter(f => funktionen.get(f)?.bestand && !funktionen.get(f).gesperrt && !funktionen.get(f).gewaehlt)
    const r = ohneBestand.length || gesperrt.length ? { status: 'nicht_verfuegbar', aufbau, fehlt: [...ohneBestand, ...gesperrt] }
      : ungewaehlt.length ? { status: 'nicht_gewaehlt', aufbau, fehlt: ungewaehlt }
        : { status: 'verfuegbar', aufbau }
    if (!best || STATUS.indexOf(r.status) < STATUS.indexOf(best.status) ||
        (r.status === best.status && (r.fehlt?.length ?? 0) < (best.fehlt?.length ?? 0))) best = r
    if (best.status === 'verfuegbar') break
  }
  return best
}
