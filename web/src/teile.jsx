// Kleine gemeinsame Bausteine der Oberfläche.
import { useEffect, useState } from 'preact/hooks'
import { t } from './sprache.js'

export function Meldung({ fehler, ok }) {
  if (fehler) return <p class="meldung fehler" role="alert">{fehler.status === 0 ? t('allgemein.offline') : fehler.message}</p>
  if (ok) return <p class="meldung ok" role="status">{ok}</p>
  return null
}

/** Eingabefeld mit Beschriftung; mit uebernehmen als Eingabe (Übernahme beim Verlassen, siehe Eingabe). */
export function Feld({ label, wert, uebernehmen, ...props }) {
  return <label class="feld"><span>{label}</span>{uebernehmen ? <Eingabe wert={wert} uebernehmen={uebernehmen} {...props} /> : <input {...props} />}</label>
}

/**
 * Feld (input, mit mehrzeilig textarea), das beim Verlassen übernimmt (change). Was getippt und noch nicht übernommen ist,
 * gehört dem Feld: Neuzeichnen (Abgleich, frischer Offline-Stand) setzt es nicht zurück; Preact schriebe sonst bei jedem
 * Zeichnen den gespeicherten Wert hinein. Ein neuer Wert von außen erscheint, sobald das Feld nicht bearbeitet wird.
 * wert: gespeicherter Wert; uebernehmen(text) speichert und gibt optional den Text zurück, den das Feld danach zeigt.
 */
export function Eingabe({ wert, uebernehmen, mehrzeilig, ...props }) {
  const aussen = wert === null || wert === undefined ? '' : String(wert)
  // Eigener Stand: Text, Wert von außen beim Entstehen (basis) und ob gerade getippt wird
  const [e, setE] = useState(null)
  const eigen = e !== null && (e.tippt || e.basis === aussen)
  // Mit dem aktuellen Stand prüfen (nicht dem beim Zeichnen): Effekte laufen nach dem Zeichnen; wer bis dahin schon weitertippt,
  // verlöre sonst den eben getippten Text (Paket A, Browserprüfung einheitentest.cjs).
  useEffect(() => { setE(x => (x !== null && !(x.tippt || x.basis === aussen) ? null : x)) }, [aussen])
  const Tag = mehrzeilig ? 'textarea' : 'input'
  return <Tag {...props} value={eigen ? e.text : aussen}
    onInput={ev => setE({ text: ev.currentTarget.value, basis: aussen, tippt: true })}
    onChange={ev => { const text = ev.currentTarget.value; const neu = uebernehmen(text); setE({ text: typeof neu === 'string' ? neu : text, basis: aussen, tippt: false }) }}
    onBlur={() => setE(x => (x?.tippt ? { ...x, tippt: false } : x))} />
}

export function Auswahl({ label, wert, setzen, optionen }) {
  return <label class="feld"><span>{label}</span>
    <select value={wert} onChange={e => setzen(e.currentTarget.value)}>
      {optionen.map(([w, text]) => <option key={w} value={w}>{text}</option>)}
    </select></label>
}

/** Status einer Übung an einem Ort als kurze Marke. */
/** Farbgruppe je Muskel für Marken (Körpergruppen wie im Coach, gemeinsam/coach/katalog.js, hier ohne Überschneidung):
 *  Beine und Gesäß, Rumpf, Rücken und Zug, Brust und Druck, Schulter, Unterarm und Griff, Nacken. */
