// Gesundheit, Version, Sicherungen.
import { VERSION } from '../version.js'
import { Fehler } from '../hilfen.js'
import * as sicherung from '../sicherung.js'
import { protokoll } from './sitzung.js'

export default async function (app) {
  const { pool, e } = app

  app.get('/gesundheit', { config: { recht: 'oeffentlich' },
    schema: { response: { 200: { type: 'object', properties: { ok: { type: 'boolean' }, version: { type: 'string' } } } } }
  }, async (req, reply) => {
    try { await pool.query('SELECT 1'); return { ok: true, version: VERSION } }
    catch { reply.code(503); return { ok: false, version: VERSION } }
  })

  const SICH = { type: 'object', properties: { name: { type: 'string' }, groesse: { type: 'integer' }, zeit: { type: 'string' } } }

  app.get('/sicherungen', { config: { recht: 'admin' }, schema: { response: { 200: { type: 'array', items: SICH } } } },
    async () => sicherung.liste(e))

  app.post('/sicherungen', { config: { recht: 'admin', rateLimit: { max: 3, timeWindow: '10 minutes' } },
    schema: { response: { 201: { type: 'object', properties: { name: { type: 'string' } } } } }
  }, async (req, reply) => {
    const name = await sicherung.sichern(e, 'hand')
    await protokoll(pool, req.benutzer.id, 'sicherung.angelegt', null, { name })
    reply.code(201)
    return { name }
  })

  app.get('/sicherungen/:name', { config: { recht: 'admin' },
    schema: { params: { type: 'object', required: ['name'], properties: { name: { type: 'string', maxLength: 120 } } } }
  }, async (req, reply) => {
    const fund = await sicherung.oeffnen(e, req.params.name)
    if (!fund) throw new Fehler(404, 'sicherung.unbekannt')
    const { name, datei } = fund
    try {
      await protokoll(pool, req.benutzer.id, 'sicherung.heruntergeladen', null, { name })
      return reply.header('Content-Type', 'application/octet-stream')
        .header('Content-Disposition', `attachment; filename="${name}"`)
        .header('Cache-Control', 'no-store')
        .send(datei.createReadStream())
    } catch (err) {
      await datei.close()
      throw err
    }
  })
}
