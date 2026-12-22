// Timer für Halte- und Intervallfolgen (Fachkonzept 06_Grifftraining, „Wie der Timer funktioniert“). Reine Funktionen ohne
// Uhr und ohne Oberfläche: die App ruft takt() mit der aktuellen Zeit auf und spielt die zurückgegebenen Signale; die Tests
// rechnen dieselben Abläufe mit festen Zeiten nach. Zeiten in Millisekunden, Dauern der Phasen in Sekunden.
//
// Zeitrechnung: je Satz Hänge × Haltezeit und (Hänge − 1) × Entlastung; die Satzpause ersetzt die Entlastung am Satzende.
// Dazu kommen der Vorlauf vor dem ersten Hang, ein neuer Vorlauf nach jeder Satzpause, jedem Seitenwechsel und jeder
// Unterbrechung sowie Wechsel (warten auf „Bereit“). Ein abgespielter Hang ist nie ein bestätigter: das macht erst die
// Rückmeldung der Person (App).

/** Vorlauf vor dem ersten Hang und vor jedem weiteren Einstieg (Annahme, Grifftraining.md). */
export const VORLAUF_S = 10
export const VORLAUF_NEU_S = 5
/** Gezählt wird in den letzten Sekunden vor dem Einstieg (Vorlauf). */
const ZAEHLEN_S = 3
/** Zeitlücke zwischen zwei Takten, ab der der Ablauf als unterbrochen gilt (gesperrter Bildschirm, angehaltener Tab). */
const LUECKE_MS = 1500
/** Haltezeit ohne Intervall höchstens so lang (länger: Ausdauer in Minuten, kein Halten; Annahme). */
export const HALTEN_MAX_S = 300
/** Eine Ruhephase, die mehr als so viel zu spät angesagt wird, beginnt erst mit der Ansage (volle Ruhe). */
const SPAET_MS = 500
/** Verlängerung einer Entlastung oder Pause je Tipp. */
export const PLUS_S = 15
const PLUS_MAX_S = 600

const ganz = (v) => (Number.isInteger(v) && v >= 0 ? v : null)

/**
 * Kann der Timer dieses Soll abspielen? Braucht eine Haltezeit über 0. Mit Intervall: Hänge über 0 und bei mehr als einem
 * Hang eine Entlastung von mindestens 1 s (die Hände müssen zwischen den Haltephasen entlastet werden). Ohne Intervall nur
 * eine Haltezeit bis HALTEN_MAX_S und ohne Wiederholungen (sonst ist es eine Satz- oder Ausdaueraufgabe, kein Halten).
 */
export function timerfaehig(soll) {
  if (!soll || !(ganz(soll.dauer_s) > 0)) return false
  const iv = soll.intervall
  if (iv != null) return ganz(iv.haenge) > 0 && (iv.haenge === 1 || ganz(iv.entlastung_s) >= 1)
  return soll.dauer_s <= HALTEN_MAX_S && soll.wiederholungen == null && !soll.wdh_saetze?.length
}

/**
 * Phasen eines Solls (Übung der Einheit oder Block einer Vorlage). Jede Phase: art (vorlauf, halten, entlasten, satzpause,
 * wechsel, ende), s (Dauer; null = wartet auf die Person), satz, seite, hang, haenge, saetze; halten zusätzlich nr (laufende
 * Nummer aller Hänge). Ohne timerfähiges Soll: [].
 * @param {any} soll @returns {any[]}
 */
