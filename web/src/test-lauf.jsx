// Ein Test von Anfang bis Ende: Befinden, Hilfsmittel, die gewählten Aufgaben einzeln, zum Schluss die Ergebnisse (Fachkonzept 03).
// Je Seite eine Aufgabe. Jede wird sofort gespeichert und lässt sich am Ende korrigieren; ein Warnzeichen beendet alles.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { tabellenLesen, uuid7 } from './speicher.js'
import { useZeilen } from './bestand.js'
import { lokalPlanen } from './coach-plan.js'
import { Abschnitt, Halt, Posten, Seite, Stellwert, Buehne, Wahl, Zeilenwahl, fest, useEinmal, zahlAus } from './seite.jsx'
import { Feld, Hinweis } from './teile.jsx'
import { useTon, useWach } from './signale.js'
import { grundText, jetztIso, testName, zahlText, zone } from './worte.js'
import { Befinden, GRUND_IDS, Grenze, StandBlatt, StoppKnopf, Testschritt, Weiter, aeltesteZuerst, anstrengungen, ausser, begrenzt, flach, gemessen, grundBed, istWarnzeichen, lauf, seitenWort, sperrText, standText, vergleichText, zeileSchreiben, zeilenErsetzen } from './test-teile.jsx'
import { Karte } from './test-karte.jsx'
import { Zugkraft } from './test-zugkraft.jsx'
import { GRUNDTEST, GRUNDTEST_MINUTEN, HILFSMITTEL, VORLAUF_SEKUNDEN, ZUSATZCODES, ZUSATZKARTEN, durchgangGestoppt, eingabeAusZeilen, entscheide, fehlendeHilfsmittel, gueltig, seitenunterschied, testDauer, warnzeichenHeute } from '../../gemeinsam/coach/index.js'
import { zahlDe } from '../../gemeinsam/auswertung.js'

/** Planung auf dem Gerät für die gewählten körperlichen Aufgaben (Tagesregel, Fristen, Müdigkeit; 01, 08). */
function usePruefung(tests, minuten, ausnahme, durchgang_id) {
  const [p, setP] = useState(undefined)
  const schluessel = tests.join(',')
  useEffect(() => {
    if (!tests.length) { setP(null); return }
    const anfrage = { aktion: 'test', minuten: Math.max(1, minuten || GRUNDTEST_MINUTEN), tests, durchgang_id, heute: ausnahme ? { ausnahme: 'test_heute' } : {} }
    // Ohne Katalog auf dem Gerät plant lokalPlanen nicht; Tagesregel, Termine und Erholung brauchen ihn nicht (Rückfall ohne Übungen).
    const ohneKatalog = async () => {
      const z = {}
      for (const [tab, liste] of Object.entries(await tabellenLesen(['profil', 'ziel', 'sporttag', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'test_ergebnis', 'coach_zustand']))) z[tab] = liste.map(r => ({ id: r.id, geaendert_geraet: r.geaendert_geraet ?? null, daten: r.daten }))
      return entscheide(eingabeAusZeilen(z, { uebungen: [], verfuegbar: [], version: null, jetzt: jetztIso(), zone: zone(), anfrage }))
    }
    lokalPlanen(anfrage).then(e => e || ohneKatalog()).then(setP).catch(() => setP({ art: 'FEHLER', grund: { schluessel: 'tests.pruefung_fehlt', werte: {} } }))
  }, [schluessel, minuten, ausnahme])
  return p
}
const Laedt = () => <Seite titel={t('tests.titel')} zurueck="test" leiste={false}><p class="weiteres">{t('allgemein.laedt')}</p></Seite>
const codeVon = (s) => (s.startsWith('zusatz_') ? s.slice(7) : null)
/** Aufgaben ohne Belastung (Beobachtungen nach einem ohnehin unternommenen Versuch): keine Tagesregel, kein Befinden. */
const ruhig = (s) => !!codeVon(s) && !ZUSATZKARTEN[codeVon(s)].koerperlich

