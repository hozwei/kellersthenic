// Tests in der App (Fachkonzept 03): erster Start, Testübersicht mit „Test wiederholen“ (gesamt oder Bereiche), Grundtest,
// Zusatztests A1–B7 („Was möchtest du heute wissen?“), A2 geführt, Testauswertung. Aus coach.jsx herausgelöst (Paket F, 4b).
// Alle Ergebnisse liegen zuerst auf dem Gerät (test_ergebnis) und werden abgeglichen. Die Regeln stehen in gemeinsam/coach/tests.js.
import { useEffect, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Feld, Meldung } from './teile.jsx'
import { aendern, alle, speichern, uuid7 } from './speicher.js'
import { indexLesen } from './offline.js'
import { verfuegbarHeute } from './heute.js'
import { useWert, useZeilen } from './training.jsx'
import { grundText, lokalPlanen } from './coach.jsx'
import {
  GRUNDTEST, GRUNDTEST_MINUTEN, VORLAUF_SEKUNDEN, TESTGRUENDE, HILFSMITTEL, EINSCHAETZUNG, ZUSATZKARTEN, ZUSATZCODES, ZUSATZTESTS, karte, koerperlich,
  vergleich, seitenunterschied, testAuswertung, seitenBefund, befinden, fehlendeHilfsmittel, durchgangGestoppt, testDauer, zusatzVorschlag,
  a2Freigabe, a2Vorauswahl, a2NachProbe, A2_STOPPGRUENDE, a2Klimmzug, a2Eintrag, einstiegOffen, gueltig, warnzeichenHeute, entscheide, eingabeAusZeilen
} from '../../gemeinsam/coach/index.js'

/** Fokus eines Nebenziels aus dem Seitenbefund (A4 Seitstütz: seitliche Bauchmuskeln; A5 je Variante). Knie zur Wand misst die Beweglichkeit
 * im Sprunggelenk: kein Muskelfokus, der Kraftübungen bevorzugen würde; die Person kann ihn beim Bearbeiten setzen. */
const SEITEN_FOKUS = { zusatz_A4: ['bauch_seite'], 'zusatz_A5:huefte_einbeinig': ['gesaess'], 'zusatz_A5:waden_einbeinig': ['waden'] }
const jetztIso = () => new Date().toISOString()
const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin' } catch { return 'Europe/Berlin' } }
const zeitText = (iso) => new Date(iso).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const tagText = (iso) => new Date(iso).toLocaleDateString('de-DE')
const zahl = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v))
/** Zahl in den Grenzen des Abgleichs (sonst bliebe die Zeile auf dem Gerät und würde nie übertragen). */
const begrenzt = (v, min, max) => { const n = zahl(v); return n === null ? null : Math.min(max, Math.max(min, n)) }
const heuteIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
/** Sperrtext einer Aufgabe aus der Planung (Bouldertag, Termin, Müdigkeit, Erholung). */
const sperrText = (a) => t('tests.gesperrt.' + a.grund, { ab: a.ab ? zeitText(a.ab) : '' })
const GRUND_IDS = GRUNDTEST.map(a => a.test)
const ANSTRENGUNG = ['leicht', 'mittel', 'schwer', 'unsicher']
const neuesteZuerst = (a, b) => (a.gemessen_am < b.gemessen_am ? 1 : -1)
/** Name einer Testaufgabe (Grundtest oder Zusatzkarte). */
export const testName = (test) => (karte(test) ? t('tests.karte.' + test.slice(7)) : t('tests.name.' + test))
const wertText = (test, wert, einheit) => (test === 'zusatz_A2' && einheit === 'kg' && Number(wert) === 0 ? t('tests.a2.ohne_scheiben') : `${String(wert).replace('.', ',')} ${t('tests.einheit.' + (einheit || 'wdh'))}`)
/** Dauer als Text: Spanne, ein Wert oder offen (keine Angabe „1–1“). */
const dauerText = ({ von, bis, offen }) => (offen ? t('tests.dauer_offen', { von, bis }) : von === bis ? t('tests.dauer_gleich', { min: von }) : t('tests.dauer', { von, bis }))
const ergebnisText = (code, e) => (e ? t('tests.erg.' + code + '.' + e) : '')
const flach = (r) => ({ id: r.id, ...r.daten })
/** Eigene Messung (kein Selbstbericht, keine Probe, keine Einschätzung). */
const gemessen = (x) => x.test !== 'einschaetzung' && !x.bedingungen?.probe && x.bedingungen?.quelle !== 'selbst'

/** Signal für Start und Ende: hörbar und zusätzlich fühlbar; die Anzeige zählt sichtbar (03_Grundtest „Für die Bedienung“). */
function useSignal() {
  const ton = useRef(null)
  // Im Tippen anlegen bzw. fortsetzen: manche Browser (iOS) starten Ton nur aus einer Geste, der Startton kommt erst nach dem Vorlauf.
  const wecken = () => { try { const c = ton.current || (ton.current = new AudioContext()); if (c.state === 'suspended') c.resume() } catch {} }
  const signal = () => {
    try { wecken(); const c = ton.current; const o = c.createOscillator(); o.frequency.value = 880; o.connect(c.destination); o.start(); o.stop(c.currentTime + 0.35) } catch {}
    try { navigator.vibrate?.(300) } catch {}
  }
  return { signal, wecken }
}

/** Planung auf dem Gerät für die gewählten körperlichen Aufgaben (Tagesregel, Fristen, Müdigkeit; 01, 08). */
function usePruefung(tests, minuten, ausnahme) {
  const [p, setP] = useState(undefined)
  const schluessel = tests.join(',')
  useEffect(() => {
    if (!tests.length) { setP(null); return }
    const anfrage = { aktion: 'test', minuten: Math.max(1, minuten || GRUNDTEST_MINUTEN), tests, heute: ausnahme ? { ausnahme: 'test_heute' } : {} }
    // Ohne Katalog auf dem Gerät plant lokalPlanen nicht; Tagesregel, Termine und Erholung brauchen ihn nicht (Rückfall ohne Übungen).
    const ohneKatalog = async () => {
      const z = {}
      for (const tab of ['profil', 'ziel', 'sporttag', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'test_ergebnis', 'coach_zustand']) z[tab] = (await alle(tab)).map(r => ({ id: r.id, geaendert_geraet: r.geaendert_geraet ?? null, daten: r.daten }))
      return entscheide(eingabeAusZeilen(z, { uebungen: [], verfuegbar: [], version: null, jetzt: jetztIso(), zone: zone(), anfrage }))
    }
    lokalPlanen(anfrage).then(p => p || ohneKatalog()).then(setP).catch(() => setP({ art: 'FEHLER', grund: { schluessel: 'tests.pruefung_fehlt', werte: {} } }))
  }, [schluessel, minuten, ausnahme])
  return p
}

/** Erster Start nach der Zielwahl (03_Ausgangslage): „Direkt starten“ oder „Eingangstest machen“; ohne Test eine Selbsteinschätzung. */
export function TestEinstieg() {
  const ziele = useZeilen('ziel')
  const tests = useZeilen('test_ergebnis')
  const [direkt, setDirekt] = useState(false)
  const [w, setW] = useState({ einschaetzung: '', notiz: '' })
  if (!ziele || !tests || !einstiegOffen({ ziele: ziele.map(z => z.daten), tests })) return null
  async function fertig(ev) {
    ev.preventDefault()
    await speichern('test_ergebnis', uuid7(), { durchgang_id: null, test: 'einschaetzung', seite: null, wert: null, einheit: null, status: 'abgeschlossen',
      bedingungen: { quelle: 'selbst', ...(w.einschaetzung ? { einschaetzung: w.einschaetzung } : {}) }, gemessen_am: jetztIso(), einheit_uebung_id: null, notiz: w.notiz.trim() || null })
  }
  return <section class="karte panel" aria-labelledby="test-einstieg">
    <h2 id="test-einstieg">{t('tests.einstieg.titel')}</h2>
    {!direkt ? <>
      <p class="leise">{t('tests.einstieg.text', { minuten: GRUNDTEST_MINUTEN })}</p>
      <div class="aktionen"><button class="los" onClick={() => setDirekt(true)}>{t('tests.einstieg.direkt')}</button><a class="knopf zweit" href="#test/lauf/grund">{t('tests.einstieg.test')}</a></div>
    </> : <form onSubmit={fertig}>
      <label class="feld"><span>{t('tests.einstieg.frage')}</span><select value={w.einschaetzung} onChange={e => setW({ ...w, einschaetzung: e.currentTarget.value })}>
        <option value="">{t('tests.einstieg.keine_angabe')}</option>{EINSCHAETZUNG.map(x => <option key={x} value={x}>{t('tests.einschaetzung.' + x)}</option>)}</select></label>
      <Feld label={t('tests.einstieg.notiz')} value={w.notiz} maxLength={500} onInput={e => setW({ ...w, notiz: e.currentTarget.value })} />
      <p class="leise">{t('tests.einstieg.spaeter')}</p>
      <button class="los">{t('tests.einstieg.weiter')}</button>
    </form>}
  </section>
}

/** Seite „Tests“: #test (Übersicht), #test/lauf/<Aufgaben> (Durchgang; „grund“ = alle drei Aufgaben des Grundtests). */
export function Tests({ teile = [] }) {
  if (teile[0] === 'lauf') return <Durchgang key={teile[1] || 'grund'} auswahl={(teile[1] || 'grund').split('+')} id={/^[0-9a-f-]{36}$/.test(teile[2] || '') ? teile[2] : null} />
  return <Uebersicht />
}