export function phasen(soll) {
  if (!timerfaehig(soll)) return []
  const saetze = Math.max(1, ganz(soll.saetze) || 1)
  const haenge = soll.intervall ? soll.intervall.haenge : 1
  const entlastung = soll.intervall ? (ganz(soll.intervall.entlastung_s) ?? 0) : 0
  const pause = ganz(soll.pause_s)
  const seiten = soll.seitenweise ? ['links', 'rechts'] : [null]
  const p = []
  let nr = 0
  const basis = (satz, seite) => ({ satz, seite, saetze, haenge })
  for (let satz = 1; satz <= saetze; satz++) {
    for (const [si, seite] of seiten.entries()) {
      const erster = satz === 1 && si === 0
      // Seitenwechsel (auch nach der Satzpause zurück auf die erste Seite): wartet auf „Bereit“, keine Last beim Umstellen.
      if (!erster && seiten.length > 1) p.push({ art: 'wechsel', s: null, ...basis(satz, seite), hang: 1 })
      p.push({ art: 'vorlauf', s: erster ? VORLAUF_S : VORLAUF_NEU_S, ...basis(satz, seite), hang: 1 })
      for (let hang = 1; hang <= haenge; hang++) {
        p.push({ art: 'halten', s: soll.dauer_s, ...basis(satz, seite), hang, nr: nr++ })
        if (hang < haenge && entlastung > 0) p.push({ art: 'entlasten', s: entlastung, ...basis(satz, seite), hang })
      }
    }
    // Eine Satzpause von 0 s entfällt; der Vorlauf danach ist dann die Ruhe (mit dem Signal „Pause“, siehe takt).
    if (satz < saetze && pause !== 0) p.push({ art: 'satzpause', s: pause, ...basis(satz, seiten.at(-1)), hang: haenge })
  }
  p.push({ art: 'ende', s: 0, ...basis(saetze, seiten.at(-1)), hang: haenge })
  return p
}

/**
 * Zeitbedarf in Sekunden: arbeit (Halten), entlastung (innerhalb der Sätze), pausen (Satzpausen), vorlauf, gesamt.
 * offen: eine Satzpause ohne Zeit oder ein Wechsel (wartet auf die Person). Ohne timerfähiges Soll: null.
 */
export function dauer(soll) {
  const p = phasen(soll)
  if (!p.length) return null
  const summe = (art) => p.filter(x => x.art === art).reduce((a, x) => a + (x.s || 0), 0)
  const d = { arbeit: summe('halten'), entlastung: summe('entlasten'), pausen: summe('satzpause'), vorlauf: summe('vorlauf'),
    halten_n: p.filter(x => x.art === 'halten').length, entlasten_n: p.filter(x => x.art === 'entlasten').length,
    satzpausen_n: p.filter(x => x.art === 'satzpause').length, offen: p.some(x => x.s === null) }
  return { ...d, gesamt: d.arbeit + d.entlastung + d.pausen + d.vorlauf }
}

/** Signal beim Beginn einer Phase (App: Tonfolge). Ein Vorlauf direkt nach einem Hang ist Ruhe („Pause“), sonst „Bereit“. */
const SIGNAL = { halten: 'halten', entlasten: 'entlasten', satzpause: 'pause', wechsel: 'wechsel', ende: 'ende' }
const signalFuer = (alt, neu) => (neu.art === 'vorlauf' ? (alt.art === 'halten' ? 'pause' : 'bereit') : SIGNAL[neu.art] || null)

/** Neuer Zustand: Vorbereiten ist vorbei, der Vorlauf beginnt jetzt. */
export function starten(soll, jetzt) {
  const p = phasen(soll)
  if (!p.length) throw new Error('nicht_faehig: Soll ohne Haltezeit')
  return { status: 'laeuft', phasen: p, i: 0, beginn: jetzt, plus: 0, letzter: jetzt, gezaehlt: null, gespielt: [], unterbrochen: [], grund: null }
}

const aktuelle = (z) => z.phasen[z.i]
const dauerMs = (z) => { const ph = aktuelle(z); return ph.s === null ? Infinity : (ph.s + z.plus) * 1000 }

/** Restzeit der aktuellen Phase in ganzen Sekunden (aufgerundet); null bei Phasen ohne Zeit. */
export function rest(z, jetzt) {
  const d = dauerMs(z)
  if (d === Infinity || z.status !== 'laeuft') return d === Infinity ? null : Math.ceil(d / 1000)
  return Math.max(0, Math.ceil((z.beginn + d - jetzt) / 1000))
}

/** Unterbrechen (Sichtbarkeit, Zeitlücke, Tonausfall, Neuladen, Stopp): kein Signal, ein laufender Hang gilt als unterbrochen.
 * Stoppen geht auch aus „unterbrochen“. */
