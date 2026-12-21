// Eigene Übungen (Anforderung A9, Konzept Abschnitt 4): Der Besitzer legt sie in der App an und ändert sie über den
// Offline-Abgleich (server/module/abgleich.js, Tabelle eigene_uebung). Hier: Einzelansicht für alle, die sie sehen dürfen
// (Besitzer, bei Freigabe jede Person der Installation, Admins immer) und die Prüfung durch Admins (freigeben, mit
// Begründung ablehnen, dabei Felder ändern) mit Protokoll.
import { transaktion } from '../db.js'
import { Fehler } from '../hilfen.js'
import { ausgabe, benutzerSperre, TABELLEN } from './abgleich.js'
import { bewertungLesen, statusJeOrt } from './katalog.js'
import { protokoll } from './sitzung.js'
import { eigeneFuerApp, eigeneUebersicht, eigeneZeile } from '../../gemeinsam/coach/eigene.js'

const ID = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } }
const SP = TABELLEN.eigene_uebung.spalten
const AENDERBAR = ['name', 'daten', 'muskeln_primaer', 'muskeln_sekundaer', 'funktionen', 'orte']

/** Felder für Liste, Bewertung und Coach (eigeneUebersicht, eigeneZeile, eigeneMerkmale, Technik), ohne den Inhalt der Übung (Prüfbericht S3). */
export const KURZ = `id, benutzer_id, name, status, muskeln_primaer, muskeln_sekundaer, funktionen, orte,
  jsonb_build_object('art', daten->'art', 'seite', daten->'seite', 'level', daten->'level', 'technik', daten->'technik') AS daten`

/** Eigene Übungen, die eine Person sehen darf: die eigenen (nicht gelöscht, jeder Status) und alle freigegebenen. kurz: nur KURZ. */
export async function sichtbareEigene(db, ich, { kurz = false } = {}) {
  const { rows } = await db.query(`SELECT ${kurz ? KURZ : '*'} FROM eigene_uebung WHERE geloescht_am IS NULL AND (benutzer_id = $1 OR status = 'freigegeben') ORDER BY name, id`, [ich])
  return rows
}

/** Übersicht (wie katalogBestand.liste) samt Bewertung mit der Geräteauswahl der Person. */
export function eigeneBewerten(rows, ich, orte, je) {
  return rows.map(r => {
    const { liste, best } = statusJeOrt(eigeneZeile(r), orte, je)
    return { zeile: r, uebersicht: { ...eigeneUebersicht(r), mein: r.benutzer_id === ich }, liste, best }
  })
}

const AUSGABE_ADMIN = {
  type: 'object', properties: {
    id: { type: 'string' }, benutzer_id: { type: 'string' }, benutzer: { type: ['string', 'null'] }, name: { type: 'string' }, status: { type: 'string' },
    version: { type: 'integer' }, daten: { type: 'object', additionalProperties: true }, muskeln_primaer: { type: 'array', items: { type: 'string' } },
    muskeln_sekundaer: { type: 'array', items: { type: 'string' } }, funktionen: { type: 'array', items: { type: 'string' } }, orte: { type: 'array', items: { type: 'string' } },
    eingereicht_am: { type: ['string', 'null'], format: 'date-time' }, begruendung: { type: ['string', 'null'] }, geprueft_von: { type: ['string', 'null'] },
    geprueft_am: { type: ['string', 'null'], format: 'date-time' }, geaendert_am: { type: 'string', format: 'date-time' }
  }
}

