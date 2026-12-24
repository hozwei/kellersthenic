// Eigene Einheiten: heute verwenden (Prüfung, kürzere Fassung, Start), eine frühere Einheit noch einmal trainieren und der Editor.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Auswahl, Feld, Hinweis, Symbol } from './teile.jsx'
import { Abschnitt, Blatt, Buehne, Halt, Posten, Seite, Wahl, ansage, fest, fragen, melden, useAbgleich, useEinmal, zahlAus } from './seite.jsx'
import { speichern, standVon, ueberholt, uuid7 } from './speicher.js'
import { begriffeLesen, indexLesen, uebersichtLesen } from './offline.js'
import { eigeneZeilen, merkmaleVon, useEigene, useKatalog, useWert, useZeilen, useZeilenMap } from './bestand.js'
import { istAusgeblendet, useAlltag, useAusgeblendet } from './zustand.js'
import { entwurfLesen, entwurfSetzen } from './entwurf.js'
import { heutePruefen, minutenLesen, minutenMerken } from './tagespruefung.js'
import { AndersBlatt, ZeitBlatt, angabenText } from './heute-blaetter.jsx'
import { begrenzt, einheitLoeschen, einheitStarten } from './einheit-daten.js'
import { UebungWaehlen } from './waehlen.jsx'
import { bereicheText } from './tage.js'
import { anzahl, datumText, dauerText, eignungText, grundText, heuteDatum, sekunden, sollText, tagVon, zahlText, zielName } from './worte.js'
import { RUECKKEHR_TAGE, datumPlus } from '../../gemeinsam/coach/index.js'
import { vorlagePruefen } from '../../gemeinsam/coach/aktionen.js'
import { boardAus } from '../../gemeinsam/board.js'
import { BoardKasten } from './board.jsx'
import { GRIFFE, artAus, bloeckeAusEinheit, kurzeVersion, sollFuerHeute, vorlageDauer, vorlageSoll, wdhLesen, widersprueche, wiederholenPlan } from '../../gemeinsam/einheiten.js'
import { dauer as timerDauer, timerfaehig } from '../../gemeinsam/timer.js'

const istUebung = (b) => b.art === 'uebung'
/** Dauer einer eigenen Einheit wie beim Vorschlag (06_Eigene_Einheiten Schritt 3); „mindestens“, wenn eine Übung keinen bekannten Bedarf hat. */
function vorlageDauerText(v) {
  if (!(v.bloecke || []).some(istUebung)) return t('timer.dauer_offen')
  const d = vorlageDauer(v.bloecke)
  return t(d.offen.length ? 'einheiten.dauer_mindestens' : 'einheiten.dauer_n', { n: d.minuten })
}
/** „4 Übungen · etwa 33 min · Keller“ */
export const vorlageText = (d, orte) => fest([anzahl('einheit.uebungen', (d.bloecke || []).filter(istUebung).length), vorlageDauerText(d), orte?.find(o => o.id === d.ort_id)?.name, d.entwurf && t('vorlage.entwurf_kurz')].filter(Boolean).join(' · '))

/** Prüfung gegen Geräteauswahl und Überschneidung (Fachkonzept V03, V20). Eine eben angelegte eigene Übung ist unbekannt und sperrt nichts. */
function pruefeVorlage(daten, u, ix, eigene) {
  if (!u || !ix || !eigene) return null
  const katalog = new Map([...u.uebungen, ...eigeneZeilen(eigene).filter(x => eigene.bekannt.has(x.id))].map(x => [x.id, x]))
  return vorlagePruefen(daten, { katalog, verfuegbar: new Set([...ix.verfuegbar, ...eigene.verfuegbar]), nichtGewaehlt: new Set([...ix.nicht_gewaehlt, ...eigene.nichtGewaehlt]) })
}
/** Je eigener Einheit die Prüfung, für Hinweise in Listen. */
export function useVorlagenpruefung(vorlagen) {
  const u = useWert(uebersichtLesen), ix = useWert(indexLesen), eigene = useEigene()
  return useMemo(() => new Map((u && ix && eigene && vorlagen ? vorlagen : []).map(v => [v.id, pruefeVorlage(v.daten, u, ix, eigene)])), [u, ix, vorlagen, eigene])
}

/** #vorlage/<id> bearbeitet, #vorlage/<id>/starten verwendet sie heute, #vorlage/neu legt eine an. */
export function VorlageBearbeiten({ id, starten }) {
  const vorlagen = useZeilen('vorlage'), v = vorlagen?.find(x => x.id === id)
  if (!vorlagen) return <Seite titel={t('vorlage.titel')} zurueck="training" leiste={false}><p class="laden" role="status">{t('allgemein.laedt')}</p></Seite>
  if (!v && id !== 'neu') return <Seite titel={t('vorlage.titel')} zurueck="training"><Buehne><h1 class="ansage ansage-lang">{t('vorlage.unbekannt')}</h1></Buehne><div class="daumen"><a class="hauptknopf" href="#training">{t('einheit.zum_training')}</a></div></Seite>
  return starten && v ? <HeuteVerwenden key={id} v={v} /> : <Editor key={id} id={id} v={v} />
}
/** #einheit/<id>/nochmal: dieselben Übungen heute noch einmal, mit den bestätigten Werten von damals; rest: nur, was damals offen blieb. */
export function NochEinmal({ x, rest = false }) {
  const vorlage = useZeilen('vorlage')?.find(v => v.id === x.e.daten.vorlage_id)?.daten, katalog = useKatalog()
  const v = useMemo(() => {
    const uebungen = rest ? x.uebungen.filter(u => !['fertig', 'ausgelassen'].includes(x.stand.staende.get(u.id).art)) : x.uebungen
    const bloecke = bloeckeAusEinheit(uebungen, x.werte, [...x.saetze.values()].flat(), sollFuerHeute(x.e.daten, katalog))
    return { id: null, daten: { name: x.e.daten.name || t('training.frei_name'), art: artAus(bloecke, vorlage), ort_id: x.e.daten.ort_id ?? null, bloecke, fassung: 1 } }
  }, [x, rest, vorlage, katalog])
  return <HeuteVerwenden v={v} von={x.e} />
}

