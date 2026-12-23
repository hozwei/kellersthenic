// Der Weg in Einheiten auf „Heute“ und „Fortschritt“
import test from 'node:test'
import assert from 'node:assert/strict'
import { wegStand } from '../gemeinsam/meilensteine.js'

test('Vor der ersten Einheit steht der Weg am Anfang', () => assert.deepEqual(wegStand(0), { marken: [1, 5, 10, 25], naechste: 1, fehlen: 1, anteil: 0 }))
test('Dazwischen zählt die Strecke bis zur nächsten Marke', () => {
  assert.deepEqual(wegStand(1), { marken: [1, 5, 10, 25], naechste: 5, fehlen: 4, anteil: 0 })
  assert.equal(wegStand(3).anteil, 0.5 / 3)
  assert.deepEqual(wegStand(5), { marken: [1, 5, 10, 25], naechste: 10, fehlen: 5, anteil: 1 / 3 })
  assert.deepEqual(wegStand(9).marken, [1, 5, 10, 25])
})
test('Der Ausschnitt wandert mit und endet nie', () => {
  assert.deepEqual(wegStand(10), { marken: [5, 10, 25, 50], naechste: 25, fehlen: 15, anteil: 1 / 3 })
  assert.deepEqual(wegStand(100).marken, [75, 100, 150, 200])
  let vorher = 0
  for (let n = 0; n < 1200; n++) { const w = wegStand(n); assert.ok(w.fehlen > 0 && w.naechste > n && w.naechste >= vorher && w.anteil >= 0 && w.anteil <= 1 && w.marken.includes(w.naechste), String(n)); vorher = w.naechste }
})
