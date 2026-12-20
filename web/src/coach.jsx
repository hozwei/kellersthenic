// Coach in der App (Fachkonzept 1.7): „Training vorschlagen“ (mit Netz im Server geplant, ohne Netz mit demselben Code auf
// dem Gerät), Start als Einheit mit Quelle „coach“, „Heute gebouldert“, „Warum diese Einheit?“, Verlauf bei ähnlichem Abstand,
// Ziele und Sporttage, Grundtest. Alle Daten liegen zuerst auf dem Gerät und werden abgeglichen.
import { useEffect, useRef, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Feld, Meldung } from './teile.jsx'
import { ablegen, aendern, alle, korb, speichern, uuid7 } from './speicher.js'
import { indexLesen, uebersichtLesen, vorabLaden, begriffeLesen } from './offline.js'
import { sollText, useWert, useZeilen } from './training.jsx'
import { abgleichen } from './abgleich.js'
import { alleEigenen } from './eigene-daten.js'
import {
  ZIELARTEN, ZUSATZTESTS, GRUNDTEST, GRUNDTEST_MINUTEN, blockMinuten, boulderMeldungFolgen, eingabeAusZeilen, entscheide, heuteGebouldert, lokal,
  verlaufAusZeilen, vergleich, seitenunterschied
} from '../../gemeinsam/coach/index.js'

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
async function lokalPlanen(anfrage) {
  const [z, u, ix] = await Promise.all([zeilenLesen(), uebersichtLesen(), indexLesen()])
  if (!u || !ix) return null
  const verfuegbar = anfrage.ort_id && ix.verfuegbar_je_ort?.[anfrage.ort_id] ? ix.verfuegbar_je_ort[anfrage.ort_id] : ix.verfuegbar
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
  for (const [i, b] of d.einheit.uebungen.entries()) {
    const soll = { ...b.soll }
    // Angenommener Schritt: das vollständige Soll des Angebots (eine Wiederholung mehr oder die nächste Stufe aus dem Katalog).
    // Eine neue Stufe ersetzt das Soll vollständig (nur die persönliche Last bleibt), ein Schritt ändert die Wiederholungen.
    if (b.angebot && angenommen[b.uebung_id]) {
      if (b.angebot_art === 'stufe') for (const k of Object.keys(soll)) if (k !== 'last_kg') delete soll[k]
      Object.assign(soll, angebotSoll(b))
    }
    await speichern('einheit_uebung', uuid7(), { einheit_id: id, reihenfolge: i, uebung_quelle: 'katalog', uebung_id: b.uebung_id, uebung_version: null, name: b.name.slice(0, 120), soll, notiz: null })
  }
  const angebote = (d.angebote || []).map(a => ({ ...a, angenommen: !!angenommen[a.uebung_id] }))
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
    {d.einheit && <>
      <p class="leise">{t('coach.dauer', { minuten: d.einheit.minuten, fix: d.einheit.fix })}</p>
      <ol class="liste kurz">{d.einheit.uebungen.map(b => <li key={b.uebung_id} class="unterkarte">
        <a href={'#uebung/' + b.uebung_id}><strong>{b.name}</strong></a>
        <div class="leise">{sollText(b.soll)} · {t('coach.minuten_n', { n: b.minuten })} · {t('coach.blockart.' + b.art)}{b.ansicht === 'fehlt' ? ' · ' + t('coach.ansicht_fehlt') : ''}{b.auflagen?.length ? ' · ' + t('coach.mit_auflage') : ''}</div>
        {b.angebot && offen && <label class="schalter"><input type="checkbox" disabled={!passtMit(b)} checked={!!angenommen[b.uebung_id]} onChange={ev => setAngenommen({ ...angenommen, [b.uebung_id]: ev.currentTarget.checked })} />
          <span>{b.angebot_art === 'stufe' ? t('coach.angebot_stufe', { stufe: t('training.stufe.' + b.angebot_soll.stufe), neu: sollText(b.angebot_soll) })
            : t('coach.angebot', { neu: b.angebot.join(' + '), alt: (b.vorgabe || []).join(' + ') })}{!passtMit(b) ? ' · ' + t('coach.angebot_zeit') : ''}</span></label>}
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
  const [minuten, setMinuten] = useState(() => { try { return Number(localStorage.getItem(MINUTEN)) || 25 } catch { return 25 } })
  const [ort, setOrtRoh] = useState(() => { try { return localStorage.getItem('ks.coach.ort') || '' } catch { return '' } })
  const setOrt = (o) => { setOrtRoh(o); try { localStorage.setItem('ks.coach.ort', o) } catch {} }
  const [muede, setMuede] = useState(false)
  const [beschwerden, setBeschwerden] = useState(false)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState(null)
  const [ok, setOk] = useState(null)
  if (!entscheidungen || !sporttage || !profil || !einheiten) return <p>{t('allgemein.laedt')}</p>
  const ohneBouldern = profil[0]?.daten.bouldern === false
  const laufend = einheiten.filter(x => !x.daten.beendet_am)
  // Mehrere Orte: der Ort gehört zur Anfrage (sonst mischt eine Einheit Keller und Garten); ein unbekannter gemerkter Ort zählt nicht.
  const orte = ix?.orte || []
  const ortWahl = orte.some(o => o.id === ort) ? ort : orte.length > 1 ? orte[0].id : ''
  const tag = heute()
  const letzte = entscheidungen.filter(x => lokal(x.daten.zeit, zone()).datum === tag && !x.daten.zurueckgezogen_am).sort((a, b) => (a.daten.zeit < b.daten.zeit ? 1 : -1))[0]
  const gebouldert = sporttage.some(s => s.daten.art === 'bouldern' && s.daten.datum === tag && s.daten.status === 'stattgefunden')
  async function neu(extra = {}) {
    setFehler(null); setOk(null); setLaeuft(true)
    try {
      localStorage.setItem(MINUTEN, String(minuten))
      const e = await vorschlagHolen({ aktion: 'vorschlag', minuten, ort_id: ortWahl || null, ...extra, heute: { ...(muede ? { muede: ['allgemein'] } : {}), ...(beschwerden ? { akute_beschwerden: true } : {}), ...(extra.heute || {}) } })
      // Der Testhinweis erscheint einmal; mit dieser Anzeige gilt er als gezeigt.
      if (e.daten.daten?.hinweise?.some(h => h.schluessel === 'coach.hinweis.test')) {
        const z = (await alle('coach_zustand')).find(x => x.daten.schluessel === 'test_hinweis')
        await speichern('coach_zustand', z?.id || uuid7(), { schluessel: 'test_hinweis', daten: { gezeigt: jetztIso() } })
      }
    } catch (e) { setFehler(e) } finally { setLaeuft(false) }
  }
  async function boulderMelden() {
    setFehler(null); setOk(null)
    try { await boulderMeldenRoh() } catch (e) { setFehler(e) }
  }
  async function boulderMeldenRoh() {
    const z = await zeilenLesen()
    const r = heuteGebouldert(z.sporttag.map(s => ({ id: s.id, ...s.daten })), { jetzt: jetztIso(), zone: zone() })
    if (r.aktion === 'unveraendert') return setOk(t('coach.gebouldert_schon'))
    const { id, ...daten } = r.daten
    await speichern('sporttag', r.id || uuid7(), { art: daten.art, name: daten.name ?? null, datum: daten.datum, beginn: daten.beginn ?? null, ende: daten.ende ?? null, status: daten.status, intensitaet: daten.intensitaet ?? null, gemeldet_am: daten.gemeldet_am, notiz: daten.notiz ?? null })
    const f = boulderMeldungFolgen({ entscheidungen: z.entscheidung.map(x => ({ id: x.id, ...x.daten })), einheiten: verlaufAusZeilen(z), jetzt: jetztIso(), zone: zone() })
    for (const eid of f.zurueckziehen) await aendern('entscheidung', eid, { zurueckgezogen_am: jetztIso() })
    setOk(f.pausieren.length ? t('coach.gebouldert_pause', { n: f.erhalten }) : t('coach.gebouldert_ok'))
  }
  return <>
    <section class="karte coach">
      <h2>{t('coach.titel')}</h2>
      <div class="raster klein">
        <Feld label={t('coach.minuten')} type="number" inputmode="numeric" min="0" max="600" value={minuten} onInput={e => setMinuten(Math.max(0, Math.min(600, Math.round(Number(e.currentTarget.value) || 0))))} />
        {ix?.orte?.length > 1 && <label class="feld"><span>{t('uebungen.ort')}</span>
          <select value={ortWahl} onChange={e => setOrt(e.currentTarget.value)}>{ix.orte.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
      </div>
      <label class="schalter"><input type="checkbox" checked={muede} onChange={e => setMuede(e.currentTarget.checked)} /><span>{t('coach.muede')}</span></label>
      <label class="schalter"><input type="checkbox" checked={beschwerden} onChange={e => setBeschwerden(e.currentTarget.checked)} /><span>{t('coach.beschwerden')}</span></label>
      <div class="aktionen">
        <button class="los" onClick={() => neu()} disabled={laeuft}>{laeuft ? t('allgemein.laedt') : t('coach.vorschlagen')}</button>
        {!ohneBouldern && <button class="zweit" onClick={boulderMelden} disabled={gebouldert}>{gebouldert ? t('coach.gebouldert_erfasst') : t('coach.gebouldert')}</button>}
      </div>
      <Meldung fehler={fehler} ok={ok} />
      {ok && laufend.length > 0 && laufend.map(x => <a key={x.id} class="knopf zweit" href={'#einheit/' + x.id}>{t('coach.zur_laufenden')}</a>)}
    </section>
    {letzte && <VorschlagAnzeige key={letzte.id + ':' + letzte.version} e={letzte} neu={neu} laeuft={laeuft} ich={ich} />}
  </>
}

/** Ziele mit Rang, eigene Sporttage (Voreinstellung Bouldern), Wiedereinstieg nach einer Pause, Tests. */
export function Ziele() {
  const ziele = useZeilen('ziel')
  const sporttage = useZeilen('sporttag')
  const zustand = useZeilen('coach_zustand')
  const begriffe = useWert(begriffeLesen)
  const [neu, setNeu] = useState({ art: 'kraft', text: '', fokus: '' })
  const [termin, setTermin] = useState({ datum: '', art: 'bouldern', uhr: '' })
  const [ok, setOk] = useState(null)
  if (!ziele || !sporttage || !zustand) return <p>{t('allgemein.laedt')}</p>
  const aktiv = ziele.filter(z => z.daten.aktiv).sort((a, b) => a.daten.rang - b.daten.rang)
  const pausiert = ziele.filter(z => !z.daten.aktiv)
  // Einzelne Felder auf dem Stand des Geräts ändern (aendern), nicht mit dem Stand der Seite überschreiben
  const rangSetzen = async (liste) => { for (const [i, z] of liste.entries()) if (z.daten.rang !== i + 1) await aendern('ziel', z.id, { rang: i + 1 }) }
  const schieben = (i, r) => { const l = [...aktiv]; const [x] = l.splice(i, 1); l.splice(i + r, 0, x); rangSetzen(l) }
  const muskeln = begriffe?.muskeln || {}
  async function zielAnlegen(ev) {
    ev.preventDefault()
    const fokus = neu.fokus ? [neu.fokus] : []
    await speichern('ziel', uuid7(), { art: neu.art, text: neu.text.trim() || null, beobachtung: null, fokus, rang: aktiv.length + 1, aktiv: true, abschluss: null })
    setNeu({ art: 'kraft', text: '', fokus: '' })
  }
  async function terminAnlegen(ev) {
    ev.preventDefault()
    if (!termin.datum) return
    const beginn = termin.uhr ? new Date(termin.datum + 'T' + termin.uhr).toISOString() : null
    await speichern('sporttag', uuid7(), { art: termin.art, name: null, datum: termin.datum, beginn, ende: null, status: 'geplant', intensitaet: null, gemeldet_am: null, notiz: null })
    setTermin({ ...termin, datum: '', uhr: '' })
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
      <ol class="liste kurz">{aktiv.map((z, i) => <li key={z.id} class="unterkarte">
        <strong>{i === 0 ? t('ziele.haupt') : t('ziele.neben', { n: i })}: {t('ziel.art.' + z.daten.art)}</strong>{z.daten.text && <span> · {z.daten.text}</span>}
        {z.daten.fokus?.length > 0 && <span class="leise"> · {z.daten.fokus.map(m => muskeln[m] || m).join(', ')}</span>}
        <div class="aktionen">
          <button class="zweit" disabled={i === 0} onClick={() => schieben(i, -1)} aria-label={t('vorlage.hoch')}>↑</button>
          <button class="zweit" disabled={i === aktiv.length - 1} onClick={() => schieben(i, 1)} aria-label={t('vorlage.runter')}>↓</button>
          <button class="zweit" onClick={async () => { await aendern('ziel', z.id, { aktiv: false }); await rangSetzen(aktiv.filter(x => x.id !== z.id)) }}>{t('ziele.pausieren')}</button>
        </div></li>)}</ol>
      {!aktiv.length && <p>{t('ziele.keins')}</p>}
      {pausiert.length > 0 && <details><summary>{t('ziele.pausiert', { n: pausiert.length })}</summary>
        <ul>{pausiert.map(z => <li key={z.id}>{t('ziel.art.' + z.daten.art)}{z.daten.text ? ' · ' + z.daten.text : ''}
          <button class="zweit klein" onClick={() => aendern('ziel', z.id, { aktiv: true, rang: aktiv.length + 1 })}>{t('ziele.fortsetzen')}</button>
          <button class="entfernen" onClick={() => confirm(t('ziele.loeschen_frage')) && speichern('ziel', z.id, null, { loeschen: true })}>{t('ziele.loeschen')}</button></li>)}</ul></details>}
      <form class="raster" onSubmit={zielAnlegen}>
        <label class="feld"><span>{t('ziele.art')}</span><select value={neu.art} onChange={e => setNeu({ ...neu, art: e.currentTarget.value })}>{ZIELARTEN.map(a => <option key={a} value={a}>{t('ziel.art.' + a)}</option>)}</select></label>
        <Feld label={t('ziele.text')} value={neu.text} maxLength={500} onInput={e => setNeu({ ...neu, text: e.currentTarget.value })} placeholder={t('ziele.text_platz')} />
        {['kraft', 'schwaeche', 'eigenes'].includes(neu.art) && <label class="feld"><span>{t('ziele.fokus')}</span>
          <select value={neu.fokus} onChange={e => setNeu({ ...neu, fokus: e.currentTarget.value })}><option value="">{t('ziele.fokus_keiner')}</option>
            {Object.entries(muskeln).sort((a, b) => a[1].localeCompare(b[1], 'de')).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
        <button class="los">{t('ziele.anlegen')}</button>
      </form>
    </section>
    <section class="karte">
      <h2>{t('sporttage.titel')}</h2>
      <p class="leise">{t('sporttage.hinweis')}</p>
      <ul class="liste kurz">{kommend.map(s => <li key={s.id}>
        <strong>{datumText(s.daten.datum)}</strong> · {t('sporttage.art.' + s.daten.art)}{s.daten.beginn ? ' · ' + new Date(s.daten.beginn).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : ''} · {t('sporttage.status.' + s.daten.status)}
        {s.daten.status === 'geplant' && <button class="zweit klein" onClick={() => aendern('sporttag', s.id, { status: 'ausgefallen' })}>{t('sporttage.absagen')}</button>}
        <button class="entfernen" onClick={() => speichern('sporttag', s.id, null, { loeschen: true })} aria-label={t('sporttage.loeschen')}>×</button></li>)}</ul>
      {!kommend.length && <p class="leise">{t('sporttage.keine')}</p>}
      <form class="raster" onSubmit={terminAnlegen}>
        <Feld label={t('sporttage.datum')} type="date" min={tag} value={termin.datum} onInput={e => setTermin({ ...termin, datum: e.currentTarget.value })} required />
        <Feld label={t('sporttage.uhr')} type="time" value={termin.uhr} onInput={e => setTermin({ ...termin, uhr: e.currentTarget.value })} />
        <label class="feld"><span>{t('sporttage.art_feld')}</span><select value={termin.art} onChange={e => setTermin({ ...termin, art: e.currentTarget.value })}>
          <option value="bouldern">{t('sporttage.art.bouldern')}</option><option value="andere">{t('sporttage.art.andere')}</option></select></label>
        <button class="los">{t('sporttage.anlegen')}</button>
      </form>
      {vergangen.length > 0 && <details><summary>{t('sporttage.vergangen')}</summary><ul>{vergangen.map(s => <li key={s.id}>{datumText(s.daten.datum)} · {t('sporttage.art.' + s.daten.art)} · {t('sporttage.status.' + s.daten.status)}
        {s.daten.art === 'bouldern' && s.daten.status === 'stattgefunden' && <select aria-label={t('sporttage.intensitaet')} value={s.daten.intensitaet || ''} onChange={e => aendern('sporttag', s.id, { intensitaet: e.currentTarget.value || null })}>
          <option value="">{t('sporttage.intensitaet_offen')}</option><option value="leicht">{t('sporttage.int.leicht')}</option><option value="regulaer">{t('sporttage.int.regulaer')}</option><option value="sehr_fordernd">{t('sporttage.int.sehr_fordernd')}</option></select>}
        {s.daten.status === 'geplant' && <><button class="zweit klein" onClick={() => aendern('sporttag', s.id, { status: 'stattgefunden' })}>{t('sporttage.war')}</button>
          <button class="zweit klein" onClick={() => aendern('sporttag', s.id, { status: 'ausgefallen' })}>{t('sporttage.war_nicht')}</button></>}</li>)}</ul></details>}
    </section>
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

/** Grundtest: drei freiwillige Aufgaben, jede einzeln speicherbar; Bericht mit Vergleich zur letzten passenden Messung. */
export function Grundtest() {
  const ergebnisse = useZeilen('test_ergebnis')
  const [durchgang] = useState(() => uuid7())
  const [w, setW] = useState({ links: '', rechts: '', links_status: 'abgeschlossen', rechts_status: 'abgeschlossen', liege: '', fuss: '', liege_anstr: 'mittel', gleich: 'ja', stuhl: '', sitz: '', zaehl: 'selbst', stuhl_anstr: 'mittel' })
  const [gespeichert, setGespeichert] = useState({})
  const [timer, setTimer] = useState(null)
  const [pruefung, setPruefung] = useState(null)
  const [ausnahme, setAusnahme] = useState(false)
  const ton = useRef(null)
  // Ein Test überspringt keine Schutzregel (01, 08): Tagesregel, Fristen und Müdigkeit je Aufgabe mit demselben Code prüfen.
  useEffect(() => { lokalPlanen({ aktion: 'test', minuten: GRUNDTEST_MINUTEN, heute: ausnahme ? { ausnahme: 'test_heute' } : {} }).then(setPruefung).catch(() => setPruefung(null)) }, [ausnahme])
  useEffect(() => { if (timer?.laeuft) { const id = setInterval(() => setTimer(x => { if (!x) return x; const rest = Math.max(0, 30 - Math.floor((Date.now() - x.start) / 1000)); if (rest === 0 && x.laeuft) { piep(); return { ...x, rest, laeuft: false, fertig: true } } return { ...x, rest } }), 200); return () => clearInterval(id) } }, [timer?.laeuft])
  function piep() {
    try { const c = ton.current || (ton.current = new AudioContext()); const o = c.createOscillator(); o.frequency.value = 880; o.connect(c.destination); o.start(); o.stop(c.currentTime + 0.35) } catch {}
    try { navigator.vibrate?.(300) } catch {}
  }
  if (!ergebnisse) return <p>{t('allgemein.laedt')}</p>
  const gesperrt = pruefung && pruefung.art !== 'TEST'
  const aufgabe = (test) => pruefung?.aufgaben?.find(a => a.test === test)
  const sperre = (test) => gesperrt || aufgabe(test)?.moeglich === false
  const SperrText = ({ test }) => aufgabe(test)?.moeglich === false ? <p class="meldung hinweis-admin">{t('test.gesperrt.' + aufgabe(test).grund, { ab: aufgabe(test).ab ? zeitText(aufgabe(test).ab) : '' })}</p> : null
  const AUSWAHL = ['abgeschlossen', 'ausgelassen']
  const frueher = ergebnisse.map(r => ({ id: r.id, ...r.daten }))
  const zahl = (v) => (v === '' || v === null || Number.isNaN(Number(v)) ? null : Number(v))
  async function sichern(teil, zeilen) {
    for (const z of zeilen) await speichern('test_ergebnis', uuid7(), { durchgang_id: durchgang, seite: null, einheit: null, einheit_uebung_id: null, notiz: null, gemessen_am: jetztIso(), bedingungen: {}, ...z })
    setGespeichert({ ...gespeichert, [teil]: zeilen })
  }
  const bericht = (teil) => (gespeichert[teil] || []).map((z, i) => {
    const v = vergleich({ ...z, id: 'neu' + i, gemessen_am: jetztIso() }, frueher.filter(f => f.durchgang_id !== durchgang))
    return <p key={i} class="leise">{z.seite ? t('test.seite.' + z.seite) + ': ' : ''}{t('test.vergleich.' + v.art, { differenz: v.differenz > 0 ? '+' + v.differenz : v.differenz, datum: v.frueher ? new Date(v.frueher.gemessen_am).toLocaleDateString('de-DE') : '' })}</p>
  })
  const unterschied = seitenunterschied(frueher, durchgang)
  return <article>
    <a href="#ziele">← {t('nav.ziele')}</a>
    <h2 class="titel">{t('test.titel')}</h2>
    <p class="leise">{t('test.einleitung', { minuten: GRUNDTEST_MINUTEN })}</p>
    <p class="meldung hinweis-admin">{t('test.sicherheit')}</p>
    {gesperrt && <section class="karte"><p>{grundText(pruefung.grund)}</p>
      {pruefung.art === 'BOULDERFREIHALTEN' && <button class="zweit" onClick={() => setAusnahme(true)}>{t('test.ausnahme')}</button>}</section>}
    <section class="karte"><h3>{t('test.knie_wand')}</h3><p class="leise">{t('test.knie_wand_text')}</p>
      <div class="raster klein">{['links', 'rechts'].map(s => <div key={s}>
        <Feld label={t('test.seite.' + s) + ' (cm)'} type="number" min="0" max="50" value={w[s]} onInput={e => setW({ ...w, [s]: e.currentTarget.value })} />
        <select aria-label={t('test.status')} value={w[s + '_status']} onChange={e => setW({ ...w, [s + '_status']: e.currentTarget.value })}>
          {['abgeschlossen', 'unsicher', 'ausgelassen'].map(x => <option key={x} value={x}>{t('test.status.' + x)}</option>)}</select></div>)}</div>
      <button class="zweit" disabled={!!gespeichert.knie || gesperrt} onClick={() => sichern('knie', ['links', 'rechts'].map(s => ({ test: 'knie_wand', seite: s, einheit: 'cm', wert: w[s + '_status'] === 'abgeschlossen' ? zahl(w[s]) : null, status: w[s + '_status'] === 'abgeschlossen' && zahl(w[s]) === null ? 'unsicher' : w[s + '_status'] })))}>{t('test.speichern')}</button>
      {bericht('knie')}{gespeichert.knie && unterschied !== null && <p class="leise">{t('test.seiten', { cm: unterschied })}</p>}
    </section>
    <section class="karte"><h3>{t('test.wandliegestuetz')}</h3><p class="leise">{t('test.wandliegestuetz_text')}</p>
      <div class="raster klein">
        <Feld label={t('test.wdh_von_5')} type="number" min="0" max="5" value={w.liege} onInput={e => setW({ ...w, liege: e.currentTarget.value === '' ? '' : String(Math.max(0, Math.min(5, Math.round(Number(e.currentTarget.value) || 0)))) })} />
        <label class="feld"><span>{t('test.status')}</span><select value={w.liege_status || 'abgeschlossen'} onChange={e => setW({ ...w, liege_status: e.currentTarget.value })}>{AUSWAHL.map(x => <option key={x} value={x}>{t('test.status.' + x)}</option>)}</select></label>
        <Feld label={t('test.fussabstand')} type="number" min="0" max="500" value={w.fuss} onInput={e => setW({ ...w, fuss: e.currentTarget.value })} />
        <label class="feld"><span>{t('test.anstrengung')}</span><select value={w.liege_anstr} onChange={e => setW({ ...w, liege_anstr: e.currentTarget.value })}>{['leicht', 'mittel', 'schwer', 'unsicher'].map(x => <option key={x} value={x}>{t('test.anstr.' + x)}</option>)}</select></label>
        {frueher.some(f => f.test === 'wandliegestuetz') && <label class="feld"><span>{t('test.gleich')}</span><select value={w.gleich} onChange={e => setW({ ...w, gleich: e.currentTarget.value })}>{['ja', 'anders', 'weiss_nicht'].map(x => <option key={x} value={x}>{t('test.gleich.' + x)}</option>)}</select></label>}
      </div>
      <SperrText test="wandliegestuetz" />
      <button class="zweit" disabled={!!gespeichert.liege || sperre('wandliegestuetz') || (w.liege_status !== 'ausgelassen' && zahl(w.liege) === null)} onClick={() => sichern('liege', [w.liege_status === 'ausgelassen' ? { test: 'wandliegestuetz', einheit: 'wdh', wert: null, status: 'ausgelassen' } : { test: 'wandliegestuetz', einheit: 'wdh', wert: Math.min(5, zahl(w.liege)), status: zahl(w.liege) >= 5 ? 'abgeschlossen' : 'teilweise',
        bedingungen: { ...(zahl(w.fuss) !== null ? { fussabstand_cm: zahl(w.fuss) } : {}), anstrengung: w.liege_anstr, ...(frueher.some(f => f.test === 'wandliegestuetz') ? { gleich_wie_letztes: w.gleich } : {}) } }])}>{t('test.speichern')}</button>
      {bericht('liege')}
    </section>
    <section class="karte"><h3>{t('test.aufstehen')}</h3><p class="leise">{t('test.aufstehen_text')}</p>
      <div class="timer" role="timer" aria-live="polite"><span class="gross">{timer ? timer.rest : 30}</span> s
        {!timer?.laeuft ? <button class="los" onClick={() => { piep(); setTimer({ start: Date.now(), rest: 30, laeuft: true }) }}>{t('test.timer_start')}</button>
          : <button class="entfernen" onClick={() => setTimer({ ...timer, laeuft: false, abgebrochen: true })}>{t('test.timer_stopp')}</button>}</div>
      {timer?.abgebrochen && <p class="meldung fehler">{t('test.timer_abgebrochen')}</p>}
      <div class="raster klein">
        <Feld label={t('test.standpositionen')} type="number" min="0" max="100" value={w.stuhl} onInput={e => setW({ ...w, stuhl: e.currentTarget.value })} />
        <label class="feld"><span>{t('test.status')}</span><select value={w.stuhl_status || 'abgeschlossen'} onChange={e => setW({ ...w, stuhl_status: e.currentTarget.value })}>{AUSWAHL.map(x => <option key={x} value={x}>{t('test.status.' + x)}</option>)}</select></label>
        <Feld label={t('test.sitzhoehe')} type="number" min="0" max="200" value={w.sitz} onInput={e => setW({ ...w, sitz: e.currentTarget.value })} />
        <label class="feld"><span>{t('test.zaehlweise')}</span><select value={w.zaehl} onChange={e => setW({ ...w, zaehl: e.currentTarget.value })}><option value="selbst">{t('test.zaehl.selbst')}</option><option value="zweite_person">{t('test.zaehl.zweite_person')}</option></select></label>
        <label class="feld"><span>{t('test.anstrengung')}</span><select value={w.stuhl_anstr} onChange={e => setW({ ...w, stuhl_anstr: e.currentTarget.value })}>{['leicht', 'mittel', 'schwer', 'unsicher'].map(x => <option key={x} value={x}>{t('test.anstr.' + x)}</option>)}</select></label>
      </div>
      <SperrText test="aufstehen_30s" />
      {!timer?.fertig && !timer?.abgebrochen && w.stuhl_status !== 'ausgelassen' && <p class="leise">{t('test.timer_noetig')}</p>}
      <button class="zweit" disabled={!!gespeichert.stuhl || sperre('aufstehen_30s') || timer?.laeuft || (w.stuhl_status !== 'ausgelassen' && !timer?.abgebrochen && (zahl(w.stuhl) === null || !timer?.fertig))}
        onClick={() => sichern('stuhl', [w.stuhl_status === 'ausgelassen' ? { test: 'aufstehen_30s', einheit: 'wdh', wert: null, status: 'ausgelassen' }
          // Unterbrochen: kein Wert für 30 Sekunden, keine Hochrechnung (G08); ohne Zahl speicherbar.
          : timer?.abgebrochen ? { test: 'aufstehen_30s', einheit: 'wdh', wert: null, status: 'abgebrochen', bedingungen: { ...(zahl(w.sitz) !== null ? { sitzhoehe_cm: zahl(w.sitz) } : {}), zaehlweise: w.zaehl } }
            : { test: 'aufstehen_30s', einheit: 'wdh', wert: zahl(w.stuhl), status: 'abgeschlossen', bedingungen: { ...(zahl(w.sitz) !== null ? { sitzhoehe_cm: zahl(w.sitz) } : {}), zaehlweise: w.zaehl, anstrengung: w.stuhl_anstr } }])}>{t('test.speichern')}</button>
      {bericht('stuhl')}
    </section>
  </article>
}