// ---- Heute verwenden ----
/** Größter Umfang je Ausführung: Daraus leitet der Coach die Stufe für den Abstand zum Bouldertermin ab. */
function stufenVon(bloecke) {
  const aus = {}, umfang = (s) => (Number(s?.saetze) || 0) * 1000 + (Number(s?.wiederholungen) || Number(s?.dauer_s) || 0)
  for (const b of bloecke) if (istUebung(b) && b.uebung_id && b.soll && (!aus[b.uebung_id] || umfang(b.soll) > umfang(aus[b.uebung_id]))) {
    const { saetze, wiederholungen, wdh_saetze, dauer_s } = b.soll
    aus[b.uebung_id] = { saetze, wiederholungen, wdh_saetze, dauer_s }
  }
  return aus
}

/**
 * Dieselbe Tagesprüfung, Erholung, Gerätewahl und Eignung wie beim Vorschlag (06_Eigene_Einheiten Schritt 5 und 7). Ein Sicherheitsgrund
 * sperrt die Übung; Hinweise gelten bei ausdrücklicher Wahl. Gekürzt oder ohne gesperrte Übungen startet sie nur auf einen eigenen Tipp.
 */
function HeuteVerwenden({ v, von = null }) {
  const daten = v.daten, ix = useWert(indexLesen), u = useWert(uebersichtLesen), eigene = useEigene(), texte = useWert(begriffeLesen)?.auflagen, alltag = useAlltag()
  const einheiten = useZeilen('einheit'), uebungen = useZeilen('einheit_uebung'), saetze = useZeilen('satz'), rm = useZeilen('rueckmeldung'), sporttage = useZeilen('sporttag')
  const [minuten, setMinuten] = useState(minutenLesen), [variante, setVariante] = useState('plan'), [kurz, setKurz] = useState(false), [ausnahme, setAusnahme] = useState(false)
  const [blatt, setBlatt] = useState(null), [d, setD] = useState(undefined), [tun, startet] = useEinmal(), { zuletzt } = useAbgleich()
  // Letzte beendete Einheit aus dieser Vorlage: Ihre bestätigten Werte lassen sich übernehmen, nach langer Pause nicht mehr.
  const letzte = useMemo(() => {
    if (!v.id || !einheiten || !uebungen || !saetze || !rm) return null
    const e = einheiten.filter(x => x.daten.vorlage_id === v.id && x.daten.beendet_am).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))[0]
    if (!e) return null
    if (datumPlus(tagVon(e.daten.begonnen_am), RUECKKEHR_TAGE) < heuteDatum()) return { lange: true }
    const us = uebungen.filter(x => x.daten.einheit_id === e.id), ids = new Set(us.map(x => x.id))
    return wiederholenPlan(daten, { vorlage_version: e.daten.vorlage_version, uebungen: us, saetze: saetze.filter(s => ids.has(s.daten.einheit_uebung_id)), rueckmeldungen: new Map(rm.filter(r => ids.has(r.id)).map(r => [r.id, r.daten.wert])) })
  }, [v, einheiten, uebungen, saetze, rm])
  // Blöcke mit ihrem Platz in der Vorlage (für die Zuordnung beim Wiederholen).
  const basis = useMemo(() => (variante === 'zuletzt' && letzte?.bloecke ? letzte.bloecke : daten.bloecke).map((b, i) => ({ b, i })), [daten, variante, letzte])
  const kuerzer = useMemo(() => { const k = kurzeVersion(basis.map(x => x.b), minuten); return k ? { ...k, plan: basis.filter((_, j) => !k.entfernt.includes(j)) } : null }, [basis, minuten])
  const plan = kurz && kuerzer ? kuerzer.plan : basis
  const ids = plan.filter(x => istUebung(x.b) && x.b.uebung_id).map(x => x.b.uebung_id), stufen = stufenVon(plan.map(x => x.b))
  const griff = daten.art === 'grifftraining', freierGriff = (b) => griff && (b.uebung_quelle || 'frei') === 'frei', griffFrei = plan.some(x => istUebung(x.b) && freierGriff(x.b))
  const heute = ausnahme ? { ausnahme: 'training_heute' } : {}
  // Neu prüfen auch bei neuen Daten (Sporttag, Einheiten, Sätze, Angaben für heute), nicht nur bei geänderter Auswahl.
  const stand = [sporttage, einheiten, saetze, rm].map(l => (l || []).reduce((m, z) => (z.geaendert_geraet > m ? z.geaendert_geraet : m), '') + ':' + (l || []).length).join('|')
  const schluessel = JSON.stringify([ids, stufen, minuten, daten.ort_id, heute, griffFrei, stand, alltag?.heute, ix?.katalog?.stand, !!u, d?.art === 'UNVOLLSTAENDIG' && zuletzt?.getTime()])
  useEffect(() => {
    let an = true
    setD(undefined)
    // Ein Fehler der Prüfung sperrt den Start: null heißt „ohne Ergebnis“, nicht „frei“.
    const uhr = setTimeout(() => heutePruefen({ ids, stufen, minuten, ort_id: daten.ort_id, heute, griffFrei }).then(r => { if (an) setD(r) }, () => { if (an) setD(null) }), 150)
    return () => { an = false; clearTimeout(uhr) }
  }, [schluessel])

  const eignung = d?.art === 'PRUEFUNG' ? d.eignung : {}, tag = d && d.art !== 'PRUEFUNG' ? d : null
  const vonBlock = (b) => (freierGriff(b) ? eignung['frei:griff'] : b.uebung_id ? eignung[b.uebung_id] : null)
  // Hänge ohne Haltezeit oder Entlastung lassen sich nicht ausführen; andere Widersprüche stehen nur dabei.
  const unvollstaendig = (b) => !!b.soll?.intervall && !timerfaehig(b.soll)
  const gesperrt = (b) => istUebung(b) && (unvollstaendig(b) || (freierGriff(b) ? !!eignung['frei:griff']?.sperrt : !!b.uebung_id && (!!d?.ohneKatalog || !!eignung[b.uebung_id]?.sperrt)))
  // Ohne gesperrte Übungen: Mit ihnen gehen die Hinweise direkt davor (ihr Aufbau).
  const frei = plan.filter((x, j) => { if (gesperrt(x.b)) return false; for (let k = j; plan[k]?.b.art === 'hinweis'; k++) if (plan[k + 1] && gesperrt(plan[k + 1].b)) return false; return true })
  const zu = plan.length - frei.length > 0, startplan = zu ? frei : plan, geht = startplan.some(x => istUebung(x.b))
  const pruefung = pruefeVorlage({ ...daten, bloecke: startplan.map(x => x.b) }, u, ix, eigene), doppelt = pruefung?.ueberschneidung.length > 0
  const dauer = vorlageDauer(plan.map(x => x.b)).minuten, angaben = alltag ? angabenText(alltag.heute) : ''
  const grund = d === null ? t('einheiten.start.fehler') : d?.ohneKatalog && !geht ? t('einheiten.start.ohne_katalog') : doppelt ? t('vorlage.pruefung.ueberschneidung') : null
  const los = () => tun(async () => {
    minutenMerken(minuten)
    const neu = await einheitStarten({ vorlage: v.id ? v : null, plan: startplan, name: daten.name, heute, ort_id: daten.ort_id })
    // Eine liegen gebliebene ohne einen Eintrag geht in der neuen auf.
    if (neu && von && !von.daten.beendet_am) await einheitLoeschen(von.id)
  })
  const da = useMemo(() => u && new Set(u.uebungen.map(x => x.id)), [u]) // was es im Katalog nicht (mehr) gibt, hat keine Seite
  let nr = 0
  return <Seite titel={t('vorlage.titel')} zurueck={von ? 'einheit/' + von.id : 'training'} leiste={false}
    rechts={v.id && <button type="button" class="tippfeld" aria-label={t('vorlage.mehr')} data-mehr onClick={() => setBlatt('mehr')}><Symbol name="mehr" /></button>}>
    <Buehne>{(von || daten.entwurf || griff) && <p class="frage">{von ? t('vorlage.wie_am', { tag: datumText(tagVon(von.daten.begonnen_am)) }) : daten.entwurf ? t('vorlage.entwurf_kurz') : t('vorlage.art.grifftraining')}</p>}
      <h1 class={ansage(daten.name)}>{daten.name}</h1><p class="leise buehne-fuss">{vorlageText({ ...daten, entwurf: false, bloecke: plan.map(x => x.b) }, ix?.orte)}</p></Buehne>
    <div class="weiteres" data-pruefung={d === undefined ? 'laeuft' : d === null ? 'ohne' : d.art} aria-busy={d === undefined || undefined}>
      {tag && <><Hinweis art={tag.art === 'STOPP' ? 'fehler' : 'info'}>{grundText(tag.grund)}</Hinweis>{tag.hinweise?.map(h => <Hinweis key={h.schluessel}>{grundText(h)}</Hinweis>)}</>}
      {daten.notiz && <p class="zeilen" data-notiz>{daten.notiz}</p>}
      {letzte?.bloecke && <div class="gruppe-eng"><Wahl name="variante" legende={t('einheiten.start.wiederholen')} werte={[['plan', t('vorlage.wie_geplant')], ['zuletzt', t('vorlage.wie_zuletzt')]]} wert={variante} setzen={w => { setVariante(w); setKurz(false) }} />
        {variante === 'zuletzt' && <ul class="punkte leise klein">{letzte.aenderungen.map(a => <li key={a.index}>{fest(a.art === 'tausch' ? t('einheiten.start.aenderung_tausch', { alt: a.vorher.name, neu: a.nachher.name, soll: sollText(a.nachher.soll) }) : t('einheiten.start.aenderung_werte', { name: a.nachher.name, alt: sollText(a.vorher.soll), neu: sollText(a.nachher.soll) }))}</li>)}</ul>}</div>}
      {letzte?.lange && <p class="leise klein">{t('einheiten.start.lange_pause', { n: RUECKKEHR_TAGE })}</p>}
      <ol class="route">{plan.map(({ b, i }) => {
        if (!istUebung(b)) { const text = b.art === 'hinweis' ? b.text?.trim() : b.dauer_s ? t('vorlage.pause_n', { n: sekunden(b.dauer_s) }) : ''; return text ? <Halt key={i} klein punkt><p>{text}</p></Halt> : null }
        const e = vonBlock(b), weg = gesperrt(b), wid = widersprueche(b.soll || {})[0]
        return <Halt key={i} marke={++nr} data-block={i} data-status={weg ? 'gesperrt' : e?.hinweise?.length ? 'hinweis' : 'ok'} titel={b.uebung_quelle === 'katalog' && (!da || da.has(b.uebung_id)) ? <a href={'#uebung/' + b.uebung_id}>{b.name}</a> : b.name}>
          <p>{fest(sollText(b.soll || {}) || t('einheit.frei_erfassen'))}</p>
          {wid && <Hinweis>{t('einheiten.widerspruch.' + wid)}</Hinweis>}
          {weg && !unvollstaendig(b) && <Hinweis>{e?.grund?.schluessel === 'einheiten.eignung.entfallen' ? '' : t('einheiten.start.gesperrt') + ' '}{d?.ohneKatalog && b.uebung_id ? t('einheiten.start.nicht_pruefbar') : eignungText(e?.grund, texte)}</Hinweis>}
          {!weg && e?.hinweise?.map((h, k) => <p key={k} class="folge">{eignungText(h, texte)}</p>)}
          {!weg && freierGriff(b) && <p>{t('einheiten.start.frei_griff')}</p>}</Halt>
      })}</ol>
      {kurz && kuerzer && <p class="leise klein">{t('vorlage.gekuerzt', { namen: kuerzer.entfernt.map(j => basis[j]).filter(x => istUebung(x.b)).map(x => x.b.name).join(', ') })} <button type="button" class="textknopf" onClick={() => setKurz(false)}>{t('vorlage.ganz')}</button></p>}
    </div>
    <div class="eingabe"><div class="paar paar-gleich"><button type="button" class="nebenknopf" data-zeit onClick={() => setBlatt('zeit')}>{t('vorlage.zeit', { n: minuten })}</button>
      <button type="button" class="nebenknopf" data-anders onClick={() => setBlatt('anders')}>{angaben || t('alltag.anders.titel')}</button></div></div>
    <div class="daumen daumen-frei">
      {grund && <Hinweis art="fehler">{grund}</Hinweis>}
      {!tag && !grund && zu && geht && <Hinweis>{t('vorlage.ohne_gesperrte')}</Hinweis>}
      {!kurz && !tag && dauer > minuten && (kuerzer ? <button type="button" class="nebenknopf" data-kurz onClick={() => setKurz(true)}>{t('vorlage.kuerzen', { n: kuerzer.minuten })}</button> : <p class="leise klein">{t('einheiten.start.kurz_keine')}</p>)}
      {tag?.art === 'BOULDERFREIHALTEN' ? <button type="button" class="hauptknopf" data-ausnahme onClick={() => setAusnahme(true)}>{t('coach.ausnahme')}</button>
        : <button type="button" class="hauptknopf" data-starten aria-busy={d === undefined || startet || undefined} aria-disabled={!!tag || !!grund || !geht || undefined} onClick={() => { if (d && !tag && !grund && geht) los() }}>
          {t(d === undefined ? 'einheiten.start.prueft' : tag || grund ? 'vorlage.heute_nicht' : !geht ? 'vorlage.nichts_geht' : zu ? 'vorlage.ohne_starten' : 'training.starten')}</button>}</div>
    {blatt === 'zeit' && <ZeitBlatt wert={minuten} setzen={n => { setMinuten(n); setKurz(false) }} zu={() => setBlatt(null)} />}
    {blatt === 'anders' && alltag && <AndersBlatt heute={alltag.heute} geraete={(ix?.heute_geraete?.geraete || []).filter(g => !daten.ort_id || g.ort_id === daten.ort_id)} zu={() => setBlatt(null)} />}
    {blatt === 'mehr' && <MehrZurVorlage v={v} zu={() => setBlatt(null)} />}
  </Seite>
}

