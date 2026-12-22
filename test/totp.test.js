// Zweiter Faktor (TOTP, RFC 6238) Pflicht für lokale Konten (Etappe 7, Audit M4): Ablauf, Pflichtseite, Sperre,
// einmalige Codes, Wiederherstellungscodes, neu einrichten, Zurücksetzen durch Admin und im Container, Verschlüsselung.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { umgebung, anfrage, adminCookie, totpCode, totpSchluessel, totpEinrichten, uhrVor, URL_APP } from './hilfe.js'
import * as TOTP from '../server/totp.js'
import { bauen } from '../server/app.js'

const roh = (app, m, url, o = {}) => anfrage(app, m, url, { ...o, roh: true })
const cookieAus = (r, muster) => [].concat(r.headers['set-cookie'] || []).map(s => s.split(';')[0]).find(s => muster.test(s))
const schritt = (r) => cookieAus(r, /^ksz=./)

test('RFC 6238: Testvektoren (SHA-1), Base32, Fenster, Wiederherstellungscodes', () => {
  const k = Buffer.from('12345678901234567890')
  // Anhang B von RFC 6238, 8 Stellen gekürzt auf 6 (letzte 6 Ziffern)
  for (const [t, soll] of [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037']]) {
    assert.equal(TOTP.hotp(k, Math.floor(t / 30)), soll, String(t))
  }
  assert.equal(TOTP.base32(Buffer.from('foobar')), 'MZXW6YTBOI')
  assert.deepEqual(TOTP.base32Lesen('MZXW 6YTB-OI'), Buffer.from('foobar'))
  const alt = TOTP.uhr.jetzt
  try {
    TOTP.uhr.jetzt = () => 1111111111000
    const s = TOTP.schritt()
    assert.equal(TOTP.pruefen(k, TOTP.hotp(k, s - 1)), s - 1, 'ein Schritt zurück')
    assert.equal(TOTP.pruefen(k, TOTP.hotp(k, s + 1)), s + 1, 'ein Schritt vor')
    assert.equal(TOTP.pruefen(k, TOTP.hotp(k, s - 2)), null, 'zwei Schritte zurück')
    assert.equal(TOTP.pruefen(k, TOTP.hotp(k, s), s), null, 'derselbe Schritt nicht zweimal')
    assert.equal(TOTP.pruefen(k, '12345'), null)
  } finally { TOTP.uhr.jetzt = alt }
  const c = TOTP.wiederherstellungscode()
  assert.match(c, /^[a-km-np-z2-9]{5}(-[a-km-np-z2-9]{5}){4}$/)
  assert.ok(TOTP.istWiederherstellungscode(c.toUpperCase().replace(/-/g, ' ')))
  assert.deepEqual(TOTP.codeHash(c), TOTP.codeHash(' ' + c.toUpperCase().replace(/-/g, '')))
})

test('Pflicht: Passwort, Pflichtseite mit nur nötigen Routen, Einrichten, danach Anmeldung mit Code', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  // erste Anmeldung: Passwort ändern, dann Pflichtseite
  const a = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Start-Passwort-1' } })
  assert.equal(a.json.passwort_aendern, true)
  assert.equal((await roh(app, 'POST', '/api/v1/ich/totp/start', { cookie: a.cookie, daten: {} })).json.fehler, 'fehler.passwort_aendern', 'erst das Passwort')
  const p = await roh(app, 'POST', '/api/v1/ich/passwort', { cookie: a.cookie, daten: { alt: 'Start-Passwort-1', neu: 'Eigenes-Passwort-2' } })
  const c = p.cookie
  const ich = await roh(app, 'GET', '/api/v1/ich', { cookie: c })
  assert.equal(ich.json.totp_einrichten, true)
  assert.equal(ich.json.totp, false)
  for (const [m, url] of [['GET', '/api/v1/benutzer'], ['GET', '/api/v1/katalog/stand'], ['GET', '/api/v1/offline'], ['POST', '/api/v1/ich/totp/codes']]) {
    assert.equal((await roh(app, m, url, { cookie: c, daten: m === 'POST' ? { passwort: 'x' } : undefined })).json?.fehler, 'fehler.totp_einrichten', url)
  }
  for (const url of ['/api/v1/ich', '/api/v1/ich/sitzungen', '/api/v1/ich/totp']) assert.equal((await roh(app, 'GET', url, { cookie: c })).status, 200, url)

  // Einrichten: Schlüssel und URI, falscher Code, richtiger Code
  const s = await roh(app, 'POST', '/api/v1/ich/totp/start', { cookie: c, daten: {} })
  assert.match(s.json.schluessel, /^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/, '160 Bit in Gruppen')
  const uri = new URL(s.json.uri)
  assert.equal(uri.protocol, 'otpauth:')
  assert.equal(uri.searchParams.get('issuer'), 'Kellersthenic')
  assert.equal(uri.searchParams.get('secret'), s.json.schluessel.replace(/ /g, ''))
  const key = TOTP.base32Lesen(s.json.schluessel)
  const { rows: [vorher] } = await pool.query(`SELECT totp_neu, totp_schluessel FROM benutzer WHERE name = 'chef'`)
  assert.equal(vorher.totp_schluessel, null)
  assert.ok(!vorher.totp_neu.includes(key), 'Schlüssel verschlüsselt gespeichert')
  assert.equal((await roh(app, 'POST', '/api/v1/ich/totp/bestaetigen', { cookie: c, daten: { code: '000000' } })).json.fehler, 'totp.code_falsch')
  uhrVor()
  const b = await roh(app, 'POST', '/api/v1/ich/totp/bestaetigen', { cookie: c, daten: { code: TOTP.hotp(key, TOTP.schritt()) } })
  assert.equal(b.status, 200)
  assert.equal(b.json.wiederherstellung.length, 10)
  assert.equal(new Set(b.json.wiederherstellung).size, 10)
  assert.equal((await roh(app, 'GET', '/api/v1/ich', { cookie: c })).status, 401, 'alte Sitzung endet (neues Token)')
  assert.equal((await roh(app, 'GET', '/api/v1/katalog/stand', { cookie: b.cookie })).status, 200, 'neue Sitzung voll')
  const { rows: codes } = await pool.query(`SELECT hash FROM totp_wiederherstellung w JOIN benutzer b ON b.id = w.benutzer_id WHERE b.name = 'chef'`)
  assert.equal(codes.length, 10)
  assert.ok(codes.every(r => r.hash.length === 32), 'nur SHA-256 gespeichert')

  // Anmeldung: Passwort → Zwischenschritt (keine Sitzung), Code → Sitzung
  const z = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  assert.deepEqual(z.json, { zweiter_faktor: true })
  assert.equal(z.cookie, undefined, 'noch keine Sitzung')
  const zc = schritt(z)
  assert.ok(zc)
  assert.match([].concat(z.headers['set-cookie']).find(x => x.startsWith('ksz=')), /HttpOnly/i)
  assert.equal((await roh(app, 'GET', '/api/v1/ich', { cookie: zc })).status, 401, 'Zwischenschritt ist keine Sitzung')
  uhrVor()
  // Den Zeitschritt einmal merken: Springt die Uhr zwischen zwei Anfragen weiter, wäre „derselbe Code“ sonst schon der nächste.
  const nr = TOTP.schritt()
  const ok = await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: zc, daten: { code: TOTP.hotp(key, nr) } })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.totp, true)
  assert.equal(ok.json.totp_einrichten, false)
  assert.ok(ok.cookie)
  // derselbe Zwischenschritt gilt nur einmal
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: zc, daten: { code: TOTP.hotp(key, nr + 1) } })).json.fehler, 'anmeldung.schritt_abgelaufen')
  // derselbe Code nicht noch einmal (neuer Zwischenschritt, gleicher Zeitschritt)
  const z2 = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z2), daten: { code: TOTP.hotp(key, nr) } })).json.fehler, 'anmeldung.code_falsch', 'Code nur einmal (ASVS 6.5.1)')
  // ein älterer Code als der zuletzt angenommene auch nicht
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z2), daten: { code: TOTP.hotp(key, nr - 1) } })).json.fehler, 'anmeldung.code_falsch')
  // ohne Zwischenschritt
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { daten: { code: '123456' } })).json.fehler, 'anmeldung.schritt_abgelaufen')
  // Zwischenschritt abgelaufen
  const z3 = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  await pool.query(`UPDATE anmeldeschritt SET laeuft_ab = now() - interval '1 second'`)
  uhrVor()
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z3), daten: { code: TOTP.hotp(key, TOTP.schritt()) } })).json.fehler, 'anmeldung.schritt_abgelaufen')
  // Konto deaktiviert während des Zwischenschritts
  const z4 = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  assert.ok(schritt(z4))
  const { rows: [st] } = await pool.query(`SELECT count(*)::int AS n FROM anmeldeschritt`)
  assert.equal(st.n, 1, 'ein neuer Zwischenschritt ersetzt den alten')
})

