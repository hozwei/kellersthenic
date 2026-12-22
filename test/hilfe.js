// Testhilfen: je Testdatei eine frische Datenbank auf dem Test-PostgreSQL (KS_TEST_DB_*), App ohne Netz (inject).
import pg from 'pg'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lesen } from '../server/einstellungen.js'
import { pool as neuerPool } from '../server/db.js'
import { migrieren } from '../server/migration.js'
import { sicherstellen } from '../server/erster-admin.js'
import { bauen } from '../server/app.js'
import { importieren } from '../server/katalog/import.js'
import * as KATALOG_JS from '../gemeinsam/coach/katalog.js'
import * as TOTP from '../server/totp.js'

// Ein Ordner je Testprozess für alles, was die Tests ablegen (Sicherungen, Kataloge, Modelle); am Ende ist er wieder weg.
const ORDNER = mkdtempSync(join(tmpdir(), 'ks-test-'))
process.env.TMPDIR = ORDNER
process.on('exit', () => rmSync(ORDNER, { recursive: true, force: true }))

// Zweiter Faktor in Tests: Die Hilfen richten TOTP automatisch ein und geben bei der Anmeldung den Code ein. Ein Code
// gilt nur einmal je Zeitschritt; damit mehrere Anmeldungen hintereinander gehen, rückt die Uhr der Prüfung je Code um
// einen Schritt vor (dieselbe Modulinstanz wie im Server, der per inject im selben Prozess läuft).
let versatz = 0
TOTP.uhr.jetzt = () => Date.now() + versatz
/** @type {WeakMap<object, Map<string, Buffer>>} */
const SCHLUESSEL = new WeakMap()
export function totpSchluessel(app, name) { return SCHLUESSEL.get(app)?.get(name) }
/** Nächster gültiger Code für ein Konto mit eingerichtetem TOTP (rückt die Uhr vor). */
export function totpCode(app, name) {
  versatz += TOTP.SCHRITT_S * 1000
  return TOTP.hotp(totpSchluessel(app, name), TOTP.schritt())
}
/** Uhr der Prüfung vorrücken, ohne einen Code zu erzeugen. */
export function uhrVor(schritte = 1) { versatz += schritte * TOTP.SCHRITT_S * 1000 }
const schrittCookieAus = (r) => [].concat(r.headers['set-cookie'] || []).map(s => s.split(';')[0]).find(s => /^(__Host-)?ksz=./.test(s))

/** Richtet TOTP für die Sitzung ein (Pflichtseite) und gibt das neue Cookie und die Wiederherstellungscodes zurück. */
export async function totpEinrichten(app, cookie, passwort) {
  const ich = await anfrage(app, 'GET', '/api/v1/ich', { cookie, roh: true })
  const s = await anfrage(app, 'POST', '/api/v1/ich/totp/start', { cookie, daten: passwort ? { passwort } : {}, roh: true })
  if (s.status !== 200) throw new Error('TOTP-Start: ' + s.body)
  const key = TOTP.base32Lesen(new URL(s.json.uri).searchParams.get('secret'))
  if (!SCHLUESSEL.has(app)) SCHLUESSEL.set(app, new Map())
  versatz += TOTP.SCHRITT_S * 1000
  const b = await anfrage(app, 'POST', '/api/v1/ich/totp/bestaetigen', { cookie, daten: { code: TOTP.hotp(key, TOTP.schritt()) }, roh: true })
  if (b.status !== 200) throw new Error('TOTP-Bestätigung: ' + b.body)
  SCHLUESSEL.get(app).set(ich.json.name, key)
  return { cookie: b.cookie, codes: b.json.wiederherstellung }
}

export const URL_APP = 'http://kellersthenic.test'
const basis = {
  host: process.env.KS_TEST_DB_HOST || '127.0.0.1', port: Number(process.env.KS_TEST_DB_PORT || 54318),
  user: process.env.KS_TEST_DB_BENUTZER || 'postgres', password: process.env.KS_TEST_DB_PASSWORT || undefined
}

