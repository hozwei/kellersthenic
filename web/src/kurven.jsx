// Verlaufskurven ohne Bibliothek (SVG): Messwerte, Testwerte, Wiederholungen je Ausführung. Eine Achse, Haarlinien,
// 2-px-Linie, Punkte mit Ring in der Flächenfarbe, Wert am Ende, Fadenkreuz mit Hinweis beim Zeigen und eine Tabelle zum
// Aufklappen (Werte ohne Farbe). Mit der Maus folgt der Hinweis dem Zeiger; beim Tippen bleibt er stehen. Zwei Reihen
// (links/rechts) mit Legende; Farben geprüft für hell und dunkel (stil.css). Die Zeichenfläche hat die echte Breite in
// Pixeln (ResizeObserver), damit die Schrift am Handy nicht mitschrumpft.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Rollend } from './seite.jsx'
import { achse, zahlDe } from '../../gemeinsam/auswertung.js'

const L = 40, O = 16, U = 26
/** In der Tabelle je Messung eine Zeile (zwei Messungen am selben Tag bleiben getrennt), nach Zeit sortiert. */
const zeitLang = (iso) => new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const tagKurz = (iso) => new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })

/** reihen: [{name, punkte: [{zeit, wert}]}], einheit: Text hinter den Werten. */
export function Kurve({ titel, einheit, reihen }) {
  const svg = useRef(null)
  const flaeche = useRef(null)
  const [B, setB] = useState(640)
  const H = B < 480 ? 190 : 220
  useEffect(() => {
    const el = flaeche.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w > 0) requestAnimationFrame(() => setB(w)) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const [hin, setHin] = useState(null)
  const alle = reihen.flatMap(r => r.punkte)
  // Platz rechts für den Endwert (12 px Schrift, rund 7 px je Zeichen)
  const R = Math.max(40, 12 + 7 * Math.max(0, ...reihen.map(r => (r.punkte.length ? zahlDe(r.punkte.at(-1).wert).length : 0))))
  const [offen, setOffen] = useState(false)
  const g = useMemo(() => {
    if (!alle.length) return null
    const zeiten = alle.map(p => new Date(p.zeit).getTime())
    const t0 = Math.min(...zeiten), t1 = Math.max(...zeiten)
    const ax = achse(Math.min(...alle.map(p => p.wert)), Math.max(...alle.map(p => p.wert)), 4)
    const x = (z) => L + (t1 === t0 ? (B - L - R) / 2 : ((new Date(z).getTime() - t0) / (t1 - t0)) * (B - L - R))
    const y = (v) => O + (H - O - U) - ((v - ax.min) / (ax.max - ax.min)) * (H - O - U)
    return { t0, t1, ax, x, y, tage: reihen.map(r => r.punkte.map(p => tagKurz(p.zeit))) }
  }, [reihen, B, R])
  if (!g) return null
  const e = einheit ? ' ' + einheit : ''
  const zeigen = (ev) => {
    const r = svg.current.getBoundingClientRect()
    const mx = ((ev.clientX - r.left) / r.width) * B
    let best = null
    for (const [i, reihe] of reihen.entries()) for (const [j, p] of reihe.punkte.entries()) {
      const d = Math.abs(g.x(p.zeit) - mx)
      if (!best || d < best.d) best = { d, p, i, j }
    }
    if (!best) return setHin(null)
    // Je Reihe ein Punkt: in der eigenen der gezeigte, in der anderen der zeitlich nächste vom selben Tag
    const tag = g.tage[best.i][best.j], z = new Date(best.p.zeit).getTime()
    const werte = reihen.map((reihe, i) => {
      let j = i === best.i ? best.j : -1, ab = Infinity
      if (i !== best.i) for (const [k, q] of reihe.punkte.entries()) if (g.tage[i][k] === tag) { const d = Math.abs(new Date(q.zeit).getTime() - z); if (d < ab) { ab = d; j = k } }
      return { i, j, name: reihe.name, p: reihe.punkte[j] }
    }).filter(x => x.p)
    setHin({ x: g.x(best.p.zeit), zeit: best.p.zeit, werte })
  }
  return <figure class="kurve">
    {titel && <figcaption>{titel}{einheit ? <span class="leise"> ({einheit})</span> : null}</figcaption>}
    {reihen.length > 1 && <div class="legende">{reihen.map((r, i) => <span key={i}><i class={'punkt r' + i} />{r.name}</span>)}</div>}
    <div class="kurve-flaeche" ref={flaeche}>
      <svg ref={svg} viewBox={`0 0 ${B} ${H}`} role="img" aria-label={t('auswertung.kurve_beschreibung', { titel: titel || '', n: alle.length })}
        onPointerMove={zeigen} onPointerDown={zeigen} onPointerLeave={(ev) => { if (ev.pointerType === 'mouse') setHin(null) }}>
        {g.ax.werte.map(w => <g key={w}><line class="gitter" x1={L} x2={B - R} y1={g.y(w)} y2={g.y(w)} /><text class="achse" x={L - 6} y={g.y(w) + 4} text-anchor="end">{zahlDe(w)}</text></g>)}
        <text class="achse" x={L} y={H - 8}>{tagKurz(g.t0)}</text>
        {g.t1 !== g.t0 && <text class="achse" x={B - R} y={H - 8} text-anchor="end">{tagKurz(g.t1)}</text>}
        {hin && <line class="fadenkreuz" x1={hin.x} x2={hin.x} y1={O} y2={H - U} />}
        {reihen.map((r, i) => <g key={i} class={'reihe r' + i}>
          {r.punkte.length > 1 && <polyline points={r.punkte.map(p => g.x(p.zeit) + ',' + g.y(p.wert)).join(' ')} />}
          {r.punkte.map((p, j) => <circle key={j} cx={g.x(p.zeit)} cy={g.y(p.wert)} r={hin?.werte.some(w => w.i === i && w.j === j) ? 5.5 : 4} />)}
          <text class="wert" x={Math.min(g.x(r.punkte.at(-1).zeit) + 8, B - 4)} y={g.y(r.punkte.at(-1).wert) + 4}>{zahlDe(r.punkte.at(-1).wert)}</text>
        </g>)}
      </svg>
      {hin && <div class="kurve-hinweis" role="status" style={{ left: Math.min(78, Math.max(4, (hin.x / B) * 100 - 10)) + '%' }}>
        <strong>{new Date(hin.zeit).toLocaleDateString('de-DE')}</strong>
        {hin.werte.map(w => <span key={w.i}>{reihen.length > 1 && <><i class={'punkt r' + w.i} />{w.name}: </>}{zahlDe(w.p.wert)}{e}</span>)}
      </div>}
    </div>
    <details class="kurve-tabelle" onToggle={ev => setOffen(ev.currentTarget.open)}><summary>{t('auswertung.als_tabelle')}</summary>
      {offen && <Rollend klasse="tabelle"><table><thead><tr><th scope="col">{t('auswertung.datum')}</th>{reihen.map((r, i) => <th key={i} scope="col">{reihen.length > 1 ? r.name : t('auswertung.wert')}</th>)}</tr></thead>
        <tbody>{[...new Set(alle.map(p => p.zeit))].sort((a, b) => new Date(a) - new Date(b)).flatMap(zeit => {
          // Zwei Nachträge desselben Tages haben dieselbe Uhrzeit (12:00): je Messung eine Zeile
          const je = reihen.map(r => r.punkte.filter(q => q.zeit === zeit))
          return Array.from({ length: Math.max(...je.map(l => l.length)) }, (_, k) => <tr key={zeit + k}><td>{zeitLang(zeit)}</td>{je.map((l, i) => <td key={i}>{l[k] ? zahlDe(l[k].wert) + e : '–'}</td>)}</tr>)
        })}</tbody></table></Rollend>}
    </details>
  </figure>
}
