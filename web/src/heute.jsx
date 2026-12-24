// „Heute“: genau eine Frage oder eine Antwort. Der Reihe nach: Einstieg, laufende Einheit, Beschwerden, frei, Vorschlag, sonst die Frage
// nach der Zeit. Die Adresse #start zeigt den offenen Vorschlag von heute, #start/neu immer die Eingabe, #start/2 und #start/3 den Einstieg.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { api } from './api.js'
import { Auswahl, Hinweis, Symbol } from './teile.jsx'
import { Abschnitt, Blatt, Buehne, Halt, Posten, Seite, Tagesband, Wahl, Zeichen, Zeilenwahl, ansage, fest, melden, rollbereich, useAbgleich, useEinmal, useBreit } from './seite.jsx'
import { Kennenlernen, NaechsterTermin, Weg, Woche } from './woche.jsx'
import { TagBlaetter } from './training.jsx'
import { Anfangen } from './vorschlaege.jsx'
import { Koerperbereiche } from './auswertung.jsx'
import { alle, metaLesen, speichern, uuid7 } from './speicher.js'
import { indexLesen, vorbereiten } from './offline.js'
import { gibtEs, useKatalog, useWert, useZeilen } from './bestand.js'
import { useBegriffe } from './uebungsdaten.js'
import { beschwerdenGeklaert, heuteAendern, heuteStand, useAlltag, useWunschstand, zustandSchreiben } from './zustand.js'
import { minutenLesen, minutenMerken } from './tagespruefung.js'
import { ansichtDa } from './doppeltipp.js'
import { abgelaufen, auflagenBestaetigen, boulderMelden, gezeigtMerken, heuteBeschwerden, heuteFrei, offeneHeute, profilFelder, vorschlagHolen, vorschlagStarten, wahlVon } from './coach-plan.js'
import { amTagWort, datumText, eignungText, grundText, heuteDatum, jetztIso, schritteText, sollText, stufeText, tagLang, tagVon, tagWort, wochentag, zeitText, zielName, zone } from './worte.js'
import { bandAb, bereicheText, einheitText, useBouldern, useTage } from './tage.js'
import { AndersBlatt, ZEIT_MAX, ZEIT_MIN, ZeitBlatt, angabenText } from './heute-blaetter.jsx'
import { LaufendeEinheit, laeuftNoch } from './einheit-stand.jsx'
import { abgleichen } from './abgleich.js'
import { SporttagBlatt } from './sporttage.jsx'
import { ortFuer, ortLesen, ortMerken } from './ort.js'
import { UnterzielZeile } from './unterziel.jsx'
import { markeText, bisherText, useUnterziele } from './unterziel-daten.js'
import { ZIELARTEN, boulderTag, datumPlus } from '../../gemeinsam/coach/index.js'
import { ALLTAGSHILFEN, anfrageErneut } from '../../gemeinsam/coach/alltag.js'
import { GRUNDTEST_MINUTEN, einstiegOffen } from '../../gemeinsam/coach/tests.js'

const EINSTIEG = 'ks.einstieg'
const merkenIn = (schluessel, wert) => { try { if (wert === null) localStorage.removeItem(schluessel); else localStorage.setItem(schluessel, wert) } catch {} }
const lesenAus = (schluessel) => { try { return localStorage.getItem(schluessel) } catch { return null } }
const HEUTE_ARTEN = ['VORSCHLAG', 'STOPP', 'BOULDERFREIHALTEN', 'ORT_ERFRAGEN', 'ZIEL_ERFRAGEN', 'NEBENZIEL_ANBIETEN', 'KEIN_BAUSTEIN']

/**
 * Liegen die Daten dieses Kontos auf dem Gerät? 'da' nach einem vollständigen Abgleich (jetzt oder früher), 'fehlt', solange der erste scheitert, sonst null.
 * Vorher weiß die App nicht, ob das Konto leer ist: Sonst begänne sie auf einem neuen Gerät mit dem Einstieg, obwohl es schon Ziele und Einheiten gibt.
 */
function useBestandDa() {
  const a = useAbgleich()
  const [da, setDa] = useState(false)
  useEffect(() => { Promise.all([metaLesen('stand'), metaLesen('unvollstaendig')]).then(([s, halb]) => { if (s !== undefined && s !== null && !halb) setDa(true) }).catch(() => {}) }, [a.zuletzt])
  return da || a.zuletzt ? 'da' : a.fehler || a.ohneNetz ? 'fehlt' : null
}

export function Heute({ ich, teil }) {
  const entscheidungen = useZeilen('entscheidung'), einheiten = useZeilen('einheit'), ziele = useZeilen('ziel'), alltag = useAlltag()
  const ix = useWert(indexLesen), da = useBestandDa(), katalog = useKatalog()
  const geladen = entscheidungen && einheiten && ziele && alltag
  const [anfrageLaeuft, setAnfrageLaeuft] = useState(false)
  const [fehler, setFehler] = useState(null)
  const an = useRef(false), vorher = useRef(null)
  /** Vorschlag holen; basis: Anfrage des gezeigten Vorschlags (Zeit, Ort, Ziel und Ausnahme bleiben), sonst die Eingabe. */
  async function planen(anfrage) {
    if (an.current) return
    an.current = true; setAnfrageLaeuft(true); setFehler(null)
    try {
      document.activeElement?.blur?.() // eine offene Eingabe erst übernehmen
      const h = await heuteStand(), { heute = {}, ...rest } = anfrage
      const e = await vorschlagHolen({ aktion: 'vorschlag', ziel_id: null, ...rest,
        heute: { ...(heute.ausnahme ? { ausnahme: heute.ausnahme } : {}), ...(h.muede ? { muede: h.muede } : {}), ...(h.beschwerden ? { akute_beschwerden: true } : {}), ...(h.ruhig ? { ruhig: true } : {}), ...(h.notiz ? { notiz: h.notiz } : {}) } })
      gezeigtMerken(e.daten.daten).catch(() => {})
      einstiegEnde()
      // Nur von der Eingabe oder dem Einstieg aus: Wer inzwischen auf einer anderen Seite ist, bleibt dort.
      if (location.hash.startsWith('#start/')) location.replace('#start')
    } catch (e) { setFehler(e.status === 0 ? t('heute.fehler_netz') : e.message) }
    finally { an.current = false; setAnfrageLaeuft(false) }
  }
  const heute = heuteDatum()
  const laufend = geladen ? einheiten.filter(laeuftNoch).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))[0] : null
  // Nur die neueste Entscheidung von heute zählt; ist aus ihr eine Einheit geworden, gibt es keinen offenen Vorschlag (auch nach deren Löschen).
  const neueste = geladen ? entscheidungen.filter(x => HEUTE_ARTEN.includes(x.daten.art) && tagVon(x.daten.zeit) === heute).sort((a, b) => (a.daten.zeit < b.daten.zeit ? 1 : -1))[0] : null
  // Ein Vorschlag von vor einem Update kann eine Übung enthalten, die es im Katalog nicht mehr gibt: Er gilt dann nicht mehr.
  const gilt = (x) => (x.daten.daten?.einheit?.uebungen || []).every(b => gibtEs(katalog, b.uebung_id))
  const offen = neueste && !neueste.daten.einheit_id && !neueste.daten.zurueckgezogen_am && !abgelaufen(neueste) && gilt(neueste) && teil !== 'neu' ? neueste : null
  // Auf einem leeren Gerät erst wissen, ob auch das Konto leer ist (da), dann der Einstieg
  const schritt = geladen ? einstiegSchritt({ ich, teil, ziele, einheiten, entscheidungen }) : 0, wartet = !geladen || (schritt > 0 && !da)
  const ansicht = wartet ? 'laden' : schritt ? 'einstieg' + schritt : laufend ? 'laufend' : alltag.z.beschwerden_ab ? 'beschwerden' : alltag.heute.beschwerden ? 'stopp' : alltag.heute.frei ? 'frei' : offen ? 'vorschlag:' + offen.id + offen.daten.zeit : 'eingabe'
  // Wechselt die Antwort auf derselben Seite, beginnt sie oben, und die Sprachausgabe hört, was jetzt dasteht.
  useLayoutEffect(() => {
    const alt = vorher.current
    vorher.current = ansicht
    if (alt === null || alt === ansicht || alt === 'laden') return
    ansichtDa()
    const s = rollbereich(); if (s) s.scrollTop = 0
    const h = document.querySelector('#inhalt h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }) }
  }, [ansicht])
  const mit = { ich, ix, planen, laeuft: anfrageLaeuft, fehler }
  if (wartet) return <Seite titel={t('nav.heute')} rechts={tagLang(heute)}><p class="laden" role="status">{t('allgemein.laedt')}</p></Seite>
  if (schritt && da === 'fehlt') return <OhneDaten />
  if (schritt === 1) return <EinstiegZiel ich={ich} bisher={ziele.find(z => z.id === einstiegsZiel(ich))} />
  if (schritt === 2) return <EinstiegOrt />
  if (schritt === 3) return <EinstiegErfahrung {...mit} einheiten={einheiten} />
  if (laufend) return <Seite titel={t('nav.heute')} rechts={tagLang(heute)}><LaufendeEinheit einheit={laufend} /><Rueckblick /></Seite>
  if (alltag.z.beschwerden_ab) return <Beschwerden ab={alltag.z.beschwerden_ab} />
  if (alltag.heute.beschwerden) return <Beschwerden />
  if (alltag.heute.frei) return <Frei />
  if (offen) return offen.daten.art === 'VORSCHLAG' ? <Vorschlag key={ansicht} e={offen} ziele={ziele} {...mit} /> : <Auskunft key={ansicht} d={offen.daten.daten} ziele={ziele} {...mit} />
  return <Frage alltag={alltag} einheiten={einheiten} {...mit} />
}