export function Durchgang({ auswahl, id }) {
  const ergebnisse = useZeilen('test_ergebnis')
  const [durchgang] = useState(() => { lauf.stufe = null; return id || uuid7() })
  // Die Kennung steht in der Adresse: Neuladen bleibt im selben Test (ein Warnzeichen darin bleibt wirksam).
  useEffect(() => { if (!id) history.replaceState(history.state, '', '#test/lauf/' + auswahl.join('+') + '/' + durchgang) }, [])
  const [ort, setOrt] = useState(null)
  const [zeile, setZeile] = useState(null)
  const [vomEnde, setVomEnde] = useState(false)
  const [antwort, setAntwort] = useState(null)
  const [fehlt, setFehlt] = useState([])
  const [ausnahme, setAusnahme] = useState(false)
  const grund = auswahl.includes('grund') ? GRUND_IDS : GRUND_IDS.filter(g => auswahl.includes(g))
  const karten = ZUSATZCODES.filter(c => auswahl.includes(c))
  const koerper = [...grund, ...karten.filter(c => ZUSATZKARTEN[c].koerperlich || ZUSATZKARTEN[c].koerperlich_bei).map(c => 'zusatz_' + c)]
  const zeilen = useMemo(() => (ergebnisse || []).map(flach), [ergebnisse])
  const ganz = grund.length === GRUND_IDS.length
  const dauer = testDauer({ grund: ganz, einzeln: ganz ? 0 : grund.length, karten, erste: zeilen.some(x => x.test === 'zusatz_A2' && gemessen(x)) ? [] : ['A2'] })
  const pruefung = usePruefung(koerper, dauer.bis, ausnahme, durchgang), anfang = useRef(null)
  if (!ergebnisse || pruefung === undefined) return <Laedt />
  if (!grund.length && !karten.length) return <Testschritt frage={t('tests.keine_auswahl')} daumen={<a class="hauptknopf" href="#test">{t('tests.zur_auswahl')}</a>} />

  const belastet = koerper.some(s => !ruhig(s)), folge = [...(belastet ? ['befinden'] : []), ...(grund.length ? ['hilfsmittel'] : []), ...grund, ...karten.map(c => 'zusatz_' + c), 'ende']
  const eigene = (test) => zeilen.filter(x => x.durchgang_id === durchgang && x.test === test).sort(aeltesteZuerst)
  const entfallen = fehlendeHilfsmittel(fehlt)
  // Ein Warnzeichen stoppt diesen Test und alle körperlichen Testaufgaben des Tages (auch in einem neuen Test).
  const gestoppt = durchgangGestoppt(zeilen, durchgang) || warnzeichenHeute(zeilen, jetztIso(), zone())
  const gesperrt = !!pruefung && pruefung.art !== 'TEST' && !(gestoppt && pruefung.art === 'STOPP')
  const vorschau = antwort === 'unsicher'
  const zu = gestoppt || gesperrt || antwort === 'nicht'
  const erledigt = (s) => {
    const l = eigene(s).filter(x => !istWarnzeichen(x) && gemessen(x)), k = codeVon(s) && ZUSATZKARTEN[codeVon(s)], letzte = l.at(-1)
    return l.length > 0 && !((k?.seiten || []).includes(letzte.bedingungen?.variante) && new Set(l.map(x => x.seite)).size < 2 && letzte.status === 'abgeschlossen')
  }
  /** Kommt dieser Schritt noch? Ruhige Karten immer, Belastung nur, wenn heute nichts dagegen spricht. */
  const kommtNoch = (s, geschlossen, ansehen) => s === 'ende' || (ruhig(s) ? !erledigt(s) : !geschlossen && (s === 'hilfsmittel' ? grund.some(g => ansehen || !erledigt(g)) : ansehen || (!entfallen.includes(s) && !erledigt(s))))
  // Nach einem Neuladen geht es mit der ersten offenen Aufgabe weiter; eine Belastung beginnt immer mit dem Befinden.
  anfang.current ??= belastet ? 'befinden' : folge.find(s => kommtNoch(s, zu, vorschau))
  const jetzt = ort ?? anfang.current
  const gehe = (s) => { setZeile(null); setVomEnde(false); setOrt(s) }
  const weiter = (geschlossen = zu, ansehen = vorschau) => gehe((!vomEnde && folge.slice(folge.indexOf(jetzt) + 1).find(s => kommtNoch(s, geschlossen, ansehen))) || 'ende')
  const namen = folge.slice(0, -1).map(s => (s === 'befinden' ? t('tests.befinden.frage') : s === 'hilfsmittel' ? t('tests.hilfsmittel.frage') : testName(s)))
  const weg = { n: namen.length, nr: Math.min(namen.length, folge.indexOf(jetzt) + 1), namen }
  const aufgabe = pruefung?.aufgaben?.find(a => a.test === jetzt)
  const etwasDa = zeilen.some(x => x.durchgang_id === durchgang)
  const raus = (daraus) => (folge.slice(folge.indexOf(jetzt) + 1).some(s => ruhig(s) && !erledigt(s)) || etwasDa ? <Weiter tun={() => weiter(true)}>{t('tests.weiter')}</Weiter> : <a class="hauptknopf" href="#test">{daraus}</a>)

  if (jetzt !== 'ende' && !ruhig(jetzt)) {
    if (gestoppt) return <Testschritt weg={weg} stufe="gestoppt" frage={t('tests.gestoppt_titel')} daumen={raus(t('tests.zur_auswahl'))}>
      <Hinweis art="fehler">{t('tests.gestoppt')} {t('coach.hinweis.notruf')}</Hinweis></Testschritt>
    if (antwort === 'nicht') return <Testschritt weg={weg} stufe="nicht" frage={t('tests.befinden.ende_titel')} text={t('tests.befinden.ende')} daumen={raus(t('tests.zur_auswahl'))} />
    if (jetzt === 'befinden' || (belastet && !antwort)) return <Befinden weg={weg} dauer={dauer} setzen={a => { setAntwort(a); if (a !== 'nicht') weiter(false, a === 'unsicher') }} />
    if (gesperrt) return <Testschritt weg={weg} stufe="gesperrt" frage={t('tests.gesperrt_titel')} text={grundText(pruefung.grund)}
      daumen={<>{pruefung.art === 'BOULDERFREIHALTEN' && <button type="button" class="nebenknopf" data-trotzdem onClick={() => setAusnahme(true)}>{t('test.ausnahme')}</button>}{raus(t('tests.zur_auswahl'))}</>} />
    if (jetzt === 'hilfsmittel') return <Hilfsmittel weg={weg} grund={grund} fehlt={fehlt} setzen={setFehlt} weiter={async () => {
      for (const s of grund) if (!vorschau && entfallen.includes(s) && !eigene(s).length) await zeileSchreiben(durchgang, { test: s, einheit: einheitVon(s), status: 'ausgelassen', bedingungen: { abbruchgrund: 'hilfsmittel_fehlt' } })
      weiter()
    }} />
    if (vorschau) return <Ansehen weg={weg} test={jetzt} weiter={() => weiter()} />
    if (aufgabe?.moeglich === false) return <Testschritt weg={weg} stufe={jetzt} frage={testName(jetzt)} text={sperrText(aufgabe)} daumen={<Weiter tun={() => weiter()} />} />
  }
  const eigen = { weg, durchgang, zeilen, eigene: eigene(jetzt), frueher: zeilen.filter(x => x.durchgang_id !== durchgang), weiter: () => weiter() }
  // Beschwerden: immer eine eigene, neue Zeile; bereits gespeicherte Messungen bleiben unverändert (Regel 1).
  const stopp = (mehr = {}) => zeileSchreiben(durchgang, { test: jetzt, einheit: einheitVon(jetzt), status: 'abgebrochen', bedingungen: { ...mehr, abbruchgrund: 'warnzeichen' } })
  if (jetzt === 'knie_wand') return <KnieWand {...eigen} stopp={stopp} />
  if (jetzt === 'wandliegestuetz') return <Wandliegestuetz {...eigen} stopp={stopp} />
  if (jetzt === 'aufstehen_30s') return <Aufstehen {...eigen} stopp={stopp} />
  if (jetzt === 'zusatz_A2') return <Zugkraft {...eigen} />
  if (jetzt !== 'ende') return <Karte {...eigen} key={jetzt + (zeile || '')} code={codeVon(jetzt)} zeile={zeile} geschlossen={zu || vorschau || aufgabe?.moeglich === false} befinden={antwort} setBefinden={setAntwort} grundZu={aufgabe?.moeglich === false ? sperrText(aufgabe) : gesperrt ? grundText(pruefung.grund) : null} />
  return <Ende folge={folge} eigene={eigene} frueher={eigen.frueher} zeilen={zeilen} durchgang={durchgang} zu={zu || vorschau} oeffnen={(s, z) => { setZeile(z || null); setVomEnde(true); setOrt(s) }} />
}
const einheitVon = (test) => GRUNDTEST.find(a => a.test === test)?.einheit ?? null

