// Training ohne Netz: „Meine Einheiten“ (Vorlagen), Einheit frei oder aus Vorlage starten, Sätze mit Wiederholungen, Last
// und Dauer, eine Rückmeldung je Übung, Verlauf. Alles liegt zuerst auf dem Gerät (speicher.js) und wird abgeglichen.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Eingabe, Feld, Meldung } from './teile.jsx'
import { aendern, alle, ereignisse, metaLesen, metaSchreiben, speichern, uuid7 } from './speicher.js'
import { indexLesen, offlineEreignisse, uebersichtLesen, vorabLaden, vorbereiten } from './offline.js'
import { vorlagePruefen } from '../../gemeinsam/coach/aktionen.js'
import { eigeneZeilen, useEigene } from './eigene.jsx'
import { Timer, dauerText, gemerkterTimer } from './timer.jsx'
import { dauer as timerDauer, timerfaehig } from '../../gemeinsam/timer.js'

/** Zeilen einer Tabelle aus IndexedDB, aktualisiert bei jeder Änderung (lokal oder vom Abgleich). */
export function useZeilen(tabelle) {
  const [z, setZ] = useState(null)
  useEffect(() => {
    let aktiv = true
    const laden = () => alle(tabelle).then(x => { if (aktiv) setZ(x) }).catch(() => { if (aktiv) setZ([]) })
    laden()
    ereignisse.addEventListener('geaendert', laden)
    return () => { aktiv = false; ereignisse.removeEventListener('geaendert', laden) }
  }, [tabelle])
  return z
}

/** Wert aus dem Offline-Bestand (Index, Übersicht), neu gelesen, sobald ein frischer Stand abgelegt ist. */
export function useWert(lesen) {
  const [w, setW] = useState(null)
  useEffect(() => {
    const laden = () => lesen().then(setW).catch(() => {})
    laden()
    offlineEreignisse.addEventListener('neu', laden)
    return () => offlineEreignisse.removeEventListener('neu', laden)
  }, [])
  return w
}

const jetzt = () => new Date().toISOString()
const datum = (iso) => new Date(iso).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
const uhr = (iso) => new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
const zahl = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v))
/** Grenzen wie im Schema des Servers (server/module/abgleich.js); außerhalb wird begrenzt statt abgelehnt. */
const GRENZEN = { saetze: [1, 20, true], wiederholungen: [0, 1000, true], last_kg: [-500, 1000, false], dauer_s: [0, 86400, true], pause_s: [0, 3600, true] }
export function begrenzt(k, v) {
  if (v === null) return null
  const [min, max, ganz] = GRENZEN[k]
  const x = Math.min(max, Math.max(min, v))
  return ganz ? Math.round(x) : Math.round(x * 100) / 100
}
const kg = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','))

export function sollText(s = {}) {
  const teile = []
  if (s.stufe) teile.push(t('training.stufe.' + s.stufe))
  if (s.saetze) teile.push(t(s.saetze === 1 ? 'training.satz_1' : 'training.saetze_n', { n: s.saetze }))
  if (s.wdh_saetze?.length) teile.push(t('training.wdh_n', { n: s.wdh_saetze.join(' + ') }))
  else if (s.wiederholungen != null) teile.push(t('training.wdh_n', { n: s.wiederholungen }))
  if (s.dauer_s != null) teile.push(t(s.intervall ? 'training.sek_je_hang' : 'training.sek_n', { n: s.dauer_s }))
  if (s.intervall) teile.push(t('training.intervall', { n: s.intervall.haenge, e: s.intervall.entlastung_s }))
  if (s.last_kg != null) teile.push(t('training.kg_n', { n: kg(s.last_kg) }))
  if (s.pause_s != null) teile.push(t('training.pause_n', { n: s.pause_s }))
  if (s.seitenweise) teile.push(t('training.seitenweise'))
  return teile.join(' · ')
}

/** Neue Einheit; aus einer Vorlage mit Kopie ihrer Übungen (die Vorlage bleibt unverändert). */
export async function einheitStarten(vorlage) {
  const ix = await indexLesen()
  const id = uuid7()
  await speichern('einheit', id, {
    quelle: vorlage ? 'vorlage' : 'frei', vorlage_id: vorlage?.id ?? null, vorlage_version: vorlage ? (vorlage.version || 1) : null,
    name: vorlage?.daten.name ?? t('training.frei_name'), ort_id: vorlage?.daten.ort_id ?? null, begonnen_am: jetzt(), beendet_am: null,
    regelversion: null, katalogstand: ix?.katalog?.version ?? null, notiz: null
  })
  // Hinweise vor einer Übung (Aufbau, Griff, Seite) kommen als Notiz zu dieser Übung, damit der Timer sie beim Vorbereiten zeigt.
  const bloecke = []
  let hinweise = []
  for (const b of vorlage?.daten.bloecke || []) {
    if (b.art === 'hinweis' && b.text?.trim()) hinweise.push(b.text.trim())
    if (b.art === 'uebung') { bloecke.push({ ...b, notiz: hinweise.join(' · ').slice(0, 1000) || null }); hinweise = [] }
  }
  for (const [i, b] of bloecke.entries()) {
    await speichern('einheit_uebung', uuid7(), {
      einheit_id: id, reihenfolge: i, uebung_quelle: b.uebung_quelle || 'frei', uebung_id: b.uebung_quelle && b.uebung_quelle !== 'frei' ? b.uebung_id : null,
      uebung_version: null, name: b.name, soll: b.soll || {}, notiz: b.notiz
    })
  }
  const ids = bloecke.filter(b => b.uebung_quelle === 'katalog').map(b => b.uebung_id)
  if (ids.length && navigator.onLine !== false) vorabLaden(ids).catch(() => {})
  location.hash = '#einheit/' + id
}

