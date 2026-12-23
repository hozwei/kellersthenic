// Rahmen jeder Seite und die wiederkehrenden Bausteine der Oberfläche („Ein Schritt nach dem anderen“): Kopfzeile, Bühne, Route,
// Etappen, Tagesband, Wahl, Posten, Blatt von unten, Rückfrage, Streifen über der Fußleiste, Rollstand je Verlaufseintrag.
import { createContext, render } from 'preact'
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Symbol } from './teile.jsx'
import { status, zustand } from './abgleich.js'
import { zahlTippen } from './worte.js'
import { Panorama } from './panorama.jsx'

export const Logo = () => <svg viewBox="0 0 22 20" width="30" height="28" aria-hidden="true"><path fill="#B694FF" d="M0 0H7V7L14 0H22L13 9L22 20H12V18H10V16H8V14H6V12H4V20H0Z" /></svg>

/** Zahl und Einheit bleiben beisammen, der Punkt steht am Zeilenende. */
export const fest = (s) => String(s).replace(/(\d) (?=(kg|s|min|cm|m|mm|Wdh\.|Satz|Sätze|Tage?|Bouldertage?|Übungen?|Geräte?)(?![a-zäöü]))/g, '$1\u00a0').replace(/ · /g, '\u00a0· ')
/** Klasse eines Titels in der Bühne nach seiner Länge (höchstens drei Zeilen). */
export const ansage = (text) => 'ansage' + (String(text).length > 40 ? ' ansage-sehr-lang' : String(text).length > 21 ? ' ansage-lang' : '')

// ---- Verlauf: Rollstand je Eintrag, damit „Zurück“ wieder an derselben Stelle landet ----
const ROLLEN = 'ks.rollen'
let rollen = {}, eintrag = null, warten = 0
try { rollen = JSON.parse(sessionStorage.getItem(ROLLEN)) || {} } catch {}
// Zwei Spalten: am Rechner und am großen Handy im Querformat (dieselbe Grenze wie in stil.css)
const BREIT = '(min-width: 900px), (min-width: 800px) and (max-height: 480px)'
function useMedium(frage) {
  const [passt, setPasst] = useState(() => matchMedia(frage).matches)
  useEffect(() => { const m = matchMedia(frage), f = () => setPasst(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [frage])
  return passt
}
/** Zwei Spalten? Wechselt mit dem Fenster. */
export const useBreit = () => useMedium(BREIT)
/** Zwei Spalten und genug Höhe für Zusätzliches in der linken (nicht am quer gehaltenen Handy). */
export const useHoch = () => useMedium('(min-width: 900px) and (min-height: 481px)')
/** Was scrollt: am Handy die Seite, bei zwei Spalten die rechte (das Dokument selbst nie). */
export const rollbereich = () => {
  const s = document.querySelector('main.seite')
  return (matchMedia(BREIT).matches && s?.querySelector(':scope > .weiteres')) || s || document.scrollingElement
}
/** Eine Stelle im Element (y ab seiner Oberkante) zeigen: Es scrollt, was das Element wirklich umschließt (Seite, Spalte am Rechner, Blatt). */
export function hinrollen(el, y, behavior) {
  let s = el.parentElement
  while (s && !(/auto|scroll/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight + 1)) s = s.parentElement
  s?.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop + y - 12), behavior })
}
const hashJetzt = () => location.hash.slice(1) || 'start'
let hashVorher = hashJetzt()
/** Einmal beim Start und bei jedem Seitenwechsel: Eintrag im Verlauf kennzeichnen. Ergebnis: true, wenn er neu ist (kein Zurück oder Vor). */
export function verlaufEintrag() {
  const neu = !history.state?.nr
  if (neu) history.replaceState({ ...history.state, nr: Date.now() + '-' + Math.round(performance.now()), von: eintrag === null ? null : hashVorher }, '')
  eintrag = history.state.nr
  hashVorher = hashJetzt()
  return neu
}
/** Rollstand des Eintrags wiederherstellen, sobald die Seite hoch genug ist (Listen kommen erst nach dem Laden); eine Berührung bricht ab. */
export function rollstandHolen() {
  const ziel = rollen[eintrag] || 0, nr = ++warten, bis = performance.now() + 10_000
  if (!ziel) return
  const ab = () => { warten++ }
  for (const e of ['pointerdown', 'wheel', 'keydown']) addEventListener(e, ab, { once: true, passive: true })
  const schritt = () => {
    if (nr !== warten || performance.now() > bis) return
    const r = rollbereich()
    if (r && r.scrollHeight - r.clientHeight >= ziel - 2) { r.scrollTop = ziel; return }
    requestAnimationFrame(schritt)
  }
  schritt()
}
let merken = 0
addEventListener('scroll', (e) => {
  if (e.target !== rollbereich()) return
  const wert = Math.round(e.target.scrollTop), nr = eintrag
  rollen[nr] = wert
  clearTimeout(merken)
  merken = setTimeout(() => { try { sessionStorage.setItem(ROLLEN, JSON.stringify(Object.fromEntries(Object.entries(rollen).slice(-40)))) } catch {} }, 300)
}, { capture: true, passive: true })
/** Der Pfeil im Kopf führt zur übergeordneten Seite; kam man von dort, geht er im Verlauf zurück (gleiche Stelle, kein neuer Eintrag). */
export function zurueckGehen(ev, ziel) {
  if (history.state?.von !== ziel) return
  ev.preventDefault(); history.back()
}

