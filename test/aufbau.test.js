// Aufbau vor dem ersten Satz aus den Angaben des Katalogs (gemeinsam/aufbau.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aufbauAus, AUFBAU_KURZ } from '../gemeinsam/aufbau.js'
import { fuerApp } from '../server/module/offline.js'

test('Aufbau: Bankstufe, Griff, Bandfarbe und Höhe; ohne Angaben keiner', () => {
  assert.equal(aufbauAus(undefined), null)
  assert.equal(aufbauAus({ geraet: 'none', platz: 'Matte', boden: 'eben' }), null)
  assert.deepEqual(aufbauAus({ bank: { stufe: 2, neigung_grad: 25, sitz_grad: 8, curlpult: false }, kurzhantel: { anzahl: 2, griff: ' Neutralgriff ' } }),
    { angaben: [['anzahl', '2'], ['griff', 'Neutralgriff']], bank: { stufe: 2, lehne: 25, sitz: 8, curlpult: false } })
  assert.deepEqual(aufbauAus({ band: { farbe: 'Gelb oder Rot', anker: 'Hände', hoehe: 'Brusthöhe', griff: 'Beidhändiger Bandgriff' } }).angaben, [['farbe', 'Gelb oder Rot'], ['anker', 'Hände'], ['hoehe', 'Brusthöhe']])
  // Station der Kraftstation vor der Stange, jede Kennung einmal
  assert.deepEqual(aufbauAus({ langhantel: { griff: 'Rückenauflage' }, kraftstation: { station: 'Geführte Langhantel', griff: 'Geführte Stange' } }).angaben, [['station', 'Geführte Langhantel'], ['griff', 'Geführte Stange']])
  // Unbrauchbare Werte fallen weg, statt eine leere Zeile zu zeigen
  assert.equal(aufbauAus({ ringe: { ringhoehe: '  ', griff: null }, bank: { stufe: 'vier' } }), null)
  assert.ok(AUFBAU_KURZ.includes('station'))
})

test('Aufbau: Text nur, wenn er nicht schon als Platzbedarf auf der Seite steht; kommt mit den Übungsdaten in die App', () => {
  assert.equal(aufbauAus({ platz: 'Rundum frei.', kurzhantel: { anzahl: 1, aufbau: 'Rundum frei.' } }).text, undefined)
  const d = { name: 'X', umgebung: { platz: 'Matte', ringe: { ringhoehe: 'Handbreit über der Matte', griff: 'Fersenauflage', aufbau: 'Zwei Ringe an getrennten Gurten.' } } }
  assert.deepEqual(fuerApp('UEB-000001', d, 1).aufbau, { angaben: [['griff', 'Fersenauflage'], ['hoehe', 'Handbreit über der Matte']], text: 'Zwei Ringe an getrennten Gurten.' })
  assert.ok(!('aufbau' in fuerApp('UEB-000002', { name: 'Y', umgebung: { platz: 'Matte' } }, 1)))
})
