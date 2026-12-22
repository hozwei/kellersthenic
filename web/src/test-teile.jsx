// Gemeinsames der Testseiten (Fachkonzept 03): der Rahmen eines Schritts, Worte zu Ergebnissen, Speichern, Stopp und der Grund,
// wenn etwas nicht geklappt hat. Die Regeln stehen in gemeinsam/coach/tests.js.
import { useLayoutEffect, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { speichern, uuid7 } from './speicher.js'
import { Blatt, Buehne, Etappen, Seite, Wahl, Zeilenwahl, ansage, fragen, rollbereich, zahlAus } from './seite.jsx'
import { Auswahl, Hinweis, Symbol } from './teile.jsx'
import { beschwerdenMelden } from './zustand.js'
import { datumJahr, jetztIso, mitVorzeichen, testName, zahlText, zeitText } from './worte.js'
import { GRUNDTEST, TESTGRUENDE, vergleich } from '../../gemeinsam/coach/index.js'
import { zahlDe } from '../../gemeinsam/auswertung.js'

export const GRUND_IDS = GRUNDTEST.map(a => a.test)
const ANSTRENGUNG = ['leicht', 'mittel', 'schwer', 'unsicher']
export const anstrengungen = (leer) => [...(leer ? [['', t('tests.keine_angabe')]] : []), ...ANSTRENGUNG.map(x => [x, t('test.anstr.' + x)])]
export const neuesteZuerst = (a, b) => (a.gemessen_am < b.gemessen_am ? 1 : -1)
export const aeltesteZuerst = (a, b) => (a.gemessen_am < b.gemessen_am ? -1 : 1)
export const flach = (r) => ({ id: r.id, ...r.daten })
export const istWarnzeichen = (x) => x.bedingungen?.abbruchgrund === 'warnzeichen'
/** Eigene Messung (kein Selbstbericht, keine Probe, keine Einschätzung). */
export const gemessen = (x) => x.test !== 'einschaetzung' && !x.bedingungen?.probe && x.bedingungen?.quelle !== 'selbst'

/** Zahl in den Grenzen des Abgleichs (sonst bliebe die Zeile auf dem Gerät und würde nie übertragen). */
export const begrenzt = (v, min, max) => { const n = zahlAus(v); return n === null ? null : Math.min(max, Math.max(min, n)) }
/** Ein Wert außerhalb der Grenzen wird gemeldet, nicht still gekürzt. */
export const ausser = (v, min, max) => { const n = zahlAus(v); return n !== null && (n < min || n > max) }
export const Grenze = ({ v, min = 0, max }) => (ausser(v, min, max) ? <Hinweis art="fehler">{t('tests.grenze', { min: zahlDe(min), max: zahlDe(max) })}</Hinweis> : null)

export const wertText = (test, wert, einheit) => (test === 'zusatz_A2' && einheit === 'kg' && Number(wert) === 0 ? t('tests.a2.ohne_scheiben') : `${zahlText(wert)} ${t('tests.einheit.' + (einheit || 'wdh'))}`)
export const ergebnisWort = (code, e) => (e ? t('tests.erg.' + code + '.' + e) : '')
/** Sperrtext einer Aufgabe aus der Planung (Bouldertag, Termin, Müdigkeit, Erholung). */
export const sperrText = (a) => t('tests.gesperrt.' + a.grund, { ab: a.ab ? zeitText(a.ab) : '' })
export const dauerText = ({ von, bis, offen }) => (offen ? t('tests.dauer_offen', { von, bis }) : von === bis ? t('tests.dauer_gleich', { min: von }) : t('tests.dauer', { von, bis }))

/** Was in einer gespeicherten Zeile steht, in Worten. */
export function standText(x) {
  const code = x.test.startsWith('zusatz_') ? x.test.slice(7) : null, b = x.bedingungen || {}
  const grund = b.abbruchgrund ? ' (' + t('tests.gruende.' + b.abbruchgrund) + ')' : ''
  if (x.status === 'teilweise' && x.wert !== null && x.einheit === 'wdh' && !(code === 'A2')) return t('tests.von_5', { n: zahlText(x.wert) })
  if (x.wert !== null && x.wert !== undefined) return wertText(x.test, x.wert, x.einheit)
  if (code && b.ergebnis) return ergebnisWort(code, b.ergebnis) + (b.ergebnis2 ? ', ' + t('tests.erg2.' + code + '.' + b.ergebnis2) : '')
  return t('test.status.' + x.status) + grund
}
/** Vergleich mit dem letzten gleichartigen Eintrag außerhalb dieses Tests. */
export function vergleichText(x, frueher) {
  if (istWarnzeichen(x) || !['abgeschlossen', 'teilweise'].includes(x.status)) return ''
  if (x.test === 'wandliegestuetz' && x.status === 'teilweise') return t('tests.teil')
  const v = vergleich(x, frueher)
  if (v.kategorie) return t('tests.vergleich_kategorie', { datum: datumJahr(v.frueher.gemessen_am), vorher: v.frueher.ergebnis ? ergebnisWort(x.test.slice(7), v.frueher.ergebnis) : wertText(x.test, v.frueher.wert, x.einheit) })
  return t('test.vergleich.' + v.art, { differenz: mitVorzeichen(v.differenz), datum: v.frueher ? datumJahr(v.frueher.gemessen_am) : '' })
}

/** Schreibt eine Zeile dieses Tests; mit alt ersetzt sie dessen Eintrag (Korrektur). */
export async function zeileSchreiben(durchgang, daten, alt = null) {
  const id = alt?.id || uuid7()
  await speichern('test_ergebnis', id, { durchgang_id: durchgang, seite: null, wert: null, einheit: null, einheit_uebung_id: null, notiz: null, bedingungen: {}, gemessen_am: alt?.gemessen_am || jetztIso(), ...daten })
  // Ein Warnzeichen hält auch die nächsten Tage an, wie ein Abbruch im Training, bis die Person es als geklärt meldet.
  if (daten.bedingungen?.abbruchgrund === 'warnzeichen') await beschwerdenMelden('test')
  return id
}
/** Ersetzt die Zeilen einer Aufgabe: gleiche Kennungen, überzählige entfallen. Warnzeichen bleiben immer als eigene Zeile stehen. */
export async function zeilenErsetzen(durchgang, alt, liste) {
  const eigene = alt.filter(x => !istWarnzeichen(x))
  for (const [i, z] of liste.entries()) await zeileSchreiben(durchgang, z, eigene.find(x => z.seite && x.seite === z.seite) || (z.seite ? null : eigene[i]))
  for (const x of eigene) if (!liste.some((z, i) => (z.seite ? x.seite === z.seite : eigene[i] === x))) await speichern('test_ergebnis', x.id, null, { loeschen: true })
}
const stoppFragen = () => fragen({ titel: t('tests.warn'), text: t('tests.warn_frage'), ja: t('tests.warn_ja'), gefahr: true })
export const StoppKnopf = ({ tun }) => <button type="button" class="stillknopf" data-stopp onClick={async () => { if (await stoppFragen()) tun() }}><Symbol name="stopp" />{t('tests.warn')}</button>

/** Zuletzt gezeigte Stufe dieses Tests: Erst ab der zweiten springt die Seite nach oben und der Vorleser auf die Frage. */
export const lauf = { stufe: null }
/** Ein Schritt des Tests: Etappen und Frage auf der Bühne, darunter die Eingabe, unten der eine Hauptknopf. */
export function Testschritt({ weg, stufe, frage, text, buehne, uhr, nur, bereit, stil, children, daumen, blatt }) {
  useLayoutEffect(() => {
    const vorher = lauf.stufe
    lauf.stufe = stufe || frage
    if (vorher === null || vorher === lauf.stufe) return
    const r = rollbereich(); if (r) r.scrollTop = 0
    document.querySelector('.buehne h1')?.focus?.({ preventScroll: true })
  }, [stufe || frage])
  return <Seite titel={t('tests.titel')} fenster={frage} leiste={false} zurueck="test" rechts={weg && !nur ? t('tests.schritt', { nr: weg.nr, n: weg.n }) : undefined}>
    <Buehne klasse={(uhr ? 'buehne-uhr' : 'buehne-knapp') + (bereit ? ' buehne-bereit' : '')} style={stil} data-test-stufe={stufe}>
      {uhr && <div class="pegel" aria-hidden="true" />}
      {weg && <Etappen n={weg.n} jetzt={weg.nr} name={i => weg.namen[i - 1]} />}
      <h1 class={nur ? 'frage' : ansage(frage)} tabIndex={-1}>{nur ? <b>{frage}</b> : frage}</h1>
      {text && <p class="buehne-text">{text}</p>}
      {buehne}
    </Buehne>
    {children && <div class="eingabe">{children}</div>}
    {daumen && <div class={'daumen' + (children ? '' : ' daumen-frei')}>{daumen}</div>}
    {blatt}
  </Seite>
}
export function Befinden({ weg, dauer, setzen }) {
  return <Testschritt weg={weg} stufe="befinden" frage={t('tests.befinden.frage')} text={dauer && dauerText(dauer)}>
    <div class="antworten" role="group" aria-label={t('tests.befinden.frage')}>{[['bereit', 'haken'], ['unsicher', 'info'], ['nicht', 'zu']].map(([w, zeichen]) => <button key={w} type="button" data-befinden={w} onClick={() => setzen(w)}>
      <Symbol name={zeichen} /><span><b>{t('tests.befinden.' + w)}</b><small>{t('tests.befinden.' + w + '_text')}</small></span></button>)}</div>
    <p class="leise klein">{t('test.sicherheit')} {t('coach.hinweis.notruf')}</p>
  </Testschritt>
}

/** Hauptknopf: nie grau; fehlt etwas, sagt er, was. */
export const Weiter = ({ fehlt, laeuft, tun, children, ...rest }) => <button type="button" class="hauptknopf" aria-disabled={!!fehlt || undefined} aria-busy={laeuft || undefined} onClick={() => !fehlt && tun()} data-weiter {...rest}>{fehlt || children || t('tests.weiter')}</button>

/** „Nicht oder nur zum Teil geschafft“: Stand mit Grund (03_Grundtest Regel 3). Beschwerden laufen über den eigenen Knopf. */
export function StandBlatt({ erlaubt, seiten = false, stand, zu, setzen }) {
  const [w, setW] = useState({ status: erlaubt.includes(stand?.status) ? stand.status : '', grund: stand?.grund || '', seite: 'beide' })
  return <Blatt titel={t('tests.stand_titel')} zu={zu} fuss={(schliessen) => <Weiter fehlt={!w.status && t('tests.erst_stand')} tun={() => { setzen(w); schliessen() }} data-stand-ok>{t('allgemein.uebernehmen')}</Weiter>}>
    {seiten && <Wahl name="stand-seite" legende={t('tests.seite')} wert={w.seite} setzen={seite => setW({ ...w, seite })} werte={[['beide', t('tests.beide_seiten')], ['links', t('test.seite.links')], ['rechts', t('test.seite.rechts')]]} />}
    <Zeilenwahl name="stand" legende={t('tests.durchfuehrung')} setzen={status => setW({ ...w, status })} werte={erlaubt.map(x => ({ wert: x, name: t('tests.stand_name.' + x), zusatz: t('tests.stand_text.' + x), an: w.status === x }))} />
    <Auswahl label={t('tests.grund')} wert={w.grund} setzen={grund => setW({ ...w, grund })} optionen={[['', t('tests.grund_offen')], ...TESTGRUENDE.filter(g => g !== 'warnzeichen').map(g => [g, t('tests.gruende.' + g)])]} />
  </Blatt>
}
export const grundBed = (status, grund) => (grund && status !== 'abgeschlossen' ? { abbruchgrund: grund } : {})
export const seitenWort = (s) => (s ? t('test.seite.' + s) : '')
export { testName }