function Hilfsmittel({ weg, grund, fehlt, setzen, weiter }) {
  const [tun, laeuft] = useEinmal()
  const noetig = HILFSMITTEL.filter(h => GRUNDTEST.some(a => grund.includes(a.test) && a.braucht.includes(h)))
  return <Testschritt weg={weg} stufe="hilfsmittel" frage={t('tests.hilfsmittel.frage')} text={t('tests.hilfsmittel.hinweis')} daumen={<Weiter laeuft={laeuft} tun={() => tun(weiter)} />}>
    <Zeilenwahl art="checkbox" name="hilfsmittel" legende={t('tests.hilfsmittel.frage')} setzen={(h, an) => setzen(an ? fehlt.filter(x => x !== h) : [...fehlt, h])}
      werte={noetig.map(h => ({ wert: h, name: t('tests.hilfsmittel.' + h), an: !fehlt.includes(h), zusatz: fehlt.includes(h) ? t('tests.hilfsmittel.entfaellt', { was: GRUNDTEST.filter(a => grund.includes(a.test) && a.braucht.includes(h)).map(a => testName(a.test)).join(', ') }) : null }))} />
  </Testschritt>
}

const TEXT = { knie_wand: 'test.knie_wand_text', wandliegestuetz: 'test.wandliegestuetz_text', aufstehen_30s: 'test.aufstehen_text' }
function Ansehen({ weg, test, weiter }) {
  return <Testschritt weg={weg} stufe={test} frage={testName(test)} text={codeVon(test) ? t('tests.frage.' + codeVon(test)) : t(TEXT[test])} daumen={<Weiter tun={weiter} />}>
    {codeVon(test) && t('tests.ablauf.' + codeVon(test)) && <p>{t('tests.ablauf.' + codeVon(test))}</p>}
    <Hinweis>{t('tests.befinden.vorschau')}</Hinweis>
  </Testschritt>
}

