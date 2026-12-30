// Teile der Übungsseite, die auch eigene Übungen und die laufende Einheit nutzen: 3D-Ansicht, Ablauf, Aufbau, Muskeln, „Jetzt
// trainieren“, Notiz und die Anleitung als Blatt.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { api, ohneServer } from './api.js'
import { t } from './sprache.js'
import { Eingabe, Hinweis, Symbol } from './teile.jsx'
import { uebungDaten } from './offline.js'
import { useZeilen } from './bestand.js'
import { useUebung } from './uebungsdaten.js'
import { alle } from './speicher.js'
import { Abschnitt, Blatt, Posten, fragen, melden, hinrollen, useEinmal } from './seite.jsx'
import { laufendeEinheit, einheitStarten, uebungDazu } from './einheit-daten.js'
import { laeuftNoch } from './einheit-stand.jsx'
import { wahlPruefen } from './tagespruefung.js'
import { favoritSetzen, notizSetzen, useNotiz } from './zustand.js'
import { eignungText } from './worte.js'
import { farbenAnwenden } from './farben.js'
import { BoardKasten } from './board.jsx'
import { boardAus } from '../../gemeinsam/board.js'
import { AUFBAU_KURZ, aufbauAus } from '../../gemeinsam/aufbau.js'

const KATALOG_ID = /^UEB-\d{6}(-A\d{2})?$/
const ATEMART = ['ein', 'aus', 'neutral']
const ruhig = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')
/**
 * 3D-Ansicht im Rahmen (/3d/). Die Animation zeigt die Atmung der Ausführung animation.atmung; deren Phasen gibt die
 * App mit (postMessage, nur gleicher Ursprung), damit angepasste Texte der Installation gelten. Ohne Netz kommen sie aus
 * dem Block auf dem Gerät; fehlen sie, zeigt die Ansicht den mitgelieferten Text.
 * Der Rahmen ist so hoch wie sein Inhalt (ks-hoehe), es gibt kein inneres Scrollen. Die Ansicht meldet die laufende
 * Phase (ks-phase, für den Ablauf) und Stellen zum Hinscrollen (ks-zeigen); springen() setzt die Animation auf eine Phase.
 * beiWechsel(Kennung): Ein anderer Griff ist gewählt; ohne diese Angabe wechselt die App auf die Seite jener Ausführung.
 */
