# Developing it further

[Overview](../../README.en.md) · [Installation](installation.md) · [Operations](operations.md) · [Administration](administration.md) · [User guide](user-guide.md) · [API](api.md) · Development

> **No issues and no pull requests.** This repo is a source to use and fork. Issues and pull requests are closed, contributions are not accepted, and nothing flows back from installations to the project. If you want to change something, fork the repo and continue it as your own project. This page explains how the code is structured and how to build and test it. The MIT License allows everything as long as the license notice is kept.

## Structure

| Location | Contents |
|---|---|
| `server/` | Server with [Fastify 5](https://fastify.dev/) on Node.js 26. `start.js` (start in the container), `app.js` (security headers, session, permissions per route, modules), `einstellungen.js` (all `KS_…`), `migration.js` and `migrationen/` (numbered SQL files), `sicherung.js`, `aufbewahrung.js` (cleans up at night), `anmeldeschutz.js`, `passwort.js`, `totp.js`, `packen.js`, `befehl.js` (commands in the container), `openapi.js` |
| `server/module/` | one module per area: `anmeldung`, `sitzung`, `oidc`, `benutzer`, `system`, `geraete`, `katalog`, `abgleich`, `offline`, `coach`, `eigene`, `export`, `verbindung` |
| `server/katalog/` | Importing the bundled catalog at start, checksums, in-memory overview |
| `gemeinsam/` | Code that runs in the app **and** the server or should be testable without the interface: the coach ([section below](#coach)); the course of a session (`ablauf.js`: which set is next, when the rest ends), custom sessions (`einheiten.js`), work done (`umfang.js`), setup before the first set (`aufbau.js`), search and filters of the exercise list (`suche.js`, `uebungsliste.js`), timer for hang and interval sequences (`timer.js`), evaluation and curves (`auswertung.js`) |
| `web/` | App with [Preact](https://preactjs.com/) and JSX, bundled with [esbuild](https://esbuild.github.io/) (`web/bau.mjs` → `web/dist/`), styles in `stil.css`, service worker for training without a network (`sw.js`), texts in `sprachen/` ([structure of the app](#structure-of-the-app)) |
| `katalog/` | bundled exercise catalog: `Katalog.json` (all variants), `Grunduebungen.json`, `Begriffe.json` (muscles, equipment, complaints …), `Belege.json` (evidence for the technical review) |
| `fachkonzept/` | rules and test cases of the coach (load rules, catalog rules, test cases); the tests play through all cases |
| `modellbau/` | tools that generate and check the figures, equipment and animations of the 3D view ([3D models](#3d-models)) |
| `test/` | tests with `node:test` against real PostgreSQL 18; OIDC with a test provider in the same process |
| `werkzeuge/` | browser checks with Playwright (`*test.cjs`), pictures of the README (`readme-bilder.cjs`, `bilder-verkleinern.py`), model package (`modelle-paket.mjs`, `dienst-3d.mjs`), OpenAPI (`openapi.mjs`), generated parts of the documentation (`doku-erzeugen.mjs`), icons and colours of the app (`symbole.py`, `bereichsfarben.py`), image digests (`basis-digests.mjs`), cleanup in GHCR (`ghcr-aufraeumen.mjs`) |
| `docs/` | this documentation (`de/` is the leading version, `en/` follows), pictures for the README (`bilder/`) and `openapi.json` |
| `Dockerfile`, `compose.yaml` | Image (two stages, user `node`) and Compose file with PostgreSQL |
| `.github/workflows/` | `ci.yml`: tests, `npm audit`, CodeQL, native build for amd64 and arm64 through `plattform.yml` (reusable, a runner of its own per platform), merge into the index, scan with Trivy, test start with `compose.yaml` on both platforms, SBOM, signature with cosign; `nachts.yml`: scan of `latest`; `aufraeumen.yml`: on Sundays old, unreachable image versions in GHCR (as shipped only a dry run, see below) |

Guidelines of the code: few, widespread dependencies; whatever Node.js can do itself, without a package; plain SQL over `pg` without an ORM; one language (JavaScript with JSDoc types) for server, app, coach and model building; all texts in language files. Identifiers in the code are German.

## Structure of the app

The app always writes to the device first and syncs afterwards; every page shows what is on the device. In `web/src/`:

| Files | Purpose |
|---|---|
| `main.jsx` | sign-in, the five areas and their subpages (addresses with `#`) |
| `seite.jsx`, `teile.jsx` | building blocks: header, coloured stage, rows, sheets, main button, message with "undo" |
| `heute*.jsx`, `coach-plan.js`, `tagespruefung.js` | „Heute“ (today), suggestion in the server or on the device, check before the start |
| `einheit*.jsx`, `einheit-daten.js`, `timer.jsx`, `signale.js` | session in progress, clocks and tones |
| `training.jsx`, `vorlage.jsx`, `waehlen.jsx`, `entwurf.js` | calendar and history, custom sessions, choosing exercises, unsaved forms |
| `uebungen.jsx`, `uebungsfilter.jsx`, `uebung-teile.jsx`, `uebungsdaten.js`, `eigene.jsx` | catalog, exercise page with the 3D frame, custom exercises |
| `auswertung.jsx`, `kurven.jsx`, `koerper.jsx`, `test*.jsx` | progress, curves, body data, tests |
| `ziele.jsx`, `sporttage.jsx`, `profil.jsx`, `geraete.jsx`, `konto.jsx`, `mehr.jsx` | everything under „Mehr“ (more); administration in `verwaltung.jsx`, `katalog.jsx`, `verbindungen.jsx` |
| `speicher.js`, `tabellen.js`, `bestand.js`, `abgleich.js`, `offline.js`, `api.js`, `fassung.js` | storage in IndexedDB with an outbox, rows for display, sync, catalog and 3D without a network, new version of the app |

Design: one question or number per page on the stage, rows below it, at most one main button at the bottom. It is never greyed out; if something is missing, it is dashed (`aria-disabled`) and says what. Changes apply immediately and can be undone instead of asking beforehand.

## Developing locally

Requirements: Node.js 26, PostgreSQL 18 (local or as a container), for the backup tests `pg_dump`, `pg_restore` and `psql` in version 18.

```sh
git clone https://github.com/<your-account>/kellersthenic && cd kellersthenic
npm ci
# Test database, e.g. as a container:
docker run -d --name ks-pg -e POSTGRES_PASSWORD=test -p 5432:5432 postgres:18-alpine
export KS_TEST_DB_HOST=127.0.0.1 KS_TEST_DB_PORT=5432 KS_TEST_DB_BENUTZER=postgres KS_TEST_DB_PASSWORT=test
npm test          # builds the app and runs all tests; each test file creates its own database and deletes it
npm run typen     # type check of server/ and gemeinsam/ (tsc over JSDoc)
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

Every route has a JSON schema for input and response and a permission in `config.recht` (`oeffentlich`, `angemeldet` as the default, `admin`, `verbindung`). The server compresses large responses (Brotli, otherwise gzip) only for routes with `config.packen: true`; responses containing a password, code, key or token never get it, because the length of a compressed response reveals something about its content (BREACH, `server/packen.js`). With `schema.summary` and `schema.description` it appears described in the OpenAPI. Afterwards run `node werkzeuge/openapi.mjs`; a test checks that `docs/openapi.json` matches the code.

## Changing or adding exercises

The catalog is in `katalog/Katalog.json`: a list of variants with a fixed ID (`UEB-000123`, or `UEB-000123-A01` for variants). A variant has, among other things, name, type, level, side, muscles (`primaer`, `sekundaer`, terms from `Begriffe.json`), environment (equipment, place status basement and garden), phases with movement, breathing and tempo, dos and don'ts, levels, safety filters and the fields of the technical review (`belastung`, `dosierung`, `sicherheit.einsatz`, `vergleichsgruppe`).

- At start, the server imports the catalog. New and changed variants are taken over, admins' adjustments and hidden exercises stay; in case of overlap a conflict arises for the admin to resolve ([Administration](administration.md#catalog)). It does not take over variants on the list `Ausgeschlossen` (excluded) or references to them; if they were already there, only their data for the history stays (`im_image` false).
- Never reassign IDs: histories, templates and adjustments hang on the ID.
- The coach automatically suggests only variants that have passed the review. A new variant without review fields counts as "not evaluated" and is preview only. The procedure is described in [How the exercises are reviewed](exercise-review.md).
- New equipment: type and functions in `gemeinsam/coach/geraete.js` (`TYPEN`, `FUNKTIONEN`) and the mapping of the catalog's equipment values.

## Coach

The coach is a rule set without randomness: `entscheide(eingabe)` in `gemeinsam/coach/planung.js` receives goals, sport days, sessions, tests, profile, catalog excerpt and available equipment and returns a suggestion with a reason. The same code runs in the server and in the app (without a network). Its parts: daily decision, load and recovery (`belastung.js`), movement patterns and structure of the session (`muster.js`, `aufbau.js`), target and next steps for each exercise (`vorgabe.js`, `entwicklung.js`), way to the target exercise (`zielweg.js`), sub-goals with the ways of the well-known skills (`unterziel.js`, `fertigkeiten.json`), tests (`tests.js`), equipment mapping (`geraete.js`) and the review fields of the catalog (`katalog.js`). The rules are in `gemeinsam/coach/belastungsregeln.json` (a copy of `fachkonzept/05_Belastungsregeln.json`; a test compares the two). `test/coach.test.js` plays through all test cases from `fachkonzept/`; whoever changes rules adds cases there.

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

`npm run uebungen` builds the seven example exercises. All others are listed with catalog ID, muscles, phases and view in `modellbau/freigaben.json`, their paths in `mobilitaet.mjs` and `posen.mjs`. Their finished exercise files are only in the model package; `appuebungen.mjs` inserts your own before `npm run web`.

`modelle-paket.mjs` writes the package and a new `modelle.lock`. Exercise files are stored only compressed (`.gz`); the server unpacks them for requests without gzip. Licenses of the templates: [NENNUNGEN.md](../../NENNUNGEN.md); anyone who passes on models names the authors too.

## Browser checks

`werkzeuge/*test.cjs` check the app with [Playwright](https://playwright.dev/) in Chromium and in WebKit, the engine of the iPhone: `ENGINE=webkit` or `ENGINE=chromium`. Each needs a fresh server with an empty database, `KS_ADMIN_NAME=chef`, `KS_ADMIN_PASSWORT=Start-Passwort-1` and the real catalog, some also the model package; the call is in the header of the file. Playwright is not one of the app's dependencies: install it with its browsers in a folder of its own and name that folder's `node_modules` in `NODE_PATH`.

```sh
NODE_PATH=<folder>/node_modules ENGINE=webkit node werkzeuge/coachtest.cjs http://127.0.0.1:8080 <result folder>/coachtest.json
```

| Check | Topic |
|---|---|
| `browsertest`, `uitest`, `listetest` | basic path from the first sign-in to the suggestion, interface with the 3D view in several window sizes, exercise list and filters |
| `coachtest`, `alltagtest`, `pruefungtest`, `testkartentest` | suggestion with and without a network, the coach in daily use, technical review and profile, tests |
| `einheitentest`, `grifftest` | custom sessions, grip training with a controlled clock (`page.clock`) |
| `offlinetest`, `abgleichtest` | training without a network, sync between two devices |
| `eigenetest`, `fortschritttest`, `lizenzentest` | custom exercises and export, progress and body data, licenses |
| `atmungtest` | breathing cues of the 3D view |
| `gestrichentest` | update that drops exercises: data created with an old version, afterwards no dropped exercise left in the app; starts both servers itself (call in the header of the file) |
| `kontrasttest`, `rastertest` | contrast in light and dark mode per WCAG, grid and spacing |
| `sicherheittest`, `verbindungtest` | account and sign-in, connections to other apps |

The 3D view needs WebGL 2; without a graphics card it takes much longer. With one, `GPU=1` helps in Chromium.

**Pictures of the README:** `werkzeuge/readme-bilder.cjs` creates a sample account on a fresh server and takes the pictures with a fixed clock, `werkzeuge/bilder-verkleinern.py` puts them into `docs/bilder/` at a smaller size. After a visible change to the interface, run both and look at every picture.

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
