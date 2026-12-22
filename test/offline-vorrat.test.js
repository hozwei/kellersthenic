// Vorrat für das Training ohne Netz (web/src/api.js, web/src/offline.js) in Node: abgerissene Antworten, fehlender Index, neue Fassung
// der 3D-Ansicht, Nachfolger eines Katalogblocks, hängendes Netz; Namen sofort aus dem Speicher.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { idbNachbau, ohneSprachen } from './idb.js'
ohneSprachen()
const B = 'http://ks.test', K = '/api/v1/offline/katalog/'
const pfad = (x) => new URL(typeof x === 'string' ? x : x.url, B).pathname
let konto = 0
/** Nachbau von Zwischenspeicher und Netz; netz(pfad) liefert eine Antwort, wirft oder hängt. Neues Konto, eigener Zwischenspeicher. */
async function umgebung(netz) {
  globalThis.indexedDB = idbNachbau()
  const lager = new Map(), anfragen = []
  const cache = { match: async (x) => lager.get(pfad(x))?.clone(), delete: async (x) => lager.delete(pfad(x)), keys: async () => [...lager.keys()].map(k => ({ url: B + k })),
    put: async (x, r) => { const k = pfad(x); lager.set(k, new Response(await r.arrayBuffer(), { status: r.status, headers: r.headers })) } }
  globalThis.self = globalThis
  globalThis.caches = { open: async () => cache, match: cache.match, keys: async () => ['ks-daten'], has: async (n) => n === 'ks-daten' }
  globalThis.fetch = (url, o = {}) => {
    anfragen.push(pfad(url))
    return new Promise((ok, f) => { o.signal?.addEventListener('abort', () => f(Object.assign(new Error('Fetch is aborted'), { name: 'AbortError' }))); Promise.resolve().then(() => netz(pfad(url))).then(ok, f) })
  }
  const s = await import('../web/src/speicher.js'), o = await import('../web/src/offline.js'), a = await import('../web/src/api.js')
  s.schliessen(); await s.oeffnen('k' + ++konto)
  return { s, o, a, lager, anfragen, bloecke: () => [...lager.keys()].filter(k => k.includes('block_')), text: async (p) => (lager.has(p) ? lager.get(p).clone().text() : null) }
}
const json = (w) => new Response(JSON.stringify(w), { headers: { 'content-type': 'application/json' } })
const paket = (n, dazu) => ({ dreid: { kern: ['/3d/index.html', `/3d/ansicht.${String(n).repeat(12)}.js`], animationen: { curl: ['/3d/Uebungen/curl.aaaaaaaaaaaa.bin'], ...dazu } } })
const uebersicht = (b) => ({ bloecke: b, uebungen: [{ id: 'U1', block: 0, animation: { id: 'curl' } }, { id: 'U2', block: 0, animation: { id: 'rudern' } }], weitere: [] })

test('Eine abgerissene Antwort mit Status 200 gilt wie fehlendes Netz, eine Sperrseite des Proxys wie ein gestörter Server', async () => {
  let u = await umgebung(() => new Response('{"id":"x","na', { headers: { 'content-type': 'application/json' } }))
  await assert.rejects(u.a.api('/ich'), { status: 0 })
  u = await umgebung(() => new Response('<h1>403</h1>', { status: 403, headers: { 'content-type': 'text/html' } }))
  const e = await u.a.api('/katalog/uebungen').catch(x => x)
  assert.equal(e.status, 403); assert.equal(u.a.ohneServer(e), true); assert.notEqual(e.message, '403')
  u = await umgebung(() => new Response('{"fehler":"fehler.rechte","meldung":"Nur für Verwalter"}', { status: 403, headers: { 'content-type': 'application/json' } }))
  assert.equal(u.a.ohneServer(await u.a.api('/benutzer').catch(x => x)), false)
})

test('Ohne Index und ohne Netz meldet das Vorabladen keinen Erfolg; mit Netz holt es den Index zuerst', async () => {
  let u = await umgebung(() => { throw new Error('kein Netz') })
  assert.ok((await u.o.vorabLaden(['U1'])).fehler > 0)
  const neu = { katalog: { uebersicht: K + 'uebersicht.222222222222.json', bloecke: [K + 'block_000.222222222222.json'] }, dreid: null }
  u = await umgebung((p) => (p === '/api/v1/offline' ? json(neu) : p.includes('uebersicht') ? json(uebersicht(['block_000.222222222222.json'])) : json(p.includes('block') ? [{ id: 'U1' }] : {})))
  assert.deepEqual(await u.o.vorabLaden(['U1']), { dateien: 1, fehler: 0 })
})

test('Index, Übersicht und Begriffe liegen nach dem ersten Lesen im Speicher, aber nur für dieses Konto', async () => {
  const u = await umgebung(() => { throw new Error('kein Netz') }), lesen = [u.o.indexLesen, u.o.uebersichtLesen, u.o.begriffeLesen]
  await u.s.metaSchreiben('offline', { orte: [] }); await u.s.metaSchreiben('uebersicht', uebersicht([])); await u.s.metaSchreiben('begriffe', { muskeln: { waden: 'Waden' } })
  assert.deepEqual(lesen.map(f => f.sofort()), [null, null, null])
  const da = await Promise.all(lesen.map(f => f()))
  assert.ok(da.every(Boolean)); assert.deepEqual(lesen.map(f => f.sofort()), da)
  await u.s.oeffnen('k' + ++konto)
  assert.deepEqual(lesen.map(f => f.sofort()), [null, null, null]); assert.equal(await u.o.begriffeLesen(), null)
})

