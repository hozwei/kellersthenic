// Service Worker der App (web/dist/sw.js): Beim Einrichten holt er Dateien mit Prüfsumme aus dem Cache des Browsers (die Seite
// hat sie gerade geladen) und nur die mit festem Namen noch einmal vom Server.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

test('Einrichten: feste Namen frisch vom Server, Dateien mit Prüfsumme ohne zweiten Download', async () => {
  const text = await readFile(new URL('../web/dist/sw.js', import.meta.url), 'utf8')
  const hoerer = {}
  const geholt = [], abgelegt = []
  const seite = await readFile(new URL('../web/dist/index.html', import.meta.url), 'utf8')
  class Request { constructor(url, art = {}) { this.url = url; this.cache = art.cache ?? 'default' } }
  runInNewContext(text, {
    self: { addEventListener: (art, fn) => { hoerer[art] = fn }, skipWaiting: async () => {} },
    caches: { open: async (name) => { assert.match(name, /^ks-kern-/); return { addAll: async (l) => { geholt.push(...l) }, put: async (u) => { abgelegt.push(u) } } } }, Request,
    fetch: async (r) => { geholt.push(r); return new Response(seite) }
  })
  let fertig
  hoerer.install({ waitUntil: (p) => { fertig = p } })
  await fertig
  assert.deepEqual(abgelegt, ['/'], 'die Startseite kommt zuletzt, geprüft gegen die App-Datei dieser Fassung')
  const art = Object.fromEntries(geholt.map(r => [r.url.replace(/\.[0-9a-f]{12}\./, '.*.'), r.cache]))
  assert.deepEqual(art, {
    '/': 'reload', '/icon.svg': 'reload', '/app.webmanifest': 'reload',
    '/app.*.js': 'default', '/stil.*.css': 'default', '/schrift/Manrope.*.woff2': 'default'
  })
})
