// Alltag des Coachs in der App (Paket E1, Fachkonzept 01, 02, 04, 05, 07, 12): „Heute frei“, „Heute ist etwas anders“
// (Müdigkeit, Beschwerden, Geräte heute nicht verfügbar, eigene Angabe), Wunschtage und Zeitfenster, Rückfrage zu einem
// ungeklärten Bouldertag, Bouldereintrag bearbeiten, Rückblick der letzten sieben Tage, Ziele mit Kriterium und Erfolg,
// persönliche Abstände und Neubewertung zurückgestellter Übungen. Alle Angaben liegen zuerst auf dem Gerät.
import { useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Feld, Punkt, bereichGruppe } from './teile.jsx'
import { aendern, alle, speichern, uuid7 } from './speicher.js'
import { uebersichtLesen } from './offline.js'
import { useWert, useZeilen } from './training.jsx'
import { BEREICHE, belastungsereignisse, endgrenze, lokal, lokalZuZeit, verlaufAusZeilen, zustandAusZeilen } from '../../gemeinsam/coach/index.js'
import { abstandPruefen } from '../../gemeinsam/coach/abstaende.js'
import { heuteSetzen, heuteZustand, rueckblickSieben, wunschStand, zielErfolge, zielErreicht, zurueckgestellte, ZIEL_ERFOLGE_MIN } from '../../gemeinsam/coach/alltag.js'

const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin' } catch { return 'Europe/Berlin' } }
const jetztIso = () => new Date().toISOString()
const datumText = (d) => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })
const zeitText = (ms) => new Date(ms).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const uhrText = (iso) => (iso ? new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '')
/** Wochentage in der Reihenfolge Montag bis Sonntag (Werte wie Date.getDay: 0 = Sonntag). */
const WOCHE = [1, 2, 3, 4, 5, 6, 0]
const BEREICHE_WAHL = BEREICHE.filter(b => b !== 'nacken')

/** Zeile des Coach-Zustands lesen und schreiben (je Schlüssel eine Zeile; der Abgleich führt sie über den Schlüssel zusammen). */
// Lesen und Schreiben einer Zeile laufen hintereinander: zwei schnelle Tipps legen sonst zwei Zeilen mit demselben Schlüssel an
// oder überschreiben sich mit einem alten Stand.
let kette = Promise.resolve()
const nacheinander = (fn) => (kette = kette.then(fn, fn))
const zeileVon = async (schluessel) => (await alle('coach_zustand')).find(x => x.daten.schluessel === schluessel)
export function zustandSchreiben(schluessel, daten) {
  return nacheinander(async () => { const z = await zeileVon(schluessel); await speichern('coach_zustand', z?.id || uuid7(), { schluessel, daten }) })
}
/** Daten aus dem gespeicherten Stand berechnen und schreiben, in einem Schritt der Kette. */
function zustandBerechnen(schluessel, fn) {
  return nacheinander(async () => { const z = await zeileVon(schluessel); await speichern('coach_zustand', z?.id || uuid7(), { schluessel, daten: fn(z?.daten.daten) }) })
}
export function heuteAendern(felder) {
  const o = { jetzt: jetztIso(), zone: zone() }
  // Mit einer Funktion auf dem gespeicherten Stand von heute ändern (zwei schnelle Tipps auf Geräte gehen nicht verloren).
  return zustandBerechnen('heute', (alt) => heuteSetzen(alt, typeof felder === 'function' ? felder(heuteZustand(alt, o)) : felder, o))
}

/** Zustand des Coachs aus den Zeilen der App (für Anzeigen, nicht für die Planung). */
export function useAlltag() {
  const zeilen = useZeilen('coach_zustand')
  if (!zeilen) return null
  const z = zustandAusZeilen(zeilen)
  return { z, heute: heuteZustand(z.heute, { jetzt: jetztIso(), zone: zone() }) }
}

/** „Heute frei“: bewusst gewählt, jederzeit aufhebbar; gilt nur heute (01 Zeile 2, 04). */
export function HeuteFrei({ frei, offen }) {
  // „Heute frei“ zieht einen offenen Vorschlag von heute zurück (wie „Heute gebouldert“).
  const setzen = async () => { await heuteAendern({ frei: true }); if (offen) await aendern('entscheidung', offen, { zurueckgezogen_am: jetztIso() }) }
  return frei
    ? <div class="unterkarte heute-frei" data-frei="ja">
      <p><strong>{t('alltag.frei.aktiv')}</strong> {t('alltag.frei.text')}</p>
      <button class="zweit klein" onClick={() => heuteAendern({ frei: false })}>{t('alltag.frei.aufheben')}</button>
    </div>
    : <button class="zweit heute-frei-knopf" onClick={setzen}>{t('alltag.frei.setzen')}</button>
}

