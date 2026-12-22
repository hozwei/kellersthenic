// Eine Zusatzkarte (03_Testkarten): Variante, Merkmale, Messwert oder Auswahl, Anstrengung, Stand mit Grund; korrigierbar.
// Beobachtungen nach einem ohnehin unternommenen Versuch (B1 bis B4) prüft keine Tagesregel und kein Befinden.
import { useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Abschnitt, Posten, Stellwert, Wahl, Zeilenwahl, melden, useEinmal, zahlAus } from './seite.jsx'
import { Feld, Hinweis } from './teile.jsx'
import { datumJahr, testName, zahlText } from './worte.js'
import { Befinden, Grenze, StandBlatt, StoppKnopf, Testschritt, Weiter, anstrengungen, ausser, begrenzt, ergebnisWort, gemessen, istWarnzeichen, neuesteZuerst, seitenWort, zeileSchreiben } from './test-teile.jsx'
import { ZUSATZKARTEN, koerperlich } from '../../gemeinsam/coach/index.js'

const ZAHLFELDER = { strecke_m: [0, 100000], pausen: [0, 100], stufe: [0, 100], frequenz: [0, 300], zeitgrenze_s: [1, 600], schritte: [0, 20], tiefe_mm: [0, 200], soll: [1, 50], halte_s: [1, 600], pause_s: [0, 1800] }
const GANZ = ['pausen', 'zeitgrenze_s', 'schritte', 'soll', 'halte_s', 'pause_s']
const TEXTFELDER = { geraet: 80, griff: 80, unterstuetzung: 80, armwinkel: 40, griffart: 40, passage: 80 }

