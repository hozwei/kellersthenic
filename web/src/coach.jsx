// Coach in der App (Fachkonzept 1.7): „Training vorschlagen“ (mit Netz im Server geplant, ohne Netz mit demselben Code auf
// dem Gerät), Start als Einheit mit Quelle „coach“, „Heute gebouldert“, „Warum diese Einheit?“, Verlauf bei ähnlichem Abstand,
// Ziele und Sporttage (Grundtest und Zusatztests: tests.jsx). Alle Daten liegen zuerst auf dem Gerät und werden abgeglichen.
import { useEffect, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Feld, Meldung, MuskelMarken, Punkt, bereichGruppe, LastMarke } from './teile.jsx'
import { ablegen, aendern, alle, korb, speichern, uuid7 } from './speicher.js'
import { indexLesen, uebersichtLesen, vorabLaden, begriffeLesen } from './offline.js'
import { sollText, useWert, useZeilen } from './training.jsx'
import { abgleichen } from './abgleich.js'
import { alleEigenen } from './eigene-daten.js'
import {
  ZIELARTEN, ZUSATZTESTS, GRUNDTEST_MINUTEN, blockMinuten, boulderMeldungFolgen, eingabeAusZeilen, entscheide, heuteGebouldert, lokal, lokalZuZeit,
  verlaufAusZeilen
} from '../../gemeinsam/coach/index.js'
import { verfuegbarHeute, heuteMerken } from './heute.js'
import { zustandSchreiben } from './coach-alltag.jsx'
import {
  HeuteFrei, HeuteAnders, Wunschzeile, BoulderBearbeiten, Rueckfrage, Zwischen, RueckblickSieben, WunschBearbeiten, Abstaende, Neubewertung,
  ZielErreicht, ZielKlapptNicht, ZielBearbeiten, NeuesHauptziel, ErreichteZiele, useAlltag, useWunschstand
} from './coach-alltag.jsx'

const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin' } catch { return 'Europe/Berlin' } }
const jetztIso = () => new Date().toISOString()
const heute = () => lokal(Date.now(), zone()).datum
const datumText = (d) => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })
const zeitText = (iso) => new Date(iso).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const TABELLEN = ['profil', 'ziel', 'sporttag', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'test_ergebnis', 'coach_zustand', 'entscheidung']
const MINUTEN = 'ks.coach.minuten'

/** Zeilen wie im Server ({id, geaendert_geraet, daten}); die Gerätezeit der Rückmeldung begrenzt eine offene Einheit. */
async function zeilenLesen() {
  const z = {}
  for (const tab of TABELLEN) z[tab] = (await alle(tab)).map(r => ({ id: r.id, geaendert_geraet: r.geaendert_geraet ?? null, daten: r.daten }))
  return z
}

/** Grund als Text: Schlüssel aus der Sprachdatei, Werte eingesetzt (Bereiche, Ziele, Daten übersetzt). */
export function grundText(g) {
  if (!g) return ''
  const w = { ...g.werte }
  if (w.ziel) w.ziel = t('ziel.art.' + w.ziel)
  if (w.neben) w.neben = t('ziel.art.' + w.neben)
  if (w.bereich) w.bereich = t('coach.bereich.' + w.bereich)
  if (w.ab) w.ab = zeitText(w.ab)
  if (w.tag) w.tag = datumText(w.tag)
  if (w.art) w.art = t('coach.vorbelastung.' + w.art)
  if (w.haeufigster !== undefined) w.haeufigster = t('coach.ausschluss.' + (w.haeufigster || 'keiner'))
  return t(g.schluessel, w)
}

/** Vorschlag holen: mit Netz im Server, sonst mit demselben Code auf dem Gerät (Stand der Daten auf dem Gerät). */
async function vorschlagHolen(anfrage) {
  try {
    // Erst den Ausgangskorb senden, damit der Server mit dem Stand des Geräts plant (neue Ziele, Termine, Rückmeldungen).
    // Kurz halten (schwaches Netz im Keller): höchstens 6 s, danach plant der Server mit dem Stand, der schon da ist.
    await Promise.race([abgleichen().then(async () => { if ((await korb()).length) await abgleichen() }), new Promise(r => setTimeout(r, 6000))])
    const r = await api('/coach/vorschlag', { methode: 'POST', daten: { ...anfrage, zone: zone() }, frist: 12000 })
    await ablegen(r.entscheidung)
    return r.entscheidung
  } catch (e) {
    // Ohne Netz oder Server nicht erreichbar (auch 502–504 vom Proxy): mit demselben Code auf dem Gerät planen.
    if (e.status !== 0 && !(e.status >= 500)) throw e
    const d = await lokalPlanen(anfrage)
    if (!d) throw e
    // Nur ein offener Vorgang je Tag: die offene Entscheidung von heute bekommt die neue Fassung.
    const offen = (await alle('entscheidung')).find(x => !x.daten.einheit_id && !x.daten.zurueckgezogen_am && lokal(x.daten.zeit, zone()).datum === heute())
    const id = offen?.id || uuid7()
    const zeile = await speichern('entscheidung', id, { zeit: d.zeit, art: d.art, regelversion: d.regelversion, katalogstand: d.katalogstand, grund: d.grund.schluessel, daten: d, einheit_id: null, zurueckgezogen_am: null })
    return { tabelle: 'entscheidung', id, version: zeile.version, daten: zeile.daten }
  }
}

