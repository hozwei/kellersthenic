// Übungen: die Liste mit Suche und Filtern (uebungsfilter.jsx) und die Seite einer Übung mit 3D-Ansicht, Ablauf und Aufbau.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { api, ohneServer } from './api.js'
import { t } from './sprache.js'
import { Auswahl, Hinweis, Meldung, Symbol } from './teile.jsx'
import { Abschnitt, Blatt, Buehne, Logo, Posten, Seite, Stufenpunkte, Wahl, ansage, fest, fragen, melden, useBreit, useHoch } from './seite.jsx'
import { indexLesen, uebersichtLesen } from './offline.js'
import { gemerkteListe, listeAlter, listeHolen, listeVomGeraet, useBegriffe, useUebung, verwandte } from './uebungsdaten.js'
import { useWert } from './bestand.js'
import { useZuletzt } from './waehlen.jsx'
import { ausblendenSetzen, useAusgeblendet, useFavoriten, useNotiz } from './zustand.js'
import { muskelKurz, tagKurz } from './worte.js'
import { ortLesen } from './ort.js'
import { MeinVerlauf, VerlaufInhalt, useReihe } from './auswertung.jsx'
import { Reiterseite } from './reiter.jsx'
import { Vorschlaege } from './vorschlaege.jsx'
import { Pruefangaben, Sicher } from './fachpruefung.jsx'
import { AusblendenBlatt } from './einheit-blaetter.jsx'
import { Ablauf, Achten, Aufbau, Drei, ImSatz, Stern, TrainierenKnopf, UebungNotizBlatt } from './uebung-teile.jsx'
import { FilterBlatt, Gesetzte, LISTEN, Schnellwahl, filterLesen, filterMerken, gesetzt, suche, zuruecksetzen } from './uebungsfilter.jsx'
import { BoardZeichnung } from './board.jsx'
import { boardAus } from '../../gemeinsam/board.js'
import { auswaehlen } from '../../gemeinsam/uebungsliste.js'
import { einzelquelle } from '../../gemeinsam/quelle.js'

/** Nach dieser Zeit holt eine Änderung am Filter die Liste im Hintergrund neu; gezeigt wird gleich die vorhandene. */
const AUFFRISCHEN = 60_000
/** Antwortet der Server so lange nicht (schlechtes Netz), zeigt die App einstweilen die Liste vom Gerät. */
const WARTEN = 1000
const SCHRITT = 60
/** Wie weit die Liste zuletzt aufgeklappt war: „Zurück“ landet damit wieder an derselben Stelle. */
let gezeigt = { fuer: '', n: SCHRITT }

/** Ganze Liste mit der Bewertung je Ort {orte, zeilen(ort), offline?, einstweilen?}; die vorige steht sofort da und wird aufgefrischt. */
function useListe(filter) {
  const [liste, setListe] = useState(gemerkteListe), [fehler, setFehler] = useState(null)
  const seite = useRef({ offen: true, holt: false })
  const holen = () => {
    if (seite.current.holt) return
    seite.current.holt = true
    setFehler(null)
    const uhr = setTimeout(() => listeVomGeraet().then(d => { if (d && seite.current.offen && seite.current.holt) setListe(alt => alt ?? { ...d, offline: false, einstweilen: true }) }).catch(() => {}), WARTEN)
    listeHolen().catch(async e => { const d = ohneServer(e) ? await listeVomGeraet().catch(() => null) : null; if (d) return d; throw e })
      .then(d => { if (seite.current.offen) setListe(d) }).catch(e => { if (seite.current.offen) setFehler(e) })
      .finally(() => { clearTimeout(uhr); seite.current.holt = false })
  }
  useEffect(() => { seite.current.offen = true; holen(); return () => { seite.current.offen = false } }, [])
  useEffect(() => { if (!liste || liste.offline || listeAlter() > AUFFRISCHEN) holen() }, [filter])
  return { liste, fehler }
}

