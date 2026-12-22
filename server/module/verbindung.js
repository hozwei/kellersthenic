// Verbindungen zu anderen Apps (Anforderung A8, Konzept Abschnitt 4 „Verbindung“): nur vorbereitet, ab Werk aus.
// Admins legen eine Verbindung an (Name, Richtung, Benutzer), sehen das Token genau einmal, schalten sie ein und aus,
// erneuern das Token oder löschen sie. Die andere App (z. B. die Ernährungs- und Gesundheits-App) meldet sich mit
// „Authorization: Bearer <token>“ an und gleicht über dieselben Änderungsnummern ab wie die Offline-App:
//   lesen:     Messwerte, Sporttage, Einheiten (gemachter Sport) und aus dem Profil nur Größe und Geburtsjahr
//   schreiben: Messwerte und Sporttage (Herkunft verbindung:<id>; Konflikte wie im Abgleich, nichts geht verloren)
// Cookies gelten hier nicht, deshalb auch keine Prüfung der Herkunft (Origin); jeder Zugriff mit Daten steht im Protokoll.
import { randomBytes } from 'node:crypto'
import { transaktion } from '../db.js'
import { Fehler, tokenHash } from '../hilfen.js'
import { protokoll } from './sitzung.js'
import { MESSWERTE, TABELLEN, aenderungenLesen, fuerPerson, korbSchreiben } from './abgleich.js'

/** Tabellen, die eine Verbindung liest bzw. schreibt; aus dem Profil nur diese Felder. */
export const LESEN = ['profil', 'messwert', 'sporttag', 'einheit']
export const SCHREIBEN = ['messwert', 'sporttag']
const PROFIL_FELDER = ['geburtsjahr', 'groesse_cm']
/** Aus Einheiten nur, was „gemachter Sport“ ist; Notizen, Ort, Vorlage und Regelstand bleiben in Kellersthenic. */
const EINHEIT_FELDER = ['name', 'quelle', 'begonnen_am', 'beendet_am']
const PREFIX = 'ksv_'

const UUID = { type: 'string', format: 'uuid' }
const ZEIT = { type: 'string', format: 'date-time', maxLength: 40 }
const ID = { type: 'object', required: ['id'], additionalProperties: false, properties: { id: UUID } }
const NAME = { type: 'string', minLength: 1, maxLength: 80, pattern: '\\S' }
const RICHTUNG = { enum: ['lesen', 'schreiben', 'beide'] }
const BENUTZER_IDS = { type: 'array', maxItems: 500, uniqueItems: true, items: UUID }
const PERSON = { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, anzeigename: { type: 'string' } } }
const VERBINDUNG = {
  type: 'object', properties: {
    id: { type: 'string' }, name: { type: 'string' }, aktiv: { type: 'boolean' }, richtung: { type: 'string' }, token_anfang: { type: 'string' },
    erstellt_am: { type: 'string', format: 'date-time' }, letzter_abgleich: { type: ['string', 'null'], format: 'date-time' },
    token_von: { type: ['string', 'null'] }, benutzer: { type: 'array', items: PERSON }
  }
}
const ZEILE = {
  type: 'object', properties: {
    tabelle: { type: 'string' }, id: { type: 'string' }, version: { type: 'integer' }, aenderung_nr: { type: 'integer' },
    geloescht: { type: 'boolean' }, geaendert_geraet: { type: ['string', 'null'] }, herkunft: { type: 'string' },
    daten: { type: 'object', additionalProperties: true }
  }
}
const ERGEBNIS = { type: 'object', properties: {
  tabelle: { type: 'string' }, id: { type: 'string' }, status: { type: 'string' }, fehler: { type: 'string' },
  gewinner: { enum: ['geraet', 'server'], description: 'Bei gleichzeitiger Änderung: welche Fassung gilt (geraet = die gesendete, server = die gespeicherte).' },
  zeile: { ...ZEILE, type: ['object', 'null'] } } }

/** Neues Token: Präfix, 32 zufällige Byte. Gespeichert werden nur SHA-256 und die ersten Zeichen zum Wiedererkennen. */
function neuesToken() {
  const token = PREFIX + randomBytes(32).toString('base64url')
  return { token, hash: tokenHash(token), anfang: token.slice(0, PREFIX.length + 4) }
}

