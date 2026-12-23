// Ein Tag aus dem Kalender: was dort steht, und ein Schnelleintrag mit einem Tipp (Bouldertermin, Bouldern, Training). Uhrzeit und
// Anstrengung lassen sich danach am Eintrag ergänzen.
import { t } from './sprache.js'
import { aendern, speichern, uuid7 } from './speicher.js'
import { boulderMelden } from './coach-plan.js'
import { Blatt, Posten, fest, melden, useEinmal } from './seite.jsx'
import { Symbol } from './teile.jsx'
import { bereicheText, einheitText } from './tage.js'
import { datumText, heuteDatum, tagLang, uhrText } from './worte.js'

/** Ein geplantes Training ist ein Termin ohne Belastung: Es steht im Kalender, der Coach rechnet nicht damit. */
export const TRAININGSTERMIN = 'Training'
export const istTrainingstermin = (d) => d.art === 'andere' && d.status === 'geplant' && d.name === TRAININGSTERMIN

const zeile = (tag, mehr) => ({ art: 'bouldern', name: null, datum: tag, beginn: null, ende: null, status: 'geplant', intensitaet: null, gemeldet_am: null, notiz: null, bereiche: [], ...mehr })

/** tage: Einheiten des Verlaufs, sport: Zeilen der Sporttage; oeffnen({art: 'sport' | 'termin' | 'neu' | 'nachtrag', …}) zeigt das nächste Blatt. */
export function TagBlatt({ tag, einheiten, sport, bouldert, zu, oeffnen }) {
  const heute = heuteDatum(), kommt = tag > heute, [tun, laeuft] = useEinmal()
  const trainings = einheiten.filter(e => e.tag === tag), termine = sport.filter(s => s.daten.datum === tag && s.daten.status !== 'ausgefallen' && (bouldert || s.daten.art === 'andere'))
  const bouldertag = termine.find(s => s.daten.art === 'bouldern')
  /** Sofort speichern; acht Sekunden lang rückgängig. */
  const eintragen = (schliessen, was, daten) => tun(async () => {
    const id = uuid7()
    await speichern('sporttag', id, daten); schliessen()
    melden(t('tagblatt.ok', { was, tag: datumText(tag) }), () => speichern('sporttag', id, null, { loeschen: true }))
  })
  // Bouldern von heute läuft wie „Heute gebouldert“: Ein offener Vorschlag für heute wird dabei zurückgezogen, ein Termin von heute bestätigt.
  // Ein vergangener Termin, zu dem noch nichts gesagt ist, wird bestätigt statt verdoppelt.
  const bouldern = (schliessen) => (tag === heute ? tun(async () => { const r = await boulderMelden(); schliessen(); if (r) melden(r.text, r.zurueck) })
    : bouldertag ? tun(async () => { await aendern('sporttag', bouldertag.id, { status: 'stattgefunden' }); schliessen(); melden(t('tagblatt.ok', { was: t('tagblatt.bouldern'), tag: datumText(tag) }), () => aendern('sporttag', bouldertag.id, { status: 'geplant' })) })
      : eintragen(schliessen, t('tagblatt.bouldern'), zeile(tag, { status: 'stattgefunden' })))
  const wahl = (schliessen) => [
    bouldert && tag >= heute && !bouldertag && { k: 'termin', zeichen: 'tm-termin', name: t('tagblatt.termin'), zusatz: t('tagblatt.geplant'), tun: () => eintragen(schliessen, t('tagblatt.termin'), zeile(tag)) },
    bouldert && !kommt && bouldertag?.daten.status !== 'stattgefunden' && { k: 'bouldern', zeichen: 'tm-bouldern', name: t('tagblatt.bouldern'), zusatz: t('tagblatt.gemacht'), tun: () => bouldern(schliessen) },
    !kommt && { k: 'training', zeichen: 'tm-training', name: t('tagblatt.training'), zusatz: t('tagblatt.gemacht'), tun: () => oeffnen({ art: 'nachtrag', tag }) },
    kommt && !termine.some(s => istTrainingstermin(s.daten)) && { k: 'training-termin', zeichen: 'tm-geplant', name: t('tagblatt.training'), zusatz: t('tagblatt.geplant'), tun: () => eintragen(schliessen, t('tagblatt.training'), zeile(tag, { art: 'andere', name: TRAININGSTERMIN })) }
  ].filter(Boolean)
  const angaben = (d) => fest([d.beginn && t('tagblatt.uhr', { zeit: uhrText(d.beginn) }), d.intensitaet && t('sporttage.int.' + d.intensitaet)].filter(Boolean).join(' · ')) || t(d.status === 'geplant' ? 'tagblatt.uhr_dazu' : 'tagblatt.anstrengung_dazu')
  return <Blatt titel={tagLang(tag)} zu={zu}>{(schliessen) => { const l = wahl(schliessen); return <>
    {trainings.length + termine.length > 0 && <ul class="posten">
      {trainings.map(e => <Posten key={e.id} href={'#einheit/' + e.id} titel={bereicheText(e.bereiche) || t('training.eine_einheit')} zusatz={einheitText({ ...e, bereiche: [] }) || null} data-tag-einheit={e.id} />)}
      {termine.map(s => <Posten key={s.id} titel={s.daten.name || t(s.daten.status === 'geplant' && s.daten.art === 'bouldern' ? 'tagblatt.termin' : 'sporttage.art.' + s.daten.art)} zusatz={istTrainingstermin(s.daten) && !s.daten.beginn ? t('tagblatt.uhr_dazu') : angaben(s.daten)}
        tun={() => oeffnen({ art: s.daten.status === 'geplant' && tag >= heute ? 'termin' : 'sport', zeile: s })} data-tag-termin={s.id} />)}</ul>}
    {l.length > 0 && <div class="schnelleintrag" role="group" aria-label={t('tagblatt.titel')}>{l.map(x => <button key={x.k} type="button" data-schnell={x.k} aria-busy={laeuft || undefined} onClick={x.tun}><i class={'tm ' + x.zeichen} aria-hidden="true" /><b>{x.name}</b><small>{x.zusatz}</small></button>)}</div>}
    <ul class="posten"><Posten titel={t('tagblatt.andere')} zusatz={t('tagblatt.andere_text')} symbol="plus" tun={() => oeffnen({ art: 'neu', tag })} data-schnell="andere" /></ul>
  </> }}</Blatt>
}
