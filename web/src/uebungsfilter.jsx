// Kopf der Übungsliste: Suche, Filterblatt, Sortierung und die gesetzten Filter als Marken (Befund 7 des Handytests:
// die Übungen beginnen gleich unter einer Suchzeile, alle Filter liegen in einem Blatt).
import { useEffect, useRef } from 'preact/hooks'
import { t } from './sprache.js'
import { Auswahl, Symbol } from './teile.jsx'
import { FUNKTIONEN } from '../../gemeinsam/coach/geraete.js'
import { OHNE_GERAET, RICHTUNGEN, SORTIERUNGEN, STUFEN, stufenLesen } from '../../gemeinsam/uebungsliste.js'

export const OHNE_FILTER = { ort: '', muskel: '', bereich: '', funktion: '', stufe: [], technik: [], animation: false }
const VORGABE = { ...OHNE_FILTER, status: 'verfuegbar', q: '', sortierung: 'katalog', richtung: 'auf' }
const MERKEN = 'ks.filter'
const STATUS = ['verfuegbar', 'nicht_gewaehlt', 'alle']

export function filterLesen() {
  let g = null
  try { g = JSON.parse(sessionStorage.getItem(MERKEN)) } catch {}
  const f = { ...VORGABE, ...(g && typeof g === 'object' ? g : {}) }
  return { ...f, stufe: stufenLesen(f.stufe), technik: stufenLesen(f.technik), animation: f.animation === true, status: STATUS.includes(f.status) ? f.status : 'verfuegbar',
    sortierung: SORTIERUNGEN.includes(f.sortierung) ? f.sortierung : 'katalog', richtung: RICHTUNGEN.includes(f.richtung) ? f.richtung : 'auf' }
}
export function filterMerken(f) { try { sessionStorage.setItem(MERKEN, JSON.stringify(f)) } catch {} }

/** Suchtext erst ab zwei Zeichen. */
export const suche = (f) => { const q = f.q.trim(); return q.length < 2 ? '' : q }

/** Abfrage für GET /katalog/uebungen; Vorgaben des Servers bleiben weg. */
export function abfrage(f) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...f, q: suche(f) })) {
    if (!(k in VORGABE) || v === '' || v === false || (Array.isArray(v) && !v.length) || (k === 'sortierung' && v === 'katalog') || (k === 'richtung' && v === 'auf')) continue
    p.set(k, String(v))
  }
  return p
}

const geraetName = (f, b) => (f === OHNE_GERAET ? t('uebungen.ohne_geraet') : b?.funktionen?.[f] || FUNKTIONEN[f]?.name || f)

/** Gesetzte Filter: [Schlüssel, Text], alles, was von der Vorgabe abweicht. Suche und Reihenfolge stehen nicht darin (immer sichtbar). */
export function gesetzt(f, b, orte) {
  const l = []
  if (f.status !== 'verfuegbar') l.push(['status', t('uebungen.umfang.' + f.status)])
  if (f.stufe.length) l.push(['stufe', t('uebungen.stufe_kurz') + ' ' + [...f.stufe].sort().join(', ')])
  if (f.technik.length) l.push(['technik', t('uebung.technik') + ' ' + [...f.technik].sort().join(', ')])
  if (f.animation) l.push(['animation', t('uebungen.mit_animation')])
  if (f.bereich) l.push(['bereich', f.bereich])
  if (f.funktion) l.push(['funktion', geraetName(f.funktion, b)])
  if (f.muskel) l.push(['muskel', b?.muskeln?.[f.muskel] || f.muskel])
  if (f.ort) l.push(['ort', orte.find(o => o.id === f.ort)?.name || t('uebungen.ort')])
  return l
}

function Stufenwahl({ titel, hinweis, werte, setzen, farbig }) {
  return <fieldset class="chips"><legend>{titel} <small class="leise">{hinweis}</small></legend>
    <div class="chip-reihe gleich">{STUFEN.map(n => <label key={n} class="chip" data-stufe={farbig ? n : undefined}>
      <input type="checkbox" class="nur-vorleser" checked={werte.includes(n)} onChange={e => setzen(e.currentTarget.checked ? [...werte, n].sort() : werte.filter(x => x !== n))} />
      <span>{n}</span></label>)}</div>
  </fieldset>
}