/** Neues Gerät, und der erste Abgleich klappt nicht: Ob das Konto leer ist, steht noch nicht fest. */
function OhneDaten() {
  const [tun, laeuft] = useEinmal()
  return <Seite titel={t('nav.heute')} rechts={tagLang(heuteDatum())}>
    <Buehne berge={{ h: 170, k: .56 }} klasse="buehne-knapp"><h1 class="ansage ansage-lang">{t('heute.ohne_daten')}</h1></Buehne>
    <div class="weiteres"><p>{t('heute.ohne_daten_text')}</p></div>
    <div class="daumen"><button class="hauptknopf" type="button" data-nochmal aria-busy={laeuft || undefined} onClick={() => tun(abgleichen)}>{t('allgemein.nochmal')}</button></div>
  </Seite>
}

// ---- Eingabe: „Wie viel Zeit hast du?“ ----
const ZEITEN = [15, 20, 30, 45, 60]
function Frage({ alltag, einheiten, ix, planen, laeuft, fehler }) {
  const [minuten, setMinuten] = useState(minutenLesen)
  const [beruehrt, setBeruehrt] = useState(false)
  const [ortWahl, setOrtWahl] = useState(undefined)
  const [blatt, setBlatt] = useState(null)
  const [tun] = useEinmal()
  const ws = useWunschstand(alltag.z.wunsch), bouldert = useBouldern(), sport = useZeilen('sporttag')
  const orte = ix?.orte || [], ort = ortWahl ?? ortFuer(orte, einheiten)
  // Läuft gerade ein Zeitfenster, begrenzt es die vorgewählten Minuten; die gemerkte Zeit bleibt, wie sie ist.
  const rest = ws?.fenster ? Math.max(ZEIT_MIN, ws.fenster.rest) : null
  const zeit = !beruehrt && rest !== null && rest < minuten ? rest : minuten
  const setzen = (n) => { const m = Math.min(ZEIT_MAX, Math.max(ZEIT_MIN, Math.round(n))); setBeruehrt(true); setMinuten(m); minutenMerken(m) }
  const gebouldert = sport?.find(s => s.daten.art === 'bouldern' && s.daten.datum === boulderTag({ jetzt: jetztIso(), zone: zone() }) && s.daten.status === 'stattgefunden')
  const anders = angabenText(alltag.heute)
  const vergessen = einheiten.filter(e => !e.daten.beendet_am && !laeuftNoch(e)).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))[0]
  const bouldern = () => tun(async () => {
    if (gebouldert) return setBlatt('bouldern')
    const r = await boulderMelden()
    if (r) melden(r.text, r.zurueck)
  })
  const frei = () => tun(async () => melden(t('heute.frei_gesetzt'), await heuteFrei()))
  return <Seite titel={t('nav.heute')} rechts={tagLang(heuteDatum())}>
    <Buehne berge={{ k: .6, x: 6 }}>
      <h1 class="frage">{t('heute.frage')}</h1>
      <p class="riesig" aria-live="polite">{zeit}<small>{t('heute.min')}</small></p>
      {ws?.fenster && <p class="leise buehne-fuss">{t('heute.fenster_jetzt', { bis: ws.fenster.bis, rest: ws.fenster.rest })}</p>}
      {!ws?.fenster && ws?.naechstes && <p class="leise buehne-fuss">{t('heute.fenster_spaeter', ws.naechstes)}</p>}
    </Buehne>
    <div class="eingabe">
      <Wahl name="zeit" legende={t('heute.zeit_legende')} klasse="schnellwahl" wert={ZEITEN.includes(zeit) ? zeit : 'eigen'} setzen={w => (w === 'eigen' ? setBlatt('zeit') : setzen(w))}
        werte={[...ZEITEN.map(n => [n, n]), ['eigen', <><b class="nur-vorleser">{t('heute.zeit_eigen')}</b><Symbol name="stift" /></>]]} />
      {orte.length > 1 && orte.length < 4 && <Wahl name="ort" legende={t('heute.ort')} werte={orte.map(o => [o.id, o.name])} wert={ort} setzen={id => { setOrtWahl(id); ortMerken(id) }} />}
      {orte.length > 3 && <Auswahl label={t('heute.ort')} wert={ort} setzen={id => { setOrtWahl(id); ortMerken(id) }} optionen={orte.map(o => [o.id, o.name])} />}
      <ul class="posten"><Posten tun={() => setBlatt('anders')} titel={t('alltag.anders.titel')} zusatz={anders || null} data-anders /></ul>
      <div class={'paar' + (bouldert ? ' paar-gleich' : '')}>
        {bouldert && <button class="nebenknopf" type="button" data-gebouldert={gebouldert ? 'ja' : 'nein'} onClick={bouldern}>{gebouldert ? <><Symbol name="haken" />{t('heute.gebouldert_ja')}</> : t('coach.gebouldert')}</button>}
        <button class="nebenknopf" type="button" data-frei onClick={frei}>{t('alltag.frei.setzen')}</button>
      </div>
      {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
    </div>
    <div class="daumen"><button class="hauptknopf" type="button" data-vorschlagen aria-busy={laeuft || undefined} onClick={() => planen({ minuten: zeit, ort_id: ort })}>{laeuft ? t('heute.plant') : t('coach.titel')}</button></div>
    <Rueckblick vergessen={vergessen} wunsch={ws} />
    {blatt === 'zeit' && <ZeitBlatt wert={zeit} setzen={setzen} zu={() => setBlatt(null)} />}
    {blatt === 'anders' && <AndersBlatt heute={alltag.heute} geraete={(ix?.heute_geraete?.geraete || []).filter(g => !ort || g.ort_id === ort)} zu={() => setBlatt(null)} />}
    {blatt === 'bouldern' && gebouldert && <SporttagBlatt zeile={gebouldert} zu={() => setBlatt(null)} />}
  </Seite>
}
/** Was war: die letzten 14 Tage, die letzte Einheit (am Schreibtisch die letzten fünf). */
function Rueckblick({ vergessen, wunsch }) {
  const tage = useTage(), tests = useZeilen('test_ergebnis'), ziele = useZeilen('ziel'), sport = useZeilen('sporttag'), bouldert = useBouldern(), breit = useBreit(), [blatt, setBlatt] = useState(null), [tagBlatt, setTagBlatt] = useState(null)
  if (!tage) return <div class="weiteres" />
  const heute = heuteDatum(), letzte = tage.einheiten.filter(e => !e.laeuft)
  const test = tests && ziele && tage.einheiten.length < 3 && einstiegOffen({ ziele: ziele.map(z => z.daten), tests })
  // Am Rechner steht der Grundtest unter „Zum Kennenlernen“.
  const wenig = letzte.length < 3, ziel = (ziele || []).filter(z => z.daten.aktiv).sort((a, b) => a.daten.rang - b.daten.rang)[0]?.daten
  return <div class="weiteres">
    {!breit && <UnterzielZeile />}
    {(vergessen || (test && !breit)) && <ul class="posten">
      {vergessen && <Posten href={'#einheit/' + vergessen.id + '/ende'} titel={t('heute.vergessen')} zusatz={t('heute.vergessen_text', { zeit: zeitText(vergessen.daten.begonnen_am) })} vorn={<Symbol name="achtung" />} data-vergessen />}
      {test && !breit && <Posten href="#test" titel={t('heute.test')} zusatz={t('heute.test_text', { minuten: GRUNDTEST_MINUTEN })} />}</ul>}
    {breit && sport && <Woche tage={tage} sport={sport} bouldert={bouldert} wunsch={wunsch} oeffnen={tag => setTagBlatt({ art: 'tag', tag })} />}
    {tage.je.size > 0 && !breit && <section class="gruppe-eng"><h2 class="kapitel">{t('heute.tage14')}</h2>
      <Tagesband tage={bandAb(tage.je, datumPlus(heute, -13), 14)} />
      <Zeichen namen={bouldert ? ['trainiert', 'gebouldert', 'frei'] : ['trainiert', 'frei']} />
      {wunsch?.haeufigkeit && <p class="leise klein">{t(wunsch.erreicht ? 'heute.woche_erreicht' : 'alltag.wunsch.woche', { n: wunsch.woche_tage, ziel: wunsch.haeufigkeit })}</p>}
      {letzte[0] && <ul class="posten nur-schmal"><Posten href={'#einheit/' + letzte[0].id} titel={t(letzte[0].tag === heute || letzte[0].tag === datumPlus(heute, -1) ? 'heute.zuletzt_wort' : 'heute.zuletzt', { tag: tagWort(letzte[0].tag) })} zusatz={fest(einheitText(letzte[0]))} /></ul>}</section>}
    {breit && <div class="spalten">
      <div>{letzte.length > 0 && <Abschnitt titel={t('heute.letzte')}><Tagebuch einheiten={letzte.slice(0, wenig ? 2 : 5)} /><ul class="posten"><Posten href="#training" titel={t('heute.alle_einheiten')} /></ul></Abschnitt>}
        {wenig && <Kennenlernen test={test} />}</div>
      <div><Weg ziel={ziel} n={tage.einheiten.length} /><UnterzielZeile />{bouldert && <NaechsterTermin sport={sport} />}{wenig ? <Anfangen /> : <Koerperbereiche oeffnen={setBlatt} />}</div></div>}
    {blatt}
    {sport && <TagBlaetter blatt={tagBlatt} setBlatt={setTagBlatt} tage={tage} sport={sport} bouldert={bouldert} />}
  </div>
}
/** Einheiten als Tagebuch: Tag als Blatt, Bereiche, Dauer und Sätze. sport: Zeilen von Sporttagen dazwischen, oeffnen(zeile) zeigt sie. */
export function Tagebuch({ einheiten, je = null, sport = [], oeffnen }) {
  const alle = [...einheiten.map(e => ({ tag: e.tag, zeit: e.einheit.begonnen_am, e })), ...sport.map(s => ({ tag: s.daten.datum, zeit: s.daten.beginn || '', s }))]
    .sort((a, b) => (a.tag === b.tag ? (a.zeit < b.zeit ? 1 : -1) : a.tag < b.tag ? 1 : -1))
  const blatt = (tag) => <span class="tagblatt"><b>{Number(tag.slice(8))}</b>{wochentag(tag)}</span>
  return <ul class="posten tagebuch">{alle.map(({ tag, e, s }) => (e ? <li key={e.id}><a href={'#einheit/' + e.id}>{blatt(tag)}
    <span><span class="nur-vorleser">{datumText(tag)}: </span>{bereicheText(e.bereiche) || e.einheit.uebungen.find(u => u.saetze || u.antwort)?.name || t('training.eine_einheit')}
      <small>{fest([e.minuten !== null ? t('zeit.min', { n: e.minuten }) : t('heute.offen'), t(e.saetze === 1 ? 'training.satz_1' : 'training.satz_n', { n: e.saetze }), je?.get(tag)?.bouldern && t('training.dazu_gebouldert')].filter(Boolean).join(' · '))}</small></span>
    <Symbol name="weiter" klasse="symbol-weiter" /></a></li>
    : <li key={s.id}><button type="button" data-sporttag={s.id} onClick={() => oeffnen(s)}>{blatt(tag)}
      <span><span class="nur-vorleser">{datumText(tag)}: </span>{s.daten.name || t('sporttage.art.' + s.daten.art)}<small>{fest([s.daten.intensitaet && t('sporttage.int.' + s.daten.intensitaet), t('training.von_dir')].filter(Boolean).join(' · '))}</small></span>
      <Symbol name="weiter" klasse="symbol-weiter" /></button></li>))}</ul>
}

