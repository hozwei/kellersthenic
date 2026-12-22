// Übungsliste (Suche, Filter und Sortierung in uebungsfilter.jsx) und Einzelansicht mit 3D-Ansicht.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Auswahl, Meldung, StatusMarke, muskelGruppe, MuskelMarken, rollbereich, rollOben } from './teile.jsx'
import { begriffeLesen, indexLesen, uebersichtLesen, uebungDaten } from './offline.js'
import { alle } from './speicher.js'
import { MeinVerlauf } from './auswertung.jsx'
import { einzelquelle } from '../../gemeinsam/quelle.js'
import { eigeneUebersicht } from '../../gemeinsam/coach/eigene.js'
import { Pruefangaben } from './fachpruefung.jsx'
import { FuerMichAusblenden } from './ausgeblendet.jsx'
import { abfrage, filterLesen, filterMerken, gesetzt, Listenkopf, OHNE_FILTER, suche } from './uebungsfilter.jsx'
import { passt, sortieren } from '../../gemeinsam/uebungsliste.js'

let begriffeCache = null
export const begriffe = () => (begriffeCache ??= api('/katalog/begriffe').catch(async e => {
  begriffeCache = null
  const b = e.status === 0 ? await begriffeLesen().catch(() => null) : null
  if (b) return b
  throw e
}))

/** Ohne Netz: Liste aus der Übersicht auf dem Gerät, bewertet mit dem zuletzt geladenen Stand der eigenen Geräteauswahl. */
async function offlineListe(filter) {
  const [u, ix] = await Promise.all([uebersichtLesen(), indexLesen()])
  if (!u || !ix) return null
  // Mit Ort: dort verfügbar oder nicht; anderswo Verfügbares zählt als „mit weiteren Geräten“
  const bewertung = (x) => {
    const hier = new Set(filter.ort ? x?.verfuegbar_je_ort?.[filter.ort] || [] : x?.verfuegbar || [])
    const weitere = new Set([...(x?.nicht_gewaehlt || []), ...(x?.verfuegbar || [])])
    return (id) => (hier.has(id) ? 'verfuegbar' : weitere.has(id) ? 'nicht_gewaehlt' : 'nicht_verfuegbar')
  }
  const katalog = bewertung(ix), selbst = bewertung(ix.eigene)
  // Eigene Übungen: die eigenen vom Gerät, freigegebene aus dem Index (Bewertung des Servers; neue ohne Bewertung gelten als verfügbar).
  const meine = (await alle('eigene_uebung').catch(() => [])).map(z => ({ id: z.id, mein: true, ...z.daten }))
  const ids = new Set(meine.map(x => x.id)), bekannt = new Set((ix.eigene?.uebungen || []).map(x => x.id))
  const eigene = [...meine, ...(ix.eigene?.uebungen || []).filter(x => !ids.has(x.id) && x.status === 'freigegeben').map(x => ({ ...x, mein: false }))]
    .map(x => ({ ...eigeneUebersicht(x), eigene: { status: x.status, mein: x.mein }, status: bekannt.has(x.id) ? selbst(x.id) : 'verfuegbar', aufbau: false, orte: [] }))
  const f = { ...filter, q: suche(filter) }
  const zeilen = [...u.uebungen.map(x => ({ ...x, status: katalog(x.id), aufbau: false, orte: [] })), ...eigene]
    .filter(x => (filter.status === 'alle' || x.status === filter.status) && passt(x, f))
  return { orte: ix.orte || [], anzahl: zeilen.length, uebungen: sortieren(zeilen, filter.sortierung, filter.richtung), offline: true }
}

