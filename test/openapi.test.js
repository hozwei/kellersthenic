// Beschreibung der Schnittstelle (Etappe 6): aus den Schemas der Routen, öffentlich unter /api/v1/openapi.json, und
// docs/openapi.json ist auf dem Stand des Codes (nach einer Änderung an Routen: node werkzeuge/openapi.mjs).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { umgebung, anfrage } from './hilfe.js'

test('OpenAPI: vollständig, eindeutig, öffentlich, docs/openapi.json aktuell', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const r = await anfrage(u.app, 'GET', '/api/v1/openapi.json', { origin: null })
  assert.equal(r.status, 200)
  const d = r.json
  assert.equal(d.openapi, '3.1.1')
  const ops = Object.entries(d.paths).flatMap(([p, o]) => Object.entries(o).map(([m, x]) => ({ p, m, ...x })))
  assert.ok(ops.length > 50, 'alle Routen')
  assert.equal(new Set(ops.map(o => o.operationId)).size, ops.length, 'operationId eindeutig')
  // Jede Route der API steht drin
  for (const rt of u.app.routen.filter(x => x.url.startsWith('/api/v1/'))) {
    for (const m of [].concat(rt.method).filter(x => x !== 'HEAD')) assert.ok(d.paths[rt.url.slice(7).replace(/:(\w+)/g, '{$1}')]?.[m.toLowerCase()], m + ' ' + rt.url)
  }
  // Rechte und Sicherheit
  const v = d.paths['/verbindung/benutzer/{id}/aenderungen']
  assert.deepEqual(v.get.security, [{ token: [] }]); assert.ok(v.post.summary && v.post.requestBody)
  assert.deepEqual(d.paths['/verbindungen'].get.security, [{ sitzung: [] }]); assert.equal(d.paths['/verbindungen'].get['x-recht'], 'admin')
  assert.deepEqual(d.paths['/gesundheit'].get.security, [])
  // Alle Verweise lösen sich auf
  const refs = [...JSON.stringify(d).matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)].map(m => m[1])
  for (const n of refs) assert.ok(d.components.schemas[n], n)
  assert.ok(d.components.schemas.Messwert.properties.gemessen_am)
  // Die Datei im Repo entspricht dem Code
  const datei = JSON.parse(readFileSync(new URL('../docs/openapi.json', import.meta.url), 'utf8'))
  assert.deepEqual(datei, d, 'docs/openapi.json veraltet: node werkzeuge/openapi.mjs')
})
