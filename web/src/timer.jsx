// Timer für Halte- und Intervallfolgen in der Einheit (Fachkonzept 06_Grifftraining): Vorbereiten mit Signaltest, großer
// Anzeige (Phase als Wort, Restzeit, Satz, Hang, Seite), Tonfolgen aus Web Audio ohne Tondateien, Bildschirm wach halten,
// Unterbrechung bei Hintergrund, Zeitlücke, Tonausfall, Verlassen oder Neuladen. Erst die Rückmeldung macht abgespielte
// Hänge zu Sätzen im Verlauf. Die Zeitrechnung steht in gemeinsam/timer.js; alles läuft ohne Netz.
import { useEffect, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { holen, speichern, uuid7 } from './speicher.js'
import { satzId } from '../../gemeinsam/einheiten.js'
import * as T from '../../gemeinsam/timer.js'

const MERKEN = 'ks.timer'
/** Bestätigte oder verworfene Läufe (Kennung), damit ein kopierter Tab denselben Lauf nicht noch einmal bestätigt. */
const ERLEDIGT = 'ks.timer.erledigt'
const FORM = 1
const TAKT_MS = 200
/** Nach diesen Unterbrechungen ist der Ton nicht sicher: vor dem Fortsetzen erneut prüfen. */
const TON_NEU = ['ton', 'neuladen', 'verlassen']

/** Tonfolgen je Signal: [Frequenz in Hz, Dauer in s, Pause danach in s]. Unterscheidbar in Höhe, Zahl und Richtung. */
const FOLGEN = {
  zaehlen: [[880, 0.08, 0]],
  halten: [[1320, 0.5, 0]],
  entlasten: [[440, 0.16, 0.1], [440, 0.16, 0]],
  pause: [[660, 0.15, 0.05], [550, 0.15, 0.05], [440, 0.3, 0]],
  wechsel: [[660, 0.12, 0.06], [880, 0.12, 0]],
  bereit: [[784, 0.1, 0.08], [784, 0.1, 0.08], [784, 0.1, 0]],
  ende: [[523, 0.15, 0.04], [659, 0.15, 0.04], [784, 0.4, 0]]
}
export const TEST_FOLGE = ['halten', 'entlasten', 'pause', 'ende']

/** Ton über Web Audio. Erst nach einem Tipp (Autoplay-Regeln der Browser) anlegen; laeuft() erkennt einen Tonausfall. */
function useTon() {
  const ctx = useRef(null)
  const bereit = async () => {
    const A = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!A) return false
    if (!ctx.current || ctx.current.state === 'closed') ctx.current = new A()
    try { if (ctx.current.state !== 'running') await ctx.current.resume() } catch {}
    return ctx.current.state === 'running'
  }
  const spielen = (name) => {
    const c = ctx.current
    if (!c || c.state !== 'running') return 0
    let zeit = c.currentTime + 0.02
    for (const [hz, d, pause] of FOLGEN[name]) {
      const o = c.createOscillator(), g = c.createGain()
      o.type = 'sine'; o.frequency.value = hz
      g.gain.setValueAtTime(0.0001, zeit); g.gain.exponentialRampToValueAtTime(0.5, zeit + 0.01)
      g.gain.setValueAtTime(0.5, zeit + d - 0.03); g.gain.exponentialRampToValueAtTime(0.0001, zeit + d)
      o.connect(g).connect(c.destination); o.start(zeit); o.stop(zeit + d + 0.02)
      zeit += d + pause
    }
    return zeit - c.currentTime
  }
  const laeuft = () => !ctx.current || ctx.current.state === 'running'
  useEffect(() => () => { ctx.current?.close?.().catch(() => {}) }, [])
  return { bereit, spielen, laeuft, ctx }
}

