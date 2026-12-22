// Reihenfolge der Ziele auf dem Gerät (web/src/coach-plan.js, rangSetzen): Hauptziel ist rang 1.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { idbNachbau, ohneSprachen } from './idb.js'
ohneSprachen()
globalThis.indexedDB = idbNachbau()
const s = await import('../web/src/speicher.js'), { rangSetzen } = await import('../web/src/coach-plan.js')
const stand = async () => (await s.alle('ziel')).filter(z => z.daten.aktiv).sort((a, b) => a.daten.rang - b.daten.rang || (a.id < b.id ? -1 : 1)).map(z => z.id + z.daten.rang)

test('Ziel pausieren und „Rückgängig“ mit den Zeilen von vorher: dieselbe Reihenfolge, dasselbe Hauptziel', async () => {
  await s.oeffnen('u1')
  // B ist älter als A (kleinere Kennung); A steht vorn, weil die Person es zum Hauptziel gemacht hat.
  for (const [id, rang] of [['b', 2], ['c', 1], ['d', 3]]) await s.speichern('ziel', id, { rang, aktiv: true })
  const vorher = (await s.alle('ziel')).sort((a, b) => a.daten.rang - b.daten.rang)
  await s.aendern('ziel', 'c', { aktiv: false }); await rangSetzen(vorher.filter(z => z.id !== 'c'))
  assert.deepEqual(await stand(), ['b1', 'd2'])
  await s.aendern('ziel', 'c', { aktiv: true }); await rangSetzen(vorher)
  assert.deepEqual(await stand(), ['c1', 'b2', 'd3'])
})
test('Geschrieben wird nur, was sich ändert, und alles in einem Schritt', async () => {
  const jetzt = (await s.alle('ziel')).sort((a, b) => a.daten.rang - b.daten.rang), rev = async () => (await s.alle('ziel')).map(z => z.rev)
  let gemeldet = 0; const vorher = await rev()
  s.ereignisse.addEventListener('geaendert', () => gemeldet++)
  await rangSetzen(jetzt); assert.deepEqual(await rev(), vorher); assert.equal(gemeldet, 0)
  await rangSetzen([...jetzt].reverse()); assert.equal(gemeldet, 1); assert.deepEqual(await stand(), ['d1', 'b2', 'c3'])
})