// ---- Kopfzeile und Seite ----
/** Stand des Abgleichs im Kopf: nur, wenn etwas zu wissen ist (ohne Netz, gestört); Einzelheiten stehen unter „Mehr“. */
export function useAbgleich() {
  const lesen = () => ({ ...zustand, ohneNetz: navigator.onLine === false || zustand.fehler === 'offline' })
  const [z, setZ] = useState(lesen)
  useEffect(() => {
    const f = () => setZ(alt => { const neu = lesen(); return Object.keys(neu).every(k => neu[k] === alt[k]) ? alt : neu })
    status.addEventListener('status', f); addEventListener('online', f); addEventListener('offline', f)
    f() // was zwischen dem Zeichnen und hier gemeldet wurde
    return () => { status.removeEventListener('status', f); removeEventListener('online', f); removeEventListener('offline', f) }
  }, [])
  return z
}
function Stand() {
  const z = useAbgleich()
  if (!z.ohneNetz && (!z.fehler || z.laeuft)) return null
  const text = z.ohneNetz ? t('abgleich.ohne_netz') : t('abgleich.fehler')
  return <a class="stand tippfeld" href="#mehr" role="status" aria-label={text + (z.offen ? ', ' + t('abgleich.offen', { n: z.offen }) : '')} title={text}><Symbol name={z.ohneNetz ? 'netz' : 'achtung'} /></a>
}
/** Farbe der Statusleiste des Handys wie die Kopfzeile (Bereich, „Pause vorbei“ in der Gegenfarbe). */
export function leistenfarbe(name = '--held1') {
  const farbe = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  if (farbe) document.querySelector('meta[name=theme-color]')?.setAttribute('content', farbe)
}

/** Farbwelt der Seite (heute, training, uebungen, fortschritt, profil): die App gibt sie zur Adresse vor, eine Seite darf abweichen. */
export const Bereich = createContext('heute')
/**
 * Eine Seite: Kopfzeile und darunter der Bereich, der scrollt. titel: Name der Seite (Kopf und Fenster); zurueck: Hash der übergeordneten
 * Seite (dann steht der Pfeil statt des Zeichens der App); kopf: eigener Inhalt links; rechts: Angabe rechts; leiste: Fußleiste zeigen.
 */