/** Bildschirm wach halten (Screen Wake Lock), wo der Browser es kann. Eine laufende Anforderung wird nicht verdoppelt. */
function useWach() {
  const sperre = useRef(null)
  const laeuft = useRef(null)
  const [stand, setStand] = useState('aus') // aus | an | fehlt | abgelehnt
  const an = () => {
    if (!('wakeLock' in navigator)) { setStand('fehlt'); return Promise.resolve() }
    if (sperre.current && !sperre.current.released) return Promise.resolve()
    if (laeuft.current) return laeuft.current
    laeuft.current = navigator.wakeLock.request('screen').then(s => {
      sperre.current = s; setStand('an')
      s.addEventListener('release', () => setStand(x => (x === 'an' ? 'aus' : x)))
    }).catch(() => setStand('abgelehnt')).finally(() => { laeuft.current = null })
    return laeuft.current
  }
  const aus = () => { sperre.current?.release().catch(() => {}); sperre.current = null; setStand(x => (x === 'an' ? 'aus' : x)) }
  useEffect(() => () => { (laeuft.current || Promise.resolve()).then(() => sperre.current?.release().catch(() => {})) }, [])
  return { an, aus, stand }
}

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

/** Übrige Seite für Tastatur und Vorleser sperren, solange der Dialog offen ist (inert auf allen Geschwistern bis zum body). */
function useNurDialog(ref) {
  useEffect(() => {
    const gesperrt = []
    for (let el = ref.current; el && el !== document.body; el = el.parentElement) {
      for (const g of el.parentElement?.children || []) if (g !== el && !g.inert) { g.inert = true; gesperrt.push(g) }
    }
    const vorher = document.activeElement
    return () => { for (const g of gesperrt) g.inert = false; if (vorher?.isConnected) vorher.focus?.() }
  }, [])
}

const lesenJson = (speicher, k) => { try { return JSON.parse(speicher.getItem(k)) } catch { return null } }
const merkenLesen = () => lesenJson(sessionStorage, MERKEN)
const merken = (eu, z) => { try { if (z) sessionStorage.setItem(MERKEN, JSON.stringify({ form: FORM, eu, z })); else sessionStorage.removeItem(MERKEN) } catch {} }
const erledigtListe = () => (Array.isArray(lesenJson(localStorage, ERLEDIGT)) ? lesenJson(localStorage, ERLEDIGT) : [])
const erledigtMerken = (lauf) => { try { localStorage.setItem(ERLEDIGT, JSON.stringify([...erledigtListe(), lauf].slice(-50))) } catch {} }
/** Gemerkter Stand nur in der bekannten Form und für einen noch nicht bestätigten Lauf. */
function gemerkt() {
  const m = merkenLesen()
  const z = m?.z
  if (m?.form !== FORM || !z || !Array.isArray(z.phasen) || !Number.isInteger(z.i) || z.i < 0 || z.i >= z.phasen.length || !z.lauf ||
    !Array.isArray(z.gespielt) || !Array.isArray(z.unterbrochen) || erledigtListe().includes(z.lauf)) return null
  return m
}
/** Einheit-Übung mit einem gemerkten Timer dieses Tabs (nach Neuladen: angehalten bzw. beim Ergebnis). */
export const gemerkterTimer = () => gemerkt()?.eu || null

const zeitText = (s) => (s == null ? '' : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s))
export const dauerText = (d) => (d == null ? t('timer.dauer_offen') : d.offen ? t('timer.dauer_mind', { m: Math.max(1, Math.ceil(d.gesamt / 60)) }) : t('timer.dauer', { m: Math.max(1, Math.round(d.gesamt / 60)) }))

/** Aufbau am Drehboard aus dem Soll (Seite, Griff, Neigung; 06_Grifftraining „Aufbau“), sonst leer. */
export function boardText(soll = {}) {
  const teile = []
  if (soll.board_seite) teile.push(t('einheiten.board.seite_n', { n: soll.board_seite }))
  if (soll.griff) teile.push(t('einheiten.griff.' + soll.griff))
  if (soll.neigung_grad != null) teile.push(soll.neigung_grad === 0 ? t('einheiten.board.ohne_neigung') : t('einheiten.board.neigung_n', { n: soll.neigung_grad }))
  return teile.join(' · ')
}

