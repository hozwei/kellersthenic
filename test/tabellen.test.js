// Tabellen im Arbeitsspeicher der App (web/src/tabellen.js): Nachführen einer gelesenen Liste mit den Zeilen aus 'geaendert'.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nachfuehren } from '../web/src/tabellen.js'

const eis = (l) => Object.freeze(l.map(z => Object.freeze({ ...z })))

test('Nachführen: neue, geänderte und gelöschte Zeilen, Reihenfolge nach id, die letzte Fassung gilt', () => {
  const liste = eis([{ id: 'b', v: 1 }, { id: 'd', v: 1 }, { id: 'f', v: 1 }])
  assert.equal(nachfuehren(liste, []), liste, 'ohne Änderung dieselbe Liste (nichts zeichnet sich neu)')
  const neu = nachfuehren(liste, eis([{ id: 'g', v: 2 }, { id: 'a', v: 2 }, { id: 'd', v: 2 }, { id: 'd', v: 3 }, { id: 'f', geloescht: true }, { id: 'x', geloescht: true }, { id: 'c', geloescht: true }, { id: 'c', v: 4 }]))
  assert.deepEqual(neu.map(z => [z.id, z.v]), [['a', 2], ['b', 1], ['c', 4], ['d', 3], ['g', 2]])
  assert.equal(neu[1], liste[0], 'unberührte Zeilen bleiben dieselben Objekte')
  assert.deepEqual(liste.map(z => z.id), ['b', 'd', 'f'], 'die vorige Liste bleibt, wie sie ist')
})

test('Nachführen gleicht dem Neulesen (viele Abläufe mit festem Zufall)', () => {
  let s = 1
  const n = (k) => { s = (s * 48271) % 2147483647; return s % k }
  const id = (i) => String(i).padStart(3, '0')
  for (let lauf = 0; lauf < 500; lauf++) {
    const stand = new Map()
    for (let i = n(40); i > 0; i--) stand.set(id(n(60)), n(10))
    const lesen = () => [...stand].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, v]) => ({ id, v }))
    const liste = eis(lesen()), aenderungen = []
    for (let i = n(15); i > 0; i--) {
      const z = n(4) ? { id: id(n(60)), v: 100 + n(10) } : { id: id(n(60)), geloescht: true }
      aenderungen.push(z)
      if (z.geloescht) stand.delete(z.id); else stand.set(z.id, z.v)
    }
    assert.deepEqual(nachfuehren(liste, eis(aenderungen)).map(({ id, v }) => ({ id, v })), lesen(), 'Lauf ' + lauf)
  }
})
