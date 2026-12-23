// Kleine gemeinsame Bausteine der Oberfläche.
import { useEffect, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'

/** Meldung mit Zeichen und Satz: 'fehler', 'netz' (ohne Netz), 'ok' oder 'info'. Sie steht dort, wo man gerade hinsieht (über dem Hauptknopf). */
export function Hinweis({ art = 'info', children, ...rest }) {
  const zeichen = { fehler: 'achtung', netz: 'netz', ok: 'haken' }[art] || 'info'
  return <p class={'meldung' + (art === 'fehler' ? ' meldung-fehler' : art === 'netz' ? ' meldung-netz' : '')} role={art === 'fehler' ? 'alert' : 'status'} {...rest}><Symbol name={zeichen} /><span>{children}</span></p>
}
export function Meldung({ fehler, ok }) {
  if (fehler) return <Hinweis art={fehler.status === 0 ? 'netz' : 'fehler'} role="alert">{fehler.status === 0 ? t('allgemein.offline') : fehler.message}</Hinweis>
  if (ok) return <Hinweis art="ok">{ok}</Hinweis>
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
 * Verschwindet das Feld oder die App in den Hintergrund, solange noch getippt wird, übernimmt es ebenfalls: Kein Weg verliert Text.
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
  const offen = useRef(null), tun = useRef(uebernehmen)
  tun.current = uebernehmen
  useEffect(() => {
    const sichern = () => { const text = offen.current; offen.current = null; if (text !== null) tun.current(text) }
    const versteckt = () => { if (document.visibilityState === 'hidden') sichern() }
    document.addEventListener('visibilitychange', versteckt)
    return () => { document.removeEventListener('visibilitychange', versteckt); sichern() }
  }, [])
  const Tag = mehrzeilig ? 'textarea' : 'input'
  return <Tag data-selbst {...props} value={eigen ? e.text : aussen}
    onInput={ev => { offen.current = ev.currentTarget.value; setE({ text: ev.currentTarget.value, basis: aussen, tippt: true }) }}
    onChange={ev => { offen.current = null; const text = ev.currentTarget.value; const neu = uebernehmen(text); setE({ text: typeof neu === 'string' ? neu : text, basis: aussen, tippt: false }) }}
    onBlur={() => setE(x => (x?.tippt ? { ...x, tippt: false } : x))} />
}

export function Auswahl({ label, name, wert, setzen, optionen }) {
  return <label class="feld"><span>{label}</span>
    <select name={name} value={wert} onChange={e => setzen(e.currentTarget.value)}>
      {optionen.map(([w, text]) => <option key={w} value={w}>{text}</option>)}
    </select></label>
}

/** Status einer Übung an einem Ort als kurze Marke. */
// Symbole (Linien, 24er Raster); keine externen Dateien.
const SYMBOLE = {
  start: <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />,
  training: <path d="M7 7v10M17 7v10M4 9.5v5M20 9.5v5M7 12h10" />,
  uebungen: <path d="M5 6h14M5 12h14M5 18h9" />,
  fortschritt: <path d="M4 19.5h16M5 14.5l4.5-4.5 3.5 3 6-7" />,
  mehr: <><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></>,
  suche: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  filter: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  zu: <path d="m7 7 10 10M17 7 7 17" />,
  vor: <path d="m10 7 5 5-5 5" />,
  weiter: <path d="m13.5 7 5 5-5 5" />,
  zurueck: <path d="m14 7-5 5 5 5" />,
  runter: <path d="m7 10 5 5 5-5" />,
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  minus: <path d="M5.5 12h13" />,
  pause: <path d="M9 7v10M15 7v10" />,
  haken: <path d="m5.5 12.5 4.5 4.5 8.5-9.5" />,
  stift: <path d="M5 19l.9-3.8L15.8 5.3a1.7 1.7 0 0 1 2.4 0l.5.5a1.7 1.7 0 0 1 0 2.4L8.8 18.1z" />,
  stern: <path d="m12 4.6 2.3 4.7 5.2.7-3.8 3.6.9 5.1-4.6-2.4-4.6 2.4.9-5.1L4.5 10l5.2-.7z" />,
  fahne: <path d="M7 20V5l10 3.5L7 12" />,
  hoch: <path d="M12 18.5v-13M6.5 11 12 5.5l5.5 5.5" />,
  tief: <path d="M12 5.5v13M6.5 13l5.5 5.5 5.5-5.5" />,
  netz: <path d="M7.2 18.5h9.3a3.8 3.8 0 0 0 .8-7.5 5.5 5.5 0 0 0-10.1-1.5A4.6 4.6 0 0 0 7.2 18.5zM4.5 4.5l15 15" />,
  achtung: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4.8M12 16v.1" /></>,
  info: <><circle cx="12" cy="12" r="8" /><path d="M12 11.2V16M12 8v.1" /></>,
  stopp: <path d="M8.9 4.5h6.2l4.4 4.4v6.2l-4.4 4.4H8.9l-4.4-4.4V8.9z" />
}
export function Symbol({ name, klasse }) {
  return <svg class={'symbol' + (klasse ? ' ' + klasse : '')} viewBox="0 0 24 24" aria-hidden="true" focusable="false">{SYMBOLE[name]}</svg>
}