/**
 * Timer einer Übung der Einheit als Vollbild. Abschnitte: vorbereiten (Signaltest, Hinweise), laufen, ergebnis (Rückmeldung).
 * @param {{eu: any, saetze: any[], rueckmeldung?: any, schliessen: () => void}} p
 */
export function Timer({ eu, saetze, rueckmeldung, schliessen }) {
  const soll = eu.daten.soll || {}
  const griff = !!soll.intervall
  const ton = useTon()
  const wach = useWach()
  const frei = useEinTimer()
  const [z, setZ] = useState(() => {
    // Gemerkter Lauf: läuft er noch, ist er jetzt angehalten (keine offenen Sekunden unter Last); sonst wie gemerkt.
    const m = gemerkt()
    if (m?.eu !== eu.id) return null
    return m.z.status === 'laeuft' ? T.unterbrechen(m.z, 'neuladen', Date.now()) : m.z
  })
  const [test, setTest] = useState(null) // null | laeuft | frage | ja | nein | stumm
  const [signale, setSignale] = useState([])
  const zRef = useRef(z)
  zRef.current = z
  const aktiv = useRef(true)
  const geschlossen = useRef(false)

  const setzen = (n, sig = []) => {
    if (!aktiv.current) return
    const alt = zRef.current
    zRef.current = n; setZ(n)
    // Gemerkt bis zur Rückmeldung, bei jedem Wechsel der Phase oder des Status (nicht bei jedem Takt).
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
  const los = () => einmal(() => setzen({ ...T.starten(soll, Date.now()), lauf: uuid7() }))
  const weiterNachUnterbrechung = () => einmal(() => { const r = T.fortsetzen(zRef.current, Date.now()); setzen(r.z, r.signale) })
  const ende = (erledigt) => { geschlossen.current = true; if (erledigt && zRef.current?.lauf) erledigtMerken(zRef.current.lauf); merken(eu.id, null); wach.aus(); schliessen() }

  if (frei === false) return <TimerRahmen phase="hinweis" fokus="hinweis"><p class="griff-timer-text">{t('timer.anderer_tab')}</p>
    <button class="los" onClick={() => { geschlossen.current = true; schliessen() }}>{t('allgemein.schliessen')}</button></TimerRahmen>

  const tonTest = (frageText) => <>
    <div class="griff-timer-test" role="status">
      {test === null && <p>{frageText}</p>}
      {test === 'laeuft' && <p>{t('timer.test_laeuft')}</p>}
      {test === 'stumm' && <p class="meldung fehler">{t('timer.test_stumm')}</p>}
      {test === 'nein' && <p class="meldung fehler">{t('timer.test_nein')}</p>}
      {test === 'ja' && <p>{t('timer.test_ja')}</p>}
      {test === 'frage' && <><p><strong>{t('timer.test_frage')}</strong></p>
        <div class="aktionen"><button class="los" onClick={() => setTest('ja')}>{t('timer.test_gehoert')}</button>
          <button class="zweit" onClick={() => setTest('nein')}>{t('timer.test_nicht')}</button></div></>}
    </div>
    {test !== 'frage' && test !== 'ja' && <button class="zweit" onClick={signaltest} disabled={test === 'laeuft'}>{t('timer.ton_pruefen')}</button>}
  </>

  if (!z) {
    const d = T.dauer(soll)
    const saetzeN = d.halten_n / (soll.intervall?.haenge || 1) / (soll.seitenweise ? 2 : 1)
    return <TimerRahmen phase="vorbereiten" signale={signale} fokus="vorbereiten">
      <p class="griff-timer-gross-wort" tabIndex={-1}>{t('timer.vorbereiten')}</p>
      <h2>{eu.daten.name}</h2>
      {(eu.daten.notiz || boardText(soll)) && <p class="griff-timer-aufbau"><strong>{t('timer.aufbau')}</strong> {[boardText(soll), eu.daten.notiz].filter(Boolean).join(' · ')}</p>}
      <p>{griff ? t('timer.folge', { s: saetzeN, n: soll.intervall.haenge, h: soll.dauer_s }) : t('timer.folge_halten', { s: saetzeN, h: soll.dauer_s })}
        {griff && soll.intervall.haenge > 1 ? ' · ' + t('timer.entlastung_n', { e: soll.intervall.entlastung_s }) : ''}
        {soll.pause_s != null && d.satzpausen_n ? ' · ' + t('timer.pause_n', { p: soll.pause_s }) : ''}{soll.seitenweise ? ' · ' + t('training.seitenweise') : ''} · {dauerText(d)}</p>
      <ul class="griff-timer-hinweise">
        <li>{t(griff ? 'timer.hinweis_entlasten' : 'timer.hinweis_sicher')}</li><li>{t('timer.hinweis_beenden')}</li><li>{t('timer.hinweis_hintergrund')}</li>
      </ul>
      {tonTest(t('timer.test_text'))}
      <div class="aktionen griff-timer-knoepfe">
        <button class="los" onClick={los} disabled={test !== 'ja'}>{t('timer.starten')}</button>
        <button class="zweit" onClick={() => ende(false)}>{t('allgemein.abbrechen')}</button>
      </div>
    </TimerRahmen>
  }

  if (z.status === 'fertig' || z.status === 'gestoppt') return <TimerErgebnis z={z} eu={eu} saetze={saetze} rueckmeldung={rueckmeldung} signale={signale} fertig={ende} />

  const ph = z.phasen[z.i]
  const stand = <p class="griff-timer-stand">{t('timer.satz', { s: ph.satz, n: ph.saetze })}{griff ? ' · ' + t('timer.hang', { h: ph.hang, n: ph.haenge }) : ''}{ph.seite ? ' · ' + t('timer.seite.' + ph.seite) : ''}</p>
  if (z.status === 'unterbrochen') {
    const tonNoetig = TON_NEU.includes(z.grund)
    return <TimerRahmen phase="unterbrochen" signale={signale} fokus={'unterbrochen:' + z.grund} ansage={t('timer.unterbrochen')}>
      <p class="griff-timer-gross-wort" tabIndex={-1}>{t('timer.unterbrochen')}</p>
      <p class="griff-timer-text">{t('timer.unterbrochen_text.' + (z.grund || 'luecke'))}</p>
      {stand}
      <p>{t('timer.unterbrochen_weiter')}</p>
      {tonNoetig && tonTest(t('timer.test_erneut'))}
      {!tonNoetig && test === 'stumm' && <p class="meldung fehler">{t('timer.test_stumm')}</p>}
      <div class="aktionen griff-timer-knoepfe">
        <button class="los" onClick={weiterNachUnterbrechung} disabled={tonNoetig && test !== 'ja'}>{t('timer.fortsetzen')}</button>
        <button class="zweit" onClick={() => setzen(T.unterbrechen(zRef.current, 'stopp', Date.now()))}>{t('timer.beenden')}</button>
      </div>
    </TimerRahmen>
  }

  const r = T.rest(z, Date.now())
  const naechste = z.phasen.slice(z.i + 1).find(x => x.art !== 'vorlauf')
  return <TimerRahmen phase={ph.art} signale={signale} wach={wach.stand} fokus="laufen" ansage={t('timer.phase.' + ph.art)}>
    <p class="griff-timer-gross-wort" tabIndex={-1}>{t('timer.phase.' + ph.art)}</p>
    {r != null && <p class="griff-timer-zeit" aria-hidden="true">{zeitText(r)}</p>}
    {stand}
    {ph.art === 'halten' && <p class="griff-timer-text">{t('timer.halten_text')}</p>}
    {(ph.art === 'entlasten' || ph.art === 'satzpause') && <p class="griff-timer-text">{t(griff ? 'timer.entlasten_text' : 'timer.pause_text')}</p>}
    {ph.art === 'wechsel' && <p class="griff-timer-text">{t('timer.wechsel_text', { seite: t('timer.seite.' + ph.seite) })}</p>}
    {ph.art === 'satzpause' && ph.s === null && <p class="griff-timer-text">{t('timer.pause_offen')}</p>}
    {naechste && naechste.art !== 'ende' && <p class="leise">{t('timer.danach', { p: t('timer.phase.' + naechste.art) })}</p>}
    <div class="aktionen griff-timer-knoepfe">
      {ph.s === null && <button class="los" onClick={() => { const x = T.weiter(zRef.current, Date.now()); setzen(x.z, x.signale) }}>{t(ph.art === 'wechsel' ? 'timer.bereit' : 'timer.weiter')}</button>}
      {(ph.art === 'entlasten' || ph.art === 'satzpause') && ph.s !== null && <button class="zweit" onClick={() => setzen(T.verlaengern(zRef.current))}>{t('timer.plus', { s: T.PLUS_S })}</button>}
      <button class="entfernen" onClick={() => setzen(T.unterbrechen(zRef.current, 'stopp', Date.now()))}>{t('timer.stopp')}</button>
    </div>
  </TimerRahmen>
}

/**
 * Vollbild-Dialog: Phase als Klasse (Farbe nur als Ergänzung), übrige Seite inert, Fokus auf dem großen Wort bei jedem
 * Wechsel (fokus), eine immer vorhandene Live-Region für die Ansage, die gespielten Signale für die Browserprüfung.
 */
function TimerRahmen({ phase, signale = [], wach, fokus, ansage = '', children }) {
  const ref = useRef(null)
  useNurDialog(ref)
  useEffect(() => { ref.current?.querySelector('.griff-timer-gross-wort')?.focus({ preventScroll: true }) }, [fokus])
  return <div ref={ref} class={'griff-timer griff-timer-' + phase} role="dialog" aria-modal="true" aria-label={t('timer.titel')} data-phase={phase} data-signale={signale.join(',')} data-wach={wach || ''}>
    <p class="nur-vorleser" aria-live="assertive">{ansage}</p>
    <div class="griff-timer-innen">{children}</div>
    {wach && wach !== 'an' && wach !== 'aus' && <p class="griff-timer-wach leise">{t('timer.wach_' + wach)}</p>}
  </div>
}

/**
 * Nach Ende oder Stopp: abgespielte Hänge je Satz (änderbar). Erst die Rückmeldung schreibt Sätze in den Verlauf; feste
 * Kennungen aus Übung, Satznummer und Seite (wie in der Einheit, L8/L16), damit ein zweiter Tipp, eine Wiederholung nach einem
 * Fehler oder dieselbe Bestätigung auf einem zweiten Gerät nichts verdoppelt.
 */
function TimerErgebnis({ z, eu, saetze, rueckmeldung, signale, fertig }) {
  const soll = eu.daten.soll || {}
  const griff = !!soll.intervall
  const zeilen = T.ergebnis(z)
  const [werte, setWerte] = useState(() => zeilen.map(e => e.gespielt))
  const [basis] = useState(() => Math.max(0, ...saetze.filter(s => s.daten.einheit_uebung_id === eu.id).map(s => s.daten.nr)))
  const [schreibt, setSchreibt] = useState(false)
  const [fehler, setFehler] = useState(null)
  const sperre = useRef(false)
  const summe = werte.reduce((a, x) => a + (x || 0), 0)
  const gespielt = zeilen.reduce((a, e) => a + e.gespielt, 0), geplant = zeilen.reduce((a, e) => a + e.geplant, 0)
  const unterbrochen = zeilen.reduce((a, e) => a + e.unterbrochen, 0)
  async function bestaetigen(wert) {
    if (sperre.current) return
    sperre.current = true; setSchreibt(true); setFehler(null)
    try {
      if (wert !== 'zu_schwer') {
        const zeit = new Date().toISOString()
        for (const [i, e] of zeilen.entries()) {
          // Mit Intervall: Hänge als Wiederholungen. Ohne Intervall (Halteaufgabe): ein Satz mit Haltezeit, ohne Wiederholungen.
          if (!werte[i]) continue
          // Höchstens 100 Sätze; einen Satz, den es mit dieser Kennung schon gibt (anderes Gerät, früherer Versuch), nicht still überschreiben.
          const nr = basis + e.satz
          if (nr > 100) continue
          const id = await satzId(eu.id, nr, e.seite)
          const da = await holen('satz', id)
          if (da && !da.geloescht) continue
          await speichern('satz', id, { einheit_uebung_id: eu.id, nr, seite: e.seite, wiederholungen: griff ? werte[i] : null,
            last_kg: soll.last_kg ?? null, dauer_s: soll.dauer_s ?? null, strecke_m: null, erledigt_am: zeit })
        }
      }
      await speichern('rueckmeldung', eu.id, { wert, notiz: null })
      fertig(true)
    } catch (e) {
      setFehler(e); sperre.current = false; setSchreibt(false)
    }
  }
  return <TimerRahmen phase="ergebnis" signale={signale} fokus="ergebnis" ansage={t(z.status === 'fertig' ? 'timer.fertig' : 'timer.gestoppt')}>
    <p class="griff-timer-gross-wort" tabIndex={-1}>{t(z.status === 'fertig' ? 'timer.fertig' : 'timer.gestoppt')}</p>
    <h2>{eu.daten.name}</h2>
    <p>{t(griff ? 'timer.abgespielt' : 'timer.abgespielt_halten', { g: gespielt, n: geplant })}{unterbrochen ? ' · ' + t('timer.unterbrochen_n', { n: unterbrochen }) : ''}</p>
    <p class="leise">{t('timer.bestaetigen_text')}</p>
    <div class="griff-timer-zeilen">{zeilen.map((e, i) => <label key={i} class="feld"><span>{t('timer.satz', { s: e.satz, n: zeilen.at(-1).satz })}{e.seite ? ' · ' + t('timer.seite.' + e.seite) : ''} · {t(griff ? 'timer.haenge_von' : 'timer.halten_von', { n: e.geplant })}</span>
      <input type="number" inputmode="numeric" min="0" max={griff ? 50 : 1} value={werte[i]} disabled={schreibt} aria-label={t('timer.haenge_satz', { s: e.satz }) + (e.seite ? ' ' + t('timer.seite.' + e.seite) : '')}
        onInput={ev => { const v = Math.max(0, Math.min(griff ? 50 : 1, Math.round(Number(ev.currentTarget.value) || 0))); setWerte(w => w.map((x, j) => (j === i ? v : x))) }} /></label>)}</div>
    {rueckmeldung && <p class="leise">{t('timer.rm_vorher', { wert: t('einheit.rm.' + rueckmeldung.daten.wert) })}</p>}
    <div class="rueckmeldung" role="group" aria-label={t('einheit.rueckmeldung')}>
      <button class="zweit" disabled={!summe || schreibt} onClick={() => bestaetigen('erledigt')}>{t('einheit.rm.erledigt')}</button>
      <button class="zweit" disabled={!summe || schreibt} onClick={() => bestaetigen('zu_einfach')}>{t('einheit.rm.zu_einfach')}</button>
      <button class="zweit" disabled={schreibt} onClick={() => bestaetigen('zu_schwer')}>{t('einheit.rm.zu_schwer')}</button>
    </div>
    {fehler && <p class="meldung fehler" role="alert">{t('allgemein.speichern_fehler')}</p>}
    <p class="leise">{t('timer.zu_schwer_text')}</p>
    <button class="entfernen breit" disabled={schreibt} onClick={() => { if (confirm(t('timer.verwerfen_frage'))) fertig(true) }}>{t('timer.verwerfen')}</button>
  </TimerRahmen>
}
