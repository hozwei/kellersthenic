// Unterziele auf dem Bildschirm: der Berg auf „Meine Ziele“ mit den nächsten darunter, anlegen mit einem Satz („Ich will 10 × Klimmzug schaffen“)
// und der Weg zu einem Unterziel mit seinen Strängen. Rechnen und Speichern: unterziel-daten.js und gemeinsam/coach/unterziel.js.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { useKatalog, useVerlauf, useWert } from './bestand.js'
import { begriffeLesen, indexLesen } from './offline.js'
import { auflagenBestaetigen } from './coach-plan.js'
import { Abschnitt, Blatt, Buehne, Halt, Posten, Seite, Stellwert, Stufenpunkte, Wahl, ansage, fest, fragen, melden, useEinmal, zahlAus } from './seite.jsx'
import { Hinweis, Symbol } from './teile.jsx'
import { Berg, BergKlein } from './berg.jsx'
import { aufZeitBewegt } from './fachpruefung.jsx'
import { anzahl, datumJahr, eignungText } from './worte.js'
import { bisherText, fertigkeitName, formText, markeText, schrittKoennen, unterzielAktiv, unterzielAnlegen, unterzielDoch, unterzielEntfernen, unterzielGeschafft, unterzielVor, useUnterziele, useWege, zielwertAendern } from './unterziel-daten.js'
import { FERTIGKEITEN, FERTIGKEIT_QUELLEN, UNTERZIELE_MAX, bester, erfuellt, fertigkeitZu, unterzielName, zielwertVon } from '../../gemeinsam/coach/index.js'
import { suchrang } from '../../gemeinsam/suche.js'

const Laedt = ({ titel }) => <Seite titel={titel} bereich="profil" zurueck="ziele"><p class="laden" role="status">{t('allgemein.laedt')}</p></Seite>
/** „4 von 10 Schritten“; ohne eigenen Weg und Schritte davor der beste Satz. */
export const wegText = (w) => (!w ? '' : w.gesamt > 1 ? t('unterziel.schritte', { n: w.geschafft, von: w.gesamt }) : bisherText(w.ziel.kriterium, w.ziel.best) || t(w.ziel.kriterium.last_kg != null ? 'unterziel.nicht_mit_kg' : 'unterziel.nicht_begonnen'))
/** Stand in einer Zeile; wege[id] ist null, wenn es die Übung im Katalog nicht mehr gibt. */
const standText = (wege, id) => (wege && wege[id] === null ? t('unterziel.uebung_weg') : wegText(wege?.[id]))
const wegAnteil = (w) => (!w ? 0 : w.gesamt > 1 ? w.geschafft / w.gesamt : Math.min(.95, (w.ziel.best?.satz || 0) / (w.ziel.kriterium.wiederholungen ?? w.ziel.kriterium.dauer_s)))
/** Was nach dem Abhaken, Aktivieren oder Anlegen im Streifen steht. */
const danach = (text, r) => melden(text + (r.neu ? ' ' + t('unterziel.plan_neu') : ''), r.zurueck)
export async function abhakenMelden(u) {
  const r = await unterzielGeschafft(u.id)
  danach(r.naechstes ? t('unterziel.geschafft_weiter', { name: unterzielName(r.naechstes) }) : t('unterziel.geschafft_ok', { name: unterzielName(u) }), r)
}

