// Fortschritt (Anforderungen A7, A10): die Woche, Körperbereiche, Entwicklung je Übung, Gewicht, Tests, Rückblick auf das Jahr und die
// Daten zum Mitnehmen. Alles außer dem Export entsteht aus den Daten auf dem Gerät und geht auch ohne Netz.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { api, ApiFehler } from './api.js'
import { t } from './sprache.js'
import { Auswahl, Hinweis, Meldung, Symbol } from './teile.jsx'
import { Kurve } from './kurven.jsx'
import { Abschnitt, Blatt, Buehne, Posten, Rollend, Seite, Tagesband, Wahl, Zeilenwahl, fest, useBreit } from './seite.jsx'
import { useKatalog, useVerlauf, useZeilen } from './bestand.js'
import { bandAb, useTage } from './tage.js'
import { amTag, anzahl, datumJahr, gemachtText, heuteDatum, kilo, mitVorzeichen, sekunden, tagMonat, tagWort, testName, wannText, zielName, zone } from './worte.js'
import { profilFelder } from './coach-plan.js'
import { Koerper, MesswertBlatt, ReihenKopf, seitErstem, useKoerper } from './koerper.jsx'
import { besteSaetze, bestwert, fortschrittWorte, hoehepunktAufloesen, rueckblickDaten, testReihen, testVerbessert, uebungsReihen, zahlDe } from '../../gemeinsam/auswertung.js'
import { bereichsSaetze } from '../../gemeinsam/coach/alltag.js'
import { datumPlus } from '../../gemeinsam/coach/zeit.js'
import { wegStand } from '../../gemeinsam/meilensteine.js'
import { BEREICHE as KOERPERBEREICHE } from '../../gemeinsam/coach/katalog.js'