/** Planung auf dem Gerät aus IndexedDB, Übersicht und Offline-Index; null, wenn der Katalog fehlt. */
export async function lokalPlanen(anfrage) {
  const [z, u, ix] = await Promise.all([zeilenLesen(), uebersichtLesen(), indexLesen()])
  if (!u || !ix) return null
  // Heute nicht verfügbare Geräte (nur für heute und nur für mich, 02): je Ort ohne sie, wie im Server (alltag.js: ohneGeraete).
  const verfuegbar = verfuegbarHeute(ix, z.coach_zustand, anfrage.ort_id)
  // Eigene Übungen nur als frühere Belastung (nie wählbar), wie im Server.
  // Merkmale ab Schritt 3e unter „merkmale“ (ältere App-Stände kennen das Feld nicht und planen dann nicht auf dem Gerät).
  // Ausgeblendete und nicht mehr mitgelieferte Ausführungen nur als frühere Belastung, wie im Server (coachUebersicht).
  const uebungen = [...u.uebungen.filter(x => x.merkmale).map(({ merkmale, ...x }) => ({ ...x, coach: merkmale, waehlbar: (x.liste ?? 'Auswahl') === 'Auswahl' })),
    ...(u.weitere || []).filter(x => x.merkmale).map(({ merkmale, ...x }) => ({ ...x, coach: merkmale, waehlbar: false })), ...(await alleEigenen(ix))]
  const ort_fehlt = !anfrage.ort_id && (ix.orte?.length || 0) > 1
  return { ...entscheide(eingabeAusZeilen(z, { uebungen, verfuegbar, version: ix.katalog?.version ?? null, jetzt: jetztIso(), zone: zone(), anfrage: { ...anfrage, ort_fehlt } })),
    ort_id: anfrage.ort_id ?? null, ziel_id: anfrage.ziel_id ?? null, anfrage, offline: true }
}

/** Ein Vorschlag gilt höchstens 3 Stunden; danach neu vorschlagen (durch Zeitablauf ungültig, 08). */
export const abgelaufen = (e) => Date.now() - new Date(e.daten.zeit).getTime() > 3 * 3600 * 1000

/** Start: Einheit mit Quelle „coach“ als Kopie des Plans; angenommene Schritte gehen ins Soll. Die Entscheidung bekommt die Einheit. */
async function vorschlagStarten(e, angenommen) {
  const d = e.daten.daten
  // Vor dem Start den aktuellen Stand nochmals abgleichen (08): mit denselben Angaben auf dem Gerät neu rechnen.
  // Die Auswahl darf anders ausfallen (Abwechslung); veraltet ist der Vorschlag, wenn eine geplante Ausführung heute nicht mehr passt
  // oder die Tagesregel jetzt anders entscheidet (Bouldermeldung, Frist, Termin).
  const geplant = d.einheit.uebungen.map(b => b.uebung_id)
  const p = d.anfrage ? await lokalPlanen({ ...d.anfrage, pruefen: geplant }).catch(() => null) : null
  if (abgelaufen(e) || (p && (p.art !== 'PRUEFUNG' || geplant.some(id => !p.pruefung[id])))) return false
  const id = uuid7()
  await speichern('einheit', id, {
    quelle: 'coach', vorlage_id: null, vorlage_version: null, name: t('coach.einheit_name'), ort_id: d.ort_id ?? null, begonnen_am: jetztIso(), beendet_am: null,
    regelversion: d.regelversion, katalogstand: d.katalogstand, notiz: null
  })
  // Angaben für heute (müde, Beschwerden, Ausnahme am Bouldertag) für „Heute tauschen“ in dieser Einheit (Review M5)
  heuteMerken(id, d.anfrage?.heute)
  for (const [i, b] of d.einheit.uebungen.entries()) {
    const soll = { ...b.soll }
    // Angenommener Schritt: das vollständige Soll des Angebots (eine Wiederholung mehr oder die nächste Stufe aus dem Katalog).
    // Eine neue Stufe ersetzt das Soll vollständig (nur die persönliche Last bleibt), ein Schritt ändert die Wiederholungen.
    if (b.angebot && angenommen[b.uebung_id] === true) {
      if (b.angebot_art === 'stufe') for (const k of Object.keys(soll)) if (k !== 'last_kg') delete soll[k]
      Object.assign(soll, angebotSoll(b))
    }
    await speichern('einheit_uebung', uuid7(), { einheit_id: id, reihenfolge: i, uebung_quelle: 'katalog', uebung_id: b.uebung_id, uebung_version: null, name: b.name.slice(0, 120), soll, notiz: null })
  }
  // Übernehmen oder bei der bisherigen Stufe bleiben (07 §2); ohne Wahl bleibt das Angebot offen (keine Ablehnung).
  const angebote = (d.angebote || []).map(a => { const { angenommen: _, ...rest } = a; return typeof angenommen[a.uebung_id] === 'boolean' ? { ...rest, angenommen: angenommen[a.uebung_id] } : rest })
  await aendern('entscheidung', e.id, { einheit_id: id, daten: { ...d, angebote } })
  if (navigator.onLine !== false) vorabLaden(d.einheit.uebungen.map(b => b.uebung_id)).catch(() => {})
  location.hash = '#einheit/' + id
  return true
}

/** Soll eines angenommenen Angebots; ältere Entscheidungen ohne angebot_soll: eine Wiederholung mehr (wdh_saetze). */
const angebotSoll = (b) => b.angebot_soll || { ...b.soll, wdh_saetze: b.angebot, saetze: b.angebot.length, wiederholungen: Math.max(...b.angebot) }

/** Bestätigte Auflagen ins Profil (auf dem Gerät, abgeglichen). */
async function auflagenBestaetigen(ich, kennungen) {
  let zeile = (await alle('profil')).find(r => r.id === ich.id)
  // Neues Gerät ohne Profilzeile: erst abgleichen, damit kein leeres Profil die Angaben auf dem Server überschreibt.
  if (!zeile) { await abgleichen().catch(() => {}); zeile = (await alle('profil')).find(r => r.id === ich.id) }
  const daten = { geburtsjahr: null, groesse_cm: null, erfahrung: null, bouldern: null, einschraenkungen: [], beschwerden: [], notiz: null, ...(zeile?.daten || {}) }
  daten.auflagen = [...new Set([...(daten.auflagen || []), ...kennungen])].sort()
  await speichern('profil', ich.id, daten)
}

/** Frage nach Auflagen, wenn Übungen nur deshalb fehlen (einmal je Profil; Texte aus dem Katalog). */
function AuflagenFrage({ fehlend, ich, neu, laeuft }) {
  const [texte, setTexte] = useState({})
  const [wahl, setWahl] = useState({})
  useEffect(() => { begriffeLesen().then(b => setTexte(b?.auflagen || {})).catch(() => {}) }, [])
  const liste = Object.entries(fehlend || {}).sort((a, b) => b[1] - a[1])
  if (!liste.length || !ich) return null
  const gewaehlt = liste.map(([k]) => k).filter(k => wahl[k])
  return <div class="unterkarte auflagen-frage">
    <h4>{t('coach.auflagen.titel')}</h4>
    <p class="leise">{t('coach.auflagen.text')}</p>
    {liste.map(([k, n]) => <label key={k} class="schalter"><input type="checkbox" data-auflage={k} checked={!!wahl[k]} onChange={ev => setWahl({ ...wahl, [k]: ev.currentTarget.checked })} />
      <span>{texte[k] || k} <span class="leise klein">({t('coach.auflagen.anzahl', { n })})</span></span></label>)}
    <button class="zweit" disabled={laeuft || !gewaehlt.length} onClick={async () => { await auflagenBestaetigen(ich, gewaehlt); neu({}) }}>{t('coach.auflagen.bestaetigen')}</button>
  </div>
}

