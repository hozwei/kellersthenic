// Filter der Übungsliste: gemerkter Stand, das Blatt und die gesetzten Filter als Marken (Befund 7 des Handytests: Die Übungen
// beginnen gleich unter der Suche, alle Filter liegen in einem Blatt).
import { useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Auswahl, Symbol } from './teile.jsx'
import { Blatt, Wahl, useHoch } from './seite.jsx'
import { FUNKTIONEN } from '../../gemeinsam/coach/geraete.js'
import { BEREICHE, MUSKEL_BEREICH } from '../../gemeinsam/coach/katalog.js'
import { OHNE_GERAET, RICHTUNGEN, SORTIERUNGEN, STUFEN, stufenLesen } from '../../gemeinsam/uebungsliste.js'

export const OHNE_FILTER = { ort: '', region: [], muskel: '', bereich: '', funktion: '', stufe: [], technik: [], animation: false }
const VORGABE = { ...OHNE_FILTER, liste: 'alle', status: 'verfuegbar', q: '', sortierung: 'katalog', richtung: 'auf' }
const MERKEN = 'ks.filter'
const STATUS = ['verfuegbar', 'nicht_gewaehlt', 'alle']
export const LISTEN = ['alle', 'favoriten', 'zuletzt']

export function filterLesen() {
  let g = null
  try { g = JSON.parse(sessionStorage.getItem(MERKEN)) } catch {}
  const f = { ...VORGABE, ...(g && typeof g === 'object' ? g : {}) }
  return { ...f, stufe: stufenLesen(f.stufe), technik: stufenLesen(f.technik), region: Array.isArray(f.region) ? f.region.filter(r => BEREICHE.includes(r)) : [], animation: f.animation === true,
    liste: LISTEN.includes(f.liste) ? f.liste : 'alle', status: STATUS.includes(f.status) ? f.status : 'verfuegbar',
    sortierung: SORTIERUNGEN.includes(f.sortierung) ? f.sortierung : 'katalog', richtung: RICHTUNGEN.includes(f.richtung) ? f.richtung : 'auf' }
}
export function filterMerken(f) { try { sessionStorage.setItem(MERKEN, JSON.stringify(f)) } catch {} }

/** Suchtext erst ab zwei Zeichen. */
export const suche = (f) => { const q = f.q.trim(); return q.length < 2 ? '' : q }

const geraetName = (f, b) => (f === OHNE_GERAET ? t('uebungen.ohne_geraet') : b?.funktionen?.[f] || FUNKTIONEN[f]?.name || f)

/** Gesetzte Filter: [Schlüssel, Text], alles, was von der Vorgabe abweicht. Suche und Liste stehen nicht darin (immer sichtbar). */
export function gesetzt(f, b, orte) {
  const l = []
  if (f.status !== 'verfuegbar' && f.liste === 'alle') l.push(['status', t('uebungen.umfang.' + f.status)])
  if (f.ort) l.push(['ort', orte.find(o => o.id === f.ort)?.name || t('uebungen.ort')])
  if (f.region.length) l.push(['region', f.region.map(r => t('bereich.kurz.' + r)).join(', ')])
  if (f.muskel) l.push(['muskel', b?.muskeln?.[f.muskel] || f.muskel])
  if (f.stufe.length) l.push(['stufe', t('uebungen.stufe_kurz') + ' ' + [...f.stufe].sort().join(', ')])
  if (f.funktion) l.push(['funktion', geraetName(f.funktion, b)])
  if (f.bereich) l.push(['bereich', f.bereich])
  if (f.technik.length) l.push(['technik', t('uebung.technik') + ' ' + [...f.technik].sort().join(', ')])
  if (f.animation) l.push(['animation', t('uebungen.mit_animation')])
  return l
}
export const zuruecksetzen = (f) => ({ ...f, ...OHNE_FILTER, status: 'verfuegbar' })
const einenEntfernen = (f, k) => ({ ...f, [k]: k === 'status' ? 'verfuegbar' : OHNE_FILTER[k] })

