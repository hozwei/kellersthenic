// Die laufende Einheit („Ein Schritt nach dem anderen“): Die Bühne zeigt genau das, was jetzt dran ist: aufwärmen, einen Satz, die Uhr
// einer Haltezeit, die Pause, die Antwort oder den Abschluss. Darunter steht, was danach kommt. Der Stand kommt allein aus den Zeilen
// der Einheit (gemeinsam/ablauf.js) und ist deshalb nach einem Neustart und auf einem zweiten Gerät derselbe.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Hinweis, Symbol } from './teile.jsx'
import { Abschnitt, Buehne, Etappen, Halt, Posten, Seite, Stellwert, ansage, fest, fragen, melden, rollbereich, useEinmal, zahlAus, zurueckGehen } from './seite.jsx'
import { abgleichen, zustand as abgleich } from './abgleich.js'
import { begriffeLesen, uebungDaten } from './offline.js'
import { merkmaleVon, useKatalog, useWert, useZeilen, useZeilenMap } from './bestand.js'
import { laeuftNoch, seitText, useEinheit, useMinute } from './einheit-stand.jsx'
import { antwortSetzen, auslassen, einheitLoeschen, einheitSchliessen, nochLeer, satzBestaetigen, uebungDazu, uebungTauschen } from './einheit-daten.js'
import { AlleBlatt, AusblendenBlatt, MehrBlatt, NotizBlatt, SaetzeBlatt, StoppBlatt } from './einheit-blaetter.jsx'
import { Ende, Vergessen } from './einheit-ende.jsx'
import { NochEinmal } from './vorlage.jsx'
import { TauschBlatt, UebungWaehlen, useZuletzt } from './waehlen.jsx'
import { AnleitungBlatt, UebungNotizBlatt, aufbauKurz, aufbauVon } from './uebung-teile.jsx'
import { aufZeitBewegt } from './fachpruefung.jsx'
import { hierBegonnen, wahlPruefen } from './tagespruefung.js'
import { ansichtDa } from './doppeltipp.js'
import { useNotiz } from './zustand.js'
import { Timer, gemerkterTimer } from './timer.jsx'
import { pausenton, useTon, useWach, useWachImTraining } from './signale.js'
import { useTermineVon } from './tage.js'
import { boardAus } from '../../gemeinsam/board.js'
import { BoardZeichnung } from './board.jsx'
import { boardText, eignungText, gemachtText, heuteDatum, satzText, sekunden, sollText, tagKurz, uhrLauf, werteText, zahlText } from './worte.js'
import { markeText, useWege } from './unterziel-daten.js'
import { terminHeute } from '../../gemeinsam/coach/gemacht.js'
import { datumPlus } from '../../gemeinsam/coach/zeit.js'
import { widersprueche, zuSchwerBetroffen } from '../../gemeinsam/einheiten.js'
import { pauseVon, satzVorgabe, zeitInMinuten } from '../../gemeinsam/ablauf.js'
import * as T from '../../gemeinsam/timer.js'

/**
 * #einheit/<id>: laufend, vergessen (Ende nachtragen) oder beendet. teil 'ende': die Zeit nachtragen; 'nochmal', 'rest': dieselben Übungen
 * oder nur die offenen heute als neue Einheit.
 */
export function Einheit({ id, teil }) {
  const [mehr, setMehr] = useState(null)
  const x = useEinheit(id, mehr), entscheidungen = useZeilen('entscheidung')
  // Ob zuerst das Aufwärmen dran ist, sagt die Entscheidung des Coachs: Bis sie da ist, stünde sonst kurz schon der erste Satz da.
  const frisch = x?.e?.daten.quelle === 'coach' && !x.antworten.size && ![...x.saetze.values()].some(l => l.length)
  if (!x || (frisch && !entscheidungen)) return <Seite titel={t('nav.training')} zurueck="training" leiste={false}><p class="laden" role="status">{t('allgemein.laedt')}</p></Seite>
  if (!x.e) return <Seite titel={t('nav.training')} zurueck="training"><Buehne><h1 class="ansage ansage-lang">{t('einheit.unbekannt')}</h1></Buehne><div class="daumen"><a class="hauptknopf" href="#training">{t('einheit.zum_training')}</a></div></Seite>
  if (teil === 'nochmal' || teil === 'rest') return <NochEinmal x={x} rest={teil === 'rest'} />
  if (x.e.daten.beendet_am) return <Ende x={x} />
  if (teil === 'ende' || !laeuftNoch(x.e)) return <Vergessen x={x} />
  return <Laufend key={id} x={x} mehr={mehr} setMehr={setMehr} />
}

// ---- Uhren ----
/** Zeichnet jede volle Sekunde neu, solange etwas läuft. */
function useSekunden(aktiv) {
  const [, setN] = useState(0)
  useEffect(() => {
    if (!aktiv) return
    const f = () => setN(Math.floor(Date.now() / 1000))
    const u = setInterval(f, 200)
    document.addEventListener('visibilitychange', f)
    return () => { clearInterval(u); document.removeEventListener('visibilitychange', f) }
  }, [aktiv])
}
const PAUSE = 'ks.pause'
/** Merker überstehen einen Neustart der App (ein Handy beendet sie im Hintergrund); sie enthalten nur Kennungen und Zeiten. */
const merker = (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }
const merkerSetzen = (k, v) => { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k) } catch {} }
/**
 * Pause nach dem letzten Satz: gerechnet aus seiner Zeit, damit sie im Hintergrund und nach einem Neustart stimmt. {uebung, nr, gesamt (s)
 * oder null ohne Vorgabe, rest, seit, weiter (übersprungen oder Satz gestartet), plus(), ueberspringen()}; null ohne Satz.
 */
function usePause(uebungen, saetze) {
  const p = useMemo(() => pauseVon(uebungen, saetze), [uebungen, saetze])
  const [m, setM] = useState(() => merker(PAUSE))
  const eigen = p && m?.satz === p.satz ? m : { satz: p?.satz, plus: 0, weiter: false }
  const gesamt = p && p.dauer !== null ? p.dauer + eigen.plus : null
  useSekunden(!!p && (gesamt === null ? Date.now() - p.ab < 20 * 60_000 : Date.now() < p.ab + gesamt * 1000 + 1000))
  if (!p) return null
  const setzen = (neu) => { const n = { ...eigen, ...neu }; merkerSetzen(PAUSE, n); setM(n) }
  const seit = Math.max(0, Math.floor((Date.now() - p.ab) / 1000))
  const rest = gesamt === null ? null : Math.min(gesamt, Math.max(0, Math.ceil(gesamt - (Date.now() - p.ab) / 1000)))
  return { ...p, gesamt, rest, seit, weiter: eigen.weiter,
    plus: () => setzen({ weiter: false, plus: eigen.plus + (rest > 0 ? 30 : seit - gesamt + 30) }), ueberspringen: () => setzen({ weiter: true }) }
}
/** Stand beim Öffnen: erst abgleichen, höchstens zwei Sekunden (ein anderes Gerät kann weiter sein); hier Begonnenes ist gleich bereit. */
function useBereit(id) {
  const [bereit, setBereit] = useState(() => navigator.onLine === false || Date.now() - new Date(abgleich.zuletzt || 0) < 60_000 || hierBegonnen.has(id))
  useEffect(() => {
    if (bereit) return
    let an = true
    Promise.race([abgleichen().catch(() => {}), new Promise(r => setTimeout(r, 2000))]).then(() => { if (an) setBereit(true) })
    return () => { an = false }
  }, [])
  return bereit
}