/** Auswahl einer Übung aus dem Katalog der Installation (offline aus der Übersicht), einer eigenen oder freigegebenen
 * Übung (ausdrückliche Wahl, der Coach wählt sie nie selbst) oder einer freien Aktivität. */
export function UebungWaehlen({ waehlen, schliessen }) {
  const u = useWert(uebersichtLesen)
  const ix = useWert(indexLesen)
  const eigene = useEigene()
  // Mit Netz den Index auffrischen: neu freigegebene Übungen anderer Personen und die Bewertung eben angelegter.
  useEffect(() => { if (navigator.onLine !== false) vorbereiten().catch(() => {}) }, [])
  const [q, setQ] = useState('')
  const [nurMeine, setNurMeine] = useState(true)
  const [frei, setFrei] = useState('')
  const verfuegbar = useMemo(() => new Set(ix?.verfuegbar || []), [ix])
  const treffer = useMemo(() => {
    if (!u) return []
    const s = q.trim().toLowerCase()
    return u.uebungen.filter(x => (!nurMeine || verfuegbar.has(x.id)) &&
      (!s || (x.name + ' ' + (x.grunduebung || '') + ' ' + (x.variante || '') + ' ' + x.id).toLowerCase().includes(s))).slice(0, 40)
  }, [u, q, nurMeine, verfuegbar])
  // Eigene: mit Bewertung des Servers; eine eben angelegte (noch unbekannt) bleibt wählbar.
  const eigeneTreffer = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (eigene?.liste || []).filter(x => (!nurMeine || eigene.verfuegbar.has(x.id) || !eigene.bekannt.has(x.id)) && (!s || x.name.toLowerCase().includes(s))).slice(0, 20)
  }, [eigene, q, nurMeine])
  return <section class="karte waehlen">
    <h3>{t('training.uebung_waehlen')}</h3>
    {!u && <p class="leise">{t('training.katalog_fehlt')}</p>}
    <label class="feld"><span>{t('uebungen.suche')}</span>
      <input type="search" value={q} maxLength={80} onInput={e => setQ(e.currentTarget.value)} placeholder={t('uebungen.suche_platz')} autofocus /></label>
    <label class="schalter"><input type="checkbox" checked={nurMeine} onChange={e => setNurMeine(e.currentTarget.checked)} /><span>{t('uebungen.nur_meine')}</span></label>
    <ul class="liste kurz">{eigeneTreffer.map(x => <li key={x.id}>
      <button class="zeile-knopf" onClick={() => waehlen({ uebung_quelle: 'eigene', uebung_id: x.id, name: x.name })}>
        <strong>{x.name}</strong> <span class="leise">{t(x.mein ? 'eigene.marke_meine' : 'eigene.marke_installation')}</span></button></li>)}
      {treffer.map(x => <li key={x.id}>
      <button class="zeile-knopf" onClick={() => waehlen({ uebung_quelle: 'katalog', uebung_id: x.id, name: x.name })}>
        <strong>{x.name}</strong> <span class="leise">{x.grunduebung}{x.variante ? ' · ' + x.variante : ''}</span></button></li>)}</ul>
    <form class="raster" onSubmit={e => { e.preventDefault(); if (frei.trim()) waehlen({ uebung_quelle: 'frei', uebung_id: null, name: frei.trim() }) }}>
      <Feld label={t('training.frei_aktivitaet')} value={frei} maxLength={120} onInput={e => setFrei(e.currentTarget.value)} />
      <button class="zweit" disabled={!frei.trim()}>{t('training.hinzufuegen')}</button>
    </form>
    <button class="zweit breit" onClick={schliessen}>{t('allgemein.abbrechen')}</button>
  </section>
}

/** Intervall im Soll (Hänge je Satz, Entlastung); ohne Hänge kein Intervall. Grenzen wie im Schema des Servers. */
function intervallSetzen(soll, k, v) {
  const n = { ...soll }
  const iv = { haenge: soll.intervall?.haenge ?? null, entlastung_s: soll.intervall?.entlastung_s ?? 0, [k]: v }
  if (iv.haenge === null) delete n.intervall
  else n.intervall = { haenge: iv.haenge, entlastung_s: iv.entlastung_s ?? 0 }
  return n
}
const IV_GRENZEN = { haenge: [1, 50], entlastung_s: [0, 600] }

