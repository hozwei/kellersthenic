// Eigene Übungen (Anforderung A9): anlegen und ändern auch ohne Netz (Tabelle eigene_uebung im Abgleich), dem Admin zur
// Freigabe schicken, Einzelansicht ohne Animation mit eigenem Verlauf; für Admins die Prüfung (freigeben, mit Begründung
// ablehnen, dabei Felder ändern) mit Protokoll. Freigegebene Übungen anderer Personen kommen aus dem Offline-Index.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Eingabe, Feld, Meldung, StatusMarke, MuskelMarken } from './teile.jsx'
import { speichern, uuid7 } from './speicher.js'
import { indexLesen, vorbereiten, begriffeLesen } from './offline.js'
import { abgleichen } from './abgleich.js'
import { useWert, useZeilen } from './training.jsx'
import { begriffe } from './uebungen.jsx'
import { MeinVerlauf } from './auswertung.jsx'
import { ARTEN, SEITEN, ORTE, eigeneFuerApp, eigeneUebersicht } from '../../gemeinsam/coach/eigene.js'
import { FUNKTIONEN } from '../../gemeinsam/coach/geraete.js'
import SPRACHEN from 'ks:sprachen'

/** Sprachen, in denen die App Texte anbietet (eine Sprachdatei je Sprache); eine eigene Übung trägt eine davon (Voreinstellung de). */
const TEXTSPRACHEN = Object.keys(SPRACHEN)
const spracheName = (c) => t('sprache.name.' + c) === 'sprache.name.' + c ? c : t('sprache.name.' + c)

const LEER = { name: '', status: 'privat', muskeln_primaer: [], muskeln_sekundaer: [], funktionen: [], orte: [], daten: { art: 'kraft', seite: 'beidseitig', sprache: 'de', phasen: [] } }

/**
 * Alle eigenen Übungen, die die Person sieht: ihre eigenen aus dem Gerät (auch neu angelegte ohne Netz) und die
 * freigegebenen anderer aus dem Offline-Index. verfuegbar/nichtGewaehlt: Bewertung des Servers mit der Geräteauswahl
 * (für eine eben angelegte Übung noch unbekannt).
 */
export function useEigene() {
  const meine = useZeilen('eigene_uebung')
  const ix = useWert(indexLesen)
  return useMemo(() => {
    if (!meine) return null
    const ids = new Set(meine.map(z => z.id))
    const liste = [
      ...meine.map(z => ({ id: z.id, mein: true, version: z.version, abgelehnt_abgleich: z.abgelehnt || null, ...z.daten })),
      ...(ix?.eigene?.uebungen || []).filter(x => !ids.has(x.id) && x.status === 'freigegeben').map(x => ({ ...x, mein: false }))
    ]
    return { liste, verfuegbar: new Set(ix?.eigene?.verfuegbar || []), nichtGewaehlt: new Set(ix?.eigene?.nicht_gewaehlt || []), bekannt: new Set((ix?.eigene?.uebungen || []).map(x => x.id)) }
  }, [meine, ix])
}

/** Für Coach, Vorlagenprüfung und Auswahl: Übersichtszeilen der eigenen Übungen (nie vom Coach wählbar). */
export const eigeneZeilen = (e) => (e?.liste || []).map(x => ({ ...eigeneUebersicht(x), waehlbar: false }))

export function StatusEigene({ status }) {
  return <span class={'marke-klein eigene-' + status}>{t('eigene.status.' + status)}</span>
}

const zeilen = (text) => text.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 20).map(s => s.slice(0, 500))

