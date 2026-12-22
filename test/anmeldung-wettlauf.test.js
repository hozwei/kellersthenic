// Anmeldung, Passwortwechsel und zweiter Faktor: gleichzeitige Vorgänge und Randfälle, die bis 0.11.4 schiefgingen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import pg from 'pg'
import pino from 'pino'
import { umgebung, anfrage, adminCookie, uhrVor, URL_APP } from './hilfe.js'
import * as TOTP from '../server/totp.js'
import * as sicherung from '../server/sicherung.js'
import { bauen } from '../server/app.js'
import { pool as neuerPool } from '../server/db.js'
import { tokenHash } from '../server/hilfen.js'

const roh = (app, m, url, o = {}) => anfrage(app, m, url, { ...o, roh: true })
const cookieAus = (r, muster) => [].concat(r.headers['set-cookie'] || []).map(s => s.split(';')[0]).find(s => muster.test(s))
const warte = (ms) => new Promise(r => setTimeout(r, ms))
const WORT = 'Wiese-Birke-Fels-12', NEU = 'Anderer-Satz-Weide-34'
const code = (k) => { uhrVor(); return TOTP.hotp(k, TOTP.schritt()) }

/** Konto mit eigenem Passwort, Sitzung auf der Pflichtseite (noch ohne zweiten Faktor). */
async function person(u, admin, name) {
  const r = await roh(u.app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name, anzeigename: 'Person ' + name } })
  assert.equal(r.status, 201, r.body)
  const a = await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name, passwort: r.json.passwort } })
  const p = await roh(u.app, 'POST', '/api/v1/ich/passwort', { cookie: a.cookie, daten: { alt: r.json.passwort, neu: WORT } })
  assert.equal(p.status, 200, p.body)
  return { id: r.json.benutzer.id, name, cookie: p.cookie }
}
/** Beginnt das Einrichten und gibt den Schlüssel zurück. */
async function starten(u, cookie, daten = {}) {
  const s = await roh(u.app, 'POST', '/api/v1/ich/totp/start', { cookie, daten })
  assert.equal(s.status, 200, s.body)
  return TOTP.base32Lesen(new URL(s.json.uri).searchParams.get('secret'))
}
const bestaetigen = (u, cookie, k) => roh(u.app, 'POST', '/api/v1/ich/totp/bestaetigen', { cookie, daten: { code: code(k) } })
/** Konto mit eingerichtetem zweitem Faktor und voller Sitzung. */
async function personMitTotp(u, admin, name) {
  const p = await person(u, admin, name)
  const k = await starten(u, p.cookie)
  const b = await bestaetigen(u, p.cookie, k)
  assert.equal(b.status, 200, b.body)
  return { ...p, cookie: b.cookie, k, codes: b.json.wiederherstellung }
}
const zugriff = async (u, cookie) => cookie ? (await roh(u.app, 'GET', '/api/v1/katalog/stand', { cookie })).status : 401
const sitzungen = async (u, id) => (await u.pool.query('SELECT count(*)::int AS n FROM sitzung WHERE benutzer_id = $1', [id])).rows[0].n
async function neu(t, extra) { const u = await umgebung(extra); t.after(() => u.ende()); return { ...u, admin: await adminCookie(u.app) } }
/** Zweite Verbindung zur Datenbank (hält Sperren, schreibt dazwischen). */
async function daneben(t, u) { const c = new pg.Client(u.e.db); c.on('error', () => {}); await c.connect(); t.after(() => c.end().catch(() => {})); return c }

test('Anmeldung läuft schon, während der zweite Faktor bestätigt wird: danach kein Zugriff ohne Code', async (t) => {
  const u = await neu(t), p = await person(u, u.admin, 'anna'), k = await starten(u, p.cookie)
  const fremd = roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: WORT } })
  await warte(60)
  const b = await bestaetigen(u, p.cookie, k)
  assert.equal(b.status, 200, b.body)
  const f = await fremd
  assert.notEqual(await zugriff(u, f.cookie), 200, 'Sitzung nur mit Passwort hat vollen Zugriff')
  assert.equal(await zugriff(u, b.cookie), 200, 'die Person behält ihre neue Sitzung')
})

