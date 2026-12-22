// Gerätebestand der Installation (Admins pflegen Orte, Geräte, Funktionen) und Geräteauswahl je Benutzer.
import { transaktion } from '../db.js'
import { Fehler } from '../hilfen.js'
import { FUNKTIONEN, TYPEN } from '../katalog/regeln.js'
import { protokoll } from './sitzung.js'
import { alleBenutzerSperren, benutzerSperre } from './abgleich.js'
import { standardErgaenzen } from '../katalog/standardgeraete.js'

const ID = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } }
const TEXT = (max) => ({ type: ['string', 'null'], maxLength: max })
const FUNKTION = { type: 'string', enum: Object.keys(FUNKTIONEN) }
const ORT_FELDER = {
  name: { type: 'string', minLength: 1, maxLength: 60, pattern: '\\S' },
  art: { enum: ['drinnen', 'draussen'] },
  katalog_ort: { enum: ['keller', 'garten', null] },
  reihenfolge: { type: 'integer', minimum: 0, maximum: 1000 }
}
const GERAET_FELDER = {
  name: { type: 'string', minLength: 1, maxLength: 80, pattern: '\\S' },
  hersteller: TEXT(80), modell: TEXT(80), beschreibung: TEXT(2000),
  link: { type: ['string', 'null'], maxLength: 500, pattern: '^https://[^\\s<>"]+$' },
  reihenfolge: { type: 'integer', minimum: 0, maximum: 1000 },
  funktionen: { type: 'array', maxItems: 40, uniqueItems: true, items: FUNKTION }
}
const ANTWORT = {
  type: 'object',
  properties: {
    orte: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, name: { type: 'string' }, art: { type: 'string' }, katalog_ort: { type: ['string', 'null'] }, reihenfolge: { type: 'integer' },
      geraete: { type: 'array', items: { type: 'object', properties: {
        id: { type: 'string' }, typ: { type: 'string' }, name: { type: 'string' }, hersteller: { type: ['string', 'null'] }, modell: { type: ['string', 'null'] },
        link: { type: ['string', 'null'] }, beschreibung: { type: ['string', 'null'] }, gesperrt: { type: 'boolean' }, sperrgrund: { type: ['string', 'null'] },
        funktionen: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, funktion: { type: 'string' }, name: { type: 'string' }, gewaehlt: { type: 'boolean' } } } }
      } } }
    } } },
    funktionen: { type: 'object', additionalProperties: { type: 'object', properties: { name: { type: 'string' }, bereich: { type: 'string' } } } },
    typen: { type: 'object', additionalProperties: { type: 'object', properties: { name: { type: 'string' }, funktionen: { type: 'array', items: { type: 'string' } } } } }
  }
}

/** Bestand samt persönlicher Auswahl. Den Sperrgrund sehen nur Admins. */
export async function bestandLesen(db, benutzer) {
  const { rows: orte } = await db.query('SELECT id, name, art, katalog_ort, reihenfolge FROM ort ORDER BY reihenfolge, name')
  const { rows: geraete } = await db.query(
    'SELECT id, ort_id, typ, name, hersteller, modell, link, beschreibung, gesperrt, sperrgrund FROM geraet ORDER BY reihenfolge, name')
  const { rows: funktionen } = await db.query(
    `SELECT a.id, a.geraet_id, a.funktion, a.name, COALESCE(w.gewaehlt, false) AS gewaehlt
       FROM geraet_ausfuehrung a LEFT JOIN geraeteauswahl w ON w.ausfuehrung_id = a.id AND w.benutzer_id = $1 AND w.geloescht_am IS NULL
      ORDER BY a.funktion`, [benutzer.id])
  const admin = benutzer.rolle === 'admin'
  return {
    orte: orte.map(o => ({
      ...o,
      geraete: geraete.filter(g => g.ort_id === o.id).map(g => ({
        ...g, sperrgrund: admin ? g.sperrgrund : null,
        funktionen: funktionen.filter(f => f.geraet_id === g.id).map(f => ({ ...f, name: f.name || FUNKTIONEN[f.funktion]?.name || f.funktion }))
      }))
    })),
    funktionen: FUNKTIONEN,
    typen: TYPEN
  }
}

