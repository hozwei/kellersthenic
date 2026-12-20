// Freiwilliges Profil und Messwerte (Gewicht, Umfänge …) als eigene Verläufe; auch ohne Netz, abgeglichen über speicher.js.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Feld, Meldung } from './teile.jsx'
import { speichern, uuid7 } from './speicher.js'
import { begriffeLesen, indexLesen } from './offline.js'
import { useWert, useZeilen } from './training.jsx'
import { Kurve } from './kurven.jsx'
import { MeineVerbindungen } from './verbindungen.jsx'

const LEER = { geburtsjahr: null, groesse_cm: null, erfahrung: null, bouldern: null, einschraenkungen: [], beschwerden: [], auflagen: [], notiz: null }
const zahl = (v) => (v === '' || Number.isNaN(Number(v)) ? null : Number(v))
const komma = (v) => String(v).replace('.', ',')
/** Heutiges Datum in Ortszeit als JJJJ-MM-TT (toISOString wäre UTC und nach Mitternacht noch gestern). */
const heuteLokal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

const formular = (zeile) => ({ ...LEER, ...(zeile?.daten || {}) })
/** Stand, auf dem das Formular aufbaut: Daten (daran erkennt es ungespeicherte Eingaben) und Version für den Abgleich. */
const stand = (zeile, daten = formular(zeile)) => ({ daten, version: zeile?.version ?? 0, fremd: zeile ? zeile.fremd || 0 : null })

function ProfilFormular({ ich, zeile }) {
  const [w, setW] = useState(() => formular(zeile))
  const [basis, setBasis] = useState(() => stand(zeile))
  const ungespeichert = JSON.stringify(w) !== JSON.stringify(basis.daten)
  // Neue Fassung (Abgleich, eigenes Speichern bestätigt): übernehmen, solange nichts Ungespeichertes im Formular steht. Sonst
  // bleiben die Eingaben; das Speichern baut auf dem alten Stand auf, und der Server legt die andere Fassung als Konflikt ab.
  useEffect(() => { if (!ungespeichert) { setW(formular(zeile)); setBasis(stand(zeile)) } }, [zeile?.version, zeile?.fremd])
  const [ok, setOk] = useState(null)
  const [muskeln, setMuskeln] = useState([])
  const b = useWert(begriffeLesen)
  useEffect(() => { setMuskeln(b ? Object.entries(b.muskeln).sort((x, y) => x[1].localeCompare(y[1], 'de')) : []) }, [b])
  const jahr = new Date().getFullYear()
  async function sichern(ev) {
    ev.preventDefault()
    const daten = { ...w, geburtsjahr: w.geburtsjahr ? Math.round(w.geburtsjahr) : null, notiz: w.notiz?.trim() || null }
    if (daten.geburtsjahr !== null && (daten.geburtsjahr < 1900 || daten.geburtsjahr > jahr)) daten.geburtsjahr = null
    if (daten.groesse_cm !== null && (daten.groesse_cm < 50 || daten.groesse_cm > 250)) daten.groesse_cm = null
    const z = await speichern('profil', ich.id, daten, { basis: { version: basis.version, fremd: basis.fremd } })
    setW(daten)
    setBasis(stand(z, daten))
    setOk(t('profil.gespeichert'))
  }
  const schalten = (m, an, feld = 'einschraenkungen') => setW({ ...w, [feld]: an ? [...w[feld], m].sort() : w[feld].filter(x => x !== m) })
  const beschwerden = b?.beschwerden ? Object.entries(b.beschwerden) : []
  return <form class="karte" onSubmit={sichern}>
    <p class="leise">{t('profil.freiwillig')}</p>
    <div class="raster">
      <Feld label={t('profil.geburtsjahr')} type="number" inputmode="numeric" min="1900" max={jahr} value={w.geburtsjahr ?? ''} onInput={e => setW({ ...w, geburtsjahr: zahl(e.currentTarget.value) })} />
      <Feld label={t('profil.groesse')} type="number" inputmode="decimal" step="0.5" min="50" max="250" value={w.groesse_cm ?? ''} onInput={e => setW({ ...w, groesse_cm: zahl(e.currentTarget.value) })} />
      <label class="feld"><span>{t('profil.erfahrung')}</span>
        <select value={w.erfahrung ?? ''} onChange={e => setW({ ...w, erfahrung: e.currentTarget.value || null })}>
          <option value="">{t('profil.keine_angabe')}</option>
          {['neu', 'etwas', 'regelmaessig', 'erfahren'].map(x => <option key={x} value={x}>{t('profil.erfahrung.' + x)}</option>)}
        </select></label>
      <label class="feld"><span>{t('profil.bouldern')}</span>
        <select value={w.bouldern === null ? '' : String(w.bouldern)} onChange={e => setW({ ...w, bouldern: e.currentTarget.value === '' ? null : e.currentTarget.value === 'true' })}>
          <option value="">{t('profil.keine_angabe')}</option><option value="true">{t('profil.ja')}</option><option value="false">{t('profil.nein')}</option>
        </select></label>
    </div>
    <h3>{t('profil.beruecksichtigen')}</h3>
    <details class="beschwerden">
      <summary>{t('profil.beschwerden', { n: w.beschwerden.length })}</summary>
      <p class="leise">{t('profil.beschwerden_hinweis')}</p>
      <div class="raster">{beschwerden.map(([k, x]) => <label key={k} class="schalter">
        <input type="checkbox" data-beschwerde={k} checked={w.beschwerden.includes(k)} onChange={e => schalten(k, e.currentTarget.checked, 'beschwerden')} /><span>{x.beschwerde} <span class="leise klein">({x.region})</span></span></label>)}</div>
    </details>
    <details class="auflagen">
      <summary>{t('profil.auflagen', { n: w.auflagen.length })}</summary>
      <p class="leise">{t('profil.auflagen_hinweis')}</p>
      {!w.auflagen.length && <p class="leise">{t('profil.auflagen_keine')}</p>}
      {w.auflagen.map(k => <label key={k} class="schalter"><input type="checkbox" data-auflage={k} checked onChange={e => schalten(k, e.currentTarget.checked, 'auflagen')} /><span>{b?.auflagen?.[k] || k}</span></label>)}
    </details>
    <details>
      <summary>{t('profil.einschraenkungen', { n: w.einschraenkungen.length })}</summary>
      <p class="leise">{t('profil.einschraenkungen_hinweis')}</p>
      {!muskeln.length && <p class="leise">{t('training.katalog_fehlt')}</p>}
      <div class="raster">{muskeln.map(([k, name]) => <label key={k} class="schalter">
        <input type="checkbox" checked={w.einschraenkungen.includes(k)} onChange={e => schalten(k, e.currentTarget.checked)} /><span>{name}</span></label>)}</div>
    </details>
    <label class="feld"><span>{t('profil.notiz')}</span>
      <textarea rows={3} maxLength={2000} value={w.notiz ?? ''} onInput={e => setW({ ...w, notiz: e.currentTarget.value })} /></label>
    <Meldung ok={ok} />
    <button class="los">{t('profil.speichern')}</button>
  </form>
}

