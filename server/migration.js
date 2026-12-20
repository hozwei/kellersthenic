// Nummerierte SQL-Migrationen. Jede Datei läuft in einer eigenen Transaktion.
// Eine Sperre verhindert parallele Läufe; vor der ersten offenen Migration wird gesichert.
import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const ORDNER = fileURLToPath(new URL('./migrationen/', import.meta.url))
const SPERRE = 7461_2026 // feste Kennung der Advisory-Sperre

export class MigrationsFehler extends Error {}

export async function dateien(ordner = ORDNER) {
  const namen = (await readdir(ordner)).filter(n => /^\d{4}_[a-z0-9_]+\.sql$/.test(n)).sort()
  const liste = []
  for (const name of namen) {
    const sql = await readFile(join(ordner, name), 'utf8')
    liste.push({ name, sql, pruefsumme: createHash('sha256').update(sql).digest('hex') })
  }
  return liste
}

/**
 * @param {import('pg').Pool} pool
 * @param {{vorher?: (offen: string[], stand: string|null) => Promise<void>, ordner?: string, log?: (s:string)=>void}} [opt]
 * @returns {Promise<string[]>} angewendete Migrationen
 */
export async function migrieren(pool, opt = {}) {
  const log = opt.log || (() => {})
  const liste = await dateien(opt.ordner)
  const c = await pool.connect()
  try {
    await c.query('SELECT pg_advisory_lock($1)', [SPERRE])
    await c.query(`CREATE TABLE IF NOT EXISTS schema_migration (
      name text PRIMARY KEY, pruefsumme text NOT NULL, angewendet_am timestamptz NOT NULL DEFAULT now())`)
    const { rows } = await c.query('SELECT name, pruefsumme FROM schema_migration ORDER BY name')
    const bekannt = new Map(rows.map(r => [r.name, r.pruefsumme]))
    const imImage = new Set(liste.map(m => m.name))
    const neuer = rows.filter(r => !imImage.has(r.name)).map(r => r.name)
    if (neuer.length) throw new MigrationsFehler(`Die Datenbank ist neuer als dieses Image (unbekannt: ${neuer.join(', ')}). Neueres Image verwenden oder Sicherung zurückspielen.`)
    for (const m of liste) {
      const s = bekannt.get(m.name)
      if (s && s !== m.pruefsumme) throw new MigrationsFehler(`Migration ${m.name} wurde nach dem Anwenden geändert (Prüfsumme weicht ab).`)
    }
    const offen = liste.filter(m => !bekannt.has(m.name))
    if (!offen.length) return []
    const stand = rows.length ? rows[rows.length - 1].name : null
    if (stand && opt.vorher) await opt.vorher(offen.map(m => m.name), stand)
    for (const m of offen) {
      log(`Migration ${m.name}`)
      await c.query('BEGIN')
      try {
        await c.query(m.sql)
        await c.query('INSERT INTO schema_migration (name, pruefsumme) VALUES ($1, $2)', [m.name, m.pruefsumme])
        await c.query('COMMIT')
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {})
        throw new MigrationsFehler(`Migration ${m.name} fehlgeschlagen: ${e.message}`)
      }
    }
    return offen.map(m => m.name)
  } finally {
    await c.query('SELECT pg_advisory_unlock($1)', [SPERRE]).catch(() => {})
    c.release()
  }
}