/** Je Ort: Funktion → {bestand, gesperrt (alle anbietenden Geräte gesperrt), gewaehlt (von der Person bei einem freien Gerät gewählt)}. */
export async function funktionenJeOrt(db, benutzerId) {
  const { rows } = await db.query(
    `SELECT g.ort_id, a.funktion, bool_and(g.gesperrt) AS gesperrt, bool_or(NOT g.gesperrt AND COALESCE(w.gewaehlt, false)) AS gewaehlt
       FROM geraet g JOIN geraet_ausfuehrung a ON a.geraet_id = g.id
       LEFT JOIN geraeteauswahl w ON w.ausfuehrung_id = a.id AND w.benutzer_id = $1 AND w.geloescht_am IS NULL
      GROUP BY g.ort_id, a.funktion`, [benutzerId])
  const je = new Map()
  for (const r of rows) {
    if (!je.has(r.ort_id)) je.set(r.ort_id, new Map())
    je.get(r.ort_id).set(r.funktion, { bestand: true, gesperrt: r.gesperrt, gewaehlt: r.gewaehlt })
  }
  return je
}

async function funktionenSetzen(c, geraetId, liste) {
  await c.query('DELETE FROM geraet_ausfuehrung WHERE geraet_id = $1 AND NOT (funktion = ANY($2))', [geraetId, liste])
  for (const f of liste) await c.query('INSERT INTO geraet_ausfuehrung (geraet_id, funktion) VALUES ($1, $2) ON CONFLICT DO NOTHING', [geraetId, f])
}