export function unterbrechen(z, grund, jetzt) {
  if (grund === 'stopp' && z.status === 'unterbrochen') return { ...z, status: 'gestoppt', grund, letzter: jetzt }
  if (z.status !== 'laeuft') return z
  const ph = aktuelle(z)
  const unterbrochen = ph.art === 'halten' && !z.unterbrochen.includes(ph.nr) ? [...z.unterbrochen, ph.nr] : z.unterbrochen
  return { ...z, status: grund === 'stopp' ? 'gestoppt' : 'unterbrochen', grund, unterbrochen, letzter: jetzt }
}

/**
 * Einzelne Haltezeit endet vor der Zeit (losgelassen, Bildschirm aus): Die bis dahin (ms) vollen Sekunden zählen als gehalten, danach geht es
 * mit der anderen Seite weiter oder zu Ende. Im Intervalltimer nicht: Dort gilt ein unterbrochener Hang als unterbrochen.
 */
export function losgelassen(z, bis) {
  const ph = aktuelle(z), s = Math.min(ph.s, Math.floor((bis - z.beginn) / 1000))
  if (ph.art !== 'halten' || s < 1 || z.gespielt.includes(ph.nr)) return z
  return { ...z, phasen: z.phasen.map((x, i) => (i === z.i ? { ...x, s } : x)), gespielt: [...z.gespielt, ph.nr], unterbrochen: z.unterbrochen.filter(nr => nr !== ph.nr) }
}

/**
 * Ein Takt: prüft die Zeitlücke, schaltet eine fällige Phase weiter und liefert ihr Signal. Nach einer Lücke wird nichts
 * nachgespielt: der Ablauf steht dann auf „unterbrochen“. Je Takt höchstens ein Wechsel, damit kein Signal verschluckt
 * wird; eine verspätet angesagte Ruhephase beginnt erst mit der Ansage (volle Ruhe), ein Hang nie später als geplant.
 * @returns {{z: any, signale: string[]}}
 */
export function takt(z, jetzt, { sichtbar = true, ton = true } = {}) {
  if (z.status !== 'laeuft') return { z, signale: [] }
  if (!sichtbar) return { z: unterbrechen(z, 'hintergrund', jetzt), signale: [] }
  if (!ton) return { z: unterbrechen(z, 'ton', jetzt), signale: [] }
  if (jetzt - z.letzter > LUECKE_MS || jetzt < z.letzter - 1000) return { z: unterbrechen(z, 'luecke', jetzt), signale: [] }
  let n = { ...z, letzter: jetzt }
  const signale = []
  if (jetzt >= n.beginn + dauerMs(n)) {
    const alt = aktuelle(n)
    if (alt.art === 'halten' && !n.unterbrochen.includes(alt.nr)) n.gespielt = [...n.gespielt, alt.nr]
    const geplant = n.beginn + dauerMs(n)
    const neu = n.phasen[n.i + 1]
    n = { ...n, i: n.i + 1, beginn: neu.art !== 'halten' && jetzt - geplant > SPAET_MS ? jetzt : geplant, plus: 0, gezaehlt: null }
    const sig = signalFuer(alt, neu)
    if (sig) signale.push(sig)
    if (neu.art === 'ende') n.status = 'fertig'
  }
  // Zählen vor dem Einstieg: je eine der letzten Sekunden des Vorlaufs, jede höchstens einmal und nur abwärts.
  const ph = aktuelle(n)
  if (n.status === 'laeuft' && ph.art === 'vorlauf' && !signale.length) {
    const r = rest(n, jetzt)
    if (r !== null && r >= 1 && r <= ZAEHLEN_S && (n.gezaehlt === null || r < n.gezaehlt)) { n.gezaehlt = r; signale.push('zaehlen') }
  }
  return { z: n, signale }
}

/** Weiter nach einem Wechsel oder einer Satzpause ohne Zeit (die Person tippt „Bereit“ bzw. „Weiter“). */
export function weiter(z, jetzt) {
  const ph = aktuelle(z)
  if (z.status !== 'laeuft' || ph.s !== null) return { z, signale: [] }
  return { z: { ...z, i: z.i + 1, beginn: jetzt, plus: 0, letzter: jetzt, gezaehlt: null }, signale: [] }
}

