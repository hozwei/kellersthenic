// Verbindungen zu anderen Apps (A8, nur für Admins): anlegen, Token einmal zeigen, ein- und ausschalten, Personen und
// Richtung wählen, Token erneuern, löschen, Protokoll ansehen. Ab Werk gibt es keine, und eine neue ist ausgeschaltet.
import { useEffect, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Auswahl, Feld, Hinweis, Meldung } from './teile.jsx'
import { Abschnitt, Blatt, Buehne, Posten, Seite, Zeilenwahl, fragen, melden, useEinmal } from './seite.jsx'
import { anzahl } from './worte.js'

const RICHTUNGEN = ['beide', 'lesen', 'schreiben'], LEER = { name: '', richtung: 'beide', benutzer: [] }
const zeit = (z) => (z ? new Date(z).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : t('verbindungen.nie'))
const Richtung = ({ wert, setzen }) => <Auswahl label={t('verbindungen.richtung')} wert={wert} setzen={setzen} optionen={RICHTUNGEN.map(r => [r, t('verbindungen.richtung.' + r)])} />
const Personen = ({ benutzer, gewaehlt, setzen }) => <Abschnitt titel={t('verbindungen.personen')}>
  {!benutzer.length && <p class="leise">{t('allgemein.laedt')}</p>}
  <Zeilenwahl art="checkbox" name="personen" legende={t('verbindungen.personen')} werte={benutzer.map(b => ({ wert: b.id, name: b.anzeigename, zusatz: b.name, an: gewaehlt.includes(b.id), daten: { 'data-person': b.name } }))}
    setzen={(id, an) => setzen(an ? [...gewaehlt, id] : gewaehlt.filter(x => x !== id))} /></Abschnitt>

function Protokoll({ v }) {
  const [liste, setListe] = useState(null), [offen, setOffen] = useState(false), [fehler, setFehler] = useState(null)
  // Beim Öffnen und nach jeder Änderung (die Seite lädt die Verbindung dann neu) frisch laden; ein Ladefehler ist kein leeres Protokoll.
  useEffect(() => { if (offen) api(`/verbindungen/${v.id}/protokoll`).then(l => { setListe(l); setFehler(null) }).catch(setFehler) }, [offen, v])
  return <details onToggle={ev => setOffen(ev.currentTarget.open)}><summary>{t('verbindungen.protokoll')}</summary><div class="auf-inhalt">
    <Meldung fehler={fehler} />
    {liste && !liste.length && <p class="leise">{t('verbindungen.protokoll_leer')}</p>}
    <ul class="eintraege">{liste?.slice(0, 50).map((p, i) => <li key={i}><span>{t('verbindungen.aktion.' + p.aktion.split('.')[1])}<small>{[zeit(p.zeit), p.ziel, p.wer, p.angaben.anzahl && anzahl('verbindungen.anzahl', p.angaben.anzahl)].filter(Boolean).join(' · ')}</small></span></li>)}</ul></div></details>
}

/** Eine Verbindung: Richtung und Personen gelten erst mit „Speichern“, alles andere sofort. */
function VerbindungBlatt({ v, benutzer, tun, laeuft, fehler, zu }) {
  const stand = { richtung: v.richtung, benutzer: v.benutzer.map(b => b.id) }
  const [w, setW] = useState(stand), offen = w.richtung !== stand.richtung || [...w.benutzer].sort().join() !== [...stand.benutzer].sort().join()
  const patch = (daten) => tun(() => api('/verbindungen/' + v.id, { methode: 'PATCH', daten }))
  const erneuern = async () => (await fragen({ titel: t('verbindungen.token_neu'), text: t('verbindungen.token_frage'), ja: t('verbindungen.token_ja') })) && tun(() => api(`/verbindungen/${v.id}/token`, { methode: 'POST' }))
  const loeschen = async () => (await fragen({ titel: t('verbindungen.loeschen_titel', { name: v.name }), text: t('verbindungen.loeschen_text'), ja: t('verbindungen.loeschen'), gefahr: true })) && tun(() => api('/verbindungen/' + v.id, { methode: 'DELETE' }))
  return <Blatt titel={v.name} zu={zu} fuss={(schliessen) => <><Meldung fehler={fehler} />{offen ? <button type="button" class="hauptknopf" data-sichern aria-busy={laeuft || undefined} onClick={async () => { if (await patch(w)) { melden(t('verbindungen.gespeichert')); schliessen() } }}>{t('verbindungen.speichern')}</button>
    : <button type="button" class="hauptknopf" onClick={schliessen}>{t('allgemein.fertig')}</button>}</>}>
    <label class="schalter"><input type="checkbox" data-aktiv checked={v.aktiv} disabled={laeuft} onChange={e => patch({ aktiv: e.currentTarget.checked })} /><span>{t('verbindungen.an')}<small>{t('verbindungen.letzter', { zeit: zeit(v.letzter_abgleich) })}</small></span></label>
    <Richtung wert={w.richtung} setzen={richtung => setW({ ...w, richtung })} />
    <Personen benutzer={benutzer} gewaehlt={w.benutzer} setzen={l => setW({ ...w, benutzer: l })} />
    <ul class="posten">
      <Posten tun={erneuern} titel={t('verbindungen.token_neu')} zusatz={v.token_anfang + '… · ' + (v.token_von ? t('verbindungen.token_von', { name: v.token_von }) : t('verbindungen.token_von_weg'))} data-token-neu />
      <Posten tun={loeschen} klasse="gefahr" symbol={null} titel={t('verbindungen.loeschen_knopf')} data-loeschen /></ul>
    <Protokoll v={v} />
  </Blatt>
}