function Zeile({ u, b, favorit, zuletzt, zeigen }) {
  const gesucht = (m) => [].concat(zeigen.muskel || []).includes(m) // der gefilterte Muskel steht vorn, sonst fehlte er bei drei Hauptmuskeln
  const was = [u.eigene ? t(u.eigene.mein ? 'eigene.marke_meine' : 'eigene.marke_installation') : [...new Set([...(u.muskeln_primaer || [])].sort((x, y) => gesucht(y) - gesucht(x)).map(m => muskelKurz(m, b)))].slice(0, 2).join(', '),
    zeigen.status && u.status !== 'verfuegbar' && t('status.' + u.status), zeigen.technik && u.technik && t('uebung.technik') + ' ' + u.technik,
    u.ausgeblendet && t('katalog.ausgeblendet'), zuletzt && t('uebungen.zuletzt', { tag: tagKurz(zuletzt) })].filter(Boolean).join(' · ')
  return <li class="uebung-zeile" data-uebung={u.id}><a href={(u.eigene ? '#eigene/' : '#uebung/') + u.id}><span>{u.name}<small>{u.level ? <Stufenpunkte n={u.level} /> : null}{was}</small></span></a>
    <Stern id={u.id} name={u.name} an={favorit} /></li>
}

export function Uebungen() {
  const [filter, setzeFilter] = useState(filterLesen), [offen, setOffen] = useState(false)
  const { liste, fehler } = useListe(filter), b = useBegriffe(), favoriten = useFavoriten(), zuletzt = useZuletzt(), hoch = useHoch()
  const fuer = JSON.stringify(filter)
  const [n, setN] = useState(() => (gezeigt.fuer === fuer ? gezeigt.n : SCHRITT))
  const setFilter = (f) => { filterMerken(f); setN(SCHRITT); setzeFilter(f) }
  gezeigt = { fuer, n }
  // Ein gemerkter Ort kann inzwischen gelöscht sein: ohne ihn weiter
  useEffect(() => { if (liste && !liste.offline && !liste.einstweilen && filter.ort && !liste.orte.some(o => o.id === filter.ort)) setFilter({ ...filter, ort: '' }) }, [liste, filter])
  const zeilen = useMemo(() => {
    const alle = liste?.zeilen(filter.ort)
    if (!alle || filter.liste === 'alle') return alle
    if (filter.liste === 'favoriten') return alle.filter(u => favoriten.has(u.id))
    const je = new Map(alle.map(u => [u.id, u]))
    return [...zuletzt.keys()].map(id => je.get(id)).filter(Boolean)
  }, [liste, filter.ort, filter.liste, favoriten, zuletzt])
  // Favoriten und zuletzt Trainiertes zeigt die App auch, wenn heute ein Gerät fehlt
  const alles = filter.liste !== 'alle' || filter.status === 'alle'
  const treffer = useMemo(() => zeilen && auswaehlen(zeilen, { ...filter, q: suche(filter), status: alles ? 'alle' : filter.status }), [zeilen, filter])
  // Keine Treffer mit den eigenen Geräten: zählen, wie viele es mit weiteren gäbe (Befund 5, „Suche gibt 0 treffer“)
  const andere = useMemo(() => (!treffer || treffer.length || alles ? 0 : auswaehlen(zeilen, { ...filter, q: suche(filter), status: 'alle' }).length), [treffer])
  const orte = useMemo(() => (liste?.orte || []).filter(o => o.id), [liste])
  const zeigen = { status: alles || filter.status !== 'verfuegbar', technik: filter.sortierung === 'technik' || filter.technik.length > 0, muskel: filter.muskel }
  // Mit gewähltem Muskel: zuerst, wo er die Hauptarbeit macht, dann wo er mitarbeitet
  const haupt = filter.muskel && treffer ? treffer.filter(u => u.muskeln_primaer.includes(filter.muskel)) : treffer
  const auch = filter.muskel && treffer ? treffer.filter(u => !u.muskeln_primaer.includes(filter.muskel)) : []
  const ul = (l) => <ul class="posten">{l.map(u => <Zeile key={u.id} u={u} b={b} favorit={favoriten.has(u.id)} zuletzt={zuletzt.get(u.id)} zeigen={zeigen} />)}</ul>
  const ort = orte.find(o => o.id === filter.ort)?.name, gefiltert = !!suche(filter) || gesetzt(filter, b, orte).length > 0
  const unter = liste?.offline ? t('uebungen.offline') : filter.liste !== 'alle' ? t('uebungen.unter.' + filter.liste) : ort && filter.status === 'verfuegbar' ? t('uebungen.unter.ort', { ort }) : t('uebungen.unter.' + filter.status)
  // Am Ende der Liste kommen die nächsten von selbst; der Knopf bleibt für Tastatur und Vorleseprogramme.
  const ende = useRef(null)
  useEffect(() => {
    if (!ende.current || !('IntersectionObserver' in window)) return
    const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) setN(alt => alt + SCHRITT) }, { rootMargin: '600px' })
    o.observe(ende.current)
    return () => o.disconnect()
  }, [n, treffer])
  const kopf = <><Logo /><h1 class="nur-vorleser">{t('nav.uebungen')}</h1><label class="sucher"><Symbol name="suche" />
    <input type="search" enterKeyHint="search" autoComplete="off" value={filter.q} maxLength={80} aria-label={t('uebungen.suche_name')} placeholder={t('uebungen.suche_platz')} onInput={e => setFilter({ ...filter, q: e.currentTarget.value })}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} /></label></>
  return <Seite titel={t('nav.uebungen')} kopf={kopf}>
    <Buehne>
      <div class="wahl-zeile"><Wahl name="liste" legende={t('uebungen.liste')} werte={LISTEN.map(k => [k, t('uebungen.liste.' + k)])} wert={filter.liste} setzen={k => setFilter({ ...filter, liste: k })} />
        <button type="button" class="nebenknopf nebenknopf-rund" aria-label={t('uebungen.filter_knopf')} aria-haspopup="dialog" data-filter onClick={e => { e.currentTarget.focus({ preventScroll: true }); setOffen(true) }}><Symbol name="filter" /></button></div>
      <Gesetzte filter={filter} setFilter={setFilter} b={b} orte={orte} />
      {hoch && <Schnellwahl filter={filter} setFilter={setFilter} b={b} />}
      {hoch && zeilen && <Vorschlaege zeilen={liste.zeilen('')} zuletzt={zuletzt} b={b} />}
    </Buehne>
    <div class="weiteres">
      {fehler && !treffer && <Hinweis art={ohneServer(fehler) ? 'netz' : 'fehler'}>{fehler.message}</Hinweis>}
      {!treffer && !fehler && <p class="laden">{t('allgemein.laedt')}</p>}
      {treffer && <section class="gruppe-eng"><div><h2 class="kapitel" aria-live="polite">{t(treffer.length === 1 ? 'uebungen.eine' : 'uebungen.anzahl', { n: treffer.length })}</h2>
        {treffer.length > 0 && <p class="leise klein">{unter}</p>}</div>
        {!treffer.length && <>
          <p>{andere ? t(suche(filter) ? 'uebungen.leer_andere_suche' : 'uebungen.leer_andere', { n: andere, q: suche(filter) }) : filter.liste !== 'alle' && !zeilen.length ? t('uebungen.leer.' + filter.liste) : gefiltert ? t('uebungen.leer_filter') : t('uebungen.leer')}</p>
          {(andere > 0 || gefiltert || filter.liste === 'alle') && <div class="paar">
            {andere > 0 && <button type="button" class="nebenknopf" data-ohne-geraete onClick={() => setFilter({ ...filter, status: 'alle' })}>{t('uebungen.alle_zeigen', { n: andere })}</button>}
            {gefiltert && zeilen.length > 0 && <button type="button" class="nebenknopf" onClick={() => setFilter({ ...zuruecksetzen(filter), q: '' })}>{t('uebungen.filter_zuruecksetzen')}</button>}
            {filter.liste === 'alle' && <a class="nebenknopf" href="#geraete">{t('nav.geraete')}</a>}</div>}</>}
        {haupt?.length > 0 && ul(haupt.slice(0, n))}</section>}
      {auch.length > 0 && n >= haupt.length && <Abschnitt titel={t('uebungen.auch')}>{ul(auch.slice(0, n - haupt.length || SCHRITT))}</Abschnitt>}
      {treffer?.length > n && <button type="button" class="nebenknopf" ref={ende} onClick={() => setN(n + SCHRITT)}>{t('uebungen.mehr')}</button>}
      {treffer?.length > 0 && treffer.length <= n && filter.liste === 'alle' && filter.status === 'verfuegbar' && <p class="leise klein">{t('uebungen.ende')} <button type="button" class="textknopf" onClick={() => setFilter({ ...filter, status: 'alle' })}>{t('uebungen.ende_alle')}</button></p>}
    </div>
    {offen && <FilterBlatt filter={filter} setFilter={setFilter} b={b} orte={orte} anzahl={treffer ? treffer.length : null} zu={() => setOffen(false)} />}
  </Seite>
}