function Verlauf({ v }) {
  if (!v) return null
  const tage = Math.floor(v.seit_h / 24), stunden = Math.round(v.seit_h % 24)
  return <p class="leise verlauf-abstand">{t('coach.verlauf.seit', { tage, stunden })}{' '}
    {v.letzte_exakt && t('coach.verlauf.exakt', { datum: zeitText(v.letzte_exakt.start), antwort: t('einheit.rm.' + v.letzte_exakt.antwort) })}{' '}
    {v.gruppe && t('coach.verlauf.gruppe', { n: v.gruppe.anzahl, bestaetigt: v.gruppe.bestaetigt, schwer: v.gruppe.zu_schwer, offen: v.gruppe.offen })}</p>
}

function VorschlagAnzeige({ e, neu, laeuft, ich }) {
  const d = e.daten.daten
  const [angenommen, setAngenommen] = useState({})
  const [startet, setStartet] = useState(false)
  const [veraltet, setVeraltet] = useState(() => abgelaufen(e))
  const offen = !e.daten.einheit_id && !e.daten.zurueckgezogen_am
  // Ein angenommener Schritt verlängert den Block; passt die Einheit dann nicht mehr in die Zeit, bleibt es bei der Vorgabe (08).
  const passtMit = (b) => !d.minuten || d.einheit.minuten - b.minuten + blockMinuten(angebotSoll(b)) <= d.minuten
  const starten = async () => {
    setStartet(true)
    try { if (!(await vorschlagStarten(e, angenommen))) setVeraltet(true) } finally { setStartet(false) }
  }
  return <section class="karte vorschlag" data-art={d.art}>
    <h3>{t('coach.art.' + d.art)}</h3>
    <p>{grundText(d.grund)}</p>
    {d.tag_grund && <p class="leise">{grundText(d.tag_grund)}</p>}
    {d.hinweise?.map((h, i) => <p key={i} class={'meldung ' + (h.schluessel === 'coach.hinweis.notruf' ? 'fehler' : 'hinweis-admin')}>{t(h.schluessel)}{h.schluessel === 'coach.hinweis.test' && <> <a href="#test">{t('coach.test_starten')}</a></>}</p>)}
    {d.offline && <p class="leise">{t('coach.offline_geplant')}</p>}
    {offen && d.rueckfrage && <Rueckfrage r={d.rueckfrage} neu={neu} laeuft={laeuft} />}
    {d.zwischen && <Zwischen z={d.zwischen} />}
    {d.anfrage?.heute?.notiz && <p class="leise heute-notiz">{t('alltag.anders.deine_angabe', { text: d.anfrage.heute.notiz })}</p>}
    {d.einheit && <>
      <p class="leise">{t('coach.dauer', { minuten: d.einheit.minuten, fix: d.einheit.fix })}</p>
      <ol class="liste kurz">{d.einheit.uebungen.map(b => <li key={b.uebung_id} class="unterkarte">
        <a href={'#uebung/' + b.uebung_id}><strong>{b.name}</strong></a>
        <div class="leise">{b.soll?.stufe && <><LastMarke stufe={b.soll.stufe} /> </>}{sollText({ ...b.soll, stufe: undefined })} · {t('coach.minuten_n', { n: b.minuten })} · {t('coach.blockart.' + b.art)}{b.ansicht === 'fehlt' ? ' · ' + t('coach.ansicht_fehlt') : ''}{b.auflagen?.some(a => a !== 'A-HILFE') ? ' · ' + t('coach.mit_auflage') : ''}</div>
        {b.auflagen?.includes('A-HILFE') && <div class="leise klein sicherheit-hilfe">{t('coach.hinweis_hilfe')}</div>}
        {b.zuletzt && <div class="leise klein">{t('alltag.zuletzt', { datum: datumText(b.zuletzt) })}</div>}
        {b.angebot && offen && <div class="angebot" role="group" aria-label={t('alltag.angebot.gruppe')} data-wahl={angenommen[b.uebung_id] === true ? 'uebernehmen' : angenommen[b.uebung_id] === false ? 'bleiben' : 'offen'}>
          <p>{b.angebot_art === 'stufe' ? t('coach.angebot_stufe', { stufe: t('training.stufe.' + b.angebot_soll.stufe), neu: sollText(b.angebot_soll) })
            : t('coach.angebot', { neu: b.angebot.join(' + '), alt: (b.vorgabe || []).join(' + ') })}{!passtMit(b) ? ' · ' + t('coach.angebot_zeit') : ''}</p>
          <p class="leise klein">{t('alltag.angebot.sicher')}</p>
          <div class="aktionen">
            <button class={angenommen[b.uebung_id] === true ? 'los klein' : 'zweit klein'} aria-pressed={angenommen[b.uebung_id] === true} disabled={!passtMit(b)}
              onClick={() => setAngenommen({ ...angenommen, [b.uebung_id]: angenommen[b.uebung_id] === true ? undefined : true })}>{angenommen[b.uebung_id] === true ? '✓ ' : ''}{t('alltag.angebot.uebernehmen')}</button>
            <button class={angenommen[b.uebung_id] === false ? 'los klein' : 'zweit klein'} aria-pressed={angenommen[b.uebung_id] === false}
              onClick={() => setAngenommen({ ...angenommen, [b.uebung_id]: angenommen[b.uebung_id] === false ? undefined : false })}>{angenommen[b.uebung_id] === false ? '✓ ' : ''}{t('alltag.angebot.bleiben')}</button>
          </div></div>}
        <Verlauf v={b.verlauf} />
      </li>)}</ol>
    </>}
    {offen && <AuflagenFrage fehlend={d.fehlende_auflagen} ich={ich} neu={neu} laeuft={laeuft} />}
    <details class="warum"><summary>{t('coach.warum')}</summary>
      <ul>
        <li>{grundText(d.grund)}</li>
        {d.ziel && <li>{t('coach.warum_ziel', { ziel: t('ziel.art.' + d.ziel.art) })}</li>}
        {d.einheit?.uebungen.map(b => <li key={b.uebung_id}>{b.name}: {t('coach.blockgrund.' + b.art)}{b.fortsetzung ? ' ' + t('coach.fortsetzung') : ''}</li>)}
        {Object.entries(d.ausgeschlossen || {}).filter(([k]) => k !== 'geraet').map(([k, v]) => <li key={k}>{t('coach.ausgeschlossen.' + k, { n: v.anzahl })}{v.beispiel?.bereich ? ' (' + grundText({ schluessel: 'coach.grund.bereich_frueh', werte: v.beispiel }) + ')' : ''}</li>)}
        <li class="leise">{t('coach.regelstand', { regel: d.regelversion, katalog: d.katalogstand || '–' })}</li>
      </ul>
    </details>
    <div class="aktionen">
      {d.art === 'VORSCHLAG' && offen && !veraltet && <button class="los" disabled={laeuft || startet} onClick={starten}>{t('coach.starten')}</button>}
      {d.art === 'VORSCHLAG' && offen && veraltet && <><p class="meldung hinweis-admin">{t('coach.veraltet')}</p>
        <button class="los" disabled={laeuft} onClick={() => neu({})}>{t('coach.vorschlagen')}</button></>}
      {d.art === 'ORT_ERFRAGEN' && <p class="leise">{t('coach.ort_waehlen')}</p>}
      {d.art === 'NEBENZIEL_ANBIETEN' && <button class="los" disabled={laeuft} onClick={() => neu({ ziel_id: d.nebenziel.id })}>{t('coach.nebenziel', { ziel: d.nebenziel.text || t('ziel.art.' + d.nebenziel.art) })}</button>}
      {d.art === 'BOULDERFREIHALTEN' && <button class="zweit" disabled={laeuft} onClick={() => neu({ heute: { ausnahme: 'training_heute' } })}>{t('coach.ausnahme')}</button>}
      {d.art === 'ZIEL_ERFRAGEN' && <a class="knopf los" href="#ziele">{t('coach.ziel_waehlen')}</a>}
      {e.daten.einheit_id && <a class="knopf zweit" href={'#einheit/' + e.daten.einheit_id}>{t('coach.zur_einheit')}</a>}
    </div>
  </section>
}