export function Karte({ weg, code, durchgang, zeilen, eigene, weiter, zeile, geschlossen, grundZu, befinden, setBefinden }) {
  const k = ZUSATZKARTEN[code], test = 'zusatz_' + code
  const letzte = zeilen.filter(x => x.test === test && gemessen(x)).sort(neuesteZuerst)[0]
  const messungen = eigene.filter(x => !istWarnzeichen(x))
  // Eine Korrektur beginnt mit dem gespeicherten Stand, ein neuer Eintrag mit den Bedingungen vom letzten Mal.
  const alt = zeile && zeile !== 'neu' ? eigene.find(x => x.id === zeile) : null
  const [w, setW] = useState(() => {
    const b = (alt || letzte)?.bedingungen || {}, felder = Object.fromEntries(k.felder.filter(f => f !== 'anstrengung').map(f => [f, zahlText(b[f])]))
    const halb = !alt && messungen.length === 1 && messungen[0].seite && (k.seiten || []).includes(messungen[0].bedingungen?.variante) ? (messungen[0].seite === 'links' ? 'rechts' : 'links') : ''
    return { variante: b.variante || k.varianten[0] || '', ...felder, seite: alt?.seite || halb, wert: alt ? zahlText(alt.wert ?? b.teilwert) : '', ergebnis: alt ? b.ergebnis || '' : '', ergebnis2: alt ? b.ergebnis2 || '' : '', anstrengung: alt ? b.anstrengung || '' : '', vertraut: !!alt }
  })
  const [blatt, setBlatt] = useState(false), [fragt, setFragt] = useState(false), [zweite, setZweite] = useState(false)
  const [tun, laeuft] = useEinmal()
  const setze = (x) => setW(a => ({ ...a, ...x }))
  const koerp = koerperlich(test, w.variante), ruhigeKarte = !k.koerperlich
  const seiten = k.seiten_frei || (k.seiten || []).includes(w.variante), jeSeite = seiten && !k.seiten_frei
  const ergebnisse = Array.isArray(k.ergebnisse) ? k.ergebnisse : k.ergebnisse?.[w.variante] || null, ergebnisse2 = k.ergebnis2?.[w.variante] || null
  const felder = k.felder.filter(f => f !== 'anstrengung' && (!k.nur?.[f] || k.nur[f].includes(w.variante)))
  const max = (k.wert?.grenze ? zahlAus(w[k.wert.grenze]) : null) ?? k.wert?.max, zuGross = !!k.wert && ausser(w.wert, 0, max ?? Infinity)
  const passageFehlt = felder.includes('passage') && !String(w.passage || '').trim()
  const fehlt = k.vertraut && !w.vertraut ? t('tests.erst_vertraut') : jeSeite && !w.seite ? t('tests.erst_seite') : passageFehlt ? t('tests.erst_stelle') : zuGross ? t('tests.erst_wert') : k.wert && zahlAus(w.wert) === null ? t('tests.erst_zahl') : ergebnisse && !w.ergebnis ? t('tests.erst_ergebnis') : null

  const schreiben = (status, grund) => tun(async () => {
    const bed = {}
    if (w.variante) bed.variante = w.variante
    for (const f of felder) {
      if (w[f] === '' || w[f] === null || w[f] === undefined) continue
      if (ZAHLFELDER[f]) { const n = begrenzt(w[f], ...ZAHLFELDER[f]); if (n !== null) bed[f] = GANZ.includes(f) ? Math.round(n) : n } else bed[f] = String(w[f]).trim().slice(0, TEXTFELDER[f] || 80)
    }
    if (w.anstrengung && k.felder.includes('anstrengung')) bed.anstrengung = w.anstrengung
    if (ergebnisse && w.ergebnis) bed.ergebnis = w.ergebnis
    if (ergebnisse2 && w.ergebnis2 && w.ergebnis === 'ja') bed.ergebnis2 = w.ergebnis2
    const warn = status === 'warnzeichen', stand = warn ? 'abgebrochen' : status
    if (warn) bed.abbruchgrund = 'warnzeichen'
    else if (stand !== 'abgeschlossen' && grund) bed.abbruchgrund = grund
    const n = k.wert ? begrenzt(w.wert, 0, k.wert.max) : null, gilt = ['abgeschlossen', 'teilweise'].includes(stand)
    // Ein vorzeitiges Ende wird nicht hochgerechnet; ohne Abschluss kein Messwert, die Zahl bleibt als Teilwert.
    if (!gilt && n !== null) bed.teilwert = n
    const seite = seiten && w.seite ? w.seite : null
    await zeileSchreiben(durchgang, { test, seite, wert: gilt ? n : null, einheit: k.wert ? k.wert.einheit : null, status: stand, bedingungen: bed }, warn ? null : alt)
    // Jede Seite getrennt: nach der ersten kommt die andere (Erholung dazwischen).
    const andere = seite === 'links' ? 'rechts' : 'links'
    if (jeSeite && !alt && !warn && gilt && !messungen.some(x => x.seite === andere && (x.bedingungen?.variante || '') === w.variante)) {
      melden(t('tests.seite_gespeichert', { seite: seitenWort(seite), andere: seitenWort(andere).toLowerCase() }))
      setze({ seite: andere, wert: '', ergebnis: '', ergebnis2: '' }); setZweite(true)
    } else weiter()
  })
  if (fragt) return <Befinden weg={weg} setzen={a => { setBefinden(a); setFragt(false) }} />
  // Die Heimvariante einer ruhigen Karte belastet doch: Dafür gelten Befinden und Tagesregel.
  const belastet = koerp && ruhigeKarte, zu = koerp && (geschlossen || (ruhigeKarte && befinden === 'nicht'))
  const feld = (f) => (ZAHLFELDER[f]
    ? <Feld key={f} label={t('tests.feld.' + f)} type="number" inputMode={GANZ.includes(f) ? 'numeric' : 'decimal'} min={ZAHLFELDER[f][0]} max={ZAHLFELDER[f][1]} step={GANZ.includes(f) ? 1 : 'any'} value={String(w[f]).replace(',', '.')} onInput={e => setze({ [f]: e.currentTarget.value })} />
    : <Feld key={f} label={t('tests.feld.' + f)} name={f} maxLength={TEXTFELDER[f]} value={w[f]} onInput={e => setze({ [f]: e.currentTarget.value })} />)
  return <Testschritt weg={weg} stufe={test + ':' + w.seite + ':' + zweite} frage={testName(test)} text={t('tests.frage.' + code)}
    buehne={k.wert && !zu && <div class="stellwerte"><Stellwert name="wert" label={t('tests.wert.' + code)} einheit={t('tests.einheit.' + k.wert.einheit) + (jeSeite && w.seite ? ' ' + seitenWort(w.seite).toLowerCase() : '')} dezimal={!['wdh', 'anzahl'].includes(k.wert.einheit)}
      max={max ?? 9999} start={k.wert.einheit === 's' ? 10 : 5} wert={w.wert} setzen={wert => setze({ wert })} /></div>}
    daumen={zu ? <Weiter tun={weiter} /> : <>
      <Weiter fehlt={belastet && !befinden ? null : fehlt} laeuft={laeuft} tun={() => (belastet && !befinden ? setFragt(true) : schreiben('abgeschlossen'))}>{t(belastet && !befinden ? 'tests.weiter' : alt ? 'tests.korrektur_speichern' : 'tests.speichern_weiter')}</Weiter>
      {zweite && <button type="button" class="stillknopf" data-andere-auslassen onClick={weiter}>{t('tests.andere_auslassen')}</button>}
      {koerp && !alt && <StoppKnopf tun={() => schreiben('warnzeichen')} />}</>}
    blatt={blatt && <StandBlatt erlaubt={k.wert ? ['teilweise', 'unsicher', 'ausgelassen', 'abgebrochen'] : ['unsicher', 'ausgelassen', 'abgebrochen']} stand={alt && { status: alt.status, grund: alt.bedingungen?.abbruchgrund }} zu={() => setBlatt(false)}
      setzen={x => (x.status === 'teilweise' && zahlAus(w.wert) === null ? melden(t('tests.erst_zahl')) : schreiben(x.status, x.grund))} />}>
    {k.varianten.length > 1 && <Zeilenwahl name="variante" legende={t('tests.variante')} setzen={variante => setze({ variante, ergebnis: '', ergebnis2: '' })} werte={k.varianten.map(v => ({ wert: v, name: t('tests.var.' + v), an: w.variante === v }))} />}
    <p>{t('tests.ablauf.' + code)}</p>
    {zu ? <Hinweis>{grundZu || t('tests.befinden.vorschau')}</Hinweis> : <>
      {k.vertraut && <Zeilenwahl art="checkbox" name="vertraut" legende={t('tests.vertraut')} setzen={(_, an) => setze({ vertraut: an })} werte={[{ wert: 'ja', name: t('tests.vertraut'), an: w.vertraut }]} />}
      {letzte && !alt && letzte.durchgang_id !== durchgang && <p class="leise">{t('tests.letzter_eintrag', { datum: datumJahr(letzte.gemessen_am) })}</p>}
      {seiten && <Wahl name="seite" legende={t('tests.seite')} wert={w.seite} setzen={seite => setze({ seite })} werte={[...(k.seiten_frei ? [['', t('tests.seite_keine')]] : []), ['links', t('test.seite.links')], ['rechts', t('test.seite.rechts')]]} />}
      {zuGross && <Grenze v={w.wert} max={max} />}
      {felder.includes('passage') && feld('passage')}
      {ergebnisse && <Zeilenwahl name="ergebnis" legende={t('tests.ergebnis')} setzen={ergebnis => setze({ ergebnis })} werte={ergebnisse.map(x => ({ wert: x, name: ergebnisWort(code, x), an: w.ergebnis === x }))} />}
      {ergebnisse2 && w.ergebnis === 'ja' && <Abschnitt titel={t('tests.ergebnis2.' + code)}><Zeilenwahl name="ergebnis2" legende={t('tests.ergebnis2.' + code)} setzen={ergebnis2 => setze({ ergebnis2 })} werte={ergebnisse2.map(x => ({ wert: x, name: t('tests.erg2.' + code + '.' + x), an: w.ergebnis2 === x }))} /></Abschnitt>}
      {felder.some(f => f !== 'passage') && <div class="felder">{felder.filter(f => f !== 'passage').map(feld)}</div>}
      {k.felder.includes('anstrengung') && <Abschnitt titel={t('tests.wie_anstrengend')}><Wahl name="anstrengung" legende={t('test.anstrengung')} werte={anstrengungen()} wert={w.anstrengung} setzen={anstrengung => setze({ anstrengung })} /></Abschnitt>}
      <ul class="posten"><Posten tun={() => setBlatt(true)} titel={t('tests.nicht_geschafft')} data-nicht-geschafft /></ul></>}
  </Testschritt>
}
