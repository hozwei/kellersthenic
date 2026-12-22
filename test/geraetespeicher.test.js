// Daten auf dem Gerät (web/src/speicher.js) in Node: verlorene Verbindung, alles neu laden, gleiche Nummer mit anderem Inhalt, Formulare
// auf altem Stand, gelöschte eigene Übungen, erster Abgleich in mehreren Seiten.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { idbNachbau } from './idb.js'

let n = 0
const laden = async () => { const idb = idbNachbau(); globalThis.indexedDB = idb; return { idb, s: await import('../web/src/speicher.js?' + ++n) } }
const satz = (nr) => ({ einheit_uebung_id: 'eu', nr })
const zeile = (tabelle, id, o = {}) => ({ tabelle, id, daten: { name: id }, version: 1, geaendert_geraet: '2026-12-20T10:00:00.000Z', geloescht: false, ...o })
const vomServer = (s, aenderungen, seit, stand, mehr = false) => s.serverUebernehmen({ seit, gesendet: [], revs: [], ergebnisse: [], aenderungen, stand, mehr })

for (const ereignis of [true, false]) test(`Der Browser schließt die Verbindung (${ereignis ? 'mit' : 'ohne'} Ereignis): Lesen und Schreiben gehen weiter, Gelesenes gilt weiter`, async () => {
  const { idb, s } = await laden()
  await s.oeffnen('u1'); await s.speichern('satz', '1', satz(1))
  const v = s.verbindung()
  idb.verliere({ ereignis })
  await Promise.all([s.speichern('satz', '2', satz(2)), s.speichern('satz', '3', satz(3)), s.alle('satz')])
  assert.equal(await s.unuebertragen(), 3); assert.equal((await s.alle('satz')).length, 3)
  assert.equal(s.offenFuer(), 'u1'); assert.equal(s.verbindung(), v)
})

test('Nach dem Abmelden öffnet nichts mehr von selbst; ein anderes Fenster erfährt davon', async () => {
  const { idb, s } = await laden()
  await s.oeffnen('u1'); idb.verliere(); await s.entfernen('u1')
  await assert.rejects(s.alle('satz')); assert.equal(idb.lager.has('kellersthenic-u1'), false)
  let zu = 0
  s.ereignisse.addEventListener('geschlossen', () => zu++)
  await s.oeffnen('u1')
  await new Promise(ok => { idb.deleteDatabase('kellersthenic-u1').onsuccess = ok })
  assert.equal(zu, 1); assert.equal(s.offenFuer(), null)
  await assert.rejects(s.speichern('satz', '1', satz(1)))
})

test('Alles neu laden ersetzt Bestand und Stand in einem Schritt; bricht es ab, bleibt der Bestand; Offenes bleibt immer', async () => {
  const { idb, s } = await laden()
  await s.oeffnen('u1')
  await vomServer(s, [zeile('vorlage', 'alt'), zeile('vorlage', 'bleibt')], 0, 5)
  await s.speichern('vorlage', 'offen', { name: 'nur hier' })
  const namen = async () => (await s.alle('vorlage')).map(z => z.id).sort()
  idb.stoere = true; await assert.rejects(s.neuAufbauen(9, [zeile('vorlage', 'neu')], 12)); idb.stoere = false
  assert.deepEqual(await namen(), ['alt', 'bleibt', 'offen']); assert.equal(await s.metaLesen('stand'), 5)
  await s.neuAufbauen(9, [zeile('vorlage', 'bleibt'), zeile('vorlage', 'neu'), zeile('vorlage', 'offen', { daten: { name: 'vom Server' } })], 12)
  assert.deepEqual(await namen(), ['bleibt', 'neu', 'offen']); assert.equal(await s.metaLesen('stand'), 12); assert.equal(await s.metaLesen('bereinigt'), 9)
  assert.equal((await s.holen('vorlage', 'offen')).daten.name, 'nur hier')
})