const TABELLEN = ['einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'test_ergebnis', 'messwert', 'ziel', 'unterziel', 'sporttag', 'profil', 'coach_zustand']
/** Zeilen der Auswertung, aktuell bei jeder Änderung (tabellen: feste Liste je Aufrufer); null, solange geladen wird. */
function useDaten(tabellen = TABELLEN) {
  const z = tabellen.map(tab => useZeilen(tab))
  return useMemo(() => (z.every(Boolean) ? Object.fromEntries(tabellen.map((tab, i) => [tab, z[i]])) : null), z)
}
const Laedt = ({ titel, zurueck }) => <Seite titel={titel} zurueck={zurueck}><p class="laden">{t('allgemein.laedt')}</p></Seite>

// ---- Eine Übung im Verlauf ----
/** Reihe einer Übung als Kurven: Wiederholungen je Termin, Dauer der Termine ohne Wiederholungen, dazu die höchste Last, falls erfasst. */
function uebungsKurven(r) {
  const k = [], reihe = (feld) => r.punkte.filter(p => p[feld] !== null).map(p => ({ zeit: p.zeit, wert: p[feld] }))
  const wdh = reihe('wdh'), dauer = r.punkte.filter(p => p.wdh === null && p.dauer_s !== null).map(p => ({ zeit: p.zeit, wert: p.dauer_s })), last = reihe('last_max')
  if (last.length > 1) k.push({ titel: t('auswertung.last_je_termin'), einheit: 'kg', reihen: [{ name: r.name, punkte: last }] })
  if (wdh.length > 1) k.push({ titel: t('auswertung.wdh_je_termin'), einheit: t('auswertung.wdh'), reihen: [{ name: r.name, punkte: wdh }] })
  if (dauer.length > 1) k.push({ titel: t('auswertung.dauer_je_termin'), einheit: 's', reihen: [{ name: r.name, punkte: dauer }] })
  return k
}
const mitMass = (mass, wert) => (mass === 'last' ? kilo(wert) : mass === 'dauer' ? sekunden(wert) : mass === 'haenge' ? anzahl('fortschritt.haenge', wert) : t('training.wdh_n', { n: wert }))
const satzWert = (s) => (s.soll?.intervall ? t(s.wdh === 1 ? 'training.hang_je' : 'training.haenge_je', { n: s.wdh ?? '–', s: s.dauer_s ?? '–' }) : s.wdh !== null ? t('training.wdh_n', { n: s.wdh }) : sekunden(s.dauer_s)) + (s.soll?.seitenweise ? ' ' + t('training.seitenweise') : '')
/** Kurven, bester Satz je Last und die letzten fünf Termine. */
export function VerlaufInhalt({ r }) {
  const beste = besteSaetze(r), kurven = uebungsKurven(r)
  return <>
    {kurven.map((k, i) => <Kurve key={i} {...k} />)}
    {!kurven.length && <p class="leise">{t('auswertung.erst_ein_termin')}</p>}
    {beste.length > 0 && <section class="gruppe-eng"><h3>{t(beste.length > 1 ? 'fortschritt.beste_saetze' : 'fortschritt.bester_satz')}</h3>
      <dl class="kennzeilen">{beste.slice(0, 5).map(s => <div key={String(s.last)}><dt>{s.last !== null ? kilo(s.last) : t('fortschritt.ohne_gewicht')}<span class="nur-vorleser">: </span></dt><dd>{satzWert(s)} <span class="leise">{wannText(s.tag)}</span></dd></div>)}</dl></section>}
    <section class="gruppe-eng"><h3>{t('fortschritt.letzte_termine')}</h3>
      <ul class="posten">{r.punkte.slice(-5).reverse().map(p => <Posten key={p.einheit_id + p.zeit} href={'#einheit/' + p.einheit_id} titel={gemachtText({ werte: p.werte, saetze: p.saetze, last: p.last_max }, p.soll) || anzahl('training.satz', p.saetze)}
        zusatz={[datumJahr(p.zeit), p.antwort ? t('einheit.rm.' + p.antwort) : ''].filter(Boolean).join(' · ')} />)}</ul></section>
  </>
}
const VERLAUF = ['einheit', 'einheit_uebung', 'satz', 'rueckmeldung']
/** Reihe einer einzelnen Übung (Katalog oder eigene); undefined ohne Termin. */
export function useReihe(quelle, uebungId) {
  const z = useDaten(VERLAUF), katalog = useKatalog()
  return useMemo(() => z && uebungsReihen({ ...z, einheit_uebung: z.einheit_uebung.filter(u => u.daten.uebung_quelle === quelle && u.daten.uebung_id === uebungId) }, { zone: zone(), katalog })[0], [z, quelle, uebungId, katalog])
}
/** „Mein Verlauf“ auf der Seite einer Übung. */
export function MeinVerlauf({ quelle, uebungId }) {
  const r = useReihe(quelle, uebungId)
  if (!r) return null
  return <details data-verlauf><summary>{t('auswertung.mein_verlauf')}<span class="angabe">{anzahl('fortschritt.termine', r.punkte.length)}</span></summary><div class="auf-inhalt"><VerlaufInhalt r={r} /></div></details>
}
function VerlaufBlatt({ r, zu }) {
  const da = useKatalog()
  const ziel = r.quelle === 'katalog' ? (da?.get(r.uebung_id)?.name ? '#uebung/' + r.uebung_id : null) : r.uebung_id ? '#eigene/' + r.uebung_id : null
  return <Blatt titel={r.name} zu={zu} fuss={ziel && <a class="nebenknopf" href={ziel}>{t('fortschritt.zur_uebung')}</a>}><VerlaufInhalt r={r} /></Blatt>
}

/** Kleine Treppe: der Bestwert bis zu jedem Tag. */
function Funke({ punkte }) {
  const b = 96, h = 30, zeit = (p) => new Date(p.zeit).getTime(), t0 = zeit(punkte[0]), t1 = zeit(punkte.at(-1)), lo = punkte[0].wert, hi = punkte.at(-1).wert
  const x = (p) => +(1 + (zeit(p) - t0) / (t1 - t0 || 1) * (b - 6)).toFixed(1), y = (v) => +(h - 5 - (v - lo) / (hi - lo || 1) * (h - 10)).toFixed(1)
  const w = punkte.flatMap((p, i) => (i ? [[x(p), y(punkte[i - 1].wert)], [x(p), y(p.wert)]] : [[x(p), y(p.wert)]]))
  return <svg class="funke" viewBox={`0 0 ${b} ${h}`} aria-hidden="true"><polyline points={w.map(q => q.join(' ')).join(' ')} /><circle cx={w.at(-1)[0]} cy={w.at(-1)[1]} r="4.5" /></svg>
}
/** Übungen mit ihrem Bestwert: {r, b (bestwert), mehr: besser als beim ersten Termin, zuletzt}. */
const bestwerte = (reihen) => reihen.map(r => { const b = bestwert(r); return { r, b, mehr: !!b && b.punkte.at(-1).wert > b.punkte[0].wert, zuletzt: r.punkte.at(-1).zeit } })
function Bestwert({ x, oeffnen }) {
  const { r, b } = x, soll = r.punkte.at(-1).soll
  const zusatz = !b ? '' : [x.mehr ? wannText(b.punkte[0].tag) + ' ' + mitMass(b.mass, b.punkte[0].wert) : anzahl('fortschritt.termine', r.punkte.length), b.mass !== 'last' && b.last !== null ? t('fortschritt.mit_gewicht', { kg: kilo(b.last) }) : '', soll?.seitenweise ? t('training.seitenweise') : ''].filter(Boolean).join(', ')
  return <li><button type="button" data-reihe={r.schluessel} onClick={() => oeffnen(r)}><span>{r.name}<small>{zusatz}</small></span>
    <span class="entw-wert"><b>{b ? mitMass(b.mass, b.punkte.at(-1).wert) : '–'}</b>{b && b.punkte.length > 1 && <Funke punkte={b.punkte} />}</span></button></li>
}

// ---- Übersicht ----
const montagVon = (tag) => datumPlus(tag, -((new Date(tag + 'T12:00:00').getDay() + 6) % 7))
/** Kalenderwoche nach ISO 8601: die Woche mit dem Donnerstag. */
function kalenderwoche(tag) {
  const do_ = datumPlus(montagVon(tag), 3), eins = datumPlus(montagVon(do_.slice(0, 4) + '-01-04'), 3)
  return Math.round((new Date(do_ + 'T12:00:00Z') - new Date(eins + 'T12:00:00Z')) / 604800000) + 1
}
function wocheAb(d, ab) {
  const bis = datumPlus(ab, 6), e = d.einheiten.filter(x => x.tag >= ab && x.tag <= bis)
  return { einheiten: e.length, minuten: e.reduce((s, x) => s + (x.minuten || 0), 0), bouldern: [...d.je].filter(([tag, x]) => tag >= ab && tag <= bis && x.bouldern).length }
}
const wocheText = (w) => [w.minuten ? t('zeit.min', { n: w.minuten }) : w.einheiten ? anzahl('training.einheiten', w.einheiten) : '', w.bouldern ? anzahl('fortschritt.gebouldert', w.bouldern) : ''].filter(Boolean).join(', ')
/** Das laufende Jahr am Rechner: ein Feld je Tag, Wochen von links nach rechts, Montag oben. */
function JahrFelder({ d }) {
  const heute = heuteDatum(), jahr = heute.slice(0, 4), ab = montagVon(jahr + '-01-01'), n = d.einheiten.filter(e => e.tag.startsWith(jahr)).length, b = [...d.je].filter(([tag, x]) => x.bouldern && tag.startsWith(jahr)).length
  const felder = []
  for (let tag = ab; tag <= jahr + '-12-31'; tag = datumPlus(tag, 1)) {
    const x = d.je.get(tag)
    felder.push(<i key={tag} class={[!tag.startsWith(jahr) ? 'ja-leer' : x?.training ? (x.bouldern ? 'ja-tb' : 'ja-t') : x?.bouldern ? 'ja-b' : tag > heute ? 'ja-kommt' : '', tag === heute ? 'ja-heute' : ''].filter(Boolean).join(' ') || undefined} />)
  }
  const monate = Array.from({ length: 12 }, (_, i) => { const tag = `${jahr}-${String(i + 1).padStart(2, '0')}-01`; return [Math.round((Date.parse(montagVon(tag)) - Date.parse(ab)) / 6048e5) + 1, new Date(tag + 'T12:00:00').toLocaleDateString('de-DE', { month: 'short' }).replace('.', '')] })
  return <section class="gruppe-eng" data-jahr={n}><div><h2 class="kapitel">{t('fortschritt.jahr', { jahr })}</h2>
    <p class="leise klein">{n || b ? [n ? anzahl('training.einheiten', n) : '', b ? anzahl('fortschritt.bouldertage', b) : ''].filter(Boolean).join(', ') : t('fortschritt.jahr_leer')}</p></div>
    <div class="jahr-felder" aria-hidden="true">{felder}{monate.map(([spalte, name]) => <span key={name} style={{ gridColumn: spalte + ' / span 4' }}>{name}</span>)}</div></section>
}
/** Bevor es Bestwerte gibt: was hier wachsen wird. */
const EntwicklungLeer = () => <Abschnitt titel={t('fortschritt.entwicklung')} unter={t('fortschritt.entwicklung_leer')}>
  <ul class="posten entwicklung-leer">{['wiederholungen', 'gewicht', 'haltezeit'].map((k, i) => <li key={k}><p class="posten-ruhig">{t('fortschritt.leer_' + k)}<svg viewBox="0 0 96 30" width="96" height="30" aria-hidden="true"><path d={['M2 26L30 22 58 14 92 6', 'M2 26L40 20 66 18 92 8', 'M2 25L34 15 60 12 92 5'][i]} /></svg></p></li>)}</ul></Abschnitt>
function WocheBuehne({ d }) {
  const montag = montagVon(heuteDatum()), w = wocheAb(d, montag), davor = wocheText(wocheAb(d, datumPlus(montag, -7))), letzte = d.einheiten[0]
  const leer = !d.einheiten.length && !d.je.size
  return <Buehne weg={wegStand(d.einheiten.length).anteil}>
    <h1 class="frage">{t(leer ? 'fortschritt.leer' : w.einheiten ? 'fortschritt.woche' : w.bouldern ? 'fortschritt.woche_bouldern' : 'fortschritt.woche_leer')}</h1>
    {w.einheiten > 0 && <p class="riesig riesig-klein">{w.minuten || w.einheiten}<small>{w.minuten ? t('heute.min') : t(w.einheiten === 1 ? 'fortschritt.einheit' : 'fortschritt.einheiten')}</small></p>}
    <Tagesband tage={bandAb(d.je, montag, 7)} />
    <p class="leise buehne-fuss">{leer ? t('fortschritt.leer_text') : davor ? t('fortschritt.letzte_woche', { was: davor }) : letzte && !w.einheiten ? t('heute.zuletzt', { tag: tagWort(letzte.tag) }) : t('fortschritt.woche_text')}</p>
  </Buehne>
}

/** Bestätigte Sätze je Körperbereich, ohne Soll und ohne Lücken (05 §4). */
function SaetzeBlatt({ verlauf, katalog, zu }) {
  const heute = heuteDatum(), je = (n) => new Map(bereichsSaetze({ einheiten: verlauf, katalog, ab: datumPlus(heute, 1 - n), bis: heute, zone: zone() }).map(x => [x.bereich, x]))
  const sieben = je(7), monat = je(28)
  return <Blatt titel={t('fortschritt.saetze')} zu={zu}>
    <p class="leise">{t('fortschritt.saetze_text')}</p>
    <Rollend klasse="tabelle"><table><thead><tr><th scope="col">{t('fortschritt.bereich')}</th><th scope="col" class="zahl">{t('fortschritt.tage_7')}</th><th scope="col" class="zahl">{t('fortschritt.wochen_4')}</th><th scope="col" class="zahl">{t('fortschritt.mitarbeit')}</th></tr></thead>
      <tbody>{[...monat.values()].map(x => <tr key={x.bereich}><th scope="row">{t('coach.bereich.' + x.bereich)}</th><td class="zahl">{sieben.get(x.bereich)?.haupt || 0}</td><td class="zahl">{x.haupt}</td><td class="zahl">{x.mit}</td></tr>)}</tbody></table></Rollend>
  </Blatt>
}
export function Koerperbereiche({ oeffnen }) {
  const breit = useBreit()
  const verlauf = useVerlauf(), katalog = useKatalog(), heute = heuteDatum()
  const zeilen = useMemo(() => (verlauf && katalog ? bereichsSaetze({ einheiten: verlauf, katalog, ab: datumPlus(heute, -27), bis: heute, zone: zone() }).filter(x => x.tage).sort((a, b) => b.tage - a.tage || b.haupt - a.haupt) : []), [verlauf, katalog, heute])
  if (!zeilen.length) return breit ? <Abschnitt titel={t('fortschritt.bereiche')} unter={t('fortschritt.bereiche_leer')} data-bereiche-leer><ul class="anteile">{KOERPERBEREICHE.filter(x => x !== 'nacken').map(x => <li key={x}><span>{t('bereich.kurz.' + x)}</span><i aria-hidden="true"><b class="anteil-leer" /></i></li>)}</ul></Abschnitt> : null
  const meiste = zeilen[0].tage
  return <Abschnitt titel={t('fortschritt.bereiche')} unter={t('fortschritt.bereiche_text')}>
    <ul class="anteile">{zeilen.map(x => <li key={x.bereich} data-bereichstage={x.bereich}><span>{t((x.bereich === 'finger_griff' ? 'coach.bereich.' : 'bereich.kurz.') + x.bereich)}</span><i aria-hidden="true"><b style={{ width: (x.tage / meiste * 100).toFixed(1) + '%' }} /></i><span class="anteil-wert">{anzahl('fortschritt.tag', x.tage)}</span></li>)}</ul>
    <ul class="posten"><Posten tun={() => oeffnen(<SaetzeBlatt verlauf={verlauf} katalog={katalog} zu={() => oeffnen(null)} />)} titel={t('fortschritt.saetze')} /></ul>
  </Abschnitt>
}

const ohneScheiben = (x, w) => x.test === 'zusatz_A2' && x.einheit === 'kg' && Number(w) === 0
/** Einheit einer Testreihe in Worten (Wdh., Anzahl …); Zugkraft mit 0 kg heißt „ohne Zusatzscheiben“ (03_A2_Zugkraft). */
const testEinheit = (x, w) => (!x.einheit || ohneScheiben(x, w) ? '' : t('auswertung.einheit.' + x.einheit))
const testZahl = (x, w) => (ohneScheiben(x, w) ? t('tests.a2.ohne_scheiben') : zahlDe(w))
const testWert = (x, w) => [testZahl(x, w), testEinheit(x, w)].filter(Boolean).join(' ')
/** Festlegende Bedingungen einer Reihe außer der Variante (Griff, Gerät, Endregel …) als Text (Review N3). */
const MERK_AUSWAHL = ['zaehlweise', 'endregel']
const merkWert = (k, v) => (typeof v === 'number' ? zahlDe(v) : k === 'aufbau' ? tagMonat(v) : MERK_AUSWAHL.includes(k) ? t('tests.wert.' + k + '.' + v) : String(v))
const merkText = (x) => (x.merkmale || []).filter(([k]) => k !== 'variante').map(([k, v]) => t('tests.feld.' + k) + ' ' + merkWert(k, v)).join(', ')
const testTitel = (x) => testName(x.test) + (x.seite ? ', ' + t('auswertung.seite.' + x.seite) : '')
const testZusatz = (x) => [x.variante && t('tests.var.' + x.variante), merkText(x)].filter(Boolean).join(' · ')
const testText = (x) => [testTitel(x), testZusatz(x)].filter(Boolean).join(' · ')
const undListe = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' ' + t('allgemein.und') + ' ' + l.at(-1))

