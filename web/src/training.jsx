// Training ohne Netz: „Meine Einheiten“ (Vorlagen mit Fassung, Ziel und Vorschau), „Heute verwenden“ mit derselben
// Tagesprüfung wie beim Vorschlag, Wiederholen, kurze Version, Einheit frei oder aus Vorlage, Sätze mit festen Kennungen,
// eine Rückmeldung je Übung, „Heute tauschen“, „Heute auslassen“, „Ausblenden“, „Zu schwer“ mit Folgen, Zusammenfassung,
// Verlauf. Alles liegt zuerst auf dem Gerät (speicher.js) und wird abgeglichen.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Eingabe, Feld, Meldung, bereichGruppe } from './teile.jsx'
import { aendern, alle, ereignisse, holen, metaLesen, metaSchreiben, speichern, uuid7 } from './speicher.js'
import { begriffeLesen, indexLesen, offlineEreignisse, uebersichtLesen, vorabLaden, vorbereiten } from './offline.js'
import { vorlagePruefen } from '../../gemeinsam/coach/aktionen.js'
import { RUECKKEHR_TAGE, blockMinuten } from '../../gemeinsam/coach/planung.js'
import { eigeneZeilen, useEigene } from './eigene.jsx'
import { Timer, boardText, dauerText, gemerkterTimer } from './timer.jsx'
import { dauer as timerDauer, timerfaehig } from '../../gemeinsam/timer.js'
import {
  GRIFFE, kurzeVersion, neueFassungBloecke, satzId, tauschKandidaten, tauschSoll, vorlageDauer, widersprueche, wiederholenPlan, zuSchwerBetroffen, zusammenfassung
} from '../../gemeinsam/einheiten.js'
import { heuteLesen, heuteMerken, heutePruefen, minutenLesen, minutenMerken, verfuegbarHeuteLesen } from './heute.js'
import { abgleichen, zustand as abgleichZustand } from './abgleich.js'
import { ausblendenSetzen, istAusgeblendet, useAusgeblendet } from './ausgeblendet.jsx'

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
  // Aufbau am Drehboard (06_Grifftraining „Aufbau“): Seite, Griff, Neigung
  const board = boardText(s)
  if (board) teile.push(board)
  return teile.join(' · ')
}

/** Grund oder Hinweis der Prüfung für heute als Text (Werte übersetzt). */
export function eignungText(g, auflagenTexte = null) {
  if (!g) return ''
  const w = { ...g.werte }
  if (w.bereich) w.bereich = t('coach.bereich.' + w.bereich)
  if (w.bereiche) w.bereiche = w.bereiche.map(b => t('coach.bereich.' + b)).join(', ')
  if (w.ab) w.ab = new Date(w.ab).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  if (w.tag) w.tag = new Date(w.tag + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })
  if (w.art) w.art = t('coach.vorbelastung.' + w.art)
  // Auflagen mit ihrem Text aus dem Katalog (bei einer ausdrücklichen Wahl die einzige Sicherheitsinformation), sonst Kennungen.
  if (w.fehlt) w.fehlt = w.fehlt.map(k => auflagenTexte?.[k] || k).join('; ')
  if (w.filter) w.filter = w.filter.length
  return t(g.schluessel, w)
}

/** Übung der Einheit begonnen (Sätze oder Rückmeldung): dann bleiben bestätigte Teile beim Tauschen und Auslassen erhalten. */
const begonnen = (eu, saetze, rm) => saetze.some(s => s.daten.einheit_uebung_id === eu.id) || rm.some(r => r.id === eu.id)

/**
 * Neue Einheit; aus einer Vorlage mit Kopie ihrer Übungen (die Vorlage bleibt unverändert). plan: die heute geplanten Blöcke
 * [{b, i}] mit dem Index i des Blocks in der Vorlage (nach Wiederholen, kurzer Version oder ohne gesperrte Teile); jede Übung
 * merkt sich ihren Block (einheit_uebung.heute.block), vorlage_version ist die Fassung beim Start.
 */
