// Der Coach in der App ohne Oberfläche: Vorschlag holen (mit Netz im Server, sonst mit demselben Code auf dem Gerät), prüfen und als Einheit
// starten, Reihenfolge der Ziele, „Heute gebouldert“, „Heute frei“, Auflagen bestätigen. Alle Daten liegen zuerst auf dem Gerät und werden abgeglichen.
import { api, ohneServer } from './api.js'
import { t } from './sprache.js'
import { ablegen, aendern, alle, holen, korb, metaLesen, speichern, speichernAlle, uuid7 } from './speicher.js'
import { indexLesen, uebersichtLesen, vorabLaden, vorbereiten } from './offline.js'
import { abgleichen, zustand as abgleichZustand } from './abgleich.js'
import { fassungSuchen } from './fassung.js'
import { coachUebungen, heuteMerken, verfuegbarHeute, zeilenLesen } from './tagespruefung.js'
import { heuteAendern, heuteStand, zustandSchreiben } from './zustand.js'
import { heuteDatum, jetztIso, tagVon, zone } from './worte.js'
import { anfrageErneut } from '../../gemeinsam/coach/alltag.js'
import { REGELVERSION, aktivesUnterziel, boulderMeldungFolgen, eingabeAusZeilen, entscheide, heuteGebouldert, verlaufAusZeilen } from '../../gemeinsam/coach/index.js'

/** So lange wartet „Training vorschlagen“ auf den Server, wenn das Gerät selbst planen kann (schwaches Netz im Keller). */
const FRIST_MS = 2500
const warten = (ms) => new Promise(r => setTimeout(r, ms))

/** Heutige Entscheidungen, aus denen noch nichts geworden ist. */
export const offeneHeute = async () => (await alle('entscheidung')).filter(x => !x.daten.einheit_id && !x.daten.zurueckgezogen_am && tagVon(x.daten.zeit) === heuteDatum())

/** Vorschlag holen: mit Netz im Server, sonst mit demselben Code auf dem Gerät (Stand der Daten auf dem Gerät). */
export async function vorschlagHolen(anfrage) {
  const selbst = !!(await indexLesen()) && !!(await uebersichtLesen())
  const bis = Date.now() + (selbst ? FRIST_MS : 18000)
  try {
    // Erst den Ausgangskorb senden, damit der Server mit dem Stand des Geräts plant (neue Ziele, Termine, Rückmeldungen).
    await Promise.race([abgleichen().then(async () => { if ((await korb()).length) await abgleichen() }), warten((bis - Date.now()) / 2)])
    // Liegt danach noch etwas im Korb, kennt der Server nicht alles: lieber hier planen.
    if (selbst && (await korb()).length) throw Object.assign(new Error('offline'), { status: 0 })
    const r = await api('/coach/vorschlag', { methode: 'POST', daten: { ...anfrage, zone: zone() }, frist: Math.max(1000, bis - Date.now()) })
    await ablegen(r.entscheidung)
    // Der Server plant nach anderen Regeln als diese Fassung der App: Ihre Arten und Gründe kennt sie nicht. Dann hier planen und die neue Fassung holen.
    if (selbst && r.entscheidung.daten.regelversion !== REGELVERSION) { fassungSuchen({ gleich: true }); throw Object.assign(new Error('offline'), { status: 0 }) }
    // Kennt der Server das aktive Unterziel dieses Geräts nicht (abgelehnte Zeile, ältere Fassung), passte sein Plan hier nie: selbst planen.
    if (selbst && r.entscheidung.daten.art === 'VORSCHLAG' && (r.entscheidung.daten.daten.unterziel?.id ?? null) !== await unterzielJetzt()) throw Object.assign(new Error('offline'), { status: 0 })
    return r.entscheidung
  } catch (e) {
    // Ohne Netz oder Server nicht erreichbar (auch 502–504 vom Proxy): mit demselben Code auf dem Gerät planen.
    if (!ohneServer(e)) throw e
    const d = await lokalPlanen(anfrage)
    if (!d) throw (await metaLesen('unvollstaendig')) ? new Error(t('einheiten.start.unvollstaendig')) : e
    // Nur ein offener Vorgang je Tag: Die offene Entscheidung von heute bekommt die neue Fassung.
    const id = (await offeneHeute())[0]?.id || uuid7()
    const zeile = await speichern('entscheidung', id, { zeit: d.zeit, art: d.art, regelversion: d.regelversion, katalogstand: d.katalogstand, grund: d.grund.schluessel, daten: d, einheit_id: null, zurueckgezogen_am: null })
    return { tabelle: 'entscheidung', id, version: zeile.version, daten: zeile.daten }
  }
}
/** Der Testhinweis und die Rückfrage zu einem ungeklärten Bouldertag (01 Zeile 6) kommen einmal; mit der Anzeige gelten sie als gezeigt. */
export async function gezeigtMerken(d) {
  const rf = d?.rueckfrage && 'rueckfrage:' + d.rueckfrage.sporttag_id
  if (rf && !(await alle('coach_zustand')).some(x => x.daten.schluessel === rf)) await zustandSchreiben(rf, { gezeigt: jetztIso() })
  if (d?.hinweise?.some(h => h.schluessel === 'coach.hinweis.test')) await zustandSchreiben('test_hinweis', { gezeigt: jetztIso() })
}

