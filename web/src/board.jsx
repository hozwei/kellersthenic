// Zeichnung des Drehboards von vorn: Der gewählte Griff leuchtet, Hände zeigen, wo und mit wie vielen Fingern man greift. Mit waehlen wird
// ein Tipp auf einen Griff zur Wahl. Die Zeichnung steht immer auf der dunklen Bühne; anderswo bringt BoardKasten sie mit.
import { useId, useRef } from 'preact/hooks'
import { t } from './sprache.js'
import { PLAETZE, eckig, griffBei, haendeAm } from '../../gemeinsam/board.js'

/** Finger im Griff, vom Zeigefinger zum kleinen: Mono mit dem Mittelfinger, zwei mit Mittel- und Ringfinger. */
const DRIN = { 1: [0, 1, 0, 0], 2: [0, 1, 1, 0], 3: [1, 1, 1, 0], 4: [1, 1, 1, 1] }
const FINGER = [[27, 66], [9, 60], [-9, 62], [-26, 70]]
/** Umrisse einer Hand von hinten, Fingerspitzen bei x/y; innen: Richtung des Daumens (1 links, -1 rechts). */
function umrisse({ x, y, finger, hand, eng }) {
  const innen = hand === 'links' ? 1 : -1, an = DRIN[finger] || DRIN[4], q = (dx, dy) => (x + innen * dx).toFixed(1) + ' ' + (y + dy).toFixed(1)
  const einzeln = FINGER.map(([dx, k], i) => {
    const o = an[i] ? -3 : k - 26, r = i === 3 ? 7.6 : 8.6, m = x + innen * dx, s = innen * dx * 0.06
    return { an: an[i], d: `M${(m - r).toFixed(1)} ${y + k + 18}L${(m - r + s).toFixed(1)} ${(y + o + r).toFixed(1)}a${r} ${r} 0 0 1 ${2 * r} 0L${(m + r).toFixed(1)} ${y + k + 18}Z` }
  })
  const daumen = eng ? `C${q(38, 88)} ${q(37, 106)} ${q(31, 118)}C` : `C${q(37, 80)} ${q(37, 84)} ${q(40, 80)}C${q(47, 70)} ${q(48, 58)} ${q(52, 50)}C${q(56, 43)} ${q(66, 46)} ${q(65, 56)}C${q(63, 82)} ${q(54, 104)} ${q(34, 122)}C`
  const flaeche = `M${q(36, 68)}${daumen}${q(27, 130)} ${q(26, 142)} ${q(27, 190)}L${q(-25, 190)}C${q(-24, 142)} ${q(-26, 130)} ${q(-31, 116)}C${q(-36, 102)} ${q(-36, 86)} ${q(-34, 72)}C${q(-20, 62)} ${q(18, 60)} ${q(36, 68)}Z`
  return { einzeln, flaeche }
}
/** Die Hand läuft nach unten aus, spätestens am Rand der Zeichnung. */
function Hand({ h, id, unten }) {
  const { einzeln, flaeche } = umrisse(h), ende = Math.min(h.y + 180, unten), ab = Math.min(h.y + 95, ende - 66)
  return <g mask={`url(#${id}m)`}>
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={ab} y2={ende}><stop stop-color="#fff" /><stop offset="1" stop-color="#000" /></linearGradient>
    <mask id={id + 'm'} maskUnits="userSpaceOnUse" x={h.x - 90} y={h.y - 20} width="180" height="230"><rect x={h.x - 90} y={h.y - 20} width="180" height="230" fill={`url(#${id})`} /></mask>
    <path class="b-rand" d={einzeln.map(f => f.d).join('') + flaeche} />{einzeln.map((f, i) => <path key={i} class={f.an ? 'b-finger' : 'b-finger b-locker'} d={f.d} />)}<path class="b-hand" d={flaeche} /></g>
}

export const griffName = (griffe) => griffe.map(g => t('einheiten.griff.' + g)).join(' + ')
/**
 * Eine Seite des Boards. griffe: markiert; haende und finger wie in board.js; nur: 'links' oder 'rechts', wenn nur diese Hand dran ist.
 * waehlen(griff): Die Griffe lassen sich antippen und mit der Tastatur wählen.
 */
export function BoardZeichnung({ seite, griffe = [], haende, finger, nur = null, waehlen = null }) {
  const id = useId(), ref = useRef(null), halt = haendeAm({ seite, griffe, haende, finger }, nur)
  // Beim Wählen bleibt die Höhe gleich, sonst springt die Seite mit jedem Griff.
  const unten = waehlen ? 184 : Math.min(184, Math.max(116, ...halt.map(h => h.y + 172)))
  const tippen = waehlen && ((e) => {
    const m = ref.current?.getScreenCTM()?.inverse(), p = m && new DOMPoint(e.clientX, e.clientY).matrixTransform(m), g = p && griffBei(seite, p.x, p.y)
    if (g) waehlen(g)
  })
  const text = t('einheiten.board.seite_' + seite) + (griffe.length ? ': ' + griffName(griffe) : '')
  const namen = [...new Set(PLAETZE[seite].map(p => p.griff))]
  return <svg ref={ref} class={'board' + (waehlen ? ' board-waehlen' : '')} viewBox={`-332 -116 664 ${unten + 116}`} role={waehlen ? 'group' : 'img'} aria-label={text} data-board={seite} data-griffe={griffe.join()} data-haende={halt.map(h => h.hand + h.finger).join()} onClick={tippen || undefined}>
    <path class="b-brett" d={eckig(-329, -112, 329, 112, 8)} />{seite === 1 && <path class="b-teil" d={eckig(-290, -70, 290, 72, 10)} />}
    {namen.map(g => {
      const an = griffe.includes(g), plaetze = PLAETZE[seite].filter(p => p.griff === g)
      const taste = waehlen ? { role: 'button', tabindex: 0, 'aria-pressed': an, 'aria-label': t('einheiten.griff.' + g), onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); waehlen(g) } } } : {}
      return <g key={g} data-griff={g} class={an ? 'b-an' : undefined} {...taste}>{plaetze.map((p, i) => <g key={i}>{p.koerper && <path class="b-griff" d={p.koerper} />}<path class={p.loch ? 'b-loch' : 'b-griff'} data-platz d={p.d} />
        {p.schrift && <text x={p.schrift[1]} y={p.schrift[2]}>{p.schrift[0]}</text>}</g>)}</g>
    })}
    {halt.map((h, i) => <Hand key={i} h={h} id={id + i} unten={unten} />)}</svg>
}
/** Die Zeichnung außerhalb der Bühne: auf eigenem dunklen Grund. */
export const BoardKasten = (p) => <div class="board-kasten"><BoardZeichnung {...p} /></div>
