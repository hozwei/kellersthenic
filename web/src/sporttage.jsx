// Sporttage: Bouldern und anderer Sport, den die Person selbst einträgt. Der Coach plant darum herum; er plant und bewertet das Bouldern nie.
import { useState } from 'preact/hooks'
import { t } from './sprache.js'
import { useZeilen } from './bestand.js'
import { aendern, speichern, uuid7 } from './speicher.js'
import { Abschnitt, Blatt, Buehne, Posten, Seite, Wahl, ansage, fest, melden, useEinmal } from './seite.jsx'
import { Feld, Hinweis } from './teile.jsx'
import { endeAus } from './zustand.js'
import { useBouldern } from './tage.js'
import { datumText, heuteDatum, jetztIso, tagLang, uhrText } from './worte.js'
import { istTrainingstermin } from './tag-blatt.jsx'
import { BEREICHE } from '../../gemeinsam/coach/index.js'

const nameVon = (d) => d.name || t('sporttage.art.' + d.art)
const INTENSITAET = ['leicht', 'regulaer', 'sehr_fordernd']
const Anstrengung = ({ frage = 'sporttage.wie', wert, setzen }) => <><h3>{t(frage)}</h3><Wahl name="intensitaet" legende={t('sporttage.anstrengung')} werte={INTENSITAET.map(w => [w, t('sporttage.int.' + w)])} wert={wert} setzen={w => setzen(w === wert ? null : w)} /></>
/** Beanspruchte Bereiche einer anderen Aktivität; ohne Angabe zählt sie nicht für die Erholung. */
const Bereiche = ({ liste, setzen }) => <div class="gruppe-eng"><h3>{t('alltag.sport.bereiche')}</h3>
  <fieldset class="chips"><legend class="nur-vorleser">{t('alltag.sport.bereiche')}</legend>
    {BEREICHE.filter(b => b !== 'nacken').map(b => <label key={b}><input type="checkbox" data-sport-bereich={b} checked={liste.includes(b)} onChange={e => setzen(e.currentTarget.checked ? [...liste, b] : liste.filter(x => x !== b))} /><span>{t('bereich.kurz.' + b)}</span></label>)}</fieldset>
  <p class="leise klein">{t('alltag.sport.bereiche_hinweis')}</p></div>
/** Zeile löschen, acht Sekunden lang rückgängig. */
const loeschen = async (s) => { await speichern('sporttag', s.id, null, { loeschen: true }); melden(t('sporttage.geloescht'), () => speichern('sporttag', s.id, s.daten)) }

/** Ein Sporttag, der stattgefunden hat (oder haben sollte): Ende, Anstrengung, bei anderem Sport die Bereiche. */
export function SporttagBlatt({ zeile, zu }) {
  const s = useZeilen('sporttag')?.find(x => x.id === zeile.id) ?? zeile, d = s.daten, boulder = d.art === 'bouldern'
  const [ende, setEnde] = useState(null) // null: nichts eingegeben, das Feld zeigt die gespeicherte Zeit
  const [fehler, setFehler] = useState(null)
  const sichern = async () => {
    if (ende === null) return true
    const r = endeAus(s, ende)
    setFehler(r.fehler || null)
    if (!r.fehler) await aendern('sporttag', s.id, { ende: r.ende })
    return !r.fehler
  }
  const doch = async () => { const vorher = d.status; await aendern('sporttag', s.id, { status: 'ausgefallen' }); melden(t('sporttage.zaehlt_nicht'), () => aendern('sporttag', s.id, { status: vorher })) }
  const titel = t('sporttage.am', { was: nameVon(d), tag: datumText(d.datum) })
  if (d.status === 'geplant') return <Blatt titel={titel} zu={zu} fuss={(schliessen) => <div class="paar paar-gleich">
    <button type="button" class="nebenknopf" data-war-nicht onClick={async () => { await doch(); schliessen() }}>{t('sporttage.war_nicht')}</button>
    <button type="button" class="nebenknopf" data-war onClick={() => aendern('sporttag', s.id, { status: 'stattgefunden' })}>{t('sporttage.war')}</button></div>}>
    <p>{t('sporttage.war_frage')}</p></Blatt>
  return <Blatt titel={titel} zu={zu} fuss={(schliessen) => <>
    <button type="button" class="hauptknopf" data-fertig onClick={async () => { if (await sichern()) schliessen() }}>{t('allgemein.fertig')}</button>
    <button type="button" class="stillknopf" data-doch-nicht onClick={async () => { await doch(); schliessen() }}>{t(boulder ? 'sporttage.doch_nicht' : 'sporttage.doch_ausgefallen')}</button></>}>
    <div class="gruppe-eng"><Anstrengung wert={d.intensitaet} setzen={w => aendern('sporttag', s.id, { intensitaet: w })} />
      {boulder && <p class="leise klein">{t('sporttage.wozu')}</p>}</div>
    <Feld label={t(boulder ? 'sporttage.ende_bouldern' : 'sporttage.ende')} type="time" value={ende ?? uhrText(d.ende)} onInput={e => { setEnde(e.currentTarget.value); setFehler(null) }} onBlur={sichern} />
    {fehler && <Hinweis art="fehler">{t(fehler)}</Hinweis>}
    {!boulder && <Bereiche liste={d.bereiche || []} setzen={bereiche => aendern('sporttag', s.id, { bereiche })} />}
  </Blatt>
}