/** Mehrere Marken zum An- und Abwählen; ohne Wahl gilt alles. */
function Marken({ titel, hinweis, name, werte, gewaehlt, setzen }) {
  return <fieldset><legend>{titel}{hinweis && <small class="leise"> {hinweis}</small>}</legend>
    <div class="chips">{werte.map(([w, text]) => <label key={w}><input type="checkbox" name={name} value={w} checked={gewaehlt.includes(w)} onChange={e => setzen(e.currentTarget.checked ? [...gewaehlt, w].sort() : gewaehlt.filter(x => x !== w))} /><span>{text}</span></label>)}</div></fieldset>
}
/** Auswahl mit Gruppen: Geräte je Bereich (Gewichte, Kraftstation, Hängen …), Muskeln je Körperbereich. */
function Gruppenwahl({ label, name, wert, setzen, oben, gruppen }) {
  return <label class="feld"><span>{label}</span><select name={name} value={wert} onChange={e => setzen(e.currentTarget.value)}>
    {oben.map(([w, text]) => <option key={w} value={w}>{text}</option>)}
    {gruppen.map(([titel, werte]) => <optgroup key={titel} label={titel}>{werte.map(([w, text]) => <option key={titel + w} value={w}>{text}</option>)}</optgroup>)}</select></label>
}

/** Reihenfolge als ein Feld in Klartext: [Sortierung, Richtung]; der Text steht in uebungen.sortierung.<sortierung>_<richtung>. */
const REIHENFOLGEN = [['katalog', 'auf'], ['stufe', 'auf'], ['stufe', 'ab'], ['technik', 'auf'], ['technik', 'ab'], ['name', 'auf'], ['name', 'ab']]