export function Drei({ animation, id, phasen, beiPhase, beiWechsel, steuerung, folgt }) {
  const rahmen = useRef(null)
  const [hoehe, setHoehe] = useState(0), [stumm, setStumm] = useState(false), [versuch, setVersuch] = useState(0)
  const quelle = animation.atmung && KATALOG_ID.test(animation.atmung) ? animation.atmung : null
  useEffect(() => {
    let aus = false, texte = null
    const fenster = () => rahmen.current?.contentWindow
    /** Feste Wahl von Hell oder Dunkel auch für die Regeln der Ansicht; ihre gezeichneten Farben liest sie danach neu. */
    const farben = () => { try { if (farbenAnwenden(rahmen.current.contentDocument)) fenster().dispatchEvent(new Event('ks-farben')) } catch { /* noch keine Seite im Rahmen */ } }
    const senden = () => { const w = fenster(); if (w && texte) w.postMessage({ art: 'ks-atmung', katalog: quelle, phasen: texte }, location.origin) }
    const hoeren = (e) => {
      if (e.origin !== location.origin || !e.source || e.source !== fenster()) return
      const d = e.data
      if (!d || typeof d.art !== 'string') return
      if (d.art === 'ks-hoehe' && Number.isFinite(d.hoehe)) {
        setHoehe(Math.min(20000, Math.max(200, Math.round(d.hoehe))))
        if (!fensterGemeldet) { farben(); fensterMelden() }
      } else if (d.art === 'ks-phase') beiPhase?.(quelle && d.katalog === quelle && Number.isInteger(d.nr) ? { nr: d.nr, art: ATEMART.includes(d.art_atmung) ? d.art_atmung : null } : null)
      else if (d.art === 'ks-uebung' && folgt && KATALOG_ID.test(d.katalog || '') && d.katalog !== id) {
        // Griffwechsel in der Ansicht: auf die Seite dieser Ausführung wechseln, ohne nach oben zu scrollen und ohne eigenen Schritt im
        // Verlauf; „Zurück“ führt so gleich zur Liste, an dieselbe Stelle.
        if (beiWechsel) return beiWechsel(d.katalog)
        history.replaceState({ ...history.state, ohneScroll: true }, '', '#uebung/' + d.katalog)
        dispatchEvent(new HashChangeEvent('hashchange'))
      }
      else if (d.art === 'ks-zeigen' && Number.isFinite(d.y)) hinrollen(rahmen.current, d.y, ruhig())
      else if (d.art === 'ks-bereit' && quelle && d.katalog === quelle) senden()
    }
    addEventListener('message', hoeren)
    // Fensterhöhe an die Ansicht: sie begrenzt damit die Szene (der Rahmen selbst ist so hoch wie sein Inhalt). Gemeldet beim
    // Laden, bei der ersten Höhe aus der Ansicht und bei jeder Größenänderung.
    let fensterGemeldet = false
    const fensterMelden = () => { const w = fenster(); if (w) { fensterGemeldet = true; w.postMessage({ art: 'ks-fenster', hoehe: innerHeight }, location.origin) } }
    const r = rahmen.current
    const geladen = () => { farben(); fensterMelden() }
    r?.addEventListener('load', geladen)
    addEventListener('resize', fensterMelden)
    if (steuerung) steuerung.current = {
      // Tipp auf eine Phase im Ablauf: Animation dort anhalten und, falls nötig, zur Szene scrollen.
      springen(nr) {
        const w = fenster()
        if (!w || !quelle) return
        w.postMessage({ art: 'ks-springen', katalog: quelle, nr }, location.origin)
        const lage = rahmen.current.getBoundingClientRect()
        if (lage.top < 0 || lage.top > innerHeight * 0.5) hinrollen(rahmen.current, 0, ruhig())
      }
    }
    if (quelle) {
      const holen = quelle === id ? Promise.resolve(phasen)
        : api('/katalog/uebungen/' + encodeURIComponent(quelle)).then(d => d.uebung?.phasen)
          .catch(async e => (ohneServer(e) ? (await uebungDaten(quelle).catch(() => null))?.daten?.phasen : null))
      holen.then(p => {
        if (aus || !Array.isArray(p)) return
        texte = p.map(x => ({ nr: x.nr, phase: x.phase, atmung: x.atmung }))
        senden()
      }).catch(() => {})
    }
    return () => { aus = true; removeEventListener('message', hoeren); removeEventListener('resize', fensterMelden); r?.removeEventListener('load', geladen); if (steuerung) steuerung.current = null }
  }, [quelle, id, phasen, folgt])
  /** Steht die Ansicht schon im Rahmen? Nicht vor dem ersten Laden und nicht bei einer Fehlerseite des Browsers. */
  const imRahmen = () => { try { return rahmen.current.contentWindow.location.pathname.startsWith('/3d/') } catch { return false } }
  const adresse = '/3d/index.html#uebung=' + encodeURIComponent(animation.id) + (quelle ? '&katalog=' + quelle : '')
  // Ein anderer Griff wechselt im geladenen Rahmen nur den Anker, ohne Eintrag im Verlauf: Mit einem neuen src legt Chromium einen an,
  // und „Zurück“ käme von der Übung nicht mehr weg.
  useLayoutEffect(() => {
    if (imRahmen()) rahmen.current.contentWindow.location.replace(adresse); else rahmen.current.src = adresse
  }, [adresse])
  // Meldet die Ansicht keine Höhe, fehlen ihre Dateien (ohne Netz noch nie geladen) oder der Server antwortet nicht: Das steht dann da,
  // statt einer leeren Fläche. Kommt sie doch noch, verschwindet der Hinweis.
  useEffect(() => {
    if (hoehe) return setStumm(false)
    const z = setTimeout(() => setStumm(true), navigator.onLine === false ? 5000 : 20000)
    return () => clearTimeout(z)
  }, [!!hoehe, versuch])
  const nochmal = () => { setStumm(false); setVersuch(versuch + 1); if (imRahmen()) rahmen.current.contentWindow.location.reload(); else rahmen.current.src = adresse }
  return <section class="drei">
    {(id === 'UEB-000593' || id === 'UEB-000998') && <p class="klein">{t('uebung.3d_aufstehen')}</p>}
    {id === 'UEB-001289' && <p class="klein">{t('uebung.3d_wandhandstand')}</p>}
    {id === 'UEB-000268' && <p class="klein">{t('uebung.3d_crosstrainer')}</p>}
    {id === 'UEB-001290' && <p class="klein">{t('uebung.3d_handstand_gehen')}</p>}
    {id === 'UEB-001286' && <p class="klein">{t('uebung.3d_froschstuetz')}</p>}
    {id === 'UEB-001282' && <p class="klein">{t('uebung.3d_handstand_graetsche')}</p>}
    {id === 'UEB-001084' && <p class="klein">{t('uebung.3d_parallettes_tief')}</p>}
    {id === 'UEB-001014-A01' && <p class="klein">{t('uebung.3d_ringstuetz')}</p>}
    {!animation.genau && <p class="leise klein">{t('uebung.3d_beispiel')}</p>}
    {stumm && <div class="drei-stumm" role="status"><p>{t(navigator.onLine === false ? 'uebung.3d_ohne_netz' : 'uebung.3d_laedt_nicht')}</p><button type="button" class="nebenknopf" onClick={nochmal}>{t('allgemein.nochmal')}</button></div>}
    <iframe ref={rahmen} title={t('uebung.3d_titel')} loading="lazy" referrerpolicy="same-origin" allow="fullscreen"
      style={hoehe ? { height: hoehe + 'px' } : undefined} class={hoehe ? 'bereit' : stumm ? 'stumm' : undefined} />
  </section>
}

