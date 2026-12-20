// Sicherung mit pg_dump (Format custom), Aufbewahrung, Zeitplan, Wiederherstellen mit pg_restore.
import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'

const ausfuehren = promisify(execFile)
const SPERRE = 7461_2027
export const ARTEN = ['sicherung', 'hand', 'vor-update', 'vor-wiederherstellen']
export const MUSTER = /^(sicherung|hand|vor-update|vor-wiederherstellen)-[0-9A-Za-z._-]{1,80}\.dump$/

function zeitstempel(d = new Date()) {
  const z = (n, l = 2) => String(n).padStart(l, '0')
  return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}-${z(d.getMilliseconds(), 3)}${randomBytes(2).toString('hex')}`
}

function werkzeug(e, name) { return e.sicherung.pgBin ? join(e.sicherung.pgBin, name) : name }

function pgUmgebung(db) {
  const env = { PATH: process.env.PATH, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH || '', PGHOST: db.host, PGPORT: String(db.port), PGDATABASE: db.database, PGUSER: db.user, PGCONNECT_TIMEOUT: '10', PGAPPNAME: 'kellersthenic-sicherung' }
  if (db.password) env.PGPASSWORD = db.password
  return env
}

const meldung = (err) => (err.stderr || err.message).toString().trim().split('\n').slice(-3).join(' ')

/** Schreibt eine Sicherung und gibt den Dateinamen zurück. `behalte` nimmt eine Datei vom Aufräumen aus. */
export async function sichern(e, art = 'sicherung', zusatz = '', behalte = null) {
  if (!ARTEN.includes(art)) throw new Error('unbekannte Art')
  await mkdir(e.sicherung.ordner, { recursive: true, mode: 0o700 })
  const name = `${art}-${zusatz ? zusatz.replace(/[^0-9A-Za-z._-]/g, '_') + '-' : ''}${zeitstempel()}.dump`
  const ziel = join(e.sicherung.ordner, name)
  const teil = ziel + '.teil'
  try {
    await ausfuehren(werkzeug(e, 'pg_dump'), ['--format=custom', '--no-owner', '--no-privileges', '--file', teil], { env: pgUmgebung(e.db), maxBuffer: 1 << 20 })
    await rename(teil, ziel)
  } catch (err) {
    await rm(teil, { force: true })
    throw new Error(`Sicherung fehlgeschlagen: ${meldung(err)}`)
  }
  await aufraeumen(e, behalte)
  return name
}

/**
 * Sicherung vor einer Anpassung der Datenbank (Art vor-update, im Namen Stand vorher und Ziel: vor-update-0009-0011-…).
 * Scheitert eine Anpassung mittendrin, startet der Container neu und versucht es wieder, dann mit einem halb angepassten
 * Stand. Gibt es für dasselbe Ziel schon eine Sicherung aus einem älteren Stand, bleibt sie die Sicherung dieses Updates
 * (Rückweg zum alten Image), und es entsteht keine neue; sonst verdrängten die Neustarts sie nach drei Versuchen.
 * @param {string[]} offen offene Migrationen  @param {string} stand zuletzt angewendete Migration
 * @returns {Promise<{name: string, neu: boolean}>}
 */
export async function vorUpdateSichern(e, offen, stand) {
  const von = stand.slice(0, 4), ziel = offen.at(-1).slice(0, 4)
  const frueher = (await liste(e)).find(s => {
    const m = /^vor-update-(\d{4})-(\d{4})-/.exec(s.name)
    return m && m[2] === ziel && m[1] < von
  })
  if (frueher) return { name: frueher.name, neu: false }
  return { name: await sichern(e, 'vor-update', `${von}-${ziel}`), neu: true }
}

function artVon(name) { return ARTEN.find(a => name.startsWith(a + '-')) }

export async function liste(e) {
  let namen = []
  try { namen = await readdir(e.sicherung.ordner) } catch (err) { if (err.code !== 'ENOENT') throw err }
  const out = []
  for (const name of namen.filter(n => MUSTER.test(n))) {
    const s = await stat(join(e.sicherung.ordner, name))
    out.push({ name, groesse: s.size, zeit: s.mtime.toISOString() })
  }
  return out.sort((a, b) => b.zeit.localeCompare(a.zeit) || b.name.localeCompare(a.name))
}

/** Je Art die jüngsten behalten: nächtliche N, Hand-, Update- und Wiederherstellungs-Sicherungen je 3. */
export async function aufraeumen(e, behalte = null) {
  const grenze = { 'sicherung': e.sicherung.anzahl, 'hand': e.sicherung.vorUpdateAnzahl, 'vor-update': e.sicherung.vorUpdateAnzahl, 'vor-wiederherstellen': e.sicherung.vorUpdateAnzahl }
  const zaehler = {}
  for (const s of await liste(e)) {
    const art = artVon(s.name)
    zaehler[art] = (zaehler[art] || 0) + 1
    if (zaehler[art] > grenze[art] && s.name !== behalte) await rm(join(e.sicherung.ordner, s.name), { force: true })
  }
}

/** Pfad einer vorhandenen Sicherung, nur über den Namen (kein Pfad aus der Anfrage). */
export async function pfad(e, name) {
  if (typeof name !== 'string' || !MUSTER.test(name)) return null
  const p = join(e.sicherung.ordner, name)
  try { await stat(p); return p } catch { return null }
}

/**
 * Spielt eine Sicherung zurück: Schema leeren und Inhalt einspielen in einer einzigen Transaktion (psql).
 * So bleiben keine Tabellen neuerer Migrationen stehen. Vorher wird der jetzige Stand gesichert.
 * Bricht ab, solange der Server noch mit der Datenbank verbunden ist.
 */
/** @param {(s: string) => void} [log] */
export async function wiederherstellen(e, datei, log = () => {}, pool = null) {
  const env = pgUmgebung(e.db)
  if (pool) {
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'kellersthenic' AND pid <> pg_backend_pid()`)
    if (rows[0].n) throw new Error('Der Server läuft noch. Erst den Dienst stoppen: docker compose stop kellersthenic')
  }
  let sql
  try { sql = (await ausfuehren(werkzeug(e, 'pg_restore'), ['--no-owner', '--no-privileges', '--file', '-', datei], { env, maxBuffer: 1 << 30, encoding: 'buffer' })).stdout }
  catch (err) { throw new Error(`Keine gültige Sicherung: ${meldung(err)}`) }
  const vorher = await sichern(e, 'vor-wiederherstellen', '', basename(datei))
  log(`Jetziger Stand gesichert: ${vorher}`)
  await new Promise((/** @type {(v?: unknown) => void} */ ok, fehler) => {
    const p = spawn(werkzeug(e, 'psql'), ['--no-psqlrc', '--quiet', '--single-transaction', '-v', 'ON_ERROR_STOP=1', '--file', '-'], { env, stdio: ['pipe', 'ignore', 'pipe'] })
    let err = ''
    p.stderr.on('data', d => { err += d })
    p.on('error', fehler)
    p.on('close', code => code === 0 ? ok() : fehler(new Error(`Zurückspielen fehlgeschlagen, Datenbank unverändert: ${err.trim().split('\n').slice(-3).join(' ')}`)))
    p.stdin.on('error', () => {})
    p.stdin.write('DROP SCHEMA IF EXISTS public CASCADE;\nCREATE SCHEMA public;\n')
    p.stdin.end(sql)
  })
  return vorher
}

