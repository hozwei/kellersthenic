// Zweiter Faktor (TOTP): einrichten (Pflichtseite und Konto), Wiederherstellungscodes, Code bei der Anmeldung.
import { useEffect, useState } from 'preact/hooks'
import qrcode from 'qrcode-generator'
import { api } from './api.js'
import { t } from './sprache.js'
import { Feld, Meldung } from './teile.jsx'

/** QR-Code als SVG (ohne Bild aus dem Netz; Fehlerkorrektur M, Ruhezone 4 Module). */
export function QrCode({ text }) {
  const q = qrcode(0, 'M')
  q.addData(text)
  q.make()
  const n = q.getModuleCount(), r = 4
  let d = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + r} ${y + r}h1v1h-1z`
  return <svg class="qr" viewBox={`0 0 ${n + 2 * r} ${n + 2 * r}`} role="img" aria-label={t('totp.qr')} shape-rendering="crispEdges">
    <rect width={n + 2 * r} height={n + 2 * r} fill="#fff" /><path d={d} fill="#000" />
  </svg>
}

/** Wiederherstellungscodes einmal anzeigen; erst mit der Bestätigung geht es weiter. */
export function Codes({ codes, fertig }) {
  const [kopiert, setKopiert] = useState(false)
  const text = codes.join('\n')
  return <section class="karte">
    <h2>{t('totp.codes_titel')}</h2>
    <p>{t('totp.codes_hinweis')}</p>
    <ol class="codes">{codes.map(c => <li key={c}><code>{c}</code></li>)}</ol>
    <p class="aktionen">
      <button class="zweit" onClick={() => navigator.clipboard?.writeText(text).then(() => setKopiert(true)).catch(() => {})}>{t(kopiert ? 'totp.kopiert' : 'totp.kopieren')}</button>
      <a class="knopf zweit" download="kellersthenic-wiederherstellungscodes.txt" href={'data:text/plain;charset=utf-8,' + encodeURIComponent(text + '\n')}>{t('totp.herunterladen')}</a>
    </p>
    <button class="los" onClick={fertig}>{t('totp.codes_gesichert')}</button>
  </section>
}

/**
 * Einrichten: Schlüssel holen (auf der Pflichtseite sofort, sonst mit Passwort), QR-Code oder Schlüssel in die App,
 * mit einem Code bestätigen, Codes sichern.
 */
export function Einrichten({ ich, pflicht, fertig, abbrechen }) {
  const [passwort, setPasswort] = useState('')
  const [daten, setDaten] = useState(null)
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState(null)
  const [fehler, setFehler] = useState(null)
  // Auf der Pflichtseite ohne Passwort, solange die Sitzung frisch ist; sonst verlangt der Server es (totp.passwort_noetig).
  const [mitPasswort, setMitPasswort] = useState(!pflicht)
  const starten = async (ev) => {
    ev?.preventDefault(); setFehler(null)
    try { setDaten(await api('/ich/totp/start', { methode: 'POST', daten: mitPasswort ? { passwort } : {} })); setPasswort('') }
    catch (e) { if (e.schluessel === 'totp.passwort_noetig') setMitPasswort(true); else setFehler(e) }
  }
  useEffect(() => { if (pflicht) starten() }, [])
  const bestaetigen = async (ev) => {
    ev.preventDefault(); setFehler(null)
    try { setCodes((await api('/ich/totp/bestaetigen', { methode: 'POST', daten: { code: code.replace(/\s/g, '') } })).wiederherstellung) }
    catch (e) { setFehler(e); if (e.schluessel === 'totp.einrichtung_abgelaufen') setDaten(null) }
  }
  if (codes) return <Codes codes={codes} fertig={fertig} />
  if (!daten) return <form class="karte" onSubmit={starten}>
    <h2>{t('totp.titel')}</h2>
    <p>{t(pflicht ? 'totp.pflicht' : 'totp.neu_hinweis')}</p>
    {mitPasswort && <>
      <input type="text" autocomplete="username" value={ich.name} hidden readOnly />
      <Feld label={t('anmelden.passwort')} type="password" value={passwort} onInput={e => setPasswort(e.currentTarget.value)} autocomplete="current-password" required />
    </>}
    <Meldung fehler={fehler} />
    {(mitPasswort || fehler) && <button class="los">{t('totp.weiter')}</button>}
    {abbrechen && <button type="button" class="zweit" onClick={abbrechen}>{t('allgemein.abbrechen')}</button>}
  </form>
  return <form class="karte" onSubmit={bestaetigen}>
    <h2>{t('totp.titel')}</h2>
    {pflicht && <p>{t('totp.pflicht')}</p>}
    <ol class="schritte">
      <li>{t('totp.schritt_app')}</li>
      <li>{t('totp.schritt_qr')}</li>
    </ol>
    <a href={daten.uri} class="qr-link" aria-label={t('totp.in_app')}><QrCode text={daten.uri} /></a>
    <p class="leise">{t('totp.schluessel')} <code class="schluessel">{daten.schluessel}</code></p>
    <Feld label={t('totp.code')} value={code} onInput={e => setCode(e.currentTarget.value)} inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required />
    <Meldung fehler={fehler} />
    <button class="los">{t('totp.bestaetigen')}</button>
    {abbrechen && <button type="button" class="zweit" onClick={abbrechen}>{t('allgemein.abbrechen')}</button>}
  </form>
}

/** Konto: Stand des zweiten Faktors, neu einrichten, neue Wiederherstellungscodes. */
export function KontoFaktor({ ich, neuLaden }) {
  const [stand, setStand] = useState(null)
  const [modus, setModus] = useState(null)
  const [passwort, setPasswort] = useState('')
  const [codes, setCodes] = useState(null)
  const [fehler, setFehler] = useState(null)
  const laden = () => api('/ich/totp').then(setStand).catch(setFehler)
  useEffect(() => { laden() }, [])
  const fertig = () => { setModus(null); setCodes(null); laden(); neuLaden() }
  if (codes) return <Codes codes={codes} fertig={fertig} />
  if (modus === 'neu') return <Einrichten ich={ich} fertig={fertig} abbrechen={() => setModus(null)} />
  const neueCodes = async (ev) => {
    ev.preventDefault(); setFehler(null)
    try { setCodes((await api('/ich/totp/codes', { methode: 'POST', daten: { passwort } })).wiederherstellung); setPasswort('') } catch (e) { setFehler(e) }
  }
  return <section class="karte">
    <h2>{t('totp.konto_titel')}</h2>
    {stand && <p>{stand.eingerichtet
      ? t('totp.eingerichtet_seit', { datum: new Date(stand.seit).toLocaleDateString('de-DE'), n: stand.codes })
      : t('totp.nicht_eingerichtet')}</p>}
    {stand?.eingerichtet && stand.codes < 4 && <p class="meldung hinweis-admin">{t('totp.wenige_codes')}</p>}
    <Meldung fehler={fehler} />
    {modus === 'codes' ? <form onSubmit={neueCodes}>
      <input type="text" autocomplete="username" value={ich.name} hidden readOnly />
      <Feld label={t('anmelden.passwort')} type="password" value={passwort} onInput={e => setPasswort(e.currentTarget.value)} autocomplete="current-password" required />
      <p class="aktionen"><button class="los">{t('totp.codes_neu')}</button><button type="button" class="zweit" onClick={() => setModus(null)}>{t('allgemein.abbrechen')}</button></p>
    </form> : <p class="aktionen">
      <button class="zweit" onClick={() => setModus('neu')}>{t('totp.neu')}</button>
      {stand?.eingerichtet && <button class="zweit" onClick={() => setModus('codes')}>{t('totp.codes_neu')}</button>}
    </p>}
  </section>
}

/** Zweiter Schritt der Anmeldung: Code aus der App oder ein Wiederherstellungscode. */
export function CodeEingabe({ angemeldet, zurueck }) {
  const [code, setCode] = useState('')
  const [wh, setWh] = useState(false)
  const [fehler, setFehler] = useState(null)
  async function senden(ev) {
    ev.preventDefault(); setFehler(null)
    try { angemeldet(await api('/anmeldung/code', { methode: 'POST', daten: { code: wh ? code.trim() : code.replace(/\s/g, '') } })) }
    catch (e) { setFehler(e); setCode(''); if (e.schluessel === 'anmeldung.schritt_abgelaufen') zurueck(e) }
  }
  return <form onSubmit={senden} class="karte">
    <h2>{t('totp.anmelden_titel')}</h2>
    <p class="leise">{t(wh ? 'totp.anmelden_wh' : 'totp.anmelden_hinweis')}</p>
    {wh
      ? <Feld key="wh" label={t('totp.wh_code')} value={code} onInput={e => setCode(e.currentTarget.value)} autocomplete="off" autocapitalize="none" spellcheck={false} maxLength={40} required />
      : <Feld key="app" label={t('totp.code')} value={code} onInput={e => setCode(e.currentTarget.value)} inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />}
    <Meldung fehler={fehler} />
    <button class="los">{t('anmelden.los')}</button>
    <p class="aktionen">
      <button type="button" class="zweit" onClick={() => { setWh(!wh); setCode(''); setFehler(null) }}>{t(wh ? 'totp.mit_app' : 'totp.mit_wh')}</button>
      <button type="button" class="zweit" onClick={() => zurueck(null)}>{t('allgemein.abbrechen')}</button>
    </p>
  </form>
}
