// Abgleich in der App (web/src/abgleich.js) in Node gegen einen kleinen Server mit Proxy davor: abgewiesene Einträge, „alles neu laden“,
// ohne geöffnete Datenbank.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { idbNachbau, ohneSprachen } from './idb.js'
ohneSprachen()
globalThis.indexedDB = idbNachbau()
const s = await import('../web/src/speicher.js'), g = await import('../web/src/abgleich.js')
const MARKE = '; sleep 60'
let nr = 0
function server({ gesperrt = false, voll = 0, abbruchNach = Infinity, grenze = Infinity } = {}) {
  const o = { zeilen: new Map(), nr: 0, gesperrt, voll, abbruchNach, grenze, anfragen: 0, abgewiesen: 0 }
  o.legen = (z) => o.zeilen.set(z.id, { version: 1, geaendert_geraet: '2026-12-01T10:00:00.000Z', geloescht: false, ...z, nr: ++o.nr })
  globalThis.fetch = async (url, { body }) => {
    if (++o.anfragen > o.abbruchNach) throw new Error('kein Netz')
    if (o.gesperrt || body.includes(MARKE)) { o.abgewiesen++; return new Response('<h1>403</h1>', { status: 403, headers: { 'content-type': 'text/html' } }) }
    if (body.length > o.grenze) { o.abgewiesen++; return new Response('', { status: 413 }) }
    const b = JSON.parse(body)
    const ergebnisse = b.aenderungen.map(x => { o.legen({ tabelle: x.tabelle, id: x.id, daten: x.daten, geaendert_geraet: x.geaendert_geraet, geloescht: x.geloescht, version: (o.zeilen.get(x.id)?.version || 0) + 1 }); return { tabelle: x.tabelle, id: x.id, status: 'ok', zeile: o.zeilen.get(x.id) } })
    const v = o.voll > 0 && b.seit > 0 && (b.bereinigt || 0) < 7
    if (v) return Response.json({ ergebnisse, aenderungen: [], stand: 0, mehr: false, konflikte: 0, voll: true, bereinigt: 7 })
    const neue = [...o.zeilen.values()].filter(z => z.nr > b.seit).sort((x, y) => x.nr - y.nr), seite = neue.slice(0, 3), mehr = neue.length > 3
    return Response.json({ ergebnisse, aenderungen: seite, stand: mehr ? seite.at(-1).nr : o.nr, mehr, konflikte: 0 })
  }
  return o
}
const geraet = async () => { s.schliessen(); await s.oeffnen('g' + ++nr) }
const namen = async (t) => (await s.alle(t)).map(z => z.id).sort()

test('Ein abgewiesener Eintrag hält die übrigen nicht auf, Neues kommt weiter an, und nach einer Änderung geht er hinaus', async () => {
  const o = server(); await geraet()
  o.legen({ tabelle: 'vorlage', id: 'vomPC', daten: { name: 'Vom PC' } })
  await s.speichern('einheit', 'e', { name: 'x', notiz: 'Dips' + MARKE }); await s.speichern('einheit_uebung', 'eu', { einheit_id: 'e' }); await s.speichern('satz', 's', { einheit_uebung_id: 'eu', nr: 1 }); await s.speichern('rueckmeldung', 'eu', { wert: 'erledigt' })
  for (let i = 0; i < 9; i++) await s.speichern('messwert', 'm' + i, { wert: i })
  await g.abgleichen()
  assert.equal(g.zustand.fehler, null)
  assert.deepEqual(await namen('vorlage'), ['vomPC'])
  assert.equal([...o.zeilen.keys()].filter(x => x[0] === 'm').length, 9)
  assert.deepEqual((await s.korb()).map(k => k.id).sort(), ['e', 'eu', 'eu', 's'], 'die Einheit wartet mit allem, was an ihr hängt')
  assert.deepEqual(g.zustand.ausgelassen.map(x => x.tabelle), ['einheit', 'einheit_uebung', 'satz', 'rueckmeldung'])
  assert.ok(o.abgewiesen <= 6, 'abgewiesen: ' + o.abgewiesen)
  const vorher = o.abgewiesen; await g.abgleichen(); assert.equal(o.abgewiesen, vorher, 'nicht bei jedem Lauf erneut')
  await s.speichern('einheit', 'e', { name: 'x', notiz: 'Dips, 60 s Pause' }); await g.abgleichen()
  assert.equal((await s.korb()).length, 0); assert.ok(o.zeilen.has('s')); assert.deepEqual(g.zustand.ausgelassen, [])
})