function TestAbschnitt({ reihen }) {
  const tage = [...new Set(reihen.flatMap(x => [x.punkte[0].tag, x.punkte.at(-1).tag]))].sort()
  if (!reihen.length) return <Abschnitt titel={t('tests.titel')} unter={t('fortschritt.tests_text')}><ul class="posten"><Posten href="#test" titel={t('fortschritt.tests_machen')} /></ul></Abschnitt>
  return <Abschnitt titel={t('tests.titel')} unter={tage.length < 3 ? undListe(tage.map(tagMonat)) : t('fortschritt.tests_zuletzt', { wann: amTag(tage.at(-1)) })}>
    <ul class="vergleich">{reihen.slice(0, 6).map(x => { const a = x.punkte[0], b = x.punkte.at(-1); return <li key={x.schluessel}><span>{testTitel(x)}</span>
      <span>{x.punkte.length > 1 && <><span class="nur-vorleser">{t('fortschritt.von')} </span>{testZahl(x, a.wert)}<span aria-hidden="true"> → </span><span class="nur-vorleser"> {t('fortschritt.auf')} </span></>}<b>{testWert(x, b.wert)}</b></span></li> })}</ul>
    <ul class="posten"><Posten href="#fortschritt/tests" titel={t('fortschritt.tests_verlauf')} /><Posten href="#test" titel={t('fortschritt.tests_wiederholen')} /></ul>
  </Abschnitt>
}