// ---- Eine Übung ----
const FELDER = ['name', 'voraussetzung', 'start', 'wechselkriterium']
/** Texte und Stufen für diese Installation ändern oder die Übung für alle ausblenden (nur Verwalter). */
function AnpassenBlatt({ id, d, neu, zu }) {
  const a = d.anpassung?.daten || {}
  const [werte, setWerte] = useState(() => Object.fromEntries([...FELDER, 'level', 'technik'].map(f => [f, a[f] ?? ''])))
  const [fehler, setFehler] = useState(null)
  const tun = async (fn, schliessen) => { setFehler(null); try { await fn(); neu(); schliessen(); melden(t('katalog.gespeichert')) } catch (e) { setFehler(e) } }
  const speichern = (schliessen) => {
    // Felder der Anpassung, die das Formular nicht zeigt (dos, donts, stufen, training …), bleiben erhalten.
    const daten = Object.fromEntries(Object.entries(a).filter(([f]) => !FELDER.includes(f) && f !== 'level' && f !== 'technik'))
    for (const f of FELDER) if (werte[f].trim()) daten[f] = werte[f].trim()
    for (const f of ['level', 'technik']) if (werte[f]) daten[f] = Number(werte[f])
    return tun(() => api('/katalog/anpassungen/' + id, { methode: 'PUT', daten: { daten } }), schliessen)
  }
  return <Blatt titel={t('katalog.anpassen')} zu={zu} fuss={d.konflikt ? undefined : (schliessen) => <button type="button" class="hauptknopf" onClick={() => speichern(schliessen)}>{t('katalog.speichern')}</button>}>
    {(schliessen) => <>
      <p class="leise">{t('katalog.anpassen_hinweis')}</p>
      <Meldung fehler={fehler} />
      {d.konflikt ? <Hinweis art="fehler">{t('katalog.konflikt_offen')} <a href="#katalog">{t('nav.katalog')}</a></Hinweis> : <>
        {FELDER.map(f => <label key={f} class="feld"><span>{t('katalog.feld.' + f)}</span>
          <textarea rows={f === 'name' ? 1 : 3} maxLength={f === 'name' ? 120 : 2000} placeholder={d.mitgeliefert?.[f] ?? d.uebung[f] ?? ''} value={werte[f]} onInput={e => setWerte({ ...werte, [f]: e.currentTarget.value })} /></label>)}
        <div class="felder">{['level', 'technik'].map(f => <Auswahl key={f} label={t('katalog.feld.' + f)} wert={String(werte[f])} setzen={v => setWerte({ ...werte, [f]: v })}
          optionen={[['', t('katalog.wie_mitgeliefert', { wert: (d.mitgeliefert ?? d.uebung)[f] ?? '–' })], ...[1, 2, 3, 4, 5].map(x => [String(x), String(x)])]} />)}</div></>}
      <div class="paar">
        <button type="button" class="nebenknopf" onClick={() => tun(() => api('/katalog/anpassungen/' + id, { methode: 'PUT', daten: { ausgeblendet: !d.ausgeblendet } }), schliessen)}>{t(d.ausgeblendet ? 'katalog.einblenden' : 'katalog.ausblenden')}</button>
        {d.anpassung && <button type="button" class="nebenknopf gefahr" onClick={async () => { if (await fragen({ titel: t('katalog.zuruecksetzen'), text: t('katalog.zuruecksetzen_frage'), ja: t('katalog.zuruecksetzen'), gefahr: true })) tun(() => api('/katalog/anpassungen/' + id, { methode: 'DELETE' }), schliessen) }}>{t('katalog.zuruecksetzen')}</button>}
      </div></>}
  </Blatt>
}

