// Der Weg zu einem Unterziel als Berg: Jeder Strang ist eine Route zum Gipfel mit der Fahne, geschaffte Schritte leuchten. Alles, was das Bild
// zeigt, steht darunter auch als Text.
const GIPFEL = [196, 62], UNTEN = 304, RAND = 15
/** Die Flanken des Hauptgipfels (dieselben Punkte wie in der Zeichnung) bis zum Fuß: Dazwischen liegt immer Fels. */
const LINKS = [[196, 60], [98, 200], [46, 304]], RECHTS = [[196, 60], [262, 142], [346, 304]]
const kante = (p, y) => { const i = y > p[1][1] ? 1 : 0, [x1, y1] = p[i], [x2, y2] = p[i + 1]; return x1 + ((x2 - x1) * (y - y1)) / (y2 - y1) }
/** Punkte einer Route: unten i-ter von m Fußpunkten, dann n Schritte, zuletzt der Gipfel. Auf jeder Höhe teilen sich die Routen die Breite des Bergs. */
function route(i, m, n) {
  const auf = (s) => {
    const y = UNTEN - (UNTEN - GIPFEL[1]) * s, l = kante(LINKS, y) + RAND, r = kante(RECHTS, y) - RAND
    return [m === 1 ? (l + r) / 2 : l + ((r - l) * i) / (m - 1), y]
  }
  return [auf(0), ...Array.from({ length: n }, (_, k) => auf(n > 1 ? .2 + (.52 * k) / (n - 1) : .42)), GIPFEL].map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)])
}
const linie = (p) => 'M' + p.map(x => x.join(' ')).join('L')
/** straenge: [{id, schritte: [{stand, wieder, ziel}]}]; gewaehlt: Kennung des hervorgehobenen Strangs; fertig: ganz oben; waehlen(id) bei einem Tipp auf eine Route. */
export function Berg({ straenge, gewaehlt, fertig = false, waehlen, klasse }) {
  return <svg class={'berg' + (klasse ? ' ' + klasse : '')} viewBox="0 0 390 330" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
    <g fill="#FAF6FF">{[[40, 30, 1.8], [96, 14, 1.4], [330, 26, 1.8], [286, 60, 1.3], [66, 84, 1.4]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}</g><path fill="#F4EBC8" d="M334 60a25 25 0 1 0 31 32a22 22 0 0 1-31-32Z" />
    <path fill="#6A54A6" d="M-60 262L0 236 62 176 98 200 196 60 262 142 300 118 390 214 450 236V330H-60" /><path fill="#45338A" d="M-60 290L0 280 74 216 128 236 196 60 236 196 296 178 390 262 450 270V330H-60" />
    {straenge.map((s, i) => {
      const schritte = s.schritte.filter(x => !x.ziel), p = route(i, straenge.length, schritte.length), bis = schritte.filter(x => x.stand === 'geschafft').length, dies = !gewaehlt || s.id === gewaehlt
      return <g key={s.id} class={'berg-route' + (dies ? '' : ' berg-ruhig')} onClick={waehlen && (() => waehlen(s.id))}>
        {waehlen && <path d={linie(p)} fill="none" stroke="transparent" stroke-width="34" />}
        <path class="berg-weg" d={linie(p)} />{(bis > 0 || fertig) && <path class="berg-gegangen" d={linie(fertig ? p : p.slice(0, bis + 1))} />}
        {schritte.map((x, k) => { const [cx, cy] = p[k + 1]; return x.stand === 'geschafft' ? <g key={k}>{x.wieder && <circle class="berg-schein" cx={cx} cy={cy} r="14" />}<circle class="berg-voll" cx={cx} cy={cy} r="7" /></g> : x.stand === 'jetzt' ? <g key={k}><circle class="berg-schein" cx={cx} cy={cy} r="14" /><circle class="berg-jetzt" cx={cx} cy={cy} r="8.5" /></g> : <circle key={k} class="berg-offen" cx={cx} cy={cy} r="7" /> })}
      </g> })}
    {/* Der Hügel vorn verdeckt den Einstieg: Die Routen kommen dahinter hervor. */}
    <path fill="#241A5E" d="M-60 330V306H0L90 276 196 292 300 270 390 300 450 296V330" />
    <path d="M196 64V24l30 10-30 10" fill="#D9F84A" stroke="#FAF6FF" stroke-width="2.5" stroke-linejoin="round" /></svg>
}
/** Kleiner Berg vor einer Zeile: Anteil des Wegs von 0 bis 1. */
export const BergKlein = ({ anteil }) => <svg class="berg-mini" viewBox="0 0 64 44" aria-hidden="true"><path class="bm-berg" d="M2 42L22 16 30 24 44 4 62 42Z" /><path class="bm-weg" d="M6 40L22 20 30 27 44 6" />{anteil > 0 && <path class="bm-gegangen" d="M6 40L22 20 30 27 44 6" pathLength="100" stroke-dasharray={`${Math.round(anteil * 100)} 200`} />}</svg>