test('Hängt der Eintrag an einer Zeile, die der Server schon hat, wartet nur er', async () => {
  const o = server(); await geraet()
  await s.speichern('einheit', 'e', { name: 'x' }); await g.abgleichen()
  await s.speichern('einheit', 'e', { name: 'x', notiz: MARKE }); await s.speichern('einheit_uebung', 'eu', { einheit_id: 'e' }); await g.abgleichen()
  assert.deepEqual((await s.korb()).map(k => k.id), ['e']); assert.ok(o.zeilen.has('eu'))
})

test('Auch ein einzelner zu großer Eintrag hält die übrigen nicht auf', async () => {
  const o = server({ grenze: 3000 }); await geraet()
  await s.speichern('vorlage', 'gross', { name: 'x', notiz: 'a'.repeat(5000) }); await s.speichern('messwert', 'm', { wert: 1 })
  await g.abgleichen()
  assert.deepEqual((await s.korb()).map(k => k.id), ['gross']); assert.ok(o.zeilen.has('m')); assert.equal(g.zustand.fehler, null)
})

test('Weist der Proxy alles ab, bleibt es bei wenigen Anfragen, und kein Eintrag bekommt die Schuld', async () => {
  const o = server({ gesperrt: true }); await geraet()
  for (let i = 0; i < 9; i++) await s.speichern('messwert', 'm' + i, { wert: i })
  await g.abgleichen()
  assert.ok(o.anfragen <= 2, 'Anfragen: ' + o.anfragen); assert.ok(g.zustand.fehler)
  o.gesperrt = false; await g.abgleichen(); assert.equal(o.zeilen.size, 9); assert.equal((await s.korb()).length, 0)
})

test('„Alles neu laden“ reißt mitten in den Seiten ab: Der Bestand bleibt, der nächste Lauf holt es nach', async () => {
  const o = server(); await geraet()
  for (const id of ['a', 'b', 'c', 'd', 'e']) o.legen({ tabelle: 'einheit', id, daten: { name: id } })
  await g.abgleichen(); assert.deepEqual(await namen('einheit'), ['a', 'b', 'c', 'd', 'e'])
  o.zeilen.delete('a'); o.legen({ tabelle: 'einheit', id: 'f', daten: { name: 'f' } }); o.voll = 1; o.abbruchNach = o.anfragen + 2
  await g.abgleichen()
  assert.equal(g.zustand.fehler, 'offline'); assert.deepEqual(await namen('einheit'), ['a', 'b', 'c', 'd', 'e'])
  o.abbruchNach = Infinity; await g.abgleichen(); assert.deepEqual(await namen('einheit'), ['b', 'c', 'd', 'e', 'f'])
})

test('Ohne geöffnete Datenbank meldet der Abgleich keinen Erfolg', async () => {
  server(); s.schliessen(); g.zustand.zuletzt = null
  await g.abgleichen(); assert.equal(g.zustand.zuletzt, null)
})

test('Der Stand gehört zum Konto: Nach dem Wechsel gilt das nächste erst nach seinem eigenen Abgleich als abgeglichen', async () => {
  const o = server(); await geraet()
  await g.abgleichen(); assert.ok(g.zustand.zuletzt)
  g.anhalten(); await geraet()
  assert.deepEqual([g.zustand.zuletzt, g.zustand.fehler, g.zustand.offen], [null, null, 0])
  o.abbruchNach = o.anfragen; await g.abgleichen(); assert.equal(g.zustand.fehler, 'offline')
  g.anhalten(); await geraet(); assert.equal(g.zustand.fehler, null, 'auch der Fehler des vorigen')
})

test('Ein Abgleich, der beim Wechsel des Kontos noch läuft, sagt über das nächste nichts', async () => {
  server(); const antworten = globalThis.fetch
  for (const gelingt of [true, false]) {
    await geraet()
    let weiter; const halt = new Promise(ok => { weiter = ok })
    globalThis.fetch = async (...a) => { await halt; if (!gelingt) throw new Error('kein Netz'); return antworten(...a) }
    const lauf = g.abgleichen()
    g.anhalten(); await geraet()
    weiter(); await lauf
    assert.deepEqual([g.zustand.zuletzt, g.zustand.fehler, g.zustand.laeuft, g.zustand.abgemeldet], [null, null, false, false], gelingt ? 'geglückt' : 'gescheitert')
    globalThis.fetch = antworten; await g.abgleichen(); assert.ok(g.zustand.zuletzt)
    g.anhalten()
  }
})
