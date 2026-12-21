# Developing it further

[Overview](../../README.en.md) · [Installation](installation.md) · [Operations](operations.md) · [Administration](administration.md) · [User guide](user-guide.md) · [API](api.md) · Development

> **No issues and no pull requests.** This repo is a source to use and fork. Issues and pull requests are closed, contributions are not accepted, and nothing flows back from installations to the project. If you want to change something, fork the repo and continue it as your own project. This page explains how the code is structured and how to build and test it. The MIT License allows everything as long as the license notice is kept.

## Structure

| Location | Contents |
|---|---|
| `server/` | Server with [Fastify 5](https://fastify.dev/) on Node.js 26. `start.js` (start in the container), `app.js` (security headers, session, permissions per route, modules), `einstellungen.js` (all `KS_…`), `migration.js` and `migrationen/` (numbered SQL files), `sicherung.js`, `befehl.js` (commands in the container), `openapi.js` |
| `server/module/` | one module per area: `anmeldung`, `oidc`, `benutzer`, `system`, `geraete`, `katalog`, `abgleich`, `offline`, `coach`, `eigene`, `export`, `verbindung` |
| `server/katalog/` | Importing the bundled catalog at start, checksums, in-memory overview |
| `gemeinsam/` | Code that runs in the app **and** the server: the coach (`gemeinsam/coach/`) with load rules, progression, intervals and the reviewed catalog fields; equipment mapping (`geraete.js`); timer for hang and interval sequences (`timer.js`, timing and interruptions, tested in `test/timer.test.js`); evaluation and curves (`auswertung.js`) |
| `web/` | App with [Preact](https://preactjs.com/) and JSX, bundled with [esbuild](https://esbuild.github.io/) (`web/bau.mjs` → `web/dist/`), service worker for training without a network (`sw.js`), storage in IndexedDB (`src/speicher.js`) |
| `katalog/` | bundled exercise catalog: `Katalog.json` (all variants), `Grunduebungen.json`, `Begriffe.json` (muscles, equipment, complaints …), `Belege.json` (evidence for the technical review) |
| `fachkonzept/` | rules and test cases of the coach (load rules, catalog rules, test cases); the tests play through all cases |
| `modellbau/` | tools that generate and check the figures, equipment and animations of the 3D view ([3D models](#3d-models)) |
| `test/` | tests with `node:test` against real PostgreSQL 18; OIDC with a test provider in the same process |
| `werkzeuge/` | build the model package (`modelle-paket.mjs`), write OpenAPI (`openapi.mjs`), browser checks with Playwright (`*test.cjs`) |
| `docs/` | this documentation (`de/` is the leading version, `en/` follows) and `openapi.json` |
| `Dockerfile`, `compose.yaml` | Image (two stages, user `node`) and Compose file with PostgreSQL |
| `.github/workflows/` | `ci.yml`: tests, `npm audit`, CodeQL, native build for amd64 and arm64 through `plattform.yml` (reusable, a runner of its own per platform), merge into the index, scan with Trivy, test start with `compose.yaml` on both platforms, SBOM, signature with cosign; `nachts.yml`: scan of `latest`; `aufraeumen.yml`: on Sundays old, unreachable image versions in GHCR (as shipped only a dry run, see below) |

Guidelines of the code: few, widespread dependencies; whatever Node.js can do itself, without a package; plain SQL over `pg` without an ORM; one language (JavaScript with JSDoc types) for server, app, coach and model building; all texts in language files. Identifiers in the code are German.

## Developing locally

Requirements: Node.js 26, PostgreSQL 18 (local or as a container), for the backup tests `pg_dump`, `pg_restore` and `psql` in version 18.

```sh
git clone https://github.com/<your-account>/kellersthenic && cd kellersthenic
npm ci
# Test database, e.g. as a container:
docker run -d --name ks-pg -e POSTGRES_PASSWORD=test -p 5432:5432 postgres:18-alpine
export KS_TEST_DB_HOST=127.0.0.1 KS_TEST_DB_PORT=5432 KS_TEST_DB_BENUTZER=postgres KS_TEST_DB_PASSWORT=test
npm test          # builds the app and runs all tests; each test file creates its own database and deletes it
npm run typen     # type check of the server (tsc over JSDoc)
```

Start the server locally (without the 3D view):

```sh
npm run web
KS_URL=http://localhost:8080 KS_DB_HOST=127.0.0.1 KS_DB_BENUTZER=postgres KS_DB_PASSWORT=test KS_DB_NAME=postgres \
KS_ADMIN_NAME=admin KS_SICHERUNG_ORDNER=/tmp/ks-sicherung npm start
```

With `http://`, cookies run without `Secure`; in the browser, the service worker and training without a network work only on `localhost` or with HTTPS.

## Changing the database

A change to the schema is a **new** file `server/migrationen/NNNN_name.sql` (next number). Every file runs in a transaction; the start makes a backup beforehand. Never change a file that has already been released: the start compares checksums and aborts if a file has changed. Tables with personal data carry the sync columns (`geaendert_am`, `geaendert_geraet`, `herkunft`, `aenderung_nr`, `geloescht_am`, `version`) and the trigger `abgleich_setzen`; new tables of the offline sync go into `TABELLEN` in `server/module/abgleich.js`.

## New route

Every route has a JSON schema for input and response and a permission in `config.recht` (`oeffentlich`, `angemeldet` as the default, `admin`, `verbindung`). With `schema.summary` and `schema.description` it appears described in the OpenAPI. Afterwards run `node werkzeuge/openapi.mjs`; a test checks that `docs/openapi.json` matches the code.

## Changing or adding exercises

The catalog is in `katalog/Katalog.json`: a list of variants with a fixed ID (`UEB-000123`, or `UEB-000123-A01` for variants). A variant has, among other things, name, type, level, side, muscles (`primaer`, `sekundaer`, terms from `Begriffe.json`), environment (equipment, place status basement and garden), phases with movement, breathing and tempo, dos and don'ts, levels, safety filters and the fields of the technical review (`belastung`, `dosierung`, `sicherheit.einsatz`, `vergleichsgruppe`).

- At start, the server imports the catalog. New and changed variants are taken over, admins' adjustments and hidden exercises stay; in case of overlap a conflict arises for the admin to resolve ([Administration](administration.md#catalog)).
- Never reassign IDs: histories, templates and adjustments hang on the ID.
- The coach automatically suggests only variants that have passed the review. A new variant without review fields counts as "not evaluated" and is preview only. The procedure is described in [How the exercises are reviewed](exercise-review.md).
- New equipment: type and functions in `gemeinsam/coach/geraete.js` (`TYPEN`, `FUNKTIONEN`) and the mapping of the catalog's equipment values.

## Coach

The coach is a rule set without randomness: `entscheide(eingabe)` in `gemeinsam/coach/planung.js` receives goals, sport days, sessions, tests, profile, catalog excerpt and available equipment and returns a suggestion with a reason. The same code runs in the server and in the app (without a network). The rules are in `gemeinsam/coach/belastungsregeln.json` (a copy of `fachkonzept/05_Belastungsregeln.json`; a test compares the two). `test/coach.test.js` plays through all test cases from `fachkonzept/`; whoever changes rules adds cases there.

## 3D models

The 3D view is a separate page under `/3d/` that the app embeds as a frame. Its files (figures, equipment, animations, muscle map) are too large for Git and come as a **model package**:

### Model package

- `modelle.lock` holds the name, SHA-256, size and address of the package `kellersthenic-modelle-<date>.tar` (attachment of a GitHub release).
- The image build downloads it with `web/modelle-holen.mjs`, checks checksum and size and aborts on any deviation. Without an address the image is built without the 3D view; everything else works.
- In your fork: either keep using our package (the address in `modelle.lock` stays) or build one of your own.

### Building your own models

`modellbau/` contains the tools (Node.js with three.js). They download the basics from their sources (figures from the MakeHuman resources, bone and muscle templates according to `modellbau/atlas-quellen.json`, all with checksums), build figures, equipment and animations as glTF/GLB, check movements for penetrations and deformations and produce the web version:

```sh
cd modellbau && npm install
npm run grunddaten && npm run atlas && npm run figuren && npm run geraete   # basics and equipment
npm run web -- <target>                                                   # web version
node ../werkzeuge/modelle-paket.mjs <target> <output> --uebungen=<uebungen.js> --katalog=../katalog/Katalog.json --url=<address>
```

`modelle-paket.mjs` writes the package and a new `modelle.lock`. Licenses of the templates: [NENNUNGEN.md](../../NENNUNGEN.md); anyone who passes on models names the authors too.

## Browser checks

`werkzeuge/*test.cjs` check the app with Playwright in Chromium: sign-in, training without a network, coach, custom exercises and export, 3D view with breathing, interface in three window sizes, form grids in four window sizes (`rastertest.cjs`), contrast in light and dark mode per WCAG (`kontrasttest.cjs`), connections, grip training with timer (`grifftest.cjs`, with a controlled clock via `page.clock`), own sessions (`einheitentest.cjs`: versions, use today, swap, skip, hide, repeat, second device), coach in daily use (`alltagtest.cjs`), tests and test cards (`testkartentest.cjs`), progress and measurements (`fortschritttest.cjs`), licenses and credits (`lizenzentest.cjs`), sync (`abgleichtest.cjs`) and security (`sicherheittest.cjs`). Run with the server running, e.g. `node werkzeuge/offlinetest.cjs`; the address is in the header of each file. For the 3D view, Chromium needs WebGL 2 (much faster with a graphics card).

## Building your own image

In your fork, the CI (`.github/workflows/ci.yml`) builds the image to `ghcr.io/<your-account>/kellersthenic` on every push to `main` and on tags `vX.Y.Z` (also pre-releases such as `v1.5.0-rc.1`), scans it, starts it once with `compose.yaml`, signs it and only then sets the tags. Locally:

```sh
docker build -t kellersthenic:dev .
```

The version number is only in `package.json`; `server/version.js` reads it from there. A new version:

1. `npm version 1.4.2 --no-git-tag-version` raises the version in `package.json` and `package-lock.json`.
2. Run `node werkzeuge/openapi.mjs` (the version is also in `docs/openapi.json`; a test compares both).
3. Commit to `main`, then set the tag `v1.4.2` and push it.

**Old versions in GHCR:** Every push to `main` stores new, untagged manifests (platforms, signatures, provenance records). "Delete untagged" would destroy the signatures and platforms of tagged versions. `werkzeuge/ghcr-aufraeumen.mjs` (workflow `aufraeumen.yml`, on Sundays) therefore keeps everything that is reachable from a tag, a version younger than 14 days or a signature belonging to one, and removes only the rest, at most 500 per run. It aborts without deleting if a kept manifest cannot be read, if `latest` or a version is missing, or if more than 90 % would be removed. As shipped it is a dry run with a report; it runs for real only with the repository variable `GHCR_AUFRAEUMEN=loeschen` or when started by hand with "loeschen". Afterwards it checks every version (both platforms, signatures). If GitHub answers 403 when deleting, the repository needs the Admin role in the package settings.

If the tag does not match the version in `package.json`, the CI aborts before the build. Only the highest version without a suffix gets `latest`; a later tag of an older series (e.g. `v1.3.9` after `v1.4.2`) sets only `1.3.9` and `1.3`.

## Adding a language

See [Add a language](add-a-language.md).
