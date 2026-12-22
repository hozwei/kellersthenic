// Trainingsablauf in der App: Beginn und Ende, Eingaben, Halteuhr, Doppeltipp, noch einmal trainieren und zwei schnelle Tipps auf Heute.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { idbNachbau, mitJsx, ohneSprachen } from './idb.js'
import { passendesEnde, zeitInMinuten } from '../gemeinsam/ablauf.js'
import { artAus, uebungenAusBloecken, wdhLesen } from '../gemeinsam/einheiten.js'
import * as T from '../gemeinsam/timer.js'

ohneSprachen(); mitJsx()
// Was die Module der App beim Laden vom Browser wollen
Object.assign(globalThis, { indexedDB: idbNachbau(), location: { hash: '' }, addEventListener: () => {} })
const speicher = await import('../web/src/speicher.js')
const { endeNach, endeUm, zeitpunkt } = await import('../web/src/zeiten.js')
const { zahlTippen } = await import('../web/src/worte.js')
const { trifftAnderes } = await import('../web/src/doppeltipp.js')
const { wecken } = await import('../web/src/signale.js')
const { einheitStarten, satzBestaetigen } = await import('../web/src/einheit-daten.js')
const { boulderMelden, vorschlagStarten } = await import('../web/src/coach-plan.js')
const { heuteAendern } = await import('../web/src/zustand.js')
let nr = 0
const konto = () => speicher.oeffnen('u' + ++nr)
const frei = (name, soll, mehr) => ({ art: 'uebung', uebung_quelle: 'frei', name, soll, ...mehr })

test('Ende als Uhrzeit: dieselbe Minute wie der Beginn ist kein ganzer Tag, vor dem Beginn nur über Mitternacht', () => {
  const beginn = new Date('2026-12-19T09:00:10'), jetzt = Date.parse('2026-12-22T18:00:00'), um = (uhr, a = beginn) => endeUm(a, '2026-12-19', uhr, jetzt)
  assert.equal(um('09:00').ende.getTime(), beginn.getTime())
  assert.equal(um('09:45').ende.getTime(), Date.parse('2026-12-19T09:45:00'))
  assert.equal(um('08:30').fehler, 'einheit.zeit_vorher')
  assert.equal(um('00:15', new Date('2026-12-19T23:30:00')).ende.getTime(), Date.parse('2026-12-20T00:15:00'))
  assert.equal(um('').fehler, 'einheit.zeit_fehlt')
  assert.equal(endeUm(new Date('2026-12-22T18:00:05'), '2026-12-22', '18:00', Date.parse('2026-12-22T18:00:50')).ende.getTime(), Date.parse('2026-12-22T18:00:05'), 'liegt nicht in der Zukunft')
  assert.equal(endeUm(new Date('2026-12-22T18:00:05'), '2026-12-22', '19:00', Date.parse('2026-12-22T18:00:50')).fehler, 'einheit.zeit_zukunft')
})

test('Training nachtragen: die Dauer liegt zwischen 1 und 600 Minuten', () => {
  const a = zeitpunkt('2026-11-22', '10:00'), dauer = (m) => { const r = endeNach(a, m); return r.fehler || (r.ende - a) / 60_000 }
  assert.deepEqual([0, 0.4, 9999, NaN].map(dauer), Array(4).fill('training.nachtragen_grenze'))
  assert.deepEqual([1, 45, 600].map(dauer), [1, 45, 600])
})

test('Beenden lange nach dem letzten Eintrag: Die Einheit war mit ihm zu Ende', () => {
  const am = (uhr) => `2026-12-22T${uhr}:00.000Z`, ms = (uhr) => Date.parse(am(uhr))
  assert.equal(passendesEnde(am('09:00'), [am('09:10'), am('09:28')], ms('09:40')), ms('09:40'))
  assert.equal(passendesEnde(am('09:00'), [am('09:28'), am('09:10'), null], ms('21:00')), ms('09:28'))
  assert.equal(passendesEnde(am('09:00'), [], ms('21:00')), ms('09:00'))
  assert.equal(passendesEnde(am('09:00'), [am('10:05')], ms('10:00')), ms('10:00'), 'die Uhr eines anderen Geräts geht vor')
})

test('Eine Zeit steht je nach Plan in Minuten oder Sekunden im Feld', () => {
  assert.deepEqual([zeitInMinuten({ dauer_s: 600 }, 600), zeitInMinuten({ dauer_s: 150 }, 150), zeitInMinuten({ dauer_s: 30 }, 30), zeitInMinuten({}, 2700), zeitInMinuten({}, null)], [true, false, false, true, false])
})