/** Fuß einer Aufgabe: speichern, und in kleiner Schrift aufhören bei Beschwerden. */
const Fuss = ({ fehlt, laeuft, sichern, stopp, korrektur }) => <><Weiter fehlt={fehlt} laeuft={laeuft} tun={sichern}>{t(korrektur ? 'tests.korrektur_speichern' : 'tests.speichern_weiter')}</Weiter>{!korrektur && <StoppKnopf tun={stopp} />}</>
const NichtGeschafft = ({ tun }) => <ul class="posten"><Posten tun={tun} titel={t('tests.nicht_geschafft')} data-nicht-geschafft /></ul>

/** Knie zur Wand: je Seite ein Abstand oder ein Grund, warum es keinen gibt. */
function KnieWand({ weg, durchgang, eigene, weiter, stopp }) {
  const alt = (s) => eigene.filter(x => x.seite === s && !istWarnzeichen(x)).at(-1)
  const [w, setW] = useState(() => Object.fromEntries(['links', 'rechts'].map(s => [s, { wert: zahlText(alt(s)?.wert), ...(alt(s) && alt(s).status !== 'abgeschlossen' ? { status: alt(s).status, grund: alt(s).bedingungen?.abbruchgrund || '' } : {}) }])))
  const [blatt, setBlatt] = useState(false)
  const [tun, laeuft] = useEinmal()
  const seiten = ['links', 'rechts'], leer = seiten.some(s => !w[s].status && zahlAus(w[s].wert) === null), gross = seiten.some(s => !w[s].status && ausser(w[s].wert, 0, 50))
  const schreiben = (n) => tun(async () => {
    await zeilenErsetzen(durchgang, eigene, seiten.map(s => ({ test: 'knie_wand', seite: s, einheit: 'cm', wert: n[s].status ? null : begrenzt(n[s].wert, 0, 50), status: n[s].status || 'abgeschlossen', bedingungen: grundBed(n[s].status || 'abgeschlossen', n[s].grund) })))
    weiter()
  })
  return <Testschritt weg={weg} stufe="knie_wand" frage={testName('knie_wand')} text={t('test.knie_wand_text')}
    buehne={<div class="stellwerte">{seiten.map(s => (w[s].status ? null : <Stellwert key={s} name={s} label={seitenWort(s) + ' (cm)'} einheit={t('tests.cm_seite', { seite: seitenWort(s).toLowerCase() })} max={50} start={8} wert={w[s].wert} setzen={wert => setW(a => ({ ...a, [s]: { ...a[s], wert } }))} />))}</div>}
    daumen={<Fuss korrektur={eigene.length > 0} fehlt={leer ? t('tests.erst_seiten') : gross ? t('tests.erst_wert') : null} laeuft={laeuft} sichern={() => schreiben(w)} stopp={() => stopp()} />}
    blatt={blatt && <StandBlatt seiten erlaubt={['unsicher', 'ausgelassen', 'abgebrochen']} zu={() => setBlatt(false)} setzen={({ status, grund, seite }) => {
      const n = { ...w }
      for (const s of seite === 'beide' ? seiten : [seite]) n[s] = { wert: '', status, grund }
      setW(n)
      if (seite === 'beide') schreiben(n)
    }} />}>
    {gross && <Grenze v={seiten.map(s => w[s].wert).find(v => ausser(v, 0, 50))} max={50} />}
    {seiten.filter(s => w[s].status).map(s => <p key={s}><b>{seitenWort(s)}:</b> {t('test.status.' + w[s].status)}{w[s].grund ? ' (' + t('tests.gruende.' + w[s].grund) + ')' : ''} <button type="button" class="textknopf" onClick={() => setW({ ...w, [s]: { wert: '' } })}>{t('tests.doch_messen')}</button></p>)}
    <NichtGeschafft tun={() => setBlatt(true)} />
  </Testschritt>
}