test('Sperre: falsche Codes zählen, Zwischenschritt endet nach 5, Passwort leert den Zähler nicht', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  await adminCookie(app)
  const z = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  const zc = schritt(z)
  for (let i = 0; i < 4; i++) assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: zc, daten: { code: String(100000 + i) } })).json.fehler, 'anmeldung.code_falsch')
  const fuenf = await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: zc, daten: { code: '100004' } })
  assert.equal(fuenf.json.fehler, 'anmeldung.code_falsch')
  assert.match([].concat(fuenf.headers['set-cookie'] || []).join(), /ksz=;/, 'Zwischenschritt gelöscht')
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: zc, daten: { code: totpCode(app, 'chef') } })).json.fehler, 'anmeldung.schritt_abgelaufen', 'nach 5 falschen Codes neu mit Passwort')
  // 5 Fehlversuche je Name: jetzt gesperrt, auch das richtige Passwort
  const g = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  assert.equal(g.status, 429)
  // nach Ablauf der Sperre: Passwort richtig, die Fehlversuche bleiben stehen (kein Leeren durch das Passwort)
  await pool.query(`UPDATE anmeldeversuch SET zeit = zeit - interval '2 minutes'`)
  const z2 = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  assert.equal(z2.json.zweiter_faktor, true)
  const { rows: [n] } = await pool.query(`SELECT count(*)::int AS n FROM anmeldeversuch WHERE name = 'chef'`)
  assert.equal(n.n, 5, 'Fehlversuche bleiben bis zum vollständigen Erfolg')
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z2), daten: { code: '999999' } })).json.fehler, 'anmeldung.code_falsch')
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z2), daten: { code: totpCode(app, 'chef') } })).status, 429, 'sechster Fehlversuch sperrt wieder')
  await pool.query(`UPDATE anmeldeversuch SET zeit = zeit - interval '2 minutes'`)
  const ok = await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z2), daten: { code: totpCode(app, 'chef') } })
  assert.equal(ok.status, 200)
  const { rows: [m] } = await pool.query(`SELECT count(*)::int AS n FROM anmeldeversuch WHERE name = 'chef'`)
  assert.equal(m.n, 0, 'Erfolg leert den Zähler')
})