test('Wiederholungen: eine Zahl oder eine je Satz; Spannen und Unlesbares werden nie still umgedeutet', () => {
  assert.deepEqual(['10', '10, 8, 6', '10 8 6', '10 + 8', '10,', ''].map(wdhLesen), [[10], [10, 8, 6], [10, 8, 6], [10, 8], [10], []])
  assert.deepEqual(['8 bis 12', '8-12', '8–12', '3x8'].map(wdhLesen), [null, null, null, null])
})

test('Zahlenfeld: ein zweites Trennzeichen kommt nicht hinein, statt das Gewicht zu leeren', () => {
  assert.deepEqual(['12,,5', '12,5', '-7,5', '7-', '12.5', 'a'].map(x => zahlTippen(x, true)), ['12,5', '12,5', '-7,5', '7', '12.5', ''])
  assert.equal(zahlTippen('12 a'), '12')
})

test('Halteuhr unterbrochen oder früher losgelassen: Die gehaltenen Sekunden zählen, die andere Seite folgt', () => {
  const lauf = (soll, bis) => { let z = T.starten(soll, 0); for (let t = 0; t <= bis; t += 100) z = T.takt(z, t).z; return z }
  const gehalten = (z) => z.phasen.filter(p => p.art === 'halten' && z.gespielt.includes(p.nr)).map(p => [p.seite, p.s])
  // 10 s Vorlauf, 20 s links gehalten, dann ist der Bildschirm vier Sekunden aus
  const z = lauf({ dauer_s: 30, saetze: 1, seitenweise: true }, 30_000), weg = T.takt(z, 34_000).z
  assert.equal(weg.status, 'unterbrochen')
  const los = T.losgelassen(weg, z.letzter)
  assert.deepEqual(gehalten(los), [['links', 20]])
  const w = T.fortsetzen(los, 40_000).z
  assert.deepEqual([w.phasen[w.i].art, w.phasen[w.i].seite], ['wechsel', 'rechts'])
  // Ohne Seiten: fertig mit dem, was gehalten ist
  const eine = lauf({ dauer_s: 60, saetze: 1 }, 55_000), ende = T.fortsetzen(T.losgelassen(T.unterbrechen(eine, 'hintergrund', 55_050), eine.letzter), 60_000).z
  assert.deepEqual([ende.status, gehalten(ende)], ['fertig', [[null, 45]]])
  assert.equal(T.losgelassen(lauf({ dauer_s: 60, saetze: 1 }, 5_000), 5_000).gespielt.length, 0, 'im Vorlauf ist noch nichts gehalten')
})

test('Doppeltipp trifft nicht, was inzwischen an derselben Stelle steht; derselbe Knopf und der daneben gehen', () => {
  const tipp = (zeit, mehr) => ({ zeit, x: 200, y: 780, finger: true, folge: 1, neu: true, ...mehr }), erster = tipp(1000)
  assert.equal(trifftAnderes(erster, tipp(1300)), true)
  assert.equal(trifftAnderes(erster, tipp(1300, { neu: false })), false, '„+30 s“ zweimal')
  assert.equal(trifftAnderes(erster, tipp(1700)), false, 'bewusst getippt')
  assert.equal(trifftAnderes(erster, tipp(1300, { x: 60 })), false, 'an anderer Stelle')
  assert.deepEqual([1, 2].map(folge => trifftAnderes(erster, tipp(1300, { finger: false, folge }))), [false, true], 'die Maus zählt selbst')
  // Der Vorschlag kam erst nach 1,5 s, genau dann tippt der Finger ungeduldig noch einmal
  assert.deepEqual([2600, 3000].map(zeit => trifftAnderes(erster, tipp(zeit, { da: 2500 }))), [true, false], 'was gerade erst dasteht, hat niemand gesehen')
  assert.equal(trifftAnderes(erster, tipp(2600, { da: 2500, neu: false })), false)
  assert.equal(trifftAnderes(null, erster), false)
})

test('Tonausgabe, die nicht antwortet, hält die Halteuhr nicht auf', async () => {
  const stumm = { state: 'suspended', resume: () => new Promise(() => {}) }
  assert.equal(await wecken(stumm, 20), false)
  const ctx = { state: 'suspended', resume: async () => { ctx.state = 'running' } }
  assert.equal(await wecken(ctx), true)
  assert.equal(await wecken({ state: 'suspended', resume: async () => { throw new Error('zu') } }), false)
})