export function Seite({ titel, bereich, zurueck, kopf, rechts, leiste = true, klasse, fenster, children }) {
  const vorgabe = useContext(Bereich)
  const farbwelt = bereich || vorgabe
  useLayoutEffect(() => { document.documentElement.dataset.bereich = farbwelt; leistenfarbe() }, [farbwelt])
  useLayoutEffect(() => {
    document.title = (fenster || titel) + ' · ' + t('app.titel')
    const d = document.documentElement.dataset
    if (leiste) delete d.leiste; else d.leiste = 'aus'
  }, [titel, fenster, leiste])
  return <>
    <header class="kopfzeile">
      {kopf || (zurueck === undefined ? <><Logo /><span>{titel}</span></>
        : <><a class="tippfeld" href={'#' + zurueck} aria-label={t('allgemein.zurueck')} onClick={e => zurueckGehen(e, zurueck)}><Symbol name="zurueck" /></a><span>{titel}</span></>)}
      <span class="kopf-rechts"><Stand />{typeof rechts === 'string' ? <span class="leise">{rechts}</span> : rechts}</span>
    </header>
    <main class={'seite' + (klasse ? ' ' + klasse : '')} id="inhalt">{children}</main>
  </>
}

const Kante = ({ b = 390, h = 26 }) => <path class="vorn" d={`M0 ${h + 1}V${h - 11}L${+(b * .18).toFixed(1)} ${h - 22} ${+(b * .36).toFixed(1)} ${h - 10} ${+(b * .57).toFixed(1)} ${h - 19} ${+(b * .75).toFixed(1)} ${h - 8} ${b} ${h - 25}V${h + 1}Z`} />
/** Übergang der Bühne in den Grund der Seite. */
const Huegel = () => <svg class="huegel" viewBox="0 0 390 26" preserveAspectRatio="none" aria-hidden="true"><Kante /></svg>
const WEG = [[356, 196], [415, 142], [486, 85]]
/** Berge mit der gestrichelten Route (nur „Heute“). punkte 1 bis 3 setzt die Wegpunkte des Einstiegs: erreicht, jetzt, offen. */
function Landschaft({ b = 390, h = 200, k = .62, x = 0, y = 0, punkte = 0 }) {
  return <svg class="landschaft" viewBox={`0 0 ${b} ${h}`} preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <g transform={`translate(${+(b - 530 * k + x).toFixed(1)} ${+(h - 240 * k + y).toFixed(1)}) scale(${k})`}>
      <circle cx="372" cy="90" r="63" fill="#F3B666" /><path fill="#9ABFA6" d="M0 240L172 116 211 137 280 60 372 148 530 72V240" />
      <path fill="#679B84" d="M100 240L280 60 263 125 312 153 423 80 530 158V240" /><path fill="#337761" d="M45 240L208 170 277 188 382 119 407 134 530 22V240" />
      <path fill="#164A41" d="M165 240L317 192 381 205 530 105V240" />
      <path d="M240 240Q262 226 326 207T362 170T415 142T453 113L486 85" fill="none" stroke="#F6DEB1" stroke-width="2.5" stroke-dasharray="6 6" /><circle cx="486" cy="85" r="6" fill="#FFE4A3" />
      {punkte > 0 && WEG.map(([cx, cy], i) => (i + 1 < punkte ? <circle key={i} cx={cx} cy={cy} r="9" fill="#FFE4A3" />
        : i + 1 === punkte ? <><circle cx={cx} cy={cy} r="17" fill="#FFE4A3" opacity=".35" /><circle cx={cx} cy={cy} r="11" fill="var(--kontrast)" stroke="#FFE4A3" stroke-width="3" /></>
          : <circle key={i} cx={cx} cy={cy} r="8" fill="#164A41" stroke="#F6DEB1" stroke-width="2.5" />))}
    </g><Kante b={b} h={h} /></svg>
}
/** Die farbige Fläche der Seite: eine Frage oder eine Antwort. berge: Maße der Landschaft (nur „Heute“), sonst die Hügelkante und am Rechner die Landschaft des Bereichs; weg: Stand auf dem Weg darin. */
export function Buehne({ berge, weg, klasse, children, ...rest }) {
  const bereich = useContext(Bereich), breit = useBreit()
  return <section class={'buehne' + (berge ? ' buehne-berge' : '') + (klasse ? ' ' + klasse : '')} {...rest}>
    {berge && <Landschaft {...berge} />}{children}{!berge && <>{breit && !klasse?.includes('buehne-uhr') && <Panorama art={bereich} weg={weg} />}<Huegel /></>}</section>
}

