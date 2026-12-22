// Jeder Grund, Hinweis und jede Eignung, die der Coach nennt, hat einen Text in der App (die Regeln kennen nur Schlüssel).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const wurzel = fileURLToPath(new URL('../', import.meta.url))
const d = JSON.parse(readFileSync(join(wurzel, 'web/sprachen/de.json'), 'utf8'))
const quelle = readdirSync(join(wurzel, 'gemeinsam/coach')).filter(n => n.endsWith('.js')).map(n => readFileSync(join(wurzel, 'gemeinsam/coach', n), 'utf8')).join('\n')

test('Zusammengesetzte Schlüssel: Grund je Art des Hauptbausteins, Eignung je Sperrgrund', () => {
  // coach.blockgrund.<art>[_<ursache>]: alle Arten, die ein Baustein haben kann (Blatt „Warum diese Einheit?“)
  const arten = new Set([...quelle.matchAll(/\bart: '(vertraut|kennenlernen|bekannt|wieder|leichter|leichtere_stufe|rueckkehr)'/g)].map(m => m[1]))
  assert.ok(arten.size >= 4, [...arten].join())
  assert.deepEqual([...arten].filter(a => !d['coach.blockgrund.' + a]), [])
  // einheiten.eignung.<Grund>: alles, was geeignet() als Grund zurückgibt
  const gruende = new Set([...quelle.matchAll(/einheiten\.eignung\.([a-z_]+)'/g)].map(m => m[1]))
  assert.deepEqual([...gruende].filter(g => !d['einheiten.eignung.' + g]), [])
})

test('Platzhalter in den Texten des Coachs werden gefüllt: jeder Name kommt im Code als Wert vor', () => {
  const app = ['web/src/worte.js', 'web/src/heute.jsx', 'web/src/coach-plan.js'].map(n => readFileSync(join(wurzel, n), 'utf8')).join('\n')
  const fehlt = []
  for (const [k, text] of Object.entries(d)) if (/^coach\.(grund|hinweis)\./.test(k)) for (const [, name] of text.matchAll(/\{([a-z_]+)\}/g)) if (!new RegExp(`\\b${name}\\b`).test(quelle + app)) fehlt.push(k + ': ' + name)
  assert.deepEqual(fehlt, [])
})