/** Die vollständige Anleitung vom Gerät (Offline-Paket); null, solange sie fehlt. */
function useAnleitung(uebungId) {
  const [d, setD] = useState(null)
  useEffect(() => { let an = true; setD(null); if (uebungId?.startsWith('UEB-')) uebungDaten(uebungId).then(x => { if (an) setD(x?.daten || null) }, () => {}); return () => { an = false } }, [uebungId])
  return d
}

/** Hat der Timer etwas abzuspielen? Ohne Haltezeit oder Entlastung nicht; dann bestätigt die Person ohne ihn. */
const mitTimer = (soll) => !!soll?.intervall && T.timerfaehig(soll)
/** Hinweise einer ausdrücklichen Wahl (Tausch, hinzugefügt) je Übung, solange die App offen ist. */
const wahlHinweise = new Map()

// ---- Ablauf ----
function Laufend({ x, mehr, setMehr }) {
  const { e, uebungen, saetze, antworten, stand } = x
  useMinute()
  useWachImTraining(true)
  const ton = useTon(), bereit = useBereit(e.id), pause = usePause(uebungen, saetze), zeilen = useZeilenMap()
  const plan = useZeilen('entscheidung')?.find(d => d.daten.einheit_id === e.id)?.daten.daten?.einheit
  const [gewaehlt, setGewaehlt] = useState(null)
  const [blatt, setBlatt] = useState(() => (gemerkterTimer() ? { art: 'timer', id: gemerkterTimer() } : null))
  const [warm, setWarm] = useState(() => merker('ks.aufgewaermt') === e.id)
  const [tun, laeuft] = useEinmal()
  const zu = (y) => ['fertig', 'ausgelassen'].includes(stand.staende.get(y.id).art)
  const offen = new Set(uebungen.filter(y => !zu(y)).map(y => y.id))
  const i = offen.has(gewaehlt) ? uebungen.findIndex(y => y.id === gewaehlt) : stand.jetzt
  const u = uebungen[i], st = u && stand.staende.get(u.id), n = uebungen.length
  const eigenePause = pause && u && st.art === 'satz' && pause.uebung === u.id && st.nr > pause.nr && pause.gesamt > 0 && !pause.weiter
  const art = !n ? 'leer' : !u ? 'fertig' : st.art === 'antwort' ? 'antwort' : eigenePause ? (pause.rest > 0 ? 'pause' : 'bereit')
    : !warm && plan?.aufwaermen?.minuten >= 2 && !antworten.size && [...saetze.values()].every(l => !l.length) ? 'aufwaermen' : 'satz'
  // Eine getauschte Übung (dieselbe Zeile) und die Seite, die noch fehlt, sind ein neuer Schritt: Eingaben und Uhr davor gelten nicht dafür.
  const stufe = [art, u?.id, u?.daten.uebung_id || u?.daten.name, st?.nr, st?.seiten?.length].join(':')

  // Nach jedem Schritt beginnt die Seite oben, und der Vorleser steht auf ihrer Überschrift; ein Doppeltipp trifft nicht schon den nächsten.
  const ab = useRef(0), erste = useRef(true)
  useLayoutEffect(() => {
    if (erste.current) { erste.current = false; ansichtDa(); return }
    ab.current = performance.now() + 600
    const r = rollbereich(); if (r) r.scrollTop = 0
    document.querySelector('main.seite')?.scrollTo?.(0, 0)
    document.querySelector('.buehne h1')?.focus?.({ preventScroll: true })
  }, [stufe])
  const tipp = (fn) => () => { if (performance.now() >= ab.current && bereit) tun(fn) }

  // Ende der Pause: Ton und Vibration, wenn die Seite offen ist.
  const restVorher = useRef(null)
  useEffect(() => {
    if (restVorher.current > 0 && pause?.rest === 0 && !pause.weiter && document.visibilityState === 'visible') { if (pausenton()) ton.spielen('bereit'); navigator.vibrate?.(200) }
    restVorher.current = pause?.rest ?? null
  }, [pause?.rest])

  const satz = async (nr, seiten, w) => { ton.bereit(); await satzBestaetigen(u.id, nr, seiten, w); if (mehr === u.id) setMehr(null) }
  /** Antwort; bei „Zu schwer“ fragt die App, ob weitere Übungen mit denselben belasteten Bereichen heute entfallen (06_Einheit §5). */
  const antworten_ = async (wert) => {
    setMehr(null); setGewaehlt(null)
    await antwortSetzen(u.id, wert)
    if (wert !== 'zu_schwer') return
    const m = (y) => (y.daten.uebung_quelle === 'katalog' ? merkmaleVon(zeilen?.get(y.daten.uebung_id)) : null)
    const auch = zuSchwerBetroffen(u, uebungen.filter(y => offen.has(y.id) && y.id !== u.id && !saetze.get(y.id).length), m).map(id => uebungen.find(y => y.id === id))
    if (auch.length && await fragen({ titel: t('einheit.auch_auslassen'), text: t(auch.length === 1 ? 'einheit.auch_auslassen_1' : 'einheit.auch_auslassen_n', { namen: auch.map(y => y.daten.name).join(', ') }), ja: t('einheiten.auslassen'), nein: t('einheit.beibehalten') })) for (const y of auch) await auslassen(y)
  }
  const beenden = tipp(() => einheitSchliessen(e.id)), leer = nochLeer(x)
  const katalogAndere = (ohne) => uebungen.filter(y => y.id !== ohne && y.daten.uebung_quelle === 'katalog' && !y.daten.heute?.ausgelassen).map(y => y.daten.uebung_id)
  const dazu = async (w) => {
    const p = await wahlPruefen(w, { einheit: e, andere: katalogAndere() })
    if (!p.ok) return t('einheiten.start.gesperrt') + ' ' + p.text
    const id = await uebungDazu(e.id, { ...w, soll: p.soll })
    if (p.hinweise.length) wahlHinweise.set(id, p.hinweise)
    setBlatt(null)
    if (!u) setGewaehlt(id); else melden(t('einheit.dazugekommen', { name: w.name }))
  }
  const y = blatt?.id ? uebungen.find(z => z.id === blatt.id) : u
  const zurueck = <a class="tippfeld" href="#training" aria-label={t('einheit.offen_lassen')} onClick={ev => zurueckGehen(ev, 'training')}><Symbol name="runter" /></a>
  const etappen = <Etappen n={n} jetzt={i + 1} fertig={stand.fertig} />
  const eigen = { x, u, st, i, n, etappen, pause, tipp, bereit: bereit && !laeuft, satz, ton, plan }
  return <Seite titel={t('einheit.laeuft_kurz')} bereich="training" leiste={false} fenster={e.daten.name || t('training.frei_name')}
    kopf={<>{zurueck}<span>{u ? t('einheit.uebung_von', { nr: i + 1, n }) : e.daten.name || t('training.frei_name')}</span></>}
    rechts={<><span class="leise">{seitText(e)}</span>{u && <button type="button" class="tippfeld" aria-label={t('einheit.mehr_uebung')} data-mehr onClick={() => setBlatt({ art: 'mehr', id: u.id })}><Symbol name="mehr" /></button>}</>}>
    {art === 'aufwaermen' && <Aufwaermen {...eigen} weiter={() => { merkerSetzen('ks.aufgewaermt', e.id); setWarm(true) }} />}
    {art === 'satz' && <Satz key={stufe} {...eigen} timer={last => setBlatt({ art: 'timer', id: u.id, last })} anleitung={() => setBlatt({ art: 'anleitung', id: u.id })} />}
    {(art === 'pause' || art === 'bereit') && <Pause {...eigen} vorbei={art === 'bereit'} />}
    {art === 'antwort' && <Antwort {...eigen} antworten={antworten_} noch={() => setMehr(u.id)} />}
    {art === 'fertig' && <Fertig {...eigen} beenden={beenden} dazu={() => setBlatt({ art: 'dazu' })} />}
    {art === 'leer' && <Leer {...eigen} dazu={dazu} waehlen={() => setBlatt({ art: 'dazu' })} />}
    {art !== 'leer' && <div class={'weiteres' + (art === 'antwort' ? ' nur-breit' : '')}>
      {u && <Danach {...eigen} art={art} offen={offen} antworten={antworten_} aendern={() => setBlatt({ art: 'saetze', id: u.id })} />}
      <ul class="posten">
        <Posten tun={() => setBlatt({ art: 'alle' })} titel={t('einheit.alle_uebungen')} angabe={t('einheit.fertig_von', { nr: stand.fertig.length, n })} data-alle />
        <Posten tun={() => setBlatt({ art: 'dazu' })} titel={t('training.uebung_hinzu')} symbol="plus" data-dazu />
        <Posten tun={() => setBlatt({ art: 'notiz' })} titel={t('einheit.notiz')} symbol="stift" data-notiz />
        {art !== 'fertig' && <Posten tun={beenden} titel={t(leer ? 'einheit.abbrechen' : 'einheit.beenden')} zusatz={t(leer ? 'einheit.abbrechen_text' : 'einheit.beenden_text')} symbol={null} data-beenden />}
      </ul>
    </div>}
    {blatt?.art === 'mehr' && y && <MehrBlatt x={x} u={y} zeile={zeilen?.get(y.daten.uebung_id)} offen={offen} zu={() => setBlatt(b => (b?.art === 'mehr' ? null : b))} oeffnen={art => setBlatt({ art, id: y.id })} />}
    {blatt?.art === 'anleitung' && y && <AnleitungBlatt id={y.daten.uebung_id} name={y.daten.name} zu={() => setBlatt(null)} />}
    {blatt?.art === 'alle' && <AlleBlatt x={x} jetzt={u?.id} zu={() => setBlatt(b => (b?.art === 'alle' ? null : b))} waehlen={id => { setGewaehlt(id); setBlatt(null) }} aendern={id => setBlatt({ art: 'saetze', id })} />}
    {blatt?.art === 'saetze' && y && <SaetzeBlatt x={x} u={y} zu={() => setBlatt(null)} />}
    {blatt?.art === 'notiz' && <NotizBlatt e={e} zu={() => setBlatt(null)} />}
    {blatt?.art === 'notiz-uebung' && y && (y.daten.uebung_id ? <UebungNotizBlatt id={y.daten.uebung_id} name={y.daten.name} zu={() => setBlatt(null)} /> : <NotizBlatt u={y} zu={() => setBlatt(null)} />)}
    {blatt?.art === 'stopp' && <StoppBlatt e={e} zu={() => setBlatt(null)} />}
    {blatt?.art === 'ausblenden' && y && <AusblendenBlatt zeile={zeilen?.get(y.daten.uebung_id)} zu={() => setBlatt(null)} />}
    {blatt?.art === 'tauschen' && y && <TauschBlatt eu={y} einheit={e} andere={katalogAndere(y.id)} zu={() => setBlatt(null)} tauschen={async (neu, hinweise) => {
      if (merker('ks.uhr')?.eu === y.id) merkerSetzen('ks.uhr', null)
      const id = await uebungTauschen(y, neu, saetze.get(y.id).length > 0 || antworten.has(y.id))
      wahlHinweise.delete(y.id); if (hinweise?.length) wahlHinweise.set(id, hinweise)
      setGewaehlt(id); setBlatt(null)
    }} />}
    {blatt?.art === 'dazu' && <UebungWaehlen titel={t('training.uebung_hinzu')} ort_id={e.daten.ort_id} waehlen={dazu} zu={() => setBlatt(null)} />}
    {blatt?.art === 'timer' && mitTimer(y?.daten.soll) && <Timer key={y.id} eu={y} last={blatt.last} saetze={saetze.get(y.id)} rueckmeldung={antworten.get(y.id)} schliessen={() => setBlatt(null)} />}
  </Seite>
}

