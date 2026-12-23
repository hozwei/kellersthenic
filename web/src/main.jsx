// App: Anmelden, dann fünf Bereiche (Heute, Training, Übungen, Fortschritt, Mehr) mit ihren Unterseiten. Ohne Netz startet die App mit dem
// zuletzt bekannten Konto und den Daten auf dem Gerät. Jede Seite zeichnet ihren Rahmen selbst (seite.jsx, Seite).
import { render } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { api, ApiFehler } from './api.js'
import { t } from './sprache.js'
import { Feld, Hinweis, Meldung, Symbol } from './teile.jsx'
import { Bereich, Buehne, Seite, Streifen, fragen, leistenfarbe, rollbereich, rollstandHolen, verlaufEintrag } from './seite.jsx'
import { Heute } from './heute.jsx'
import { Uebung, Uebungen } from './uebungen.jsx'
import { Bestand, MeineGeraete } from './geraete.jsx'
import { offeneWahl } from './geraetewahl.js'
import { KatalogVerwaltung } from './katalog.jsx'
import { Einheit } from './einheit.jsx'
import { FassungStreifen, LaufStreifen } from './einheit-stand.jsx'
import { fassungSuchen, fassungVeraltet, neueFassung } from './fassung.js'
import { Training } from './training.jsx'
import { Hangboard } from './hangboard.jsx'
import { VorlageBearbeiten } from './vorlage.jsx'
import { Ausgeblendet } from './ausgeblendet.jsx'
import { Profil } from './profil.jsx'
import { Ziele } from './ziele.jsx'
import { Tests } from './tests.jsx'
import { EigeneAnsicht, EigeneBearbeiten, EigeneListe, Pruefung } from './eigene.jsx'
import { Fortschritt } from './auswertung.jsx'
import { Fachpruefung } from './fachpruefung.jsx'
import { Verbindungen } from './verbindungen.jsx'
import { Lizenzen } from './lizenzen.jsx'
import { Mehr } from './mehr.jsx'
import { Konto, Passwort } from './konto.jsx'
import { Benutzer, Sicherungen } from './verwaltung.jsx'
import { CodeEingabe, Einrichten } from './zweiterfaktor.jsx'
import { entfernen, ereignisse, metaLesen, nurOffeneBehalten, oeffnen, schliessen, unuebertragen } from './speicher.js'
import { anhalten, starten, status, zustand } from './abgleich.js'
import { anleitungenLaden, katalogVergessen, vorbereiten } from './offline.js'
import { anzahl } from './worte.js'
import { doppeltippAbfangen } from './doppeltipp.js'
import { FARBEN, farbenAnwenden } from './farben.js'

const ICH = 'ks.ich'
const ichMerken = (ich) => { try { if (ich) localStorage.setItem(ICH, JSON.stringify(ich)); else localStorage.removeItem(ICH) } catch {} }
const ichGemerkt = () => { try { return JSON.parse(localStorage.getItem(ICH)) } catch { return null } }
// Abmelden ohne Netz oder bei einem Fehler des Servers: die Sitzung auf dem Server gilt noch. Vorgemerkt und vor jedem
// weiteren Schritt nachgeholt, damit am geteilten Handy niemand mit dem alten Konto weiterarbeitet.
const ABMELDEN = 'ks.abmelden'
const abmeldenVorgemerkt = () => { try { return localStorage.getItem(ABMELDEN) === '1' } catch { return false } }
/** Sitzung auf dem Server beenden (alle Abmeldewege). Erledigt nur mit einer Antwort 2xx (/abmeldung ist öffentlich und
 * antwortet nie mit 401); sonst bleibt es vorgemerkt. Ergebnis: true, wenn abgemeldet. */
async function serverAbmelden() {
  // Zuerst vormerken: Wird die App geschlossen, solange der Server nicht antwortet, holt der nächste Start die Abmeldung nach.
  try { localStorage.setItem(ABMELDEN, '1') } catch {}
  try {
    await api('/abmeldung', { methode: 'POST', frist: 8000, trotzWechsel: true })
    try { localStorage.removeItem(ABMELDEN) } catch {}
    return true
  } catch { return false }
}
/** Alles, was die App im Browser gemerkt hat (Konto, Filter, Angaben für heute, Vorgaben des Coachs, Timer), außer einer vorgemerkten Abmeldung und der Wahl von Hell oder Dunkel. */
function gemerktesLoeschen() {
  for (const s of [() => localStorage, () => sessionStorage]) try { for (const k of Object.keys(s())) if (k.startsWith('ks.') && k !== ABMELDEN && k !== FARBEN) s().removeItem(k) } catch {}
}
/** Sitzung des gemerkten Kontos beendet (abgelaufen, abgemeldet, deaktiviert) oder ein anderes Konto angemeldet: seine Daten auf dem Gerät
 * löschen, außer noch nicht übertragenen Änderungen (Korb, abgelehnte Zeilen; sie gehen nach der nächsten Anmeldung hinaus). ASVS 14.3.1. */