/** Zusatz zu einem erreichten Zielwert: in welcher Ausführung er zählt. Das kann nur die Person sagen. */
const zaehltSo = (ziel) => (ziel?.form ? ' ' + t('unterziel.zaehlt_so', { form: formText(ziel.form) }) : '')
/** Bühne auf „Meine Ziele“: das aktive Unterziel mit seinem Berg. */
export function UnterzielBuehne({ u, weg }) {
  const name = unterzielName(u), da = weg && erfuellt(weg.ziel.best, weg.ziel.kriterium), [tun, laeuft] = useEinmal()
  return <Buehne klasse="buehne-berg" data-unterziel-aktiv={u.id}>
    <h1 class="frage">{t('unterziel.deins')}</h1>
    <div class="berg-kopf"><p class={ansage(name)}><a href={'#ziele/u-' + u.id}>{name}</a></p>
      <button type="button" class="nebenknopf" data-geschafft aria-busy={laeuft || undefined} aria-label={t('unterziel.geschafft_was', { name })} onClick={() => tun(() => abhakenMelden(u))}><Symbol name="haken" />{t('unterziel.geschafft')}</button></div>
    <p class="leise buehne-fuss">{da ? t('unterziel.da', { was: markeText(weg.ziel.kriterium) }) + zaehltSo(weg.ziel) : weg === null ? t('unterziel.uebung_fehlt') : wegText(weg)}</p>
    <a class="berg-link" href={'#ziele/u-' + u.id} aria-label={t('unterziel.weg_zu', { name })}><Berg straenge={weg?.straenge || []} klasse="berg-kurz" /></a>
  </Buehne>
}
/** Die ruhenden in ihrer Reihenfolge; ein Tipp öffnet den Weg, dort wird eines aktiv. */
export function NaechsteGipfel({ uz, wege }) {
  const liste = uz.offen.filter(u => u.id !== uz.aktiv?.id)
  if (!liste.length) return null
  return <Abschnitt titel={t(uz.aktiv ? 'unterziel.naechste' : 'unterziel.ruhende')} unter={t(uz.aktiv ? 'unterziel.naechste_text' : 'unterziel.ruhende_text', { n: uz.offen.length, max: UNTERZIELE_MAX })} data-naechste-gipfel>
    <ul class="posten">{liste.map(u => <Posten key={u.id} href={'#ziele/u-' + u.id} vorn={<BergKlein anteil={wegAnteil(wege?.[u.id])} />} titel={unterzielName(u)} zusatz={fest(standText(wege, u.id)) || null} data-unterziel={u.id} />)}</ul></Abschnitt>
}
/** Eine Zeile zum aktiven Unterziel für „Heute“. */
export function UnterzielZeile() {
  const aktiv = useUnterziele()?.aktiv
  return aktiv ? <AktiveZeile u={aktiv} /> : null // Den Weg rechnet nur, wer ein Unterziel hat
}
function AktiveZeile({ u }) {
  const wege = useWege()?.wege, w = wege?.[u.id]
  return <ul class="posten"><Posten href={'#ziele/u-' + u.id} vorn={<BergKlein anteil={wegAnteil(w)} />} titel={unterzielName(u)} zusatz={fest(standText(wege, u.id)) || null} data-unterziel-zeile /></ul>
}

/** Nach der Einheit: ein erreichter Zielwert zum Abhaken (das tut die Person), sonst ein geschaffter Schritt des Wegs. */
export function UnterzielErfolg({ einheit }) {
  const uz = useUnterziele(), verlauf = useVerlauf(), d = useWege(), [tun, laeuft] = useEinmal()
  const e = verlauf?.find(x => x.id === einheit)
  if (!uz || !e || !d?.wege) return null
  const erreicht = uz.offen.filter(u => { const k = d.wege[u.id]?.ziel.kriterium; return k && erfuellt(bester([u.uebung_id], k, [e]), k) })
  const schritte = uz.aktiv ? (d.wege[uz.aktiv.id]?.straenge || []).flatMap(s => s.schritte).filter(x => !x.ziel && (x.stand === 'geschafft' || x.fraglich) && !x.hand && x.erreicht_am === e.begonnen_am) : [] // nur beim ersten Mal
  return <>
    {erreicht.map(u => <div key={u.id} class="gelungen" data-unterziel-erreicht={u.id}><p><b>{t('unterziel.erreicht', { name: unterzielName(u) })}</b>{zaehltSo(d.wege[u.id].ziel)}</p>
      <button type="button" class="nebenknopf" data-geschafft aria-busy={laeuft || undefined} onClick={() => tun(() => abhakenMelden(u))}><Symbol name="haken" />{t('unterziel.abhaken')}</button></div>)}
    {!erreicht.length && schritte.map(x => (x.fraglich ? <div key={x.id} class="gelungen" data-schritt-fraglich={x.id}><p><b>{fest(t('unterziel.schritt_erreicht', { name: x.name, marke: markeText({ ...x.kriterium, form: null }) }))}</b> {t('unterziel.war_es_so', { form: formText(x.kriterium.form) })}</p>
      <button type="button" class="nebenknopf" data-kann-ich aria-busy={laeuft || undefined} onClick={() => tun(() => schrittKoennen(uz.aktiv.id, x.schluessel, true))}><Symbol name="haken" />{t('unterziel.ja_so')}</button></div>
      : <p key={x.id} data-schritt-geschafft={x.id}><b>{fest(t('unterziel.schritt_geschafft', { name: x.name, marke: markeText(x.kriterium) }))}</b></p>))}
  </>
}