/** Formular aller Felder (Besitzer und Admin). wert: Zeile wie in eigene_uebung, setzen(neu). */
export function EigeneFormular({ wert, setzen, gesperrt }) {
  const b = useWert(begriffeLesen)
  const d = wert.daten
  const setD = (k, v) => { const n = { ...d }; if (v === null || v === '' || (Array.isArray(v) && !v.length)) delete n[k]; else n[k] = v; setzen({ ...wert, daten: n }) }
  const muskeln = useMemo(() => (b ? Object.entries(b.muskeln).sort((x, y) => x[1].localeCompare(y[1], 'de')) : []), [b])
  const liste = (k) => <label class="feld"><span>{t('eigene.feld.' + k)}</span>
    <Eingabe mehrzeilig rows={3} disabled={gesperrt} wert={(d[k] || []).join('\n')} placeholder={t('eigene.eine_je_zeile')} uebernehmen={text => { setD(k, zeilen(text)) }} /></label>
  const text = (k, max, rows = 2) => <label class="feld"><span>{t('eigene.feld.' + k)}</span>
    <textarea rows={rows} maxLength={max} disabled={gesperrt} value={d[k] || ''} onInput={e => setD(k, e.currentTarget.value.trim() ? e.currentTarget.value : null)} /></label>
  const muskelWahl = (k) => <details class="wahl">
    <summary>{t('eigene.feld.' + k)}: {wert[k].length ? wert[k].map(m => b?.muskeln[m] || m).join(', ') : t('eigene.keine')}</summary>
    {!muskeln.length && <p class="leise">{t('training.katalog_fehlt')}</p>}
    <div class="raster">{muskeln.map(([m, name]) => <label key={m} class="schalter"><input type="checkbox" disabled={gesperrt} checked={wert[k].includes(m)}
      onChange={e => setzen({ ...wert, [k]: e.currentTarget.checked ? [...wert[k], m].slice(0, 20) : wert[k].filter(x => x !== m) })} /><span>{name}</span></label>)}</div>
  </details>
  const phasen = d.phasen || []
  const setPhase = (i, k, v) => setD('phasen', phasen.map((p, j) => { if (j !== i) return p; const n = { ...p }; if (v) n[k] = v; else delete n[k]; return n }))
  const training = d.training || {}
  const setT = (k, v) => { const n = { ...training }; if (v === null || v === '' || Number.isNaN(v)) delete n[k]; else n[k] = v; setD('training', Object.keys(n).length ? n : null) }
  const zahlFeld = (k, max) => <Feld label={t('eigene.training.' + k)} type="number" inputmode="numeric" min={k === 'saetze' ? 1 : 0} max={max} disabled={gesperrt} wert={training[k]}
    uebernehmen={text => { const v = text === '' ? null : Math.min(max, Math.max(k === 'saetze' ? 1 : 0, Math.round(Number(text)))); setT(k, v); return v === null || Number.isNaN(v) ? '' : String(v) }} />
  return <fieldset class="eigene-formular" disabled={gesperrt}>
    <Feld label={t('eigene.feld.name')} value={wert.name} maxLength={120} required onInput={e => setzen({ ...wert, name: e.currentTarget.value })} />
    <div class="raster">
      <label class="feld"><span>{t('eigene.feld.art')}</span><select value={d.art || 'kraft'} onChange={e => setD('art', e.currentTarget.value)}>
        {Object.keys(ARTEN).map(a => <option key={a} value={a}>{t('eigene.art.' + a)}</option>)}</select></label>
      <label class="feld"><span>{t('eigene.feld.seite')}</span><select value={d.seite || 'beidseitig'} onChange={e => setD('seite', e.currentTarget.value)}>
        {Object.keys(SEITEN).map(a => <option key={a} value={a}>{t('eigene.seite.' + a)}</option>)}</select></label>
      <label class="feld"><span>{t('eigene.feld.sprache')}</span><select data-sprache value={d.sprache || 'de'} onChange={e => setD('sprache', e.currentTarget.value)}>
        {[...new Set([...TEXTSPRACHEN, d.sprache || 'de'])].map(c => <option key={c} value={c}>{spracheName(c)}</option>)}</select></label>
      {['level', 'technik'].map(k => <label key={k} class="feld"><span>{t('eigene.feld.' + k)}</span><select value={d[k] ?? ''} onChange={e => setD(k, e.currentTarget.value ? Number(e.currentTarget.value) : null)}>
        <option value="">{t('eigene.offen')}</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></label>)}
    </div>
    <h3>{t('eigene.muskeln')}</h3>
    <p class="leise">{t('eigene.muskeln_hinweis')}</p>
    {muskelWahl('muskeln_primaer')}
    {muskelWahl('muskeln_sekundaer')}
    <h3>{t('eigene.geraete')}</h3>
    <details class="wahl">
      <summary>{wert.funktionen.length ? wert.funktionen.map(f => FUNKTIONEN[f]?.name || f).join(', ') : t('eigene.ohne_geraet')}</summary>
      <p class="leise">{t('eigene.geraete_hinweis')}</p>
      <div class="raster">{Object.entries(FUNKTIONEN).map(([f, x]) => <label key={f} class="schalter"><input type="checkbox" checked={wert.funktionen.includes(f)}
        onChange={e => setzen({ ...wert, funktionen: e.currentTarget.checked ? [...wert.funktionen, f].slice(0, 10) : wert.funktionen.filter(y => y !== f) })} /><span>{x.name}</span></label>)}</div>
    </details>
    <div class="aktionen">{ORTE.map(o => <label key={o} class="schalter"><input type="checkbox" checked={!wert.orte.length || wert.orte.includes(o)}
      onChange={e => { const an = e.currentTarget.checked; const jetzt = wert.orte.length ? wert.orte : ORTE; const n = an ? [...new Set([...jetzt, o])] : jetzt.filter(x => x !== o); setzen({ ...wert, orte: n.length === ORTE.length ? [] : n }) }} />
      <span>{t('eigene.ort.' + o)}</span></label>)}</div>
    <h3>{t('eigene.ablauf')}</h3>
    {text('voraussetzung', 1000)}
    {text('start', 2000)}
    <ol class="bloecke">{phasen.map((p, i) => <li key={i} class="unterkarte">
      <div class="raster">
        <Feld label={t('eigene.phase.phase')} value={p.phase || ''} maxLength={80} required onInput={e => setPhase(i, 'phase', e.currentTarget.value)} />
        <Feld label={t('eigene.phase.atmung')} value={p.atmung || ''} maxLength={200} placeholder={t('eigene.phase.atmung_platz')} onInput={e => setPhase(i, 'atmung', e.currentTarget.value)} />
        <Feld label={t('eigene.phase.tempo')} value={p.tempo || ''} maxLength={80} onInput={e => setPhase(i, 'tempo', e.currentTarget.value)} />
      </div>
      <Feld label={t('eigene.phase.bewegung')} value={p.bewegung || ''} maxLength={500} onInput={e => setPhase(i, 'bewegung', e.currentTarget.value)} />
      {!gesperrt && <button type="button" class="entfernen" onClick={() => setD('phasen', phasen.filter((_, j) => j !== i).map((x, j) => ({ ...x, nr: j + 1 })))}>{t('eigene.phase.weg')}</button>}
    </li>)}</ol>
    {!gesperrt && phasen.length < 12 && <button type="button" class="zweit" onClick={() => setD('phasen', [...phasen, { nr: phasen.length + 1, phase: '' }])}>{t('eigene.phase.neu')}</button>}
    {liste('dos')}{liste('donts')}{liste('stufen')}
    {text('wechselkriterium', 2000)}
    {text('abbruch', 1000)}
    {text('platz', 500, 1)}
    <h3>{t('eigene.training')}</h3>
    <div class="raster klein">{zahlFeld('saetze', 20)}{zahlFeld('wiederholungen', 1000)}{zahlFeld('dauer_s', 3600)}{zahlFeld('pause_s', 3600)}</div>
    <Feld label={t('eigene.training.hinweis')} value={training.hinweis || ''} maxLength={500} onInput={e => setT('hinweis', e.currentTarget.value || null)} />
  </fieldset>
}