async function vorigesLoeschen() {
  const alt = ichGemerkt()
  gemerktesLoeschen()
  // Unterwegs kann das neue Konto schon aufgegangen sein (zwei Fenster prüfen zugleich): Seine Datenbank bleibt offen.
  if (alt?.id) { try { if (await oeffnen(alt.id) && await nurOffeneBehalten()) await entfernen(alt.id) } catch {} schliessen(alt.id) }
  await katalogVergessen().catch(() => {})
}
const abmeldungNachholen = async () => !abmeldenVorgemerkt() || serverAbmelden()

function Anmelden({ angemeldet }) {
  const [name, setName] = useState('')
  const [passwort, setPasswort] = useState('')
  const [fehler, setFehler] = useState(null)
  const [laeuft, setLaeuft] = useState(false)
  const [optionen, setOptionen] = useState(null)
  const [zweiter, setZweiter] = useState(false)
  const grund = new URLSearchParams(location.search).get('fehler')
  useEffect(() => { api('/anmeldung/optionen').then(setOptionen).catch(() => {}) }, [])
  async function senden(ev) {
    ev.preventDefault()
    if (laeuft) return
    setFehler(null); setLaeuft(true)
    try {
      if (!(await abmeldungNachholen())) throw new ApiFehler(0, { meldung: null })
      const r = await api('/anmeldung', { methode: 'POST', daten: { name, passwort } })
      if (r.zweiter_faktor) { setPasswort(''); setZweiter(true) } else await angemeldet(r, passwort)
    } catch (e) { setFehler(e) } finally { setLaeuft(false) }
  }
  // Eine vorgemerkte Abmeldung vor dem Anmeldedienst nachholen: nach der Rückkehr träfe sie sonst die neue Sitzung.
  async function oidc(ev) {
    if (!abmeldenVorgemerkt()) return
    ev.preventDefault(); setFehler(null)
    const ziel = ev.currentTarget.href
    if (await abmeldungNachholen()) location.href = ziel
    else setFehler(new ApiFehler(0, { meldung: null }))
  }
  if (zweiter) return <CodeEingabe angemeldet={angemeldet} zurueck={(e) => { setZweiter(false); setFehler(e) }} />
  return <Seite titel={t('app.titel')} fenster={t('anmelden.titel')} leiste={false}>
    <Buehne berge={{ h: 224, k: .6 }} klasse="buehne-einstieg"><h1 class="ansage">{t('anmelden.frage')}</h1></Buehne>
    <form id="anmelden" onSubmit={senden} class="weiteres anmelden">
      <Feld label={t('anmelden.name')} value={name} onInput={e => setName(e.currentTarget.value)} autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck={false} required />
      <Feld label={t('anmelden.passwort')} type="password" value={passwort} onInput={e => setPasswort(e.currentTarget.value)} autocomplete="current-password" required />
    </form>
    <div class="daumen daumen-frei daumen-formular">
      {grund && /^oidc\.[a-z_]+$/.test(grund) && !fehler && <Hinweis art="fehler">{t('anmelden.' + grund)}</Hinweis>}
      {abmeldenVorgemerkt() && !fehler && <Hinweis>{t('abgleich.abmeldung_offen')}</Hinweis>}
      <Meldung fehler={fehler} />
      <button class="hauptknopf" form="anmelden" aria-busy={laeuft || undefined}>{t('anmelden.los')}</button>
      {optionen?.oidc && <a class="stillknopf" href="/api/v1/oidc/start" onClick={oidc}>{t('anmelden.oidc', { name: optionen.oidc.name })}</a>}
    </div>
  </Seite>
}

/** Schreiben auf dem Gerät gescheitert (Speicher voll oder nicht verfügbar): sichtbar machen, bis gesehen. */
function SpeicherFehler() {
  const [fehler, setFehler] = useState(null)
  useEffect(() => {
    const f = (e) => setFehler(e.detail || true)
    ereignisse.addEventListener('fehler', f)
    return () => ereignisse.removeEventListener('fehler', f)
  }, [])
  if (!fehler) return null
  return <div class="streifen" role="alert"><span class="gefahr">{t('allgemein.speichern_fehler')}</span><button type="button" class="textknopf" onClick={() => setFehler(null)}>{t('abgleich.gesehen')}</button></div>
}