// ---- Was danach kommt ----
/** Erwarteter Umfang eines kommenden Satzes. */
const kommt = (soll, zeilen, nr) => { const v = satzVorgabe(soll, zeilen, nr); return werteText({ ...v, last_ab: soll.last_ab, seitenweise: soll.seitenweise, intervall: soll.intervall }) }
const ANTWORTEN = [['erledigt', 'haken'], ['zu_einfach', 'hoch'], ['zu_schwer', 'tief']]
const AntwortenKlein = ({ tun }) => <div class="antworten-klein" role="group" aria-label={t('einheit.deine_antwort')}>{ANTWORTEN.map(([w]) => <button key={w} type="button" data-antwort={w} onClick={tun(w)}>{t('einheit.rm.' + w)}</button>)}</div>

function Danach({ x, u, st, art, offen, tipp, antworten, aendern }) {
  const soll = u.daten.soll || {}, zeilen = x.saetze.get(u.id), gemacht = st.liste.filter(s => s.zeilen.length)
  const satzKommt = st.liste.filter(s => !s.fertig && !s.zeilen.length && s.nr !== st.nr)
  const jetztZeigen = art !== 'satz' || gemacht.length > 0
  const pause = soll.pause_s ? ', ' + t('einheit.davor_pause', { n: sekunden(soll.pause_s) }) : ''
  const letzter = Math.max(st.nr || 0, ...st.liste.map(s => s.nr))
  const punkte = <ol class="route">
    {gemacht.map(s => <Halt key={s.nr} klein punkt zeile stand={s.fertig ? 'fertig' : 'jetzt'} ebene="h3" titel={t('einheit.satz_nr', { nr: s.nr })}><p>{fest(satzText(s.zeilen, soll))}</p><button type="button" class="textknopf" data-aendern={s.nr} onClick={aendern}>{t('einheit.aendern')}</button></Halt>)}
    {jetztZeigen && st.art === 'satz' && !gemacht.some(s => s.nr === st.nr) && <Halt klein punkt zeile stand="jetzt" ebene="h3" titel={t('einheit.satz_nr', { nr: st.nr })}><p>{fest(kommt(soll, zeilen, st.nr) || '–')}</p></Halt>}
    {!soll.intervall && satzKommt.map(s => <Halt key={s.nr} klein punkt ebene="h3" titel={t('einheit.satz_nr', { nr: s.nr })}><p>{fest((kommt(soll, zeilen, s.nr) || t('einheit.wie_satz_1')) + pause)}</p></Halt>)}
    {st.art === 'satz' && <Halt klein punkt ebene="h3" titel={t('einheit.deine_antwort')}>{gemacht.length ? <><p>{t(letzter > st.nr || !st.zusatz ? 'einheit.antwort_nach' : 'einheit.antwort_jetzt', { nr: letzter })}</p><AntwortenKlein tun={w => tipp(() => antworten(w))} /></> : <p>{t('einheit.antwort_kurz')}</p>}</Halt>}
    {x.uebungen.map((y, j) => offen.has(y.id) && y.id !== u.id && <Halt key={y.id} klein marke={j + 1} ebene="h3" titel={y.daten.name}><p>{fest(sollText(y.daten.soll || {}) || t('einheit.frei_erfassen'))}</p></Halt>)}
  </ol>
  return gemacht.length || art !== 'satz' ? <section><h2 class="nur-vorleser">{t('einheit.saetze_weitere')}</h2>{punkte}</section> : <Abschnitt titel={t('einheit.danach')}>{punkte}</Abschnitt>
}

