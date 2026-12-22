// Schutz der Passwortprüfung gegen Erraten und gegen böswillige Sperren (ASVS 6.1.1, 6.3.1; Audit M2, M3, M8, 20.12.2026).
//
// - Fehlversuche zählen je Name; nach 5, 10, 15 in einer Stunde sperrt der Name 1, 5, 15 Minuten.
// - Gerätekennung (OWASP „Slow Down Online Guessing Attacks with Device Cookies“): Nach einer erfolgreichen Anmeldung
//   bekommt der Browser ein zufälliges Cookie (365 Tage, in der Datenbank nur der SHA-256). Kommt eine Anmeldung mit
//   gültiger Kennung desselben Kontos, zählen nur die Fehlversuche dieser Kennung. Wer den Namen von außen sperrt,
//   sperrt damit nur Browser ohne Kennung; bekannte Geräte melden sich weiter an.
// - Je Name läuft höchstens eine Prüfung zur Zeit (Zählen, Prüfen und Eintragen ohne Rennen); mehr als 10 wartende
//   Anfragen für denselben Namen werden sofort abgewiesen.
import { randomBytes } from 'node:crypto'
import { Fehler, tokenHash } from './hilfen.js'

export const GERAET_TAGE = 365
export function geraetCookie(e) { return e.sicher ? '__Host-ksg' : 'ksg' }
function geraetOptionen(e) { return { path: '/', httpOnly: true, secure: e.sicher, sameSite: /** @type {'strict'} */ ('strict') } }

/** Sperrzeit in Minuten nach Zahl der Fehlversuche der letzten Stunde. */
export function sperrMinuten(n) { return n >= 15 ? 15 : n >= 10 ? 5 : n >= 5 ? 1 : 0 }

/** @type {Map<string, {kette: Promise<any>, wartend: number}>} */
const laeufe = new Map()

/** Führt fn für denselben Schlüssel nacheinander aus. */
export async function nacheinander(schluessel, fn) {
  const alt = laeufe.get(schluessel)
  if (alt && alt.wartend >= 10) throw new Fehler(429, 'fehler.zu_viele')
  const eintrag = alt || { kette: Promise.resolve(), wartend: 0 }
  eintrag.wartend++
  /** @type {(v?: any) => void} */
  let fertig = () => {}
  const meins = new Promise(r => { fertig = r })
  const vorher = eintrag.kette
  eintrag.kette = vorher.then(() => meins)
  laeufe.set(schluessel, eintrag)
  await vorher
  try { return await fn() } finally {
    eintrag.wartend--
    fertig()
    if (!eintrag.wartend && laeufe.get(schluessel) === eintrag) laeufe.delete(schluessel)
  }
}

/** @type {Map<string, number>} */
const offen = new Map()
/**
 * Handler für große Antworten: je Person höchstens max zugleich, darüber 429. Gezählt wird, bis der Handler fertig und die
 * Antwort abgegeben ist (close; onResponse käme bei abgebrochener Verbindung nicht): Wer nicht liest, hielte sie sonst beliebig
 * oft im Speicher.
 */
export function grosseAntwort(handler, max = 6) {
  return async function (req, reply) {
    const id = req.benutzer.id, n = offen.get(id) ?? 0
    if (n >= max) throw new Fehler(429, 'fehler.zu_viele')
    offen.set(id, n + 1)
    const frei = () => { const m = offen.get(id) - 1; if (m > 0) offen.set(id, m); else offen.delete(id) }
    const weg = reply.raw.closed ? Promise.resolve() : new Promise(r => reply.raw.once('close', () => r(undefined)))
    try { return await handler.call(this, req, reply) } finally { weg.then(frei) }
  }
}

/** Kennungen dieses Browsers, je Konto eine (gemeinsames Gerät), höchstens KONTEN_JE_GERAET. */
export const KONTEN_JE_GERAET = 5
function kennungen(e, req) {
  const roh = req.cookies?.[geraetCookie(e)]
  return !roh || roh.length > 300 ? [] : roh.split('.').filter(Boolean).slice(0, KONTEN_JE_GERAET)
}