// ---- Anlegen ----
/** Messgröße und üblicher Zielwert einer Übung: bekannte Fertigkeit, sonst das obere Ende ihrer normalen Stufe. */
export function zielwertFuer(u) {
  if (!u) return { wiederholungen: 1, je_seite: false }
  const f = fertigkeitZu(u.id), c = u.coach, dos = c?.dosierung, oben = dos?.stufen?.regulaer?.bereich?.[1] ?? dos?.stufen?.leicht?.bereich?.[1]
  const seite = !!(dos ? dos.je_seite : f?.zielwert.je_seite)
  if (f) return { ...(f.zielwert.dauer_s != null ? { dauer_s: f.zielwert.dauer_s } : { wiederholungen: f.zielwert.wiederholungen }), je_seite: seite }
  if (dos?.messgroesse === 'dauer_min') return { dauer_s: oben * 60, je_seite: false, minuten: true }
  return dos?.messgroesse === 'haltezeit_s' || (!dos && c?.art === 'halten') ? { dauer_s: oben ?? 10, je_seite: seite } : { wiederholungen: oben ?? 1, je_seite: seite }
}
/** Zahl und Gewicht eines Zielwerts zum Tippen. w: {wiederholungen | dauer_s, je_seite, last_kg, minuten: die Dauer steht in Minuten}. */
function ZielwertFeld({ w, setzen, lastbar }) {
  const min = !!w.minuten, feld = w.wiederholungen !== undefined ? 'wiederholungen' : 'dauer_s', [zahl, setZahl] = useState(() => String(min ? w.dauer_s / 60 : w[feld])), [kg, setKg] = useState(() => (w.last_kg == null ? '' : String(w.last_kg).replace('.', ',')))
  const seite = w.je_seite ? ' ' + t('training.seitenweise') : '', hoechstens = min ? 1440 : 1000, bis = (x, max) => (zahlAus(x) > max ? String(max) : x)
  return <div class="stellwerte">
    <Stellwert name="zielwert" label={t(feld === 'dauer_s' ? 'unterziel.dauer' : 'einheit.wiederholungen')} einheit={(feld === 'dauer_s' ? (min ? 'min' : 's') : t('unterziel.wdh_kurz')) + seite} min={1} max={hoechstens} schritt={feld === 'dauer_s' && !min ? n => (n >= 20 ? 5 : 1) : 1} wert={zahl}
      setzen={roh => { const x = bis(roh, hoechstens), n = zahlAus(x); setZahl(x); setzen({ ...w, [feld]: n ? Math.round(min ? n * 60 : n) : null }) }} />
    {lastbar && <Stellwert name="gewicht" label={t('unterziel.gewicht')} einheit="kg" dezimal min={0} max={1000} schritt={2.5} start={10} wert={kg} platzhalter="–" setzen={roh => { const x = bis(roh, 1000); setKg(x); setzen({ ...w, last_kg: zahlAus(x) || null }) }} />}
  </div>
}
const LISTE_MAX = 30
/** „Ich will 10 × Klimmzug am Stück schaffen“: Übung unten antippen, Zahl oben stellen, fertig. */
export function UnterzielNeu() {
  const uz = useUnterziele(), katalog = useKatalog(), ix = useWert(indexLesen), [id, setId] = useState(null), [w, setW] = useState(null), [q, setQ] = useState(''), [tun, laeuft] = useEinmal()
  const da = useMemo(() => new Set(ix?.verfuegbar || []), [ix])
  const bekannt = useMemo(() => (katalog ? FERTIGKEITEN.map(f => ({ f, u: katalog.get(f.uebung), name: t('unterziel.fertigkeit.' + f.id) })).filter(x => x.u) : []), [katalog])
  const treffer = useMemo(() => {
    if (!katalog || !q.trim()) return null
    const rang = (u, name) => Math.max(suchrang({ ...u, name }, q), suchrang(u, q)), alt = new Set(bekannt.map(x => x.u.id))
    const fertig = bekannt.map(x => ({ ...x, r: rang(x.u, x.name) })), uebrige = [...katalog.values()].filter(u => !alt.has(u.id) && da.has(u.id)).map(u => ({ u, name: u.name, r: suchrang(u, q) }))
    return [...fertig, ...uebrige].filter(x => x.r > 0).sort((a, b) => Number(!a.f) - Number(!b.f) || b.r - a.r).slice(0, LISTE_MAX)
  }, [katalog, q, da, bekannt])
  const nehmen = (u) => { setId(u.id); setW(zielwertFuer(u)) }
  // Vorgeschlagen ist die erste bekannte Fertigkeit, die noch nicht in der Liste steht; der Klimmzug zuerst.
  useEffect(() => {
    if (id || !uz || !bekannt.length || !ix) return
    const frei = bekannt.filter(x => da.has(x.u.id) && !uz.offen.some(y => y.uebung_id === x.u.id)), x = frei.find(y => y.f.id === 'klimmzug') || frei[0]
    if (x) nehmen(x.u)
  }, [uz, bekannt, ix])
  if (!uz || (!katalog && !ix)) return <Laedt titel={t('unterziel.neu')} />
  const u = id && katalog?.get(id), name = u && (fertigkeitName(id) || u.name), menge = w && (w.wiederholungen ?? w.dauer_s), doppelt = u && uz.offen.find(x => x.uebung_id === id)
  const sichern = () => menge && u && !uz.voll && tun(async () => {
    // Erst zurück zur Liste, dann warten: Das Neuplanen kann Sekunden dauern, und wer inzwischen weitergeht, soll dort bleiben.
    const p = unterzielAnlegen({ uebung_id: id, name, ...w }); location.hash = '#ziele'
    const r = await p
    danach(t(r.aktiv ? 'unterziel.angelegt_aktiv' : 'unterziel.angelegt', { name: unterzielName({ uebung_id: id, name, ...w }) }), r)
  })
  const zeile = (x) => { const v = zielwertFuer(x.u), an = x.u.id === id; return <li key={x.u.id}><button type="button" data-waehlen={x.u.id} aria-pressed={an} onClick={() => { nehmen(x.u); document.querySelector('#inhalt')?.scrollTo({ top: 0, behavior: 'smooth' }) }}>
    <span>{x.name}<small>{x.u.level ? <Stufenpunkte n={x.u.level} /> : null}{fest(markeText({ ...v, saetze: 1 }))}{x.f && !da.has(x.u.id) && ' · ' + t('unterziel.ohne_geraet')}</small></span><Symbol name={an ? 'haken' : 'plus'} klasse={an ? 'haken-an' : 'symbol-weiter'} /></button></li> }
  return <Seite titel={t('unterziel.neu')} bereich="profil" zurueck="ziele">
    <Buehne>{u && w ? <><h1 class="satz-ziel"><span>{t('unterziel.satz_ich')}</span> <b>{fest(w.wiederholungen !== undefined ? t('unterziel.satz_wdh', { n: menge || '…' }) : w.minuten ? t('zeit.min', { n: Math.round((menge || 0) / 60) }) : t('zeit.s', { n: menge || '…' }))}</b> <b>{name}</b> <span>{t(w.wiederholungen !== undefined ? (w.je_seite ? 'unterziel.satz_seite' : menge > 1 ? 'unterziel.satz_stueck' : 'unterziel.satz_ende') : aufZeitBewegt(u.coach) ? (w.je_seite ? 'unterziel.satz_seite' : 'unterziel.satz_ende') : w.je_seite ? 'unterziel.satz_halten_seite' : u.coach?.dosierung?.messgroesse === 'dauer_min' ? 'unterziel.satz_ende' : 'unterziel.satz_halten')}</span></h1>
      <ZielwertFeld key={id} w={w} setzen={setW} lastbar={!!u.coach?.lastbar && !fertigkeitZu(id)} /></>
      : <h1 class="ansage ansage-lang">{t('unterziel.was')}</h1>}</Buehne>
    <div class="daumen">{uz.voll && <Hinweis>{t('unterziel.voll', { max: UNTERZIELE_MAX })}</Hinweis>}{doppelt && !uz.voll && <Hinweis>{t('unterziel.schon_da', { name: unterzielName(doppelt) })}</Hinweis>}
      <button type="button" class="hauptknopf" data-unterziel-sichern aria-disabled={!u || !menge || uz.voll || undefined} aria-busy={laeuft || undefined} onClick={sichern}>{t(!u ? 'unterziel.erst_waehlen' : !menge ? 'unterziel.erst_zahl' : 'unterziel.das_ist_es')}</button></div>
    <div class="weiteres">
      <label class="sucher"><Symbol name="suche" /><input type="search" enterKeyHint="search" autoComplete="off" value={q} maxLength={80} aria-label={t('uebungen.suche')} placeholder={t('unterziel.suche_platz')} onInput={e => setQ(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} /></label>
      {!katalog && <Hinweis>{t('training.katalog_fehlt')}</Hinweis>}
      {treffer ? <><p class="leise klein" aria-live="polite">{treffer.length ? t('unterziel.treffer') : t('unterziel.keine_treffer')}</p><ul class="posten">{treffer.map(zeile)}</ul></>
        : <Abschnitt titel={t('unterziel.bekannte')} unter={t('unterziel.bekannte_text')}><ul class="posten">{bekannt.filter(x => da.has(x.u.id)).map(zeile)}</ul></Abschnitt>}
    </div>
  </Seite>
}

// ---- Weg ----
const HANDGELENKE = 'UEB-001235' // Handgelenke im Vierfüßler nach vorn belasten
const STAND = { geschafft: 'fertig', jetzt: 'jetzt' }
/** Ein Schritt des Wegs: Marke, was bisher ging, und was die Person hier tun kann. */
function WegSchritt({ x, i, strang, weg, uz, ich, texte }) {
  const [tun, laeuft] = useEinmal(), k = x.kriterium, grund = x.grund?.schluessel.split('.').at(-1), fehlt = grund === 'auflage' ? x.grund.werte.fehlt : null, f = weg.fertigkeit && FERTIGKEITEN.find(y => y.id === weg.fertigkeit)
  const nachher = strang.schritte.slice(i + 1).some(y => y.hand || y.stand === 'geschafft'), dran = x.stand === 'jetzt' || x.wieder || (x.ziel && i === strang.jetzt), hoeher = !x.ziel && x.stand !== 'geschafft' && !nachher && i < strang.jetzt
  return <Halt marke={x.stand === 'geschafft' ? null : x.ziel ? <Symbol name="fahne" /> : i + 1} stand={STAND[x.stand]} titel={<a href={'#uebung/' + x.id}>{x.name}</a>} data-schritt={x.stand} data-schritt-id={x.id}>
    <p>{fest([k ? markeText(k) + (x.form ? ', ' + formText(x.form) : '') : x.tage ? anzahl('ziele.weg.tage', x.tage) : '', k && x.stand !== 'geschafft' ? bisherText(k, x.best) : '', x.hand ? t('unterziel.von_dir') : '', x.wieder ? t('unterziel.wieder_dran') : '', hoeher ? t('unterziel.einstieg_hoeher') : ''].filter(Boolean).join(' · ')) || t('unterziel.schritt_ohne')}</p>
    {x.ziel && f?.ziel_stufen.length > 0 && <p>{t('unterziel.stufen')} {fest(f.ziel_stufen.map(s => t('unterziel.stufe.' + s.id) + ' ' + markeText(s.kriterium)).join(', '))}</p>}
    {x.ziel && grund === 'nicht_freigegeben' ? <p class="folge">{t(f?.begleitung ? 'unterziel.selbst_begleitet' : 'unterziel.selbst')}{!weg.bereit && weg.gesamt > 1 ? ' ' + t('unterziel.erst_rest') : ''}</p>
      : !x.ziel && grund === 'nicht_freigegeben' && x.stand !== 'geschafft' ? <p class="folge">{t('unterziel.selbst_schritt')}</p>
        : fehlt && dran ? <div class="halt-wahl"><p class="folge">{t('unterziel.stimmt')} {fehlt.map(a => texte?.[a] || a).join(' ')}</p><button type="button" class="nebenknopf" data-weg-bestaetigen aria-busy={laeuft || undefined} onClick={() => tun(() => auflagenBestaetigen(ich, fehlt))}>{t('ziele.weg.bestaetigen')}</button></div>
          : x.grund && dran && <p class="folge">{eignungText(x.grund, texte)}</p>}
    {!x.ziel && k && (x.hand ? <button type="button" class="textknopf" data-doch-nicht onClick={() => tun(() => schrittKoennen(uz.id, x.schluessel, false))}>{t('unterziel.doch_nicht')}</button>
      : x.fraglich ? <div class="halt-wahl"><p class="folge">{t('unterziel.erreicht_frage', { form: formText(k.form) })}</p><button type="button" class="nebenknopf" data-kann-ich aria-label={t('unterziel.kann_ich_was', { name: x.name })} aria-busy={laeuft || undefined} onClick={() => tun(() => schrittKoennen(uz.id, x.schluessel, true))}>{t('unterziel.ja_so')}</button></div>
      : x.stand !== 'geschafft' && !nachher && <button type="button" class="textknopf" data-kann-ich aria-label={t('unterziel.kann_ich_was', { name: x.name })} onClick={() => tun(() => schrittKoennen(uz.id, x.schluessel, true))}>{t('unterziel.kann_ich')}</button>)}
  </Halt>
}
export function UnterzielWeg({ id, ich }) {
  const uz = useUnterziele(), d = useWege(), texte = useWert(begriffeLesen)?.auflagen, [wahl, setWahl] = useState(null), [blatt, setBlatt] = useState(false), [tun, laeuft] = useEinmal()
  // Ohne Weg trotz Katalog: Die Übung gibt es darin nicht mehr.
  const u = uz?.liste.find(x => x.id === id), w = d?.wege?.[id], straenge = w?.straenge || [], entfallen = !!d?.wege && !w
  // Offen ist zuerst der Strang, an dem es gerade weitergeht. Er bleibt danach stehen, auch wenn ein Haken ihn fertig macht.
  const s = straenge.find(x => x.id === wahl) || straenge.find(x => x.offen && !x.fertig && x.jetzt >= 0 && x.schritte[x.jetzt].geht) || straenge[0], sId = s?.id
  useEffect(() => { if (sId) setWahl(sId) }, [sId])
  if (!uz || (u && !d)) return <Laedt titel={t('unterziel.titel')} />
  if (!u) return <Seite titel={t('unterziel.titel')} bereich="profil" zurueck="ziele"><Buehne><h1 class="ansage ansage-lang">{t('unterziel.unbekannt')}</h1></Buehne><div class="daumen"><a class="hauptknopf" href="#ziele">{t('unterziel.zu_zielen')}</a></div></Seite>
  const name = unterzielName(u), aktiv = uz.aktiv?.id === id, geschafft = !!u.geschafft_am, platz = uz.offen.findIndex(x => x.id === id)
  // Der große Knopf hakt erst ab, wenn es so weit ist; vorher steht das Abhaken als Zeile darunter.
  const da = w && erfuellt(w.ziel.best, w.ziel.kriterium), selbst = w?.bereit && w.gesamt > 1 && !w.ziel.geht, reif = da || selbst, voll = geschafft && uz.voll
  // Nach dem Abhaken, Ruhenlassen oder Aktivieren ist der getippte Knopf weg: Der Fokus geht auf die Überschrift.
  const dann = (tu) => tun(async () => { await tu(); const h = document.querySelector('.buehne h1'); if (h && (!document.activeElement || document.activeElement === document.body)) { h.tabIndex = -1; h.focus({ preventScroll: true }) } })
  const titel = geschafft ? t('unterziel.geschafft') : !w ? name : selbst ? t('unterziel.bereit') : w.gesamt > 1 ? t('unterziel.bis_gipfel', { n: w.geschafft, von: w.gesamt }) : markeText(w.ziel.kriterium)
  const quellen = w?.fertigkeit ? [...new Set((x => [x.zielwert, ...x.ziel_stufen, ...x.straenge.flatMap(y => y.schritte)].flatMap(y => y.quelle))(FERTIGKEITEN.find(x => x.id === w.fertigkeit)))] : []
  const entfernen = async () => { if (!await fragen({ titel: t('unterziel.entfernen_frage', { name }), text: t('unterziel.entfernen_text'), ja: t('ziele.loeschen'), gefahr: true })) return; const p = unterzielEntfernen(id); location.hash = '#ziele'; const r = await p; danach(t('unterziel.entfernt'), r) }
  return <Seite titel={name} bereich="profil" zurueck="ziele">
    <Buehne klasse="buehne-berg"><h1 class="ansage ansage-lang">{titel}</h1>
      <p class="leise buehne-fuss">{geschafft ? t('unterziel.am', { datum: datumJahr(u.geschafft_am) }) : da ? t('unterziel.da', { was: markeText(w.ziel.kriterium) }) + zaehltSo(w.ziel) : entfallen ? t('unterziel.uebung_fehlt') : aktiv ? t('unterziel.aktiv_text') : t('unterziel.ruht_text')}</p>
      <Berg straenge={straenge} gewaehlt={straenge.length > 1 ? s?.id : null} fertig={geschafft} waehlen={straenge.length > 1 ? setWahl : undefined} /></Buehne>
    {(geschafft || !aktiv || reif) && <div class="daumen">{voll && <Hinweis>{t('unterziel.voll', { max: UNTERZIELE_MAX })}</Hinweis>}{geschafft ? <button type="button" class="hauptknopf" data-doch-weiter aria-disabled={voll || undefined} aria-busy={laeuft || undefined} onClick={() => !voll && dann(async () => danach(t('unterziel.wieder_da'), await unterzielDoch(id)))}>{t('unterziel.doch_weiter')}</button>
      : aktiv ? <button type="button" class="hauptknopf" data-geschafft aria-busy={laeuft || undefined} onClick={() => dann(() => abhakenMelden(u))}><Symbol name="haken" />{t('unterziel.geschafft')}</button>
        : <button type="button" class="hauptknopf" data-aktivieren aria-busy={laeuft || undefined} onClick={() => dann(async () => danach(t('unterziel.aktiviert', { name }), await unterzielAktiv(id)))}>{t('unterziel.aktivieren')}</button>}</div>}
    <div class="weiteres">
      {!w && !entfallen && <Hinweis>{t('training.katalog_fehlt')}</Hinweis>}
      {s && <>{straenge.length > 1 && <Wahl name="strang" legende={t('unterziel.straenge')} werte={straenge.map(x => [x.id, t('unterziel.strang.' + x.id)])} wert={s.id} setzen={setWahl} />}
        <Abschnitt titel={straenge.length > 1 ? t('unterziel.strang_titel.' + s.id) : null} unter={straenge.length > 1 ? (s.offen ? null : t('unterziel.strang_spaeter')) : null} data-strang={s.id}>
          <ol class="route">{s.schritte.map((x, i) => <WegSchritt key={x.id} x={x} i={i} strang={s} weg={w} uz={u} ich={ich} texte={texte} />)}</ol></Abschnitt>
        {w.fertigkeit && <p class="leise klein">{t('unterziel.regel')}</p>}
        {(FERTIGKEITEN.find(x => x.id === w.fertigkeit)?.hinweise || []).map(h => <Hinweis key={h}>{t('unterziel.hinweis.' + h)}{h === 'handgelenke' && <> <a href={'#uebung/' + HANDGELENKE}>{t('unterziel.hinweis.zur_uebung')}</a></>}</Hinweis>)}</>}
      <ul class="posten">
        {!geschafft && !entfallen && <Posten tun={() => setBlatt(true)} titel={t('unterziel.zielwert')} angabe={w && fest(markeText(w.ziel.kriterium))} data-zielwert />}
        {!geschafft && !(aktiv && reif) && <Posten tun={() => dann(() => abhakenMelden(u))} titel={t('unterziel.schon_geschafft')} vorn={<Symbol name="haken" />} symbol={null} data-abhaken />}
        {!geschafft && platz > 0 && <Posten tun={() => tun(() => unterzielVor(id))} titel={t('ziele.vor')} zusatz={t('unterziel.platz', { n: platz + 1, von: uz.offen.length })} symbol="hoch" data-vor />}
        {!geschafft && aktiv && <Posten tun={() => dann(async () => danach(t('unterziel.ruht'), await unterzielAktiv(null)))} titel={t('unterziel.ruhen')} zusatz={t('unterziel.ruhen_text')} symbol={null} data-ruhen />}
        <Posten tun={entfernen} titel={t('unterziel.entfernen')} symbol="zu" data-entfernen /></ul>
      {quellen.length > 0 && <details><summary>{t('unterziel.quellen')}</summary><div class="auf-inhalt"><p>{t('unterziel.quellen_text')}</p><ul class="punkte">{quellen.map(q => { const x = FERTIGKEIT_QUELLEN[q]; return <li key={q}>{x ? <a href={x.url} target="_blank" rel="noreferrer noopener">{x.anbieter}: {x.titel}</a> : t('unterziel.quelle_katalog')}</li> })}</ul></div></details>}
    </div>
    {blatt && <ZielwertBlatt u={u} k={w?.ziel.kriterium ?? zielwertVon(u)} zu={() => setBlatt(false)} />}
  </Seite>
}
function ZielwertBlatt({ u, k, zu }) {
  const katalog = useKatalog(), [w, setW] = useState(() => ({ ...(u.wiederholungen != null ? { wiederholungen: u.wiederholungen } : { dauer_s: u.dauer_s, minuten: u.dauer_s >= 300 && u.dauer_s % 60 === 0 }), je_seite: k.je_seite, last_kg: u.last_kg ?? null })), menge = w.wiederholungen ?? w.dauer_s
  return <Blatt titel={t('unterziel.zielwert')} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" data-zielwert-sichern aria-disabled={!menge || undefined} onClick={async () => { if (!menge) return; await zielwertAendern(u.id, { wiederholungen: w.wiederholungen ?? null, dauer_s: w.dauer_s ?? null, last_kg: w.last_kg ?? null }); schliessen() }}>{t('allgemein.speichern')}</button>}>
    <ZielwertFeld w={w} setzen={setW} lastbar={!!katalog?.get(u.uebung_id)?.coach?.lastbar && !fertigkeitZu(u.uebung_id)} /></Blatt>
}
