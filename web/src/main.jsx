// App: Anmelden, eigenes Passwort, Training (auch ohne Netz), Übungen, Geräte, Profil; für Admins Bestand, Katalog, Benutzer
// und Sicherungen. Ohne Netz startet die App mit dem zuletzt bekannten Konto und den Daten auf dem Gerät.
import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { api, ApiFehler } from './api.js'
import { t } from './sprache.js'
import { Feld, Meldung, Symbol, rollbereich } from './teile.jsx'
import { Uebung, Uebungen } from './uebungen.jsx'
import { Bestand, MeineGeraete } from './geraete.jsx'
import { KatalogVerwaltung } from './katalog.jsx'
import { Einheit, Training, VorlageBearbeiten } from './training.jsx'
import { Ausgeblendet } from './ausgeblendet.jsx'
import { Profil } from './profil.jsx'
import { Coach, Ziele } from './coach.jsx'
import { Tests, TestEinstieg } from './tests.jsx'
import { EigeneAnsicht, EigeneBearbeiten, EigeneListe, Pruefung } from './eigene.jsx'
import { Auswertung } from './auswertung.jsx'
import { Fachpruefung } from './fachpruefung.jsx'
import { Verbindungen } from './verbindungen.jsx'
import { Lizenzen } from './lizenzen.jsx'
import { CodeEingabe, Einrichten, KontoFaktor } from './zweiterfaktor.jsx'
import { entfernen, ereignisse, nurOffeneBehalten, oeffnen, schliessen, unuebertragen } from './speicher.js'
import { anhalten, starten, status, zustand } from './abgleich.js'
import { katalogVergessen, vorbereiten } from './offline.js'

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
  try {
    await api('/abmeldung', { methode: 'POST', frist: 8000, trotzWechsel: true })
    try { localStorage.removeItem(ABMELDEN) } catch {}
    return true
  } catch {
    try { localStorage.setItem(ABMELDEN, '1') } catch {}
    return false
  }
}
const abmeldungNachholen = async () => !abmeldenVorgemerkt() || serverAbmelden()

function Anmelden({ angemeldet }) {
  const [name, setName] = useState('')
  const [passwort, setPasswort] = useState('')
  const [fehler, setFehler] = useState(null)
  const [optionen, setOptionen] = useState(null)
  const [zweiter, setZweiter] = useState(false)
  const grund = new URLSearchParams(location.search).get('fehler')
  useEffect(() => { api('/anmeldung/optionen').then(setOptionen).catch(() => {}) }, [])
  async function senden(ev) {
    ev.preventDefault(); setFehler(null)
    if (!(await abmeldungNachholen())) return setFehler(new ApiFehler(0, { meldung: null }))
    try {
      const r = await api('/anmeldung', { methode: 'POST', daten: { name, passwort } })
      setPasswort('')
      if (r.zweiter_faktor) setZweiter(true); else angemeldet(r)
    } catch (e) { setFehler(e) }
  }
  // Eine vorgemerkte Abmeldung vor dem Anmeldedienst nachholen: nach der Rückkehr träfe sie sonst die neue Sitzung.
  async function oidc(ev) {
    if (!abmeldenVorgemerkt()) return
    ev.preventDefault(); setFehler(null)
    const ziel = ev.currentTarget.href
    if (await abmeldungNachholen()) location.href = ziel
    else setFehler(new ApiFehler(0, { meldung: null }))
  }
  return <main class="schmal">
    <h1 class="marke"><img src="/icon.svg" alt="" width="40" height="40" /> {t('app.titel')}</h1>
    {zweiter ? <CodeEingabe angemeldet={angemeldet} zurueck={(e) => { setZweiter(false); setFehler(e) }} /> : <form onSubmit={senden} class="karte">
      <h2>{t('anmelden.titel')}</h2>
      {grund && /^oidc\.[a-z_]+$/.test(grund) && <p class="meldung fehler">{t('anmelden.' + grund)}</p>}
      {abmeldenVorgemerkt() && <p class="meldung hinweis-admin">{t('abgleich.abmeldung_offen')}</p>}
      <Feld label={t('anmelden.name')} value={name} onInput={e => setName(e.currentTarget.value)} autocomplete="username" autocapitalize="none" required />
      <Feld label={t('anmelden.passwort')} type="password" value={passwort} onInput={e => setPasswort(e.currentTarget.value)} autocomplete="current-password" required />
      <Meldung fehler={fehler} />
      <button class="los">{t('anmelden.los')}</button>
      {optionen?.oidc && <>
        <p class="oder">{t('anmelden.oder')}</p>
        <a class="knopf zweit" href="/api/v1/oidc/start" onClick={oidc}>{t('anmelden.oidc', { name: optionen.oidc.name })}</a>
      </>}
    </form>}
  </main>
}

