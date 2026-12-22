import pg from 'pg'

// Kalenderdaten (date) bleiben Text 'JJJJ-MM-TT': ein lokaler Tag hat keine Uhrzeit und keine Zeitzone.
pg.types.setTypeParser(1082, (v) => v)

/** @param {import('./einstellungen.js').Einstellungen['db']} db */
export function pool(db, name = 'kellersthenic') {
  const p = new pg.Pool({ ...db, max: 10, idleTimeoutMillis: 30_000, application_name: name })
  // Fehler einer ruhenden Verbindung (z. B. Neustart der Datenbank) nur melden; ohne Empfänger endete der Prozess (Audit N13)
  p.on('error', (err) => console.error(`[kellersthenic] Datenbankverbindung: ${err.message}`))
  // Dasselbe für ausgeliehene Verbindungen (Transaktion, Sicherung): pg-pool nimmt seinen Empfänger beim Ausleihen weg. Die
  // laufende Abfrage scheitert ohnehin, und release() wirft eine kaputte Verbindung weg.
  p.on('connect', (c) => c.on('error', () => {}))
  return p
}

/** Führt fn in einer Transaktion aus. */
export async function transaktion(p, fn) {
  const c = await p.connect()
  try {
    await c.query('BEGIN')
    const r = await fn(c)
    await c.query('COMMIT')
    return r
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally { c.release() }
}