/** Felder, die nur der Server setzt (Begründung, Zeiten); die App behält sie bis zur Antwort, der Server ignoriert sie. */
const lesefelder = (zeile) => (zeile ? { begruendung: zeile.daten.begruendung ?? null, eingereicht_am: zeile.daten.eingereicht_am ?? null, geprueft_am: zeile.daten.geprueft_am ?? null } : {})

/** Felder vor dem Speichern bereinigen (leere Phasen weg, Namen kürzen). */
function bereinigt(w, status) {
  const d = { ...w.daten }
  if (d.phasen) { d.phasen = d.phasen.filter(p => p.phase?.trim()).map((p, i) => ({ ...p, nr: i + 1, phase: p.phase.trim().slice(0, 80) })); if (!d.phasen.length) delete d.phasen }
  for (const k of ['voraussetzung', 'start', 'wechselkriterium', 'abbruch', 'platz']) if (typeof d[k] === 'string' && !d[k].trim()) delete d[k]
  return { name: w.name.trim().slice(0, 120) || t('eigene.ohne_name'), daten: d, muskeln_primaer: w.muskeln_primaer, muskeln_sekundaer: w.muskeln_sekundaer, funktionen: w.funktionen, orte: w.orte, status }
}

/** Nach dem Speichern: abgleichen und (mit Netz) den Index neu holen, damit Bewertung und Liste stimmen. */
/** Meldung über den Wechsel zur Ansicht hinweg (nach dem Anlegen). */
let meldungNachWechsel = null

