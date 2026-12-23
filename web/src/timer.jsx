// Timer für Griffintervalle in der Einheit (Fachkonzept 06_Grifftraining) über der ganzen Seite: Signaltest, große Anzeige (Phase
// als Wort, Restzeit, Satz, Hang, Seite), Tonfolgen aus Web Audio ohne Tondateien, wacher Bildschirm, Unterbrechung bei
// Hintergrund, Zeitlücke, Tonausfall, Verlassen oder Neuladen. Erst die Antwort macht abgespielte Hänge zu Sätzen im Verlauf.
// Einzelne Haltezeiten stoppt die Einheit selbst (einheit.jsx). Die Zeitrechnung steht in gemeinsam/timer.js; alles geht ohne Netz.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Hinweis, Symbol } from './teile.jsx'
import { Buehne, fest, fragen, zahlAus } from './seite.jsx'
import { TEST_FOLGE, useTon, useWach } from './signale.js'
import { holen, speichernAlle, uuid7 } from './speicher.js'
import { BoardZeichnung } from './board.jsx'
import { boardAus } from '../../gemeinsam/board.js'
import { boardText, dauerText, kilo, uhrLauf } from './worte.js'
import { satzId } from '../../gemeinsam/einheiten.js'
import { SATZ_MAX } from '../../gemeinsam/ablauf.js'
import * as T from '../../gemeinsam/timer.js'

/** Der Lauf liegt auf dem Gerät (nicht nur im Tab): Beendet das Handy die App im Hintergrund, geht er beim nächsten Öffnen angehalten weiter. */
const MERKEN = 'ks.timer', FORM = 2, TAKT_MS = 200
/** Bestätigte oder verworfene Läufe (Kennung), damit ein zweiter Tab denselben Lauf nicht noch einmal bestätigt. */
const ERLEDIGT = 'ks.timer.erledigt'
/** Nach diesen Unterbrechungen ist der Ton nicht sicher: vor dem Fortsetzen erneut prüfen. */
const TON_NEU = ['ton', 'neuladen', 'verlassen']

/** Ein Timer je Gerät (Web Locks über alle Tabs dieses Browsers); ohne die Schnittstelle gilt nur dieser Tab. */
function useEinTimer() {
  const [frei, setFrei] = useState(null)
  useEffect(() => {
    if (!navigator.locks?.request) { setFrei(true); return }
    let loesen = null, aktiv = true
    navigator.locks.request('ks-timer', { ifAvailable: true }, (lock) => {
      if (!aktiv) return null
      setFrei(!!lock)
      return lock ? new Promise(r => { loesen = r }) : null
    }).catch(() => setFrei(true))
    return () => { aktiv = false; loesen?.() }
  }, [])
  return frei
}

const lesenJson = (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }
const merken = (eu, z) => { try { if (z) localStorage.setItem(MERKEN, JSON.stringify({ form: FORM, eu, z })); else localStorage.removeItem(MERKEN) } catch {} }
const erledigtListe = () => { const l = lesenJson(ERLEDIGT); return Array.isArray(l) ? l : [] }
const erledigtMerken = (lauf) => { try { localStorage.setItem(ERLEDIGT, JSON.stringify([...erledigtListe(), lauf].slice(-50))) } catch {} }
/** Gemerkter Stand nur in der bekannten Form und für einen noch nicht bestätigten Lauf. */
function gemerkt() {
  const m = lesenJson(MERKEN), z = m?.z
  if (m?.form !== FORM || !z || !Array.isArray(z.phasen) || !Number.isInteger(z.i) || z.i < 0 || z.i >= z.phasen.length || !z.lauf ||
    !Array.isArray(z.gespielt) || !Array.isArray(z.unterbrochen) || erledigtListe().includes(z.lauf)) return null
  return m
}
/** Einheit-Übung mit einem gemerkten Timer (nach Neuladen: angehalten bzw. beim Ergebnis). */
export const gemerkterTimer = () => gemerkt()?.eu || null