/**
 * „Heute ist etwas anders“ vor dem Start (05 §1): Müdigkeit (allgemein oder je Bereich), akute Beschwerden (Stopp mit 112),
 * heute nicht verfügbare Geräte (nur für heute und nur für mich, 02) und eine eigene Angabe, die beim Vorschlag steht.
 */
export function HeuteAnders({ wert, setzen, geraete, heuteGeraete, offen }) {
  const umschalten = (liste, x, an) => (an ? [...new Set([...liste, x])] : liste.filter(y => y !== x))
  const anzahl = wert.muede.length + (wert.beschwerden ? 1 : 0) + heuteGeraete.length + (wert.notiz.trim() ? 1 : 0)
  // Nur der Anfangszustand: beim Abwählen klappt der Bereich nicht während der Eingabe zu.
  const [anfang] = useState(() => offen || anzahl > 0)
  return <details class="heute-anders" open={anfang}>
    <summary>{t('alltag.anders.titel')}{anzahl ? ' · ' + t('alltag.anders.anzahl', { n: anzahl }) : ''}</summary>
    <label class="schalter"><input type="checkbox" checked={wert.muede.includes('allgemein')} onChange={e => setzen({ ...wert, muede: umschalten(wert.muede, 'allgemein', e.currentTarget.checked) })} /><span>{t('coach.muede')}</span></label>
    <fieldset class="bereiche-wahl"><legend class="leise klein">{t('alltag.anders.muede_bereich')}</legend>
      {BEREICHE_WAHL.map(b => <label key={b} class="schalter"><input type="checkbox" data-muede={b} checked={wert.muede.includes(b)} onChange={e => setzen({ ...wert, muede: umschalten(wert.muede, b, e.currentTarget.checked) })} /><Punkt gruppe={bereichGruppe(b)} /><span>{t('coach.bereich.' + b)}</span></label>)}
    </fieldset>
    <label class="schalter"><input type="checkbox" checked={wert.beschwerden} onChange={e => setzen({ ...wert, beschwerden: e.currentTarget.checked })} /><span>{t('coach.beschwerden')}</span></label>
    {wert.beschwerden && <p class="meldung fehler">{t('alltag.anders.notruf')}</p>}
    {geraete.length > 0 && <fieldset><legend class="leise klein">{t('alltag.anders.geraete')}</legend>
      {geraete.map(g => <label key={g.id} class="schalter"><input type="checkbox" data-heute-geraet={g.id} checked={heuteGeraete.includes(g.id)}
        onChange={e => { const an = e.currentTarget.checked; heuteAendern(h => ({ geraete: umschalten(h.geraete, g.id, an) })) }} /><span>{g.name}</span></label>)}
      <p class="leise klein">{t('alltag.anders.geraete_hinweis')}</p>
    </fieldset>}
    <Feld label={t('alltag.anders.notiz')} value={wert.notiz} maxLength={300} onInput={e => setzen({ ...wert, notiz: e.currentTarget.value })} placeholder={t('alltag.anders.notiz_platz')} />
  </details>
}

/** Zeitfenster und gewünschte Häufigkeit im Coach (04): Hilfe für die Eingabe, kein Limit, keine Pflicht. */
export function Wunschzeile({ ws, setMinuten }) {
  if (!ws) return null
  const teile = []
  if (ws.fenster) teile.push(<span key="f">{t('alltag.wunsch.fenster_jetzt', { von: ws.fenster.von, bis: ws.fenster.bis, rest: ws.fenster.rest })} <button class="zweit klein" onClick={() => setMinuten(Math.min(600, ws.fenster.rest))}>{t('alltag.wunsch.uebernehmen', { n: Math.min(600, ws.fenster.rest) })}</button></span>)
  else if (ws.naechstes) teile.push(<span key="n">{t('alltag.wunsch.fenster_spaeter', { von: ws.naechstes.von, bis: ws.naechstes.bis })}</span>)
  if (ws.haeufigkeit) teile.push(<span key="h">{t(ws.erreicht ? 'alltag.wunsch.erreicht' : 'alltag.wunsch.woche', { n: ws.woche_tage, ziel: ws.haeufigkeit })}</span>)
  else if (ws.hat_wunschtage && !ws.wunschtag) teile.push(<span key="w">{t('alltag.wunsch.kein_wunschtag')}</span>)
  return teile.length ? <p class="leise wunschzeile">{teile.map((x, i) => <>{i ? ' · ' : ''}{x}</>)}</p> : null
}