const nachSpeichern = () => { if (navigator.onLine !== false) abgleichen().then(() => vorbereiten()).catch(() => {}) }

export function EigeneBearbeiten({ id }) {
  const meine = useZeilen('eigene_uebung')
  const [w, setW] = useState(null)
  const [ok, setOk] = useState(null)
  const [fehler, setFehler] = useState(null)
  const neu = id === 'neu'
  const zeile = meine?.find(z => z.id === id)
  // Prüfstand beim Öffnen: Entscheidet ein Admin inzwischen (Abgleich bringt eine neue Prüfzeit oder einen neuen Status),
  // wird nicht mehr mit dem alten Formular gespeichert, damit seine Entscheidung und Änderungen nicht still verloren gehen.
  const [offen, setOffen] = useState(null)
  // Dazu die Version, auf der das Formular aufbaut: ändert ein anderes Gerät die Übung inzwischen, legt der Server dessen Fassung
  // als Konflikt ab, statt sie still zu überschreiben.
  const stand = (z) => ({ status: z.daten.status, geprueft: z.daten.geprueft_am, version: z.version, fremd: z.fremd || 0 })
  useEffect(() => { if (!w && meine) { setW(zeile ? structuredClone(zeile.daten) : structuredClone(LEER)); setOffen(zeile ? stand(zeile) : null) } }, [meine])
  if (!w) return <p>{t('allgemein.laedt')}</p>
  if (!neu && !zeile) return <><a class="zurueck" href="#eigene">‹ {t('eigene.zurueck')}</a><p>{t('eigene.unbekannt')}</p></>
  const status = zeile?.daten.status || 'privat'
  // Eine neue Entscheidung hat eine neue Prüfzeit; eigenes Einreichen oder Zurückziehen leert sie nur (dann nicht veraltet).
  const veraltet = !!offen && !!zeile && !!zeile.daten.geprueft_am && zeile.daten.geprueft_am !== offen.geprueft
  const gesperrt = status === 'freigegeben' || veraltet
  const neuLaden = () => { setW(structuredClone(zeile.daten)); setOffen(stand(zeile)); setOk(null) }
  const basis = offen ? { version: offen.version, fremd: offen.fremd } : undefined
  const gespeichert = (z) => setOffen(o => (o ? { ...o, version: z.version, fremd: z.fremd || 0 } : o))
  async function sichern(einreichen) {
    setFehler(null)
    if (einreichen && !w.muskeln_primaer.length) return setFehler({ status: 400, message: t('eigene.muskeln_fehlen') })
    const ziel = einreichen ? 'eingereicht' : status === 'abgelehnt' ? 'abgelehnt' : status === 'eingereicht' ? 'eingereicht' : 'privat'
    const vid = neu ? uuid7() : id
    gespeichert(await speichern('eigene_uebung', vid, { ...lesefelder(zeile), ...bereinigt(w, ziel) }, { basis }))
    nachSpeichern()
    setOk(t(einreichen ? 'eigene.eingereicht_ok' : 'eigene.gespeichert'))
    if (neu) { meldungNachWechsel = t(einreichen ? 'eigene.eingereicht_ok' : 'eigene.gespeichert'); location.hash = '#eigene/' + vid }
  }
  async function zurueckziehen() { gespeichert(await speichern('eigene_uebung', id, { ...lesefelder(zeile), ...bereinigt(w, 'privat') }, { basis })); nachSpeichern(); setOk(t('eigene.zurueckgezogen')) }
  return <>
    <a class="zurueck" href={neu ? '#eigene' : '#eigene/' + id}>‹ {t(neu ? 'eigene.zurueck' : 'eigene.zur_ansicht')}</a>
    <h2 class="titel">{neu ? t('eigene.neu') : t('eigene.bearbeiten')}</h2>
    {!neu && <p class="marken"><StatusEigene status={status} /></p>}
    {status === 'abgelehnt' && zeile.daten.begruendung && <p class="meldung hinweis-admin">{t('eigene.abgelehnt_weil', { text: zeile.daten.begruendung })}</p>}
    {status === 'freigegeben' && <p class="meldung hinweis-admin">{t('eigene.freigegeben_gesperrt')}</p>}
    {veraltet && status !== 'freigegeben' && <p class="meldung hinweis-admin">{t('eigene.inzwischen_geprueft')} <button class="zweit klein" onClick={neuLaden}>{t('eigene.neu_laden')}</button></p>}
    {zeile?.abgelehnt && <p class="meldung fehler">{t('abgleich.' + zeile.abgelehnt.split('.')[1])}</p>}
    <p class="leise">{t('eigene.ohne_animation')}</p>
    <form class="karte" onSubmit={e => { e.preventDefault(); sichern(false) }}>
      <EigeneFormular wert={w} setzen={setW} gesperrt={gesperrt} />
      <Meldung fehler={fehler} ok={ok} />
      {!gesperrt && <div class="aktionen spalten-knoepfe">
        <button class="los">{t('eigene.speichern')}</button>
        {status !== 'eingereicht' && <button type="button" class="zweit" onClick={() => sichern(true)}>{t('eigene.einreichen')}</button>}
        {status === 'eingereicht' && <button type="button" class="zweit" onClick={zurueckziehen}>{t('eigene.zurueckziehen')}</button>}
      </div>}
      {!gesperrt && <p class="leise klein">{t('eigene.einreichen_hinweis')}</p>}
    </form>
  </>
}