export default async function (app) {
  const { pool } = app
  const admin = { recht: 'admin' }

  // Einzelansicht in der Form der App (wie ein Katalogblock), mit Verfügbarkeit je Ort für die anfragende Person.
  app.get('/eigene/:id', {
    schema: { params: ID, response: { 200: { type: 'object', properties: {
      uebung: { type: 'object', additionalProperties: true }, mein: { type: 'boolean' }, status: { type: 'string' }, begruendung: { type: ['string', 'null'] }, geloescht: { type: 'boolean' },
      orte: { type: 'array', items: { type: 'object', properties: { ort_id: { type: ['string', 'null'] }, status: { type: 'string' }, aufbau: { type: 'boolean' }, fehlt: { type: 'array', items: { type: 'string' } } } } } } } } }
  }, async (req) => {
    const ich = req.benutzer.id
    // Der Besitzer sieht auch seine gelöschten Übungen (sie stehen in seinem Verlauf), nur lesend.
    const { rows: [r] } = await pool.query('SELECT * FROM eigene_uebung WHERE id = $1', [req.params.id])
    const mein = r?.benutzer_id === ich
    const admin = req.benutzer.rolle === 'admin'
    if (!r || (r.geloescht_am && !mein) || !(mein || r.status === 'freigegeben' || admin)) throw new Fehler(404, 'eigene.unbekannt')
    // Blick eines Admins auf eine nicht freigegebene Übung einer anderen Person: ins Protokoll („Admin sieht alles“, jeder Blick steht dort).
    if (!mein && r.status !== 'freigegeben') await protokoll(pool, ich, 'eigene.angesehen', r.benutzer_id, { uebung: r.id })
    const { orte, je } = await bewertungLesen(pool, ich)
    return { uebung: { ...eigeneFuerApp(r), sprache: r.daten?.sprache || 'de' }, mein, status: r.status, begruendung: mein || admin ? r.begruendung : null, geloescht: !!r.geloescht_am, orte: statusJeOrt(eigeneZeile(r), orte, je).liste }
  })

  // Prüfliste der Admins (Vorgabe: eingereicht). Admins sehen auch private Übungen („Admin sieht alles“).
  app.get('/eigene/pruefung', {
    config: admin,
    schema: { querystring: { type: 'object', additionalProperties: false, properties: { status: { enum: ['eingereicht', 'freigegeben', 'abgelehnt', 'privat', 'alle'] } } },
      response: { 200: { type: 'array', items: AUSGABE_ADMIN } } }
  }, async (req) => {
    const status = req.query.status ?? 'eingereicht'
    const { rows } = await pool.query(
      `SELECT u.*, b.anzeigename AS benutzer FROM eigene_uebung u JOIN benutzer b ON b.id = u.benutzer_id
        WHERE u.geloescht_am IS NULL AND ($1 = 'alle' OR u.status = $1) ORDER BY u.eingereicht_am NULLS LAST, u.name LIMIT 500`, [status])
    if (rows.some(r => r.status === 'privat' && r.benutzer_id !== req.benutzer.id)) await protokoll(pool, req.benutzer.id, 'eigene.private_angesehen', null, { status, anzahl: rows.filter(r => r.status === 'privat').length })
    return rows
  })

  // Entscheidung eines Admins. aktion freigeben: eingereicht oder abgelehnt → freigegeben (für alle sichtbar, ohne Animation).
  // aktion ablehnen: eingereicht oder freigegeben → abgelehnt, immer mit Begründung (auch zum Zurückziehen einer Freigabe).
  // aenderung: Felder, die der Admin dabei ändert (Schema wie im Abgleich). version: Stand, den der Admin gesehen hat.
  app.post('/eigene/:id/pruefung', {
    config: admin,
    schema: { params: ID, body: { type: 'object', required: ['aktion', 'version'], additionalProperties: false, properties: {
      aktion: { enum: ['freigeben', 'ablehnen'] }, version: { type: 'integer', minimum: 1 },
      begruendung: { type: ['string', 'null'], maxLength: 1000 },
      aenderung: { type: 'object', additionalProperties: false, properties: Object.fromEntries(AENDERBAR.map(k => [k, SP[k][1]])) } } } }
  }, async (req) => {
    const { aktion, version } = req.body
    const begruendung = req.body.begruendung?.trim() || null
    if (aktion === 'ablehnen' && (!begruendung || begruendung.length < 3)) throw new Fehler(400, 'eigene.begruendung_fehlt')
    const zeile = await transaktion(pool, async (c) => {
      const { rows: [b] } = await c.query('SELECT benutzer_id FROM eigene_uebung WHERE id = $1', [req.params.id])
      if (!b) throw new Fehler(404, 'eigene.unbekannt')
      // Unter der Sperre des Besitzers: seine Änderungsnummern bleiben in Reihenfolge (Konzept 6).
      await benutzerSperre(c, b.benutzer_id)
      const { rows: [alt] } = await c.query('SELECT * FROM eigene_uebung WHERE id = $1 AND geloescht_am IS NULL FOR UPDATE', [req.params.id])
      if (!alt) throw new Fehler(404, 'eigene.unbekannt')
      if (alt.version !== version) throw new Fehler(409, 'eigene.veraendert')
      const von = aktion === 'freigeben' ? ['eingereicht', 'abgelehnt'] : ['eingereicht', 'freigegeben']
      if (!von.includes(alt.status)) throw new Fehler(409, 'eigene.status')
      const neu = { ...Object.fromEntries(AENDERBAR.map(k => [k, alt[k]])), ...(req.body.aenderung || {}) }
      if (aktion === 'freigeben' && !neu.muskeln_primaer.length) throw new Fehler(400, 'eigene.muskeln_fehlen')
      if ([...neu.muskeln_primaer, ...neu.muskeln_sekundaer].length) {
        const { rows: [m] } = await c.query(`SELECT count(*) FILTER (WHERE schluessel = ANY($1))::int AS bekannt, count(*)::int AS alle FROM begriff WHERE art = 'muskel'`,
          [[...neu.muskeln_primaer, ...neu.muskeln_sekundaer]])
        if (m.alle && m.bekannt !== new Set([...neu.muskeln_primaer, ...neu.muskeln_sekundaer]).size) throw new Fehler(400, 'fehler.eingabe')
      }
      const geaendert = AENDERBAR.filter(k => JSON.stringify(neu[k]) !== JSON.stringify(alt[k]))
      const { rows: [z] } = await c.query(`UPDATE eigene_uebung SET name = $2, daten = $3, muskeln_primaer = $4, muskeln_sekundaer = $5, funktionen = $6, orte = $7,
          status = $8, begruendung = $9, geprueft_von = $10, geprueft_am = now(), herkunft = 'admin', geaendert_geraet = NULL WHERE id = $1 RETURNING *`,
      [alt.id, neu.name, JSON.stringify(neu.daten), neu.muskeln_primaer, neu.muskeln_sekundaer, neu.funktionen, neu.orte,
        aktion === 'freigeben' ? 'freigegeben' : 'abgelehnt', begruendung, req.benutzer.id])
      await protokoll(c, req.benutzer.id, aktion === 'freigeben' ? 'eigene.freigegeben' : 'eigene.abgelehnt', alt.id,
        { benutzer: alt.benutzer_id, von: alt.status, geaendert, begruendung })
      return z
    })
    return { zeile: ausgabe('eigene_uebung', zeile) }
  })

  // Protokoll einer eigenen Übung (Prüfungen, mit Begründung und geänderten Feldern).
  app.get('/eigene/:id/protokoll', {
    config: admin,
    schema: { params: ID, response: { 200: { type: 'array', items: { type: 'object', properties: {
      zeit: { type: 'string', format: 'date-time' }, wer: { type: ['string', 'null'] }, aktion: { type: 'string' }, angaben: { type: 'object', additionalProperties: true } } } } } }
  }, async (req) => (await pool.query(
    `SELECT p.zeit, b.anzeigename AS wer, p.aktion, p.angaben FROM protokoll p LEFT JOIN benutzer b ON b.id = p.wer
      WHERE p.ziel = $1 AND p.aktion LIKE 'eigene.%' ORDER BY p.zeit DESC LIMIT 100`, [req.params.id])).rows)
}