export async function frischeDb() {
  const name = 'ks_test_' + randomBytes(5).toString('hex')
  const c = new pg.Client({ ...basis, database: 'postgres' })
  await c.connect(); await c.query(`CREATE DATABASE ${name}`); await c.end()
  return {
    name,
    async loeschen() { const d = new pg.Client({ ...basis, database: 'postgres' }); await d.connect(); await d.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await d.end() }
  }
}

export async function einstellungen(dbName, extra = {}) {
  const ordner = await mkdtemp(join(tmpdir(), 'ks-sich-'))
  return lesen({
    KS_URL: URL_APP, KS_DB_HOST: basis.host, KS_DB_PORT: String(basis.port), KS_DB_NAME: dbName, KS_DB_BENUTZER: basis.user,
    ...(basis.password ? { KS_DB_PASSWORT: basis.password } : {}),
    KS_ADMIN_NAME: 'chef', KS_ADMIN_PASSWORT: 'Start-Passwort-1', KS_SICHERUNG_ORDNER: ordner,
    KS_PG_BIN: process.env.KS_PG_BIN || '', ...extra
  })
}

/** Frische Datenbank, migriert, erster Admin, App. */
export async function umgebung(extra = {}, { katalog } = {}) {
  const db = await frischeDb()
  const e = await einstellungen(db.name, { KS_MODELLE_ORDNER: join(tmpdir(), 'ks-keine-modelle'), ...extra })
  const pool = neuerPool(e.db)
  await migrieren(pool)
  if (katalog) await importieren(pool, katalog)
  await sicherstellen(pool, e, () => {})
  const app = await bauen(e, pool, { logger: !!process.env.KS_TEST_LOG })
  await app.ready()
  return { e, pool, app, db, async ende() { await app.close(); await pool.end(); await db.loeschen() } }
}

/** Anfrage mit Herkunft der App und optionalem Cookie. */
/**
 * roh: ohne die Automatik für den zweiten Faktor. Sonst gibt eine Anmeldung mit eingerichtetem TOTP den Code selbst
 * ein, und nach Anmeldung oder Passwortwechsel richtet sie TOTP ein, wenn die Sitzung es verlangt.
 */
export async function anfrage(app, methode, url, { daten, cookie, origin = URL_APP, kopf = {}, roh = false } = {}) {
  const r = await anfrageRoh(app, methode, url, { daten, cookie, origin, kopf })
  if (roh || r.status !== 200 || methode !== 'POST') return r
  if (url === '/api/v1/anmeldung' && r.json?.zweiter_faktor && totpSchluessel(app, daten.name.trim().toLowerCase())) {
    const z = schrittCookieAus(r)
    return anfrage(app, 'POST', '/api/v1/anmeldung/code', { daten: { code: totpCode(app, daten.name.trim().toLowerCase()) }, cookie: [cookie, z].filter(Boolean).join('; '), origin, kopf })
  }
  if (['/api/v1/anmeldung', '/api/v1/anmeldung/code', '/api/v1/ich/passwort'].includes(url) && r.cookie) {
    const ich = await anfrageRoh(app, 'GET', '/api/v1/ich', { cookie: r.cookie, origin, kopf })
    if (ich.json?.totp_einrichten && !ich.json.passwort_aendern) {
      const t = await totpEinrichten(app, r.cookie)
      return { ...r, cookie: t.cookie, json: url === '/api/v1/ich/passwort' ? r.json : { ...r.json, totp: true, totp_einrichten: false } }
    }
  }
  return r
}

async function anfrageRoh(app, methode, url, { daten, cookie, origin = URL_APP, kopf = {} } = {}) {
  const headers = { ...kopf }
  if (origin) headers.origin = origin
  if (cookie) headers.cookie = cookie
  const r = await app.inject({ method: methode, url, headers, ...(daten !== undefined ? { payload: daten } : {}) })
  const setCookie = [].concat(r.headers['set-cookie'] || []).map(s => s.split(';')[0]).find(s => /^(__Host-)?ks=./.test(s))
  let json = null
  try { json = r.json() } catch {}
  return { status: r.statusCode, json, cookie: setCookie, headers: r.headers, body: r.body }
}