/** Die Phasen, in denen man sich bereit macht, stehen in der Gegenfarbe, Ruhe auf dem Grund der Seite; das Wort sagt es immer dazu. */
const BEREIT = ['vorlauf', 'wechsel', 'unterbrochen'], RUHE = ['entlasten', 'satzpause']
/**
 * Über der ganzen Seite: Bühne mit Name, Wort der Phase und Uhr, darunter Inhalt und Knöpfe. fokus: bei jedem Wechsel geht der Fokus
 * auf das große Wort; ansage: für Vorleser; signale: gespielte Töne (für die Browserprüfung). zu: Schließen erlaubt.
 */
function Rahmen({ phase, name, signale = [], wach, fokus, ansage = '', rest = 0, zu, wort, uhr, stand, texte = [], bild, children, daumen, paar }) {
  const ref = useRef(null), weg = useRef(false)
  useLayoutEffect(() => { const d = ref.current; weg.current = false; if (!d.open) d.showModal(); return () => { weg.current = true; if (d.open) d.close() } }, [])
  useEffect(() => { ref.current?.querySelector('.timer-wort')?.focus({ preventScroll: true }) }, [fokus])
  const klasse = 'buehne-uhr' + (BEREIT.includes(phase) ? ' buehne-bereit' : RUHE.includes(phase) ? ' buehne-ruhe' : '')
  // Manche Browser schließen einen Dialog beim zweiten Escape trotzdem: Dann geht er wieder auf, der Ablauf bleibt sichtbar.
  return <dialog ref={ref} class="timer" aria-label={t('timer.titel')} data-phase={phase} data-signale={signale.join(',')} data-wach={wach || ''} onCancel={e => { e.preventDefault(); zu?.() }} onClose={() => { if (!weg.current) ref.current?.showModal() }}>
    <p class="nur-vorleser" aria-live="assertive">{ansage}</p>
    <header class="kopfzeile">{zu && <button type="button" class="tippfeld" aria-label={t('allgemein.schliessen')} onClick={zu}><Symbol name="zu" /></button>}<span>{t('timer.kopf')}</span></header>
    <div class="timer-seite">
      <Buehne klasse={klasse} style={{ '--rest': rest }}><div class="pegel" aria-hidden="true" />
        <p class="frage"><b>{name}</b></p>
        <h1 class="ansage timer-wort" tabIndex={-1}>{wort}</h1>
        {uhr && <p class="uhr" aria-hidden="true">{uhr}</p>}
        {stand && <p class="timer-stand">{fest(stand)}</p>}
        {texte.filter(Boolean).map((x, i) => <p key={i} class="uhr-danach">{x}</p>)}{bild}</Buehne>
      {children && <div class="weiteres">{children}</div>}
      <div class={'daumen daumen-frei' + (paar ? ' daumen-paar' : '')}>{wach && ['fehlt', 'abgelehnt'].includes(wach) && <p class="leise klein">{t('timer.wach_' + wach)}</p>}{daumen}</div>
    </div>
  </dialog>
}

/**
 * Timer einer Übung mit Intervall. Abschnitte: vorbereiten (Signaltest, Hinweise), laufen, ergebnis (Antwort). last: das Gewicht, das beim Satz
 * steht; es gehört zum Lauf und übersteht mit ihm ein Neuladen.
 * @param {{eu: any, last?: number | null, saetze: any[], rueckmeldung?: any, schliessen: () => void}} p
 */
