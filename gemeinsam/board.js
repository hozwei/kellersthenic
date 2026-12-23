// Drehboard (MonkeyTail Backboard) von vorn, Maße in Millimetern, Mitte 0/0, y nach unten: Griffe je Seite für die Zeichnung in der App und
// welche Übung des Katalogs wo greift. Abgeleitet aus dem 3D-Modell des Boards; Löcher sind für die Lesbarkeit etwas höher gezeichnet.
// Die Kennungen der Griffe stehen in einheiten.js (GRIFFE), ihre Namen in den Texten (einheiten.griff.*).

/** Rechteck mit runden Ecken als Pfad. */
export const eckig = (x1, y1, x2, y2, r) => `M${x1 + r} ${y1}H${x2 - r}Q${x2} ${y1} ${x2} ${y1 + r}V${y2 - r}Q${x2} ${y2} ${x2 - r} ${y2}H${x1 + r}Q${x1} ${y2} ${x1} ${y2 - r}V${y1 + r}Q${x1} ${y1} ${x1 + r} ${y1}Z`
const rund = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`

/**
 * Ein Platz am Board: kasten [x1, y1, x2, y2] für den Tipp, d der Umriss, loch: Vertiefung statt aufgesetzter Form; x, y die Stelle der
 * Fingerspitzen, finger wie viele hineinpassen; koerper: das Holz um ein Loch; schrift: Aufdruck [Text, x, y].
 * @typedef {{ griff: string, d: string, kasten: number[], loch?: boolean, x: number, y: number, finger: number, koerper?: string, schrift?: [string, number, number] }} Platz
 */
/** @returns {Platz} */
const loch = (griff, x, y, b, finger) => ({ griff, x, y: y + 7, finger, loch: true, d: eckig(x - b / 2, y - 12.5, x + b / 2, y + 12.5, 6), kasten: [x - b / 2, y - 12.5, x + b / 2, y + 12.5] })
/** @returns {Platz[]} */
const paar = (griff, x, y, b, finger) => [loch(griff, -x, y, b, finger), loch(griff, x, y, b, finger)]
/** @returns {Platz} */
const sloper = (griff, x1, x2, y1, y2) => ({ griff, x: (x1 + x2) / 2, y: y1 + 10, finger: 4, d: eckig(x1, y1, x2, y2, 7), kasten: [x1, y1, x2, y2] })
/** @returns {Platz} */
const ei = (griff, x, r, finger) => ({ griff, x, y: -13, finger, loch: true, d: rund(x, -18, r), kasten: [x - 49, -73, x + 49, 73],
  koerper: `M${x} -73C${x + 30} -73 ${x + 49} -22 ${x + 49} 14C${x + 49} 50 ${x + 28} 73 ${x} 73C${x - 28} 73 ${x - 49} 50 ${x - 49} 14C${x - 49} -22 ${x - 30} -73 ${x} -73Z` })
/** @returns {Platz} */
const holz = (griff, x, y, d) => { const z = (d.match(/-?\d+/g) || []).map(Number), xs = z.filter((_, i) => i % 2 === 0), ys = z.filter((_, i) => i % 2)
  return { griff, x, y, finger: 4, d, kasten: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] } }
/** @returns {Platz} */
const leiste = (griff, y, text) => ({ griff, x: 0, y: y - 24, finger: 4, d: eckig(-250, y - 24, 250, y + 24, 7), kasten: [-250, y - 24, 250, y + 24], schrift: [text, 205, y + 7] })

/** @type {Record<number, Platz[]>} */
export const PLAETZE = {
  1: [sloper('bm_sloper_45', -290, -190, -70, -34), sloper('bm_sloper_35', -186, -94, -70, -44), sloper('bm_sloper_20', -90, 90, -70, -54), sloper('bm_sloper_35', 94, 186, -70, -44), sloper('bm_sloper_45', 190, 290, -70, -34),
    loch('bm_pocket3_38', -41, -33, 57, 3), loch('bm_pocket3_19', 41, -33, 57, 3),
    loch('bm_mitte_51', 0, 4, 81, 4), ...paar('bm_pocket2', 78, 4, 41, 2), ...paar('bm_pocket2', 137, 4, 42, 2), ...paar('bm_mono', 180, 4, 22, 1), ...paar('bm_leiste_32', 241, 4, 77, 4),
    loch('bm_mitte_25', 0, 46, 92, 4), ...paar('bm_pocket2', 79, 46, 41, 2), ...paar('bm_pocket2', 136, 46, 41, 2), ...paar('bm_mono', 180, 46, 22, 1), ...paar('bm_leiste_13', 238, 46, 75, 4)],
  2: [ei('t10_mono', -248, 13, 1), ei('t10_pocket2', -143, 20, 2), ei('t10_mono', 140, 13, 1), ei('t10_pocket2', 247, 20, 2)],
  3: [holz('wg_breit', -205, 22, 'M-125 42L-122 35L-122 29L-126 24L-132 22L-142 21L-155 22L-170 23L-187 24L-204 24L-222 22L-239 20L-254 18L-266 16L-276 16L-283 18L-287 22L-287 28L-285 36L-280 43L-274 51L-266 58L-257 65L-247 70L-237 75L-227 79L-217 81L-207 82L-197 82L-186 80L-176 77L-166 74L-155 69L-146 63L-137 56L-130 49Z'),
    holz('wg_rund', -62, -95, 'M6 -57L3 -66L-4 -74L-12 -81L-21 -86L-31 -90L-41 -93L-51 -94L-60 -95L-70 -95L-80 -93L-90 -90L-99 -85L-108 -79L-115 -70L-120 -61L-123 -52L-124 -43L-124 -34L-122 -25L-119 -17L-115 -9L-108 -2L-100 3L-90 8L-78 10L-65 10L-51 7L-39 3L-28 -2L-19 -9L-11 -15L-4 -23L2 -31L6 -39L7 -48Z'),
    holz('wg_hochkant', 57, -33, 'M110 34L108 23L105 13L101 4L95 -5L90 -12L84 -18L78 -24L71 -29L63 -32L55 -33L47 -31L39 -27L31 -21L25 -13L19 -4L15 5L11 14L8 24L6 34L6 44L7 55L10 64L15 73L23 80L31 85L41 87L51 88L61 87L70 85L79 81L87 77L95 71L101 64L106 55L109 45Z'),
    holz('wg_schraeg', 192, -85, 'M281 15L281 4L278 -8L274 -20L269 -31L263 -42L255 -53L246 -63L235 -72L223 -79L209 -83L195 -85L181 -85L168 -82L156 -79L145 -74L134 -69L124 -62L116 -55L109 -46L106 -36L106 -24L111 -13L120 -1L131 9L145 19L160 27L175 34L191 40L207 44L223 48L239 49L253 47L265 43L274 36L279 26Z')],
  4: [leiste('lb_l_35', -75, 'L 35'), leiste('lb_m_27', 0, 'M 27'), leiste('lb_s_19', 75, 'S 19')]
}

/**
 * Übungen des Katalogs am Board: Seite, Griffe und wie viele Hände greifen (0: der Zangengriff umfasst das Holz seitlich, dafür gibt es keine
 * gezeichnete Hand); finger, wenn weniger greifen als hineinpassen. Quelle: umgebung.drehboard der Übung (Prüfung in test/board.test.js).
 * @type {Record<string, { seite: number, griffe: string[], haende?: number, finger?: number }>}
 */
export const UEBUNG_BOARD = {
  'UEB-001051': { seite: 3, griffe: ['wg_rund', 'wg_schraeg'] }, 'UEB-001052': { seite: 3, griffe: ['wg_rund', 'wg_breit'] },
  'UEB-001053': { seite: 1, griffe: ['bm_leiste_32'] }, 'UEB-001054': { seite: 1, griffe: ['bm_leiste_32'], finger: 3 }, 'UEB-001055': { seite: 1, griffe: ['bm_sloper_20'] },
  'UEB-001056': { seite: 1, griffe: ['bm_pocket3_38', 'bm_pocket3_19'] }, 'UEB-001057': { seite: 1, griffe: ['bm_mitte_51'], haende: 1 },
  'UEB-001058': { seite: 4, griffe: ['lb_l_35'] }, 'UEB-001059': { seite: 4, griffe: ['lb_m_27'] }, 'UEB-001060': { seite: 4, griffe: ['lb_l_35'] },
  'UEB-001061': { seite: 4, griffe: ['lb_l_35', 'lb_m_27', 'lb_s_19'] }, 'UEB-001062': { seite: 3, griffe: ['wg_rund', 'wg_schraeg'] }, 'UEB-001063': { seite: 1, griffe: ['bm_leiste_32'] },
  'UEB-001064': { seite: 4, griffe: ['lb_l_35'] }, 'UEB-001065': { seite: 4, griffe: ['lb_l_35'], haende: 1 }, 'UEB-001066': { seite: 2, griffe: ['t10_pocket2'] },
  'UEB-001067': { seite: 2, griffe: ['t10_mono'] }, 'UEB-001068': { seite: 4, griffe: ['lb_l_35'], haende: 1 }, 'UEB-001069': { seite: 3, griffe: ['wg_hochkant'], haende: 0 }
}
const vonUebung = (id) => UEBUNG_BOARD[String(id || '').replace(/-A\d+$/, '')] || null

/**
 * Was die Zeichnung zu einer Übung zeigt: der geplante Aufbau (Seite, Griff) geht vor, sonst gilt der Katalog; null ohne Board.
 * @param {string | null | undefined} uebungId @param {any} [soll]
 */
export function boardAus(uebungId, soll) {
  const k = vonUebung(uebungId), seite = soll?.board_seite
  if (!seite || (k?.seite === seite && (!soll.griff || k.griffe.includes(soll.griff)))) return k && soll?.griff ? { ...k, griffe: [soll.griff] } : k
  return PLAETZE[seite] ? { seite, griffe: soll.griff ? [soll.griff] : [] } : null
}

/** Der Griff unter dem Tipp: der nächste Platz, höchstens reichweite mm daneben (die Löcher sind am Handy kleiner als eine Fingerkuppe). */
export function griffBei(seite, x, y, reichweite = 30) {
  let best = null, weit = reichweite
  for (const p of PLAETZE[seite] || []) {
    const [x1, y1, x2, y2] = p.kasten, d = Math.hypot(Math.max(x1 - x, 0, x - x2), Math.max(y1 - y, 0, y - y2))
    if (d < weit) { weit = d; best = p.griff }
  }
  return best
}

/**
 * Wo die Hände liegen: [{x, y, finger, hand: 'links' | 'rechts', eng?}]; eng: so nah beieinander, dass der Daumen anliegt. Ein Paar bekommt beide Hände (obere Reihe, innen), ein breiter Griff auch,
 * ein einzelner Griff eine. nur: Seite, die gerade dran ist.
 * @param {{ seite: number, griffe: string[], haende?: number, finger?: number }} b @param {string | null} [nur]
 * @returns {{ x: number, y: number, finger: number, hand: string, eng?: boolean }[]}
 */
export function haendeAm({ seite, griffe, haende = 2, finger }, nur = null) {
  if (!griffe.length || !haende) return []
  const je = griffe.map(g => (PLAETZE[seite] || []).filter(p => p.griff === g).sort((a, b) => a.y - b.y || Math.abs(a.x) - Math.abs(b.x))).filter(l => l.length)
  if (!je.length) return []
  // Durchgehende Leisten und der mittlere Sloper haben Platz für beide Hände.
  const breit = seite === 4 ? 110 : griffe[0] === 'bm_sloper_20' ? 56 : 0, [erster] = je[0]
  const stellen = breit ? [-breit, breit].map(x => ({ x, y: erster.y, finger: erster.finger })) : (je.length > 1 ? je.map(l => l[0]) : je[0]).slice(0, 2).map(p => ({ x: p.x, y: p.y, finger: p.finger })).sort((a, b) => a.x - b.x)
  const eng = stellen.length > 1 && stellen[1].x - stellen[0].x < 135, mit = (p, hand) => ({ x: p.x, y: p.y, finger: finger ?? p.finger, hand, ...(eng ? { eng } : {}) })
  if (stellen.length === 1) return [mit(stellen[0], nur || (stellen[0].x < 0 ? 'links' : 'rechts'))]
  const beide = [mit(stellen[0], 'links'), mit(stellen[1], 'rechts')], eine = nur || (haende === 1 ? 'rechts' : null)
  return eine ? beide.filter(p => p.hand === eine) : beide
}
