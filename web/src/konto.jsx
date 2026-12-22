// Konto: Passwort, zweiter Faktor, angemeldete Geräte. Die Pflichtseiten nach der ersten Anmeldung nutzen dieselben Schritte.
import { useEffect, useState } from 'preact/hooks'
import { api, ApiFehler } from './api.js'
import { t } from './sprache.js'
import { Feld, Hinweis, Meldung } from './teile.jsx'
import { Abschnitt, Buehne, Posten, Schritt, Seite, ansage, melden } from './seite.jsx'
import { KontoFaktor } from './zweiterfaktor.jsx'

/** Eigenes Passwort. alt: das eben eingegebene Einmalpasswort (nur im Speicher), dann fragt die Pflichtseite nicht noch einmal danach. */
export function Passwort({ ich, fertig, pflicht, alt: vorher = '', zu, abmelden }) {
  const [alt, setAlt] = useState(vorher)
  const [ohneAlt] = useState(!!vorher)
  const [neu, setNeu] = useState('')
  const [wdh, setWdh] = useState('')
  const [fehler, setFehler] = useState(null)
  const [laeuft, setLaeuft] = useState(false)
  async function senden(ev) {
    ev.preventDefault()
    if (laeuft) return
    setFehler(null)
    if (neu !== wdh) return setFehler(new ApiFehler(400, { meldung: t('passwort.ungleich') }))
    setLaeuft(true)
    try {
      await api('/ich/passwort', { methode: 'POST', daten: { alt, neu } })
      if (!pflicht) melden(t('passwort.gespeichert'))
      fertig()
    } catch (e) { setFehler(e) } finally { setLaeuft(false) }
  }
  return <Schritt pflicht={pflicht} titel={t(pflicht ? 'passwort.titel' : 'passwort.aendern')} zu={zu} abmelden={abmelden}
    fuss={<><Meldung fehler={fehler} /><button class="hauptknopf" form="passwort" aria-busy={laeuft || undefined}>{t('passwort.speichern')}</button></>}>
    <form id="passwort" onSubmit={senden} class="gruppe-eng">
      <p class="leise">{t('passwort.hinweis')}</p>
      <input type="text" autocomplete="username" value={ich.name} hidden readOnly />
      {!(ohneAlt && !fehler) && <Feld label={t('passwort.alt')} type="password" value={alt} onInput={e => setAlt(e.currentTarget.value)} autocomplete="current-password" required />}
      <Feld label={t('passwort.neu')} type="password" value={neu} onInput={e => setNeu(e.currentTarget.value)} autocomplete="new-password" minLength={10} required />
      <Feld label={t('passwort.wiederholen')} type="password" value={wdh} onInput={e => setWdh(e.currentTarget.value)} autocomplete="new-password" required />
    </form>
  </Schritt>
}

/** Kurzer Name eines Geräts aus dem User-Agent (nur zur Anzeige). */
function geraetName(ua) {
  if (!ua) return t('sitzungen.unbekannt')
  const system = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\/|FxiOS\//.test(ua) ? 'Firefox' : /Chrome\/|CriOS\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ''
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
  return <Abschnitt titel={t('sitzungen.titel')} unter={t('sitzungen.hinweis')}>
    <Meldung fehler={fehler} />
    <ul class="eintraege">{liste && [...liste].sort((a, b) => Number(b.aktuell) - Number(a.aktuell)).map(s => <li key={s.id}>
      <span>{geraetName(s.geraet)}<small>{s.aktuell ? t('sitzungen.dieses') : t('sitzungen.zuletzt', { zeit: zeit(s.zuletzt_am) })} · {t('sitzungen.art.' + s.art)}</small></span>
      {!s.aktuell && <button type="button" class="nebenknopf" onClick={() => tun(() => api('/ich/sitzungen/' + s.id, { methode: 'DELETE' }))}>{t('sitzungen.beenden')}</button>}
    </li>)}</ul>
    {liste?.some(s => !s.aktuell) && <button type="button" class="nebenknopf" onClick={() => tun(() => api('/ich/sitzungen/andere-beenden', { methode: 'POST' }))}>{t('sitzungen.andere')}</button>}
  </Abschnitt>
}

export function Konto({ ich, neuLaden }) {
  const [blatt, setBlatt] = useState(null)
  return <Seite titel={t('nav.konto')} zurueck="mehr">
    <Buehne><p class="frage">{t('konto.angemeldet')}</p><h1 class={ansage(ich.anzeigename)}>{ich.anzeigename}</h1><p class="leise buehne-fuss">{ich.name} · {t('konto.rolle.' + ich.rolle)}</p></Buehne>
    <div class="weiteres weiteres-zwei">
      {ich.lokal && <Abschnitt titel={t('konto.anmeldung')}><KontoFaktor ich={ich} neuLaden={neuLaden}>
        <Posten titel={t('passwort.aendern')} tun={() => setBlatt('passwort')} /></KontoFaktor></Abschnitt>}
      <Sitzungen />
      <Hinweis>{t('konto.sichtbar')}</Hinweis>
      <ul class="posten"><Posten titel={t('nav.abmelden')} symbol={null} tun={ich.abmelden} /></ul>
    </div>
    {blatt === 'passwort' && <Passwort ich={ich} zu={() => setBlatt(null)} fertig={() => { setBlatt(null); neuLaden() }} />}
  </Seite>
}
