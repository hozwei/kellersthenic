import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skripteEinbetten } from './vorschau-skripte.mjs'

test('Vorschau bettet lokale Skripte ein und erhält die Kennung der Technik', () => {
  const vorlage = '<SCRIPT src="technik.js"></SCRIPT ><script src="a.js"></script>'
  const ergebnis = skripteEinbetten(vorlage, name => name === 'technik.js' ? 'start()' : 'text="</ScRipt >"')
  assert.equal(ergebnis, '<script id="technik">start()</SCRIPT ><script>text="<\\/ScRipt >"</script>')
  for (const html of ['<script src="a.js">', '<script src="a.js">text</script>', '<script src="ordner/a.js"></script>']) {
    assert.throws(() => skripteEinbetten(html, assert.fail), /Skriptverweis/)
  }
})
