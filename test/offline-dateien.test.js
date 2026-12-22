// Offline-Dateien des Katalogs (server/module/offline.js): Der Server baut sie nach dem Start im Hintergrund, Block für Block;
// die Übersicht nennt für jede Übung den Block, in dem sie steht.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { adminCookie, anfrage, umgebung } from './hilfe.js'

const uebung = (nr) => ({
  id: 'UEB-' + String(nr).padStart(6, '0'), name: 'Übung ' + nr, level: 2, technik: 2, seite: 'Beidseitig gleichzeitig', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer: ['brust'], sekundaer: [], stabilisierend: [] }, umgebung: { geraet: 'none', keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: null, bank: null },
  // Reihenfolge gegen die Kennung: Die Blöcke folgen der Liste, nicht der Reihenfolge der Zeilen in der Datenbank
  ordnung: { grund_id: 'GRU-001', grunduebung: 'Testgruppe', bereich: 'Drücken', variante: 'V', liste: 'Auswahl', reihenfolge: 1000 - nr }
})

async function katalogOrdner() {
  const ordner = await mkdtemp(join(tmpdir(), 'ks-katalog-'))
  await writeFile(join(ordner, 'Katalog.json'), JSON.stringify(Array.from({ length: 120 }, (_, i) => uebung(i + 1))))
  await writeFile(join(ordner, 'Grunduebungen.json'), JSON.stringify({ version: '1.0', stand: '2026-12-20', grunduebungen: [{ id: 'GRU-001', name: 'Testgruppe', bereich: 'Drücken', varianten: [] }], archiv: [] }))
  await writeFile(join(ordner, 'Begriffe.json'), JSON.stringify({ muskel: { brust: 'Brust' }, geraet: { none: { name: 'Ohne Geräte' } }, nicht_auf_muskelkarte: [], verlauf: [] }))
  return ordner
}
const BLOCK = /FROM katalog_uebung k\b[\s\S]*k\.id = ANY\(\$1\)/

test('Nach dem Start gebaut, die erste Anfrage baut nicht noch einmal; jede Übung steht im genannten Block', async (t) => {
  const ordner = await katalogOrdner()
  const { app, pool, ende } = await umgebung({}, { katalog: ordner })
  t.after(ende)
  const cookie = await adminCookie(app)
  const echt = pool.query
  t.after(() => { pool.query = echt })
  const gelesen = []
  pool.query = function (sql, werte, ...r) { if (BLOCK.test(String(sql))) gelesen.push(werte[0].length); return echt.call(this, sql, werte, ...r) }
  await app.listen({ host: '127.0.0.1', port: 0 })
  for (let i = 0; i < 400 && gelesen.length < 3; i++) await new Promise(r => setTimeout(r, 25))
  assert.deepEqual(gelesen, [50, 50, 20], 'ohne Anfrage gebaut, höchstens 50 Übungen auf einmal')

  const holen = async (pfad) => { const r = await anfrage(app, 'GET', pfad, { cookie }); assert.equal(r.status, 200, pfad); return r.json }
  const { katalog } = await holen('/api/v1/offline')
  const uebersicht = await holen(katalog.uebersicht)
  assert.equal(uebersicht.uebungen.length, 120)
  assert.equal(uebersicht.uebungen[0].id, 'UEB-000120')
  const bloecke = await Promise.all(katalog.bloecke.map(holen))
  assert.deepEqual(bloecke.map(b => b.length), [50, 50, 20])
  for (const x of uebersicht.uebungen) assert.ok(bloecke[x.block].some(y => y.id === x.id && y.name === x.name), x.id)
  assert.equal(gelesen.length, 3, 'nicht noch einmal gebaut')

  // Eine ausgeblendete Übung ändert nur ihren eigenen Block: Die Geräte laden die übrigen nicht noch einmal.
  assert.equal((await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/UEB-000003', { cookie, daten: { ausgeblendet: true } })).status, 200)
  const danach = (await holen('/api/v1/offline')).katalog.bloecke
  assert.equal(danach.length, 3); assert.notEqual(danach[0], katalog.bloecke[0]); assert.deepEqual(danach.slice(1), katalog.bloecke.slice(1))
})

test('Beim Herunterfahren hört der Bau nach dem laufenden Block auf und fragt die Datenbank danach nicht mehr', async (t) => {
  const { app, pool, ende } = await umgebung({}, { katalog: await katalogOrdner() })
  t.after(ende)
  const echt = pool.query
  t.after(() => { pool.query = echt })
  let bloecke = 0, zu = false, spaeter = 0
  pool.query = async function (sql, werte, ...r) {
    if (zu) spaeter++
    if (BLOCK.test(String(sql))) { bloecke++; await new Promise(w => setTimeout(w, 150)) }
    return echt.call(this, sql, werte, ...r)
  }
  await app.listen({ host: '127.0.0.1', port: 0 })
  for (let i = 0; i < 400 && !bloecke; i++) await new Promise(r => setTimeout(r, 10))
  await app.close(); zu = true
  await new Promise(r => setTimeout(r, 400))
  assert.equal(bloecke, 1, 'nur der laufende Block'); assert.equal(spaeter, 0, 'keine Abfrage nach dem Schließen')
})
