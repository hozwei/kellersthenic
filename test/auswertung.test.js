// Kurven und Bestwerte der Fortschrittsseite (gemeinsam/auswertung.js) und die Filter der Übungsliste nach Körperbereich.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { uebungsReihen, bestwert, besteSaetze, erfolg, mittelSieben } from '../gemeinsam/auswertung.js'
import { passt } from '../gemeinsam/uebungsliste.js'

const w = (wdh, last = null, dauer_s = null) => ({ wdh, last, dauer_s })
const punkt = (tag, werte, mehr = {}) => ({ tag, zeit: tag + 'T18:00:00+01:00', einheit_id: 'e' + tag, werte, soll: {}, antwort: 'erledigt', ...mehr })
const zahlen = (r) => r.punkte.map(p => p.wert)

test('Bestwert: das Gewicht, sobald es sich geändert hat; ein leichterer Tag und „Zu schwer“ ziehen die Linie nicht', () => {
  const r = bestwert({ punkte: [punkt('2026-11-02', [w(8, 20), w(8, 20)]), punkt('2026-11-09', [w(8, 22.5), w(6, 22.5)]), punkt('2026-11-16', [w(10, 15)]), punkt('2026-11-23', [w(2, 30)], { antwort: 'zu_schwer' })] })
  assert.equal(r.mass, 'last'); assert.deepEqual(zahlen(r), [20, 22.5, 22.5])
})

test('Bestwert ohne wechselndes Gewicht: Wiederholungen, Haltezeit oder Hänge', () => {
  assert.deepEqual([bestwert({ punkte: [punkt('2026-11-02', [w(6), w(5)]), punkt('2026-11-09', [w(8)])] })].map(r => [r.mass, ...zahlen(r)]), [['wdh', 6, 8]])
  assert.deepEqual([bestwert({ punkte: [punkt('2026-11-02', [w(null, null, 20)]), punkt('2026-11-09', [w(null, null, 35)])] })].map(r => [r.mass, ...zahlen(r)]), [['dauer', 20, 35]])
  assert.equal(bestwert({ punkte: [punkt('2026-11-02', [w(6, null, 7)], { soll: { intervall: { haenge: 6 } } })] }).mass, 'haenge')
  assert.equal(bestwert({ punkte: [punkt('2026-11-02', [w(3)], { antwort: 'zu_schwer' })] }), null, 'nichts Bestätigtes')
})

test('Beste Sätze: je Gewicht der beste, schwerstes zuerst, ohne Gewicht am Ende', () => {
  const r = besteSaetze({ punkte: [punkt('2026-11-02', [w(8, 20), w(9, 20), w(12)]), punkt('2026-11-09', [w(5, 25), w(8, 20)])] })
  assert.deepEqual(r.map(x => [x.last, x.wdh, x.tag]), [[25, 5, '2026-11-09'], [20, 9, '2026-11-02'], [null, 12, '2026-11-02']])
})

test('Feste Zahl einer Methode: 12 Curls von früher und 21 Teilbögen von heute sind kein Fortschritt', () => {
  const alt = [punkt('2026-12-01', [w(12, 20)], { anders: true }), punkt('2026-12-08', [w(14, 20)], { anders: true })], neu = [punkt('2026-12-26', [w(21, 20)])]
  assert.deepEqual([zahlen(bestwert({ punkte: [...alt, ...neu] })), zahlen(bestwert({ punkte: alt }))], [[21], [12, 14]])
  assert.deepEqual(besteSaetze({ punkte: [...alt, ...neu] }).map(x => [x.wdh, x.tag]), [[21, '2026-12-26']])
  // Die Kennung kommt aus dem Katalog
  const st = (n, z) => ({ saetze: [1, n], bereich: [z, z], pause_s: 90 }), coach = { dosierung_seit: '1.41', dosierung: { messgroesse: 'wiederholungen', stufen: { leicht: st(1, 14), regulaer: st(2, 21), hoch: null } } }
  const z = { einheit: ['1.40', '1.42'].map((v, i) => ({ id: 'e' + i, daten: { begonnen_am: `2026-12-0${i + 1}T10:00:00Z`, katalogstand: v } })), einheit_uebung: [0, 1].map(i => ({ id: 'u' + i, daten: { einheit_id: 'e' + i, uebung_quelle: 'katalog', uebung_id: 'UEB-000643', name: 'Curl', soll: {} } })),
    satz: [0, 1].map(i => ({ daten: { einheit_uebung_id: 'u' + i, nr: 1, wiederholungen: i ? 21 : 12 } })), rueckmeldung: [0, 1].map(i => ({ id: 'u' + i, daten: { wert: 'erledigt' } })) }
  assert.deepEqual(uebungsReihen(z, { katalog: new Map([['UEB-000643', { coach }]]) })[0].punkte.map(x => !!x.anders), [true, false])
})

