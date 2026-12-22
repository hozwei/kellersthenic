// Lizenzen und Nennungen in der App (Abgleich L10, Anforderung „Entschieden“: CC BY und OFL verlangen die Nennung).
// Die Texte kommen beim Bau aus NENNUNGEN.md, LICENSE und der Lizenz der Schrift in die App (Import als Text), damit die
// Seite ohne Netz geht und immer zum Stand des Image passt. NENNUNGEN.md wird hier mit einem kleinen Leser für genau die
// dort benutzten Formen gezeigt (Überschriften, Absätze, Tabellen, Links, Code), ohne HTML aus dem Text zu übernehmen.
import nennungen from '../../NENNUNGEN.md' with { type: 'text' }
import lizenz from '../../LICENSE' with { type: 'text' }
import schriftLizenz from '../schrift/Manrope-Lizenz.txt' with { type: 'text' }
// MIT verlangt den Vermerk jeder gebündelten Bibliothek: Preact bringt seine Lizenzdatei mit; qrcode-generator (2.x) hat keine,
// der Vermerk steht im Kopf seines Quelltexts (dist/qrcode.mjs) und kommt hier mit dem Erlaubnistext der MIT-Lizenz.
import preactLizenz from '../../node_modules/preact/LICENSE' with { type: 'text' }
import { t } from './sprache.js'
import { bloecke } from './nennungen.js'
import { Abschnitt, Buehne, Rollend, Seite } from './seite.jsx'

/** Nur Links ins Netz werden Links; Pfade im Repo (README.md, docs/…) bleiben Text, die Seite zeigt die Lizenzen selbst. */
const extern = (url) => /^https:\/\/[^\s]+$/.test(url)

/** Inline: [Text](URL), `Code`, **fett**. Gibt Preact-Kinder zurück. */
export function inline(text) {
  const teile = []
  const muster = /\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*/g
  let rest = 0, m
  while ((m = muster.exec(text))) {
    if (m.index > rest) teile.push(text.slice(rest, m.index))
    if (m[1] !== undefined) teile.push(extern(m[2]) ? <a href={m[2]} target="_blank" rel="noopener noreferrer">{inline(m[1])}</a> : inline(m[1]))
    else if (m[3] !== undefined) teile.push(<code>{m[3]}</code>)
    else teile.push(<strong>{inline(m[4])}</strong>)
    rest = muster.lastIndex
  }
  if (rest < text.length) teile.push(text.slice(rest))
  return teile
}

function Block({ b }) {
  if (b.art === 'h1') return null // Die Seite hat ihren eigenen Titel
  if (b.art === 'h2') return <h2>{inline(b.text)}</h2>
  if (b.art === 'h3') return <h3>{inline(b.text)}</h3>
  if (b.art === 'p') return <p>{inline(b.text)}</p>
  return <Rollend klasse="tabelle"><table>
    <thead><tr>{b.kopf.map((k, i) => <th key={i} scope="col">{inline(k)}</th>)}</tr></thead>
    <tbody>{b.zeilen.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody>
  </table></Rollend>
}

/** Erlaubnistext der MIT-Lizenz (ab „Permission is hereby granted“) aus LICENSE. */
const erlaubnis = lizenz.slice(lizenz.indexOf('Permission is hereby granted'))
const BIBLIOTHEKEN = [
  ['Preact', preactLizenz],
  ['qrcode-generator', 'MIT License\n\nCopyright (c) 2009 Kazuhiko Arase\n\n' + erlaubnis]
]

export function Lizenzen() {
  const teile = bloecke(nennungen)
  return <Seite titel={t('nav.lizenzen')} zurueck="mehr">
    <Buehne><h1 class="ansage">{t('lizenzen.text')}</h1></Buehne>
    <div class="weiteres lizenzen">
      <div class="fliess">{teile.map((b, i) => <Block key={i} b={b} />)}</div>
      <Abschnitt titel={t('lizenzen.mit')}><pre class="lizenztext">{lizenz}</pre></Abschnitt>
      <Abschnitt titel={t('lizenzen.bibliotheken')}>{[[t('lizenzen.ofl'), schriftLizenz], ...BIBLIOTHEKEN].map(([name, text]) => <details key={name}><summary>{name}</summary><div class="auf-inhalt"><pre class="lizenztext">{text}</pre></div></details>)}</Abschnitt>
    </div>
  </Seite>
}