/** Termin anlegen oder ändern. Ein vergangener Tag wird als stattgefunden eingetragen. vorgabe: {art, datum} für einen neuen. */
export function TerminBlatt({ zeile, zeilen, bouldert, vorgabe, zu }) {
  const d = zeile?.daten, heute = heuteDatum()
  const [w, setW] = useState({ art: d?.art ?? vorgabe?.art ?? (bouldert ? 'bouldern' : 'andere'), name: d?.name ?? '', datum: d?.datum ?? vorgabe?.datum ?? '', uhr: uhrText(d?.beginn), intensitaet: d?.intensitaet ?? null, bereiche: d?.bereiche ?? [], erledigt: false })
  const [fehler, setFehler] = useState(null)
  const [tun, laeuft] = useEinmal()
  const andere = w.art === 'andere', vorbei = !!w.datum && w.datum < heute
  const sichern = (schliessen) => tun(async () => {
    if (!w.datum) return setFehler(t('sporttage.tag_fehlt'))
    if (!andere && zeilen.some(s => s.id !== zeile?.id && s.daten.art === 'bouldern' && s.daten.datum === w.datum && s.daten.status !== 'ausgefallen')) return setFehler(t('sporttage.doppelt'))
    // Bouldern von heute als erledigt nur über „Heute gebouldert“: Das zieht offene Vorschläge zurück.
    const war = vorbei || (w.datum === heute && andere && w.erledigt)
    await speichern('sporttag', zeile?.id ?? uuid7(), { art: w.art, name: andere ? w.name.trim().slice(0, 80) || null : null, datum: w.datum, beginn: w.uhr ? new Date(w.datum + 'T' + w.uhr).toISOString() : null, ende: null,
      status: war ? 'stattgefunden' : 'geplant', intensitaet: w.intensitaet, gemeldet_am: war && w.datum === heute ? jetztIso() : null, notiz: d?.notiz ?? null, bereiche: andere ? w.bereiche : [] })
    schliessen()
  })
  return <Blatt titel={t(zeile ? 'sporttage.aendern' : 'sporttage.anlegen')} zu={zu} fuss={(schliessen) => <>
    {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
    <button type="button" class="hauptknopf" data-termin-sichern aria-busy={laeuft || undefined} onClick={() => sichern(schliessen)}>{t(zeile ? 'allgemein.speichern' : 'sporttage.eintragen')}</button>
    {zeile && <button type="button" class="stillknopf gefahr" data-termin-weg onClick={async () => { await loeschen(zeile); schliessen() }}>{t('sporttage.loeschen')}</button>}</>}>
    {bouldert && <Wahl name="art" legende={t('sporttage.art_feld')} werte={[['bouldern', t('sporttage.art.bouldern')], ['andere', t('sporttage.art.andere')]]} wert={w.art} setzen={art => { setW({ ...w, art }); setFehler(null) }} />}
    {andere && <Feld label={t('alltag.sport.name')} value={w.name} maxLength={80} placeholder={t('alltag.sport.name_platz')} onInput={e => setW({ ...w, name: e.currentTarget.value })} />}
    <div class="felder">
      <Feld label={t('sporttage.datum')} type="date" value={w.datum} onInput={e => { setW({ ...w, datum: e.currentTarget.value }); setFehler(null) }} />
      <Feld label={t('sporttage.uhr')} type="time" value={w.uhr} onInput={e => setW({ ...w, uhr: e.currentTarget.value })} />
    </div>
    {w.datum === heute && !andere && <p class="leise klein">{t('alltag.sport.bouldern_heute')}</p>}
    {w.datum === heute && andere && <label class="schalter"><input type="checkbox" checked={w.erledigt} onChange={e => setW({ ...w, erledigt: e.currentTarget.checked })} /><span>{t('alltag.sport.erledigt')}</span></label>}
    {vorbei && <p class="leise klein">{t('alltag.sport.vergangen')}</p>}
    <div class="gruppe-eng"><Anstrengung frage={vorbei || w.erledigt ? 'sporttage.wie' : 'sporttage.wie_wird'} wert={w.intensitaet} setzen={intensitaet => setW({ ...w, intensitaet })} /></div>
    {andere && <Bereiche liste={w.bereiche} setzen={bereiche => setW({ ...w, bereiche })} />}
  </Blatt>
}

/** Seite „Bouldern und Termine“ (#ziele/sporttage): der nächste Termin, darunter Geplantes und Vergangenes. */
export function Sporttage() {
  const zeilen = useZeilen('sporttag'), bouldert = useBouldern()
  const [blatt, setBlatt] = useState(null)
  const [viele, setViele] = useState(false)
  const kopf = { titel: t(bouldert ? 'sporttage.titel' : 'sporttage.titel_ohne'), bereich: 'profil', zurueck: history.state?.von === 'training' ? 'training' : 'ziele' }
  if (!zeilen) return <Seite {...kopf}><p class="laden" role="status">{t('allgemein.laedt')}</p></Seite>
  const heute = heuteDatum(), meine = zeilen.filter(s => bouldert || s.daten.art === 'andere')
  const kommend = meine.filter(s => s.daten.datum >= heute && s.daten.status === 'geplant').sort((a, b) => (a.daten.datum + (a.daten.beginn || '') < b.daten.datum + (b.daten.beginn || '') ? -1 : 1))
  // Ein geplantes Training von gestern ist keine offene Frage: Trainiert wurde, was als Einheit dasteht.
  const war = meine.filter(s => s.daten.status === 'stattgefunden' || (s.daten.status === 'geplant' && s.daten.datum < heute && !istTrainingstermin(s.daten))).sort((a, b) => (a.daten.datum < b.daten.datum ? 1 : -1))
  const next = kommend[0]?.daten, text = next ? t('sporttage.am', { was: nameVon(next), tag: tagLang(next.datum) }) : t('sporttage.keine')
  const angaben = (d) => fest([nameVon(d), d.beginn && d.status === 'geplant' && uhrText(d.beginn), d.intensitaet && t('sporttage.int.' + d.intensitaet), d.ende && t('sporttage.bis', { zeit: uhrText(d.ende) })].filter(Boolean).join(' · '))
  return <Seite {...kopf}>
    <Buehne><p class="frage">{t('sporttage.naechster')}</p><h1 class={ansage(text)}>{text}</h1><p class="leise buehne-fuss">{t(bouldert ? 'sporttage.hinweis' : 'sporttage.hinweis_ohne')}</p></Buehne>
    <div class="daumen"><button type="button" class="hauptknopf" data-termin-neu onClick={() => setBlatt({ neu: true })}>{t('sporttage.anlegen')}</button></div>
    <div class="weiteres weiteres-zwei">
      {kommend.length > 0 && <Abschnitt titel={t('sporttage.geplant')}><ul class="posten">{kommend.map(s => <Posten key={s.id} data-termin={s.id} titel={tagLang(s.daten.datum)} zusatz={angaben(s.daten)} tun={() => setBlatt({ termin: s })} />)}</ul></Abschnitt>}
      {war.length > 0 && <Abschnitt titel={t('sporttage.vergangen')}><ul class="posten">
        {war.slice(0, viele ? undefined : 8).map(s => <Posten key={s.id} data-sporttag={s.id} titel={tagLang(s.daten.datum)} zusatz={angaben(s.daten)} angabe={s.daten.status === 'geplant' ? t('sporttage.unklar') : null} tun={() => setBlatt({ war: s })} />)}
        {war.length > 8 && !viele && <Posten tun={() => setViele(true)} titel={t('sporttage.alle')} angabe={war.length} symbol="runter" />}</ul></Abschnitt>}
    </div>
    {(blatt?.neu || blatt?.termin) && <TerminBlatt zeile={blatt.termin} zeilen={zeilen} bouldert={bouldert} zu={() => setBlatt(null)} />}
    {blatt?.war && <SporttagBlatt zeile={blatt.war} zu={() => setBlatt(null)} />}
  </Seite>
}
