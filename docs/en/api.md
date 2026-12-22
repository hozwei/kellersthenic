# API

[Overview](../../README.en.md) · [Installation](installation.md) · [Operations](operations.md) · [Administration](administration.md) · [User guide](user-guide.md) · API · [Development](development.md)

Kellersthenic has a REST interface under `/api/v1` with JSON. The app itself uses it; other apps attach through **connections**. Every installation serves the complete description as **OpenAPI 3.1** at `/api/v1/openapi.json`; the same file is in the repo as [`docs/openapi.json`](../openapi.json). It is generated from the same schemas the server uses to check every request, so it cannot differ from it.

## Two kinds of authentication

| Who | How | Paths |
|---|---|---|
| The app in the browser | Session in the cookie `__Host-ks` after sign-in. Writing requests additionally need the header `Origin` with exactly the installation's address (protection against CSRF). | all except `/verbindung/…` |
| Connected apps | `Authorization: Bearer ksv_…` with the token of a connection. No cookies, no `Origin` needed. | only `/verbindung/…` |

Errors always come as `{"fehler": "<key>", "meldung": "<text>"}` with a matching HTTP status (400 input, 401 not signed in or wrong token, 403 no permission, 404 unknown, 409 conflict, 429 too many requests).

## Connections

A connection is meant for another app that syncs data with Kellersthenic, e.g. a nutrition and health app: weight, body measurements and sport done should not be maintained twice. By default there are none; an admin creates them ([Administration](administration.md#connections)).

**What a connection may do:**

| Direction | Read | Write |
|---|---|---|
| `lesen` (read) | measurements, sport days, sessions as sport done (only name, source, start, end) and, from the profile, only height and year of birth | – |
| `schreiben` (write) | – | measurements and sport days |
| `beide` (both) | as `lesen` | as `schreiben` |

Always only for the people the admin has assigned to the connection, and only while their account is active. A connection never sees other profile information (complaints, conditions, notes), training details (exercises, sets, session notes), custom exercises and accounts. Every access that returns or writes data, and every query of the assigned people, is in the log (without contents), and the person concerned sees in their profile which connections sync their data.

**Limits:** 120 requests per minute and address; at most 300 changes and 1 MB per request; at most 1000 rows per response. Requests for the same person run one after another; if 10 are already waiting, you get 429.

### Flow

1. **Fetch details:** `GET /api/v1/verbindung/ich` returns the name, direction, the assigned people (`id`, `name`, `anzeigename`), the measurement types with unit and which tables are readable and writable.

   ```sh
   curl -s https://sport.example.org/api/v1/verbindung/ich -H "Authorization: Bearer $TOKEN"
   ```

   ```json
   { "id": "0193…", "name": "Ernährung", "richtung": "beide",
     "benutzer": [{ "id": "0193…", "name": "anna", "anzeigename": "Anna" }],
     "messarten": { "gewicht": "kg", "umfang": "cm", "koerperfett": "%", "ruhepuls": "bpm" },
     "lesen": ["profil", "messwert", "sporttag", "einheit"], "schreiben": ["messwert", "sporttag"] }
   ```

2. **Reading with change numbers:** Every row carries an `aenderung_nr` that grows with every change (a timestamp would be unreliable because clocks differ). Ask with the number you saw last, remember `stand` from the response and, when `mehr: true`, keep asking right away. If `voll: true` comes back, your state is no longer sufficient (the database was restored, or deletions were removed after 30 days): then read everything again from `seit=0`, send the value `bereinigt` from that response along, and drop whatever no longer appears.

   ```sh
   curl -s "https://sport.example.org/api/v1/verbindung/benutzer/$PERSON/aenderungen?seit=0" -H "Authorization: Bearer $TOKEN"
   ```

   ```json
   { "aenderungen": [
       { "tabelle": "messwert", "id": "0193…", "version": 1, "aenderung_nr": 812, "geloescht": false,
         "geaendert_geraet": "2026-12-20T07:00:00.000Z", "herkunft": "app",
         "daten": { "art": "gewicht", "wert": 80, "einheit": "kg", "gemessen_am": "2026-12-20T07:00:00.000Z", "notiz": null } },
       { "tabelle": "profil", "id": "…", "version": 3, "aenderung_nr": 815, "geloescht": false, "herkunft": "app",
         "geaendert_geraet": "…", "daten": { "geburtsjahr": 1985, "groesse_cm": 180 } } ],
     "stand": 815, "mehr": false }
   ```

   `herkunft` says who wrote last: `app`, `admin` or `verbindung:<id>`. This lets your app recognize its own changes. Deleted rows come with `geloescht: true`.

3. **Writing:** Your app assigns a UUID to every new row itself and keeps it. `version_basis` is the row's last known `version` (new: `null`). `daten` always contains all fields of the table (schemas `Messwert` and `Sporttag` in the OpenAPI). Deleting: `geloescht: true` without `daten`.

   ```sh
   curl -s -X POST "https://sport.example.org/api/v1/verbindung/benutzer/$PERSON/aenderungen" \
     -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{
       "seit": 815,
       "aenderungen": [
         { "tabelle": "messwert", "id": "0193d6a0-…", "version_basis": null,
           "geaendert_geraet": "2026-12-21T07:00:00Z",
           "daten": { "art": "gewicht", "wert": 79.5, "einheit": "kg", "gemessen_am": "2026-12-21T07:00:00Z", "notiz": null } },
         { "tabelle": "sporttag", "id": "0193d6a1-…", "version_basis": null,
           "geaendert_geraet": "2026-12-19T17:05:00Z",
           "daten": { "art": "andere", "name": "Laufen", "datum": "2026-12-19", "beginn": "2026-12-19T16:00:00Z",
             "ende": "2026-12-19T17:00:00Z", "status": "stattgefunden", "intensitaet": "regulaer",
             "gemeldet_am": "2026-12-19T17:05:00Z", "notiz": null } } ] }'
   ```

   The response has one result per entry in the same order (`ok`, `konflikt` or `abgelehnt` with `fehler`, e.g. `abgleich.schema`) and the row as it now stands on the server (direction `schreiben`: without `daten`, only id, version and times). For a concurrent change, `gewinner` says which version applies (`geraet` = the one you sent, `server` = the stored one). With `seit`, all changes since that number follow, as when reading.

**Rules when writing:**

- **Sending the same change twice changes nothing.** If a response is lost, simply send the same batch again.
- **Concurrent change:** If the row has changed since `version_basis`, the later `geaendert_geraet` wins (on a tie, the server). A `geaendert_geraet` more than 5 minutes in the future counts as now. The losing version is not lost: the person sees it in the app. `status: "konflikt"` and `zeile` tell you which version applies.
- **Measurements:** `art` from the measurement types, `einheit` must fit the type (weight `kg`, circumference `cm`, body fat `%`, resting heart rate `bpm`). A circumference (`art: "umfang"`) needs a measuring site `stelle` (free text, e.g. "waist"), optionally `seite` (`links`, `rechts`) and `bedingung`. The server still accepts the earlier types `umfang_taille`, `umfang_huefte` etc. and converts them to `umfang` with a measuring site. When reading, circumferences come only as `umfang` with `stelle` since version 0.11.0; `messarten` no longer lists the old types. In the app, body data is hidden by default; the connection reads and writes it anyway, including hidden values (`ausgeblendet: true`).
- **Sport days:** `datum` is the local day (`YYYY-MM-DD`). `art: "bouldern"` counts as a bouldering day for the coach (protection of fingers, pulling and shoulders); anything else as `andere` with its own `name`, optionally with `bereiche` (loaded areas, e.g. `beine`, `rumpf`) so that the coach counts it as load. `status`: `geplant` (planned), `stattgefunden` (took place) or `ausgefallen` (cancelled).
- **Other people's rows:** An ID that belongs to another person is rejected (`abgleich.fremd`).

### A simple sync

```text
at setup:         stand = 0
regularly:        send your own new or changed values as a batch, with seit = stand
                  evaluate the results (ok, konflikt → take over the row, abgelehnt → show the error)
                  take over returned changes whose herkunft is not your connection
                  stand = response.stand; if mehr = true, keep asking immediately
```

## The app's interface

The other paths are used by the app: sign-in, account, equipment inventory and selection, catalog, offline sync (`POST /abgleich`), coach, custom exercises, export, administration. They are fully described in the OpenAPI, including the permission (`x-recht`: `oeffentlich`, `angemeldet`, `admin`, `verbindung`). For your own tools: sign in with `POST /api/v1/anmeldung`, send the cookie along and set `Origin` on writing requests. A guarantee that paths stay unchanged exists only for `/verbindung/…`; changes to them come only with a new major version of the interface (`/api/v2`).