function Uebersicht({ ich }) {
  const d = useTage(), z = useDaten(), k = useKoerper(ich), breit = useBreit(), katalog = useKatalog()
  const [blatt, setBlatt] = useState(null)
  const { werte, tests } = useMemo(() => (z ? { werte: bestwerte(uebungsReihen(z, { zone: zone(), katalog })), tests: testReihen(z, { zone: zone() }) } : { werte: [], tests: [] }), [z, katalog])
  if (!d || !z || !k) return <Laedt titel={t('nav.fortschritt')} />
  const zu = () => setBlatt(null), jahr = heuteDatum().slice(0, 4)
  // Zuerst, was sich verändert hat, dann das zuletzt Geübte
  const oben = [...werte].sort((a, b) => b.mehr - a.mehr || (a.zuletzt < b.zuletzt ? 1 : -1)).slice(0, 4)
  const gewicht = k.gruppen.includes('gewicht'), g = k.reihen.find(x => x.schluessel.startsWith('gewicht') && x.r)
  const uebrige = k.reihen.filter(x => x !== g && x.r)
  const entwicklung = oben.length > 0 ? <Abschnitt titel={t('fortschritt.entwicklung')} unter={t('fortschritt.entwicklung_text')}>
        <ul class="posten entwicklung">{oben.map(x => <Bestwert key={x.r.schluessel} x={x} oeffnen={r => setBlatt(<VerlaufBlatt r={r} zu={zu} />)} />)}
          {werte.length > oben.length && <Posten href="#fortschritt/uebungen" titel={t('fortschritt.alle_uebungen')} angabe={werte.length} />}</ul></Abschnitt> : breit && <EntwicklungLeer />
  const gewichtTeil = gewicht && <Abschnitt titel={t('messwert.gruppe.gewicht')} unter={g ? seitErstem(g.r) : t('messwert.noch_keiner')} data-gewicht>
        {g ? <ReihenKopf x={g} eintragen={() => setBlatt(<MesswertBlatt k={k} art="gewicht" zu={zu} />)} />
          : <p><button type="button" class="nebenknopf" data-messwert-neu="gewicht" onClick={() => setBlatt(<MesswertBlatt k={k} art="gewicht" zu={zu} />)}><Symbol name="plus" />{t('messwert.eintragen')}</button></p>}</Abschnitt>
  const rueckblick = <Abschnitt titel={t('auswertung.rueckblick')}><ul class="posten">
        <Posten href="#fortschritt/jahr" titel={t('fortschritt.jahr', { jahr })} />
        <Posten href="#fortschritt/koerper" titel={t('messwert.titel')} zusatz={uebrige.length ? uebrige.slice(0, 3).map(x => `${x.name} ${zahlDe(x.r.punkte.at(-1).wert)} ${x.r.einheit}`).join(', ') : k.wahl.length ? undefined : t('messwert.aus')} />
      </ul></Abschnitt>
  const mitnehmen = <Abschnitt titel={t('fortschritt.mitnehmen')}><ul class="posten">
        <Posten tun={() => setBlatt(<ExportBlatt art="csv" ich={ich} zu={zu} />)} titel={t('fortschritt.csv')} angabe="CSV" data-export="csv" />
        <Posten tun={() => setBlatt(<ExportBlatt art="pdf" ich={ich} zu={zu} />)} titel={t('fortschritt.pdf')} angabe="PDF" data-export="pdf" />
      </ul></Abschnitt>
  return <Seite titel={t('nav.fortschritt')} rechts={t('fortschritt.kw', { n: kalenderwoche(heuteDatum()) })}>
    <WocheBuehne d={d} />
    {breit ? <div class="weiteres"><JahrFelder d={d} />
      <div class="spalten"><div><Koerperbereiche oeffnen={setBlatt} />{gewichtTeil}<TestAbschnitt reihen={tests} /></div><div>{entwicklung}{rueckblick}{mitnehmen}</div></div></div>
      : <div class="weiteres"><Koerperbereiche oeffnen={setBlatt} />{entwicklung}{gewichtTeil}<TestAbschnitt reihen={tests} />{rueckblick}{mitnehmen}</div>}
    {blatt}
  </Seite>
}