const MUSKELGRUPPEN = {
  beine: ['quadrizeps', 'gesaess', 'beinbeuger', 'waden', 'adduktoren', 'abduktoren', 'hueftbeuger', 'schienbein', 'fibularis', 'schenkelbindenspanner', 'tibialis_posterior'],
  rumpf: ['bauch', 'bauch_seite', 'rueckenstrecker', 'quadratus_lumborum'],
  zug: ['latissimus', 'rautenmuskeln', 'bizeps', 'brachialis', 'oberarmspeiche'],
  druck: ['brust', 'trizeps', 'anconeus'],
  schulter: ['schulter_vorn', 'schulter_mitte', 'schulter_hinten', 'rotatoren', 'saegemuskel', 'trapez', 'schulterblattheber'],
  griff: ['unterarmbeuger', 'unterarmstrecker', 'fingerbeuger_tief', 'fingerbeuger_oberfl', 'handbeuger_radial', 'handbeuger_ulnar', 'handstrecker_radial',
    'handstrecker_ulnar', 'fingerstrecker', 'daumenabspreizer_lang', 'daumenadduktor', 'daumengegensteller', 'pronatoren', 'supinator'],
  nacken: ['hals']
}
const GRUPPE_VON = Object.fromEntries(Object.entries(MUSKELGRUPPEN).flatMap(([g, l]) => l.map(m => [m, g])))
export const muskelGruppe = (m) => GRUPPE_VON[m] || 'andere'
/** Was scrollt: auf dem Handy (unter 900 px) nur der Inhaltsbereich, damit die Leiste unten auch in Firefox und Safari auf dem iPhone
 *  am Rand bleibt (die Seite selbst steht still, die Adressleiste des Browsers verkleinert sich nicht); sonst die Seite. */
export const rollbereich = () => (matchMedia('(max-width: 899px)').matches && document.querySelector('main.inhalt')) || document.scrollingElement || document.documentElement
/** Abstand eines Elements vom Anfang des scrollenden Bereichs. */
export const rollOben = (el) => { const s = rollbereich(); const basis = s === document.scrollingElement || s === document.documentElement ? 0 : s.getBoundingClientRect().top; return el.getBoundingClientRect().top - basis + s.scrollTop }
/** Körperbereiche des Coachs (finger_griff, zug, …) in derselben Farbgruppe wie ihre Muskeln. */
export const bereichGruppe = (b) => (b === 'finger_griff' ? 'griff' : b)
/** Muskeln als Marken in der Farbe ihrer Körpergruppe (überall gleich: Liste, Übung, eigene Übung, Ziel). */
export function MuskelMarken({ liste, namen }) {
  if (!liste?.length) return <span>–</span>
  return <span class="marken inline">{liste.map(m => <span key={m} class="marke-klein muskel" data-gruppe={muskelGruppe(m)}>{namen?.[m] || m}</span>)}</span>
}
/** Farbpunkt einer Körpergruppe vor einem Schalter (Bereiche, Muskeln). */
export const Punkt = ({ gruppe }) => <span class="punkt-gruppe" data-gruppe={gruppe} aria-hidden="true" />
/** Belastung einer Übung im Plan (leicht grün, regulär gelb, hoch rot), Text wie bisher „Stufe leicht“ usw. */
export const LastMarke = ({ stufe }) => <span class="marke-klein last" data-last={stufe}>{t('training.stufe.' + stufe)}</span>

export function StatusMarke({ status, aufbau }) {
  return <span class={'marke-klein status-' + status}>{t('status.' + status)}{status === 'verfuegbar' && aufbau ? ' · ' + t('status.aufbau') : ''}</span>
}

// Symbole der Navigation (Linien, 24er Raster); keine externen Dateien.
const SYMBOLE = {
  start: <><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" /></>,
  training: <><path d="M7 7v10M17 7v10M4 9.5v5M20 9.5v5M7 12h10" /></>,
  ziele: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><path d="M12 12h.01" /></>,
  uebungen: <><path d="M5 6h14M5 12h14M5 18h9" /></>,
  geraete: <><path d="M6 5h3v14H6zM15 5h3v14h-3zM9 12h6M3 9v6M21 9v6" /></>,
  profil: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" /></>,
  suche: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  filter: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  mehr_unten: <><path d="m7 10 5 5 5-5" /></>,
  zu: <><path d="m7 7 10 10M17 7 7 17" /></>,
  mehr: <><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></>
}
export function Symbol({ name }) {
  return <svg class="symbol" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{SYMBOLE[name]}</svg>
}
