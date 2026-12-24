// Ziele, der Weg zu einer Zielübung und was der Coach außerdem beachtet: Bouldern und Termine, Trainingszeiten, persönliche Abstände, zurückgestellte Übungen,
// Wiedereinstieg. Jede Zeile öffnet ein Blatt mit einer Aufgabe; Formulare stehen nicht offen auf der Seite.
import { useEffect, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { gibtEs, useKatalog, useVerlauf, useWert, useZeilen } from './bestand.js'
import { aendern, speichern, uuid7 } from './speicher.js'
import { begriffeLesen } from './offline.js'
import { auflagenBestaetigen, lokalPlanen, rangSetzen } from './coach-plan.js'
import { useAlltag, zustandBerechnen, zustandSchreiben } from './zustand.js'
import { Abschnitt, Blatt, Buehne, Halt, Posten, Seite, Stufenpunkte, ansage, fest, fragen, melden, useEinmal } from './seite.jsx'
import { Auswahl, Feld, Hinweis, Symbol } from './teile.jsx'
import { Sporttage } from './sporttage.jsx'
import { NaechsteGipfel, UnterzielBuehne, UnterzielNeu, UnterzielWeg, zielwertFuer } from './unterziel.jsx'
import { unterzielAnlegen, useUnterziele, useWege } from './unterziel-daten.js'
import { useBouldern } from './tage.js'
import { anzahl, datumJahr, datumText, eignungText, jetztIso, tagVon, zeitText, zielName, zone } from './worte.js'
import { MIT_FOKUS, REGELN, UNTERZIELE_MAX, ZIELARTEN, belastungsereignisse, endgrenze, unterzielName } from '../../gemeinsam/coach/index.js'
import { ZIEL_ERFOLGE_MIN, zielErfolge, zielErreicht, zurueckgestellte } from '../../gemeinsam/coach/alltag.js'
import { abstandPruefen } from '../../gemeinsam/coach/abstaende.js'

const Laedt = ({ titel, zurueck = 'mehr' }) => <Seite titel={titel} bereich="profil" zurueck={zurueck}><p class="laden" role="status">{t('allgemein.laedt')}</p></Seite>
const artName = (z) => t('ziel.art.' + z.daten.art)

// ---- Blätter zu einem Ziel ----
const Fokus = ({ art, wert, setzen, muskeln }) => <Auswahl label={t(art === 'kraft' ? 'ziele.fokus' : 'ziele.fokus_noetig')} wert={wert} setzen={setzen}
  optionen={[['', t('ziele.fokus_keiner')], ...Object.entries(muskeln).sort((a, b) => a[1].localeCompare(b[1], 'de'))]} />
/** Neues Ziel oder Wortlaut, Kriterium, Ausgangswert und Muskel eines vorhandenen (02_Ziele „Ziel festhalten“). */
function ZielBlatt({ z, rang, muskeln, zu }) {
  const [w, setW] = useState({ art: z?.daten.art || 'kraft', text: z?.daten.text || '', beobachtung: z?.daten.beobachtung || '', ausgangswert: z?.daten.ausgangswert || '', fokus: z?.daten.fokus?.[0] || '' })
  const [tun, laeuft] = useEinmal()
  const an = (feld) => (e) => setW({ ...w, [feld]: e.currentTarget.value }), leer = (s) => s.trim() || null
  const sichern = (schliessen) => tun(async () => {
    const felder = { text: leer(w.text), beobachtung: leer(w.beobachtung), ausgangswert: leer(w.ausgangswert), fokus: w.fokus && MIT_FOKUS.includes(w.art) ? [w.fokus] : [] }
    if (z) await aendern('ziel', z.id, felder)
    else await speichern('ziel', uuid7(), { art: w.art, ...felder, rang, aktiv: true, abschluss: null, erfolge: [], vorbereitung_ab: null, uebung_id: null })
    schliessen()
  })
  return <Blatt titel={t(z ? 'ziele.aendern' : 'ziele.anlegen')} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" data-ziel-sichern aria-busy={laeuft || undefined} onClick={() => sichern(schliessen)}>{t('allgemein.speichern')}</button>}>
    {!z && <Auswahl label={t('ziele.art')} wert={w.art} setzen={art => setW({ ...w, art })} optionen={ZIELARTEN.map(a => [a, t('ziel.art.' + a)])} />}
    <Feld label={t('ziele.text')} value={w.text} maxLength={500} placeholder={t('ziele.text_platz')} onInput={an('text')} />
    {MIT_FOKUS.includes(w.art) && <Fokus art={w.art} wert={w.fokus} setzen={fokus => setW({ ...w, fokus })} muskeln={muskeln} />}
    <Feld label={t('alltag.ziel.kriterium')} value={w.beobachtung} maxLength={500} placeholder={t('alltag.ziel.kriterium_platz')} onInput={an('beobachtung')} />
    <Feld label={t('alltag.ziel.ausgangswert')} value={w.ausgangswert} maxLength={500} placeholder={t('alltag.ziel.ausgangswert_platz')} onInput={an('ausgangswert')} />
    <p class="leise klein">{t('ziele.was_zaehlt')}</p>
  </Blatt>
}
/** Ziel erreicht (07 §3): abschließen, beibehalten oder mit neuem Kriterium weiterentwickeln. */
function ErreichtBlatt({ z, fertig, zu }) {
  const [neu, setNeu] = useState(null)
  const anwenden = async (wahl, schliessen) => {
    const leer = (s) => s?.trim() || null
    await aendern('ziel', z.id, zielErreicht(z.daten, wahl, { jetzt: jetztIso(), neu: { beobachtung: leer(neu?.beobachtung), ausgangswert: leer(neu?.ausgangswert) } }))
    schliessen(); await fertig(wahl)
  }
  return <Blatt titel={t('alltag.ziel.erreicht_frage')} zu={zu} fuss={neu && ((schliessen) => <button type="button" class="hauptknopf" data-weiterentwickeln onClick={() => anwenden('weiterentwickeln', schliessen)}>{t('allgemein.speichern')}</button>)}>
    {(schliessen) => <>
      {(z.daten.ausgangswert || z.daten.beobachtung) && <p class="leise">{z.daten.ausgangswert && z.daten.beobachtung ? t('alltag.ziel.weg', { von: z.daten.ausgangswert, kriterium: z.daten.beobachtung }) : z.daten.beobachtung || z.daten.ausgangswert}</p>}
      {neu ? <><Feld label={t('alltag.ziel.kriterium')} value={neu.beobachtung} maxLength={500} onInput={e => setNeu({ ...neu, beobachtung: e.currentTarget.value })} />
        <Feld label={t('alltag.ziel.ausgangswert')} value={neu.ausgangswert} maxLength={500} onInput={e => setNeu({ ...neu, ausgangswert: e.currentTarget.value })} /></>
        : <ul class="posten">
          <Posten tun={() => setNeu({ beobachtung: z.daten.beobachtung || '', ausgangswert: '' })} titel={t('alltag.ziel.weiterentwickeln')} zusatz={t('ziele.weiterentwickeln_text')} data-wahl="weiterentwickeln" />
          <Posten tun={() => anwenden('beibehalten', schliessen)} titel={t('alltag.ziel.beibehalten')} zusatz={t('ziele.beibehalten_text')} data-wahl="beibehalten" />
          <Posten tun={() => anwenden('abschliessen', schliessen)} titel={t('alltag.ziel.abschliessen')} zusatz={t('ziele.abschliessen_text')} data-wahl="abschliessen" /></ul>}</>}
  </Blatt>
}
/** Ziel und Übung entwickeln sich verschieden (07 §3): Eine andere Vorbereitung gibt es erst nach wiederholten Trainingserfolgen. */
function KlapptBlatt({ z, bearbeiten, zu }) {
  const einheiten = useVerlauf(), katalog = useKatalog()
  const n = einheiten && katalog ? zielErfolge(z.daten, { einheiten, katalog, jetzt: jetztIso(), zone: zone() }) : 0
  return <Blatt titel={t('alltag.ziel.klappt_nicht')} zu={zu}>{(schliessen) => <>
    <p>{t(n < ZIEL_ERFOLGE_MIN ? 'alltag.ziel.noch_keine_erfolge' : 'alltag.ziel.klappt_text', { n })}</p>
    <ul class="posten">
      {n >= ZIEL_ERFOLGE_MIN && <Posten tun={async () => { const vorher = z.daten.vorbereitung_ab ?? null; await aendern('ziel', z.id, { vorbereitung_ab: jetztIso() }); schliessen(); melden(t('ziele.vorbereitung_ok'), () => aendern('ziel', z.id, { vorbereitung_ab: vorher })) }}
        titel={t('alltag.ziel.andere_vorbereitung')} zusatz={t('ziele.vorbereitung_text')} data-vorbereitung />}
      <Posten tun={() => { schliessen(); bearbeiten() }} titel={t('alltag.ziel.praezisieren')} zusatz={t('ziele.praezisieren_text')} />
      <Posten tun={schliessen} titel={t('alltag.ziel.weiter_so')} symbol={null} /></ul></>}</Blatt>
}
/** Was man mit einem Ziel tun kann. */
function MehrBlatt({ z, i, aktiv, uebung, oeffnen, zu }) {
  const nach = async (ziel) => { const l = aktiv.filter(x => x.id !== z.id); l.splice(ziel, 0, z); await rangSetzen(l) }
  const pausieren = async () => { await aendern('ziel', z.id, { aktiv: false }); await rangSetzen(aktiv.filter(x => x.id !== z.id)); melden(t('ziele.pausiert_ok'), async () => { await aendern('ziel', z.id, { aktiv: true }); await rangSetzen(aktiv) }) }
  return <Blatt titel={zielName(z.daten)} zu={zu}>{(schliessen) => <>
    <dl class="kennzeilen">
      {z.daten.text && <div><dt>{t('ziele.art')}</dt><dd>{artName(z)}</dd></div>}
      {z.daten.beobachtung && <div><dt>{t('ziele.wenn')}</dt><dd>{z.daten.beobachtung}</dd></div>}
      {z.daten.ausgangswert && <div><dt>{t('ziele.anfang')}</dt><dd>{z.daten.ausgangswert}</dd></div>}
      {z.daten.erfolge?.length > 0 && <div><dt>{t('ziele.zuletzt')}</dt><dd>{datumJahr(z.daten.erfolge.at(-1).am)}</dd></div>}
      {z.daten.vorbereitung_ab && <div><dt>{t('ziele.vorbereitung')}</dt><dd>{t('ziele.seit', { datum: datumJahr(z.daten.vorbereitung_ab) })}</dd></div>}
    </dl>
    <ul class="posten">
      {uebung && <Posten tun={() => { schliessen(); location.hash = '#ziele/' + z.id }} titel={t('ziele.weg.titel')} zusatz={uebung} data-zieluebung />}
      <Posten tun={() => { schliessen(); oeffnen('erreicht') }} titel={t('alltag.ziel.erreicht')} vorn={<Symbol name="haken" />} data-erreicht />
      <Posten tun={() => { schliessen(); oeffnen('klappt') }} titel={t('alltag.ziel.klappt_nicht')} data-klappt />
      <Posten tun={() => { schliessen(); oeffnen('aendern') }} titel={t('ziele.aendern')} data-bearbeiten />
      {i > 0 && <Posten tun={async () => { schliessen(); await nach(0) }} titel={t('ziele.zum_haupt')} data-haupt />}
      {i > 1 && <Posten tun={async () => { schliessen(); await nach(i - 1) }} titel={t('ziele.vor')} data-vor />}
      <Posten tun={async () => { schliessen(); await pausieren() }} titel={t('ziele.pausieren')} zusatz={t('ziele.pausieren_text')} data-pausieren /></ul></>}</Blatt>
}

// ---- Zielübung: der Weg dorthin, gerechnet wie im Coach (06 §1) ----
const STAND = { geschafft: 'fertig', jetzt: 'jetzt' }, W = REGELN.zielweg
function Zieluebung({ id, ich }) {
  const ziele = useZeilen('ziel'), profil = useZeilen('profil'), verlauf = useVerlauf(), begriffe = useWert(begriffeLesen)
  const [d, setD] = useState(null)
  const [tun, laeuft] = useEinmal(), katalog = useKatalog(), voll = useUnterziele()?.voll
  const z = ziele?.find(x => x.id === id), uebung = z?.daten.uebung_id || null
  useEffect(() => {
    let an = true
    if (uebung) lokalPlanen({ aktion: 'verlauf', zielweg: uebung }).then(x => { if (an) setD(x || { fehlt: true }) }, () => { if (an) setD({ fehlt: true }) })
    return () => { an = false }
  }, [uebung, profil, verlauf])
  if (!ziele || (uebung && !d)) return <Laedt titel={t('ziele.weg.titel')} zurueck="ziele" />
  const setzen = async (neu) => { await aendern('ziel', id, { uebung_id: neu }) }
  /** Die Zielübung aus diesem Ziel lösen und als Unterziel weiterführen: Dort hat sie einen Zielwert und lässt sich abhaken. */
  const umziehen = () => tun(async () => { if (voll || !katalog?.get(uebung)) return melden(t(voll ? 'unterziel.voll' : 'training.katalog_fehlt', { max: UNTERZIELE_MAX })); const r = await unterzielAnlegen({ uebung_id: uebung, name: w?.name || uebung, ...zielwertFuer(katalog.get(uebung)) }); await setzen(null); location.hash = '#ziele/u-' + r.id })
  const weg = async () => { const vorher = uebung; await setzen(null); melden(t('ziele.weg.entfernt'), () => setzen(vorher)) }
  // Die Zielübung gibt es im Katalog nicht mehr: Der Coach plant ohne sie, hier lässt sie sich nur noch entfernen.
  const w = uebung && d.zielweg, entfallen = uebung && !d.fehlt && !w, name = w ? w.name : uebung, fehlt = w ? w.grund?.werte.fehlt || [] : [], fragt = w && w.bereit && fehlt.length > 0
  const auflage = (k) => begriffe?.auflagen?.[k] || k
  return <Seite titel={t('ziele.weg.titel')} bereich="profil" zurueck="ziele">
    {entfallen ? <Buehne data-weg-entfallen><h1 class="ansage ansage-lang">{t('uebung.fehlt')}</h1><p class="leise buehne-fuss">{t('ziele.weg.uebung_weg_text')}</p></Buehne> : uebung ? <Buehne><h1 class="frage">{t(w && w.geschafft ? 'ziele.weg.stand.geschafft' : 'ziele.weg.dein_weg')}</h1><p class={ansage(name)}>{name}</p></Buehne>
      : <Buehne><h1 class="ansage ansage-lang">{t(z ? 'ziele.weg.keine' : 'ziele.keins')}</h1></Buehne>}
    {(fragt || (z && !uebung)) && <div class="daumen">{fragt
      ? <button type="button" class="hauptknopf" data-weg-bestaetigen aria-busy={laeuft || undefined} onClick={() => tun(() => auflagenBestaetigen(ich, fehlt))}>{t('ziele.weg.bestaetigen')}</button>
      : <a class="hauptknopf" href="#ziele/neu" data-weg-waehlen>{t('unterziel.hinzu')}</a>}</div>}
    {uebung && <div class="weiteres">
      {d.fehlt && <Hinweis>{t('training.katalog_fehlt')}</Hinweis>}
      {fragt && <Abschnitt titel={t('ziele.weg.vorher', { name })}>{fehlt.map(k => <p key={k}>{auflage(k)}</p>)}</Abschnitt>}
      {w && <>
        {w.schritte.length > 0 && <ol class="route">{w.schritte.map((s, i) => { const stand = w.geschafft && s.id === w.id ? 'geschafft' : s.stand; return <Halt key={s.id} marke={stand === 'geschafft' ? null : i + 1} stand={STAND[stand]} titel={<a href={'#uebung/' + s.id}>{s.name}</a>} data-schritt={stand}>
          <p>{fest([t('ziele.weg.stand.' + stand), s.tage ? anzahl('ziele.weg.tage', s.tage) : ''].filter(Boolean).join(' · '))}</p>{s.level && <p><Stufenpunkte n={s.level} /></p>}</Halt> })}</ol>}
        {w.schritte.length > 0 && !w.geschafft && <p class="leise">{t('ziele.weg.regel', { n: W.bestaetigte_tage_bis_zum_naechsten_schritt, m: W.bestaetigte_tage_ohne_zu_einfach })}</p>}
        {!w.moeglich && <Hinweis>{t(w.schritte.length ? 'ziele.weg.endet' : 'ziele.weg.kein_weg', { name })} {eignungText(w.grund, begriffe?.auflagen)}</Hinweis>}
        {!fragt && w.moeglich && fehlt.length > 0 && <p class="leise">{t('ziele.weg.spaeter', { name, was: fehlt.map(auflage).join(' ') })}</p>}
        {w.geschafft && <p class="leise">{t('ziele.weg.erreicht')}</p>}</>}
      <ul class="posten">{!entfallen && <Posten tun={umziehen} titel={t('ziele.weg.als_unterziel')} zusatz={t('ziele.weg.als_unterziel_text')} data-weg-umziehen />}<Posten tun={weg} titel={t('ziele.weg.entfernen')} symbol="zu" data-weg-entfernen /></ul>
    </div>}
  </Seite>
}

// ---- Trainingszeiten ----
const WOCHE = [1, 2, 3, 4, 5, 6, 0], LEER = { tage: [], fenster: [], haeufigkeit: null }
/** Listen auf dem gespeicherten Stand ändern: felder bekommt den gespeicherten Wert, nicht den der Seite. */
const wunschAendern = (felder) => zustandBerechnen('wunsch', (alt) => { const a = { ...LEER, ...(alt || {}) }; return { ...a, ...(typeof felder === 'function' ? felder(a) : felder) } })
function FensterBlatt({ zu }) {
  const [w, setW] = useState({ tag: 1, von: '18:00', bis: '19:00' })
  const [fehler, setFehler] = useState(null)
  return <Blatt titel={t('alltag.wunsch.fenster_dazu')} zu={zu} fuss={(schliessen) => <>{fehler && <Hinweis art="fehler">{fehler}</Hinweis>}<button type="button" class="hauptknopf" data-fenster-sichern onClick={async () => {
    if (!/^\d{2}:\d{2}$/.test(w.von) || !/^\d{2}:\d{2}$/.test(w.bis) || w.bis <= w.von) return setFehler(t('ziele.fenster_falsch'))
    await wunschAendern(a => ({ fenster: [...a.fenster, w].slice(0, 14) })); schliessen()
  }}>{t('allgemein.speichern')}</button></>}>
    <Auswahl label={t('alltag.wunsch.tag')} wert={String(w.tag)} setzen={v => setW({ ...w, tag: Number(v) })} optionen={WOCHE.map(d => [String(d), t('alltag.tag.' + d)])} />
    <div class="felder"><Feld label={t('alltag.wunsch.von')} type="time" value={w.von} onInput={e => setW({ ...w, von: e.currentTarget.value })} /><Feld label={t('alltag.wunsch.bis')} type="time" value={w.bis} onInput={e => setW({ ...w, bis: e.currentTarget.value })} /></div>
  </Blatt>
}
function Zeiten() {
  const alltag = useAlltag()
  const [blatt, setBlatt] = useState(false)
  if (!alltag) return <Laedt titel={t('ziele.zeiten')} zurueck="ziele" />
  const w = { ...LEER, ...(alltag.z.wunsch || {}) }
  const weg = async (f) => { const vorher = w.fenster; await wunschAendern(a => ({ fenster: a.fenster.filter(x => !(x.tag === f.tag && x.von === f.von && x.bis === f.bis)) })); melden(t('ziele.fenster_weg'), () => wunschAendern({ fenster: vorher })) }
  return <Seite titel={t('ziele.zeiten')} bereich="profil" zurueck="ziele">
    <Buehne><h1 class="ansage">{t('alltag.wunsch.titel')}</h1><p class="leise buehne-fuss">{t('ziele.zeiten_text')}</p></Buehne>
    <div class="weiteres">
      <Abschnitt titel={t('alltag.wunsch.tage')}><fieldset class="chips chips-woche"><legend class="nur-vorleser">{t('alltag.wunsch.tage')}</legend>
        {WOCHE.map(d => <label key={d}><input type="checkbox" data-wunschtag={d} checked={w.tage.includes(d)} aria-label={t('alltag.tag.' + d)} onChange={e => { const an = e.currentTarget.checked; wunschAendern(a => ({ tage: an ? [...new Set([...a.tage, d])].sort() : a.tage.filter(x => x !== d) })) }} /><span aria-hidden="true">{t('alltag.tag.' + d).slice(0, 2)}</span></label>)}</fieldset></Abschnitt>
      <Abschnitt titel={t('alltag.wunsch.fenster')} unter={t('ziele.fenster_text')}><ul class="posten">
        {w.fenster.map((f, i) => <Posten key={i} tun={() => weg(f)} titel={`${t('alltag.tag.' + f.tag)}, ${f.von} – ${f.bis}`} symbol="zu" aria-label={`${t('alltag.tag.' + f.tag)}, ${f.von} – ${f.bis}: ${t('alltag.wunsch.fenster_loeschen')}`} data-fenster={i} />)}
        {w.fenster.length < 14 && <Posten tun={() => setBlatt(true)} titel={t('alltag.wunsch.fenster_dazu')} symbol="plus" data-fenster-neu />}</ul></Abschnitt>
      <Abschnitt titel={t('ziele.haeufigkeit')} unter={t('ziele.haeufigkeit_text')}><Auswahl label={t('alltag.wunsch.haeufigkeit')} wert={String(w.haeufigkeit ?? '')} setzen={v => wunschAendern({ haeufigkeit: v ? Number(v) : null })}
        optionen={[['', t('alltag.wunsch.haeufigkeit_keine')], ...[1, 2, 3, 4, 5, 6, 7].map(n => [String(n), t(n === 1 ? 'ziele.tag_1' : 'alltag.wunsch.haeufigkeit_n', { n })])]} /></Abschnitt>
    </div>
    {blatt && <FensterBlatt zu={() => setBlatt(false)} />}
  </Seite>
}

// ---- Persönliche Abstände (05_Persoenliche_Erholung §5, 12 §5) ----
const VOR = ['bouldern', 'training'], STUNDEN = [60, 72, 84, 96, 120]
/** Je Vorbelastung ein Abstand: der erste steht direkt in der Zeile (auch für ältere App-Stände), weitere in „weitere“. */
function abstandSichern(id, eintraege) {
  const [erster, ...weitere] = eintraege.map(a => ({ grenze_h: a.grenze_h, vorbelastung: a.vorbelastung || 'bouldern', ...(a.ab ? { ab: a.ab } : {}) }))
  return zustandSchreiben('abstand:' + id, erster ? { angenommen: true, ...erster, ...(weitere.length ? { weitere } : {}) } : { angenommen: false })
}
function AbstandBlatt({ vertraut, liste, bouldert, zu }) {
  const [w, setW] = useState({ id: vertraut[0]?.id || '', vor: bouldert ? 'bouldern' : 'training', h: 96 })
  return <Blatt titel={t('ziele.abstand_neu')} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" data-abstand-sichern onClick={async () => {
    await abstandSichern(w.id, [...liste.filter(a => a.uebung_id === w.id && (a.vorbelastung || 'bouldern') !== w.vor), { grenze_h: w.h, vorbelastung: w.vor, ab: jetztIso() }]); schliessen()
  }}>{t('alltag.abstand.setzen')}</button>}>
    <Auswahl label={t('alltag.abstand.uebung')} wert={w.id} setzen={id => setW({ ...w, id })} optionen={vertraut.map(u => [u.id, u.name])} />
    <div class="felder">{bouldert && <Auswahl label={t('alltag.abstand.vorbelastung')} wert={w.vor} setzen={vor => setW({ ...w, vor })} optionen={VOR.map(v => [v, t('coach.vorbelastung.' + v)])} />}
      <Auswahl label={t('alltag.abstand.stunden')} wert={String(w.h)} setzen={h => setW({ ...w, h: Number(h) })} optionen={STUNDEN.map(h => [String(h), t('alltag.abstand.h', { h })])} /></div>
    <p class="leise klein">{t('alltag.abstand.grundregel')}</p>
  </Blatt>
}
function Abstaende() {
  const alltag = useAlltag(), einheiten = useVerlauf(), sporttage = useZeilen('sporttag'), tests = useZeilen('test_ergebnis'), profil = useZeilen('profil'), katalog = useKatalog(), bouldert = useBouldern()
  const [blatt, setBlatt] = useState(false)
  if (!alltag || !einheiten || !sporttage || !tests || !profil || !katalog) return <Laedt titel={t('alltag.abstand.titel')} zurueck="ziele" />
  const ereignisse = belastungsereignisse({ einheiten, sporttage: sporttage.map(s => ({ id: s.id, ...s.daten })), tests: tests.map(r => ({ id: r.id, ...r.daten })), katalog, jetzt: jetztIso(), zone: zone(), profilOhneBouldern: !bouldert })
  // Wählbar: Ausführungen aus dem eigenen Verlauf mit bekannten Bereichen (der Abstand gilt für eine vertraute Aufgabe).
  const vertraut = [...new Set(einheiten.flatMap(e => e.uebungen.map(u => u.uebung_id)).filter(id => id && gibtEs(katalog, id) && katalog.get(id)?.coach?.bereiche?.length))].map(id => ({ id, name: katalog.get(id).name })).sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const liste = alltag.z.abstaende.filter(a => gibtEs(katalog, a.uebung_id)), vor = (a) => a.vorbelastung || 'bouldern'
  const weg = async (a) => {
    const alle = liste.filter(x => x.uebung_id === a.uebung_id)
    await abstandSichern(a.uebung_id, alle.filter(x => vor(x) !== vor(a))); melden(t('ziele.abstand_weg'), () => abstandSichern(a.uebung_id, alle))
  }
  return <Seite titel={t('alltag.abstand.titel')} bereich="profil" zurueck="ziele">
    <Buehne><h1 class="ansage ansage-lang">{t('ziele.abstand_frage')}</h1><p class="leise buehne-fuss">{t('ziele.abstand_text')}</p></Buehne>
    <div class="weiteres">
      <ul class="posten">{liste.map(a => {
        const p = abstandPruefen(a, katalog.get(a.uebung_id)?.coach?.bereiche || [], ereignisse, endgrenze)
        return <Posten key={a.uebung_id + vor(a)} data-abstand={a.uebung_id} tun={async () => { if (await fragen({ titel: t('alltag.abstand.zuruecknehmen_frage'), ja: t('alltag.abstand.zuruecknehmen') })) await weg(a) }} titel={katalog.get(a.uebung_id)?.name || a.uebung_id}
          zusatz={t('alltag.abstand.nach.' + vor(a), { h: a.grenze_h })}><small>{p.ab === null ? t('alltag.abstand.pruefen_keine') : t(p.ab > Date.now() ? 'alltag.abstand.pruefen_bis' : 'alltag.abstand.pruefen_frei', { zeit: zeitText(p.ab) })}</small></Posten>
      })}
        {vertraut.length > 0 && <Posten tun={() => setBlatt(true)} titel={t('ziele.abstand_neu')} symbol="plus" data-abstand-neu />}</ul>
      {!vertraut.length && <p class="leise">{t('alltag.abstand.keine_vertraute')}</p>}
    </div>
    {blatt && <AbstandBlatt vertraut={vertraut} liste={liste} bouldert={bouldert} zu={() => setBlatt(false)} />}
  </Seite>
}