/** Einzelansicht einer eigenen Übung (eigene vom Gerät, freigegebene aus Index oder Server). */
export function EigeneAnsicht({ id, ich }) {
  const e = useEigene()
  const [b, setB] = useState(null)
  const [fern, setFern] = useState(undefined)
  const [ok] = useState(() => { const m = meldungNachWechsel; meldungNachWechsel = null; return m })
  useEffect(() => { begriffe().then(setB).catch(() => {}) }, [])
  const x = e?.liste.find(y => y.id === id)
  useEffect(() => {
    // Nicht auf dem Gerät (z. B. Admin öffnet eine private Übung aus der Prüfung): beim Server fragen.
    if (e && !x && fern === undefined) api('/eigene/' + id).then(r => setFern(r)).catch(() => setFern(null))
  }, [e, x])
  if (!e || (!x && fern === undefined)) return <p>{t('allgemein.laedt')}</p>
  if (!x && !fern) return <><a class="zurueck" href="#eigene">‹ {t('eigene.zurueck')}</a><p>{t('eigene.unbekannt')}</p></>
  const u = x ? eigeneFuerApp(x) : fern.uebung
  const status = x?.status || fern.status
  const verf = e.verfuegbar.has(id) ? 'verfuegbar' : e.nichtGewaehlt.has(id) ? 'nicht_gewaehlt' : e.bekannt.has(id) ? 'nicht_verfuegbar' : null
  const kopf = [t('eigene.art.' + (u.art || 'kraft')), u.level && t('uebung.stufe') + ' ' + u.level, u.technik && t('uebung.technik') + ' ' + u.technik].filter(Boolean).join(' · ')
  const sprache = (x ? x.daten?.sprache : fern.uebung.sprache) || 'de'
  return <article class="uebung-seite">
    <a class="zurueck" href="#eigene">‹ {t('eigene.zurueck')}</a>
    <h2 class="titel">{u.name}</h2>
    <p class="leise">{kopf}</p>
    <div class="marken"><StatusEigene status={status} />{verf && <StatusMarke status={verf} />}<span class="marke-klein">{t('eigene.ohne_3d')}</span>
      {fern?.geloescht && <span class="marke-klein warn">{t('eigene.geloescht')}</span>}</div>
    <Meldung ok={ok} />
    {x?.mein && status === 'abgelehnt' && x.begruendung && <p class="meldung hinweis-admin">{t('eigene.abgelehnt_weil', { text: x.begruendung })}</p>}
    <div class="spalten">
      <section class="karte ablauf">
        <h3>{t('uebung.ablauf')}</h3>
        {u.start && <p><strong>{t('uebung.start')}</strong> {u.start}</p>}
        <ol class="schritte">{u.phasen.map(p => <li key={p.nr}><div class="schritt"><span class="nr" aria-hidden="true">{p.nr}</span><span class="text"><strong>{p.phase}</strong>{p.bewegung ? ' · ' + p.bewegung : ''}
          {(p.atmung || p.tempo) && <small>{p.atmung && <span class="atmung">{t('uebung.atmung')} {p.atmung}</span>}{p.atmung && p.tempo ? ' · ' : ''}{p.tempo}</small>}</span></div></li>)}</ol>
        {u.dos.length ? <><h4>{t('uebung.dos')}</h4><ul>{u.dos.map((y, i) => <li key={i}>{y}</li>)}</ul></> : null}
        {u.donts.length ? <><h4>{t('uebung.donts')}</h4><ul>{u.donts.map((y, i) => <li key={i}>{y}</li>)}</ul></> : null}
        {u.stufen.length ? <><h4>{t('uebung.stufen')}</h4><ol>{u.stufen.map((y, i) => <li key={i}>{y}</li>)}</ol></> : null}
        {u.wechselkriterium && <p class="leise">{u.wechselkriterium}</p>}
      </section>
      <div class="spalte">
        <section class="karte">
          <h3>{t('uebung.details')}</h3>
          <p class="muskel-zeile"><strong>{t('uebung.muskeln_primaer')}</strong> <MuskelMarken liste={u.muskeln.primaer} namen={b?.muskeln} /></p>
          {u.muskeln.sekundaer.length ? <p class="muskel-zeile"><strong>{t('uebung.muskeln_sekundaer')}</strong> <MuskelMarken liste={u.muskeln.sekundaer} namen={b?.muskeln} /></p> : null}
          <p data-textsprache={sprache}><strong>{t('eigene.feld.sprache')}:</strong> {spracheName(sprache)}</p>
          <p><strong>{t('eigene.geraete')}:</strong> {u.funktionen.length ? u.funktionen.map(f => FUNKTIONEN[f]?.name || f).join(', ') : t('eigene.ohne_geraet')}</p>
          {u.seite && <p><strong>{t('uebung.ausfuehrung')}:</strong> {u.seite}</p>}
          {u.voraussetzung && <p><strong>{t('uebung.voraussetzung')}</strong> {u.voraussetzung}</p>}
          {u.umgebung.platz && <p><strong>{t('uebung.platz')}</strong> {u.umgebung.platz}</p>}
          {u.training && (u.training.saetze || u.training.wiederholungen || u.training.dauer_s) ? <p><strong>{t('eigene.training')}:</strong> {[u.training.saetze && t('training.saetze_n', { n: u.training.saetze }),
            u.training.wiederholungen && t('training.wdh_n', { n: u.training.wiederholungen }), u.training.dauer_s && t('training.sek_n', { n: u.training.dauer_s })].filter(Boolean).join(' · ')}</p> : null}
          {u.training?.hinweis && <p class="leise">{u.training.hinweis}</p>}
        </section>
        {u.sicherheit.abbruch && <section class="karte"><h3>{t('uebung.sicherheit')}</h3><p>{u.sicherheit.abbruch}</p></section>}
        <p class="leise klein">{t('eigene.nicht_geprueft')}</p>
      </div>
    </div>
    <MeinVerlauf quelle="eigene" uebungId={id} />
    {x?.mein && <p class="aktionen"><a class="knopf zweit" href={'#eigene/' + id + '/bearbeiten'}>{t(status === 'freigegeben' ? 'eigene.ansehen_felder' : 'eigene.bearbeiten')}</a>
      {status !== 'freigegeben' && <button class="entfernen" onClick={async () => { if (confirm(t('eigene.loeschen_frage', { name: u.name }))) { await speichern('eigene_uebung', id, null, { loeschen: true }); location.hash = '#eigene' } }}>{t('eigene.loeschen')}</button>}</p>}
    {ich?.rolle === 'admin' && <p><a href={'#pruefung/' + id}>{t('pruefung.oeffnen')}</a></p>}
  </article>
}