/** Ablauf in Phasen; folgt: Die Animation zeigt genau diese Ausführung, dann läuft die Phase mit und ein Tipp springt hin. */
export function Ablauf({ u, folgt = false, phase, steuerung }) {
  return <>
    {u.start && <p>{u.start}</p>}
    {u.phasen?.length > 0 && <ol class="schritte">{u.phasen.map(p => {
      const jetzt = folgt && phase?.nr === p.nr
      const inhalt = <><span class="nr" aria-hidden="true">{p.nr}</span><span class="text"><strong>{p.phase}</strong>{p.bewegung ? ' · ' + p.bewegung : ''}
        {(p.atmung || p.tempo) && <small>{p.atmung && t('uebung.atmung') + ' ' + p.atmung}{p.atmung && p.tempo ? ' · ' : ''}{p.tempo}</small>}</span></>
      return <li key={p.nr} class={jetzt ? 'jetzt' : undefined} data-art={jetzt ? phase.art || undefined : undefined} aria-current={jetzt ? 'step' : undefined}>
        {folgt ? <button type="button" class="schritt" onClick={() => steuerung.current?.springen(p.nr)} title={t('uebung.springen', { nr: p.nr, phase: p.phase })}>{inhalt}</button> : <div class="schritt">{inhalt}</div>}</li>
    })}</ol>}
  </>
}
const Punkte = ({ liste }) => <ul class="punkte">{liste.map((x, i) => <li key={i}>{x}</li>)}</ul>
/** „Darauf achten“ und „Vermeiden“. */
export const Achten = ({ u }) => <>
  {u.dos?.length > 0 && <Abschnitt titel={t('uebung.dos')}><Punkte liste={u.dos} /></Abschnitt>}
  {u.donts?.length > 0 && <Abschnitt titel={t('uebung.donts')}><Punkte liste={u.donts} /></Abschnitt>}