/** Millisekunden bis zur nächsten Uhrzeit HH:MM in lokaler Zeit (TZ). */
export function bisNaechste(uhrzeit, jetzt = new Date()) {
  const [h, m] = uhrzeit.split(':').map(Number)
  const ziel = new Date(jetzt)
  ziel.setHours(h, m, 0, 0)
  if (ziel <= jetzt) ziel.setDate(ziel.getDate() + 1)
  return ziel.getTime() - jetzt.getTime()
}

/** Startet den täglichen Zeitplan; gibt eine Stopp-Funktion zurück. */
export function zeitplan(e, pool, log) {
  let timer
  const planen = () => { timer = setTimeout(lauf, bisNaechste(e.sicherung.uhrzeit)); timer.unref() }
  async function lauf() {
    const c = await pool.connect().catch(() => null)
    try {
      if (!c) throw new Error('keine Datenbankverbindung')
      const { rows } = await c.query('SELECT pg_try_advisory_lock($1) AS frei', [SPERRE])
      if (!rows[0].frei) return log.info('Sicherung läuft schon in einem anderen Container')
      try {
        const name = await sichern(e)
        await c.query(`INSERT INTO einstellung (schluessel, wert) VALUES ('letzte_sicherung', $1)
          ON CONFLICT (schluessel) DO UPDATE SET wert = EXCLUDED.wert, geaendert_am = now()`, [JSON.stringify({ name, zeit: new Date().toISOString() })])
        log.info(`Sicherung geschrieben: ${name}`)
        const weg = await (await import('./aufbewahrung.js')).aufraeumen(pool)
        log.info(`Aufbewahrung: ${weg.grabsteine} gelöschte Einträge, ${weg.konflikte} Konfliktfassungen, ${weg.protokoll} Protokollzeilen entfernt`)
      } finally { await c.query('SELECT pg_advisory_unlock($1)', [SPERRE]) }
    } catch (err) { log.error(err.message) } finally { c?.release(); planen() }
  }
  planen()
  return () => clearTimeout(timer)
}