export function EigeneListe() {
  const e = useEigene()
  useEffect(() => { if (navigator.onLine !== false) vorbereiten().catch(() => {}) }, [])
  if (!e) return <p>{t('allgemein.laedt')}</p>
  const meine = e.liste.filter(x => x.mein).sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const andere = e.liste.filter(x => !x.mein).sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const zeile = (x) => <li key={x.id} class="karte uebung">
    <a href={'#eigene/' + x.id}><strong>{x.name}</strong></a>
    <div class="marken">{x.mein && <StatusEigene status={x.status} />}
      {e.verfuegbar.has(x.id) ? <StatusMarke status="verfuegbar" /> : e.nichtGewaehlt.has(x.id) ? <StatusMarke status="nicht_gewaehlt" /> : null}
      {x.abgelehnt_abgleich && <span class="marke-klein warn">{t('eigene.nicht_uebernommen')}</span>}</div>
    {x.mein && x.status === 'abgelehnt' && x.begruendung && <p class="leise">{t('eigene.abgelehnt_weil', { text: x.begruendung })}</p>}
  </li>
  return <>
    <a class="zurueck" href="#uebungen">‹ {t('eigene.zu_uebungen')}</a>
    <h2 class="titel">{t('eigene.titel')}</h2>
    <p class="leise">{t('eigene.erklaerung')}</p>
    <a class="knopf los" href="#eigene/neu">{t('eigene.neu')}</a>
    <h2 class="abschnitt">{t('eigene.meine')}</h2>
    {!meine.length && <p class="leise">{t('eigene.keine_eigenen')}</p>}
    <ul class="liste">{meine.map(zeile)}</ul>
    <h2 class="abschnitt">{t('eigene.installation')}</h2>
    {!andere.length && <p class="leise">{t('eigene.keine_freigegebenen')}</p>}
    <ul class="liste">{andere.map(zeile)}</ul>
  </>
}

