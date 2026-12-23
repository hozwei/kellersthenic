// Fachliche Prüfung des Katalogs in der App (Schritt 3e): „geprüft, mit Belegen“, keine Freigabe durch eine
// Fachperson und keine medizinische Freigabe (Uebungskatalog/11_Fachliche_Pruefung/00_Verfahren.md). Auf der Übungsseite
// Ergebnis, Einsatzbereich, Filter, Warnzeichen, Dosierung je Stufe und Belege; dazu eine Seite zum Verfahren.
import { t } from './sprache.js'
import { useBegriffe } from './uebungsdaten.js'
import { Abschnitt, Buehne, Seite } from './seite.jsx'

const STUFEN = ['leicht', 'regulaer', 'hoch']
const spanne = ([a, b]) => (a === b ? String(a) : a + '–' + b)

/** Klassen, in denen eine Zeit gehalten wird; sonst ist es Bewegung auf Zeit (Bärengang, Kniehebelauf, Marschieren). */
const GEHALTEN = ['halten', 'finger', 'dehnen', 'balance']
/** Läuft die Übung auf Zeit, ohne dass etwas gehalten wird (Federn, Marschieren, Tragen)? coach: Merkmale aus dem Katalog. */
export const aufZeitBewegt = (coach) => coach?.dosierung?.messgroesse === 'haltezeit_s' && !!coach.arbeit && !GEHALTEN.includes(coach.arbeit)
/** Dosierung einer Stufe als Text, z. B. „2–3 × 8–12 Wiederholungen je Seite · Pause 120 s“. klasse: Art der Arbeit aus der Prüfung. */
export function stufeText(dos, s, klasse = null) {
  const x = dos?.stufen?.[s]
  const paar = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)
  if (!x || !paar(x.saetze) || !paar(x.bereich)) return null
  return t('uebung.pruefung.stufe_text', { saetze: spanne(x.saetze), bereich: spanne(x.bereich), einheit: t('uebung.pruefung.messgroesse.' + (dos.messgroesse === 'haltezeit_s' && klasse && !GEHALTEN.includes(klasse) ? 'zeit_s' : dos.messgroesse)) }) + (dos.je_seite ? ' ' + t('training.seitenweise') : '') + (x.pause_s ? ' · ' + t('training.pause_n', { n: x.pause_s }) : '')
}
const Liste = ({ titel, liste }) => (liste?.length ? <section class="gruppe-eng"><h3>{titel}</h3><ul class="punkte">{liste.map((x, i) => <li key={i}>{x}</li>)}</ul></section> : null)
function Belege({ liste, alle }) {
  if (!liste.length) return null
  return <section class="gruppe-eng"><h3>{t('uebung.pruefung.belege')}</h3><ul class="punkte" data-belege>{liste.map(k => { const x = alle?.[k]; return <li key={k}>{x?.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.titel}</a> : (x?.titel || k)}{' '}<span class="leise klein">({k})</span></li> })}</ul></section>
}

/** Abbruchzeichen, Bedingungen und ein „nicht freigegeben“ stehen offen auf der Übungsseite. */
export function Sicher({ u }) {
  const e = u.sicherheit?.einsatz, p = u.sicherheit?.pruefung || 'NICHT_BEWERTET', offen = p === 'NICHT_BEWERTET' || !e
  if (!offen && p === 'GEPRUEFT' && !u.sicherheit?.abbruch) return null
  return <Abschnitt titel={t('uebung.sicherheit')} data-pruefung={offen ? 'NICHT_BEWERTET' : p}>
    {offen && <p>{t('uebung.pruefung.offen')} <span class="leise">{t('uebung.pruefung.nur_vorschau')}</span></p>}
    {!offen && p === 'NICHT_FREIGEGEBEN' && <p>{e.grund ? e.grund + ' ' : ''}{t('uebung.pruefung.nur_vorschau')}</p>}
    {!offen && e.auflagen?.length > 0 && <div class="gruppe-eng"><h3>{t('uebung.pruefung.auflagen')}</h3><ul class="punkte" data-auflagen>{e.auflagen.map(a => <li key={a.kennung}>{a.text}</li>)}</ul>
      <p class="leise klein">{t(e.auflagen.every(a => a.kennung === 'A-HILFE') ? 'uebung.pruefung.auflagen_hinweis_hilfe' : 'uebung.pruefung.auflagen_hinweis')}</p></div>}
    {u.sicherheit?.abbruch && <p>{u.sicherheit.abbruch}</p>}
    {u.sicherheit?.allgemein && <p class="leise klein">{u.sicherheit.allgemein}</p>}
  </Abschnitt>
}