function SollFelder({ soll, setzen, griff }) {
  const feld = (k, label, schritt = 1) => <Feld label={label} type="number" inputmode="decimal" step={schritt} min={k === 'last_kg' ? -500 : 0}
    max={GRENZEN[k][1]} wert={soll[k]} uebernehmen={text => { const v = begrenzt(k, zahl(text)); const n = { ...soll }; if (v === null) delete n[k]; else n[k] = v; setzen(n); return v === null ? '' : String(v) }} />
  // Entlastung erst mit Hängen (das Intervall braucht beide Werte); mehrere Hänge ohne Entlastung spielt der Timer nicht.
  const ivFeld = (k, label) => <Feld label={label} type="number" inputmode="numeric" step={1} min={IV_GRENZEN[k][0]} max={IV_GRENZEN[k][1]} wert={soll.intervall?.[k]}
    disabled={k === 'entlastung_s' && !soll.intervall}
    uebernehmen={text => { const z = zahl(text); const v = z === null ? null : Math.round(Math.min(IV_GRENZEN[k][1], Math.max(IV_GRENZEN[k][0], z))); setzen(intervallSetzen(soll, k, k === 'entlastung_s' && v === null ? 0 : v)); return v === null ? '' : String(v) }} />
  if (griff) return <div class="raster klein">
    {feld('saetze', t('training.saetze'))}{feld('dauer_s', t('vorlage.haltezeit'))}{ivFeld('haenge', t('vorlage.haenge'))}{ivFeld('entlastung_s', t('vorlage.entlastung'))}
    {feld('pause_s', t('vorlage.satzpause'))}{feld('last_kg', t('training.last'), 0.25)}
    <label class="schalter"><input type="checkbox" checked={!!soll.seitenweise} onChange={e => { const n = { ...soll }; if (e.currentTarget.checked) n.seitenweise = true; else delete n.seitenweise; setzen(n) }} /><span>{t('training.seitenweise')}</span></label>
    <p class="leise breit-spalte">{timerfaehig(soll) ? t('vorlage.block_dauer', { d: dauerText(timerDauer(soll)) }) : t('timer.dauer_offen')}</p>
  </div>
  return <div class="raster klein">
    {feld('saetze', t('training.saetze'))}{feld('wiederholungen', t('training.wdh'))}{feld('last_kg', t('training.last'), 0.25)}
    {feld('dauer_s', t('training.dauer'))}{feld('pause_s', t('training.pause'))}
    <label class="schalter"><input type="checkbox" checked={!!soll.seitenweise} onChange={e => { const n = { ...soll }; if (e.currentTarget.checked) n.seitenweise = true; else delete n.seitenweise; setzen(n) }} /><span>{t('training.seitenweise')}</span></label>
  </div>
}

/** Dauer einer Vorlage aus Timer-Blöcken und Pausen; „Dauer offen“, wenn eine Übung keine Haltezeit hat. */
export function vorlageDauerText(v) {
  if (!(v.bloecke || []).some(b => b.art === 'uebung')) return t('timer.dauer_offen')
  let s = 0, offen = false
  for (const b of v.bloecke || []) {
    if (b.art === 'pause') s += b.dauer_s || 0
    else if (b.art === 'uebung') { const d = timerDauer(b.soll || {}); if (!d) return t('timer.dauer_offen'); s += d.gesamt; offen ||= d.offen }
  }
  return dauerText({ gesamt: s, offen })
}

/** Art der Vorlage wechseln: Felder, die die neue Art nicht zeigt, fallen weg (keine unsichtbaren Vorgaben). */
function artWechseln(w, art) {
  const weg = art === 'grifftraining' ? ['wiederholungen', 'wdh_saetze'] : ['intervall']
  return { ...w, art, bloecke: w.bloecke.map(b => (b.art === 'uebung' && b.soll ? { ...b, soll: Object.fromEntries(Object.entries(b.soll).filter(([k]) => !weg.includes(k))) } : b)) }
}

let meldungNachWechsel = null