test('Passwortwechsel läuft schon, während der zweite Faktor bestätigt wird: danach kein Zugriff ohne Code', async (t) => {
  const u = await neu(t), p = await person(u, u.admin, 'anna')
  const fremd = await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: WORT } })
  const k = await starten(u, p.cookie)
  const wechsel = roh(u.app, 'POST', '/api/v1/ich/passwort', { cookie: fremd.cookie, daten: { alt: WORT, neu: NEU } })
  await warte(60)
  await bestaetigen(u, p.cookie, k)
  const w = await wechsel
  assert.notEqual(await zugriff(u, w.cookie), 200, 'Sitzung nur mit Passwort hat vollen Zugriff')
})

test('„Überall abmelden“ gilt auch für eine Sitzung, die gerade ihr Passwort wechselt', async (t) => {
  const u = await neu(t), p = await personMitTotp(u, u.admin, 'anna')
  const wechsel = roh(u.app, 'POST', '/api/v1/ich/passwort', { cookie: p.cookie, daten: { alt: WORT, neu: NEU } })
  await warte(60)
  assert.equal((await roh(u.app, 'POST', `/api/v1/benutzer/${p.id}/abmelden`, { cookie: u.admin })).status, 200)
  const w = await wechsel
  assert.notEqual(await zugriff(u, w.cookie), 200, 'beendete Sitzung lebt weiter')
  assert.equal(await sitzungen(u, p.id), 0)
})

test('Bestätigen mit inzwischen beendeter Sitzung bindet keinen Faktor und öffnet keine Sitzung', async (t) => {
  const u = await neu(t), p = await person(u, u.admin, 'anna'), k = await starten(u, p.cookie), c = await daneben(t, u)
  // Zurücksetzen durch den Admin, Transaktion noch offen: dieselben Anweisungen wie server/module/benutzer.js
  await c.query('BEGIN')
  await c.query(`UPDATE benutzer SET passwort_aendern = true WHERE id = $1`, [p.id])
  const b = bestaetigen(u, p.cookie, k)
  await warte(300)
  await c.query('DELETE FROM sitzung WHERE benutzer_id = $1', [p.id])
  await c.query('COMMIT')
  assert.equal((await b).status, 401)
  assert.equal(await sitzungen(u, p.id), 0)
  assert.equal((await u.pool.query('SELECT totp_seit FROM benutzer WHERE id = $1', [p.id])).rows[0].totp_seit, null)
})

test('Eine zweite Anmeldung mit richtigem Passwort beendet die laufende der Person nicht', async (t) => {
  const u = await neu(t), p = await personMitTotp(u, u.admin, 'anna')
  const eins = await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: WORT } })
  assert.equal(eins.json.zweiter_faktor, true)
  assert.equal((await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: WORT } })).json.zweiter_faktor, true, 'fremde Anmeldung')
  const r = await roh(u.app, 'POST', '/api/v1/anmeldung/code', { cookie: cookieAus(eins, /^ksz=./), daten: { code: code(p.k) } })
  assert.equal(r.status, 200, r.body)
  // Der Passwortwechsel beendet weiter alle offenen Schritte (Prüfbericht S6)
  assert.equal((await roh(u.app, 'POST', '/api/v1/ich/passwort', { cookie: r.cookie, daten: { alt: WORT, neu: NEU } })).status, 200)
  assert.equal((await u.pool.query('SELECT count(*)::int AS n FROM anmeldeschritt WHERE benutzer_id = $1 AND laeuft_ab > now()', [p.id])).rows[0].n, 0)
})