/** Geräte je Bereich (Gewichte, Kraftstation, Hängen …), nur die im Katalog benutzten. */
function GeraetWahl({ b, wert, setzen }) {
  const genutzt = (b?.funktionen_genutzt || Object.keys(FUNKTIONEN)).filter(f => FUNKTIONEN[f])
  const bereiche = [...new Set(genutzt.map(f => FUNKTIONEN[f].bereich))]
  return <label class="feld"><span>{t('uebungen.geraet')}</span>
    <select value={wert} onChange={e => setzen(e.currentTarget.value)}>
      <option value="">{t('uebungen.alle_geraete')}</option>
      <option value={OHNE_GERAET}>{t('uebungen.ohne_geraet')}</option>
      {bereiche.map(x => <optgroup key={x} label={t('bereich.' + x)}>{genutzt.filter(f => FUNKTIONEN[f].bereich === x).map(f => <option key={f} value={f}>{geraetName(f, b)}</option>)}</optgroup>)}
    </select></label>
}

function Blatt({ filter, setze, setFilter, b, orte, anzahl, schliessen }) {
  const d = useRef(null)
  useEffect(() => { const x = d.current; if (!x.open) x.showModal(); return () => { if (x.open) x.close() } }, [])
  const muskeln = b ? Object.entries(b.muskeln).sort((x, y) => x[1].localeCompare(y[1], 'de')) : []
  const zu = () => d.current.close()
  return <dialog ref={d} class="blatt" aria-labelledby="filter-titel" onClose={schliessen} onClick={e => { if (e.target === e.currentTarget) zu() }}>
    <div class="blatt-kopf"><h2 id="filter-titel">{t('uebungen.filter')}</h2>
      <button type="button" class="zweit rund" aria-label={t('allgemein.schliessen')} onClick={zu}><Symbol name="zu" /></button></div>
    <div class="blatt-inhalt">
      <fieldset class="chips"><legend>{t('uebungen.zeigen')}</legend>
        <div class="chip-reihe">{STATUS.map(s => <label key={s} class="chip"><input type="radio" class="nur-vorleser" name="status" checked={filter.status === s} onChange={() => setze('status')(s)} />
          <span>{t('uebungen.umfang.' + s)}</span></label>)}</div>
      </fieldset>
      <Stufenwahl titel={t('uebungen.schwierigkeit')} hinweis={t('uebungen.schwierigkeit_hinweis')} werte={filter.stufe} setzen={setze('stufe')} farbig />
      <Stufenwahl titel={t('uebung.technik')} hinweis={t('uebungen.technik_hinweis')} werte={filter.technik} setzen={setze('technik')} />
      <fieldset class="chips"><legend>{t('uebungen.animation')}</legend>
        <div class="chip-reihe"><label class="chip"><input type="checkbox" class="nur-vorleser" checked={filter.animation} onChange={e => setze('animation')(e.currentTarget.checked)} />
          <span>{t('uebungen.nur_animation')}</span></label></div>
      </fieldset>
      <div class="raster">
        <Auswahl label={t('uebungen.bereich')} wert={filter.bereich} setzen={setze('bereich')} optionen={[['', t('uebungen.alle_bereiche')], ...(b?.bereiche || []).map(x => [x, x])]} />
        <GeraetWahl b={b} wert={filter.funktion} setzen={setze('funktion')} />
        <Auswahl label={t('uebungen.muskel')} wert={filter.muskel} setzen={setze('muskel')} optionen={[['', t('uebungen.alle_muskeln')], ...muskeln]} />
        {orte.length > 1 && <Auswahl label={t('uebungen.ort')} wert={filter.ort} setzen={setze('ort')} optionen={[['', t('uebungen.alle_orte')], ...orte.map(o => [o.id, o.name])]} />}
      </div>
    </div>
    <div class="blatt-fuss">
      <button type="button" class="zweit" onClick={() => setFilter({ ...filter, ...OHNE_FILTER, status: 'verfuegbar' })}>{t('uebungen.zuruecksetzen')}</button>
      <button type="button" class="los" onClick={zu}>{anzahl === null ? t('uebungen.filter_fertig') : anzahl === 0 ? t('uebungen.keine_treffer') : t(anzahl === 1 ? 'uebungen.eine_zeigen' : 'uebungen.alle_zeigen', { n: anzahl })}</button>
    </div>
  </dialog>
}