// ---- Zeichen und Reihenfolgen ----
/** Fortschritt einer Folge als Punkte auf der gestrichelten Linie; jetzt = 1 … n, fertig: Liste erledigter Nummern (sonst alle davor). */
export function Etappen({ n, jetzt, fertig, name = (i) => t('einheit.uebung_nr', { nr: i }) }) {
  if (n < 2) return null
  const ist = (i) => (fertig ? fertig.includes(i) : i < jetzt)
  return <ol class="etappen" aria-label={t('einheit.fortschritt')}>{Array.from({ length: n }, (_, k) => k + 1).map(i => <li key={i} class={ist(i) && i !== jetzt ? 'fertig' : undefined} aria-current={i === jetzt ? 'step' : undefined}>
    <span class="nur-vorleser">{name(i)}{ist(i) ? ', ' + t('einheit.erledigt_klein') : ''}</span>{ist(i) && i !== jetzt && <Symbol name="haken" />}</li>)}</ol>
}
/** Ein Halt der Route: marke (Zahl oder Symbol) oder punkt; stand 'fertig' oder 'jetzt'. */
export function Halt({ marke, punkt, stand, klein, zeile, titel, ebene: Ebene = 'h2', children, ...rest }) {
  return <li class={'halt' + (klein ? ' halt-klein' : '')} {...rest}>
    <span class={'halt-marke' + (punkt ? ' halt-punkt' : '') + (stand ? ' halt-' + stand : '')}>{stand === 'fertig' && !marke ? <Symbol name="haken" /> : marke}</span>
    <div class={zeile ? 'halt-zeile' : undefined}>{titel && <Ebene>{titel}</Ebene>}{children}</div></li>
}
/** Die Tage als Band: tage [{kurz, name, training, bouldern, stand}] mit stand 'heute' oder 'kommt'. Kreis trainiert, Dreieck gebouldert, Punkt frei. */
export function Tagesband({ tage }) {
  return <ul class="tagesband" style={{ '--tage': tage.length }}>{tage.map((x, i) => <li key={i} aria-current={x.stand === 'heute' ? 'date' : undefined}>
    <span class="nur-vorleser">{x.name}: {[x.training && t('tage.trainiert'), x.bouldern && t('tage.gebouldert')].filter(Boolean).join(' ' + t('allgemein.und') + ' ') || (x.stand ? t('tage.offen') : t('tage.frei'))}</span>
    <span class="tag-marken" aria-hidden="true">{x.bouldern && <i class="tm tm-bouldern" />}{x.training && <i class="tm tm-training" />}{!x.bouldern && !x.training && x.stand !== 'kommt' && <i class={'tm ' + (x.stand === 'heute' ? 'tm-heute' : 'tm-frei')} />}</span>
    <span aria-hidden="true">{x.kurz}</span></li>)}</ul>
}
const ZEICHEN = { trainiert: 'training', gebouldert: 'bouldern', termin: 'termin', geplant: 'geplant', frei: 'frei', heute: 'heute' }
export const Zeichen = ({ namen }) => <p class="zeichen" aria-hidden="true">{namen.map(n => <span key={n}><i class={'tm tm-' + ZEICHEN[n]} />{t('tage.' + n)}</span>)}</p>
export const Stufenpunkte = ({ n }) => <span class="stufe-punkte" role="img" aria-label={t('uebung.stufe_von', { n })}>{[1, 2, 3, 4, 5].map(i => <i key={i} class={i <= n ? 'an' : undefined} />)}</span>