// ---- Alle Übungen ----
const ORDNUNG = { zuletzt: (a, b) => (a.zuletzt < b.zuletzt ? 1 : -1), oft: (a, b) => b.r.punkte.length - a.r.punkte.length || a.r.name.localeCompare(b.r.name, 'de'), name: (a, b) => a.r.name.localeCompare(b.r.name, 'de') }
function AlleUebungen() {
  const z = useDaten(VERLAUF), katalog = useKatalog()
  const [nach, setNach] = useState('zuletzt')
  const [offen, setOffen] = useState(null)
  const werte = useMemo(() => (z ? bestwerte(uebungsReihen(z, { zone: zone(), katalog })) : null), [z, katalog])
  if (!werte) return <Laedt titel={t('fortschritt.alle_uebungen')} zurueck="fortschritt" />
  return <Seite titel={t('fortschritt.alle_uebungen')} zurueck="fortschritt">
    <Buehne><h1 class="ansage">{anzahl('fortschritt.uebung', werte.length)}</h1>
      <div class="wahl-zeile"><Wahl name="nach" legende={t('fortschritt.ordnung')} werte={Object.keys(ORDNUNG).map(x => [x, t('fortschritt.nach.' + x)])} wert={nach} setzen={setNach} /></div></Buehne>
    <div class="weiteres"><ul class="posten entwicklung">{[...werte].sort(ORDNUNG[nach]).map(x => <Bestwert key={x.r.schluessel} x={x} oeffnen={setOffen} />)}</ul></div>
    {offen && <VerlaufBlatt r={offen} zu={() => setOffen(null)} />}
  </Seite>
}

// ---- Tests im Verlauf ----
function TestVerlauf() {
  const z = useDaten(['test_ergebnis'])
  const gruppen = useMemo(() => {
    if (!z) return null
    // Eine Kurve je Aufgabe, Variante und Einheit (Seiten gemeinsam); verschiedene Varianten nie in einer Kurve
    const je = new Map()
    for (const x of testReihen(z, { zone: zone() })) { const k = [x.test, JSON.stringify(x.merkmale || []), x.einheit || ''].join('|'); if (!je.has(k)) je.set(k, []); je.get(k).push(x) }
    return [...je]
  }, [z])
  if (!gruppen) return <Laedt titel={t('fortschritt.tests_verlauf')} zurueck="fortschritt" />
  return <Seite titel={t('tests.titel')} zurueck="fortschritt">
    <Buehne><h1 class="ansage">{t('fortschritt.tests_verlauf')}</h1></Buehne>
    <div class="weiteres weiteres-zwei">{!gruppen.length && <p class="leise">{t('fortschritt.tests_text')}</p>}
      {gruppen.map(([k, l]) => <Abschnitt key={k} titel={testName(l[0].test)} unter={testZusatz(l[0]) || undefined}>
        {l.some(x => x.punkte.length > 1) && <Kurve einheit={testEinheit(l[0], 1)} reihen={l.slice(0, 2).map(x => ({ name: x.seite ? t('auswertung.seite.' + x.seite) : testName(x.test), punkte: x.punkte }))} />}
        <dl class="kennzeilen">{l.flatMap(x => x.punkte.slice(-4).reverse().map(p => <div key={x.schluessel + p.zeit}><dt>{[tagMonat(p.tag), x.seite && t('auswertung.seite.' + x.seite)].filter(Boolean).join(', ')}</dt><dd>{testWert(x, p.wert)}</dd></div>))}</dl>
      </Abschnitt>)}</div>
  </Seite>
}

