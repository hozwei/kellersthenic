import { test } from 'node:test'
import assert from 'node:assert/strict'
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

test('Jeder benutzte Sprachschlüssel steht in de.json', () => {
  for (const [code, json, muster, praefixe] of [
    ['web/src', 'web/sprachen/de.json', ALLE, ['allgemein', 'anmelden', 'passwort', 'nav', 'start', 'konto', 'benutzer', 'sicherungen', 'status', 'uebungen', 'uebung', 'geraete', 'ort', 'bestand', 'bereich', 'katalog', 'training', 'einheit', 'vorlage', 'profil', 'messwert', 'abgleich', 'eigene', 'export', 'auswertung', 'pruefung', 'verbindungen']],
    ['server', 'server/sprachen/de.json', SERVER, ['fehler', 'anmeldung', 'passwort', 'benutzer', 'sicherung', 'oidc', 'ort', 'geraet', 'katalog', 'abgleich', 'eigene', 'export', 'verbindung']]
  ]) {
    const d = JSON.parse(readFileSync(join(wurzel, json), 'utf8'))
    const istSchluessel = (k) => praefixe.includes(k.split('.')[0]) && !/\.(js|jsx|json|sql|mjs)$/.test(k)
    const fehlt = new Set()
    for (const datei of dateien(join(wurzel, code), /\.(js|jsx)$/)) {
      for (const k of schluessel(readFileSync(datei, 'utf8'), istSchluessel, muster)) {
        if (k in d) continue
        // Präfix für zusammengesetzte Schlüssel (t('status.' + s)): mindestens ein Eintrag beginnt damit
        if (k.endsWith('.') || Object.keys(d).some(x => x.startsWith(k + '.'))) continue
        fehlt.add(k)
      }
    }
    assert.deepEqual([...fehlt], [], `${json}: fehlende Schlüssel`)
  }
})

test('Sprache der Meldungen aus Accept-Language, sonst Deutsch', async () => {
  const { spracheAus, SPRACHEN } = await import('../server/sprache.js')
  assert.equal(spracheAus(undefined), 'de')
  assert.equal(spracheAus('de-AT,de;q=0.9'), 'de')
  assert.equal(spracheAus('xx-YY, de;q=0.5'), 'de')
  if (!SPRACHEN.fr) assert.equal(spracheAus('fr-FR'), 'de', 'ohne Datei Deutsch')
})