/** Entlastung oder Satzpause verlängern (nie Halten oder Vorlauf). */
export function verlaengern(z) {
  const ph = aktuelle(z)
  if (z.status !== 'laeuft' || !['entlasten', 'satzpause'].includes(ph.art) || ph.s === null || z.plus + PLUS_S > PLUS_MAX_S) return z
  return { ...z, plus: z.plus + PLUS_S }
}

/**
 * Fortsetzen nach einer Unterbrechung: aus sicherer Position mit neuem Vorlauf vor dem nächsten Hang. Ein unterbrochener
 * Hang wird nicht nachgeholt, offene Sekunden unter Last nie fortgeführt. Ruhe bleibt erhalten: eine unterbrochene
 * Entlastung oder Satzpause läuft mit ihrer Restzeit weiter (die Unterbrechung zählt als Ruhe), Entlastungen,
 * Satzpausen und Seitenwechsel bis zum nächsten Hang bleiben, ein unterbrochener Wechsel wartet wieder auf „Bereit“.
 * Steht kein Hang mehr an, ist der Ablauf fertig (signale: ende).
 * @returns {{z: any, signale: string[]}}
 */
export function fortsetzen(z, jetzt) {
  if (z.status !== 'unterbrochen') return { z, signale: [] }
  const ph = aktuelle(z)
  const ziel = z.phasen.findIndex((x, j) => j > z.i && x.art === 'halten')
  if (ziel < 0) return { z: { ...z, status: 'fertig', i: z.phasen.length - 1, beginn: jetzt, letzter: jetzt, plus: 0, gezaehlt: null, grund: null }, signale: ['ende'] }
  const weiterRuhe = []
  if (ph.art === 'wechsel' || ((ph.art === 'entlasten' || ph.art === 'satzpause') && ph.s === null)) weiterRuhe.push({ ...ph })
  else if (ph.art === 'entlasten' || ph.art === 'satzpause') {
    // Nie länger als geplant: Eine zurückgestellte Uhr des Geräts verlängert die Ruhe nicht.
    const restS = Math.min(ph.s + z.plus, Math.ceil((z.beginn + (ph.s + z.plus) * 1000 - jetzt) / 1000))
    if (restS > 0) weiterRuhe.push({ ...ph, s: restS })
  }
  const dazwischen = z.phasen.slice(z.i + 1, ziel).filter(x => x.art !== 'vorlauf')
  const zielPh = z.phasen[ziel]
  const vorlauf = { art: 'vorlauf', s: VORLAUF_NEU_S, satz: zielPh.satz, seite: zielPh.seite, saetze: zielPh.saetze, haenge: zielPh.haenge, hang: zielPh.hang, neu: true }
  const p = [...z.phasen.slice(0, z.i + 1), ...weiterRuhe, ...dazwischen, vorlauf, ...z.phasen.slice(ziel)]
  return { z: { ...z, status: 'laeuft', phasen: p, i: z.i + 1, beginn: jetzt, letzter: jetzt, plus: 0, gezaehlt: null, grund: null }, signale: [] }
}

/**
 * Ergebnis je Satz und Seite für die Rückmeldung: geplante Hänge, abgespielte (ohne unterbrochene), unterbrochene.
 * @returns {{satz: number, seite: string|null, geplant: number, gespielt: number, unterbrochen: number}[]}
 */
export function ergebnis(z) {
  const je = new Map()
  for (const ph of z.phasen) {
    if (ph.art !== 'halten') continue
    const k = ph.satz + ':' + (ph.seite || '')
    if (!je.has(k)) je.set(k, { satz: ph.satz, seite: ph.seite, geplant: 0, gespielt: 0, unterbrochen: 0 })
    const e = je.get(k)
    e.geplant++
    if (z.gespielt.includes(ph.nr)) e.gespielt++
    if (z.unterbrochen.includes(ph.nr)) e.unterbrochen++
  }
  return [...je.values()]
}
