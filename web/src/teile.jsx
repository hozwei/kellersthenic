// Kleine gemeinsame Bausteine der Oberfläche.
import { t } from './sprache.js'

export function Meldung({ fehler, ok }) {
  if (fehler) return <p class="meldung fehler" role="alert">{fehler.status === 0 ? t('allgemein.offline') : fehler.message}</p>
  if (ok) return <p class="meldung ok" role="status">{ok}</p>
  return null
}

export function Feld({ label, ...props }) {
  return <label class="feld"><span>{label}</span><input {...props} /></label>
}

export function Auswahl({ label, wert, setzen, optionen }) {
  return <label class="feld"><span>{label}</span>
    <select value={wert} onChange={e => setzen(e.currentTarget.value)}>
      {optionen.map(([w, text]) => <option key={w} value={w}>{text}</option>)}
    </select></label>
}

/** Status einer Übung an einem Ort als kurze Marke. */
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
  mehr: <><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></>
}
export function Symbol({ name }) {
  return <svg class="symbol" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{SYMBOLE[name]}</svg>
}
