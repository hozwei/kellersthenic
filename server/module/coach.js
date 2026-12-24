// Coach im Server (Konzept Abschnitt 6, Fachkonzept 1.8): plant mit Netz aus den Daten in der Datenbank mit demselben Code
// wie die App (gemeinsam/coach/), speichert die Entscheidung als Zeile `entscheidung` (abgeglichen wie alle Daten) und gibt
// sie zurück. Die App startet daraus eine Einheit mit Quelle „coach“, die ohne Netz zu Ende läuft.
import { Fehler } from '../hilfen.js'
import { KATALOG_ID, ausgabe, fuerPerson } from './abgleich.js'
import { bewertungLesen, statusJeOrt } from './katalog.js'
import { entscheide, eingabeAusZeilen, lokal, zoneGueltig, VERLAUF_TAGE } from '../../gemeinsam/coach/index.js'
import { eigeneUebersicht } from '../../gemeinsam/coach/eigene.js'
import { KURZ as EIGENE_KURZ } from './eigene.js'
import { heuteZustand, ohneGeraete, vereinigt } from '../../gemeinsam/coach/alltag.js'

const UUID = { type: 'string', format: 'uuid' }
// Einen Tag mehr als der Coach liest: eingabeAusZeilen schneidet in App und Server gleich auf VERLAUF_TAGE zu.
const TAGE = VERLAUF_TAGE + 1

/**
 * Zeilen des Benutzers (ohne Grabsteine) in der Form der App: {tabelle: [{id, geaendert_geraet, daten}]}. Training und Tests
 * nur der letzten Tage (der Coach blickt höchstens 365 Tage zurück), Entscheidungen nur mit gestarteter Einheit.
 */
export async function zeilenLesen(db, ich) {
  const abfragen = {
    profil: 'SELECT * FROM profil WHERE benutzer_id = $1 AND geloescht_am IS NULL',
    ziel: 'SELECT * FROM ziel WHERE benutzer_id = $1 AND geloescht_am IS NULL',
    unterziel: 'SELECT * FROM unterziel WHERE benutzer_id = $1 AND geloescht_am IS NULL',
    sporttag: `SELECT * FROM sporttag WHERE benutzer_id = $1 AND geloescht_am IS NULL AND datum >= current_date - ${TAGE}`,
    einheit: `SELECT * FROM einheit WHERE benutzer_id = $1 AND geloescht_am IS NULL AND begonnen_am >= now() - interval '${TAGE} days'`,
    einheit_uebung: `SELECT u.* FROM einheit_uebung u JOIN einheit e ON e.id = u.einheit_id WHERE u.benutzer_id = $1 AND u.geloescht_am IS NULL AND e.geloescht_am IS NULL AND e.begonnen_am >= now() - interval '${TAGE} days'`,
    satz: `SELECT s.* FROM satz s JOIN einheit_uebung u ON u.id = s.einheit_uebung_id JOIN einheit e ON e.id = u.einheit_id WHERE s.benutzer_id = $1 AND s.geloescht_am IS NULL AND e.begonnen_am >= now() - interval '${TAGE} days'`,
    rueckmeldung: `SELECT r.* FROM rueckmeldung r JOIN einheit_uebung u ON u.id = r.id JOIN einheit e ON e.id = u.einheit_id WHERE r.benutzer_id = $1 AND r.geloescht_am IS NULL AND e.begonnen_am >= now() - interval '${TAGE} days'`,
    test_ergebnis: `SELECT * FROM test_ergebnis WHERE benutzer_id = $1 AND geloescht_am IS NULL AND gemessen_am >= now() - interval '${TAGE} days'`,
    // Notizen und Favoriten braucht der Coach nicht
    coach_zustand: `SELECT * FROM coach_zustand WHERE benutzer_id = $1 AND geloescht_am IS NULL AND schluessel !~ '^(notiz|favorit):'`,
    entscheidung: `SELECT d.* FROM entscheidung d JOIN einheit e ON e.id = d.einheit_id WHERE d.benutzer_id = $1 AND d.geloescht_am IS NULL AND e.begonnen_am >= now() - interval '${TAGE} days'`
  }
  const z = {}
  for (const [t, sql] of Object.entries(abfragen)) {
    const { rows } = await db.query(sql, [ich])
    z[t] = rows.map(r => { const a = ausgabe(t, r); return { id: a.id, geaendert_geraet: a.geaendert_geraet, daten: a.daten } })
  }
  return z
}