export async function anmelden(app, name, passwort) {
  const r = await anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name, passwort } })
  if (r.status !== 200) throw new Error(`Anmeldung ${name}: ${r.status} ${r.body}`)
  return r.cookie
}

/** Erster Admin, Passwort schon geändert. */
export async function adminCookie(app) {
  const c = await anmelden(app, 'chef', 'Start-Passwort-1')
  const r = await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c, daten: { alt: 'Start-Passwort-1', neu: 'Eigenes-Passwort-2' } })
  if (r.status !== 200) throw new Error('Passwortwechsel: ' + r.body)
  return r.cookie
}

/**
 * Prüffelder des Katalogs 1.33 für Testeinträge (Verfahren Abschnitte 2, 4, 5): geprüft, Bereiche aus den Muskeln
 * als Hauptarbeit, Stufen wie in der Tabelle des Verfahrens, Dosierung der Klasse kraft oder halten. o: {pruefung, auflagen,
 * aus, klaeren, gruppe, belastung, dosierung, klasse: 'kraft'|'halten'|'leicht'}
 */
export function geprueft(d, o = {}) {
  const { bereicheAusMuskeln } = KATALOG_JS
  const klasse = o.klasse || (/halte/i.test(d.art || '') ? 'halten' : 'kraft')
  const stufe = klasse === 'leicht' ? { leicht: 'leicht', regulaer: 'leicht' } : { leicht: 'leicht', regulaer: 'regulaer', hoch: 'hoch' }
  const belastung = o.belastung || bereicheAusMuskeln(d).bereiche.map(b => ({ bereich: b, rolle: klasse === 'halten' ? 'halten' : 'ziehen', haupt: true, stufe }))
  const DOS = {
    kraft: { messgroesse: 'wiederholungen', je_seite: false, einstieg: 'leicht', stufen: { leicht: { saetze: [1, 1], bereich: [5, 8], pause_s: 90 }, regulaer: { saetze: [2, 3], bereich: [8, 12], pause_s: 120 }, hoch: { saetze: [3, 3], bereich: [6, 8], pause_s: 180 } } },
    halten: { messgroesse: 'haltezeit_s', je_seite: false, einstieg: 'leicht', stufen: { leicht: { saetze: [1, 2], bereich: [10, 15], pause_s: 60 }, regulaer: { saetze: [2, 3], bereich: [15, 30], pause_s: 90 }, hoch: { saetze: [3, 3], bereich: [30, 45], pause_s: 120 } } },
    leicht: { messgroesse: 'haltezeit_s', je_seite: false, einstieg: 'leicht', stufen: { leicht: { saetze: [2, 2], bereich: [15, 20], pause_s: null }, regulaer: { saetze: [2, 4], bereich: [20, 30], pause_s: null }, hoch: null } }
  }
  const pruefung = o.pruefung || (o.auflagen?.length ? 'GEPRUEFT_MIT_AUFLAGE' : 'GEPRUEFT')
  return {
    ...d, belastung,
    dosierung: pruefung === 'NICHT_FREIGEGEBEN' ? null : (o.dosierung || DOS[klasse]),
    sicherheit: { ...(d.sicherheit || {}), pruefung, einsatz: { ergebnis: pruefung, auflagen: (o.auflagen || []).map(k => ({ kennung: k, text: 'Auflage ' + k })),
      ausschluss_filter: o.aus || [], vorher_klaeren_filter: o.klaeren || [], grund: pruefung === 'NICHT_FREIGEGEBEN' ? 'Fortgeschrittene Fertigkeit' : null } },
    vergleichsgruppe: { kennung: o.gruppe ?? null, rolle: 'ziehen', begruendung: null, grund: o.gruppe ? null : 'Test', stand: '2026-12-20' }
  }
}
