// Nach der Einheit: was geschafft ist, ändern, noch einmal trainieren; dazu das Ende einer vergessenen Einheit.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Hinweis, Symbol } from './teile.jsx'
import { Blatt, Buehne, Halt, Posten, Seite, ansage, fest, fragen, useEinmal } from './seite.jsx'
import { aendern, speichern, uuid7 } from './speicher.js'
import { indexLesen } from './offline.js'
import { gibtEs, useKatalog, useVerlauf, useZeilen } from './bestand.js'
import { antwortSetzen, einheitBeenden, einheitLoeschen, eintraege, laufendeEinheit, uebungDazu } from './einheit-daten.js'
import { NotizBlatt, SaetzeBlatt } from './einheit-blaetter.jsx'
import { UebungWaehlen } from './waehlen.jsx'
import { laeuftNoch } from './einheit-stand.jsx'
import { EINHEIT_MAX_MIN, endeNach, endeUm, uhrVon, zeitpunkt } from './zeiten.js'
import { amTagWort, anzahl, datumText, einheitMinuten, gemachtText, heuteDatum, tagLang, tagVon, tagWort, uhrText, zahlText } from './worte.js'
import { blockMinuten } from '../../gemeinsam/coach/planung.js'
import { artAus, bloeckeAusEinheit, sollFuerHeute } from '../../gemeinsam/einheiten.js'
import { umfang } from '../../gemeinsam/umfang.js'
import { erfolg } from '../../gemeinsam/auswertung.js'
import { UnterzielErfolg } from './unterziel.jsx'

const ZEICHEN = { erledigt: 'haken', zu_einfach: 'hoch', zu_schwer: 'tief' }
const gemachtVon = (x, u) => umfang(u.daten.soll, x.saetze.get(u.id).map(z => z.daten), x.werte.get(u.id))
/** Höchstens eine Stunde her, auch über Mitternacht. Nur dann lässt sie sich wieder öffnen: Später zählte die Zeit dazwischen als Training mit. */
const geradeBeendet = (d) => Date.now() - new Date(d.beendet_am) < 3_600_000