// ---- Zurückgestellte Übungen: bewusst neu bewerten (07 §2) ----
const zurueckListe = (alltag, einheiten, katalog) => (alltag && einheiten ? zurueckgestellte({ einheiten, zustand: alltag.z, zone: zone(), katalog }).filter(x => gibtEs(katalog, x.uebung_id)) : [])
function Zurueckgestellt() {
  const alltag = useAlltag(), einheiten = useVerlauf(), katalog = useKatalog(), liste = zurueckListe(alltag, einheiten, katalog)
  if (!alltag || !einheiten) return <Laedt titel={t('alltag.neu.titel')} zurueck="ziele" />
  return <Seite titel={t('alltag.neu.titel')} bereich="profil" zurueck="ziele">
    <Buehne><h1 class="ansage ansage-lang">{t(liste.length ? 'ziele.neu_frage' : 'ziele.neu_keine')}</h1><p class="leise buehne-fuss">{t('alltag.neu.hinweis')}</p></Buehne>
    <div class="weiteres"><ul class="posten">{liste.map(x => <Posten key={x.uebung_id} data-neubewertung={x.uebung_id} titel={katalog?.get(x.uebung_id)?.name || x.uebung_id}
      zusatz={x.zurueckgestellt ? t('alltag.neu.zurueckgestellt', { datum: datumText(x.seit) }) : t('alltag.neu.uebergang', { n: x.gesperrt })}
      tun={async () => { if (await fragen({ titel: t('alltag.neu.knopf'), text: t('alltag.neu.frage'), ja: t('alltag.neu.knopf') })) await zustandSchreiben('neubewertung:' + x.uebung_id, { ab: jetztIso() }) }} />)}</ul></div>
  </Seite>
}