/** Ergebnis der Prüfung zum Aufklappen. u: Ausführung (online ganze Daten, offline fuerApp mit sicherheit.einsatz und dosierung). */
export function Pruefangaben({ u, offen = false }) {
  const b = useBegriffe()
  const p = u.sicherheit?.pruefung || 'NICHT_BEWERTET', e = u.sicherheit?.einsatz
  if (p === 'NICHT_BEWERTET' || !e) return null
  const filter = (l) => (l || []).map(k => b?.beschwerden?.[k]?.beschwerde || k).join(', '), dos = u.dosierung
  return <details data-pruefangaben open={offen}><summary>{t('uebung.pruefung.titel')}</summary><div class="auf-inhalt">
    <p><strong>{t('uebung.pruefung.ergebnis.' + p)}</strong></p>
    <p class="leise">{t('uebung.pruefung.art')} <a href="#fachpruefung">{t('uebung.pruefung.verfahren')}</a></p>
    {dos && <section class="gruppe-eng"><h3>{t('uebung.pruefung.dosierung')}</h3><dl class="kennzeilen">{STUFEN.map(s => stufeText(dos, s, e.klasse) && <div key={s}><dt>{t('training.stufe.' + s)}</dt><dd>{stufeText(dos, s, e.klasse)}{s === 'leicht' && dos.intervall ? ' · ' + t('training.intervall', { n: spanne(dos.intervall.wiederholungen), e: dos.intervall.entlastung_s }) : ''}</dd></div>)}</dl>
</section>}
    {e.einsatzbereich && <p><strong>{t('uebung.pruefung.einsatzbereich')}</strong> {e.einsatzbereich}</p>}
    <Liste titel={t('uebung.pruefung.voraussetzungen')} liste={e.voraussetzungen} />
    <Liste titel={t('uebung.pruefung.ausschluss')} liste={e.ausschluss} />
    {e.ausschluss_filter?.length ? <p><strong>{t('uebung.pruefung.filter_aus')}</strong> {filter(e.ausschluss_filter)}</p> : null}
    {e.vorher_klaeren_filter?.length ? <p><strong>{t('uebung.pruefung.filter_klaeren')}</strong> {filter(e.vorher_klaeren_filter)}</p> : null}
    <Liste titel={t('uebung.pruefung.warnzeichen')} liste={e.warnzeichen} />
    {dos?.steigerung && <p><strong>{t('uebung.pruefung.steigerung')}</strong> {dos.steigerung}</p>}
    {dos?.rueckkehr && <p><strong>{t('uebung.pruefung.rueckkehr')}</strong> {dos.rueckkehr}</p>}
    <Belege liste={[...new Set([...(e.belege || []), ...(dos?.belege || [])])]} alle={b?.belege} />
    <p class="leise klein">{t('uebung.pruefung.stand', { datum: e.datum || '–', katalog: e.katalogversion || '–', verfahren: e.verfahren || '–' })}</p>
  </div></details>
}

/** Seite „Wie die Übungen geprüft sind“ (#fachpruefung). */
export function Fachpruefung() {
  const b = useBegriffe()
  return <Seite titel={t('uebung.pruefung.titel')} zurueck="mehr">
    <Buehne><h1 class="ansage">{t('seite.fachpruefung')}</h1></Buehne>
    <div class="weiteres">
      <div class="fliess"><p><strong>{t('uebung.pruefung.art')}</strong></p>{['p1', 'p2', 'p3', 'p4', 'p5'].map(k => <p key={k}>{t('uebung.pruefung.absatz.' + k)}</p>)}</div>
      {b?.auflagen && Object.keys(b.auflagen).length > 0 && <Abschnitt titel={t('uebung.pruefung.auflagen')}><ul class="punkte">{Object.entries(b.auflagen).map(([k, v]) => <li key={k}>{v}</li>)}</ul></Abschnitt>}
      <Belege liste={Object.keys(b?.belege || {})} alle={b?.belege} />
    </div>
  </Seite>
}
