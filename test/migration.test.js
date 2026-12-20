import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, copyFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { frischeDb, einstellungen } from './hilfe.js'
import { pool as neuerPool } from '../server/db.js'
import { migrieren, MigrationsFehler } from '../server/migration.js'

test('Migrationen: einmal anwenden, Sicherung nur mit Vorstand, Prüfsumme und Rückschritt', async (t) => {
  const db = await frischeDb()
  const e = await einstellungen(db.name)
  const pool = neuerPool(e.db)
  t.after(async () => { await pool.end(); await db.loeschen() })

  const ordner = await mkdtemp(join(tmpdir(), 'ks-mig-'))
  await copyFile(new URL('../server/migrationen/0001_grundgeruest.sql', import.meta.url), join(ordner, '0001_grundgeruest.sql'))
  const vorher = []
  assert.deepEqual(await migrieren(pool, { ordner, vorher: async (o, s) => vorher.push([o, s]) }), ['0001_grundgeruest.sql'])
  assert.equal(vorher.length, 0, 'leere Datenbank wird nicht gesichert')
  assert.deepEqual(await migrieren(pool, { ordner }), [])

  await writeFile(join(ordner, '0002_test.sql'), 'CREATE TABLE probe (x int);')
  assert.deepEqual(await migrieren(pool, { ordner, vorher: async (o, s) => vorher.push([o, s]) }), ['0002_test.sql'])
  assert.deepEqual(vorher, [[['0002_test.sql'], '0001_grundgeruest.sql']])

  await writeFile(join(ordner, '0002_test.sql'), 'CREATE TABLE probe (y int);')
  await assert.rejects(migrieren(pool, { ordner }), /geändert/)

  const nur1 = await mkdtemp(join(tmpdir(), 'ks-mig-'))
  await copyFile(join(ordner, '0001_grundgeruest.sql'), join(nur1, '0001_grundgeruest.sql'))
  await assert.rejects(migrieren(pool, { ordner: nur1 }), (err) => err instanceof MigrationsFehler && /neuer als dieses Image/.test(err.message))

  await writeFile(join(ordner, '0002_test.sql'), 'CREATE TABLE probe (x int);')
  await writeFile(join(ordner, '0003_kaputt.sql'), 'CREATE TABLE probe2 (x int); SELECT gibtsnicht();')
  await assert.rejects(migrieren(pool, { ordner }), /0003_kaputt.*fehlgeschlagen/)
  const { rows } = await pool.query(`SELECT to_regclass('probe2') AS t`)
  assert.equal(rows[0].t, null, 'fehlgeschlagene Migration hinterlässt nichts')
})

test('Datenbank schützt den ersten Admin', async (t) => {
  const db = await frischeDb()
  const e = await einstellungen(db.name)
  const pool = neuerPool(e.db)
  t.after(async () => { await pool.end(); await db.loeschen() })
  await migrieren(pool)
  await pool.query(`INSERT INTO benutzer (name, anzeigename, rolle, erster_admin) VALUES ('erster', 'E', 'admin', true)`)
  await assert.rejects(pool.query(`UPDATE benutzer SET rolle = 'benutzer' WHERE name = 'erster'`), /erster_admin_bleibt_admin/)
  await assert.rejects(pool.query(`UPDATE benutzer SET aktiv = false WHERE name = 'erster'`), /erster_admin_bleibt_admin/)
  await assert.rejects(pool.query(`UPDATE benutzer SET erster_admin = false WHERE name = 'erster'`), /bleibt der erste Admin/)
  await assert.rejects(pool.query(`DELETE FROM benutzer WHERE name = 'erster'`), /nicht gelöscht/)
  await assert.rejects(pool.query(`INSERT INTO benutzer (name, anzeigename, rolle, erster_admin) VALUES ('zweiter', 'Z', 'admin', true)`), /benutzer_nur_ein_erster/)
})