test('Wiederherstellungscodes: je einmal, neue Codes nur mit Passwort, neu einrichten', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  const a = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Start-Passwort-1' } })
  const p = await roh(app, 'POST', '/api/v1/ich/passwort', { cookie: a.cookie, daten: { alt: 'Start-Passwort-1', neu: 'Eigenes-Passwort-2' } })
  const { cookie, codes } = await totpEinrichten(app, p.cookie)
  const mitCode = async (code) => {
    const z = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
    return roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z), daten: { code } })
  }
  const r = await mitCode(codes[3].toUpperCase().replace(/-/g, ' '))
  assert.equal(r.status, 200, 'Groß/klein und Leerzeichen egal')
  assert.equal((await mitCode(codes[3])).json.fehler, 'anmeldung.code_falsch', 'nur einmal')
  assert.equal((await roh(app, 'GET', '/api/v1/ich/totp', { cookie: r.cookie })).json.codes, 9)
  const { rows: prot } = await pool.query(`SELECT angaben FROM protokoll WHERE aktion = 'anmeldung.erfolg' ORDER BY id DESC LIMIT 1`)
  assert.equal(prot[0].angaben.zweiter_faktor, 'wiederherstellung')

  // neue Codes: Passwort nötig, falsches zählt
  assert.equal((await roh(app, 'POST', '/api/v1/ich/totp/codes', { cookie: r.cookie, daten: { passwort: 'falsch' } })).json.fehler, 'totp.passwort_falsch')
  const neu = await roh(app, 'POST', '/api/v1/ich/totp/codes', { cookie: r.cookie, daten: { passwort: 'Eigenes-Passwort-2' } })
  assert.equal(neu.json.wiederherstellung.length, 10)
  assert.equal((await mitCode(codes[0])).json.fehler, 'anmeldung.code_falsch', 'alte Codes ungültig')
  const r2 = await mitCode(neu.json.wiederherstellung[0])
  assert.equal(r2.status, 200)

  // neu einrichten: ohne Passwort nicht (außerhalb der Pflichtseite), alte Sitzungen enden
  assert.equal((await roh(app, 'POST', '/api/v1/ich/totp/start', { cookie: r2.cookie, daten: {} })).json.fehler, 'totp.passwort_noetig')
  assert.equal((await roh(app, 'POST', '/api/v1/ich/totp/start', { cookie: r2.cookie, daten: { passwort: 'falsch' } })).json.fehler, 'totp.passwort_falsch')
  const altKey = totpSchluessel(app, 'chef')
  const neuE = await totpEinrichten(app, r2.cookie, 'Eigenes-Passwort-2')
  assert.notDeepEqual(totpSchluessel(app, 'chef'), altKey)
  assert.equal((await roh(app, 'GET', '/api/v1/ich', { cookie })).status, 401, 'alte Sitzungen beendet')
  assert.equal((await roh(app, 'GET', '/api/v1/ich', { cookie: neuE.cookie })).status, 200)
  const z = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  uhrVor()
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z), daten: { code: TOTP.hotp(altKey, TOTP.schritt()) } })).json.fehler, 'anmeldung.code_falsch', 'alter Schlüssel ungültig')
  const { rows } = await pool.query(`SELECT aktion FROM protokoll WHERE aktion LIKE 'totp.%' ORDER BY id`)
  assert.deepEqual(rows.map(x => x.aktion), ['totp.eingerichtet', 'totp.neue_codes', 'totp.neu_eingerichtet'])
})