test('Wiederherstellen macht beendete Sitzungen und offene Anmeldeschritte nicht wieder gültig', async (t) => {
  const u = await umgebung(), b = neuerPool(u.e.db, 'kellersthenic-befehl')
  let zweite
  t.after(async () => { await zweite?.close(); await b.end(); await u.ende() })
  const admin = await adminCookie(u.app), p = await personMitTotp(u, admin, 'anna')
  assert.equal((await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: WORT } })).json.zweiter_faktor, true)
  const name = await sicherung.sichern(u.e, 'hand')
  assert.equal((await roh(u.app, 'POST', `/api/v1/benutzer/${p.id}/abmelden`, { cookie: admin })).status, 200)
  assert.equal(await zugriff(u, p.cookie), 401)
  await u.pool.end(); u.pool.end = async () => {}
  await sicherung.wiederherstellen(u.e, join(u.e.sicherung.ordner, name), () => {}, b)
  zweite = await bauen(u.e, b, { logger: false })
  assert.equal(await zugriff({ app: zweite }, p.cookie), 401, 'abgemeldete Sitzung gilt nach dem Zurückspielen wieder')
  assert.equal((await b.query('SELECT (SELECT count(*) FROM sitzung)::int + (SELECT count(*) FROM anmeldeschritt)::int AS n')).rows[0].n, 0)
  assert.equal((await b.query(`SELECT count(*)::int AS n FROM benutzer WHERE name = 'anna'`)).rows[0].n, 1, 'übrige Daten sind da')
})

test('Bekanntes Gerät kommt trotz voller Schlange fremder Anmeldungen durch', async (t) => {
  const u = await neu(t), p = await personMitTotp(u, u.admin, 'anna')
  const a = await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: WORT } })
  const r = await roh(u.app, 'POST', '/api/v1/anmeldung/code', { cookie: cookieAus(a, /^ksz=./), daten: { code: code(p.k) } })
  const geraet = cookieAus(r, /^ksg=./)
  assert.ok(geraet)
  // 40 fremde Anmeldungen mit Zufallsnamen aus 40 /64-Netzen eines /56
  const last = Array.from({ length: 40 }, (_, i) => u.app.inject({ method: 'POST', url: '/api/v1/anmeldung', headers: { origin: URL_APP },
    remoteAddress: `2001:db8:0:${i.toString(16)}::1`, payload: { name: 'zufall-' + i, passwort: 'Falsches-Wort-1' } }))
  await warte(100)
  const ich = await roh(u.app, 'POST', '/api/v1/anmeldung', { cookie: geraet, daten: { name: 'anna', passwort: WORT } })
  const antworten = (await Promise.all(last)).map(x => x.statusCode)
  assert.ok(antworten.includes(429), 'Schlange war voll')
  assert.equal(ich.status, 200, ich.body)
})

test('Zurücksetzen durch den Admin gewinnt gegen einen laufenden Passwortwechsel', async (t) => {
  const u = await neu(t), p = await personMitTotp(u, u.admin, 'anna')
  const wechsel = roh(u.app, 'POST', '/api/v1/ich/passwort', { cookie: p.cookie, daten: { alt: WORT, neu: NEU } })
  await warte(60)
  const z = await roh(u.app, 'POST', `/api/v1/benutzer/${p.id}/passwort`, { cookie: u.admin })
  assert.equal(z.status, 200, z.body)
  const w = await wechsel
  assert.equal((await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: z.json.passwort } })).status, 200, 'Einmalpasswort des Admins gilt nicht')
  assert.notEqual(w.status, 200, 'der Wechsel darf keinen Erfolg melden')
})

test('Zurücksetzen durch den Admin gewinnt gegen das Neu-Hashen einer laufenden Anmeldung', async (t) => {
  const u = await neu(t), p = await person(u, u.admin, 'anna')
  const { scryptSync, randomBytes } = await import('node:crypto')
  const salz = randomBytes(16) // Hash mit halber Arbeitslast, wie ihn eine ältere Fassung geschrieben hätte
  const alt = `scrypt$${2 ** 16}$8$1$${salz.toString('base64')}$${scryptSync(WORT, salz, 64, { N: 2 ** 16, r: 8, p: 1, maxmem: 2 ** 28 }).toString('base64')}`
  await u.pool.query('UPDATE benutzer SET passwort_hash = $2 WHERE id = $1', [p.id, alt])
  const an = roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: WORT } })
  await warte(30)
  const z = await roh(u.app, 'POST', `/api/v1/benutzer/${p.id}/passwort`, { cookie: u.admin })
  assert.equal(z.status, 200, z.body)
  await an
  assert.equal((await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: z.json.passwort } })).status, 200, 'Einmalpasswort des Admins gilt nicht')
})

