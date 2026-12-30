// @ts-nocheck
// Service Worker der 3D-Ansicht im Modell-Paket (werkzeuge/dienst-3d.mjs): Startseite und Dateien stammen aus derselben Fassung.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { dienstAnpassen } from '../werkzeuge/dienst-3d.mjs'
import { skripteAuslagern } from '../werkzeuge/skripte-3d.mjs'

test('Modellpaket lagert Skripte in Reihenfolge aus und erhält lokale Verweise', () => {
  const dateien = []
  const html = '<head><SCRIPT > eins() </ScRiPt \n><script SRC="a.js"></script><script>zwei()</script></head>'
  const ausgabe = skripteAuslagern(html, (name, inhalt) => {
    dateien.push([name, inhalt.toString()])
    return name
  })
  assert.deepEqual(dateien, [['inline-0.js', 'eins()\n'], ['inline-1.js', 'zwei()\n']])
  assert.equal(ausgabe, '<head><script src="inline-0.js"></script><script src="a.js"></script><script src="inline-1.js"></script></head>')
  for (const vorlage of ['<script>', '<script async>eins()</script>', '<script src="a.js">zwei()</script>']) {
    assert.throws(() => skripteAuslagern(vorlage, assert.fail), /Skript/)
  }
})

const BASIS = 'https://app.test/3d/'
// Auszug aus Modellbau/sw-vorlage.js (die geprüften Stellen wörtlich)
const VORLAGE = `const KERN=["./","uebersicht.111111111111.js"]
const SEITE='kern-neu'
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(SEITE).then(c=>c.addAll(KERN.map(u=>new Request(u,{cache:'force-cache'})))).then(()=>self.skipWaiting()))
})
async function seite(anfrage){
  const cache=await caches.open(SEITE)
  try{
    const antwort=await fetch(anfrage)
    if(antwort.ok){cache.put('./',antwort.clone());return antwort}
    throw Error('HTTP '+antwort.status)
  }catch(e){
    return (await cache.match('./'))||Response.error()
  }
}
self.addEventListener('fetch',e=>e.respondWith(seite(e.request)))`

function umgebung(code) {
  const alle = new Map(), url = (k) => new URL(typeof k === 'string' ? k : k.url, BASIS).href
  const server = new Map(), http = new Map(), hoerer = {}, stand = { netz: true }
  const netz = async (a) => {
    const u = url(a)
    if (a.cache === 'force-cache' && http.has(u)) return new Response(http.get(u))
    if (!stand.netz) throw new TypeError('kein Netz')
    if (!server.has(u)) return new Response('', { status: 404 })
    http.set(u, server.get(u))
    return new Response(server.get(u))
  }
  const caches = { open: async (n) => {
    if (!alle.has(n)) alle.set(n, new Map())
    const m = alle.get(n)
    return { put: async (k, r) => { m.set(url(k), r) }, match: async (k) => m.get(url(k))?.clone(), addAll: async (l) => { for (const a of l) m.set(url(a), await netz(a)) } }
  } }
  class Anfrage extends Request { constructor(u, o) { super(new URL(typeof u === 'string' ? u : u.url, BASIS), o) } }
  runInNewContext(code, { self: { addEventListener: (n, f) => { hoerer[n] = f }, skipWaiting: async () => {} }, caches, fetch: netz, Request: Anfrage, Response, Error })
  const ereignis = async (name, mehr = {}) => { let p; hoerer[name]({ ...mehr, waitUntil: (x) => { p = x }, respondWith: (x) => { p = x } }); return p }
  return { server, http, stand, einrichten: () => ereignis('install'), oeffnen: async () => (await ereignis('fetch', { request: new Anfrage('./') })).text() }
}

test('3D-Dienst: nach einem neuen Paket nennt die abgelegte Startseite die neuen Dateien, auch wenn der Browser die alte Seite noch hat', async () => {
  const u = umgebung(dienstAnpassen(VORLAGE))
  u.http.set(BASIS, 'alte Seite')
  u.server.set(BASIS, 'neue Seite')
  u.server.set(BASIS + 'uebersicht.111111111111.js', 'x')
  await u.einrichten()
  u.stand.netz = false
  assert.equal(await u.oeffnen(), 'neue Seite')
})

test('3D-Dienst: eine später geladene Startseite verdrängt die abgelegte nicht', async () => {
  const u = umgebung(dienstAnpassen(VORLAGE))
  u.server.set(BASIS, 'Fassung 1')
  u.server.set(BASIS + 'uebersicht.111111111111.js', 'x')
  await u.einrichten()
  u.server.set(BASIS, 'Fassung 2')
  assert.equal(await u.oeffnen(), 'Fassung 2', 'mit Netz die Seite des Servers')
  u.stand.netz = false
  assert.equal(await u.oeffnen(), 'Fassung 1', 'ohne Netz die Seite, deren Dateien daneben liegen')
})

test('3D-Dienst: eine geänderte Vorlage bricht den Paketbau ab', () => {
  assert.throws(() => dienstAnpassen('const KERN=[]'), /Stelle nicht gefunden/)
})
