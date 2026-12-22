// Profil: freiwillige Angaben, mit denen der Coach plant. Jede Zeile öffnet ein Blatt; jede Angabe gilt sofort (ohne „Speichern“-Knopf
// für die ganze Seite) und geht mit dem Abgleich an die anderen Geräte. Gewicht und Umfänge stehen unter Fortschritt.
import { useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Eingabe, Hinweis } from './teile.jsx'
import { useZeilen } from './bestand.js'
import { useBegriffe } from './uebungsdaten.js'
import { Abschnitt, Blatt, Buehne, Posten, Seite, Stellwert, Zeilenwahl, fest, melden, zahlAus } from './seite.jsx'
import { profilFelder } from './coach-plan.js'
import { abgeklaertSetzen, beschwerdenGeklaert, beschwerdenMelden, useAlltag } from './zustand.js'
import { zielAnlegen } from './heute.jsx'
import { MeineVerbindungen } from './verbindungen.jsx'
import { tagVon, tagWort, zahlText } from './worte.js'
import { MUSKEL_BEREICH } from '../../gemeinsam/coach/katalog.js'

const LEER = { geburtsjahr: null, groesse_cm: null, erfahrung: null, bouldern: null, einschraenkungen: [], beschwerden: [], auflagen: [], notiz: null }
const ERFAHRUNG = ['neu', 'etwas', 'regelmaessig', 'erfahren'], GROESSE = [50, 250], AB_GLEICHGEWICHT = 65, GLEICHGEWICHT = 'ks.gleichgewicht'
const jahrJetzt = () => new Date().getFullYear()
/** Muskeln je Körperbereich, jeder nur einmal (die hintere Schulter steht im Coach beim Zug und bei den Schultern). */
const GRUPPEN = (() => { const da = new Set(); return Object.entries(MUSKEL_BEREICH).map(([b, l]) => [b, l.filter(m => !da.has(m) && da.add(m))]).filter(([, l]) => l.length) })()
const fertig = (schliessen) => <button type="button" class="hauptknopf" onClick={schliessen}>{t('allgemein.fertig')}</button>
const schalten = (feld, x, an) => (p) => ({ [feld]: an ? [...new Set([...(p[feld] || []), x])].sort() : (p[feld] || []).filter(y => y !== x) })

/** Eine Zahl: übernommen wird mit dem Hauptknopf, „Keine Angabe“ nimmt sie heraus. */
function ZahlBlatt({ titel, einheit, wert, grenzen, start, dezimal, zu, sichern }) {
  const [text, setText] = useState(zahlText(wert)), [fehler, setFehler] = useState(false)
  const n = zahlAus(text)
  const los = (schliessen) => {
    if (n === null) return setFehler(true)
    if (n < grenzen[0] || n > grenzen[1]) return setFehler(true)
    sichern(dezimal ? n : Math.round(n)); schliessen()
  }
  return <Blatt titel={titel} zu={zu} fuss={(schliessen) => <>
    {fehler && <Hinweis art="fehler">{t('profil.grenzen', { von: grenzen[0], bis: grenzen[1] })}</Hinweis>}
    <button type="button" class="hauptknopf" data-uebernehmen onClick={() => los(schliessen)}>{t('allgemein.speichern')}</button>
    {wert !== null && <button type="button" class="stillknopf" onClick={() => { sichern(null); schliessen() }}>{t('profil.keine_angabe')}</button>}</>}>
    <Stellwert label={titel} einheit={einheit} wert={text} setzen={x => { setFehler(false); setText(x) }} min={grenzen[0]} max={grenzen[1]} start={start} dezimal={dezimal} />
  </Blatt>
}
/** Bestätigte Auflagen: Was beim Öffnen bestätigt war, bleibt bis zum Schließen stehen, damit ein Tipp sich umkehren lässt. */
function AuflagenBlatt({ p, b, aendern, zu }) {
  const [liste] = useState(p.auflagen)
  return <Blatt titel={t('profil.auflagen')} zu={zu} fuss={fertig}><p class="leise">{t('profil.auflagen_hinweis')}</p>
    <Zeilenwahl art="checkbox" name="auflage" legende={t('profil.auflagen')} werte={liste.map(k => ({ wert: k, name: b?.auflagen?.[k] || k, an: p.auflagen.includes(k), daten: { 'data-auflage': k } }))} setzen={(k, an) => aendern(schalten('auflagen', k, an))} /></Blatt>
}