/** Bouldereintrag von heute bearbeiten (04: erneuter Tipp zeigt denselben Eintrag): Endzeit, Intensität, Rückgängig. */
export function BoulderBearbeiten({ s, schliessen }) {
  const [ende, setEnde] = useState(s.daten.ende ? uhrText(s.daten.ende) : '')
  const endeSetzen = async () => {
    if (!/^\d{2}:\d{2}$/.test(ende)) return
    const [h, m] = ende.split(':').map(Number)
    const zeit = new Date(lokalZuZeit(s.daten.datum, zone(), h, m))
    // Keine Endzeit in der Zukunft und keine vor dem geplanten Beginn (das Schema verlangt Ende ≥ Beginn).
    if (zeit.getTime() > Date.now() || (s.daten.beginn && zeit < new Date(s.daten.beginn))) return
    await aendern('sporttag', s.id, { ende: zeit.toISOString() })
  }
  return <div class="unterkarte boulder-bearbeiten">
    <h4>{t('alltag.boulder.titel', { datum: datumText(s.daten.datum) })}</h4>
    <div class="raster klein">
      <Feld label={t('alltag.boulder.ende')} type="time" value={ende} onInput={e => setEnde(e.currentTarget.value)} onBlur={endeSetzen} />
      <label class="feld"><span>{t('sporttage.intensitaet')}</span>
        <select value={s.daten.intensitaet || ''} onChange={e => aendern('sporttag', s.id, { intensitaet: e.currentTarget.value || null })}>
          <option value="">{t('sporttage.intensitaet_offen')}</option><option value="leicht">{t('sporttage.int.leicht')}</option>
          <option value="regulaer">{t('sporttage.int.regulaer')}</option><option value="sehr_fordernd">{t('sporttage.int.sehr_fordernd')}</option></select></label>
    </div>
    <p class="leise klein">{t('alltag.boulder.hinweis')}</p>
    <div class="aktionen">
      <button class="zweit klein" onClick={async () => { await endeSetzen(); schliessen() }}>{t('alltag.boulder.fertig')}</button>
      <button class="entfernen" onClick={async () => { if (confirm(t('alltag.boulder.rueckgaengig_frage'))) { await aendern('sporttag', s.id, { status: 'ausgefallen' }); schliessen() } }}>{t('alltag.boulder.rueckgaengig')}</button>
    </div>
  </div>
}

/** Einmalige Rückfrage zu einem ungeklärten vergangenen Bouldertag (01 Zeile 6, 04): Ja, Nein, Unklar. */
export function Rueckfrage({ r, neu, laeuft }) {
  const antwort = async (wert) => {
    if (wert === 'ja') await aendern('sporttag', r.sporttag_id, { status: 'stattgefunden' })
    else if (wert === 'nein') await aendern('sporttag', r.sporttag_id, { status: 'ausgefallen' })
    else await zustandSchreiben('rueckfrage:' + r.sporttag_id, { antwort: 'unklar', gezeigt: jetztIso() })
    neu({})
  }
  return <div class="unterkarte rueckfrage" role="group" aria-label={t('alltag.rueckfrage.gruppe')}>
    <p><strong>{r.gestern ? t('alltag.rueckfrage.gestern') : t('alltag.rueckfrage.am', { datum: datumText(r.datum) })}</strong></p>
    <p class="leise klein">{t('alltag.rueckfrage.text')}</p>
    <div class="aktionen">
      <button class="zweit klein" disabled={laeuft} onClick={() => antwort('ja')}>{t('alltag.rueckfrage.ja')}</button>
      <button class="zweit klein" disabled={laeuft} onClick={() => antwort('nein')}>{t('alltag.rueckfrage.nein')}</button>
      <button class="zweit klein" disabled={laeuft} onClick={() => antwort('unklar')}>{t('alltag.rueckfrage.unklar')}</button>
    </div>
  </div>
}