// ---- Aufwärmen ----
/** Was vor der ersten Übung noch vorzubereiten ist: ohne den allgemeinen Satz am Anfang („Wärme dich 5–10 Minuten locker auf.“), der steht schon da. */
const vorbereitung = (text) => (Array.isArray(text) ? text.join(' ') : text || '').split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ])/).filter(s => s && !/^(Wärme|Bewege) dich\b.*\b(Minuten|min)\b/.test(s)).join(' ')
function Aufwaermen({ u, etappen, plan, tipp, weiter }) {
  const text = vorbereitung(useAnleitung(plan.aufwaermen.leichter_satz || u.daten.uebung_id)?.training?.aufwaermen)
  return <>
    <Buehne klasse="buehne-uhr">{etappen}
      <p class="frage">{t('einheit.warm.vorher')}</p>
      <h1 class="ansage" tabIndex={-1}>{fest(t('einheit.warm.titel', { n: plan.aufwaermen.minuten }))}</h1>
      <p class="buehne-text">{t('einheit.warm.text')}</p>
    </Buehne>
    {(text || plan.aufwaermen.griff) && <div class="eingabe">{text && <p>{text}</p>}{plan.aufwaermen.griff && <p>{t('einheit.warm.griff')}</p>}</div>}
    <div class="daumen daumen-frei"><button type="button" class="hauptknopf" data-aufgewaermt onClick={tipp(weiter)}>{t('einheit.warm.weiter')}</button></div>
  </>
}

// ---- Ein Satz ----
const FRISCH_TAGE = 14
/** Ab dieser Dauer sagt die Ausdauer dazu, dass langsamer Anfang und Auslaufen mitzählen (Katalogtexte: je etwa fünf Minuten). */
const LOCKER_AB_S = 600
/**
 * Was beim letzten Mal war: eine Zeile, ab zwei Wochen mit Datum. geschafft: der Termin, dessen Zahlen ein leeres Feld füllen dürfen, nie einer
 * mit „Zu schwer“ (wie das letzte bestätigte Gewicht im Coach).
 */
function useLetztes(u, einheitId) {
  const termine = useTermineVon(u.daten.uebung_id, einheitId).filter(z => z.umfang), mit = (z) => z && { ...z, frisch: z.tag >= datumPlus(heuteDatum(), -FRISCH_TAGE) }
  return { letztes: mit(termine[0]), geschafft: mit(termine.find(z => z.antwort !== 'zu_schwer')) }
}
const schrittKg = (n, plus) => (n < 10 || (n === 10 && !plus) ? 0.5 : 2.5)
/** Hat die Übung ein Gewicht zum Einstellen? Katalogübungen sagen es selbst, bei eigenen und freien entscheidet die Person. */
const mitGewicht = (u, katalog) => { const s = u.daten.soll || {}; return s.last_kg != null || s.last_ab != null || (u.daten.uebung_quelle === 'katalog' ? !!katalog?.get(u.daten.uebung_id)?.coach?.lastbar : true) }

