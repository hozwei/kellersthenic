// Bewegungsmuster (Fachkonzept 06_Einheit Abschnitt 1, 10_Belastung_und_Abwechslung Abschnitt 5): fasst die Grundübungen des
// Katalogs zu Grundbewegungen zusammen. Eine Einheit soll Beine, Hüfte, Drücken, Ziehen und Rumpf sinnvoll mischen; darüber
// hinaus gibt es Ergänzungen (kleine Muskeln), Ausdauer, Gleichgewicht, Sprünge und Beweglichkeit nach Körperregion.
// Die Linie unterscheidet innerhalb eines Musters verschiedene Richtungen (waagerecht und senkrecht drücken, beugen und
// halten): Zwei vertraute Übungen eines Musters sollen möglichst aus verschiedenen Linien kommen.

/** Grundbewegungen für „Allgemein kräftiger werden“ (06_Einheit, Tabelle in Abschnitt 1) in fester Reihenfolge bei Gleichstand. */
export const GRUNDBEWEGUNGEN = ['knie', 'druck', 'zug', 'huefte', 'rumpf']
/** Kleine Muskelgruppen und haltende Arbeit als Ergänzung nach den Grundbewegungen, in fester Reihenfolge bei Gleichstand. */
export const ERGAENZUNGEN = ['schulter', 'rotatoren', 'arme_beugen', 'arme_strecken', 'huefte_seite', 'waden', 'plus_druck', 'plus_zug', 'plus_knie', 'plus_huefte', 'plus_rumpf',
  'schienbein', 'unterarm', 'griff', 'nacken', 'klettern']

/** Grundübung (Nummer) → [Muster, Linie]. Alle Grundübungen des Katalogs; ein Test prüft die Vollständigkeit. */
const TABELLE = {
  '001': ['knie', 'beidbeinig'], '002': ['knie', 'einbeinig'], '003': ['knie', 'einbeinig'], '004': ['knie', 'beidbeinig'], '010': ['knie', 'strecken'],
  '005': ['huefte', 'beugen'], '006': ['huefte', 'beugen'], '007': ['huefte', 'strecken'], '011': ['huefte', 'beinbeugen'], '086': ['huefte', 'beugen'],
  '008': ['huefte_seite', 'strecken'], '009': ['huefte_seite', 'spreizen'], '089': ['huefte_seite', 'schliessen'],
  '012': ['waden', 'heben'], '013': ['schienbein', 'heben'],
  '014': ['druck', 'waagerecht'], '016': ['druck', 'stuetz'], '017': ['druck', 'waagerecht'], '015': ['druck', 'senkrecht'], '019': ['druck', 'senkrecht'],
  '059': ['druck', 'senkrecht'], '060': ['druck', 'stuetz'],
  '018': ['druck', 'fliegen'],
  '024': ['zug', 'senkrecht'], '026': ['zug', 'senkrecht'], '029': ['zug', 'senkrecht'], '027': ['zug', 'waagerecht'], '028': ['zug', 'waagerecht'], '076': ['zug', 'senkrecht'],
  '077': ['zug', 'halten'], '082': ['zug', 'halten'], '079': ['zug', 'senkrecht'],
  '020': ['schulter', 'seite'], '021': ['schulter', 'vorn'], '022': ['schulter', 'hinten'], '030': ['schulter', 'hinten'], '031': ['schulter', 'seite'], '032': ['schulter', 'heben'],
  '033': ['schulter', 'schulterblatt'], '075': ['schulter', 'schulterblatt'], '057': ['schulter', 'schulterblatt'],
  '034': ['rotatoren', 'drehen'], '035': ['rotatoren', 'kreisen'],
  '023': ['arme_strecken', 'strecken'], '036': ['arme_beugen', 'beugen'],
  '037': ['unterarm', 'handgelenk'], '038': ['unterarm', 'drehen'], '096': ['unterarm', 'handgelenk'], '039': ['griff', 'finger'], '025': ['griff', 'haengen'],
  '044': ['rumpf', 'beugen'], '045': ['rumpf', 'beugen'], '046': ['rumpf', 'beugen'], '051': ['rumpf', 'halten'],
  '040': ['rumpf', 'halten'], '042': ['rumpf', 'halten'], '043': ['rumpf', 'halten'], '061': ['rumpf', 'halten'], '083': ['rumpf', 'halten'],
  '041': ['rumpf', 'seite'], '049': ['rumpf', 'seite'], '056': ['rumpf', 'seite'],
  '047': ['rumpf', 'drehen'], '048': ['rumpf', 'drehen'], '058': ['rumpf', 'drehen'], '094': ['rumpf', 'drehen'],
  '050': ['rumpf', 'strecken'], '062': ['rumpf', 'strecken'], '063': ['rumpf', 'tragen'],
  '052': ['balance', 'stand'], '053': ['balance', 'line'], '054': ['balance', 'line'],
  '055': ['kraftausdauer', 'stand'], '068': ['kraftausdauer', 'sprung'], '069': ['kraftausdauer', 'stuetz'], '070': ['kraftausdauer', 'stuetz'],
  '064': ['sprung', 'schwung'], '065': ['sprung', 'schwung'], '066': ['sprung', 'schwung'], '067': ['sprung', 'springen'],
  '071': ['ausdauer', 'geraet'], '072': ['ausdauer', 'geraet'], '073': ['ausdauer', 'geraet'], '074': ['ausdauer', 'geraet'],
  '078': ['klettern', 'steigen'],
  '084': ['nacken', 'halten'], '095': ['nacken', 'halten'],
  '080': ['schulter', 'schulterblatt'], '081': ['huefte', 'beugen'], '085': ['huefte', 'beugen'], '087': ['huefte_seite', 'schliessen'], '088': ['huefte', 'beugen'],
  '090': ['huefte_seite', 'spreizen'], '091': ['knie', 'strecken'], '092': ['waden', 'heben'], '093': ['schienbein', 'heben']
}

