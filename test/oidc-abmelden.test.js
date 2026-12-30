// Anmeldung über den Anbieter: Zwischencookie nur vom eigenen Host, neue Nachfrage nach dem Abmelden (Aufbau wie oidc.test.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import Provider from 'oidc-provider'
import { umgebung, anfrage } from './hilfe.js'

const APP = 'https://kellersthenic.test'
async function anbieter() {
  const zustand = { wer: 'anna', gefragt: 0 }
  const srv = createServer()
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const issuer = `http://127.0.0.1:${srv.address().port}`
  const provider = new Provider(issuer, {
    clients: [{ client_id: 'ks', client_secret: 'geheim-geheim', redirect_uris: [`${APP}/api/v1/oidc/rueckruf`], response_types: ['code'], grant_types: ['authorization_code'] }],
    claims: { openid: ['sub'], profile: ['name', 'preferred_username'], groups: ['groups'] }, scopes: ['openid', 'profile', 'email', 'groups'],
    pkce: { required: () => true }, features: { devInteractions: { enabled: false } },
    findAccount: (ctx, id) => ({ accountId: id, claims: () => ({ sub: id, name: 'Konto ' + id, preferred_username: id, groups: ['sport'] }) }),
    interactions: { url: (ctx, i) => `/interaktion/${i.uid}` }, cookies: { keys: ['test-schluessel'] }
  })
  const cb = provider.callback()
  srv.on('request', async (req, res) => {
    if (!req.url.startsWith('/interaktion/')) return cb(req, res)
    const d = await provider.interactionDetails(req, res)
    if (d.prompt.name === 'login') zustand.gefragt++
    const accountId = d.prompt.name === 'login' ? zustand.wer : d.session.accountId
    const grant = new provider.Grant({ accountId, clientId: 'ks' })
    grant.addOIDCScope(d.params.scope)
    return provider.interactionFinished(req, res, { login: { accountId }, consent: { grantId: await grant.save() } }, { mergeWithLastSubmission: false })
  })
  return { issuer, zustand, ende: () => new Promise(r => { srv.closeAllConnections(); srv.close(r) }) }
}
const merke = (krug, liste) => { for (const s of liste) { const kv = s.split(';')[0], i = kv.indexOf('='); if (/max-age=0|expires=thu, 01 jan 1970/i.test(s) || !kv.slice(i + 1)) krug.delete(kv.slice(0, i)); else krug.set(kv.slice(0, i), kv.slice(i + 1)) } }
const kopf = (krug) => [...krug].map(([k, v]) => `${k}=${v}`).join('; ')
const gesetzt = (r) => [].concat(r.headers['set-cookie'] || [])
/** Ein Browser: Cookies der App und des Anbieters bleiben zwischen den Anmeldungen erhalten. */
function browser(app, issuer) {
  const krug = new Map(), dort = new Map()
  const start = async () => { const r = await app.inject({ method: 'GET', url: '/api/v1/oidc/start', headers: { cookie: kopf(krug) } }); merke(krug, gesetzt(r)); return r }
  const beimAnbieter = async (ort) => {
    let url = new URL(ort)
    for (let i = 0; i < 12; i++) {
      if (url.origin === APP && url.pathname === '/api/v1/oidc/rueckruf') return url.pathname + url.search
      if (url.origin !== issuer) throw Error('Unerwartetes Ziel der Anmeldung')
      const r = await fetch(url, { redirect: 'manual', headers: { cookie: kopf(dort) } })
      const ziel = r.headers.get('location')
      if (!ziel) throw Error('Weiterleitung fehlt')
      merke(dort, r.headers.getSetCookie()); url = new URL(ziel, url)
    }
    throw Error('Zu viele Weiterleitungen')
  }
  const rueckruf = async (ort) => { const r = await app.inject({ method: 'GET', url: ort, headers: { cookie: kopf(krug) } }); merke(krug, gesetzt(r)); return r }
  const ich = async () => (await anfrage(app, 'GET', '/api/v1/ich', { cookie: kopf(krug), roh: true })).json?.name ?? null
  const abmelden = async () => { const r = await anfrage(app, 'POST', '/api/v1/abmeldung', { cookie: kopf(krug), origin: APP, roh: true }); merke(krug, gesetzt(r)); return r }
  return { krug, start, beimAnbieter, rueckruf, ich, abmelden, async anmelden() { return rueckruf(await beimAnbieter((await start()).headers.location)) } }
}
async function aufbau(t) {
  const a = await anbieter()
  const u = await umgebung({ KS_URL: APP, KS_OIDC_AUSSTELLER: a.issuer, KS_OIDC_CLIENT_ID: 'ks', KS_OIDC_CLIENT_SECRET: 'geheim-geheim', KS_OIDC_GRUPPE: 'sport', KS_OIDC_UNSICHER_HTTP: 'ja' })
  t.after(async () => { await u.ende(); await a.ende() })
  return { a, u }
}

