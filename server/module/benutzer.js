// Benutzerverwaltung (nur Admins). Den ersten Admin schützt zusätzlich die Datenbank.
import { transaktion } from '../db.js'
import { Fehler } from '../hilfen.js'
import { hashen, regelVerletzt, zufallsPasswort } from '../passwort.js'
import { alleBenutzerSperren } from './abgleich.js'
import { alleBeenden, protokoll } from './sitzung.js'

const BENUTZER = {
  type: 'object',
  properties: {
    id: { type: 'string' }, name: { type: 'string' }, anzeigename: { type: 'string' }, email: { type: ['string', 'null'] },
    rolle: { type: 'string' }, erster_admin: { type: 'boolean' }, aktiv: { type: 'boolean' }, lokal: { type: 'boolean' },
    oidc: { type: 'boolean' }, passwort_aendern: { type: 'boolean' }, totp: { type: 'boolean' },
    erstellt_am: { type: 'string', format: 'date-time' }, letzte_anmeldung: { type: ['string', 'null'], format: 'date-time' }
  }
}
const AUSWAHL = `SELECT b.id, b.name, b.anzeigename, b.email, b.rolle, b.erster_admin, b.aktiv, (b.passwort_hash IS NOT NULL) AS lokal,
  EXISTS (SELECT 1 FROM oidc_identitaet o WHERE o.benutzer_id = b.id) AS oidc, b.passwort_aendern, (b.totp_seit IS NOT NULL) AS totp, b.erstellt_am, b.letzte_anmeldung FROM benutzer b`
const ID = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } }
const NAME = { type: 'string', pattern: '^[a-z0-9][a-z0-9._-]{1,39}$' }
const ANZEIGE = { type: 'string', minLength: 1, maxLength: 80, pattern: '\\S' }
const EMAIL = { type: ['string', 'null'], maxLength: 254, pattern: '^$|^[^\\s@]+@[^\\s@]+$' }

async function laden(db, id) {
  const { rows } = await db.query(`${AUSWAHL} WHERE b.id = $1`, [id])
  if (!rows[0]) throw new Fehler(404, 'benutzer.unbekannt')
  return rows[0]
}

/** Zweiter Faktor weg, Zwischenschritte und Sitzungen enden (Admin und Befehl im Container). */
export async function totpZuruecksetzen(db, id) {
  await db.query('UPDATE benutzer SET totp_schluessel = NULL, totp_seit = NULL, totp_schritt = NULL, totp_fehler = 0, totp_neu = NULL, totp_neu_bis = NULL WHERE id = $1', [id])
  await db.query('DELETE FROM totp_wiederherstellung WHERE benutzer_id = $1', [id])
  await db.query('DELETE FROM anmeldeschritt WHERE benutzer_id = $1', [id])
  await alleBeenden(db, id)
}