/** Erklärung „Abstand zwischen deinen Bouldertagen zu kurz“ (04) mit freiwilligem Ergänzen des Eintrags. */
export function Zwischen({ z }) {
  return <p class="meldung hinweis-admin zwischen">{t('alltag.zwischen.text', { tag: datumText(z.tag), termin: datumText(z.termin) })}
    {z.ergaenzbar && <> {t('alltag.zwischen.ergaenzen', { tag: datumText(z.tag) })} <a href="#ziele">{t('alltag.zwischen.link')}</a></>}</p>
}

/** Übersicht des Katalogs als Map (Namen und Familien für Rückblick, Abstände, Neubewertung). */
function useKatalog() {
  const u = useWert(uebersichtLesen)
  if (!u) return null
  const m = new Map()
  for (const x of u.uebungen) m.set(x.id, { ...x, coach: x.merkmale })
  for (const x of u.weitere || []) if (!m.has(x.id)) m.set(x.id, { ...x, coach: x.merkmale })
  return m
}

/** Verlauf wie im Coach aus den Zeilen der App. */
function useVerlauf() {
  const tabs = { einheit: useZeilen('einheit'), einheit_uebung: useZeilen('einheit_uebung'), satz: useZeilen('satz'), rueckmeldung: useZeilen('rueckmeldung'), entscheidung: useZeilen('entscheidung') }
  if (Object.values(tabs).some(x => !x)) return null
  const z = Object.fromEntries(Object.entries(tabs).map(([k, v]) => [k, v.map(r => ({ id: r.id, geaendert_geraet: r.geaendert_geraet ?? null, daten: r.daten }))]))
  return verlaufAusZeilen(z)
}

/** Rückblick der letzten sieben Tage (05 §4): bestätigte Arbeitssätze und Tage je Bewegungsfamilie; keine Wertung. */
export function RueckblickSieben() {
  const einheiten = useVerlauf()
  const sporttage = useZeilen('sporttag')
  const katalog = useKatalog()
  if (!einheiten || !sporttage) return null
  const r = rueckblickSieben({ einheiten, sporttage: sporttage.map(s => ({ id: s.id, ...s.daten })), katalog: katalog || new Map(), jetzt: jetztIso(), zone: zone() })
  const leer = !r.familien.length && !r.bouldern.length && !r.andere.length
  return <details class="karte rueckblick-sieben">
    <summary>{t('alltag.rueckblick.titel')}</summary>
    <p class="leise klein">{t('alltag.rueckblick.zeitraum', { von: datumText(r.ab), bis: datumText(r.bis) })}</p>
    {leer && <p class="leise">{t('alltag.rueckblick.leer')}</p>}
    {r.familien.length > 0 && <table class="tabelle">
      <thead><tr><th>{t('alltag.rueckblick.familie')}</th><th>{t('alltag.rueckblick.saetze')}</th><th>{t('alltag.rueckblick.tage')}</th></tr></thead>
      <tbody>{r.familien.map(f => <tr key={f.id}><td>{f.frei ? t('alltag.rueckblick.frei') : f.name || f.id}{f.offen ? <span class="leise klein"> · {t('alltag.rueckblick.offen', { n: f.offen })}</span> : null}</td><td>{f.saetze}</td><td>{f.tage}</td></tr>)}</tbody>
    </table>}
    {r.bouldern.length > 0 && <p>{t('alltag.rueckblick.bouldern', { n: r.bouldern.length, tage: r.bouldern.map(b => datumText(b.datum)).join(', ') })}</p>}
    {r.andere.length > 0 && <p>{t('alltag.rueckblick.andere', { liste: r.andere.map(a => (a.name || t('sporttage.art.andere')) + ' (' + datumText(a.datum) + ')').join(', ') })}</p>}
    <p class="leise klein">{t('alltag.rueckblick.hinweis')}</p>
  </details>
}