function Uebersicht() {
  const ergebnisse = useZeilen('test_ergebnis')
  const ziele = useZeilen('ziel')
  const profil = useZeilen('profil')
  const zustand = useZeilen('coach_zustand')
  const ix = useWert(indexLesen)
  const [art, setArt] = useState('gesamt')
  const [grund, setGrund] = useState(GRUND_IDS)
  const [karten, setKarten] = useState([])
  if (!ergebnisse || !ziele || !profil || !zustand) return <p>{t('allgemein.laedt')}</p>
  const zeilen = ergebnisse.map(flach)
  const tests = zeilen.filter(x => x.test !== 'einschaetzung')
  const einschaetzung = zeilen.filter(x => x.test === 'einschaetzung').sort(neuesteZuerst)[0]
  const vorschlag = zusatzVorschlag({ ziele: ziele.map(z => z.daten), verfuegbar: ix ? verfuegbarHeute(ix, zustand) : [], zuordnung: ZUSATZTESTS, profil: profil[0]?.daten || {} })
  // Ohne bisherigen Test führt die eigene Karte zum Eingangstest; die Auswahl darunter betrifft dann nur Zusatztests.
  const grundWahl = !tests.length ? [] : art === 'gesamt' ? GRUND_IDS : grund
  const ganz = grundWahl.length === GRUND_IDS.length
  const frueherA2 = tests.some(x => x.test === 'zusatz_A2' && gemessen(x))
  const dauer = testDauer({ grund: ganz, karten, erste: frueherA2 ? [] : ['A2'] })
  // Teilwiederholung des Grundtests: Vorbereitung 6 min und je Aufgabe 2–3 min (Schätzung nach dem Zeitplan in 03_Grundtest)
  const teil = grundWahl.length && !ganz ? { von: 6 + grundWahl.length * 2, bis: 6 + grundWahl.length * 3 } : { von: 0, bis: 0 }
  const von = dauer.von + teil.von, bis = dauer.bis + teil.bis
  const umschalten = (liste, setz, x) => setz(liste.includes(x) ? liste.filter(y => y !== x) : [...liste, x])
  const auswahl = [...(ganz ? ['grund'] : grundWahl), ...karten]
  const abschnitt = zustand.find(z => z.daten.schluessel === 'abschnitt')?.daten.daten?.ab || null
  const wahlZeile = (x) => <li key={x.code}><label class="schalter"><input type="checkbox" checked={karten.includes(x.code)} onChange={() => umschalten(karten, setKarten, x.code)} />
    <span><strong>{x.code} · {t('tests.karte.' + x.code)}</strong> <span class="leise">{t('tests.frage.' + x.code)}</span>
      {!x.geraet && <span class="leise"> · {t('tests.ohne_geraet')}</span>}{ZUSATZKARTEN[x.code].minuten === null && <span class="leise"> · {t('tests.dauer_offen_kurz')}</span>}</span></label></li>
  return <article>
    <a href="#ziele">← {t('nav.ziele')}</a>
    <h2 class="titel">{t('tests.titel')}</h2>
    <p class="leise">{t('tests.einleitung', { minuten: GRUNDTEST_MINUTEN })}</p>
    {!tests.length && <section class="karte"><h3>{t('tests.eingang.titel')}</h3><p class="leise">{t('tests.eingang.text', { minuten: GRUNDTEST_MINUTEN })}</p>
      <a class="knopf los" href="#test/lauf/grund">{t('tests.eingang.starten')}</a>
      {einschaetzung && <p class="leise">{t('tests.einschaetzung_zuletzt', { datum: tagText(einschaetzung.gemessen_am), text: einschaetzung.bedingungen?.einschaetzung ? t('tests.einschaetzung.' + einschaetzung.bedingungen.einschaetzung) : t('tests.einstieg.keine_angabe') })}</p>}
    </section>}
    <section class="karte" aria-labelledby="test-wahl">
      <h3 id="test-wahl">{tests.length ? t('tests.wiederholen') : t('tests.zusatz_titel')}</h3>
      {tests.length > 0 && <fieldset class="wahl"><legend>{t('tests.umfang')}</legend>
        <label class="schalter"><input type="radio" name="umfang" checked={art === 'gesamt'} onChange={() => setArt('gesamt')} /><span>{t('tests.gesamt')}</span></label>
        <label class="schalter"><input type="radio" name="umfang" checked={art === 'bereiche'} onChange={() => setArt('bereiche')} /><span>{t('tests.bereiche')}</span></label>
        {art === 'bereiche' && <ul class="liste kurz">{GRUND_IDS.map(g => <li key={g}><label class="schalter"><input type="checkbox" checked={grund.includes(g)} onChange={() => umschalten(grund, setGrund, g)} /><span>{testName(g)}</span></label></li>)}</ul>}
      </fieldset>}
      <h4>{t('tests.was_wissen')}</h4>
      {vorschlag.vorschlag.length ? <ul class="liste kurz">{vorschlag.vorschlag.map(wahlZeile)}</ul> : <p class="leise">{t('tests.kein_vorschlag')}</p>}
      <details class="wahl"><summary>{t('tests.andere')}</summary><ul class="liste kurz">{vorschlag.weitere.map(wahlZeile)}</ul></details>
      {auswahl.length > 0 && <div class="unterkarte" aria-live="polite">
        <p><strong>{t('tests.vorschau')}</strong> {[...(ganz ? [t('tests.name.grundtest')] : grundWahl.map(testName)), ...karten.map(c => c + ' ' + t('tests.karte.' + c))].join(' · ')}</p>
        <p class="leise">{dauerText({ von, bis, offen: dauer.offen })}</p>
        <a class="knopf los" href={'#test/lauf/' + auswahl.join('+')}>{t('tests.starten')}</a></div>}
    </section>
    <Stand tests={tests} ziele={ziele} abschnitt={abschnitt} />
  </article>
}

/** Testauswertung (03_Testauswertung): je Aufgabe der letzte Stand mit Einstieg, Wiedereinstieg, letztem Test und Bestwert; Seitenbefunde. */
function Stand({ tests, ziele, abschnitt }) {
  const [ok, setOk] = useState(null)
  const alle = [...GRUND_IDS, ...ZUSATZCODES.map(c => 'zusatz_' + c)]
  const reihen = alle.map(test => {
    const letzte = new Map()
    for (const x of tests.filter(y => y.test === test && gueltig(y)).sort(neuesteZuerst)) {
      const k = (x.seite || '') + '|' + (x.bedingungen?.variante ?? '')
      if (!letzte.has(k)) letzte.set(k, x)
    }
    return { test, letzte: [...letzte.values()], zuletzt: tests.filter(x => x.test === test && gemessen(x) && x.status !== 'ausgelassen').sort(neuesteZuerst)[0] }
  })
  // Nur das aktuelle Paar zählt: eine neuere Teilwiederholung ohne beide Seiten erzeugt keinen alten Befund neu (§2 Punkt 1).
  const letzterDurchgang = (test) => tests.filter(x => x.test === test && x.durchgang_id && gemessen(x) && x.status !== 'ausgelassen').sort(neuesteZuerst)[0]?.durchgang_id
  const befunde = ['knie_wand', 'zusatz_A4', 'zusatz_A5'].map(test => letzterDurchgang(test) && seitenBefund(tests, test, { zone: zone(), durchgang_id: letzterDurchgang(test) })).filter(Boolean)
  const befundZeile = (b) => tests.find(x => x.durchgang_id === b.termine[1].durchgang_id && x.test === b.test && x.seite === b.seite)
  async function entscheiden(b, wahl) {
    const zeile = befundZeile(b)
    if (!zeile) return
    let nebenziel_id = zeile.bedingungen?.nebenziel_id
    if (wahl === 'uebernommen') {
      // Nebenziel hinter den vorhandenen Zielen; ist es schon aktiv, bleibt es mit seiner Priorität (03_Testauswertung §3).
      const text = t('tests.nebenziel_text', { test: testName(b.test), seite: t('test.seite.' + b.seite) })
      const da = ziele.find(z => z.daten.aktiv && z.daten.text === text)
      if (da) nebenziel_id = da.id
      else {
        nebenziel_id = uuid7()
        const w = b.seite === 'links' ? b.termine[1].links : b.termine[1].rechts
        // Ausgangswert ins eigene Feld (nicht als Kriterium) und ein Fokus aus der Aufgabe, damit der Coach für das Nebenziel plant
        // (Review M7; schwaeche ohne Fokus hätte keinen Zielnutzen). Der Fokus lässt sich beim Bearbeiten ändern.
        const fokus = SEITEN_FOKUS[b.test === 'zusatz_A5' ? 'zusatz_A5:' + (zeile.bedingungen?.variante || '') : b.test] || []
        await speichern('ziel', nebenziel_id, { art: 'schwaeche', text, beobachtung: null,
          ausgangswert: t('tests.nebenziel_beobachtung', { wert: wertText(b.test, w, zeile.einheit), datum: tagText(zeile.gemessen_am) }),
          fokus, rang: ziele.filter(z => z.daten.aktiv).length + 1, aktiv: true, abschluss: null })
      }
      setOk(da ? t('tests.nebenziel_da') : t('tests.nebenziel_ok'))
    }
    await aendern('test_ergebnis', zeile.id, { bedingungen: { ...zeile.bedingungen, hinweis: wahl, ...(nebenziel_id ? { nebenziel_id } : {}) } })
  }
  const zeilenText = (x, a) => {
    if (!a?.erster) return [t('tests.aw.ausgang')]
    const d = (f) => { const diff = Math.round((Number(x.wert) - f.wert) * 100) / 100; return (diff > 0 ? '+' : '') + String(diff).replace('.', ',') }
    const teile = [t('tests.aw.seit_beginn', { datum: tagText(a.erster.gemessen_am), wert: wertText(x.test, a.erster.wert, x.einheit), differenz: d(a.erster) })]
    if (a.wiedereinstieg?.heute) teile.push(t('tests.aw.wiedereinstieg_heute'))
    else if (a.wiedereinstieg) teile.push(t('tests.aw.seit_wiedereinstieg', { datum: tagText(a.wiedereinstieg.gemessen_am), wert: wertText(x.test, a.wiedereinstieg.wert, x.einheit), differenz: d(a.wiedereinstieg) }))
    if (a.letzter && a.letzter.id !== a.erster.id) teile.push(t('tests.aw.seit_letztem', { datum: tagText(a.letzter.gemessen_am), wert: wertText(x.test, a.letzter.wert, x.einheit), differenz: d(a.letzter) }))
    if (a.bestwert) teile.push(t('tests.aw.best.' + a.bestwert.art, { wert: wertText(x.test, a.bestwert.wert, x.einheit), datum: tagText(a.bestwert.gemessen_am) }))
    return teile
  }
  const sichtbar = reihen.filter(r => r.zuletzt || GRUND_IDS.includes(r.test))
  return <section class="karte" aria-labelledby="test-stand">
    <h3 id="test-stand">{t('tests.stand')}</h3>
    {befunde.map(b => {
      const zeile = befundZeile(b)
      const wahl = zeile?.bedingungen?.hinweis
      return <div key={b.test} class="unterkarte">
        <p><strong>{t('tests.befund.titel', { test: testName(b.test), seite: t('test.seite.' + b.seite) })}</strong></p>
        <ul>{b.termine.map(x => <li key={x.datum}>{new Date(x.datum + 'T12:00:00').toLocaleDateString('de-DE')}: {t('test.seite.links')} {wertText(b.test, x.links, zeile?.einheit)}, {t('test.seite.rechts')} {wertText(b.test, x.rechts, zeile?.einheit)}</li>)}</ul>
        <p class="leise">{t('tests.befund.grenze')}</p>
        {wahl && wahl !== 'spaeter' ? <p class="leise">{t('tests.befund.gewaehlt.' + wahl)} <button class="zweit klein" onClick={() => entscheiden(b, 'spaeter')}>{t('tests.befund.aendern')}</button></p>
          : <div class="aktionen"><button class="los" onClick={() => entscheiden(b, 'uebernommen')}>{t('tests.befund.uebernehmen')}</button>
            <button class="zweit" onClick={() => entscheiden(b, 'spaeter')} aria-pressed={wahl === 'spaeter'}>{t('tests.befund.spaeter')}</button>
            <button class="zweit" onClick={() => entscheiden(b, 'nicht')}>{t('tests.befund.nicht')}</button></div>}
      </div>
    })}
    <Meldung ok={ok} />
    <ul class="liste kurz">{sichtbar.map(r => <li key={r.test}>
      <strong>{testName(r.test)}</strong>{' · '}{r.zuletzt ? t('tests.zuletzt', { datum: tagText(r.zuletzt.gemessen_am) }) : t('tests.nicht_geprueft')}
      {r.letzte.map(x => <p key={x.id} class="leise">
        {x.seite ? t('test.seite.' + x.seite) + ': ' : ''}{x.bedingungen?.variante ? t('tests.var.' + x.bedingungen.variante) + ': ' : ''}
        {x.wert !== null && x.wert !== undefined ? <>{wertText(x.test, x.wert, x.einheit)} · {zeilenText(x, testAuswertung(x, tests, { abschnitt_ab: abschnitt })).join(' · ')}</>
          : ergebnisText(x.test.slice(7), x.bedingungen?.ergebnis)}</p>)}
    </li>)}</ul>
    {!tests.length && <p class="leise">{t('tests.noch_keine')}</p>}
    <p class="leise">{t('tests.aw.hinweis')}</p>
  </section>
}

