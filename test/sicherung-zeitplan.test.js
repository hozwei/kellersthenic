import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, utimes, writeFile, chmod, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { umgebung } from './hilfe.js'
import * as sicherung from '../server/sicherung.js'

const bis = async (fn, was) => { for (let i = 0; i < 2000; i++) { if (await fn()) return; await new Promise(r => setImmediate(r)); await new Promise(r => { const h = setInterval(() => { clearInterval(h); r() }, 5) }) } throw new Error('Zeit um: ' + was) }

test('Zeitplan holt eine verpasste Sicherung nach und versucht es nach einem Fehler jede Stunde', async (t) => {
  const u = await umgebung({ KS_SICHERUNG_UHRZEIT: '03:15' })
  t.after(() => u.ende())
  const e = u.e, log = [], l = { info: x => log.push('info ' + x), error: x => log.push('error ' + x) }
  const da = async () => (await readdir(e.sicherung.ordner)).filter(n => n.startsWith('sicherung-')).length
  const start = new Date(2026, 11, 22, 8, 0, 0) // Rechner war um 03:15 aus, Start um 08:00
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: start })
  t.after(() => mock.timers.reset())
  // die letzte Sicherung ist vom Vortag
  const alt = join(e.sicherung.ordner, 'sicherung-20261221-031500.dump')
  await writeFile(alt, 'x'); const d = new Date(2026, 11, 21, 3, 15); await utimes(alt, d, d)
  const stopp = sicherung.zeitplan(e, u.pool, l)
  await new Promise(r => setImmediate(r)); await bis(async () => { mock.timers.tick(60_000); return log.length }, 'Nachholen')
  await bis(async () => log.some(x => x.startsWith('info Aufbewahrung')), 'Aufbewahrung')
  assert.equal(await da(), 2, 'verpasste Sicherung nachgeholt')
  assert.ok(Date.now() - start.getTime() < 2 * 3600_000, 'bald nach dem Start, nicht erst am nächsten Tag')
  stopp()
})

test('Nach einem Fehlschlag versucht es der Zeitplan nach einer Stunde wieder', async (t) => {
  const u = await umgebung({ KS_SICHERUNG_UHRZEIT: '03:15' })
  t.after(() => u.ende())
  const e = { ...u.e, sicherung: { ...u.e.sicherung, pgBin: '/gibt/es/nicht' } }, log = [], l = { info: x => log.push([Date.now(), 'info ' + x]), error: x => log.push([Date.now(), 'error ' + x]) }
  const start = new Date(2026, 11, 23, 3, 10, 0) // gleich ist die Uhrzeit fällig, die von gestern liegt vor
  await mkdir(e.sicherung.ordner, { recursive: true })
  const gestern = join(e.sicherung.ordner, 'sicherung-20261222-031500.dump')
  await writeFile(gestern, 'x'); const d = new Date(2026, 11, 22, 3, 15); await utimes(gestern, d, d)
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: start })
  t.after(() => mock.timers.reset())
  const stopp = sicherung.zeitplan(e, u.pool, l)
  const ticken = (was, was2) => bis(async () => { mock.timers.tick(30_000); return log.some(x => x[1].startsWith(was)) }, was2)
  await ticken('error', 'Fehlschlag')
  const f = log.find(x => x[1].startsWith('error'))
  assert.match(f[1], /Sicherung fehlgeschlagen/)
  assert.ok(f[0] - start.getTime() < 15 * 60_000, 'erster Versuch zur Uhrzeit: ' + (f[0] - start.getTime()) / 60_000 + ' min')
  e.sicherung.pgBin = u.e.sicherung.pgBin // Ursache behoben (Platz wieder frei …)
  await ticken('info Sicherung geschrieben', 'neuer Versuch')
  const g = log.find(x => x[1].startsWith('info Sicherung geschrieben'))
  const min = (g[0] - f[0]) / 60_000
  assert.ok(min >= 55 && min < 180, 'nach rund einer Stunde, nicht erst am nächsten Tag: ' + min + ' min')
  stopp()
})