/** Hash der Gerätekennung, die gültig ist und zum Konto mit diesem Namen gehört, sonst null. */
export async function geraetPruefen(pool, e, req, name) {
  const hashes = kennungen(e, req).map(tokenHash)
  if (!hashes.length) return null
  const { rows } = await pool.query(
    `SELECT g.token_hash FROM anmeldegeraet g JOIN benutzer b ON b.id = g.benutzer_id WHERE g.token_hash = ANY($1::bytea[]) AND b.name = $2 AND g.laeuft_ab > now() ORDER BY g.laeuft_ab DESC LIMIT 1`, [hashes, name])
  return rows[0]?.token_hash ?? null
}

/** Wirft 429, solange der Name (ohne Kennung) bzw. die Kennung gesperrt ist. */
export async function sperrePruefen(pool, name, geraet, log) {
  const { rows } = geraet
    ? await pool.query(`SELECT count(*)::int AS n, max(zeit) AS letzte FROM anmeldeversuch WHERE geraet = $1 AND zeit > now() - interval '1 hour'`, [geraet])
    : await pool.query(`SELECT count(*)::int AS n, max(zeit) AS letzte FROM anmeldeversuch WHERE name = $1 AND geraet IS NULL AND zeit > now() - interval '1 hour'`, [name])
  const sperre = sperrMinuten(rows[0].n)
  if (sperre && Date.now() - rows[0].letzte.getTime() < sperre * 60_000) {
    log?.warn({ sicherheit: 'anmeldung.gesperrt', mitGeraet: Boolean(geraet) }, 'Anmeldung gesperrt')
    throw new Fehler(429, 'anmeldung.gesperrt', { minuten: sperre })
  }
}

export async function fehlversuch(pool, name, adresse, geraet) {
  await pool.query('INSERT INTO anmeldeversuch (name, adresse, geraet) VALUES ($1, $2, $3)', [name, adresse, geraet])
  await pool.query(`DELETE FROM anmeldeversuch WHERE zeit < now() - interval '1 day'`)
}

/** Nach Erfolg: Fehlversuche ohne Kennung und die dieser Kennung löschen. */
export async function erfolg(pool, name, geraet) {
  await pool.query('DELETE FROM anmeldeversuch WHERE name = $1 AND (geraet IS NULL OR geraet = $2)', [name, geraet])
}

/** Setzt eine neue Gerätekennung, wenn der Browser noch keine gültige für dieses Konto hat. */
export async function geraetSetzen(pool, e, req, reply, benutzerId, vorhanden) {
  if (vorhanden) return
  const token = randomBytes(32).toString('base64url')
  await pool.query(`INSERT INTO anmeldegeraet (token_hash, benutzer_id, laeuft_ab) VALUES ($1, $2, now() + make_interval(days => $3))`,
    [tokenHash(token), benutzerId, GERAET_TAGE])
  await pool.query('DELETE FROM anmeldegeraet WHERE laeuft_ab < now()')
  reply.setCookie(geraetCookie(e), [token, ...kennungen(e, req)].slice(0, KONTEN_JE_GERAET).join('.'), { ...geraetOptionen(e), maxAge: GERAET_TAGE * 86400 })
}

/** Schlüssel für Ratenbegrenzung: IPv4 je Adresse, IPv6 je /64 (ein Anschluss bekommt meist ein ganzes /64). */
export function adressSchluessel(ip) {
  const s = String(ip || '').split('%')[0]
  if (!s.includes(':')) return s
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(s)) return s.slice(7)
  const [kopf, rumpf] = s.split('::')
  const a = kopf ? kopf.split(':') : []
  const b = rumpf !== undefined && rumpf !== '' ? rumpf.split(':') : []
  const teile = s.includes('::') ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a
  return teile.slice(0, 4).map(x => parseInt(x || '0', 16).toString(16)).join(':') + '::/64'
}
