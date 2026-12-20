// Verbindungen zu anderen Apps (A8, nur für Admins): anlegen, Token einmal zeigen, ein- und ausschalten, Personen und
// Richtung wählen, Token erneuern, löschen, Protokoll ansehen. Ab Werk gibt es keine, und eine neue ist ausgeschaltet.
import { useEffect, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Auswahl, Feld, Meldung } from './teile.jsx'

const RICHTUNGEN = ['beide', 'lesen', 'schreiben']
const zeit = (z) => (z ? new Date(z).toLocaleString('de-DE') : t('verbindungen.nie'))

function Personen({ benutzer, gewaehlt, setzen }) {
  return <fieldset class="personen"><legend>{t('verbindungen.personen')}</legend><div class="raster">
    {!benutzer.length && <p class="leise">{t('allgemein.laedt')}</p>}
    {benutzer.map(b => <label key={b.id} class="schalter"><input type="checkbox" data-person={b.name} checked={gewaehlt.includes(b.id)}
      onChange={e => setzen(e.currentTarget.checked ? [...gewaehlt, b.id] : gewaehlt.filter(x => x !== b.id))} /><span>{b.anzeigename} <span class="leise">{b.name}</span></span></label>)}</div>
  </fieldset>
}

function Protokoll({ v }) {
  const [liste, setListe] = useState(null)
  const offen = (ev) => { if (ev.currentTarget.open && !liste) api(`/verbindungen/${v.id}/protokoll`).then(setListe).catch(() => setListe([])) }
  return <details onToggle={offen}><summary>{t('verbindungen.protokoll')}</summary>
    {liste && !liste.length && <p class="leise">{t('verbindungen.protokoll_leer')}</p>}
    <ul class="leise">{liste?.slice(0, 50).map((p, i) => <li key={i}>{zeit(p.zeit)} · {t('verbindungen.aktion.' + p.aktion.split('.')[1])}
      {p.ziel ? ' · ' + p.ziel : ''}{p.wer ? ' · ' + p.wer : ''}{p.angaben.anzahl ? ' · ' + t('verbindungen.anzahl', { n: p.angaben.anzahl }) : ''}</li>)}</ul>
  </details>
}

function Eintrag({ v, benutzer, tun }) {
  const [bearbeiten, setBearbeiten] = useState(false)
  const [w, setW] = useState({ richtung: v.richtung, benutzer: v.benutzer.map(b => b.id) })
  const sichern = () => tun(() => api('/verbindungen/' + v.id, { methode: 'PATCH', daten: w })).then(() => setBearbeiten(false))
  return <li class="karte" data-verbindung={v.name}>
    <div><strong>{v.name}</strong> <span class="leise">{v.token_anfang}…</span></div>
    <div class="marken">
      <span class={'marke-klein' + (v.aktiv ? '' : ' warn')}>{t(v.aktiv ? 'verbindungen.an' : 'verbindungen.aus')}</span>
      <span class="marke-klein">{t('verbindungen.richtung.' + v.richtung)}</span>
    </div>
    <p class="leise">{t('verbindungen.fuer', { namen: v.benutzer.map(b => b.anzeigename).join(', ') || t('verbindungen.niemand') })} · {t('verbindungen.letzter', { zeit: zeit(v.letzter_abgleich) })}</p>
    {bearbeiten && <div>
      <Auswahl label={t('verbindungen.richtung')} wert={w.richtung} setzen={r => setW({ ...w, richtung: r })} optionen={RICHTUNGEN.map(r => [r, t('verbindungen.richtung.' + r)])} />
      <Personen benutzer={benutzer} gewaehlt={w.benutzer} setzen={b => setW({ ...w, benutzer: b })} />
      <p class="aktionen"><button class="los" onClick={sichern}>{t('verbindungen.speichern')}</button><button class="zweit" onClick={() => setBearbeiten(false)}>{t('allgemein.abbrechen')}</button></p>
    </div>}
    <div class="aktionen">
      <button class="zweit" onClick={() => tun(() => api('/verbindungen/' + v.id, { methode: 'PATCH', daten: { aktiv: !v.aktiv } }))}>{t(v.aktiv ? 'verbindungen.ausschalten' : 'verbindungen.einschalten')}</button>
      {!bearbeiten && <button class="zweit" onClick={() => setBearbeiten(true)}>{t('verbindungen.bearbeiten')}</button>}
      <button class="zweit" onClick={() => confirm(t('verbindungen.token_frage')) && tun(() => api(`/verbindungen/${v.id}/token`, { methode: 'POST' }), true)}>{t('verbindungen.token_neu')}</button>
      <button class="entfernen" onClick={() => confirm(t('verbindungen.loeschen_frage', { name: v.name })) && tun(() => api('/verbindungen/' + v.id, { methode: 'DELETE' }))}>{t('verbindungen.loeschen')}</button>
    </div>
    <Protokoll v={v} />
  </li>
}

