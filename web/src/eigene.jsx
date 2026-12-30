// Eigene Übungen (Anforderung A9): anlegen und ändern auch ohne Netz (Tabelle eigene_uebung im Abgleich), dem Admin zur
// Freigabe schicken, Einzelansicht ohne Animation mit eigenem Verlauf; für Admins die Prüfung (freigeben, mit Begründung
// ablehnen, dabei Felder ändern) mit Protokoll. Freigegebene Übungen anderer Personen kommen aus dem Offline-Index.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { api, ohneServer } from './api.js'
import { t } from './sprache.js'
import { Auswahl, Eingabe, Feld, Hinweis, Meldung } from './teile.jsx'
import { speichern, standVon, ueberholt, uuid7 } from './speicher.js'
import { begriffeLesen, vorbereiten } from './offline.js'
import { abgleichen } from './abgleich.js'
import { useEigene, useWert, useZeilen } from './bestand.js'
import { useBegriffe } from './uebungsdaten.js'
import { Abschnitt, Blatt, Buehne, Posten, Seite, Stufenpunkte, ansage, fest, fragen, melden, useAbgleich, useEinmal, zahlAus } from './seite.jsx'
import { entwurfLesen, entwurfSetzen } from './entwurf.js'
import { useFavoriten, useNotiz } from './zustand.js'
import { anzahl, datumText, sollText, uhrText, tagVon } from './worte.js'
import { Ablauf, Achten, Aufbau, Stern, TrainierenKnopf, UebungNotizBlatt } from './uebung-teile.jsx'
import { MeinVerlauf } from './auswertung.jsx'
import { ARTEN, SEITEN, ORTE, eigeneFuerApp } from '../../gemeinsam/coach/eigene.js'
import { FUNKTIONEN } from '../../gemeinsam/coach/geraete.js'
import { MUSKEL_BEREICH } from '../../gemeinsam/coach/katalog.js'
import SPRACHEN from 'ks:sprachen'

/** Sprachen, in denen die App Texte anbietet (eine Sprachdatei je Sprache); eine eigene Übung trägt eine davon (Voreinstellung de). */
const TEXTSPRACHEN = Object.keys(SPRACHEN)
const spracheName = (c) => (t('sprache.name.' + c) === 'sprache.name.' + c ? c : t('sprache.name.' + c))
const LEER = { name: '', muskeln_primaer: [], muskeln_sekundaer: [], funktionen: [], orte: [], daten: { art: 'kraft', seite: 'beidseitig', sprache: 'de' } }
const FELDER = ['name', 'daten', 'muskeln_primaer', 'muskeln_sekundaer', 'funktionen', 'orte']
/** Die Felder des Formulars; Status, Begründung und Prüfzeiten gehören nicht dazu. */
const felder = (x) => structuredClone(Object.fromEntries(FELDER.map(k => [k, x[k] ?? structuredClone(LEER[k])])))
const PHASEN_MAX = 12, TEXTFELDER = ['voraussetzung', 'start', 'wechselkriterium', 'abbruch', 'platz']
const GERAETEBEREICHE = [...new Set(Object.values(FUNKTIONEN).map(f => f.bereich))]
const geraeteText = (l) => (l.length ? l.map(f => FUNKTIONEN[f]?.name || f).join(', ') : t('eigene.ohne_geraet'))
const zeilenAus = (text) => text.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 20).map(s => s.slice(0, 500))
const zeitText = (z) => datumText(tagVon(z)) + ', ' + uhrText(z)

// ---- Formular: eine Zeile je Thema, jede öffnet ein Blatt ----
/**
 * Formular aller Felder (Besitzer und Admin). w: Felder wie in eigene_uebung; setzen((alt) => neu), damit mehrere Felder, die beim
 * Schließen eines Blatts zugleich übernehmen, einander nicht überschreiben. Ergebnis: {liste, blatt} für die Seite.
 */
// Bis der lokale Katalog gelesen ist, zeigt der Entwurf keine internen Muskelkennungen.
// Fehlt der Katalog, bleibt das Formular auch offline bedienbar.
const formularBegriffe = async () => (await begriffeLesen().catch(() => null)) || { muskeln: {} }
formularBegriffe.sofort = begriffeLesen.sofort