export function Verbindungen() {
  const [liste, setListe] = useState(null), [benutzer, setBenutzer] = useState([]), [fehler, setFehler] = useState(null)
  const [token, setToken] = useState(null), [neu, setNeu] = useState(null), [welche, setWelche] = useState(null), [nurEiner, laeuft] = useEinmal()
  const laden = () => api('/verbindungen').then(setListe).catch(setFehler)
  useEffect(() => { laden(); api('/benutzer').then(l => setBenutzer(l.filter(b => b.aktiv))).catch(setFehler) }, [])
  /** Führt eine Änderung aus; liefert sie ein Token, wird es genau einmal gezeigt. */
  const tun = (fn) => nurEiner(async () => {
    setFehler(null)
    try { const r = await fn(); if (r?.token) { setWelche(null); setNeu(null); setToken({ name: r.verbindung.name, wert: r.token }) } await laden(); return true } catch (e) { setFehler(e); return false }
  })
  const anlegen = (ev) => { ev.preventDefault(); tun(() => api('/verbindungen', { methode: 'POST', daten: { ...neu, name: neu.name.trim() } })) }
  const kopieren = () => navigator.clipboard?.writeText(token.wert).then(() => melden(t('verbindungen.kopiert'))).catch(() => {})
  const v = liste?.find(x => x.id === welche), aktiv = liste?.filter(x => x.aktiv).length
  return <Seite titel={t('nav.verbindungen')} zurueck="mehr">
    <Buehne><h1 class="ansage">{!liste ? t('allgemein.laedt') : !liste.length ? t('verbindungen.leer') : anzahl('verbindungen.aktive', aktiv)}</h1><p class="leise buehne-text">{t('verbindungen.hinweis')}</p></Buehne>
    <div class="weiteres">
      {!neu && !v && <Meldung fehler={fehler} />}
      {liste?.length > 0 && <ul class="posten">{liste.map(x => <Posten key={x.id} tun={() => { setFehler(null); setWelche(x.id) }} titel={x.name} data-verbindung={x.name}
        zusatz={[t(x.aktiv ? 'verbindungen.an' : 'verbindungen.aus'), t('verbindungen.richtung.' + x.richtung), t('verbindungen.fuer', { namen: x.benutzer.map(b => b.anzeigename).join(', ') || t('verbindungen.niemand') })].join(' · ')} />)}</ul>}
      <p class="leise">{t('verbindungen.hinweis_genau')}</p><p class="leise klein">{t('verbindungen.doku')}</p></div>
    <div class="daumen"><button type="button" class="hauptknopf" data-neu onClick={() => { setFehler(null); setNeu(LEER) }}>{t('verbindungen.neu')}</button></div>
    {neu && <Blatt titel={t('verbindungen.neu')} zu={() => setNeu(null)} fuss={<><Meldung fehler={fehler} /><button class="hauptknopf" form="verbindung-neu" aria-busy={laeuft || undefined}>{t('verbindungen.anlegen')}</button></>}>
      <form id="verbindung-neu" onSubmit={anlegen} class="gruppe-eng">
        <Feld label={t('verbindungen.name')} value={neu.name} maxLength={80} onInput={e => setNeu({ ...neu, name: e.currentTarget.value })} required />
        <Richtung wert={neu.richtung} setzen={richtung => setNeu({ ...neu, richtung })} />
        <Personen benutzer={benutzer} gewaehlt={neu.benutzer} setzen={l => setNeu({ ...neu, benutzer: l })} />
        <p class="leise klein">{t('verbindungen.aus_hinweis')}</p></form></Blatt>}
    {v && <VerbindungBlatt key={v.id} v={v} benutzer={benutzer} tun={tun} laeuft={laeuft} fehler={fehler} zu={() => setWelche(null)} />}
    {token && <Blatt bleibt titel={t('verbindungen.token_titel', { name: token.name })} zu={() => setToken(null)} fuss={(schliessen) => <><button type="button" class="hauptknopf" onClick={kopieren}>{t('verbindungen.kopieren')}</button><button type="button" class="stillknopf" onClick={schliessen}>{t('allgemein.fertig')}</button></>}>
      <code class="codetext" data-token>{token.wert}</code><p class="leise">{t('verbindungen.token_einmal')}</p></Blatt>}
  </Seite>
}

/** Im Profil: welche eingeschalteten Verbindungen die eigenen Daten lesen oder schreiben. */
export function MeineVerbindungen() {
  const [liste, setListe] = useState(null)
  useEffect(() => { api('/ich/verbindungen').then(setListe).catch(() => setListe(null)) }, [])
  if (!liste?.length) return null
  return <div data-meine-verbindungen><Hinweis>{t('verbindungen.meine', { namen: liste.map(v => `${v.name} (${t('verbindungen.richtung.' + v.richtung)})`).join(', ') })}</Hinweis></div>
}