export function Verbindungen() {
  const [liste, setListe] = useState(null)
  const [benutzer, setBenutzer] = useState([])
  const [fehler, setFehler] = useState(null)
  const [token, setToken] = useState(null)
  const [neu, setNeu] = useState({ name: '', richtung: 'beide', benutzer: [] })
  const laden = () => api('/verbindungen').then(setListe).catch(setFehler)
  useEffect(() => { laden(); api('/benutzer').then(l => setBenutzer(l.filter(b => b.aktiv))).catch(setFehler) }, [])
  /** Führt eine Änderung aus; liefert sie ein Token, wird es genau einmal gezeigt. */
  async function tun(fn, mitToken = false) {
    setFehler(null); setToken(null)
    try { const r = await fn(); if (mitToken || r?.token) setToken({ name: r.verbindung.name, wert: r.token }); await laden() } catch (e) { setFehler(e) }
  }
  const anlegen = (ev) => { ev.preventDefault(); tun(async () => { const r = await api('/verbindungen', { methode: 'POST', daten: { ...neu, name: neu.name.trim() } }); setNeu({ name: '', richtung: 'beide', benutzer: [] }); return r }) }
  const kopieren = () => navigator.clipboard?.writeText(token.wert).catch(() => {})
  return <>
    <p class="leise">{t('verbindungen.hinweis')}</p>
    <Meldung fehler={fehler} />
    {token && <div class="meldung ok" role="status" data-token>
      <p>{t('verbindungen.token_einmal', { name: token.name })}</p>
      <p><code class="token">{token.wert}</code></p>
      <p class="aktionen"><button class="zweit" onClick={kopieren}>{t('verbindungen.kopieren')}</button><button class="zweit" onClick={() => setToken(null)}>{t('verbindungen.token_weg')}</button></p>
    </div>}
    {liste && !liste.length && <p>{t('verbindungen.leer')}</p>}
    <ul class="liste">{liste?.map(v => <Eintrag key={v.id + v.richtung + v.benutzer.length} v={v} benutzer={benutzer} tun={tun} />)}</ul>
    <form onSubmit={anlegen} class="karte">
      <h2>{t('verbindungen.neu')}</h2>
      <Feld label={t('verbindungen.name')} value={neu.name} maxLength={80} onInput={e => setNeu({ ...neu, name: e.currentTarget.value })} required />
      <Auswahl label={t('verbindungen.richtung')} wert={neu.richtung} setzen={r => setNeu({ ...neu, richtung: r })} optionen={RICHTUNGEN.map(r => [r, t('verbindungen.richtung.' + r)])} />
      <Personen benutzer={benutzer} gewaehlt={neu.benutzer} setzen={b => setNeu({ ...neu, benutzer: b })} />
      <p class="leise">{t('verbindungen.aus_hinweis')}</p>
      <button class="los">{t('verbindungen.anlegen')}</button>
    </form>
    <p class="leise">{t('verbindungen.doku')}</p>
  </>
}

/** Im Profil: welche eingeschalteten Verbindungen die eigenen Daten lesen oder schreiben. */
export function MeineVerbindungen() {
  const [liste, setListe] = useState(null)
  useEffect(() => { api('/ich/verbindungen').then(setListe).catch(() => setListe(null)) }, [])
  if (!liste?.length) return null
  return <p class="meldung hinweis-admin" data-meine-verbindungen>{t('verbindungen.meine', { namen: liste.map(v => `${v.name} (${t('verbindungen.richtung.' + v.richtung)})`).join(', ') })}</p>
}