export async function einheitStarten(vorlage, plan = null, heute = null) {
  const ix = await indexLesen()
  const id = uuid7()
  await speichern('einheit', id, {
    quelle: vorlage ? 'vorlage' : 'frei', vorlage_id: vorlage?.id ?? null, vorlage_version: vorlage ? (vorlage.daten.fassung || 1) : null,
    name: vorlage?.daten.name ?? t('training.frei_name'), ort_id: vorlage?.daten.ort_id ?? null, begonnen_am: jetzt(), beendet_am: null,
    regelversion: null, katalogstand: ix?.katalog?.version ?? null, notiz: null
  })
  if (heute) heuteMerken(id, heute)
  // Hinweise vor einer Übung (Aufbau, Griff, Seite) kommen als Notiz zu dieser Übung, damit der Timer sie beim Vorbereiten zeigt.
  const bloecke = []
  let hinweise = []
  for (const { b, i } of plan || (vorlage?.daten.bloecke || []).map((b, i) => ({ b, i }))) {
    if (b.art === 'hinweis' && b.text?.trim()) hinweise.push(b.text.trim())
    if (b.art === 'uebung') { bloecke.push({ ...b, block: i, notiz: hinweise.join(' · ').slice(0, 1000) || null }); hinweise = [] }
  }
  for (const [i, b] of bloecke.entries()) {
    await speichern('einheit_uebung', uuid7(), {
      einheit_id: id, reihenfolge: i, uebung_quelle: b.uebung_quelle || 'frei', uebung_id: b.uebung_quelle && b.uebung_quelle !== 'frei' ? b.uebung_id : null,
      uebung_version: null, name: b.name, soll: b.soll || {}, notiz: b.notiz, heute: { block: b.block }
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

/** Aufbau am Drehboard (06_Grifftraining „Aufbau“): Seite des MonkeyTail, Griff dieser Seite (nur montierte Teile, Geraete.md) und Neigung. */
function BoardFelder({ soll, setzen }) {
  const setze = (k, v) => { const n = { ...soll }; if (v === null || v === '' || v === undefined) delete n[k]; else n[k] = v; return n }
  return <>
    <label class="feld"><span>{t('einheiten.board.seite')}</span>
      <select value={soll.board_seite || ''} onChange={e => { const v = Number(e.currentTarget.value) || null; const n = setze('board_seite', v); if (!v || !GRIFFE[v]?.includes(n.griff)) delete n.griff; setzen(n) }}>
        <option value="">{t('einheiten.board.keine_seite')}</option>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{t('einheiten.board.seite_' + n)}</option>)}</select></label>
    <label class="feld"><span>{t('einheiten.board.griff')}</span>
      <select value={soll.griff || ''} disabled={!soll.board_seite} onChange={e => setzen(setze('griff', e.currentTarget.value || null))}>
        <option value="">{t('einheiten.board.kein_griff')}</option>{(GRIFFE[soll.board_seite] || []).map(g => <option key={g} value={g}>{t('einheiten.griff.' + g)}</option>)}</select></label>
    <Feld label={t('einheiten.board.neigung')} type="number" inputmode="numeric" step={1} min={0} max={90} wert={soll.neigung_grad}
      uebernehmen={text => { const z = zahl(text); const v = z === null ? null : Math.round(Math.min(90, Math.max(0, z))); setzen(setze('neigung_grad', v)); return v === null ? '' : String(v) }} />
  </>
}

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
    <BoardFelder soll={soll} setzen={setzen} />
    <label class="schalter"><input type="checkbox" checked={!!soll.seitenweise} onChange={e => { const n = { ...soll }; if (e.currentTarget.checked) n.seitenweise = true; else delete n.seitenweise; setzen(n) }} /><span>{t('training.seitenweise')}</span></label>
    <p class="leise breit-spalte">{timerfaehig(soll) ? t('vorlage.block_dauer', { d: dauerText(timerDauer(soll)) }) : t('timer.dauer_offen')}</p>
  </div>
  return <div class="raster klein">
    {feld('saetze', t('training.saetze'))}{feld('wiederholungen', t('training.wdh'))}{feld('last_kg', t('training.last'), 0.25)}
    {feld('dauer_s', t('training.dauer'))}{feld('pause_s', t('training.pause'))}
    <label class="schalter"><input type="checkbox" checked={!!soll.seitenweise} onChange={e => { const n = { ...soll }; if (e.currentTarget.checked) n.seitenweise = true; else delete n.seitenweise; setzen(n) }} /><span>{t('training.seitenweise')}</span></label>
  </div>
}

/**
 * Dauer einer Vorlage (06_Eigene_Einheiten Schritt 3): wie beim Vorschlag mit festem Teil, Wechseln und blockMinuten je Übung,
 * für alle Arten; „Dauer offen“, wenn ein Übungsblock keinen bekannten Zeitbedarf hat (dann „mindestens“).
 */
export function vorlageDauerText(v) {
  if (!(v.bloecke || []).some(b => b.art === 'uebung')) return t('timer.dauer_offen')
  const d = vorlageDauer(v.bloecke)
  return d.offen.length ? t('einheiten.dauer_mindestens', { n: d.minuten }) : t('einheiten.dauer_n', { n: d.minuten })
}

/** Art der Vorlage wechseln: Felder, die die neue Art nicht zeigt, fallen weg (keine unsichtbaren Vorgaben). */
function artWechseln(w, art) {
  const weg = art === 'grifftraining' ? ['wiederholungen', 'wdh_saetze'] : ['intervall', 'board_seite', 'griff', 'neigung_grad']
  return { ...w, art, bloecke: w.bloecke.map(b => (b.art === 'uebung' && b.soll ? { ...b, soll: Object.fromEntries(Object.entries(b.soll).filter(([k]) => !weg.includes(k))) } : b)) }
}

let meldungNachWechsel = null

/** #vorlage/<id> bearbeitet, #vorlage/<id>/starten öffnet „Heute verwenden“ (eigene Komponenten, damit die Hooks getrennt bleiben). */
export function VorlageBearbeiten({ id }) {
  return id !== 'neu' && location.hash.split('/')[2] === 'starten' ? <VorlageStart id={id} /> : <VorlageEditor id={id} />
}

/** Übersicht der Katalogzeilen und eigenen Übungen für Vorschau, Prüfung und Tausch: id → Zeile (merkmale bzw. coach). */
function useZeilenMap() {
  const u = useWert(uebersichtLesen)
  const eigene = useEigene()
  return useMemo(() => (u ? new Map([...u.uebungen, ...eigeneZeilen(eigene)].map(x => [x.id, x])) : null), [u, eigene])
}
const merkmaleVon = (zeile) => zeile?.merkmale || zeile?.coach || null

/**
 * Vorschau im Editor (06_Eigene_Einheiten Schritt 3): Geräte, Körperbereiche, Dauer der ganzen Einheit, „Dauer offen“,
 * Überschneidung; widersprüchliche Blöcke und ausgeblendete Ausführungen markiert der Editor am Block.
 */
function Vorschau({ w, zeilen, pruefung }) {
  const b = useWert(begriffeLesen)
  const geraete = new Set(), bereiche = new Set()
  let frei = 0
  for (const x of w.bloecke) {
    if (x.art !== 'uebung') continue
    const z = x.uebung_id ? zeilen?.get(x.uebung_id) : null
    if (!z) { frei++; continue }
    if (z.geraet) geraete.add(b?.geraete?.[z.geraet] || z.geraet)
    for (const f of z.funktionen || []) geraete.add(b?.funktionen?.[f] || f)
    const m = merkmaleVon(z)
    for (const k of m?.klasse === 'leicht' ? [] : m?.bereiche || []) bereiche.add(k)
  }
  if (!w.bloecke.some(x => x.art === 'uebung')) return null
  const d = vorlageDauer(w.bloecke)
  return <section class="unterkarte vorschau" aria-label={t('einheiten.vorschau.titel')}>
    <h3>{t('einheiten.vorschau.titel')}</h3>
    <p><strong>{t('einheiten.vorschau.dauer')}</strong> {vorlageDauerText(w)}{d.offen.length ? ' · ' + t('einheiten.vorschau.dauer_offen', { n: d.offen.length }) : ''}</p>
    <p><strong>{t('einheiten.vorschau.geraete')}</strong> {geraete.size ? [...geraete].sort().join(', ') : t('einheiten.vorschau.keine_geraete')}</p>
    <p><strong>{t('einheiten.vorschau.bereiche')}</strong> {bereiche.size ? <span class="marken inline">{[...bereiche].map(k => <span key={k} class="marke-klein muskel" data-gruppe={bereichGruppe(k)}>{t('coach.bereich.' + k)}</span>)}</span> : t('einheiten.vorschau.keine_bereiche')}</p>
    {frei > 0 && <p class="leise">{t('einheiten.vorschau.frei', { n: frei })}</p>}
    {pruefung?.ueberschneidung.length > 0 && <p class="meldung hinweis-admin">{t('vorlage.pruefung.ueberschneidung')}</p>}
  </section>
}

/** Prüfung einer Vorlage gegen die Geräteauswahl und auf Überschneidung (Fachkonzept V03, V20). */
function pruefeVorlage(daten, u, ix, eigene) {
  if (!u || !ix || !eigene) return null
  // Eigene Übungen nur mit Bewertung des Servers; eine eben angelegte ist „unbekannt“ und sperrt nichts.
  const katalog = new Map([...u.uebungen, ...eigeneZeilen(eigene).filter(x => eigene.bekannt.has(x.id))].map(x => [x.id, x]))
  const verfuegbar = new Set([...ix.verfuegbar, ...eigene.verfuegbar]), nichtGewaehlt = new Set([...ix.nicht_gewaehlt, ...eigene.nichtGewaehlt])
  return vorlagePruefen(daten, { katalog, verfuegbar, nichtGewaehlt })
}

function VorlageEditor({ id }) {
  const vorlagen = useZeilen('vorlage')
  const ziele = useZeilen('ziel')
  const ix = useWert(indexLesen)
  const u = useWert(uebersichtLesen)
  const eigene = useEigene()
  const zeilen = useZeilenMap()
  const ausgeblendet = useAusgeblendet()
  const [w, setW] = useState(null)
  // Stand der Zeile, auf dem das Formular aufbaut (beim Öffnen, nach dem eigenen Speichern): ändert ein anderes Gerät die
  // Vorlage inzwischen, legt der Server dessen Fassung als Konflikt ab, statt sie still zu überschreiben.
  const [basis, setBasis] = useState(null)
  // Blöcke und Fassung beim Öffnen bzw. nach dem Speichern: Ändern sich die Blöcke, steigt die Fassung um eins.
  const [ursprung, setUrsprung] = useState(null)
  const [waehlen, setWaehlen] = useState(false)
  const [ok, setOk] = useState(() => { const m = meldungNachWechsel; meldungNachWechsel = null; return m })
  const neu = id === 'neu'
  useEffect(() => {
    if (w || !vorlagen) return
    const v = vorlagen.find(x => x.id === id)
    const d = v ? structuredClone(v.daten) : { name: '', art: 'einheit', ort_id: null, bloecke: [], entwurf: false, notiz: null }
    setW(d)
    setBasis(v ? { version: v.version, fremd: v.fremd || 0 } : null)
    setUrsprung({ bloecke: JSON.stringify(d.bloecke), fassung: d.fassung || 1 })
  }, [vorlagen])
  const pruefung = useMemo(() => (w ? pruefeVorlage(w, u, ix, eigene) : null), [w, u, ix, eigene])
  if (!w) return <p>{t('allgemein.laedt')}</p>
  if (!neu && vorlagen && !vorlagen.some(x => x.id === id)) return <><a href="#training">← {t('nav.training')}</a><p>{t('vorlage.unbekannt')}</p></>
  const bloecke = w.bloecke
  const setBloecke = (b) => setW({ ...w, bloecke: b })
  const schieben = (i, d) => { const b = [...bloecke]; const [x] = b.splice(i, 1); b.splice(i + d, 0, x); setBloecke(b) }
  const zielListe = (ziele || []).filter(z => z.daten.aktiv || z.id === w.ziel_id).sort((a, b) => a.daten.rang - b.daten.rang)
  const geaendert = !!ursprung && JSON.stringify(bloecke) !== ursprung.bloecke
  const fassung = (ursprung?.fassung || 1) + (geaendert && !neu ? 1 : 0)
  async function sichern(ev) {
    ev.preventDefault()
    // Ein inzwischen gelöschtes Ziel (die Auswahl zeigt „Ohne Ziel“) wird beim Speichern leer.
    const zielDa = !!w.ziel_id && (ziele || []).some(z => z.id === w.ziel_id)
    const daten = { ...w, name: w.name.trim() || t('vorlage.ohne_name'), notiz: w.notiz?.trim() || null, fassung: neu ? 1 : fassung, ziel_id: zielDa ? w.ziel_id : null }
    const vid = neu ? uuid7() : id
    const z = await speichern('vorlage', vid, daten, { basis: neu ? undefined : basis })
    setBasis({ version: z.version, fremd: z.fremd || 0 })
    setUrsprung({ bloecke: JSON.stringify(daten.bloecke), fassung: daten.fassung })
    setW({ ...w, fassung: daten.fassung })
    setOk(t('einheiten.gespeichert_fassung', { n: daten.fassung }))
    if (neu) { meldungNachWechsel = t('vorlage.gespeichert'); location.hash = '#vorlage/' + vid }
  }
  return <>
    <a href="#training">← {t('nav.training')}</a>
    <h2 class="titel">{neu ? t('vorlage.neu') : t('vorlage.bearbeiten')}</h2>
    {!neu && <p class="leise" data-fassung={fassung}>{t('einheiten.fassung_n', { n: ursprung?.fassung || 1 })}{geaendert ? ' · ' + t('einheiten.fassung_neu', { n: fassung }) : ''}</p>}
    <form onSubmit={sichern} class="karte">
      <Feld label={t('vorlage.name')} value={w.name} maxLength={80} onInput={e => setW({ ...w, name: e.currentTarget.value })} required />
      <label class="feld"><span>{t('vorlage.art')}</span>
        <select value={w.art || 'einheit'} onChange={e => setW(artWechseln(w, e.currentTarget.value))}>
          <option value="einheit">{t('vorlage.art.einheit')}</option><option value="grifftraining">{t('vorlage.art.grifftraining')}</option></select></label>
      {w.art === 'grifftraining' && <p class="leise">{t('vorlage.griff_hinweis')}</p>}
      {ix?.orte?.length > 0 && <label class="feld"><span>{t('uebungen.ort')}</span>
        <select value={w.ort_id || ''} onChange={e => setW({ ...w, ort_id: e.currentTarget.value || null })}>
          <option value="">{t('vorlage.ohne_ort')}</option>{ix.orte.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
      <label class="feld"><span>{t('einheiten.ziel')}</span>
        <select value={w.ziel_id || ''} onChange={e => setW({ ...w, ziel_id: e.currentTarget.value || null })}>
          <option value="">{t('einheiten.ohne_ziel')}</option>{zielListe.map(z => <option key={z.id} value={z.id}>{z.daten.text || t('ziel.art.' + z.daten.art)}</option>)}</select></label>
      <ol class="bloecke">{bloecke.map((b, i) => {
        const wid = b.art === 'uebung' ? widersprueche(b.soll || {}) : []
        const zeile = b.uebung_id ? zeilen?.get(b.uebung_id) : null
        const aus = b.uebung_quelle === 'katalog' && istAusgeblendet(ausgeblendet, b.uebung_id, zeile?.grund_id)
        return <li key={i} class={'unterkarte' + (wid.length || aus ? ' block-markiert' : '')} data-widerspruch={wid.join(' ') || undefined}>
          {b.art === 'uebung' && <><strong>{b.name}</strong>{b.uebung_quelle === 'frei' && <span class="leise"> · {t('training.frei')}</span>}
            {b.uebung_quelle === 'eigene' && <span class="leise"> · {t('eigene.marke')}</span>}
            {/* Meldungen in einem festen Behälter: sonst baut ihr Erscheinen die Felder neu auf (Fokus und Eingabe gingen verloren). */}
            <div class="block-meldungen" role="status">{aus && <p class="meldung hinweis-admin">{t('einheiten.block_ausgeblendet')}</p>}
              {wid.map(x => <p key={x} class="meldung hinweis-admin">{t('einheiten.widerspruch.' + x)}</p>)}</div>
            <SollFelder soll={b.soll || {}} griff={w.art === 'grifftraining'} setzen={s => setBloecke(bloecke.map((x, j) => (j === i ? { ...x, soll: s } : x)))} /></>}
          {b.art === 'pause' && <Feld label={t('vorlage.pause_s')} type="number" min="0" max="3600" value={b.dauer_s ?? ''}
            onInput={e => setBloecke(bloecke.map((x, j) => (j === i ? { ...x, dauer_s: Math.min(3600, Math.max(0, Math.round(zahl(e.currentTarget.value) ?? 0))) } : x)))} />}
          {b.art === 'hinweis' && <Feld label={t('vorlage.hinweis')} value={b.text || ''} maxLength={500}
            onInput={e => setBloecke(bloecke.map((x, j) => (j === i ? { ...x, text: e.currentTarget.value } : x)))} />}
          <div class="aktionen">
            <button type="button" class="zweit" disabled={i === 0} onClick={() => schieben(i, -1)} aria-label={t('vorlage.hoch')}>↑</button>
            <button type="button" class="zweit" disabled={i === bloecke.length - 1} onClick={() => schieben(i, 1)} aria-label={t('vorlage.runter')}>↓</button>
            <button type="button" class="entfernen" onClick={() => setBloecke(bloecke.filter((_, j) => j !== i))}>{t('vorlage.block_weg')}</button>
          </div>
        </li>
      })}</ol>
      {!waehlen && <div class="aktionen">
        <button type="button" class="zweit" onClick={() => setWaehlen(true)} disabled={bloecke.length >= 60}>{t('training.uebung_hinzu')}</button>
        <button type="button" class="zweit" onClick={() => setBloecke([...bloecke, { art: 'pause', dauer_s: 120 }])} disabled={bloecke.length >= 60}>{t('vorlage.pause_hinzu')}</button>
        <button type="button" class="zweit" onClick={() => setBloecke([...bloecke, { art: 'hinweis', text: '' }])} disabled={bloecke.length >= 60}>{t('vorlage.hinweis_hinzu')}</button>
      </div>}
      {/* Grifftraining: keine vorgegebenen Zahlen (06_Grifftraining: keine allgemeine Vorgabe für die Haltezeit). */}
      {waehlen && <UebungWaehlen schliessen={() => setWaehlen(false)} waehlen={(x) => { setBloecke([...bloecke, { art: 'uebung', ...(x.uebung_id ? { uebung_id: x.uebung_id } : {}), uebung_quelle: x.uebung_quelle, name: x.name, soll: w.art === 'grifftraining' ? { saetze: 1 } : { saetze: 2, wiederholungen: 8 } }]); setWaehlen(false) }} />}
      <Vorschau w={w} zeilen={zeilen} pruefung={pruefung} />
      <label class="schalter"><input type="checkbox" checked={w.entwurf} onChange={e => setW({ ...w, entwurf: e.currentTarget.checked })} /><span>{t('vorlage.entwurf')}</span></label>
      <Meldung ok={ok} />
      <button class="los">{t('vorlage.speichern')}</button>
    </form>
  </>
}

/**
 * „Heute verwenden“ (06_Eigene_Einheiten Schritt 5 und 7, Sonderfälle): Wiederholen wie zuletzt geplant oder mit den bestätigten
 * Änderungen, dann dieselbe Tagesprüfung, Erholung, Gerätewahl und Eignung wie beim Vorschlag. Sicherheitsgründe sperren einen
 * Block; Hinweise (ungeprüft, Auflage, ausgeblendet) gelten bei ausdrücklicher Wahl. Bei knapper Zeit eine kurze Version als
 * Vorschau, nur nach Zustimmung; gesperrte Teile nur nach Zustimmung weglassen. Ein früherer Start ist keine Garantie für heute.
 */
function VorlageStart({ id }) {
  const vorlagen = useZeilen('vorlage')
  const einheiten = useZeilen('einheit')
  const uebungen = useZeilen('einheit_uebung')
  const saetze = useZeilen('satz')
  const rm = useZeilen('rueckmeldung')
  const ix = useWert(indexLesen)
  const u = useWert(uebersichtLesen)
  const eigene = useEigene()
  const [minuten, setMinuten] = useState(minutenLesen)
  const [muede, setMuede] = useState(false)
  const [beschwerden, setBeschwerden] = useState(false)
  const [ausnahme, setAusnahme] = useState(false)
  const [variante, setVariante] = useState('zuletzt')
  const [kurzAnsicht, setKurzAnsicht] = useState(false)
  const [kurz, setKurz] = useState(false)
  const [ohneGesperrte, setOhneGesperrte] = useState(false)
  const [d, setD] = useState(undefined)
  const [startet, setStartet] = useState(false)
  const sporttage = useZeilen('sporttag')
  const begriffe = useWert(begriffeLesen)
  const v = vorlagen?.find(x => x.id === id)
  // Letzte beendete Einheit dieser Vorlage für „Mit meinen bestätigten Änderungen“.
  const wp = useMemo(() => {
    if (!v || !einheiten || !uebungen || !saetze || !rm) return null
    const e = einheiten.filter(x => x.daten.vorlage_id === id && x.daten.beendet_am).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))[0]
    if (!e) return null
    // Nach langer Pause kein Übernehmen alter Istwerte (06_Eigene_Einheiten Schritt 7: sicherer Einstieg; wie der Coach nach 14 Tagen).
    if (Date.now() - new Date(e.daten.begonnen_am).getTime() > RUECKKEHR_TAGE * 86400000) return { lange: true }
    const us = uebungen.filter(x => x.daten.einheit_id === e.id)
    const ids = new Set(us.map(x => x.id))
    return wiederholenPlan(v.daten, { vorlage_version: e.daten.vorlage_version, uebungen: us, saetze: saetze.filter(s => ids.has(s.daten.einheit_uebung_id)),
      rueckmeldungen: new Map(rm.filter(r => ids.has(r.id)).map(r => [r.id, r.daten.wert])) })
  }, [v, einheiten, uebungen, saetze, rm])
  // Plan für heute: Blöcke mit ihrem Index in der Vorlage (für die Zuordnung beim Wiederholen).
  const basisPlan = useMemo(() => (v ? (variante === 'bestaetigt' && wp?.bloecke ? wp.bloecke : v.daten.bloecke).map((b, i) => ({ b, i })) : []), [v, variante, wp])
  const kurzVorschlag = useMemo(() => {
    const k = kurzeVersion(basisPlan.map(x => x.b), minuten)
    return k ? { ...k, plan: basisPlan.filter((_, j) => !k.entfernt.includes(j)) } : null
  }, [basisPlan, minuten])
  const nachKurz = kurz && kurzVorschlag ? kurzVorschlag.plan : basisPlan
  const ids = nachKurz.filter(x => x.b.art === 'uebung' && (x.b.uebung_quelle === 'katalog' || x.b.uebung_quelle === 'eigene') && x.b.uebung_id).map(x => x.b.uebung_id)
  // Soll der Vorlage je Ausführung: der Coach leitet daraus die Stufe für den Abstand zum Bouldertermin ab und nimmt die höhere
  // von dieser und seiner eigenen (Review M2). Steht eine Ausführung mehrfach, zählt der größere Umfang.
  const stufen = {}
  const umfang = (s) => (Number(s?.saetze) || 0) * 1000 + (Number(s?.wiederholungen) || Number(s?.dauer_s) || 0)
  for (const x of nachKurz) if (x.b.art === 'uebung' && x.b.uebung_id && x.b.soll && (!stufen[x.b.uebung_id] || umfang(x.b.soll) > umfang(stufen[x.b.uebung_id]))) {
    // Eine gespeicherte Stufe kann veraltet sein (Tausch setzt leicht, der Umfang steigt danach): abgeleitet wird aus den Zahlen.
    const { saetze, wiederholungen, wdh_saetze, dauer_s } = x.b.soll
    stufen[x.b.uebung_id] = { saetze, wiederholungen, wdh_saetze, dauer_s }
  }
  const heute = { ...(muede ? { muede: ['allgemein'] } : {}), ...(beschwerden ? { akute_beschwerden: true } : {}), ...(ausnahme ? { ausnahme: 'training_heute' } : {}) }
  const griffFrei = v?.daten.art === 'grifftraining' && nachKurz.some(x => x.b.art === 'uebung' && (x.b.uebung_quelle || 'frei') === 'frei')
  // Neu prüfen auch bei neuen Daten (Sporttag, Einheiten, Sätze), nicht nur bei geänderter Auswahl.
  const datenStand = [sporttage, einheiten, saetze, rm].map(l => (l || []).reduce((m, z) => (z.geaendert_geraet > m ? z.geaendert_geraet : m), '') + ':' + (l || []).length).join('|')
  const schluessel = JSON.stringify([!!v, ids, stufen, minuten, v?.daten.ort_id ?? null, heute, griffFrei, datenStand])
  useEffect(() => {
    if (!v) return
    let aktiv = true
    setD(undefined)
    // Ein Fehler der Prüfung sperrt den Start (null ist „ohne Ergebnis“, nicht „frei“).
    const z = setTimeout(() => heutePruefen({ ids, stufen, minuten, ort_id: v.daten.ort_id, heute, griffFrei }).then(r => { if (aktiv) setD(r) }, () => { if (aktiv) setD(null) }), 250)
    return () => { aktiv = false; clearTimeout(z) }
  }, [schluessel])
  if (!vorlagen || !einheiten) return <p>{t('allgemein.laedt')}</p>
  if (!v) return <><a href="#training">← {t('nav.training')}</a><p>{t('vorlage.unbekannt')}</p></>
  const tagGesperrt = d && d.art !== 'PRUEFUNG'
  const eignung = d?.art === 'PRUEFUNG' ? d.eignung : {}
  // Gesperrt: Sicherheitsgrund der Prüfung; ohne Katalog auf dem Gerät jeder Block aus Katalog oder eigenen Übungen (nicht prüfbar);
  // freie Blöcke einer Grifftraining-Vorlage als Griffarbeit (eignung['frei:griff']).
  const ohneKatalog = !!d?.ohneKatalog
  const istFreiGriff = (b) => v?.daten.art === 'grifftraining' && (b.uebung_quelle || 'frei') === 'frei'
  const eignungVon = (b) => (istFreiGriff(b) ? eignung['frei:griff'] : b.uebung_id ? eignung[b.uebung_id] : null)
  const gesperrt = (b) => b.art === 'uebung' && (istFreiGriff(b) ? !!eignung['frei:griff']?.sperrt : !!b.uebung_id && (ohneKatalog || !!eignung[b.uebung_id]?.sperrt))
  // Ohne gesperrte Teile: gesperrte Übungen samt ihren Hinweisen davor entfernen (06_Eigene_Einheiten: „die geeigneten Teile starten“).
  const ohne = (plan) => {
    const weg = new Set()
    plan.forEach((x, j) => { if (gesperrt(x.b)) { weg.add(j); for (let k = j - 1; k >= 0 && plan[k].b.art === 'hinweis'; k--) weg.add(k) } })
    return plan.filter((_, j) => !weg.has(j))
  }
  const plan = ohneGesperrte ? ohne(nachKurz) : nachKurz
  const pruefung = pruefeVorlage({ ...v.daten, bloecke: plan.map(x => x.b) }, u, ix, eigene)
  const dauer = vorlageDauer(plan.map(x => x.b))
  const nochGesperrt = plan.some(x => gesperrt(x.b))
  const hatUebung = plan.some(x => x.b.art === 'uebung')
  const startbar = !!d && !tagGesperrt && !nochGesperrt && hatUebung && !(pruefung?.ueberschneidung.length > 0)
  async function starten() {
    setStartet(true)
    try { minutenMerken(minuten); await einheitStarten(v, plan, heute) } finally { setStartet(false) }
  }
  return <article class="vorlage-start">
    <a href="#training">← {t('nav.training')}</a>
    <h2 class="titel">{t('einheiten.start.titel', { name: v.daten.name })}</h2>
    <p class="leise">{t('einheiten.fassung_n', { n: v.daten.fassung || 1 })}{v.daten.entwurf ? ' · ' + t('vorlage.entwurf_kurz') : ''}</p>
    {wp?.lange && <p class="leise">{t('einheiten.start.lange_pause', { n: RUECKKEHR_TAGE })}</p>}
    {wp?.bloecke && <fieldset class="karte">
      <legend>{t('einheiten.start.wiederholen')}</legend>
      <label class="schalter"><input type="radio" name="variante" checked={variante === 'zuletzt'} onChange={() => { setVariante('zuletzt'); setKurz(false); setOhneGesperrte(false) }} /><span>{t('einheiten.start.wie_zuletzt')}</span></label>
      <label class="schalter"><input type="radio" name="variante" checked={variante === 'bestaetigt'} onChange={() => { setVariante('bestaetigt'); setKurz(false); setOhneGesperrte(false) }} /><span>{t('einheiten.start.mit_aenderungen')}</span></label>
      <ul class="leise">{wp.aenderungen.map(a => <li key={a.index}>{a.art === 'tausch' ? t('einheiten.start.aenderung_tausch', { alt: a.vorher.name, neu: a.nachher.name, soll: sollText(a.nachher.soll) })
        : t('einheiten.start.aenderung_werte', { name: a.nachher.name, alt: sollText(a.vorher.soll), neu: sollText(a.nachher.soll) })}</li>)}</ul>
    </fieldset>}
    <section class="karte">
      <div class="raster klein">
        <Feld label={t('coach.minuten')} type="number" inputmode="numeric" min="0" max="600" value={minuten} onInput={e => { setMinuten(Math.max(0, Math.min(600, Math.round(Number(e.currentTarget.value) || 0)))); setKurz(false) }} />
      </div>
      <label class="schalter"><input type="checkbox" checked={muede} onChange={e => setMuede(e.currentTarget.checked)} /><span>{t('coach.muede')}</span></label>
      <label class="schalter"><input type="checkbox" checked={beschwerden} onChange={e => setBeschwerden(e.currentTarget.checked)} /><span>{t('coach.beschwerden')}</span></label>
    </section>
    <section class="karte" aria-live="polite" data-pruefung={d === undefined ? 'laeuft' : d === null ? 'ohne' : d.art}>
      <h3>{t('einheiten.start.pruefung')}</h3>
      {d === undefined && <p class="leise">{t('einheiten.start.prueft')}</p>}
      {d === null && <p class="meldung fehler" role="alert">{t('einheiten.start.fehler')}</p>}
      {ohneKatalog && <p class="meldung hinweis-admin">{t('einheiten.start.ohne_katalog')}</p>}
      {tagGesperrt && <>
        <p class={'meldung ' + (d.art === 'STOPP' ? 'fehler' : 'hinweis-admin')} role="alert">{eignungText({ schluessel: d.grund.schluessel, werte: d.grund.werte })}</p>
        {d.hinweise?.map((h, i) => <p key={i} class="meldung fehler">{t(h.schluessel)}</p>)}
        {d.art === 'BOULDERFREIHALTEN' && <button class="zweit" onClick={() => setAusnahme(true)}>{t('coach.ausnahme')}</button>}
      </>}
      <ol class="liste kurz">{plan.map(({ b, i }) => {
        if (b.art !== 'uebung') return b.art === 'hinweis' && b.text?.trim() ? <li key={i} class="leise">{b.text}</li> : null
        const e = eignungVon(b)
        const geraet = pruefung?.bloecke.find(x => x.index === plan.findIndex(y => y.i === i))
        return <li key={i} class={'unterkarte' + (gesperrt(b) ? ' block-markiert' : '')} data-block={i} data-status={gesperrt(b) ? 'gesperrt' : e?.hinweise.length ? 'hinweis' : 'ok'}>
          <strong>{b.name}</strong> <span class="leise">· {sollText(b.soll || {}) || '–'} · {t('coach.minuten_n', { n: blockMinuten(b.soll || {}) })}</span>
          {e?.sperrt && <p class="meldung hinweis-admin">{t('einheiten.start.gesperrt')} {eignungText(e.grund, begriffe?.auflagen)}</p>}
          {!e?.sperrt && ohneKatalog && b.uebung_id && <p class="meldung hinweis-admin">{t('einheiten.start.gesperrt')} {t('einheiten.start.nicht_pruefbar')}</p>}
          {geraet?.tausch.length > 0 && <p class="leise">{t('vorlage.pruefung.tausch', { n: geraet.tausch.length })}</p>}
          {e?.hinweise.map((h, k) => <p key={k} class="leise">{t('einheiten.start.hinweis')} {eignungText(h, begriffe?.auflagen)}</p>)}
          {b.uebung_quelle === 'frei' && <p class="leise">{t(istFreiGriff(b) ? 'einheiten.start.frei_griff' : 'einheiten.start.frei')}</p>}
        </li>
      })}</ol>
      <p><strong>{t('einheiten.vorschau.dauer')}</strong> {vorlageDauerText({ bloecke: plan.map(x => x.b) })}
        {minuten > 0 && dauer.minuten > minuten ? ' · ' + t('einheiten.start.zu_lang', { n: minuten }) : ''}</p>
      {pruefung?.ueberschneidung.length > 0 && <p class="meldung hinweis-admin">{t('vorlage.pruefung.ueberschneidung')}</p>}
      {!kurz && kurzVorschlag && !kurzAnsicht && <button class="zweit" onClick={() => { setKurzAnsicht(true); setTimeout(() => document.querySelector('[data-kurz]')?.focus(), 50) }}>{t('einheiten.start.kurz_ansehen')}</button>}
      {!kurz && minuten > 0 && dauer.minuten > minuten && !kurzVorschlag && <p class="leise">{t('einheiten.start.kurz_keine')}</p>}
      {kurzAnsicht && kurzVorschlag && !kurz && <div class="unterkarte" data-kurz="vorschau" tabIndex={-1}>
        <p>{t('einheiten.start.kurz_text', { n: kurzVorschlag.minuten })}</p>
        <ul>{kurzVorschlag.entfernt.map(j => basisPlan[j]).filter(x => x.b.art === 'uebung').map(x => <li key={x.i}>{t('einheiten.start.kurz_weg', { name: x.b.name })}</li>)}</ul>
        <div class="aktionen"><button class="los klein" onClick={() => { setKurz(true); setKurzAnsicht(false) }}>{t('einheiten.start.kurz_ja')}</button>
          <button class="zweit" onClick={() => setKurzAnsicht(false)}>{t('einheiten.start.kurz_nein')}</button></div>
      </div>}
      {kurz && <p class="leise">{t('einheiten.start.kurz_aktiv')} <button class="zweit klein" onClick={() => setKurz(false)}>{t('einheiten.start.kurz_zurueck')}</button></p>}
      {!tagGesperrt && nochGesperrt && plan.some(x => x.b.art === 'uebung' && !gesperrt(x.b)) &&
        <button class="zweit" onClick={() => setOhneGesperrte(true)}>{t('einheiten.start.ohne_gesperrte')}</button>}
      {ohneGesperrte && <p class="leise">{t('einheiten.start.ohne_aktiv')} <button class="zweit klein" onClick={() => setOhneGesperrte(false)}>{t('einheiten.start.kurz_zurueck')}</button></p>}
    </section>
    <div class="aktionen">
      <button class="los" onClick={starten} disabled={!startbar || startet}>{t('training.starten')}</button>
      <a class="knopf zweit" href={'#vorlage/' + id}>{t('bestand.bearbeiten')}</a>
    </div>
  </article>
}

/** Satz mit fester Kennung aus Übung, Nummer und Seite (L8, L16); gibt es ihn auf dem Gerät schon, bleibt er, wie er ist. */
async function satzNeu(eu, nr, seite, werte) {
  const id = await satzId(eu.id, nr, seite)
  const da = await holen('satz', id)
  if (da && !da.geloescht) return da
  return speichern('satz', id, { einheit_uebung_id: eu.id, nr, seite: seite ?? null, strecke_m: null, erledigt_am: jetzt(), ...werte })
}

function SatzZeile({ satz, nr, seite, soll, eu, offen }) {
  const d = satz?.daten
  const setzen = (k, v) => aendern('satz', satz.id, { [k]: v })
  const erfassen = () => satzNeu(eu, nr, seite, { wiederholungen: soll.intervall?.haenge ?? soll.wiederholungen ?? null, last_kg: soll.last_kg ?? null, dauer_s: soll.dauer_s ?? null })
  const marke = (s) => (s ? ' ' + t('einheit.' + s) : '')
  if (!satz) return <tr class="geplant"><td>{nr}{marke(seite)}</td><td colSpan={3} class="leise">{sollText({ ...soll, saetze: undefined, pause_s: undefined }) || '–'}</td>
    <td><button class="zweit" onClick={erfassen} disabled={!offen} aria-label={t('einheit.satz_erfassen', { nr })}>✓</button></td></tr>
  const eingabe = (k, schritt) => <Eingabe type="number" inputmode="decimal" step={schritt} wert={d[k]} disabled={!offen} aria-label={t('einheit.' + k) + ' ' + nr}
    min={GRENZEN[k][0]} max={GRENZEN[k][1]} uebernehmen={text => { const v = begrenzt(k, zahl(text)); setzen(k, v); return v === null ? '' : String(v) }} />
  return <tr class={satz.abgelehnt ? 'abgelehnt' : ''}><td>{nr}{marke(d.seite)}</td><td>{eingabe('wiederholungen', 1)}</td><td>{eingabe('last_kg', 0.25)}</td><td>{eingabe('dauer_s', 1)}</td>
    <td>{offen && <button class="entfernen" onClick={() => speichern('satz', satz.id, null, { loeschen: true })} aria-label={t('einheit.satz_weg', { nr })}>×</button>}</td></tr>
}

/**
 * „Heute tauschen“ (06_Einheit §5): dieselbe Grundübung zuerst, dann gleiche Bereiche; nur Ausführungen, die heute automatisch
 * passen (Coach auf dem Gerät), mit Zeitbedarf gegenüber dem bisherigen Block; für heute verworfene nicht im Kreis. Soll ohne
 * geerbte Last. „Andere Übung wählen“ ist eine ausdrückliche Wahl: sperrt die Prüfung, geht es nicht; Hinweise werden gezeigt.
 */
function Tauschen({ eu, einheit, zeilen, tauschen, schliessen, belegt = [], andereUebungen = [] }) {
  const ix = useWert(indexLesen)
  const begriffe = useWert(begriffeLesen)
  const [liste, setListe] = useState(undefined)
  const [waehlen, setWaehlen] = useState(false)
  const [meldung, setMeldung] = useState(null)
  const aktuell = eu.daten.uebung_id ? zeilen?.get(eu.daten.uebung_id) : null
  const verworfen = eu.daten.heute?.verworfen || []
  const bisher = blockMinuten(eu.daten.soll || {})
  const heute = heuteLesen(einheit.id)
  /** Überschneidung mit den übrigen Übungen dieser Einheit nach dem Tausch (wie beim Start, aktionen.js:vorlagePruefen). */
  const ueberschneidet = (id) => !!zeilen && vorlagePruefen({ bloecke: [...andereUebungen, { art: 'uebung', uebung_quelle: 'katalog', uebung_id: id }] },
    { katalog: zeilen, verfuegbar: new Set([...andereUebungen.map(b => b.uebung_id), id]) }).ueberschneidung.length > 0
  useEffect(() => {
    if (!zeilen || !ix) return
    let aktiv = true
    // Angeboten werden nur Ausführungen der Auswahlliste, die am Ort verfügbar sind (vor der Grenze gefiltert), nicht für heute
    // verworfen und nicht schon in dieser Einheit (kein Tausch gegen sich selbst, kein Kreis).
    verfuegbarHeuteLesen(ix, einheit.daten.ort_id).then(ort => {
    if (!aktiv) return
    const verfuegbar = new Set(ort)
    const basis = [...zeilen.values()].filter(z => !z.eigene && z.merkmale && (z.liste ?? 'Auswahl') === 'Auswahl' && verfuegbar.has(z.id))
    const kandidaten = aktuell ? tauschKandidaten(aktuell, basis, { verworfen: [...verworfen, ...belegt] }) : []
    if (!kandidaten.length) { setListe([]); return }
    return heutePruefen({ ids: kandidaten, minuten: minutenLesen(), ort_id: einheit.daten.ort_id, heute, ohneEinheit: einheit.id }).then(d => {
      if (!aktiv) return
      if (!d || d.art !== 'PRUEFUNG') { setListe([]); if (d) setMeldung(eignungText({ schluessel: d.grund.schluessel, werte: d.grund.werte })); return }
      // Nur Ausführungen, die heute automatisch passen (wie beim Vorschlag) und mit den übrigen Übungen keine Überschneidung
      // ergeben. Andere (ungeprüft, mit Auflage) nur über „Andere Übung wählen“ als ausdrückliche Wahl.
      // Hinweise (z. B. Sicherheitshinweis A-HILFE, L17) gehen mit: in der Liste und am getauschten Block (Review M4).
      setListe(kandidaten.filter(id => d.pruefung[id] && !ueberschneidet(id)).map(id => ({ zeile: zeilen.get(id), soll: tauschSoll(zeilen.get(id)), hinweise: d.eignung?.[id]?.hinweise || [] })))
    }, () => { if (aktiv) setListe([]) })
    }).catch(() => { if (aktiv) setListe([]) })
    return () => { aktiv = false }
  }, [zeilen, ix])
  async function ausdruecklich(x) {
    setWaehlen(false)
    const zeile = x.uebung_id ? zeilen?.get(x.uebung_id) : null
    if (x.uebung_id) {
      const d = await heutePruefen({ ids: [x.uebung_id], minuten: minutenLesen(), ort_id: einheit.daten.ort_id, heute, ohneEinheit: einheit.id }).catch(() => null)
      // Ohne Prüfung keine ausdrückliche Wahl aus Katalog oder eigenen Übungen (Sicherheitsgründe wären nicht bekannt).
      if (!d || d.ohneKatalog) return setMeldung(t('einheiten.start.ohne_katalog'))
      if (d.art !== 'PRUEFUNG') return setMeldung(eignungText({ schluessel: d.grund.schluessel, werte: d.grund.werte }))
      const e = d.eignung?.[x.uebung_id]
      if (e?.sperrt) return setMeldung(t('einheiten.start.gesperrt') + ' ' + eignungText(e.grund, begriffe?.auflagen))
      if (x.uebung_quelle === 'katalog' && ueberschneidet(x.uebung_id)) return setMeldung(t('vorlage.pruefung.ueberschneidung'))
      return tauschen({ ...x, soll: tauschSoll(zeile) }, e?.hinweise || [])
    }
    tauschen({ ...x, soll: tauschSoll(null) }, [])
  }
  return <div class="unterkarte tauschen" data-tauschen={eu.id}>
    <h4>{t('einheiten.tausch.titel')}</h4>
    {liste === undefined && <p class="leise">{t('einheiten.start.prueft')}</p>}
    {meldung && <p class="meldung hinweis-admin" role="status">{meldung}</p>}
    {liste?.length === 0 && !meldung && <p class="leise">{t('einheiten.tausch.keine')}</p>}
    <ul class="liste kurz">{(liste || []).map(({ zeile, soll, hinweise }) => {
      const mehr = blockMinuten(soll) - bisher
      return <li key={zeile.id}><button class="zeile-knopf" data-kandidat={zeile.id} onClick={() => tauschen({ uebung_quelle: 'katalog', uebung_id: zeile.id, name: zeile.name, soll }, hinweise)}>
        <strong>{zeile.name}</strong> <span class="leise">{zeile.grund_id === aktuell?.grund_id ? t('einheiten.tausch.gleiche_grund') : t('einheiten.tausch.gleiche_bereiche')} · {sollText(soll)}
          {mehr > 0 ? ' · ' + t('einheiten.tausch.laenger', { n: mehr }) : ''}</span>
        {hinweise.map((h, i) => <span key={i} class="leise klein">{' · ' + eignungText(h, begriffe?.auflagen)}</span>)}</button></li>
    })}</ul>
    {!waehlen && <div class="aktionen"><button class="zweit" onClick={() => setWaehlen(true)}>{t('einheiten.tausch.andere')}</button>
      <button class="zweit" onClick={schliessen}>{t('allgemein.abbrechen')}</button></div>}
    {waehlen && <UebungWaehlen waehlen={ausdruecklich} schliessen={() => setWaehlen(false)} />}
  </div>
}

/** Ausblenden einer Katalogübung: nur diese Ausführung oder, ausdrücklich gewählt, die ganze Grundübung (06_Einheit §5). */
function AusblendenWahl({ zeile, schliessen }) {
  return <div class="unterkarte" data-ausblenden={zeile.id}>
    <p>{t('einheiten.ausblenden.text')}</p>
    <div class="aktionen">
      <button class="zweit" onClick={async () => { await ausblendenSetzen(zeile.id, true); schliessen() }}>{t('einheiten.ausblenden.nur_diese')}</button>
      {zeile.grund_id && <button class="zweit" onClick={async () => { if (confirm(t('einheiten.ausblenden.familie_frage', { name: zeile.grunduebung || zeile.grund_id }))) { await ausblendenSetzen(zeile.grund_id, true); schliessen() } }}>
        {t('einheiten.ausblenden.familie', { name: zeile.grunduebung || zeile.grund_id })}</button>}
      <button class="zweit" onClick={schliessen}>{t('allgemein.abbrechen')}</button>
    </div>
  </div>
}

/** Hinweise einer ausdrücklichen Wahl beim Tausch je Übung der Einheit (nur für diese Sitzung der Seite). */
const tauschHinweise = new Map()
/** Fokus auf die Karte einer Übung, wenn der auslösende Knopf verschwindet (Tausch, Auslassen, Ausblenden). */
const fokusKarte = (id) => setTimeout(() => document.querySelector(`[data-eu="${id}"]`)?.focus({ preventScroll: false }), 50)

function EinheitUebung({ eu, einheit, saetze, alleSaetze, rueckmeldung, rm, offen, bereit, erste, letzte, schieben, timer, zeilen, ausgeblendet, zuSchwer, belegt: andere, andereUebungen = [], auflagenTexte }) {
  const soll = eu.daten.soll || {}
  const heute = eu.daten.heute || {}
  const [aktion, setAktion] = useState(null) // null | tauschen | ausblenden
  const hinweise = tauschHinweise.get(eu.id) || []
  // Reihenfolge nach Nummer, dann Seite (ohne/links vor rechts): feste Kennungen sind Hashwerte ohne Zeitordnung.
  const SEITE = { links: 1, rechts: 2 }
  const eigene = saetze.filter(s => s.daten.einheit_uebung_id === eu.id)
    .sort((a, b) => a.daten.nr - b.daten.nr || (SEITE[a.daten.seite] || 0) - (SEITE[b.daten.seite] || 0) || (a.id < b.id ? -1 : 1))
  // Geplante Plätze: je Satz einer, bei „je Seite“ links und rechts; ein schon erfasster Satz (Nummer und Seite) belegt seinen Platz.
  const belegt = new Set(eigene.map(s => s.daten.nr + ':' + (s.daten.seite || '')))
  const plaetze = []
  for (let i = 1; i <= (soll.saetze || 0); i++) for (const seite of soll.seitenweise ? ['links', 'rechts'] : [null]) if (!belegt.has(i + ':' + (seite || ''))) plaetze.push({ nr: i, seite })
  const sollJe = (nr) => (soll.wdh_saetze?.[nr - 1] != null ? { ...soll, wiederholungen: soll.wdh_saetze[nr - 1], wdh_saetze: undefined } : soll)
  // Nächster freier Platz nach dem höchsten belegten Satz: je Seite erst links, dann rechts (aus den belegten Paaren, nicht aus der Reihenfolge).
  const hoechste = eigene.at(-1)?.daten.nr || 0
  const rechtsFehlt = soll.seitenweise && hoechste > 0 && belegt.has(hoechste + ':links') && !belegt.has(hoechste + ':rechts')
  const naechste = rechtsFehlt ? hoechste : hoechste + 1
  const naechsteSeite = soll.seitenweise ? (rechtsFehlt ? 'rechts' : 'links') : null
  const melden = (wert) => speichern('rueckmeldung', eu.id, rueckmeldung?.daten.wert === wert ? null : { wert, notiz: null }, { loeschen: rueckmeldung?.daten.wert === wert })
  const plus = () => {
    const v = eigene.at(-1)?.daten
    if (naechste > 100) return
    satzNeu(eu, naechste, naechsteSeite, { wiederholungen: v?.wiederholungen ?? soll.wiederholungen ?? null, last_kg: v?.last_kg ?? soll.last_kg ?? null, dauer_s: v?.dauer_s ?? soll.dauer_s ?? null })
  }
  const zeile = eu.daten.uebung_id ? zeilen?.get(eu.daten.uebung_id) : null
  const aus = eu.daten.uebung_quelle === 'katalog' && istAusgeblendet(ausgeblendet, eu.daten.uebung_id, zeile?.grund_id)
  const angefangen = begonnen(eu, alleSaetze, rm)
  /** Tausch: vor Beginn diese Übung ersetzen; danach bleibt sie mit ihren bestätigten Teilen (Rest offen), die neue kommt dahinter. */
  async function tauschen(x, hw) {
    let ziel = eu.id
    const verworfen = [...new Set([...(heute.verworfen || []), ...(eu.daten.uebung_id ? [eu.daten.uebung_id] : [])])].slice(-20)
    const neu = { uebung_quelle: x.uebung_quelle, uebung_id: x.uebung_id ?? null, uebung_version: null, name: x.name.slice(0, 120), soll: x.soll || {} }
    if (!angefangen) await aendern('einheit_uebung', eu.id, { ...neu, heute: { ...heute, verworfen } })
    else {
      await aendern('einheit_uebung', eu.id, { heute: { ...heute, ausgelassen: true } })
      const danach = (await alle('einheit_uebung')).filter(x => x.daten.einheit_id === eu.daten.einheit_id && x.daten.reihenfolge > eu.daten.reihenfolge)
      for (const x of danach) await aendern('einheit_uebung', x.id, { reihenfolge: Math.min(1000, x.daten.reihenfolge + 1) })
      ziel = uuid7()
      await speichern('einheit_uebung', ziel, { einheit_id: eu.daten.einheit_id, reihenfolge: Math.min(1000, eu.daten.reihenfolge + 1), ...neu, notiz: eu.daten.notiz ?? null,
        heute: { block: heute.block ?? null, verworfen } })
    }
    if (x.uebung_quelle === 'katalog' && navigator.onLine !== false) vorabLaden([x.uebung_id]).catch(() => {})
    // Hinweise einer ausdrücklichen Wahl (Auflage, ungeprüft) an der Übung zeigen, die jetzt gilt.
    tauschHinweise.set(ziel, hw)
    setAktion(null); fokusKarte(ziel)
  }
  const auslassen = async (an) => { await aendern('einheit_uebung', eu.id, { heute: { ...heute, ausgelassen: an } }); fokusKarte(eu.id) }
  const titel = <h3>{eu.daten.uebung_quelle === 'katalog' ? <a href={'#uebung/' + eu.daten.uebung_id}>{eu.daten.name}</a>
    : eu.daten.uebung_quelle === 'eigene' ? <a href={'#eigene/' + eu.daten.uebung_id}>{eu.daten.name}</a> : eu.daten.name}</h3>
  if (heute.ausgelassen) return <section class="karte einheit-uebung ausgelassen" data-eu={eu.id} data-ausgelassen="ja" tabIndex={-1}>
    {titel}
    <p class="leise">{t('einheiten.ausgelassen')}{eigene.length ? ' · ' + t('einheiten.ausgelassen_saetze', { n: eigene.length }) : ''}{rueckmeldung ? ' · ' + t('einheit.rm.' + rueckmeldung.daten.wert) : ''}</p>
    {offen && <div class="aktionen"><button class="zweit" onClick={() => auslassen(false)}>{t('einheiten.wieder_aufnehmen')}</button></div>}
  </section>
  return <section class="karte einheit-uebung" data-eu={eu.id} tabIndex={-1}>
    {titel}
    {sollText(soll) && <p class="leise">{t('einheit.geplant')} {sollText(soll)}</p>}
    {eu.daten.notiz && <p class="leise">{eu.daten.notiz}</p>}
    {aus && <p class="meldung hinweis-admin">{t('einheiten.uebung_ausgeblendet')}</p>}
    {hinweise.map((h, i) => <p key={i} class="leise">{t('einheiten.start.hinweis')} {eignungText(h, auflagenTexte)}</p>)}
    {zuSchwer && !rueckmeldung && <p class="meldung hinweis-admin" data-zu-schwer={eu.id}>{t('einheiten.zu_schwer_markiert', { name: zuSchwer })}{' '}
      {offen && <button class="zweit klein" onClick={() => auslassen(true)}>{t('einheiten.auslassen')}</button>}</p>}
    {offen && timerfaehig(soll) && <p class="aktionen"><button class="los klein" onClick={timer} disabled={!bereit}>{t('timer.oeffnen')}</button>
      <span class="leise">{dauerText(timerDauer(soll))}</span></p>}
    <div class="tabelle"><table>
      <thead><tr><th>{t('einheit.nr')}</th><th>{t(soll.intervall ? 'einheit.haenge' : 'einheit.wiederholungen')}</th><th>{t('einheit.last_kg')}</th><th>{t('einheit.dauer_s')}</th><th /></tr></thead>
      <tbody>{eigene.map(s => <SatzZeile key={s.id} satz={s} nr={s.daten.nr} soll={soll} eu={eu} offen={offen} />)}
        {plaetze.map(p => <SatzZeile key={'p' + p.nr + (p.seite || '')} nr={p.nr} seite={p.seite} soll={sollJe(p.nr)} eu={eu} offen={offen && bereit} />)}</tbody>
    </table></div>
    {offen && <button class="zweit" onClick={plus} disabled={!bereit}>{t('einheit.satz_plus')}</button>}
    <div class="rueckmeldung" role="group" aria-label={t('einheit.rueckmeldung')}>
      {['erledigt', 'zu_einfach', 'zu_schwer'].map(w => <button key={w} class={rueckmeldung?.daten.wert === w ? 'los' : 'zweit'} aria-pressed={rueckmeldung?.daten.wert === w}
        onClick={() => melden(w)}>{t('einheit.rm.' + w)}</button>)}
    </div>
    {offen && !aktion && <div class="aktionen">
      <button class="zweit" disabled={erste} onClick={() => schieben(-1)} aria-label={t('vorlage.hoch')}>↑</button>
      <button class="zweit" disabled={letzte} onClick={() => schieben(1)} aria-label={t('vorlage.runter')}>↓</button>
      <button class="zweit" onClick={() => setAktion('tauschen')} disabled={!bereit}>{t('einheiten.tauschen')}</button>
      <button class="zweit" onClick={() => auslassen(true)}>{t('einheiten.auslassen')}</button>
      {zeile && eu.daten.uebung_quelle === 'katalog' && (aus ? <button class="zweit" onClick={() => { ausblendenSetzen(eu.daten.uebung_id, false); if (zeile.grund_id) ausblendenSetzen(zeile.grund_id, false) }}>{t('einheiten.einblenden')}</button>
        : <button class="zweit" onClick={() => setAktion('ausblenden')}>{t('einheiten.ausblenden.knopf')}</button>)}
    </div>}
    {aktion === 'tauschen' && <Tauschen eu={eu} einheit={einheit} zeilen={zeilen} tauschen={tauschen} schliessen={() => { setAktion(null); fokusKarte(eu.id) }} belegt={andere} andereUebungen={andereUebungen} />}
    {aktion === 'ausblenden' && zeile && <AusblendenWahl zeile={zeile} schliessen={() => { setAktion(null); fokusKarte(eu.id) }} />}
  </section>
}

/** Zusammenfassung nach „Beenden“ (06_Einheit §5); erscheint einmal im Verlauf, ohne Abschlussfrage. */
let zusammenfassungNachEnde = null

function zusammenfassungText(z, quelle) {
  const teile = [t(z.bestaetigt === 1 ? 'einheiten.ende.bestaetigt_1' : 'einheiten.ende.bestaetigt_n', { n: z.bestaetigt })]
  // Nur der Coach plant beim nächsten Mal leichter; eine Vorlage bleibt unverändert („Zu schwer“ ist keine neue Vorlage).
  for (const name of z.zu_schwer) teile.push(t(quelle === 'coach' ? 'einheiten.ende.zu_schwer' : 'einheiten.ende.zu_schwer_vorlage', { name }))
  for (const name of z.zu_einfach) teile.push(t('einheiten.ende.zu_einfach', { name }))
  if (z.ausgelassen) teile.push(t(z.ausgelassen === 1 ? 'einheiten.ende.ausgelassen_1' : 'einheiten.ende.ausgelassen', { n: z.ausgelassen }))
  if (z.ohne) teile.push(t(z.ohne === 1 ? 'einheiten.ende.ohne_1' : 'einheiten.ende.ohne', { n: z.ohne }))
  return teile.join(' ')
}

/**
 * Stand beim Öffnen einer laufenden Einheit (06_Eigene_Einheiten, „Unterbrechung auf einem anderen Gerät“): zuerst abgleichen
 * (höchstens 8 s), dann den letzten gesicherten Stand mit Zeit zeigen. Bis dahin legt die Einheit keine neuen Sätze an.
 */
function useStandBeimOeffnen(id) {
  const [stand, setStand] = useState({ laeuft: true })
  useEffect(() => {
    let aktiv = true
    setStand({ laeuft: true })
    const beginn = Date.now()
    // Nur ein Abgleich, der nach dem Öffnen fertig wurde, zählt; nach der Zeitgrenze gilt der Stand dieses Geräts.
    const fertig = (frist) => { if (aktiv) setStand({ laeuft: false, zeit: !frist && abgleichZustand.zuletzt >= beginn ? abgleichZustand.zuletzt : null, fehler: frist ? 'frist' : abgleichZustand.fehler }) }
    if (navigator.onLine === false) fertig(true)
    else Promise.race([abgleichen().then(() => false), new Promise(r => setTimeout(() => r(true), 8000))]).then(fertig, () => fertig(true))
    return () => { aktiv = false }
  }, [id])
  return stand
}

export function Einheit({ id }) {
  const einheiten = useZeilen('einheit')
  const uebungen = useZeilen('einheit_uebung')
  const saetze = useZeilen('satz')
  const rm = useZeilen('rueckmeldung')
  const vorlagen = useZeilen('vorlage')
  const zeilen = useZeilenMap()
  const ausgeblendet = useAusgeblendet()
  const stand = useStandBeimOeffnen(id)
  const begriffe = useWert(begriffeLesen)
  const [waehlen, setWaehlen] = useState(false)
  const [vorab, setVorab] = useState(null)
  const [fassungOk, setFassungOk] = useState(null)
  // Timer der Übung (Einheit-Übung); nach Neuladen derselbe, angehalten (timer.jsx).
  const [timerEu, setTimerEu] = useState(gemerkterTimer)
  if (!einheiten || !uebungen || !saetze || !rm || !vorlagen) return <p>{t('allgemein.laedt')}</p>
  const e = einheiten.find(x => x.id === id)
  if (!e) return <><a href="#training">← {t('nav.training')}</a><p>{t('einheit.unbekannt')}</p></>
  const d = e.daten
  const offen = !d.beendet_am
  const bereit = !stand.laeuft
  const eigene = uebungen.filter(u => u.daten.einheit_id === id).sort((a, b) => a.daten.reihenfolge - b.daten.reihenfolge || (a.id < b.id ? -1 : 1))
  const katalogIds = eigene.filter(u => u.daten.uebung_quelle === 'katalog').map(u => u.daten.uebung_id)
  const rmMap = new Map(rm.filter(r => eigene.some(u => u.id === r.id)).map(r => [r.id, r.daten.wert]))
  const saetzeJe = new Map(eigene.map(u => [u.id, saetze.filter(s => s.daten.einheit_uebung_id === u.id).length]))
  // „Zu schwer“: übrige offene Übungen mit denselben belasteten Bereichen markieren und Auslassen anbieten (06_Einheit §5).
  const offeneUebungen = eigene.filter(u => !rmMap.has(u.id) && !u.daten.heute?.ausgelassen)
  const merkmale = (u) => (u.daten.uebung_quelle === 'katalog' ? merkmaleVon(zeilen?.get(u.daten.uebung_id)) : null)
  const zuSchwer = new Map()
  for (const u of eigene.filter(x => rmMap.get(x.id) === 'zu_schwer')) for (const b of zuSchwerBetroffen(u, offeneUebungen, merkmale)) if (!zuSchwer.has(b)) zuSchwer.set(b, u.daten.name)
  // Letzte gesicherte Änderung dieser Einheit (Gerätezeit) für den Stand beim Öffnen.
  const zeiten = [e, ...eigene, ...saetze.filter(s => saetzeJe.has(s.daten.einheit_uebung_id)), ...rm.filter(r => rmMap.has(r.id))].map(z => z.geaendert_geraet).filter(Boolean).sort()
  const vorlage = d.quelle === 'vorlage' ? vorlagen.find(v => v.id === d.vorlage_id) : null
  const schieben = (i, r) => {
    const neu = [...eigene]; const [x] = neu.splice(i, 1); neu.splice(i + r, 0, x)
    neu.forEach((u, j) => { if (u.daten.reihenfolge !== j) aendern('einheit_uebung', u.id, { reihenfolge: j }) })
  }
  const hinzu = async (x) => {
    await speichern('einheit_uebung', uuid7(), { einheit_id: id, reihenfolge: Math.min(1000, eigene.length), uebung_quelle: x.uebung_quelle, uebung_id: x.uebung_id,
      uebung_version: null, name: x.name, soll: {}, notiz: null, heute: {} })
    setWaehlen(false)
    if (x.uebung_id && navigator.onLine !== false) vorabLaden([x.uebung_id]).catch(() => {})
  }
  const vorbereiten = async () => { setVorab({ laeuft: true }); setVorab(await vorabLaden(katalogIds).catch(() => ({ dateien: 0, fehler: 1 }))) }
  async function beenden() {
    await aendern('einheit', id, { beendet_am: jetzt() })
    zusammenfassungNachEnde = { id, name: d.name || t('training.frei_name'), text: zusammenfassungText(zusammenfassung(eigene, rmMap, saetzeJe), d.quelle) }
    location.hash = '#training'
  }
  // Die Blöcke der Einheit beziehen sich auf die Fassung beim Start; ist die Vorlage seither geändert, passt die Zuordnung nicht mehr.
  const fassungPasst = !!vorlage && (vorlage.daten.fassung || 1) === d.vorlage_version && eigene.some(u => Number.isInteger(u.daten.heute?.block))
  async function alsNeueFassung() {
    if (!fassungPasst || !confirm(t('einheiten.neue_fassung_frage', { name: vorlage.daten.name }))) return
    const bloecke = neueFassungBloecke(vorlage.daten, eigene, rmMap, saetzeJe)
    if (JSON.stringify(bloecke) === JSON.stringify(vorlage.daten.bloecke)) return setFassungOk(t('einheiten.neue_fassung_gleich'))
    const fassung = (vorlage.daten.fassung || 1) + 1
    await speichern('vorlage', vorlage.id, { ...vorlage.daten, bloecke, fassung }, { basis: { version: vorlage.version, fremd: vorlage.fremd || 0 } })
    setFassungOk(t('einheiten.gespeichert_fassung', { n: fassung }))
  }
  const alleWeg = offen && eigene.length > 0 && !offeneUebungen.length
  return <article>
    <a href="#training">← {t('nav.training')}</a>
    <h2 class="titel">{d.name || t('training.frei_name')}</h2>
    <p class="leise">{datum(d.begonnen_am)} · {uhr(d.begonnen_am)}{d.beendet_am ? ' – ' + uhr(d.beendet_am) : ' · ' + t('einheit.laeuft')}
      {d.quelle === 'vorlage' && d.vorlage_version && eigene.some(u => Number.isInteger(u.daten.heute?.block)) ? ' · ' + t('einheiten.fassung_n', { n: d.vorlage_version }) : ''}</p>
    {offen && <p class="leise" role="status" data-stand={stand.laeuft ? 'laeuft' : stand.fehler ? 'ohne' : 'ok'}>
      {stand.laeuft ? t('einheiten.stand.laeuft') : stand.fehler === 'frist' ? t('einheiten.stand.frist', { zeit: zeiten.length ? uhr(zeiten.at(-1)) : '–' }) : stand.fehler || !stand.zeit ? t('einheiten.stand.geraet', { zeit: zeiten.length ? uhr(zeiten.at(-1)) : '–' })
        : t('einheiten.stand.ok', { zeit: uhr(stand.zeit.toISOString()), gesichert: zeiten.length ? uhr(zeiten.at(-1)) : '–' })}</p>}
    {e.abgelehnt && <p class="meldung fehler">{t('abgleich.' + e.abgelehnt.split('.')[1])}</p>}
    {offen && katalogIds.length > 0 && <p class="aktionen"><button class="zweit" onClick={vorbereiten} disabled={vorab?.laeuft}>{t('einheit.offline_vorbereiten')}</button>
      {vorab && !vorab.laeuft && <span class="leise" role="status">{vorab.fehler ? t('einheit.vorab_fehler', { n: vorab.fehler }) : t('einheit.vorab_ok')}</span>}</p>}
    {offen && zuSchwer.size > 0 && <section class="karte hinweis" data-zu-schwer-karte="ja">
      <p>{t(zuSchwer.size === 1 ? 'einheiten.zu_schwer_karte_1' : 'einheiten.zu_schwer_karte', { n: zuSchwer.size })}</p>
      <button class="zweit" onClick={async () => { for (const eid of zuSchwer.keys()) { const u = eigene.find(x => x.id === eid); await aendern('einheit_uebung', eid, { heute: { ...(u.daten.heute || {}), ausgelassen: true } }) } }}>{t('einheiten.zu_schwer_alle')}</button>
    </section>}
    {eigene.map((u, i) => <EinheitUebung key={u.id} eu={u} einheit={e} saetze={saetze} alleSaetze={saetze} rueckmeldung={rm.find(r => r.id === u.id)} rm={rm} offen={offen} bereit={bereit}
      erste={i === 0} letzte={i === eigene.length - 1} schieben={(r) => schieben(i, r)} timer={() => setTimerEu(u.id)} zeilen={zeilen} ausgeblendet={ausgeblendet} zuSchwer={zuSchwer.get(u.id) || null}
      belegt={eigene.filter(x => x.id !== u.id && x.daten.uebung_id).map(x => x.daten.uebung_id)}
      andereUebungen={eigene.filter(x => x.id !== u.id && !x.daten.heute?.ausgelassen && x.daten.uebung_quelle === 'katalog').map(x => ({ art: 'uebung', uebung_quelle: 'katalog', uebung_id: x.daten.uebung_id }))}
      auflagenTexte={begriffe?.auflagen} />)}
    {offen && eigene.find(u => u.id === timerEu) && <Timer key={timerEu} eu={eigene.find(u => u.id === timerEu)} saetze={saetze} rueckmeldung={rm.find(r => r.id === timerEu)} schliessen={() => setTimerEu(null)} />}
    {!eigene.length && <p class="karte">{t('einheit.leer')}</p>}
    {alleWeg && <p class="meldung hinweis-admin">{t('einheiten.alles_offen_weg')}</p>}
    {offen && !waehlen && <button class="zweit breit" onClick={() => setWaehlen(true)}>{t('training.uebung_hinzu')}</button>}
    {waehlen && <UebungWaehlen waehlen={hinzu} schliessen={() => setWaehlen(false)} />}
    <section class="karte">
      <label class="feld"><span>{t('einheit.notiz')}</span>
        <Eingabe mehrzeilig rows={2} maxLength={2000} wert={d.notiz} uebernehmen={text => { aendern('einheit', id, { notiz: text.trim() || null }) }} /></label>
      {offen && vorlage && <p class="aktionen"><button class="zweit" onClick={alsNeueFassung} disabled={!fassungPasst}>{t('einheiten.neue_fassung')}</button>
        {!fassungPasst && <span class="leise">{t('einheiten.neue_fassung_veraltet', { n: vorlage.daten.fassung || 1 })}</span>}</p>}
      <Meldung ok={fassungOk} />
      <div class="aktionen">
        {offen ? <button class="los" onClick={beenden}>{t('einheit.beenden')}</button>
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
    return new Map(vorlagen.map(v => [v.id, pruefeVorlage(v.daten, u, ix, eigene)]))
  }, [u, ix, vorlagen, eigene])
}

