// Randfall: Sicherung aus der Zeit vor Migration 0008 (ohne abgleich_bereinigt) und Zurückspielen in eine leere Datenbank.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { umgebung, frischeDb, einstellungen } from './hilfe.js'
import { pool as neuerPool } from '../server/db.js'
import { migrieren } from '../server/migration.js'
import * as sicherung from '../server/sicherung.js'
test('Sicherung ohne abgleich_bereinigt: Nummer springt, Migration läuft danach nicht ins Leere', async (t) => {
  const u = await umgebung(); t.after(() => u.db.loeschen())
  await u.pool.query('DROP TABLE abgleich_bereinigt')
  const datei = await sicherung.sichern(u.e, 'hand')
  await u.pool.query(`SELECT setval('aenderung_nr_folge', 5000)`)
  await u.app.close(); await u.pool.end()
  await sicherung.wiederherstellen(u.e, join(u.e.sicherung.ordner, datei))
  const p = neuerPool(u.e.db); t.after(() => p.end())
  assert.ok(Number((await p.query('SELECT last_value FROM aenderung_nr_folge')).rows[0].last_value) >= 1000005000)
})
test('Zurückspielen in eine leere Datenbank (neuer Rechner): Nummer springt, alle bekommen „voll“', async (t) => {
  const u = await umgebung(); t.after(() => u.ende())
  const datei = await sicherung.sichern(u.e, 'hand')
  const leer = await frischeDb(); t.after(() => leer.loeschen())
  const e = await einstellungen(leer.name)
  await sicherung.wiederherstellen(e, join(u.e.sicherung.ordner, datei))
  const p = neuerPool(e.db); t.after(() => p.end())
  const n = Number((await p.query('SELECT last_value FROM aenderung_nr_folge')).rows[0].last_value)
  const { rows } = await p.query('SELECT b.id, a.bis_nr FROM benutzer b LEFT JOIN abgleich_bereinigt a ON a.benutzer_id = b.id')
  assert.ok(n >= 1000000000); assert.ok(rows.length >= 1); for (const r of rows) assert.equal(Number(r.bis_nr), n)
  await migrieren(p)
})