/** Beendete Einheit: gleich danach mit „Fertig“, später aus dem Verlauf mit „Noch einmal trainieren“. */
export function Ende({ x }) {
  const { e, uebungen, saetze, werte } = x, d = e.daten, tag = tagVon(d.begonnen_am)
  const eben = geradeBeendet(d), katalog = useKatalog()
  const [blatt, setBlatt] = useState(null)
  const teile = uebungen.filter(u => saetze.get(u.id).length || werte.has(u.id)), ausgelassen = uebungen.length - teile.length
  const n = teile.reduce((a, u) => a + (gemachtVon(x, u)?.saetze || 0), 0), minuten = einheitMinuten(d)
  const y = blatt?.id && uebungen.find(u => u.id === blatt.id), verlauf = useVerlauf(), gut = useMemo(() => (verlauf ? erfolg(verlauf, e.id) : null), [verlauf, e.id])
  const verwerfen = async () => { await einheitLoeschen(e.id); location.replace('#training') }
  useEffect(() => { document.querySelector('.buehne h1')?.focus?.({ preventScroll: true }) }, [])
  return <Seite titel={eben ? t('einheit.beendet') : d.name || t('training.frei_name')} bereich={eben ? 'heute' : 'training'} leiste={false} zurueck={eben ? undefined : 'training'} rechts={eben ? tagLang(tag) : datumText(tag)}>
    <Buehne berge={eben ? { h: 262, k: .735 } : undefined} klasse={eben ? 'buehne-ende' : undefined} data-ende={e.id}>
      {teile.length ? <><p class="frage">{eben ? t('einheit.geschafft') : tagWort(tag)}</p><h1 class="riesig" tabIndex={-1}>{minuten}<small>{t('heute.min')}</small></h1></>
        : <><p class="frage">{eben ? t('einheit.beendet') : tagWort(tag)}</p><h1 class="ansage" tabIndex={-1}>{t('einheit.nichts')}</h1></>}
    </Buehne>
    {teile.length > 0 && <div class="weiteres">
      <p class="vorab leise">{fest(n ? t('einheit.bilanz', { uebungen: anzahl('einheit.uebungen', teile.length), saetze: anzahl('training.satz', n) }) : t('einheit.bilanz_kurz', { uebungen: anzahl('einheit.uebungen', teile.length) }))}</p>
      {gut && <p data-erfolg><b>{gut.art === 'last' ? t('einheit.erfolg.last', { name: gut.name, neu: zahlText(gut.neu), vorher: zahlText(gut.vorher), datum: datumText(tagVon(gut.am)) }) : anzahl('einheit.erfolg.' + gut.art, gut.neu - gut.vorher, { name: gut.name, datum: datumText(tagVon(gut.am)) })}</b></p>}
      {eben && <UnterzielErfolg einheit={e.id} />}
      <ol class="route">{teile.map(u => { const w = werte.get(u.id), was = gemachtText(gemachtVon(x, u), u.daten.soll); return <Halt key={u.id} stand="fertig" marke={<Symbol name={ZEICHEN[w] || 'info'} />} titel={u.daten.name} data-eu={u.id}>
        <p>{was && fest(was + (w ? ' · ' : ''))}{w && <b class="kennung">{t('einheit.rm.' + w)}</b>}</p>
        {w && w !== 'erledigt' && u.daten.uebung_quelle === 'katalog' && gibtEs(katalog, u.daten.uebung_id) && <p class="folge">{t('einheit.folge.' + w)}</p>}
        {!w && <div class="antworten-klein" role="group" aria-label={t('einheit.deine_antwort')}>{Object.keys(ZEICHEN).map(k => <button key={k} type="button" data-antwort={k} onClick={() => antwortSetzen(u.id, k)}>{t('einheit.rm.' + k)}</button>)}</div>}
      </Halt> })}</ol>
      {ausgelassen > 0 && <p class="leise klein">{t(ausgelassen === 1 ? 'einheit.ohne_1' : 'einheit.ohne_n', { n: ausgelassen })}</p>}
      {d.notiz && <p class="leise">{d.notiz}</p>}
    </div>}
    <div class="eingabe"><div class="paar paar-gleich"><button type="button" class="nebenknopf" data-aendern onClick={() => setBlatt({ art: 'aendern' })}>{t('einheit.etwas_aendern')}</button>
      <button type="button" class="nebenknopf" data-notiz onClick={() => setBlatt({ art: 'notiz' })}>{t(d.notiz ? 'einheit.notiz_aendern' : 'einheit.notiz_schreiben')}</button></div></div>
    <div class="daumen daumen-frei">{e.abgelehnt && <Hinweis art="fehler">{t('abgleich.' + (e.abgelehnt.split('.')[1] || 'fehler'))}</Hinweis>}
      {!teile.length ? <button type="button" class="hauptknopf" data-verwerfen onClick={verwerfen}>{t('einheit.verwerfen')}</button>
        : eben ? <a class="hauptknopf" href="#fortschritt" data-fertig>{t('allgemein.fertig')}</a> : <a class="hauptknopf" href={'#einheit/' + e.id + '/nochmal'} data-nochmal>{t('einheit.nochmal')}</a>}</div>
    {blatt?.art === 'aendern' && <AendernBlatt x={x} zu={() => setBlatt(b => (b?.art === 'aendern' ? null : b))} oeffnen={setBlatt} />}
    {blatt?.art === 'saetze' && y && <SaetzeBlatt x={x} u={y} zu={() => setBlatt({ art: 'aendern' })} />}
    {blatt?.art === 'notiz' && <NotizBlatt e={e} zu={() => setBlatt(null)} />}
    {blatt?.art === 'zeiten' && <ZeitenBlatt e={e} zu={() => setBlatt(null)} />}
    {blatt?.art === 'dazu' && <UebungWaehlen titel={t('training.uebung_hinzu')} zu={() => setBlatt({ art: 'aendern' })} waehlen={async (w) => { const id = await uebungDazu(e.id, { ...w, soll: {} }); setBlatt({ art: 'saetze', id }) }} />}
  </Seite>
}