// ---- Wahl ----
/** Eine von wenigen Möglichkeiten: 'umschalter' (zwei bis vier Wörter) oder 'schnellwahl' (gleich breite Felder). werte [[wert, Inhalt]]. */
export function Wahl({ name, legende, werte, wert, setzen, klasse = 'umschalter', gesperrt }) {
  return <fieldset class={klasse} disabled={gesperrt}><legend class="nur-vorleser">{legende}</legend>
    {werte.map(([w, inhalt]) => <label key={w}><input type="radio" name={name} value={w} checked={w === wert} onChange={() => setzen(w)} onClick={() => { if (w === wert) setzen(w) }} /><span>{inhalt}</span></label>)}</fieldset>
}
/** Mehrere Zeilen zum Ankreuzen: werte [{wert, name, zusatz, an}]; art 'radio' oder 'checkbox'. setzen(wert, an). */
export function Zeilenwahl({ art = 'radio', name, legende, werte, setzen }) {
  return <fieldset class="zeilenwahl"><legend class="nur-vorleser">{legende}</legend>
    {werte.map(w => <label key={w.wert}><input type={art} name={name} value={w.wert} checked={w.an} onChange={e => setzen(w.wert, e.currentTarget.checked)} {...(w.daten || {})} />
      <span>{w.name}{w.zusatz && <small>{w.zusatz}</small>}</span><i class={'zw-marke' + (art === 'checkbox' ? ' zw-checkbox' : '')}><Symbol name="haken" /></i></label>)}</fieldset>
}

/** Eine Zeile, die weiterführt (href) oder etwas öffnet (tun); innerhalb von <ul class="posten">. symbol null: ohne Zeichen am Ende. */
export function Posten({ href, tun, titel, zusatz, angabe, symbol = 'weiter', vorn, klasse, children, ...rest }) {
  const innen = <>{vorn}{zusatz || children ? <span>{titel}{zusatz && <small>{zusatz}</small>}{children}</span> : titel}
    {angabe !== undefined && angabe !== null && <span class="angabe">{angabe}</span>}{symbol && <Symbol name={symbol} klasse="symbol-weiter" />}</>
  return <li>{href ? <a href={href} class={klasse} {...rest}>{innen}</a> : <button type="button" class={klasse} onClick={tun} {...rest}>{innen}</button>}</li>
}
/** Abschnitt mit Überschrift, darunter eine Zeile Erklärung. */
export function Abschnitt({ titel, unter, klasse, children, ...rest }) {
  return <section class={'gruppe-eng' + (klasse ? ' ' + klasse : '')} {...rest}>{unter ? <div><h2 class="kapitel">{titel}</h2><p class="leise klein">{unter}</p></div> : titel && <h2 class="kapitel">{titel}</h2>}{children}</section>
}

/** Text einer Zahleneingabe („12,5“) als Zahl; leer oder unlesbar: null. */
export const zahlAus = (text) => { const s = String(text ?? '').trim().replace(',', '.'); return s === '' || !Number.isFinite(Number(s)) ? null : Number(s) }
const rund = (x) => Math.round(x * 100) / 100
/** Nächster Wert auf dem Raster der Schrittweite (12 kg mit Schritt 2,5 → 12,5 → 15). */
const naechster = (n, s, plus) => rund(plus ? Math.floor(n / s + 1e-6) * s + s : Math.ceil(n / s - 1e-6) * s - s)
/**
 * Ein großer Wert zum Tippen, darunter − und +. wert ist der Text im Feld; schritt: Weite oder (Zahl) → Weite. start: Wert des ersten
 * Tipps auf ein leeres Feld (Vorgabe: ein Schritt).
 */