export function FilterBlatt({ filter, setFilter, b, orte, anzahl, zu }) {
  const setze = (k) => (v) => setFilter({ ...filter, [k]: v })
  const genutzt = (b?.funktionen_genutzt || Object.keys(FUNKTIONEN)).filter(f => FUNKTIONEN[f]), geraetBereiche = [...new Set(genutzt.map(f => FUNKTIONEN[f].bereich))]
  const muskeln = b?.muskeln || {}
  // „Weitere Filter“ sind beim Öffnen des Blatts aufgeklappt, wenn dort einer gesetzt ist; ihn wegzunehmen klappt sie nicht zu.
  const [auf] = useState(filter.technik.length > 0 || !!filter.muskel || !!filter.bereich || filter.animation)
  return <Blatt titel={t('uebungen.filter')} zu={zu} fuss={(schliessen) => <>
    <button type="button" class="nebenknopf" data-filter-zurueck onClick={() => setFilter({ ...zuruecksetzen(filter), sortierung: 'katalog', richtung: 'auf' })}>{t('uebungen.zuruecksetzen')}</button>
    <button type="button" class="hauptknopf" onClick={schliessen}>{anzahl === null ? t('uebungen.filter_fertig') : anzahl === 0 ? t('uebungen.keine_treffer') : t(anzahl === 1 ? 'uebungen.eine_zeigen' : 'uebungen.alle_zeigen', { n: anzahl })}</button></>}>
    {filter.liste === 'alle' && <Wahl name="status" legende={t('uebungen.zeigen')} wert={filter.status} setzen={setze('status')} werte={STATUS.map(s => [s, t('uebungen.umfang_kurz.' + s)])} />}
    {orte.length > 1 && <Wahl name="ort" legende={t('uebungen.ort')} wert={filter.ort} setzen={setze('ort')} werte={[['', t('uebungen.alle_orte')], ...orte.map(o => [o.id, o.name])]} />}
    <Marken titel={t('uebungen.koerperbereich')} name="region" werte={BEREICHE.map(r => [r, t('bereich.kurz.' + r)])} gewaehlt={filter.region} setzen={setze('region')} />
    <Marken titel={t('uebungen.schwierigkeit')} hinweis={t('uebungen.schwierigkeit_hinweis')} name="stufe" werte={STUFEN.map(n => [n, String(n)])} gewaehlt={filter.stufe} setzen={setze('stufe')} />
    <Gruppenwahl label={t('uebungen.geraet')} name="funktion" wert={filter.funktion} setzen={setze('funktion')} oben={[['', t('uebungen.alle_geraete')], [OHNE_GERAET, t('uebungen.ohne_geraet')]]}
      gruppen={geraetBereiche.map(x => [t('bereich.' + x), genutzt.filter(f => FUNKTIONEN[f].bereich === x).map(f => [f, geraetName(f, b)])])} />
    <label class="feld"><span>{t('uebungen.sortieren')}</span><select name="folge" value={filter.sortierung + '_' + filter.richtung} onChange={e => { const [sortierung, richtung] = e.currentTarget.value.split('_'); setFilter({ ...filter, sortierung, richtung }) }}>
      {REIHENFOLGEN.map(([n, r]) => <option key={n + r} value={n + '_' + r}>{t(`uebungen.sortierung.${n}_${r}`)}</option>)}</select></label>
    <details open={auf}><summary>{t('uebungen.weitere_filter')}</summary><div class="auf-inhalt">
      <Gruppenwahl label={t('uebungen.muskel')} name="muskel" wert={filter.muskel} setzen={setze('muskel')} oben={[['', t('uebungen.alle_muskeln')]]}
        gruppen={Object.entries(MUSKEL_BEREICH).map(([r, l]) => [t('coach.bereich.' + r), l.filter(m => muskeln[m]).map(m => [m, muskeln[m]])])} />
      <Auswahl label={t('uebungen.bereich')} name="bereich" wert={filter.bereich} setzen={setze('bereich')} optionen={[['', t('uebungen.alle_bereiche')], ...(b?.bereiche || []).map(x => [x, x])]} />
      <Marken titel={t('uebung.technik')} hinweis={t('uebungen.technik_hinweis')} name="technik" werte={STUFEN.map(n => [n, String(n)])} gewaehlt={filter.technik} setzen={setze('technik')} />
      <label class="schalter"><input type="checkbox" name="animation" checked={filter.animation} onChange={e => setze('animation')(e.currentTarget.checked)} /><span>{t('uebungen.nur_animation')}</span></label>
    </div></details>
  </Blatt>
}
/** Häufige Filter als Marken (am Rechner links): Hangboard, ohne Gerät, mit Animation, Beweglichkeit, Ausdauer; nur, was der Katalog hat. */
const schnelle = (b) => [b?.funktionen_genutzt?.includes('drehboard') && ['funktion', 'drehboard'], ['funktion', OHNE_GERAET], ['animation', true],
  ...[/beweglich|mobil/i, /ausdauer/i].map(r => { const x = b?.bereiche?.find(y => r.test(y)); return x && ['bereich', x] })].filter(Boolean)
const schnellText = ([k, w], b) => (k === 'animation' ? t('uebungen.mit_animation') : k === 'funktion' ? (w === 'drehboard' ? t('hangboard.titel') : geraetName(w, b)) : w)
export const Schnellwahl = ({ filter, setFilter, b }) => <fieldset class="chips schnellwahl-filter"><legend class="nur-vorleser">{t('uebungen.schnellwahl')}</legend>
  {schnelle(b).map(([k, w]) => <label key={k + w}><input type="checkbox" name="schnell" value={k + ':' + w} checked={filter[k] === w} onChange={e => setFilter({ ...filter, [k]: e.currentTarget.checked ? w : OHNE_FILTER[k] })} /><span>{schnellText([k, w], b)}</span></label>)}</fieldset>
/** Gesetzte Filter unter der Wahl; ein Tipp entfernt einen. */
export const Gesetzte = ({ filter, setFilter, b, orte }) => {
  const hoch = useHoch(), schon = hoch ? schnelle(b).filter(([k, w]) => filter[k] === w).map(x => x[0]) : [], l = gesetzt(filter, b, orte).filter(([k]) => !schon.includes(k))
  return l.length > 0 && <div class="gesetzte">{l.map(([k, text]) => <button key={k} type="button" class="gesetzt" data-gesetzt={k} aria-label={t('uebungen.filter_entfernen', { wer: text })} onClick={() => setFilter(einenEntfernen(filter, k))}><span>{text}</span><Symbol name="zu" /></button>)}</div>
}