const LEISTE = [['start', 'nav.start'], ['training', 'nav.training'], ['uebungen', 'nav.uebungen'], ['fortschritt', 'nav.fortschritt'], ['mehr', 'nav.mehr']]
const Fussleiste = ({ aktiv }) => <nav class="fussleiste" aria-label={t('nav.haupt')}>
  {LEISTE.map(([k, name]) => <a key={k} href={'#' + k} aria-current={k === aktiv ? 'page' : undefined}><Symbol name={k} />{t(name)}</a>)}</nav>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const VERWALTUNG = ['pruefung', 'bestand', 'katalog', 'benutzer', 'verbindungen', 'sicherungen']
/** Seite zum Hash: [Name, Farbwelt, Eintrag der Fußleiste, Inhalt]. Unbekanntes und Verwaltung ohne Rechte führt zu „Heute“. */
function seiteZu(hash, ich, neuLaden) {
  const teile = hash.split('/'), [name, arg] = teile
  const admin = ich.rolle === 'admin'
  switch (name) {
    case 'training': return ['training', 'training', 'training', <Training />]
    case 'einheit': if (UUID.test(arg || '')) return ['einheit', 'training', 'training', <Einheit key={arg} id={arg} teil={teile[2]} />]; break
    case 'vorlage': if (arg === 'neu' || UUID.test(arg || '')) return ['vorlage', 'training', 'training', <VorlageBearbeiten key={arg} id={arg} starten={teile[2] === 'starten'} />]; break
    case 'hangboard': return ['hangboard', 'training', 'training', <Hangboard />]
    case 'uebungen': return ['uebungen', 'uebungen', 'uebungen', <Uebungen />]
    case 'uebung': if (/^UEB-\d{6}(-A\d+)?$/.test(arg || '')) return ['uebung', 'uebungen', 'uebungen', <Uebung id={arg} ich={ich} />]; break
    // Eigene Übungen: #eigene (Liste), #eigene/neu, #eigene/<id> (Ansicht), #eigene/<id>/bearbeiten
    case 'eigene':
      if (!arg) return ['eigene', 'uebungen', 'mehr', <EigeneListe />]
      if (arg === 'neu' || (UUID.test(arg) && teile[2] === 'bearbeiten')) return ['eigene-bearbeiten', 'uebungen', 'mehr', <EigeneBearbeiten key={arg} id={arg} />]
      if (UUID.test(arg) && teile.length === 2) return ['eigene-ansicht', 'uebungen', 'mehr', <EigeneAnsicht key={arg} id={arg} ich={ich} />]
      break
    case 'ausgeblendet': return ['ausgeblendet', 'uebungen', 'mehr', <Ausgeblendet />]
    case 'fortschritt': case 'auswertung': return ['fortschritt', 'fortschritt', 'fortschritt', <Fortschritt ich={ich} teil={arg} />]
    case 'mehr': return ['mehr', 'profil', 'mehr', <Mehr ich={ich} />]
    case 'ziele': return ['ziele', 'profil', 'mehr', <Ziele key={arg} teil={arg} ich={ich} />]
    case 'test': return ['test', 'profil', 'mehr', <Tests teile={teile.slice(1)} />]
    case 'profil': return ['profil', 'profil', 'mehr', <Profil key={arg} ich={ich} teil={arg} />]
    case 'geraete': return ['geraete', 'profil', 'mehr', <MeineGeraete key={arg} ort={arg} />]
    case 'konto': return ['konto', 'profil', 'mehr', <Konto ich={ich} neuLaden={neuLaden} />]
    case 'lizenzen': return ['lizenzen', 'profil', 'mehr', <Lizenzen />]
    case 'fachpruefung': return ['fachpruefung', 'profil', 'mehr', <Fachpruefung />]
  }
  if (admin && VERWALTUNG.includes(name)) return [name, 'profil', 'mehr',
    { pruefung: () => <Pruefung id={UUID.test(arg || '') ? arg : null} />, bestand: () => <Bestand />, katalog: () => <KatalogVerwaltung />,
      benutzer: () => <Benutzer ich={ich} />, verbindungen: () => <Verbindungen />, sicherungen: () => <Sicherungen /> }[name]()]
  return ['start', 'heute', 'start', <Heute ich={ich} teil={name === 'start' ? arg : undefined} />]
}

