// Zweite Menüleiste am Rechner: eine lange Seite in wenige Bereiche geteilt, von denen einer offen ist. Die Wahl gehört zum Eintrag im
// Verlauf, damit „Zurück“ wieder denselben Bereich zeigt.
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'

/** Der gemerkte Bereich; ein anderer Griff derselben Animation (ohneScroll) behält den offenen. */
const gemerkt = (kennung) => { const s = history.state; return s?.reiter && (s.reiter[0] === kennung || s.ohneScroll) ? s.reiter[1] : null }
/** reiter: [[Schlüssel, Name, Inhalt]]; oben: steht über der Leiste (Hinweise). Pfeiltasten, Pos1 und Ende wechseln wie bei Registern üblich. */
export function Reiterseite({ kennung, reiter, oben }) {
  const [wahl, setWahl] = useState(() => gemerkt(kennung)), ref = useRef(null)
  useLayoutEffect(() => setWahl(gemerkt(kennung)), [kennung])
  const an = reiter.find(r => r[0] === wahl) || reiter[0]
  const waehlen = (k) => { setWahl(k); history.replaceState({ ...history.state, reiter: [kennung, k] }, ''); ref.current?.closest('.weiteres')?.scrollTo?.({ top: 0 }) }
  const taste = (e) => {
    const i = reiter.indexOf(an), n = { ArrowRight: (i + 1) % reiter.length, ArrowLeft: (i + reiter.length - 1) % reiter.length, Home: 0, End: reiter.length - 1 }[e.key]
    if (n === undefined) return
    e.preventDefault(); waehlen(reiter[n][0]); ref.current.children[n].focus()
  }
  return <div class="weiteres weiteres-reiter" data-uebung-seite={kennung}>
    {oben}
    <div class="reiter" role="tablist" aria-label={t('uebung.reiter')} ref={ref} onKeyDown={taste}>{reiter.map(([k, name]) => <button key={k} type="button" role="tab" id={'reiter-' + k} aria-selected={k === an[0]} aria-controls="reiter-inhalt" tabIndex={k === an[0] ? 0 : -1} data-reiter={k} onClick={() => waehlen(k)}>{name}</button>)}</div>
    <div class="reiter-inhalt" role="tabpanel" id="reiter-inhalt" aria-labelledby={'reiter-' + an[0]}>{an[2]}</div>
  </div>
}
