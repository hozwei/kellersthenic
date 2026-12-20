// Service Worker der App (web/bau.mjs setzt KERN und VERSION ein). Vorbild: Modellbau/sw-vorlage.js der Webfassung.
// - Seite (Navigation): erst das Netz (höchstens 4 s), sonst die abgelegte Seite. So startet die App auch ohne Netz.
// - Dateien mit Prüfsumme im Namen (App, Katalogblöcke unter /api/v1/offline/katalog/, 3D-Ansicht): erst der Cache, sonst das
//   Netz; danach bleiben sie liegen (sie ändern sich nie, eine neue Fassung hat einen neuen Namen).
// - Übrige Dateien der 3D-Ansicht (index.html, Symbol, Manifest): erst das Netz, sonst der Cache.
// - Sonstige API-Aufrufe gehen immer ans Netz (persönliche Daten liegen in IndexedDB, nicht im Cache).
const KERN = '@KERN@'
const VERSION = '@VERSION@'
const SEITE = 'ks-kern-' + VERSION
const DATEN = 'ks-daten'
const GEPRUEFT = /\.[0-9a-f]{12}\.[a-z0-9]+(\.gz)?$/

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SEITE).then(c => c.addAll(KERN.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(namen => Promise.all(namen.filter(n => n.startsWith('ks-kern-') && n !== SEITE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()))
})

const mitFrist = (anfrage, ms) => Promise.race([fetch(anfrage), new Promise((_, f) => setTimeout(() => f(new Error('langsam')), ms))])
// Ablegen im Cache darf scheitern (Speicher voll): die gute Antwort aus dem Netz geht trotzdem an die Seite.
const ablegen = (name, schluessel, antwort) => caches.open(name).then(c => c.put(schluessel, antwort)).catch(() => {})

async function seite(anfrage) {
  try {
    const antwort = await mitFrist(anfrage, 4000)
    if (antwort.ok && (antwort.headers.get('content-type') || '').startsWith('text/html')) await ablegen(SEITE, '/', antwort.clone())
    if (antwort.ok) return antwort
    if (antwort.status < 500) return antwort
  } catch {}
  return (await caches.match('/', { cacheName: SEITE })) || (await caches.match('/')) || Response.error()
}

async function erstNetz(anfrage) {
  try {
    const antwort = await mitFrist(anfrage, 4000)
    if (antwort.ok) await ablegen(DATEN, anfrage, antwort.clone())
    return antwort
  } catch {
    return (await caches.match(anfrage, { ignoreSearch: true })) || Response.error()
  }
}

async function erstCache(anfrage) {
  const treffer = await caches.match(anfrage)
  if (treffer) return treffer
  const antwort = await fetch(anfrage)
  if (antwort.ok) ablegen(DATEN, anfrage, antwort.clone())
  return antwort
}

self.addEventListener('fetch', (e) => {
  const anfrage = e.request
  const url = new URL(anfrage.url)
  if (anfrage.method !== 'GET' || url.origin !== location.origin || url.pathname === '/sw.js') return
  // Anmeldung über OIDC, Downloads der Sicherungen und alle übrigen API-Aufrufe gehen unverändert ans Netz.
  if (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/v1/offline/katalog/')) return
  const dreiD = url.pathname.startsWith('/3d/')
  if (anfrage.mode === 'navigate') { e.respondWith(dreiD ? erstNetz(anfrage) : seite(anfrage)); return }
  if (GEPRUEFT.test(url.pathname)) { e.respondWith(erstCache(anfrage)); return }
  e.respondWith(erstNetz(anfrage))
})
