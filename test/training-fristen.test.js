// Fristen und Vorgaben aus eingetragenen Einheiten: spätes Beenden, Einheiten über Mitternacht, Vorgabe beim Hinzufügen, sehr viele Sätze.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as C from '../gemeinsam/coach/index.js'
import * as E from '../gemeinsam/einheiten.js'
import { eigeneUebersicht } from '../gemeinsam/coach/eigene.js'
import { geprueft } from './hilfe.js'

const ZONE = 'Europe/Berlin', JETZT = '2026-12-16T18:00:00+01:00'
const d = { id: 'UEB-000001', art: 'Kraft', belastungsart: 'Dynamisch mit kontrollierter Umkehr', seite: 'Beidseitig gleichzeitig', muskeln: { primaer: ['latissimus'], sekundaer: [], stabilisierend: [] },
  umgebung: { geraet: 'none' }, training: {}, verbindungen: [], sicherheit: { pruefung: 'NICHT_BEWERTET' }, bouldern: { nutzen: 'x' } }
const u = { id: d.id, name: 'Latzug', grund_id: 'GRU-001', level: 1, muskeln_primaer: ['latissimus'], muskeln_sekundaer: [], coach: C.coachMerkmale(geprueft(d)) }
const zeilen = ({ beginn = '2026-12-13T10:00:00+01:00', ende = null, satz = ['2026-12-13T10:30:00+01:00'] } = {}) => ({
  profil: [{ id: 'p', daten: { bouldern: false, erfahrung: 'regelmaessig' } }], ziel: [{ id: 'z', daten: { art: 'kraft', rang: 1, aktiv: true } }], sporttag: [], rueckmeldung: [], test_ergebnis: [], coach_zustand: [], entscheidung: [],
  einheit: [{ id: 'e', daten: { quelle: 'vorlage', begonnen_am: beginn, beendet_am: ende } }],
  einheit_uebung: [{ id: 'eu', daten: { einheit_id: 'e', reihenfolge: 0, uebung_id: u.id, soll: { saetze: 2, wiederholungen: 8 } } }],
  satz: satz.map((x, i) => ({ id: 's' + i, daten: { einheit_uebung_id: 'eu', nr: i + 1, wiederholungen: 8, erledigt_am: x } }))
})

test('Spätes Beenden oder Nachtragen verlängert die Pause nicht; über Mitternacht zählt das wirkliche Ende', () => {
  const sperrt = (z) => C.entscheide(C.eingabeAusZeilen(z, { uebungen: [u], verfuegbar: [u.id], version: '1', jetzt: JETZT, zone: ZONE,
    anfrage: { aktion: 'vorschlag', minuten: 40, ort_fehlt: false, heute: {}, pruefen: [u.id] } })).eignung[u.id].sperrt
  assert.equal(sperrt(zeilen({ ende: '2026-12-13T11:00:00+01:00' })), false, 'wie damals beendet')
  assert.equal(sperrt(zeilen({ ende: JETZT })), false, 'erst heute beendet')
  assert.equal(sperrt(zeilen({ satz: ['2026-12-13T10:30:00+01:00', JETZT] })), false, 'heute einen Satz nachgetragen')
  assert.equal(sperrt(zeilen({ beginn: '2026-12-15T10:00:00+01:00', ende: '2026-12-15T11:00:00+01:00', satz: ['2026-12-15T10:30:00+01:00'] })), true, 'gestern trainiert: weiter gesperrt')
  const nacht = C.belastungsereignisse({ einheiten: C.verlaufAusZeilen(zeilen({ beginn: '2026-12-13T23:30:00+01:00', ende: '2026-12-14T00:40:00+01:00', satz: ['2026-12-14T00:35:00+01:00'] })), katalog: new Map([[u.id, u]]), jetzt: JETZT, zone: ZONE })
  assert.equal(C.endgrenze(nacht[0]), Date.parse('2026-12-14T00:40:00+01:00'))
})

test('Vorgabe beim Hinzufügen: Katalogstufe, eigene Angaben, sonst 2 × 8; beim Grifftraining keine Menge', () => {
  const halten = { merkmale: { dosierung: { messgroesse: 'haltezeit_s', stufen: { leicht: { saetze: [1, 3], bereich: [20, 30], pause_s: 60 } } } } }
  assert.deepEqual(E.vorlageSoll(halten), { stufe: 'leicht', saetze: 2, dauer_s: 20, pause_s: 60 }, 'mit der Pause der Stufe')
  const gehen = { merkmale: { dosierung: { messgroesse: 'dauer_min', stufen: { leicht: { saetze: [1, 1], bereich: [10, 20], pause_s: null } } } } }
  assert.deepEqual([E.vorlageSoll(gehen).saetze, E.vorlageSoll(gehen).dauer_s], [1, 600])
  const eigene = (training, seite) => eigeneUebersicht({ id: '0197-x', name: 'Handstand', status: 'privat', muskeln_primaer: ['schulter_vorn'], muskeln_sekundaer: [], funktionen: [], daten: { art: 'kraft', seite, training } })
  assert.deepEqual(E.vorlageSoll(eigene({ saetze: 4, wiederholungen: 5, pause_s: 90, hinweis: 'ruhig' }, 'je_seite')), { saetze: 4, wiederholungen: 5, pause_s: 90, seitenweise: true })
  assert.deepEqual(E.vorlageSoll(eigene({ dauer_s: 30 }, 'beidseitig')), { saetze: 1, dauer_s: 30 })
  assert.deepEqual(E.vorlageSoll(eigene({ hinweis: 'nur Text' })), { saetze: 2, wiederholungen: 8 })
  assert.deepEqual(E.vorlageSoll(null), { saetze: 2, wiederholungen: 8 }); assert.deepEqual(E.vorlageSoll(halten, true), { saetze: 1 })
  // Im freien Training: eigene Angaben gelten, ohne Angaben bleibt es offen
  assert.deepEqual(E.tauschSoll(eigene({ saetze: 3, wiederholungen: 6 })), { saetze: 3, wiederholungen: 6 }); assert.deepEqual(E.tauschSoll(eigene(null)), {})
})

test('Mehr als 20 eingetragene Sätze: die neue Vorgabe bleibt gültig', () => {
  const saetze = Array.from({ length: 22 }, (_, i) => ({ nr: i + 1, wiederholungen: i % 2 ? 8 : 6 }))
  const s = E.bestaetigtesSoll({ saetze: 3, wiederholungen: 8 }, saetze)
  assert.equal(s.saetze, 20); assert.equal(s.wdh_saetze.length, 20); assert.deepEqual(E.widersprueche(s), [])
})
