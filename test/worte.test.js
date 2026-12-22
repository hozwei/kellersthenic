// Tage und Umfang in Worten (web/src/worte.js) mit den deutschen Texten der App.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const texte = readFileSync(new URL('../web/sprachen/de.json', import.meta.url), 'utf8')
const r = await build({ entryPoints: [fileURLToPath(new URL('../web/src/worte.js', import.meta.url))], bundle: true, write: false, format: 'esm', logLevel: 'silent',
  plugins: [{ name: 'sprachen', setup(b) { b.onResolve({ filter: /^ks:sprachen$/ }, () => ({ path: 'de', namespace: 'x' })); b.onLoad({ filter: /.*/, namespace: 'x' }, () => ({ contents: `export default { de: ${texte} }` })) } }] })
const W = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].contents).toString('base64'))
// Ab Mittag gerechnet: stimmt auch nach einer Zeitumstellung
const tag = (n) => W.tagVon(new Date().setHours(12, 0, 0, 0) + n * 86400000)

test('Ein Tag im Satz: „heute“, „gestern“, sonst mit „am“', () => {
  assert.equal(W.amTagWort(tag(0)), 'heute'); assert.equal(W.amTagWort(tag(-1)), 'gestern')
  assert.match(W.amTagWort(tag(-4)), /^am \S+, \d\d\.\d\d\.$/)
})
test('Hänge in Einzahl und Mehrzahl', () => {
  assert.equal(W.sollText({ saetze: 2, dauer_s: 5, intervall: { haenge: 1, entlastung_s: 0 }, seitenweise: true }), '2 Sätze · 1 Hang von 5 s je Seite')
  assert.equal(W.sollText({ saetze: 2, dauer_s: 7, intervall: { haenge: 3, entlastung_s: 3 } }), '2 Sätze · 3 Hänge je 7 s')
})