// ---- Frei und Beschwerden ----
function Frei() {
  const [tun, laeuft] = useEinmal()
  return <Seite titel={t('nav.heute')} rechts={tagLang(heuteDatum())}>
    <Buehne berge={{ h: 224, k: .6 }} klasse="buehne-einstieg"><h1 class="ansage">{t('alltag.frei.setzen')}</h1><p class="leise">{t('heute.frei_text')}</p></Buehne>
    <div class="daumen"><button class="hauptknopf" type="button" data-frei-zurueck aria-busy={laeuft || undefined} onClick={() => tun(() => heuteAendern({ frei: false }))}>{t('heute.frei_doch')}</button></div>
    <Rueckblick />
  </Seite>
}
/** Beschwerden: offen seit einer Einheit (ab) oder nur für heute angegeben. Der Coach plant nichts. */
function Beschwerden({ ab }) {
  const [tun, laeuft] = useEinmal()
  return <Seite titel={t('nav.heute')} rechts={tagLang(heuteDatum())}>
    <Buehne berge={{ h: 224, k: .6 }} klasse="buehne-einstieg"><h1 class="ansage ansage-lang">{t(ab ? 'heute.beschwerden.titel' : 'coach.art.STOPP')}</h1></Buehne>
    <div class="weiteres">
      <p>{ab ? t('heute.beschwerden.text', { datum: amTagWort(tagVon(ab)) }) : t('coach.grund.stopp')}</p>
      <Hinweis art="fehler">{t('coach.hinweis.notruf')}</Hinweis>
      <ul class="posten"><Posten href="#profil/koerper" titel={t('heute.beschwerden.profil')} zusatz={t('heute.beschwerden.profil_text')} /></ul>
    </div>
    <div class="daumen"><button class="hauptknopf" type="button" data-geklaert aria-busy={laeuft || undefined} onClick={() => tun(() => (ab ? beschwerdenGeklaert() : heuteBeschwerden(false)))}>{t(ab ? 'heute.beschwerden.geklaert' : 'heute.beschwerden.zurueck')}</button></div>
  </Seite>
}