/** Fünf Wandliegestütze: unter fünf ist es eine Teilaufgabe („3 von 5“), nie ein vollständiger Fünfersatz. */
function Wandliegestuetz({ weg, durchgang, zeilen, eigene, frueher, weiter, stopp }) {
  const alt = eigene.filter(x => !istWarnzeichen(x)).at(-1), b = alt?.bedingungen || {}
  const [w, setW] = useState({ n: zahlText(alt?.wert ?? b.teilwert), fuss: zahlText(b.fussabstand_cm), anstrengung: b.anstrengung || 'mittel', gleich: b.gleich_wie_letztes || 'ja' })
  const [blatt, setBlatt] = useState(false)
  const [tun, laeuft] = useEinmal()
  const hatFrueheres = frueher.some(f => f.test === 'wandliegestuetz' && gueltig(f)), n = zahlAus(w.n)
  const schreiben = (status, grund) => tun(async () => {
    const bed = { ...(zahlAus(w.fuss) !== null ? { fussabstand_cm: begrenzt(w.fuss, 0, 500) } : {}), anstrengung: w.anstrengung, ...(hatFrueheres ? { gleich_wie_letztes: w.gleich } : {}), ...grundBed(status, grund) }
    const zahl = n === null ? null : Math.min(5, n)
    await zeilenErsetzen(durchgang, eigene, [['ausgelassen', 'abgebrochen', 'unsicher'].includes(status) || (status === 'teilweise' && zahl === null)
      ? { test: 'wandliegestuetz', einheit: 'wdh', wert: null, status, bedingungen: { ...bed, ...(zahl !== null ? { teilwert: zahl } : {}) } }
      : { test: 'wandliegestuetz', einheit: 'wdh', wert: zahl, status: zahl >= 5 && status === 'abgeschlossen' ? 'abgeschlossen' : 'teilweise', bedingungen: bed }])
    weiter()
  })
  return <Testschritt weg={weg} stufe="wandliegestuetz" frage={testName('wandliegestuetz')} text={t('test.wandliegestuetz_text')}
    buehne={<div class="stellwerte"><Stellwert name="liege" label={t('test.wdh_von_5')} einheit={t('tests.einheit_von_5')} max={5} start={5} wert={w.n} setzen={v => setW(a => ({ ...a, n: v === '' ? '' : String(Math.min(5, Number(v) || 0)) }))} /></div>}
    daumen={<Fuss korrektur={!!alt} fehlt={n === null ? t('tests.erst_zahl') : null} laeuft={laeuft} sichern={() => schreiben('abgeschlossen')} stopp={() => stopp(n !== null ? { teilwert: n } : {})} />}
    blatt={blatt && <StandBlatt erlaubt={['teilweise', 'unsicher', 'ausgelassen', 'abgebrochen']} stand={alt} zu={() => setBlatt(false)} setzen={x => schreiben(x.status, x.grund)} />}>
    <Abschnitt titel={t('tests.wie_anstrengend')}><Wahl name="liege-anstrengung" legende={t('test.anstrengung')} werte={anstrengungen()} wert={w.anstrengung} setzen={anstrengung => setW({ ...w, anstrengung })} /></Abschnitt>
    {hatFrueheres && <Abschnitt titel={t('test.gleich')}><Wahl name="liege-gleich" legende={t('test.gleich')} werte={['ja', 'anders', 'weiss_nicht'].map(x => [x, t('test.gleich.' + x)])} wert={w.gleich} setzen={gleich => setW({ ...w, gleich })} /></Abschnitt>}
    <Feld label={t('test.fussabstand')} type="number" inputMode="numeric" min="0" max="500" value={w.fuss} onInput={e => setW({ ...w, fuss: e.currentTarget.value })} />
    <NichtGeschafft tun={() => setBlatt(true)} />
  </Testschritt>
}

