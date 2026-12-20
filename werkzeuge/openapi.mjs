// Schreibt die Beschreibung der Schnittstelle (OpenAPI 3.1) aus den Schemas der Routen, ohne Datenbank.
// Aufruf (in der Arbeitskopie oder im Repo): node werkzeuge/openapi.mjs [ziel]   (Vorgabe: docs/openapi.json)
// Dasselbe Dokument liefert der laufende Server unter /api/v1/openapi.json.
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lesen } from '../server/einstellungen.js'
import { bauen, VERSION } from '../server/app.js'
import { dokument } from '../server/openapi.js'

const wurzel = fileURLToPath(new URL('../', import.meta.url))
const ziel = resolve(process.argv[2] || join(wurzel, 'docs/openapi.json'))
// Platzhalter statt Datenbank: Beim Bauen fragt der Server nur die Geheimnisse für Cookies und TOTP-Schlüssel ab.
const pool = /** @type {any} */ ({ query: async () => ({ rows: [{ w: 'nur-fuer-die-doku' }], rowCount: 0 }), end: async () => {} })
const e = lesen({ KS_URL: 'https://sport.example.org', KS_DB_PASSWORT: 'x', KS_MODELLE_ORDNER: join(tmpdir(), 'ks-keine-modelle'), KS_SICHERUNG_ORDNER: tmpdir() })
const app = await bauen(e, pool, { logger: false })
await app.ready()
const doc = dokument(app.routen, VERSION)
await app.close()
mkdirSync(dirname(ziel), { recursive: true })
writeFileSync(ziel, JSON.stringify(doc, null, 2) + '\n')
console.log(`${ziel}: ${Object.keys(doc.paths).length} Pfade, Version ${VERSION}`)