export function VorlageBearbeiten({ id }) {
  const vorlagen = useZeilen('vorlage')
  const ix = useWert(indexLesen)
  const [w, setW] = useState(null)
  // Stand der Zeile, auf dem das Formular aufbaut (beim Öffnen, nach dem eigenen Speichern): ändert ein anderes Gerät die
  // Vorlage inzwischen, legt der Server dessen Fassung als Konflikt ab, statt sie still zu überschreiben.
  const [basis, setBasis] = useState(null)
  const [waehlen, setWaehlen] = useState(false)
  const [ok, setOk] = useState(() => { const m = meldungNachWechsel; meldungNachWechsel = null; return m })
  const neu = id === 'neu'
  useEffect(() => {
    if (w || !vorlagen) return
    const v = vorlagen.find(x => x.id === id)
    setW(v ? structuredClone(v.daten) : { name: '', art: 'einheit', ort_id: null, bloecke: [], entwurf: false, notiz: null })
    setBasis(v ? { version: v.version, fremd: v.fremd || 0 } : null)
  }, [vorlagen])
  if (!w) return <p>{t('allgemein.laedt')}</p>
  if (!neu && vorlagen && !vorlagen.some(x => x.id === id)) return <><a href="#training">← {t('nav.training')}</a><p>{t('vorlage.unbekannt')}</p></>
  const bloecke = w.bloecke
  const setBloecke = (b) => setW({ ...w, bloecke: b })
  const schieben = (i, d) => { const b = [...bloecke]; const [x] = b.splice(i, 1); b.splice(i + d, 0, x); setBloecke(b) }
  async function sichern(ev) {
    ev.preventDefault()
    const daten = { ...w, name: w.name.trim() || t('vorlage.ohne_name'), notiz: w.notiz?.trim() || null }
    const vid = neu ? uuid7() : id
    const z = await speichern('vorlage', vid, daten, { basis: neu ? undefined : basis })
    setBasis({ version: z.version, fremd: z.fremd || 0 })
    setOk(t('vorlage.gespeichert'))
    if (neu) { meldungNachWechsel = t('vorlage.gespeichert'); location.hash = '#vorlage/' + vid }
  }
  return <>
    <a href="#training">← {t('nav.training')}</a>
    <h2 class="titel">{neu ? t('vorlage.neu') : t('vorlage.bearbeiten')}</h2>
    <form onSubmit={sichern} class="karte">
      <Feld label={t('vorlage.name')} value={w.name} maxLength={80} onInput={e => setW({ ...w, name: e.currentTarget.value })} required />
      <label class="feld"><span>{t('vorlage.art')}</span>
        <select value={w.art || 'einheit'} onChange={e => setW(artWechseln(w, e.currentTarget.value))}>
          <option value="einheit">{t('vorlage.art.einheit')}</option><option value="grifftraining">{t('vorlage.art.grifftraining')}</option></select></label>
      {w.art === 'grifftraining' && <p class="leise">{t('vorlage.griff_hinweis')}</p>}
      {ix?.orte?.length > 0 && <label class="feld"><span>{t('uebungen.ort')}</span>
        <select value={w.ort_id || ''} onChange={e => setW({ ...w, ort_id: e.currentTarget.value || null })}>
          <option value="">{t('vorlage.ohne_ort')}</option>{ix.orte.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
      <ol class="bloecke">{bloecke.map((b, i) => <li key={i} class="unterkarte">
        {b.art === 'uebung' && <><strong>{b.name}</strong>{b.uebung_quelle === 'frei' && <span class="leise"> · {t('training.frei')}</span>}
          {b.uebung_quelle === 'eigene' && <span class="leise"> · {t('eigene.marke')}</span>}
          <SollFelder soll={b.soll || {}} griff={w.art === 'grifftraining'} setzen={s => setBloecke(bloecke.map((x, j) => (j === i ? { ...x, soll: s } : x)))} /></>}
        {b.art === 'pause' && <Feld label={t('vorlage.pause_s')} type="number" min="0" max="3600" value={b.dauer_s ?? ''}
          onInput={e => setBloecke(bloecke.map((x, j) => (j === i ? { ...x, dauer_s: Math.max(0, Math.round(zahl(e.currentTarget.value) ?? 0)) } : x)))} />}
        {b.art === 'hinweis' && <Feld label={t('vorlage.hinweis')} value={b.text || ''} maxLength={500}
          onInput={e => setBloecke(bloecke.map((x, j) => (j === i ? { ...x, text: e.currentTarget.value } : x)))} />}
        <div class="aktionen">
          <button type="button" class="zweit" disabled={i === 0} onClick={() => schieben(i, -1)} aria-label={t('vorlage.hoch')}>↑</button>
          <button type="button" class="zweit" disabled={i === bloecke.length - 1} onClick={() => schieben(i, 1)} aria-label={t('vorlage.runter')}>↓</button>
          <button type="button" class="entfernen" onClick={() => setBloecke(bloecke.filter((_, j) => j !== i))}>{t('vorlage.block_weg')}</button>
        </div>
      </li>)}</ol>
      {!waehlen && <div class="aktionen">
        <button type="button" class="zweit" onClick={() => setWaehlen(true)}>{t('training.uebung_hinzu')}</button>
        <button type="button" class="zweit" onClick={() => setBloecke([...bloecke, { art: 'pause', dauer_s: 120 }])}>{t('vorlage.pause_hinzu')}</button>
        <button type="button" class="zweit" onClick={() => setBloecke([...bloecke, { art: 'hinweis', text: '' }])}>{t('vorlage.hinweis_hinzu')}</button>
      </div>}
      {/* Grifftraining: keine vorgegebenen Zahlen (06_Grifftraining: keine allgemeine Vorgabe für die Haltezeit). */}
      {waehlen && <UebungWaehlen schliessen={() => setWaehlen(false)} waehlen={(x) => { setBloecke([...bloecke, { art: 'uebung', ...(x.uebung_id ? { uebung_id: x.uebung_id } : {}), uebung_quelle: x.uebung_quelle, name: x.name, soll: w.art === 'grifftraining' ? { saetze: 1 } : { saetze: 2, wiederholungen: 8 } }]); setWaehlen(false) }} />}
      {w.art === 'grifftraining' && bloecke.some(b => b.art === 'uebung') && <p class="leise">{t('vorlage.dauer_gesamt', { d: vorlageDauerText(w) })}</p>}
      <label class="schalter"><input type="checkbox" checked={w.entwurf} onChange={e => setW({ ...w, entwurf: e.currentTarget.checked })} /><span>{t('vorlage.entwurf')}</span></label>
      <Meldung ok={ok} />
      <button class="los">{t('vorlage.speichern')}</button>
    </form>
  </>
}

function SatzZeile({ satz, nr, seite, soll, eu, offen }) {
  const d = satz?.daten
  const setzen = (k, v) => aendern('satz', satz.id, { [k]: v })
  const erfassen = () => speichern('satz', uuid7(), {
    einheit_uebung_id: eu.id, nr, seite: seite ?? null, wiederholungen: soll.intervall?.haenge ?? soll.wiederholungen ?? null, last_kg: soll.last_kg ?? null,
    dauer_s: soll.dauer_s ?? null, strecke_m: null, erledigt_am: jetzt()
  })
  const marke = (s) => (s ? ' ' + t('einheit.' + s) : '')
  if (!satz) return <tr class="geplant"><td>{nr}{marke(seite)}</td><td colSpan={3} class="leise">{sollText({ ...soll, saetze: undefined, pause_s: undefined }) || '–'}</td>
    <td><button class="zweit" onClick={erfassen} disabled={!offen} aria-label={t('einheit.satz_erfassen', { nr })}>✓</button></td></tr>
  const eingabe = (k, schritt) => <Eingabe type="number" inputmode="decimal" step={schritt} wert={d[k]} disabled={!offen} aria-label={t('einheit.' + k) + ' ' + nr}
    min={GRENZEN[k][0]} max={GRENZEN[k][1]} uebernehmen={text => { const v = begrenzt(k, zahl(text)); setzen(k, v); return v === null ? '' : String(v) }} />
  return <tr class={satz.abgelehnt ? 'abgelehnt' : ''}><td>{nr}{marke(d.seite)}</td><td>{eingabe('wiederholungen', 1)}</td><td>{eingabe('last_kg', 0.25)}</td><td>{eingabe('dauer_s', 1)}</td>
    <td>{offen && <button class="entfernen" onClick={() => speichern('satz', satz.id, null, { loeschen: true })} aria-label={t('einheit.satz_weg', { nr })}>×</button>}</td></tr>
}

function EinheitUebung({ eu, saetze, rueckmeldung, offen, erste, letzte, schieben, timer }) {
  const soll = eu.daten.soll || {}
  const eigene = saetze.filter(s => s.daten.einheit_uebung_id === eu.id).sort((a, b) => a.daten.nr - b.daten.nr || (a.id < b.id ? -1 : 1))
  // Geplante Plätze: je Satz einer, bei „je Seite“ links und rechts. Erfasste Sätze belegen die Plätze der Reihe nach.
  const plaetze = []
  for (let i = 1; i <= (soll.saetze || 0); i++) for (const seite of soll.seitenweise ? ['links', 'rechts'] : [null]) plaetze.push({ nr: i, seite })
  const sollJe = (nr) => (soll.wdh_saetze?.[nr - 1] != null ? { ...soll, wiederholungen: soll.wdh_saetze[nr - 1], wdh_saetze: undefined } : soll)
  const naechste = (eigene.at(-1)?.daten.nr || 0) + (soll.seitenweise && eigene.at(-1)?.daten.seite === 'links' ? 0 : 1)
  const naechsteSeite = soll.seitenweise ? (eigene.at(-1)?.daten.seite === 'links' ? 'rechts' : 'links') : null
  const melden = (wert) => speichern('rueckmeldung', eu.id, rueckmeldung?.daten.wert === wert ? null : { wert, notiz: null }, { loeschen: rueckmeldung?.daten.wert === wert })
  const plus = () => {
    const v = eigene.at(-1)?.daten
    speichern('satz', uuid7(), { einheit_uebung_id: eu.id, nr: naechste, seite: naechsteSeite, wiederholungen: v?.wiederholungen ?? soll.wiederholungen ?? null,
      last_kg: v?.last_kg ?? soll.last_kg ?? null, dauer_s: v?.dauer_s ?? soll.dauer_s ?? null, strecke_m: null, erledigt_am: jetzt() })
  }
  return <section class="karte einheit-uebung">
    <h3>{eu.daten.uebung_quelle === 'katalog' ? <a href={'#uebung/' + eu.daten.uebung_id}>{eu.daten.name}</a>
      : eu.daten.uebung_quelle === 'eigene' ? <a href={'#eigene/' + eu.daten.uebung_id}>{eu.daten.name}</a> : eu.daten.name}</h3>
    {sollText(soll) && <p class="leise">{t('einheit.geplant')} {sollText(soll)}</p>}
    {eu.daten.notiz && <p class="leise">{eu.daten.notiz}</p>}
    {offen && timerfaehig(soll) && <p class="aktionen"><button class="los klein" onClick={timer}>{t('timer.oeffnen')}</button>
      <span class="leise">{dauerText(timerDauer(soll))}</span></p>}
    <div class="tabelle"><table>
      <thead><tr><th>{t('einheit.nr')}</th><th>{t(soll.intervall ? 'einheit.haenge' : 'einheit.wiederholungen')}</th><th>{t('einheit.last_kg')}</th><th>{t('einheit.dauer_s')}</th><th /></tr></thead>
      <tbody>{eigene.map(s => <SatzZeile key={s.id} satz={s} nr={s.daten.nr} soll={soll} eu={eu} offen={offen} />)}
        {plaetze.slice(eigene.length).map((p, i) => <SatzZeile key={'p' + i} nr={p.nr} seite={p.seite} soll={sollJe(p.nr)} eu={eu} offen={offen} />)}</tbody>
    </table></div>
    {offen && <button class="zweit" onClick={plus}>{t('einheit.satz_plus')}</button>}
    <div class="rueckmeldung" role="group" aria-label={t('einheit.rueckmeldung')}>
      {['erledigt', 'zu_einfach', 'zu_schwer'].map(w => <button key={w} class={rueckmeldung?.daten.wert === w ? 'los' : 'zweit'} aria-pressed={rueckmeldung?.daten.wert === w}
        onClick={() => melden(w)}>{t('einheit.rm.' + w)}</button>)}
    </div>
    {offen && <div class="aktionen">
      <button class="zweit" disabled={erste} onClick={() => schieben(-1)} aria-label={t('vorlage.hoch')}>↑</button>
      <button class="zweit" disabled={letzte} onClick={() => schieben(1)} aria-label={t('vorlage.runter')}>↓</button>
      <button class="entfernen" onClick={() => confirm(t('einheit.uebung_weg_frage', { name: eu.daten.name })) && speichern('einheit_uebung', eu.id, null, { loeschen: true })}>{t('einheit.uebung_weg')}</button>
    </div>}
  </section>
}

export function Einheit({ id }) {
  const einheiten = useZeilen('einheit')
  const uebungen = useZeilen('einheit_uebung')
  const saetze = useZeilen('satz')
  const rm = useZeilen('rueckmeldung')
  const [waehlen, setWaehlen] = useState(false)
  const [vorab, setVorab] = useState(null)
  // Timer der Übung (Einheit-Übung); nach Neuladen derselbe, angehalten (timer.jsx).
  const [timerEu, setTimerEu] = useState(gemerkterTimer)
  if (!einheiten || !uebungen || !saetze || !rm) return <p>{t('allgemein.laedt')}</p>
  const e = einheiten.find(x => x.id === id)
  if (!e) return <><a href="#training">← {t('nav.training')}</a><p>{t('einheit.unbekannt')}</p></>
  const d = e.daten
  const offen = !d.beendet_am
  const eigene = uebungen.filter(u => u.daten.einheit_id === id).sort((a, b) => a.daten.reihenfolge - b.daten.reihenfolge || (a.id < b.id ? -1 : 1))
  const katalogIds = eigene.filter(u => u.daten.uebung_quelle === 'katalog').map(u => u.daten.uebung_id)
  const schieben = (i, r) => {
    const neu = [...eigene]; const [x] = neu.splice(i, 1); neu.splice(i + r, 0, x)
    neu.forEach((u, j) => { if (u.daten.reihenfolge !== j) aendern('einheit_uebung', u.id, { reihenfolge: j }) })
  }
  const hinzu = async (x) => {
    await speichern('einheit_uebung', uuid7(), { einheit_id: id, reihenfolge: eigene.length, uebung_quelle: x.uebung_quelle, uebung_id: x.uebung_id,
      uebung_version: null, name: x.name, soll: {}, notiz: null })
    setWaehlen(false)
    if (x.uebung_id && navigator.onLine !== false) vorabLaden([x.uebung_id]).catch(() => {})
  }
  const vorbereiten = async () => { setVorab({ laeuft: true }); setVorab(await vorabLaden(katalogIds).catch(() => ({ dateien: 0, fehler: 1 }))) }
  return <article>
    <a href="#training">← {t('nav.training')}</a>
    <h2 class="titel">{d.name || t('training.frei_name')}</h2>
    <p class="leise">{datum(d.begonnen_am)} · {uhr(d.begonnen_am)}{d.beendet_am ? ' – ' + uhr(d.beendet_am) : ' · ' + t('einheit.laeuft')}</p>
    {e.abgelehnt && <p class="meldung fehler">{t('abgleich.' + e.abgelehnt.split('.')[1])}</p>}
    {offen && katalogIds.length > 0 && <p class="aktionen"><button class="zweit" onClick={vorbereiten} disabled={vorab?.laeuft}>{t('einheit.offline_vorbereiten')}</button>
      {vorab && !vorab.laeuft && <span class="leise" role="status">{vorab.fehler ? t('einheit.vorab_fehler', { n: vorab.fehler }) : t('einheit.vorab_ok')}</span>}</p>}
    {eigene.map((u, i) => <EinheitUebung key={u.id} eu={u} saetze={saetze} rueckmeldung={rm.find(r => r.id === u.id)} offen={offen}
      erste={i === 0} letzte={i === eigene.length - 1} schieben={(r) => schieben(i, r)} timer={() => setTimerEu(u.id)} />)}
    {offen && eigene.find(u => u.id === timerEu) && <Timer key={timerEu} eu={eigene.find(u => u.id === timerEu)} saetze={saetze} rueckmeldung={rm.find(r => r.id === timerEu)} schliessen={() => setTimerEu(null)} />}
    {!eigene.length && <p class="karte">{t('einheit.leer')}</p>}
    {offen && !waehlen && <button class="zweit breit" onClick={() => setWaehlen(true)}>{t('training.uebung_hinzu')}</button>}
    {waehlen && <UebungWaehlen waehlen={hinzu} schliessen={() => setWaehlen(false)} />}
    <section class="karte">
      <label class="feld"><span>{t('einheit.notiz')}</span>
        <Eingabe mehrzeilig rows={2} maxLength={2000} wert={d.notiz} uebernehmen={text => { aendern('einheit', id, { notiz: text.trim() || null }) }} /></label>
      <div class="aktionen">
        {offen ? <button class="los" onClick={async () => { await aendern('einheit', id, { beendet_am: jetzt() }); location.hash = '#training' }}>{t('einheit.beenden')}</button>
          : <button class="zweit" onClick={() => aendern('einheit', id, { beendet_am: null })}>{t('einheit.fortsetzen')}</button>}
        <button class="entfernen" onClick={async () => { if (confirm(t('einheit.loeschen_frage'))) { await speichern('einheit', id, null, { loeschen: true }); location.hash = '#training' } }}>{t('einheit.loeschen')}</button>
      </div>
    </section>
  </article>
}

const TABELLE_TEXT = { eigene_uebung: 'eigene.titel', profil: 'profil.titel', messwert: 'messwert.titel', vorlage: 'training.meine', einheit: 'training.verlauf', einheit_uebung: 'training.verlauf', satz: 'training.verlauf', rueckmeldung: 'training.verlauf', geraeteauswahl: 'nav.geraete' }

/** Hinweise des Abgleichs: unterlegene Fassungen (vom Server) und abgelehnte Einträge (auf dem Gerät). */
function AbgleichHinweise() {
  const [konflikte, setKonflikte] = useState([])
  const [abgelehnt, setAbgelehnt] = useState([])
  const laden = () => {
    api('/ich/konflikte').then(setKonflikte).catch(() => {})
    metaLesen('abgelehnt').then(a => setAbgelehnt(a || [])).catch(() => {})
  }
  useEffect(() => { laden(); ereignisse.addEventListener('geaendert', laden); return () => ereignisse.removeEventListener('geaendert', laden) }, [])
  if (!konflikte.length && !abgelehnt.length) return null
  return <section class="karte hinweis">
    {konflikte.length > 0 && <>
      <h3>{t('abgleich.konflikte_titel')}</h3>
      <p class="leise">{t('abgleich.konflikte_text')}</p>
      <ul>{konflikte.map(k => <li key={k.id}>{t(TABELLE_TEXT[k.tabelle] || 'training.verlauf')} · {new Date(k.erstellt_am).toLocaleString('de-DE')} ·{' '}
        {t(k.gewinner === 'server' ? 'abgleich.unterlag_geraet' : 'abgleich.unterlag_server')}
        <details><summary>{t('abgleich.fassung')}</summary><pre class="klein">{JSON.stringify(k.unterlegen, null, 1)}</pre></details></li>)}</ul>
      <button class="zweit" onClick={() => api('/ich/konflikte/gesehen', { methode: 'POST', daten: { ids: konflikte.map(k => k.id) } }).then(laden).catch(() => {})}>{t('abgleich.gesehen')}</button>
    </>}
    {abgelehnt.length > 0 && <>
      <h3>{t('abgleich.abgelehnt_titel')}</h3>
      <ul>{abgelehnt.map((a, i) => <li key={i}>{t(TABELLE_TEXT[a.tabelle] || 'training.verlauf')}: {t('abgleich.' + String(a.fehler).split('.')[1])}</li>)}</ul>
      <button class="zweit" onClick={() => metaSchreiben('abgelehnt', []).then(laden)}>{t('abgleich.gesehen')}</button>
    </>}
  </section>
}

/** Prüfung der eigenen Vorlagen gegen die heutige Geräteauswahl (Fachkonzept V03, V20). */
function useVorlagenpruefung(vorlagen) {
  const u = useWert(uebersichtLesen)
  const ix = useWert(indexLesen)
  const eigene = useEigene()
  return useMemo(() => {
    if (!u || !ix || !vorlagen || !eigene) return new Map()
    // Eigene Übungen nur mit Bewertung des Servers; eine eben angelegte ist „unbekannt“ und sperrt nichts.
    const katalog = new Map([...u.uebungen, ...eigeneZeilen(eigene).filter(x => eigene.bekannt.has(x.id))].map(x => [x.id, x]))
    const verfuegbar = new Set([...ix.verfuegbar, ...eigene.verfuegbar]), nichtGewaehlt = new Set([...ix.nicht_gewaehlt, ...eigene.nichtGewaehlt])
    return new Map(vorlagen.map(v => [v.id, vorlagePruefen(v.daten, { katalog, verfuegbar, nichtGewaehlt })]))
  }, [u, ix, vorlagen, eigene])
}

export function Training() {
  const einheiten = useZeilen('einheit')
  const vorlagen = useZeilen('vorlage')
  const pruefung = useVorlagenpruefung(vorlagen)
  const uebungen = useZeilen('einheit_uebung')
  const saetze = useZeilen('satz')
  const [alleZeigen, setAlleZeigen] = useState(false)
  if (!einheiten || !vorlagen || !uebungen || !saetze) return <p>{t('allgemein.laedt')}</p>
  const laufend = einheiten.filter(e => !e.daten.beendet_am).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))
  const verlauf = einheiten.filter(e => e.daten.beendet_am).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))
  const zaehlen = (eid) => {
    const us = uebungen.filter(u => u.daten.einheit_id === eid)
    const ids = new Set(us.map(u => u.id))
    return { uebungen: us.length, saetze: saetze.filter(s => ids.has(s.daten.einheit_uebung_id)).length }
  }
  const kopie = (v) => speichern('vorlage', uuid7(), { ...structuredClone(v.daten), name: t('vorlage.kopie_von', { name: v.daten.name }).slice(0, 80) })
  return <>
    <AbgleichHinweise />
    {laufend.map(e => <a key={e.id} class="karte laufend" href={'#einheit/' + e.id}>
      <strong>{t('training.fortsetzen', { name: e.daten.name || t('training.frei_name') })}</strong>
      <span class="leise"> · {t('training.seit', { zeit: uhr(e.daten.begonnen_am) })}</span></a>)}
    <button class="los" onClick={() => einheitStarten(null)}>{t('training.frei_starten')}</button>
    <h2 class="abschnitt">{t('training.meine')}</h2>
    {!vorlagen.length && <p class="leise">{t('training.keine_vorlagen')}</p>}
    <ul class="liste">{vorlagen.sort((a, b) => a.daten.name.localeCompare(b.daten.name, 'de')).map(v => <li key={v.id} class="karte">
      <strong>{v.daten.name}</strong>{v.daten.art === 'grifftraining' && <span class="marke-klein"> {t('vorlage.art.grifftraining')}</span>}{v.daten.entwurf && <span class="marke-klein"> {t('vorlage.entwurf_kurz')}</span>}
      <div class="leise">{t('training.uebungen_n', { n: v.daten.bloecke.filter(b => b.art === 'uebung').length })}{v.daten.art === 'grifftraining' ? ' · ' + vorlageDauerText(v.daten) : ''}</div>
      {pruefung.get(v.id)?.bloecke.filter(b => b.status === 'nicht_gewaehlt' || b.status === 'nicht_verfuegbar').map(b => <p key={b.index} class="meldung hinweis-admin">
        {t('vorlage.pruefung.' + b.status, { name: v.daten.bloecke[b.index].name })}{b.tausch.length ? ' ' + t('vorlage.pruefung.tausch', { n: b.tausch.length }) : ''}</p>)}
      {pruefung.get(v.id)?.ueberschneidung.length > 0 && <p class="meldung hinweis-admin">{t('vorlage.pruefung.ueberschneidung')}</p>}
      <div class="aktionen">
        <button class="los klein" onClick={() => einheitStarten(v)} disabled={!v.daten.bloecke.some(b => b.art === 'uebung') || pruefung.get(v.id)?.ueberschneidung.length > 0}>{t('training.starten')}</button>
        <a class="knopf zweit klein" href={'#vorlage/' + v.id}>{t('bestand.bearbeiten')}</a>
        <button class="zweit" onClick={() => kopie(v)}>{t('vorlage.kopie')}</button>
        <button class="entfernen" onClick={() => confirm(t('vorlage.loeschen_frage', { name: v.daten.name })) && speichern('vorlage', v.id, null, { loeschen: true })}>{t('vorlage.loeschen')}</button>
      </div>
    </li>)}</ul>
    <a class="knopf zweit" href="#vorlage/neu">{t('vorlage.neu')}</a>
    <h2 class="abschnitt">{t('training.verlauf')}</h2>
    {!verlauf.length && <p class="leise">{t('training.kein_verlauf')}</p>}
    <ul class="liste">{verlauf.slice(0, alleZeigen ? undefined : 20).map(e => {
      const z = zaehlen(e.id)
      return <li key={e.id} class="karte"><a href={'#einheit/' + e.id}><strong>{e.daten.name || t('training.frei_name')}</strong></a>
        <div class="leise">{datum(e.daten.begonnen_am)} · {t('training.uebungen_n', { n: z.uebungen })} · {t('training.saetze_n', { n: z.saetze })}</div></li>
    })}</ul>
    {verlauf.length > 20 && !alleZeigen && <button class="zweit breit" onClick={() => setAlleZeigen(true)}>{t('uebungen.mehr')}</button>}
  </>
}
