// Eine Übung wählen: aus dem Katalog, den eigenen oder als freie Übung mit Namen; dazu „Heute tauschen“. Beides als Blatt.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Hinweis, Symbol } from './teile.jsx'
import { Abschnitt, Blatt, Posten, Stufenpunkte, Wahl, fest, useEinmal } from './seite.jsx'
import { begriffeLesen, indexLesen, uebersichtLesen, vorbereiten } from './offline.js'
import { useEigene, useVerlauf, useWert } from './bestand.js'
import { istAusgeblendet, useAusgeblendet, useFavoriten } from './zustand.js'
import { tauschListe, wahlPruefen } from './tagespruefung.js'
import { TAUSCH_STUFEN } from '../../gemeinsam/einheiten.js'
import { anzahl, eignungText, sollText, tagVon } from './worte.js'
import { bereicheText } from './tage.js'
import { suchrang } from '../../gemeinsam/suche.js'
import { blockMinuten } from '../../gemeinsam/coach/planung.js'

/** Zuletzt trainierte Übungen: Kennung → Tag, neueste zuerst. */
export function useZuletzt() {
  const verlauf = useVerlauf()
  return useMemo(() => { const m = new Map(); for (const e of [...(verlauf || [])].reverse()) for (const u of e.uebungen) if (u.uebung_id && !m.has(u.uebung_id) && (u.saetze || u.antwort)) m.set(u.uebung_id, tagVon(e.begonnen_am)); return m }, [verlauf])
}
/** Kurz, was eine Übung ausmacht: Stufe und Hauptbereiche. */
const UebungKurz = ({ u }) => <>{u.level ? <Stufenpunkte n={u.level} /> : null}<span>{u.merkmale || u.coach ? bereicheText((u.merkmale || u.coach).haupt?.length ? (u.merkmale || u.coach).haupt : (u.merkmale || u.coach).bereiche || []) || u.bereich || '' : u.bereich || ''}</span></>

const SEITE = 40
/**
 * Übung wählen. waehlen({uebung_quelle, uebung_id, name}) bekommt die Wahl, darf auf sich warten lassen und einen Text zurückgeben, der
 * sagt, warum es nicht geht; dann bleibt das Blatt offen. ort_id: nur an diesem Ort Verfügbares zuerst. mehrere(liste): auf Wunsch
 * mehrere auf einmal, in der Reihenfolge der Wahl.
 */
export function UebungWaehlen({ titel = t('training.uebung_waehlen'), waehlen, zu, ort_id = null, nurKatalog = false, mehrere = null }) {
  const u = useWert(uebersichtLesen), ix = useWert(indexLesen), eigene = useEigene(), favoriten = useFavoriten(), zuletzt = useZuletzt(), aus = useAusgeblendet()
  // Mit Netz den Index auffrischen: neu freigegebene Übungen anderer Personen und die Bewertung eben angelegter.
  useEffect(() => { if (navigator.onLine !== false) vorbereiten().catch(() => {}) }, [])
  // Der Katalog kommt nach dem Öffnen aus dem Speicher; erst wenn er dann noch fehlt, ist das eine Meldung wert.
  const [spaet, setSpaet] = useState(false)
  useEffect(() => { const z = setTimeout(() => setSpaet(true), 800); return () => clearTimeout(z) }, [])
  const [q, setQ] = useState(''), [liste, setListe] = useState('alle'), [alleGeraete, setAlleGeraete] = useState(false), [n, setN] = useState(SEITE)
  const [fehler, setFehler] = useState(null), [tun, laeuft] = useEinmal(), [viele, setViele] = useState(null) // null: eine, sonst Map Kennung → Wahl
  const treffer = useMemo(() => {
    if (!u) return []
    const s = q.trim(), hier = new Set((ort_id && ix?.verfuegbar_je_ort?.[ort_id]) || ix?.verfuegbar || [])
    const meine = nurKatalog ? [] : (eigene?.liste || []).filter(x => alleGeraete || eigene.verfuegbar.has(x.id) || !eigene.bekannt.has(x.id)).map(x => ({ ...x, quelle: 'eigene' }))
    const katalog = u.uebungen.filter(x => (alleGeraete || hier.has(x.id)) && !istAusgeblendet(aus, x.id, x.grund_id))
    let l = [...meine, ...katalog]
    if (liste === 'favoriten') l = l.filter(x => favoriten.has(x.id))
    if (liste === 'zuletzt') { const rang = new Map([...zuletzt.keys()].map((id, i) => [id, i])); l = l.filter(x => rang.has(x.id)).sort((a, b) => rang.get(a.id) - rang.get(b.id)) }
    return s ? l.map((x, i) => ({ x, i, r: suchrang(x, s) || (x.quelle && x.name.toLowerCase().includes(s.toLowerCase()) ? 1 : 0) })).filter(y => y.r > 0).sort((a, b) => b.r - a.r || a.i - b.i).map(y => y.x) : l
  }, [u, ix, eigene, q, liste, favoriten, zuletzt, aus, alleGeraete, ort_id, nurKatalog])
  const nehmen = (x) => tun(async () => { setFehler(null); const text = await waehlen(x); if (typeof text === 'string') { setFehler(text); document.querySelector('.blatt[open] .blatt-inhalt')?.scrollTo(0, 0) } })
  const tippen = (x) => { const w = { uebung_quelle: x.quelle || 'katalog', uebung_id: x.id, name: x.name }; if (!viele) return nehmen(w); setViele(alt => { const m = new Map(alt); if (!m.delete(x.id)) m.set(x.id, w); return m }) }
  return <Blatt titel={titel} zu={zu} klasse="blatt-voll" fuss={viele && ((schliessen) => <button type="button" class="hauptknopf" data-mehrere-sichern aria-disabled={!viele.size || undefined} aria-busy={laeuft || undefined}
    onClick={() => viele.size && tun(async () => { await mehrere([...viele.values()]); schliessen() })}>{viele.size ? anzahl('waehlen.dazu', viele.size) : t('waehlen.erst_eine')}</button>)}>
    <label class="sucher"><Symbol name="suche" /><input type="search" enterKeyHint="search" autoComplete="off" value={q} maxLength={80} aria-label={t('uebungen.suche')} placeholder={t('uebungen.suche_platz')} onInput={e => { setQ(e.currentTarget.value); setN(SEITE) }}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} /></label>
    <Wahl name="waehl-liste" legende={t('uebungen.liste')} werte={['alle', 'favoriten', 'zuletzt'].map(k => [k, t('uebungen.liste.' + k)])} wert={liste} setzen={k => { setListe(k); setN(SEITE) }} />
    {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
    {!u && spaet && <Hinweis>{t('training.katalog_fehlt')}</Hinweis>}
    {u && <p class="leise klein" aria-live="polite">{t(treffer.length === 1 ? 'uebungen.eine' : 'uebungen.anzahl', { n: treffer.length })}{alleGeraete ? '' : ' · ' + t('waehlen.mit_geraeten')}</p>}
    {mehrere && !viele && <button type="button" class="textknopf" data-mehrere onClick={() => setViele(new Map())}>{t('waehlen.mehrere')}</button>}
    <ul class="posten" aria-busy={laeuft || undefined}>{treffer.slice(0, n).map(x => <li key={x.id} class="uebung-zeile"><button type="button" data-waehlen={x.id} aria-pressed={viele ? viele.has(x.id) : undefined} onClick={() => tippen(x)}>
      <span>{x.name}<small>{x.quelle ? t(x.mein ? 'eigene.marke_meine' : 'eigene.marke_installation') : <UebungKurz u={x} />}</small></span><Symbol name={viele?.has(x.id) ? 'haken' : 'plus'} klasse="symbol-weiter" /></button></li>)}
      {!nurKatalog && !viele && q.trim() && <Posten tun={() => nehmen({ uebung_quelle: 'frei', uebung_id: null, name: q.trim().slice(0, 120) })} titel={t('waehlen.frei', { name: q.trim() })} zusatz={t('waehlen.frei_text')} symbol="plus" data-frei-uebung />}</ul>
    {treffer.length > n && <button type="button" class="nebenknopf" onClick={() => setN(n + SEITE)}>{t('uebungen.mehr_zeigen')}</button>}
    {!alleGeraete && <button type="button" class="textknopf" onClick={() => setAlleGeraete(true)}>{t('waehlen.ohne_filter')}</button>}
    {!nurKatalog && !viele && !q.trim() && <p class="leise klein">{t('waehlen.frei_hinweis')}</p>}
  </Blatt>
}

