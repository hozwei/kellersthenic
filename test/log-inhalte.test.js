// Der Fehlerbehandler schreibt bei Datenbankfehlern keine Zeileninhalte ins Log (eigene Testroute).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import pino from 'pino'
import { umgebung, anfrage } from './hilfe.js'
import { bauen } from '../server/app.js'

test('Datenbankfehler im Log ohne „Failing row contains (…)“, Code und Regel bleiben', async (t) => {
  const u = await umgebung(); t.after(() => u.ende())
  const app = await bauen(u.e, u.pool, { logger: true }), zeilen = []
  app.log[pino.symbols.streamSym] = { write: (z) => zeilen.push(z) }
  app.get('/api/v1/nur-im-test', { config: { recht: 'oeffentlich' } }, async () => u.pool.query(`UPDATE benutzer SET anzeigename = '' WHERE name = 'chef'`))
  await app.ready(); t.after(() => app.close())
  const r = await anfrage(app, 'GET', '/api/v1/nur-im-test', { roh: true })
  assert.equal(r.status, 500)
  const fehler = zeilen.filter(z => z.includes('23514'))
  assert.equal(fehler.length, 1, 'Fehler steht im Log')
  assert.ok(fehler[0].includes('benutzer_anzeigename_check'), 'Name der Regel bleibt lesbar')
  assert.ok(!fehler[0].includes('Failing row') && !fehler[0].includes('scrypt$'), 'Zeileninhalt im Log')
})

test('compose.yaml: Datenbank protokolliert Fehler ohne DETAIL', () => {
  const c = readFileSync(new URL('../compose.yaml', import.meta.url), 'utf8')
  const db = c.slice(c.indexOf('\n  db:\n'), c.indexOf('\nnetworks:'))
  assert.match(db, /^ {4}command: \["postgres", "-c", "log_error_verbosity=terse"\]$/m)
})