/** Planung auf dem Gerät aus IndexedDB, Übersicht und Offline-Index; null, wenn der Katalog fehlt oder der Verlauf erst zum Teil geladen ist. */
export async function lokalPlanen(anfrage) {
  const [z, u, ix, halb] = await Promise.all([zeilenLesen(), uebersichtLesen(), indexLesen(), metaLesen('unvollstaendig')])
  if (!u || !ix || halb) return null
  // Heute nicht verfügbare Geräte (nur für heute und nur für mich, 02): je Ort ohne sie, wie im Server.
  const verfuegbar = verfuegbarHeute(ix, z.coach_zustand, anfrage.ort_id)
  const ort_fehlt = !anfrage.ort_id && (ix.orte?.length || 0) > 1
  return { ...entscheide(eingabeAusZeilen(z, { uebungen: await coachUebungen(u, ix), verfuegbar, version: ix.katalog?.version ?? null, jetzt: jetztIso(), zone: zone(), anfrage: { ...anfrage, ort_fehlt } })),
    ort_id: anfrage.ort_id ?? null, ziel_id: anfrage.ziel_id ?? null, anfrage, offline: true }
}

/** Ein Vorschlag gilt höchstens 3 Stunden; danach neu vorschlagen (durch Zeitablauf ungültig, 08). */
export const abgelaufen = (e) => Date.now() - new Date(e.daten.zeit).getTime() > 3 * 3600 * 1000

/** Kennung des aktiven Unterziels auf dem Gerät oder null. */
const unterzielJetzt = async () => aktivesUnterziel((await alle('unterziel')).map(z => ({ id: z.id, ...z.daten })))?.id ?? null
/** Gilt das Ziel des Vorschlags noch (02 „Ein Zielwechsel wirkt auf offene Vorschläge“)? Gewähltes Nebenziel: noch aktiv; sonst das Hauptziel. Dazu das aktive Unterziel. */
async function zielPasst(d) {
  if ((d.unterziel?.id ?? null) !== await unterzielJetzt()) return false
  if (!d.ziel?.id) return true
  const aktiv = (await alle('ziel')).filter(z => z.daten.aktiv && !z.daten.abschluss).sort((a, b) => a.daten.rang - b.daten.rang)
  return d.ziel.gewaehlt ? aktiv.some(z => z.id === d.ziel.id) : aktiv[0]?.id === d.ziel.id
}

/**
 * Offenen Vorschlag von heute mit denselben Angaben neu planen, wenn sich das aktive Unterziel oder sein Stand geändert hat. Geht das nicht, wird
 * er zurückgezogen: Er passte nicht mehr. Ergebnis: ob es jetzt einen neuen gibt.
 */
export async function planErneuern() {
  const e = (await offeneHeute()).filter(x => x.daten.art === 'VORSCHLAG' && !abgelaufen(x)).sort((a, b) => (a.daten.zeit < b.daten.zeit ? 1 : -1))[0]
  if (!e) return false
  try { await vorschlagHolen({ aktion: 'vorschlag', ...anfrageErneut(e.daten.daten.anfrage) }) } catch { await zurueckziehen([e.id]); return false }
  return true
}

/**
 * Reihenfolge der Ziele: rang 1 bis n in dieser Folge, geschrieben nur, wo sich etwas ändert. Verglichen wird mit dem Stand auf dem Gerät, nicht mit
 * den Zeilen des Aufrufers: „Rückgängig“ bringt die von vorher mit.
 */
export async function rangSetzen(liste) {
  const jetzt = new Map((await alle('ziel')).map(z => [z.id, z.daten.rang]))
  const neu = liste.map((z, i) => ({ tabelle: 'ziel', id: z.id, felder: { rang: i + 1 } })).filter(x => jetzt.get(x.id) !== x.felder.rang)
  if (neu.length) await speichernAlle(neu)
}

/** Wahl zu einem Angebot: 'bleiben', 'angebot' oder 'alternativ'; ohne Tipp gilt die Vorauswahl des Coachs. */
export const wahlVon = (b, wahl) => wahl[b.uebung_id] ?? (b.angebot_vorgewaehlt ? 'angebot' : 'bleiben')
/** Was in der Einheit steht: die Vorgabe oder das vollständige Soll des gewählten Schritts. */
const sollVon = (b, wahl) => { const w = b.angebot ? wahlVon(b, wahl) : 'bleiben'; return { ...(w === 'alternativ' ? b.alternativ.angebot_soll : w === 'angebot' ? b.angebot_soll : b.soll) } }

