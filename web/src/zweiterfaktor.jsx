// Zweiter Faktor (TOTP): einrichten (Pflichtseite und Konto), Wiederherstellungscodes, Code bei der Anmeldung.
import { useEffect, useState } from 'preact/hooks'
import qrcode from 'qrcode-generator'
import { api } from './api.js'
import { t } from './sprache.js'
import { Feld, Hinweis, Meldung } from './teile.jsx'
import { Buehne, Posten, Schritt, Seite, useEinmal } from './seite.jsx'
import { anzahl } from './worte.js'

/** QR-Code als SVG (ohne Bild aus dem Netz; Fehlerkorrektur M, Ruhezone 4 Module). */
function QrCode({ text }) {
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
export function Codes({ codes, fertig, pflicht }) {
  const [kopiert, setKopiert] = useState(false)
  const text = codes.join('\n')
  return <Schritt pflicht={pflicht} bleibt titel={t('totp.codes_titel')} zu={fertig} fuss={<button type="button" class="hauptknopf" onClick={fertig}>{t('totp.codes_gesichert')}</button>}>
    <p>{t('totp.codes_hinweis')}</p>
    <ol class="codes">{codes.map(c => <li key={c}><code>{c}</code></li>)}</ol>
    <div class="paar paar-gleich">
      <button type="button" class="nebenknopf" onClick={() => navigator.clipboard?.writeText(text).then(() => setKopiert(true)).catch(() => {})}>{t(kopiert ? 'totp.kopiert' : 'totp.kopieren')}</button>
      <a class="nebenknopf" download="kellersthenic-wiederherstellungscodes.txt" href={'data:text/plain;charset=utf-8,' + encodeURIComponent(text + '\n')}>{t('totp.herunterladen')}</a>
    </div>
  </Schritt>
}

const PasswortFeld = ({ ich, wert, setzen }) => <>
  <input type="text" autocomplete="username" value={ich.name} hidden readOnly />
  <Feld label={t('anmelden.passwort')} type="password" value={wert} onInput={e => setzen(e.currentTarget.value)} autocomplete="current-password" required /></>

/**
 * Einrichten: Schlüssel holen (auf der Pflichtseite sofort, sonst mit Passwort), QR-Code oder Schlüssel in die App,
 * mit einem Code bestätigen, Codes sichern.
 */
export function Einrichten({ ich, pflicht, fertig, abbrechen, abmelden }) {
  const [passwort, setPasswort] = useState('')
  const [daten, setDaten] = useState(null)
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState(null)
  const [fehler, setFehler] = useState(null)
  // Auf der Pflichtseite ohne Passwort, solange die Sitzung frisch ist; sonst verlangt der Server es (totp.passwort_noetig).
  const [mitPasswort, setMitPasswort] = useState(!pflicht)
  // Nur eine Anfrage zur Zeit: Die Bestätigung beendet alle Sitzungen; eine zweite mit der alten bekäme 401 und nähme der App die neue wieder weg.
  const [tun, laeuft] = useEinmal()
  const starten = (ev) => { ev?.preventDefault(); return tun(async () => {
    setFehler(null)
    try { setDaten(await api('/ich/totp/start', { methode: 'POST', daten: mitPasswort ? { passwort } : {} })); setPasswort('') }
    catch (e) { if (e.schluessel === 'totp.passwort_noetig') setMitPasswort(true); else setFehler(e) }
  }) }
  useEffect(() => { if (pflicht) starten() }, [])
  const bestaetigen = (ev) => { ev.preventDefault(); return tun(async () => {
    setFehler(null)
    try { setCodes((await api('/ich/totp/bestaetigen', { methode: 'POST', daten: { code: code.replace(/\s/g, '') } })).wiederherstellung) }
    catch (e) { setFehler(e); if (e.schluessel === 'totp.einrichtung_abgelaufen') setDaten(null) }
  }) }
  if (codes) return <Codes codes={codes} fertig={fertig} pflicht={pflicht} />
  const rahmen = { pflicht, titel: t('totp.titel'), zu: abbrechen, abmelden }
  if (!daten) return <Schritt {...rahmen} fuss={<><Meldung fehler={fehler} />{(mitPasswort || fehler) && <button class="hauptknopf" form="totp" aria-busy={laeuft || undefined}>{t('totp.weiter')}</button>}</>}>
    <form id="totp" class="gruppe-eng" onSubmit={starten}><p>{t(pflicht ? 'totp.pflicht' : 'totp.neu_hinweis')}</p>
      {mitPasswort && <PasswortFeld ich={ich} wert={passwort} setzen={setPasswort} />}</form></Schritt>
  return <Schritt {...rahmen} fuss={<><Meldung fehler={fehler} /><button class="hauptknopf" form="totp" aria-busy={laeuft || undefined}>{t('totp.bestaetigen')}</button></>}>
    <form id="totp" class="gruppe-eng" onSubmit={bestaetigen}>
      {pflicht && <p>{t('totp.pflicht')}</p>}
      <ol class="zahlen"><li>{t('totp.schritt_app')}</li><li>{t('totp.schritt_qr')}</li></ol>
      <a href={daten.uri} class="qr-link" aria-label={t('totp.in_app')}><QrCode text={daten.uri} /></a>
      <div><p class="leise klein">{t('totp.schluessel')}</p><code class="codetext schluessel">{daten.schluessel}</code></div>
      <Feld label={t('totp.code')} value={code} onInput={e => setCode(e.currentTarget.value)} inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required />
    </form></Schritt>
}

/** Zeile im Konto: Stand des zweiten Faktors; öffnet ein Blatt zum Neueinrichten und für neue Wiederherstellungscodes. */
export function KontoFaktor({ ich, neuLaden, children }) {
  const [stand, setStand] = useState(null)
  const [modus, setModus] = useState(null)
  const [passwort, setPasswort] = useState('')
  const [codes, setCodes] = useState(null)
  const [fehler, setFehler] = useState(null)
  const [tun, laeuft] = useEinmal()
  const laden = () => api('/ich/totp').then(setStand).catch(setFehler)
  useEffect(() => { laden() }, [])
  const zu = () => { setModus(null); setPasswort(''); setFehler(null) }
  const fertig = () => { zu(); setCodes(null); laden(); neuLaden() }
  const neueCodes = (ev) => { ev.preventDefault(); return tun(async () => {
    setFehler(null)
    try { setCodes((await api('/ich/totp/codes', { methode: 'POST', daten: { passwort } })).wiederherstellung); setPasswort('') } catch (e) { setFehler(e) }
  }) }
  const wenige = stand?.eingerichtet && stand.codes < 4
  return <>
    <ul class="posten">{children}<Posten titel={t('totp.konto_titel')} zusatz={stand && (stand.eingerichtet ? anzahl('totp.eingerichtet_seit', stand.codes, { datum: new Date(stand.seit).toLocaleDateString('de-DE') }) : t('totp.nicht_eingerichtet'))} tun={() => setModus('wahl')} data-totp={stand?.eingerichtet ? 'ja' : 'nein'} /></ul>
    {codes ? <Codes codes={codes} fertig={fertig} />
      : modus === 'neu' ? <Einrichten ich={ich} fertig={fertig} abbrechen={zu} />
        : modus === 'codes' ? <Schritt titel={t('totp.codes_neu')} zu={zu} fuss={<><Meldung fehler={fehler} /><button class="hauptknopf" form="totp-codes" aria-busy={laeuft || undefined}>{t('totp.codes_neu')}</button></>}>
          <form id="totp-codes" class="gruppe-eng" onSubmit={neueCodes}><PasswortFeld ich={ich} wert={passwort} setzen={setPasswort} /></form></Schritt>
          : modus === 'wahl' && <Schritt titel={t('totp.konto_titel')} zu={zu}>
            {wenige && <Hinweis>{t('totp.wenige_codes')}</Hinweis>}<Meldung fehler={fehler} />
            <ul class="posten"><Posten titel={t('totp.neu')} tun={() => setModus('neu')} />{stand?.eingerichtet && <Posten titel={t('totp.codes_neu')} tun={() => setModus('codes')} />}</ul></Schritt>}
  </>
}

/** Zweiter Schritt der Anmeldung: Code aus der App oder ein Wiederherstellungscode. */
export function CodeEingabe({ angemeldet, zurueck }) {
  const [code, setCode] = useState('')
  const [wh, setWh] = useState(false)
  const [fehler, setFehler] = useState(null)
  const [tun, laeuft] = useEinmal()
  const senden = (ev) => { ev.preventDefault(); return tun(async () => {
    setFehler(null)
    try { await angemeldet(await api('/anmeldung/code', { methode: 'POST', daten: { code: wh ? code.trim() : code.replace(/\s/g, '') } })) }
    catch (e) { setFehler(e); setCode(''); if (e.schluessel === 'anmeldung.schritt_abgelaufen') zurueck(e) }
  }) }
  return <Seite titel={t('app.titel')} fenster={t('totp.anmelden_titel')} leiste={false}>
    <Buehne berge={{ h: 224, k: .6 }} klasse="buehne-einstieg"><h1 class="ansage">{t(wh ? 'totp.frage_wh' : 'totp.frage')}</h1></Buehne>
    <form id="code" onSubmit={senden} class="weiteres anmelden">
      <p class="leise">{t(wh ? 'totp.anmelden_wh' : 'totp.anmelden_hinweis')}</p>
      {wh
        ? <Feld key="wh" label={t('totp.wh_code')} value={code} onInput={e => setCode(e.currentTarget.value)} autocomplete="off" autocapitalize="none" spellcheck={false} maxLength={40} required />
        : <Feld key="app" label={t('totp.code')} value={code} onInput={e => setCode(e.currentTarget.value)} inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />}
    </form>
    <div class="daumen daumen-frei daumen-formular"><Meldung fehler={fehler} />
      <button class="hauptknopf" form="code" aria-busy={laeuft || undefined}>{t('anmelden.los')}</button>
      <button type="button" class="stillknopf" onClick={() => { setWh(!wh); setCode(''); setFehler(null) }}>{t(wh ? 'totp.mit_app' : 'totp.mit_wh')}</button>
      <button type="button" class="stillknopf" onClick={() => zurueck(null)}>{t('allgemein.abbrechen')}</button>
    </div>
  </Seite>
}