// ---- Rückblick (07_Jahresrueckblick) ----
const tagDe = (tag) => { const [j, m, d] = tag.split('-'); return `${d}.${m}.${j}` }
/** Fortschritt in Worten: „Klimmzug (2 Sätze): eine Wiederholung mehr (12 am 04.05.2026, 13 am 06.10.2026)“. */
function fortschrittText(f) {
  const w = fortschrittWorte(f), s = fortschrittWorte(f, 'seit_start'), einheit = f.mass === 'wdh' ? t('auswertung.wdh') : 's'
  const teile = [w && t('fortschritt.mit_werten', { text: t('fortschritt.' + w.schluessel, w.werte), a: zahlDe(f.erster.wert), am_a: tagDe(f.erster.tag), b: zahlDe(f.letzter.wert), am_b: tagDe(f.letzter.tag), einheit }),
    s && t('fortschritt.seit_start', { text: t('fortschritt.' + s.schluessel, s.werte), am: tagDe(f.start.tag), a: zahlDe(f.start.wert), einheit })].filter(Boolean)
  if (!teile.length) return null
  return t('fortschritt.zeile', { name: f.name, text: teile.join('; '), bedingung: f.last_kg !== null ? anzahl('fortschritt.mit_last', f.saetze, { kg: zahlDe(f.last_kg) }) : anzahl('fortschritt.ohne_last', f.saetze) })
}
const zielErreicht = (g) => t('auswertung.ziel_erreicht', { ziel: zielName(g), am: datumJahr(g.am) })
/** Text eines aufgelösten Höhepunkts (hoehepunktAufloesen), immer aus dem aktuellen Stand. */
function hoehepunktText(a) {
  if (!a) return null
  if (a.art === 'eigener') return a.text
  if (a.art === 'ziel') return zielErreicht(a.ziel)
  if (a.art === 'test') { const x = a.test; return testText(x) + ': ' + t('auswertung.test_von_bis', { a: testZahl(x, x.erster.wert), b: testZahl(x, x.letzter.wert), einheit: testEinheit(x, x.letzter.wert), d: mitVorzeichen(x.veraenderung) }) }
  if (a.art === 'uebung') return fortschrittText(a.fortschritt)
  if (a.art === 'wiedereinstieg') return t('fortschritt.wiedereinstieg', { am: tagDe(a.wiedereinstieg.tag) })
  return null
}
/** Was als eigener Höhepunkt wählbar ist: erreichte Ziele, verbesserte Tests, Fortschritt in Worten, Wiedereinstieg. */
function kandidaten(r) {
  const k = [...r.erreichte_ziele.map(g => ({ art: 'ziel', ref: g.ref })), ...r.tests.filter(testVerbessert).map(x => ({ art: 'test', ref: x.schluessel })),
    ...r.fortschritt.filter(f => f.veraenderung > 0).map(f => ({ art: 'uebung', ref: f.schluessel })), ...(r.wiedereinstieg ? [{ art: 'wiedereinstieg', ref: r.wiedereinstieg.tag }] : [])]
  return k.map(x => ({ ...x, text: hoehepunktText(hoehepunktAufloesen(x, r)) })).filter(x => x.text)
}
/** Den eigenen Höhepunkt des Jahres aus den Erfolgen wählen oder selbst beschreiben (07_Jahresrueckblick §1). */
function HoehepunktBlatt({ ich, jahr, r, gespeichert, zu }) {
  const liste = kandidaten(r)
  const [wahl, setWahl] = useState(gespeichert ? (gespeichert.art === 'eigener' ? 'eigener' : gespeichert.art + '|' + gespeichert.ref) : liste.length ? '' : 'eigener')
  const [text, setText] = useState(gespeichert?.art === 'eigener' ? gespeichert.text : '')
  const setzen = (h) => profilFelder(ich, p => { const n = { ...(p.hoehepunkte || {}) }; if (h) n[jahr] = h; else delete n[jahr]; return { hoehepunkte: n } })
  const bereit = wahl === 'eigener' ? !!text.trim() : !!wahl
  async function sichern(schliessen) {
    if (!bereit) return
    const k = liste.find(x => x.art + '|' + x.ref === wahl)
    await setzen(wahl === 'eigener' ? { art: 'eigener', text: text.trim().slice(0, 300) } : k ? { art: k.art, ref: k.ref } : gespeichert)
    schliessen()
  }
  return <Blatt titel={t('fortschritt.hoehepunkt_frage')} zu={zu} fuss={(schliessen) => <>
    {gespeichert && <button type="button" class="nebenknopf gefahr" onClick={async () => { await setzen(null); schliessen() }}>{t('fortschritt.hoehepunkt_entfernen')}</button>}
    <button type="button" class="hauptknopf" data-hoehepunkt-sichern aria-disabled={!bereit || undefined} onClick={() => sichern(schliessen)}>{t(bereit ? 'allgemein.speichern' : wahl === 'eigener' ? 'fortschritt.hoehepunkt_fehlt' : 'fortschritt.hoehepunkt_erst')}</button></>}>
    {liste.length > 0 && <Zeilenwahl name="hoehepunkt" legende={t('fortschritt.hoehepunkt_frage')} setzen={setWahl}
      werte={[...liste.map(k => ({ wert: k.art + '|' + k.ref, name: k.text, an: wahl === k.art + '|' + k.ref })), { wert: 'eigener', name: t('fortschritt.hoehepunkt_eigener'), an: wahl === 'eigener' }]} />}
    {wahl === 'eigener' && <label class="feld"><span>{t('fortschritt.hoehepunkt_text')}</span><textarea rows={3} maxLength={300} value={text} onInput={e => setText(e.currentTarget.value)} placeholder={t('fortschritt.hoehepunkt_platz')} /></label>}
  </Blatt>
}