/** Prüfung durch Admins: Liste nach Status, je Übung Formular, Begründung, Freigeben/Ablehnen, Protokoll. */
export function Pruefung({ id }) {
  const [status, setStatus] = useState('eingereicht')
  const [liste, setListe] = useState(null)
  const [fehler, setFehler] = useState(null)
  const laden = () => api('/eigene/pruefung?status=' + status).then(setListe).catch(setFehler)
  useEffect(() => { laden() }, [status])
  const offen = id && liste?.find(x => x.id === id)
  return <>
    <p class="leise">{t('pruefung.hinweis')}</p>
    <label class="feld"><span>{t('pruefung.zeigen')}</span><select value={status} onChange={e => setStatus(e.currentTarget.value)}>
      {['eingereicht', 'freigegeben', 'abgelehnt', 'privat', 'alle'].map(s => <option key={s} value={s}>{t('pruefung.status.' + s)}</option>)}</select></label>
    <Meldung fehler={fehler} />
    {liste && !liste.length && <p class="karte">{t('pruefung.leer')}</p>}
    {id && liste && !offen && status !== 'alle' && <button class="zweit" onClick={() => setStatus('alle')}>{t('pruefung.alle_zeigen')}</button>}
    <ul class="liste">{liste?.map(x => <li key={x.id} class="karte">
      <a href={'#pruefung/' + x.id}><strong>{x.name}</strong></a> <span class="leise">· {x.benutzer}</span>
      <div class="marken"><StatusEigene status={x.status} />{x.eingereicht_am && <span class="marke-klein">{t('pruefung.eingereicht_am', { zeit: new Date(x.eingereicht_am).toLocaleString('de-DE') })}</span>}</div>
      {x.id === id && <PruefungEintrag key={x.id + ':' + x.version} x={x} fertig={laden} />}
    </li>)}</ul>
  </>
}