function Messwerte() {
  const zeilen = useZeilen('messwert')
  const [arten, setArten] = useState({ gewicht: 'kg' })
  const [neu, setNeu] = useState({ art: 'gewicht', wert: '', tag: heuteLokal() })
  const [fehler, setFehler] = useState(null)
  const ix = useWert(indexLesen)
  useEffect(() => { if (ix?.messarten) setArten(ix.messarten) }, [ix])
  const jeArt = useMemo(() => {
    const m = new Map()
    for (const z of (zeilen || []).slice().sort((a, b) => (a.daten.gemessen_am < b.daten.gemessen_am ? 1 : -1))) {
      if (!m.has(z.daten.art)) m.set(z.daten.art, [])
      m.get(z.daten.art).push(z)
    }
    return m
  }, [zeilen])
  async function eintragen(ev) {
    ev.preventDefault(); setFehler(null)
    const wert = zahl(String(neu.wert).replace(',', '.'))
    if (wert === null || wert < 0 || wert >= 100000) return setFehler({ status: 400, message: t('messwert.ungueltig') })
    const heute = heuteLokal()
    const gemessen = neu.tag === heute ? new Date().toISOString() : new Date(neu.tag + 'T12:00:00').toISOString()
    await speichern('messwert', uuid7(), { art: neu.art, wert: Math.round(wert * 100) / 100, einheit: arten[neu.art], gemessen_am: gemessen, notiz: null })
    setNeu({ ...neu, wert: '' })
  }
  return <>
    <h2 class="abschnitt">{t('messwert.titel')}</h2>
    <form class="karte" onSubmit={eintragen}>
      <p class="leise">{t('messwert.hinweis')}</p>
      <div class="raster">
        <label class="feld"><span>{t('messwert.art')}</span>
          <select value={neu.art} onChange={e => setNeu({ ...neu, art: e.currentTarget.value })}>
            {Object.keys(arten).map(a => <option key={a} value={a}>{t('messwert.art.' + a)}</option>)}</select></label>
        <Feld label={t('messwert.wert', { einheit: arten[neu.art] })} inputmode="decimal" value={neu.wert} onInput={e => setNeu({ ...neu, wert: e.currentTarget.value })} required />
        <Feld label={t('messwert.tag')} type="date" value={neu.tag} max={heuteLokal()} onInput={e => setNeu({ ...neu, tag: e.currentTarget.value })} required />
      </div>
      <Meldung fehler={fehler} />
      <button class="los">{t('messwert.eintragen')}</button>
    </form>
    {[...jeArt].map(([art, liste]) => {
      const diff = liste.length > 1 ? liste[0].daten.wert - liste.at(-1).daten.wert : null
      return <section key={art} class="karte">
        <h3>{t('messwert.art.' + art)}</h3>
        {diff !== null && <p class="leise">{t('messwert.seit_erstem', { diff: (diff > 0 ? '+' : '') + komma(Math.round(diff * 100) / 100), einheit: liste[0].daten.einheit })}</p>}
        {liste.length > 1 && <Kurve einheit={liste[0].daten.einheit} reihen={[{ name: t('messwert.art.' + art), punkte: liste.slice().reverse().map(z => ({ zeit: z.daten.gemessen_am, wert: z.daten.wert })) }]} />}
        <ul class="liste">{liste.slice(0, 12).map(z => <li key={z.id} class="zeile">
          <span>{new Date(z.daten.gemessen_am).toLocaleDateString('de-DE')}</span><strong>{komma(z.daten.wert)} {z.daten.einheit}</strong>
          <button class="entfernen klein" onClick={() => confirm(t('messwert.loeschen_frage')) && speichern('messwert', z.id, null, { loeschen: true })} aria-label={t('messwert.loeschen')}>×</button>
        </li>)}</ul>
      </section>
    })}
  </>
}

export function Profil({ ich }) {
  const profile = useZeilen('profil')
  if (!profile) return <p>{t('allgemein.laedt')}</p>
  const zeile = profile.find(p => p.id === ich.id)
  return <>
    <p class="meldung hinweis-admin">{t('konto.sichtbar')}</p>
    <MeineVerbindungen />
    <ProfilFormular ich={ich} zeile={zeile} />
    <Messwerte />
  </>
}