/** Ein Durchgang: Befinden, Hilfsmittel, gewählte Aufgaben des Grundtests und Zusatzkarten; ein Warnzeichen stoppt alles. */
function Durchgang({ auswahl, id }) {
  const ergebnisse = useZeilen('test_ergebnis')
  const [durchgang] = useState(() => id || uuid7())
  // Die ID steht im Hash: Neuladen bleibt im selben Durchgang (ein Warnzeichen darin bleibt wirksam).
  useEffect(() => { if (!id) history.replaceState(null, '', '#test/lauf/' + auswahl.join('+') + '/' + durchgang) }, [])
  const [antwort, setAntwort] = useState(null)
  const [fehlt, setFehlt] = useState([])
  const [ausnahme, setAusnahme] = useState(false)
  const grund = auswahl.includes('grund') ? GRUND_IDS : GRUND_IDS.filter(g => auswahl.includes(g))
  const karten = ZUSATZCODES.filter(c => auswahl.includes(c))
  const koerper = [...grund, ...karten.filter(c => ZUSATZKARTEN[c].koerperlich || ZUSATZKARTEN[c].koerperlich_bei).map(c => 'zusatz_' + c)]
  const frueherA2 = (ergebnisse || []).some(x => x.daten.test === 'zusatz_A2' && gemessen(x.daten))
  const ganz = grund.length === GRUND_IDS.length
  const dauer = testDauer({ grund: ganz, karten, erste: frueherA2 ? [] : ['A2'] })
  const zeit = { von: dauer.von + (grund.length && !ganz ? 6 + grund.length * 2 : 0), bis: dauer.bis + (grund.length && !ganz ? 6 + grund.length * 3 : 0) }
  const pruefung = usePruefung(koerper, zeit.bis, ausnahme)
  if (!ergebnisse || pruefung === undefined) return <p>{t('allgemein.laedt')}</p>
  const zeilen = ergebnisse.map(flach)
  // Ein Warnzeichen stoppt den Durchgang und alle körperlichen Testaufgaben des Tages (auch in neuen Durchgängen).
  const gestoppt = durchgangGestoppt(zeilen, durchgang) || warnzeichenHeute(zeilen, jetztIso(), zone())
  const schritt = koerper.length ? befinden(antwort) : 'aufgaben'
  const gesperrt = !!pruefung && pruefung.art !== 'TEST' && !(gestoppt && pruefung.art === 'STOPP')
  const entfallen = fehlendeHilfsmittel(fehlt)
  if (!grund.length && !karten.length) return <article><a href="#test">← {t('tests.titel')}</a><p>{t('tests.keine_auswahl')}</p></article>
  const kopf = <>
    <a href="#test">← {t('tests.titel')}</a>
    <h2 class="titel">{grund.length && !karten.length ? t('test.titel') : t('tests.durchgang')}</h2>
    <p class="leise">{[...grund.map(testName), ...karten.map(c => c + ' ' + t('tests.karte.' + c))].join(' · ')}</p>
    <p class="leise">{ganz && !karten.length ? t('test.einleitung', { minuten: GRUNDTEST_MINUTEN }) : dauerText({ ...zeit, offen: dauer.offen })}</p>
  </>
  if (!koerper.length) return <article>{kopf}{karten.map(c => <Zusatzkarte key={c} code={c} durchgang={durchgang} zeilen={zeilen} gestoppt={false} pruefung={null} />)}</article>
  const zeigen = schritt === 'aufgaben' || schritt === 'vorschau'
  return <article>
    {kopf}
    <p class="meldung hinweis-admin">{t('test.sicherheit')} {t('coach.hinweis.notruf')}</p>
    <section class="karte" aria-labelledby="test-befinden">
      <h3 id="test-befinden">{t('tests.befinden.frage')}</h3>
      <div class="aktionen" role="group" aria-labelledby="test-befinden">{['bereit', 'nicht', 'unsicher'].map(x => <button key={x} class={antwort === x ? 'los' : 'zweit'} aria-pressed={antwort === x} onClick={() => setAntwort(x)} disabled={gestoppt}>{t('tests.befinden.' + x)}</button>)}</div>
      {schritt === 'ende' && <p role="status">{t('tests.befinden.ende')}</p>}
      {schritt === 'vorschau' && <p class="meldung hinweis-admin" role="status">{t('tests.befinden.vorschau')}</p>}
      {grund.length > 0 && schritt !== 'ende' && <fieldset class="wahl"><legend>{t('tests.hilfsmittel.frage')}</legend>
        {HILFSMITTEL.map(h => <label key={h} class="schalter"><input type="checkbox" checked={fehlt.includes(h)} onChange={() => setFehlt(fehlt.includes(h) ? fehlt.filter(x => x !== h) : [...fehlt, h])} /><span>{t('tests.hilfsmittel.' + h)}</span></label>)}
        <p class="leise">{t('tests.hilfsmittel.hinweis')}</p></fieldset>}
    </section>
    {gestoppt && <p class="meldung fehler" role="alert">{t('tests.gestoppt')} {t('coach.hinweis.notruf')}</p>}
    {gesperrt && schritt !== 'ende' && <section class="karte"><p>{grundText(pruefung.grund)}</p>
      {pruefung.art === 'BOULDERFREIHALTEN' && <button class="zweit" onClick={() => setAusnahme(true)}>{t('test.ausnahme')}</button>}</section>}
    {zeigen && <>
      {grund.length > 0 && <GrundAufgaben grund={grund} durchgang={durchgang} zeilen={zeilen} pruefung={pruefung} vorschau={schritt === 'vorschau'} gestoppt={gestoppt || gesperrt} entfallen={entfallen} />}
      {karten.map(c => <Zusatzkarte key={c} code={c} durchgang={durchgang} zeilen={zeilen} pruefung={pruefung} vorschau={schritt === 'vorschau'} gestoppt={gestoppt || gesperrt} />)}
    </>}
    {(schritt === 'aufgaben' || gestoppt) && <p class="aktionen"><a class="knopf zweit" href="#test">{t('tests.zur_auswertung')}</a></p>}
  </article>
}

/** Status je Aufgabe mit Grund (03_Grundtest Regel 3); Warnzeichen laufen über den eigenen Knopf. */
function StatusWahl({ wert, grund, setzen, erlaubt, aus, bezug }) {
  return <div class="raster klein">
    <label class="feld"><span>{t('tests.durchfuehrung')}</span><select value={wert} disabled={aus} aria-label={bezug ? t('tests.durchfuehrung') + ' ' + bezug : undefined} onChange={e => setzen({ status: e.currentTarget.value })}>{erlaubt.map(x => <option key={x} value={x}>{t('test.status.' + x)}</option>)}</select></label>
    {wert !== 'abgeschlossen' && <label class="feld"><span>{t('tests.grund')}</span><select value={grund || ''} disabled={aus} aria-label={bezug ? t('tests.grund') + ' ' + bezug : undefined} onChange={e => setzen({ grund: e.currentTarget.value })}>
      <option value="">{t('tests.grund_offen')}</option>{TESTGRUENDE.filter(g => g !== 'warnzeichen').map(g => <option key={g} value={g}>{t('tests.gruende.' + g)}</option>)}</select></label>}
  </div>
}

/** „Beschwerden: aufhören“ speichert die Aufgabe als abgebrochen mit Warnzeichen; damit endet der ganze Durchgang (G11). */
function Warnknopf({ aus, ausloesen }) {
  return <button class="entfernen" disabled={aus} onClick={() => confirm(t('tests.warn_frage')) && ausloesen()}>{t('tests.warn')}</button>
}