export function Timer({ eu, last = eu.daten.soll?.last_kg ?? null, saetze, rueckmeldung, schliessen }) {
  const soll = eu.daten.soll || {}, name = eu.daten.name, ton = useTon(), wach = useWach(), frei = useEinTimer()
  const [z, setZ] = useState(() => {
    // Gemerkter Lauf: läuft er noch, ist er jetzt angehalten (keine offenen Sekunden unter Last); sonst wie gemerkt.
    const m = gemerkt()
    if (m?.eu !== eu.id) return null
    return m.z.status === 'laeuft' ? T.unterbrechen(m.z, 'neuladen', Date.now()) : m.z
  })
  const [test, setTest] = useState(null) // null | laeuft | frage | ja | nein | stumm
  const [signale, setSignale] = useState([])
  const zRef = useRef(z), aktiv = useRef(true), geschlossen = useRef(false)
  zRef.current = z

  const setzen = (n, sig = []) => {
    if (!aktiv.current) return
    const alt = zRef.current
    zRef.current = n; setZ(n)
    // Gemerkt bis zur Antwort, bei jedem Wechsel der Phase oder des Status (nicht bei jedem Takt).
    if (!n || !alt || n.i !== alt.i || n.status !== alt.status || n.phasen !== alt.phasen || n.plus !== alt.plus) merken(eu.id, n)
    for (const s of sig) ton.spielen(s)
    if (sig.length) setSignale(a => [...a, ...sig].slice(-30))
  }
  // Verlassen (Zurück, anderes Menü) während des Laufs: angehalten merken, mit eigenem Grund.
  useEffect(() => () => {
    aktiv.current = false
    const x = zRef.current
    if (!geschlossen.current && x?.status === 'laeuft') merken(eu.id, T.unterbrechen(x, 'verlassen', Date.now()))
  }, [])

  // Takt: Uhr des Geräts, Sichtbarkeit und Ton. Beim Wechsel in den Hintergrund sofort anhalten.
  useEffect(() => {
    if (!z || z.status !== 'laeuft') return
    const tick = () => {
      const r = T.takt(zRef.current, Date.now(), { sichtbar: document.visibilityState === 'visible', ton: ton.laeuft() })
      if (r.z !== zRef.current) setzen(r.z, r.signale)
    }
    const id = setInterval(tick, TAKT_MS)
    document.addEventListener('visibilitychange', tick)
    addEventListener('pagehide', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); removeEventListener('pagehide', tick) }
  }, [z?.status])
  useEffect(() => {
    if (z && z.status !== 'laeuft') wach.aus()
    // Nach Tonausfall, Neuladen oder Verlassen ist der alte Signaltest nichts mehr wert.
    if (z?.status === 'unterbrochen' && TON_NEU.includes(z.grund)) setTest(null)
  }, [z?.status])

  async function signaltest() {
    setTest('laeuft')
    if (!(await ton.bereit())) { if (aktiv.current) setTest('stumm'); return }
    for (const s of TEST_FOLGE) {
      if (!aktiv.current) return
      setSignale(a => [...a, 'test:' + s].slice(-30))
      await new Promise(r => setTimeout(r, Math.max(600, ton.spielen(s) * 1000 + 400)))
    }
    if (aktiv.current) setTest('frage')
  }
  const startet = useRef(false)
  async function einmal(fn) {
    if (startet.current) return
    startet.current = true
    try {
      if (!(await ton.bereit())) { if (aktiv.current) setTest('stumm'); return }
      await wach.an()
      if (aktiv.current) fn()
    } finally { startet.current = false }
  }
  const los = () => einmal(() => setzen({ ...T.starten(soll, Date.now()), lauf: uuid7(), last }))
  const weiterNachUnterbrechung = () => einmal(() => { const r = T.fortsetzen(zRef.current, Date.now()); setzen(r.z, r.signale) })
  const stoppen = () => setzen(T.unterbrechen(zRef.current, 'stopp', Date.now()))
  const ende = (erledigt) => { geschlossen.current = true; if (erledigt && zRef.current?.lauf) erledigtMerken(zRef.current.lauf); merken(eu.id, null); wach.aus(); schliessen() }
  const haupt = (text, tun, daten = {}) => <button type="button" class="hauptknopf" onClick={tun} {...daten}>{text}</button>
  const neben = (text, tun, daten = {}) => <button type="button" class="nebenknopf" onClick={tun} {...daten}>{text}</button>

  if (frei === false) { const zu = () => { geschlossen.current = true; schliessen() }; return <Rahmen phase="hinweis" name={name} fokus="hinweis" zu={zu} wort={t('timer.offen')} texte={[t('timer.anderer_tab')]} daumen={haupt(t('allgemein.schliessen'), zu)} /> }

  /** Der Signaltest als nächster Schritt: Knöpfe und Meldung; ist er bestanden, folgt weiter(). */
  const tonTest = (weiter, weiterText, daten) => ({
    meldung: test === 'stumm' || test === 'nein' ? <Hinweis art="fehler">{t('timer.test_' + test)}</Hinweis> : null,
    knoepfe: test === 'ja' ? haupt(weiterText, weiter, daten)
      : test === 'frage' ? <>{neben(t('timer.test_nicht'), () => setTest('nein'), { 'data-ton': 'nein' })}{haupt(t('timer.test_gehoert'), () => setTest('ja'), { 'data-ton': 'ja' })}</>
        : haupt(t(test === 'laeuft' ? 'timer.test_laeuft_kurz' : test === null ? 'timer.ton_pruefen' : 'timer.ton_nochmal'), () => { if (test !== 'laeuft') signaltest() }, { 'data-ton': 'pruefen', 'aria-busy': test === 'laeuft' || undefined })
  })

  if (!z) {
    const d = T.dauer(soll), n = d.halten_n / soll.intervall.haenge / (soll.seitenweise ? 2 : 1), tt = tonTest(los, t('timer.starten'), { 'data-los': '' })
    const folge = [t('timer.folge', { s: n, n: soll.intervall.haenge, h: soll.dauer_s }), soll.intervall.haenge > 1 && t('timer.entlastung_n', { e: soll.intervall.entlastung_s }), soll.pause_s != null && d.satzpausen_n > 0 && t('timer.pause_n', { p: soll.pause_s }), soll.seitenweise && t('training.seitenweise'), last !== null && kilo(last), dauerText(d)].filter(Boolean).join(' · ')
    const aufbau = [boardText(soll), eu.daten.notiz].filter(Boolean).join(' · ')
    const board = boardAus(eu.daten.uebung_id, soll)
    return <Rahmen phase="vorbereiten" name={name} bild={board && <BoardZeichnung {...board} />} signale={signale} fokus={'vorbereiten:' + (test === 'frage')} zu={() => ende(false)} paar={test === 'frage'} ansage={test === 'laeuft' ? t('timer.test_laeuft') : ''}
      wort={t(test === 'ja' ? 'timer.bereit_frage' : test === 'frage' ? 'timer.test_frage' : 'timer.vorbereiten')} stand={folge}
      texte={[aufbau, test === 'laeuft' ? t('timer.test_laeuft') : test === 'ja' ? t('timer.test_ja') : test === 'frage' ? '' : t('timer.test_text')]} daumen={<>{tt.meldung}{tt.knoepfe}</>}>
      <ul class="punkte"><li>{t('timer.hinweis_entlasten')}</li><li>{t('timer.hinweis_beenden')}</li><li>{t('timer.hinweis_hintergrund')}</li></ul></Rahmen>
  }

  if (z.status === 'fertig' || z.status === 'gestoppt') return <Ergebnis z={z} eu={eu} saetze={saetze} rueckmeldung={rueckmeldung} signale={signale} fertig={ende} />

  const ph = z.phasen[z.i]
  const stand = [t('timer.satz', { s: ph.satz, n: ph.saetze }), t('timer.hang', { h: ph.hang, n: ph.haenge }), ph.seite && t('timer.seite.' + ph.seite)].filter(Boolean).join(' · ')
  if (z.status === 'unterbrochen') {
    const tt = TON_NEU.includes(z.grund) ? tonTest(weiterNachUnterbrechung, t('timer.fortsetzen'), { 'data-fortsetzen': '' }) : { meldung: test === 'stumm' ? <Hinweis art="fehler">{t('timer.test_stumm')}</Hinweis> : null, knoepfe: haupt(t('timer.fortsetzen'), weiterNachUnterbrechung, { 'data-fortsetzen': '' }) }
    return <Rahmen phase="unterbrochen" name={name} signale={signale} fokus={'unterbrochen:' + z.grund} ansage={t('timer.unterbrochen')} wort={t('timer.unterbrochen')} stand={stand}
      texte={[t('timer.unterbrochen_text.' + (z.grund || 'luecke')), t('timer.unterbrochen_weiter'), TON_NEU.includes(z.grund) && test !== 'ja' && t('timer.test_erneut')]}
      daumen={<>{tt.meldung}{neben(t('timer.beenden'), stoppen, { 'data-beenden': '' })}{tt.knoepfe}</>} />
  }

  const r = T.rest(z, Date.now()), naechste = z.phasen.slice(z.i + 1).find(x => x.art !== 'vorlauf')
  return <Rahmen phase={ph.art} name={name} signale={signale} wach={wach.stand} fokus="laufen" paar ansage={t('timer.phase.' + ph.art)} rest={ph.art === 'halten' && r !== null ? r / ph.s : 0}
    wort={t('timer.phase.' + ph.art)} uhr={r === null ? null : r >= 60 ? uhrLauf(r) : r} stand={stand}
    texte={[ph.art === 'halten' ? t('timer.halten_text') : RUHE.includes(ph.art) ? t(ph.s === null ? 'timer.pause_offen' : 'timer.entlasten_text') : ph.art === 'wechsel' ? t('timer.wechsel_text', { seite: t('timer.seite.' + ph.seite) }) : '',
      naechste && naechste.art !== 'ende' && ph.art !== 'vorlauf' && t('timer.danach', { p: t('timer.phase.' + naechste.art) })]}
    daumen={<>{neben(t('timer.stopp'), stoppen, { 'data-stopp': '' })}
      {ph.s === null && haupt(t(ph.art === 'wechsel' ? 'timer.bereit' : 'timer.weiter'), () => { const x = T.weiter(zRef.current, Date.now()); setzen(x.z, x.signale) }, { 'data-weiter': '' })}
      {RUHE.includes(ph.art) && ph.s !== null && neben(t('timer.plus', { s: T.PLUS_S }), () => setzen(T.verlaengern(zRef.current)), { 'data-plus': '' })}</>} />
}