test('Zählt der Katalog eine Übung seitdem in Sekunden, gelten Bestwert und beste Sätze in Sekunden', () => {
  const reihe = { punkte: [punkt('2026-12-01', [w(12), w(12)]), punkt('2026-12-08', [w(14)]), punkt('2026-12-22', [w(null, null, 20)]), punkt('2026-12-26', [w(null, null, 25)])] }
  const b = bestwert(reihe); assert.equal(b.mass, 'dauer'); assert.deepEqual(zahlen(b), [20, 25])
  assert.deepEqual(besteSaetze(reihe).map(x => [x.wdh, x.dauer_s]), [[null, 25]])
  // Ein Termin ohne Zahl (nur „Erledigt“ oder nur das Gewicht) ändert daran nichts
  const ohne = { punkte: [punkt('2026-12-01', [w(8)]), punkt('2026-12-08', [w(12)]), punkt('2026-12-22', [w(null)])] }
  assert.deepEqual([bestwert(ohne).mass, ...zahlen(bestwert(ohne)), besteSaetze(ohne)[0].wdh], ['wdh', 8, 12, 12])
  assert.deepEqual(besteSaetze({ punkte: [...reihe.punkte].reverse() }).map(x => [x.wdh, x.dauer_s]), [[14, null]], 'zuletzt wieder Wiederholungen')
})

test('Mittel über sieben Tage: erst ab fünf Werten in zwei Wochen, nach einer Lücke beginnt eine neue Linie', () => {
  const p = (tag, wert) => ({ zeit: `2026-11-${String(tag).padStart(2, '0')}T07:00:00Z`, wert })
  assert.equal(mittelSieben([p(1, 80), p(3, 81), p(5, 80), p(7, 79)]), null)
  const r = mittelSieben([p(1, 80), p(16, 82), p(17, 81), p(18, 80), p(19, 79), p(20, 78)])
  assert.deepEqual(r.map(s => s.length), [1, 5]); assert.equal(r[1].at(-1).wert, 80, 'Mittel aus 82 bis 78')
  const lang = mittelSieben([p(1, 90), p(6, 80), p(7, 80), p(8, 80), p(9, 80), p(10, 80)])
  assert.equal(lang[0].at(-1).wert, 80, 'Werte von vor mehr als sieben Tagen zählen nicht mehr')
})

test('Übungsliste: Filter nach Körperbereich nimmt die Hauptmuskeln', () => {
  const zeile = (m) => ({ id: 'UEB-000001', name: 'Test', aliase: [], funktionen: [], muskeln_primaer: m, muskeln_sekundaer: ['brust'] })
  assert.equal(passt(zeile(['latissimus']), { region: ['zug'] }), true)
  assert.equal(passt(zeile(['latissimus']), { region: ['druck'] }), false, 'nur beteiligt')
  assert.equal(passt(zeile(['quadrizeps']), { region: ['zug', 'beine'] }), true)
  assert.equal(passt(zeile(['quadrizeps']), { region: [] }), true)
})

test('Erfolg nach der Einheit: nur belegt, gleiche Übung unter gleichen Bedingungen, höchstens einer', () => {
  const u = (uebung_id, saetze, mehr = {}) => ({ uebung_id, name: uebung_id, soll: { stufe: 'regulaer' }, saetze: saetze.length, eingetragen: saetze.map((w, i) => ({ nr: i + 1, ...(mehr.sek ? { dauer_s: w } : { wiederholungen: w }) })), kg: null, antwort: 'erledigt', ...mehr })
  const e = (id, tag, ...uebungen) => ({ id, begonnen_am: tag + 'T18:00:00+01:00', uebungen })
  const mit = (alt, neu) => erfolg([e('a', '2026-12-01', alt), e('b', '2026-12-05', neu)], 'b')
  assert.deepEqual(mit(u('A', [8, 8]), u('A', [9, 8])), { name: 'A', am: '2026-12-01T18:00:00+01:00', art: 'wiederholungen', neu: 17, vorher: 16 })
  assert.deepEqual(mit(u('A', [8, 8], { kg: 10 }), u('A', [8, 8], { kg: 12.5 })), { name: 'A', am: '2026-12-01T18:00:00+01:00', art: 'last', neu: 12.5, vorher: 10 })
  assert.equal(mit(u('A', [8, 8], { kg: 10 }), u('A', [6, 6], { kg: 12.5 })), null, 'mehr Last bei weniger Menge')
  assert.equal(mit(u('A', [8]), u('A', [8, 8])), null, 'mehr Sätze allein')
  assert.equal(mit(u('A', [8, 8]), u('A', [9, 9], { antwort: 'zu_schwer' })), null, 'zu schwer')
  assert.equal(mit(u('A', [5, 5], { soll: { stufe: 'leicht' } }), u('A', [8, 8])), null, 'andere Stufe')
  assert.equal(mit(u('A', [30], { sek: true }), u('A', [33], { sek: true })), null, 'unter fünf Sekunden')
  assert.equal(mit(u('A', [30], { sek: true }), u('A', [36], { sek: true })).art, 'sekunden')
  // Mehrere: Last vor Menge; verglichen wird mit dem letzten früheren Termin, nicht mit dem besten.
  const v = [e('a', '2026-12-01', u('A', [12, 12]), u('B', [8, 8], { kg: 20 })), e('b', '2026-12-03', u('A', [8, 8])), e('c', '2026-12-05', u('A', [10, 10]), u('B', [8, 8], { kg: 22 }))]
  assert.equal(erfolg(v, 'c').art, 'last'); assert.equal(erfolg(v.map(x => ({ ...x, uebungen: x.uebungen.filter(y => y.name === 'A') })), 'c').vorher, 16)
  assert.equal(erfolg(v, 'a'), null); assert.equal(erfolg(v, 'fehlt'), null)
})