function PruefungEintrag({ x, fertig }) {
  const [w, setW] = useState(() => structuredClone({ name: x.name, daten: x.daten, muskeln_primaer: x.muskeln_primaer, muskeln_sekundaer: x.muskeln_sekundaer, funktionen: x.funktionen, orte: x.orte }))
  const [begruendung, setBegruendung] = useState('')
  const [fehler, setFehler] = useState(null)
  const [ok, setOk] = useState(null)
  const [protokoll, setProtokoll] = useState(null)
  useEffect(() => { api(`/eigene/${x.id}/protokoll`).then(setProtokoll).catch(() => setProtokoll([])) }, [x.id])
  async function entscheiden(aktion) {
    setFehler(null); setOk(null)
    const b = bereinigt(w, x.status)
    const aenderung = Object.fromEntries(['name', 'daten', 'muskeln_primaer', 'muskeln_sekundaer', 'funktionen', 'orte'].filter(k => JSON.stringify(b[k]) !== JSON.stringify(x[k])).map(k => [k, b[k]]))
    try {
      await api(`/eigene/${x.id}/pruefung`, { methode: 'POST', daten: { aktion, version: x.version, begruendung: begruendung.trim() || null, ...(Object.keys(aenderung).length ? { aenderung } : {}) } })
      setOk(t(aktion === 'freigeben' ? 'pruefung.freigegeben' : 'pruefung.abgelehnt')); fertig()
      vorbereiten().catch(() => {})
    } catch (e) { setFehler(e) }
  }
  return <div class="pruefung">
    <EigeneFormular wert={w} setzen={setW} />
    <label class="feld"><span>{t('pruefung.begruendung')}</span>
      <textarea rows={3} maxLength={1000} value={begruendung} placeholder={t('pruefung.begruendung_platz')} onInput={e => setBegruendung(e.currentTarget.value)} /></label>
    <Meldung fehler={fehler} ok={ok} />
    <div class="aktionen">
      {['eingereicht', 'abgelehnt'].includes(x.status) && <button class="los klein" onClick={() => entscheiden('freigeben')}>{t('pruefung.freigeben')}</button>}
      {['eingereicht', 'freigegeben'].includes(x.status) && <button class="entfernen" onClick={() => entscheiden('ablehnen')}>{t(x.status === 'freigegeben' ? 'pruefung.zurueckziehen' : 'pruefung.ablehnen')}</button>}
    </div>
    {x.status === 'privat' && <p class="leise">{t('pruefung.privat')}</p>}
    {protokoll?.length > 0 && <details><summary>{t('pruefung.protokoll', { n: protokoll.length })}</summary>
      <ul>{protokoll.map((p, i) => <li key={i}>{new Date(p.zeit).toLocaleString('de-DE')} · {p.wer || '–'} · {t('pruefung.aktion.' + p.aktion.split('.')[1])}
        {p.angaben.geaendert?.length ? ' · ' + t('pruefung.geaendert', { felder: p.angaben.geaendert.join(', ') }) : ''}{p.angaben.begruendung ? ' · „' + p.angaben.begruendung + '“' : ''}</li>)}</ul></details>}
  </div>
}
