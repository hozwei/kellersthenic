# Selbst weiterentwickeln

[Übersicht](../../README.md) · [Installation](installation.md) · [Betrieb](betrieb.md) · [Administration](administration.md) · [Handbuch](handbuch.md) · [Schnittstelle](schnittstelle.md) · Entwickeln

> **Keine Issues und keine Pull Requests.** Dieses Repo ist eine Quelle zum Nutzen und Forken. Issues und Pull Requests sind geschlossen, Beiträge werden nicht übernommen, und es gibt keine Rückgabe aus Installationen an das Projekt. Wer etwas ändern will, forkt das Repo und führt es als eigenes Projekt weiter. Diese Seite erklärt, wie der Code aufgebaut ist und wie du ihn baust und prüfst. Die MIT-Lizenz erlaubt alles, solange der Lizenzhinweis erhalten bleibt.

## Aufbau

| Ort | Inhalt |
|---|---|
| `server/` | Server mit [Fastify 5](https://fastify.dev/) auf Node.js 26. `start.js` (Start im Container), `app.js` (Sicherheitskopfzeilen, Sitzung, Rechte je Route, Module), `einstellungen.js` (alle `KS_…`), `migration.js` und `migrationen/` (nummerierte SQL-Dateien), `sicherung.js`, `befehl.js` (Befehle im Container), `openapi.js` |
| `server/module/` | ein Modul je Bereich: `anmeldung`, `oidc`, `benutzer`, `system`, `geraete`, `katalog`, `abgleich`, `offline`, `coach`, `eigene`, `export`, `verbindung` |
| `server/katalog/` | Einlesen des mitgelieferten Katalogs beim Start, Prüfsummen, Übersicht im Speicher |
| `gemeinsam/` | Code, der in App **und** Server läuft: der Coach (`gemeinsam/coach/`) mit Belastungsregeln, Entwicklung, Abständen und den geprüften Katalogfeldern; Gerätezuordnung (`geraete.js`); Timer für Halte- und Intervallfolgen (`timer.js`, Zeitrechnung und Unterbrechungen, getestet in `test/timer.test.js`); Auswertung und Kurven (`auswertung.js`) |
| `web/` | App mit [Preact](https://preactjs.com/) und JSX, gebündelt mit [esbuild](https://esbuild.github.io/) (`web/bau.mjs` → `web/dist/`), Service Worker für das Training ohne Netz (`sw.js`), Speicher in IndexedDB (`src/speicher.js`) |
| `katalog/` | mitgelieferter Übungskatalog: `Katalog.json` (alle Ausführungen), `Grunduebungen.json`, `Begriffe.json` (Muskeln, Geräte, Beschwerden …), `Belege.json` (Belege der fachlichen Prüfung) |
| `fachkonzept/` | Regeln und Prüffälle des Coachs (Belastungsregeln, Katalogregeln, Prüffälle); die Tests spielen alle Fälle durch |
| `modellbau/` | Werkzeuge, die Figuren, Geräte und Animationen der 3D-Ansicht erzeugen und prüfen ([3D-Modelle](#3d-modelle)) |
| `test/` | Tests mit `node:test` gegen echtes PostgreSQL 18; OIDC mit einem Test-Anbieter im selben Prozess |
| `werkzeuge/` | Modell-Paket bauen (`modelle-paket.mjs`), OpenAPI schreiben (`openapi.mjs`), Browserprüfungen mit Playwright (`*test.cjs`) |
| `docs/` | diese Doku (`de/` führend, `en/` nachgezogen) und `openapi.json` |
| `Dockerfile`, `compose.yaml` | Image (zwei Stufen, Benutzer `node`) und Compose-Datei mit PostgreSQL |
| `.github/workflows/` | `ci.yml`: Tests, `npm audit`, CodeQL, nativer Bau für amd64 und arm64 über `plattform.yml` (wiederverwendbar, eigene Runner je Plattform), Zusammenführen zum Index, Scan mit Trivy, Probestart mit `compose.yaml` auf beiden Plattformen, SBOM, Signatur mit cosign; `nachts.yml`: Scan von `latest`; `aufraeumen.yml`: sonntags alte, unerreichbare Image-Fassungen in GHCR (ab Werk nur Trockenlauf, siehe unten) |

Leitlinien des Codes: wenige, verbreitete Abhängigkeiten; was Node.js selbst kann, ohne Paket; reines SQL über `pg` ohne ORM; eine Sprache (JavaScript mit JSDoc-Typen) für Server, App, Coach und Modellbau; alle Texte in Sprachdateien. Bezeichner im Code sind deutsch.

## Lokal entwickeln

Voraussetzungen: Node.js 26, PostgreSQL 18 (lokal oder als Container), für die Sicherungstests `pg_dump`, `pg_restore` und `psql` in Version 18.

```sh
git clone https://github.com/<dein-konto>/kellersthenic && cd kellersthenic
npm ci
# Testdatenbank, z. B. als Container:
docker run -d --name ks-pg -e POSTGRES_PASSWORD=test -p 5432:5432 postgres:18-alpine
export KS_TEST_DB_HOST=127.0.0.1 KS_TEST_DB_PORT=5432 KS_TEST_DB_BENUTZER=postgres KS_TEST_DB_PASSWORT=test
npm test          # baut die App und führt alle Tests aus; jede Testdatei legt eine eigene Datenbank an und löscht sie
npm run typen     # Typprüfung des Servers (tsc über JSDoc)
```

Server lokal starten (ohne 3D-Ansicht):

```sh
npm run web
KS_URL=http://localhost:8080 KS_DB_HOST=127.0.0.1 KS_DB_BENUTZER=postgres KS_DB_PASSWORT=test KS_DB_NAME=postgres \
KS_ADMIN_NAME=admin KS_SICHERUNG_ORDNER=/tmp/ks-sicherung npm start
```

Mit `http://` laufen Cookies ohne `Secure`; Service Worker und Training ohne Netz gehen im Browser nur unter `localhost` oder mit HTTPS.

## Datenbank ändern

Eine Änderung am Schema ist eine **neue** Datei `server/migrationen/NNNN_name.sql` (nächste Nummer). Jede Datei läuft in einer Transaktion; der Start sichert vorher. Eine schon veröffentlichte Datei nie ändern: Der Start vergleicht Prüfsummen und bricht bei einer geänderten Datei ab. Tabellen mit persönlichen Daten tragen die Spalten des Abgleichs (`geaendert_am`, `geaendert_geraet`, `herkunft`, `aenderung_nr`, `geloescht_am`, `version`) und den Auslöser `abgleich_setzen`; neue Tabellen des Offline-Abgleichs kommen in `TABELLEN` in `server/module/abgleich.js`.

## Neue Route

Jede Route hat ein JSON-Schema für Eingaben und Antwort und ein Recht in `config.recht` (`oeffentlich`, `angemeldet` als Vorgabe, `admin`, `verbindung`). Mit `schema.summary` und `schema.description` erscheint sie beschrieben in der OpenAPI. Danach `node werkzeuge/openapi.mjs` ausführen; ein Test prüft, dass `docs/openapi.json` zum Code passt.

## Übungen ändern oder ergänzen

Der Katalog liegt in `katalog/Katalog.json`: eine Liste von Ausführungen mit fester ID (`UEB-000123` bzw. `UEB-000123-A01` für Varianten). Eine Ausführung hat unter anderem Name, Art, Niveau, Seite, Muskeln (`primaer`, `sekundaer`, Begriffe aus `Begriffe.json`), Umgebung (Gerät, Ortsstatus Keller und Garten), Phasen mit Bewegung, Atmung und Tempo, Dos und Don'ts, Stufen, Sicherheitsfilter und die Felder der fachlichen Prüfung (`belastung`, `dosierung`, `sicherheit.einsatz`, `vergleichsgruppe`).

- Beim Start liest der Server den Katalog ein. Neue und geänderte Ausführungen werden übernommen, Anpassungen und Ausblendungen der Admins bleiben; bei Überschneidungen entsteht ein Konflikt zur Wahl ([Administration](administration.md#katalog)).
- IDs nie neu vergeben: Verläufe, Vorlagen und Anpassungen hängen an der ID.
- Der Coach schlägt nur Ausführungen mit bestandener Prüfung automatisch vor. Eine neue Ausführung ohne Prüffelder gilt als „nicht bewertet“ und ist nur Vorschau. Das Verfahren steht in [Wie die Übungen geprüft sind](fachliche-pruefung.md).
- Neue Geräte: Art und Funktionen in `gemeinsam/coach/geraete.js` (`TYPEN`, `FUNKTIONEN`) und die Zuordnung der Gerätewerte des Katalogs.

## Coach

Der Coach ist ein Regelwerk ohne Zufall: `entscheide(eingabe)` in `gemeinsam/coach/planung.js` bekommt Ziele, Sporttage, Einheiten, Tests, Profil, Katalogausschnitt und verfügbare Geräte und liefert einen Vorschlag mit Grund. Derselbe Code läuft im Server und in der App (ohne Netz). Die Regeln stehen in `gemeinsam/coach/belastungsregeln.json` (Kopie von `fachkonzept/05_Belastungsregeln.json`; ein Test vergleicht beide). `test/coach.test.js` spielt alle Prüffälle aus `fachkonzept/` durch; wer Regeln ändert, ergänzt dort Fälle.

## 3D-Modelle

Die 3D-Ansicht ist eine eigene Seite unter `/3d/`, die die App als Rahmen einbettet. Ihre Dateien (Figuren, Geräte, Animationen, Muskelkarte) sind zu groß für Git und kommen als **Modell-Paket**:

### Modell-Paket

- `modelle.lock` hält Name, SHA-256, Größe und Adresse des Pakets `kellersthenic-modelle-<datum>.tar` (Anhang eines GitHub-Release).
- Der Bau des Image lädt es mit `web/modelle-holen.mjs`, prüft Prüfsumme und Größe und bricht bei Abweichung ab. Ohne Adresse entsteht das Image ohne 3D-Ansicht; alles andere geht.
- In deinem Fork: entweder unser Paket weiter nutzen (Adresse in `modelle.lock` bleibt) oder ein eigenes bauen.

### Eigene Modelle bauen

`modellbau/` enthält die Werkzeuge (Node.js mit three.js). Sie laden die Grundlagen aus ihren Quellen (Figuren aus den MakeHuman-Ressourcen, Knochen- und Muskelvorlagen laut `modellbau/atlas-quellen.json`, alle mit Prüfsumme), bauen Figuren, Geräte und Animationen als glTF/GLB, prüfen Bewegungen auf Durchdringungen und Verformungen und erzeugen die Webfassung:

```sh
cd modellbau && npm install
npm run grunddaten && npm run atlas && npm run figuren && npm run geraete   # Grundlagen und Geräte
npm run web -- <ziel>                                                     # Webfassung
node ../werkzeuge/modelle-paket.mjs <ziel> <ausgabe> --uebungen=<uebungen.js> --katalog=../katalog/Katalog.json --url=<adresse>
```

`modelle-paket.mjs` schreibt das Paket und eine neue `modelle.lock`. Lizenzen der Vorlagen: [NENNUNGEN.md](../../NENNUNGEN.md); wer Modelle weitergibt, nennt die Urheber mit.

## Browserprüfungen

`werkzeuge/*test.cjs` prüfen die App mit Playwright in Chromium: Anmeldung, Training ohne Netz, Coach, eigene Übungen und Export, 3D-Ansicht mit Atmung, Oberfläche in drei Fenstergrößen, Formularraster in vier Fenstergrößen (`rastertest.cjs`), Kontrast hell und dunkel nach WCAG (`kontrasttest.cjs`), Verbindungen, Grifftraining mit Timer (`grifftest.cjs`, mit gesteuerter Uhr über `page.clock`), eigene Einheiten (`einheitentest.cjs`: Fassungen, Heute verwenden, Tauschen, Auslassen, Ausblenden, Wiederholen, zweites Gerät), Coach im Alltag (`alltagtest.cjs`), Tests und Testkarten (`testkartentest.cjs`), Fortschritt und Messwerte (`fortschritttest.cjs`), Lizenzen und Nennungen (`lizenzentest.cjs`), Abgleich (`abgleichtest.cjs`) und Sicherheit (`sicherheittest.cjs`). Aufruf mit laufendem Server, z. B. `node werkzeuge/offlinetest.cjs`; die Adresse steht im Kopf jeder Datei. Für die 3D-Ansicht braucht Chromium WebGL 2 (mit Grafikkarte deutlich schneller).

## Eigenes Image bauen

In deinem Fork baut die CI (`.github/workflows/ci.yml`) bei jedem Push auf `main` und bei Tags `vX.Y.Z` (auch Vorabversionen wie `v1.5.0-rc.1`) das Image nach `ghcr.io/<dein-konto>/kellersthenic`, scannt es, startet es einmal mit `compose.yaml`, signiert es und setzt erst dann die Tags. Lokal:

```sh
docker build -t kellersthenic:dev .
```

Die Versionsnummer steht nur in `package.json`; `server/version.js` liest sie von dort. Eine neue Version:

1. `npm version 1.4.2 --no-git-tag-version` hebt die Version in `package.json` und `package-lock.json` an.
2. `node werkzeuge/openapi.mjs` ausführen (die Version steht auch in `docs/openapi.json`; ein Test vergleicht beide).
3. Commit auf `main`, dann den Tag `v1.4.2` setzen und pushen.

**Alte Fassungen in GHCR:** Jeder Push auf `main` legt neue, ungetaggte Manifeste ab (Plattformen, Signaturen, Herkunftsnachweise). „Ungetaggte löschen“ würde Signaturen und Plattformen getaggter Versionen zerstören. `werkzeuge/ghcr-aufraeumen.mjs` (Workflow `aufraeumen.yml`, sonntags) behält deshalb alles, was von einem Tag, einer Fassung jünger als 14 Tage oder einer Signatur dazu erreichbar ist, und entfernt nur den Rest, höchstens 500 je Lauf. Es bricht ohne Löschen ab, wenn ein behaltenes Manifest nicht lesbar ist, `latest` oder eine Version fehlt oder mehr als 90 % entfernt würden. Ab Werk ist es ein Trockenlauf mit Bericht; scharf läuft es nur mit der Repo-Variable `GHCR_AUFRAEUMEN=loeschen` oder bei einem Start von Hand mit „loeschen“. Danach prüft es jede Version (beide Plattformen, Signaturen). Antwortet GitHub beim Löschen mit 403, braucht das Repo in den Einstellungen des Pakets die Rolle Admin.

Passt der Tag nicht zur Version in `package.json`, bricht die CI vor dem Bau ab. `latest` bekommt nur die höchste Version ohne Zusatz; ein späterer Tag einer älteren Reihe (z. B. `v1.3.9` nach `v1.4.2`) setzt nur `1.3.9` und `1.3`.

## Sprache ergänzen

Siehe [Eine Sprache ergänzen](sprache.md).