/** Seite #profil; teil 'koerper' öffnet gleich die Beschwerden (Verweis von „Heute“). */
export function Profil({ ich, teil }) {
  const zeilen = useZeilen('profil'), b = useBegriffe(), alltag = useAlltag(), ziele = useZeilen('ziel')
  const [blatt, setBlatt] = useState(teil === 'koerper' ? 'beschwerden' : null)
  const [spaeter, setSpaeter] = useState(() => { try { return !!localStorage.getItem(GLEICHGEWICHT) } catch { return true } })
  const p = { ...LEER, ...(zeilen?.find(z => z.id === ich.id)?.daten || {}) }, zu = () => setBlatt(null), jahr = jahrJetzt()
  const aendern = (felder) => profilFelder(ich, felder)
  const muskel = (m) => b?.muskeln?.[m] || m, beschwerde = (k) => b?.beschwerden?.[k]?.beschwerde || k, keine = t('profil.keine_angabe'), nichts = t('profil.nichts')
  // Bis die Namen da sind, steht in der Zeile keine Kennung.
  const namen = (l, name) => (b ? l.map(name).join(', ') : l.length ? '…' : '') || nichts
  const klaeren = alltag?.z.beschwerden_ab || null
  // Akutes (Verstauchung, Brust und Atemnot) lässt sich nicht als abgeklärt eintragen: Dort schließt die Prüfung die Übungen ganz aus.
  const klaerbar = p.beschwerden.filter(k => b?.beschwerden?.[k] && !b.beschwerden[k].akut), geklaert = (k) => !!alltag?.z.abgeklaert.has(k)
  const beschwerdeSetzen = (k, an) => { aendern(schalten('beschwerden', k, an)); if (!an && geklaert(k)) abgeklaertSetzen(k, false) }
  /** Ein ganzer Bereich ersetzt seine einzelnen Muskeln. */
  const bereichSetzen = (g, l, an) => aendern(alt => ({ einschraenkungen: [...(alt.einschraenkungen || []).filter(x => x !== g && !(an && l.includes(x))), ...(an ? [g] : [])].sort() }))
  const geschont = (k) => (k in MUSKEL_BEREICH ? t('profil.ganzer_bereich_kurz', { bereich: t('coach.bereich.' + k) }) : muskel(k))
  const gleichgewicht = !spaeter && p.geburtsjahr && jahr - p.geburtsjahr >= AB_GLEICHGEWICHT && ziele && !ziele.some(z => z.daten.art === 'gleichgewicht' && z.daten.aktiv)
  const erledigt = () => { try { localStorage.setItem(GLEICHGEWICHT, '1') } catch {} setSpaeter(true) }
  const BLAETTER = {
    erfahrung: () => <Blatt titel={t('profil.erfahrung')} zu={zu} fuss={fertig}><Zeilenwahl name="erfahrung" legende={t('profil.erfahrung')} setzen={x => aendern({ erfahrung: x || null })}
      werte={[...ERFAHRUNG.map(x => ({ wert: x, name: t('einstieg.erfahrung.' + x), zusatz: t('einstieg.erfahrung_text.' + x), an: p.erfahrung === x })), { wert: '', name: keine, an: p.erfahrung === null }]} /></Blatt>,
    bouldern: () => <Blatt titel={t('profil.bouldern_frage')} zu={zu} fuss={fertig}><p class="leise">{t('einstieg.bouldern_text')}</p><Zeilenwahl name="bouldern" legende={t('profil.bouldern_frage')} setzen={x => aendern({ bouldern: x === '' ? null : x === 'ja' })}
      werte={[{ wert: 'ja', name: t('profil.ja'), an: p.bouldern === true }, { wert: 'nein', name: t('profil.nein'), zusatz: t('profil.bouldern_nein'), an: p.bouldern === false }, { wert: '', name: keine, an: p.bouldern === null }]} /></Blatt>,
    geburtsjahr: () => <ZahlBlatt titel={t('profil.geburtsjahr')} wert={p.geburtsjahr} grenzen={[1900, jahr]} start={jahr - 35} zu={zu} sichern={x => aendern({ geburtsjahr: x })} />,
    groesse: () => <ZahlBlatt titel={t('profil.groesse')} einheit="cm" dezimal wert={p.groesse_cm} grenzen={GROESSE} start={170} zu={zu} sichern={x => aendern({ groesse_cm: x })} />,
    beschwerden: () => <Blatt titel={t('profil.beschwerden')} zu={zu} fuss={fertig}><p class="leise">{t('profil.beschwerden_hinweis')}</p>
      {!b?.beschwerden && <p class="leise">{t('training.katalog_fehlt')}</p>}
      <Zeilenwahl art="checkbox" name="beschwerde" legende={t('profil.beschwerden')} setzen={beschwerdeSetzen}
        werte={Object.entries(b?.beschwerden || {}).map(([k, x]) => ({ wert: k, name: x.beschwerde, zusatz: x.region, an: p.beschwerden.includes(k), daten: { 'data-beschwerde': k } }))} />
      {klaerbar.length > 0 && <Abschnitt titel={t('profil.abgeklaert')} unter={t('profil.abgeklaert_text')}><Zeilenwahl art="checkbox" name="abgeklaert" legende={t('profil.abgeklaert')} setzen={abgeklaertSetzen}
        werte={klaerbar.map(k => ({ wert: k, name: beschwerde(k), an: geklaert(k), daten: { 'data-abgeklaert': k } }))} /></Abschnitt>}</Blatt>,
    schonen: () => <Blatt titel={t('profil.einschraenkungen')} zu={zu} fuss={fertig}><p class="leise">{t('profil.einschraenkungen_hinweis')}</p>
      {GRUPPEN.map(([g, l]) => { const ganz = p.einschraenkungen.includes(g); return <Abschnitt key={g} titel={t('coach.bereich.' + g)}><div class="chips">
        {l.length > 1 && <label><input type="checkbox" name="schonen" value={g} checked={ganz} onChange={e => bereichSetzen(g, l, e.currentTarget.checked)} /><span>{t('profil.ganzer_bereich')}</span></label>}
        {!ganz && l.map(m => <label key={m}><input type="checkbox" name="schonen" value={m} checked={p.einschraenkungen.includes(m)} onChange={e => aendern(schalten('einschraenkungen', m, e.currentTarget.checked))} /><span>{muskel(m)}</span></label>)}</div></Abschnitt> })}</Blatt>,
    auflagen: () => <AuflagenBlatt p={p} b={b} aendern={aendern} zu={zu} />,
    notiz: () => <Blatt titel={t('profil.notiz')} zu={zu} fuss={fertig}><p class="leise">{t('profil.notiz_hinweis')}</p><label class="feld"><span class="nur-vorleser">{t('profil.notiz')}</span>
      <Eingabe mehrzeilig rows={6} maxLength={2000} name="notiz" wert={p.notiz} placeholder={t('profil.notiz_platz')} uebernehmen={x => { if ((x.trim() || null) !== p.notiz) aendern({ notiz: x.trim() || null }) }} /></label></Blatt>
  }
  const zeile = (art, titel, { zusatz, angabe }) => <Posten titel={titel} zusatz={zusatz} angabe={angabe} tun={() => setBlatt(art)} data-profil={art} />
  return <Seite titel={t('profil.titel')} zurueck="mehr">
    <Buehne><h1 class="ansage ansage-lang">{t('profil.frage')}</h1><p class="leise buehne-text">{t('profil.freiwillig')}</p></Buehne>
    <div class="weiteres" data-profil-seite={zeilen ? 'da' : undefined}>
      {gleichgewicht && <Hinweis>{t('profil.gleichgewicht')} <span class="knopfzeile"><button type="button" class="textknopf" onClick={async () => { await zielAnlegen('gleichgewicht', ziele); erledigt(); melden(t('profil.gleichgewicht_ok')) }}>{t('profil.gleichgewicht_ja')}</button> <button type="button" class="textknopf" onClick={erledigt}>{t('profil.gleichgewicht_nein')}</button></span></Hinweis>}
      <Abschnitt titel={t('profil.planen')}><ul class="posten">
        {zeile('erfahrung', t('profil.erfahrung'), { angabe: p.erfahrung ? t('einstieg.erfahrung.' + p.erfahrung) : keine })}
        {zeile('bouldern', t('profil.bouldern'), { angabe: p.bouldern === null ? keine : t(p.bouldern ? 'profil.ja' : 'profil.nein') })}
        {zeile('geburtsjahr', t('profil.geburtsjahr'), { angabe: p.geburtsjahr ?? keine })}
        {zeile('groesse', t('profil.groesse'), { angabe: p.groesse_cm ? fest(zahlText(p.groesse_cm) + ' cm') : keine })}</ul></Abschnitt>
      <Abschnitt titel={t('profil.beruecksichtigen')}><ul class="posten">
        {zeile('beschwerden', t('profil.beschwerden'), { zusatz: namen(p.beschwerden, k => beschwerde(k) + (geklaert(k) ? ' (' + t('profil.abgeklaert_kurz') + ')' : '')) })}
        {zeile('schonen', t('profil.einschraenkungen'), { zusatz: namen(p.einschraenkungen, geschont) })}
        {p.auflagen.length > 0 && zeile('auflagen', t('profil.auflagen'), { angabe: p.auflagen.length })}
        {zeile('notiz', t('profil.notiz'), { zusatz: p.notiz || nichts })}</ul></Abschnitt>
      <Abschnitt titel={t('profil.klaeren')} unter={t('profil.klaeren_text')}>
        <label class="schalter"><input type="checkbox" data-klaeren checked={!!klaeren} onChange={e => (e.currentTarget.checked ? beschwerdenMelden('arzt') : beschwerdenGeklaert())} />
          <span>{t('profil.klaeren_an')}{klaeren && <small>{t('profil.klaeren_seit', { tag: tagWort(tagVon(klaeren)) })}</small>}</span></label></Abschnitt>
      <MeineVerbindungen />
      <p class="leise klein">{t('konto.sichtbar')}</p>
    </div>
    {blatt && BLAETTER[blatt]()}
  </Seite>
}
