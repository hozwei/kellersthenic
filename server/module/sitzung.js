// Sitzungen anlegen, auflisten und beenden.
import { randomBytes } from 'node:crypto'
import { cookieName, cookieOptionen, tokenHash } from '../hilfen.js'

/**
 * Legt eine Sitzung an und setzt das Cookie. Gültig `e.sitzung.tage` ab der letzten Nutzung, höchstens bis zur harten
 * Grenze: lokal `e.sitzung.maxTage`, über OIDC `e.sitzung.oidcTage` (danach Anmeldung beim Anbieter, ASVS 7.6.1).
 * @param {'lokal'|'oidc'} art
 */
export async function anlegen(app, reply, benutzerId, geraet, art = 'lokal') {
  const token = randomBytes(32).toString('base64url')
  const e = app.e
  const hart = art === 'oidc' ? e.sitzung.oidcTage : e.sitzung.maxTage
  await app.pool.query(
    `INSERT INTO sitzung (token_hash, benutzer_id, art, hart_bis, laeuft_ab, geraet)
     VALUES ($1, $2, $5, now() + make_interval(days => $6), now() + make_interval(days => LEAST($3, $6)), $4)`,
    [tokenHash(token), benutzerId, e.sitzung.tage, geraet ? String(geraet).slice(0, 200) : null, art, hart])
  await app.pool.query('UPDATE benutzer SET letzte_anmeldung = now() WHERE id = $1', [benutzerId])
  await app.pool.query('DELETE FROM sitzung WHERE laeuft_ab < now()')
  reply.setCookie(cookieName(e), token, { ...cookieOptionen(e), maxAge: hart * 86400 })
}

/** Beendet alle Sitzungen eines Benutzers, auf Wunsch außer einer. */
export async function alleBeenden(db, benutzerId, ausserHash = null) {
  await db.query('DELETE FROM sitzung WHERE benutzer_id = $1 AND ($2::bytea IS NULL OR token_hash <> $2)', [benutzerId, ausserHash])
}

/** Sitzungen eines Benutzers; `id` sind die ersten 8 Byte des Hash (lässt keinen Schluss auf das Token zu). */
export async function liste(db, benutzerId, aktuellHash) {
  const { rows } = await db.query(
    `SELECT encode(substring(token_hash from 1 for 8), 'hex') AS id, art, geraet, erstellt_am, zuletzt_am, laeuft_ab,
            token_hash = $2::bytea AS aktuell
       FROM sitzung WHERE benutzer_id = $1 AND laeuft_ab > now() ORDER BY zuletzt_am DESC`, [benutzerId, aktuellHash])
  return rows
}

/** Beendet eine Sitzung des Benutzers über ihre Kurz-ID; gibt zurück, ob es die aktuelle war, oder null. */
export async function beenden(db, benutzerId, id, aktuellHash) {
  const { rows } = await db.query(
    `DELETE FROM sitzung WHERE benutzer_id = $1 AND substring(token_hash from 1 for 8) = decode($2, 'hex') RETURNING token_hash = $3::bytea AS aktuell`,
    [benutzerId, id, aktuellHash])
  return rows.length ? rows.some(r => r.aktuell) : null
}

export async function protokoll(db, wer, aktion, ziel = null, angaben = {}) {
  await db.query('INSERT INTO protokoll (wer, aktion, ziel, angaben) VALUES ($1, $2, $3, $4)', [wer, aktion, ziel, angaben])
}