export function Stellwert({ name, label, einheit, wert, setzen, schritt = 1, min = 0, max = 9999, dezimal = false, start, fertig, platzhalter = '0' }) {
  const text = String(wert ?? '')
  const tipp = (plus) => {
    const n = zahlAus(text), s = typeof schritt === 'function' ? schritt(n ?? 0, plus) : schritt
    setzen(String(n === null ? Math.min(max, Math.max(min, start ?? s)) : Math.min(max, Math.max(min, naechster(n, s, plus)))).replace('.', ','))
  }
  return <div class="stellwert"><label><input name={name} inputMode={dezimal ? 'decimal' : 'numeric'} enterKeyHint="done" autoComplete="off" value={text} size={Math.max(1, (text || platzhalter).length)} placeholder={platzhalter} aria-label={label}
    onFocus={e => e.currentTarget.select()} onInput={e => { const f = e.currentTarget, neu = zahlTippen(f.value, dezimal).slice(0, 6); if (f.value !== neu) f.value = neu; setzen(neu) }}
    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); fertig?.() } }} /><span>{einheit}</span></label>
    <div class="steller"><button type="button" aria-label={t('stellwert.weniger', { was: label })} onClick={() => tipp(false)}><Symbol name="minus" /></button>
      <button type="button" aria-label={t('stellwert.mehr', { was: label })} onClick={() => tipp(true)}><Symbol name="plus" /></button></div></div>
}

// ---- Blatt von unten und Rückfrage ----
let blattNr = 0
/** Bereich mit eigenem Rollstand (Blatt, breite Tabelle): Kann darin nichts den Fokus nehmen, nimmt er ihn selbst, sonst käme die Tastatur nicht an den Rest. */
export function Rollend({ klasse, children }) {
  const r = useRef(null)
  useLayoutEffect(() => {
    const e = r.current, pruefen = () => {
      const zuGross = e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1
      if (zuGross && !e.querySelector('a[href], button, input, select, textarea, summary')) e.tabIndex = 0; else e.removeAttribute('tabindex')
    }
    const w = new ResizeObserver(pruefen)
    w.observe(e); if (e.firstElementChild) w.observe(e.firstElementChild)
    return () => w.disconnect()
  }, [])
  return <div class={klasse} ref={r}>{children}</div>
}
/** Felder, deren Text erst ein Knopf sichert (data-selbst: Das Feld übernimmt ihn selbst, wie jede Eingabe aus teile.jsx). */
const UNGESICHERT = ':is(input, textarea):not([data-selbst], [type=checkbox], [type=radio], [type=search])'
/**
 * Ein Blatt, eine Aufgabe. zu() wird gerufen, wenn es geschlossen ist; Inhalt und Fuß dürfen Funktionen sein: (schliessen) => …
 * Ein Tipp daneben schließt es, solange kein getippter Text verloren ginge. bleibt: Nur der Knopf im Fuß schließt es (was nur einmal zu sehen ist).
 */
export function Blatt({ titel, zu, children, fuss, klasse, bleibt = false }) {
  const d = useRef(null), weg = useRef(false), daneben = useRef(false), getippt = useRef(false)
  const [id] = useState(() => 'blatt-' + ++blattNr)
  useLayoutEffect(() => {
    const x = d.current
    weg.current = false
    if (!x.open) x.showModal()
    return () => { weg.current = true; if (x.open) x.close() }
  }, [])
  const schliessen = () => d.current?.close()
  // Zurück im Verlauf: Das Blatt gehört zur Seite, die gerade geht.
  useEffect(() => { addEventListener('hashchange', schliessen); return () => removeEventListener('hashchange', schliessen) }, [])
  const teil = (x) => (typeof x === 'function' ? x(schliessen) : x)
  const tippen = (e) => { if (e.target.matches(UNGESICHERT)) getippt.current = true }
  // Ein Tipp daneben ist es nur, wenn auch das Drücken dort war: Wer Text im Feld markiert und außerhalb loslässt, löst denselben Klick aus.
  const druecken = (e) => { daneben.current = e.target === e.currentTarget }
  const klicken = (e) => { if (e.target === e.currentTarget && daneben.current && !getippt.current && !bleibt) schliessen() }
  return <dialog ref={d} class={'blatt' + (klasse ? ' ' + klasse : '')} aria-labelledby={id} closedby={bleibt ? 'none' : undefined} onClose={() => { if (!weg.current) zu?.() }} onCancel={e => { if (bleibt) e.preventDefault() }}
    onInput={tippen} onPointerDown={druecken} onClick={klicken}>
    <div class="blatt-kopf"><h2 id={id} tabIndex={-1} autofocus>{titel}</h2>{!bleibt && <button type="button" class="tippfeld" aria-label={t('allgemein.schliessen')} onClick={schliessen}><Symbol name="zu" /></button>}</div>
    <Rollend klasse="blatt-inhalt">{teil(children)}</Rollend>
    {fuss && <div class="blatt-fuss">{teil(fuss)}</div>}
  </dialog>
}
/** Eine Aufgabe als Pflichtseite (Bühne, Inhalt, Hauptknopf) oder als Blatt über der Seite. */
export function Schritt({ pflicht, titel, fuss, zu, abmelden, bleibt, children }) {
  if (!pflicht) return <Blatt titel={titel} zu={zu} fuss={fuss} bleibt={bleibt}>{children}</Blatt>
  return <Seite titel={t('app.titel')} fenster={titel} leiste={false}>
    <Buehne><h1 class={ansage(titel)}>{titel}</h1></Buehne>
    <div class="weiteres">{children}</div>
    <div class="daumen daumen-frei daumen-formular">{fuss}{abmelden && <button type="button" class="stillknopf" onClick={abmelden}>{t('nav.abmelden')}</button>}</div>
  </Seite>
}