function useFormular(w, setzen, gesperrt) {
  const b = useWert(formularBegriffe), [thema, setThema] = useState(null), d = w.daten, neuePhase = useRef(false)
  // Eine eben angelegte Phase bekommt den Cursor.
  useEffect(() => { if (neuePhase.current) { neuePhase.current = false; document.querySelector(`dialog[open] [data-phase="${(d.phasen || []).length - 1}"] input`)?.focus() } }, [d.phasen?.length])
  const setD = (k, v) => setzen(alt => {
    const n = { ...alt.daten }, x = typeof v === 'function' ? v(n[k]) : v
    if (x === null || x === undefined || x === '' || (Array.isArray(x) && !x.length)) delete n[k]; else n[k] = x
    return { ...alt, daten: n }
  })
  const umschalten = (k, x, an, max) => setzen(alt => ({ ...alt, [k]: an ? [...new Set([...alt[k], x])].slice(0, max) : alt[k].filter(y => y !== x) }))
  // Nach Körperbereich geordnet, jeder Muskel einmal; der Fachname in Klammern bleibt weg, er steht in der Übung.
  const muskeln = useMemo(() => {
    const frei = new Map(Object.entries(b?.muskeln || {}).map(([m, name]) => [m, name.replace(/ \([^)]*\)$/, '')]))
    const nimm = (l) => l.filter(m => frei.has(m)).map(m => { const x = [m, frei.get(m)]; frei.delete(m); return x })
    return [...Object.entries(MUSKEL_BEREICH).map(([r, l]) => [t('coach.bereich.' + r), nimm(l)]), [t('eigene.muskeln_weitere'), nimm([...frei.keys()])]].filter(x => x[1].length)
  }, [b])
  const namen = (l) => l.map(m => b?.muskeln[m] || m).join(', '), noch = t('eigene.noch_leer')
  const phasen = d.phasen || [], training = d.training || {}, orte = w.orte.length ? w.orte : ORTE
  const text = (k, max, rows = 3) => <Feld label={t('eigene.feld.' + k)} mehrzeilig rows={rows} maxLength={max} name={k} wert={d[k] || ''} uebernehmen={x => { setD(k, x.trim() ? x : null) }} />
  const liste = (k) => <Feld label={t('eigene.feld.' + k)} mehrzeilig rows={4} name={k} wert={(d[k] || []).join('\n')} placeholder={t('eigene.eine_je_zeile')} uebernehmen={x => { setD(k, zeilenAus(x)) }} />
  const phase = (i, k, x) => setD('phasen', (alt) => (alt || []).map((p, j) => { if (j !== i) return p; const n = { ...p }; if (x.trim()) n[k] = x; else if (k === 'phase') n[k] = ''; else delete n[k]; return n }))
  const umfang = (k, x) => setD('training', (alt) => { const n = { ...(alt || {}) }; if (x === null || x === '') delete n[k]; else n[k] = x; return Object.keys(n).length ? n : null })
  const zahl = (k, max) => { const min = k === 'saetze' ? 1 : 0; return <Feld key={k} label={t('eigene.training.' + k)} inputMode="numeric" autoComplete="off" maxLength={4} name={k} wert={training[k]}
    uebernehmen={x => { const n = zahlAus(x), v = n === null ? null : Math.min(max, Math.max(min, Math.round(n))); umfang(k, v); return v === null ? '' : String(v) }} /> }
  const muskelwahl = (k) => <Abschnitt titel={t('eigene.feld.' + k)} data-muskeln={k}>
    {!muskeln.length && <p class="leise">{t('training.katalog_fehlt')}</p>}
    {muskeln.map(([bereich, l]) => <div key={bereich} class="unter-gruppe" role="group" aria-label={bereich}><h3>{bereich}</h3>
      <div class="chips">{l.map(([m, name]) => <label key={m}><input type="checkbox" name={k} value={m} checked={w[k].includes(m)} onChange={e => umschalten(k, m, e.currentTarget.checked, 20)} /><span>{name}</span></label>)}</div></div>)}</Abschnitt>
  const THEMEN = {
    muskeln: [namen(w.muskeln_primaer) || t('eigene.muskeln_offen'), () => <><p class="leise">{t('eigene.muskeln_hinweis')}</p>{muskelwahl('muskeln_primaer')}{muskelwahl('muskeln_sekundaer')}</>],
    geraete: [[geraeteText(w.funktionen), w.orte.length === 1 && t('eigene.nur.' + w.orte[0])].filter(Boolean).join(' · '), () => <>
      <p class="leise">{t('eigene.geraete_hinweis')}</p>
      {GERAETEBEREICHE.map(g => <Abschnitt key={g} titel={t('bereich.' + g)}><div class="chips">{Object.entries(FUNKTIONEN).filter(([, f]) => f.bereich === g).map(([k, f]) => <label key={k}><input type="checkbox" name="funktion" value={k} checked={w.funktionen.includes(k)}
        onChange={e => umschalten('funktionen', k, e.currentTarget.checked, 10)} /><span>{f.name}</span></label>)}</div></Abschnitt>)}
      <Abschnitt titel={t('eigene.wo')}><div class="chips">{ORTE.map(o => <label key={o}><input type="checkbox" name="ort" value={o} checked={orte.includes(o)} disabled={orte.length === 1 && orte[0] === o}
        onChange={e => { const an = e.currentTarget.checked; setzen(alt => { const jetzt = alt.orte.length ? alt.orte : ORTE, n = an ? ORTE.filter(x => x === o || jetzt.includes(x)) : jetzt.filter(x => x !== o); return { ...alt, orte: n.length === ORTE.length ? [] : n } }) }} /><span>{t('eigene.ort.' + o)}</span></label>)}</div></Abschnitt></>],
    art: [[t('eigene.art.' + (d.art || 'kraft')), t('eigene.seite.' + (d.seite || 'beidseitig')), d.level && t('uebung.stufe') + ' ' + d.level].filter(Boolean).join(' · '), () => <div class="felder">
      <Auswahl label={t('eigene.feld.art')} name="art" wert={d.art || 'kraft'} setzen={x => setD('art', x)} optionen={Object.keys(ARTEN).map(a => [a, t('eigene.art.' + a)])} />
      <Auswahl label={t('eigene.feld.seite')} name="seite" wert={d.seite || 'beidseitig'} setzen={x => setD('seite', x)} optionen={Object.keys(SEITEN).map(a => [a, t('eigene.seite.' + a)])} />
      {['level', 'technik'].map(k => <Auswahl key={k} label={t('eigene.feld.' + k)} name={k} wert={d[k] ?? ''} setzen={x => setD(k, x ? Number(x) : null)} optionen={[['', t('eigene.offen')], ...[1, 2, 3, 4, 5].map(n => [n, String(n)])]} />)}
      <Auswahl label={t('eigene.feld.sprache')} name="sprache" wert={d.sprache || 'de'} setzen={x => setD('sprache', x)} optionen={[...new Set([...TEXTSPRACHEN, d.sprache || 'de'])].map(c => [c, spracheName(c)])} /></div>],
    ablauf: [phasen.length ? anzahl('eigene.phasen', phasen.length) : d.start ? t('eigene.feld.start') : noch, () => <>
      <p class="leise">{t('eigene.ohne_animation')}</p>
      {text('start', 2000)}
      {phasen.map((p, i) => <Abschnitt key={i} titel={t('eigene.phase.nr', { nr: i + 1 })} data-phase={i}>
        <label class="feld"><span>{t('eigene.phase.phase')}</span><Eingabe name="phase" maxLength={80} wert={p.phase || ''} placeholder={t('eigene.phase.phase_platz')} uebernehmen={x => { phase(i, 'phase', x) }} /></label>
        <Feld label={t('eigene.phase.bewegung')} name="bewegung" mehrzeilig rows={2} maxLength={500} wert={p.bewegung || ''} uebernehmen={x => { phase(i, 'bewegung', x) }} />
        <div class="felder"><Feld label={t('eigene.phase.atmung')} name="atmung" maxLength={200} wert={p.atmung || ''} placeholder={t('eigene.phase.atmung_platz')} uebernehmen={x => { phase(i, 'atmung', x) }} />
          <Feld label={t('eigene.phase.tempo')} name="tempo" maxLength={80} wert={p.tempo || ''} uebernehmen={x => { phase(i, 'tempo', x) }} /></div>
        {!gesperrt && <p><button type="button" class="textknopf" onClick={() => setD('phasen', (alt) => (alt || []).filter((_, j) => j !== i).map((x, j) => ({ ...x, nr: j + 1 })))}>{t('eigene.phase.weg')}</button></p>}</Abschnitt>)}
      {!gesperrt && phasen.length < PHASEN_MAX && <button type="button" class="nebenknopf" data-phase-neu onClick={() => { neuePhase.current = true; setD('phasen', (alt) => [...(alt || []), { nr: (alt || []).length + 1, phase: '' }]) }}>{t('eigene.phase.neu')}</button>}</>],
    hinweise: [['dos', 'donts', 'stufen'].filter(k => d[k]?.length).map(k => t('eigene.feld.' + k)).join(', ') || noch, () => <>{liste('dos')}{liste('donts')}{liste('stufen')}{text('wechselkriterium', 2000, 2)}</>],
    sicherheit: [['voraussetzung', 'abbruch', 'platz'].filter(k => d[k]).map(k => t('eigene.feld.' + k)).join(', ') || noch, () => <>{text('voraussetzung', 1000)}{text('abbruch', 1000)}{text('platz', 500, 2)}</>],
    umfang: [sollText(training) || noch, () => <><div class="felder">{zahl('saetze', 20)}{zahl('wiederholungen', 1000)}{zahl('dauer_s', 3600)}{zahl('pause_s', 3600)}</div>
      <Feld label={t('eigene.training.hinweis')} mehrzeilig rows={2} maxLength={500} wert={training.hinweis || ''} uebernehmen={x => { umfang('hinweis', x.trim() ? x : null) }} /></>]
  }
  return {
    liste: !b && w.muskeln_primaer.length ? <p class="leise" role="status">{t('allgemein.laedt')}</p> : <ul class="posten">{Object.entries(THEMEN).map(([k, [zusatz]]) => <Posten key={k} data-thema={k} tun={() => setThema(k)} titel={t('eigene.thema.' + k)} zusatz={fest(zusatz)} />)}</ul>,
    blatt: thema && <Blatt key={thema} titel={t('eigene.thema.' + thema)} zu={() => setThema(null)} fuss={(schliessen) => <button type="button" class="hauptknopf" onClick={schliessen}>{t('allgemein.fertig')}</button>}>
      <fieldset class="formular" disabled={gesperrt}><legend class="nur-vorleser">{t('eigene.thema.' + thema)}</legend>{THEMEN[thema][1]()}</fieldset></Blatt>
  }
}