function Jahr({ ich }) {
  const z = useDaten(), katalog = useKatalog(), jahr = Number(heuteDatum().slice(0, 4))
  const [zeitraum, setZeitraum] = useState('jahr')
  const [offen, setOffen] = useState(false)
  const d = useMemo(() => {
    if (!z) return null
    const grenzen = zeitraum === 'jahr' ? { von: `${jahr}-01-01`, bis: null } : zeitraum === 'vorjahr' ? { von: `${jahr - 1}-01-01`, bis: `${jahr - 1}-12-31` } : zeitraum === '90' ? { von: datumPlus(heuteDatum(), -90), bis: null } : { von: null, bis: null }
    return { r: rueckblickDaten(z, { zone: zone(), ...grenzen, katalog }), profil: z.profil.find(p => p.id === ich.id) || null }
  }, [z, zeitraum, katalog])
  if (!d) return <Laedt titel={t('auswertung.rueckblick')} zurueck="fortschritt" />
  const { r } = d, dasJahr = zeitraum === 'jahr' ? String(jahr) : zeitraum === 'vorjahr' ? String(jahr - 1) : null
  const gespeichert = dasJahr ? d.profil?.daten.hoehepunkte?.[dasJahr] || null : null, jetzt = hoehepunktText(hoehepunktAufloesen(gespeichert, r))
  const zahlen = [['trainingstage', r.trainingstage], ['uebungen', r.uebungen_bestaetigt], ['saetze', r.saetze], ...(r.boulderbezug ? [['bouldertage', r.bouldertage]] : [])]
  const leer = !r.einheiten && !r.tests.length && !r.bouldertage
  return <Seite titel={t('auswertung.rueckblick')} zurueck="fortschritt">
    <Buehne>
      <h1 class="frage">{t(dasJahr ? 'fortschritt.jahr' : zeitraum === '90' ? 'auswertung.letzte_90' : 'fortschritt.insgesamt', { jahr: dasJahr })}</h1>
      <p class="riesig riesig-klein" data-kachel="einheiten">{r.einheiten}<small>{t(r.einheiten === 1 ? 'fortschritt.einheit' : 'fortschritt.einheiten')}</small></p>
      <p class="leise" data-zahlen>{zahlen.filter(x => x[1]).map(([k, n]) => fest(anzahl('fortschritt.zahl.' + k, n))).join(' · ')}</p>
      <div class="wahl-zeile"><Wahl name="zeitraum" legende={t('auswertung.zeitraum')} wert={zeitraum} setzen={setZeitraum} werte={[['jahr', String(jahr)], ['vorjahr', String(jahr - 1)], ['90', t('fortschritt.tage_90')], ['alles', t('auswertung.alles')]]} /></div>
    </Buehne>
    <div class="weiteres weiteres-zwei">
      {leer && <p class="leise">{t('auswertung.leer')}</p>}
      {dasJahr && <Abschnitt titel={t('fortschritt.hoehepunkt', { jahr: dasJahr })}>
        {jetzt ? <p data-hoehepunkt><strong>{jetzt}</strong></p> : <p class="leise">{t(gespeichert ? 'fortschritt.hoehepunkt_weg' : 'fortschritt.hoehepunkt_leer')}</p>}
        <p><button type="button" class="nebenknopf" data-hoehepunkt-waehlen onClick={() => setOffen(true)}>{t(gespeichert ? 'fortschritt.hoehepunkt_aendern' : 'fortschritt.hoehepunkt_waehlen')}</button></p></Abschnitt>}
      {(r.erreichte_ziele.length > 0 || r.wiedereinstieg) && <Abschnitt titel={t('auswertung.gelungen')}><ul class="punkte">
        {r.erreichte_ziele.map(g => <li key={g.ref}>{zielErreicht(g)}{g.kriterium && <span class="leise"> · {t('fortschritt.kriterium', { k: g.kriterium })}</span>}</li>)}
        {r.wiedereinstieg && <li data-wiedereinstieg>{t('fortschritt.wiedereinstieg', { am: tagDe(r.wiedereinstieg.tag) })}</li>}</ul></Abschnitt>}
      {r.tests.length > 0 && <Abschnitt titel={t('auswertung.veraendert')}><ul class="punkte" data-tests>{r.tests.map(x => <li key={x.schluessel}>{testText(x)}: {x.letzter
        ? t('auswertung.test_von_bis', { a: testZahl(x, x.erster.wert), b: testZahl(x, x.letzter.wert), einheit: testEinheit(x, x.letzter.wert), d: mitVorzeichen(x.veraenderung) })
        : t('auswertung.test_einmal', { a: testZahl(x, x.erster.wert), einheit: testEinheit(x, x.erster.wert), am: tagDe(x.erster.tag) })}
        {x.start && <span class="leise" data-seit-start> · {t('fortschritt.test_seit_start', { a: testZahl(x, x.start.wert), einheit: testEinheit(x, x.start.wert), am: tagDe(x.start.tag), d: mitVorzeichen(x.seit_start) })}</span>}</li>)}</ul></Abschnitt>}
      {r.fortschritt.length > 0 && <Abschnitt titel={t('fortschritt.besser')}><ul class="punkte" data-fortschritt>{r.fortschritt.slice(0, 12).map(f => { const x = fortschrittText(f); return x && <li key={f.schluessel}>{x}</li> })}</ul></Abschnitt>}
      {r.aktive_ziele.length > 0 && <Abschnitt titel={t('fortschritt.weiter')}><ul class="posten" data-ziele>{r.aktive_ziele.map(g => <Posten key={g.id} href="#ziele" titel={zielName(g)}
        zusatz={[g.kriterium && t('fortschritt.kriterium', { k: g.kriterium }), g.ausgangswert && t('fortschritt.ausgang', { w: g.ausgangswert }), g.stand ? t('fortschritt.stand', { am: tagDe(g.stand.am) }) : t('fortschritt.stand_offen')].filter(Boolean).join(' · ')} />)}</ul></Abschnitt>}
    </div>
    {offen && <HoehepunktBlatt ich={ich} jahr={dasJahr} r={r} gespeichert={gespeichert} zu={() => setOffen(false)} />}
  </Seite>
}

