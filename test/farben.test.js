// Hell oder dunkel fest wählen (web/src/farben.js): Die App tauscht nur die Bedingung im geladenen Stylesheet. Geprüft wird an einem
// nachgebauten Stylesheet, dass jede Dunkelregel geschaltet wird, andere Bedingungen bleiben und „Wie das Gerät“ alles zurückstellt;
// dazu, dass stil.css die dunklen Farben nur über diese eine Bedingung bekommt.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const speicher = new Map()
globalThis.localStorage = { getItem: k => speicher.get(k) ?? null, setItem: (k, v) => speicher.set(k, String(v)), removeItem: k => speicher.delete(k) }
const { farbenAnwenden, farbwahl, farbwahlSetzen } = await import('../web/src/farben.js')

const regel = (mediaText, cssRules = []) => ({ media: { mediaText }, cssRules })
const fenster = () => {
  const dunkel = regel('(prefers-color-scheme: dark)'), breit = regel('(min-width: 900px)'), beides = regel('(prefers-color-scheme:dark) and (min-width: 900px)')
  const fremd = { get cssRules() { throw Error('fremdes Stylesheet') } }
  return { dunkel, breit, beides, dokument: { styleSheets: [fremd, { cssRules: [{ style: {} }, dunkel, { cssRules: [breit, beides] }] }], documentElement: { style: {} } } }
}

test('Feste Wahl schaltet jede Dunkelregel, „Wie das Gerät“ stellt sie zurück', () => {
  const f = fenster(), lesen = () => [f.dunkel, f.breit, f.beides].map(r => r.media.mediaText)
  assert.equal(farbwahl(), 'geraet')
  assert.equal(farbenAnwenden(f.dokument), true, 'nur die Schreibweise ohne Leerzeichen wird angeglichen')
  assert.deepEqual(lesen(), ['(prefers-color-scheme: dark)', '(min-width: 900px)', '(prefers-color-scheme: dark) and (min-width: 900px)'])
  assert.equal(farbenAnwenden(f.dokument), false)
  farbwahlSetzen('dunkel')
  assert.equal(farbenAnwenden(f.dokument), true)
  assert.deepEqual(lesen(), ['(min-width: 0.01px)', '(min-width: 900px)', '(min-width: 0.01px) and (min-width: 900px)'])
  assert.equal(f.dokument.documentElement.style.colorScheme, 'dark')
  farbwahlSetzen('hell')
  farbenAnwenden(f.dokument)
  assert.deepEqual(lesen(), ['(min-width: 99999px)', '(min-width: 900px)', '(min-width: 99999px) and (min-width: 900px)'])
  assert.equal(f.dokument.documentElement.style.colorScheme, 'light')
  farbwahlSetzen('geraet')
  assert.equal(farbenAnwenden(f.dokument), true)
  assert.deepEqual(lesen(), ['(prefers-color-scheme: dark)', '(min-width: 900px)', '(prefers-color-scheme: dark) and (min-width: 900px)'])
  assert.equal(f.dokument.documentElement.style.colorScheme, '')
  assert.equal(speicher.size, 0, '„Wie das Gerät“ hinterlässt nichts')
})

test('Ein unbekannter Eintrag gilt als „Wie das Gerät“', () => {
  speicher.set('ks.farben', 'bunt')
  assert.equal(farbwahl(), 'geraet')
  speicher.clear()
})

test('stil.css bekommt die dunklen Farben nur über diese Bedingung', () => {
  const css = readFileSync(new URL('../web/stil.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const stellen = css.match(/prefers-color-scheme[^)]*\)/g) || []
  assert.ok(stellen.length >= 2)
  for (const s of stellen) assert.match(s, /^prefers-color-scheme:\s*dark\)$/)
  assert.doesNotMatch(css, /light-dark\(|0\.01px|99999px/)
})
