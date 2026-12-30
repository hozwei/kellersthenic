// Paket C (Abgleich L10): Seite „Lizenzen und Nennungen“. Der Leser für NENNUNGEN.md erkennt alle Tabellen und Abschnitte,
// die App bindet die Texte beim Bau ein (ohne Netz), und das Image hat die Dateien in der Baustufe.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { bloecke } from '../web/src/nennungen.js'

const wurzel = new URL('../', import.meta.url)
const lesen = (p) => readFile(new URL(p, wurzel), 'utf8')

test('Leser trennt Text an Kommentaren und lässt offene Kommentare bis zum Ende weg', () => {
  assert.deepEqual(bloecke('A<!-- zwei\nZeilen -->B\rC<!-- Rest'), [{ art: 'p', text: 'A B C' }])
  assert.deepEqual(bloecke('<!<!-- Hinweis -->--'), [{ art: 'p', text: '<! --' }])
})

test('NENNUNGEN.md: Abschnitte, Tabellen, keine Kommentare, keine Navigationszeile', async () => {
  const md = await lesen('NENNUNGEN.md')
  const b = bloecke(md)
  const h2 = b.filter(x => x.art === 'h2').map(x => x.text)
  assert.ok(h2.some(h => /3D-Figuren/.test(h)) && h2.some(h => /Schrift/.test(h)) && h2.some(h => /Abhängigkeiten/.test(h)), h2.join(' | '))
  const tabellen = b.filter(x => x.art === 'tabelle')
  assert.equal(tabellen.length, (md.match(/^\|---/gm) || []).length, 'jede Tabelle erkannt')
  for (const tab of tabellen) for (const z of tab.zeilen) assert.equal(z.length, tab.kopf.length, 'Zellen je Zeile wie im Kopf: ' + z.join(' | '))
  const alle = JSON.stringify(b)
  for (const muss of ['CC BY 4.0', 'SIL Open Font License 1.1', 'BodyParts3D', 'MakeHuman', 'Preact', 'qrcode-generator', 'SecLists', 'fastify'])
    assert.ok(alle.includes(muss), 'Nennung fehlt: ' + muss)
  assert.ok(!alle.includes('<!--') && !alle.includes('ABHAENGIGKEITEN'), 'Kommentare fallen weg')
  assert.ok(!b.some(x => x.art === 'p' && x.text.startsWith('[Übersicht]')), 'Navigationszeile fällt weg')
  // Abhängigkeiten: so viele Zeilen wie Pakete in der Liste
  const abh = tabellen.find(x => x.kopf[0] === 'Paket')
  assert.ok(abh && abh.zeilen.length > 50, 'Abhängigkeiten des Servers')
})

test('Leser: Trennzeile, Absätze über mehrere Zeilen, Überschriften, \\r\\n', () => {
  const b = bloecke('# T\r\n\r\n[Nav](README.md)\r\n\r\nEins\r\nzwei\r\n\r\n## A\r\n| x | y |\r\n|---|:---:|\r\n| 1 | 2 |\r\n<!-- k -->\r\n### B\r\nText')
  assert.deepEqual(b, [{ art: 'h1', text: 'T' }, { art: 'p', text: 'Eins zwei' }, { art: 'h2', text: 'A' },
    { art: 'tabelle', kopf: ['x', 'y'], zeilen: [['1', '2']] }, { art: 'h3', text: 'B' }, { art: 'p', text: 'Text' }])
})

test('App: Seite eingebunden, Texte im Bündel (ohne Netz), Baustufe des Image hat die Dateien', async () => {
  const main = await lesen('web/src/main.jsx')
  assert.match(main, /case 'lizenzen': .*<Lizenzen \/>/)
  assert.match(await lesen('web/src/mehr.jsx'), /href="#lizenzen"/)
  const de = JSON.parse(await lesen('web/sprachen/de.json'))
  for (const k of ['nav.lizenzen', 'lizenzen.bibliotheken', 'lizenzen.mit', 'lizenzen.ofl']) assert.ok(de[k], k)
  const app = (await readdir(new URL('web/dist/', wurzel))).find(n => /^app\.[0-9a-f]{12}\.js$/.test(n))
  assert.ok(app, 'npm test baut die App vorher')
  const js = await lesen('web/dist/' + app)
  for (const muss of ['Permission is hereby granted', 'SIL OPEN FONT LICENSE', 'BodyParts3D', 'Copyright (c) 2015-present Jason Miller', 'Copyright (c) 2009 Kazuhiko Arase']) assert.ok(js.includes(muss), 'im Bündel: ' + muss)
  const docker = await lesen('Dockerfile')
  const bau = docker.slice(0, docker.indexOf('AS laufzeit'))
  assert.ok(bau.indexOf('COPY LICENSE NENNUNGEN.md') > 0 && bau.indexOf('COPY LICENSE NENNUNGEN.md') < bau.indexOf('RUN node web/bau.mjs'), 'Baustufe kopiert die Dateien vor dem Bau')
})