/** Startseite: Zeit, Ort, „Training vorschlagen“, „Heute gebouldert“ und der heutige Vorschlag. */
export function Coach({ ich }) {
  const entscheidungen = useZeilen('entscheidung')
  const sporttage = useZeilen('sporttag')
  const ix = useWert(indexLesen)
  const profil = useZeilen('profil')
  const einheiten = useZeilen('einheit')
  const alltag = useAlltag()
  const ws = useWunschstand(alltag?.z.wunsch)
  const [minuten, setMinutenRoh] = useState(() => { try { return Number(localStorage.getItem(MINUTEN)) || 25 } catch { return 25 } })
  const [minutenGesetzt, setMinutenGesetzt] = useState(false)
  const setMinuten = (m) => { setMinutenGesetzt(true); setMinutenRoh(m) }
  const [ort, setOrtRoh] = useState(() => { try { return localStorage.getItem('ks.coach.ort') || '' } catch { return '' } })
  const setOrt = (o) => { setOrtRoh(o); try { localStorage.setItem('ks.coach.ort', o) } catch {} }
  const [anders, setAnders] = useState({ muede: [], beschwerden: false, notiz: '' })
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState(null)
  const [ok, setOk] = useState(null)
  const [boulderOffen, setBoulderOffen] = useState(false)
  // Ein laufendes Zeitfenster begrenzt die angebotenen Minuten (04), solange die Person sie nicht selbst geändert hat.
  useEffect(() => { if (ws?.fenster && !minutenGesetzt && minuten > ws.fenster.rest) setMinutenRoh(Math.min(600, ws.fenster.rest)) }, [ws?.fenster?.rest])
  if (!entscheidungen || !sporttage || !profil || !einheiten || !alltag) return <p>{t('allgemein.laedt')}</p>
  const ohneBouldern = profil[0]?.daten.bouldern === false
  const laufend = einheiten.filter(x => !x.daten.beendet_am)
  // Mehrere Orte: der Ort gehört zur Anfrage (sonst mischt eine Einheit Keller und Garten); ein unbekannter gemerkter Ort zählt nicht.
  const orte = ix?.orte || []
  const ortWahl = orte.some(o => o.id === ort) ? ort : orte.length > 1 ? orte[0].id : ''
  const tag = heute()
  // Eine heute begonnene, offene Einheit hält „Training vorschlagen“ auf (01 Zeile 4): erst sie fortsetzen oder beenden.
  const laeuftHeute = laufend.filter(x => lokal(x.daten.begonnen_am, zone()).datum === tag)
  const letzte = entscheidungen.filter(x => lokal(x.daten.zeit, zone()).datum === tag && !x.daten.zurueckgezogen_am).sort((a, b) => (a.daten.zeit < b.daten.zeit ? 1 : -1))[0]
  const boulderHeute = sporttage.find(s => s.daten.art === 'bouldern' && s.daten.datum === tag && s.daten.status === 'stattgefunden')
  const frei = alltag.heute.frei
  const geraeteHeute = (ix?.heute_geraete?.geraete || []).filter(g => !ortWahl || g.ort_id === ortWahl)
  async function neu(extra = {}) {
    setFehler(null); setOk(null); setLaeuft(true)
    try {
      // Nur selbst eingegebene Minuten merken, nicht die aus einem Zeitfenster gekürzten (sie gelten nur heute).
      if (minutenGesetzt) localStorage.setItem(MINUTEN, String(minuten))
      const heuteAngaben = { ...(anders.muede.length ? { muede: anders.muede } : {}), ...(anders.beschwerden ? { akute_beschwerden: true } : {}), ...(anders.notiz.trim() ? { notiz: anders.notiz.trim().slice(0, 300) } : {}) }
      const e = await vorschlagHolen({ aktion: 'vorschlag', minuten, ort_id: ortWahl || null, ...extra, heute: { ...heuteAngaben, ...(extra.heute || {}) } })
      // Der Testhinweis erscheint einmal; mit dieser Anzeige gilt er als gezeigt.
      // Die Rückfrage zu einem ungeklärten Bouldertag kommt einmal (01 Zeile 6); ohne Antwort bleibt der Termin vorsichtig offen.
      const rf = e.daten.daten?.rueckfrage
      if (rf && !(await alle('coach_zustand')).some(x => x.daten.schluessel === 'rueckfrage:' + rf.sporttag_id)) await zustandSchreiben('rueckfrage:' + rf.sporttag_id, { gezeigt: jetztIso() })
      if (e.daten.daten?.hinweise?.some(h => h.schluessel === 'coach.hinweis.test')) {
        const z = (await alle('coach_zustand')).find(x => x.daten.schluessel === 'test_hinweis')
        await speichern('coach_zustand', z?.id || uuid7(), { schluessel: 'test_hinweis', daten: { gezeigt: jetztIso() } })
      }
    } catch (e) { setFehler(e) } finally { setLaeuft(false) }
  }
  async function boulderMelden() {
    setFehler(null); setOk(null)
    // Erneuter Tipp öffnet denselben Eintrag (04): Endzeit, Intensität, Rückgängig.
    if (boulderHeute) return setBoulderOffen(!boulderOffen)
    try { await boulderMeldenRoh() } catch (e) { setFehler(e) }
  }
  async function boulderMeldenRoh() {
    const z = await zeilenLesen()
    const r = heuteGebouldert(z.sporttag.map(s => ({ id: s.id, ...s.daten })), { jetzt: jetztIso(), zone: zone() })
    if (r.aktion === 'unveraendert') return setOk(t('coach.gebouldert_schon'))
    const { id, ...daten } = r.daten
    await speichern('sporttag', r.id || uuid7(), { art: daten.art, name: daten.name ?? null, datum: daten.datum, beginn: daten.beginn ?? null, ende: daten.ende ?? null, status: daten.status, intensitaet: daten.intensitaet ?? null, gemeldet_am: daten.gemeldet_am, notiz: daten.notiz ?? null, bereiche: daten.bereiche ?? [] })
    const f = boulderMeldungFolgen({ entscheidungen: z.entscheidung.map(x => ({ id: x.id, ...x.daten })), einheiten: verlaufAusZeilen(z), jetzt: jetztIso(), zone: zone() })
    for (const eid of f.zurueckziehen) await aendern('entscheidung', eid, { zurueckgezogen_am: jetztIso() })
    setOk(f.pausieren.length ? t('coach.gebouldert_pause', { n: f.erhalten }) : t('coach.gebouldert_ok'))
  }
  return <>
    <section class="karte coach">
      <h2>{t('coach.titel')}</h2>
      {laeuftHeute.length > 0 && <div class="unterkarte laufende-einheit">
        <p><strong>{t('alltag.laufend.titel')}</strong> {t('alltag.laufend.text')}</p>
        {laeuftHeute.map(x => <a key={x.id} class="knopf los" href={'#einheit/' + x.id}>{t('coach.zur_laufenden')}</a>)}
      </div>}
      {/* „Heute frei“: gesetzt oben als Hinweis, sonst als Knopf bei den übrigen Knöpfen unten */}
      {frei && <HeuteFrei frei={frei} offen={null} />}
      {!frei && <>
        <div class="raster klein">
          <Feld label={t('coach.minuten')} type="number" inputmode="numeric" min="0" max="600" value={minuten} onInput={e => setMinuten(Math.max(0, Math.min(600, Math.round(Number(e.currentTarget.value) || 0))))} />
          {ix?.orte?.length > 1 && <label class="feld"><span>{t('uebungen.ort')}</span>
            <select value={ortWahl} onChange={e => setOrt(e.currentTarget.value)}>{ix.orte.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
        </div>
        <Wunschzeile ws={ws} setMinuten={setMinuten} />
        <HeuteAnders wert={anders} setzen={setAnders} geraete={geraeteHeute} heuteGeraete={alltag.heute.geraete} />
      </>}
      <div class="aktionen">
        {!frei && <button class="los" onClick={() => neu()} disabled={laeuft || laeuftHeute.length > 0}>{laeuft ? t('allgemein.laedt') : t('coach.vorschlagen')}</button>}
        {!ohneBouldern && <button class="zweit" onClick={boulderMelden} aria-expanded={boulderHeute ? boulderOffen : undefined}>{boulderHeute ? t('coach.gebouldert_erfasst') + ' · ' + t('alltag.boulder.bearbeiten') : t('coach.gebouldert')}</button>}
        {!frei && <HeuteFrei frei={false} offen={letzte && !letzte.daten.einheit_id ? letzte.id : null} />}
      </div>
      {boulderHeute && boulderOffen && <BoulderBearbeiten key={boulderHeute.id + ':' + boulderHeute.version} s={boulderHeute} schliessen={() => setBoulderOffen(false)} />}
      <Meldung fehler={fehler} ok={ok} />
      {ok && laufend.length > 0 && laeuftHeute.length === 0 && laufend.map(x => <a key={x.id} class="knopf zweit" href={'#einheit/' + x.id}>{t('coach.zur_laufenden')}</a>)}
      {/* Tageskarte: Berge, Sonne und Route aus dem Konzept (CI, Illustration) */}
      <svg class="berge" viewBox="0 0 530 240" aria-hidden="true"><circle cx="372" cy="90" r="63" fill="#F3B666" /><path fill="#9ABFA6" d="M0 240L172 116 211 137 280 60 372 148 530 72V240" /><path fill="#679B84" d="M100 240L280 60 263 125 312 153 423 80 530 158V240" /><path fill="#337761" d="M45 240L208 170 277 188 382 119 407 134 530 22V240" /><path fill="#164A41" d="M165 240L317 192 381 205 530 105V240" /><path d="M240 240Q262 226 326 207T362 170T415 142T453 113L486 85" fill="none" stroke="#F6DEB1" stroke-width="2.5" stroke-dasharray="6 6" /><circle cx="486" cy="85" r="6" fill="#FFE4A3" /></svg>
    </section>
    {/* Eine laufende Einheit von heute sperrt auch Start und Knöpfe im Vorschlag (01 Zeile 4). */}
    {letzte && <VorschlagAnzeige key={letzte.id + ':' + letzte.version} e={letzte} neu={neu} laeuft={laeuft || laeuftHeute.length > 0} ich={ich} />}
    <RueckblickSieben />
  </>
}

/** Endzeit eines vergangenen Eintrags nachtragen (04, 05: genauer als der Tipp oder der Folgetag; freiwillig). */
function EndeFeld({ s }) {
  const [w, setW] = useState(s.daten.ende ? new Date(s.daten.ende).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '')
  const sichern = () => {
    if (!/^\d{2}:\d{2}$/.test(w)) return
    const [h, m] = w.split(':').map(Number)
    const zeit = new Date(lokalZuZeit(s.daten.datum, zone(), h, m))
    if (zeit.getTime() > Date.now() || (s.daten.beginn && zeit < new Date(s.daten.beginn))) return
    aendern('sporttag', s.id, { ende: zeit.toISOString() })
  }
  return <input type="time" class="klein" aria-label={t('alltag.boulder.ende')} value={w} onInput={e => setW(e.currentTarget.value)} onBlur={sichern} />
}

/** Ziele mit Rang, eigene Sporttage (Voreinstellung Bouldern), Wiedereinstieg nach einer Pause, Tests. */
export function Ziele() {
  const ziele = useZeilen('ziel')
  const sporttage = useZeilen('sporttag')
  const zustand = useZeilen('coach_zustand')
  const begriffe = useWert(begriffeLesen)
  const alltag = useAlltag()
  const [neu, setNeu] = useState({ art: 'kraft', text: '', fokus: '', beobachtung: '', ausgangswert: '' })
  const [termin, setTermin] = useState({ datum: '', art: 'bouldern', uhr: '', name: '', intensitaet: '', bereiche: [], erledigt: false })
  const [ok, setOk] = useState(null)
  // Je Ziel ein offenes Feld: 'bearbeiten', 'erreicht' oder 'klappt'; nach dem Abschluss des Hauptziels die Wahl des neuen.
  const [offenZiel, setOffenZiel] = useState({})
  const [neuesHaupt, setNeuesHaupt] = useState(false)
  if (!ziele || !sporttage || !zustand || !alltag) return <p>{t('allgemein.laedt')}</p>
  const aktiv = ziele.filter(z => z.daten.aktiv).sort((a, b) => a.daten.rang - b.daten.rang)
  // Abgeschlossene Ziele sind nicht pausiert; sie stehen bei den erreichten.
  const pausiert = ziele.filter(z => !z.daten.aktiv && !z.daten.abschluss)
  const zielOffen = (id, w) => setOffenZiel({ ...offenZiel, [id]: w })
  // Einzelne Felder auf dem Stand des Geräts ändern (aendern), nicht mit dem Stand der Seite überschreiben
  const rangSetzen = async (liste) => { for (const [i, z] of liste.entries()) if (z.daten.rang !== i + 1) await aendern('ziel', z.id, { rang: i + 1 }) }
  const schieben = (i, r) => { const l = [...aktiv]; const [x] = l.splice(i, 1); l.splice(i + r, 0, x); rangSetzen(l) }
  const muskeln = begriffe?.muskeln || {}
  async function zielAnlegen(ev) {
    ev.preventDefault()
    const fokus = neu.fokus ? [neu.fokus] : []
    await speichern('ziel', uuid7(), { art: neu.art, text: neu.text.trim() || null, beobachtung: neu.beobachtung.trim() || null, fokus, rang: aktiv.length + 1, aktiv: true, abschluss: null,
      ausgangswert: neu.ausgangswert.trim() || null, erfolge: [], vorbereitung_ab: null })
    setNeu({ art: 'kraft', text: '', fokus: '', beobachtung: '', ausgangswert: '' })
  }
  async function terminAnlegen(ev) {
    ev.preventDefault()
    if (!termin.datum) return
    const beginn = termin.uhr ? new Date(termin.datum + 'T' + termin.uhr).toISOString() : null
    // Vergangene Tage und ausdrücklich erledigte Einträge zählen als stattgefunden (05 §3: Fremdeintrag mit Tag und Intensität).
    // Bouldern heute als erledigt nur über „Heute gebouldert“ (zieht den offenen Vorschlag zurück, keine Doppelung).
    const erledigt = termin.datum < tag || (termin.datum === tag && termin.erledigt && termin.art === 'andere')
    const andere = termin.art === 'andere'
    await speichern('sporttag', uuid7(), { art: termin.art, name: andere ? termin.name.trim().slice(0, 80) || null : null, datum: termin.datum, beginn, ende: null,
      status: erledigt ? 'stattgefunden' : 'geplant', intensitaet: termin.intensitaet || null, gemeldet_am: erledigt && termin.datum === tag ? jetztIso() : null, notiz: null,
      bereiche: andere ? termin.bereiche : [] })
    setTermin({ ...termin, datum: '', uhr: '', name: '', intensitaet: '', bereiche: [], erledigt: false })
  }
  const tag = heute()
  const kommend = sporttage.filter(s => s.daten.datum >= tag).sort((a, b) => (a.daten.datum < b.daten.datum ? -1 : 1))
  const vergangen = sporttage.filter(s => s.daten.datum < tag).sort((a, b) => (a.daten.datum < b.daten.datum ? 1 : -1)).slice(0, 10)
  const abschnitt = zustand.find(z => z.daten.schluessel === 'abschnitt')
  const zusatz = [...new Set(aktiv.flatMap(z => ZUSATZTESTS[z.daten.art] || []))]
  return <>
    <section class="karte">
      <h2>{t('ziele.titel')}</h2>
      <p class="leise">{t('ziele.hinweis')}</p>
      <ol class="liste kurz">{aktiv.map((z, i) => <li key={z.id} class={'unterkarte ziel' + (i === 0 ? ' haupt' : '')} data-ziel={z.id}>
        <strong>{i === 0 ? t('ziele.haupt') : t('ziele.neben', { n: i })}: {t('ziel.art.' + z.daten.art)}</strong>{z.daten.text && <span> · {z.daten.text}</span>}
        {z.daten.fokus?.length > 0 && <> <MuskelMarken liste={z.daten.fokus} namen={muskeln} /></>}
        {(z.daten.beobachtung || z.daten.ausgangswert) && <div class="leise klein">{z.daten.beobachtung ? t('alltag.ziel.kriterium_kurz', { text: z.daten.beobachtung }) : ''}{z.daten.beobachtung && z.daten.ausgangswert ? ' · ' : ''}{z.daten.ausgangswert ? t('alltag.ziel.ausgangswert_kurz', { text: z.daten.ausgangswert }) : ''}</div>}
        {(z.daten.erfolge || []).length > 0 && <div class="leise klein">{t('alltag.ziel.zuletzt_erreicht', { datum: new Date(z.daten.erfolge.at(-1).am).toLocaleDateString('de-DE') })}</div>}
        {z.daten.vorbereitung_ab && <div class="leise klein">{t('alltag.ziel.andere_vorbereitung_seit', { datum: new Date(z.daten.vorbereitung_ab).toLocaleDateString('de-DE') })}</div>}
        <div class="aktionen">
          <button class="zweit klein" disabled={i === 0} onClick={() => schieben(i, -1)} aria-label={t('vorlage.hoch')}>↑</button>
          <button class="zweit klein" disabled={i === aktiv.length - 1} onClick={() => schieben(i, 1)} aria-label={t('vorlage.runter')}>↓</button>
          <button class="zweit klein" onClick={async () => { await aendern('ziel', z.id, { aktiv: false }); await rangSetzen(aktiv.filter(x => x.id !== z.id)) }}>{t('ziele.pausieren')}</button>
          <button class="zweit klein" aria-expanded={offenZiel[z.id] === 'bearbeiten'} onClick={() => zielOffen(z.id, offenZiel[z.id] === 'bearbeiten' ? null : 'bearbeiten')}>{t('alltag.ziel.bearbeiten')}</button>
          <button class="zweit klein" aria-expanded={offenZiel[z.id] === 'erreicht'} onClick={() => zielOffen(z.id, offenZiel[z.id] === 'erreicht' ? null : 'erreicht')}>{t('alltag.ziel.erreicht')}</button>
          <button class="zweit klein" aria-expanded={offenZiel[z.id] === 'klappt'} onClick={() => zielOffen(z.id, offenZiel[z.id] === 'klappt' ? null : 'klappt')}>{t('alltag.ziel.klappt_nicht')}</button>
        </div>
        {offenZiel[z.id] === 'bearbeiten' && <ZielBearbeiten z={z} muskeln={muskeln} fertig={() => zielOffen(z.id, null)} />}
        {offenZiel[z.id] === 'erreicht' && <ZielErreicht z={z} istHaupt={i === 0} abbrechen={() => zielOffen(z.id, null)} fertig={async (hauptAbgeschlossen) => {
          zielOffen(z.id, null)
          if (hauptAbgeschlossen) { await rangSetzen(aktiv.filter(x => x.id !== z.id)); setNeuesHaupt(true) }
        }} />}
        {offenZiel[z.id] === 'klappt' && <ZielKlapptNicht z={z} bearbeiten={() => zielOffen(z.id, 'bearbeiten')} schliessen={() => setOffenZiel(o => (o[z.id] === 'klappt' ? { ...o, [z.id]: null } : o))} />}
      </li>)}</ol>
      {neuesHaupt && <NeuesHauptziel aktiv={aktiv} schliessen={() => setNeuesHaupt(false)} setzen={(z) => rangSetzen([z, ...aktiv.filter(x => x.id !== z.id)])} />}
      <ErreichteZiele ziele={ziele} />
      {!aktiv.length && <p>{t('ziele.keins')}</p>}
      {pausiert.length > 0 && <details><summary>{t('ziele.pausiert', { n: pausiert.length })}</summary>
        <ul class="liste">{pausiert.map(z => <li key={z.id} class="eintrag"><span class="eintrag-text">{t('ziel.art.' + z.daten.art)}{z.daten.text ? ' · ' + z.daten.text : ''}</span>
          <span class="eintrag-knoepfe"><button class="zweit klein" onClick={() => aendern('ziel', z.id, { aktiv: true, rang: aktiv.length + 1 })}>{t('ziele.fortsetzen')}</button>
          <button class="entfernen klein" onClick={() => confirm(t('ziele.loeschen_frage')) && speichern('ziel', z.id, null, { loeschen: true })}>{t('ziele.loeschen')}</button></span></li>)}</ul></details>}
      <form class="raster" onSubmit={zielAnlegen}>
        <label class="feld"><span>{t('ziele.art')}</span><select value={neu.art} onChange={e => setNeu({ ...neu, art: e.currentTarget.value })}>{ZIELARTEN.map(a => <option key={a} value={a}>{t('ziel.art.' + a)}</option>)}</select></label>
        <Feld label={t('ziele.text')} value={neu.text} maxLength={500} onInput={e => setNeu({ ...neu, text: e.currentTarget.value })} placeholder={t('ziele.text_platz')} />
        <Feld label={t('alltag.ziel.kriterium')} value={neu.beobachtung} maxLength={500} onInput={e => setNeu({ ...neu, beobachtung: e.currentTarget.value })} placeholder={t('alltag.ziel.kriterium_platz')} />
        <Feld label={t('alltag.ziel.ausgangswert')} value={neu.ausgangswert} maxLength={500} onInput={e => setNeu({ ...neu, ausgangswert: e.currentTarget.value })} placeholder={t('alltag.ziel.ausgangswert_platz')} />
        {['kraft', 'schwaeche', 'eigenes'].includes(neu.art) && <label class="feld"><span>{t('ziele.fokus')}</span>
          <select value={neu.fokus} onChange={e => setNeu({ ...neu, fokus: e.currentTarget.value })}><option value="">{t('ziele.fokus_keiner')}</option>
            {Object.entries(muskeln).sort((a, b) => a[1].localeCompare(b[1], 'de')).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
        <button class="los">{t('ziele.anlegen')}</button>
      </form>
    </section>
    <section class="karte">
      <h2>{t('sporttage.titel')}</h2>
      <p class="leise">{t('sporttage.hinweis')}</p>
      <ul class="liste kurz">{kommend.map(s => <li key={s.id} class="eintrag">
        <span class="eintrag-text"><strong>{datumText(s.daten.datum)}</strong> · {s.daten.art === 'andere' && s.daten.name ? s.daten.name : t('sporttage.art.' + s.daten.art)}{s.daten.beginn ? ' · ' + new Date(s.daten.beginn).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : ''} · {t('sporttage.status.' + s.daten.status)}</span>
        <span class="eintrag-knoepfe">{s.daten.status === 'geplant' && <button class="zweit klein" onClick={() => aendern('sporttag', s.id, { status: 'ausgefallen' })}>{t('sporttage.absagen')}</button>}
        <button class="entfernen klein" onClick={() => speichern('sporttag', s.id, null, { loeschen: true })} aria-label={t('sporttage.loeschen')}>×</button></span></li>)}</ul>
      {!kommend.length && <p class="leise">{t('sporttage.keine')}</p>}
      <form class="raster" onSubmit={terminAnlegen}>
        <Feld label={t('sporttage.datum')} type="date" value={termin.datum} onInput={e => setTermin({ ...termin, datum: e.currentTarget.value })} required />
        <Feld label={t('sporttage.uhr')} type="time" value={termin.uhr} onInput={e => setTermin({ ...termin, uhr: e.currentTarget.value })} />
        <label class="feld"><span>{t('sporttage.art_feld')}</span><select value={termin.art} onChange={e => setTermin({ ...termin, art: e.currentTarget.value })}>
          <option value="bouldern">{t('sporttage.art.bouldern')}</option><option value="andere">{t('sporttage.art.andere')}</option></select></label>
        {termin.art === 'andere' && <Feld label={t('alltag.sport.name')} value={termin.name} maxLength={80} onInput={e => setTermin({ ...termin, name: e.currentTarget.value })} placeholder={t('alltag.sport.name_platz')} />}
        <label class="feld"><span>{t('sporttage.intensitaet')}</span><select value={termin.intensitaet} onChange={e => setTermin({ ...termin, intensitaet: e.currentTarget.value })}>
          <option value="">{t('sporttage.intensitaet_offen')}</option><option value="leicht">{t('sporttage.int.leicht')}</option><option value="regulaer">{t('sporttage.int.regulaer')}</option><option value="sehr_fordernd">{t('sporttage.int.sehr_fordernd')}</option></select></label>
        {termin.art === 'andere' && <fieldset class="bereiche-wahl"><legend class="leise klein">{t('alltag.sport.bereiche')}</legend>
          {['finger_griff', 'zug', 'schulter', 'druck', 'beine', 'rumpf'].map(b => <label key={b} class="schalter"><input type="checkbox" data-sport-bereich={b} checked={termin.bereiche.includes(b)}
            onChange={e => setTermin({ ...termin, bereiche: e.currentTarget.checked ? [...termin.bereiche, b] : termin.bereiche.filter(x => x !== b) })} /><Punkt gruppe={bereichGruppe(b)} /><span>{t('coach.bereich.' + b)}</span></label>)}
          <p class="leise klein">{t('alltag.sport.bereiche_hinweis')}</p></fieldset>}
        {termin.datum === tag && termin.art === 'bouldern' && <p class="leise klein">{t('alltag.sport.bouldern_heute')}</p>}
        {termin.datum === tag && termin.art === 'andere' && <label class="schalter"><input type="checkbox" checked={termin.erledigt} onChange={e => setTermin({ ...termin, erledigt: e.currentTarget.checked })} /><span>{t('alltag.sport.erledigt')}</span></label>}
        {termin.datum && termin.datum < tag && <p class="leise klein">{t('alltag.sport.vergangen')}</p>}
        <button class="los">{t('sporttage.anlegen')}</button>
      </form>
      {vergangen.length > 0 && <details><summary>{t('sporttage.vergangen')}</summary><ul class="liste">{vergangen.map(s => <li key={s.id} class="eintrag"><span class="eintrag-text">{datumText(s.daten.datum)} · {s.daten.art === 'andere' && s.daten.name ? s.daten.name : t('sporttage.art.' + s.daten.art)} · {t('sporttage.status.' + s.daten.status)}</span>
        <span class="eintrag-knoepfe">{s.daten.status === 'stattgefunden' && <EndeFeld s={s} />}
        {s.daten.status === 'stattgefunden' && <select aria-label={t('sporttage.intensitaet')} value={s.daten.intensitaet || ''} onChange={e => aendern('sporttag', s.id, { intensitaet: e.currentTarget.value || null })}>
          <option value="">{t('sporttage.intensitaet_offen')}</option><option value="leicht">{t('sporttage.int.leicht')}</option><option value="regulaer">{t('sporttage.int.regulaer')}</option><option value="sehr_fordernd">{t('sporttage.int.sehr_fordernd')}</option></select>}
        {s.daten.status === 'geplant' && <><button class="zweit klein" onClick={() => aendern('sporttag', s.id, { status: 'stattgefunden' })}>{t('sporttage.war')}</button>
          <button class="zweit klein" onClick={() => aendern('sporttag', s.id, { status: 'ausgefallen' })}>{t('sporttage.war_nicht')}</button></>}</span></li>)}</ul></details>}
    </section>
    <WunschBearbeiten wunsch={alltag.z.wunsch} />
    <Abstaende zustand={alltag.z} />
    <Neubewertung zustand={alltag.z} />
    <section class="karte">
      <h2>{t('ziele.tests')}</h2>
      <p class="leise">{t('ziele.tests_hinweis', { minuten: GRUNDTEST_MINUTEN })}</p>
      <a class="knopf los" href="#test">{t('coach.test_starten')}</a>
      {zusatz.length > 0 && <p class="leise">{t('ziele.zusatz', { liste: zusatz.join(', ') })}</p>}
      <h3>{t('ziele.pause_titel')}</h3>
      <p class="leise">{abschnitt?.daten.daten.ab ? t('ziele.pause_seit', { datum: zeitText(abschnitt.daten.daten.ab) }) : t('ziele.pause_text')}</p>
      <button class="zweit" onClick={async () => { await speichern('coach_zustand', abschnitt?.id || uuid7(), { schluessel: 'abschnitt', daten: { ab: jetztIso() } }); setOk(t('ziele.pause_ok')) }}>{t('ziele.pause_knopf')}</button>
      <Meldung ok={ok} />
    </section>
  </>
}