export function Training() {
  const einheiten = useZeilen('einheit')
  const vorlagen = useZeilen('vorlage')
  const ziele = useZeilen('ziel')
  const pruefung = useVorlagenpruefung(vorlagen)
  const uebungen = useZeilen('einheit_uebung')
  const saetze = useZeilen('satz')
  const zeilen = useZeilenMap()
  const ausgeblendet = useAusgeblendet()
  const [alleZeigen, setAlleZeigen] = useState(false)
  const [ende, setEnde] = useState(() => { const z = zusammenfassungNachEnde; zusammenfassungNachEnde = null; return z })
  if (!einheiten || !vorlagen || !uebungen || !saetze) return <p>{t('allgemein.laedt')}</p>
  const laufend = einheiten.filter(e => !e.daten.beendet_am).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))
  const verlauf = einheiten.filter(e => e.daten.beendet_am).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))
  const zaehlen = (eid) => {
    const us = uebungen.filter(u => u.daten.einheit_id === eid)
    const ids = new Set(us.map(u => u.id))
    return { uebungen: us.length, saetze: saetze.filter(s => ids.has(s.daten.einheit_uebung_id)).length }
  }
  const kopie = (v) => speichern('vorlage', uuid7(), { ...structuredClone(v.daten), name: t('vorlage.kopie_von', { name: v.daten.name }).slice(0, 80), fassung: 1 })
  const zielName = (zid) => { const z = (ziele || []).find(x => x.id === zid); return z ? z.daten.text || t('ziel.art.' + z.daten.art) : null }
  return <>
    <AbgleichHinweise />
    {ende && <section class="karte zusammenfassung" role="status" data-zusammenfassung={ende.id}>
      <h3>{t('einheiten.ende.titel', { name: ende.name })}</h3>
      <p>{ende.text}</p>
      <button class="zweit" onClick={() => setEnde(null)}>{t('einheiten.ende.ok')}</button>
    </section>}
    {laufend.map(e => <a key={e.id} class="karte laufend" href={'#einheit/' + e.id}>
      <strong>{t('training.fortsetzen', { name: e.daten.name || t('training.frei_name') })}</strong>
      <span class="leise"> · {t('training.seit', { zeit: uhr(e.daten.begonnen_am) })}</span></a>)}
    <button class="los" onClick={() => einheitStarten(null)}>{t('training.frei_starten')}</button>
    <h2 class="abschnitt">{t('training.meine')}</h2>
    {!vorlagen.length && <p class="leise">{t('training.keine_vorlagen')}</p>}
    <ul class="liste">{vorlagen.sort((a, b) => a.daten.name.localeCompare(b.daten.name, 'de')).map(v => {
      const ausBloecke = v.daten.bloecke.filter(b => b.art === 'uebung' && b.uebung_quelle === 'katalog' && istAusgeblendet(ausgeblendet, b.uebung_id, zeilen?.get(b.uebung_id)?.grund_id))
      const ziel = v.daten.ziel_id ? zielName(v.daten.ziel_id) : null
      return <li key={v.id} class="karte" data-vorlage={v.id}>
        <strong>{v.daten.name}</strong>{v.daten.art === 'grifftraining' && <span class="marke-klein"> {t('vorlage.art.grifftraining')}</span>}{v.daten.entwurf && <span class="marke-klein"> {t('vorlage.entwurf_kurz')}</span>}
        <div class="leise">{t('training.uebungen_n', { n: v.daten.bloecke.filter(b => b.art === 'uebung').length })} · {vorlageDauerText(v.daten)} · {t('einheiten.fassung_n', { n: v.daten.fassung || 1 })}{ziel ? ' · ' + t('einheiten.fuer_ziel', { ziel }) : ''}</div>
        {pruefung.get(v.id)?.bloecke.filter(b => b.status === 'nicht_gewaehlt' || b.status === 'nicht_verfuegbar').map(b => <p key={b.index} class="meldung hinweis-admin">
          {t('vorlage.pruefung.' + b.status, { name: v.daten.bloecke[b.index].name })}{b.tausch.length ? ' ' + t('vorlage.pruefung.tausch', { n: b.tausch.length }) : ''}</p>)}
        {pruefung.get(v.id)?.ueberschneidung.length > 0 && <p class="meldung hinweis-admin">{t('vorlage.pruefung.ueberschneidung')}</p>}
        {ausBloecke.map((b, i) => <p key={i} class="meldung hinweis-admin">{t('einheiten.vorlage_ausgeblendet', { name: b.name })}</p>)}
        <div class="aktionen">
          <a class={'knopf los klein' + (v.daten.bloecke.some(b => b.art === 'uebung') ? '' : ' aus')} href={'#vorlage/' + v.id + '/starten'}
            aria-disabled={!v.daten.bloecke.some(b => b.art === 'uebung')} onClick={ev => { if (!v.daten.bloecke.some(b => b.art === 'uebung')) ev.preventDefault() }}>{t('einheiten.heute_verwenden')}</a>
          <a class="knopf zweit klein" href={'#vorlage/' + v.id}>{t('bestand.bearbeiten')}</a>
          <button class="zweit" onClick={() => kopie(v)}>{t('vorlage.kopie')}</button>
          <button class="entfernen" onClick={() => confirm(t('vorlage.loeschen_frage', { name: v.daten.name })) && speichern('vorlage', v.id, null, { loeschen: true })}>{t('vorlage.loeschen')}</button>
        </div>
      </li>
    })}</ul>
    <a class="knopf zweit" href="#vorlage/neu">{t('vorlage.neu')}</a>
    <h2 class="abschnitt" id="verlauf">{t('training.verlauf')}</h2>
    {!verlauf.length && <p class="leise">{t('training.kein_verlauf')}</p>}
    <ul class="liste">{verlauf.slice(0, alleZeigen ? undefined : 20).map(e => {
      const z = zaehlen(e.id)
      return <li key={e.id} class="karte"><a href={'#einheit/' + e.id}><strong>{e.daten.name || t('training.frei_name')}</strong></a>
        <div class="leise">{datum(e.daten.begonnen_am)} · {t('training.uebungen_n', { n: z.uebungen })} · {t('training.saetze_n', { n: z.saetze })}</div></li>
    })}</ul>
    {verlauf.length > 20 && !alleZeigen && <button class="zweit breit" onClick={() => setAlleZeigen(true)}>{t('uebungen.mehr')}</button>}
  </>
}
