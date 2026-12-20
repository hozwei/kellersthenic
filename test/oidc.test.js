// Echter OIDC-Ablauf gegen oidc-provider (zertifizierte Umsetzung) im selben Prozess.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import Provider from 'oidc-provider'
import { umgebung, anfrage, adminCookie, URL_APP } from './hilfe.js'

const KONTEN = {
  anna: { sub: 'anna-1', name: 'Anna Beispiel', preferred_username: 'anna', email: 'anna@example.org', groups: ['familie', 'sport'] },
  otto: { sub: 'otto-1', name: 'Otto', preferred_username: 'otto', email: 'otto@example.org', groups: ['familie'] },
  // gleicher Name wie der lokale erste Admin: darf ihn nicht übernehmen
  chef: { sub: 'chef-extern', name: 'Fremder Chef', preferred_username: 'chef', groups: ['sport'] }
}

async function anbieter() {
  let wer = 'anna'
  const srv = createServer()
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const issuer = `http://127.0.0.1:${srv.address().port}`
  const provider = new Provider(issuer, {
    clients: [{ client_id: 'ks', client_secret: 'geheim-geheim', redirect_uris: [`${URL_APP}/api/v1/oidc/rueckruf`], response_types: ['code'], grant_types: ['authorization_code'] }],
    claims: { openid: ['sub'], profile: ['name', 'preferred_username'], email: ['email'], groups: ['groups'] },
    scopes: ['openid', 'profile', 'email', 'groups'],
    pkce: { required: () => true },
    features: { devInteractions: { enabled: false } },
    findAccount: (ctx, id) => ({ accountId: id, claims: () => KONTEN[id] && { ...KONTEN[id], sub: id } }),
    interactions: { url: (ctx, i) => `/interaktion/${i.uid}` },
    cookies: { keys: ['test-schluessel'] }
  })
  provider.proxy = false
  const cb = provider.callback()
  srv.on('request', async (req, res) => {
    if (req.url.startsWith('/interaktion/')) {
      const details = await provider.interactionDetails(req, res)
      const grant = new provider.Grant({ accountId: wer, clientId: details.params.client_id })
      grant.addOIDCScope(details.params.scope)
      return provider.interactionFinished(req, res, { login: { accountId: wer }, consent: { grantId: await grant.save() } }, { mergeWithLastSubmission: false })
    }
    cb(req, res)
  })
  return { issuer, setze: (k) => { wer = k }, ende: () => new Promise(r => { srv.closeAllConnections(); srv.close(r) }) }
}

/** Folgt den Weiterleitungen beim Anbieter mit eigenem Cookie-Speicher bis zur Rückkehr an die App. */
async function anmeldungUeber(app) {
  const start = await app.inject({ method: 'GET', url: '/api/v1/oidc/start' })
  assert.equal(start.statusCode, 302)
  const ksOidc = [].concat(start.headers['set-cookie']).map(s => s.split(';')[0]).find(s => s.startsWith('ks_oidc='))
  const jar = new Map()
  let ort = start.headers.location
  for (let i = 0; i < 10 && !ort.startsWith(URL_APP); i++) {
    const r = await fetch(ort, { redirect: 'manual', headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } })
    for (const s of r.headers.getSetCookie()) { const [kv] = s.split(';'); const [k, ...v] = kv.split('='); jar.set(k, v.join('=')) }
    ort = new URL(r.headers.get('location'), ort).href
  }
  assert.ok(ort.startsWith(`${URL_APP}/api/v1/oidc/rueckruf?`), ort)
  const rueck = await app.inject({ method: 'GET', url: ort.slice(URL_APP.length), headers: { cookie: ksOidc } })
  const sitzung = [].concat(rueck.headers['set-cookie'] || []).map(s => s.split(';')[0]).find(s => /^ks=./.test(s))
  return { status: rueck.statusCode, ort: rueck.headers.location, cookie: sitzung }
}

test('OIDC: Konto nur mit Gruppe, Rolle Benutzer, keine Übernahme lokaler Konten', async (t) => {
  const a = await anbieter()
  const u = await umgebung({ KS_OIDC_AUSSTELLER: a.issuer, KS_OIDC_CLIENT_ID: 'ks', KS_OIDC_CLIENT_SECRET: 'geheim-geheim', KS_OIDC_GRUPPE: 'sport', KS_OIDC_UNSICHER_HTTP: 'ja' })
  t.after(async () => { await u.ende(); await a.ende() })
  const { app, pool } = u

  assert.deepEqual((await anfrage(app, 'GET', '/api/v1/anmeldung/optionen')).json, { oidc: { name: 'Nextcloud' } })

  const r = await anmeldungUeber(app)
  assert.equal(r.status, 302)
  assert.equal(r.ort, '/')
  const ich = await anfrage(app, 'GET', '/api/v1/ich', { cookie: r.cookie })
  assert.equal(ich.json.name, 'anna')
  assert.equal(ich.json.rolle, 'benutzer')
  assert.equal(ich.json.lokal, false)
  assert.equal(ich.json.passwort_aendern, false)
  assert.equal(ich.json.totp_einrichten, false, 'Konto nur über OIDC braucht keinen zweiten Faktor')
  assert.equal((await anfrage(app, 'GET', '/api/v1/katalog/stand', { cookie: r.cookie })).status !== 403, true)
  // OIDC-Sitzung mit eigener harten Grenze (Vorgabe 14 Tage; Audit M6)
  const { rows: [sz] } = await pool.query(`SELECT art, round(extract(epoch FROM hart_bis - erstellt_am) / 86400) AS tage FROM sitzung WHERE benutzer_id = $1`, [ich.json.id])
  assert.deepEqual({ art: sz.art, tage: Number(sz.tage) }, { art: 'oidc', tage: 14 })

  // zweite Anmeldung: dasselbe Konto
  const r2 = await anmeldungUeber(app)
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: r2.cookie })).json.id, ich.json.id)

  // ohne Gruppe: abgelehnt, kein Konto
  a.setze('otto')
  const r3 = await anmeldungUeber(app)
  assert.equal(r3.ort, '/anmelden?fehler=oidc.keine_gruppe')
  assert.equal(r3.cookie, undefined)

  // gleicher Name wie lokaler Admin: eigenes neues Konto, nie der Admin
  a.setze('chef')
  const r4 = await anmeldungUeber(app)
  const fremd = await anfrage(app, 'GET', '/api/v1/ich', { cookie: r4.cookie })
  assert.equal(fremd.json.name, 'chef-2')
  assert.equal(fremd.json.rolle, 'benutzer')

  // deaktiviert: keine Anmeldung mehr; Gruppe verlassen: ebenso
  const admin = await adminCookie(app)
  await anfrage(app, 'PATCH', `/api/v1/benutzer/${fremd.json.id}`, { cookie: admin, daten: { aktiv: false } })
  assert.equal((await anmeldungUeber(app)).ort, '/anmelden?fehler=oidc.deaktiviert')
  a.setze('anna'); KONTEN.anna.groups = ['familie']
  assert.equal((await anmeldungUeber(app)).ort, '/anmelden?fehler=oidc.keine_gruppe')

  // Rückruf ohne gültiges Cookie
  const ohne = await app.inject({ method: 'GET', url: '/api/v1/oidc/rueckruf?code=x&state=y' })
  assert.equal(ohne.headers.location, '/anmelden?fehler=oidc.ablauf')

  const { rows } = await pool.query('SELECT count(*)::int AS n FROM oidc_identitaet')
  assert.equal(rows[0].n, 2)
})