export default async function (app) {
  const { pool } = app
  const admin = { recht: 'admin' }
  const geaendert = () => app.katalogBestand?.ungueltig?.()

  app.get('/geraete', { schema: { response: { 200: ANTWORT } } }, async (req) => bestandLesen(pool, req.benutzer))

  app.post('/orte', {
    config: admin,
    schema: { body: { type: 'object', required: ['name'], additionalProperties: false, properties: {
      ...ORT_FELDER, standardgeraete: { type: 'boolean', description: 'gleich alle Geräte eintragen, zu denen der Katalog hier Übungen hat' } } } }
  }, async (req, reply) => {
    const { name, art = 'drinnen', katalog_ort = null, reihenfolge = 0, standardgeraete = false } = req.body
    try {
      const id = await transaktion(pool, async (c) => {
        const { rows } = await c.query('INSERT INTO ort (name, art, katalog_ort, reihenfolge) VALUES ($1, $2, $3, $4) RETURNING id', [name.trim(), art, katalog_ort, reihenfolge])
        const geraete = standardgeraete ? await standardErgaenzen(c, { id: rows[0].id, art }) : 0
        await protokoll(c, req.benutzer.id, 'ort.angelegt', rows[0].id, { name: name.trim(), ...(standardgeraete ? { geraete } : {}) })
        return rows[0].id
      })
      if (standardgeraete) geaendert()
      reply.code(201)
      return { id }
    } catch (err) { if (err.code === '23505') throw new Fehler(409, 'ort.name_vergeben'); throw err }
  })

  app.patch('/orte/:id', {
    config: admin,
    schema: { params: ID, body: { type: 'object', minProperties: 1, additionalProperties: false, properties: ORT_FELDER } }
  }, async (req) => {
    const b = req.body
    try {
      const r = await pool.query(`UPDATE ort SET name = COALESCE($2, name), art = COALESCE($3, art),
        katalog_ort = CASE WHEN $4 THEN $5 ELSE katalog_ort END, reihenfolge = COALESCE($6, reihenfolge) WHERE id = $1`,
      [req.params.id, b.name?.trim() ?? null, b.art ?? null, 'katalog_ort' in b, b.katalog_ort ?? null, b.reihenfolge ?? null])
      if (!r.rowCount) throw new Fehler(404, 'ort.unbekannt')
    } catch (err) { if (err.code === '23505') throw new Fehler(409, 'ort.name_vergeben'); throw err }
    geaendert()
    return { ok: true }
  })

  // Fehlende Geräte des Standardbestands an einem Ort ergänzen (Vorhandenes bleibt, ausgewählt wird nichts).
  app.post('/orte/:id/standardgeraete', {
    config: admin, schema: { params: ID, response: { 200: { type: 'object', properties: { anzahl: { type: 'integer' } } } } }
  }, async (req) => {
    const anzahl = await transaktion(pool, async (c) => {
      const { rows: [o] } = await c.query('SELECT id, art FROM ort WHERE id = $1 FOR UPDATE', [req.params.id])
      if (!o) throw new Fehler(404, 'ort.unbekannt')
      const n = await standardErgaenzen(c, o)
      if (n) await protokoll(c, req.benutzer.id, 'ort.geraete_ergaenzt', o.id, { geraete: n })
      return n
    })
    if (anzahl) geaendert()
    return { anzahl }
  })

  // Löschen ändert über Fremdschlüssel Zeilen der Benutzer (ort_id wird leer): unter der Sperre aller Benutzer,
  // damit die Änderungsnummern für den Abgleich in Reihenfolge sichtbar werden.
  app.delete('/orte/:id', { config: admin, schema: { params: ID } }, async (req, reply) => {
    await transaktion(pool, async (c) => {
      await alleBenutzerSperren(c)
      const r = await c.query('DELETE FROM ort WHERE id = $1 RETURNING name', [req.params.id])
      if (!r.rowCount) throw new Fehler(404, 'ort.unbekannt')
      await protokoll(c, req.benutzer.id, 'ort.geloescht', null, { name: r.rows[0].name })
    })
    geaendert()
    reply.code(204)
  })

  app.post('/geraete', {
    config: admin,
    schema: { body: { type: 'object', required: ['ort_id', 'typ', 'name'], additionalProperties: false, properties: {
      ort_id: { type: 'string', format: 'uuid' }, typ: { type: 'string', enum: Object.keys(TYPEN) }, ...GERAET_FELDER } } }
  }, async (req, reply) => {
    const b = req.body
    const id = await transaktion(pool, async (c) => {
      const { rows: [o] } = await c.query('SELECT id FROM ort WHERE id = $1', [b.ort_id])
      if (!o) throw new Fehler(404, 'ort.unbekannt')
      const { rows } = await c.query(
        `INSERT INTO geraet (ort_id, typ, name, hersteller, modell, link, beschreibung, reihenfolge) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [b.ort_id, b.typ, b.name.trim(), b.hersteller || null, b.modell || null, b.link || null, b.beschreibung || null, b.reihenfolge ?? 0])
      await funktionenSetzen(c, rows[0].id, b.funktionen ?? TYPEN[b.typ].funktionen)
      await protokoll(c, req.benutzer.id, 'geraet.angelegt', rows[0].id, { typ: b.typ })
      return rows[0].id
    })
    geaendert()
    reply.code(201)
    return { id }
  })

  app.patch('/geraete/:id', {
    config: admin,
    schema: { params: ID, body: { type: 'object', minProperties: 1, additionalProperties: false, properties: {
      ...GERAET_FELDER, ort_id: { type: 'string', format: 'uuid' }, gesperrt: { type: 'boolean' }, sperrgrund: TEXT(200) } } }
  }, async (req) => {
    const b = req.body
    await transaktion(pool, async (c) => {
      if (b.funktionen) await alleBenutzerSperren(c)
      const { rows: [g] } = await c.query('SELECT id, gesperrt FROM geraet WHERE id = $1 FOR UPDATE', [req.params.id])
      if (!g) throw new Fehler(404, 'geraet.unbekannt')
      if (b.ort_id && !(await c.query('SELECT 1 FROM ort WHERE id = $1', [b.ort_id])).rowCount) throw new Fehler(404, 'ort.unbekannt')
      const setzen = (f) => [f in b, f in b ? (b[f] === '' ? null : b[f]) : null]
      await c.query(`UPDATE geraet SET name = COALESCE($2, name), ort_id = COALESCE($3, ort_id), gesperrt = COALESCE($4, gesperrt),
          reihenfolge = COALESCE($5, reihenfolge),
          hersteller = CASE WHEN $6 THEN $7 ELSE hersteller END, modell = CASE WHEN $8 THEN $9 ELSE modell END,
          link = CASE WHEN $10 THEN $11 ELSE link END, beschreibung = CASE WHEN $12 THEN $13 ELSE beschreibung END,
          sperrgrund = CASE WHEN $14 THEN $15 WHEN $4 = false THEN NULL ELSE sperrgrund END, geaendert_am = now()
        WHERE id = $1`,
      [g.id, b.name?.trim() ?? null, b.ort_id ?? null, b.gesperrt ?? null, b.reihenfolge ?? null,
        ...setzen('hersteller'), ...setzen('modell'), ...setzen('link'), ...setzen('beschreibung'), ...setzen('sperrgrund')])
      if (b.funktionen) await funktionenSetzen(c, g.id, b.funktionen)
      if (b.gesperrt !== undefined && b.gesperrt !== g.gesperrt) await protokoll(c, req.benutzer.id, b.gesperrt ? 'geraet.gesperrt' : 'geraet.freigegeben', g.id)
    })
    geaendert()
    return { ok: true }
  })

  app.delete('/geraete/:id', { config: admin, schema: { params: ID } }, async (req, reply) => {
    await transaktion(pool, async (c) => {
      await alleBenutzerSperren(c)
      const r = await c.query('DELETE FROM geraet WHERE id = $1 RETURNING typ', [req.params.id])
      if (!r.rowCount) throw new Fehler(404, 'geraet.unbekannt')
      await protokoll(c, req.benutzer.id, 'geraet.geloescht', null, { typ: r.rows[0].typ })
    })
    geaendert()
    reply.code(204)
  })

  // Persönliche Auswahl: nur für sich selbst. Unbekannte Funktionen werden abgelehnt, nichts wird stillschweigend übernommen.
  app.put('/ich/geraeteauswahl', {
    schema: {
      body: { type: 'object', required: ['auswahl'], additionalProperties: false, properties: {
        auswahl: { type: 'array', maxItems: 500, items: { type: 'object', required: ['ausfuehrung_id', 'gewaehlt'], additionalProperties: false, properties: {
          ausfuehrung_id: { type: 'string', format: 'uuid' }, gewaehlt: { type: 'boolean' }, geaendert_geraet: { type: 'string', format: 'date-time' } } } } } },
      response: { 200: ANTWORT }
    }
  }, async (req) => {
    const ids = [...new Set(req.body.auswahl.map(a => a.ausfuehrung_id))]
    if (ids.length !== req.body.auswahl.length) throw new Fehler(400, 'fehler.eingabe')
    await transaktion(pool, async (c) => {
      await benutzerSperre(c, req.benutzer.id)
      const { rows } = await c.query('SELECT id FROM geraet_ausfuehrung WHERE id = ANY($1)', [ids])
      if (rows.length !== ids.length) throw new Fehler(404, 'geraet.unbekannt')
      for (const a of req.body.auswahl) {
        await c.query(`INSERT INTO geraeteauswahl (benutzer_id, ausfuehrung_id, gewaehlt, geaendert_geraet, herkunft) VALUES ($1, $2, $3, $4, 'app')
          ON CONFLICT (benutzer_id, ausfuehrung_id) DO UPDATE SET gewaehlt = EXCLUDED.gewaehlt, geaendert_geraet = EXCLUDED.geaendert_geraet,
            herkunft = 'app', geloescht_am = NULL`, [req.benutzer.id, a.ausfuehrung_id, a.gewaehlt, a.geaendert_geraet ?? null])
      }
    })
    return bestandLesen(pool, req.benutzer)
  })
}