test('Zurücksetzen durch Admin und im Container; OIDC ohne Pflicht; Schlüssel an Konto und KS_TOTP_SCHLUESSEL gebunden', async (t) => {
  const u = await umgebung({ KS_TOTP_SCHLUESSEL: 'a'.repeat(44) })
  t.after(() => u.ende())
  const { app, pool, e } = u
  const admin = await adminCookie(app)
  const neu = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'Anna' } })
  const annaId = neu.json.benutzer.id
  const a = await anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: neu.json.passwort } })
  const anna = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: a.cookie, daten: { alt: neu.json.passwort, neu: 'Blaues-Fahrrad-41' } })).cookie
  assert.equal((await anfrage(app, 'GET', '/api/v1/benutzer', { cookie: admin })).json.find(b => b.name === 'anna').totp, true)
  // Admin-Passwort-Reset lässt den zweiten Faktor stehen (ASVS 6.4.3)
  const pw = await anfrage(app, 'POST', `/api/v1/benutzer/${annaId}/passwort`, { cookie: admin })
  const z = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: pw.json.passwort } })
  assert.equal(z.json.zweiter_faktor, true, 'Passwort-Reset umgeht den zweiten Faktor nicht')
  // Zurücksetzen: nicht für den ersten Admin, nicht für sich selbst; beendet Sitzungen
  const { rows: [chef] } = await pool.query(`SELECT id FROM benutzer WHERE name = 'chef'`)
  assert.equal((await anfrage(app, 'POST', `/api/v1/benutzer/${chef.id}/totp-zuruecksetzen`, { cookie: admin })).json.fehler, 'benutzer.erster_admin_totp')
  assert.equal((await anfrage(app, 'POST', `/api/v1/benutzer/${annaId}/totp-zuruecksetzen`, { cookie: anna })).status, 401, 'Sitzung nach Passwort-Reset weg')
  const r = await anfrage(app, 'POST', `/api/v1/benutzer/${annaId}/totp-zuruecksetzen`, { cookie: admin })
  assert.equal(r.status, 200)
  const { rows: [b] } = await pool.query('SELECT totp_seit, totp_schluessel, (SELECT count(*)::int FROM totp_wiederherstellung WHERE benutzer_id = $1) AS codes, (SELECT count(*)::int FROM anmeldeschritt WHERE benutzer_id = $1) AS schritte FROM benutzer WHERE id = $1', [annaId])
  assert.deepEqual(b, { totp_seit: null, totp_schluessel: null, codes: 0, schritte: 0 })
  const nach = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: pw.json.passwort } })
  assert.equal(nach.json.passwort_aendern, true)
  assert.equal(nach.json.totp_einrichten, true, 'bei der nächsten Anmeldung neu einrichten')
  const { rows: prot } = await pool.query(`SELECT wer FROM protokoll WHERE aktion = 'benutzer.totp_zurueckgesetzt'`)
  assert.equal(prot.length, 1)

  // Befehl im Container für den ersten Admin
  const befehl = fileURLToPath(new URL('../server/befehl.js', import.meta.url))
  const env = { ...process.env, KS_DB_HOST: e.db.host, KS_DB_PORT: String(e.db.port), KS_DB_NAME: e.db.database, KS_DB_BENUTZER: e.db.user, ...(e.db.password ? { KS_DB_PASSWORT: e.db.password } : {}) }
  const { stdout } = await promisify(execFile)(process.execPath, [befehl, 'totp-zuruecksetzen', 'chef'], { env })
  assert.match(stdout, /zurückgesetzt/)
  assert.equal((await roh(app, 'GET', '/api/v1/ich', { cookie: admin })).status, 401)
  const c = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  assert.equal(c.json.totp_einrichten, true)

  // Schlüssel an das Konto gebunden: in ein anderes Konto kopiert, lässt er sich nicht entschlüsseln
  const k = TOTP.neuerSchluessel()
  const blob = TOTP.verschluesseln(app.totpKey, annaId, k)
  assert.deepEqual(TOTP.entschluesseln(app.totpKey, annaId, blob), k)
  assert.throws(() => TOTP.entschluesseln(app.totpKey, chef.id, blob))
  // anderer KS_TOTP_SCHLUESSEL: Code wird nicht angenommen (Fehler im Log), kein Durchrutschen
  const ce = await totpEinrichten(app, c.cookie)
  assert.ok(ce.cookie)
  const andere = await bauen({ ...e, totpSchluessel: 'b'.repeat(44) }, pool, { logger: false })
  t.after(() => andere.close())
  const z2 = await roh(andere, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  const f = await roh(andere, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z2), daten: { code: totpCode(app, 'chef') } })
  assert.equal(f.status, 500)
  assert.equal(f.cookie, undefined)
  // ohne KS_TOTP_SCHLUESSEL: Schlüssel aus der Datenbank, einmal erzeugt
  const ohne = await bauen({ ...e, totpSchluessel: undefined }, pool, { logger: false })
  t.after(() => ohne.close())
  const { rows: ein } = await pool.query(`SELECT count(*)::int AS n FROM einstellung WHERE schluessel = 'totp_schluessel'`)
  assert.equal(ein[0].n, 1)
  assert.notDeepEqual(ohne.totpKey, app.totpKey)
  assert.ok(URL_APP)
})

