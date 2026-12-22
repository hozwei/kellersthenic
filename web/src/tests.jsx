// Tests (Fachkonzept 03): #test (was möchtest du testen, und wo stehst du), #test/lauf/<Aufgaben>/<Kennung> (ein Test, test-lauf.jsx).
// Alle Ergebnisse liegen zuerst auf dem Gerät (test_ergebnis) und werden abgeglichen. Die Regeln stehen in gemeinsam/coach/tests.js.
import { useState } from 'preact/hooks'
import { t } from './sprache.js'
import { aendern, speichern, uuid7 } from './speicher.js'
import { indexLesen } from './offline.js'
import { useWert, useZeilen } from './bestand.js'
import { verfuegbarHeute } from './tagespruefung.js'
import { Abschnitt, Buehne, Posten, Seite, Zeilenwahl, fest, melden, useEinmal } from './seite.jsx'
import { amTag, datumJahr, heuteDatum, mitVorzeichen, tagMonat, tagVon, zone } from './worte.js'
import { GRUND_IDS, dauerText, ergebnisWort, flach, gemessen, neuesteZuerst, seitenWort, testName, wertText } from './test-teile.jsx'
import { Durchgang } from './test-lauf.jsx'
import { GRUNDTEST_MINUTEN, ZUSATZCODES, ZUSATZKARTEN, ZUSATZTESTS, gueltig, seitenBefund, testAuswertung, testDauer, zusatzVorschlag } from '../../gemeinsam/coach/index.js'

/** Fokus eines Nebenziels aus dem Seitenbefund (A4 Seitstütz: seitliche Bauchmuskeln; A5 je Variante). Knie zur Wand misst die Beweglichkeit
 * im Sprunggelenk: kein Muskelfokus, der Kraftübungen bevorzugen würde; die Person kann ihn beim Bearbeiten setzen. */
const SEITEN_FOKUS = { zusatz_A4: ['bauch_seite'], 'zusatz_A5:huefte_einbeinig': ['gesaess'], 'zusatz_A5:waden_einbeinig': ['waden'] }

export function Tests({ teile = [] }) {
  if (teile[0] === 'lauf') return <Durchgang key={teile[1] || 'grund'} auswahl={(teile[1] || 'grund').split('+')} id={/^[0-9a-f-]{36}$/.test(teile[2] || '') ? teile[2] : null} />
  return <Uebersicht />
}

function Uebersicht() {
  const ergebnisse = useZeilen('test_ergebnis'), ziele = useZeilen('ziel'), profil = useZeilen('profil'), zustand = useZeilen('coach_zustand')
  const ix = useWert(indexLesen)
  const [grund, setGrund] = useState(GRUND_IDS)
  const [karten, setKarten] = useState([])
  if (!ergebnisse || !ziele || !profil || !zustand) return <Seite titel={t('tests.titel')} zurueck="mehr"><p class="weiteres">{t('allgemein.laedt')}</p></Seite>
  const tests = ergebnisse.map(flach).filter(x => x.test !== 'einschaetzung')
  const vorschlag = zusatzVorschlag({ ziele: ziele.map(z => z.daten), verfuegbar: ix ? verfuegbarHeute(ix, zustand) : [], zuordnung: ZUSATZTESTS, profil: profil[0]?.daten || {}, heute: heuteDatum() })
  const ganz = grund.length === GRUND_IDS.length, auswahl = [...(ganz ? ['grund'] : GRUND_IDS.filter(g => grund.includes(g))), ...ZUSATZCODES.filter(c => karten.includes(c))]
  const dauer = testDauer({ grund: ganz, einzeln: ganz ? 0 : grund.length, karten, erste: tests.some(x => x.test === 'zusatz_A2' && gemessen(x)) ? [] : ['A2'] })
  const zuletzt = (test) => tests.filter(x => x.test === test && gemessen(x) && x.status !== 'ausgelassen').sort(neuesteZuerst)[0]
  const wann = (test) => { const x = zuletzt(test); return x ? t('tests.zuletzt', { wann: amTag(tagVon(x.gemessen_am)) }) : null }
  const setze = (setzen) => (wert, an) => setzen(l => (an ? [...l, wert] : l.filter(x => x !== wert)))
  const kartenZeile = (x) => ({ wert: x.code, name: t('tests.karte.' + x.code), an: karten.includes(x.code), daten: { 'data-karte': x.code },
    zusatz: [t('tests.frage.' + x.code), !x.geraet && t('tests.ohne_geraet'), ZUSATZKARTEN[x.code].minuten === null && t('tests.dauer_offen_kurz'), wann('zusatz_' + x.code)].filter(Boolean).join(' · ') })
  return <Seite titel={t('tests.titel')} zurueck="mehr">
    <Buehne klasse="buehne-knapp"><h1 class="ansage">{t('tests.frage')}</h1>
      {auswahl.length > 0 ? <><p class="riesig riesig-klein" aria-live="polite">{dauer.von === dauer.bis ? dauer.bis : dauer.von + '–' + dauer.bis}<small>{t('heute.min')}</small></p>{dauer.offen && <p class="buehne-text">{dauerText(dauer)}</p>}</>
        : <p class="buehne-text">{t('tests.einleitung', { minuten: GRUNDTEST_MINUTEN })}</p>}
    </Buehne>
    <div class="eingabe eingabe-lang">
      <Abschnitt titel={t('tests.name.grundtest')} unter={t('tests.grund_text', { minuten: GRUNDTEST_MINUTEN })}>
        <Zeilenwahl art="checkbox" name="grund" legende={t('tests.name.grundtest')} setzen={setze(setGrund)} werte={GRUND_IDS.map(g => ({ wert: g, name: testName(g), an: grund.includes(g), zusatz: wann(g) }))} /></Abschnitt>
      <Abschnitt titel={t('tests.passt_zu_zielen')}>{vorschlag.vorschlag.length
        ? <Zeilenwahl art="checkbox" name="karten" legende={t('tests.passt_zu_zielen')} setzen={setze(setKarten)} werte={vorschlag.vorschlag.map(kartenZeile)} /> : <p class="leise">{t('tests.kein_vorschlag')}</p>}</Abschnitt>
      <details><summary>{t('tests.andere')}</summary><div class="auf-inhalt"><Zeilenwahl art="checkbox" name="weitere" legende={t('tests.andere')} setzen={setze(setKarten)} werte={vorschlag.weitere.map(kartenZeile)} /></div></details>
    </div>
    <Stand tests={tests} ziele={ziele} abschnitt={zustand.find(z => z.daten.schluessel === 'abschnitt')?.daten.daten?.ab || null} />
    <div class="daumen"><a class="hauptknopf" data-test-start href={auswahl.length ? '#test/lauf/' + auswahl.join('+') : undefined} role={auswahl.length ? undefined : 'link'} aria-disabled={!auswahl.length || undefined}>{t(auswahl.length ? 'tests.starten' : 'tests.erst_waehlen')}</a></div>
  </Seite>
}