/** Die Aufgaben des Grundtests; jede einzeln speicherbar und danach korrigierbar. */
function GrundAufgaben({ grund, durchgang, zeilen, pruefung, vorschau, gestoppt, entfallen }) {
  const [w, setW] = useState({ links: '', rechts: '', links_status: 'abgeschlossen', rechts_status: 'abgeschlossen', liege: '', liege_status: 'abgeschlossen', fuss: '', liege_anstr: 'mittel', gleich: 'ja',
    stuhl: '', stuhl_status: 'abgeschlossen', sitz: '', zaehl: 'selbst', stuhl_anstr: 'mittel' })
  const [gespeichert, setGespeichert] = useState({})
  const [bearbeiten, setBearbeiten] = useState({})
  const [timer, setTimer] = useState(null)
  const { signal, wecken } = useSignal()
  const beschaeftigt = useRef(false)
  useEffect(() => {
    if (!timer?.laeuft) return
    const id = setInterval(() => setTimer(x => {
      if (!x?.laeuft) return x
      const vergangen = (Date.now() - x.start) / 1000
      if (vergangen < VORLAUF_SEKUNDEN) return { ...x, vorlauf: Math.ceil(VORLAUF_SEKUNDEN - vergangen), rest: 30 }
      if (x.vorlauf) signal() // Startton erst nach dem Vorlauf
      const rest = Math.max(0, 30 - Math.floor(vergangen - VORLAUF_SEKUNDEN))
      if (rest === 0) { signal(); return { ...x, vorlauf: 0, rest, laeuft: false, fertig: true } }
      return { ...x, vorlauf: 0, rest }
    }), 200)
    return () => clearInterval(id)
  }, [timer?.laeuft])
  const frueher = zeilen.filter(f => f.durchgang_id !== durchgang)
  const aufgabe = (test) => pruefung?.aufgaben?.find(a => a.test === test)
  const warnIn = (teil) => (gespeichert[teil] || []).some(z => z.bedingungen?.abbruchgrund === 'warnzeichen')
  // Gesperrt: Vorschau, Tagesregel, fehlendes Hilfsmittel, gestoppter Durchgang; nach dem Speichern bis „Korrigieren“.
  const aus = (teil, test) => vorschau || gestoppt || aufgabe(test)?.moeglich === false || entfallen.includes(test) || (!!gespeichert[teil] && !bearbeiten[teil])
  const SperrText = ({ test }) => <>
    {entfallen.includes(test) && <p class="meldung hinweis-admin">{t('tests.entfaellt')}</p>}
    {aufgabe(test)?.moeglich === false && <p class="meldung hinweis-admin">{sperrText(aufgabe(test))}</p>}</>
  async function sichern(teil, liste) {
    if (beschaeftigt.current) return // Doppeltippen erzeugt keine zweite Zeile
    beschaeftigt.current = true
    try { await schreiben(teil, liste) } finally { beschaeftigt.current = false }
  }
  async function schreiben(teil, liste) {
    const alt = gespeichert[teil] || []
    const neu = []
    for (const [i, z] of liste.entries()) {
      const id = alt[i]?.id || uuid7()
      const daten = { durchgang_id: durchgang, seite: null, einheit: null, einheit_uebung_id: null, notiz: null, gemessen_am: alt[i]?.gemessen_am || jetztIso(), bedingungen: {}, ...z }
      await speichern('test_ergebnis', id, daten)
      neu.push({ id, ...daten })
    }
    // Weniger Zeilen als vorher: überzählige entfernen (eine Korrektur ersetzt, sie verdoppelt nichts).
    for (const x of alt.slice(liste.length)) await speichern('test_ergebnis', x.id, null, { loeschen: true })
    setGespeichert(g => ({ ...g, [teil]: neu }))
    setBearbeiten(b => ({ ...b, [teil]: false }))
  }
  const einheitVon = (test) => GRUNDTEST.find(a => a.test === test).einheit
  // Ein Warnzeichen ist immer eine eigene, neue Zeile: bereits gespeicherte Messungen bleiben unverändert (Regel 1).
  async function warn(teil, test, mehr = {}) {
    const id = uuid7()
    const daten = { durchgang_id: durchgang, seite: null, einheit: einheitVon(test), einheit_uebung_id: null, notiz: null, gemessen_am: jetztIso(), test, wert: null, status: 'abgebrochen', bedingungen: { abbruchgrund: 'warnzeichen', ...mehr } }
    await speichern('test_ergebnis', id, daten)
    setGespeichert(g => ({ ...g, [teil]: [...(g[teil] || []), { id, ...daten }] }))
    setBearbeiten(b => ({ ...b, [teil]: false }))
  }
  const auslassen = (teil, test) => sichern(teil, [{ test, einheit: einheitVon(test), wert: null, status: 'ausgelassen', bedingungen: { abbruchgrund: 'hilfsmittel_fehlt' } }])
  const grundBed = (status, g) => (g && status !== 'abgeschlossen' ? { abbruchgrund: g } : {})
  const bericht = (teil) => (gespeichert[teil] || []).map((z, i) => {
    const v = vergleich(z, frueher)
    return <p key={i} class="leise">{z.seite ? t('test.seite.' + z.seite) + ': ' : ''}{z.status !== 'abgeschlossen' ? t('test.status.' + z.status) + (z.bedingungen?.abbruchgrund ? ' (' + t('tests.gruende.' + z.bedingungen.abbruchgrund) + ')' : '') + ' · ' : ''}
      {z.status === 'teilweise' && z.wert !== null ? t('tests.teil_von', { wert: z.wert }) : t('test.vergleich.' + v.art, { differenz: v.differenz > 0 ? '+' + v.differenz : v.differenz, datum: v.frueher ? tagText(v.frueher.gemessen_am) : '' })}</p>
  })
  // Korrektur beginnt mit dem gespeicherten Stand (Status, Grund, Wert), nicht mit dem, was zuletzt im Formular stand.
  function korrigieren(teil) {
    const z = gespeichert[teil] || []
    const f = (x) => ({ status: x.status, grund: x.bedingungen?.abbruchgrund || '' })
    if (teil === 'knie') {
      const n = {}
      for (const x of z) if (x.seite) Object.assign(n, { [x.seite]: x.wert ?? '', [x.seite + '_status']: f(x).status, [x.seite + '_grund']: f(x).grund })
      setW(a => ({ ...a, ...n }))
    } else if (z[0]) {
      const v = teil === 'liege' ? 'liege' : 'stuhl'
      setW(a => ({ ...a, [v]: z[0].wert ?? z[0].bedingungen?.teilwert ?? '', [v + '_status']: z[0].status, [v + '_grund']: f(z[0]).grund }))
    }
    setBearbeiten(b => ({ ...b, [teil]: true }))
  }
  const Fuss = ({ teil, test }) => <div class="aktionen">
    {gespeichert[teil] && !bearbeiten[teil] && !warnIn(teil) && !gestoppt && <button class="zweit" onClick={() => korrigieren(teil)}>{t('tests.korrigieren')}</button>}
    {entfallen.includes(test) && !gespeichert[teil] && <button class="zweit" onClick={() => auslassen(teil, test)}>{t('tests.auslassen')}</button>}
  </div>
  const setze = (vorsilbe) => (x) => setW(a => ({ ...a, ...(x.status ? { [vorsilbe + '_status']: x.status } : {}), ...(x.grund !== undefined ? { [vorsilbe + '_grund']: x.grund } : {}) }))
  const unterschied = seitenunterschied(zeilen, durchgang)
  const knieAus = aus('knie', 'knie_wand'), liegeAus = aus('liege', 'wandliegestuetz'), stuhlAus = aus('stuhl', 'aufstehen_30s')
  const hatFrueheresLiegen = frueher.some(f => f.test === 'wandliegestuetz' && gueltig(f))
  return <>
    {grund.includes('knie_wand') && <section class="karte"><h3>{t('test.knie_wand')}</h3><p class="leise">{t('test.knie_wand_text')}</p><SperrText test="knie_wand" />
      <div class="raster klein">{['links', 'rechts'].map(s => <div key={s}>
        <Feld label={t('test.seite.' + s) + ' (cm)'} type="number" min="0" max="50" value={w[s]} disabled={knieAus} onInput={e => setW({ ...w, [s]: e.currentTarget.value })} />
        <StatusWahl wert={w[s + '_status']} grund={w[s + '_grund']} erlaubt={['abgeschlossen', 'unsicher', 'ausgelassen', 'abgebrochen']} aus={knieAus} setzen={setze(s)} bezug={t('test.seite.' + s)} /></div>)}</div>
      <div class="aktionen">
        <button class="zweit" disabled={knieAus} onClick={() => sichern('knie', ['links', 'rechts'].map(s => ({ test: 'knie_wand', seite: s, einheit: 'cm',
          wert: w[s + '_status'] === 'abgeschlossen' ? begrenzt(w[s], 0, 50) : null, status: w[s + '_status'] === 'abgeschlossen' && zahl(w[s]) === null ? 'unsicher' : w[s + '_status'], bedingungen: grundBed(w[s + '_status'], w[s + '_grund']) })))}>{t('test.speichern')}</button>
        {!bearbeiten.knie && <Warnknopf aus={knieAus} ausloesen={() => warn('knie', 'knie_wand')} />}
      </div>
      <Fuss teil="knie" test="knie_wand" />
      {bericht('knie')}{gespeichert.knie && unterschied !== null && <p class="leise">{t('test.seiten', { cm: unterschied })}</p>}
    </section>}
    {grund.includes('wandliegestuetz') && <section class="karte"><h3>{t('test.wandliegestuetz')}</h3><p class="leise">{t('test.wandliegestuetz_text')}</p><SperrText test="wandliegestuetz" />
      <div class="raster klein">
        <Feld label={t('test.wdh_von_5')} type="number" min="0" max="5" value={w.liege} disabled={liegeAus} onInput={e => setW({ ...w, liege: e.currentTarget.value === '' ? '' : String(Math.max(0, Math.min(5, Math.round(Number(e.currentTarget.value) || 0)))) })} />
        <Feld label={t('test.fussabstand')} type="number" min="0" max="500" value={w.fuss} disabled={liegeAus} onInput={e => setW({ ...w, fuss: e.currentTarget.value })} />
        <label class="feld"><span>{t('test.anstrengung')}</span><select value={w.liege_anstr} disabled={liegeAus} onChange={e => setW({ ...w, liege_anstr: e.currentTarget.value })}>{ANSTRENGUNG.map(x => <option key={x} value={x}>{t('test.anstr.' + x)}</option>)}</select></label>
        {hatFrueheresLiegen && <label class="feld"><span>{t('test.gleich')}</span><select value={w.gleich} disabled={liegeAus} onChange={e => setW({ ...w, gleich: e.currentTarget.value })}>{['ja', 'anders', 'weiss_nicht'].map(x => <option key={x} value={x}>{t('test.gleich.' + x)}</option>)}</select></label>}
      </div>
      <StatusWahl wert={w.liege_status} grund={w.liege_grund} erlaubt={['abgeschlossen', 'teilweise', 'unsicher', 'ausgelassen', 'abgebrochen']} aus={liegeAus} setzen={setze('liege')} />
      <div class="aktionen">
        <button class="zweit" disabled={liegeAus || (['abgeschlossen', 'teilweise'].includes(w.liege_status) && zahl(w.liege) === null)} onClick={() => {
          const bed = { ...(zahl(w.fuss) !== null ? { fussabstand_cm: begrenzt(w.fuss, 0, 500) } : {}), anstrengung: w.liege_anstr, ...(hatFrueheresLiegen ? { gleich_wie_letztes: w.gleich } : {}), ...grundBed(w.liege_status, w.liege_grund) }
          const n = zahl(w.liege)
          // Unter fünf: Teilaufgabe („3 von 5“), nie ein vollständiger Fünfersatz (G06); ohne Abschluss bleibt die Zahl nur Notiz.
          sichern('liege', [['ausgelassen', 'abgebrochen', 'unsicher'].includes(w.liege_status) ? { test: 'wandliegestuetz', einheit: 'wdh', wert: null, status: w.liege_status, bedingungen: { ...bed, ...(n !== null ? { teilwert: n } : {}) } }
            : { test: 'wandliegestuetz', einheit: 'wdh', wert: Math.min(5, n), status: n >= 5 && w.liege_status === 'abgeschlossen' ? 'abgeschlossen' : 'teilweise', bedingungen: bed }])
        }}>{t('test.speichern')}</button>
        {!bearbeiten.liege && <Warnknopf aus={liegeAus} ausloesen={() => warn('liege', 'wandliegestuetz', zahl(w.liege) !== null ? { teilwert: zahl(w.liege) } : {})} />}
      </div>
      <Fuss teil="liege" test="wandliegestuetz" />
      {bericht('liege')}
    </section>}
    {grund.includes('aufstehen_30s') && <section class="karte"><h3>{t('test.aufstehen')}</h3><p class="leise">{t('test.aufstehen_text')}</p><SperrText test="aufstehen_30s" />
      <p class="leise">{t('tests.signal_text', { s: VORLAUF_SEKUNDEN })}</p>
      <div class="testuhr" role="timer" aria-live="polite">
        <span class="gross">{timer?.vorlauf ? t('tests.vorlauf', { s: timer.vorlauf }) : (timer ? timer.rest : 30) + ' s'}</span>
        {!timer?.laeuft ? <div class="aktionen"><button class="zweit" onClick={signal} disabled={vorschau}>{t('tests.signal')}</button>
          <button class="los" disabled={stuhlAus} onClick={() => { wecken(); setTimer({ start: Date.now(), rest: 30, vorlauf: VORLAUF_SEKUNDEN, laeuft: true }) }}>{t('test.timer_start')}</button></div>
          : <button class="entfernen" onClick={() => setTimer({ ...timer, laeuft: false, abgebrochen: true })}>{t('test.timer_stopp')}</button>}</div>
      {timer?.abgebrochen && <p class="meldung fehler">{t('test.timer_abgebrochen')}</p>}
      <div class="raster klein">
        <Feld label={t('test.standpositionen')} type="number" min="0" max="100" value={w.stuhl} disabled={stuhlAus} onInput={e => setW({ ...w, stuhl: e.currentTarget.value })} />
        <Feld label={t('test.sitzhoehe')} type="number" min="0" max="200" value={w.sitz} disabled={stuhlAus} onInput={e => setW({ ...w, sitz: e.currentTarget.value })} />
        <label class="feld"><span>{t('test.zaehlweise')}</span><select value={w.zaehl} disabled={stuhlAus} onChange={e => setW({ ...w, zaehl: e.currentTarget.value })}><option value="selbst">{t('test.zaehl.selbst')}</option><option value="zweite_person">{t('test.zaehl.zweite_person')}</option></select></label>
        <label class="feld"><span>{t('test.anstrengung')}</span><select value={w.stuhl_anstr} disabled={stuhlAus} onChange={e => setW({ ...w, stuhl_anstr: e.currentTarget.value })}>{ANSTRENGUNG.map(x => <option key={x} value={x}>{t('test.anstr.' + x)}</option>)}</select></label>
      </div>
      <StatusWahl wert={w.stuhl_status} grund={w.stuhl_grund} aus={stuhlAus} setzen={setze('stuhl')}
        erlaubt={bearbeiten.stuhl && gespeichert.stuhl?.[0]?.status !== 'abgeschlossen' ? ['unsicher', 'ausgelassen', 'abgebrochen'] : ['abgeschlossen', 'unsicher', 'ausgelassen', 'abgebrochen']} />
      {!timer?.fertig && !timer?.abgebrochen && w.stuhl_status === 'abgeschlossen' && !gespeichert.stuhl && <p class="leise">{t('test.timer_noetig')}</p>}
      <div class="aktionen">
        <button class="zweit" disabled={stuhlAus || timer?.laeuft || (w.stuhl_status === 'abgeschlossen' && !(timer?.abgebrochen && !gespeichert.stuhl) && (zahl(w.stuhl) === null || (!timer?.fertig && !gespeichert.stuhl)))}
          onClick={() => {
            const bed = { ...(zahl(w.sitz) !== null ? { sitzhoehe_cm: begrenzt(w.sitz, 0, 200) } : {}), zaehlweise: w.zaehl, ...grundBed(w.stuhl_status, w.stuhl_grund) }
            sichern('stuhl', [w.stuhl_status !== 'abgeschlossen' ? { test: 'aufstehen_30s', einheit: 'wdh', wert: null, status: w.stuhl_status, bedingungen: bed }
              // Unterbrochen: kein Wert für 30 Sekunden, keine Hochrechnung (G08); ohne Zahl speicherbar.
              : timer?.abgebrochen && !gespeichert.stuhl ? { test: 'aufstehen_30s', einheit: 'wdh', wert: null, status: 'abgebrochen', bedingungen: { ...bed, abbruchgrund: 'unterbrochen' } }
                : { test: 'aufstehen_30s', einheit: 'wdh', wert: begrenzt(w.stuhl, 0, 100), status: 'abgeschlossen', bedingungen: { ...bed, anstrengung: w.stuhl_anstr } }])
          }}>{t('test.speichern')}</button>
        {!bearbeiten.stuhl && <Warnknopf aus={stuhlAus} ausloesen={() => { setTimer(x => (x ? { ...x, laeuft: false } : x)); warn('stuhl', 'aufstehen_30s') }} />}
      </div>
      <Fuss teil="stuhl" test="aufstehen_30s" />
      {bericht('stuhl')}
    </section>}
  </>
}