// ---- Seite „Ziele“ ----
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/
export function Ziele({ teil, ich }) {
  if (UUID.test(teil || '')) return <Zieluebung id={teil} ich={ich} />
  if (teil === 'neu') return <UnterzielNeu />
  if (teil?.startsWith('u-') && UUID.test(teil.slice(2))) return <UnterzielWeg id={teil.slice(2)} ich={ich} />
  if (teil === 'sporttage') return <Sporttage />
  if (teil === 'zeiten') return <Zeiten />
  if (teil === 'abstaende') return <Abstaende />
  if (teil === 'zurueckgestellt') return <Zurueckgestellt />
  return <Zielliste />
}
function Zielliste() {
  const ziele = useZeilen('ziel'), zustand = useZeilen('coach_zustand'), alltag = useAlltag(), einheiten = useVerlauf(), begriffe = useWert(begriffeLesen), katalog = useKatalog(), bouldert = useBouldern()
  const [blatt, setBlatt] = useState(null) // {art: 'mehr' | 'aendern' | 'erreicht' | 'klappt' | 'neu' | 'haupt', z}
  const uz = useUnterziele(), wege = useWege()?.wege
  if (!ziele || !zustand || !alltag || !uz) return <Laedt titel={t('ziele.titel')} />
  const aktiv = ziele.filter(z => z.daten.aktiv).sort((a, b) => a.daten.rang - b.daten.rang), pausiert = ziele.filter(z => !z.daten.aktiv && !z.daten.abschluss)
  const erreicht = ziele.flatMap(z => (z.daten.erfolge || []).map(e => ({ z, am: e.am, was: e.kriterium }))).sort((a, b) => (a.am < b.am ? 1 : -1))
  const haupt = aktiv[0], muskeln = begriffe?.muskeln || {}, zu = () => setBlatt(null), uebungVon = (z) => (!z.daten.uebung_id ? '' : gibtEs(katalog, z.daten.uebung_id) ? katalog?.get(z.daten.uebung_id)?.name || z.daten.uebung_id : t('ziele.weg.uebung_weg'))
  const abschnitt = zustand.find(z => z.daten.schluessel === 'abschnitt')?.daten.daten, zurueck = zurueckListe(alltag, einheiten, katalog), w = alltag.z.wunsch
  const wiederEinstieg = async () => {
    if (!await fragen({ titel: t('ziele.pause_knopf'), text: t('ziele.pause_frage'), ja: t('ziele.pause_ja') })) return
    const vorher = abschnitt || {}
    await zustandSchreiben('abschnitt', { ab: jetztIso() }); melden(t('ziele.pause_ok'), () => zustandSchreiben('abschnitt', vorher))
  }
  const text = haupt ? zielName(haupt.daten) : t('ziele.keins')
  return <Seite titel={t('ziele.titel')} bereich="profil" zurueck="mehr">
    {uz.aktiv ? <UnterzielBuehne key={uz.aktiv.id} u={uz.aktiv} weg={wege?.[uz.aktiv.id]} />
      : <Buehne><h1 class="frage">{t('mehr.dafuer')}</h1><p class={ansage(text)}>{text}</p>{haupt?.daten.beobachtung && <p class="leise buehne-fuss">{t('alltag.ziel.kriterium_kurz', { text: haupt.daten.beobachtung })}</p>}</Buehne>}
    <div class="daumen">{haupt ? <a class="hauptknopf" href="#ziele/neu" data-unterziel-neu><Symbol name="plus" />{t('unterziel.hinzu')}</a> : <button type="button" class="hauptknopf" data-ziel-neu onClick={() => setBlatt({ art: 'neu' })}>{t('ziele.anlegen')}</button>}</div>
    <div class="weiteres weiteres-zwei">
      <NaechsteGipfel uz={uz} wege={wege} />
      {aktiv.length > 0 && <Abschnitt titel={t('ziele.deine')} unter={t(aktiv.length > 1 ? 'ziele.hinweis' : uz.aktiv ? 'unterziel.haupt_vor' : 'unterziel.was_ist')}><ul class="posten">{aktiv.map((z, i) => <Posten key={z.id} data-ziel={z.id} titel={zielName(z.daten)}
        zusatz={fest([t(i ? 'ziele.neben' : 'ziele.haupt', { n: i }), z.daten.text && artName(z), z.daten.fokus?.length && MIT_FOKUS.includes(z.daten.art) ? z.daten.fokus.map(m => muskeln[m] || m).join(', ') : '', uebungVon(z)].filter(Boolean).join(' · '))} tun={() => setBlatt({ art: 'mehr', z, i })} />)}
        <Posten tun={() => setBlatt({ art: 'neu' })} titel={t('ziele.anlegen')} symbol="plus" data-ziel-neu /></ul></Abschnitt>}
      <Abschnitt titel={t('ziele.ausserdem')} unter={t('ziele.ausserdem_text')}><ul class="posten">
        <Posten href="#ziele/sporttage" titel={t(bouldert ? 'sporttage.titel' : 'sporttage.titel_ohne')} />
        <Posten href="#ziele/zeiten" titel={t('ziele.zeiten')} angabe={w?.haeufigkeit ? t(w.haeufigkeit === 1 ? 'ziele.woche_1' : 'ziele.woche_n', { n: w.haeufigkeit }) : null} />
        <Posten href="#ziele/abstaende" titel={t('alltag.abstand.titel')} angabe={alltag.z.abstaende.filter(a => gibtEs(katalog, a.uebung_id)).length || null} />
        {zurueck.length > 0 && <Posten href="#ziele/zurueckgestellt" titel={t('alltag.neu.titel')} angabe={zurueck.length} />}
        <Posten tun={wiederEinstieg} titel={t('ziele.pause_knopf')} zusatz={abschnitt?.ab ? t('ziele.pause_seit', { datum: datumJahr(abschnitt.ab) }) : null} data-wiedereinstieg /></ul></Abschnitt>
      {pausiert.length > 0 && <Abschnitt titel={t('ziele.pausiert')}><ul class="eintraege">{pausiert.map(z => <li key={z.id}><span>{zielName(z.daten)}{z.daten.text && <small>{artName(z)}</small>}</span>
        <button type="button" class="nebenknopf" onClick={() => aendern('ziel', z.id, { aktiv: true, rang: aktiv.length + 1 })}>{t('ziele.fortsetzen')}</button>
        <button type="button" class="tippfeld" aria-label={t('ziele.loeschen_was', { name: zielName(z.daten) })} onClick={async () => { if (await fragen({ titel: t('ziele.loeschen_frage'), ja: t('ziele.loeschen'), gefahr: true })) await speichern('ziel', z.id, null, { loeschen: true }) }}><Symbol name="zu" /></button></li>)}</ul></Abschnitt>}
      {uz.geschafft.length > 0 && <Abschnitt titel={t('unterziel.erreichte')} data-geschaffte><ul class="posten">{uz.geschafft.slice(0, 30).map(u => <Posten key={u.id} href={'#ziele/u-' + u.id} vorn={<span class="halt-marke halt-fertig"><Symbol name="haken" /></span>} titel={unterzielName(u)} zusatz={t('unterziel.am', { datum: datumJahr(u.geschafft_am) })} />)}</ul></Abschnitt>}
      {erreicht.length > 0 && <Abschnitt titel={t('ziele.erreicht')}><ul class="eintraege">{erreicht.slice(0, 20).map((x, i) => <li key={i}><span>{zielName(x.z.daten)}<small>{[datumText(tagVon(x.am)), x.was].filter(Boolean).join(' · ')}</small></span></li>)}</ul></Abschnitt>}
    </div>
    {blatt?.art === 'mehr' && <MehrBlatt z={blatt.z} i={blatt.i} aktiv={aktiv} uebung={uebungVon(blatt.z)} oeffnen={art => setBlatt({ art, z: blatt.z, i: blatt.i })} zu={zu} />}
    {(blatt?.art === 'neu' || blatt?.art === 'aendern') && <ZielBlatt z={blatt.z} rang={aktiv.length + 1} muskeln={muskeln} zu={zu} />}
    {blatt?.art === 'klappt' && <KlapptBlatt z={blatt.z} bearbeiten={() => setBlatt({ art: 'aendern', z: blatt.z })} zu={zu} />}
    {blatt?.art === 'erreicht' && <ErreichtBlatt z={blatt.z} zu={zu} fertig={async (wahl) => {
      if (wahl !== 'abschliessen') return melden(t('ziele.erreicht_ok'))
      const rest = aktiv.filter(x => x.id !== blatt.z.id)
      await rangSetzen(rest)
      if (blatt.i === 0) setBlatt(rest.length > 1 ? { art: 'haupt' } : rest.length ? null : { art: 'neu' })
    }} />}
    {blatt?.art === 'haupt' && <Blatt titel={t('alltag.ziel.neues_haupt')} zu={zu}>{(schliessen) => <ul class="posten">{aktiv.map(z => <Posten key={z.id} titel={zielName(z.daten)} zusatz={z.daten.text ? artName(z) : null} symbol={null}
      tun={async () => { await rangSetzen([z, ...aktiv.filter(x => x.id !== z.id)]); schliessen() }} />)}<Posten tun={() => { schliessen(); setBlatt({ art: 'neu' }) }} titel={t('ziele.anlegen')} symbol="plus" /></ul>}</Blatt>}
  </Seite>
}