// ---- Vorschlag ----
const anfrageZeile = (d, ix) => fest([d.anfrage?.minuten != null ? t('zeit.min', { n: d.anfrage.minuten }) : '', ix?.orte?.find(o => o.id === d.ort_id)?.name].filter(Boolean).join(' · '))
/** Nach einem bewussten Neubeginn ist eine früher gemachte Übung nicht „neu“, sie beginnt nur wieder locker. */
const artVon = (b) => (b.neubeginn ? 'neubeginn' : b.art)
const Kennung = ({ b }) => <b class={'kennung' + (artVon(b) === 'kennenlernen' ? ' kennung-neu' : '')}>{t('coach.blockart.' + artVon(b))}</b>
const blockSoll = (b) => (b.soll.last_kg == null && b.soll.last_ab == null && b.zuletzt_kg != null ? sollText(b.soll) + ' · ' + t('heute.zuletzt_kg', { n: String(b.zuletzt_kg).replace('.', ',') }) : sollText(b.soll))

/** Wechsel des Unterziels, für den zuletzt neu geplant wurde. Außerhalb der Ansicht: Jede neue Entscheidung baut sie neu auf. */
let letzterWechsel = null
function Vorschlag({ e, ich, ix, ziele, planen, laeuft, fehler }) {
  const d = e.daten.daten, u = d.einheit
  const [wahl, setWahl] = useState({})
  const [blatt, setBlatt] = useState(null)
  const [veraltet, setVeraltet] = useState(false)
  const [starten, startet] = useEinmal()
  const [pannen, setPannen] = useState(null)
  const rahmen = u.minuten - u.uebungen.reduce((n, b) => n + b.minuten, 0)
  const neu = (mehr) => planen(anfrageErneut(d.anfrage, mehr))
  const andere = () => { const bisher = d.hinweise.some(h => h.schluessel === 'coach.hinweis.keine_andere') ? [] : d.anfrage.andere || []; return neu({ andere: [...new Set([...bisher, ...u.uebungen.map(b => b.uebung_id)])].slice(-60) }) }
  const los = () => starten(async () => {
    setPannen(null)
    try { if (!(await vorschlagStarten(e, wahl))) setVeraltet(true) } catch (x) { setPannen(x.message) }
  })
  /** „Kenne ich schon“: der Satz zum Kennenlernen entfällt, die Einheit wird neu berechnet. */
  const kenneIch = (b) => {
    const k = 'bekannt:' + b.uebung_id, ab = jetztIso()
    return starten(async () => {
      await zustandSchreiben(k, { ab }); await neu()
      // Ist aus dem Vorschlag inzwischen eine Einheit geworden, nimmt „Rückgängig“ nur die Angabe zurück.
      melden(t('heute.kenne_ich_ok', { name: b.name }), async () => { await zustandSchreiben(k, { ab, aus: true }); if ((await offeneHeute()).length) await neu() })
    })
  }
  // Ein anderes Unterziel ist aktiv (hier oder auf einem anderen Gerät): sofort neu planen, je Wechsel einmal.
  const uz = useUnterziele(), aktiv = uz ? uz.aktiv?.id ?? null : undefined, geplant = d.unterziel?.id ?? null
  useEffect(() => { const w = geplant + '>' + aktiv; if (aktiv === geplant) letzterWechsel = null; if (aktiv !== undefined && aktiv !== geplant && letzterWechsel !== w) { letzterWechsel = w; neu() } }, [aktiv, geplant])
  const auflagen = Object.entries(d.fehlende_auflagen || {})
  return <Seite titel={t('coach.art.VORSCHLAG')} rechts={tagLang(heuteDatum())}>
    <Buehne berge={{ h: 170, k: .56 }} klasse="buehne-knapp">
      <a class="eingabe-zeile" href="#start/neu">{anfrageZeile(d, ix)} · <b>{t('heute.aendern')}</b></a>
      <h1 class="riesig riesig-klein"><span class="nur-vorleser">{t('coach.art.VORSCHLAG')}: </span>{u.minuten}<small>{t('heute.min')}</small></h1>
    </Buehne>
    <div class="weiteres" data-vorschlag={e.id}>
      {d.rueckfrage && <Rueckfrage r={d.rueckfrage} neu={neu} />}
      <p class="leise vorab">{t('heute.davon', { n: rahmen })}</p>
      {(d.erholung || d.tag_grund) && <p class="leise">{grundText(d.erholung ? d.grund : d.tag_grund)}</p>}
      <ol class="route">{u.uebungen.map((b, i) => <Halt key={b.uebung_id} marke={i + 1} titel={<a href={'#uebung/' + b.uebung_id}>{b.name}</a>} data-uebung={b.uebung_id}>
        <p>{fest(blockSoll(b))}{fest(' · ')}<Kennung b={b} />{b.kennbar && <> <button type="button" class="textknopf" data-kenne={b.uebung_id} aria-label={t('heute.kenne_ich_was', { name: b.name })} onClick={() => kenneIch(b)}>{t('heute.kenne_ich')}</button></>}</p>
        {b.zielweg && <p class="folge">{b.zielweg.fehlt ? <a class="textknopf" href={'#ziele/' + b.zielweg.ziel}>{t('heute.weg.fehlt', { name: b.zielweg.name })}</a> : b.zielweg.uebung_id === b.uebung_id ? t('heute.weg.ziel') : t('heute.weg.unterwegs', { name: b.zielweg.name })}</p>}
        {b.unterziel && <FuerUnterziel x={b.unterziel} />}
        {b.angebot && <Schritt b={b} wahl={wahlVon(b, wahl)} setzen={w => setWahl({ ...wahl, [b.uebung_id]: w })} />}</Halt>)}</ol>
      {d.anfrage?.minuten - u.minuten > 10 && <p class="leise">{t('heute.mehr_nicht')}</p>}
      {d.zwischen && <p class="leise">{t('alltag.zwischen.text', { tag: datumText(d.zwischen.tag), termin: datumText(d.zwischen.termin) })}</p>}
      {d.hinweise.map(h => <Hinweis key={h.schluessel}>{grundText(h)}</Hinweis>)}
      {auflagen.length > 0 && <ul class="posten"><Posten tun={() => setBlatt('auflagen')} titel={t('coach.auflagen.titel')} zusatz={t(auflagen.length === 1 ? 'heute.auflagen_1' : 'heute.auflagen_n', { n: auflagen.length })} data-auflagen-offen /></ul>}
    </div>
    <div class="eingabe">
      {(fehler || pannen) && <Hinweis art="fehler">{fehler || pannen}</Hinweis>}
      {veraltet && <Hinweis>{t('heute.veraltet')}</Hinweis>}
      <div class="paar"><button class="nebenknopf" type="button" data-warum onClick={() => setBlatt('warum')}>{t('coach.warum')}</button>
        <button class="nebenknopf" type="button" data-andere aria-busy={laeuft || undefined} onClick={andere}>{t(laeuft ? 'heute.plant_kurz' : 'heute.andere')}</button></div></div>
    <div class="daumen">{veraltet ? <button class="hauptknopf" type="button" data-neu aria-busy={laeuft || undefined} onClick={() => neu()}>{t(laeuft ? 'heute.plant' : 'heute.neu')}</button>
      : <button class="hauptknopf" type="button" data-starten aria-busy={startet || undefined} onClick={los}>{t(startet ? 'heute.startet' : 'coach.starten')}</button>}</div>
    {blatt === 'warum' && <Warum d={d} ziele={ziele} zu={() => setBlatt(null)} />}
    {blatt === 'auflagen' && <Auflagen ich={ich} auflagen={auflagen} neu={neu} zu={() => setBlatt(null)} />}
  </Seite>
}
/** Wozu ein Block dem Unterziel dient: Strang, Marke und bisher Bestes; bei einem Prüfsatz, was heute zu versuchen ist. */
function FuerUnterziel({ x }) {
  const ziel = '#ziele/u-' + x.id, marke = x.kriterium ? markeText(x.kriterium) : ''
  return <p class="folge" data-unterziel-block={x.strang}><a class="textknopf" href={ziel}>{x.name}</a>{fest(' · ')}{fest(x.fehlt ? t('unterziel.block_fehlt') : x.probe ? t('unterziel.block_probe', { marke }) : x.erhalten ? t('unterziel.block_erhalten') : [marke && t('unterziel.block_marke', { marke }), x.kriterium && x.best ? bisherText(x.kriterium, { satz: x.best }) : ''].filter(Boolean).join(', ') || t('unterziel.block_schritt', { n: x.schritt, von: x.von }))}</p>
}
/** Freiwilliger nächster Schritt: eine Wiederholung oder wenige Sekunden mehr, bei Lasten auch das nächste Gewicht. */
function Schritt({ b, wahl, setzen }) {
  const zwei = b.alternativ, kurz = zwei ? schritteText(b.soll, [b.angebot_soll, zwei.angebot_soll]).map(x => fest(x)) : []
  const werte = [['bleiben', t('heute.bleiben')], ['angebot', zwei ? kurz[0] : t('alltag.angebot.uebernehmen')], ...(zwei ? [['alternativ', kurz[1]]] : [])]
  return <div class="halt-wahl"><p>{fest(t(b.angebot_vorgewaehlt ? 'heute.schritt_geplant' : zwei ? 'heute.schritt_zwei' : 'heute.schritt', { zu: stufeText(b.angebot_soll), oder: zwei ? stufeText(zwei.angebot_soll) : '' }))}</p>
    <Wahl name={'schritt-' + b.uebung_id} legende={t('alltag.angebot.gruppe')} werte={werte} wert={wahl} setzen={setzen} /></div>
}
/** Ungeklärter Bouldertag: einmal fragen, die Antwort ändert den Vorschlag. */
function Rueckfrage({ r, neu }) {
  const [tun, laeuft] = useEinmal()
  const antwort = (w) => tun(async () => {
    const z = (await alle('sporttag')).find(s => s.id === r.sporttag_id)
    // Die Antwort kommt an einem späteren Tag: Sie sagt, dass das Bouldern war, nicht wann es endete (keine Meldezeit, wie unter „Bouldern und Termine“).
    if (z && w !== 'unklar') await speichern('sporttag', z.id, { ...z.daten, status: w === 'ja' ? 'stattgefunden' : 'ausgefallen' })
    await zustandSchreiben('rueckfrage:' + r.sporttag_id, { gezeigt: jetztIso(), antwort: w })
    await neu()
  })
  return <Abschnitt titel={r.gestern ? t('alltag.rueckfrage.gestern') : t('alltag.rueckfrage.am', { datum: datumText(r.datum) })} unter={t('alltag.rueckfrage.text')} data-rueckfrage>
    <div class="paar">{['ja', 'nein', 'unklar'].map(w => <button key={w} type="button" class="nebenknopf" aria-busy={laeuft || undefined} onClick={() => antwort(w)}>{t('alltag.rueckfrage.' + w)}</button>)}</div></Abschnitt>
}