/** Bearbeiten, kopieren, entfernen. */
function MehrZurVorlage({ v, zu }) {
  const kopieren = async () => { const id = uuid7(); await speichern('vorlage', id, { ...structuredClone(v.daten), name: t('vorlage.kopie_von', { name: v.daten.name }).slice(0, 80), fassung: 1 }); location.hash = '#vorlage/' + id }
  const entfernen = async (schliessen) => {
    if (!await fragen({ titel: t('vorlage.loeschen_titel', { name: v.daten.name }), text: t('vorlage.loeschen_text'), ja: t('vorlage.loeschen'), gefahr: true })) return
    schliessen(); await speichern('vorlage', v.id, null, { loeschen: true }); location.replace('#training')
  }
  return <Blatt titel={v.daten.name} zu={zu}>{(schliessen) => <ul class="posten">
    <Posten href={'#vorlage/' + v.id} titel={t('bestand.bearbeiten')} symbol="stift" data-bearbeiten />
    <Posten tun={kopieren} titel={t('vorlage.kopieren')} zusatz={t('vorlage.kopieren_text')} data-kopieren />
    <Posten tun={() => entfernen(schliessen)} titel={t('vorlage.loeschen')} klasse="gefahr" symbol={null} data-entfernen /></ul>}</Blatt>
}

