// Zwei Blätter, die überall dasselbe fragen: wie viel Zeit heute ist, und was heute anders ist (müde, ruhig, Beschwerden, Geräte).
import { useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Feld, Hinweis } from './teile.jsx'
import { Abschnitt, Blatt, Stellwert, Zeilenwahl } from './seite.jsx'
import { heuteAendern } from './zustand.js'
import { heuteBeschwerden } from './coach-plan.js'
import { bereicheText } from './tage.js'

/** Zeit für eine Einheit in Minuten (wie im Schema des Servers begrenzt). */
export const ZEIT_MIN = 5, ZEIT_MAX = 240

/** Eigener Wert für die Minuten. */
export function ZeitBlatt({ wert, setzen, zu }) {
  const [w, setW] = useState(String(wert))
  const n = Number(w), gut = Number.isFinite(n) && n >= ZEIT_MIN && n <= ZEIT_MAX
  return <Blatt titel={t('heute.zeit_titel')} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" aria-disabled={!gut || undefined} onClick={() => { if (gut) { setzen(n); schliessen() } }}>{gut ? t('heute.zeit_nehmen', { n: Math.round(n) }) : t('heute.zeit_grenze', { von: ZEIT_MIN, bis: ZEIT_MAX })}</button>}>
    {(schliessen) => <Stellwert name="minuten" label={t('coach.minuten')} wert={w} setzen={setW} schritt={5} min={ZEIT_MIN} max={ZEIT_MAX} einheit={t('heute.min')} fertig={() => { if (gut) { setzen(n); schliessen() } }} />}</Blatt>
}

/** Was heute anders ist, in einer Zeile. */
export function angabenText(h) {
  return [h.beschwerden && t('heute.anders.beschwerden_kurz'), h.muede?.includes('allgemein') && t('heute.anders.muede_kurz'), h.muede?.some(b => b !== 'allgemein') && t('heute.anders.muede_in', { bereiche: bereicheText(h.muede.filter(b => b !== 'allgemein')) }),
    h.ruhig && t('heute.anders.ruhig_kurz'), h.geraete.length > 0 && (h.geraete.length === 1 ? t('heute.anders.geraet_1') : t('heute.anders.geraet_n', { n: h.geraete.length })), h.notiz && t('heute.anders.notiz_kurz')].filter(Boolean).join(' · ')
}
const MUEDE = ['finger_griff', 'zug', 'schulter', 'druck', 'beine', 'rumpf']
/** „Heute ist etwas anders“: Jede Angabe gilt sofort und nur heute. */
export function AndersBlatt({ heute: h, geraete, zu }) {
  const muede = h.muede || [], etwas = !!angabenText(h)
  const [auf] = useState(h.geraete.length > 0) // nur beim Öffnen des Blatts: Das letzte Gerät zurücknehmen klappt die Liste nicht zu
  const bereich = (b, an) => heuteAendern(x => ({ muede: an ? [...new Set([...(x.muede || []), b])] : (x.muede || []).filter(y => y !== b) }))
  const zeilen = [
    { wert: 'muede', name: t('heute.anders.muede'), zusatz: t('heute.anders.muede_text'), an: muede.includes('allgemein') },
    { wert: 'ruhig', name: t('heute.anders.ruhig'), zusatz: t('heute.anders.ruhig_text'), an: !!h.ruhig },
    { wert: 'beschwerden', name: t('heute.anders.beschwerden'), zusatz: t('heute.anders.beschwerden_text'), an: !!h.beschwerden }]
  return <Blatt titel={t('alltag.anders.titel')} zu={zu} fuss={(schliessen) => <div class="paar">
    {etwas && <button type="button" class="nebenknopf" data-anders-zurueck onClick={() => heuteAendern({ muede: [], beschwerden: false, ruhig: false, notiz: '', geraete: [] })}>{t('heute.anders.zuruecksetzen')}</button>}
    <button type="button" class="hauptknopf" onClick={schliessen}>{t('allgemein.fertig')}</button></div>}>
    <p class="leise klein">{t('heute.anders.gilt')}</p>
    <Zeilenwahl art="checkbox" name="anders" legende={t('alltag.anders.titel')} werte={zeilen} setzen={(w, an) => (w === 'beschwerden' ? heuteBeschwerden(an) : w === 'ruhig' ? heuteAendern({ ruhig: an }) : bereich('allgemein', an))} />
    {h.beschwerden && <Hinweis art="fehler">{t('alltag.anders.notruf')}</Hinweis>}
    <Abschnitt titel={t('heute.anders.muede_bereich')}><div class="chips">{MUEDE.map(b => <label key={b}><input type="checkbox" checked={muede.includes(b)} onChange={e => bereich(b, e.currentTarget.checked)} /><span>{t('bereich.kurz.' + b)}</span></label>)}</div></Abschnitt>
    {geraete.length > 0 && <details open={auf}><summary>{t('heute.anders.geraete')}</summary><div class="auf-inhalt">
      <Zeilenwahl art="checkbox" name="geraete" legende={t('heute.anders.geraete')} werte={geraete.map(g => ({ wert: g.id, name: g.name, an: h.geraete.includes(g.id) }))}
        setzen={(id, an) => heuteAendern(x => ({ geraete: an ? [...x.geraete, id] : x.geraete.filter(y => y !== id) }))} /></div></details>}
    <Feld label={t('alltag.anders.notiz')} wert={h.notiz || ''} maxLength={300} placeholder={t('alltag.anders.notiz_platz')} autoComplete="off" uebernehmen={x => { if (x.trim() !== (h.notiz || '')) heuteAendern({ notiz: x.trim() }) }} />
  </Blatt>
}