function Satz({ x, u, st, etappen, pause, tipp, bereit, satz, ton, plan, timer, anleitung }) {
  const soll = u.daten.soll || {}, zeilen = x.saetze.get(u.id), katalog = useKatalog(), { letztes, geschafft } = useLetztes(u, x.e.id), texte = useWert(begriffeLesen)?.auflagen
  // Was vor dem Satz zu richten ist: Gerät laut Katalog und der geplante Aufbau am Drehboard (Seite, Griff, Neigung)
  const richten = [aufbauKurz(aufbauVon(useAnleitung(u.daten.uebung_id))), boardText(soll)].filter(Boolean).join(' · '), notiz = useNotiz(u.daten.uebung_id), board = boardAus(u.daten.uebung_id, soll)
  const frei = soll.wiederholungen == null && !soll.wdh_saetze?.length && soll.dauer_s == null, beide = st.seiten.length === 2
  const v = satzVorgabe(soll, zeilen, st.nr, st.seiten[0])
  // Ohne geplantes Gewicht steht das zuletzt geschaffte da, höchstens zwei Wochen alt; ohne jeden Plan auch dessen Zahl.
  // Ältere Werte füllen nichts aus; das erste „+“ beginnt dann beim Gewicht von damals.
  // Auch frische nicht, wenn der Katalog die Übung seitdem anders zählt (21 Teilbögen statt acht ganzer Curls): Das Gewicht passt dann nicht mehr.
  const coach = u.daten.uebung_quelle === 'katalog' ? katalog?.get(u.daten.uebung_id)?.coach : null, anders = !!coach && !!geschafft && terminHeute(geschafft, { soll: geschafft.soll, eingetragen: geschafft.saetze, antwort: geschafft.antwort }, coach).fremd
  const damals = geschafft?.umfang.werte[Math.min(st.nr, geschafft.umfang.werte.length) - 1], alt = geschafft?.frisch && !anders ? damals : null
  const vor = { wiederholungen: v.wiederholungen ?? (frei ? alt?.wdh : null), dauer_s: v.dauer_s ?? (frei ? alt?.dauer_s : null), last_kg: v.last_kg ?? (soll.last_ab == null ? alt?.last : null) }
  const [wdh, setWdh] = useState(null), [kg, setKg] = useState(null), [zeit, setZeit] = useState({}), [alsZeit, setAlsZeit] = useState(null), [uhr, setUhr] = useState(() => { const m = merker('ks.uhr'); return m?.eu === u.id && m.nr === st.nr ? { art: 'lauf', ab: m.ab } : null })
  const halten = soll.dauer_s != null || (frei && (alsZeit ?? vor.dauer_s != null)), zahl = !soll.intervall && (soll.wiederholungen != null || !!soll.wdh_saetze?.length || (frei && !halten))
  const gewicht = mitGewicht(u, katalog), intervall = !!soll.intervall, timerGeht = mitTimer(soll)
  const text = (eigen, w) => eigen ?? zahlText(w)
  // Minuten oder Sekunden steht je Satz fest: Getipptes bleibt im Feld, wie es ist, und wird erst beim Rechnen zu Sekunden. Die Uhr misst in Sekunden.
  const [inMinuten] = useState(() => zeitInMinuten(soll, vor.dauer_s)), gemessen = !!zeit.gemessen, minuten = halten && inMinuten && !gemessen
  const dauer = (seite) => { const e = zeit[seite || 'beide'] ?? zeit.beide, n = zahlAus(e); return e === undefined ? vor.dauer_s : n === null ? null : Math.round(minuten ? n * 60 : n) }
  const messbar = halten && !intervall, getrennt = gemessen && beide && zeit.beide === undefined
  const ergebnis = () => {
    const w = { wiederholungen: intervall ? soll.intervall.haenge : zahl ? zahlAus(text(wdh, vor.wiederholungen)) : null, last_kg: gewicht ? zahlAus(text(kg, vor.last_kg)) : null }
    return beide ? { links: { ...w, dauer_s: halten || intervall ? dauer('links') : null }, rechts: { ...w, dauer_s: halten || intervall ? dauer('rechts') : null } } : { ...w, dauer_s: halten || intervall ? dauer(st.seiten[0]) : null }
  }
  // Eine Seite, die an der Uhr nicht dran war, bleibt offen: Sie ist nicht 0 s lang gehalten worden.
  const seiten = getrennt && (dauer('links') ?? dauer('rechts')) !== null ? st.seiten.filter(s => dauer(s) !== null) : st.seiten
  const bestaetigen = tipp(async () => { merkerSetzen('ks.uhr', null); await satz(st.nr, seiten, ergebnis()) })
  /** Ziel der Uhr: die Zeit im Feld, nach einer Messung ihr Ziel (die Uhr noch einmal). */
  const pruefen = u.daten.heute?.probe && st.nr <= u.daten.heute.probe.saetze ? u.daten.heute.probe : null
  // Beim Prüfsatz läuft sie bis zur Marke, solange niemand eine andere Zeit eintippt; wer früher aufhört, bekommt die gemessene Zeit.
  const zielZeit = gemessen ? zeit.ziel : pruefen && zeit.beide === undefined ? Math.max(pruefen.wert, vor.dauer_s ?? 0) : dauer(null) ?? vor.dauer_s
  const starten = tipp(async () => {
    await ton.bereit()
    const s = zielZeit
    if (s && s <= T.HALTEN_MAX_S) setUhr({ art: 'halten', s, z: T.starten({ dauer_s: s, saetze: 1, seitenweise: beide }, Date.now()) })
    else { const m = { eu: u.id, nr: st.nr, ab: Date.now() }; merkerSetzen('ks.uhr', m); setUhr({ art: 'lauf', ab: m.ab }) }
  })
  if (uhr) return <Uhr uhr={uhr} setUhr={setUhr} u={u} st={st} etappen={etappen} ton={ton} ziel={zielZeit} fertig={erg => { merkerSetzen('ks.uhr', null); setUhr(null); if (erg) setZeit({ gemessen: true, ziel: zielZeit, ...erg }) }} />

  const seite = st.seiten.length === 1 && st.seiten[0]
  const name = u.daten.name, plan_ = werteText({ ...soll, wdh_saetze: undefined, wiederholungen: soll.wdh_saetze?.[st.nr - 1] ?? soll.wiederholungen, ...(seite ? { seitenweise: false } : {}) })
  const nebenbei = seite ? t('timer.seite.' + seite) + (intervall && plan_ && !frei ? ' · ' + t('einheit.geplant_n', { was: plan_ }) : '') : halten && beide ? t('einheit.erst_links') : plan_ && !frei ? t('einheit.geplant_n', { was: plan_ }) : ''
  const jeSeite = beide ? ' ' + t('training.seitenweise') : ''
  const zeitFeld = (k, was, einheit) => <Stellwert key={k} name={'dauer-' + k} label={was} einheit={minuten ? 'min' + jeSeite : einheit} max={minuten ? 1440 : 86400} start={minuten ? 5 : 20}
    wert={zeit[k] ?? zahlText(minuten ? Math.round(vor.dauer_s / 6) / 10 : vor.dauer_s)} dezimal schritt={minuten ? 1 : 5} setzen={w => setZeit(z => ({ ...z, [k]: w }))} />
  const leicht = st.nr === 1 && plan?.aufwaermen?.leichter_satz === u.daten.uebung_id && !gemessen
  const wh = (wahlHinweise.get(u.id) || []).map(h => eignungText(h, texte))
  const zwischen = pause && pause.uebung !== u.id && pause.rest > 0 && !pause.weiter ? [t('einheit.pause_bis_satz'), uhrLauf(pause.rest)] : pause && pause.gesamt === null && pause.seit < 1200 ? [t('einheit.pause_seit'), uhrLauf(pause.seit)] : null
  return <>
    <Buehne klasse="buehne-uhr" data-stufe="satz" data-eu={u.id}>{etappen}
      <h1 class={ansage(name)} tabIndex={-1}>{name}</h1>
      <p class="zuletzt"><span>{letztes ? fest((letztes.frisch ? t('einheit.zuletzt', { was: gemachtText(letztes.umfang, letztes.soll) }) : t('einheit.zuletzt_am', { was: gemachtText(letztes.umfang, letztes.soll), tag: tagKurz(letztes.tag) }))) : t(u.daten.uebung_id ? 'einheit.zum_ersten_mal' : 'einheit.freie_uebung')}{richten && <><br />{fest(richten)}</>}</span>{u.daten.uebung_quelle === 'katalog' ? <button type="button" class="nebenknopf" data-anleitung onClick={anleitung}>{t('einheit.anleitung')}</button>
        : u.daten.uebung_quelle === 'eigene' && <a class="nebenknopf" href={'#eigene/' + u.daten.uebung_id}>{t('einheit.anleitung')}</a>}</p>
      {board && <BoardZeichnung {...board} nur={st.seiten.length === 1 ? st.seiten[0] : null} />}
      <h2 class="satz-titel"><b>{soll.saetze ? t('einheit.satz_von', { nr: st.nr, n: Math.max(soll.saetze, st.nr) }) : t('einheit.satz_nr', { nr: st.nr })}</b>{nebenbei && <> <span class="leise">· {fest(nebenbei)}</span></>}</h2>
      {!intervall && <div class="stellwerte">
        {zahl && <Stellwert name="wdh" label={t('einheit.wiederholungen')} einheit={t('einheit.wdh') + jeSeite} max={1000} start={8} wert={text(wdh, vor.wiederholungen)} setzen={setWdh} />}
        {halten && (getrennt ? [zeitFeld('links', t('einheit.sekunden_links'), t('einheit.s_links')), zeitFeld('rechts', t('einheit.sekunden_rechts'), t('einheit.s_rechts'))] : zeitFeld('beide', t(beide ? 'einheit.sekunden_seite' : 'einheit.sekunden'), 's' + jeSeite))}
        {gewicht && <Stellwert name="last" label={t('einheit.last')} einheit="kg" dezimal min={0} max={1000} start={damals?.last ?? 2.5} schritt={schrittKg} wert={text(kg, vor.last_kg)} setzen={setKg} />}
      </div>}
      {intervall && gewicht && <div class="stellwerte"><Stellwert name="last" label={t('einheit.last')} einheit="kg" dezimal min={-500} max={1000} start={damals?.last ?? 2.5} schritt={schrittKg} wert={text(kg, vor.last_kg)} setzen={setKg} /></div>}
    </Buehne>
    <div class="daumen daumen-frei">
      {[u.daten.notiz, notiz].filter(Boolean).map((n, k) => <Hinweis key={'n' + k}>{n}</Hinweis>)}
      {leicht && <Hinweis>{t('einheit.leichter_satz')}</Hinweis>}
      {pruefen && !gemessen && <Probe u={u} />}
      {minuten && soll.dauer_s >= LOCKER_AB_S && katalog?.get(u.daten.uebung_id)?.coach?.art === 'ausdauer' && <Hinweis>{t('einheit.ausdauer_locker')}</Hinweis>}
      {wh.map((h, k) => <Hinweis key={k}>{h}</Hinweis>)}
      {soll.last_ab != null && kg === null && vor.last_kg == null && <Hinweis>{t('einheit.schwerer', { n: zahlText(soll.last_ab) })}</Hinweis>}
      {intervall && !timerGeht && <Hinweis>{t('einheiten.widerspruch.' + (widersprueche(soll)[0] || 'intervall_ohne_haltezeit'))}</Hinweis>}
      {zwischen && <p class="pausenzeile"><span class="leise">{zwischen[0]}</span><b class="uhr-klein" role="timer">{zwischen[1]}</b></p>}
      {timerGeht ? <button type="button" class="hauptknopf" data-timer onClick={tipp(() => timer(gewicht ? zahlAus(text(kg, vor.last_kg)) : null))}>{t('timer.oeffnen')}</button>
        : messbar && !gemessen ? <button type="button" class="hauptknopf" data-satz-start aria-busy={!bereit || undefined} onClick={starten}>{t('einheit.satz_starten', { nr: st.nr })}</button>
          : <button type="button" class="hauptknopf" data-satz-ok aria-busy={!bereit || undefined} onClick={bestaetigen}><Symbol name="haken" />{t(seite ? 'einheit.satz_ok_seite' : 'einheit.satz_ok', { nr: st.nr, seite: seite ? t('timer.seite.' + seite) : '' })}</button>}
      {(timerGeht || (messbar && !gemessen)) && <button type="button" class="stillknopf" data-ohne-uhr onClick={bestaetigen}>{t(intervall ? 'einheit.ohne_timer' : 'einheit.ohne_uhr')}</button>}
      {messbar && gemessen && <button type="button" class="stillknopf" data-uhr-nochmal onClick={starten}>{t('einheit.uhr_nochmal')}</button>}
      {frei && !st.zeilen?.length && <button type="button" class="stillknopf" data-zeit-statt onClick={() => setAlsZeit(!halten)}>{t(halten ? 'einheit.statt_wdh' : 'einheit.statt_zeit')}</button>}
    </div>
  </>
}