export function Uebungen() {
  const [filter, setFilter] = useState(filterLesen)
  const [offen, setOffen] = useState(false)
  const [daten, setDaten] = useState(null)
  const [b, setB] = useState(null)
  const [fehler, setFehler] = useState(null)
  const [anzahl, setAnzahl] = useState(60)
  useEffect(() => { begriffe().then(setB).catch(setFehler) }, [])
  useEffect(() => {
    filterMerken(filter)
    let aktuell = true // eine spätere Antwort auf einen älteren Filter zählt nicht mehr
    const zeit = setTimeout(() => {
      setFehler(null)
      api('/katalog/uebungen?' + abfrage(filter)).catch(async e => {
        const d = e.status === 0 ? await offlineListe(filter).catch(() => null) : null
        if (d) return d
        // Ein gemerkter Ort kann inzwischen gelöscht sein: ohne ihn weiter statt mit einer Fehlermeldung
        if (e.status === 404 && filter.ort) { if (aktuell) setFilter({ ...filter, ort: '' }); return null }
        throw e
      }).then(d => { if (aktuell && d) { setDaten(d); setAnzahl(60) } }).catch(e => { if (aktuell) setFehler(e) })
    }, filter.q ? 250 : 0)
    return () => { aktuell = false; clearTimeout(zeit) }
  }, [filter])
  // Keine Treffer mit den eigenen Geräten: zählen, wie viele es mit weiteren Geräten gäbe (Befund 5, „Suche gibt 0 treffer“)
  const [andere, setAndere] = useState(null)
  useEffect(() => {
    setAndere(null)
    if (!daten || daten.anzahl || daten.offline || filter.status === 'alle') return
    let aktuell = true
    api('/katalog/uebungen?' + abfrage({ ...filter, status: 'alle' })).then(d => { if (aktuell) setAndere(d.anzahl || null) }).catch(() => {})
    return () => { aktuell = false }
  }, [daten])
  const orte = useMemo(() => (daten?.orte || []).filter(o => o.id), [daten])
  const orteNamen = useMemo(() => new Map(orte.map(o => [o.id, o.name])), [orte])
  const mitTechnik = filter.sortierung === 'technik' || filter.technik.length > 0
  const gefiltert = suche(filter) || gesetzt(filter, b, orte).length > 0
  return <>
    <Listenkopf filter={filter} setFilter={setFilter} b={b} orte={orte} anzahl={daten ? daten.anzahl : null} offen={offen} setOffen={setOffen} />
    <Meldung fehler={fehler} />
    {daten?.offline && <p class="meldung hinweis-admin">{t('uebungen.offline')}</p>}
    {daten && !daten.anzahl && filter.status !== 'alle' && andere > 0 && <div class="karte panel leer-andere"><p>{t(suche(filter) ? 'uebungen.leer_andere_suche' : 'uebungen.leer_andere', { n: andere, q: suche(filter) })}</p>
      <div class="aktionen"><button class="los" onClick={() => setFilter({ ...filter, status: 'alle' })}>{t('uebungen.alle_zeigen', { n: andere })}</button><a class="knopf zweit" href="#geraete">{t('nav.geraete')}</a></div></div>}
    {daten && !daten.anzahl && !andere && (gefiltert
      ? <div class="karte panel leer-filter"><p>{t('uebungen.leer_filter')}</p><div class="aktionen"><button class="zweit" onClick={() => setFilter({ ...filter, ...OHNE_FILTER, q: '' })}>{t('uebungen.filter_zuruecksetzen')}</button></div></div>
      : filter.status === 'verfuegbar' && <p class="karte">{t('uebungen.leer')} <a href="#geraete">{t('nav.geraete')}</a></p>)}
    <ul class="liste">{daten?.uebungen.slice(0, anzahl).map(u => <li key={u.id} class="karte uebung">
      {/* Stufe als farbige Plakette (1 Mint bis 5 Pink); der Text darunter nennt sie für Vorleseprogramme */}
      <span class="stufe" data-stufe={u.level ?? ''} aria-hidden="true"><small>{t('uebungen.stufe_kurz')}</small>{u.level ?? '–'}</span>
      <div class="uebung-text">
      <a href={(u.eigene ? '#eigene/' : '#uebung/') + u.id}><strong>{u.name}</strong></a>
      <div class="leise">{u.eigene ? t(u.eigene.mein ? 'eigene.marke_meine' : 'eigene.marke_installation') : u.grunduebung}{u.variante ? ' · ' + u.variante : ''}<span class="nur-vorleser"> · {t('uebungen.stufe', { n: u.level ?? '–' })}</span></div>
      <div class="marken">
        {u.orte.length > 1 ? u.orte.filter(o => o.status === u.status).map(o => <span key={o.ort_id} class="marke-klein">{orteNamen.get(o.ort_id)}</span>) : null}
        {/* Der Umfang steht schon über der Liste; an der Übung nur, wenn er sich unterscheiden kann oder ein Aufbau nötig ist */}
        {(filter.status === 'alle' || u.aufbau) && <StatusMarke status={u.status} aufbau={u.aufbau} />}
        {u.animation && <span class="marke-klein drei-marke">{t('uebungen.3d')}</span>}
        {mitTechnik && <span class="marke-klein">{t('uebung.technik')} {u.technik ?? '–'}</span>}
        {u.eigene && <span class="marke-klein eigene-marke">{t('eigene.marke')}{u.eigene.mein && u.eigene.status !== 'freigegeben' ? ' · ' + t('eigene.status.' + u.eigene.status) : ''}</span>}
        {u.ausgeblendet && <span class="marke-klein warn">{t('katalog.ausgeblendet')}</span>}
        {u.angepasst && <span class="marke-klein">{t('katalog.angepasst')}</span>}
        {b && u.muskeln_primaer.slice(0, 3).map(m => <span key={m} class="marke-klein muskel" data-gruppe={muskelGruppe(m)}>{b.muskeln[m] || m}</span>)}
      </div>
      </div>
    </li>)}</ul>
    {daten && daten.uebungen.length > anzahl && <button class="zweit breit" onClick={() => setAnzahl(anzahl + 100)}>{t('uebungen.mehr')}</button>}
    {/* Am Ende der Liste statt im Kopf: gezeigt wird, was mit den eigenen Geräten geht */}
    {daten?.anzahl > 0 && daten.anzahl <= anzahl && filter.status === 'verfuegbar' && <p class="leise listenende">{t('uebungen.ende')} <button type="button" class="textlink" onClick={() => setFilter({ ...filter, status: 'alle' })}>{t('uebungen.ende_alle')}</button></p>}
  </>
}