/** Quelle als Dank, nur wenn sie zu genau dieser Ausführung etwas Eigenes beigetragen hat (gemeinsam/quelle.js). */
function Einzelquelle({ u }) {
  const q = einzelquelle(u)
  if (!q) return null
  const werk = q.werk || q.anbieter
  return <section class="gruppe-eng" data-einzelquelle>
    <h3>{t('quelle.titel')}</h3>
    <p class="leise klein">{t('quelle.dank')}</p>
    <p>{q.url ? <a href={q.url} target="_blank" rel="noopener noreferrer">{werk}</a> : <strong>{werk}</strong>}
      {[q.urheber, q.ausgabe, q.url && q.werk ? q.anbieter : null].filter(Boolean).map(x => <span key={x}> · {x}</span>)}</p>
    {(q.stelle || q.seite || q.pdfSeite) && <p class="leise klein">{[q.stelle && t('quelle.stelle', { stelle: q.stelle }), q.seite && t('quelle.seite', { seite: q.seite }),
      q.pdfSeite && t('quelle.pdf_seite', { seite: q.pdfSeite })].filter(Boolean).join(' · ')}</p>}
  </section>
}

/** Orte mit ihren Geräten: „Keller: mit deinen Geräten möglich“; am einzigen Ort ohne Namen. */
function Orte({ id, d, ix, b }) {
  const namen = new Map((ix?.orte || []).map(o => [o.id, o.name]))
  const l = d.orte.length ? d.orte.map(o => ({ ort: namen.get(o.ort_id), status: o.status, fehlt: o.fehlt }))
    : (ix?.orte || []).map(o => ({ ort: o.name, status: ix.verfuegbar_je_ort?.[o.id]?.includes(id) ? 'verfuegbar' : (ix.nicht_gewaehlt || []).includes(id) ? 'nicht_gewaehlt' : 'nicht_verfuegbar', fehlt: [] }))
  return l.length > 0 && <dl class="kennzeilen" data-orte>{l.map((o, i) => <div key={i}><dt>{o.ort || t('uebung.verfuegbar')}</dt><dd>{t('status.' + o.status)}{o.fehlt?.length ? ': ' + o.fehlt.map(f => b?.funktionen[f] || f).join(', ') : ''}</dd></div>)}</dl>
}