/** Prüfsatz fürs Unterziel: Im ersten Satz (bei „3 × 20 s“ in den ersten drei) die Marke versuchen, aufhören, solange es sauber ist. */
function Probe({ u }) {
  const d = useWege(), x = d?.wege?.[u.daten.heute.unterziel]?.straenge.flatMap(s => s.schritte).find(y => y.id === u.daten.uebung_id && y.kriterium)
  return x ? <Hinweis data-probe>{fest(t('unterziel.probe', { marke: markeText(x.kriterium) }))}</Hinweis> : null
}

/** Uhr einer Haltezeit: Vorlauf, halten, Seitenwechsel auf Tipp (art 'halten'); ohne oder mit langer Zeit läuft sie aufwärts (art 'lauf'). */
function Uhr({ uhr, setUhr, u, st, etappen, ton, ziel, fertig }) {
  const wach = useWach(), jetzt = useRef(uhr), zeigt = aufZeitBewegt(useKatalog()?.get(u.daten.uebung_id)?.coach) ? 'laeuft' : 'halten'
  jetzt.current = uhr
  const lauf = uhr.art === 'lauf'
  useSekunden(lauf)
  useEffect(() => { wach.an(); return wach.aus }, [])
  // Erreicht die laufende Zeit das Ziel, kommt der Ton; aufhören darf man vorher und nachher.
  const seit = lauf ? Math.max(0, Math.floor((Date.now() - uhr.ab) / 1000)) : 0
  const ueber = lauf && ziel > 0 && seit >= ziel, vorher = useRef(ueber)
  useEffect(() => { if (ueber && !vorher.current) { ton.spielen('ende'); navigator.vibrate?.(300) } vorher.current = ueber }, [ueber])
  // Als Layout-Effekt endet der Takt sofort mit der Uhr: useEffect räumt erst nach dem nächsten Bild auf, und ein Takt dazwischen setzte die
  // eben beendete oder abgebrochene Uhr wieder ein.
  useLayoutEffect(() => {
    if (lauf || uhr.z.status !== 'laeuft') return
    const takt = () => {
      const alt = jetzt.current.z, r = T.takt(alt, Date.now(), { sichtbar: document.visibilityState === 'visible', ton: true })
      if (r.z === alt) return
      for (const s of r.signale) ton.spielen(s)
      if (r.z.status === 'fertig') return fertig(gehalten(r.z))
      // Bildschirm aus oder App im Hintergrund: Sicher gehalten ist, was bis zum letzten Takt davor gelaufen war.
      const n = { ...jetzt.current, z: r.z.status === 'unterbrochen' ? T.losgelassen(r.z, alt.letzter) : r.z }; jetzt.current = n; setUhr(n)
    }
    const id = setInterval(takt, 100)
    document.addEventListener('visibilitychange', takt)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', takt) }
  }, [lauf, uhr.z?.status])
  /** Gehaltene Sekunden je Seite; eine Seite, die noch nicht dran war, bleibt leer. null: nichts gehalten. */
  const gehalten = (z) => {
    const je = {}
    for (const ph of z.phasen) if (ph.art === 'halten' && z.gespielt.includes(ph.nr)) je[ph.seite || 'beide'] = String(ph.s)
    if (!Object.keys(je).length) return null
    return je.links || je.rechts ? { links: je.links ?? '', rechts: je.rechts ?? '', ...(je.links === je.rechts ? { beide: je.links } : {}) } : je
  }
  const name = u.daten.name, titel = (seite) => [t('einheit.satz_nr', { nr: st.nr }), seite && t('timer.seite.' + seite)].filter(Boolean).join(', ')
  if (lauf) return <>
    <Buehne klasse="buehne-uhr" style={{ '--rest': ziel ? Math.max(0, 1 - seit / ziel) : 0 }} data-stufe="uhr"><div class="pegel" aria-hidden="true" />{etappen}
      <h1 class="frage" tabIndex={-1}><b>{name}</b> {titel()}</h1><p class="uhr" role="timer"><Zeit s={seit} /></p>
      <p class="uhr-danach">{ziel ? fest(t(ueber ? 'einheit.uhr.geschafft' : 'einheit.uhr.ziel', { n: sekunden(ziel) })) : t('einheit.uhr.offen')}</p></Buehne>
    <div class="daumen daumen-frei daumen-paar"><button type="button" class="nebenknopf" onClick={() => fertig(null)}>{t('allgemein.abbrechen')}</button>
      <button type="button" class={ueber || !ziel ? 'hauptknopf' : 'nebenknopf'} data-uhr-fertig onClick={() => fertig({ beide: String(seit) })}>{t('allgemein.fertig')}</button></div>
  </>
  const z = uhr.z, ph = z.phasen[z.i], rest = T.rest(z, Date.now()), wort = z.status === 'unterbrochen'
  const danach = z.phasen.slice(z.i + 1).find(p => p.art === 'halten' && p.seite && p.seite !== ph.seite)
  return <>
    <Buehne klasse={'buehne-uhr' + (ph.art === 'halten' && !wort ? '' : ' buehne-bereit')} style={{ '--rest': ph.art === 'halten' && !wort ? rest / ph.s : 0 }} data-stufe="uhr" data-phase={wort ? 'unterbrochen' : ph.art}><div class="pegel" aria-hidden="true" />{etappen}
      <h1 class="frage" tabIndex={-1}><b>{name}</b> {titel(ph.seite)}</h1>
      {wort || rest === null ? <p class="uhr uhr-wort">{wort ? t('timer.unterbrochen') : t('timer.seite_wort.' + ph.seite)}</p> : <p class="uhr" role="timer"><Zeit s={rest} /></p>}
      <p class="uhr-danach" aria-live="assertive">{wort ? t('einheit.uhr.unterbrochen') + (z.gespielt.includes(ph.nr) ? ' ' + t('einheit.uhr.geschafft', { n: sekunden(ph.s) }) + '.' : '') : ph.art === 'halten' ? (danach ? t('einheit.uhr.' + zeigt + '_danach', { seite: t('timer.seite.' + danach.seite) }) : t('einheit.uhr.' + zeigt)) : ph.art === 'wechsel' ? t('einheit.uhr.wechsel') : t('einheit.uhr.vorlauf')}</p></Buehne>
    <div class="daumen daumen-frei daumen-paar">
      <button type="button" class="nebenknopf" onClick={() => fertig(gehalten(z))}>{t('allgemein.abbrechen')}</button>
      {wort ? <button type="button" class="hauptknopf" onClick={() => { const r = T.fortsetzen(z, Date.now()); if (r.z.status === 'fertig') fertig(gehalten(r.z)); else setUhr({ ...uhr, z: r.z }) }}>{t('timer.fortsetzen')}</button>
        : rest === null ? <button type="button" class="hauptknopf" data-uhr-weiter onClick={() => setUhr({ ...uhr, z: T.weiter(z, Date.now()).z })}>{t('timer.bereit')}</button>
          // Beim Bereitmachen gibt es noch nichts zu beenden; der leere Platz hält „Abbrechen“ an seiner Stelle
          : ph.art !== 'halten' ? <span /> : <button type="button" class="nebenknopf" data-uhr-fertig onClick={() => {
            // Vorzeitig loslassen: Die gehaltene Zeit zählt; bei „je Seite“ kommt danach noch die andere.
            const los = T.losgelassen(z, Date.now()), k = z.phasen.findIndex((p, j) => j > z.i && p.art === 'wechsel')
            if (k < 0) return fertig(gehalten(los))
            setUhr({ ...uhr, z: { ...los, i: k, beginn: Date.now(), letzter: Date.now() } })
          }}>{t('allgemein.fertig')}</button>}
    </div>
  </>
}
/** Uhrzeit groß, die Sekunden leiser wie im Entwurf. */
const Zeit = ({ s }) => { const [m, sek] = uhrLauf(s).split(':'); return <>{m}:<span>{sek}</span></> }