/** Start: Einheit mit Quelle „coach“ als Kopie des Plans; die Entscheidung bekommt die Einheit. false: Der Vorschlag passt nicht mehr. */
export async function vorschlagStarten(e, wahl) {
  // Stand auf dem Gerät: ein anderes Fenster kann den Vorschlag schon gestartet oder zurückgezogen haben.
  const jetzt = (await holen('entscheidung', e.id))?.daten
  if (jetzt?.einheit_id) { location.hash = '#einheit/' + jetzt.einheit_id; return true }
  const d = e.daten.daten
  if (abgelaufen(e) || jetzt?.zurueckgezogen_am || tagVon(e.daten.zeit) !== heuteDatum() || !(await zielPasst(d))) return false
  // „Heute lieber ruhig“ kam erst nach dem Vorschlag: Mit einem Schritt mehr passt er nicht mehr. Die Prüfung unten fragt nur nach der Eignung.
  if (d.einheit.uebungen.some(b => b.angebot && wahlVon(b, wahl) !== 'bleiben') && (await heuteStand()).ruhig) return false
  const bloecke = d.einheit.uebungen.map(b => ({ b, soll: sollVon(b, wahl) }))
  // Vor dem Start den aktuellen Stand nochmals abgleichen (08): mit denselben Angaben auf dem Gerät neu rechnen. Die Auswahl darf
  // anders ausfallen (Abwechslung); veraltet ist der Vorschlag, wenn eine geplante Ausführung heute nicht mehr passt oder die
  // Tagesregel jetzt anders entscheidet (Bouldermeldung, Frist, Termin). Geprüft wird die Stufe, die wirklich trainiert wird.
  const geplant = bloecke.map(x => x.b.uebung_id)
  const pruefen_stufen = Object.fromEntries(bloecke.map(({ b, soll: { saetze, wiederholungen, wdh_saetze, dauer_s } }) => [b.uebung_id, { saetze, wiederholungen, wdh_saetze, dauer_s }]))
  const passt = async () => { const p = d.anfrage ? await lokalPlanen({ ...d.anfrage, minuten: d.minuten ?? d.anfrage.minuten, pruefen: geplant, pruefen_stufen }).catch(() => null) : null; return !p || (p.art === 'PRUEFUNG' && geplant.every(id => p.pruefung[id])) }
  if (!(await passt())) {
    // Der Server plant mit seinem Stand; Geräte oder Katalog auf diesem Gerät können älter sein: einmal frisch holen, noch einmal prüfen.
    if (navigator.onLine === false || !(await vorbereiten().catch(() => null)) || !(await passt())) return false
  }
  const id = uuid7()
  const zeilen = [{ tabelle: 'einheit', id, daten: {
    quelle: 'coach', vorlage_id: null, vorlage_version: null, name: t('coach.einheit_name'), ort_id: d.ort_id ?? null, begonnen_am: jetztIso(), beendet_am: null,
    regelversion: d.regelversion, katalogstand: d.katalogstand, notiz: null
  } }]
  for (const [i, { b, soll }] of bloecke.entries()) zeilen.push({ tabelle: 'einheit_uebung', id: uuid7(), daten: { einheit_id: id, reihenfolge: i, uebung_quelle: 'katalog', uebung_id: b.uebung_id, uebung_version: null, name: b.name.slice(0, 120), soll, heute: { block: i, ...(b.unterziel ? { unterziel: b.unterziel.id } : {}), ...(b.unterziel?.probe ? { probe: { wert: b.unterziel.kriterium.dauer_s ?? b.unterziel.kriterium.wiederholungen, saetze: b.unterziel.kriterium.saetze || 1 } } : {}) }, notiz: null } })
  // Je Übung der gewählte Schritt (07 §2). Ein freiwilliger Schritt ohne Tipp bleibt offen, das ist keine Ablehnung.
  const angebote = d.einheit.uebungen.filter(b => b.angebot).map(b => {
    const w = wahlVon(b, wahl), x = w === 'alternativ' ? b.alternativ : b
    return { uebung_id: b.uebung_id, von: b.vorgabe, zu: x.angebot, art: x.angebot_art, ...(wahl[b.uebung_id] || b.angebot_vorgewaehlt ? { angenommen: w !== 'bleiben' } : {}) }
  })
  // Einheit, Übungen und Entscheidung in einem Schritt: nie eine halbe Einheit, und die Seiten zeichnen sich einmal.
  await speichernAlle([...zeilen, { tabelle: 'entscheidung', id: e.id, felder: { einheit_id: id, daten: { ...d, angebote } } }])
  // Angaben für heute (müde, Beschwerden, Ausnahme am Bouldertag) für „Heute tauschen“ in dieser Einheit (Review M5)
  await heuteMerken(id, d.anfrage?.heute)
  if (navigator.onLine !== false) vorabLaden(geplant).catch(() => {})
  location.hash = '#einheit/' + id
  return true
}