/**
 * 3D-Ansicht im Rahmen (/3d/). Die Animation zeigt die Atmung der Ausführung animation.atmung; deren Phasen gibt die
 * App mit (postMessage, nur gleicher Ursprung), damit angepasste Texte der Installation gelten. Ohne Netz kommen sie aus
 * dem Block auf dem Gerät; fehlen sie, zeigt die Ansicht den mitgelieferten Text.
 * Der Rahmen ist so hoch wie sein Inhalt (ks-hoehe), es gibt kein inneres Scrollen. Die Ansicht meldet die laufende
 * Phase (ks-phase, für den Ablauf) und Stellen zum Hinscrollen (ks-zeigen); springen() setzt die Animation auf eine Phase.
 */
const KATALOG_ID = /^UEB-\d{6}(-A\d{2})?$/
const ATEMART = ['ein', 'aus', 'neutral']
function Drei({ animation, id, phasen, beiPhase, steuerung, folgt }) {
  const rahmen = useRef(null)
  const [hoehe, setHoehe] = useState(0)
  const quelle = animation.atmung && KATALOG_ID.test(animation.atmung) ? animation.atmung : null
  useEffect(() => {
    let aus = false, texte = null
    const fenster = () => rahmen.current?.contentWindow
    const senden = () => { const w = fenster(); if (w && texte) w.postMessage({ art: 'ks-atmung', katalog: quelle, phasen: texte }, location.origin) }
    const hoeren = (e) => {
      if (e.origin !== location.origin || !e.source || e.source !== fenster()) return
      const d = e.data
      if (!d || typeof d.art !== 'string') return
      if (d.art === 'ks-hoehe' && Number.isFinite(d.hoehe)) {
        setHoehe(Math.min(20000, Math.max(200, Math.round(d.hoehe))))
        if (!fensterGemeldet) fensterMelden()
      } else if (d.art === 'ks-phase') beiPhase?.(quelle && d.katalog === quelle && Number.isInteger(d.nr) ? { nr: d.nr, art: ATEMART.includes(d.art_atmung) ? d.art_atmung : null } : null)
      else if (d.art === 'ks-uebung' && folgt && KATALOG_ID.test(d.katalog || '') && d.katalog !== id) {
        // Griffwechsel in der Ansicht: auf die Seite dieser Ausführung wechseln, ohne nach oben zu scrollen.
        history.pushState({ ohneScroll: true }, '', '#uebung/' + d.katalog)
        dispatchEvent(new HashChangeEvent('hashchange'))
      }
      else if (d.art === 'ks-zeigen' && Number.isFinite(d.y)) {
        const oben = rollOben(rahmen.current) + d.y - 12
        rollbereich().scrollTo({ top: Math.max(0, oben), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      } else if (d.art === 'ks-bereit' && quelle && d.katalog === quelle) senden()
    }
    addEventListener('message', hoeren)
    // Fensterhöhe an die Ansicht: sie begrenzt damit die Szene (der Rahmen selbst ist so hoch wie sein Inhalt). Gemeldet beim
    // Laden, bei der ersten Höhe aus der Ansicht und bei jeder Größenänderung.
    let fensterGemeldet = false
    const fensterMelden = () => { const w = fenster(); if (w) { fensterGemeldet = true; w.postMessage({ art: 'ks-fenster', hoehe: innerHeight }, location.origin) } }
    rahmen.current?.addEventListener('load', fensterMelden)
    addEventListener('resize', fensterMelden)
    if (steuerung) steuerung.current = {
      // Tipp auf eine Phase im Ablauf: Animation dort anhalten und, falls nötig, zur Szene scrollen.
      springen(nr) {
        const w = fenster()
        if (!w || !quelle) return
        w.postMessage({ art: 'ks-springen', katalog: quelle, nr }, location.origin)
        const r = rahmen.current.getBoundingClientRect()
        if (r.top < 0 || r.top > innerHeight * 0.5) rollbereich().scrollTo({ top: Math.max(0, rollOben(rahmen.current) - 12), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      }
    }
    if (quelle) {
      const holen = quelle === id ? Promise.resolve(phasen)
        : api('/katalog/uebungen/' + encodeURIComponent(quelle)).then(d => d.uebung?.phasen)
          .catch(async e => e.status === 0 ? (await uebungDaten(quelle).catch(() => null))?.daten?.phasen : null)
      holen.then(p => {
        if (aus || !Array.isArray(p)) return
        texte = p.map(x => ({ nr: x.nr, phase: x.phase, atmung: x.atmung }))
        senden()
      }).catch(() => {})
    }
    return () => { aus = true; removeEventListener('message', hoeren); removeEventListener('resize', fensterMelden); rahmen.current?.removeEventListener('load', fensterMelden); if (steuerung) steuerung.current = null }
  }, [quelle, id, phasen, folgt])
  const anker = 'uebung=' + encodeURIComponent(animation.id) + (quelle ? '&katalog=' + quelle : '')
  return <section class="drei">
    <iframe ref={rahmen} title={t('uebung.3d_titel')} src={'/3d/index.html#' + anker} loading="lazy" referrerpolicy="same-origin" allow="fullscreen"
      style={hoehe ? { height: hoehe + 'px' } : undefined} class={hoehe ? 'bereit' : undefined} />
    {!animation.genau && <p class="leise klein">{t('uebung.3d_beispiel')}</p>}
  </section>
}

const FELDER = ['name', 'voraussetzung', 'start', 'wechselkriterium']

function Anpassen({ id, d, neu }) {
  const a = d.anpassung?.daten || {}
  const [werte, setWerte] = useState(() => Object.fromEntries([...FELDER, 'level', 'technik'].map(f => [f, a[f] ?? ''])))
  const [fehler, setFehler] = useState(null)
  const [ok, setOk] = useState(null)
  async function tun(fn, text) { setFehler(null); setOk(null); try { await fn(); setOk(text); neu() } catch (e) { setFehler(e) } }
  const speichern = (ev) => {
    ev.preventDefault()
    // Felder der Anpassung, die das Formular nicht zeigt (dos, donts, stufen, training …), bleiben erhalten.
    const daten = Object.fromEntries(Object.entries(a).filter(([f]) => !FELDER.includes(f) && f !== 'level' && f !== 'technik'))
    for (const f of FELDER) if (werte[f].trim()) daten[f] = werte[f].trim()
    for (const f of ['level', 'technik']) if (werte[f]) daten[f] = Number(werte[f])
    tun(() => api('/katalog/anpassungen/' + id, { methode: 'PUT', daten: { daten } }), t('katalog.gespeichert'))
  }
  return <section class="karte">
    <h2>{t('katalog.anpassen')}</h2>
    <p class="leise">{t('katalog.anpassen_hinweis')}</p>
    <Meldung fehler={fehler} ok={ok} />
    <div class="aktionen">
      <button class="zweit" onClick={() => tun(() => api('/katalog/anpassungen/' + id, { methode: 'PUT', daten: { ausgeblendet: !d.ausgeblendet } }), t('katalog.gespeichert'))}>
        {t(d.ausgeblendet ? 'katalog.einblenden' : 'katalog.ausblenden')}</button>
      {d.anpassung && <button class="entfernen" onClick={() => confirm(t('katalog.zuruecksetzen_frage')) && tun(() => api('/katalog/anpassungen/' + id, { methode: 'DELETE' }), t('katalog.gespeichert'))}>
        {t('katalog.zuruecksetzen')}</button>}
    </div>
    {d.konflikt ? <p class="meldung fehler">{t('katalog.konflikt_offen')} <a href="#katalog">{t('nav.katalog')}</a></p> : <form onSubmit={speichern}>
      {FELDER.map(f => <label key={f} class="feld"><span>{t('katalog.feld.' + f)}</span>
        <textarea rows={f === 'name' ? 1 : 3} maxLength={f === 'name' ? 120 : 2000} placeholder={d.mitgeliefert?.[f] ?? d.uebung[f] ?? ''} value={werte[f]}
          onInput={e => setWerte({ ...werte, [f]: e.currentTarget.value })} /></label>)}
      <div class="raster">
        {['level', 'technik'].map(f => <Auswahl key={f} label={t('katalog.feld.' + f)} wert={String(werte[f])} setzen={v => setWerte({ ...werte, [f]: v })}
          optionen={[['', t('katalog.wie_mitgeliefert', { wert: (d.mitgeliefert ?? d.uebung)[f] ?? '–' })], ...[1, 2, 3, 4, 5].map(n => [String(n), String(n)])]} />)}
      </div>
      <button class="los">{t('katalog.speichern')}</button>
    </form>}
  </section>
}

/** Quelle als Dank, nur wenn sie zu genau dieser Ausführung etwas Eigenes beigetragen hat (gemeinsam/quelle.js). */
function Einzelquelle({ u }) {
  const q = einzelquelle(u)
  if (!q) return null
  const werk = q.werk || q.anbieter
  return <section class="karte" data-einzelquelle>
    <h3>{t('quelle.titel')}</h3>
    <p class="leise klein">{t('quelle.dank')}</p>
    <p>{q.url ? <a href={q.url} target="_blank" rel="noopener noreferrer">{werk}</a> : <strong>{werk}</strong>}
      {[q.urheber, q.ausgabe, q.url && q.werk ? q.anbieter : null].filter(Boolean).map(x => <span key={x}> · {x}</span>)}</p>
    {(q.stelle || q.seite || q.pdfSeite) && <p class="leise klein">{[q.stelle && t('quelle.stelle', { stelle: q.stelle }), q.seite && t('quelle.seite', { seite: q.seite }),
      q.pdfSeite && t('quelle.pdf_seite', { seite: q.pdfSeite })].filter(Boolean).join(' · ')}</p>}
  </section>
}

export function Uebung({ id, ich }) {
  const [d, setD] = useState(null)
  const [b, setB] = useState(null)
  const [orte, setOrte] = useState(new Map())
  const [fehler, setFehler] = useState(null)
  const [phase, setPhase] = useState(null)
  const steuerung = useRef(null)
  const laden = () => api('/katalog/uebungen/' + encodeURIComponent(id)).then(setD).catch(async e => {
    // Ohne Netz aus dem Block auf dem Gerät (vorher geladen oder im Cache des Service Workers).
    const o = e.status === 0 ? await uebungDaten(id).catch(() => null) : null
    if (o?.daten) setD({ uebung: o.daten, orte: [], animation: o.zeile.animation, version: o.daten.version, pruefsumme: '', konflikt: false, ausgeblendet: false, offline: true })
    else setFehler(e)
  })
  useEffect(() => {
    setPhase(null)
    laden(); begriffe().then(setB).catch(() => {})
    api('/geraete').then(g => setOrte(new Map(g.orte.map(o => [o.id, o.name])))).catch(() => {})
  }, [id])
  if (fehler) return <><a class="zurueck" href="#uebungen">‹ {t('uebung.zurueck')}</a><Meldung fehler={fehler} /></>
  if (!d) return <p>{t('allgemein.laedt')}</p>
  const u = d.uebung
  // Der Ablauf folgt der Animation nur, wenn sie die Phasen genau dieser Ausführung zeigt (Atmung derselben Katalog-ID).
  const folgt = d.animation && d.animation.atmung === (u.id ?? id)
  const kopf = [u.ordnung?.grunduebung, u.ordnung?.variante, t('uebung.stufe') + ' ' + (u.level ?? '–'), t('uebung.technik') + ' ' + (u.technik ?? '–')].filter(Boolean).join(' · ')
  return <article class="uebung-seite">
    <a class="zurueck" href="#uebungen">‹ {t('uebung.zurueck')}</a>
    <div class="titel-zeile"><span class="stufe" data-stufe={u.level ?? ''} aria-hidden="true"><small>{t('uebungen.stufe_kurz')}</small>{u.level ?? '–'}</span><h2 class="titel">{u.name}</h2></div>
    <p class="leise">{kopf}</p>
    <div class="marken">{d.orte.map(o => <span key={o.ort_id ?? 'x'} class={'marke-klein status-' + o.status}>{o.ort_id ? orte.get(o.ort_id) + ': ' : ''}{t('status.' + o.status)}
      {o.fehlt?.length ? ' (' + o.fehlt.map(f => b?.funktionen[f] || f).join(', ') + ')' : ''}</span>)}</div>
    {d.animation && <Drei animation={d.animation} id={u.id ?? id} phasen={u.phasen} beiPhase={setPhase} steuerung={steuerung} folgt={folgt} />}
    <div class="spalten">
      <section class="karte ablauf">
        <h3>{t('uebung.ablauf')}</h3>
        {u.start && <p><strong>{t('uebung.start')}</strong> {u.start}</p>}
        <ol class="schritte">{(u.phasen || []).map(p => {
          const jetzt = folgt && phase?.nr === p.nr
          const inhalt = <><span class="nr" aria-hidden="true">{p.nr}</span><span class="text"><strong>{p.phase}</strong>{p.bewegung ? ' · ' + p.bewegung : ''}
            {(p.atmung || p.tempo) && <small>{p.atmung && <span class="atmung">{t('uebung.atmung')} {p.atmung}</span>}{p.atmung && p.tempo ? ' · ' : ''}{p.tempo}</small>}</span></>
          return <li key={p.nr} class={jetzt ? 'jetzt' : undefined} data-art={jetzt ? phase.art || undefined : undefined} aria-current={jetzt ? 'step' : undefined}>
            {folgt ? <button class="schritt" onClick={() => steuerung.current?.springen(p.nr)} title={t('uebung.springen', { nr: p.nr, phase: p.phase })}>{inhalt}</button>
              : <div class="schritt">{inhalt}</div>}
          </li>
        })}</ol>
        {u.dos?.length ? <><h4>{t('uebung.dos')}</h4><ul>{u.dos.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
        {u.donts?.length ? <><h4>{t('uebung.donts')}</h4><ul>{u.donts.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
        {u.stufen?.length ? <><h4>{t('uebung.stufen')}</h4><ol>{u.stufen.map((x, i) => <li key={i}>{x}</li>)}</ol></> : null}
        {u.wechselkriterium && <p class="leise">{u.wechselkriterium}</p>}
      </section>
      <div class="spalte">
        <section class="karte">
          <h3>{t('uebung.details')}</h3>
          <p class="muskel-zeile"><strong>{t('uebung.muskeln_primaer')}</strong> <MuskelMarken liste={u.muskeln?.primaer} namen={b?.muskeln} /></p>
          {u.muskeln?.sekundaer?.length ? <p class="muskel-zeile"><strong>{t('uebung.muskeln_sekundaer')}</strong> <MuskelMarken liste={u.muskeln.sekundaer} namen={b?.muskeln} /></p> : null}
          {u.seite && <p><strong>{t('uebung.ausfuehrung')}:</strong> {u.seite}</p>}
          {u.voraussetzung && <p><strong>{t('uebung.voraussetzung')}</strong> {u.voraussetzung}</p>}
          {u.umgebung?.platz && <p><strong>{t('uebung.platz')}</strong> {u.umgebung.platz}</p>}
          <p class="leise klein">{id} · {t('uebung.katalogstand', { v: d.version ?? '–' })}</p>
        </section>
        <Pruefangaben u={u} />
        <Einzelquelle u={u} />
        {u.sicherheit?.abbruch && <section class="karte"><h3>{t('uebung.sicherheit')}</h3><p>{u.sicherheit.abbruch}</p>
          {u.sicherheit.allgemein && <p class="leise">{u.sicherheit.allgemein}</p>}</section>}
      </div>
    </div>
    <MeinVerlauf quelle="katalog" uebungId={id} />
    {/^UEB-/.test(u.id ?? id) && <FuerMichAusblenden id={u.id ?? id} grundId={u.ordnung?.grund_id} grunduebung={u.ordnung?.grunduebung} />}
    {d.offline && <p class="leise">{t('uebung.offline')}</p>}
    {ich.rolle === 'admin' && !d.offline && <Anpassen key={d.pruefsumme + JSON.stringify(d.anpassung)} id={id} d={d} neu={laden} />}
  </article>
}
