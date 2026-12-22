#!/usr/bin/env node
// Einstieg im Container: Einstellungen prüfen, Datenbank anpassen (vorher sichern), ersten Admin anlegen, Server starten.
import { EinstellungsFehler, lesen } from './einstellungen.js'
import { pool as neuerPool } from './db.js'
import { MigrationsFehler, migrieren } from './migration.js'
import { vorUpdateSichern, zeitplan } from './sicherung.js'
import { sicherstellen } from './erster-admin.js'
import { bauen, VERSION } from './app.js'
import { importieren, KatalogFehler } from './katalog/import.js'
import { standardbestand } from './katalog/standardgeraete.js'

async function warten(pool, log) {
  for (let i = 1; ; i++) {
    try { await pool.query('SELECT 1'); return }
    catch (err) {
      if (i >= 30) throw new Error(`Datenbank nicht erreichbar: ${err.message}`)
      if (i === 1) log('Warte auf die Datenbank …')
      await new Promise(r => setTimeout(r, 2000))
    }
  }
}

async function main() {
  const e = lesen()
  const pool = neuerPool(e.db)
  const log = (s) => console.log(`[kellersthenic] ${s}`)
  log(`Version ${VERSION}`)
  await warten(pool, log)
  const angewendet = await migrieren(pool, {
    log,
    vorher: async (offen, stand) => {
      const s = await vorUpdateSichern(e, offen, stand)
      log(s.neu ? `Vor dem Update gesichert: ${s.name}` : `Sicherung vor diesem Update besteht schon (letzter Versuch abgebrochen): ${s.name}`)
    }
  })
  if (angewendet.length) log(`Datenbank angepasst: ${angewendet.join(', ')}`)
  await importieren(pool, e.katalogOrdner, log)
  await standardbestand(pool, log)
  await sicherstellen(pool, e, log)
  const app = await bauen(e, pool)
  const stopp = zeitplan(e, pool, app.log)
  const ende = async (signal) => {
    log(`${signal}: beende`)
    stopp()
    await app.close().catch(() => {})
    await pool.end().catch(() => {})
    process.exit(0)
  }
  process.on('SIGTERM', ende)
  process.on('SIGINT', ende)
  await app.listen({ host: '0.0.0.0', port: e.port })
}

main().catch(err => {
  const bekannt = err instanceof EinstellungsFehler || err instanceof MigrationsFehler || err instanceof KatalogFehler
  console.error(`[kellersthenic] Start abgebrochen: ${bekannt ? err.message : err.stack}`)
  process.exit(1)
})