/** „Etwas ändern“: Sätze und Antworten, Zeiten, weitertrainieren, als eigene Einheit behalten, löschen. */
function AendernBlatt({ x, zu, oeffnen }) {
  const { e, uebungen, werte } = x, vorlage = useZeilen('vorlage')?.find(v => v.id === e.daten.vorlage_id), katalog = useKatalog(), [tun] = useEinmal(), [fehler, setFehler] = useState(null)
  const weiter = (schliessen) => tun(async () => {
    if (await laufendeEinheit()) return setFehler(t('einheit.laeuft_schon'))
    schliessen(); await aendern('einheit', e.id, { beendet_am: null })
  })
  const behalten = () => tun(async () => {
    const bloecke = bloeckeAusEinheit(uebungen, werte, [...x.saetze.values()].flat(), sollFuerHeute(e.daten, katalog))
    if (!bloecke.length) return setFehler(t('einheit.nichts'))
    const id = uuid7()
    await speichern('vorlage', id, { name: (e.daten.name || t('training.frei_name')).slice(0, 60) + ' ' + datumText(tagVon(e.daten.begonnen_am)), art: artAus(bloecke, vorlage?.daten), ort_id: e.daten.ort_id ?? null, bloecke, entwurf: false, notiz: null, fassung: 1, ziel_id: null })
    location.hash = '#vorlage/' + id
  })
  const loeschen = async (schliessen) => {
    if (!await fragen({ titel: t('einheit.loeschen_titel'), text: t('einheit.loeschen_text'), ja: t('einheit.loeschen'), gefahr: true })) return
    schliessen(); await einheitLoeschen(e.id); location.replace('#training')
  }
  return <Blatt titel={t('einheit.etwas_aendern')} zu={zu}>{(schliessen) => <>
    {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
    <ul class="posten">{uebungen.map(u => { const was = gemachtText(gemachtVon(x, u), u.daten.soll); return <Posten key={u.id} titel={u.daten.name} symbol="stift" data-uebung={u.id} tun={() => oeffnen({ art: 'saetze', id: u.id })}
      zusatz={fest([was || t('einheit.nichts_kurz'), werte.has(u.id) && t('einheit.rm.' + werte.get(u.id))].filter(Boolean).join(' · '))} /> })}
      <Posten titel={t('training.uebung_hinzu')} symbol="plus" tun={() => oeffnen({ art: 'dazu' })} data-dazu /></ul>
    <ul class="posten">
      <Posten titel={t('einheit.zeiten')} angabe={zeitenText(e.daten)} tun={() => oeffnen({ art: 'zeiten' })} data-zeiten />
      {geradeBeendet(e.daten) && laeuftNoch({ daten: { ...e.daten, beendet_am: null } }) && <Posten titel={t('einheit.fortsetzen')} zusatz={t('einheit.fortsetzen_text')} tun={() => weiter(schliessen)} data-fortsetzen />}
      <Posten titel={t('einheit.behalten')} zusatz={t('einheit.behalten_text')} tun={behalten} data-behalten />
      <Posten titel={t('einheit.loeschen')} klasse="gefahr" symbol={null} tun={() => loeschen(schliessen)} data-loeschen /></ul>
  </>}</Blatt>
}

/** „18:05 – 18:40“; endete sie an einem anderen Tag, steht er dabei. */
const zeitenText = ({ begonnen_am: a, beendet_am: b }) => `${uhrText(a)} – ${tagVon(a) === tagVon(b) ? '' : datumText(tagVon(b)) + ', '}${uhrText(b)}`
/** Tag, Beginn und Ende einer beendeten Einheit. */
function ZeitenBlatt({ e, zu }) {
  const [tag, setTag] = useState(tagVon(e.daten.begonnen_am)), [von, setVon] = useState(uhrVon(e.daten.begonnen_am)), [bis, setBis] = useState(uhrVon(e.daten.beendet_am)), [fehler, setFehler] = useState(null)
  const sichern = async (schliessen) => {
    const a = zeitpunkt(tag, von), r = a ? endeUm(a, tag, bis) : { fehler: 'einheit.zeit_fehlt' }
    if (r.fehler) return setFehler(t(r.fehler))
    await aendern('einheit', e.id, { begonnen_am: a.toISOString(), beendet_am: r.ende.toISOString() }); schliessen()
  }
  return <Blatt titel={t('einheit.zeiten')} zu={zu} fuss={(schliessen) => <>{fehler && <Hinweis art="fehler">{fehler}</Hinweis>}<button type="button" class="hauptknopf" onClick={() => sichern(schliessen)}>{t('allgemein.speichern')}</button></>}>
    <label class="feld"><span>{t('einheit.tag')}</span><input type="date" value={tag} max={heuteDatum()} onInput={x => setTag(x.currentTarget.value)} /></label>
    <div class="felder"><label class="feld"><span>{t('einheit.beginn')}</span><input type="time" value={von} onInput={x => setVon(x.currentTarget.value)} /></label>
      <label class="feld"><span>{t('einheit.ende')}</span><input type="time" value={bis} onInput={x => setBis(x.currentTarget.value)} /></label></div>
  </Blatt>
}

/**
 * Eine Einheit von einem anderen Tag ist noch offen, oder ihr letzter Eintrag liegt lange zurück: Das Ende steht als Vorschlag da
 * (letzte Eingabe, sonst Beginn und geplante Zeit) und lässt sich ändern. Nichts endet still von allein. Was von einem anderen Tag
 * übrig ist, beginnt heute als neue Einheit: Sonst zählte die Zeit dazwischen mit, und heute wäre nicht trainiert.
 */
export function Vergessen({ x }) {
  const { e, uebungen, stand } = x, beginn = new Date(e.daten.begonnen_am), tag = tagVon(beginn)
  const letzte = Math.max(0, ...eintraege(x).map(z => new Date(z).getTime()))
  const geplant = uebungen.reduce((a, u) => a + (blockMinuten(u.daten.soll || {}) || 0), 0) || 30
  const eingetragen = letzte > beginn.getTime()
  const [bis, setBis] = useState(() => uhrVon(eingetragen ? letzte : Math.min(Date.now(), beginn.getTime() + geplant * 60_000)))
  const [fehler, setFehler] = useState(null), [tun] = useEinmal()
  const rest = uebungen.some(u => !['fertig', 'ausgelassen'].includes(stand.staende.get(u.id).art))
  const ende = (danach = null) => tun(async () => {
    const r = endeUm(beginn, tag, bis)
    if (r.fehler) return setFehler(t(r.fehler))
    await einheitBeenden(e.id, r.ende.toISOString())
    if (danach) location.hash = danach
  })
  const titel = t('einheit.vergessen')
  return <Seite titel={e.daten.name || t('training.frei_name')} bereich="training" leiste={false} zurueck="training" rechts={datumText(tag)}>
    <Buehne data-vergessen={e.id}><p class="frage">{t('einheit.vergessen_text', { tag: amTagWort(tag), zeit: uhrText(beginn) })}</p><h1 class={ansage(titel)} tabIndex={-1}>{titel}</h1></Buehne>
    <div class="eingabe"><label class="feld"><span>{t('einheit.ende')}</span><input type="time" value={bis} onInput={y => setBis(y.currentTarget.value)} /></label>
      <p class="leise klein">{eingetragen ? t('einheit.vergessen_letzte', { zeit: uhrText(letzte) }) : t('einheit.vergessen_ohne')}</p></div>
    <div class="daumen daumen-frei">{fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
      <button type="button" class="hauptknopf" data-abschliessen onClick={() => ende()}>{t('einheit.abschliessen')}</button>
      {laeuftNoch(e) ? <a class="nebenknopf" href={'#einheit/' + e.id}>{t('einheit.weiter')}</a>
        : rest && <button type="button" class="nebenknopf" data-rest onClick={() => { const dort = '#einheit/' + e.id + '/rest'; if (eingetragen) ende(dort); else location.hash = dort }}>{t('einheit.heute_fortsetzen')}</button>}
      {!eingetragen && <button type="button" class="stillknopf" data-verwerfen onClick={async () => { await einheitLoeschen(e.id); location.replace('#training') }}>{t('einheit.verwerfen')}</button>}</div>
  </Seite>
}

/** Ein Training von früher eintragen: legt eine beendete, leere Einheit an und öffnet sie zum Ausfüllen. */
export async function nachtragen(tag, uhr, minuten, name) {
  const a = zeitpunkt(tag, uhr), r = a ? endeNach(a, minuten) : { fehler: 'einheit.zeit_fehlt' }
  if (r.fehler) return t(r.fehler, { n: EINHEIT_MAX_MIN })
  const id = uuid7(), ix = await indexLesen()
  await speichern('einheit', id, { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: (name || t('training.frei_name')).slice(0, 80), ort_id: null, begonnen_am: a.toISOString(), beendet_am: r.ende.toISOString(), regelversion: null, katalogstand: ix?.katalog?.version ?? null, notiz: null })
  location.hash = '#einheit/' + id
  return null
}