/** Wunschtage, Zeitfenster und gewünschte Häufigkeit bearbeiten (04, freiwillig). */
export function WunschBearbeiten({ wunsch }) {
  const w = { tage: [], fenster: [], haeufigkeit: null, ...(wunsch || {}) }
  const [neu, setNeu] = useState({ tag: 1, von: '18:00', bis: '19:00' })
  // Listen auf dem gespeicherten Stand ändern: felder bekommt den gespeicherten Wert, nicht den der Seite.
  const schreiben = (felder) => zustandBerechnen('wunsch', (alt) => {
    const a = { tage: [], fenster: [], haeufigkeit: null, ...(alt || {}) }
    return { ...a, ...(typeof felder === 'function' ? felder(a) : felder) }
  })
  const tagName = (d) => t('alltag.tag.' + d)
  const fensterOk = /^\d{2}:\d{2}$/.test(neu.von) && /^\d{2}:\d{2}$/.test(neu.bis) && neu.bis > neu.von && w.fenster.length < 14
  return <section class="karte wunsch">
    <h2>{t('alltag.wunsch.titel')}</h2>
    <p class="leise">{t('alltag.wunsch.hinweis')}</p>
    <fieldset class="wochentage"><legend>{t('alltag.wunsch.tage')}</legend>
      {WOCHE.map(d => <label key={d} class="schalter"><input type="checkbox" data-wunschtag={d} checked={w.tage.includes(d)} onChange={e => { const an = e.currentTarget.checked; schreiben(a => ({ tage: an ? [...new Set([...a.tage, d])].sort() : a.tage.filter(x => x !== d) })) }} /><span>{tagName(d)}</span></label>)}
    </fieldset>
    <h3>{t('alltag.wunsch.fenster')}</h3>
    {w.fenster.length > 0 && <ul class="liste kurz">{w.fenster.map((f, i) => <li key={i}>{tagName(f.tag)} {f.von}–{f.bis}
      <button class="entfernen" aria-label={t('alltag.wunsch.fenster_loeschen')} onClick={() => schreiben(a => ({ fenster: a.fenster.filter(x => !(x.tag === f.tag && x.von === f.von && x.bis === f.bis)) }))}>×</button></li>)}</ul>}
    <div class="raster klein">
      <label class="feld"><span>{t('alltag.wunsch.tag')}</span><select value={neu.tag} onChange={e => setNeu({ ...neu, tag: Number(e.currentTarget.value) })}>{WOCHE.map(d => <option key={d} value={d}>{tagName(d)}</option>)}</select></label>
      <Feld label={t('alltag.wunsch.von')} type="time" value={neu.von} onInput={e => setNeu({ ...neu, von: e.currentTarget.value })} />
      <Feld label={t('alltag.wunsch.bis')} type="time" value={neu.bis} onInput={e => setNeu({ ...neu, bis: e.currentTarget.value })} />
    </div>
    <button class="zweit" disabled={!fensterOk} onClick={() => schreiben(a => ({ fenster: [...a.fenster, { tag: neu.tag, von: neu.von, bis: neu.bis }].slice(0, 14) }))}>{t('alltag.wunsch.fenster_dazu')}</button>
    <label class="feld"><span>{t('alltag.wunsch.haeufigkeit')}</span>
      <select value={w.haeufigkeit ?? ''} onChange={e => schreiben({ haeufigkeit: e.currentTarget.value ? Number(e.currentTarget.value) : null })}>
        <option value="">{t('alltag.wunsch.haeufigkeit_keine')}</option>{[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{t('alltag.wunsch.haeufigkeit_n', { n })}</option>)}</select></label>
  </section>
}