test('Prüfbericht S6: Passwortwechsel beendet offene Anmeldeschritte mit dem alten Passwort', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  const sitzung = await adminCookie(app)
  // Wer das alte Passwort kennt, beginnt die Anmeldung (Zwischenschritt offen) ...
  const z = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  assert.equal(z.json.zweiter_faktor, true)
  // ... die Person ändert ihr Passwort ...
  assert.equal((await roh(app, 'POST', '/api/v1/ich/passwort', { cookie: sitzung, daten: { alt: 'Eigenes-Passwort-2', neu: 'Neues-Schloss-73' } })).status, 200)
  const { rows: [n] } = await pool.query(`SELECT count(*)::int AS n FROM anmeldeschritt`)
  assert.equal(n.n, 0, 'offene Zwischenschritte gelöscht')
  // ... dann gilt der Zwischenschritt nicht mehr, auch nicht mit gültigem Code
  const f = await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z), daten: { code: totpCode(app, 'chef') } })
  assert.equal(f.json.fehler, 'anmeldung.schritt_abgelaufen')
  assert.equal(f.cookie, undefined, 'keine Sitzung mit dem alten Passwort')
  const neu = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Neues-Schloss-73' } })
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(neu), daten: { code: totpCode(app, 'chef') } })).status, 200, 'mit dem neuen Passwort geht es')
})