const ZAHLFELDER = { strecke_m: [0, 100000], pausen: [0, 100], stufe: [0, 100], frequenz: [0, 300], zeitgrenze_s: [1, 600], schritte: [0, 20], tiefe_mm: [0, 200], soll: [1, 50], halte_s: [1, 600], pause_s: [0, 1800] }
const GANZ = ['pausen', 'zeitgrenze_s', 'schritte', 'soll', 'halte_s', 'pause_s']
const TEXTFELDER = { geraet: 80, griff: 80, unterstuetzung: 80, armwinkel: 40, griffart: 40, passage: 80 }

/** Eine Zusatzkarte (03_Testkarten): Variante, Merkmale, Messwert oder Auswahl, Anstrengung, Status mit Grund; korrigierbar. A2 geführt. */
function Zusatzkarte({ code, durchgang, zeilen, pruefung, vorschau, gestoppt }) {
  const k = ZUSATZKARTEN[code]
  if (k.gefuehrt) return <A2 durchgang={durchgang} zeilen={zeilen} pruefung={pruefung} vorschau={vorschau} gestoppt={gestoppt} />
  return <Karte code={code} k={k} durchgang={durchgang} zeilen={zeilen} pruefung={pruefung} vorschau={vorschau} gestoppt={gestoppt} />
}