/**
 * „Heute tauschen“ (06_Einheit §5): dieselbe Grundübung zuerst, dann gleiche Bereiche; nur, was heute ohne Weiteres passt. Eine andere
 * Übung ist eine ausdrückliche Wahl: Sperrt die Prüfung, geht es nicht; Hinweise zeigt die Einheit danach.
 */
export function TauschBlatt({ eu, einheit, andere, tauschen, zu }) {
  const texte = useWert(begriffeLesen)?.auflagen
  const [r, setR] = useState(null)
  const [frei, setFrei] = useState(false)
  const [tun, laeuft] = useEinmal()
  useEffect(() => { let an = true; tauschListe(eu, einheit, andere).then(x => { if (an) setR(x) }, () => { if (an) setR({ liste: [] }) }); return () => { an = false } }, [])
  const bisher = blockMinuten(eu.daten.soll || {})
  if (frei) return <UebungWaehlen titel={t('einheiten.tausch.andere')} ort_id={einheit.daten.ort_id} zu={zu} waehlen={async (x) => {
    const p = await wahlPruefen(x, { einheit, andere })
    if (!p.ok) return t('einheiten.start.gesperrt') + ' ' + p.text
    await tauschen({ ...x, soll: p.soll }, p.hinweise)
  }} />
  return <Blatt titel={t('einheiten.tauschen')} zu={zu}>
    <p class="leise">{t('einheiten.tausch.statt', { name: eu.daten.name })}</p>
    {!r && <p class="laden" role="status">{t('einheiten.start.prueft')}</p>}
    {r?.text && <Hinweis>{r.text}</Hinweis>}
    {r && !r.liste.length && !r.text && <p>{t('einheiten.tausch.keine')}</p>}
    {[...TAUSCH_STUFEN, 'ziel'].map(stufe => { const l = (r?.liste || []).filter(x => x.stufe === stufe); return l.length > 0 && <Abschnitt key={stufe} titel={t('einheiten.tausch.stufe.' + stufe)}>
      <ul class="posten" aria-busy={laeuft || undefined}>{l.map(({ zeile, soll, hinweise }) => { const mehr = blockMinuten(soll) - bisher; return <Posten key={zeile.id} data-kandidat={zeile.id} titel={zeile.name}
        zusatz={fest([sollText(soll), mehr > 0 && t('einheiten.tausch.laenger', { n: mehr }), ...hinweise.map(h => eignungText(h, texte))].filter(Boolean).join(' · '))}
        tun={() => tun(() => tauschen({ uebung_quelle: 'katalog', uebung_id: zeile.id, name: zeile.name, soll }, hinweise))} /> })}</ul></Abschnitt> })}
    <ul class="posten"><Posten tun={() => setFrei(true)} titel={t('einheiten.tausch.andere')} zusatz={t('einheiten.tausch.andere_text')} data-tausch-andere /></ul>
  </Blatt>
}
