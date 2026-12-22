// Zugkraft geführt (03_A2_Zugkraft, 03_A2_Einstiegsgewicht): Frage, Aufbau, letzter vergleichbarer Satz mit Datum, leeres Lastfeld nach
// einer Pause oder unsicherem Stand, erste Last mit Handhabungsfrage und bis zu drei Probezügen, Pause ohne Autostart, ein Satz bis fünf
// (Klimmzug offen), Grund für das Ende. Die Probe zählt als Aktivität, nie als Bestwert. Je Schritt eine Seite.
import { useEffect, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { useZeilen } from './bestand.js'
import { Abschnitt, Stellwert, Wahl, Zeilenwahl, useEinmal, zahlAus } from './seite.jsx'
import { Auswahl, Feld, Hinweis } from './teile.jsx'
import { datumJahr, heuteDatum, jetztIso, testName, uhrLauf, zahlText } from './worte.js'
import { StoppKnopf, Testschritt, Weiter, anstrengungen, begrenzt, gemessen, neuesteZuerst, wertText, zeileSchreiben } from './test-teile.jsx'
import { A2_STOPPGRUENDE, ZUSATZKARTEN, a2Eintrag, a2Freigabe, a2Klimmzug, a2NachProbe, a2Vorauswahl, testAuswertung, vergleich } from '../../gemeinsam/coach/index.js'

const TEST = 'zusatz_A2'
const lastText = (kg) => (Number(kg) === 0 ? t('tests.a2.ohne_scheiben') : t('tests.a2.kg', { kg: zahlText(kg) }))
const Knoepfe = ({ name, legende, werte, wert, setzen, schluessel }) => <Zeilenwahl name={name} legende={legende} setzen={setzen} werte={werte.map(x => ({ wert: x, name: t(schluessel + x), an: wert === x }))} />

export function Zugkraft({ weg, durchgang, zeilen, weiter }) {
  const zustand = useZeilen('coach_zustand')
  const frueher = zeilen.filter(x => x.test === TEST), lb = frueher.filter(gemessen).sort(neuesteZuerst)[0]?.bedingungen || {}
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
  const [tun, laeuft] = useEinmal()
  useEffect(() => { if (!pause) return; const id = setInterval(() => setJetzt(Date.now()), 500); return () => clearInterval(id) }, [pause])
  if (!zustand) return null
  const abschnitt = zustand.find(z => z.daten.schluessel === 'abschnitt')?.daten.daten?.ab || null
  const klimmzug = a2Klimmzug(aufbau.variante)
  const aufbauDaten = Object.fromEntries(Object.entries(aufbau).map(([k, v]) => [k, typeof v === 'string' ? v.trim().slice(0, 80) || null : v])
    .filter(([k, v]) => v !== null && (k !== 'unterstuetzung' || aufbau.variante === 'klimmzug_unterstuetzt') && (k !== 'sitz' || !klimmzug)))
  const vorauswahl = a2Vorauswahl({ frueher, aufbau: aufbauDaten, abschnitt_ab: abschnitt })
  const lastWert = last.ohne ? 0 : begrenzt(last.kg, 0, 500), satzN = zahlAus(satz.wdh)
  const schreiben = (daten) => zeileSchreiben(durchgang, { test: TEST, ...daten })

  const selbstauskunft = () => tun(async () => {
    // „Was ist dir zuletzt ohne Hilfe gelungen?“ bleibt als Selbstauskunft gekennzeichnet (ohne Messwert), nie ein Vergleichswert.
    if (zuletzt.antwort === 'mehrere' && zahlAus(zuletzt.zahl) !== null) {
      const zeit = zuletzt.datum && zuletzt.datum <= heuteDatum() ? new Date(zuletzt.datum + 'T12:00:00').toISOString() : jetztIso()
      await schreiben({ einheit: 'wdh', status: 'abgeschlossen', gemessen_am: zeit, bedingungen: { quelle: 'selbst', variante: 'klimmzug', wdh: Math.round(begrenzt(zuletzt.zahl, 1, 1000)) } })
    }
    // Ohne freien Klimmzug zählt ein zugänglicher Zug als Ausgangswert; kein Fehlversuch als Eintrittskarte (Z01).
    setAufbau(a => ({ ...a, variante: frage === 'mehr' && zuletzt.antwort === 'mehrere' ? 'klimmzug' : 'latzug' }))
    setSchritt('aufbau')
  })
  const nachAufbau = () => {
    // Nach einem Abbruch an diesem Aufbau zuerst die Ursache klären (03_A2_Einstiegsgewicht §4); erst dann die Last wählen.
    if (vorauswahl.art === 'klaeren' && !geklaert) return setSchritt('klaeren')
    if (klimmzug) return setSchritt('satz')
    if (vorauswahl.art === 'klaeren') { setLast({ kg: '', ohne: false }); return setSchritt(vorauswahl.danach === 'erstmal' ? 'handhabung' : 'lastwahl') }
    if (vorauswahl.art === 'vorschlag') { setLast({ kg: zahlText(vorauswahl.letzter.wert), ohne: Number(vorauswahl.letzter.wert) === 0 }); return setSchritt('vorschlag') }
    if (vorauswahl.art === 'leer') { setLast({ kg: '', ohne: false }); return setSchritt('lastwahl') }
    setSchritt('handhabung')
  }
  const probeFertig = () => tun(async () => {
    const n = Math.max(0, Math.min(3, Math.round(zahlAus(probe.zuege) ?? 0)))
    const folge = a2NachProbe({ beschwerden: probe.beschwerden === 'ja', kontrolle: probe.kontrolle, geraet_auffaellig: probe.geraet, gefuehl: probe.gefuehl })
    // Die Probe ist Aktivität, kein Messwert: Last nur als Bedingung, nie als Wert (nie Bestwert, nie Kurve).
    await schreiben({ einheit: 'kg', status: folge === 'abbruch' ? 'abgebrochen' : 'teilweise', bedingungen: { ...aufbauDaten, probe: true, wdh: n, ...(lastWert !== null ? { last_kg: lastWert } : {}),
      ...(folge === 'abbruch' ? { abbruchgrund: 'warnzeichen' } : folge === 'geraet' ? { abbruchgrund: 'geraet' } : folge === 'einweisung' ? { abbruchgrund: 'kontrolle' } : {}) } })
    if (folge === 'pause') { setPause({ start: Date.now(), sekunden: 120 }); setJetzt(Date.now()); setSchritt('pause') } else setEnde(folge)
  })
  const satzFertig = () => tun(async () => {
    const e = a2Eintrag({ last_kg: klimmzug ? null : lastWert, wdh: Math.max(0, Math.round(satzN ?? 0)), anstrengung: satz.anstrengung || null, ausfuehrung: satz.ausfuehrung || null,
      stoppgrund: satz.stoppgrund || null, kontrollverlust: satz.kontrollverlust, geraet_auffaellig: satz.geraet, aufbau: aufbauDaten })
    setEnde({ art: 'satz', eintrag: e, id: await schreiben({ wert: e.wert, einheit: e.einheit, status: e.status, bedingungen: e.bedingungen }) })
  })
  const satzStopp = () => tun(async () => {
    const e = a2Eintrag({ last_kg: klimmzug ? null : lastWert, wdh: Math.round(satzN ?? 0), stoppgrund: 'beschwerden', aufbau: aufbauDaten })
    await schreiben({ einheit: e.einheit, status: e.status, bedingungen: e.bedingungen }); setEnde('abbruch')
  })
  const seite = (stufe, frage_, text, children, daumen, mehr = {}) => <Testschritt key={stufe} weg={weg} stufe={'A2:' + stufe} frage={frage_} text={text} daumen={daumen} {...mehr}>{children}</Testschritt>
  const offenLassen = <button type="button" class="stillknopf" onClick={() => setEnde('offen_gelassen')}>{t('tests.a2.offen_lassen')}</button>

  if (typeof ende === 'string') return seite('ende', t(ende === 'abbruch' ? 'tests.gestoppt_titel' : 'tests.a2.ende_titel'), null, <Hinweis art={ende === 'abbruch' ? 'fehler' : 'info'}>{t('tests.a2.ende.' + ende)}{ende === 'abbruch' ? ' ' + t('coach.hinweis.notruf') : ''}</Hinweis>, <Weiter tun={weiter} />)
  if (ende) return <Ergebnis weg={weg} eintrag={ende.eintrag} id={ende.id} frueher={zeilen} abschnitt={abschnitt} weiter={weiter} />

  if (schritt === 'frage') {
    const fehlt = !frage ? t('tests.erst_antwort') : frage !== 'staerker' && !zuletzt.antwort ? t('tests.erst_antwort') : null
    return seite('frage', testName(TEST), t('tests.a2.frage'), <>
      <Knoepfe name="a2-ziel" legende={t('tests.a2.frage')} werte={['staerker', 'erster', 'mehr', 'beides']} wert={frage} setzen={setFrage} schluessel="tests.a2.ziel." />
      {frage === 'beides' && <p class="leise">{t('tests.a2.beides')}</p>}
      {frage && frage !== 'staerker' && <Abschnitt titel={t('tests.a2.zuletzt_frage')}>
        <Wahl name="a2-zuletzt" legende={t('tests.a2.zuletzt_frage')} werte={['keiner', 'weiss_nicht', 'mehrere'].map(x => [x, t('tests.a2.zuletzt.' + x)])} wert={zuletzt.antwort} setzen={antwort => setZuletzt({ ...zuletzt, antwort })} />
        {zuletzt.antwort === 'mehrere' && <div class="felder"><Feld label={t('tests.a2.zuletzt_zahl')} type="number" inputMode="numeric" min="1" max="100" value={zuletzt.zahl} onInput={e => setZuletzt({ ...zuletzt, zahl: e.currentTarget.value })} />
          <Feld label={t('tests.a2.zuletzt_datum')} type="date" max={heuteDatum()} value={zuletzt.datum} onInput={e => setZuletzt({ ...zuletzt, datum: e.currentTarget.value })} /></div>}</Abschnitt>}</>,
    <><Weiter fehlt={fehlt} laeuft={laeuft} tun={() => (frage === 'staerker' ? setSchritt('aufbau') : selbstauskunft())} />{offenLassen}</>)
  }
  if (schritt === 'aufbau') return seite('aufbau', t('tests.a2.aufbau_titel'), t('tests.a2.aufbau_text'), <>
    <Knoepfe name="a2-variante" legende={t('tests.variante')} werte={ZUSATZKARTEN.A2.varianten} wert={aufbau.variante} setzen={variante => setAufbau({ ...aufbau, variante })} schluessel="tests.var." />
    <div class="felder">{['geraet', 'griff', ...(klimmzug ? [] : ['sitz']), ...(aufbau.variante === 'klimmzug_unterstuetzt' ? ['unterstuetzung'] : [])].map(f => <Feld key={f} label={t('tests.feld.' + f)} name={'a2-' + f} maxLength={80} value={aufbau[f]} onInput={e => setAufbau({ ...aufbau, [f]: e.currentTarget.value })} />)}</div></>,
  <><Weiter tun={nachAufbau} />{offenLassen}</>)
  if (schritt === 'klaeren') return seite('klaeren', t('tests.a2.klaeren_titel'), t('tests.a2.klaeren.' + vorauswahl.grund, { datum: datumJahr(vorauswahl.gemessen_am) }), null, <>
    <button type="button" class="nebenknopf" data-geklaert onClick={() => { setGeklaert(true); setLast({ kg: '', ohne: false }); setSchritt(klimmzug ? 'satz' : vorauswahl.danach === 'erstmal' ? 'handhabung' : 'lastwahl') }}>{t('tests.a2.geklaert')}</button>
    <Weiter tun={() => setEnde('offen_gelassen')}>{t('tests.a2.offen_lassen')}</Weiter></>)
  if (schritt === 'vorschlag') return seite('vorschlag', lastText(vorauswahl.letzter.wert), t('tests.a2.vorschlag', { last: lastText(vorauswahl.letzter.wert), datum: datumJahr(vorauswahl.letzter.gemessen_am) }), null, <>
    <button type="button" class="nebenknopf" data-andere-last onClick={() => { setLast({ kg: '', ohne: false }); setSchritt('lastwahl') }}>{t('tests.a2.andere_last')}</button>
    <Weiter tun={() => setSchritt('satz')}>{t('tests.a2.passt', { last: lastText(vorauswahl.letzter.wert) })}</Weiter>{offenLassen}</>)
  if (schritt === 'lastwahl' || schritt === 'erstlast') {
    const l = vorauswahl.letzter
    return seite(schritt, t('tests.a2.last_titel'), t(schritt === 'erstlast' ? 'tests.a2.erste_last' : 'tests.a2.neu_beurteilen'), <>
      {l && <p class="leise">{t('tests.a2.verlauf', { datum: datumJahr(l.gemessen_am), last: l.wert !== null ? lastText(l.wert) : t('tests.a2.last_unbekannt'), wdh: l.wdh ?? '–', anstrengung: l.anstrengung ? t('test.anstr.' + l.anstrengung) : t('tests.keine_angabe') })}</p>}
      <Zeilenwahl art="checkbox" name="a2-ohne" legende={t('tests.a2.ohne_scheiben')} setzen={(_, an) => setLast({ ...last, ohne: an })} werte={[{ wert: 'ja', name: t('tests.a2.ohne_scheiben'), an: last.ohne }]} />
      <p class="leise klein">{t('tests.a2.keine_rechnung')}</p></>,
    <><Weiter fehlt={lastWert === null && t('tests.erst_last')} tun={() => setSchritt('probe')}>{t('tests.a2.probe_starten')}</Weiter>
      {schritt === 'lastwahl' && lastWert !== null && <button type="button" class="stillknopf" data-direkt onClick={() => setSchritt('satz')}>{t('tests.a2.direkt_satz')}</button>}{lastWert === null && offenLassen}</>,
    { buehne: !last.ohne && <div class="stellwerte"><Stellwert name="a2-last" label={t('tests.a2.last')} einheit="kg" dezimal max={500} start={10} schritt={2.5} wert={last.kg} setzen={kg => setLast({ ...last, kg })} /></div> })
  }
  if (schritt === 'handhabung') return seite('handhabung', t('tests.a2.handhabung_titel'), t('tests.a2.handhabung'), <div class="antworten" role="group" aria-label={t('tests.a2.handhabung')}>
    {[['ja', () => a2Freigabe({ absetzen_kontrolliert: true }) && setSchritt('erstlast')], ['nie', () => setEnde('einweisung')], ['unsicher', () => setEnde('einweisung')], ['geraet', () => setEnde('geraet')]].map(([w, los]) => <button key={w} type="button" data-hand={w} onClick={los}><b>{t('tests.a2.hand.' + w)}</b></button>)}</div>)
  if (schritt === 'probe') {
    const fehlt = !probe.beschwerden || (probe.beschwerden === 'nein' && !probe.geraet && (!probe.kontrolle || (probe.kontrolle === 'ja' && !probe.gefuehl)))
    const frage_ = (name, text, werte, schluessel) => <Abschnitt titel={text}><Wahl name={'a2-' + name} legende={text} werte={werte.map(x => [x, t(schluessel + x)])} wert={probe[name]} setzen={x => setProbe({ ...probe, [name]: x })} /></Abschnitt>
    return seite('probe', t('tests.a2.probe_titel'), t('tests.a2.probe_text'), <>
      {frage_('beschwerden', t('tests.a2.p_beschwerden'), ['nein', 'ja'], 'tests.jn.')}
      {probe.beschwerden === 'nein' && <>{frage_('kontrolle', t('tests.a2.p_kontrolle'), ['ja', 'nein', 'unsicher'], 'tests.jnu.')}
        <Zeilenwahl art="checkbox" name="a2-geraet" legende={t('tests.a2.p_geraet')} setzen={(_, an) => setProbe({ ...probe, geraet: an })} werte={[{ wert: 'ja', name: t('tests.a2.p_geraet'), an: probe.geraet }]} />
        {probe.kontrolle === 'ja' && !probe.geraet && <Abschnitt titel={t('tests.a2.p_gefuehl')}><Knoepfe name="a2-gefuehl" legende={t('tests.a2.p_gefuehl')} werte={['sehr_leicht', 'gespuert', 'stark', 'unklar']} wert={probe.gefuehl} setzen={gefuehl => setProbe({ ...probe, gefuehl })} schluessel="tests.a2.gefuehl." /></Abschnitt>}</>}</>,
    <Weiter fehlt={fehlt && t('tests.erst_fragen')} laeuft={laeuft} tun={probeFertig} />,
    { buehne: <div class="stellwerte"><Stellwert name="a2-zuege" label={t('tests.a2.probezuege')} einheit={t('tests.a2.zuege')} max={3} start={3} wert={probe.zuege} setzen={zuege => setProbe({ ...probe, zuege })} /></div> })
  }
  if (schritt === 'pause') {
    const rest = pause ? Math.max(0, pause.sekunden - Math.floor((jetzt - pause.start) / 1000)) : 0
    return <Testschritt key="pause" weg={weg} stufe="A2:pause" frage={t('tests.a2.pause_titel')} nur uhr stil={{ '--rest': pause ? rest / pause.sekunden : 0 }}
      buehne={<><p class="uhr" role="timer"><span>{uhrLauf(rest)}</span></p><p class="uhr-danach">{t('tests.a2.pause_text')}</p></>}
      daumen={<><div class="paar"><button type="button" class="nebenknopf" onClick={() => setPause({ ...pause, sekunden: pause.sekunden + 60 })}>{t('tests.a2.mehr_zeit')}</button>
        <button type="button" class="nebenknopf" onClick={() => { setPause(null); setEnde('beendet') }}>{t('tests.a2.beenden')}</button></div>
        <Weiter tun={() => { setPause(null); setSchritt('satz') }}>{t('tests.a2.beginnen')}</Weiter></>} />
  }
  const warum = klimmzug || (satzN !== null && satzN < 5)
  const fehlt = satzN === null ? t('tests.erst_zahl') : !satz.ausfuehrung ? t('tests.erst_ausfuehrung') : warum && !satz.stoppgrund ? t('tests.erst_grund') : null
  return seite('satz', t(klimmzug ? 'tests.a2.satz_titel_frei' : 'tests.a2.satz_titel'), aufbau.variante === 'schraeghang' ? t('tests.a2.schraeghang_text') : klimmzug ? t('tests.a2.klimmzug_text') : t('tests.a2.satz_text', { last: lastWert !== null ? lastText(lastWert) : '' }), <>
    <Abschnitt titel={t('tests.a2.ausfuehrung')}><Wahl name="a2-ausfuehrung" legende={t('tests.a2.ausfuehrung')} werte={['wie_vereinbart', 'veraendert', 'unsicher'].map(x => [x, t('tests.a2.ausf.' + x)])} wert={satz.ausfuehrung} setzen={ausfuehrung => setSatz({ ...satz, ausfuehrung })} /></Abschnitt>
    {warum && <Auswahl label={t('tests.a2.warum')} wert={satz.stoppgrund} setzen={stoppgrund => setSatz({ ...satz, stoppgrund })} optionen={[['', t('tests.bitte_waehlen')], ...A2_STOPPGRUENDE.filter(x => x !== 'beschwerden').map(x => [x, t('tests.a2.stopp.' + x)])]} />}
    <Abschnitt titel={t('tests.wie_anstrengend')}><Wahl name="a2-anstrengung" legende={t('test.anstrengung')} werte={anstrengungen()} wert={satz.anstrengung} setzen={anstrengung => setSatz({ ...satz, anstrengung })} /></Abschnitt>
    {!klimmzug && <Zeilenwahl art="checkbox" name="a2-auffaellig" legende={t('tests.a2.auffaellig')} setzen={(k, an) => setSatz({ ...satz, [k]: an })} werte={[{ wert: 'kontrollverlust', name: t('tests.a2.kontrollverlust'), an: satz.kontrollverlust }, { wert: 'geraet', name: t('tests.a2.p_geraet'), an: satz.geraet }]} />}</>,
  <><Weiter fehlt={fehlt} laeuft={laeuft} tun={satzFertig}>{t('tests.speichern_weiter')}</Weiter><StoppKnopf tun={satzStopp} /></>,
  { buehne: <div class="stellwerte"><Stellwert name="a2-wdh" label={t(klimmzug ? 'tests.a2.wdh_frei' : 'tests.a2.wdh_von_5')} einheit={klimmzug ? t('einheit.wdh') : t('tests.einheit_von_5')} max={klimmzug ? 200 : 5} start={klimmzug ? 1 : 5} wert={satz.wdh}
    setzen={v => setSatz({ ...satz, wdh: klimmzug || v === '' ? v : String(Math.max(0, Math.min(5, Number(v) || 0))) })} /></div> })
}

function Ergebnis({ weg, eintrag, id, frueher, abschnitt, weiter }) {
  const [zeit] = useState(jetztIso)
  const neu = { id, test: TEST, status: eintrag.status, wert: eintrag.wert, einheit: eintrag.einheit, bedingungen: eintrag.bedingungen, gemessen_am: zeit }
  const v = vergleich(neu, frueher), a = testAuswertung(neu, frueher, { abschnitt_ab: abschnitt }), b = eintrag.bedingungen, wort = (x) => (x ? t('test.anstr.' + x) : t('tests.keine_angabe'))
  const was = eintrag.status === 'abgebrochen' ? t('tests.a2.r.abbruch') : eintrag.status === 'unsicher' ? t('tests.a2.r.unsicher')
    : eintrag.status === 'teilweise' ? (eintrag.einheit === 'wdh' ? t('tests.a2.r.klimmzug_teil', { wdh: eintrag.wert }) : t('tests.a2.r.teil', { wdh: b.teilwert ?? b.wdh, last: wertText(TEST, eintrag.wert, 'kg') }))
      : eintrag.einheit === 'wdh' ? t('tests.a2.r.klimmzug', { wdh: eintrag.wert }) : t('tests.a2.r.fuenf', { last: wertText(TEST, eintrag.wert, 'kg'), anstrengung: wort(b.anstrengung) })
  return <Testschritt weg={weg} stufe="A2:ergebnis" frage={testName(TEST)} text={was} daumen={<Weiter tun={weiter} />}>
    {v.art === 'vergleich' && !v.kategorie && <p>{t('tests.a2.r.vergleich', { datum: datumJahr(v.frueher.gemessen_am), vorher: wertText(TEST, v.frueher.wert, eintrag.einheit), anstrengung: wort(v.frueher.anstrengung) })}</p>}
    {['erster', 'neue_reihe'].includes(v.art) && <p>{t('test.vergleich.' + v.art)}</p>}
    {a?.bestwert?.art === 'neu' && <p>{t('tests.a2.r.bestwert')}</p>}
    {eintrag.einstieg && <p class="leise">{t('tests.a2.r.merken')}</p>}
  </Testschritt>
}