/** Offene Vorschläge von heute zurückziehen (Bouldern, Heute frei, Beschwerden). Ergebnis: macht es rückgängig. */
async function zurueckziehen(ids) {
  const am = jetztIso()
  for (const id of ids) await aendern('entscheidung', id, { zurueckgezogen_am: am })
  return async () => { for (const id of ids) await aendern('entscheidung', id, { zurueckgezogen_am: null }) }
}
/** „Heute frei“ (01 Zeile 2, 04): gilt nur heute und zieht offene Vorschläge zurück. Ergebnis: macht es rückgängig. */
export async function heuteFrei() {
  const offen = (await offeneHeute()).map(x => x.id)
  await heuteAendern({ frei: true })
  const zurueck = await zurueckziehen(offen)
  return async () => { await heuteAendern({ frei: false }); await zurueck() }
}
/** Akute Beschwerden heute: Der Coach schlägt nichts vor, offene Vorschläge gelten nicht mehr. */
export async function heuteBeschwerden(an) {
  await heuteAendern({ beschwerden: an })
  if (an) await zurueckziehen((await offeneHeute()).map(x => x.id))
}
/**
 * „Heute gebouldert“: ein Eintrag je Tag; offene Vorschläge werden zurückgezogen (04). Ergebnis {text, zurueck}, null: steht schon da.
 * Meldungen laufen hintereinander: Eine zweite, bevor die erste gespeichert ist, legte sonst einen zweiten Eintrag an.
 */
let boulderReihe = Promise.resolve()
export const boulderMelden = () => { const p = boulderReihe.then(boulderEintragen); boulderReihe = p.catch(() => {}); return p }
async function boulderEintragen() {
  const z = await zeilenLesen()
  const r = heuteGebouldert(z.sporttag.map(s => ({ id: s.id, ...s.daten })), { jetzt: jetztIso(), zone: zone() })
  if (r.aktion === 'unveraendert') return null
  const vorher = r.id ? (await holen('sporttag', r.id))?.daten : null
  const { id = uuid7(), ...daten } = r.daten.id ? r.daten : { ...r.daten, id: r.id || undefined }
  await speichern('sporttag', id, { art: daten.art, name: daten.name ?? null, datum: daten.datum, beginn: daten.beginn ?? null, ende: daten.ende ?? null, status: daten.status, intensitaet: daten.intensitaet ?? null, gemeldet_am: daten.gemeldet_am, notiz: daten.notiz ?? null, bereiche: daten.bereiche ?? [] })
  const f = boulderMeldungFolgen({ entscheidungen: z.entscheidung.map(x => ({ id: x.id, ...x.daten })), einheiten: verlaufAusZeilen(z), jetzt: jetztIso(), zone: zone() })
  const zurueck = await zurueckziehen(f.zurueckziehen)
  return {
    text: f.pausieren.length ? t('coach.gebouldert_pause', { n: f.erhalten }) : t(r.gestern ? 'coach.gebouldert_gestern' : 'coach.gebouldert_ok'),
    zurueck: async () => { await (vorher ? speichern('sporttag', id, vorher) : speichern('sporttag', id, null, { loeschen: true })); await zurueck() }
  }
}

/** Felder des Profils ändern. Neues Gerät ohne Profilzeile: erst abgleichen, damit kein leeres Profil die Angaben auf dem Server überschreibt. */
let profilReihe = Promise.resolve()
export const profilFelder = (ich, felder) => { const p = profilReihe.then(() => profilSetzen(ich, felder)); profilReihe = p.catch(() => {}); return p }
async function profilSetzen(ich, felder) {
  let zeile = await holen('profil', ich.id)
  if (!zeile || zeile.geloescht) { await abgleichen().catch(() => {}); zeile = await holen('profil', ich.id) }
  const alt = { geburtsjahr: null, groesse_cm: null, erfahrung: null, bouldern: null, einschraenkungen: [], beschwerden: [], notiz: null, ...(zeile?.daten || {}) }
  await speichern('profil', ich.id, { ...alt, ...(typeof felder === 'function' ? felder(alt) : felder) })
}
/** Bestätigte Auflagen ins Profil. */
export const auflagenBestaetigen = (ich, kennungen) => profilFelder(ich, (p) => ({ auflagen: [...new Set([...(p.auflagen || []), ...kennungen])].sort() }))

export { abgleichZustand }