function Passwort({ ich, fertig }) {
  const [alt, setAlt] = useState('')
  const [neu, setNeu] = useState('')
  const [wdh, setWdh] = useState('')
  const [fehler, setFehler] = useState(null)
  const [ok, setOk] = useState(null)
  async function senden(ev) {
    ev.preventDefault(); setFehler(null); setOk(null)
    if (neu !== wdh) return setFehler(new ApiFehler(400, { meldung: t('passwort.ungleich') }))
    try {
      await api('/ich/passwort', { methode: 'POST', daten: { alt, neu } })
      setAlt(''); setNeu(''); setWdh(''); setOk(t('passwort.gespeichert')); fertig()
    } catch (e) { setFehler(e) }
  }
  return <form onSubmit={senden} class="karte">
    <h2>{t('passwort.titel')}</h2>
    <p class="leise">{t('passwort.hinweis')}</p>
    <input type="text" autocomplete="username" value={ich.name} hidden readOnly />
    <Feld label={t('passwort.alt')} type="password" value={alt} onInput={e => setAlt(e.currentTarget.value)} autocomplete="current-password" required />
    <Feld label={t('passwort.neu')} type="password" value={neu} onInput={e => setNeu(e.currentTarget.value)} autocomplete="new-password" minLength={10} required />
    <Feld label={t('passwort.wiederholen')} type="password" value={wdh} onInput={e => setWdh(e.currentTarget.value)} autocomplete="new-password" required />
    <Meldung fehler={fehler} ok={ok} />
    <button class="los">{t('passwort.speichern')}</button>
  </form>
}

/** Kurzer Name eines Geräts aus dem User-Agent (nur zur Anzeige). */
function geraetName(ua) {
  if (!ua) return t('sitzungen.unbekannt')
  const system = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ''
  return [browser, system].filter(Boolean).join(' · ') || ua.slice(0, 40)
}

/** Angemeldete Geräte: ansehen und einzeln oder alle anderen abmelden (auch für Konten nur mit Anmeldedienst). */
function Sitzungen() {
  const [liste, setListe] = useState(null)
  const [fehler, setFehler] = useState(null)
  const laden = () => api('/ich/sitzungen').then(setListe).catch(setFehler)
  useEffect(() => { laden() }, [])
  async function tun(fn) { setFehler(null); try { await fn(); await laden() } catch (e) { setFehler(e) } }
  const zeit = (z) => new Date(z).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })
  return <section class="karte">
    <h2>{t('sitzungen.titel')}</h2>
    <p class="leise">{t('sitzungen.hinweis')}</p>
    <Meldung fehler={fehler} />
    <ul class="liste">{liste && [...liste].sort((a, b) => Number(b.aktuell) - Number(a.aktuell)).map(s => <li key={s.id} class="zeile">
      <span><strong>{geraetName(s.geraet)}</strong>{s.aktuell && <> · {t('sitzungen.dieses')}</>}
        <br /><span class="leise">{t('sitzungen.zuletzt', { zeit: zeit(s.zuletzt_am) })} · {t('sitzungen.art.' + s.art)}</span></span>
      {!s.aktuell && <button class="zweit" onClick={() => tun(() => api('/ich/sitzungen/' + s.id, { methode: 'DELETE' }))}>{t('sitzungen.beenden')}</button>}
    </li>)}</ul>
    {liste?.some(s => !s.aktuell) && <button class="zweit" onClick={() => tun(() => api('/ich/sitzungen/andere-beenden', { methode: 'POST' }))}>{t('sitzungen.andere')}</button>}
  </section>
}