const GRUPPEN = ['leichter', 'aehnlich', 'schwerer']
/** Der Weg zur nächsten Ausführung derselben Grundübung. */
/** Leichtere, ähnliche und schwerere Übungen; null, wenn es keine gibt oder die Übersicht noch lädt. */
function useVerwandte(id) {
  const u = useWert(uebersichtLesen), ix = useWert(indexLesen)
  const g = useMemo(() => { const x = u?.uebungen.find(y => y.id === id); return x && ix ? verwandte(x, u.uebungen, new Set(ix.verfuegbar)) : null }, [u, ix, id])
  return g && GRUPPEN.some(k => g[k].length) ? g : null
}
function Verwandte({ g, breit }) {
  return <Abschnitt titel={breit ? null : t('uebung.verwandte')} klasse={breit ? 'verwandte-breit' : undefined} data-verwandte>{GRUPPEN.map(k => g[k].length > 0 && <div key={k} class="gruppe-eng"><h3>{t('uebung.' + k)}</h3>
    <ul class="posten">{g[k].map(x => <li key={x.id} class="uebung-zeile"><a href={'#uebung/' + x.id}><span>{x.name}<small>{x.level ? <Stufenpunkte n={x.level} /> : null}{x.variante}</small></span><Symbol name="weiter" klasse="symbol-weiter" /></a></li>)}</ul></div>)}</Abschnitt>
}