// ---- Pause ----
function Pause({ x, u, st, etappen, pause, vorbei, tipp }) {
  const soll = u.daten.soll || {}, was = kommt(soll, x.saetze.get(u.id), st.nr) || t('einheit.satz_nr', { nr: st.nr })
  return <>
    <Buehne klasse={'buehne-uhr' + (vorbei ? ' buehne-bereit' : '')} style={{ '--rest': vorbei ? 0 : pause.rest / pause.gesamt }} data-stufe={vorbei ? 'bereit' : 'pause'}>
      <div class="pegel" aria-hidden="true" />{etappen}
      <h1 class="frage" tabIndex={-1}><b>{u.daten.name}</b> {t(vorbei ? 'einheit.pause_vorbei' : 'einheit.pause_nach', { nr: pause.nr })}</h1>
      {vorbei ? <p class="uhr uhr-wort">{t('einheit.satz_nr', { nr: st.nr })}</p> : <p class="uhr" role="timer"><Zeit s={pause.rest} /></p>}
      <p class="uhr-danach">{vorbei ? <><b>{fest(was)}</b>{t('einheit.wenn_soweit')}</> : <>{fest(t('einheit.pause_von', { n: uhrLauf(pause.gesamt), nr: st.nr }))} <b>{fest(was)}</b></>}</p>
    </Buehne>
    <div class="daumen daumen-frei daumen-paar">
      <button type="button" class="nebenknopf" data-plus onClick={() => pause.plus()}>{t('timer.plus', { s: 30 })}</button>
      <button type="button" class={vorbei ? 'hauptknopf' : 'nebenknopf'} data-weiter onClick={tipp(() => pause.ueberspringen())}>{vorbei ? t('einheit.satz_starten', { nr: st.nr }) : t('einheit.pause_ueberspringen')}</button>
    </div>
    <span class="nur-vorleser" aria-live="assertive">{vorbei ? t('einheit.pause_vorbei') : ''}</span>
  </>
}

