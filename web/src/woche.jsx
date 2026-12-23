// „Heute“ am Rechner, rechte Spalte: die Woche mit Schnelleintrag, der Weg in Einheiten, der nächste Bouldertermin und womit man anfangen kann.
import { t } from './sprache.js'
import { useWert } from './bestand.js'
import { indexLesen } from './offline.js'
import { Abschnitt, Posten, fest } from './seite.jsx'
import { boardStand } from './hangboard.jsx'
import { laeuftNoch } from './einheit-stand.jsx'
import { bereicheText } from './tage.js'
import { GRUNDTEST_MINUTEN } from '../../gemeinsam/coach/tests.js'
import { datumPlus } from '../../gemeinsam/coach/zeit.js'
import { heuteDatum, tagLang, uhrText, wochentag, zielName } from './worte.js'
import { wegStand } from '../../gemeinsam/meilensteine.js'

const montag = (tag) => datumPlus(tag, -((new Date(tag + 'T12:00:00').getDay() + 6) % 7))

/**
 * Was an einem Tag steht: {art, zeichen, text}. Training und Bouldern stehen zusammen da; sonst geht Gemachtes vor Geplantem und Bouldern vor
 * anderem (wie im Kalender). Eine vergessene, nie beendete Einheit zählt als Training, nur die gerade laufende noch nicht.
 */
function eintrag(tag, tage, sport) {
  const e = tage.einheiten.filter(x => x.tag === tag && !laeuftNoch({ daten: x.einheit })), minuten = e.reduce((a, x) => a + (x.minuten || 0), 0)
  const am = (status) => { const l = sport.filter(x => x.daten.datum === tag && x.daten.status === status); return (l.find(x => x.daten.art === 'bouldern') || l[0])?.daten }
  const war = am('stattgefunden'), soll = tag >= heuteDatum() ? am('geplant') : null, name = (d) => d.name || t('sporttage.art.' + d.art)
  if (e.length) {
    const auch = war?.art === 'bouldern'
    return { art: 'training', zeichen: auch ? ['training', 'bouldern'] : ['training'], text: [bereicheText([...new Set(e.flatMap(x => x.bereiche))].slice(0, 2)) || t('training.eine_einheit'), minuten ? t('zeit.min', { n: minuten }) : '', auch ? t('training.dazu_gebouldert') : ''] }
  }
  if (war) return { art: war.art, zeichen: [war.art], text: [name(war)] }
  if (soll) return { art: 'termin', zeichen: [soll.art === 'bouldern' ? 'termin' : 'geplant'], text: [name(soll), soll.beginn ? uhrText(soll.beginn) : t('tage.geplant')] }
  return { art: null, zeichen: [], text: [] }
}

/** oeffnen(tag): Schnelleintrag für diesen Tag. */
export function Woche({ tage, sport, bouldert, wunsch, oeffnen }) {
  const heute = heuteDatum(), ab = montag(heute), sicht = bouldert ? sport : sport.filter(s => s.daten.art !== 'bouldern')
  const unter = wunsch?.haeufigkeit ? t(wunsch.erreicht ? 'heute.woche_erreicht' : 'alltag.wunsch.woche', { n: wunsch.woche_tage, ziel: wunsch.haeufigkeit }) : t(bouldert ? 'woche.text' : 'woche.text_ohne')
  return <Abschnitt titel={t('woche.titel')} unter={unter} data-woche>
    <ol class="woche">{Array.from({ length: 7 }, (_, i) => {
      const tag = datumPlus(ab, i), x = eintrag(tag, tage, sicht), text = x.text.filter(Boolean)
      return <li key={tag}><button type="button" class={x.art ? 'wo-' + x.art : undefined} aria-current={tag === heute ? 'date' : undefined} data-woche-tag={tag} aria-label={[tagLang(tag), ...text].join(', ')} onClick={() => oeffnen(tag)}>
        <b>{wochentag(tag)} {Number(tag.slice(8))}</b><i class="wo-zeichen" aria-hidden="true">{x.zeichen.map(z => <i key={z} class={'tm tm-' + z} />)}</i>
        {text.map((y, k) => <span key={k}>{fest(y)}</span>)}{!text.length && tag === heute && <span>{t('woche.heute')}</span>}</button></li>
    })}</ol>
  </Abschnitt>
}