</>

// ---- Aufbau ----
/** Aufbau aus dem Block auf dem Gerät oder aus den vollen Daten des Servers. */
export const aufbauVon = (u) => (u?.aufbau !== undefined ? u.aufbau : aufbauAus(u?.umgebung))
const bankText = (b) => [t('aufbau.stufe', { n: b.stufe }), b.lehne !== null && t('aufbau.lehne', { n: b.lehne }), b.sitz ? t('aufbau.sitz', { n: b.sitz }) : '', b.curlpult && t('aufbau.curlpult')].filter(Boolean).join(', ')
/** Eine Zeile für die laufende Einheit: „Bank Stufe 3 · Kabelzug unten · eng“; leer ohne Angaben. */
export const aufbauKurz = (a) => (a ? [a.bank && t('aufbau.bank') + ' ' + t('aufbau.stufe', { n: a.bank.stufe }), ...a.angaben.filter(([k]) => AUFBAU_KURZ.includes(k)).map(([, w]) => w)].filter(Boolean).join(' · ') : '')
/** „Das brauchst du“: Bank, Station, Griff, Band, Höhe und was vor dem ersten Satz sonst zu richten ist. */
export function Aufbau({ u, children }) {
  const a = aufbauVon(u), platz = u.umgebung?.platz
  const zeilen = a ? [...(a.bank ? [['bank', bankText(a.bank)]] : []), ...a.angaben] : []
  if (!zeilen.length && !a?.text && !platz && !u.voraussetzung && !children) return null
  return <Abschnitt titel={t('aufbau.titel')} data-aufbau>
    {u.id === 'UEB-001014-A01' && <Hinweis>{t('aufbau.ringe_gesperrt')}</Hinweis>}
    {(zeilen.length > 0 || platz) && <dl class="kennzeilen">{(platz ? [...zeilen, ['platz', platz]] : zeilen).map(([k, w]) => <div key={k} class={String(w).length > 42 ? 'kenn-lang' : undefined}><dt>{t('aufbau.' + k)}</dt><dd>{w}</dd></div>)}</dl>}
    {a?.text && <p>{a.text}</p>}
    {u.voraussetzung && <p class="leise">{u.voraussetzung}</p>}
    {children}
  </Abschnitt>
}

/** Stern im Kopf oder in einer Zeile. */
export const Stern = ({ id, name, an }) => <button type="button" class="tippfeld stern" aria-pressed={an} aria-label={t('uebungen.favorit', { name })} onClick={() => favoritSetzen(id, !an)}><Symbol name="stern" /></button>

/** Eigene Notiz zu einer Übung; sie gehört zur Übung, nicht zur Einheit. */
export function UebungNotizBlatt({ id, name, zu }) {
  const text = useNotiz(id)
  return <Blatt titel={t('uebung.notiz')} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" onClick={schliessen}>{t('allgemein.fertig')}</button>}>
    <p class="leise">{name}</p>
    <label class="feld"><span class="nur-vorleser">{t('uebung.notiz')}</span><Eingabe mehrzeilig rows={4} maxLength={500} name="uebung-notiz" wert={text} placeholder={t('uebung.notiz_platz')} uebernehmen={neu => { if (neu.trim() !== text) notizSetzen(id, neu) }} /></label>
    <p class="leise klein">{t('uebung.notiz_text')}</p>
  </Blatt>
}