// ---- Antwort ----
function Antwort({ x, u, st, etappen, pause, tipp, antworten, noch, i }) {
  const soll = u.daten.soll || {}, rm = useZeilen('rueckmeldung'), erklaeren = rm && rm.length < 5
  const naechste = x.uebungen.some((y, j) => j !== i && !['fertig', 'ausgelassen'].includes(x.stand.staende.get(y.id).art))
  return <>
    <Buehne klasse="buehne-uhr buehne-antwort" data-stufe="antwort" data-eu={u.id}>{etappen}
      <p class="frage">{u.daten.name}</p><h1 class="ansage" tabIndex={-1}>{t('einheit.wie_war')}</h1>
      <ul class="gemacht">{st.liste.filter(s => s.zeilen.length).map(s => <li key={s.nr}>{t('einheit.satz_nr', { nr: s.nr })} <b>{fest(satzText(s.zeilen, soll))}</b></li>)}</ul>
    </Buehne>
    <div class="eingabe"><div class="antworten" role="group" aria-label={t('einheit.deine_antwort')}>{ANTWORTEN.map(([w, zeichen]) => <button key={w} type="button" data-antwort={w} onClick={tipp(() => antworten(w))}><Symbol name={zeichen} /><span><b>{t('einheit.rm.' + w)}</b><small>{t('einheit.folge.' + w)}</small></span></button>)}</div>
      {erklaeren && <p class="leise klein">{t('einheit.antwort_hilfe')}</p>}</div>
    <div class="daumen daumen-frei">
      {naechste && pause?.rest > 0 && !pause.weiter && <p class="pausenzeile"><span class="leise">{t('einheit.pause_naechste')}</span><b class="uhr-klein" role="timer">{uhrLauf(pause.rest)}</b></p>}
      <button type="button" class="nebenknopf" data-noch-ein-satz onClick={tipp(noch)}><Symbol name="plus" />{t('einheit.noch_ein_satz')}</button>
    </div>
  </>
}

// ---- Anfang ohne Übung und Abschluss ----
function Leer({ x, dazu, waehlen, tipp }) {
  const zuletzt = useZuletzt(), katalog = useKatalog(), [fehler, setFehler] = useState(null)
  const vorschlaege = [...zuletzt.keys()].map(id => katalog?.get(id)).filter(z => z?.name).slice(0, 6)
  return <>
    <Buehne data-stufe="leer"><p class="frage">{x.e.daten.name || t('training.frei_name')}</p><h1 class="ansage" tabIndex={-1}>{t('einheit.womit')}</h1></Buehne>
    <div class="daumen daumen-frei">{fehler && <Hinweis art="fehler">{fehler}</Hinweis>}<button type="button" class="hauptknopf" data-dazu onClick={waehlen}>{t('training.uebung_waehlen')}</button></div>
    <div class="weiteres">
      {vorschlaege.length > 0 && <Abschnitt titel={t('einheit.zuletzt_trainiert')}><ul class="posten">{vorschlaege.map(z => <Posten key={z.id} titel={z.name} symbol="plus" tun={tipp(async () => setFehler(await dazu({ uebung_quelle: 'katalog', uebung_id: z.id, name: z.name }) || null))} />)}</ul></Abschnitt>}
      <ul class="posten"><Posten titel={t('einheit.abbrechen')} symbol={null} tun={async () => { await einheitLoeschen(x.e.id); location.replace('#training') }} data-verwerfen /></ul>
    </div>
  </>
}
function Fertig({ x, etappen, beenden, dazu, plan }) {
  const ausklang = plan?.fix && plan.aufwaermen ? Math.max(0, plan.fix - plan.aufwaermen.minuten) : 0
  return <>
    <Buehne klasse="buehne-uhr buehne-antwort" data-stufe="fertig">{etappen}
      <p class="frage">{t('einheit.alle_erledigt')}</p><h1 class="ansage" tabIndex={-1}>{t('einheit.fertig_heute')}</h1>
      {ausklang > 1 && <p class="buehne-text">{fest(t('einheit.ausklang', { n: ausklang }))}</p>}
      {x.e.daten.notiz && <p class="buehne-text zeilen">{x.e.daten.notiz}</p>}
    </Buehne>
    <div class="daumen daumen-frei"><button type="button" class="hauptknopf" data-beenden onClick={beenden}>{t('einheit.beenden')}</button></div>
  </>
}
