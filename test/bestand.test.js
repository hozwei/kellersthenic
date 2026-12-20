// Übersicht des Katalogs im Speicher (server/katalog/bestand.js) ohne Datenbank: Zeilen und Stand gehören zum selben Laden,
// auch wenn ein später gestartetes Laden ein früheres überholt (Code-Review S5).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Bestand } from '../server/katalog/bestand.js'

test('Review S5: Zeilen und Stand des Katalogs stammen aus demselben Laden, auch wenn ein späteres Laden überholt', async () => {
  let stand = '5'
  const offen = []
  // Ersatz für den Pool: der Stand kommt sofort, die Zeilen erst, wenn der Test sie freigibt.
  const pool = { query: (sql) => (/katalog_stand/.test(sql) ? Promise.resolve({ rows: [{ stand }] }) : new Promise(r => offen.push(r))) }
  const zeile = (id) => ({ id, name: id, mp: [], ms: [], mst: [], liste: 'Auswahl', im_image: true, ausgeblendet: false })
  const b = new Bestand(pool)
  const erst = b.listeMitStand()
  while (offen.length < 1) await new Promise(r => setImmediate(r))
  stand = '6'
  const zweit = b.listeMitStand()
  while (offen.length < 2) await new Promise(r => setImmediate(r))
  offen[1]({ rows: [zeile('UEB-000006')] })
  assert.deepEqual(await zweit.then(x => [x.stand, x.zeilen.map(z => z.id)]), ['6', ['UEB-000006']])
  offen[0]({ rows: [zeile('UEB-000005')] })
  assert.deepEqual(await erst.then(x => [x.stand, x.zeilen.map(z => z.id)]), ['5', ['UEB-000005']], 'die alten Zeilen tragen ihren eigenen Stand')
  // Der neuere Stand bleibt im Speicher, ältere Zeilen überschreiben ihn nicht
  assert.equal(b.stand, '6'); assert.deepEqual((await b.liste()).map(z => z.id), ['UEB-000006'])
})