/** „12 Übungen warten noch auf die Erholung desselben Bereichs, frühestens …“ */
const nichtDabei = (k, x) => t('coach.ausgeschlossen.' + k + (x.anzahl === 1 ? '_1' : ''), { n: x.anzahl }) + (k === 'bereich' ? (x.beispiel?.ab ? ', ' + t('heute.warum.bereich_ab', { ab: zeitText(x.beispiel.ab) }) : '') + '.' : '')
/** „Warum diese Einheit?“: Ziel, Tag, je Übung der Grund, und was heute nicht geht. */
function Warum({ d, ziele, zu }) {
  const katalog = useKatalog(), ziel = ziele.find(z => z.id === d.ziel?.id)?.daten || (d.ziel ? { art: d.ziel.art } : null)
  const ausgeschlossen = Object.entries(d.ausgeschlossen || {}).filter(([k]) => k !== 'geraet')
  // Übungen mit demselben Grund stehen zusammen: Der Satz steht einmal darüber, nicht unter jeder Übung.
  const gruende = new Map()
  for (const b of d.einheit.uebungen) {
    const grund = [t('coach.blockgrund.' + artVon(b) + (b.ursache ? '_' + b.ursache : '')), b.ersetzt && t('heute.warum.ersetzt', { name: b.ersetzt }), b.stamm && t('heute.warum.stamm', b.stamm), b.rolle === 'nebenziel' && t('heute.warum.nebenziel'), b.unterziel && t('heute.warum.unterziel', { name: b.unterziel.name })].filter(Boolean).join(' ')
    gruende.set(grund, [...(gruende.get(grund) || []), b])
  }
  const bereiche = (b) => { const c = katalog?.get(b.uebung_id)?.coach; return c?.bereiche ? bereicheText(c.haupt?.length ? c.haupt : c.bereiche) : '' }
  return <Blatt titel={t('coach.warum')} zu={zu}>
    <p>{d.erholung ? grundText(d.grund) : ziel ? t('coach.warum_ziel', { ziel: zielName(ziel) }) : ''}{d.tag_grund && !d.erholung ? ' ' + grundText(d.tag_grund) : ''}</p>
    {[...gruende].map(([grund, bloecke]) => <Abschnitt key={grund}><p>{grund}</p><ul class="eintraege">{bloecke.map(b => <li key={b.uebung_id}>
      <span>{b.name}{bereiche(b) && <small>{bereiche(b)}</small>}</span><Verlauf v={b.verlauf} /></li>)}</ul></Abschnitt>)}
    {d.unterziel && !d.unterziel.dabei && <p>{t(d.unterziel.platz ? 'heute.warum.unterziel_platz' : 'heute.warum.unterziel_nicht', { name: d.unterziel.name })} {d.unterziel.grund && !/auflage|vorstufe/.test(d.unterziel.grund.schluessel) ? eignungText(d.unterziel.grund) : ''}</p>}
    <Wieder liste={d.bereiche_ab} />
    {ausgeschlossen.length > 0 && <details><summary>{t('heute.warum.nicht')}</summary><div class="auf-inhalt"><ul class="punkte">{ausgeschlossen.map(([k, x]) => <li key={k}>{nichtDabei(k, x)}</li>)}</ul></div></details>}
    <p class="leise klein">{t('heute.warum.stand', { regeln: d.regelversion, katalog: d.katalogstand ?? '–' })}</p>
  </Blatt>
}
/** Ab wann ein Bereich wieder gefordert werden kann: „Schulter: frühestens Mi., 23.12., 18:00“. */
const Wieder = ({ liste }) => liste?.length > 0 && <Abschnitt titel={t('heute.wieder')}><dl class="kennzeilen">{liste.map(x => <div key={x.bereich}><dt>{t('coach.bereich.' + x.bereich)}</dt><dd>{t('heute.fruehestens', { zeit: zeitText(x.ab) })}</dd></div>)}</dl></Abschnitt>
function Verlauf({ v }) {
  if (!v) return null
  const saetze = [v.letzte_exakt && t('coach.verlauf.exakt', { datum: datumText(tagVon(v.letzte_exakt.start)), antwort: t('einheit.rm.' + v.letzte_exakt.antwort) }),
    v.gruppe?.anzahl > 1 && t('coach.verlauf.gruppe', { n: v.gruppe.anzahl, bestaetigt: v.gruppe.bestaetigt, schwer: v.gruppe.zu_schwer, offen: v.gruppe.offen })].filter(Boolean)
  return saetze.length > 0 && <p class="leise klein">{saetze.join(' ')}</p>
}
/** Auflagen: Mit einer Bestätigung kommen weitere geprüfte Übungen dazu. */
function Auflagen({ ich, auflagen, neu, zu }) {
  // Bestätigt wird der Satz, nicht seine Kennung: Erst mit den Texten steht etwas zur Wahl.
  const texte = useBegriffe()?.auflagen
  const [an, setAn] = useState([])
  const [tun, laeuft] = useEinmal()
  return <Blatt titel={t('coach.auflagen.titel')} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" aria-disabled={!an.length || undefined} aria-busy={laeuft || undefined}
    onClick={() => an.length && tun(async () => { await auflagenBestaetigen(ich, an); schliessen(); await neu() })}>{t(an.length ? 'coach.auflagen.bestaetigen' : 'heute.auflagen_waehlen')}</button>}>
    <p class="leise">{t('coach.auflagen.text')}</p>
    {!texte ? <p class="laden" role="status">{t('allgemein.laedt')}</p> : <Zeilenwahl art="checkbox" name="auflagen" legende={t('coach.auflagen.titel')} werte={auflagen.map(([k, n]) => ({ wert: k, name: texte[k] || k, zusatz: t(n === 1 ? 'heute.auflage_betrifft_1' : 'heute.auflage_betrifft_n', { n }), an: an.includes(k), daten: { 'data-auflage': k } }))}
      setzen={(k, x) => setAn(x ? [...an, k] : an.filter(y => y !== k))} />}
  </Blatt>
}

