import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lesen, EinstellungsFehler } from '../server/einstellungen.js'

test('KS_URL ist Pflicht und ohne Pfad', () => {
  assert.throws(() => lesen({}), EinstellungsFehler)
  assert.throws(() => lesen({ KS_URL: 'ftp://x' }), /https/)
  assert.throws(() => lesen({ KS_URL: 'https://x.de/sport' }), /ohne Pfad/)
  const e = lesen({ KS_URL: 'https://sport.example.org/' })
  assert.equal(e.url, 'https://sport.example.org')
  assert.equal(e.sicher, true)
  assert.equal(e.sicherung.anzahl, 14)
  assert.equal(e.oidc, null)
})

test('Zahlen und Uhrzeit werden geprüft', () => {
  assert.throws(() => lesen({ KS_URL: 'https://a.de', KS_DB_PORT: 'abc' }), /KS_DB_PORT/)
  assert.throws(() => lesen({ KS_URL: 'https://a.de', KS_SICHERUNG_UHRZEIT: '25:00' }), /HH:MM/)
  assert.throws(() => lesen({ KS_URL: 'https://a.de', KS_SICHERUNG_ANZAHL: '0' }), /ANZAHL/)
})

test('Proxy nur, wenn angegeben', () => {
  assert.deepEqual(lesen({ KS_URL: 'https://a.de' }).proxy, [])
  assert.deepEqual(lesen({ KS_URL: 'https://a.de', KS_PROXY: '192.168.1.20, 10.0.0.0/8' }).proxy, ['192.168.1.20', '10.0.0.0/8'])
  assert.throws(() => lesen({ KS_URL: 'https://a.de', KS_PROXY: 'alle' }), /KS_PROXY/)
})

test('OIDC braucht alle Angaben', () => {
  assert.throws(() => lesen({ KS_URL: 'https://a.de', KS_OIDC_AUSSTELLER: 'https://cloud.example' }), /KS_OIDC_CLIENT_ID.*KS_OIDC_GRUPPE.*SECRET/)
  const e = lesen({ KS_URL: 'https://a.de', KS_OIDC_AUSSTELLER: 'https://c', KS_OIDC_CLIENT_ID: 'id', KS_OIDC_CLIENT_SECRET: 's', KS_OIDC_GRUPPE: 'sport' })
  assert.equal(e.oidc.gruppenClaim, 'groups')
  assert.equal(e.oidc.name, 'Nextcloud')
})

test('Secret-Datei ohne Leserecht: Abbruch mit der UID des Dienstes', { skip: process.getuid?.() === 0 && 'als root ist jede Datei lesbar' }, async (t) => {
  const ordner = await mkdtemp(join(tmpdir(), 'ks-geheim-')), datei = join(ordner, 'db_passwort')
  t.after(() => rm(ordner, { recursive: true, force: true }))
  await writeFile(datei, 'geheim\n')
  assert.equal(lesen({ KS_URL: 'https://a.de', KS_DB_PASSWORT_DATEI: datei }).db.password, 'geheim')
  await chmod(datei, 0o000)
  assert.throws(() => lesen({ KS_URL: 'https://a.de', KS_DB_PASSWORT_DATEI: datei }), (err) => err instanceof EinstellungsFehler
    && err.message.includes(`nicht lesbar (EACCES; der Dienst läuft als UID ${process.getuid()}`))
})