export function Uebung({ id, ich }) {
  const { d, fehler, neu } = useUebung(id), b = useBegriffe(), ix = useWert(indexLesen), notiz = useNotiz(id), aus = useAusgeblendet(), favoriten = useFavoriten()
  const [phase, setPhase] = useState(null), [blatt, setBlatt] = useState(null), steuerung = useRef(null), breit = useBreit(), aehnlich = useVerwandte(id), reihe = useReihe('katalog', id)
  // Die Seite bleibt beim Wechsel der Übung stehen (main.jsx): Phase und Blatt gehören zur vorigen.
  useEffect(() => { setPhase(null); setBlatt(null) }, [id])
  const zurueck = history.state?.von || 'uebungen', zu = () => setBlatt(null)
  if (!d) return <Seite titel={t('uebung.details')} zurueck={zurueck}><Buehne><h1 class="ansage">{t(fehler && !ohneServer(fehler) ? 'uebung.fehlt' : 'uebung.details')}</h1></Buehne><div class="weiteres">
    {fehler?.status === 404 ? <p><a class="nebenknopf" href="#uebungen">{t('uebung.andere_suchen')}</a></p> : fehler ? <><Hinweis art={ohneServer(fehler) ? 'netz' : 'fehler'}>{ohneServer(fehler) ? t('uebung.nicht_da') : fehler.message}</Hinweis><p><button type="button" class="nebenknopf" onClick={neu}>{t('allgemein.nochmal')}</button></p></> : <p class="laden">{t('allgemein.laedt')}</p>}</div></Seite>
  const u = d.uebung, uid = u.id ?? id, name = u.name, muskel = (l) => (l || []).map(m => b?.muskeln[m] || m).join(', ')
  // Der Ablauf folgt der Animation nur, wenn sie die Phasen genau dieser Ausführung zeigt (Atmung derselben Katalog-ID).
  const folgt = !!d.animation && d.animation.atmung === uid
  const grundId = u.ordnung?.grund_id, grund = u.ordnung?.grunduebung, familieWeg = !!grundId && aus.has(grundId), weg = aus.has(uid) || familieWeg, board = boardAus(uid)
  const hinweis = weg && <Hinweis>{t(familieWeg ? 'einheiten.ausgeblendet.ist_familie' : 'einheiten.ausgeblendet.ist', { name: grund || grundId })} <button type="button" class="textknopf" onClick={async () => { await ausblendenSetzen(uid, false); if (grundId) await ausblendenSetzen(grundId, false) }}>{t('einheiten.ausgeblendet.einblenden')}</button></Hinweis>
  const ablauf = <Abschnitt titel={t('uebung.ablauf')}><Ablauf u={u} folgt={folgt} phase={phase} steuerung={steuerung} />
        {u.stufen?.length > 0 && <><h3>{t('uebung.stufen')}</h3><ol class="zahlen">{u.stufen.map((x, i) => <li key={i}>{x}</li>)}</ol></>}
        {u.wechselkriterium && <p class="leise">{u.wechselkriterium}</p>}</Abschnitt>
  // Direkt unter dem Ablauf: was als Wiederholung zählt und wann der Satz endet
  const imSatz = <ImSatz u={u} />
  const aufbau = <Aufbau u={u}><Orte id={uid} d={d} ix={ix} b={b} /></Aufbau>
  const muskelangaben = <><dl class="kennzeilen">
            <div><dt>{t('uebung.muskeln_primaer')}</dt><dd>{muskel(u.muskeln?.primaer) || '–'}</dd></div>
            {u.muskeln?.sekundaer?.length ? <div><dt>{t('uebung.muskeln_sekundaer')}</dt><dd>{muskel(u.muskeln.sekundaer)}</dd></div> : null}
            {u.seite && <div><dt>{t('uebung.ausfuehrung')}</dt><dd>{u.seite}</dd></div>}
            {grund && <div><dt>{t('uebung.grunduebung')}</dt><dd>{[grund, u.ordnung?.variante].filter(Boolean).join(' · ')}</dd></div>}
            <div><dt>{t('uebung.technik')}</dt><dd>{u.technik ? t('uebung.stufe_von', { n: u.technik }) : '–'}</dd></div>
          </dl>
          <Einzelquelle u={u} />
          <p class="leise klein">{id} · {t('uebung.katalogstand', { v: d.version ?? '–' })}</p></>
  const griffe = <Posten href="#hangboard" titel={t('hangboard.alle_griffe')} data-hangboard />
  const eigenes = <>
          <Posten tun={() => setBlatt(<UebungNotizBlatt id={uid} name={name} zu={zu} />)} titel={t('uebung.notiz')} zusatz={notiz || undefined} data-notiz />
          {!weg && <Posten tun={() => setBlatt(<AusblendenBlatt zeile={{ id: uid, name, grund_id: grundId, grunduebung: grund }} zu={zu} />)} titel={t('einheiten.ausgeblendet.fuer_mich')} data-fuer-mich />}
          {ich.rolle === 'admin' && !d.offline && <Posten tun={() => setBlatt(<AnpassenBlatt id={id} d={d} neu={neu} zu={zu} />)} titel={t('katalog.anpassen')} zusatz={t('mehr.nur_admin')} data-anpassen />}
  </>
  return <Seite titel={t('uebung.details')} fenster={name} zurueck={zurueck} rechts={<Stern id={uid} name={name} an={favoriten.has(uid)} />}>
    <Buehne>
      <h1 class={ansage(name)}>{name}</h1>
      <p class="leise uebung-kurz">{u.level ? <Stufenpunkte n={u.level} /> : null}<span>{fest(muskel(u.muskeln?.primaer))}</span></p>
      {d.animation && <Drei animation={d.animation} id={uid} phasen={u.phasen} beiPhase={setPhase} steuerung={steuerung} folgt={folgt} />}
      {board && <BoardZeichnung {...board} />}
    </Buehne>
    <TrainierenKnopf quelle="katalog" id={uid} name={name} ort_id={ortLesen()} texte={b?.auflagen} />
    {breit ? <Reiterseite kennung={uid} oben={hinweis} reiter={[
      ['ausfuehrung', t('uebung.reiter.ausfuehrung'), <div class="spalten spalten-text"><div>{ablauf}</div><div>{imSatz}<Achten u={u} /><Sicher u={u} /><ul class="posten">{eigenes}</ul></div></div>],
      ['aufbau', t('uebung.reiter.aufbau'), <div class="spalten spalten-text"><div>{aufbau}</div><div>{board && <ul class="posten">{griffe}</ul>}</div></div>],
      aehnlich && ['aehnlich', t('uebung.reiter.aehnlich'), <Verwandte g={aehnlich} breit />],
      reihe && ['verlauf', t('uebung.reiter.verlauf'), <div class="spalten spalten-text"><div><VerlaufInhalt r={reihe} /></div></div>],
      ['pruefung', t('uebung.reiter.pruefung'), <div class="spalten spalten-text"><div><Abschnitt titel={t('uebung.muskeln')}>{muskelangaben}</Abschnitt></div><div><Pruefangaben u={u} offen /></div></div>]
    ].filter(Boolean)} />
      : <div class="weiteres" data-uebung-seite={uid}>
        {hinweis}
        {ablauf}
        {imSatz}
        <Achten u={u} />
        {aufbau}
        <Sicher u={u} />
        {aehnlich && <Verwandte g={aehnlich} />}
        <div class="gruppe-eng">
          <MeinVerlauf quelle="katalog" uebungId={id} />
          <details><summary>{t('uebung.muskeln')}</summary><div class="auf-inhalt">{muskelangaben}</div></details>
          <Pruefangaben u={u} />
          <ul class="posten">{board && griffe}{eigenes}</ul>
        </div>
      </div>}
    {blatt}
  </Seite>
}
