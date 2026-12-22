import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const wurzel = fileURLToPath(new URL('../', import.meta.url))
function dateien(ordner, endung) {
  return readdirSync(ordner).flatMap(n => { const p = join(ordner, n); return statSync(p).isDirectory() ? dateien(p, endung) : endung.test(n) ? [p] : [] })
}
// Schlüssel als Zeichenkette im Code: t('a.b'), Fehler(…, 'a.b'), auch in Bedingungen (t(x ? 'a.b' : 'a.c')).
// Im Server nur Fehlermeldungen und t(…): Protokollaktionen (z. B. 'benutzer.angelegt') sind keine Texte.
const ALLE = /'([a-z_]+(?:\.[a-z0-9_]*)+)'/g
const SERVER = /(?:Fehler\(\d+,\s*|\bt\(|fehler=)'?([a-z_]+(?:\.[a-z0-9_]*)+)'/g
function schluessel(text, bekannt, muster) { return [...text.matchAll(muster)].map(m => m[1]).filter(k => bekannt(k)) }

const SERVERTEXTE = JSON.parse(readFileSync(join(wurzel, 'server/sprachen/de.json'), 'utf8'))

test('Jeder benutzte Sprachschlüssel steht in de.json', () => {
  for (const [code, json, muster, praefixe] of [
    // Vorsilben wie in de.json; der gemeinsame Coach nennt Gründe und Hinweise nur als Schlüssel
    ...['web/src', 'gemeinsam'].map(ordner => [ordner, 'web/sprachen/de.json', ALLE, null]),
    ['server', 'server/sprachen/de.json', SERVER, ['fehler', 'anmeldung', 'passwort', 'benutzer', 'sicherung', 'oidc', 'ort', 'geraet', 'katalog', 'abgleich', 'eigene', 'export', 'verbindung']]
  ]) {
    const d = JSON.parse(readFileSync(join(wurzel, json), 'utf8'))
    const vorne = new Set(praefixe || Object.keys(d).map(k => k.split('.')[0]))
    const istSchluessel = (k) => vorne.has(k.split('.')[0]) && !/\.(js|jsx|json|sql|mjs)$/.test(k)
    const fehlt = new Set()
    for (const datei of dateien(join(wurzel, code), /\.(js|jsx)$/)) {
      for (const k of schluessel(readFileSync(datei, 'utf8'), istSchluessel, muster)) {
        // Einzahl und Mehrzahl: anzahl('x', n) nimmt x_1 oder x_n
        if (k in d || (k + '_1' in d && k + '_n' in d)) continue
        // Präfix für zusammengesetzte Schlüssel (t('status.' + s)): mindestens ein Eintrag beginnt damit
        if (Object.keys(d).some(x => x.startsWith(/[._]$/.test(k) ? k : k + '.'))) continue
        // Fehler des Servers, auf die die App eigens reagiert (e.schluessel === '…'), stehen in dessen Texten
        if (code === 'web/src' && k in SERVERTEXTE) continue
        fehlt.add(k)
      }
    }
    assert.deepEqual([...fehlt], [], `${json}: fehlende Schlüssel`)
  }
})

test('Texte mit Platzhaltern bekommen ihre Werte', () => {
  // Aufruf mit nur einem Argument, t('a.b'): Der Platzhalter stünde sonst als „{name}“ auf der Seite.
  const d = JSON.parse(readFileSync(join(wurzel, 'web/sprachen/de.json'), 'utf8')), ohne = []
  for (const datei of dateien(join(wurzel, 'web/src'), /\.(js|jsx)$/)) for (const [, arg] of readFileSync(datei, 'utf8').matchAll(/\bt\(((?:[^()',]|'[^']*')*)\)/g)) {
    for (const [, k] of arg.matchAll(/'([a-z_0-9]+(?:\.[a-z0-9_]+)+)'/g)) if (/\{\w+\}/.test(d[k] || '')) ohne.push(k)
  }
  assert.deepEqual(ohne, [])
})

test('Tag und Zahl im Satz: „heute“ ohne „am“, eins in der Einzahl', async () => {
  // „ks:sprachen“ erzeugt sonst web/bau.mjs beim Bündeln
  registerHooks({
    resolve: (n, k, weiter) => (n === 'ks:sprachen' ? { url: 'ks:sprachen', shortCircuit: true } : weiter(n, k)),
    load: (u, k, weiter) => (u === 'ks:sprachen' ? { format: 'module', source: `export default { de: ${readFileSync(join(wurzel, 'web/sprachen/de.json'), 'utf8')} }`, shortCircuit: true } : weiter(u, k))
  })
  const { t } = await import('../web/src/sprache.js'), { amTag, anzahl, heuteDatum } = await import('../web/src/worte.js')
  for (const k of ['messwert.erster', 'messwert.mehrere', 'fortschritt.tests_zuletzt', 'tests.zuletzt']) {
    assert.match(t(k, { wann: amTag(heuteDatum()) }), /[a-z] heute$/)
    assert.match(t(k, { wann: amTag('2025-12-01') }), / am 1\. Dezember 2025$/)
  }
  assert.match(anzahl('messwert.verborgen', 1), /^1 gespeicherter Eintrag ist /)
  assert.match(anzahl('abgleich.abmelden_frage', 1), /^1 Änderung ist /)
  assert.equal(anzahl('fortschritt.ohne_last', 1), '1 Satz')
  assert.match(anzahl('totp.eingerichtet_seit', 1, { datum: '1.12.2026' }), /Noch 1 Wiederherstellungscode\.$/)
})

test('Sprache der Meldungen aus Accept-Language, sonst Deutsch', async () => {
  const { spracheAus, SPRACHEN } = await import('../server/sprache.js')
  assert.equal(spracheAus(undefined), 'de')
  assert.equal(spracheAus('de-AT,de;q=0.9'), 'de')
  assert.equal(spracheAus('xx-YY, de;q=0.5'), 'de')
  if (!SPRACHEN.fr) assert.equal(spracheAus('fr-FR'), 'de', 'ohne Datei Deutsch')
})

test('Ein Tag im Satz: „heute“ steht nie hinter „am“, „vom“ oder „zum“', async () => {
  const de = JSON.parse(readFileSync(join(wurzel, 'web/sprachen/de.json'), 'utf8'))
  registerHooks({ resolve: (n, k, weiter) => (n === 'ks:sprachen' ? { url: n, shortCircuit: true } : weiter(n, k)),
    load: (u, k, weiter) => (u === 'ks:sprachen' ? { format: 'module', source: `export default ${JSON.stringify({ de })}`, shortCircuit: true } : weiter(u, k)) })
  const { t } = await import('../web/src/sprache.js'), { amTag, heuteDatum, tagMonat } = await import('../web/src/worte.js')
  assert.equal(t('messwert.erster', { wann: amTag(heuteDatum()) }), 'Erster Wert heute')
  assert.equal(t('messwert.mehrere', { wann: amTag('2020-03-03') }), 'Mehrere Werte am ' + tagMonat('2020-03-03'))
  // Diese Angaben können „heute“ oder „gestern“ heißen. Nie heute: amTag selbst, zuletzt_am (ab der dritten Woche), heute.zuletzt (davor steht heute.zuletzt_wort).
  const falsch = [], NIE_HEUTE = ['zeit.am', 'einheit.zuletzt_am', 'heute.zuletzt']
  for (const datei of dateien(join(wurzel, 'web/src'), /\.(js|jsx)$/)) for (const [, aufruf, werte] of readFileSync(datei, 'utf8').matchAll(/\bt\(([^{}]*?), \{([^{}]*)\}/g))
    for (const [, name] of werte.matchAll(/(\w+): (?:tagMonat|tagKurz|tagWort)\(/g)) for (const [, k] of aufruf.matchAll(/'([a-z0-9_.]+)'/g))
      if (new RegExp(`\\b(am|vom|zum) \\{${name}\\}`).test(de[k] || '') && !NIE_HEUTE.includes(k)) falsch.push(k)
  assert.deepEqual(falsch, [])
})