/**
 * Höchstens so viel Verlauf liest der Coach im Server (Prüfbericht S3): Übungen der Einheiten und Sätze im Zeitraum. Das ist mehr
 * als das Dreifache von täglich zwei Einheiten mit acht Übungen zu vier Sätzen; darüber plant der Server nicht, damit eine einzige
 * Anfrage den Speicher des Dienstes nicht füllt (die Tabellengrenzen des Abgleichs liegen höher, GRENZEN in abgleich.js).
 */
export const COACH_GRENZEN = { uebungen: 20_000, saetze: 80_000 }

/** Übersicht für den Coach: alle Ausführungen (auch ausgeblendete und entfallene zählen als frühere Belastung), wählbar nur die Auswahl. Entfallene sind markiert: Sie sind weder Ziel noch Teil einer neuen Einheit. */
export function coachUebersicht(katalog) {
  return katalog.map(u => ({ id: u.id, name: u.name, grund_id: u.grund_id, grunduebung: u.grunduebung, level: u.level, muskeln_primaer: u.muskeln_primaer,
    muskeln_sekundaer: u.muskeln_sekundaer, animation: u.animation, coach: u.coach, waehlbar: u.im_image && !u.ausgeblendet && u.liste === 'Auswahl', ...(u.im_image ? {} : { entfallen: true }) }))
}

/**
 * Bedarf an Geräten je Ort für „Heute nicht verfügbar“ (02_Geraeteprofil; Paket E1): die heute gewählten, nicht gesperrten
 * Geräte je Funktion und je verfügbarer Ausführung die Alternativen, die damit gehen (wie bewerten in katalog/regeln.js mit der
 * Bank als Zusatz außer im Garten). Server und App filtern damit gleich (alltag.js: ohneGeraete); die App bekommt ihn mit /offline.
 * Ergebnis {geraete: [{id, name, ort_id}], je: {ort_id: {anbieter, alternativen, uebungen}}}
 */
export async function bedarfJeOrt(db, ich, katalog, orte) {
  const { rows } = await db.query(`SELECT g.id, g.name, g.ort_id, a.funktion FROM geraet g JOIN geraet_ausfuehrung a ON a.geraet_id = g.id
      JOIN geraeteauswahl w ON w.ausfuehrung_id = a.id AND w.benutzer_id = $1 AND w.geloescht_am IS NULL AND w.gewaehlt
     WHERE NOT g.gesperrt ORDER BY g.name, g.id`, [ich])
  const geraete = new Map(), anbieter = {}
  for (const r of rows) {
    geraete.set(r.id, { id: r.id, name: r.name, ort_id: r.ort_id })
    const an = (anbieter[r.ort_id] ??= {})
    ;(an[r.funktion] ??= []).push(r.id)
  }
  const je = {}
  for (const o of orte) {
    if (!o.id) continue
    const an = anbieter[o.id] || {}
    const alternativen = [], index = new Map(), uebungen = {}
    for (const u of katalog) {
      if (!(u.im_image && !u.ausgeblendet && u.liste === 'Auswahl') || !u.alternativen) continue
      const zusatz = o.katalog_ort === 'garten' ? [] : (u.bank_zusatz || [])
      const alts = []
      for (const a of u.alternativen) {
        const noetig = [...new Set([...a, ...zusatz])].sort()
        if (!noetig.every(f => an[f]?.length)) continue
        const k = noetig.join(',')
        if (!index.has(k)) { index.set(k, alternativen.length); alternativen.push(noetig) }
        alts.push(index.get(k))
      }
      if (alts.length) uebungen[u.id] = [...new Set(alts)]
    }
    je[o.id] = { anbieter: an, alternativen, uebungen }
  }
  return { geraete: [...geraete.values()], je }
}

