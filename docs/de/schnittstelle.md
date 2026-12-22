# Schnittstelle

[Übersicht](../../README.md) · [Installation](installation.md) · [Betrieb](betrieb.md) · [Administration](administration.md) · [Handbuch](handbuch.md) · Schnittstelle · [Entwickeln](entwickeln.md)

Kellersthenic hat eine REST-Schnittstelle unter `/api/v1` mit JSON. Die App selbst benutzt sie; andere Apps binden sich über **Verbindungen** an. Die vollständige Beschreibung als **OpenAPI 3.1** liefert jede Installation unter `/api/v1/openapi.json`; dieselbe Datei liegt im Repo unter [`docs/openapi.json`](../openapi.json). Sie entsteht aus denselben Schemas, mit denen der Server jede Anfrage prüft, und kann deshalb nicht von ihm abweichen.

## Zwei Arten der Anmeldung

| Wer | Wie | Pfade |
|---|---|---|
| Die App im Browser | Sitzung im Cookie `__Host-ks` nach der Anmeldung. Schreibende Anfragen brauchen zusätzlich den Kopf `Origin` mit genau der Adresse der Installation (Schutz gegen CSRF). | alle außer `/verbindung/…` |
| Verbundene Apps | `Authorization: Bearer ksv_…` mit dem Token einer Verbindung. Keine Cookies, kein `Origin` nötig. | nur `/verbindung/…` |

Fehler kommen immer als `{"fehler": "<schlüssel>", "meldung": "<Text>"}` mit passendem HTTP-Status (400 Eingabe, 401 nicht angemeldet oder Token falsch, 403 keine Rechte, 404 unbekannt, 409 Konflikt, 429 zu viele Anfragen).

## Verbindungen

