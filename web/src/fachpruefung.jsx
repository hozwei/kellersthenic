// Fachliche Prüfung des Katalogs in der App (Schritt 3e): „geprüft, mit Belegen“, keine Freigabe durch eine
// Fachperson und keine medizinische Freigabe (Uebungskatalog/11_Fachliche_Pruefung/00_Verfahren.md). Auf der Übungsseite
// Ergebnis, Auflagen, Einsatzbereich, Filter, Warnzeichen, Dosierung je Stufe und Belege; dazu eine Seite zum Verfahren.
import { useEffect, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { begriffe } from './uebungen.jsx'

const STUFEN = ['leicht', 'regulaer', 'hoch']
const spanne = ([a, b]) => (a === b ? String(a) : a + '–' + b)

/** Dosierung einer Stufe als Text, z. B. „2–3 × 8–12 Wiederholungen, Pause 120 s“. */
export function stufeText(dos, s) {
  const x = dos?.stufen?.[s]
  const paar = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)
  if (!x || !paar(x.saetze) || !paar(x.bereich)) return null
  const einheit = t('uebung.pruefung.messgroesse.' + dos.messgroesse)
  return t('uebung.pruefung.stufe_text', { saetze: spanne(x.saetze), bereich: spanne(x.bereich), einheit }) + (x.pause_s ? ' · ' + t('training.pause_n', { n: x.pause_s }) : '')
}

/** Kasten auf der Übungsseite. u: Ausführung (online ganze Daten, offline fuerApp mit sicherheit.einsatz und dosierung). */
export function Pruefangaben({ u }) {
  const [b, setB] = useState(null)
  useEffect(() => { begriffe().then(setB).catch(() => {}) }, [])
  const p = u.sicherheit?.pruefung || 'NICHT_BEWERTET'
  const e = u.sicherheit?.einsatz
  if (p === 'NICHT_BEWERTET' || !e) {
    return <section class="karte pruefung" data-pruefung="NICHT_BEWERTET"><h3>{t('uebung.pruefung.titel')}</h3>
      <p>{t('uebung.pruefung.offen')}</p><p class="leise">{t('uebung.pruefung.nur_vorschau')}</p></section>
  }
  const filter = (l) => (l || []).map(k => b?.beschwerden?.[k]?.beschwerde || k).join(', ')
  const dos = u.dosierung
  return <section class="karte pruefung" data-pruefung={p}>
    <h3>{t('uebung.pruefung.titel')}</h3>
    <p><strong>{t('uebung.pruefung.ergebnis.' + p)}</strong></p>
    <p class="leise">{t('uebung.pruefung.art')} <a href="#fachpruefung">{t('uebung.pruefung.verfahren')}</a></p>
    {p === 'NICHT_FREIGEGEBEN' && <p class="meldung hinweis-admin">{e.grund ? e.grund + ' ' : ''}{t('uebung.pruefung.nur_vorschau')}</p>}
    {e.auflagen?.length ? <><h4>{t('uebung.pruefung.auflagen')}</h4><ul class="auflagen">{e.auflagen.map(a => <li key={a.kennung}>{a.text}</li>)}</ul>
      <p class="leise klein">{t(e.auflagen.every(a => a.kennung === 'A-HILFE') ? 'uebung.pruefung.auflagen_hinweis_hilfe' : 'uebung.pruefung.auflagen_hinweis')}</p></> : null}
    {dos && <><h4>{t('uebung.pruefung.dosierung')}</h4><ul>{STUFEN.map(s => stufeText(dos, s) && <li key={s}><strong>{t('training.stufe.' + s)}:</strong> {stufeText(dos, s)}
      {s === 'leicht' && dos.intervall ? ' · ' + t('training.intervall', { n: spanne(dos.intervall.wiederholungen), e: dos.intervall.entlastung_s }) : ''}</li>)}</ul>
      {dos.hinweis && <p class="leise">{dos.hinweis}</p>}</>}
    <details><summary>{t('uebung.pruefung.mehr')}</summary>
      {e.einsatzbereich && <p><strong>{t('uebung.pruefung.einsatzbereich')}</strong> {e.einsatzbereich}</p>}
      {e.voraussetzungen?.length ? <><h4>{t('uebung.pruefung.voraussetzungen')}</h4><ul>{e.voraussetzungen.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
      {e.ausschluss?.length ? <><h4>{t('uebung.pruefung.ausschluss')}</h4><ul>{e.ausschluss.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
      {e.ausschluss_filter?.length ? <p><strong>{t('uebung.pruefung.filter_aus')}</strong> {filter(e.ausschluss_filter)}</p> : null}
      {e.vorher_klaeren_filter?.length ? <p><strong>{t('uebung.pruefung.filter_klaeren')}</strong> {filter(e.vorher_klaeren_filter)}</p> : null}
      {e.warnzeichen?.length ? <><h4>{t('uebung.pruefung.warnzeichen')}</h4><ul>{e.warnzeichen.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
      {dos?.steigerung && <p><strong>{t('uebung.pruefung.steigerung')}</strong> {dos.steigerung}</p>}
      {dos?.rueckkehr && <p><strong>{t('uebung.pruefung.rueckkehr')}</strong> {dos.rueckkehr}</p>}
      <Belege liste={[...new Set([...(e.belege || []), ...(dos?.belege || [])])]} alle={b?.belege} />
      <p class="leise klein">{t('uebung.pruefung.stand', { datum: e.datum || '–', katalog: e.katalogversion || '–', verfahren: e.verfahren || '–' })}</p>
    </details>
  </section>
}

function Belege({ liste, alle }) {
  if (!liste.length) return null
  return <><h4>{t('uebung.pruefung.belege')}</h4><ul class="belege">{liste.map(k => {
    const x = alle?.[k]
    return <li key={k}>{x?.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.titel}</a> : (x?.titel || k)}{' '}<span class="leise klein">({k})</span></li>
  })}</ul></>
}

/** Seite „Wie die Übungen geprüft sind“ (#fachpruefung). */
export function Fachpruefung() {
  const [b, setB] = useState(null)
  useEffect(() => { begriffe().then(setB).catch(() => {}) }, [])
  return <section class="karte fachpruefung">
    <p><strong>{t('uebung.pruefung.art')}</strong></p>
    {['p1', 'p2', 'p3', 'p4', 'p5'].map(k => <p key={k}>{t('uebung.pruefung.absatz.' + k)}</p>)}
    {b?.auflagen && Object.keys(b.auflagen).length ? <><h3>{t('uebung.pruefung.auflagen')}</h3><ul>{Object.entries(b.auflagen).map(([k, v]) => <li key={k}>{v}</li>)}</ul></> : null}
    <Belege liste={Object.keys(b?.belege || {})} alle={b?.belege} />
  </section>
}