/** Liest das Token aus „Authorization: Bearer …“ und sucht die eingeschaltete Verbindung. */
export async function verbindungLesen(pool, kopf) {
  const m = /^Bearer (ksv_[A-Za-z0-9_-]{43})$/.exec(String(kopf || ''))
  if (!m) return null
  const { rows: [v] } = await pool.query('SELECT id, name, richtung FROM verbindung WHERE token_hash = $1 AND aktiv', [tokenHash(m[1])])
  return v || null
}

async function liste(db, id = null) {
  const { rows } = await db.query(
    `SELECT v.id, v.name, v.aktiv, v.richtung, v.token_anfang, v.erstellt_am, v.letzter_abgleich, a.name AS token_von,
            COALESCE(json_agg(json_build_object('id', b.id, 'name', b.name, 'anzeigename', b.anzeigename) ORDER BY b.name) FILTER (WHERE b.id IS NOT NULL), '[]') AS benutzer
       FROM verbindung v LEFT JOIN verbindung_benutzer vb ON vb.verbindung_id = v.id LEFT JOIN benutzer b ON b.id = vb.benutzer_id
       LEFT JOIN benutzer a ON a.id = v.erstellt_von
      WHERE $1::uuid IS NULL OR v.id = $1 GROUP BY v.id, a.name ORDER BY v.name`, [id])
  return rows
}

async function benutzerSetzen(c, id, ids) {
  if (ids.length && (await c.query('SELECT count(*)::int AS n FROM benutzer WHERE id = ANY($1)', [ids])).rows[0].n !== ids.length)
    throw new Fehler(400, 'benutzer.unbekannt')
  await c.query('DELETE FROM verbindung_benutzer WHERE verbindung_id = $1', [id])
  if (ids.length) await c.query('INSERT INTO verbindung_benutzer (verbindung_id, benutzer_id) SELECT $1, unnest($2::uuid[])', [id, ids])
}

/** Zeile ohne Inhalt für Verbindungen, die nur schreiben: Kennung, Version und Zeiten reichen, um eine Änderung zu wiederholen. */
const ohneInhalt = ({ daten, ...z }) => z

/** Zeile des Abgleichs → Form für die Verbindung (mit Herkunft; aus dem Profil nur Größe und Geburtsjahr). */
function fuerVerbindung(z) {
  const felder = z.tabelle === 'profil' ? PROFIL_FELDER : z.tabelle === 'einheit' ? EINHEIT_FELDER : null
  const daten = felder ? Object.fromEntries(felder.map(k => [k, z.daten[k] ?? null])) : z.daten
  return { ...z, daten }
}

/** Änderungen seit einer Nummer mit Herkunft je Zeile (damit die andere App ihre eigenen Änderungen erkennt). */
async function lesenMitHerkunft(db, ich, seit, bereinigt = 0) {
  const r = await aenderungenLesen(db, ich, seit, 1000, LESEN, bereinigt)
  return { ...r, aenderungen: r.aenderungen.map(fuerVerbindung) }
}

