// Auswertung (Anforderungen A7, A10): Rückblick und Verlaufskurven aus den Daten auf dem Gerät (auch ohne Netz) und der
// Export als CSV (ZIP) oder PDF vom Server. Körperdaten erscheinen in Kurven und PDF nur auf Wunsch (07_Jahresrueckblick).
import { useEffect, useMemo, useState } from 'preact/hooks'
import { api, ApiFehler } from './api.js'
import { t } from './sprache.js'
import { Meldung } from './teile.jsx'
import { Kurve } from './kurven.jsx'
import { useZeilen } from './training.jsx'
import { messReihen, rueckblickDaten, testReihen, uebungsReihen } from '../../gemeinsam/auswertung.js'
import { datumPlus, lokal } from '../../gemeinsam/coach/zeit.js'

const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin' } catch { return 'Europe/Berlin' } }
const TABELLEN = ['einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'test_ergebnis', 'messwert', 'ziel', 'sporttag']

/** Zeilen der Auswertung aus IndexedDB, aktuell bei jeder Änderung. */
function useDaten() {
  const z = Object.fromEntries(TABELLEN.map(tab => [tab, useZeilen(tab)]))
  return useMemo(() => (TABELLEN.every(tab => z[tab]) ? Object.fromEntries(TABELLEN.map(tab => [tab, z[tab].map(r => ({ id: r.id, daten: r.daten }))])) : null), TABELLEN.map(tab => z[tab]))
}

/** Reihe einer Übung als Kurve: Wiederholungen je Termin (sonst Dauer), dazu die höchste Last, falls erfasst. */
function uebungsKurven(r) {
  const k = []
  const wdh = r.punkte.filter(p => p.wdh !== null)
  if (wdh.length) k.push({ titel: t('auswertung.wdh_je_termin'), einheit: t('auswertung.wdh'), reihen: [{ name: r.name, punkte: wdh.map(p => ({ zeit: p.zeit, wert: p.wdh })) }] })
  else {
    const dauer = r.punkte.filter(p => p.dauer_s !== null)
    if (dauer.length) k.push({ titel: t('auswertung.dauer_je_termin'), einheit: 's', reihen: [{ name: r.name, punkte: dauer.map(p => ({ zeit: p.zeit, wert: p.dauer_s })) }] })
  }
  const last = r.punkte.filter(p => p.last_max !== null)
  if (last.length > 1) k.push({ titel: t('auswertung.last_je_termin'), einheit: 'kg', reihen: [{ name: r.name, punkte: last.map(p => ({ zeit: p.zeit, wert: p.last_max })) }] })
  return k
}

/** „Mein Verlauf“ auf der Seite einer Übung (Katalog oder eigene). */
export function MeinVerlauf({ quelle, uebungId }) {
  const z = useDaten()
  const r = useMemo(() => (z ? uebungsReihen(z, { zone: zone() }).find(x => x.quelle === quelle && x.uebung_id === uebungId) : null), [z, quelle, uebungId])
  if (!z || !r) return null
  return <section class="karte">
    <h3>{t('auswertung.mein_verlauf')}</h3>
    <p class="leise">{t('auswertung.termine', { n: r.punkte.length })}</p>
    {r.punkte.length > 1 ? uebungsKurven(r).map((k, i) => <Kurve key={i} {...k} />) : <p class="leise">{t('auswertung.erst_ein_termin')}</p>}
  </section>
}

const TEST = (x) => t('auswertung.test.' + x.replace(/^zusatz_.*/, 'zusatz'), { karte: x.slice(7) })
const BEREICHE = ['profil', 'training', 'fortschritt', 'tests', 'ziele', 'eigene']

function Export({ ich }) {
  const jahr = new Date().getFullYear()
  const [von, setVon] = useState(`${jahr}-01-01`)
  const [bis, setBis] = useState('')
  const [bereiche, setBereiche] = useState(BEREICHE)
  const [koerper, setKoerper] = useState(false)
  const [benutzer, setBenutzer] = useState('')
  const [liste, setListe] = useState([])
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState(null)
  useEffect(() => { if (ich.rolle === 'admin') api('/benutzer').then(setListe).catch(() => {}) }, [])
  const p = (art) => {
    const q = new URLSearchParams({ zone: zone() })
    if (von) q.set('von', von)
    if (bis) q.set('bis', bis)
    if (benutzer) q.set('benutzer', benutzer)
    q.set('bereiche', bereiche.join(','))
    if (art === 'pdf') q.set('koerperdaten', koerper ? 'ja' : 'nein')
    return `/api/v1/export/${art}?` + q
  }
  const falsch = von && bis && von > bis
  const csvAus = falsch || !bereiche.length, pdfAus = falsch || benutzer === 'alle' || !bereiche.length
  // Erst holen, dann speichern: Lehnt der Server ab (zu groß, zu viele Exporte, ungültiger Zeitraum), erscheint seine
  // Meldung, statt dass die Fehlerantwort als Datei gespeichert wird.
  async function laden(ev, art, aus) {
    ev.preventDefault()
    if (aus || laeuft) return
    setFehler(null); setLaeuft(true)
    try {
      let r
      try { r = await fetch(p(art), { credentials: 'same-origin' }) } catch { throw new ApiFehler(0, {}) }
      if (!r.ok) { const j = await r.json().catch(() => null); throw new ApiFehler(r.status, { fehler: j?.fehler, meldung: j?.meldung || t('auswertung.export_fehler') }) }
      const datei = URL.createObjectURL(await r.blob())
      const a = document.createElement('a')
      a.href = datei
      a.download = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || 'kellersthenic.' + (art === 'csv' ? 'zip' : 'pdf')
      document.body.append(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(datei), 60_000)
    } catch (e) { setFehler(e instanceof ApiFehler ? e : new ApiFehler(500, { meldung: t('auswertung.export_fehler') })) } finally { setLaeuft(false) }
  }
  return <section class="karte">
    <h2>{t('auswertung.export')}</h2>
    <p class="leise">{t('auswertung.export_hinweis')}</p>
    <div class="raster">
      <label class="feld"><span>{t('auswertung.von')}</span><input type="date" value={von} max={bis || undefined} onInput={e => setVon(e.currentTarget.value)} /></label>
      <label class="feld"><span>{t('auswertung.bis')}</span><input type="date" value={bis} min={von || undefined} onInput={e => setBis(e.currentTarget.value)} /></label>
      {ich.rolle === 'admin' && <label class="feld"><span>{t('auswertung.person')}</span><select value={benutzer} onChange={e => setBenutzer(e.currentTarget.value)}>
        <option value="">{t('auswertung.ich_selbst')}</option>{liste.filter(b => b.id !== ich.id).map(b => <option key={b.id} value={b.id}>{b.anzeigename}</option>)}
        <option value="alle">{t('auswertung.alle_personen')}</option></select></label>}
    </div>
    {falsch && <p class="meldung fehler">{t('auswertung.zeitraum_falsch')}</p>}
    <fieldset class="gruppe"><legend>{t('auswertung.bereiche')}</legend>
      <div class="raster">{BEREICHE.map(b => <label key={b} class="schalter"><input type="checkbox" checked={bereiche.includes(b)}
        onChange={e => setBereiche(e.currentTarget.checked ? BEREICHE.filter(x => x === b || bereiche.includes(x)) : bereiche.filter(x => x !== b))} /><span>{t('auswertung.bereich.' + b)}</span></label>)}</div>
    </fieldset>
    <label class="schalter"><input type="checkbox" checked={koerper} onChange={e => setKoerper(e.currentTarget.checked)} /><span>{t('auswertung.koerper_pdf')}</span></label>
    <div class="aktionen">
      <a class={'knopf los klein' + (csvAus || laeuft ? ' aus' : '')} href={csvAus ? undefined : p('csv')} download aria-disabled={csvAus || laeuft} onClick={ev => laden(ev, 'csv', csvAus)}>{t('auswertung.csv')}</a>
      <a class={'knopf zweit klein' + (pdfAus || laeuft ? ' aus' : '')} href={pdfAus ? undefined : p('pdf')} download aria-disabled={pdfAus || laeuft} onClick={ev => laden(ev, 'pdf', pdfAus)}>{t('auswertung.pdf')}</a>
    </div>
    {laeuft && <p class="leise klein" role="status">{t('auswertung.export_laeuft')}</p>}
    <Meldung fehler={fehler} />
    {benutzer === 'alle' && <p class="leise klein">{t('auswertung.pdf_nur_einzeln')}</p>}
    {ich.offline && <p class="leise klein">{t('auswertung.export_netz')}</p>}
  </section>
}

export function Auswertung({ ich }) {
  const z = useDaten()
  const jahr = new Date().getFullYear()
  const [zeitraum, setZeitraum] = useState('jahr')
  const [koerper, setKoerper] = useState(false)
  const [wahl, setWahl] = useState('')
  const grenzen = zeitraum === 'jahr' ? { von: `${jahr}-01-01`, bis: null } : zeitraum === '90' ? { von: datumPlus(lokal(Date.now(), zone()).datum, -90), bis: null } : { von: null, bis: null }
  const d = useMemo(() => {
    if (!z) return null
    const o = { zone: zone(), ...grenzen }
    return { r: rueckblickDaten(z, o), tests: testReihen(z, o), uebungen: uebungsReihen(z, o), mess: messReihen(z, o) }
  }, [z, zeitraum])
  if (!d) return <p>{t('allgemein.laedt')}</p>
  const jeTest = new Map()
  for (const x of d.tests) { if (!jeTest.has(x.test)) jeTest.set(x.test, []); jeTest.get(x.test).push(x) }
  const mehrfach = d.uebungen.filter(u => u.punkte.length > 1)
  const gewaehlt = mehrfach.find(u => u.schluessel === wahl) || mehrfach[0]
  const r = d.r
  return <>
    <label class="feld schmal-feld"><span>{t('auswertung.zeitraum')}</span><select value={zeitraum} onChange={e => setZeitraum(e.currentTarget.value)}>
      <option value="jahr">{t('auswertung.dieses_jahr', { jahr })}</option><option value="90">{t('auswertung.letzte_90')}</option><option value="alles">{t('auswertung.alles')}</option></select></label>
    <section class="karte">
      <h2>{t('auswertung.rueckblick')}</h2>
      <div class="kacheln">{[['einheiten', r.einheiten], ['trainingstage', r.trainingstage], ['uebungen', r.uebungen_bestaetigt], ['saetze', r.saetze], ['bouldertage', r.bouldertage]].map(([k, v]) =>
        <div key={k} class="kachel"><strong>{v}</strong><span>{t('auswertung.kachel.' + k)}</span></div>)}</div>
      {r.erreichte_ziele.length > 0 && <><h3>{t('auswertung.gelungen')}</h3><ul>{r.erreichte_ziele.map(g => <li key={g.id}>{t('auswertung.ziel_erreicht', { ziel: g.text || t('ziel.art.' + g.art), am: new Date(g.am).toLocaleDateString('de-DE') })}</li>)}</ul></>}
      {r.tests.length > 0 && <><h3>{t('auswertung.veraendert')}</h3><ul>{r.tests.map(x => <li key={x.test + x.seite}>{TEST(x.test)}{x.seite ? ' ' + t('auswertung.seite.' + x.seite) : ''}: {x.letzter
        ? t('auswertung.test_von_bis', { a: String(x.erster.wert).replace('.', ','), b: String(x.letzter.wert).replace('.', ','), einheit: x.einheit || '', d: (x.veraenderung > 0 ? '+' : '') + String(Math.round(x.veraenderung * 100) / 100).replace('.', ',') })
        : t('auswertung.test_einmal', { a: String(x.erster.wert).replace('.', ','), einheit: x.einheit || '', am: new Date(x.erster.zeit).toLocaleDateString('de-DE') })}</li>)}</ul></>}
      {!r.einheiten && !r.tests.length && <p class="leise">{t('auswertung.leer')}</p>}
    </section>
    <section class="karte">
      <h2>{t('auswertung.kurven')}</h2>
      {[...jeTest].filter(([, l]) => l.some(x => x.punkte.length > 1)).map(([test, l]) => <Kurve key={test} titel={TEST(test)} einheit={l[0].einheit}
        reihen={l.slice(0, 2).map(x => ({ name: x.seite ? t('auswertung.seite.' + x.seite) : TEST(test), punkte: x.punkte }))} />)}
      {mehrfach.length > 0 && <>
        <label class="feld"><span>{t('auswertung.uebung')}</span><select value={gewaehlt.schluessel} onChange={e => setWahl(e.currentTarget.value)}>
          {mehrfach.map(u => <option key={u.schluessel} value={u.schluessel}>{u.name} ({u.punkte.length})</option>)}</select></label>
        {uebungsKurven(gewaehlt).map((k, i) => <Kurve key={gewaehlt.schluessel + i} {...k} titel={gewaehlt.name + ' · ' + k.titel} />)}
      </>}
      <label class="schalter"><input type="checkbox" checked={koerper} onChange={e => setKoerper(e.currentTarget.checked)} /><span>{t('auswertung.koerper_zeigen')}</span></label>
      {koerper && d.mess.filter(m => m.punkte.length > 1).map(m => <Kurve key={m.art} titel={t('messwert.art.' + m.art)} einheit={m.einheit} reihen={[{ name: m.art, punkte: m.punkte }]} />)}
      {!mehrfach.length && ![...jeTest].some(([, l]) => l.some(x => x.punkte.length > 1)) && !(koerper && d.mess.some(m => m.punkte.length > 1)) && <p class="leise">{t('auswertung.keine_kurven')}</p>}
    </section>
    <Export ich={ich} />
  </>
}