/** Felder, die nur der Server setzt (Begründung, Zeiten); die App behält sie bis zur Antwort, der Server ignoriert sie. */
const lesefelder = (zeile) => (zeile ? { begruendung: zeile.daten.begruendung ?? null, eingereicht_am: zeile.daten.eingereicht_am ?? null, geprueft_am: zeile.daten.geprueft_am ?? null } : {})
/** Felder vor dem Speichern bereinigen: ganz leere Phasen weg (eine ohne Namen, aber mit Inhalt bekommt ihre Nummer), Namen kürzen. */
function bereinigt(w) {
  const d = { ...w.daten }
  const phasen = (d.phasen || []).filter(p => ['phase', 'bewegung', 'atmung', 'tempo'].some(k => p[k]?.trim())).map((p, i) => ({ ...p, nr: i + 1, phase: (p.phase?.trim() || t('eigene.phase.nr', { nr: i + 1 })).slice(0, 80) }))
  if (phasen.length) d.phasen = phasen; else delete d.phasen
  for (const k of TEXTFELDER) if (typeof d[k] === 'string' && !d[k].trim()) delete d[k]
  return { ...felder(w), name: w.name.trim().slice(0, 120), daten: d }
}
/** Nach dem Speichern: abgleichen und (mit Netz) den Index neu holen, damit Bewertung und Liste stimmen. */
const nachSpeichern = () => { if (navigator.onLine !== false) abgleichen().then(() => vorbereiten()).catch(() => {}) }
const statusText = (s) => t('eigene.status.' + s)