test('Prüfbefunde: alte Pflicht-Sitzung braucht das Passwort, Obergrenze für falsche Codes, Zwischenschritt bei gleichzeitigen Anfragen einmal', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  // B1: Pflicht-Sitzung älter als 10 Minuten (z. B. vor der Migration angemeldet): Einrichten nur mit Passwort
  const a = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Start-Passwort-1' } })
  const c = (await roh(app, 'POST', '/api/v1/ich/passwort', { cookie: a.cookie, daten: { alt: 'Start-Passwort-1', neu: 'Eigenes-Passwort-2' } })).cookie
  await pool.query(`UPDATE sitzung SET erstellt_am = now() - interval '11 minutes'`)
  assert.equal((await roh(app, 'POST', '/api/v1/ich/totp/start', { cookie: c, daten: {} })).json.fehler, 'totp.passwort_noetig')
  assert.equal((await roh(app, 'POST', '/api/v1/ich/totp/start', { cookie: c, daten: { passwort: 'falsch' } })).json.fehler, 'totp.passwort_falsch')
  await pool.query('DELETE FROM anmeldeversuch')
  const { codes } = await totpEinrichten(app, c, 'Eigenes-Passwort-2')

  // B2: ab 50 falschen Codes ohne vollständige Anmeldung gilt nur noch ein Wiederherstellungscode
  await pool.query(`UPDATE benutzer SET totp_fehler = 49 WHERE name = 'chef'`)
  const z = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z), daten: { code: '111111' } })).json.fehler, 'anmeldung.totp_gesperrt')
  assert.equal((await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z), daten: { code: totpCode(app, 'chef') } })).json.fehler, 'anmeldung.totp_gesperrt', 'auch der richtige Code gilt nicht mehr')
  await pool.query('DELETE FROM anmeldeversuch')
  const w = await roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z), daten: { code: codes[0] } })
  assert.equal(w.status, 200, 'Wiederherstellungscode gilt')
  const { rows: [f] } = await pool.query(`SELECT totp_fehler FROM benutzer WHERE name = 'chef'`)
  assert.equal(f.totp_fehler, 0, 'vollständige Anmeldung setzt zurück')

  // B4: zwei gleichzeitige Anfragen mit demselben Zwischenschritt und zwei gültigen Codes: nur eine Sitzung
  const z2 = await roh(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'chef', passwort: 'Eigenes-Passwort-2' } })
  const beide = await Promise.all([codes[1], codes[2]].map(code => roh(app, 'POST', '/api/v1/anmeldung/code', { cookie: schritt(z2), daten: { code } })))
  assert.deepEqual(beide.map(r => r.status).sort(), [200, 401])
})