function Konto({ ich, neuLaden }) {
  return <>
    <section class="karte">
      <h2>{ich.anzeigename}</h2>
      <p>{ich.name} · {t('konto.rolle.' + ich.rolle)}</p>
      <p class="leise">{t('konto.sichtbar')}</p>
    </section>
    {ich.lokal && <Passwort ich={ich} fertig={neuLaden} />}
    {ich.lokal && <KontoFaktor ich={ich} neuLaden={neuLaden} />}
    <Sitzungen />
  </>
}

function Benutzer({ ich }) {
  const [liste, setListe] = useState(null)
  const [fehler, setFehler] = useState(null)
  const [ok, setOk] = useState(null)
  const [neu, setNeu] = useState({ name: '', anzeigename: '', email: '', rolle: 'benutzer' })
  const laden = () => api('/benutzer').then(setListe).catch(setFehler)
  useEffect(() => { laden() }, [])
  async function tun(fn) { setFehler(null); setOk(null); try { await fn(); await laden() } catch (e) { setFehler(e) } }
  const anlegen = (ev) => { ev.preventDefault(); tun(async () => {
    const r = await api('/benutzer', { methode: 'POST', daten: { ...neu, email: neu.email || null } })
    setOk(t('benutzer.einmalpasswort', { name: r.benutzer.name, passwort: r.passwort }))
    setNeu({ name: '', anzeigename: '', email: '', rolle: 'benutzer' })
  }) }
  const aendern = (b, daten) => tun(() => api('/benutzer/' + b.id, { methode: 'PATCH', daten }))
  const passwort = (b) => tun(async () => { const r = await api(`/benutzer/${b.id}/passwort`, { methode: 'POST' }); setOk(t('benutzer.einmalpasswort', { name: b.name, passwort: r.passwort })) })
  const abmelden = (b) => tun(async () => { await api(`/benutzer/${b.id}/abmelden`, { methode: 'POST' }); setOk(t('benutzer.abgemeldet', { name: b.name })) })
  const totpZurueck = (b) => confirm(t('benutzer.totp_frage', { name: b.name })) && tun(async () => { await api(`/benutzer/${b.id}/totp-zuruecksetzen`, { methode: 'POST' }); setOk(t('benutzer.totp_zurueckgesetzt', { name: b.name })) })
  const loeschen = (b) => confirm(t('benutzer.loeschen_frage', { name: b.name })) && tun(() => api('/benutzer/' + b.id, { methode: 'DELETE' }))
  return <>
    <Meldung fehler={fehler} ok={ok} />
    <ul class="liste">{liste?.map(b => <li key={b.id} class="karte">
      <div><strong>{b.anzeigename}</strong> <span class="leise">{b.name}</span></div>
      <div class="marken">
        <span class="marke-klein">{t('konto.rolle.' + b.rolle)}</span>
        {b.erster_admin && <span class="marke-klein">{t('benutzer.erster')}</span>}
        {!b.aktiv && <span class="marke-klein warn">{t('benutzer.inaktiv')}</span>}
        {b.oidc && <span class="marke-klein">{t('benutzer.oidc')}</span>}
        {b.lokal && <span class={'marke-klein' + (b.totp ? '' : ' warn')}>{t(b.totp ? 'benutzer.totp' : 'benutzer.ohne_totp')}</span>}
      </div>
      {!b.erster_admin && <div class="aktionen">
        <button class="zweit" onClick={() => aendern(b, { rolle: b.rolle === 'admin' ? 'benutzer' : 'admin' })}>{t(b.rolle === 'admin' ? 'benutzer.zum_benutzer' : 'benutzer.zum_admin')}</button>
        {b.id !== ich.id && <button class="zweit" onClick={() => aendern(b, { aktiv: !b.aktiv })}>{t(b.aktiv ? 'benutzer.deaktivieren' : 'benutzer.aktivieren')}</button>}
        {b.lokal && <button class="zweit" onClick={() => passwort(b)}>{t('benutzer.passwort')}</button>}
        {b.totp && b.id !== ich.id && <button class="zweit" onClick={() => totpZurueck(b)}>{t('benutzer.totp_zuruecksetzen')}</button>}
        {b.id !== ich.id && <button class="zweit" onClick={() => abmelden(b)}>{t('benutzer.abmelden')}</button>}
        {b.id !== ich.id && <button class="entfernen" onClick={() => loeschen(b)}>{t('benutzer.loeschen')}</button>}
      </div>}
      <BenutzerDaten b={b} />
    </li>)}</ul>
    <form onSubmit={anlegen} class="karte">
      <h2>{t('benutzer.neu')}</h2>
      <Feld label={t('benutzer.name')} value={neu.name} pattern="[a-z0-9][a-z0-9._\-]{1,39}" onInput={e => setNeu({ ...neu, name: e.currentTarget.value.toLowerCase() })} autocapitalize="none" required />
      <Feld label={t('benutzer.anzeigename')} value={neu.anzeigename} maxLength={80} onInput={e => setNeu({ ...neu, anzeigename: e.currentTarget.value })} required />
      <Feld label={t('benutzer.email')} type="email" value={neu.email} onInput={e => setNeu({ ...neu, email: e.currentTarget.value })} />
      <label class="feld"><span>{t('benutzer.rolle')}</span>
        <select value={neu.rolle} onChange={e => setNeu({ ...neu, rolle: e.currentTarget.value })}>
          <option value="benutzer">{t('konto.rolle.benutzer')}</option><option value="admin">{t('konto.rolle.admin')}</option>
        </select></label>
      <button class="los">{t('benutzer.anlegen')}</button>
    </form>
  </>
}