// ---- Editor ----
const LEER = { name: '', art: 'einheit', ort_id: null, bloecke: [], entwurf: false, notiz: null, ziel_id: null }
/** Art wechseln: Felder, die die neue Art nicht zeigt, fallen weg (keine unsichtbaren Vorgaben). */
function artWechseln(w, art) {
  const weg = art === 'grifftraining' ? ['wiederholungen', 'wdh_saetze'] : ['intervall', 'board_seite', 'griff', 'neigung_grad']
  return { ...w, art, bloecke: w.bloecke.map(b => (istUebung(b) && b.soll ? { ...b, soll: Object.fromEntries(Object.entries(b.soll).filter(([k]) => !weg.includes(k))) } : b)) }
}
/** Neues Grifftraining mit diesem Griff als Entwurf anlegen; der Editor öffnet dann gleich dessen Blatt. */
export function griffTraining(board_seite, griff) {
  const block = { art: 'uebung', uebung_quelle: 'frei', name: t('hangboard.haengen'), soll: { board_seite, griff } }
  entwurfSetzen('vorlage', 'neu', { w: { ...LEER, art: 'grifftraining', name: t('hangboard.name'), bloecke: [block] }, basis: null, alt: LEER, blatt: { art: 'block', i: 0 } })
}
/**
 * Eigene Einheit anlegen und ändern: oben der Name, darunter die Übungen als Liste; jede Zeile öffnet ein Blatt. Ungesichertes bleibt
 * als Entwurf auf dem Gerät, auch über „Zurück“ und einen Neustart hinweg.
 */