function Karte({ code, k, durchgang, zeilen, pruefung, vorschau, gestoppt }) {
  const test = 'zusatz_' + code
  const letzte = zeilen.filter(x => x.test === test && gemessen(x)).sort(neuesteZuerst)[0]
  const start = { variante: letzte?.bedingungen?.variante || k.varianten[0] || '', seite: '', wert: '', ergebnis: '', ergebnis2: '', anstrengung: '', status: 'abgeschlossen', grund: '', vertraut: false,
    ...Object.fromEntries(k.felder.filter(f => f !== 'anstrengung').map(f => [f, letzte?.bedingungen?.[f] ?? ''])) }
  const [w, setW] = useState(start)
  const [eigene, setEigene] = useState([])
  const [bearbeitet, setBearbeitet] = useState(null)
  const beschaeftigt = useRef(false)
  const aufgabe = pruefung?.aufgaben?.find(a => a.test === test)
  const koerp = koerperlich(test, w.variante)
  // Beobachtungen nach einem ohnehin unternommenen Versuch (B1–B4, B3 an der Wand) prüft keine Tagesregel und kein Befinden.
  const ruhig = !koerp
  const sperre = (!ruhig && (vorschau || gestoppt || aufgabe?.moeglich === false)) || (k.vertraut && !w.vertraut)
  const seiten = k.seiten_frei || (k.seiten || []).includes(w.variante)
  const ergebnisse = Array.isArray(k.ergebnisse) ? k.ergebnisse : k.ergebnisse?.[w.variante] || null
  const ergebnisse2 = k.ergebnis2?.[w.variante] || null
  const felder = k.felder.filter(f => f !== 'anstrengung' && (!k.nur?.[f] || k.nur[f].includes(w.variante)))
  const grenze = k.wert?.grenze ? zahl(w[k.wert.grenze]) : null
  const max = grenze ?? k.wert?.max
  const mitWert = !!k.wert
  const fehltPflicht = (w.status === 'abgeschlossen' && ((mitWert && zahl(w.wert) === null) || (ergebnisse && !w.ergebnis) || (seiten && !k.seiten_frei && !w.seite))) ||
    (w.status === 'teilweise' && mitWert && zahl(w.wert) === null) || (felder.includes('passage') && !String(w.passage || '').trim())
  async function sichern(warnzeichen = false) {
    if (beschaeftigt.current) return
    beschaeftigt.current = true
    try { await schreiben(warnzeichen) } finally { beschaeftigt.current = false }
  }
  async function schreiben(warnzeichen) {
    const bed = {}
    if (w.variante) bed.variante = w.variante
    for (const f of felder) {
      if (w[f] === '' || w[f] === null || w[f] === undefined) continue
      if (ZAHLFELDER[f]) { const n = begrenzt(w[f], ...ZAHLFELDER[f]); if (n !== null) bed[f] = GANZ.includes(f) ? Math.round(n) : n } else bed[f] = String(w[f]).trim().slice(0, TEXTFELDER[f] || 80)
    }
    if (w.anstrengung && k.felder.includes('anstrengung')) bed.anstrengung = w.anstrengung
    if (ergebnisse && w.ergebnis) bed.ergebnis = w.ergebnis
    if (ergebnisse2 && w.ergebnis2 && w.ergebnis === 'ja') bed.ergebnis2 = w.ergebnis2
    if (warnzeichen) bed.abbruchgrund = 'warnzeichen'
    else if (w.status !== 'abgeschlossen' && w.grund) bed.abbruchgrund = w.grund
    const n = mitWert ? begrenzt(w.wert, 0, k.wert.max) : null
    const status = warnzeichen ? 'abgebrochen' : w.status
    // Ein vorzeitiges Ende wird nicht hochgerechnet; ohne Abschluss kein Messwert, die Zahl bleibt als Teilwert.
    const wert = ['abgeschlossen', 'teilweise'].includes(status) && n !== null ? Math.min(n, max ?? n) : null
    if (!['abgeschlossen', 'teilweise'].includes(status) && n !== null) bed.teilwert = n
    // Ein Warnzeichen ist immer eine neue Zeile; eine gespeicherte Messung bleibt (Regel 1).
    const alt = bearbeitet && !warnzeichen ? eigene.find(x => x.id === bearbeitet) : null
    const id = alt?.id || uuid7()
    const daten = { durchgang_id: durchgang, test, seite: seiten && w.seite ? w.seite : null, wert, einheit: mitWert ? k.wert.einheit : null, status, bedingungen: bed,
      gemessen_am: alt?.gemessen_am || jetztIso(), einheit_uebung_id: null, notiz: null }
    await speichern('test_ergebnis', id, daten)
    setEigene(l => [...l.filter(x => x.id !== id), { id, ...daten }])
    setBearbeitet(null)
    // Bei Seitenaufgaben als Nächstes die andere Seite vorschlagen (jede Seite getrennt, Erholung dazwischen).
    setW(x => ({ ...x, wert: '', ergebnis: '', ergebnis2: '', status: 'abgeschlossen', grund: '', seite: seiten && !k.seiten_frei ? (x.seite === 'links' ? 'rechts' : x.seite === 'rechts' ? 'links' : '') : x.seite }))
  }
  const frueher = zeilen.filter(x => x.durchgang_id !== durchgang)
  return <section class="karte" aria-labelledby={'karte-' + code}>
    <h3 id={'karte-' + code}>{code} · {t('tests.karte.' + code)}</h3>
    <p><strong>{t('tests.frage.' + code)}</strong></p>
    <p class="leise">{t('tests.ablauf.' + code)}</p>
    <p class="leise">{!k.minuten ? t('tests.dauer_offen_kurz') : !k.koerperlich && k.minuten[1] === 1 ? t('tests.karte_dauer_eingabe') : t('tests.karte_dauer', { von: k.minuten[0], bis: k.minuten[1] })}</p>
    {!ruhig && aufgabe?.moeglich === false && <p class="meldung hinweis-admin">{sperrText(aufgabe)}</p>}
    {k.vertraut && <label class="schalter"><input type="checkbox" checked={w.vertraut} disabled={vorschau || gestoppt} onChange={e => setW({ ...w, vertraut: e.currentTarget.checked })} /><span>{t('tests.vertraut')}</span></label>}
    {letzte && <p class="leise">{t('tests.letzter_eintrag', { datum: tagText(letzte.gemessen_am) })}</p>}
    <div class="raster klein">
      {k.varianten.length > 0 && <label class="feld"><span>{t('tests.variante')}</span><select value={w.variante} disabled={sperre} onChange={e => setW({ ...w, variante: e.currentTarget.value, ergebnis: '', ergebnis2: '' })}>
        {k.varianten.map(v => <option key={v} value={v}>{t('tests.var.' + v)}</option>)}</select></label>}
      {seiten && <label class="feld"><span>{t('tests.seite')}</span><select value={w.seite} disabled={sperre} onChange={e => setW({ ...w, seite: e.currentTarget.value })}>
        <option value="">{k.seiten_frei ? t('tests.seite_keine') : t('tests.bitte_waehlen')}</option><option value="links">{t('test.seite.links')}</option><option value="rechts">{t('test.seite.rechts')}</option></select></label>}
      {felder.map(f => ZAHLFELDER[f]
        ? <Feld key={f} label={t('tests.feld.' + f)} type="number" min={ZAHLFELDER[f][0]} max={ZAHLFELDER[f][1]} step={GANZ.includes(f) ? 1 : 'any'} value={w[f]} disabled={sperre} onInput={e => setW({ ...w, [f]: e.currentTarget.value })} />
        : <Feld key={f} label={t('tests.feld.' + f)} maxLength={TEXTFELDER[f]} value={w[f]} disabled={sperre} onInput={e => setW({ ...w, [f]: e.currentTarget.value })} />)}
      {mitWert && <Feld label={t('tests.wert.' + code)} type="number" min="0" max={max} step="any" value={w.wert} disabled={sperre} onInput={e => setW({ ...w, wert: e.currentTarget.value })} />}
      {ergebnisse && <label class="feld"><span>{t('tests.ergebnis')}</span><select value={w.ergebnis} disabled={sperre} onChange={e => setW({ ...w, ergebnis: e.currentTarget.value })}>
        <option value="">{t('tests.bitte_waehlen')}</option>{ergebnisse.map(x => <option key={x} value={x}>{ergebnisText(code, x)}</option>)}</select></label>}
      {ergebnisse2 && w.ergebnis === 'ja' && <label class="feld"><span>{t('tests.ergebnis2.' + code)}</span><select value={w.ergebnis2} disabled={sperre} onChange={e => setW({ ...w, ergebnis2: e.currentTarget.value })}>
        <option value="">{t('tests.bitte_waehlen')}</option>{ergebnisse2.map(x => <option key={x} value={x}>{t('tests.erg2.' + code + '.' + x)}</option>)}</select></label>}
      {k.felder.includes('anstrengung') && <label class="feld"><span>{t('test.anstrengung')}</span><select value={w.anstrengung} disabled={sperre} onChange={e => setW({ ...w, anstrengung: e.currentTarget.value })}>
        <option value="">{t('tests.keine_angabe')}</option>{ANSTRENGUNG.map(x => <option key={x} value={x}>{t('test.anstr.' + x)}</option>)}</select></label>}
    </div>
    <StatusWahl wert={w.status} grund={w.grund} erlaubt={mitWert ? ['abgeschlossen', 'teilweise', 'unsicher', 'ausgelassen', 'abgebrochen'] : ['abgeschlossen', 'unsicher', 'ausgelassen', 'abgebrochen']} aus={sperre}
      setzen={x => setW({ ...w, ...(x.status ? { status: x.status } : {}), ...(x.grund !== undefined ? { grund: x.grund } : {}) })} />
    <div class="aktionen">
      <button class="zweit" disabled={sperre || fehltPflicht} onClick={() => sichern(false)}>{bearbeitet ? t('tests.korrektur_speichern') : t('test.speichern')}</button>
      {koerp && !bearbeitet && <Warnknopf aus={sperre} ausloesen={() => sichern(true)} />}
    </div>
    {eigene.map(x => {
      const v = vergleich(x, frueher)
      const warnzeile = x.bedingungen?.abbruchgrund === 'warnzeichen'
      return <p key={x.id} class="leise">{x.seite ? t('test.seite.' + x.seite) + ': ' : ''}
        {x.wert !== null ? wertText(test, x.wert, x.einheit) : x.bedingungen?.ergebnis ? ergebnisText(code, x.bedingungen.ergebnis) : t('test.status.' + x.status)}
        {x.bedingungen?.ergebnis2 ? ' · ' + t('tests.erg2.' + code + '.' + x.bedingungen.ergebnis2) : ''}
        {' · '}{v.kategorie ? t('tests.vergleich_kategorie', { datum: tagText(v.frueher.gemessen_am), vorher: v.frueher.ergebnis ? ergebnisText(code, v.frueher.ergebnis) : wertText(test, v.frueher.wert, x.einheit) })
          : t('test.vergleich.' + v.art, { differenz: v.differenz > 0 ? '+' + v.differenz : v.differenz, datum: v.frueher ? tagText(v.frueher.gemessen_am) : '' })}
        {!warnzeile && !(koerp && gestoppt) && <>{' '}<button class="zweit klein" onClick={() => { setBearbeitet(x.id); setW({ ...w, ...Object.fromEntries(Object.entries(x.bedingungen || {}).filter(([kk]) => kk in start)), seite: x.seite || '',
          wert: x.wert ?? x.bedingungen?.teilwert ?? '', ergebnis: x.bedingungen?.ergebnis || '', ergebnis2: x.bedingungen?.ergebnis2 || '', status: x.status, grund: x.bedingungen?.abbruchgrund || '', vertraut: true }) }}>{t('tests.korrigieren')}</button></>}</p>
    })}
  </section>
}

/**
 * A2 geführt (03_A2_Zugkraft, 03_A2_Einstiegsgewicht): Frage, Aufbau, letzter vergleichbarer Satz mit Datum, Lastfeld leer
 * nach Pause oder unsicherem Stand, erste Lastwahl mit Handhabungsfrage und bis zu drei Probezügen, Pause ohne Autostart,
 * ein Satz bis fünf (Klimmzug offen), Grund für das Ende. Die Probe zählt als Aktivität, nie als Bestwert.
 */