/** Direkt mit dieser Übung trainieren oder sie der laufenden Einheit anhängen; vorher dieselbe Tagesprüfung wie beim Coach. */
export function TrainierenKnopf({ quelle, id, name, ort_id = null, texte }) {
  const einheiten = useZeilen('einheit'), laufend = einheiten?.find(laeuftNoch), dabei = useZeilen('einheit_uebung')
  const drin = !!laufend && !!dabei?.some(u => u.daten.einheit_id === laufend.id && u.daten.uebung_id === id)
  const [fehler, setFehler] = useState(null), [tun, beschaeftigt] = useEinmal()
  const los = () => tun(async () => {
    setFehler(null)
    const einheit = await laufendeEinheit(), x = { uebung_quelle: quelle, uebung_id: id, name }
    const da = einheit ? (await alle('einheit_uebung')).filter(u => u.daten.einheit_id === einheit.id) : []
    if (da.some(u => u.daten.uebung_id === id)) { location.hash = '#einheit/' + einheit.id; return }
    const p = await wahlPruefen(x, { einheit, andere: da.filter(u => u.daten.uebung_quelle === 'katalog').map(u => u.daten.uebung_id), ort_id: einheit?.daten.ort_id ?? ort_id })
    if (!p.ok) return setFehler(t('einheiten.start.gesperrt') + ' ' + p.text)
    if (p.hinweise.length && !(await fragen({ titel: t('uebung.trotzdem'), text: p.hinweise.map(h => eignungText(h, texte)).join(' '), ja: t('uebung.trotzdem_ja') }))) return
    if (!einheit) { await einheitStarten({ dazu: [{ ...x, soll: p.soll }], ort_id, name }); return }
    await uebungDazu(einheit.id, { ...x, soll: p.soll })
    location.hash = '#einheit/' + einheit.id
    melden(t('einheit.dazugekommen', { name }))
  })
  return <div class="daumen">
    {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
    <button type="button" class="hauptknopf" data-trainieren aria-busy={beschaeftigt || undefined} onClick={los}>{t(drin ? 'uebung.zur_einheit' : laufend ? 'uebung.dazu' : 'uebung.trainieren')}</button>
  </div>
}

/** Die Anleitung als Blatt über der laufenden Einheit: Ablauf und Aufbau sofort, die 3D-Ansicht erst auf Tipp. Ein anderer Griff darin zeigt dessen Anleitung. */
export const ImSatz = ({ u }) => (u.dosierung?.hinweis ? <Abschnitt titel={t(u.dosierung.messgroesse === 'dauer_min' ? 'uebung.tempo' : 'uebung.satz')}><p data-hinweis-dosis>{u.dosierung.hinweis}</p></Abschnitt> : null)
export function AnleitungBlatt({ id: geplant, name, zu }) {
  const [id, setId] = useState(geplant), { d, fehler } = useUebung(id, true)
  const [drei, setDrei] = useState(false), [phase, setPhase] = useState(null), steuerung = useRef(null)
  const u = d?.uebung, folgt = drei && !!d?.animation && d.animation.atmung === (u.id ?? id)
  return <Blatt titel={u?.name || name} zu={zu} klasse="blatt-voll">
    {!d && !fehler && <p class="laden" role="status">{t('allgemein.laedt')}</p>}
    {!d && fehler && <Hinweis art={ohneServer(fehler) ? 'netz' : 'fehler'}>{ohneServer(fehler) ? t('uebung.nicht_da') : fehler.message}</Hinweis>}
    {u && <>
      {d.animation && (drei ? <Drei animation={d.animation} id={u.id ?? id} phasen={u.phasen} beiPhase={setPhase} beiWechsel={setId} steuerung={steuerung} folgt={folgt} />
        : <button type="button" class="nebenknopf" data-drei onClick={() => setDrei(true)}>{t('uebung.3d_zeigen')}</button>)}
      {boardAus(id) && <BoardKasten {...boardAus(id)} />}
      <Abschnitt titel={t('uebung.ablauf')}><Ablauf u={u} folgt={folgt} phase={phase} steuerung={steuerung} /></Abschnitt>
      <Aufbau u={u} />
      <ImSatz u={u} />
      <Achten u={u} />
      {u.sicherheit?.abbruch && <Abschnitt titel={t('uebung.sicherheit')}><p>{u.sicherheit.abbruch}</p></Abschnitt>}
      <ul class="posten"><Posten href={'#uebung/' + id} titel={t('uebung.ganze_seite')} /></ul>
    </>}
  </Blatt>
}