function App() {
  const [ich, setIch] = useState(undefined)
  const [bereit, setBereit] = useState(false), [erstmals, setErstmals] = useState(false)
  const [speicherFehlt, setSpeicherFehlt] = useState(false)
  const [hash, setHash] = useState(location.hash.slice(1) || 'start')
  // Passwort der Anmeldung nur im Speicher, bis die erste Pflichtänderung es braucht (nie abgelegt)
  const eben = useRef('')
  // Neuer Kalendertag (App blieb offen): neu zeichnen; alles für „heute“ rechnet beim Zeichnen mit dem aktuellen Tag.
  const [, setTag] = useState(new Date().toDateString())
  useEffect(() => {
    const f = () => setTag(new Date().toDateString())
    const id = setInterval(f, 30_000)
    document.addEventListener('visibilitychange', f)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', f) }
  }, [])
  // Offene Änderungen als Angabe am Dokument (für Prüfungen und Vorleseprogramme ohne Wirkung)
  useEffect(() => {
    const f = () => { document.documentElement.dataset.offen = zustand.offen; document.documentElement.dataset.abgleich = zustand.laeuft ? 'laeuft' : zustand.fehler ? 'fehler' : 'aktuell' }
    f(); status.addEventListener('status', f)
    return () => status.removeEventListener('status', f)
  }, [])
  const abgemeldet = () => { anhalten(); schliessen(); setBereit(false); setIch(null) }
  /** Das Konto, das der Server nennt (GET /ich oder die Anmeldung selbst), gilt ab jetzt. */
  const uebernehmen = async (i) => {
    // Eine Antwort ohne Konto (abgeschnitten, fremde Seite) sagt nichts über die Sitzung: wie fehlendes Netz behandeln
    if (!i?.id) throw new ApiFehler(0, { meldung: null })
    if (ichGemerkt()?.id !== i.id) await vorigesLoeschen()
    ichMerken(i)
    // Anderes Konto (z. B. in einem anderen Tab angemeldet): Daten und Katalogstand des vorigen nicht weiter nutzen
    setIch(alt => { if (alt && alt.id !== i.id) { gemerktesLoeschen(); ichMerken(i); anhalten(); schliessen(); setBereit(false); katalogVergessen().catch(() => {}) } return i })
  }
  /** Konto prüfen. frisch: erst nach der Antwort des Servers weiter, nicht schon mit dem gemerkten Konto. */
  const laden = async ({ frisch = false } = {}) => {
    if (!(await abmeldungNachholen())) return abgemeldet()
    // Gleich mit dem zuletzt bekannten Konto beginnen, wie ohne Netz (vorlaeufig); die Antwort des Servers gilt, sobald sie da ist
    // (anderes Konto, Sitzung beendet, Rolle). Erst dann holt die App den Katalogstand für dieses Konto.
    const bekannt = ichGemerkt(), von = Date.now()
    if (!frisch && bekannt && !bekannt.passwort_aendern && !bekannt.totp_einrichten) setIch(alt => (alt === undefined ? { ...bekannt, vorlaeufig: true } : alt))
    return api('/ich', { frist: 8000, trotzWechsel: true }).then(uebernehmen).catch(async e => {
      // Ohne Netz (oder zu langsam) mit dem zuletzt bekannten Konto weiter, die Daten liegen auf dem Gerät; abgelehnt (401) heißt abmelden.
      // Nur 401 sagt etwas über die Sitzung: Fehler und Sperrseiten von Server, Proxy oder WAF (5xx, 403, 404, 429) gelten wie fehlendes Netz.
      // Steht die Seite schon länger (hängendes Netz), schiebt sie kein Hinweis mehr nach unten; den Stand zeigt die Kopfzeile.
      if (e.status !== 401 && ichGemerkt()) return setIch(alt => ({ ...ichGemerkt(), offline: true, spaet: !!alt?.vorlaeufig && Date.now() - von > 1000 }))
      if (e.status === 401) await vorigesLoeschen()
      abgemeldet()
    })
  }
  useEffect(() => { laden(); const f = () => { wechsel.current = { neu: verlaufEintrag(), rollen: !history.state?.ohneScroll }; setHash(location.hash.slice(1) || 'start') }; addEventListener('hashchange', f); f(); return () => removeEventListener('hashchange', f) }, []) // Hash nach dem Start abgleichen: ein Wechsel während des Ladens geht sonst verloren
  // Nach dem Wechsel: neue Seite beginnt oben und meldet ihre Überschrift, Zurück und Vor landen wieder an derselben Stelle
  const wechsel = useRef({ neu: true, rollen: true })
  const erste = useRef(true)
  useLayoutEffect(() => {
    if (!wechsel.current.neu) rollstandHolen()
    else if (wechsel.current.rollen) rollbereich()?.scrollTo(0, 0)
    leistenfarbe()
    if (erste.current) { erste.current = false; return }
    const h = document.querySelector('main.seite h1')
    if (h && wechsel.current.rollen) { h.tabIndex = -1; h.focus({ preventScroll: true }) }
  }, [hash])
  // Gleich beim Zeichnen, nicht erst danach (useEffect): Nennt der Server sofort ein anderes Konto, ginge sonst die eben gelöschte Datenbank des
  // gemerkten noch einmal auf, und die Seiten läsen aus ihr.
  useLayoutEffect(() => {
    if (!ich || ich.passwort_aendern || ich.totp_einrichten) return
    let aktiv = true
    setSpeicherFehlt(false)
    oeffnen(ich.id).then(async offen => {
      if (!aktiv || !offen) return
      // Neues Gerät: Bis der erste Abgleich durch ist, stünde sonst auf jeder Seite, es gebe nichts.
      const neu = (await metaLesen('stand').catch(() => 0)) == null
      if (!aktiv) return
      setErstmals(neu); setBereit(true)
      Promise.resolve(starten()).catch(() => {}).finally(() => { if (aktiv) setErstmals(false) })
      // Daten auf dem Gerät vor dem Aufräumen des Browsers schützen (offene Änderungen ohne Netz)
      navigator.storage?.persisted?.().then(ja => ja || navigator.storage.persist()).catch(() => {})
    }).catch(() => { if (aktiv) { setSpeicherFehlt(true); setBereit(true) } })
    return () => { aktiv = false }
  }, [ich?.id, ich?.passwort_aendern, ich?.totp_einrichten])
  // Katalogstand holen, sobald die Daten offen sind und der Server das Konto bestätigt hat
  useEffect(() => {
    if (!bereit || !ich || ich.offline || ich.vorlaeufig) return
    let uhr
    // Danach in Ruhe alle Anleitungen, damit jede Übung auch ohne Netz lesbar ist
    vorbereiten().then(() => { uhr = setTimeout(anleitungenLaden, 8000) }).catch(() => {})
    return () => clearTimeout(uhr)
  }, [bereit, ich?.id, ich?.vorlaeufig])
  useEffect(() => {
    const wieder = () => laden().then(() => vorbereiten()).catch(() => {})
    // Nach einem Start bei gestörtem Server (5xx) meldet der Browser kein „online“: Der erste geglückte Abgleich zeigt, dass er wieder da ist.
    const f = () => { if (zustand.abgemeldet) laden(); else if (ich?.offline && zustand.zuletzt && !zustand.laeuft && !zustand.fehler) wieder() }
    status.addEventListener('status', f)
    // Kommt das Netz zurück, das Konto neu prüfen (Rolle, Sitzung) und den Katalog auffrischen.
    const online = () => { if (ich?.offline) wieder(); else if (ich) vorbereiten().catch(() => {}) }
    addEventListener('online', online)
    // In einem anderen Tab abgemeldet oder ein anderes Konto angemeldet: hier ebenso
    // (storage-Ereignis; nach dem Einfrieren im Hintergrund oder aus dem Verlauf zusätzlich beim Sichtbarwerden).
    const tab = (e) => { if (ich !== undefined && (e.type !== 'storage' || e.key === ICH) && ichGemerkt()?.id !== ich?.id) laden() }
    addEventListener('storage', tab); addEventListener('pageshow', tab); document.addEventListener('visibilitychange', tab)
    // Ein anderes Fenster hat die Daten dieses Kontos gelöscht (dort abgemeldet): Konto neu prüfen, sonst ginge hier nichts mehr zu sichern.
    const zu = () => { anhalten(); setBereit(false); setIch(undefined); laden({ frisch: true }) }
    ereignisse.addEventListener('geschlossen', zu)
    // Zurück in der App: Geräte und Katalog können auf einem anderen Gerät geändert worden sein (höchstens alle 10 Minuten).
    let zuletzt = Date.now()
    const sichtbar = () => { if (document.visibilityState === 'visible' && ich && navigator.onLine !== false && Date.now() - zuletzt > 600_000) { zuletzt = Date.now(); vorbereiten().catch(() => {}) } }
    document.addEventListener('visibilitychange', sichtbar)
    return () => { status.removeEventListener('status', f); removeEventListener('online', online); removeEventListener('storage', tab); removeEventListener('pageshow', tab); document.removeEventListener('visibilitychange', tab); document.removeEventListener('visibilitychange', sichtbar); ereignisse.removeEventListener('geschlossen', zu) }
  }, [ich])
  const abmelden = async () => {
    // Auf den Pflichtseiten ist die Datenbank noch nicht geöffnet; ohne sie fehlte die Rückfrage zu offenen Änderungen.
    // Lässt sich das nicht feststellen, gilt es als offen.
    const offen = await oeffnen(ich.id).then(unuebertragen).then(n => n + offeneWahl().size).catch(() => null)
    if (offen !== 0 && !(await fragen({ titel: t('abgleich.abmelden_titel'), text: offen === null ? t('abgleich.abmelden_unklar') : anzahl('abgleich.abmelden_frage', offen), ja: t('nav.abmelden'), gefahr: true }))) return
    await serverAbmelden()
    anhalten()
    await entfernen(ich.id)
    await katalogVergessen().catch(() => {})
    gemerktesLoeschen()
    setBereit(false)
    setIch(null)
  }
  if (ich === undefined) return <p class="laden" role="status">{t('allgemein.laedt')}</p>
  if (!ich) return <Bereich.Provider value="heute"><Anmelden angemeldet={(konto, passwort) => { eben.current = passwort || ''; history.replaceState(null, '', '/'); setHash('start'); return uebernehmen(konto) }} /></Bereich.Provider>
  if (ich.passwort_aendern || ich.totp_einrichten) return <Bereich.Provider value="profil">
    {ich.passwort_aendern ? <Passwort ich={ich} alt={eben.current} fertig={() => { eben.current = ''; laden() }} pflicht abmelden={abmelden} /> : <Einrichten ich={ich} pflicht fertig={laden} abmelden={abmelden} />}<div class="streifen-stapel"><Streifen /></div></Bereich.Provider>
  const [name, bereich, leiste, inhalt] = seiteZu(hash, { ...ich, abmelden }, laden)
  return <Bereich.Provider value={bereich}>
    {!bereit || erstmals ? <Seite titel={t('nav.' + leiste)}><p class="laden" role="status">{t('allgemein.laedt')}{erstmals && <small>{t('allgemein.erstmals')}</small>}</p></Seite>
      : speicherFehlt ? <Seite titel={t('nav.' + leiste)}><div class="weiteres"><Hinweis art="fehler">{t('allgemein.speicher_fehlt')}</Hinweis></div></Seite>
        : inhalt}
    <div class="streifen-stapel"><Streifen /><SpeicherFehler />
      {bereit && !speicherFehlt && !['start', 'training'].includes(name) && <LaufStreifen />}
      {bereit && !speicherFehlt && !['start', 'einheit'].includes(name) && <FassungStreifen />}</div>
    <Fussleiste aktiv={leiste} />
  </Bereich.Provider>
}

