// Geräte, Orte und die eigene Auswahl stehen nicht in der Übersicht des Katalogs im Speicher (server/katalog/bestand.js): Eine
// Änderung daran wirkt sofort auf den Status der Übungen, liest den Katalog aber nicht neu. Eine Anpassung des Katalogs schon.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { adminCookie, anfrage, umgebung } from './hilfe.js'

const uebung = (nr, name, geraet) => ({
  id: 'UEB-00000' + nr, name, level: 2, technik: 2, seite: 'Beidseitig gleichzeitig', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer: ['brust'], sekundaer: [], stabilisierend: [] }, umgebung: { geraet, keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: null, bank: null },
  ordnung: { grund_id: 'GRU-001', grunduebung: 'Testgruppe', bereich: 'Drücken', variante: 'V', liste: 'Auswahl', reihenfolge: nr }
})
async function katalog() {
  const ordner = await mkdtemp(join(tmpdir(), 'ks-katalog-'))
  await writeFile(join(ordner, 'Katalog.json'), JSON.stringify([uebung(1, 'Liegestütz', 'none'), uebung(2, 'Drücken Kurzhantel', 'kurzhanteln')]))
  await writeFile(join(ordner, 'Grunduebungen.json'), JSON.stringify({ version: '1.0', stand: '2026-12-20', grunduebungen: [{ id: 'GRU-001', name: 'Testgruppe', bereich: 'Drücken', varianten: [] }], archiv: [] }))
  await writeFile(join(ordner, 'Begriffe.json'), JSON.stringify({ muskel: { brust: 'Brust' }, geraet: { none: { name: 'Ohne Geräte' }, kurzhanteln: { name: 'Kurzhanteln' } }, nicht_auf_muskelkarte: [], verlauf: [] }))
  return ordner
}

test('Geräte und Orte ändern: Status sofort richtig, ohne den Katalog neu zu lesen', async (t) => {
  const { app, pool, ende } = await umgebung({}, { katalog: await katalog() })
  t.after(ende)
  const cookie = await adminCookie(app)
  const echt = pool.query
  t.after(() => { pool.query = echt })
  let gelesen = 0
  pool.query = function (sql, ...r) { if (/FROM katalog_uebung k\b[\s\S]*ORDER BY/.test(String(sql))) gelesen++; return echt.call(this, sql, ...r) }
  const ruf = async (m, p, daten) => { const r = await anfrage(app, m, '/api/v1' + p, { cookie, daten }); assert.ok(r.status < 300, `${m} ${p}: ${r.status} ${r.body}`); return r.json }
  const status = async () => Object.fromEntries((await ruf('GET', '/katalog/uebungen?status=alle')).uebungen.map(x => [x.id, x.status]))

  assert.deepEqual(await status(), { 'UEB-000001': 'verfuegbar', 'UEB-000002': 'nicht_verfuegbar' })
  const vorher = gelesen
  const ort = (await ruf('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
  const geraet = (await ruf('POST', '/geraete', { ort_id: ort, typ: 'kurzhanteln', name: 'Kurzhanteln' })).id
  assert.equal((await status())['UEB-000002'], 'nicht_gewaehlt')
  await ruf('PATCH', '/geraete/' + geraet, { gesperrt: true })
  assert.equal((await status())['UEB-000002'], 'nicht_verfuegbar')
  await ruf('PATCH', '/geraete/' + geraet, { gesperrt: false })
  assert.equal((await status())['UEB-000002'], 'nicht_gewaehlt')
  await ruf('PATCH', '/orte/' + ort, { name: 'Unten' })
  await ruf('DELETE', '/geraete/' + geraet)
  assert.equal((await status())['UEB-000002'], 'nicht_verfuegbar')
  await ruf('DELETE', '/orte/' + ort)
  await status()
  assert.equal(gelesen, vorher, 'Katalog nicht neu gelesen')

  await ruf('PUT', '/katalog/anpassungen/UEB-000001', { ausgeblendet: true })
  assert.equal((await status())['UEB-000001'], undefined, 'ausgeblendete Übung fehlt sofort')
  assert.equal(gelesen, vorher + 1, 'nach einer Anpassung einmal neu gelesen')
})