/** Reihenfolge als ein Feld in Klartext: [Sortierung, Richtung]; der Text steht in uebungen.sortierung.<sortierung>_<richtung>. */
const REIHENFOLGEN = [['katalog', 'auf'], ['stufe', 'auf'], ['stufe', 'ab'], ['technik', 'auf'], ['technik', 'ab'], ['name', 'auf'], ['name', 'ab']]
const folgeText = (n, r) => t(`uebungen.sortierung.${n}_${r}`)

export function Listenkopf({ filter, setFilter, b, orte, anzahl, offen, setOffen }) {
  const setze = (k) => (v) => setFilter({ ...filter, [k]: v })
  const marken = gesetzt(filter, b, orte)
  const folge = REIHENFOLGEN.some(([n, r]) => n === filter.sortierung && r === filter.richtung) ? [filter.sortierung, filter.richtung] : REIHENFOLGEN[0]
  return <>
    <form class="suchleiste" role="search" onSubmit={e => { e.preventDefault(); document.activeElement?.blur?.() }}>
      <label class="suchfeld"><span class="nur-vorleser">{t('uebungen.suche')}</span><Symbol name="suche" />
        <input type="search" enterkeyhint="search" autocomplete="off" value={filter.q} maxLength={80} onInput={e => setze('q')(e.currentTarget.value)} placeholder={t('uebungen.suche_platz')} /></label>
      <button type="button" class="zweit filter-knopf" aria-haspopup="dialog" onClick={() => setOffen(true)}>
        <Symbol name="filter" /><span>{t('uebungen.filter')}</span>{marken.length > 0 && <span class="zahl">{marken.length}<span class="nur-vorleser"> {t('uebungen.filter_aktiv')}</span></span>}</button>
    </form>
    <div class="listenkopf">
      <p class="anzahl" aria-live="polite">{anzahl !== null && t(anzahl === 1 ? 'uebungen.eine' : 'uebungen.anzahl', { n: anzahl })}</p>
      {/* Sichtbar ist nur der Text der Wahl; die Auswahl des Systems liegt unsichtbar darüber und behält Tastatur und Vorleseprogramm */}
      <label class="sortierung"><span class="nur-vorleser">{t('uebungen.sortieren')}</span>
        <span class="wahl" aria-hidden="true">{folgeText(...folge)}</span><Symbol name="mehr_unten" />
        <select value={folge.join('_')} onChange={e => { const [sortierung, richtung] = e.currentTarget.value.split('_'); setFilter({ ...filter, sortierung, richtung }) }}>
          {REIHENFOLGEN.map(([n, r]) => <option key={n + r} value={n + '_' + r}>{folgeText(n, r)}</option>)}</select></label>
    </div>
    {marken.length > 0 && <div class="filter-aktiv">{marken.map(([k, text]) => <button key={k} type="button" class="gesetzt" aria-label={t('uebungen.filter_entfernen', { wer: text })}
      onClick={() => setze(k)(k === 'status' ? 'verfuegbar' : OHNE_FILTER[k])}><span>{text}</span><Symbol name="zu" /></button>)}</div>}
    {offen && <Blatt filter={filter} setze={setze} setFilter={setFilter} b={b} orte={orte} anzahl={anzahl} schliessen={() => setOffen(false)} />}
  </>
}