/** Aufstehen in 30 Sekunden: Vorlauf, Startton, Schlusston, dann die Zahl. Eine Unterbrechung ergibt keinen Wert (G08). */
function Aufstehen({ weg, durchgang, eigene, weiter, stopp }) {
  const alt = eigene.filter(x => !istWarnzeichen(x)).at(-1), b = alt?.bedingungen || {}
  const [w, setW] = useState({ n: zahlText(alt?.wert), sitz: zahlText(b.sitzhoehe_cm), zaehl: b.zaehlweise || 'selbst', anstrengung: b.anstrengung || 'mittel' })
  const [uhr, setUhr] = useState(null)
  const [blatt, setBlatt] = useState(false)
  const [tun, laeuft] = useEinmal()
  const ton = useTon(), wach = useWach()
  const signal = (name) => { ton.spielen(name); try { navigator.vibrate?.(300) } catch {} }
  useEffect(() => {
    if (!uhr?.laeuft) return
    const takt = setInterval(() => setUhr(x => {
      if (!x?.laeuft) return x
      const jetzt = Date.now()
      // Lücke zwischen zwei Takten: Bildschirm gesperrt oder App im Hintergrund. Kein gültiger Wert für 30 Sekunden (G08).
      if (x.takt && jetzt - x.takt > 1500) return { ...x, laeuft: false, abgebrochen: true }
      const n = { ...x, takt: jetzt }, vergangen = (jetzt - n.start) / 1000
      if (vergangen < VORLAUF_SEKUNDEN) return { ...n, vorlauf: Math.ceil(VORLAUF_SEKUNDEN - vergangen), rest: 30 }
      if (n.vorlauf) signal('halten') // Startton erst nach dem Vorlauf
      const rest = Math.max(0, 30 - Math.floor(vergangen - VORLAUF_SEKUNDEN))
      if (rest === 0) { signal('ende'); return { ...n, vorlauf: 0, rest, laeuft: false, fertig: true } }
      return { ...n, vorlauf: 0, rest }
    }), 200)
    return () => { clearInterval(takt); wach.aus() }
  }, [uhr?.laeuft])
  const start = async () => { await ton.bereit(); wach.an(); setUhr({ start: Date.now(), rest: 30, vorlauf: VORLAUF_SEKUNDEN, laeuft: true }) }
  const schreiben = (status, grund) => tun(async () => {
    const bed = { ...(zahlAus(w.sitz) !== null ? { sitzhoehe_cm: begrenzt(w.sitz, 0, 200) } : {}), zaehlweise: w.zaehl, ...grundBed(status, grund) }
    await zeilenErsetzen(durchgang, eigene, [status !== 'abgeschlossen' ? { test: 'aufstehen_30s', einheit: 'wdh', wert: null, status, bedingungen: bed }
      : { test: 'aufstehen_30s', einheit: 'wdh', wert: begrenzt(w.n, 0, 100), status, bedingungen: { ...bed, anstrengung: w.anstrengung } }])
    weiter()
  })
  const name = testName('aufstehen_30s')
  if (uhr?.laeuft) return <Testschritt weg={weg} stufe={uhr.vorlauf ? 'aufstehen-vorlauf' : 'aufstehen-lauf'} frage={name} nur uhr bereit={!!uhr.vorlauf} stil={{ '--rest': uhr.vorlauf ? 0 : uhr.rest / 30 }}
    buehne={<><p class="uhr" role="timer"><span>{uhr.vorlauf || uhr.rest}</span></p><p class="uhr-danach" aria-live="assertive">{t(uhr.vorlauf ? 'tests.uhr_vorlauf' : 'tests.uhr_lauf')}</p></>}
    daumen={<button type="button" class="nebenknopf" data-timer-stopp onClick={() => setUhr({ ...uhr, laeuft: false, abgebrochen: true })}>{t('test.timer_stopp')}</button>} />
  if (uhr?.abgebrochen) return <Testschritt weg={weg} stufe="aufstehen-abbruch" frage={t('tests.unterbrochen_titel')} text={t('test.timer_abgebrochen')}
    daumen={<><Weiter tun={start} data-timer-start>{t('tests.noch_einmal')}</Weiter><button type="button" class="stillknopf" data-so-lassen onClick={() => schreiben('abgebrochen', 'unterbrochen')}>{t('tests.so_lassen')}</button><StoppKnopf tun={() => { setUhr(null); stopp() }} /></>} />
  if (!uhr?.fertig && alt?.status !== 'abgeschlossen') return <Testschritt weg={weg} stufe="aufstehen" frage={name} text={t('test.aufstehen_text')}
    daumen={<><Weiter tun={start} data-timer-start>{t('test.timer_start')}</Weiter><button type="button" class="stillknopf" data-signal onClick={async () => { await ton.bereit(); signal('halten') }}>{t('tests.signal')}</button></>}
    blatt={blatt && <StandBlatt erlaubt={['ausgelassen', 'abgebrochen', 'unsicher']} stand={alt} zu={() => setBlatt(false)} setzen={x => schreiben(x.status, x.grund)} />}>
    <p class="leise">{t('tests.signal_text', { s: VORLAUF_SEKUNDEN })}</p>
    <NichtGeschafft tun={() => setBlatt(true)} />
  </Testschritt>
  const gross = ausser(w.n, 0, 100)
  return <Testschritt weg={weg} stufe="aufstehen-zahl" frage={t('tests.wie_oft')} text={t('test.standpositionen')}
    buehne={<div class="stellwerte"><Stellwert name="stuhl" label={t('test.standpositionen')} einheit={t('tests.einheit_mal')} max={100} start={10} wert={w.n} setzen={n => setW(a => ({ ...a, n }))} /></div>}
    daumen={<Fuss korrektur={!!alt} fehlt={zahlAus(w.n) === null ? t('tests.erst_zahl') : gross ? t('tests.erst_wert') : null} laeuft={laeuft} sichern={() => schreiben('abgeschlossen')} stopp={() => stopp()} />}
    blatt={blatt && <StandBlatt erlaubt={['unsicher', 'ausgelassen', 'abgebrochen']} zu={() => setBlatt(false)} setzen={x => schreiben(x.status, x.grund)} />}>
    {gross && <Grenze v={w.n} max={100} />}
    <Abschnitt titel={t('tests.wie_anstrengend')}><Wahl name="stuhl-anstrengung" legende={t('test.anstrengung')} werte={anstrengungen()} wert={w.anstrengung} setzen={anstrengung => setW({ ...w, anstrengung })} /></Abschnitt>
    <Abschnitt titel={t('tests.wer_gezaehlt')}><Wahl name="stuhl-zaehlweise" legende={t('test.zaehlweise')} werte={['selbst', 'zweite_person'].map(x => [x, t('tests.gezaehlt.' + x)])} wert={w.zaehl} setzen={zaehl => setW({ ...w, zaehl })} /></Abschnitt>
    <Feld label={t('test.sitzhoehe')} type="number" inputMode="numeric" min="0" max="200" value={w.sitz} onInput={e => setW({ ...w, sitz: e.currentTarget.value })} />
    <NichtGeschafft tun={() => setBlatt(true)} />
  </Testschritt>
}