// ---- Anlegen und ändern ----
/** Seite #eigene/neu und #eigene/<id>/bearbeiten: Das Formular entsteht erst, wenn die Zeile da ist (nach einer neuen Anmeldung kommt sie mit dem Abgleich). */
export function EigeneBearbeiten({ id }) {
  const meine = useZeilen('eigene_uebung'), neu = id === 'neu', zeile = meine?.find(z => z.id === id), ab = useAbgleich()
  if (neu || zeile) return <Editor key={id} id={id} neu={neu} zeile={zeile} />
  return <Unbekannt laedt={!meine || !(ab.zuletzt || ab.ohneNetz)} />
}
/** netz: Sie liegt nicht auf dem Gerät, und der Server antwortet nicht; ob es sie gibt, ist offen. */
const Unbekannt = ({ laedt, netz }) => <Seite titel={t('eigene.titel')} zurueck="eigene"><Buehne><h1 class="ansage">{t(laedt ? 'allgemein.laedt' : netz ? 'uebung.details' : 'uebung.fehlt')}</h1></Buehne>
  <div class="weiteres">{netz ? <Hinweis art="netz">{t('uebung.nicht_da')}</Hinweis> : !laedt && <p class="leise">{t('eigene.unbekannt')}</p>}</div></Seite>

/**
 * Stand, auf dem das Formular aufbaut: Ändert ein anderes Gerät die Übung inzwischen, legt der Server dessen Fassung als Konflikt ab,
 * statt sie still zu überschreiben. Entscheidet ein Admin inzwischen (neue Prüfzeit), wird nicht mehr mit dem alten Formular gesichert.
 */