test('Gleiche Nummer mit anderem Inhalt (nach dem Zurückspielen einer Sicherung) kommt an, derselbe Stand löst nichts aus', async () => {
  const { s } = await laden()
  await s.oeffnen('u1')
  const z = (name, zeit) => zeile('vorlage', 'v', { daten: { name }, version: 2, geaendert_geraet: zeit })
  await vomServer(s, [z('Handy', '2026-12-20T10:00:00.000Z')], 0, 5)
  let gemeldet = 0
  s.ereignisse.addEventListener('geaendert', () => gemeldet++)
  await vomServer(s, [z('Handy', '2026-12-20T10:00:00.000Z')], 5, 6)
  assert.equal(gemeldet, 0)
  await vomServer(s, [z('PC', '2026-12-21T10:00:00.000Z')], 6, 7)
  assert.equal((await s.alle('vorlage'))[0].daten.name, 'PC'); assert.equal(gemeldet, 1)
})

test('Eine gelöschte eigene Übung bleibt mit ihren Merkmalen für den Coach, auch auf einem neuen Gerät; Listen zeigen sie nicht', async () => {
  for (const neuesGeraet of [false, true]) {
    const { s } = await laden()
    await s.oeffnen('u1')
    const daten = { name: 'Handtuch-Curl', muskeln_primaer: ['bizeps'], daten: { art: 'kraft' } }
    if (!neuesGeraet) await vomServer(s, [zeile('eigene_uebung', 'x', { daten })], 0, 5)
    await vomServer(s, [zeile('eigene_uebung', 'x', { daten, version: 2, geloescht: true })], neuesGeraet ? 0 : 5, 6)
    assert.equal((await s.alle('eigene_uebung')).length, 0)
    assert.deepEqual((await s.alle('eigene_uebung', { mitGeloeschten: true })).map(x => [x.daten.name, x.geloescht]), [['Handtuch-Curl', true]])
    await vomServer(s, [zeile('vorlage', 'v', { geloescht: true })], 6, 7)
    assert.equal((await s.alle('vorlage', { mitGeloeschten: true })).length, 0, 'andere Grabsteine braucht das Gerät nicht')
  }
})

test('Ein Formular auf altem Stand überschreibt nichts still: Änderung auf einem anderen Gerät und in einem anderen Fenster', async () => {
  const { s } = await laden()
  await s.oeffnen('u1')
  await vomServer(s, [zeile('vorlage', 'v', { version: 5 })], 0, 5)
  const basis = s.standVon(await s.holen('vorlage', 'v'))
  assert.equal(s.ueberholt(await s.holen('vorlage', 'v'), basis), false)
  await s.speichern('vorlage', 'v', { name: 'anderes Fenster' })
  await s.serverUebernehmen({ seit: 5, gesendet: [{ tabelle: 'vorlage', id: 'v' }], revs: [1], ergebnisse: [{ status: 'ok', zeile: zeile('vorlage', 'v', { version: 6, daten: { name: 'anderes Fenster' } }) }], aenderungen: [], stand: 6 })
  assert.equal(s.ueberholt(await s.holen('vorlage', 'v'), basis), true)
  assert.equal((await s.speichern('vorlage', 'v', { name: 'Formular' }, { basis })).version, 5, 'alte Version geht mit: Der Server erkennt den Konflikt')
  const jetzt = s.standVon(await s.holen('vorlage', 'v'))
  assert.equal((await s.speichern('vorlage', 'v', { name: 'Formular 2' }, { basis: jetzt })).version, 5)
})

test('Erster Abgleich in mehreren Seiten: bis zur letzten gilt der Bestand als unvollständig', async () => {
  const { s } = await laden()
  await s.oeffnen('u1')
  await vomServer(s, [zeile('einheit', 'a')], 0, 5, true); assert.equal(await s.metaLesen('unvollstaendig'), true)
  await vomServer(s, [zeile('einheit', 'b')], 5, 6, true); assert.equal(await s.metaLesen('unvollstaendig'), true)
  await vomServer(s, [], 6, 7); assert.equal(await s.metaLesen('unvollstaendig'), undefined)
  await vomServer(s, [zeile('einheit', 'c')], 7, 8, true); assert.equal(await s.metaLesen('unvollstaendig'), undefined, 'später fehlen nur die neuesten Änderungen')
})