test('Bestätigen übernimmt nur den geprüften Schlüssel', async (t) => {
  const u = await neu(t), p = await person(u, u.admin, 'anna'), c = await daneben(t, u)
  const k = await starten(u, p.cookie)
  const fremderSchluessel = TOTP.verschluesseln(u.app.totpKey, p.id, TOTP.neuerSchluessel())
  await c.query('BEGIN')
  await c.query('SELECT 1 FROM benutzer WHERE id = $1 FOR UPDATE', [p.id])
  const b = bestaetigen(u, p.cookie, k) // liest und prüft den eigenen Schlüssel, wartet dann beim Schreiben
  await warte(300)
  await c.query('UPDATE benutzer SET totp_neu = $2 WHERE id = $1', [p.id, fremderSchluessel]) // zweiter Start dazwischen
  await c.query('COMMIT')
  const r = await b
  const { rows: [z] } = await u.pool.query('SELECT totp_schluessel FROM benutzer WHERE id = $1', [p.id])
  if (z.totp_schluessel) assert.deepEqual(TOTP.entschluesseln(u.app.totpKey, p.id, z.totp_schluessel), k, 'ein nie geprüfter Schlüssel ist aktiv')
  else assert.equal(r.json.fehler, 'totp.einrichtung_abgelaufen')
})

test('Neu eingerichteter Faktor ist nicht von alten Fehlversuchen gesperrt', async (t) => {
  const u = await neu(t), p = await personMitTotp(u, u.admin, 'anna')
  await u.pool.query('UPDATE benutzer SET totp_fehler = 50 WHERE id = $1', [p.id])
  const k = await starten(u, p.cookie, { passwort: WORT })
  assert.equal((await bestaetigen(u, p.cookie, k)).status, 200)
  const a = await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: WORT } })
  const r = await roh(u.app, 'POST', '/api/v1/anmeldung/code', { cookie: cookieAus(a, /^ksz=./), daten: { code: code(k) } })
  assert.equal(r.status, 200, r.body)
})

test('Gemeinsames Gerät: Die Kennung schützt jedes dort angemeldete Konto', async (t) => {
  const u = await neu(t), konten = [await person(u, u.admin, 'anna'), await person(u, u.admin, 'bert')]
  let geraet
  for (const p of konten) { // beide melden sich nacheinander am selben Browser an
    const r = await roh(u.app, 'POST', '/api/v1/anmeldung', { cookie: geraet, daten: { name: p.name, passwort: WORT } })
    assert.equal(r.status, 200, r.body)
    geraet = cookieAus(r, /^ksg=./) ?? geraet
  }
  for (const p of konten) for (let i = 0; i < 5; i++) await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: p.name, passwort: 'Falsches-Wort-1' } })
  for (const p of konten) assert.equal((await roh(u.app, 'POST', '/api/v1/anmeldung', { cookie: geraet, daten: { name: p.name, passwort: WORT } })).status, 200, p.name)
})

/** App mit mitgelesenem Log. */
async function mitLog(t, u) {
  const app = await bauen(u.e, u.pool, { logger: true }), zeilen = []
  app.log[pino.symbols.streamSym] = { write: (z) => zeilen.push(z) }
  await app.ready(); t.after(() => app.close())
  return { app, zeilen }
}