const standMitPruefung = (z) => ({ ...standVon(z), geprueft: z.daten.geprueft_am ?? null })
function Editor({ id, neu, zeile }) {
  const gesichert = () => (zeile ? felder(zeile.daten) : structuredClone(LEER))
  const [w, setW] = useState(() => entwurfLesen('eigene', id)?.w || gesichert())
  const [basis, setBasis] = useState(() => entwurfLesen('eigene', id)?.basis || (zeile ? standMitPruefung(zeile) : null))
  const [alt, setAlt] = useState(() => JSON.stringify(entwurfLesen('eigene', id)?.alt || gesichert()))
  const [fehler, setFehler] = useState(null), [tun, laeuft] = useEinmal()
  const status = zeile?.daten.status || 'privat', veraltet = !!basis && !!zeile?.daten.geprueft_am && zeile.daten.geprueft_am !== basis.geprueft
  const gesperrt = status === 'freigegeben' || veraltet, offen = !gesperrt && JSON.stringify(w) !== alt
  useEffect(() => { entwurfSetzen('eigene', id, offen ? { w, basis, alt: JSON.parse(alt) } : null) }, [w, offen])
  const setzen = (fn) => { setFehler(null); setW(fn) }
  const formular = useFormular(w, setzen, gesperrt)
  const verwerfen = () => { entwurfSetzen('eigene', id, null); setFehler(null); setW(gesichert()); setAlt(JSON.stringify(gesichert())); setBasis(zeile ? standMitPruefung(zeile) : null) }
  // Anderswo geändert: ohne eigene Änderungen zieht das Formular still nach, sonst sagt es das.
  const anderswo = !veraltet && ueberholt(zeile, basis)
  useEffect(() => { if (anderswo && !offen) verwerfen() }, [anderswo, offen])
  const sichern = (ziel, text) => tun(async () => {
    if (!w.name.trim()) return setFehler(t('eigene.name_fehlt'))
    if (ziel === 'eingereicht' && !w.muskeln_primaer.length) return setFehler(t('eigene.muskeln_fehlen'))
    const daten = bereinigt(w), vid = neu ? uuid7() : id
    const z = await speichern('eigene_uebung', vid, { ...lesefelder(zeile), ...daten, status: ziel }, { basis: basis || undefined })
    entwurfSetzen('eigene', id, null); setW(felder(daten)); setAlt(JSON.stringify(felder(daten))); setBasis({ geprueft: null, ...basis, ...standVon(z) })
    nachSpeichern(); melden(t(text))
    if (neu) location.replace('#eigene/' + vid)
  })
  const bleibt = ['abgelehnt', 'eingereicht'].includes(status) ? status : 'privat'
  return <Seite titel={t(neu ? 'eigene.neu' : 'eigene.bearbeiten')} zurueck={neu ? 'eigene' : 'eigene/' + id} leiste={false}>
    <Buehne><h1 class="nur-vorleser">{t(neu ? 'eigene.neu' : 'eigene.bearbeiten')}</h1><label class="titel-eingabe"><span class="frage">{t('eigene.feld.name')}</span><input value={w.name} maxLength={120} placeholder={t('eigene.name_platz')} autoComplete="off" enterKeyHint="done" data-name disabled={gesperrt}
      onInput={e => { const name = e.currentTarget.value; setzen(x => ({ ...x, name })) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
      <p class="leise buehne-fuss">{t(neu ? 'eigene.nur_du' : 'eigene.stand.' + status)}</p></Buehne>
    <div class="weiteres" data-eigene-formular>
      {status === 'abgelehnt' && zeile.daten.begruendung && <Hinweis>{t('eigene.abgelehnt_weil', { text: zeile.daten.begruendung })}</Hinweis>}
      {status === 'freigegeben' && <Hinweis>{t('eigene.freigegeben_gesperrt')}</Hinweis>}
      {veraltet && status !== 'freigegeben' && <Hinweis>{t('eigene.inzwischen_geprueft')} <button type="button" class="textknopf" data-neu-laden onClick={verwerfen}>{t('eigene.neu_laden')}</button></Hinweis>}
      {zeile?.abgelehnt && <Hinweis art="fehler">{t('abgleich.' + zeile.abgelehnt.split('.')[1])}</Hinweis>}
      {formular.liste}
      {!gesperrt && <Abschnitt titel={t('eigene.fuer_alle')} unter={t('eigene.einreichen_hinweis')}>{status === 'eingereicht'
        ? <button type="button" class="nebenknopf" data-zurueckziehen disabled={laeuft} onClick={() => sichern('privat', 'eigene.zurueckgezogen')}>{t('eigene.zurueckziehen')}</button>
        : <button type="button" class="nebenknopf" data-einreichen disabled={laeuft} onClick={() => sichern('eingereicht', 'eigene.eingereicht_ok')}>{t('eigene.einreichen')}</button>}</Abschnitt>}
    </div>
    <div class="daumen daumen-frei">
      {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
      {offen && <p class="leise klein pausenzeile"><span>{t(anderswo ? 'eigene.anderswo' : 'vorlage.ungesichert')}</span>{anderswo ? <button type="button" class="textknopf" data-neu-laden onClick={verwerfen}>{t('eigene.neu_laden')}</button>
        : <button type="button" class="textknopf" data-verwerfen onClick={verwerfen}>{t('vorlage.verwerfen')}</button>}</p>}
      {offen || neu ? <button type="button" class="hauptknopf" data-sichern aria-busy={laeuft || undefined} onClick={() => sichern(bleibt, 'eigene.gespeichert')}>{t('eigene.speichern')}</button>
        : <a class="hauptknopf" href={'#eigene/' + id}>{t('eigene.zur_ansicht')}</a>}</div>
    {formular.blatt}
  </Seite>
}

// ---- Ansehen ----
/** Einzelansicht einer eigenen Übung (eigene vom Gerät, freigegebene aus Index oder Server). */
export function EigeneAnsicht({ id, ich }) {
  const e = useEigene(), b = useBegriffe(), notiz = useNotiz(id), favoriten = useFavoriten()
  const [fern, setFern] = useState(undefined), [blatt, setBlatt] = useState(null)
  const x = e?.liste.find(y => y.id === id), fehlt = !!e && !x
  useEffect(() => {
    // Nicht auf dem Gerät (z. B. Admin öffnet eine private Übung aus der Prüfung): beim Server fragen.
    let aus = false
    setFern(undefined)
    if (fehlt) api('/eigene/' + id).then(r => { if (!aus) setFern(r) }).catch(e => { if (!aus) setFern(ohneServer(e) ? { netz: true } : null) })
    return () => { aus = true }
  }, [id, fehlt])
  if (!x && !fern?.uebung) return <Unbekannt laedt={!e || fern === undefined} netz={fern?.netz} />
  const u = x ? eigeneFuerApp(x) : fern.uebung, status = x?.status || fern.status, sprache = (x ? x.daten?.sprache : u.sprache) || 'de', name = u.name
  const nicht = x && !e.verfuegbar.has(id) && (e.nichtGewaehlt.has(id) ? 'nicht_gewaehlt' : e.bekannt.has(id) ? 'nicht_verfuegbar' : null)
  const muskel = (l) => (l || []).map(m => b?.muskeln[m] || m).join(', '), umfang = u.training && sollText(u.training)
  const loeschen = async () => {
    if (!(await fragen({ titel: t('eigene.loeschen_titel', { name }), text: t('eigene.loeschen_text'), ja: t('eigene.loeschen'), gefahr: true }))) return
    const { id: _, mein, version, abgelehnt_abgleich, ...daten } = x
    await speichern('eigene_uebung', id, null, { loeschen: true })
    location.replace('#eigene'); melden(t('eigene.geloescht_ok', { name }), () => speichern('eigene_uebung', id, daten))
  }
  return <Seite titel={t(x?.mein ? 'eigene.marke_meine' : 'eigene.marke_installation')} fenster={name} zurueck={history.state?.von || 'eigene'} rechts={x && <Stern id={id} name={name} an={favoriten.has(id)} />}>
    <Buehne><h1 class={ansage(name)}>{name}</h1>
      <p class="leise uebung-kurz">{u.level ? <Stufenpunkte n={u.level} /> : null}<span>{fest(muskel(u.muskeln.primaer) || t('eigene.art.' + (u.art || 'kraft')))}</span></p></Buehne>
    {x && <TrainierenKnopf quelle="eigene" id={id} name={name} texte={b?.auflagen} />}
    <div class="weiteres weiteres-zwei" data-eigene={id}>
      {fern?.geloescht && <Hinweis>{t('eigene.geloescht')}</Hinweis>}
      {x?.mein && status === 'abgelehnt' && x.begruendung && <Hinweis>{t('eigene.abgelehnt_weil', { text: x.begruendung })}</Hinweis>}
      {nicht && <Hinweis>{t('uebungen.' + nicht)}</Hinweis>}
      <Abschnitt titel={t('uebung.ablauf')}>
        {u.start || u.phasen.length ? <Ablauf u={u} /> : <p class="leise">{t('eigene.ablauf_leer')}</p>}
        {u.stufen.length > 0 && <><h3>{t('uebung.stufen')}</h3><ol class="zahlen">{u.stufen.map((y, i) => <li key={i}>{y}</li>)}</ol></>}
        {u.wechselkriterium && <p class="leise">{u.wechselkriterium}</p>}</Abschnitt>
      <Achten u={u} />
      <Aufbau u={u}><p>{geraeteText(u.funktionen)}</p></Aufbau>
      {(umfang || u.training?.hinweis) && <Abschnitt titel={t('eigene.training')}>{umfang && <p>{fest(umfang)}</p>}{u.training.hinweis && <p class="leise">{u.training.hinweis}</p>}</Abschnitt>}
      {u.sicherheit.abbruch && <Abschnitt titel={t('uebung.sicherheit')}><p>{u.sicherheit.abbruch}</p></Abschnitt>}
      <div class="gruppe-eng">
        <MeinVerlauf quelle="eigene" uebungId={id} />
        <details><summary>{t('uebung.details')}</summary><div class="auf-inhalt"><dl class="kennzeilen">
          <div><dt>{t('uebung.muskeln_primaer')}</dt><dd>{muskel(u.muskeln.primaer) || '–'}</dd></div>
          {u.muskeln.sekundaer.length > 0 && <div><dt>{t('uebung.muskeln_sekundaer')}</dt><dd>{muskel(u.muskeln.sekundaer)}</dd></div>}
          <div><dt>{t('eigene.feld.art')}</dt><dd>{[t('eigene.art.' + (u.art || 'kraft')), u.seite].filter(Boolean).join(' · ')}</dd></div>
          {u.technik && <div><dt>{t('uebung.technik')}</dt><dd>{t('uebung.stufe_von', { n: u.technik })}</dd></div>}
          <div data-textsprache={sprache}><dt>{t('eigene.feld.sprache')}</dt><dd>{spracheName(sprache)}</dd></div>
          {x?.mein && <div><dt>{t('eigene.sichtbar')}</dt><dd>{t('eigene.stand.' + status)}</dd></div>}</dl>
          <p class="leise klein">{t('eigene.nicht_geprueft')}</p></div></details>
        <ul class="posten">
          {x && <Posten tun={() => setBlatt(<UebungNotizBlatt id={id} name={name} zu={() => setBlatt(null)} />)} titel={t('uebung.notiz')} zusatz={notiz || undefined} data-notiz />}
          {x?.mein && <Posten href={'#eigene/' + id + '/bearbeiten'} titel={t(status === 'freigegeben' ? 'eigene.ansehen_felder' : 'eigene.bearbeiten')} data-bearbeiten />}
          {ich?.rolle === 'admin' && <Posten href={'#pruefung/' + id} titel={t('pruefung.oeffnen')} zusatz={t('mehr.nur_admin')} />}
          {x?.mein && status !== 'freigegeben' && <Posten tun={loeschen} klasse="gefahr" symbol={null} titel={t('eigene.loeschen_knopf')} data-loeschen />}</ul>
      </div>
    </div>
    {blatt}
  </Seite>
}

/** Seite #eigene: meine Übungen und die in dieser Installation freigegebenen. */
export function EigeneListe() {
  const e = useEigene()
  useEffect(() => { if (navigator.onLine !== false) vorbereiten().catch(() => {}) }, [])
  const sortiert = (mein) => (e?.liste || []).filter(x => x.mein === mein).sort((a, b) => a.name.localeCompare(b.name, 'de')), meine = sortiert(true), andere = sortiert(false)
  const zeile = (x) => <Posten key={x.id} href={'#eigene/' + x.id} titel={x.name} data-eigene={x.id}
    zusatz={[x.mein && x.status !== 'privat' && statusText(x.status), e.nichtGewaehlt.has(x.id) && t('uebungen.nicht_gewaehlt'), x.abgelehnt_abgleich && t('eigene.nicht_uebernommen')].filter(Boolean).join(' · ') || undefined} />
  return <Seite titel={t('eigene.titel')} zurueck="uebungen">
    <Buehne><h1 class="ansage">{!e ? t('eigene.titel') : meine.length ? anzahl('eigene.zahl', meine.length) : t('eigene.keine_eigenen')}</h1><p class="leise buehne-text">{t('eigene.erklaerung')}</p></Buehne>
    <div class="weiteres">
      {meine.length > 0 && <Abschnitt titel={t('eigene.meine')}><ul class="posten">{meine.map(zeile)}</ul></Abschnitt>}
      {andere.length > 0 && <Abschnitt titel={t('eigene.installation')}><ul class="posten">{andere.map(zeile)}</ul></Abschnitt>}
    </div>
    <div class="daumen"><a class="hauptknopf" href="#eigene/neu" data-neu>{t('eigene.neu')}</a></div>
  </Seite>
}

// ---- Prüfung durch Admins ----
const PRUEFSTATUS = ['eingereicht', 'freigegeben', 'abgelehnt', 'privat', 'alle']
/** „eingereicht Di., 22.12., 17:30“; nach der Entscheidung steht sie davor. */
const pruefStand = (x) => [(x.status !== 'eingereicht' || !x.eingereicht_am) && statusText(x.status), x.eingereicht_am && t('pruefung.eingereicht_am', { zeit: zeitText(x.eingereicht_am) })]
/** Seite #pruefung[/<id>]: Liste nach Status oder eine Übung mit Formular, Begründung, Entscheidung und Protokoll. */
export function Pruefung({ id }) {
  const [status, setStatus] = useState('eingereicht'), [liste, setListe] = useState(null), [fehler, setFehler] = useState(null)
  const zeigen = id ? 'alle' : status
  useEffect(() => {
    let aus = false
    // Zu einer Übung bleibt die Liste stehen, aus der man kommt: Sonst verschwände das Formular gleich wieder, bis die Antwort da ist.
    if (!id) setListe(null)
    setFehler(null)
    api('/eigene/pruefung?status=' + zeigen).then(l => { if (!aus) setListe(l) }).catch(e => { if (!aus) setFehler(e) })
    return () => { aus = true }
  }, [zeigen])
  const x = id && liste?.find(y => y.id === id)
  if (x) return <PruefungEintrag key={x.id + ':' + x.version} x={x} />
  const n = liste?.length || 0
  return <Seite titel={t('nav.pruefung')} zurueck={id ? 'pruefung' : 'mehr'}>
    <Buehne><h1 class="ansage">{id ? t(liste ? 'uebung.fehlt' : 'allgemein.laedt') : !liste ? t('allgemein.laedt') : status === 'eingereicht' ? (n ? anzahl('pruefung.offen', n) : t('pruefung.nichts')) : anzahl('pruefung.uebungen', n)}</h1><p class="leise buehne-text">{t('pruefung.hinweis')}</p></Buehne>
    <div class="weiteres"><Meldung fehler={fehler} />
      {!id && <Auswahl label={t('pruefung.zeigen')} wert={status} setzen={setStatus} optionen={PRUEFSTATUS.map(s => [s, t('pruefung.status.' + s)])} />}
      {!id && n > 0 && <ul class="posten">{liste.map(y => <Posten key={y.id} href={'#pruefung/' + y.id} titel={y.name} data-pruefung={y.id}
        zusatz={fest([y.benutzer, ...pruefStand(y)].filter(Boolean).join(' · '))} />)}</ul>}</div>
  </Seite>
}
function PruefungEintrag({ x }) {
  const [w, setW] = useState(() => felder(x)), [begruendung, setBegruendung] = useState(''), [fehler, setFehler] = useState(null), [protokoll, setProtokoll] = useState(null), [tun, laeuft] = useEinmal()
  useEffect(() => { let aus = false; api(`/eigene/${x.id}/protokoll`).then(p => { if (!aus) setProtokoll(p) }).catch(() => {}); return () => { aus = true } }, [x.id])
  const formular = useFormular(w, setW, false)
  const entscheiden = (aktion) => tun(async () => {
    setFehler(null)
    if (aktion === 'ablehnen' && !begruendung.trim()) return setFehler({ message: t('pruefung.begruendung_fehlt') })
    const b = bereinigt(w), aenderung = Object.fromEntries(FELDER.filter(k => JSON.stringify(b[k]) !== JSON.stringify(x[k])).map(k => [k, b[k]]))
    try {
      await api(`/eigene/${x.id}/pruefung`, { methode: 'POST', daten: { aktion, version: x.version, begruendung: begruendung.trim() || null, ...(Object.keys(aenderung).length ? { aenderung } : {}) } })
      vorbereiten().catch(() => {}); location.replace('#pruefung'); melden(t(aktion === 'freigeben' ? 'pruefung.freigegeben' : 'pruefung.abgelehnt'))
    } catch (e) { setFehler(e) }
  })
  const freigeben = ['eingereicht', 'abgelehnt'].includes(x.status), ablehnen = ['eingereicht', 'freigegeben'].includes(x.status)
  return <Seite titel={t('nav.pruefung')} fenster={x.name} zurueck="pruefung" leiste={!(freigeben || ablehnen)}>
    <Buehne><p class="frage">{x.benutzer}</p><h1 class={ansage(x.name)}>{x.name}</h1><p class="leise buehne-fuss">{fest(pruefStand(x).filter(Boolean).join(' · '))}</p></Buehne>
    <div class="weiteres" data-pruefung-seite={x.id}>
      <Feld label={t('eigene.feld.name')} name="name" maxLength={120} wert={w.name} uebernehmen={name => { setW(alt => ({ ...alt, name: name.trim() || alt.name })) }} />
      {formular.liste}
      {(freigeben || ablehnen) ? <label class="feld"><span>{t('pruefung.begruendung')}</span><textarea rows={3} maxLength={1000} name="begruendung" value={begruendung} placeholder={t('pruefung.begruendung_platz')} onInput={e => setBegruendung(e.currentTarget.value)} /></label> : <p class="leise">{t('pruefung.privat')}</p>}
      {protokoll?.length > 0 && <details><summary>{t('pruefung.protokoll', { n: protokoll.length })}</summary><div class="auf-inhalt"><ul class="eintraege">{protokoll.map((p, i) => <li key={i}><span>{t('pruefung.aktion.' + p.aktion.split('.')[1])}
        <small>{[zeitText(p.zeit), p.wer, p.angaben.geaendert?.length && t('pruefung.geaendert', { felder: p.angaben.geaendert.join(', ') }), p.angaben.begruendung && '„' + p.angaben.begruendung + '“'].filter(Boolean).join(' · ')}</small></span></li>)}</ul></div></details>}
    </div>
    {(freigeben || ablehnen) && <div class="daumen daumen-frei"><Meldung fehler={fehler} />
      {freigeben && <button type="button" class="hauptknopf" data-freigeben aria-busy={laeuft || undefined} onClick={() => entscheiden('freigeben')}>{t('pruefung.freigeben')}</button>}
      {ablehnen && <button type="button" class="nebenknopf gefahr" data-ablehnen disabled={laeuft} onClick={() => entscheiden('ablehnen')}>{t(x.status === 'freigegeben' ? 'pruefung.zurueckziehen' : 'pruefung.ablehnen')}</button>}</div>}
    {formular.blatt}
  </Seite>
}