export default async function (app) {
  const { pool } = app

  app.post('/coach/vorschlag', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: {
      body: { type: 'object', required: ['aktion', 'zone'], additionalProperties: false, properties: {
        aktion: { enum: ['vorschlag', 'test', 'verlauf'] }, minuten: { type: ['integer', 'null'], minimum: 0, maximum: 600 },
        ort_id: { ...UUID, type: ['string', 'null'] }, ziel_id: { ...UUID, type: ['string', 'null'] }, zone: { type: 'string', maxLength: 64 },
        // „Andere Einheit“: diese Übungen treten für diese Anfrage zurück
        andere: { type: 'array', maxItems: 60, uniqueItems: true, items: { type: 'string', pattern: KATALOG_ID } },
        heute: { type: 'object', additionalProperties: false, properties: {
          frei: { type: 'boolean' }, akute_beschwerden: { type: 'boolean' }, ausnahme: { enum: ['training_heute', 'test_heute'] },
          notiz: { type: 'string', maxLength: 300, pattern: '^[^\\u0000]*$' }, ruhig: { type: 'boolean' },
          muede: { type: 'array', maxItems: 8, uniqueItems: true, items: { enum: ['finger_griff', 'zug', 'schulter', 'druck', 'beine', 'rumpf', 'allgemein'] } } } } } },
      response: { 200: { type: 'object', properties: { entscheidung: { type: 'object', additionalProperties: true } } } }
    }
  }, async (req) => {
    const ich = req.benutzer.id
    const b = req.body
    if (!zoneGueltig(b.zone)) throw new Fehler(400, 'fehler.eingabe')
    const katalog = await app.katalogBestand.liste()
    const { orte, je } = await bewertungLesen(pool, ich)
    const ort = b.ort_id ? orte.filter(o => o.id === b.ort_id) : orte
    if (b.ort_id && !ort.length) throw new Fehler(400, 'fehler.eingabe')
    // Eigene Übungen kennt der Coach nur als frühere Belastung (waehlbar: false): keine automatische Auswahl ohne geprüfte Bereiche.
    // Wie auf dem Gerät: die eigenen auch gelöscht (sie stehen im Verlauf), fremde nur freigegeben und nicht gelöscht.
    // Nur die Felder, die Übersicht und Merkmale brauchen (KURZ), nicht den Inhalt der Übung (bis 60 KB je Übung).
    const { rows: eigene } = await pool.query(`SELECT ${EIGENE_KURZ} FROM eigene_uebung WHERE benutzer_id = $1 OR (status = 'freigegeben' AND geloescht_am IS NULL)`, [ich])
    const uebungen = [...coachUebersicht(katalog), ...eigene.map(r => ({ ...eigeneUebersicht(r), waehlbar: false }))]
    let verfuegbar = []
    for (const u of katalog) if (u.im_image && !u.ausgeblendet && u.liste === 'Auswahl' && statusJeOrt(u, ort, je).best.status === 'verfuegbar') verfuegbar.push(u.id)
    // Heute nicht verfügbare Geräte (nur für heute und nur für mich): je Ort ohne diese Geräte, wie auf dem Gerät.
    const { rows: [hz] } = await pool.query(`SELECT daten FROM coach_zustand WHERE benutzer_id = $1 AND schluessel = 'heute' AND geloescht_am IS NULL`, [ich])
    const ohne = heuteZustand(hz?.daten, { jetzt: new Date().toISOString(), zone: b.zone }).geraete
    if (ohne.length && ort.some(o => o.id)) {
      const jeOrt = {}
      for (const o of ort) if (o.id) jeOrt[o.id] = katalog.filter(u => u.im_image && !u.ausgeblendet && u.liste === 'Auswahl' && statusJeOrt(u, [o], je).best.status === 'verfuegbar').map(u => u.id)
      verfuegbar = vereinigt(ohneGeraete(jeOrt, (await bedarfJeOrt(pool, ich, katalog, ort)).je, ohne))
    }
    // Mehrere Orte und keiner gewählt: erst den Ort erfragen, damit eine Einheit nicht Keller und Garten mischt (08).
    const ortFehlt = !b.ort_id && orte.filter(o => o.id).length > 1
    const { rows: [k] } = await pool.query(`SELECT wert FROM einstellung WHERE schluessel = 'katalog'`)
    return fuerPerson(pool, ich, async (c) => {
      // Erst zählen, dann lesen (dieselben Bedingungen wie zeilenLesen)
      const { rows: [m] } = await c.query(`SELECT
          (SELECT count(*) FROM einheit_uebung u JOIN einheit e ON e.id = u.einheit_id WHERE u.benutzer_id = $1 AND u.geloescht_am IS NULL
             AND e.geloescht_am IS NULL AND e.begonnen_am >= now() - interval '${TAGE} days')::int AS uebungen,
          (SELECT count(*) FROM satz s JOIN einheit_uebung u ON u.id = s.einheit_uebung_id JOIN einheit e ON e.id = u.einheit_id
             WHERE s.benutzer_id = $1 AND s.geloescht_am IS NULL AND e.begonnen_am >= now() - interval '${TAGE} days')::int AS saetze`, [ich])
      if (m.uebungen > COACH_GRENZEN.uebungen || m.saetze > COACH_GRENZEN.saetze) throw new Fehler(400, 'coach.zu_viel_verlauf')
      const z = await zeilenLesen(c, ich)
      const jetzt = new Date().toISOString()
      const d = { ...entscheide(eingabeAusZeilen(z, { uebungen, verfuegbar, version: k?.wert.version ?? null, jetzt, zone: b.zone, anfrage: { ...b, ort_fehlt: ortFehlt } })),
        ort_id: b.ort_id ?? null, ziel_id: b.ziel_id ?? null, anfrage: { aktion: b.aktion, minuten: b.minuten ?? null, ort_id: b.ort_id ?? null, ziel_id: b.ziel_id ?? null, heute: b.heute || {}, ...(b.andere?.length ? { andere: b.andere } : {}) } }
      // Nur ein offener Vorgang je Tag (08, Abschnitt 4): eine neue Anfrage ist eine neue Fassung desselben offenen Vorschlags.
      const { rows: offen } = await c.query(`SELECT id, zeit FROM entscheidung WHERE benutzer_id = $1 AND geloescht_am IS NULL AND einheit_id IS NULL
          AND zurueckgezogen_am IS NULL AND zeit >= now() - interval '36 hours' ORDER BY zeit DESC`, [ich])
      const heute = lokal(jetzt, b.zone).datum
      const alt = offen.find(o => lokal(o.zeit, b.zone).datum === heute)
      const werte = [ich, jetzt, d.art, d.regelversion, d.katalogstand, d.grund.schluessel, JSON.stringify(d)]
      const { rows: [r] } = alt
        ? await c.query(`UPDATE entscheidung SET zeit = $2, art = $3, regelversion = $4, katalogstand = $5, grund = $6, daten = $7, herkunft = 'app', geaendert_geraet = NULL
            WHERE id = $8 AND benutzer_id = $1 RETURNING *`, [...werte, alt.id])
        : await c.query(`INSERT INTO entscheidung (id, benutzer_id, zeit, art, regelversion, katalogstand, grund, daten) VALUES (uuidv7(), $1, $2, $3, $4, $5, $6, $7) RETURNING *`, werte)
      return { entscheidung: ausgabe('entscheidung', r) }
    })
  })
}