/** Admins sehen Profil und Training aller Benutzer (jeder Blick steht im Protokoll). */
function BenutzerDaten({ b }) {
  const [d, setD] = useState(null)
  const [fehler, setFehler] = useState(null)
  const offen = (ev) => { if (ev.currentTarget.open && !d) api(`/benutzer/${b.id}/daten`).then(setD).catch(setFehler) }
  const p = d?.profil[0]?.daten
  return <details onToggle={offen}>
    <summary>{t('benutzer.daten')}</summary>
    <Meldung fehler={fehler} />
    {d && <div class="leise">
      <p>{p ? [p.geburtsjahr && t('profil.geburtsjahr') + ' ' + p.geburtsjahr, p.groesse_cm && p.groesse_cm + ' cm', p.erfahrung && t('profil.erfahrung.' + p.erfahrung)].filter(Boolean).join(' · ') || t('benutzer.profil_leer') : t('benutzer.profil_leer')}</p>
      <p>{t('benutzer.daten_zahlen', { einheiten: d.anzahl.einheit, saetze: d.anzahl.satz, messwerte: d.anzahl.messwert, vorlagen: d.anzahl.vorlage })} · {t('benutzer.daten_eigene', { n: d.anzahl.eigene_uebung })}{d.konflikte.length ? ' · ' + t('benutzer.daten_konflikte', { n: d.konflikte.length }) : ''}</p>
      <ul>{d.einheit.slice(0, 10).map(e => <li key={e.id}>{new Date(e.daten.begonnen_am).toLocaleDateString('de-DE')} · {e.daten.name || t('training.frei_name')} · {t('training.uebungen_n', { n: d.einheit_uebung.filter(u => u.daten.einheit_id === e.id).length })}</li>)}</ul>
    </div>}
  </details>
}