function A2({ durchgang, zeilen, pruefung, vorschau, gestoppt }) {
  const zustand = useZeilen('coach_zustand')
  const frueher = zeilen.filter(x => x.test === 'zusatz_A2')
  const letzte = frueher.filter(gemessen).sort(neuesteZuerst)[0]
  const lb = letzte?.bedingungen || {}
  const [frage, setFrage] = useState(null)
  const [zuletzt, setZuletzt] = useState({ antwort: '', zahl: '', datum: '' })
  const [aufbau, setAufbau] = useState({ variante: lb.variante || 'latzug', geraet: lb.geraet || '', griff: lb.griff || '', sitz: lb.sitz || '', unterstuetzung: lb.unterstuetzung || '' })
  const [schritt, setSchritt] = useState('frage')
  const [last, setLast] = useState({ kg: '', ohne: false })
  const [probe, setProbe] = useState({ zuege: '', beschwerden: '', kontrolle: '', geraet: false, gefuehl: '' })
  const [pause, setPause] = useState(null)
  const [satz, setSatz] = useState({ wdh: '', anstrengung: '', ausfuehrung: '', stoppgrund: '', kontrollverlust: false, geraet: false })
  const [ende, setEnde] = useState(null)
  const [jetzt, setJetzt] = useState(Date.now())
  const [geklaert, setGeklaert] = useState(false)
  useEffect(() => { if (!pause) return; const id = setInterval(() => setJetzt(Date.now()), 500); return () => clearInterval(id) }, [pause])
  if (!zustand) return null
  const abschnitt = zustand.find(z => z.daten.schluessel === 'abschnitt')?.daten.daten?.ab || null
  const klimmzug = a2Klimmzug(aufbau.variante)
  const aufgabe = pruefung?.aufgaben?.find(a => a.test === 'zusatz_A2')
  const sperre = vorschau || gestoppt || aufgabe?.moeglich === false || !!ende
  const aufbauDaten = Object.fromEntries(Object.entries(aufbau).map(([k, v]) => [k, typeof v === 'string' ? v.trim().slice(0, 80) || null : v])
    .filter(([k, v]) => v !== null && (k !== 'unterstuetzung' || aufbau.variante === 'klimmzug_unterstuetzt') && (k !== 'sitz' || !klimmzug)))
  const vorauswahl = a2Vorauswahl({ frueher, aufbau: aufbauDaten, abschnitt_ab: abschnitt })
  const lastWert = last.ohne ? 0 : begrenzt(last.kg, 0, 500)
  const lastText = (kg) => (Number(kg) === 0 ? t('tests.a2.ohne_scheiben') : t('tests.a2.kg', { kg: String(kg).replace('.', ',') }))
  const beschaeftigt = useRef(false)
  const zeile = async (daten) => {
    if (beschaeftigt.current) return null
    beschaeftigt.current = true
    try { const id = uuid7(); await speichern('test_ergebnis', id, { durchgang_id: durchgang, test: 'zusatz_A2', seite: null, gemessen_am: jetztIso(), einheit_uebung_id: null, notiz: null, ...daten }); return id } finally { beschaeftigt.current = false }
  }
  async function selbstauskunft() {
    // „Was ist dir zuletzt ohne Hilfe gelungen?“ bleibt als Selbstauskunft gekennzeichnet (ohne Messwert), nie ein Vergleichswert.
    if (zuletzt.antwort === 'mehrere' && zahl(zuletzt.zahl) !== null) {
      const datum = zuletzt.datum && zuletzt.datum <= heuteIso() ? new Date(zuletzt.datum + 'T12:00:00').toISOString() : jetztIso()
      await zeile({ wert: null, einheit: 'wdh', status: 'abgeschlossen', gemessen_am: datum, bedingungen: { quelle: 'selbst', variante: 'klimmzug', wdh: Math.round(begrenzt(zuletzt.zahl, 1, 1000)) } })
    }
    // Ohne freien Klimmzug zählt ein zugänglicher Zug als Ausgangswert; kein Fehlversuch als Eintrittskarte (Z01).
    setAufbau(a => ({ ...a, variante: frage === 'mehr' && zuletzt.antwort === 'mehrere' ? 'klimmzug' : 'latzug' }))
    setSchritt('aufbau')
  }
  function weiterNachAufbau() {
    // Nach einem Abbruch an diesem Aufbau zuerst die Ursache klären (03_A2_Einstiegsgewicht §4); erst dann Lastwahl.
    if (vorauswahl.art === 'klaeren' && !geklaert) return setSchritt('klaeren')
    if (klimmzug) return setSchritt('satz')
    if (vorauswahl.art === 'klaeren') { setLast({ kg: '', ohne: false }); return setSchritt(vorauswahl.danach === 'erstmal' ? 'handhabung' : 'lastwahl') }
    if (vorauswahl.art === 'vorschlag') { setLast({ kg: String(vorauswahl.letzter.wert), ohne: Number(vorauswahl.letzter.wert) === 0 }); return setSchritt('vorschlag') }
    if (vorauswahl.art === 'leer') { setLast({ kg: '', ohne: false }); return setSchritt('lastwahl') }
    setSchritt('handhabung')
  }
  async function probeFertig() {
    const n = Math.max(0, Math.min(3, Math.round(zahl(probe.zuege) ?? 0)))
    const folge = a2NachProbe({ beschwerden: probe.beschwerden === 'ja', kontrolle: probe.kontrolle, geraet_auffaellig: probe.geraet, gefuehl: probe.gefuehl })
    // Die Probe ist Aktivität, kein Messwert: Last nur als Bedingung, nie als Wert (nie Bestwert, nie Kurve).
    await zeile({ wert: null, einheit: 'kg', status: folge === 'abbruch' ? 'abgebrochen' : 'teilweise',
      bedingungen: { ...aufbauDaten, probe: true, wdh: n, ...(lastWert !== null ? { last_kg: lastWert } : {}),
        ...(folge === 'abbruch' ? { abbruchgrund: 'warnzeichen' } : folge === 'geraet' ? { abbruchgrund: 'geraet' } : folge === 'einweisung' ? { abbruchgrund: 'kontrolle' } : {}) } })
    if (folge === 'pause') { setPause({ start: Date.now(), sekunden: 120 }); setJetzt(Date.now()); setSchritt('pause') } else setEnde(folge)
  }
  async function satzFertig() {
    const e = a2Eintrag({ last_kg: klimmzug ? null : lastWert, wdh: Math.max(0, Math.round(zahl(satz.wdh) ?? 0)), anstrengung: satz.anstrengung || null, ausfuehrung: satz.ausfuehrung || null,
      stoppgrund: satz.stoppgrund || null, kontrollverlust: satz.kontrollverlust, geraet_auffaellig: satz.geraet, aufbau: aufbauDaten })
    const id = await zeile({ wert: e.wert, einheit: e.einheit, status: e.status, bedingungen: e.bedingungen })
    if (!id) return
    setEnde({ art: 'satz', eintrag: e, id })
  }
  const pauseRest = pause ? Math.max(0, pause.sekunden - Math.floor((jetzt - pause.start) / 1000)) : 0
  const knoepfe = (wert, setzen, werte, schluessel, name) => <div class="aktionen" role="group" aria-label={name}>{werte.map(x => <button key={x} class={wert === x ? 'los' : 'zweit'} aria-pressed={wert === x} disabled={sperre} onClick={() => setzen(x)}>{t(schluessel + x)}</button>)}</div>
  const probeUnvollstaendig = !probe.beschwerden || (probe.beschwerden === 'nein' && !probe.geraet && (!probe.kontrolle || (probe.kontrolle === 'ja' && !probe.gefuehl)))
  const satzN = zahl(satz.wdh)
  return <section class="karte" aria-labelledby="karte-A2">
    <h3 id="karte-A2">A2 · {t('tests.karte.A2')}</h3>
    {aufgabe?.moeglich === false && <p class="meldung hinweis-admin">{sperrText(aufgabe)}</p>}
    {schritt === 'frage' && <>
      <p><strong>{t('tests.a2.frage')}</strong></p>
      {knoepfe(frage, setFrage, ['staerker', 'erster', 'mehr', 'beides'], 'tests.a2.ziel.', t('tests.a2.frage'))}
      {frage === 'beides' && <p class="leise">{t('tests.a2.beides')}</p>}
      {frage && frage !== 'staerker' && <>
        <p>{t('tests.a2.zuletzt_frage')}</p>
        {knoepfe(zuletzt.antwort, x => setZuletzt({ ...zuletzt, antwort: x }), ['keiner', 'weiss_nicht', 'mehrere'], 'tests.a2.zuletzt.', t('tests.a2.zuletzt_frage'))}
        {zuletzt.antwort === 'mehrere' && <div class="raster klein"><Feld label={t('tests.a2.zuletzt_zahl')} type="number" min="1" max="100" value={zuletzt.zahl} onInput={e => setZuletzt({ ...zuletzt, zahl: e.currentTarget.value })} />
          <Feld label={t('tests.a2.zuletzt_datum')} type="date" max={heuteIso()} value={zuletzt.datum} onInput={e => setZuletzt({ ...zuletzt, datum: e.currentTarget.value })} /></div>}
      </>}
      <button class="zweit" disabled={sperre || !frage || (frage !== 'staerker' && !zuletzt.antwort)} onClick={() => (frage === 'staerker' ? setSchritt('aufbau') : selbstauskunft())}>{t('tests.weiter')}</button>
    </>}
    {schritt === 'aufbau' && <>
      <p class="leise">{t('tests.a2.aufbau_text')}</p>
      <div class="raster klein">
        <label class="feld"><span>{t('tests.variante')}</span><select value={aufbau.variante} disabled={sperre} onChange={e => setAufbau({ ...aufbau, variante: e.currentTarget.value })}>{ZUSATZKARTEN.A2.varianten.map(v => <option key={v} value={v}>{t('tests.var.' + v)}</option>)}</select></label>
        {['geraet', 'griff', ...(klimmzug ? [] : ['sitz']), ...(aufbau.variante === 'klimmzug_unterstuetzt' ? ['unterstuetzung'] : [])].map(f => <Feld key={f} label={t('tests.feld.' + f)} maxLength={80} value={aufbau[f]} disabled={sperre} onInput={e => setAufbau({ ...aufbau, [f]: e.currentTarget.value })} />)}
      </div>
      <button class="zweit" disabled={sperre} onClick={weiterNachAufbau}>{t('tests.weiter')}</button>
    </>}
    {schritt === 'klaeren' && <>
      <p class="meldung hinweis-admin">{t('tests.a2.klaeren.' + vorauswahl.grund, { datum: tagText(vorauswahl.gemessen_am) })}</p>
      <div class="aktionen"><button class="zweit" disabled={sperre} onClick={() => { setGeklaert(true); setLast({ kg: '', ohne: false }); setSchritt(klimmzug ? 'satz' : vorauswahl.danach === 'erstmal' ? 'handhabung' : 'lastwahl') }}>{t('tests.a2.geklaert')}</button>
        <button class="zweit" disabled={sperre} onClick={() => setEnde('offen_gelassen')}>{t('tests.a2.offen_lassen')}</button></div>
    </>}
    {schritt === 'vorschlag' && <>
      <p>{t('tests.a2.vorschlag', { last: lastText(vorauswahl.letzter.wert), datum: tagText(vorauswahl.letzter.gemessen_am) })}</p>
      <div class="aktionen"><button class="los" disabled={sperre} onClick={() => setSchritt('satz')}>{t('tests.a2.passt', { last: lastText(vorauswahl.letzter.wert) })}</button>
        <button class="zweit" disabled={sperre} onClick={() => { setLast({ kg: '', ohne: false }); setSchritt('lastwahl') }}>{t('tests.a2.andere_last')}</button>
        <button class="zweit" disabled={sperre} onClick={() => setEnde('offen_gelassen')}>{t('tests.a2.offen_lassen')}</button></div>
    </>}
    {(schritt === 'lastwahl' || schritt === 'erstlast') && <>
      {vorauswahl.letzter && <p class="leise">{t('tests.a2.verlauf', { datum: tagText(vorauswahl.letzter.gemessen_am), last: vorauswahl.letzter.wert !== null ? lastText(vorauswahl.letzter.wert) : t('tests.a2.last_unbekannt'),
        wdh: vorauswahl.letzter.wdh ?? '–', anstrengung: vorauswahl.letzter.anstrengung ? t('test.anstr.' + vorauswahl.letzter.anstrengung) : t('tests.keine_angabe') })}</p>}
      <p>{schritt === 'erstlast' ? t('tests.a2.erste_last') : t('tests.a2.neu_beurteilen')}</p>
      <div class="raster klein"><Feld label={t('tests.a2.last')} type="number" min="0" max="500" step="any" value={last.ohne ? '' : last.kg} disabled={sperre || last.ohne} onInput={e => setLast({ ...last, kg: e.currentTarget.value })} />
        <label class="schalter"><input type="checkbox" checked={last.ohne} disabled={sperre} onChange={e => setLast({ ...last, ohne: e.currentTarget.checked })} /><span>{t('tests.a2.ohne_scheiben')}</span></label></div>
      <p class="leise">{t('tests.a2.keine_rechnung')}</p>
      <div class="aktionen"><button class="los" disabled={sperre || lastWert === null} onClick={() => setSchritt('probe')}>{t('tests.a2.probe_starten')}</button>
        {schritt === 'lastwahl' && <button class="zweit" disabled={sperre || lastWert === null} onClick={() => setSchritt('satz')}>{t('tests.a2.direkt_satz')}</button>}</div>
    </>}
    {schritt === 'handhabung' && <>
      <p><strong>{t('tests.a2.handhabung')}</strong></p>
      <div class="aktionen"><button class="los" disabled={sperre} onClick={() => a2Freigabe({ absetzen_kontrolliert: true }) && setSchritt('erstlast')}>{t('tests.a2.hand.ja')}</button>
        <button class="zweit" disabled={sperre} onClick={() => setEnde('einweisung')}>{t('tests.a2.hand.nie')}</button>
        <button class="zweit" disabled={sperre} onClick={() => setEnde('einweisung')}>{t('tests.a2.hand.unsicher')}</button>
        <button class="zweit" disabled={sperre} onClick={() => setEnde('geraet')}>{t('tests.a2.hand.geraet')}</button></div>
    </>}
    {schritt === 'probe' && <>
      <p class="leise">{t('tests.a2.probe_text')}</p>
      <div class="raster klein"><Feld label={t('tests.a2.probezuege')} type="number" min="0" max="3" value={probe.zuege} disabled={sperre} onInput={e => setProbe({ ...probe, zuege: e.currentTarget.value })} /></div>
      <p>{t('tests.a2.p_beschwerden')}</p>{knoepfe(probe.beschwerden, x => setProbe({ ...probe, beschwerden: x }), ['nein', 'ja'], 'tests.jn.', t('tests.a2.p_beschwerden'))}
      {probe.beschwerden === 'nein' && <>
        <p>{t('tests.a2.p_kontrolle')}</p>{knoepfe(probe.kontrolle, x => setProbe({ ...probe, kontrolle: x }), ['ja', 'nein', 'unsicher'], 'tests.jnu.', t('tests.a2.p_kontrolle'))}
        <label class="schalter"><input type="checkbox" checked={probe.geraet} disabled={sperre} onChange={e => setProbe({ ...probe, geraet: e.currentTarget.checked })} /><span>{t('tests.a2.p_geraet')}</span></label>
        {probe.kontrolle === 'ja' && !probe.geraet && <><p>{t('tests.a2.p_gefuehl')}</p>{knoepfe(probe.gefuehl, x => setProbe({ ...probe, gefuehl: x }), ['sehr_leicht', 'gespuert', 'stark', 'unklar'], 'tests.a2.gefuehl.', t('tests.a2.p_gefuehl'))}</>}
      </>}
      <button class="zweit" disabled={sperre || probeUnvollstaendig} onClick={probeFertig}>{t('tests.weiter')}</button>
    </>}
    {schritt === 'pause' && <>
      <div class="testuhr" role="timer" aria-live="off"><span class="gross">{Math.floor(pauseRest / 60)}:{String(pauseRest % 60).padStart(2, '0')}</span></div>
      <p class="leise">{t('tests.a2.pause_text')}</p>
      <div class="aktionen"><button class="los" disabled={sperre} onClick={() => { setPause(null); setSchritt('satz') }}>{t('tests.a2.beginnen')}</button>
        <button class="zweit" disabled={sperre} onClick={() => setPause({ ...pause, sekunden: pause.sekunden + 60 })}>{t('tests.a2.mehr_zeit')}</button>
        <button class="zweit" disabled={sperre} onClick={() => { setPause(null); setEnde('beendet') }}>{t('tests.a2.beenden')}</button></div>
    </>}
    {schritt === 'satz' && !ende && <>
      <p class="leise">{aufbau.variante === 'schraeghang' ? t('tests.a2.schraeghang_text') : klimmzug ? t('tests.a2.klimmzug_text') : t('tests.a2.satz_text', { last: lastWert !== null ? lastText(lastWert) : '' })}</p>
      <div class="raster klein">
        <Feld label={klimmzug ? t('tests.a2.wdh_frei') : t('tests.a2.wdh_von_5')} type="number" min="0" max={klimmzug ? 200 : 5} value={satz.wdh} disabled={sperre}
          onInput={e => setSatz({ ...satz, wdh: klimmzug || e.currentTarget.value === '' ? e.currentTarget.value : String(Math.max(0, Math.min(5, Math.round(Number(e.currentTarget.value) || 0)))) })} />
        <label class="feld"><span>{t('test.anstrengung')}</span><select value={satz.anstrengung} disabled={sperre} onChange={e => setSatz({ ...satz, anstrengung: e.currentTarget.value })}><option value="">{t('tests.keine_angabe')}</option>{ANSTRENGUNG.map(x => <option key={x} value={x}>{t('test.anstr.' + x)}</option>)}</select></label>
        <label class="feld"><span>{t('tests.a2.ausfuehrung')}</span><select value={satz.ausfuehrung} disabled={sperre} onChange={e => setSatz({ ...satz, ausfuehrung: e.currentTarget.value })}><option value="">{t('tests.bitte_waehlen')}</option>{['wie_vereinbart', 'veraendert', 'unsicher'].map(x => <option key={x} value={x}>{t('tests.a2.ausf.' + x)}</option>)}</select></label>
        {(klimmzug || (satzN !== null && satzN < 5)) && <label class="feld"><span>{t('tests.a2.warum')}</span><select value={satz.stoppgrund} disabled={sperre} onChange={e => setSatz({ ...satz, stoppgrund: e.currentTarget.value })}><option value="">{t('tests.bitte_waehlen')}</option>{A2_STOPPGRUENDE.filter(x => x !== 'beschwerden').map(x => <option key={x} value={x}>{t('tests.a2.stopp.' + x)}</option>)}</select></label>}
      </div>
      {!klimmzug && <><label class="schalter"><input type="checkbox" checked={satz.kontrollverlust} disabled={sperre} onChange={e => setSatz({ ...satz, kontrollverlust: e.currentTarget.checked })} /><span>{t('tests.a2.kontrollverlust')}</span></label>
        <label class="schalter"><input type="checkbox" checked={satz.geraet} disabled={sperre} onChange={e => setSatz({ ...satz, geraet: e.currentTarget.checked })} /><span>{t('tests.a2.p_geraet')}</span></label></>}
      <div class="aktionen"><button class="zweit" disabled={sperre || satzN === null || !satz.ausfuehrung || ((klimmzug || satzN < 5) && !satz.stoppgrund)} onClick={satzFertig}>{t('test.speichern')}</button>
        <Warnknopf aus={sperre} ausloesen={async () => { const e = a2Eintrag({ last_kg: klimmzug ? null : lastWert, wdh: Math.round(satzN ?? 0), stoppgrund: 'beschwerden', aufbau: aufbauDaten }); await zeile({ wert: null, einheit: e.einheit, status: e.status, bedingungen: e.bedingungen }); setEnde('abbruch') }} /></div>
    </>}
    {typeof ende === 'string' && <p class={ende === 'abbruch' ? 'meldung fehler' : 'meldung hinweis-admin'} role="status">{t('tests.a2.ende.' + ende)}{ende === 'abbruch' ? ' ' + t('coach.hinweis.notruf') : ''}</p>}
    {ende?.art === 'satz' && <A2Rueckmeldung eintrag={ende.eintrag} id={ende.id} frueher={zeilen} abschnitt={abschnitt} />}
  </section>
}