// ---- Andere Antworten des Coachs ----
function Auskunft({ d, ich, ix, ziele, planen, laeuft, fehler }) {
  const [ziel, setZiel] = useState(null)
  const [blatt, setBlatt] = useState(null)
  const [tun, speichert] = useEinmal()
  const neu = (mehr) => planen(anfrageErneut(d.anfrage, mehr))
  const noetig = d.grund.werte?.minuten_noetig, an = laeuft || speichert || undefined
  const auflagen = Object.entries(d.fehlende_auflagen || {})
  const ausgeschlossen = Object.entries(d.ausgeschlossen || {}).filter(([k]) => k !== 'geraet')
  const orte = ix?.orte || []
  const titel = d.art === 'KEIN_BAUSTEIN' && noetig ? t('heute.zu_kurz', { m: d.anfrage.minuten }) : t('coach.art.' + d.art)
  return <Seite titel={t('nav.heute')} rechts={tagLang(heuteDatum())}>
    <Buehne berge={{ h: 224, k: .6 }} klasse="buehne-einstieg">
      <a class="eingabe-zeile" href="#start/neu">{anfrageZeile(d, ix)} · <b>{t('heute.aendern')}</b></a>
      <h1 class={ansage(titel)}>{titel}</h1>
    </Buehne>
    <div class="weiteres" data-art={d.art}>
      <p>{noetig ? t('heute.zu_kurz_text', { n: noetig }) : grundText(d.grund)}</p>
      {d.hinweise.map(h => <Hinweis key={h.schluessel} art={h.schluessel === 'coach.hinweis.notruf' ? 'fehler' : 'info'}>{grundText(h)}</Hinweis>)}
      {d.art === 'ORT_ERFRAGEN' && <ul class="posten">{orte.map(o => <Posten key={o.id} titel={o.name} zusatz={t('ort.art.' + o.art)} tun={() => { ortMerken(o.id); neu({ ort_id: o.id }) }} data-ort={o.id} />)}</ul>}
      {d.art === 'ZIEL_ERFRAGEN' && <Zeilenwahl name="ziel" legende={t('coach.art.ZIEL_ERFRAGEN')} werte={ZIELARTEN.map(a => ({ wert: a, name: t('ziel.art.' + a), an: ziel === a }))} setzen={setZiel} />}
      {d.art === 'KEIN_BAUSTEIN' && !noetig && <>
        {ausgeschlossen.length > 0 && <Abschnitt titel={t('heute.warum.nicht')}><ul class="punkte">{ausgeschlossen.sort((a, b) => b[1].anzahl - a[1].anzahl).slice(0, 4).map(([k, x]) => <li key={k}>{nichtDabei(k, x)}</li>)}</ul></Abschnitt>}
        <Wieder liste={d.bereiche_ab} />
        <ul class="posten">{auflagen.length > 0 && <Posten tun={() => setBlatt('auflagen')} titel={t('coach.auflagen.titel')} zusatz={t(auflagen.length === 1 ? 'heute.auflagen_1' : 'heute.auflagen_n', { n: auflagen.length })} data-auflagen-offen />}
          {['klaeren', 'beschwerde', 'einschraenkung'].some(k => d.ausgeschlossen?.[k]) && <Posten href="#profil/koerper" titel={t('heute.koerper')} zusatz={t('heute.koerper_text')} />}
          <Posten href="#training" titel={t('heute.selbst')} zusatz={t('heute.selbst_text')} /></ul></>}
    </div>
    {fehler && <div class="eingabe"><Hinweis art="fehler">{fehler}</Hinweis></div>}
    <div class="daumen">
      {d.art === 'ZIEL_ERFRAGEN' && <button class="hauptknopf" type="button" aria-disabled={!ziel || undefined} aria-busy={an} onClick={() => ziel && tun(async () => { await zielAnlegen(ziel, ziele); await neu({ ziel_id: null }) })}>{t(!ziel ? 'einstieg.erst_ziel' : an ? 'heute.plant' : 'coach.titel')}</button>}
      {d.art === 'NEBENZIEL_ANBIETEN' && <button class="hauptknopf" type="button" data-nebenziel aria-busy={an} onClick={() => neu({ ziel_id: d.nebenziel.id })}>{an ? t('heute.plant') : t('heute.nebenziel', { ziel: zielName(d.nebenziel) })}</button>}
      {d.art === 'BOULDERFREIHALTEN' && <button class="hauptknopf" type="button" data-ausnahme aria-busy={an} onClick={() => neu({ heute: { ...d.anfrage.heute, ausnahme: 'training_heute' } })}>{t(an ? 'heute.plant' : 'heute.trotzdem')}</button>}
      {d.art === 'KEIN_BAUSTEIN' && (noetig ? <button class="hauptknopf" type="button" data-minuten={noetig} aria-busy={an} onClick={() => neu({ minuten: noetig })}>{an ? t('heute.plant') : t('heute.mit_minuten', { n: noetig })}</button>
        : <a class="hauptknopf" href="#start/neu">{t('heute.angaben')}</a>)}
      {d.art === 'STOPP' && <a class="nebenknopf" href="#start/neu">{t('heute.angaben')}</a>}
    </div>
    {blatt === 'auflagen' && <Auflagen ich={ich} auflagen={auflagen} neu={neu} zu={() => setBlatt(null)} />}
  </Seite>
}