const ANTWORTEN = [['erledigt', 'haken'], ['zu_einfach', 'hoch'], ['zu_schwer', 'tief']]
/**
 * Nach Ende oder Stopp: abgespielte Hänge je Satz (änderbar). Erst die Antwort schreibt Sätze in den Verlauf, alles in einem Vorgang; feste
 * Kennungen aus Übung, Satznummer und Seite (wie in der Einheit, L8/L16), damit ein zweiter Tipp, eine Wiederholung nach einem
 * Fehler oder dieselbe Bestätigung auf einem zweiten Gerät nichts verdoppelt.
 */
function Ergebnis({ z, eu, saetze, rueckmeldung, signale, fertig }) {
  const soll = eu.daten.soll || {}, zeilen = T.ergebnis(z), last = z.last === undefined ? soll.last_kg ?? null : z.last
  const [werte, setWerte] = useState(() => zeilen.map(e => String(e.gespielt)))
  const [basis] = useState(() => Math.max(0, ...saetze.map(s => s.daten.nr)))
  const [schreibt, setSchreibt] = useState(false), [fehler, setFehler] = useState(false), sperre = useRef(false)
  const haenge = werte.map(w => Math.max(0, Math.min(50, Math.round(zahlAus(w) ?? 0)))), summe = haenge.reduce((a, x) => a + x, 0)
  const von = (k) => zeilen.reduce((a, e) => a + e[k], 0), unterbrochen = von('unterbrochen')
  async function bestaetigen(wert) {
    if (sperre.current) return
    sperre.current = true; setSchreibt(true); setFehler(false)
    try {
      const zeit = new Date().toISOString(), liste = []
      if (wert !== 'zu_schwer') for (const [i, e] of zeilen.entries()) {
        // Einen Satz, den es mit dieser Kennung schon gibt (anderes Gerät, früherer Versuch), nicht still überschreiben.
        const nr = basis + e.satz
        if (!haenge[i] || nr > SATZ_MAX) continue
        const id = await satzId(eu.id, nr, e.seite), da = await holen('satz', id)
        if (da && !da.geloescht) continue
        liste.push({ tabelle: 'satz', id, daten: { einheit_uebung_id: eu.id, nr, seite: e.seite, wiederholungen: haenge[i], last_kg: last, dauer_s: soll.dauer_s ?? null, strecke_m: null, erledigt_am: zeit } })
      }
      await speichernAlle([...liste, { tabelle: 'rueckmeldung', id: eu.id, daten: { wert, notiz: rueckmeldung?.daten.notiz ?? null } }])
      fertig(true)
    } catch { setFehler(true); sperre.current = false; setSchreibt(false) }
  }
  const verwerfen = async () => { if (await fragen({ titel: t('timer.verwerfen_titel'), text: t('timer.verwerfen_frage'), ja: t('timer.verwerfen_ja') })) fertig(true) }
  const wort = t(z.status === 'fertig' ? 'timer.fertig' : 'timer.gestoppt')
  return <Rahmen phase="ergebnis" name={eu.daten.name} signale={signale} fokus="ergebnis" ansage={wort} wort={wort} stand={[t('timer.abgespielt', { g: von('gespielt'), n: von('geplant') }), last !== null && kilo(last)].filter(Boolean).join(' · ')}
    texte={[unterbrochen > 0 && t('timer.unterbrochen_n', { n: unterbrochen }), t('timer.bestaetigen_text')]}
    daumen={<>{fehler && <Hinweis art="fehler">{t('allgemein.speichern_fehler')}</Hinweis>}<button type="button" class="stillknopf" data-verwerfen disabled={schreibt} onClick={verwerfen}>{t('timer.verwerfen')}</button></>}>
    <ol class="saetze">{zeilen.map((e, i) => <li key={i}><span>{t('einheit.satz_nr', { nr: e.satz })}<small>{[e.seite && t('timer.seite.' + e.seite), t('timer.haenge_von', { n: e.geplant })].filter(Boolean).join(' · ')}</small></span>
      <label class="satz-feld"><input inputMode="numeric" autoComplete="off" enterKeyHint="done" maxLength={2} value={werte[i]} disabled={schreibt} aria-label={t('timer.haenge_satz', { s: e.satz }) + (e.seite ? ' ' + t('timer.seite.' + e.seite) : '')}
        onFocus={ev => ev.currentTarget.select()} onInput={ev => { const v = ev.currentTarget.value.replace(/\D/g, ''); setWerte(w => w.map((x, j) => (j === i ? v : x))) }} onKeyDown={ev => { if (ev.key === 'Enter') ev.currentTarget.blur() }} /><span>{t('einheit.haenge')}</span></label></li>)}</ol>
    <section class="gruppe-eng"><h2 class="kapitel">{t('einheit.wie_war')}</h2>
      {rueckmeldung && <p class="leise">{t('timer.rm_vorher', { wert: t('einheit.rm.' + rueckmeldung.daten.wert) })}</p>}
      <div class="antworten" role="group" aria-label={t('einheit.deine_antwort')}>{ANTWORTEN.filter(([w]) => summe > 0 || w === 'zu_schwer').map(([w, zeichen]) => <button key={w} type="button" data-antwort={w} disabled={schreibt} onClick={() => bestaetigen(w)}><Symbol name={zeichen} /><span><b>{t('einheit.rm.' + w)}</b><small>{t(w === 'zu_schwer' ? 'timer.zu_schwer_text' : 'einheit.folge.' + w)}</small></span></button>)}</div></section>
  </Rahmen>
}
