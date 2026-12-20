import { test } from 'node:test'
import { readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { readdir, writeFile, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import { umgebung, anfrage, adminCookie } from './hilfe.js'
import * as sicherung from '../server/sicherung.js'
import { pool as neuerPool } from '../server/db.js'

test('Sicherung, Aufbewahrung, Download, Wiederherstellen', async (t) => {
  const u = await umgebung({ KS_SICHERUNG_ANZAHL: '2' })
  const befehlPool = neuerPool(u.e.db, 'kellersthenic-befehl')
  t.after(async () => { await befehlPool.end(); await u.ende() })
  const { app, pool, e } = u
  const admin = await adminCookie(app)

  const r = await anfrage(app, 'POST', '/api/v1/sicherungen', { cookie: admin })
  assert.equal(r.status, 201)
  assert.match(r.json.name, /^hand-\d{8}-\d{6}-\d{3}[0-9a-f]{4}\.dump$/, 'Handsicherung zählt nicht zu den nächtlichen')
  const dl = await anfrage(app, 'GET', '/api/v1/sicherungen/' + r.json.name, { cookie: admin })
  assert.equal(dl.status, 200)
  assert.equal(dl.headers['content-type'], 'application/octet-stream')
  assert.equal(dl.body.slice(0, 5), 'PGDMP')
  for (const boese of ['..%2F..%2Fetc%2Fpasswd', 'sicherung-x.dump.teil', 'nicht-da.dump']) {
    assert.equal((await anfrage(app, 'GET', '/api/v1/sicherungen/' + boese, { cookie: admin })).status, 404, boese)
  }

  // Aufbewahrung je Art: nächtliche 2 (Einstellung), Hand und vor-update je 3
  const alt = (n) => join(e.sicherung.ordner, n)
  const dateien = [['sicherung-20260101-000000.dump', 30], ['sicherung-20260102-000000.dump', 20], ['sicherung-20260103-000000.dump', 10],
    ['vor-update-0001-0002-20260101-000000.dump', 25], ['hand-20260101-000000.dump', 40], ['hand-20260102-000000.dump', 39], ['hand-20260103-000000.dump', 38]]
  for (const [n, tage] of dateien) { await writeFile(alt(n), 'x'); const d = new Date(Date.now() - tage * 864e5); await utimes(alt(n), d, d) }
  await sicherung.aufraeumen(e, 'hand-20260101-000000.dump')
  const da = (await readdir(e.sicherung.ordner)).sort()
  assert.deepEqual(da, [r.json.name, 'hand-20260101-000000.dump', 'hand-20260102-000000.dump', 'hand-20260103-000000.dump', 'sicherung-20260102-000000.dump', 'sicherung-20260103-000000.dump', 'vor-update-0001-0002-20260101-000000.dump'].sort(), 'geschützte Datei bleibt')
  await sicherung.aufraeumen(e)
  assert.ok(!(await readdir(e.sicherung.ordner)).includes('hand-20260101-000000.dump'))

  // Wiederherstellen: Änderungen und Tabellen einer späteren Migration verschwinden, vorher wird gesichert
  await pool.query(`INSERT INTO benutzer (name, anzeigename) VALUES ('spaeter', 'Später')`)
  await pool.query(`CREATE TABLE spaetere_migration (x int); INSERT INTO schema_migration (name, pruefsumme) VALUES ('0099_spaeter.sql', 'x')`)
  // läuft der Server noch (Verbindung mit application_name kellersthenic), wird abgebrochen
  await assert.rejects(sicherung.wiederherstellen(e, join(e.sicherung.ordner, r.json.name), () => {}, befehlPool), /Server läuft noch/)
  await pool.end(); pool.end = async () => {}
  const vorher = await sicherung.wiederherstellen(e, join(e.sicherung.ordner, r.json.name), () => {}, befehlPool)
  assert.match(vorher, /^vor-wiederherstellen-/)
  const { rows } = await befehlPool.query(`SELECT name FROM benutzer ORDER BY name`)
  assert.deepEqual(rows.map(x => x.name), ['chef'])
  assert.equal((await befehlPool.query(`SELECT to_regclass('spaetere_migration') AS t`)).rows[0].t, null)
  const alleMigrationen = readdirSync(new URL('../server/migrationen/', import.meta.url)).filter(n => n.endsWith('.sql')).sort()
  assert.deepEqual((await befehlPool.query('SELECT name FROM schema_migration')).rows.map(x => x.name).sort(), alleMigrationen, 'spätere Migration ist weg, alle eigenen sind da')
  await assert.rejects(sicherung.wiederherstellen(e, join(e.sicherung.ordner, 'sicherung-20260102-000000.dump')), /Keine gültige Sicherung/)
})

test('Zeitplan rechnet bis zur nächsten Uhrzeit', () => {
  const jetzt = new Date(2026, 11, 20, 3, 0, 0)
  assert.equal(sicherung.bisNaechste('03:15', jetzt), 15 * 60_000)
  assert.equal(sicherung.bisNaechste('02:00', jetzt), 23 * 3600_000)
})