/** Testauswertung (03_Testauswertung): je Aufgabe der letzte Stand mit Einstieg, Wiedereinstieg, letztem Test und Bestwert; Seitenbefunde. */
function Stand({ tests, ziele, abschnitt }) {
  const [tun] = useEinmal()
  const alle = [...GRUND_IDS, ...ZUSATZCODES.map(c => 'zusatz_' + c)]
  const reihen = alle.map(test => {
    const letzte = new Map()
    for (const x of tests.filter(y => y.test === test && gueltig(y)).sort(neuesteZuerst)) {
      const k = (x.seite || '') + '|' + (x.bedingungen?.variante ?? '')
      if (!letzte.has(k)) letzte.set(k, x)
    }
    return { test, letzte: [...letzte.values()].sort((a, b) => (a.seite === 'rechts') - (b.seite === 'rechts')), zuletzt: tests.filter(x => x.test === test && gemessen(x) && x.status !== 'ausgelassen').sort(neuesteZuerst)[0] }
  }).filter(r => r.zuletzt)
  if (!reihen.length) return null
  // Nur das aktuelle Paar zählt: eine neuere Teilwiederholung ohne beide Seiten erzeugt keinen alten Befund neu (§2 Punkt 1).
  const letzterDurchgang = (test) => tests.filter(x => x.test === test && x.durchgang_id && gemessen(x) && x.status !== 'ausgelassen').sort(neuesteZuerst)[0]?.durchgang_id
  const befunde = ['knie_wand', 'zusatz_A4', 'zusatz_A5'].map(test => letzterDurchgang(test) && seitenBefund(tests, test, { zone: zone(), durchgang_id: letzterDurchgang(test) })).filter(Boolean)
  const befundZeile = (b) => tests.find(x => x.durchgang_id === b.termine[1].durchgang_id && x.test === b.test && x.seite === b.seite)
  const entscheiden = (b, wahl) => tun(async () => {
    const zeile = befundZeile(b)
    if (!zeile) return
    let nebenziel_id = zeile.bedingungen?.nebenziel_id
    if (wahl === 'uebernommen') {
      // Nebenziel hinter den vorhandenen Zielen; ist es schon aktiv, bleibt es mit seiner Priorität (03_Testauswertung §3).
      const text = t('tests.nebenziel_text', { test: testName(b.test), seite: seitenWort(b.seite).toLowerCase() })
      const da = ziele.find(z => z.daten.aktiv && [text, t('tests.nebenziel_text', { test: testName(b.test), seite: seitenWort(b.seite) })].includes(z.daten.text))
      if (da) nebenziel_id = da.id
      else {
        nebenziel_id = uuid7()
        const w = b.seite === 'links' ? b.termine[1].links : b.termine[1].rechts
        // Ausgangswert ins eigene Feld (nicht als Kriterium) und ein Fokus aus der Aufgabe, damit der Coach für das Nebenziel plant
        // (schwaeche ohne Fokus hätte keinen Zielnutzen). Der Fokus lässt sich beim Bearbeiten ändern.
        const fokus = SEITEN_FOKUS[b.test === 'zusatz_A5' ? 'zusatz_A5:' + (zeile.bedingungen?.variante || '') : b.test] || []
        await speichern('ziel', nebenziel_id, { art: 'schwaeche', text, beobachtung: null, ausgangswert: t('tests.nebenziel_beobachtung', { wert: wertText(b.test, w, zeile.einheit), datum: datumJahr(zeile.gemessen_am) }),
          fokus, rang: ziele.filter(z => z.daten.aktiv).length + 1, aktiv: true, abschluss: null })
      }
      melden(t(da ? 'tests.nebenziel_da' : 'tests.nebenziel_ok'))
    }
    await aendern('test_ergebnis', zeile.id, { bedingungen: { ...zeile.bedingungen, hinweis: wahl, ...(nebenziel_id ? { nebenziel_id } : {}) } })
  })
  const zeilenText = (x, a) => {
    if (!a?.erster) return [t('tests.aw.ausgang')]
    const d = (f) => mitVorzeichen(Number(x.wert) - f.wert)
    const teile = [t('tests.aw.seit_beginn', { datum: datumJahr(a.erster.gemessen_am), wert: wertText(x.test, a.erster.wert, x.einheit), differenz: d(a.erster) })]
    if (a.wiedereinstieg?.heute) teile.push(t('tests.aw.wiedereinstieg_heute'))
    else if (a.wiedereinstieg) teile.push(t('tests.aw.seit_wiedereinstieg', { datum: datumJahr(a.wiedereinstieg.gemessen_am), wert: wertText(x.test, a.wiedereinstieg.wert, x.einheit), differenz: d(a.wiedereinstieg) }))
    if (a.letzter && a.letzter.id !== a.erster.id) teile.push(t('tests.aw.seit_letztem', { datum: datumJahr(a.letzter.gemessen_am), wert: wertText(x.test, a.letzter.wert, x.einheit), differenz: d(a.letzter) }))
    if (a.bestwert) teile.push(t('tests.aw.best.' + a.bestwert.art, { wert: wertText(x.test, a.bestwert.wert, x.einheit), datum: datumJahr(a.bestwert.gemessen_am) }))
    return teile
  }
  return <div class="weiteres" data-test-stand>
    {befunde.map(b => {
      const zeile = befundZeile(b), wahl = zeile?.bedingungen?.hinweis
      return <Abschnitt key={b.test} titel={t('tests.befund.titel', { test: testName(b.test), seite: seitenWort(b.seite).toLowerCase() })} data-befund={b.test}>
        <ul class="punkte">{b.termine.map(x => <li key={x.datum}>{fest(t('tests.befund.werte', { tag: tagMonat(x.datum), links: wertText(b.test, x.links, zeile?.einheit), rechts: wertText(b.test, x.rechts, zeile?.einheit) }))}</li>)}</ul>
        <p class="leise">{t('tests.befund.grenze')}</p>
        {wahl && wahl !== 'spaeter' ? <p>{t('tests.befund.gewaehlt.' + wahl)} <button type="button" class="textknopf" onClick={() => entscheiden(b, 'spaeter')}>{t('tests.befund.aendern')}</button></p>
          : <><button type="button" class="nebenknopf" data-befund-ja onClick={() => entscheiden(b, 'uebernommen')}>{t('tests.befund.uebernehmen')}</button>
            <div class="paar"><button type="button" class="nebenknopf" data-befund-spaeter aria-pressed={wahl === 'spaeter'} onClick={() => entscheiden(b, 'spaeter')}>{t('tests.befund.spaeter')}</button>
              <button type="button" class="nebenknopf" data-befund-nein onClick={() => entscheiden(b, 'nicht')}>{t('tests.befund.nicht')}</button></div></>}
      </Abschnitt>
    })}
    <Abschnitt titel={t('tests.stand')}><dl class="kennzeilen">{reihen.map(r => <div key={r.test} data-stand={r.test}><dt>{testName(r.test)}<small>{t('tests.zuletzt', { wann: amTag(tagVon(r.zuletzt.gemessen_am)) })}</small></dt>
      <dd>{r.letzte.map(x => { const was = [x.seite && seitenWort(x.seite), x.bedingungen?.variante && t('tests.var.' + x.bedingungen.variante)].filter(Boolean).join(', ')
        return <p key={x.id}>{was && was + ': '}{x.wert !== null && x.wert !== undefined ? <><b>{fest(wertText(x.test, x.wert, x.einheit))}</b><small>{zeilenText(x, testAuswertung(x, tests, { abschnitt_ab: abschnitt })).join(' · ')}</small></> : <b>{ergebnisWort(x.test.slice(7), x.bedingungen?.ergebnis)}</b>}</p> })}</dd></div>)}</dl></Abschnitt>
    <ul class="posten"><Posten href="#fortschritt/tests" titel={t('fortschritt.tests_verlauf')} /></ul>
    <p class="leise klein">{t('tests.aw.hinweis')}</p>
  </div>
}
