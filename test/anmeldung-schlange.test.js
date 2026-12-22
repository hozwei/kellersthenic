// Zweiten Faktor bestätigen, während die Person ihre Sitzungen beendet: keine fremde Sitzung danach.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { umgebung, anfrage, adminCookie, uhrVor } from './hilfe.js'
import * as TOTP from '../server/totp.js'

const roh = (app, m, url, o = {}) => anfrage(app, m, url, { ...o, roh: true })
const warte = (ms) => new Promise(r => setTimeout(r, ms))
const WORT = 'Wiese-Birke-Fels-12', NEU = 'Anderer-Satz-Weide-34'
const code = (k) => { uhrVor(); return TOTP.hotp(k, TOTP.schritt()) }

async function lage(t) {
  const u = await umgebung(); t.after(() => u.ende())
  const admin = await adminCookie(u.app)
  const r = await roh(u.app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'Person' } })
  const a = await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: r.json.passwort } })
  const person = (await roh(u.app, 'POST', '/api/v1/ich/passwort', { cookie: a.cookie, daten: { alt: r.json.passwort, neu: WORT } })).cookie
  // fremde Person kennt das Passwort, hat eine eigene Sitzung auf der Pflichtseite und einen eigenen Schlüssel begonnen
  const fremd = (await roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: WORT } })).cookie
  const s = await roh(u.app, 'POST', '/api/v1/ich/totp/start', { cookie: fremd, daten: {} })
  return { u, admin, id: r.json.benutzer.id, person, fremd, k: TOTP.base32Lesen(new URL(s.json.uri).searchParams.get('secret')) }
}
const stand = async (u, cookie) => cookie ? (await roh(u.app, 'GET', '/api/v1/katalog/stand', { cookie })).status : 401

test('„Überall abmelden“, während ein fremdes Bestätigen wartet: keine fremde Sitzung danach', async (t) => {
  const { u, admin, id, fremd, k } = await lage(t)
  const last = Array.from({ length: 4 }, () => roh(u.app, 'POST', '/api/v1/anmeldung', { daten: { name: 'anna', passwort: 'Falsches-Wort-1' } }))
  await warte(30)
  const b = roh(u.app, 'POST', '/api/v1/ich/totp/bestaetigen', { cookie: fremd, daten: { code: code(k) } })
  await warte(100)
  assert.equal((await roh(u.app, 'POST', `/api/v1/benutzer/${id}/abmelden`, { cookie: admin })).status, 200)
  await Promise.all(last)
  const r = await b
  assert.notEqual(await stand(u, r.cookie), 200, 'fremde volle Sitzung nach „Überall abmelden“')
})

test('Passwortwechsel der Person, während ein fremdes Bestätigen wartet: keine fremde Sitzung danach', async (t) => {
  const { u, person, fremd, k } = await lage(t)
  const w = roh(u.app, 'POST', '/api/v1/ich/passwort', { cookie: person, daten: { alt: WORT, neu: NEU } })
  await warte(60)
  const r = await roh(u.app, 'POST', '/api/v1/ich/totp/bestaetigen', { cookie: fremd, daten: { code: code(k) } })
  assert.equal((await w).status, 200)
  assert.notEqual(await stand(u, r.cookie), 200, 'fremde volle Sitzung nach dem Passwortwechsel der Person')
})