/**
 * Rückfrage in Worten statt „OK/Abbrechen“ des Browsers. Ergebnis: true, bei weitere [{wert, text}] der Wert, sonst false.
 * gefahr: der Knopf löscht etwas.
 */
export function fragen({ titel, text, ja, nein = t('allgemein.abbrechen'), gefahr = false, weitere = [] }) {
  return new Promise(fertig => {
    const el = document.body.appendChild(document.createElement('div'))
    let wert = false
    const ende = () => { render(null, el); el.remove(); fertig(wert) }
    render(<Blatt titel={titel} zu={ende} klasse="blatt-frage" fuss={(schliessen) => <>
      {weitere.map(w => <button key={w.wert} type="button" class="nebenknopf" onClick={() => { wert = w.wert; schliessen() }}>{w.text}</button>)}
      <button type="button" class="nebenknopf" data-nein onClick={schliessen}>{nein}</button>
      <button type="button" class={gefahr ? 'nebenknopf gefahr' : 'hauptknopf'} data-ja onClick={() => { wert = true; schliessen() }}>{ja}</button></>}>
      {text && <p>{text}</p>}</Blatt>, el)
  })
}

// ---- Streifen über der Fußleiste ----
const streifen = new EventTarget()
/** Kurze Meldung für acht Sekunden, mit „Rückgängig“, wenn zurueck angegeben ist. */
export function melden(text, zurueck = null, knopf = t('allgemein.rueckgaengig')) { streifen.dispatchEvent(new CustomEvent('neu', { detail: { text, zurueck, knopf } })) }
export function Streifen() {
  const [m, setM] = useState(null)
  useEffect(() => {
    let uhr
    const f = (e) => { setM(e.detail); clearTimeout(uhr); uhr = setTimeout(() => setM(null), 8000) }
    streifen.addEventListener('neu', f)
    return () => { clearTimeout(uhr); streifen.removeEventListener('neu', f) }
  }, [])
  // Der Rahmen steht immer da: Vorlesehilfen melden nur, was in einen vorhandenen Bereich kommt.
  return <div role="status">{m && <div class="streifen"><span>{m.text}</span>{m.zurueck && <button type="button" class="textknopf" onClick={async () => { setM(null); await m.zurueck() }}>{m.knopf}</button>}</div>}</div>
}

/** Einmal je Tipp: Solange eine Aktion läuft, tut ein zweiter Tipp nichts. Ergebnis [tun(fn), laeuft]. */
export function useEinmal() {
  const an = useRef(false)
  const [laeuft, setLaeuft] = useState(false)
  const tun = async (fn) => {
    if (an.current) return
    an.current = true; setLaeuft(true)
    try { return await fn() } finally { an.current = false; setLaeuft(false) }
  }
  return [tun, laeuft]
}
