// Gemeinsame Hilfen ohne Abhängigkeiten zu den Modulen.
import { createHash } from 'node:crypto'

/** Fachlicher Fehler mit Sprachschlüssel. */
export class Fehler extends Error {
  constructor(status, schluessel, werte) { super(schluessel); this.status = status; this.schluessel = schluessel; this.werte = werte }
}

export function tokenHash(token) { return createHash('sha256').update(token).digest() }

/** Cookie-Name je nach https (Präfix __Host- verlangt Secure). */
export function cookieName(e) { return e.sicher ? '__Host-ks' : 'ks' }

/** Merker „in diesem Browser ausdrücklich abgemeldet“ (nur für die Anmeldung über OIDC). */
export function abgemeldetCookie(e) { return e.sicher ? '__Host-ksa' : 'ksa' }

/** Gleiche Optionen beim Setzen und Löschen (Browser verwerfen __Host- ohne Secure).
 * @returns {{path: string, httpOnly: boolean, secure: boolean, sameSite: 'lax'}} */
export function cookieOptionen(e) { return { path: '/', httpOnly: true, secure: e.sicher, sameSite: 'lax' } }