/** Persönlicher Abstand je Kombination aus Vorbelastung und Ausführung: setzen, prüfen, zurücknehmen (05_Persoenliche_Erholung §5, 12 §5). */
export function Abstaende({ zustand }) {
  const einheiten = useVerlauf()
  const sporttage = useZeilen('sporttag')
  const tests = useZeilen('test_ergebnis')
  const profil = useZeilen('profil')
  const katalog = useKatalog()
  const [neu, setNeu] = useState({ uebung_id: '', vorbelastung: 'bouldern', grenze_h: 96 })
  if (!einheiten || !sporttage || !tests || !profil || !katalog) return null
  const jetzt = jetztIso()
  const ereignisse = belastungsereignisse({ einheiten, sporttage: sporttage.map(s => ({ id: s.id, ...s.daten })), tests: tests.map(r => ({ id: r.id, ...r.daten })), katalog, jetzt, zone: zone(), profilOhneBouldern: profil[0]?.daten.bouldern === false })
  // Wählbar: Ausführungen aus dem eigenen Verlauf mit bekannten Bereichen (der Abstand gilt für eine vertraute Aufgabe).
  const vertraut = [...new Set(einheiten.flatMap(e => e.uebungen.map(u => u.uebung_id)).filter(id => id && katalog.get(id)?.coach?.bereiche?.length))]
    .map(id => ({ id, name: katalog.get(id).name })).sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const liste = zustand.abstaende
  const name = (id) => katalog.get(id)?.name || id
  return <section class="karte abstaende">
    <h2>{t('alltag.abstand.titel')}</h2>
    <p class="leise">{t('alltag.abstand.hinweis')}</p>
    {!liste.length && <p class="leise">{t('alltag.abstand.keiner')}</p>}
    <ul class="liste kurz">{liste.map(a => {
      const p = abstandPruefen(a, katalog.get(a.uebung_id)?.coach?.bereiche || [], ereignisse, endgrenze)
      return <li key={a.uebung_id} class="unterkarte" data-abstand={a.uebung_id}>
        <strong>{name(a.uebung_id)}</strong> · {t('alltag.abstand.nach.' + (a.vorbelastung || 'bouldern'), { h: a.grenze_h })}
        <p class="leise klein">{p.ab === null ? t('alltag.abstand.pruefen_keine') : p.ab > Date.now() ? t('alltag.abstand.pruefen_bis', { zeit: zeitText(p.ab) }) : t('alltag.abstand.pruefen_frei', { zeit: zeitText(p.ab) })}</p>
        <button class="zweit klein" onClick={() => confirm(t('alltag.abstand.zuruecknehmen_frage')) && zustandSchreiben('abstand:' + a.uebung_id, { angenommen: false })}>{t('alltag.abstand.zuruecknehmen')}</button>
      </li>
    })}</ul>
    {vertraut.length > 0 ? <div class="raster klein">
      <label class="feld"><span>{t('alltag.abstand.uebung')}</span><select value={neu.uebung_id} onChange={e => setNeu({ ...neu, uebung_id: e.currentTarget.value })}>
        <option value="">{t('alltag.abstand.uebung_waehlen')}</option>{vertraut.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      <label class="feld"><span>{t('alltag.abstand.vorbelastung')}</span><select value={neu.vorbelastung} onChange={e => setNeu({ ...neu, vorbelastung: e.currentTarget.value })}>
        <option value="bouldern">{t('coach.vorbelastung.bouldern')}</option><option value="training">{t('coach.vorbelastung.training')}</option></select></label>
      <label class="feld"><span>{t('alltag.abstand.stunden')}</span><select value={neu.grenze_h} onChange={e => setNeu({ ...neu, grenze_h: Number(e.currentTarget.value) })}>
        {[60, 72, 84, 96, 120].map(h => <option key={h} value={h}>{t('alltag.abstand.h', { h })}</option>)}</select></label>
      <button class="zweit" disabled={!neu.uebung_id} onClick={async () => {
        if (!confirm(t('alltag.abstand.setzen_frage', { name: name(neu.uebung_id), h: neu.grenze_h }))) return
        await zustandSchreiben('abstand:' + neu.uebung_id, { angenommen: true, grenze_h: neu.grenze_h, vorbelastung: neu.vorbelastung, ab: jetztIso() })
        setNeu({ ...neu, uebung_id: '' })
      }}>{t('alltag.abstand.setzen')}</button>
    </div> : <p class="leise klein">{t('alltag.abstand.keine_vertraute')}</p>}
    <p class="leise klein">{t('alltag.abstand.grundregel')}</p>
  </section>
}

/** Zurückgestellte Übungen und gesperrte Übergänge mit bewusster Neubewertung (07 §2). */
export function Neubewertung({ zustand }) {
  const einheiten = useVerlauf()
  const katalog = useKatalog()
  if (!einheiten) return null
  const liste = zurueckgestellte({ einheiten, zustand, zone: zone() })
  if (!liste.length) return null
  return <section class="karte neubewertung">
    <h2>{t('alltag.neu.titel')}</h2>
    <p class="leise">{t('alltag.neu.hinweis')}</p>
    <ul class="liste kurz">{liste.map(x => <li key={x.uebung_id} class="unterkarte" data-neubewertung={x.uebung_id}>
      <strong>{katalog?.get(x.uebung_id)?.name || x.uebung_id}</strong>
      <p class="leise klein">{x.zurueckgestellt ? t('alltag.neu.zurueckgestellt', { datum: datumText(x.seit) }) : t('alltag.neu.uebergang', { n: x.gesperrt })}</p>
      <button class="zweit klein" onClick={() => confirm(t('alltag.neu.frage')) && zustandSchreiben('neubewertung:' + x.uebung_id, { ab: jetztIso() })}>{t('alltag.neu.knopf')}</button>
    </li>)}</ul>
  </section>
}

/** Ziel erreicht (02_Ziele, 07 §3): Abschließen, Beibehalten oder Weiterentwickeln; danach ggf. neues Hauptziel wählen. */
export function ZielErreicht({ z, istHaupt, abbrechen, fertig }) {
  const [wahl, setWahl] = useState(null)
  const [neu, setNeu] = useState({ beobachtung: z.daten.beobachtung || '', ausgangswert: '' })
  const anwenden = async (w) => {
    await aendern('ziel', z.id, zielErreicht(z.daten, w, { jetzt: jetztIso(), neu: { beobachtung: neu.beobachtung.trim() || null, ausgangswert: neu.ausgangswert.trim() || null } }))
    fertig(w === 'abschliessen' && istHaupt)
  }
  return <div class="unterkarte ziel-erreicht" role="group" aria-label={t('alltag.ziel.erreicht_gruppe')}>
    <p><strong>{t('alltag.ziel.erreicht_frage')}</strong></p>
    {(z.daten.ausgangswert || z.daten.beobachtung) && <p class="leise klein">{t('alltag.ziel.weg', { von: z.daten.ausgangswert || '–', kriterium: z.daten.beobachtung || '–' })}</p>}
    {wahl !== 'weiterentwickeln' ? <div class="aktionen">
      <button class="zweit klein" onClick={() => anwenden('abschliessen')}>{t('alltag.ziel.abschliessen')}</button>
      <button class="zweit klein" onClick={() => anwenden('beibehalten')}>{t('alltag.ziel.beibehalten')}</button>
      <button class="zweit klein" onClick={() => setWahl('weiterentwickeln')}>{t('alltag.ziel.weiterentwickeln')}</button>
      <button class="zweit klein" onClick={abbrechen}>{t('allgemein.abbrechen')}</button>
    </div> : <>
      <Feld label={t('alltag.ziel.kriterium')} value={neu.beobachtung} maxLength={500} onInput={e => setNeu({ ...neu, beobachtung: e.currentTarget.value })} />
      <Feld label={t('alltag.ziel.ausgangswert')} value={neu.ausgangswert} maxLength={500} onInput={e => setNeu({ ...neu, ausgangswert: e.currentTarget.value })} />
      <div class="aktionen"><button class="los klein" onClick={() => anwenden('weiterentwickeln')}>{t('alltag.ziel.weiterentwickeln_speichern')}</button>
        <button class="zweit klein" onClick={() => setWahl(null)}>{t('allgemein.abbrechen')}</button></div>
    </>}
  </div>
}

/** Ziel und Übung entwickeln sich verschieden (07 §3): nur bei wiederholten Trainingserfolgen die Wahl anbieten. */
export function ZielKlapptNicht({ z, bearbeiten, schliessen }) {
  const einheiten = useVerlauf()
  const katalog = useKatalog()
  if (!einheiten || !katalog) return null
  const n = zielErfolge(z.daten, { einheiten, katalog, jetzt: jetztIso(), zone: zone() })
  if (n < ZIEL_ERFOLGE_MIN) return <div class="unterkarte ziel-klappt"><p class="leise">{t('alltag.ziel.noch_keine_erfolge')}</p>
    <button class="zweit klein" onClick={schliessen}>{t('alltag.ziel.ok')}</button></div>
  return <div class="unterkarte ziel-klappt" role="group" aria-label={t('alltag.ziel.klappt_gruppe')}>
    <p>{t('alltag.ziel.klappt_text', { n })}</p>
    <div class="aktionen">
      <button class="zweit klein" onClick={async () => { await aendern('ziel', z.id, { vorbereitung_ab: jetztIso() }); schliessen() }}>{t('alltag.ziel.andere_vorbereitung')}</button>
      <button class="zweit klein" onClick={() => { bearbeiten(); schliessen() }}>{t('alltag.ziel.praezisieren')}</button>
      <button class="zweit klein" onClick={schliessen}>{t('alltag.ziel.weiter_so')}</button>
    </div>
  </div>
}

/** Ziel bearbeiten: Wortlaut, persönliches Kriterium, Ausgangswert (02_Ziele „Ziel festhalten“). */
export function ZielBearbeiten({ z, fertig, muskeln = {} }) {
  const [w, setW] = useState({ text: z.daten.text || '', beobachtung: z.daten.beobachtung || '', ausgangswert: z.daten.ausgangswert || '', fokus: z.daten.fokus?.[0] || '' })
  const mitFokus = ['kraft', 'schwaeche', 'eigenes'].includes(z.daten.art)
  return <form class="unterkarte ziel-bearbeiten" onSubmit={async (ev) => {
    ev.preventDefault()
    await aendern('ziel', z.id, { text: w.text.trim() || null, beobachtung: w.beobachtung.trim() || null, ausgangswert: w.ausgangswert.trim() || null,
      ...(mitFokus ? { fokus: w.fokus ? [w.fokus] : [] } : {}) })
    fertig()
  }}>
    <Feld label={t('ziele.text')} value={w.text} maxLength={500} onInput={e => setW({ ...w, text: e.currentTarget.value })} />
    <Feld label={t('alltag.ziel.kriterium')} value={w.beobachtung} maxLength={500} onInput={e => setW({ ...w, beobachtung: e.currentTarget.value })} placeholder={t('alltag.ziel.kriterium_platz')} />
    <Feld label={t('alltag.ziel.ausgangswert')} value={w.ausgangswert} maxLength={500} onInput={e => setW({ ...w, ausgangswert: e.currentTarget.value })} placeholder={t('alltag.ziel.ausgangswert_platz')} />
    {mitFokus && <label class="feld"><span>{t('ziele.fokus')}</span>
      <select value={w.fokus} onChange={e => setW({ ...w, fokus: e.currentTarget.value })}><option value="">{t('ziele.fokus_keiner')}</option>
        {Object.entries(muskeln).sort((a, b) => a[1].localeCompare(b[1], 'de')).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
    <div class="aktionen"><button class="los klein">{t('alltag.ziel.speichern')}</button><button type="button" class="zweit klein" onClick={fertig}>{t('allgemein.abbrechen')}</button></div>
  </form>
}

/** Nach dem Abschluss des Hauptziels: das nächste Hauptziel selbst wählen (07 §3). */
export function NeuesHauptziel({ aktiv, setzen, schliessen }) {
  return <div class="unterkarte neues-hauptziel" role="group" aria-label={t('alltag.ziel.neues_haupt')}>
    <p><strong>{t('alltag.ziel.neues_haupt')}</strong></p>
    {aktiv.length ? <ul class="liste kurz">{aktiv.map(z => <li key={z.id}>{t('ziel.art.' + z.daten.art)}{z.daten.text ? ' · ' + z.daten.text : ''}
      <button class="zweit klein" onClick={() => { setzen(z); schliessen() }}>{t('alltag.ziel.als_haupt')}</button></li>)}</ul>
      : <p class="leise">{t('alltag.ziel.neues_anlegen')}</p>}
    <button class="zweit klein" onClick={schliessen}>{t('alltag.ziel.spaeter')}</button>
  </div>
}

/** Erreichte und abgeschlossene Ziele mit Datum (ein Erfolg bleibt, auch wenn sich das Ziel später ändert). */
export function ErreichteZiele({ ziele }) {
  const mit = ziele.filter(z => z.daten.abschluss || (z.daten.erfolge || []).length)
  if (!mit.length) return null
  return <details class="erreichte-ziele"><summary>{t('alltag.ziel.erreicht_liste', { n: mit.length })}</summary>
    <ul>{mit.map(z => <li key={z.id}>{t('ziel.art.' + z.daten.art)}{z.daten.text ? ' · ' + z.daten.text : ''}
      {(z.daten.erfolge || []).map((e, i) => <div key={i} class="leise klein">{t('alltag.ziel.erfolg_am', { datum: new Date(e.am).toLocaleDateString('de-DE') })}{e.kriterium ? ' · ' + e.kriterium : ''}{e.ausgangswert ? ' (' + t('alltag.ziel.von', { von: e.ausgangswert }) + ')' : ''}</div>)}
      {z.daten.abschluss && <div class="leise klein">{t('alltag.ziel.abgeschlossen_am', { datum: new Date(z.daten.abschluss).toLocaleDateString('de-DE') })}</div>}</li>)}</ul>
  </details>
}

/** Wunschstand für den Coach aus den Zeilen der App. */
export function useWunschstand(wunsch) {
  const einheiten = useVerlauf()
  if (!einheiten) return null
  return wunschStand(wunsch, { einheiten, jetzt: jetztIso(), zone: zone() })
}

/** Lokales Datum heute (Zeitzone des Geräts). */
export const heuteDatum = () => lokal(Date.now(), zone()).datum