// ---- Einstieg: drei Fragen, je Bildschirm eine ----
/** Neues Ziel als Hauptziel (rang 1); andere rücken nach. */
export async function zielAnlegen(art, ziele = [], id = uuid7()) {
  const aktiv = ziele.filter(z => z.daten.aktiv && !z.daten.abschluss)
  return speichern('ziel', id, { art, text: null, beobachtung: null, fokus: [], rang: aktiv.length ? Math.max(...aktiv.map(z => z.daten.rang)) + 1 : 1, aktiv: true, abschluss: null, ausgangswert: null, erfolge: [], vorbereitung_ab: null, uebung_id: null })
}
/** Kennung des Ziels, das der Einstieg auf diesem Konto angelegt hat (gemerkt als „Konto/Ziel“), sonst null. */
const einstiegsZiel = (ich) => { const [konto, ziel] = (lesenAus(EINSTIEG) || '').split('/'); return konto === ich.id && ziel ? ziel : null }
const einstiegEnde = () => merkenIn(EINSTIEG, null)
/**
 * Welcher Schritt des Einstiegs dran ist (0: keiner). Es gibt ihn nur auf einem leeren Konto; das Ziel, das er selbst angelegt hat, zählt nicht. Kommt
 * anderes dazu (von einem anderen Gerät), ist er zu Ende.
 */
function einstiegSchritt({ ich, teil, ziele, einheiten, entscheidungen }) {
  const eigenes = einstiegsZiel(ich)
  if (einheiten.length || entscheidungen.length || ziele.some(z => z.id !== eigenes)) { if (eigenes) einstiegEnde(); return 0 }
  return teil === '2' ? 2 : teil === '3' ? 3 : 1
}
const Einstieg = ({ nr, frage, children, daumen, fehler }) => <Seite titel={t('app.titel')} fenster={frage} leiste={false} rechts={t('einstieg.schritt', { n: nr })}>
  <Buehne berge={{ h: 224, k: .6, punkte: nr }} klasse="buehne-einstieg"><h1 class="ansage">{frage}</h1></Buehne>
  <div class="weiteres">{children}{fehler && <Hinweis art="fehler">{fehler}</Hinweis>}</div>
  <div class="daumen daumen-frei">{daumen}</div>
</Seite>

/** bisher: das Ziel, das dieser Einstieg schon angelegt hat (die Person ist zurückgegangen); ein anderes ändert er nie. */
function EinstiegZiel({ ich, bisher }) {
  const [w, setW] = useState(bisher?.daten.art || null)
  const [tun, laeuft] = useEinmal()
  const weiter = () => tun(async () => {
    if (bisher) await speichern('ziel', bisher.id, { ...bisher.daten, art: w })
    else { const id = uuid7(); merkenIn(EINSTIEG, ich.id + '/' + id); await zielAnlegen(w, [], id) }
    location.hash = '#start/2'
  })
  return <Einstieg nr={1} frage={t('coach.art.ZIEL_ERFRAGEN')} daumen={<>
    <button type="button" class="hauptknopf" aria-disabled={!w || undefined} aria-busy={laeuft || undefined} onClick={() => w && weiter()}>{t(w ? 'einstieg.weiter' : 'einstieg.erst_ziel')}</button>
    <a class="stillknopf" href="#start/2">{t('einstieg.ueberspringen')}</a></>}>
    <Zeilenwahl name="ziel" legende={t('ziele.art')} werte={ZIELARTEN_EINSTIEG.map(a => ({ wert: a, name: t('ziel.art.' + a), an: w === a }))} setzen={setW} />
  </Einstieg>
}
const ZIELARTEN_EINSTIEG = ['kraft', 'bouldern', 'beweglichkeit', 'gleichgewicht', 'ausdauer', 'gewicht', 'schwaeche', 'eigenes']