Eine Verbindung ist für eine andere App gedacht, die Daten mit Kellersthenic abgleicht, z. B. eine Ernährungs- und Gesundheits-App: Gewicht, Körpermaße und gemachter Sport sollen nicht doppelt gepflegt werden. Ab Werk gibt es keine; ein Admin legt sie an ([Administration](administration.md#verbindungen)).

**Was eine Verbindung darf:**

| Richtung | Lesen | Schreiben |
|---|---|---|
| `lesen` | Messwerte, Sporttage, Einheiten als gemachter Sport (nur Name, Quelle, Beginn, Ende) und aus dem Profil nur Größe und Geburtsjahr | – |
| `schreiben` | – | Messwerte und Sporttage |
| `beide` | wie `lesen` | wie `schreiben` |

Immer nur für die Personen, die der Admin der Verbindung zugeordnet hat, und nur solange deren Konto aktiv ist. Andere Profilangaben (Beschwerden, Auflagen, Notizen), Trainingsdetails (Übungen, Sätze, Notizen der Einheiten), eigene Übungen und Konten sieht eine Verbindung nie. Jeder Zugriff, der Daten liefert oder schreibt, und jede Abfrage der Personen steht im Protokoll (ohne Inhalte), und die betroffene Person sieht im Profil, welche Verbindungen ihre Daten abgleichen.

**Grenzen:** 120 Anfragen je Minute und Adresse; höchstens 300 Änderungen und 1 MB je Anfrage; höchstens 1000 Zeilen je Antwort. Anfragen zu derselben Person laufen nacheinander; warten schon 10, kommt 429.

### Ablauf

1. **Angaben holen:** `GET /api/v1/verbindung/ich` liefert Name, Richtung, die zugeordneten Personen (`id`, `name`, `anzeigename`), die Messarten mit Einheit und welche Tabellen lesbar und schreibbar sind.

   ```sh
   curl -s https://sport.example.org/api/v1/verbindung/ich -H "Authorization: Bearer $TOKEN"
   ```

   ```json
   { "id": "0193…", "name": "Ernährung", "richtung": "beide",
     "benutzer": [{ "id": "0193…", "name": "anna", "anzeigename": "Anna" }],
     "messarten": { "gewicht": "kg", "umfang": "cm", "koerperfett": "%", "ruhepuls": "bpm" },
     "lesen": ["profil", "messwert", "sporttag", "einheit"], "schreiben": ["messwert", "sporttag"] }
   ```

2. **Lesen mit Änderungsnummern:** Jede Zeile trägt eine `aenderung_nr`, die bei jeder Änderung wächst (eine Uhrzeit wäre unzuverlässig, weil Uhren abweichen). Frag mit der zuletzt gesehenen Nummer, merk dir `stand` aus der Antwort und frag bei `mehr: true` gleich weiter. Kommt `voll: true`, reicht dein Stand nicht mehr aus (die Datenbank wurde zurückgespielt, oder Löschungen sind nach 30 Tagen entfernt): Lies dann ab `seit=0` alles neu, schick dabei den Wert `bereinigt` aus dieser Antwort mit und verwirf, was nicht mehr vorkommt.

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

   `herkunft` sagt, wer zuletzt geschrieben hat: `app`, `admin` oder `verbindung:<id>`. So erkennt deine App ihre eigenen Änderungen. Gelöschte Zeilen kommen mit `geloescht: true`.

3. **Schreiben:** Deine App vergibt für jede neue Zeile selbst eine UUID und behält sie. `version_basis` ist die zuletzt bekannte `version` der Zeile (neu: `null`). `daten` enthält immer alle Felder der Tabelle (Schemas `Messwert` und `Sporttag` in der OpenAPI). Löschen: `geloescht: true` ohne `daten`.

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

   Die Antwort hat je Eintrag ein Ergebnis in derselben Reihenfolge (`ok`, `konflikt` oder `abgelehnt` mit `fehler`, z. B. `abgleich.schema`) und die Zeile, wie sie jetzt auf dem Server steht (Richtung `schreiben`: ohne `daten`, nur Kennung, Version und Zeiten). Bei einer gleichzeitigen Änderung sagt `gewinner`, welche Fassung gilt (`geraet` = deine gesendete, `server` = die gespeicherte). Mit `seit` kommen danach alle Änderungen seit dieser Nummer wie beim Lesen.

**Regeln beim Schreiben:**

- **Gleiche Änderung zweimal senden ändert nichts.** Geht eine Antwort verloren, schick denselben Korb einfach noch einmal.
- **Gleichzeitige Änderung:** Hat sich die Zeile seit `version_basis` geändert, gewinnt die spätere `geaendert_geraet` (bei Gleichstand der Server). Eine `geaendert_geraet` mehr als 5 Minuten in der Zukunft gilt als jetzt. Die unterlegene Fassung geht nicht verloren: Die Person sieht sie in der App. `status: "konflikt"` und `zeile` sagen dir, welche Fassung gilt.
- **Messwerte:** `art` aus den Messarten, `einheit` muss zur Art passen (Gewicht `kg`, Umfang `cm`, Körperfett `%`, Ruhepuls `bpm`). Ein Umfang (`art: "umfang"`) braucht eine Messstelle `stelle` (freier Text, z. B. „Taille“), optional `seite` (`links`, `rechts`) und `bedingung`. Die früheren Arten `umfang_taille`, `umfang_huefte` usw. nimmt der Server weiter an und wandelt sie in `umfang` mit Messstelle. Beim Lesen kommen Umfänge seit Version 0.11.0 nur noch als `umfang` mit `stelle`; `messarten` nennt die alten Arten nicht mehr. In der App sind Körperdaten ab Werk verborgen; die Verbindung liest und schreibt sie trotzdem, auch ausgeblendete Werte (`ausgeblendet: true`).
- **Sporttage:** `datum` ist der lokale Tag (`JJJJ-MM-TT`). `art: "bouldern"` zählt für den Coach als Bouldertag (Schutz von Fingern, Zug und Schultern); alles andere als `andere` mit eigenem `name`, optional mit `bereiche` (belastete Bereiche, z. B. `beine`, `rumpf`), damit der Coach sie als Belastung einrechnet. `status`: `geplant`, `stattgefunden` oder `ausgefallen`.
- **Fremde Zeilen:** Eine ID, die einer anderen Person gehört, wird abgelehnt (`abgleich.fremd`).

### Ein einfacher Abgleich

```text
beim Einrichten:  stand = 0
regelmäßig:       eigene neuen oder geänderten Werte als Korb senden, mit seit = stand
                  Ergebnisse auswerten (ok, konflikt → Zeile übernehmen, abgelehnt → Fehler anzeigen)
                  zurückgekommene Änderungen übernehmen, deren herkunft nicht deine Verbindung ist
                  stand = Antwort.stand; bei mehr = true sofort weiterfragen
```

## Schnittstelle der App

Die übrigen Pfade benutzt die App: Anmeldung, Konto, Gerätebestand und -auswahl, Katalog, Offline-Abgleich (`POST /abgleich`), Coach, eigene Übungen, Export, Verwaltung. Sie sind in der OpenAPI vollständig beschrieben, samt Recht (`x-recht`: `oeffentlich`, `angemeldet`, `admin`, `verbindung`). Für eigene Werkzeuge gilt: anmelden mit `POST /api/v1/anmeldung`, das Cookie mitschicken und bei schreibenden Anfragen `Origin` setzen. Eine Garantie, dass sich diese Pfade nicht ändern, gibt es nur für `/verbindung/…`; Änderungen daran kommen nur mit einer neuen Hauptversion der Schnittstelle (`/api/v2`).