test('Anlegen: Was es schon gibt, bleibt; Gelöschtes entsteht neu', async () => {
  const { s } = await laden()
  await s.oeffnen('u1')
  const [a, b] = await Promise.all([s.anlegen('satz', '1', { ...satz(1), wiederholungen: 8 }), s.anlegen('satz', '1', { ...satz(1), wiederholungen: 6 })])
  assert.deepEqual([a.daten.wiederholungen, b.daten.wiederholungen], [8, 8])
  await s.speichern('satz', '1', null, { loeschen: true })
  assert.equal((await s.anlegen('satz', '1', { ...satz(1), wiederholungen: 5 })).daten.wiederholungen, 5)
})

/** Eine Vorlage vom Server, hier bearbeitet und vom Server abgelehnt. */
const abgelehnt = async (s) => {
  const alt = zeile('vorlage', 'v', { daten: { name: 'Alt' } })
  await vomServer(s, [alt], 0, 5)
  const z = await s.speichern('vorlage', 'v', { name: 'Meine Bearbeitung' })
  await s.serverUebernehmen({ seit: 5, gesendet: [{ tabelle: 'vorlage', id: 'v', geaendert_geraet: z.geaendert_geraet }], revs: [z.rev], ergebnisse: [{ status: 'abgelehnt', fehler: 'abgleich.grenze', zeile: null }], aenderungen: [], stand: 5 })
  return alt
}
test('Eine abgelehnte Bearbeitung überlebt neue Anmeldung und „alles neu laden“ samt Hinweis; erst eine neuere Fassung ersetzt sie', async () => {
  for (const weg of ['neue Anmeldung', 'alles neu laden']) {
    const { s } = await laden()
    await s.oeffnen('u1')
    const alt = await abgelehnt(s)
    if (weg === 'neue Anmeldung') { assert.equal(await s.nurOffeneBehalten(), false); await vomServer(s, [alt], 0, 5) } else await s.neuAufbauen(7, [alt], 9)
    const z = await s.holen('vorlage', 'v')
    assert.deepEqual([z.daten.name, z.abgelehnt], ['Meine Bearbeitung', 'abgleich.grenze'], weg)
    assert.deepEqual(await s.metaLesen('abgelehnt'), [{ tabelle: 'vorlage', id: 'v', fehler: 'abgleich.grenze' }], weg)
    assert.equal(await s.unuebertragen(), 1)
    await vomServer(s, [zeile('vorlage', 'v', { daten: { name: 'Vom PC' }, version: 2 })], weg === 'neue Anmeldung' ? 5 : 9, 12)
    assert.deepEqual([(await s.holen('vorlage', 'v')).daten.name, await s.unuebertragen()], ['Vom PC', 0], weg)
  }
})

test('Ein abgelehnter Grabstein (so ließen ihn frühere Fassungen liegen) zählt nicht als offen und hält die Datenbank nicht fest', async () => {
  const { s } = await laden()
  await s.oeffnen('u1')
  await s.speichern('rueckmeldung', 'eu', { wert: 'erledigt' })
  const z = await s.speichern('rueckmeldung', 'eu', null, { loeschen: true })
  await s.serverUebernehmen({ seit: 0, gesendet: [{ tabelle: 'rueckmeldung', id: 'eu', geloescht: true }], revs: [z.rev], ergebnisse: [{ status: 'abgelehnt', fehler: 'abgleich.bezug_fehlt', zeile: null }], aenderungen: [], stand: 3 })
  assert.equal(await s.unuebertragen(), 0); assert.equal(await s.nurOffeneBehalten(), true)
})