test('Anmeldebrowser akzeptiert ausschließlich den Rückruf der App am richtigen Ursprung', async () => {
  const b = browser(null, 'https://anbieter.test')
  const pfad = '/api/v1/oidc/rueckruf?code=probe'
  assert.equal(await b.beimAnbieter(APP + pfad), pfad)
  for (const ziel of [APP + '.test' + pfad, APP + ':8443' + pfad, APP + '/anders']) {
    await assert.rejects(b.beimAnbieter(ziel), /Unerwartetes Ziel/)
  }
})

test('Zwischencookie der Anmeldung über den Anbieter gilt nur vom eigenen Host (__Host-)', async (t) => {
  const { a, u } = await aufbau(t)
  // fremde Person beginnt ihre eigene Anmeldung und hebt Cookie und Rückrufadresse auf, ohne sie aufzurufen
  a.zustand.wer = 'fremd'
  const f = browser(u.app, a.issuer), s = await f.start(), ort = await f.beimAnbieter(s.headers.location)
  const cookie = gesetzt(s).find(x => /ks_oidc=/.test(x))
  t.diagnostic(cookie.replace(/=[^;]+/, '=…'))
  // Opfer: eigenes Konto, der Nachbardienst setzt das Cookie mit Domain=… (geht bei __Secure-, nicht bei __Host-)
  a.zustand.wer = 'anna'
  const o = browser(u.app, a.issuer); await o.anmelden(); assert.equal(await o.ich(), 'anna')
  const [name, ...wert] = cookie.split(';')[0].split('=')
  if (!name.startsWith('__Host-')) o.krug.set(name, wert.join('=')) // Regel der Browser (RFC 6265bis, 4.1.3): __Host- nur ohne Domain
  await o.rueckruf(ort)
  assert.equal(await o.ich(), 'anna', 'Opfer ist im Konto der fremden Person')
  assert.match(cookie, /^__Host-ks_oidc=[^;]+;.*Path=\/(;|$)/i); assert.match(cookie, /; Secure/i); assert.doesNotMatch(cookie, /Domain=/i)
})

test('Nach dem Abmelden fragt der Anbieter bei der nächsten Anmeldung wieder nach', async (t) => {
  const { a, u } = await aufbau(t), b = browser(u.app, a.issuer)
  await b.anmelden(); assert.equal(await b.ich(), 'anna'); assert.equal(a.zustand.gefragt, 1)
  // zweite Anmeldung ohne Abmelden: weiter ohne Nachfrage (einfache Anmeldung bleibt)
  b.krug.delete('__Host-ks'); await b.anmelden(); assert.equal(a.zustand.gefragt, 1)
  assert.equal((await b.abmelden()).status, 200); assert.equal(await b.ich(), null)
  await b.anmelden()
  assert.equal(a.zustand.gefragt, 2, 'nächste Person ist ohne Passwort im Konto der vorigen')
  assert.equal(await b.ich(), 'anna')
  b.krug.delete('__Host-ks'); await b.anmelden(); assert.equal(a.zustand.gefragt, 2, 'Merker ist nach der Anmeldung weg')
})