function A2Rueckmeldung({ eintrag, id, frueher, abschnitt }) {
  const [zeit] = useState(jetztIso)
  const neu = { id, test: 'zusatz_A2', status: eintrag.status, wert: eintrag.wert, einheit: eintrag.einheit, bedingungen: eintrag.bedingungen, gemessen_am: zeit }
  const v = vergleich(neu, frueher)
  const a = testAuswertung(neu, frueher, { abschnitt_ab: abschnitt })
  const b = eintrag.bedingungen
  const was = eintrag.status === 'abgebrochen' ? t('tests.a2.r.abbruch') : eintrag.status === 'unsicher' ? t('tests.a2.r.unsicher')
    : eintrag.status === 'teilweise' ? (eintrag.einheit === 'wdh' ? t('tests.a2.r.klimmzug_teil', { wdh: eintrag.wert }) : t('tests.a2.r.teil', { wdh: b.teilwert ?? b.wdh, last: wertText('zusatz_A2', eintrag.wert, 'kg') }))
      : eintrag.einheit === 'wdh' ? t('tests.a2.r.klimmzug', { wdh: eintrag.wert }) : t('tests.a2.r.fuenf', { last: wertText('zusatz_A2', eintrag.wert, 'kg'), anstrengung: b.anstrengung ? t('test.anstr.' + b.anstrengung) : t('tests.keine_angabe') })
  return <div class="unterkarte" role="status">
    <p>{was}</p>
    {v.art === 'vergleich' && !v.kategorie && <p class="leise">{t('tests.a2.r.vergleich', { datum: tagText(v.frueher.gemessen_am), vorher: wertText('zusatz_A2', v.frueher.wert, eintrag.einheit), anstrengung: v.frueher.anstrengung ? t('test.anstr.' + v.frueher.anstrengung) : t('tests.keine_angabe') })}</p>}
    {v.art === 'erster' && <p class="leise">{t('test.vergleich.erster')}</p>}
    {v.art === 'neue_reihe' && <p class="leise">{t('test.vergleich.neue_reihe')}</p>}
    {a?.bestwert?.art === 'neu' && <p class="leise">{t('tests.aw.best.neu')}</p>}
    {eintrag.einstieg && <p class="leise">{t('tests.a2.r.merken')}</p>}
  </div>
}
