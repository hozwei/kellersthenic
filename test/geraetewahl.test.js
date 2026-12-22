// Eigene Geräteauswahl auf dem Weg zum Server (web/src/geraetewahl.js): Sie überdauert die Seite, einen Fehlschlag und das Schließen der App.
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { idbNachbau, ohneSprachen } from './idb.js'
ohneSprachen()
globalThis.indexedDB = idbNachbau()
const lager = new Map()
globalThis.localStorage = { getItem: (k) => lager.get(k) ?? null, setItem: (k, v) => { lager.set(k, String(v)) }, removeItem: (k) => { lager.delete(k) } }
const s = await import('../web/src/speicher.js'), g = await import('../web/src/geraetewahl.js'), ab = await import('../web/src/abgleich.js')
const ruhe = (ms = 5) => new Promise(r => setTimeout(r, ms))

/** Server mit der Auswahl je Funktion; netz: 'da', 'weg' oder eine Ablehnung {status, fehler}. */
let gewaehlt, netz, gesendet, gemeldet
const bestand = () => ({ orte: [{ id: 'o', geraete: [{ id: 'g', funktionen: [...gewaehlt].map(([id, w]) => ({ id, gewaehlt: w })) }] }] })
const json = (w, status = 200) => new Response(JSON.stringify(w), { status, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (url, { body } = {}) => {
  if (netz === 'weg') throw new TypeError('kein Netz')
  if (url.endsWith('/abgleich')) return json({ ergebnisse: [], aenderungen: [], stand: 1, mehr: false, konflikte: 0 })
  if (!url.endsWith('/ich/geraeteauswahl')) return json({ fehler: 'x' }, 404)
  if (netz.status) return json(netz, netz.status)
  const l = JSON.parse(body).auswahl; gesendet.push(l)
  for (const x of l) gewaehlt.set(x.ausfuehrung_id, x.gewaehlt)
  return json(bestand())
}
g.wahlEreignisse.addEventListener('neu', (e) => gemeldet.push(e.detail))
const fehler = () => gemeldet.filter(x => x.fehler).map(x => x.fehler.status)
const anzeige = () => g.mitOffenerWahl(bestand()).orte[0].geraete[0].funktionen.filter(f => f.gewaehlt).map(f => f.id)
beforeEach(async () => { lager.clear(); gewaehlt = new Map([['f1', true], ['f2', true], ['f3', true]]); netz = 'da'; gesendet = []; gemeldet = []; await s.oeffnen('u') })

test('Gleich nach dem Tipp weitergehen, und das Netz ist weg: Die Auswahl bleibt, die Person erfährt es, der nächste Abgleich holt es nach', async () => {
  netz = 'weg'
  g.waehlen(['f1', 'f2'], false); await g.wahlSenden() // beim Verlassen der Seite
  assert.deepEqual(fehler(), [0]); assert.deepEqual(anzeige(), ['f3'], 'gezeigt wird, was die Person gewählt hat')
  await ab.abgleichen(); await ruhe(); assert.deepEqual(gesendet, [], 'ohne Netz kein weiterer Versuch')
  netz = 'da'; await ab.abgleichen(); await ruhe()
  assert.deepEqual(gesendet.map(l => l.map(x => [x.ausfuehrung_id, x.gewaehlt])), [[['f1', false], ['f2', false]]])
  assert.equal(g.offeneWahl().size, 0); assert.deepEqual(fehler(), [0], 'kein zweiter Hinweis')
  assert.deepEqual((await s.metaLesen('geraete')).orte[0].geraete[0].funktionen.map(f => f.gewaehlt), [false, false, true], 'der gemerkte Bestand zieht nach')
})

test('Was während des Sendens noch einmal getippt wird, geht danach hinaus; abgelehnt: Der Stand des Servers gilt wieder, mit Hinweis', async () => {
  g.waehlen(['f1'], false); const lauf = g.wahlSenden(); g.waehlen(['f1'], true); g.waehlen(['f2'], false); await lauf; await ruhe()
  assert.deepEqual([...gewaehlt.values()], [true, false, true]); assert.equal(g.offeneWahl().size, 0); assert.equal(gesendet.length, 2)
  netz = { status: 404, fehler: 'geraet.unbekannt', meldung: 'Gerät unbekannt' }
  g.waehlen(['f3'], false); await g.wahlSenden()
  assert.deepEqual(fehler(), [404]); assert.equal(g.offeneWahl().size, 0); assert.deepEqual(anzeige(), ['f1', 'f3'])
})