export default async function (app) {
  const { pool } = app
  const admin = { recht: 'admin' }

  // ---- Verwaltung durch Admins (Einstellungen „Verbindungen“) ----

  app.get('/verbindungen', { config: admin, schema: { response: { 200: { type: 'array', items: VERBINDUNG } } } }, async () => liste(pool))

  app.post('/verbindungen', {
    config: { ...admin, rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: { body: { type: 'object', required: ['name'], additionalProperties: false, properties: { name: NAME, richtung: RICHTUNG, benutzer: BENUTZER_IDS } },
      response: { 201: { type: 'object', properties: { verbindung: VERBINDUNG, token: { type: 'string' } } } } }
  }, async (req, reply) => {
    const { name, richtung = 'beide', benutzer = [] } = req.body
    const t = neuesToken()
    const id = await transaktion(pool, async (c) => {
      let neu
      try {
        neu = (await c.query(`INSERT INTO verbindung (name, token_hash, token_anfang, richtung, erstellt_von) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [name.trim(), t.hash, t.anfang, richtung, req.benutzer.id])).rows[0].id
      } catch (err) { if (err.code === '23505') throw new Fehler(409, 'verbindung.name_vergeben'); throw err }
      await benutzerSetzen(c, neu, benutzer)
      await protokoll(c, req.benutzer.id, 'verbindung.angelegt', neu, { verbindung: neu, name: name.trim(), richtung, benutzer: benutzer.length })
      return neu
    })
    reply.code(201)
    return { verbindung: (await liste(pool, id))[0], token: t.token }
  })

  app.patch('/verbindungen/:id', {
    config: admin,
    schema: { params: ID, body: { type: 'object', minProperties: 1, additionalProperties: false, properties: { name: NAME, aktiv: { type: 'boolean' }, richtung: RICHTUNG, benutzer: BENUTZER_IDS } },
      response: { 200: VERBINDUNG } }
  }, async (req) => {
    const { id } = req.params
    const b = req.body
    await transaktion(pool, async (c) => {
      const { rows: [alt] } = await c.query('SELECT id FROM verbindung WHERE id = $1 FOR UPDATE', [id])
      if (!alt) throw new Fehler(404, 'verbindung.unbekannt')
      try {
        await c.query(`UPDATE verbindung SET name = COALESCE($2, name), aktiv = COALESCE($3, aktiv), richtung = COALESCE($4, richtung) WHERE id = $1`,
          [id, b.name?.trim() ?? null, b.aktiv ?? null, b.richtung ?? null])
      } catch (err) { if (err.code === '23505') throw new Fehler(409, 'verbindung.name_vergeben'); throw err }
      if (b.benutzer) await benutzerSetzen(c, id, b.benutzer)
      await protokoll(c, req.benutzer.id, 'verbindung.geaendert', id, { verbindung: id, ...b, ...(b.benutzer ? { benutzer: b.benutzer.length } : {}) })
    })
    return (await liste(pool, id))[0]
  })

  app.post('/verbindungen/:id/token', {
    config: { ...admin, rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: { params: ID, response: { 200: { type: 'object', properties: { verbindung: VERBINDUNG, token: { type: 'string' } } } } }
  }, async (req) => {
    const t = neuesToken()
    const { rowCount } = await pool.query('UPDATE verbindung SET token_hash = $2, token_anfang = $3, erstellt_von = $4 WHERE id = $1', [req.params.id, t.hash, t.anfang, req.benutzer.id])
    if (!rowCount) throw new Fehler(404, 'verbindung.unbekannt')
    await protokoll(pool, req.benutzer.id, 'verbindung.token_neu', req.params.id, { verbindung: req.params.id })
    return { verbindung: (await liste(pool, req.params.id))[0], token: t.token }
  })

  app.delete('/verbindungen/:id', { config: admin, schema: { params: ID } }, async (req, reply) => {
    const { rows: [v] } = await pool.query('DELETE FROM verbindung WHERE id = $1 RETURNING name', [req.params.id])
    if (!v) throw new Fehler(404, 'verbindung.unbekannt')
    await protokoll(pool, req.benutzer.id, 'verbindung.geloescht', req.params.id, { verbindung: req.params.id, name: v.name })
    return reply.code(204).send()
  })

  app.get('/verbindungen/:id/protokoll', {
    config: admin,
    schema: { params: ID, response: { 200: { type: 'array', items: { type: 'object', properties: {
      zeit: { type: 'string', format: 'date-time' }, aktion: { type: 'string' }, wer: { type: ['string', 'null'] }, ziel: { type: ['string', 'null'] },
      angaben: { type: 'object', additionalProperties: true } } } } } }
  }, async (req) => (await pool.query(
    `SELECT p.zeit, p.aktion, b.name AS wer, z.name AS ziel, p.angaben FROM protokoll p
       LEFT JOIN benutzer b ON b.id = p.wer LEFT JOIN benutzer z ON z.id = p.ziel
      WHERE p.angaben ? 'verbindung' AND p.angaben ->> 'verbindung' = $1::text ORDER BY p.id DESC LIMIT 200`, [req.params.id])).rows)

  // Jede Person sieht im Profil, welche eingeschalteten Verbindungen ihre Daten lesen oder schreiben dürfen.
  app.get('/ich/verbindungen', { schema: { response: { 200: { type: 'array', items: { type: 'object', properties: {
    name: { type: 'string' }, richtung: { type: 'string' } } } } } } }, async (req) => (await pool.query(
    `SELECT v.name, v.richtung FROM verbindung v JOIN verbindung_benutzer vb ON vb.verbindung_id = v.id
      WHERE vb.benutzer_id = $1 AND v.aktiv ORDER BY v.name`, [req.benutzer.id])).rows)

  // ---- Schnittstelle für die andere App (Bearer-Token) ----

  // Ratenbegrenzung je Adresse läuft beim Eingang (onRequest), die Prüfung des Tokens danach (preParsing), noch vor dem
  // Lesen und Prüfen der Eingaben. So bremst die Grenze auch Versuche mit falschem Token.
  const grenze = { recht: 'verbindung', rateLimit: { max: 120, timeWindow: '1 minute' } }
  const tokenPruefen = async (req, reply, nutzlast) => {
    req.verbindung = await verbindungLesen(pool, req.headers.authorization)
    if (!req.verbindung) throw new Fehler(401, 'verbindung.token')
    return nutzlast
  }
  /** Person der Verbindung; fremde oder unbekannte IDs sehen gleich aus (404). */
  async function person(req) {
    const { rows: [b] } = await pool.query(
      `SELECT b.id FROM verbindung_benutzer vb JOIN benutzer b ON b.id = vb.benutzer_id WHERE vb.verbindung_id = $1 AND b.id = $2 AND b.aktiv`,
      [req.verbindung.id, req.params.id])
    if (!b) throw new Fehler(404, 'benutzer.unbekannt')
    return b.id
  }
  const darfLesen = (v) => v.richtung !== 'schreiben'
  const darfSchreiben = (v) => v.richtung !== 'lesen'
  const merken = (id) => pool.query('UPDATE verbindung SET letzter_abgleich = now() WHERE id = $1', [id])

  app.get('/verbindung/ich', {
    config: grenze, preParsing: tokenPruefen,
    schema: { summary: 'Angaben zur eigenen Verbindung', description: 'Name, Richtung, die zugeordneten Personen, die Messarten mit ihrer Einheit und welche Tabellen die Verbindung lesen und schreiben darf.', response: { 200: { type: 'object', properties: {
      id: { type: 'string' }, name: { type: 'string' }, richtung: { type: 'string' }, benutzer: { type: 'array', items: PERSON },
      messarten: { type: 'object', additionalProperties: { type: 'string' } }, lesen: { type: 'array', items: { type: 'string' } },
      schreiben: { type: 'array', items: { type: 'string' } } } } } }
  }, async (req) => {
    const v = req.verbindung
    const { rows } = await pool.query(`SELECT b.id, b.name, b.anzeigename FROM verbindung_benutzer vb JOIN benutzer b ON b.id = vb.benutzer_id
      WHERE vb.verbindung_id = $1 AND b.aktiv ORDER BY b.name`, [v.id])
    await merken(v.id)
    await protokoll(pool, null, 'verbindung.personen', null, { verbindung: v.id, anzahl: rows.length })
    return { id: v.id, name: v.name, richtung: v.richtung, benutzer: rows, messarten: MESSWERTE,
      lesen: darfLesen(v) ? LESEN : [], schreiben: darfSchreiben(v) ? SCHREIBEN : [] }
  })

  app.get('/verbindung/benutzer/:id/aenderungen', {
    config: grenze, preParsing: tokenPruefen,
    schema: { summary: 'Änderungen einer Person seit einer Änderungsnummer lesen',
      description: 'Liefert Messwerte, Sporttage, Einheiten und aus dem Profil nur Größe und Geburtsjahr mit aenderung_nr > seit, höchstens 1000; bei mehr=true mit stand weiterfragen. Gelöschte Zeilen kommen als geloescht=true. herkunft nennt, wer zuletzt geschrieben hat (app, admin oder verbindung:<id>).', params: ID, querystring: { type: 'object', additionalProperties: false, properties: { seit: { type: 'string', pattern: '^[0-9]{1,15}$' }, bereinigt: { type: 'string', pattern: '^[0-9]{1,15}$' } } },
      response: { 200: { type: 'object', properties: { aenderungen: { type: 'array', items: ZEILE }, stand: { type: 'integer' }, mehr: { type: 'boolean' }, voll: { type: 'boolean', description: 'true: Gelöschte Einträge älter als 30 Tage sind entfernt und der Stand seit ist älter. Dann ab seit=0 alles neu lesen, dabei bereinigt (aus dieser Antwort) mitschicken, und Einträge verwerfen, die danach fehlen.' }, bereinigt: { type: 'integer' } } } } }
  }, async (req) => {
    const v = req.verbindung
    if (!darfLesen(v)) throw new Fehler(403, 'verbindung.richtung')
    const ich = await person(req)
    // Wie beim Schreiben unter der Sperre der Person in einer Transaktion (Prüfbericht S2): Sonst läse jede Tabelle für sich,
    // und eine gleichzeitig geschriebene Änderung mit kleinerer Nummer könnte dauerhaft übersprungen werden.
    const r = await fuerPerson(pool, ich, (c) => lesenMitHerkunft(c, ich, Number(req.query.seit || 0), Number(req.query.bereinigt || 0)))
    await merken(v.id)
    if (r.aenderungen.length) await protokoll(pool, null, 'verbindung.gelesen', ich, { verbindung: v.id, anzahl: r.aenderungen.length })
    return r
  })

  app.post('/verbindung/benutzer/:id/aenderungen', {
    config: grenze, preParsing: tokenPruefen, bodyLimit: 1024 * 1024,
    schema: { summary: 'Messwerte und Sporttage einer Person schreiben',
      description: 'Bis zu 300 Änderungen. id ist eine UUID, die die verbundene App selbst vergibt und behält. version_basis ist die zuletzt bekannte Version (neu: null). daten nach #/components/schemas/Messwert bzw. #/components/schemas/Sporttag, alle Felder; geloescht=true ohne daten löscht. Gleiche Änderung zweimal gesendet ändert nichts. Bei gleichzeitiger Änderung gewinnt die spätere geaendert_geraet; die unterlegene Fassung bleibt erhalten (status konflikt). Mit seit kommen danach die Änderungen wie beim Lesen zurück.', params: ID,
      body: { type: 'object', required: ['aenderungen'], additionalProperties: false, properties: {
        seit: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER }, bereinigt: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        aenderungen: { type: 'array', maxItems: 300, items: { type: 'object', required: ['tabelle', 'id'], additionalProperties: false, properties: {
          tabelle: { enum: SCHREIBEN }, id: UUID, version_basis: { type: ['integer', 'null'], minimum: 0 },
          daten: { type: ['object', 'null'] }, geaendert_geraet: { ...ZEIT, type: ['string', 'null'] }, geloescht: { type: 'boolean' } } } } } },
      response: { 200: { type: 'object', properties: {
        ergebnisse: { type: 'array', items: ERGEBNIS }, aenderungen: { type: 'array', items: ZEILE }, stand: { type: 'integer' }, mehr: { type: 'boolean' }, voll: { type: 'boolean', description: 'true: Gelöschte Einträge älter als 30 Tage sind entfernt und der Stand seit ist älter. Dann ab seit=0 alles neu lesen, dabei bereinigt (aus dieser Antwort) mitschicken, und Einträge verwerfen, die danach fehlen.' }, bereinigt: { type: 'integer' } } } } }
  }, async (req) => {
    const v = req.verbindung
    if (!darfSchreiben(v)) throw new Fehler(403, 'verbindung.richtung')
    const ich = await person(req)
    const { aenderungen } = req.body
    const doppelt = new Set()
    for (const e of aenderungen) { const k = e.tabelle + ':' + e.id; if (doppelt.has(k)) throw new Fehler(400, 'fehler.eingabe'); doppelt.add(k) }
    const herkunft = 'verbindung:' + v.id
    // Gerätezeit der anderen App höchstens 5 Minuten in der Zukunft: Eine Zeit weit voraus gewönne sonst jeden späteren
    // Konflikt gegen die App der Person. Spätere Zeiten gelten als jetzt.
    const grenzeZeit = Date.now() + 5 * 60_000
    for (const e of aenderungen) if (e.geaendert_geraet && !(new Date(e.geaendert_geraet).getTime() <= grenzeZeit)) e.geaendert_geraet = new Date().toISOString()
    const r = await fuerPerson(pool, ich, async (c) => {
      const ergebnisse = (await korbSchreiben(c, req, ich, aenderungen, herkunft)).map(e => ({ ...e, zeile: !e.zeile ? null : darfLesen(v) ? fuerVerbindung(e.zeile) : ohneInhalt(e.zeile) }))
      const geschrieben = ergebnisse.filter(e => e.status !== 'abgelehnt').length
      if (aenderungen.length) await protokoll(c, null, 'verbindung.geschrieben', ich, { verbindung: v.id, anzahl: aenderungen.length, uebernommen: geschrieben })
      if (darfLesen(v) && req.body.seit !== undefined) {
        const gelesen = await lesenMitHerkunft(c, ich, req.body.seit, req.body.bereinigt || 0)
        if (gelesen.aenderungen.length) await protokoll(c, null, 'verbindung.gelesen', ich, { verbindung: v.id, anzahl: gelesen.aenderungen.length })
        return { ergebnisse, ...gelesen }
      }
      return { ergebnisse }
    })
    await merken(v.id)
    return r
  })
}

// Schemas der schreibbaren Tabellen für die Doku (OpenAPI): dieselben wie im Abgleich.
export const DATEN_SCHEMAS = Object.fromEntries(SCHREIBEN.map(t => [t, TABELLEN[t].schema]))
