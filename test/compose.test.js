// compose.yaml und Doku passen zusammen (ohne Docker prüfbar; den Start mit Docker prüft der Rauchtest der CI):
// Einrichtungsskript der Datenbank, Secret-Dateien in .gitignore, .dockerignore und im Schnellstart der READMEs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const lesen = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const compose = lesen('compose.yaml')

test('compose.yaml: Einrichtungsskript nimmt das Passwort aus POSTGRES_PASSWORD, nicht aus der Secret-Datei', () => {
  const anfang = compose.indexOf('  db_rolle:\n    content: |')
  assert.ok(anfang > 0, 'Skript db_rolle')
  const skript = compose.slice(anfang, compose.indexOf('\nsecrets:', anfang))
  // Es läuft als postgres (UID 70); die Secret-Datei gehört UID 1000 und ist für postgres nicht lesbar. Der Einstieg des
  // Image hat sie vorher als root gelesen und POSTGRES_PASSWORD gesetzt.
  assert.doesNotMatch(skript, /\/run\/secrets/)
  assert.match(skript, /-v pw="\$\$POSTGRES_PASSWORD"/)
  assert.match(skript, /if \[ -z "\$\$POSTGRES_PASSWORD" \]; then [^\n]*exit 1; fi/, 'ohne Passwort abbrechen statt PASSWORD \'\' (NULL)')
})

test('Secret-Dateien: nie im Repo oder im Image, alle nötigen im Schnellstart', () => {
  const alle = [...compose.matchAll(/^[ #]*file: \.\/([\w.-]+)$/gm)].map(m => m[1]).sort()
  assert.deepEqual(alle, ['db_passwort.txt', 'oidc_secret.txt', 'totp_schluessel.txt'])
  for (const d of alle) {
    assert.ok(lesen('.gitignore').split('\n').includes(d), `${d} fehlt in .gitignore`)
    assert.ok(lesen('.dockerignore').split('\n').includes(d), `${d} fehlt in .dockerignore`)
  }
  const noetig = [...compose.matchAll(/^ {4}file: \.\/([\w.-]+)$/gm)].map(m => m[1])
  assert.deepEqual(noetig.sort(), ['db_passwort.txt', 'totp_schluessel.txt'])
  for (const readme of ['README.md', 'README.en.md']) {
    const text = lesen(readme)
    for (const d of noetig) {
      assert.ok(text.includes(`openssl rand -base64 32 > ${d}`), `${readme}: ${d} wird im Schnellstart nicht angelegt`)
      assert.match(text, new RegExp(`chown 1000:1000 [^\\n]*${d.replace('.', '\\.')}`), `${readme}: ${d} gehört UID 1000`)
    }
  }
})