function Sicherungen() {
  const [liste, setListe] = useState(null)
  const [fehler, setFehler] = useState(null)
  const laden = () => api('/sicherungen').then(setListe).catch(setFehler)
  useEffect(() => { laden() }, [])
  const jetzt = async () => { setFehler(null); try { await api('/sicherungen', { methode: 'POST' }); await laden() } catch (e) { setFehler(e) } }
  return <>
    <p class="leise">{t('sicherungen.hinweis')}</p>
    <Meldung fehler={fehler} />
    <button class="los" onClick={jetzt}>{t('sicherungen.jetzt')}</button>
    {liste && !liste.length && <p>{t('sicherungen.leer')}</p>}
    <ul class="liste">{liste?.map(s => <li key={s.name} class="karte">
      <a href={'/api/v1/sicherungen/' + encodeURIComponent(s.name)} download>{s.name}</a>
      <span class="leise"> · {new Date(s.zeit).toLocaleString('de-DE')} · {(s.groesse / 1024).toFixed(0)} KB</span>
    </li>)}</ul>
  </>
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
  return <p class="meldung fehler" role="alert">{t('allgemein.speichern_fehler')} <button class="zweit klein" onClick={() => setFehler(null)}>{t('abgleich.gesehen')}</button></p>
}

function Abgleichsanzeige() {
  const [z, setZ] = useState({ ...zustand })
  const [netz, setNetz] = useState(navigator.onLine !== false)
  useEffect(() => {
    const f = () => setZ({ ...zustand })
    const n = () => setNetz(navigator.onLine !== false)
    status.addEventListener('status', f); addEventListener('online', n); addEventListener('offline', n)
    return () => { status.removeEventListener('status', f); removeEventListener('online', n); removeEventListener('offline', n) }
  }, [])
  const ohne = !netz || z.fehler === 'offline'
  const text = ohne ? t('abgleich.ohne_netz') : z.laeuft ? t('abgleich.laeuft') : z.fehler ? t('abgleich.fehler') : t('abgleich.aktuell')
  return <span class={'abgleich' + (ohne || z.fehler ? ' warn' : '')} role="status" aria-live="polite" data-offen={z.offen}>
    {text}{z.offen ? ' · ' + t('abgleich.offen', { n: z.offen }) : ''}</span>
}

