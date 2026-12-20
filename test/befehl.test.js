// Befehle im Container (server/befehl.js) als eigener Prozess wie im Image (kellersthenic <befehl>).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { umgebung } from './hilfe.js'

const ausfuehren = promisify(execFile)
const BEFEHL = fileURLToPath(new URL('../server/befehl.js', import.meta.url))

/** Umgebung des Befehls: dieselbe Datenbank und derselbe Sicherungsordner wie die App des Tests. */
function befehlsUmgebung(e) {
  /** @type {Record<string, string>} */
  const env = { ...process.env, KS_DB_HOST: e.db.host, KS_DB_PORT: String(e.db.port), KS_DB_NAME: e.db.database, KS_DB_BENUTZER: e.db.user,
    KS_SICHERUNG_ORDNER: e.sicherung.ordner, KS_PG_BIN: e.sicherung.pgBin }
  if (e.db.password) env.KS_DB_PASSWORT = e.db.password
  return env
}

test('kellersthenic sichern schreibt eine Handsicherung, die keine nächtliche verdrängt', async (t) => {
  const u = await umgebung({ KS_SICHERUNG_ANZAHL: '1' })
  t.after(() => u.ende())
  const { stdout } = await ausfuehren(process.execPath, [BEFEHL, 'sichern'], { env: befehlsUmgebung(u.e) })
  const name = stdout.trim()
  assert.match(name, /^hand-\d{8}-\d{6}-\d{3}[0-9a-f]{4}\.dump$/, 'Art hand wie „Jetzt sichern“ in der App (docs/de/betrieb.md)')
  // Aufbewahrung je Art: die Handsicherung zählt nicht zu den nächtlichen (hier nur 1)
  const nachts = (await readdir(u.e.sicherung.ordner)).filter(n => n.startsWith('sicherung-'))
  assert.deepEqual(nachts, [])
  await ausfuehren(process.execPath, [BEFEHL, 'sichern'], { env: befehlsUmgebung(u.e) })
  assert.equal((await readdir(u.e.sicherung.ordner)).filter(n => n.startsWith('hand-')).length, 2)
})
