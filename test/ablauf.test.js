// Ablauf der laufenden Einheit: Der Stand folgt allein aus den Zeilen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { einheitStand, pauseVon, saetzeListe, satzVorgabe, uebungStand } from '../gemeinsam/ablauf.js'

let n = 0
const satz = (nr, mehr = {}) => ({ id: 's' + String(++n).padStart(3, '0'), daten: { nr, seite: null, wiederholungen: 10, last_kg: null, dauer_s: null, erledigt_am: '2026-12-22T10:00:00.000Z', ...mehr } })
const uebung = (id, soll, heute = {}) => ({ id, daten: { soll, heute, name: id } })

test('Ablauf: Satz für Satz, dann die Antwort, dann fertig', () => {
  const soll = { saetze: 2, wiederholungen: 10 }
  assert.deepEqual([uebungStand({ soll }).art, uebungStand({ soll }).nr], ['satz', 1])
  assert.equal(uebungStand({ soll, zeilen: [satz(1)] }).nr, 2)
  assert.equal(uebungStand({ soll, zeilen: [satz(1), satz(2)] }).art, 'antwort')
  assert.equal(uebungStand({ soll, zeilen: [satz(1), satz(2)], antwort: 'erledigt' }).art, 'fertig')
  // Eine frühe Antwort beendet die Übung, auch wenn ein Satz fehlt; ausgelassen geht vor allem.
  assert.equal(uebungStand({ soll, zeilen: [satz(1)], antwort: 'zu_schwer' }).art, 'fertig')
  assert.equal(uebungStand({ soll, zeilen: [satz(1)], heute: { ausgelassen: true } }).art, 'ausgelassen')
})

test('Ablauf: gelöschter erster Satz ist wieder dran, eine Lücke über dem Plan nicht', () => {
  assert.equal(uebungStand({ soll: { saetze: 2 }, zeilen: [satz(2)] }).nr, 1)
  assert.deepEqual(saetzeListe({ saetze: 1 }, [satz(1), satz(3)]).map(s => s.nr), [1, 3])
})

test('Ablauf: je Seite gehört links und rechts zu einem Satz', () => {
  const soll = { saetze: 2, dauer_s: 20, seitenweise: true }
  assert.deepEqual(uebungStand({ soll }).seiten, ['links', 'rechts'])
  const s = uebungStand({ soll, zeilen: [satz(1, { seite: 'links' })] })
  assert.deepEqual([s.nr, s.seiten], [1, ['rechts']])
  assert.equal(uebungStand({ soll, zeilen: [satz(1, { seite: 'links' }), satz(1, { seite: 'rechts' })] }).nr, 2)
  assert.equal(uebungStand({ soll, zeilen: [satz(1)] }).nr, 2, 'ein Eintrag ohne Seite gilt für beide')
})

test('Ablauf: ohne Plan ein Satz nach dem anderen, „Noch ein Satz“ über den Plan hinaus', () => {
  assert.deepEqual([uebungStand({ soll: {} }).art, uebungStand({ soll: {} }).nr], ['satz', 1])
  assert.equal(uebungStand({ soll: {}, zeilen: [satz(1)] }).art, 'antwort')
  const mehr = uebungStand({ soll: { saetze: 1 }, zeilen: [satz(1)], antwort: 'erledigt', mehr: true })
  assert.deepEqual([mehr.art, mehr.nr, mehr.zusatz], ['satz', 2, true])
  assert.equal(uebungStand({ soll: {}, zeilen: [satz(100)], mehr: true }).art, 'antwort', 'nie mehr als 100 Sätze')
})

test('Ablauf: die Einheit steht bei der ersten offenen Übung', () => {
  const us = [uebung('a', { saetze: 1 }), uebung('b', { saetze: 1 }, { ausgelassen: true }), uebung('c', { saetze: 2 }), uebung('d', { saetze: 1 })]
  const e = einheitStand(us, new Map([['a', [satz(1)]], ['d', [satz(1)]]]), new Map([['a', 'erledigt'], ['d', 'erledigt']]))
  assert.equal(e.jetzt, 2)
  assert.deepEqual(e.fertig, [1, 2, 4])
  assert.equal(einheitStand(us.slice(0, 1), new Map([['a', [satz(1)]]]), new Map([['a', 'erledigt']])).jetzt, -1)
})

test('Ablauf: Pause ab dem letzten Satz mit seiner geplanten Dauer, nicht zwischen links und rechts', () => {
  const a = uebung('a', { saetze: 2, pause_s: 120 }), b = uebung('b', { saetze: 1, seitenweise: true, pause_s: 60 })
  assert.equal(pauseVon([a, b], new Map()), null)
  const p = pauseVon([a, b], new Map([['a', [satz(1, { erledigt_am: '2026-12-22T10:01:00.000Z' }), satz(2, { erledigt_am: '2026-12-22T10:05:00.000Z' })]]]))
  assert.deepEqual([p.uebung, p.nr, p.dauer, p.ab], ['a', 2, 120, Date.parse('2026-12-22T10:05:00.000Z')])
  assert.equal(pauseVon([a, b], new Map([['b', [satz(1, { seite: 'links' })]]])), null)
  assert.equal(pauseVon([uebung('c', {})], new Map([['c', [satz(1)]]])).dauer, null)
})

test('Ablauf: Vorgabe nimmt das heute benutzte Gewicht, die Wiederholungen aber aus dem Plan', () => {
  const soll = { saetze: 3, wdh_saetze: [11, 10, 10], last_kg: 12 }
  assert.deepEqual(satzVorgabe(soll), { wiederholungen: 11, dauer_s: null, last_kg: 12 })
  assert.deepEqual(satzVorgabe(soll, [satz(1, { wiederholungen: 8, last_kg: 14 })], 2), { wiederholungen: 10, dauer_s: null, last_kg: 14 })
  assert.deepEqual(satzVorgabe({}, [satz(1, { wiederholungen: 8, last_kg: '7.5' })], 2), { wiederholungen: 8, dauer_s: null, last_kg: 7.5 })
  assert.deepEqual(satzVorgabe({ saetze: 2, last_ab: 12.5, wiederholungen: 8 }), { wiederholungen: 8, dauer_s: null, last_kg: null })
  assert.deepEqual(satzVorgabe({ saetze: 2, dauer_s: 7, intervall: { haenge: 6, entlastung_s: 3 } }), { wiederholungen: 6, dauer_s: 7, last_kg: null })
  const seiten = [satz(1, { seite: 'links', last_kg: 10 }), satz(1, { seite: 'rechts', last_kg: 8 })]
  assert.equal(satzVorgabe({ seitenweise: true }, seiten, 2, 'rechts').last_kg, 8)
})