function App() {
  const [ich, setIch] = useState(undefined)
  const [bereit, setBereit] = useState(false)
  const [speicherFehlt, setSpeicherFehlt] = useState(false)
  const [hash, setHash] = useState(location.hash.slice(1) || 'start')
  const abgemeldet = () => { anhalten(); schliessen(); setBereit(false); setIch(null) }
  const laden = async () => {
    if (!(await abmeldungNachholen())) return abgemeldet()
    return api('/ich', { frist: 8000, trotzWechsel: true }).then(i => {
      ichMerken(i)
      // Anderes Konto (z. B. in einem anderen Tab angemeldet): Daten und Katalogstand des vorigen nicht weiter nutzen
      setIch(alt => { if (alt && alt.id !== i.id) { anhalten(); schliessen(); setBereit(false); katalogVergessen().catch(() => {}) } return i })
    }).catch(async e => {
      // Ohne Netz (oder zu langsam) mit dem zuletzt bekannten Konto weiter, die Daten liegen auf dem Gerät; abgelehnt (401) heißt abmelden.
      if (e.status === 0 && ichGemerkt()) return setIch({ ...ichGemerkt(), offline: true })
      if (e.status === 401) {
        // Sitzung auf dem Server beendet (abgelaufen, abgemeldet, deaktiviert): Daten auf dem Gerät löschen, außer noch nicht
        // übertragenen Änderungen (Korb, abgelehnte Zeilen; sie gehen nach der nächsten Anmeldung hinaus). ASVS 14.3.1.
        const alt = ichGemerkt()
        ichMerken(null)
        if (alt?.id) {
          try { await oeffnen(alt.id); if (await nurOffeneBehalten()) await entfernen(alt.id) } catch {}
        }
        await katalogVergessen().catch(() => {})
      }
      abgemeldet()
    })
  }
  useEffect(() => { laden(); const f = () => { setHash(location.hash.slice(1) || 'start'); if (!history.state?.ohneScroll) rollbereich().scrollTo(0, 0) }; addEventListener('hashchange', f); setHash(location.hash.slice(1) || 'start'); return () => removeEventListener('hashchange', f) }, []) // Hash nach dem Start abgleichen: ein Wechsel während des Ladens geht sonst verloren
  useEffect(() => {
    if (!ich || ich.passwort_aendern || ich.totp_einrichten) return
    let aktiv = true
    setSpeicherFehlt(false)
    oeffnen(ich.id).then(() => {
      if (!aktiv) return
      setBereit(true)
      starten()
      if (!ich.offline) vorbereiten().catch(() => {})
      // Daten auf dem Gerät vor dem Aufräumen des Browsers schützen (offene Änderungen ohne Netz)
      navigator.storage?.persisted?.().then(ja => ja || navigator.storage.persist()).catch(() => {})
    }).catch(() => { if (aktiv) { setSpeicherFehlt(true); setBereit(true) } })
    return () => { aktiv = false }
  }, [ich?.id, ich?.passwort_aendern, ich?.totp_einrichten])
  useEffect(() => {
    const f = () => { if (zustand.abgemeldet) laden() }
    status.addEventListener('status', f)
    // Kommt das Netz zurück, das Konto neu prüfen (Rolle, Sitzung) und den Katalog auffrischen.
    const online = () => { if (ich?.offline) laden().then(() => vorbereiten()).catch(() => {}); else if (ich) vorbereiten().catch(() => {}) }
    addEventListener('online', online)
    return () => { status.removeEventListener('status', f); removeEventListener('online', online) }
  }, [ich])
  useEffect(() => {
    const zu = (e) => { for (const m of document.querySelectorAll('details.menue[open]')) if (e.type === 'keydown' ? e.key === 'Escape' : !m.contains(e.target)) m.open = false }
    addEventListener('click', zu); addEventListener('keydown', zu)
    return () => { removeEventListener('click', zu); removeEventListener('keydown', zu) }
  }, [])
  const [seite, arg] = hash.split('/')
  if (ich === undefined) return <p class="schmal">{t('allgemein.laedt')}</p>
  if (!ich) return <Anmelden angemeldet={() => { history.replaceState(null, '', '/'); laden() }} />
  const pflichtAbmelden = <p class="aktionen"><button class="zweit" onClick={async () => { await serverAbmelden(); ichMerken(null); setIch(null) }}>{t('nav.abmelden')}</button></p>
  if (ich.passwort_aendern) return <main class="schmal"><Passwort ich={ich} fertig={laden} />{pflichtAbmelden}</main>
  if (ich.totp_einrichten) return <main class="schmal"><Einrichten ich={ich} pflicht fertig={laden} />{pflichtAbmelden}</main>
  const admin = ich.rolle === 'admin'
  const haupt = { start: 'nav.start', training: 'nav.training', ziele: 'nav.ziele', uebungen: 'nav.uebungen', geraete: 'nav.geraete', profil: 'nav.profil' }
  const menue = { auswertung: 'nav.auswertung', ausgeblendet: 'nav.ausgeblendet', konto: 'nav.konto', lizenzen: 'nav.lizenzen', ...(admin ? { pruefung: 'nav.pruefung', bestand: 'nav.bestand', katalog: 'nav.katalog', benutzer: 'nav.benutzer', verbindungen: 'nav.verbindungen', sicherungen: 'nav.sicherungen' } : {}) }
  const seiten = { ...haupt, ...menue, fachpruefung: 'nav.fachpruefung' }
  const einzel = seite === 'uebung' && /^UEB-\d{6}(-A\d+)?$/.test(arg || '')
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  const einheit = seite === 'einheit' && uuid.test(arg || '')
  const vorlage = seite === 'vorlage' && (arg === 'neu' || uuid.test(arg || ''))
  const test = seite === 'test'
  // Eigene Übungen: #eigene (Liste), #eigene/neu, #eigene/<id> (Ansicht), #eigene/<id>/bearbeiten
  const teile = hash.split('/')
  const eigene = seite === 'eigene' && (!arg || arg === 'neu' || uuid.test(arg)) && (teile.length < 3 || (teile[2] === 'bearbeiten' && uuid.test(arg)))
  const eigeneBearbeiten = eigene && (arg === 'neu' || teile[2] === 'bearbeiten')
  const pruefungId = seite === 'pruefung' && uuid.test(arg || '') ? arg : null
  const aktiv = einzel || eigene ? 'uebungen' : einheit || vorlage ? 'training' : test ? 'ziele' : seiten[seite] ? seite : 'start'
  const ohneTitel = einzel || einheit || vorlage || test || eigene
  // Farbwelt des Bereichs (CI, Bereichsfarben in stil.css): Heute, Training, Übungen, Fortschritt; alles andere Profil und Coach
  document.documentElement.dataset.bereich = { start: 'heute', training: 'training', uebungen: 'uebungen', ausgeblendet: 'uebungen', auswertung: 'fortschritt' }[aktiv] || 'profil'
  async function abmelden() {
    const offen = await unuebertragen().catch(() => 0)
    if (offen && !confirm(t('abgleich.abmelden_frage', { n: offen }))) return
    await serverAbmelden()
    anhalten()
    await entfernen(ich.id)
    await katalogVergessen().catch(() => {})
    ichMerken(null)
    setBereit(false)
    setIch(null)
  }
  // Auf dem Handy stehen Ziele und Profil unter „Mehr“ (Leiste unten mit fünf Einträgen), ab 900 px in der Kopfzeile.
  const schmalImMenue = ['ziele', 'profil']
  const menueOffen = Object.keys(menue).includes(aktiv) || schmalImMenue.includes(aktiv)
  const kurz = { geraete: 'nav.kurz.geraete' }
  return <>
    <header class="kopf">
      <a class="marke" href="#start"><svg class="k" viewBox="0 0 22 20" width="30" height="28" aria-hidden="true"><path fill="#B694FF" d="M0 0H7V7L14 0H22L13 9L22 20H12V18H10V16H8V14H6V12H4V20H0Z" /></svg><span>{t('app.titel')}</span></a>
      <nav class="hauptnav" aria-label={t('nav.haupt')}>
        {Object.entries(haupt).map(([k, v]) => <a key={k} href={'#' + k} class={schmalImMenue.includes(k) ? 'nur-breit' : undefined} aria-current={k === aktiv ? 'page' : undefined}>
          <Symbol name={k} /><span>{t(kurz[k] || v)}</span></a>)}
        <details class="menue" key={hash}>
          <summary aria-current={menueOffen ? 'page' : undefined}><Symbol name="mehr" /><span>{t('nav.mehr')}</span></summary>
          <div class="menue-liste">
            {schmalImMenue.map(k => <a key={k} href={'#' + k} class="nur-schmal" aria-current={k === aktiv ? 'page' : undefined}>{t(haupt[k])}</a>)}
            {Object.entries(menue).map(([k, v]) => <a key={k} href={'#' + k} aria-current={k === aktiv ? 'page' : undefined}>{t(v)}</a>)}
            <button class="zweit" onClick={abmelden}>{t('nav.abmelden')}</button>
          </div>
        </details></nav>
      <Abgleichsanzeige />
    </header>
    <main class={'inhalt' + (einzel ? ' breit' : '')}>
      {ich.offline && <p class="meldung hinweis-admin">{t('abgleich.offline_start')}</p>}
      {!ohneTitel && <p class="kicker">{aktiv === 'start' ? new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).replace(', ', ' · ') : t('kicker.' + ({ training: 'training', uebungen: 'uebungen', ausgeblendet: 'uebungen', auswertung: 'fortschritt', ziele: 'coach', profil: 'einstellungen', geraete: 'einstellungen', konto: 'einstellungen', lizenzen: 'einstellungen' }[aktiv] || 'verwaltung'))}</p>}
      {!ohneTitel && aktiv === 'uebungen' && <div class="titel-mit-link"><h1>{t(seiten[aktiv])}</h1><a class="textlink eigene-link" href="#eigene">{t('eigene.titel')}</a></div>}
      {!ohneTitel && aktiv !== 'uebungen' && <h1>{aktiv === 'start' ? t('start.gruss', { name: ich.anzeigename }) : t(seiten[aktiv])}</h1>}
      <SpeicherFehler />
      {!bereit ? <p>{t('allgemein.laedt')}</p> : speicherFehlt ? <p class="meldung fehler" role="alert">{t('allgemein.speicher_fehlt')}</p> : <>
        {aktiv === 'start' && <><TestEinstieg /><Coach ich={ich} /><p class="aktionen"><a class="knopf zweit" href="#training">{t('start.zu_training')}</a><a class="knopf zweit" href="#uebungen">{t('start.zu_uebungen')}</a></p></>}
        {aktiv === 'ziele' && !test && <Ziele />}
        {test && <Tests teile={teile.slice(1)} />}
        {einzel && <Uebung id={arg} ich={ich} />}
        {aktiv === 'uebungen' && !einzel && !eigene && <Uebungen />}
        {eigene && (eigeneBearbeiten ? <EigeneBearbeiten key={arg} id={arg} /> : arg ? <EigeneAnsicht key={arg} id={arg} ich={ich} /> : <EigeneListe />)}
        {aktiv === 'auswertung' && <Auswertung ich={ich} />}
        {aktiv === 'fachpruefung' && <Fachpruefung />}
        {aktiv === 'pruefung' && admin && <Pruefung id={pruefungId} />}
        {aktiv === 'training' && !einheit && !vorlage && <Training />}
        {einheit && <Einheit id={arg} />}
        {vorlage && <VorlageBearbeiten key={arg} id={arg} />}
        {aktiv === 'profil' && <Profil ich={ich} />}
        {aktiv === 'ausgeblendet' && <Ausgeblendet />}
        {aktiv === 'geraete' && <MeineGeraete />}
        {aktiv === 'bestand' && <Bestand />}
        {aktiv === 'katalog' && <KatalogVerwaltung />}
        {aktiv === 'konto' && <Konto ich={ich} neuLaden={laden} />}
        {aktiv === 'benutzer' && <Benutzer ich={ich} />}
        {aktiv === 'verbindungen' && admin && <Verbindungen />}
        {aktiv === 'lizenzen' && <Lizenzen />}
        {aktiv === 'sicherungen' && <Sicherungen />}
      </>}
    </main>
  </>
}

// Womit zuletzt bedient wurde: nach einem Tipp zeigt der Fokus keinen Ring um Knöpfe (stil.css, data-zeiger), mit der Tastatur schon
addEventListener('pointerdown', () => { document.documentElement.dataset.zeiger = '' }, true)
addEventListener('keydown', () => { delete document.documentElement.dataset.zeiger }, true)

if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))

render(<App />, document.getElementById('app'))
