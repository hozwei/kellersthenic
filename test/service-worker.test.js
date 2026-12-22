// S3-4: Der Service Worker startet die App ohne Netz immer mit einer vollständigen Fassung (nachgebildete Caches, ohne Browser).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const BASIS = 'https://app.test'
/** Führt web/sw.js mit nachgebildetem Browser aus; caches und netz gehören dem Test und überleben einen neuen Worker. */
function worker({ kern, version, caches, netz }) {
  const code = readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8').replace("'@KERN@'", JSON.stringify(kern)).replace('@VERSION@', version)
  const hoerer = {}
  const self = { addEventListener: (n, f) => { hoerer[n] = f }, skipWaiting: async () => {}, clients: { claim: async () => {} } }
  class Anfrage extends Request { constructor(u, o) { super(new URL(typeof u === 'string' ? u : u.url, BASIS), o) } }
  runInNewContext(code, { self, caches, fetch: netz, Request: Anfrage, Response, URL, Promise, Set, Error, setTimeout: (f, ms) => setTimeout(f, ms).unref(), location: new URL(BASIS + '/sw.js') })
  const lebenszyklus = async (name) => { let p; hoerer[name]({ waitUntil: (x) => { p = x } }); await p }
  return {
    einrichten: async () => { await lebenszyklus('install'); await lebenszyklus('activate') },
    /** Anfrage der Seite; ohne respondWith geht sie ans Netz vorbei. */
    holen: async (pfad, modus = 'no-cors', cache = 'default') => { let p = null; const url = BASIS + pfad; hoerer.fetch({ request: { url, method: 'GET', mode: modus, cache }, respondWith: (x) => { p = x } }); return p ? await p : netz({ url }) }
  }
}
function lager() {
  const alle = new Map(), schl = (k) => new URL(typeof k === 'string' ? k : k.url, BASIS).href
  const netzHolen = { f: null }
  const c = {
    netzHolen,
    open: async (n) => { if (!alle.has(n)) alle.set(n, new Map()); const m = alle.get(n)
      return { put: async (k, r) => { m.set(schl(k), r) }, match: async (k) => m.get(schl(k))?.clone(), keys: async () => [...m.keys()].map(url => ({ url })), delete: async (k) => m.delete(schl(k)),
        addAll: async (l) => { for (const a of l) { const r = await netzHolen.f(a); if (!r.ok) throw new TypeError('addAll ' + a.url); m.set(schl(a), r) } } } },
    keys: async () => [...alle.keys()], delete: async (n) => alle.delete(n),
    match: async (k, { cacheName } = {}) => { for (const [n, m] of alle) if ((!cacheName || n === cacheName) && m.has(schl(k))) return m.get(schl(k)).clone() }
  }
  return c
}
const seiteVon = (v) => `<!doctype html><title>App</title><script type="module" src="/app.${v}.js"></script>`
const html = (t) => new Response(t, { headers: { 'content-type': 'text/html; charset=utf-8' } })

test('Reißt das Netz beim ersten Öffnen nach einem Update ab, startet die App ohne Netz weiter mit der alten, vollständigen Fassung', async () => {
  const ALT = '111111111111', NEU = '222222222222', caches = lager()
  let server = ALT, erreichbar = () => true
  const netz = async (a) => {
    const pfad = new URL(a.url).pathname
    if (!erreichbar(pfad)) throw new TypeError('kein Netz')
    if (pfad === '/') return html(seiteVon(server))
    return pfad === `/app.${server}.js` ? new Response('js ' + server, { headers: { 'content-type': 'text/javascript' } }) : new Response('{}', { status: 404 })
  }
  caches.netzHolen.f = netz
  const w = worker({ kern: ['/', `/app.${ALT}.js`], version: ALT, caches, netz })
  await w.einrichten()
  const start = async () => { const t = await (await w.holen('/', 'navigate')).text(); const js = t.match(/\/app\.[0-9a-f]{12}\.js/)?.[0]; const r = js ? await w.holen(js).catch(() => null) : null; return { js, geladen: !!r?.ok } }
  assert.deepEqual(await start(), { js: `/app.${ALT}.js`, geladen: true })
  // Update auf dem Server; nur die Seite kommt noch an, dann reißt das Netz ab. Die App startet mit der abgelegten Seite.
  server = NEU; erreichbar = (p) => p === '/'
  assert.deepEqual(await start(), { js: `/app.${ALT}.js`, geladen: true })
  erreichbar = () => false
  assert.deepEqual(await start(), { js: `/app.${ALT}.js`, geladen: true }, 'ohne Netz: alte Seite mit ihren Dateien')
})

test('Eine fremde HTML-Seite mit Status 200 (Hinweisseite eines Proxys) wird nicht zur Startseite ohne Netz', async () => {
  const V = '111111111111', caches = lager(); let art = 'app'
  const netz = async (a) => { const pfad = new URL(a.url).pathname; if (art === 'weg') throw new TypeError('kein Netz'); return pfad === '/' ? html(art === 'app' ? seiteVon(V) : '<title>Bitte warten</title>') : new Response('js') }
  caches.netzHolen.f = netz
  const w = worker({ kern: ['/', `/app.${V}.js`], version: V, caches, netz }); await w.einrichten()
  // Der normale Start zeigt die App vom Gerät; nur „Neu laden“ fragt den Server und zeigt dessen Seite, legt sie aber nicht ab.
  art = 'fremd'; assert.match(await (await w.holen('/', 'navigate')).text(), /<title>App</)
  assert.match(await (await w.holen('/', 'navigate', 'reload')).text(), /Bitte warten/)
  art = 'weg'; assert.match(await (await w.holen('/', 'navigate')).text(), /<title>App</)
})
