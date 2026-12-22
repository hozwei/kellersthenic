// Neue Fassung der App erkennen (web/src/fassung.js): „controllerchange“ kommt, solange der neue Service Worker noch aufräumt (activating).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { neueFassung } from '../web/src/fassung.js'

const seite = (app) => `<script type="module" src="/app.${app}.js"></script><link rel="stylesheet" href="/stil.x.css">`
globalThis.document = { querySelectorAll: () => ['/app.alt.js', '/stil.x.css'].map(n => ({ getAttribute: (a) => (a === (n.endsWith('.js') ? 'src' : 'href') ? n : null) })) }
let abgelegt = seite('alt')
globalThis.caches = { match: async () => new Response(abgelegt) }
const arbeiter = (state) => Object.assign(new EventTarget(), { state })

test('Verglichen wird erst, wenn der neue Service Worker fertig ist: vorher liegt noch die alte Seite oben', async () => {
  const w = arbeiter('activating'), r = neueFassung(w)
  setTimeout(() => { abgelegt = seite('neu'); w.state = 'activated'; w.dispatchEvent(new Event('statechange')) }, 20)
  assert.equal(await r, true)
})
test('Schon fertig: sofort; dieselbe Fassung (nur der Service Worker ist neu) oder nichts abgelegt: keine neue', async () => {
  abgelegt = seite('neu'); assert.equal(await neueFassung(arbeiter('activated')), true)
  abgelegt = seite('alt'); assert.equal(await neueFassung(arbeiter('activated')), false)
  globalThis.caches = { match: async () => undefined }; assert.equal(await neueFassung(null), false)
  globalThis.caches = { match: async () => { throw new Error('gesperrt') } }; assert.equal(await neueFassung(null), false)
})