test('Nach einem neuen Paket kommt auch die Seite der 3D-Ansicht neu', async () => {
  let n = 1
  const u = await umgebung((p) => (p === '/3d/index.html' || p === '/3d/' ? new Response('Seite ' + n, { headers: { 'content-type': 'text/html' } }) : new Response('Datei', { headers: { 'content-type': 'application/octet-stream' } })))
  const legen = async () => { await u.s.metaSchreiben('uebersicht', uebersicht(['block_000.aaaaaaaaaaaa.json'])); await u.s.metaSchreiben('offline', paket(n, n > 1 ? { rudern: ['/3d/Uebungen/rudern.bbbbbbbbbbbb.bin'] } : {})) }
  await legen(); assert.equal((await u.o.vorabLaden(['U1'])).fehler, 0); assert.equal(await u.text('/3d/index.html'), 'Seite 1')
  n = 2; await u.s.oeffnen('k' + ++konto); await legen(); assert.equal((await u.o.vorabLaden(['U2'])).fehler, 0)
  assert.equal(await u.text('/3d/index.html'), 'Seite 2')
})

test('Ein Katalogblock verschwindet erst, wenn sein Nachfolger da ist; ohne Netz bleiben alle, ohne lange zu warten', async () => {
  const bloecke = [0, 1, 2].map(i => K + `block_00${i}.222222222222.json`), alt = (i) => K + `block_00${i}.111111111111.json`
  const neu = { katalog: { uebersicht: K + 'uebersicht.222222222222.json', bloecke } }
  let netz = true, gefragt = 0
  const antwort = (p) => {
    if (p === '/api/v1/offline') return json(neu)
    if (p.includes('uebersicht')) return json(uebersicht(bloecke.map(b => b.split('/').at(-1))))
    if (!p.includes('block_')) return json({})
    gefragt++
    if (!netz) throw new Error('kein Netz')
    return json([{ id: 'U1' }])
  }
  let u = await umgebung(antwort)
  u.lager.set(alt(0), json([{ id: 'U1' }])); u.lager.set(K + 'block_009.111111111111.json', json([]))
  await u.o.vorbereiten()
  assert.deepEqual(u.bloecke(), [bloecke[0]], 'nur der Nachfolger; ein Block ohne Nachfolger geht gleich')
  netz = false; gefragt = 0; u = await umgebung(antwort)
  for (const i of [0, 1, 2]) u.lager.set(alt(i), json([{ id: 'U1' }]))
  let gemeldet = 0
  u.o.offlineEreignisse.addEventListener('neu', () => gemeldet++, { once: true })
  await u.o.vorbereiten()
  assert.deepEqual(u.bloecke(), [0, 1, 2].map(alt)); assert.equal(gefragt, 1); assert.equal(gemeldet, 1)
})

test('Hängendes Netz: Das Vorabladen endet nach einer Frist und meldet, was fehlt', { timeout: 40000 }, async () => {
  const u = await umgebung(() => new Promise(() => {}))
  await u.s.metaSchreiben('uebersicht', uebersicht(['block_000.aaaaaaaaaaaa.json'])); await u.s.metaSchreiben('offline', paket(1))
  const r = await Promise.race([u.o.vorabLaden(['U1']), new Promise(ok => setTimeout(() => ok('haengt'), 20000).unref())])
  assert.notEqual(r, 'haengt'); assert.equal(r.dateien, 0); assert.ok(r.fehler >= 4); assert.equal(u.anfragen.length, 1)
})

test('Dateien früherer 3D-Pakete gehen vom Gerät, auch die mit mehreren Endungen; gültige werden nicht noch einmal geholt', async () => {
  const u = await umgebung((p) => new Response(p.endsWith('/') || p.endsWith('.html') ? 'Seite' : 'Datei', { headers: { 'content-type': p.endsWith('/') || p.endsWith('.html') ? 'text/html' : 'application/octet-stream' } }))
  const M = '/3d/Uebungen/', neu = ['curl.aaaaaaaaaaaa.glb', 'curl.aaaaaaaaaaaa.form.bin', 'curl.aaaaaaaaaaaa.bew.bin'].map(n => M + n)
  await u.s.metaSchreiben('uebersicht', uebersicht(['block_000.aaaaaaaaaaaa.json'])); await u.s.metaSchreiben('offline', paket(1, { curl: neu }))
  for (const n of ['curl.bbbbbbbbbbbb.glb', 'curl.bbbbbbbbbbbb.form.bin', 'curl.bbbbbbbbbbbb.bew.bin']) u.lager.set(M + n, new Response('alt'))
  assert.equal((await u.o.vorabLaden(['U1'])).fehler, 0)
  assert.deepEqual([...u.lager.keys()].filter(k => k.startsWith(M)).sort(), [...neu].sort())
  u.anfragen.length = 0; await u.o.vorabLaden(['U1'])
  assert.deepEqual(u.anfragen.filter(p => p.startsWith(M)), [])
})