const funktionenVon = (o) => o.geraete.filter(g => !g.gesperrt).flatMap(g => g.funktionen)
/** Geräte mit mindestens einer gewählten Funktion. */
const gewaehlt = (o, wahl) => o.geraete.filter(g => !g.gesperrt && g.funktionen.some(f => wahl.has(f.id))).length
function EinstiegOrt() {
  const [d, setD] = useState(null)
  const [wahl, setWahl] = useState(new Set())
  const [ort, setOrt] = useState(ortLesen)
  const [blatt, setBlatt] = useState(false)
  const [fehler, setFehler] = useState(null)
  const [tun, laeuft] = useEinmal()
  const laden = () => { setFehler(null); api('/geraete').then(r => { setD(r); setWahl(new Set(r.orte.flatMap(funktionenVon).filter(f => f.gewaehlt).map(f => f.id))) }).catch(e => setFehler(e.message)) }
  useEffect(laden, [])
  const orte = (d?.orte || []).filter(o => o.geraete.length), alleF = orte.flatMap(funktionenVon)
  const hilfen = alleF.filter(f => ALLTAGSHILFEN.includes(f.funktion)).map(f => f.id)
  const setzen = (ids, an) => setWahl(alt => { const neu = new Set(alt); for (const id of ids) if (an) neu.add(id); else neu.delete(id); return neu })
  const anzahl = orte.reduce((n, o) => n + gewaehlt(o, wahl), 0), nurHilfen = wahl.size > 0 && [...wahl].every(id => hilfen.includes(id))
  const dabei = orte.filter(o => gewaehlt(o, wahl) > 0), hier = dabei.some(o => o.id === ort) ? ort : (dabei[0] || orte[0])?.id
  const weiter = () => tun(async () => {
    try {
      const zeit = jetztIso()
      const geaendert = alleF.filter(f => !!f.gewaehlt !== wahl.has(f.id))
      if (geaendert.length) await api('/ich/geraeteauswahl', { methode: 'PUT', daten: { auswahl: geaendert.map(f => ({ ausfuehrung_id: f.id, gewaehlt: wahl.has(f.id), geaendert_geraet: zeit })) } })
      if (hier) ortMerken(hier)
      vorbereiten().catch(() => {})
      location.hash = '#start/3'
    } catch (e) { setFehler(e.message) }
  })
  const zeilen = [...orte.map(o => { const g = o.geraete.filter(x => !x.gesperrt).length, n = gewaehlt(o, wahl); return { wert: o.id, name: o.name, an: n > 0 && !nurHilfen, zusatz: t('ort.art.' + o.art) + ' · ' + (n === g ? t('einstieg.alle_geraete', { n: g }) : t('einstieg.einige_geraete', { n: nurHilfen ? 0 : n, von: g })) } }),
    { wert: 'ohne', name: t('einstieg.ohne_geraete'), an: nurHilfen, zusatz: t('einstieg.ohne_geraete_text') }]
  return <Einstieg nr={2} frage={t('einstieg.ort')} fehler={fehler} daumen={<>
    {d ? <button type="button" class="hauptknopf" aria-disabled={orte.length > 0 && !wahl.size || undefined} aria-busy={laeuft || undefined} onClick={() => (!orte.length || wahl.size) && weiter()}>{t(orte.length > 0 && !wahl.size ? 'einstieg.erst_ort' : 'einstieg.weiter')}</button>
      : <button type="button" class="hauptknopf" aria-busy={!fehler || undefined} onClick={() => fehler && laden()}>{t(fehler ? 'einstieg.nochmal' : 'allgemein.laedt')}</button>}
    <a class="stillknopf" href="#start/3">{t('einstieg.ueberspringen')}</a></>}>
    {d && !orte.length && <p>{t('einstieg.kein_bestand')}</p>}
    {orte.length > 0 && <>
      <Zeilenwahl art="checkbox" name="ort" legende={t('einstieg.orte')} werte={zeilen}
        setzen={(id, an) => { if (id === 'ohne') setWahl(new Set(an ? hilfen : [])); else { const o = orte.find(x => x.id === id); setzen(funktionenVon(o).map(f => f.id), an) } }} />
      <ul class="posten"><Posten tun={() => setBlatt(true)} titel={t('einstieg.abwaehlen')} angabe={t('einstieg.gewaehlt', { n: anzahl })} /></ul>
      {!nurHilfen && dabei.length > 1 && dabei.length < 4 && <Abschnitt titel={t('einstieg.meistens')}><Wahl name="meistens" legende={t('einstieg.meistens')} werte={dabei.map(o => [o.id, o.name])} wert={hier} setzen={setOrt} /></Abschnitt>}</>}
    {blatt && <Blatt titel={t('einstieg.abwaehlen')} zu={() => setBlatt(false)} fuss={(schliessen) => <button type="button" class="hauptknopf" onClick={schliessen}>{t('allgemein.fertig')}</button>}>
      {orte.map(o => <Abschnitt key={o.id} titel={o.name}><Zeilenwahl art="checkbox" name={'g-' + o.id} legende={o.name} setzen={(id, an) => setzen(o.geraete.find(g => g.id === id).funktionen.map(f => f.id), an)}
        werte={o.geraete.filter(g => !g.gesperrt).map(g => ({ wert: g.id, name: g.name, zusatz: [g.hersteller, g.modell].filter(Boolean).join(' '), an: g.funktionen.some(f => wahl.has(f.id)) }))} /></Abschnitt>)}</Blatt>}
  </Einstieg>
}

const ERFAHRUNG = ['neu', 'etwas', 'regelmaessig', 'erfahren']
function EinstiegErfahrung({ ich, ix, einheiten, planen, laeuft, fehler }) {
  const profil = useZeilen('profil')?.[0]?.daten
  const [erfahrung, setErfahrung] = useState(undefined)
  const [bouldern, setBouldern] = useState(undefined)
  const e = erfahrung ?? profil?.erfahrung ?? null, b = bouldern ?? profil?.bouldern ?? false
  const los = async (mit) => { if (mit) await profilFelder(ich, { erfahrung: e, bouldern: !!b }); await planen({ minuten: minutenLesen(), ort_id: ortFuer(ix?.orte || [], einheiten) }) }
  return <Einstieg nr={3} frage={t('einstieg.erfahrung')} fehler={fehler} daumen={<>
    <button type="button" class="hauptknopf" aria-disabled={!e || undefined} aria-busy={laeuft || undefined} onClick={() => e && los(true)}>{t(laeuft ? 'heute.plant' : e ? 'einstieg.vorschlagen' : 'einstieg.erst_erfahrung')}</button>
    <button type="button" class="stillknopf" onClick={() => los(false)}>{t('einstieg.ueberspringen')}</button></>}>
    <Zeilenwahl name="erfahrung" legende={t('einstieg.erfahrung')} werte={ERFAHRUNG.map(x => ({ wert: x, name: t('einstieg.erfahrung.' + x), zusatz: t('einstieg.erfahrung_text.' + x), an: e === x }))} setzen={setErfahrung} />
    <Zeilenwahl art="checkbox" name="bouldern" legende={t('ziel.art.bouldern')} werte={[{ wert: 'ja', name: t('einstieg.bouldern'), zusatz: t('einstieg.bouldern_text'), an: !!b }]} setzen={(_, an) => setBouldern(an)} />
    <p class="leise klein">{t('einstieg.gesundheit')}</p>
  </Einstieg>
}