/** Zum Schluss: jede Aufgabe mit Ergebnis und Vergleich; ein Tipp darauf korrigiert sie. */
function Ende({ folge, eigene, frueher, zeilen, durchgang, zu, oeffnen }) {
  const aufgaben = folge.filter(s => !['befinden', 'hilfsmittel', 'ende'].includes(s)), da = aufgaben.filter(s => eigene(s).length), offen = aufgaben.filter(s => !eigene(s).length && (ruhig(s) || !zu))
  const unterschied = seitenunterschied(zeilen, durchgang)
  const probe = (x) => !!x.bedingungen?.probe || x.bedingungen?.quelle === 'selbst'
  return <Seite titel={t('tests.titel')} fenster={t('tests.ende_titel')} leiste={false} zurueck="test">
    <Buehne berge={{ h: 224, k: .6 }} klasse="buehne-einstieg" data-test-stufe="ende"><h1 class="ansage" tabIndex={-1}>{t(da.length ? 'tests.ende_titel' : 'tests.ende_leer')}</h1></Buehne>
    <div class="weiteres">
      {da.length > 0 && <ol class="route">{da.map((s, i) => <Halt key={s} marke={i + 1} titel={testName(s)} data-ergebnis={s}>
        {eigene(s).map(x => {
          const v = probe(x) ? '' : vergleichText(x, frueher)
          return <p key={x.id}>{x.seite ? seitenWort(x.seite) + ': ' : ''}<b>{probe(x) ? t(x.bedingungen.probe ? 'tests.probe' : 'tests.selbst') : fest(standText(x))}</b>{v && ' · ' + v}
            {codeVon(s) && s !== 'zusatz_A2' && !istWarnzeichen(x) && (ruhig(s) || !zu) && <> <button type="button" class="textknopf" data-korrigieren={x.id} onClick={() => oeffnen(s, x.id)}>{t('tests.korrigieren')}</button></>}</p>
        })}
        {s === 'knie_wand' && unterschied !== null && <p class="leise">{t('test.seiten', { cm: zahlDe(unterschied) })}</p>}
        {!codeVon(s) && !zu && !eigene(s).some(istWarnzeichen) && <button type="button" class="textknopf" data-korrigieren={s} onClick={() => oeffnen(s)}>{t('tests.korrigieren')}</button>}
      </Halt>)}</ol>}
      {(offen.length > 0 || da.some(ruhig)) && <ul class="posten">
        {offen.map(s => <Posten key={s} tun={() => oeffnen(s)} titel={testName(s)} angabe={t('tests.noch_offen')} />)}
        {da.filter(ruhig).map(s => <Posten key={s} tun={() => oeffnen(s, 'neu')} titel={t('tests.weiterer', { name: testName(s) })} symbol="plus" />)}</ul>}
      {da.length > 0 && <p class="leise klein">{t('tests.aw.hinweis')}</p>}
    </div>
    <div class="daumen"><a class="hauptknopf" href="#test" data-fertig>{t('allgemein.fertig')}</a></div>
  </Seite>
}