test('Ins Namensfeld getippter Text steht weder im Log noch in der Sicherung', async (t) => {
  const u = await neu(t), { app, zeilen } = await mitLog(t, u), getippt = 'mein-geheimes-wort-77'
  for (let i = 0; i < 6; i++) await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: getippt, passwort: 'x' } })
  assert.ok(zeilen.some(z => z.includes('anmeldung.fehlschlag')), 'Fehlschlag steht im Log')
  assert.ok(zeilen.some(z => z.includes('anmeldung.gesperrt')), 'Sperre steht im Log')
  assert.deepEqual(zeilen.filter(z => z.includes(getippt)), [])
  const { execFileSync } = await import('node:child_process')
  const datei = join(u.e.sicherung.ordner, await sicherung.sichern(u.e, 'hand'))
  const sql = execFileSync(join(u.e.sicherung.pgBin, 'pg_restore'), ['--file', '-', datei], { env: { ...process.env }, maxBuffer: 1 << 28 }).toString()
  assert.ok(sql.includes('CREATE TABLE public.anmeldeversuch'), 'Tabelle selbst ist in der Sicherung')
  assert.ok(!sql.includes(getippt), 'getippter Text steht in der Sicherung')
})

test('NUL-Zeichen ist eine ungültige Eingabe, kein interner Fehler', async (t) => {
  const u = await neu(t)
  const r = await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'a\u0000b', passwort: 'x' } })
  assert.deepEqual([r.status, r.json.fehler], [400, 'fehler.eingabe'])
  assert.equal((await roh(u.app, 'POST', '/api/v1/benutzer', { cookie: u.admin, daten: { name: 'nul', anzeigename: 'a\u0000b' } })).status, 400)
  assert.equal((await roh(u.app, 'POST', '/api/v1/verbindungen', { cookie: u.admin, daten: { name: 'a\u0000b' } })).status, 400)
})

test('Liste der Verbindungen nennt, wer das Token erzeugt hat', async (t) => {
  const u = await neu(t)
  const p = await personMitTotp(u, u.admin, 'anna')
  assert.equal((await roh(u.app, 'PATCH', '/api/v1/benutzer/' + p.id, { cookie: u.admin, daten: { rolle: 'admin' } })).status, 200)
  const a = await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: WORT } })
  const c = (await roh(u.app, 'POST', '/api/v1/anmeldung/code', { cookie: cookieAus(a, /^ksz=./), daten: { code: code(p.k) } })).cookie
  assert.equal((await roh(u.app, 'POST', '/api/v1/verbindungen', { cookie: c, daten: { name: 'Uhr', benutzer: [p.id] } })).status, 201)
  assert.equal((await roh(u.app, 'PATCH', '/api/v1/benutzer/' + p.id, { cookie: u.admin, daten: { rolle: 'benutzer' } })).status, 200)
  assert.equal((await roh(u.app, 'GET', '/api/v1/verbindungen', { cookie: u.admin })).json[0].token_von, 'anna')
  // Erneuert ein anderer Admin das Token, hat er es: die Liste nennt dann ihn
  const v = (await roh(u.app, 'GET', '/api/v1/verbindungen', { cookie: u.admin })).json[0]
  assert.equal((await roh(u.app, 'POST', `/api/v1/verbindungen/${v.id}/token`, { cookie: u.admin })).json.verbindung.token_von, 'chef')
  await u.pool.query('UPDATE verbindung SET erstellt_von = $2 WHERE id = $1', [v.id, p.id])
  await roh(u.app, 'DELETE', '/api/v1/benutzer/' + p.id, { cookie: u.admin })
  const l = (await roh(u.app, 'GET', '/api/v1/verbindungen', { cookie: u.admin })).json[0]
  assert.ok('token_von' in l && l.token_von === null, 'gelöschtes Konto: ohne Namen')
})

test('Verletzte Prüfregel: 400 statt 500, keine Zeileninhalte im Log', async (t) => {
  const u = await neu(t), p = await person(u, u.admin, 'anna'), { app, zeilen } = await mitLog(t, u)
  const r = await roh(app, 'PATCH', '/api/v1/benutzer/' + p.id, { cookie: u.admin, daten: { anzeigename: '   ' } })
  assert.equal(r.status, 400, r.body)
  assert.deepEqual(zeilen.filter(z => z.includes('scrypt$')), [])
  // allgemein: Datenbankfehler ohne „Failing row contains (…)“
  app.pool.query('SELECT 1')
  await assert.rejects(u.pool.query(`UPDATE benutzer SET anzeigename = '' WHERE id = $1`, [p.id]), (e) => /scrypt/.test(e.detail))
})
