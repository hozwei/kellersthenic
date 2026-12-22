// Suche in den Übungen: geläufige Namen, Mehrzahl, Umlaute, getrennt oder zusammen Geschriebenes, Reihenfolge der Treffer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { suchrang } from '../gemeinsam/suche.js'
import { passt, sortieren } from '../gemeinsam/uebungsliste.js'

const u = (id, name, mehr = {}) => ({ id: 'UEB-' + String(id).padStart(6, '0'), name, grunduebung: name, variante: '', aliase: [], muskeln_primaer: [], muskeln_sekundaer: [], geraet: '', funktionen: [], ...mehr })
const LISTE = [
  u(1, 'Klimmzug', { aliase: ['Pull-up', 'Chin-up'], muskeln_primaer: ['latissimus', 'bizeps'] }),
  u(2, 'Kurzhantel-Bankdrücken flach', { grunduebung: 'Bankdrücken', muskeln_primaer: ['brust'] }),
  u(3, 'Crunch', { grunduebung: 'Rumpfbeuge', muskeln_primaer: ['bauch'] }),
  u(4, 'Vorgebeugtes SZ-Rudern zum Bauch', { grunduebung: 'Rudern', muskeln_primaer: ['latissimus'] }),
  u(5, 'Ausfallschritt', { aliase: ['Lunge'], muskeln_primaer: ['quadrizeps', 'gesaess'] }),
  u(6, 'Hang am Drehboard', { geraet: 'Drehboard', muskeln_primaer: ['fingerbeuger_tief'] }),
  u(7, 'Arm hinter dem Rumpf halten', { muskeln_primaer: ['schulter_vorn'] }),
  u(8, 'Rückwärts gehen', { muskeln_primaer: ['quadrizeps'] }),
  u(9, 'Hammercurl im Stand', { grunduebung: 'Bizepscurl', aliase: ['Hammer Curl'], muskeln_primaer: ['brachialis'] })
]
const namen = (q) => LISTE.map(x => [suchrang(x, q), x.name]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(x => x[1])

test('Geläufige Schreibweisen finden dieselbe Übung', () => {
  for (const q of ['Klimmzug', 'Klimmzüge', 'klimmzuege', 'KLIMMZUGE', 'Pull-up', 'pull up', 'Pullups', 'chin up']) assert.deepEqual(namen(q), ['Klimmzug'], q)
  for (const q of ['Bankdrücken', 'Bank drücken', 'bankdruecken', 'drücken Kurzhantel']) assert.deepEqual(namen(q), ['Kurzhantel-Bankdrücken flach'], q)
  for (const q of ['Hammer Curl', 'Curl Hammer', 'hammercurls']) assert.deepEqual(namen(q), ['Hammercurl im Stand'], q)
  assert.deepEqual(namen('Lunges'), ['Ausfallschritt'])
})

test('Alltagswörter treffen den Muskel oder das Gerät, nicht ähnlich beginnende Wörter', () => {
  assert.deepEqual(namen('Po'), ['Ausfallschritt'])
  assert.deepEqual(namen('Hintern'), ['Ausfallschritt'], 'nicht „hinter dem Rumpf“')
  assert.deepEqual(namen('Hangboard'), ['Hang am Drehboard'])
  assert.ok(!namen('Rücken').includes('Rückwärts gehen'))
  assert.equal(namen('Bauch')[0], 'Crunch', 'trainierter Muskel vor beiläufiger Nennung')
  assert.deepEqual(namen('xyz'), [])
  assert.deepEqual(namen('  '), [])
})

test('Kennung und Nummer finden genau diese Übung', () => {
  assert.deepEqual(namen('UEB-000003'), ['Crunch'])
  assert.deepEqual(namen('000005'), ['Ausfallschritt'])
})

test('Mit Suchtext stehen die besten Treffer oben, eine gewählte Ordnung bleibt', () => {
  const treffer = LISTE.filter(x => passt(x, { q: 'bauch' }))
  assert.deepEqual(sortieren(treffer, 'katalog', 'auf', 'bauch').map(x => x.name), ['Crunch', 'Vorgebeugtes SZ-Rudern zum Bauch'])
  assert.deepEqual(sortieren(treffer, 'name', 'ab', 'bauch').map(x => x.name), ['Vorgebeugtes SZ-Rudern zum Bauch', 'Crunch'])
  assert.deepEqual(sortieren(LISTE).map(x => x.id), LISTE.map(x => x.id), 'ohne Suchtext die Ordnung des Katalogs')
})
