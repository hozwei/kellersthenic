// Geleisteter Umfang (gemeinsam/umfang.js): dieselbe Zahl in Verlauf, Kurven, Rückblick und Export.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { umfang } from '../gemeinsam/umfang.js'
import { rueckblickDaten, uebungsReihen } from '../gemeinsam/auswertung.js'

test('Eingetragene Sätze gehen vor; je Seite zählt die schwächere und beide Seiten sind ein Satz', () => {
  const u = umfang({ saetze: 2, wiederholungen: 8, seitenweise: true }, [
    { nr: 1, seite: 'links', wiederholungen: 8, last_kg: 10 }, { nr: 1, seite: 'rechts', wiederholungen: 7, last_kg: 10 },
    { nr: 2, seite: 'links', wiederholungen: 8, last_kg: '12.5' }, { nr: 2, seite: 'rechts', wiederholungen: 8, last_kg: '12.5' }], 'erledigt')
  assert.deepEqual([u.quelle, u.saetze, u.wdh, u.last], ['erfasst', 2, 15, 12.5])
})
test('Ohne Sätze bestätigen „Erledigt“ und „Zu einfach“ den Plan; „Zu schwer“ und keine Antwort belegen nichts', () => {
  assert.deepEqual([umfang({ wdh_saetze: [9, 8], saetze: 2, wiederholungen: 9, last_kg: 10 }, [], 'zu_einfach')].map(u => [u.quelle, u.saetze, u.wdh, u.last]), [['bestaetigt', 2, 17, 10]])
  assert.equal(umfang({ saetze: 2, dauer_s: 15 }, null, 'erledigt').dauer_s, 30)
  assert.equal(umfang({ saetze: 2, wiederholungen: 8 }, [], 'zu_schwer'), null)
  assert.equal(umfang({ saetze: 2, wiederholungen: 8 }, [], null), null)
  assert.deepEqual([umfang({}, [], 'erledigt')].map(u => [u.saetze, u.wdh, u.dauer_s]), [[1, null, null]], 'ohne Zahlen offen, nie null Wiederholungen')
})
test('Drei Termine nur mit „Erledigt“ ergeben eine Kurve und Sätze im Rückblick', () => {
  const tage = ['2026-12-01', '2026-12-05', '2026-12-09']
  const z = {
    einheit: tage.map((t, i) => ({ id: 'e' + i, daten: { quelle: 'coach', begonnen_am: t + 'T18:00:00Z', beendet_am: t + 'T18:30:00Z' } })),
    einheit_uebung: tage.map((_, i) => ({ id: 'u' + i, daten: { einheit_id: 'e' + i, uebung_quelle: 'katalog', uebung_id: 'UEB-000001', name: 'Kniebeuge', reihenfolge: 0, soll: { saetze: 2, wiederholungen: 8 + i } } })),
    rueckmeldung: tage.map((_, i) => ({ id: 'u' + i, daten: { wert: 'erledigt' } })), satz: []
  }
  const [r] = uebungsReihen(z)
  assert.deepEqual(r.punkte.map(p => [p.saetze, p.wdh, p.bestaetigt]), [[2, 16, true], [2, 18, true], [2, 20, true]])
  assert.equal(rueckblickDaten(z).saetze, 6)
})