// Womit zuletzt bedient wurde: nach einem Tipp zeigt der Fokus keinen Ring um Knöpfe (stil.css, data-zeiger), mit der Tastatur schon
addEventListener('pointerdown', () => { document.documentElement.dataset.zeiger = '' }, true)
addEventListener('keydown', () => { delete document.documentElement.dataset.zeiger }, true)
doppeltippAbfangen()
// Safari zeigt den gedrückten Zustand (:active) nur auf Seiten, die auf Berührungen hören
addEventListener('touchstart', () => {}, { passive: true })

if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
  // Der Start zeigt die abgelegte Fassung (web/sw.js). Liegt gleich danach eine neue auf dem Gerät und hat noch niemand etwas angetippt,
  // lädt die Seite einmal neu; sonst bietet sie es an, und der nächste Start zeigt sie ohnehin.
  const start = !!navigator.serviceWorker.controller
  let bedient = false
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { bedient = true }, { capture: true, once: true })
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') fassungSuchen() })
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    if (!start || !(await neueFassung())) return
    if (!bedient && performance.now() < 20000) location.reload()
    else fassungVeraltet()
  })
}

farbenAnwenden()
addEventListener('storage', e => { if (e.key === FARBEN || e.key === null) { farbenAnwenden(); leistenfarbe() } })
render(<App />, document.getElementById('app'))