// ---- Daten mitnehmen ----
const BEREICHE = ['profil', 'training', 'fortschritt', 'tests', 'ziele', 'eigene']
/** Handy oder Tablet, das Dateien teilen kann: Dort landet ein Download sonst in einer Vorschau ohne Weg zurück. */
const teilbar = (datei) => matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [datei] })
/** Alles als Tabellen (CSV im ZIP) oder ein Bericht (PDF) vom Server: erst holen, dann sichern. Lehnt der Server ab, erscheint seine Meldung. */
function ExportBlatt({ art, ich, zu }) {
  const jahr = heuteDatum().slice(0, 4), csv = art === 'csv'
  const [raum, setRaum] = useState(csv ? 'alles' : 'jahr')
  const [von, setVon] = useState(`${jahr}-01-01`), [bis, setBis] = useState(heuteDatum())
  const [bereiche, setBereiche] = useState(BEREICHE)
  const [koerper, setKoerper] = useState(false)
  const [wer, setWer] = useState(''), [leute, setLeute] = useState([])
  const [laeuft, setLaeuft] = useState(false), [fehler, setFehler] = useState(null), [datei, setDatei] = useState(null)
  useEffect(() => { if (ich.rolle === 'admin') api('/benutzer').then(setLeute).catch(() => {}) }, [])
  useEffect(() => { setDatei(null); setFehler(null) }, [raum, von, bis, bereiche, koerper, wer])
  const grenzen = raum === 'jahr' ? [`${jahr}-01-01`, ''] : raum === 'eigener' ? [von, bis] : ['', '']
  const falsch = raum === 'eigener' && von && bis && von > bis ? 'auswertung.zeitraum_falsch' : !bereiche.length ? 'fortschritt.bereich_fehlt' : null
  const herunterladen = (d) => { const url = URL.createObjectURL(d), a = document.createElement('a'); a.href = url; a.download = d.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000) }
  async function sichern(schliessen) {
    if (datei) { try { await navigator.share({ files: [datei] }); schliessen() } catch (e) { if (e.name !== 'AbortError') herunterladen(datei) } return }
    if (falsch || laeuft) return
    setFehler(null); setLaeuft(true)
    try {
      const q = new URLSearchParams({ zone: zone(), bereiche: bereiche.join(','), ...(grenzen[0] ? { von: grenzen[0] } : {}), ...(grenzen[1] ? { bis: grenzen[1] } : {}), ...(wer ? { benutzer: wer } : {}), ...(csv ? {} : { koerperdaten: koerper ? 'ja' : 'nein' }) })
      let r
      try { r = await fetch(`/api/v1/export/${art}?` + q, { credentials: 'same-origin' }) } catch { throw new ApiFehler(0, {}) }
      if (!r.ok) { const j = await r.json().catch(() => null); throw new ApiFehler(r.status, { fehler: j?.fehler, meldung: j?.meldung || t('auswertung.export_fehler') }) }
      const b = await r.blob(), d = new File([b], /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || 'kellersthenic.' + (csv ? 'zip' : 'pdf'), { type: b.type })
      if (teilbar(d)) setDatei(d); else { herunterladen(d); schliessen() }
    } catch (e) { setFehler(e instanceof ApiFehler ? e : new ApiFehler(500, { meldung: t('auswertung.export_fehler') })) } finally { setLaeuft(false) }
  }
  return <Blatt titel={t('fortschritt.' + art)} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" data-export-los aria-disabled={!!falsch || undefined} aria-busy={laeuft || undefined} onClick={() => sichern(schliessen)}>
    {falsch ? t(falsch) : laeuft ? t('auswertung.export_laeuft') : datei ? t('fortschritt.sichern') : t(csv ? 'fortschritt.csv_los' : 'fortschritt.pdf_los')}</button>}>
    <p class="leise">{t(csv ? 'fortschritt.csv_text' : 'fortschritt.pdf_text')}</p>
    <Wahl name="raum" legende={t('auswertung.zeitraum')} wert={raum} setzen={setRaum} werte={[['alles', t('auswertung.alles')], ['jahr', jahr], ['eigener', t('fortschritt.eigener')]]} />
    {raum === 'eigener' && <div class="felder"><label class="feld"><span>{t('auswertung.von')}</span><input type="date" name="von" value={von} max={bis || undefined} onInput={e => setVon(e.currentTarget.value)} /></label>
      <label class="feld"><span>{t('fortschritt.bis')}</span><input type="date" name="bis" value={bis} min={von || undefined} onInput={e => setBis(e.currentTarget.value)} /></label></div>}
    <fieldset class="chips"><legend class="nur-vorleser">{t('auswertung.bereiche')}</legend>{BEREICHE.map(b => <label key={b}><input type="checkbox" name="bereich" value={b} checked={bereiche.includes(b)}
      onChange={e => { const an = e.currentTarget.checked; setBereiche(BEREICHE.filter(x => (x === b ? an : bereiche.includes(x)))) }} /><span>{t('auswertung.bereich.' + b)}</span></label>)}</fieldset>
    {!csv && <label class="schalter"><input type="checkbox" name="koerper" checked={koerper} onChange={e => setKoerper(e.currentTarget.checked)} /><span>{t('auswertung.koerper_pdf')}</span></label>}
    {leute.length > 1 && <Auswahl label={t('auswertung.person')} wert={wer} setzen={setWer} optionen={[['', t('auswertung.ich_selbst')], ...leute.filter(b => b.id !== ich.id).map(b => [b.id, b.anzeigename]), ...(csv ? [['alle', t('fortschritt.alle_personen')]] : [])]} />}
    {ich.offline && <Hinweis art="netz">{t('auswertung.export_netz')}</Hinweis>}
    <Meldung fehler={fehler} />
  </Blatt>
}

export function Fortschritt({ ich, teil }) {
  if (teil === 'uebungen') return <AlleUebungen />
  if (teil === 'tests') return <TestVerlauf />
  if (teil === 'jahr') return <Jahr ich={ich} />
  if (teil === 'koerper') return <Koerper ich={ich} />
  return <Uebersicht ich={ich} />
}