/** Eingelenkige Beinarbeit (Beinstrecken): nie die einzige Kniearbeit einer Woche, deshalb nur Ergänzung. */
const EINGELENKIG = ['010']

/** Region der Beweglichkeit je Grundübung (Klassen dehnen und mobil); sonst aus den Hauptbereichen. */
const REGION = {
  '080': 'mobil_oberkoerper', '035': 'mobil_oberkoerper', '018': 'mobil_oberkoerper', '062': 'mobil_rumpf', '047': 'mobil_rumpf', '094': 'mobil_rumpf',
  '081': 'mobil_beine', '085': 'mobil_beine', '086': 'mobil_beine', '006': 'mobil_beine', '088': 'mobil_beine',
  '001': 'mobil_huefte', '002': 'mobil_huefte', '087': 'mobil_huefte', '089': 'mobil_huefte', '090': 'mobil_huefte', '091': 'mobil_huefte',
  '092': 'mobil_fuss', '093': 'mobil_fuss', '095': 'mobil_nacken', '096': 'mobil_hand', '039': 'mobil_hand'
}
export const REGIONEN = ['mobil_huefte', 'mobil_beine', 'mobil_oberkoerper', 'mobil_rumpf', 'mobil_fuss', 'mobil_hand', 'mobil_nacken']

/** Muster für Grundübungen ohne Eintrag (eigene Übungen, Kennungen außerhalb des Katalogs) aus dem ersten Hauptbereich. */
const AUS_BEREICH = { beine: ['knie', 'beidbeinig'], zug: ['zug', 'waagerecht'], druck: ['druck', 'waagerecht'], rumpf: ['rumpf', 'halten'], schulter: ['schulter', 'seite'], finger_griff: ['griff', 'finger'], nacken: ['nacken', 'halten'] }
const REIHE = ['zug', 'druck', 'beine', 'rumpf', 'schulter', 'finger_griff', 'nacken']
const REGION_BEREICH = { beine: 'mobil_beine', rumpf: 'mobil_rumpf', nacken: 'mobil_nacken', finger_griff: 'mobil_hand' }

const nummer = (id) => (typeof id === 'string' && /^GRU-(\d{3})$/.exec(id)?.[1]) || null

/** Hat diese Grundübung einen festen Eintrag? (Test: alle Grundübungen des Katalogs) */
export const musterBekannt = (grundId) => !!TABELLE[nummer(grundId) ?? '']

/**
 * Bewegungsmuster einer Ausführung. u = Zeile der Übersicht mit coach-Merkmalen (arbeit = Klasse der Prüfung, haupt = Bereiche mit
 * Hauptarbeit). Ergebnis {muster, linie, grund}: grund = Grundbewegung mit Kraftarbeit (Hauptarbeit einer Einheit).
 */
export function musterVon(u) {
  const c = u?.coach || {}
  const nr = nummer(u?.grund_id)
  const haupt = c.haupt?.length ? c.haupt : c.bereiche || []
  const ersatz = AUS_BEREICH[REIHE.find(b => haupt.includes(b)) ?? ''] || ['sonstiges', 'sonstiges']
  const [muster, linie] = TABELLE[nr ?? ''] || ersatz
  // Die Klasse der Prüfung geht vor: gedehnt, balanciert, gesprungen oder ausdauernd gearbeitet wird in eigenen Gruppen.
  const arbeit = c.arbeit || (c.art === 'beweglichkeit' ? 'dehnen' : c.art === 'balance' ? 'balance' : c.art === 'ausdauer' ? 'ausdauer' : c.art === 'kraftausdauer' ? 'kraftausdauer' : c.art === 'halten' ? 'halten' : 'kraft')
  if (arbeit === 'dehnen' || arbeit === 'mobil') return { muster: REGION[nr ?? ''] || REGION_BEREICH[haupt[0]] || 'mobil_oberkoerper', linie: nr || 'sonstiges', grund: false }
  if (arbeit === 'balance') return { muster: 'balance', linie: nr || 'stand', grund: false }
  if (arbeit === 'ausdauer') return { muster: 'ausdauer', linie: nr || 'geraet', grund: false }
  if (arbeit === 'kraftausdauer') return { muster: 'kraftausdauer', linie: nr || 'stand', grund: false }
  if (arbeit === 'schnellkraft') return { muster: 'sprung', linie, grund: false }
  if (arbeit === 'finger') return { muster: 'griff', linie: 'finger', grund: false }
  // Hauptarbeit: große Kraftübungen; beim Rumpf auch Halten und Kontrolle, denn dort ist das die übliche Arbeit (sofern der Rumpf
  // Hauptbereich ist: beim Tragen etwa ist es der Griff).
  const grund = GRUNDBEWEGUNGEN.includes(muster) && !EINGELENKIG.includes(nr ?? '') && (arbeit === 'kraft' || (muster === 'rumpf' && ['halten', 'kontrolle', 'kraft_klein'].includes(arbeit) && haupt.includes('rumpf')))
  // Eingelenkige und haltende Arbeit eines großen Musters zählt als Ergänzung derselben Region.
  if (GRUNDBEWEGUNGEN.includes(muster) && !grund) return { muster: 'plus_' + muster, linie, grund: false }
  return { muster, linie, grund }
}