function Editor({ id, v }) {
  const neu = id === 'neu', ix = useWert(indexLesen), u = useWert(uebersichtLesen), eigene = useEigene(), zeilen = useZeilenMap(), aus = useAusgeblendet(), ziele = useZeilen('ziel')
  const gesichert = () => (v ? structuredClone(v.daten) : LEER)
  const [w, setW] = useState(() => entwurfLesen('vorlage', id)?.w || gesichert())
  // Stand, auf dem das Formular aufbaut: Ändert ein anderes Gerät die Einheit inzwischen, legt der Server dessen Fassung als Konflikt ab.
  const [basis, setBasis] = useState(() => entwurfLesen('vorlage', id)?.basis || (v ? standVon(v) : null))
  const [alt, setAlt] = useState(() => JSON.stringify(entwurfLesen('vorlage', id)?.alt || gesichert()))
  const [blatt, setBlatt] = useState(() => entwurfLesen('vorlage', id)?.blatt || null), [tun, laeuft] = useEinmal(), [fehler, setFehler] = useState(null)
  const offen = JSON.stringify(w) !== alt
  useEffect(() => { entwurfSetzen('vorlage', id, offen ? { w, basis, alt: JSON.parse(alt) } : null) }, [w, offen])
  const setze = (felder) => { setFehler(null); setW(x => ({ ...x, ...felder })) }
  const verwerfen = () => { entwurfSetzen('vorlage', id, null); setFehler(null); setW(gesichert()); setAlt(JSON.stringify(gesichert())); setBasis(v ? standVon(v) : null) }
  // Anderswo geändert: ohne eigene Änderungen zieht das Formular still nach, sonst sagt es das.
  const anderswo = ueberholt(v, basis)
  useEffect(() => { if (anderswo && !offen) verwerfen() }, [anderswo, offen])
  const bloecke = w.bloecke, setBloecke = (b) => setze({ bloecke: b }), griff = w.art === 'grifftraining'
  const pruefung = useMemo(() => pruefeVorlage(w, u, ix, eigene), [w, u, ix, eigene])
  const zielListe = (ziele || []).filter(z => z.daten.aktiv || z.id === w.ziel_id).sort((a, b) => a.daten.rang - b.daten.rang)
  const bereiche = [...new Set(bloecke.flatMap(b => { const m = b.uebung_id && merkmaleVon(zeilen?.get(b.uebung_id)); return m && m.klasse !== 'leicht' ? (m.haupt?.length ? m.haupt : m.bereiche || []) : [] }))]
  const sichern = (danach) => tun(async () => {
    if (!w.name.trim()) return setFehler(t('vorlage.name_fehlt'))
    const geaendert = JSON.stringify(bloecke) !== JSON.stringify(JSON.parse(alt).bloecke), fassung = neu ? 1 : (w.fassung || 1) + (geaendert ? 1 : 0)
    const daten = { ...w, name: w.name.trim(), notiz: w.notiz?.trim() || null, fassung, ziel_id: (ziele || []).some(z => z.id === w.ziel_id) ? w.ziel_id : null }
    const vid = neu ? uuid7() : id, z = await speichern('vorlage', vid, daten, { basis: neu ? undefined : basis || undefined })
    entwurfSetzen('vorlage', id, null); setBasis(standVon(z)); setAlt(JSON.stringify(daten)); setW(daten)
    if (danach || neu) { melden(t('vorlage.gespeichert')); location.replace('#vorlage/' + vid + '/starten') } else melden(t('vorlage.gespeichert'))
  })
  const dazu = (b) => setBloecke([...bloecke, b])
  // Im Grifftraining steht der Griff der Katalogübung gleich mit da, wenn sie genau einen hat.
  const amBoard = (id) => { const b = griff && boardAus(id); return b && b.griffe.length === 1 ? { board_seite: b.seite, griff: b.griffe[0] } : {} }
  const alsBlock = (x) => ({ art: 'uebung', ...(x.uebung_id ? { uebung_id: x.uebung_id } : {}), uebung_quelle: x.uebung_quelle, name: x.name, soll: { ...vorlageSoll(zeilen?.get(x.uebung_id), griff), ...amBoard(x.uebung_id) } })
  const text = (b) => (istUebung(b) ? sollText(b.soll || {}) || t('einheit.frei_erfassen') : b.art === 'pause' ? sekunden(b.dauer_s || 0) : b.text?.trim() || t('vorlage.hinweis_leer'))
  const warnung = (b, i) => {
    if (!istUebung(b)) return null
    const x = pruefung?.bloecke.find(y => y.index === i), wid = widersprueche(b.soll || {})[0]
    return wid ? t('einheiten.widerspruch.' + wid) : b.uebung_quelle === 'katalog' && istAusgeblendet(aus, b.uebung_id, zeilen?.get(b.uebung_id)?.grund_id) ? t('einheiten.block_ausgeblendet') : x && x.status !== 'ok' && x.status !== 'unbekannt' ? t('vorlage.pruefung.' + x.status, { name: b.name }) : null
  }
  let nr = 0
  return <Seite titel={t(neu ? 'vorlage.neu' : 'vorlage.bearbeiten')} zurueck={neu ? 'training' : 'vorlage/' + id + '/starten'} leiste={false}>
    <Buehne><h1 class="nur-vorleser">{t(neu ? 'vorlage.neu' : 'vorlage.bearbeiten')}</h1><label class="titel-eingabe"><span class="frage">{t('vorlage.name')}</span><input value={w.name} maxLength={80} placeholder={t('vorlage.name_platz')} autoComplete="off" enterKeyHint="done" data-name onInput={e => setze({ name: e.currentTarget.value })} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
      <p class="leise buehne-fuss">{fest([bloecke.some(istUebung) ? vorlageDauerText(w) : t('vorlage.leer'), bereicheText(bereiche)].filter(Boolean).join(' · '))}</p></Buehne>
    <div class="weiteres">
      <ul class="posten">{bloecke.map((b, i) => <Posten key={i} data-block={i} vorn={<span class="nr">{istUebung(b) ? ++nr : <Symbol name={b.art === 'pause' ? 'pause' : 'info'} />}</span>}
        titel={istUebung(b) ? b.name : t(b.art === 'pause' ? 'vorlage.pause' : 'vorlage.hinweis')} zusatz={fest(text(b))} tun={() => setBlatt({ art: 'block', i })}>{warnung(b, i) && <small class="warnung">{warnung(b, i)}</small>}</Posten>)}
        {bloecke.length < 60 && <><Posten tun={() => setBlatt({ art: 'waehlen' })} titel={t('training.uebung_hinzu')} symbol="plus" data-dazu />
          <Posten tun={() => { dazu({ art: 'pause', dauer_s: 120 }); setBlatt({ art: 'block', i: bloecke.length }) }} titel={t('vorlage.pause_hinzu')} symbol="plus" data-pause-dazu />
          <Posten tun={() => { dazu({ art: 'hinweis', text: '' }); setBlatt({ art: 'block', i: bloecke.length }) }} titel={t('vorlage.hinweis_hinzu')} symbol="plus" data-hinweis-dazu /></>}</ul>
      {pruefung?.ueberschneidung.length > 0 && <Hinweis>{t('vorlage.pruefung.ueberschneidung')}</Hinweis>}
      <Abschnitt titel={t('vorlage.angaben')}><div class="felder">
        <Auswahl label={t('vorlage.art')} wert={w.art || 'einheit'} setzen={a => setW(artWechseln(w, a))} optionen={[['einheit', t('vorlage.art.einheit')], ['grifftraining', t('vorlage.art.grifftraining')]]} />
        {ix?.orte?.length > 0 && <Auswahl label={t('uebungen.ort')} wert={w.ort_id || ''} setzen={o => setze({ ort_id: o || null })} optionen={[['', t('vorlage.ohne_ort')], ...ix.orte.map(o => [o.id, o.name])]} />}
        {zielListe.length > 0 && <Auswahl label={t('einheiten.ziel')} wert={w.ziel_id || ''} setzen={z => setze({ ziel_id: z || null })} optionen={[['', t('einheiten.ohne_ziel')], ...zielListe.map(z => [z.id, zielName(z.daten)])]} />}</div>
        {griff && <p class="leise klein">{t('vorlage.griff_hinweis')}</p>}
        <label class="feld"><span>{t('einheit.notiz')}</span><textarea rows={2} maxLength={2000} value={w.notiz || ''} data-notiz onInput={e => setze({ notiz: e.currentTarget.value })} /></label>
        <label class="schalter"><input type="checkbox" checked={!!w.entwurf} onChange={e => setze({ entwurf: e.currentTarget.checked })} /><span>{t('vorlage.entwurf')}</span></label></Abschnitt>
    </div>
    <div class="daumen daumen-frei">
      {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
      {offen && <p class="leise klein pausenzeile"><span>{t(anderswo ? 'vorlage.anderswo' : 'vorlage.ungesichert')}</span>{anderswo ? <button type="button" class="textknopf" data-neu-laden onClick={verwerfen}>{t('eigene.neu_laden')}</button>
        : <button type="button" class="textknopf" data-verwerfen onClick={verwerfen}>{t('vorlage.verwerfen')}</button>}</p>}
      {offen || neu ? <button type="button" class="hauptknopf" data-sichern aria-busy={laeuft || undefined} aria-disabled={!bloecke.some(istUebung) || undefined} onClick={() => { if (bloecke.some(istUebung)) sichern() }}>{t(bloecke.some(istUebung) ? 'vorlage.speichern' : 'vorlage.erst_uebung')}</button>
        : <a class="hauptknopf" href={'#vorlage/' + id + '/starten'}>{t('einheiten.heute_verwenden')}</a>}</div>
    {blatt?.art === 'waehlen' && <UebungWaehlen ort_id={w.ort_id} zu={() => setBlatt(null)} waehlen={x => { dazu(alsBlock(x)); setBlatt({ art: 'block', i: bloecke.length }) }} mehrere={liste => setBloecke([...bloecke, ...liste.map(alsBlock)])} />}
    {blatt?.art === 'block' && bloecke[blatt.i] && <BlockBlatt key={blatt.i} b={bloecke[blatt.i]} i={blatt.i} n={bloecke.length} griff={griff} zu={() => setBlatt(null)}
      setzen={b => setW(x => ({ ...x, bloecke: x.bloecke.map((y, j) => (j === blatt.i ? { ...y, ...b } : y)) }))}
      schieben={r => { setW(x => { const l = [...x.bloecke], [y] = l.splice(blatt.i, 1); l.splice(blatt.i + r, 0, y); return { ...x, bloecke: l } }); setBlatt({ art: 'block', i: blatt.i + r }) }}
      weg={() => { setBlatt(null); setBloecke(bloecke.filter((_, j) => j !== blatt.i)) }} />}
  </Seite>
}

/** Zahl eines Solls: leer nimmt sie heraus. */
function SollZahl({ soll, k, label, setzen, grenzen, dezimal, einheit }) {
  return <Feld label={einheit ? label + ' (' + einheit + ')' : label} inputMode={dezimal ? 'decimal' : 'numeric'} autoComplete="off" maxLength={8} wert={zahlText(soll[k])}
    uebernehmen={text => { const z = zahlAus(text), v = z === null ? null : grenzen ? Math.round(Math.min(grenzen[1], Math.max(grenzen[0], z))) : begrenzt(k, z), n = { ...soll }; if (v === null) delete n[k]; else n[k] = v; setzen(n); return zahlText(v) }} />
}
/** Ein Block der Einheit: Umfang einer Übung, Länge einer Pause oder Text eines Hinweises; dazu verschieben und entfernen. */
function BlockBlatt({ b, i, n, griff, zu, setzen, schieben, weg }) {
  const soll = b.soll || {}, s = (neu) => setzen({ soll: neu }), feld = (k, label, mehr) => <SollZahl key={k} soll={soll} k={k} label={label} setzen={s} {...mehr} />
  // Wiederholungen je Satz stehen als „10, 10, 8“ im selben Feld: eine Zahl gilt für alle Sätze.
  const wdh = soll.wdh_saetze?.length ? soll.wdh_saetze.join(', ') : zahlText(soll.wiederholungen)
  const intervall = (k, z) => { const neu = { ...soll }, iv = { haenge: soll.intervall?.haenge ?? null, entlastung_s: soll.intervall?.entlastung_s ?? 0, [k]: z }; if (iv.haenge === null) delete neu.intervall; else neu.intervall = { haenge: iv.haenge, entlastung_s: iv.entlastung_s ?? 0 }; s(neu) }
  const ivFeld = (k, label, von, bis) => <Feld label={label} inputMode="numeric" maxLength={4} wert={zahlText(soll.intervall?.[k])} disabled={k === 'entlastung_s' && !soll.intervall}
    uebernehmen={text => { const z = zahlAus(text), v = z === null ? null : Math.round(Math.min(bis, Math.max(von, z))); intervall(k, k === 'entlastung_s' && v === null ? 0 : v); return zahlText(v) }} />
  const wid = istUebung(b) ? widersprueche(soll) : []
  // Unlesbare Wiederholungen („8 bis 12“) bleiben im Feld stehen, und das Blatt bleibt offen: Sonst ginge die Eingabe still verloren.
  const [unlesbar, setUnlesbar] = useState(false), offen = useRef(false)
  return <Blatt titel={istUebung(b) ? b.name : t(b.art === 'pause' ? 'vorlage.pause' : 'vorlage.hinweis')} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" onClick={() => { document.activeElement?.blur?.(); if (!offen.current) schliessen() }}>{t('allgemein.fertig')}</button>}>
    {istUebung(b) && <><div class="felder">
      {feld('saetze', t('training.saetze'))}
      {griff ? <>{feld('dauer_s', t('vorlage.haltezeit'))}{ivFeld('haenge', t('vorlage.haenge'), 1, 50)}{ivFeld('entlastung_s', t('vorlage.entlastung'), 0, 600)}</>
        : <><Feld label={t('training.wdh')} inputMode="text" autoComplete="off" maxLength={60} placeholder={t('vorlage.wdh_platz')} wert={wdh} aria-invalid={unlesbar || undefined} uebernehmen={text => {
          const l = wdhLesen(text), neu = { ...soll }
          offen.current = l === null; setUnlesbar(l === null)
          if (l === null) return text
          delete neu.wiederholungen; delete neu.wdh_saetze
          if (l.length > 1) { neu.wdh_saetze = l; neu.saetze = l.length } else if (l.length) neu.wiederholungen = l[0]
          s(neu); return l.join(', ') }} />{feld('dauer_s', t('training.dauer'), { einheit: 's' })}</>}
      {feld('last_kg', t('training.last'), { dezimal: true, einheit: 'kg' })}{feld('pause_s', t(griff ? 'vorlage.satzpause' : 'training.pause'), griff ? {} : { einheit: 's' })}</div>
      <label class="schalter"><input type="checkbox" checked={!!soll.seitenweise} onChange={e => { const neu = { ...soll }; if (e.currentTarget.checked) neu.seitenweise = true; else delete neu.seitenweise; s(neu) }} /><span>{t('training.seitenweise')}</span></label>
      {griff && <Abschnitt titel={t('einheiten.board.titel')}>{soll.board_seite && <BoardKasten {...boardAus(b.uebung_id, soll)} griffe={soll.griff ? [soll.griff] : []} waehlen={g => s({ ...soll, griff: g })} />}<div class="felder">
        <Auswahl label={t('einheiten.board.seite')} wert={String(soll.board_seite || '')} optionen={[['', t('einheiten.board.keine_seite')], ...[1, 2, 3, 4].map(x => [String(x), t('einheiten.board.seite_' + x)])]}
          setzen={x => { const seite = Number(x) || null, neu = { ...soll }; if (seite) neu.board_seite = seite; else delete neu.board_seite; if (!seite || !GRIFFE[seite]?.includes(neu.griff)) delete neu.griff; s(neu) }} />
        {soll.board_seite && <Auswahl label={t('einheiten.board.griff')} wert={soll.griff || ''} optionen={[['', t('einheiten.board.kein_griff')], ...(GRIFFE[soll.board_seite] || []).map(g => [g, t('einheiten.griff.' + g)])]}
          setzen={g => { const neu = { ...soll }; if (g) neu.griff = g; else delete neu.griff; s(neu) }} />}
        <SollZahl soll={soll} k="neigung_grad" label={t('einheiten.board.neigung')} setzen={s} grenzen={[0, 90]} /></div>
        <p class="leise klein">{timerfaehig(soll) ? t('vorlage.block_dauer', { d: dauerText(timerDauer(soll)) }) : t('timer.dauer_offen')}</p></Abschnitt>}
      {unlesbar && <Hinweis art="fehler">{t('vorlage.wdh_unlesbar')}</Hinweis>}
      {wid.map(x => <Hinweis key={x}>{t('einheiten.widerspruch.' + x)}</Hinweis>)}</>}
    {b.art === 'pause' && <Feld label={t('vorlage.pause_s')} inputMode="numeric" maxLength={4} wert={zahlText(b.dauer_s)} uebernehmen={text => { const z = Math.round(Math.min(3600, Math.max(0, zahlAus(text) ?? 0))); setzen({ dauer_s: z }); return String(z) }} />}
    {b.art === 'hinweis' && <label class="feld"><span>{t('vorlage.hinweis')}</span><textarea data-selbst rows={3} maxLength={500} placeholder={t('vorlage.hinweis_platz')} value={b.text || ''} onInput={e => setzen({ text: e.currentTarget.value })} /></label>}
    <div class="paar"><button type="button" class="nebenknopf" disabled={i === 0} onClick={() => schieben(-1)}>{t('vorlage.hoch')}</button><button type="button" class="nebenknopf" disabled={i === n - 1} onClick={() => schieben(1)}>{t('vorlage.runter')}</button>
      <button type="button" class="nebenknopf gefahr" data-block-weg onClick={weg}>{t('vorlage.block_weg')}</button></div>
  </Blatt>
}
