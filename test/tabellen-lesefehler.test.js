// Gezeigte Tabellen (web/src/tabellen.js), wenn das Lesen scheitert oder die Datenbank darunter wechselt: „nicht lesbar“ ist nie „leer“.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { idbNachbau } from './idb.js'
const idb = globalThis.indexedDB = idbNachbau()
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', activeElement: null })
const fenster = new EventTarget()
globalThis.addEventListener = fenster.addEventListener.bind(fenster)
globalThis.BroadcastChannel = undefined // hielte den Prozess offen
const s = await import('../web/src/speicher.js'), { abonnieren } = await import('../web/src/tabellen.js')
const ruhe = (ms = 20) => new Promise(r => setTimeout(r, ms))
/** Wie eine Seite: merkt sich jede gemeldete Liste (Kennungen). */
const seite = (tabelle) => { const gezeigt = []; const weg = abonnieren(tabelle, (l) => gezeigt.push(l.map(z => z.id))); return { gezeigt, weg } }
const rueckkehr = () => { fenster.dispatchEvent(new Event('blur')); fenster.dispatchEvent(new Event('focus')) }

test('Reißt die Verbindung beim Lesen, bleibt die Liste stehen, und kurz darauf liest die Seite von selbst neu', async () => {
  await s.oeffnen('a'); await s.speichern('einheit', 'e1', { name: 'läuft' })
  const p = seite('einheit'); await ruhe()
  assert.deepEqual(p.gezeigt, [['e1']])
  idb.stoere = true; rueckkehr(); await ruhe()
  assert.deepEqual(p.gezeigt, [['e1']], 'nicht „leer“')
  // Ein anderes Fenster hat geschrieben (hier ohne Ereignis), dann ist die Datenbank wieder lesbar.
  idb.stoere = false; idb.lager.get('kellersthenic-a').get('zeilen').zeilen.set('["einheit","e2"]', { tabelle: 'einheit', id: 'e2', daten: {}, version: 1, geloescht: false })
  await ruhe(300)
  assert.deepEqual(p.gezeigt.at(-1), ['e1', 'e2'])
  p.weg()
})

test('Ohne frühere Liste gibt es bis zum geglückten Lesen gar keine; die Versuche werden seltener, hören aber nicht auf', async () => {
  await s.oeffnen('a'); idb.stoere = true
  let gelesen = 0; const echt = idb.lager.get('kellersthenic-a').get
  idb.lager.get('kellersthenic-a').get = function (n) { if (n === 'zeilen') gelesen++; return echt.call(this, n) }
  const p = seite('satz'), q = seite('ziel'); await ruhe(1600)
  assert.deepEqual([p.gezeigt, q.gezeigt], [[], []])
  const bisher = gelesen; assert.ok(bisher >= 6 && bisher <= 40, 'Zugriffe: ' + bisher)
  idb.lager.get('kellersthenic-a').get = echt; idb.stoere = false; rueckkehr(); await ruhe()
  assert.deepEqual([p.gezeigt, q.gezeigt], [[[]], [[]]])
  p.weg(); q.weg()
})

test('Wechselt die Datenbank unter einer gezeigten Seite, zeigt sie danach deren Zeilen', async () => {
  await s.oeffnen('leer')
  const p = seite('ziel'); await ruhe(); assert.deepEqual(p.gezeigt, [[]])
  s.schliessen(); rueckkehr(); await ruhe() // zwischen zwei Konten: nichts lesbar
  await s.oeffnen('b'); await s.speichern('ziel', 'z1', { rang: 1 })
  await ruhe(300)
  assert.deepEqual(p.gezeigt.at(-1), ['z1'])
  p.weg()
})