const PUNKTE = [[14, 52], [180, 38], [346, 24], [506, 14]], LINIE = 'M14 52C80 52 110 38 180 38S280 24 346 24 440 14 506 14'
/** Ziel und Weg in Einheiten: runde Marken, der gegangene Teil farbig. */
export function Weg({ ziel, n }) {
  const w = wegStand(n)
  return <a class="weg-karte" href="#ziele" data-weg={n}><h2 class="kapitel">{ziel ? zielName(ziel) : t('mehr.kein_ziel')}</h2>
    <p class="leise klein">{n === 0 ? t('weg.anfang') : t(w.fehlen === 1 ? 'weg.noch_1' : 'weg.noch_n', { n, fehlen: w.fehlen, marke: w.naechste, einheiten: t(n === 1 ? 'fortschritt.einheit' : 'fortschritt.einheiten') })}</p>
    <svg viewBox="0 0 520 84" aria-hidden="true"><path class="weg-linie" d={LINIE} />{w.anteil > 0 && <path class="weg-gegangen" d={LINIE} pathLength="100" stroke-dasharray={`${(w.anteil * 100).toFixed(1)} 200`} />}
      {w.marken.map((m, i) => <g key={i} class={m <= n ? 'weg-erreicht' : m === w.naechste ? 'weg-naechste' : undefined}><circle cx={PUNKTE[i][0]} cy={PUNKTE[i][1]} r="10" /><text x={PUNKTE[i][0]} y={PUNKTE[i][1] + 30} text-anchor={i === 0 ? 'start' : i === 3 ? 'end' : 'middle'} dx={i === 0 ? -10 : i === 3 ? 10 : 0}>{m}</text></g>)}</svg></a>
}

/** Der nächste Bouldertermin und was er für den Plan heißt. */
export function NaechsterTermin({ sport }) {
  const heute = heuteDatum(), z = (sport || []).filter(s => s.daten.art === 'bouldern' && s.daten.status === 'geplant' && s.daten.datum >= heute).sort((a, b) => (a.daten.datum + (a.daten.beginn || '') < b.daten.datum + (b.daten.beginn || '') ? -1 : 1))[0]
  return z ? <ul class="posten"><Posten href="#ziele/sporttage" titel={t('woche.bouldern', { tag: tagLang(z.daten.datum) }) + (z.daten.beginn ? ', ' + t('tagblatt.uhr', { zeit: uhrText(z.daten.beginn) }) : '')} zusatz={t('woche.bouldern_text')} data-naechster-termin /></ul> : null
}

/** Womit man anfangen kann, solange es noch wenig zurückzublicken gibt. */
export function Kennenlernen({ test }) {
  const ix = useWert(indexLesen), n = ix?.verfuegbar?.length
  return <Abschnitt titel={t('kennenlernen.titel')} klasse="nur-breit" data-kennenlernen><ul class="posten">
    {test && <Posten href="#test" titel={t('heute.test')} zusatz={t('heute.test_text', { minuten: GRUNDTEST_MINUTEN })} />}
    {boardStand(ix) && <Posten href="#hangboard" titel={t('hangboard.eintrag')} zusatz={t('hangboard.eintrag_text')} />}
    <Posten href="#uebungen" titel={t('kennenlernen.uebungen')} zusatz={n ? t('kennenlernen.uebungen_text', { n }) : null} />
    <Posten href="#vorlage/neu" titel={t('kennenlernen.eigene')} zusatz={t('kennenlernen.eigene_text')} /></ul></Abschnitt>
}
