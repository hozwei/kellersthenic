// Passwort-Hash mit scrypt aus Node (OWASP: N=2^17, r=8, p=1).
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { Fehler } from './hilfen.js'

/** @type {(passwort: string, salz: Buffer, laenge: number, optionen: import('node:crypto').ScryptOptions) => Promise<Buffer>} */
const scryptP = /** @type {any} */ (promisify(scrypt))
const N = 2 ** 17, R = 8, P = 1, LAENGE = 64
const SPEICHER = 256 * 1024 * 1024

// Jeder Lauf braucht 128 MiB und einen Thread des libuv-Pools: höchstens zwei gleichzeitig, höchstens 30 wartend,
// sonst sofort „zu viele Anfragen“ (Audit M2, 20.12.2026). Schützt Speicher und Dateiauslieferung vor Lastspitzen.
const GLEICHZEITIG = 2, WARTEND = 30
let laufend = 0
/** @type {Array<() => void>} */
const schlange = []
/** @type {Array<() => void>} */
const vorne = []
async function begrenzt(fn, vorrang = false) {
  const s = vorrang ? vorne : schlange
  if (laufend >= GLEICHZEITIG) {
    if (s.length >= WARTEND) throw new Fehler(429, 'fehler.zu_viele')
    await new Promise(r => s.push(() => r(undefined)))
  }
  laufend++
  try { return await fn() } finally { laufend--; (vorne.shift() ?? schlange.shift())?.() }
}

/** Immer mit Vorrang: Wer ein Passwort setzt, ist angemeldet, Admin oder hat das alte gerade gezeigt. */
export async function hashen(passwort) {
  const salz = randomBytes(16)
  const h = await begrenzt(() => scryptP(passwort.normalize('NFC'), salz, LAENGE, { N, r: R, p: P, maxmem: SPEICHER }), true)
  return `scrypt$${N}$${R}$${P}$${salz.toString('base64')}$${h.toString('base64')}`
}

const DUMMY = 'scrypt$131072$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64')

/** Prüft ein Passwort. Ohne Hash wird gegen einen Dummy gerechnet (gleiche Antwortzeit). */
export async function pruefen(passwort, gespeichert, vorrang = false) {
  const teile = (gespeichert || DUMMY).split('$')
  if (teile.length !== 6 || teile[0] !== 'scrypt') return false
  const [, n, r, p, salz, soll] = teile
  const sollB = Buffer.from(soll, 'base64')
  const ist = await begrenzt(() => scryptP(String(passwort).normalize('NFC'), Buffer.from(salz, 'base64'), sollB.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: SPEICHER }), vorrang)
  return Boolean(gespeichert) && timingSafeEqual(ist, sollB)
}

/** true, wenn ein gespeicherter Hash nicht mit den aktuellen Parametern entstand (nach erfolgreicher Anmeldung neu hashen). */
export function veraltet(gespeichert) {
  const t = String(gespeichert || '').split('$')
  return !(t[0] === 'scrypt' && Number(t[1]) === N && Number(t[2]) === R && Number(t[3]) === P && Buffer.from(t[5] || '', 'base64').length === LAENGE)
}

// Häufige Passwörter ab 10 Zeichen (10.000 aus SecLists, MIT; Datei daten/haeufige-passwoerter.txt). ASVS 6.2.4.
const HAEUFIG = new Set(readFileSync(new URL('./daten/haeufige-passwoerter.txt', import.meta.url), 'utf8')
  .split('\n').filter(z => z && !z.startsWith('#')))
// Kontextwörter (ASVS 6.1.2, 6.2.11): Name der Plattform; dazu je Konto Name und Anzeigename.
export const KONTEXTWOERTER = ['kellersthenic', 'kellersthenics']

/**
 * Gibt den Schlüssel der Fehlermeldung zurück oder null.
 * @param {string} passwort
 * @param {Array<string|null|undefined>} [kontext] Name, Anzeigename usw. des Kontos
 */
export function regelVerletzt(passwort, kontext = []) {
  if (typeof passwort !== 'string' || [...passwort].length < 10) return 'passwort.zu_kurz'
  if (passwort.length > 200) return 'passwort.zu_lang'
  const klein = passwort.normalize('NFC').toLowerCase()
  if (HAEUFIG.has(klein)) return 'passwort.zu_haeufig'
  const woerter = [...KONTEXTWOERTER, ...kontext.flatMap(k => String(k || '').toLowerCase().split(/[\s._@-]+/)), ...kontext.map(k => String(k || '').toLowerCase())]
  if (woerter.some(w => w.length >= 4 && klein.includes(w))) return 'passwort.kontext'
  return null
}

export function zufallsPasswort() {
  return randomBytes(15).toString('base64url')
}