export default async function (app) {
  const { pool } = app
  const admin = { recht: 'admin' }

  app.get('/benutzer', { config: admin, schema: { response: { 200: { type: 'array', items: BENUTZER } } } },
    async () => (await pool.query(`${AUSWAHL} ORDER BY b.name`)).rows)

  app.post('/benutzer', {
    config: admin,
    schema: { body: { type: 'object', required: ['name', 'anzeigename'], additionalProperties: false, properties: {
      name: NAME, anzeigename: ANZEIGE, email: EMAIL, rolle: { enum: ['admin', 'benutzer'] }, passwort: { type: 'string', maxLength: 200 } } },
      response: { 201: { type: 'object', properties: { benutzer: BENUTZER, passwort: { type: ['string', 'null'] } } } } }
  }, async (req, reply) => {
    const { name, anzeigename, email = null, rolle = 'benutzer' } = req.body
    let passwort = req.body.passwort
    const erzeugt = !passwort
    if (erzeugt) passwort = zufallsPasswort()
    const regel = regelVerletzt(passwort, [name, anzeigename, email])
    if (regel) throw new Fehler(400, regel)
    let id
    try {
      const { rows } = await pool.query(
        // Startpasswort gilt 72 Stunden (ASVS 6.4.1; Audit N2)
        `INSERT INTO benutzer (name, anzeigename, email, rolle, passwort_hash, passwort_aendern, einmal_bis) VALUES ($1, $2, $3, $4, $5, true, now() + interval '72 hours') RETURNING id`,
        [name, anzeigename.trim(), email || null, rolle, await hashen(passwort)])
      id = rows[0].id
    } catch (err) {
      if (err.code === '23505') throw new Fehler(409, 'benutzer.name_vergeben')
      throw err
    }
    await protokoll(pool, req.benutzer.id, 'benutzer.angelegt', id, { rolle })
    reply.code(201)
    return { benutzer: await laden(pool, id), passwort: erzeugt ? passwort : null }
  })

  app.patch('/benutzer/:id', {
    config: admin,
    schema: { params: ID, body: { type: 'object', minProperties: 1, additionalProperties: false, properties: {
      anzeigename: ANZEIGE, email: EMAIL, rolle: { enum: ['admin', 'benutzer'] }, aktiv: { type: 'boolean' } } },
      response: { 200: BENUTZER } }
  }, async (req) => {
    const { id } = req.params
    return transaktion(pool, async (c) => {
      const { rows } = await c.query('SELECT id, rolle, aktiv, erster_admin FROM benutzer WHERE id = $1 FOR UPDATE', [id])
      const alt = rows[0]
      if (!alt) throw new Fehler(404, 'benutzer.unbekannt')
      const b = req.body
      if (alt.erster_admin && ((b.rolle && b.rolle !== 'admin') || b.aktiv === false)) throw new Fehler(409, 'benutzer.erster_admin')
      if (id === req.benutzer.id && b.aktiv === false) throw new Fehler(409, 'benutzer.selbst')
      await c.query(`UPDATE benutzer SET anzeigename = COALESCE($2, anzeigename), email = CASE WHEN $3 THEN $4 ELSE email END,
        rolle = COALESCE($5, rolle), aktiv = COALESCE($6, aktiv) WHERE id = $1`,
        [id, b.anzeigename?.trim() ?? null, 'email' in b, b.email || null, b.rolle ?? null, b.aktiv ?? null])
      const rolleNeu = b.rolle && b.rolle !== alt.rolle
      if (rolleNeu || b.aktiv === false) await alleBeenden(c, id, id === req.benutzer.id ? req.sitzungHash : null)
      if (rolleNeu) await protokoll(c, req.benutzer.id, 'benutzer.rolle', id, { von: alt.rolle, zu: b.rolle })
      if (b.aktiv !== undefined && b.aktiv !== alt.aktiv) await protokoll(c, req.benutzer.id, b.aktiv ? 'benutzer.aktiviert' : 'benutzer.deaktiviert', id)
      return laden(c, id)
    })
  })

  app.post('/benutzer/:id/passwort', {
    config: admin,
    schema: { params: ID, response: { 200: { type: 'object', properties: { passwort: { type: 'string' } } } } }
  }, async (req) => {
    const { id } = req.params
    const b = await laden(pool, id)
    if (b.erster_admin) throw new Fehler(409, 'benutzer.erster_admin_passwort')
    if (b.oidc && !b.lokal) throw new Fehler(409, 'benutzer.nur_oidc')
    const passwort = zufallsPasswort()
    const hash = await hashen(passwort)
    // in einer Transaktion: ohne beendete Sitzungen kein neues Passwort (Audit N31)
    await transaktion(pool, async (c) => {
      await c.query(`UPDATE benutzer SET passwort_hash = $2, passwort_aendern = true, einmal_bis = now() + interval '72 hours' WHERE id = $1`, [id, hash])
      await alleBeenden(c, id)
      await c.query('DELETE FROM anmeldeschritt WHERE benutzer_id = $1', [id])
      await c.query('DELETE FROM anmeldeversuch WHERE name = $1', [b.name])
      await protokoll(c, req.benutzer.id, 'benutzer.passwort_zurueckgesetzt', id)
    })
    return { passwort }
  })

  // Zweiten Faktor eines Benutzers zurücksetzen (Handy verloren): Schlüssel und Wiederherstellungscodes weg, alle
  // Sitzungen enden; bei der nächsten Anmeldung richtet er ihn neu ein. Vorher die Person sicher erkennen (ASVS 6.4.4,
  // Doku Administration). Den ersten Admin und sich selbst nicht (dafür kellersthenic totp-zuruecksetzen bzw. Konto).
  app.post('/benutzer/:id/totp-zuruecksetzen', { config: admin, schema: { params: ID } }, async (req) => {
    const { id } = req.params
    const b = await laden(pool, id)
    if (b.erster_admin) throw new Fehler(409, 'benutzer.erster_admin_totp')
    if (id === req.benutzer.id) throw new Fehler(409, 'benutzer.selbst')
    await transaktion(pool, async (c) => {
      await totpZuruecksetzen(c, id)
      await protokoll(c, req.benutzer.id, 'benutzer.totp_zurueckgesetzt', id)
    })
    req.log.warn({ sicherheit: 'totp.zurueckgesetzt', benutzer: id, durch: req.benutzer.id }, 'Zweiter Faktor zurückgesetzt')
    return { ok: true }
  })

  // Alle Sitzungen eines Benutzers beenden (ASVS 7.4.5; Audit N10). Die eigene aktuelle Sitzung bleibt.
  app.post('/benutzer/:id/abmelden', { config: admin, schema: { params: ID } }, async (req) => {
    const { id } = req.params
    await laden(pool, id)
    await alleBeenden(pool, id, id === req.benutzer.id ? req.sitzungHash : null)
    await protokoll(pool, req.benutzer.id, 'benutzer.abgemeldet', id)
    return { ok: true }
  })

  app.delete('/benutzer/:id', { config: admin, schema: { params: ID } }, async (req, reply) => {
    const { id } = req.params
    const b = await laden(pool, id)
    if (b.erster_admin) throw new Fehler(409, 'benutzer.erster_admin')
    if (id === req.benutzer.id) throw new Fehler(409, 'benutzer.selbst')
    await transaktion(pool, async (c) => {
      // Freigegebene Übungen nutzen auch andere (Vorlagen, Coach): Sie gehen an den löschenden Admin, alles andere wird gelöscht.
      // Unter der Sperre aller Personen, weil auch Zeilen anderer neue Änderungsnummern bekommen (geprueft_von).
      await alleBenutzerSperren(c)
      const { rowCount: uebungen } = await c.query(`UPDATE eigene_uebung SET benutzer_id = $2, herkunft = 'admin' WHERE benutzer_id = $1 AND status = 'freigegeben' AND geloescht_am IS NULL`, [id, req.benutzer.id])
      await c.query('DELETE FROM benutzer WHERE id = $1', [id])
      await protokoll(c, req.benutzer.id, 'benutzer.geloescht', id, uebungen ? { uebungen_uebertragen: uebungen } : undefined)
    })
    reply.code(204)
  })
}