test('Noch einmal trainieren: Grifftraining bleibt Grifftraining, Hinweise und Pausen kommen mit', async () => {
  const leiste = frei('Leiste', { saetze: 2, dauer_s: 7, intervall: { haenge: 3, entlastung_s: 3 } })
  assert.equal(artAus([frei('Halten', { dauer_s: 10 })], { art: 'grifftraining' }), 'grifftraining')
  assert.deepEqual([artAus([{ art: 'hinweis', text: 'x' }, leiste]), artAus([frei('Rudern', { wiederholungen: 8 })]), artAus([{ ...leiste, uebung_quelle: 'katalog', uebung_id: 'UEB-000001' }])], ['grifftraining', 'einheit', 'einheit'])
  await konto()
  const bloecke = [{ art: 'hinweis', text: 'Seite 1, äußere Leiste' }, leiste]
  const id = await einheitStarten({ plan: bloecke.map((b, i) => ({ b, i })), name: 'Griff' })
  const [u] = (await speicher.alle('einheit_uebung')).map(z => z.daten)
  assert.deepEqual([u.einheit_id, u.name, u.notiz, u.heute], [id, 'Leiste', 'Seite 1, äußere Leiste', {}])
  assert.equal(uebungenAusBloecken(bloecke).uebungen[0].notiz, u.notiz, 'wie beim Start der Vorlage')
})

test('Satz je Seite: beide Seiten kommen in einem Schritt; was schon eingetragen ist, bleibt', async () => {
  await konto()
  let schritte = 0
  const f = () => { schritte++ }, stand = async () => (await speicher.alle('satz')).map(z => [z.daten.seite, z.daten.dauer_s]).sort()
  speicher.ereignisse.addEventListener('geaendert', f)
  await satzBestaetigen('eu', 1, ['links', 'rechts'], { links: { dauer_s: 20 }, rechts: { dauer_s: 30 } })
  speicher.ereignisse.removeEventListener('geaendert', f)
  assert.deepEqual([schritte, await stand()], [1, [['links', 20], ['rechts', 30]]])
  await satzBestaetigen('eu', 1, ['links'], { dauer_s: 5 }); await satzBestaetigen('eu', 101, ['links'], { dauer_s: 5 })
  assert.deepEqual(await stand(), [['links', 20], ['rechts', 30]])
})

test('Name der Einheit: höchstens 80 Zeichen, sonst nähme der Server sie samt ihren Sätzen nicht an', async () => {
  await konto()
  await einheitStarten({ dazu: [{ uebung_quelle: 'eigene', uebung_id: '0197-x', name: 'x'.repeat(102), soll: {} }], name: 'x'.repeat(102) })
  assert.equal((await speicher.alle('einheit'))[0].daten.name.length, 80)
})

test('„Heute gebouldert“ zweimal schnell: ein Eintrag, und „Rückgängig“ nimmt ihn ganz zurück', async () => {
  await konto()
  const [r, zweite] = await Promise.all([boulderMelden(), boulderMelden()])
  assert.equal((await speicher.alle('sporttag')).length, 1); assert.equal(zweite, null)
  await r.zurueck()
  assert.equal((await speicher.alle('sporttag')).length, 0)
})

test('„Heute lieber ruhig“ nach dem Vorschlag: Mit einem Schritt mehr startet er nicht mehr, ohne schon', async () => {
  await konto()
  const zeit = new Date().toISOString(), soll = { saetze: 2, wiederholungen: 8 }
  const e = await speicher.speichern('entscheidung', 'e1', { zeit, art: 'VORSCHLAG', einheit_id: null, zurueckgezogen_am: null, daten: { hinweise: [],
    einheit: { uebungen: [{ uebung_id: 'UEB-000001', name: 'Kniebeuge', soll, angebot: true, angebot_vorgewaehlt: true, angebot_soll: { ...soll, wiederholungen: 9 } }] } } })
  await heuteAendern({ ruhig: true })
  assert.equal(await vorschlagStarten(e, {}), false)
  assert.equal((await speicher.alle('einheit')).length, 0)
  assert.equal(await vorschlagStarten(e, { 'UEB-000001': 'bleiben' }), true)
  assert.equal((await speicher.alle('einheit_uebung'))[0].daten.soll.wiederholungen, 8)
})
