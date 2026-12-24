# Betrieb: Sicherung, Wiederherstellung, Update

[Übersicht](../../README.md) · [Installation](installation.md) · Betrieb · [Administration](administration.md) · [Handbuch](handbuch.md) · [Schnittstelle](schnittstelle.md) · [Entwickeln](entwickeln.md)

## Sicherung

Der Container sichert die Datenbank selbst mit `pg_dump` (Format „custom“) in das Volume `sicherung`:

| Art | Wann | Wie viele bleiben |
|---|---|---|
| `sicherung-…` | jede Nacht zu `KS_SICHERUNG_UHRZEIT` (Voreinstellung 03:15) | `KS_SICHERUNG_ANZAHL` (Voreinstellung 14) |
| `vor-update-…` | vor jeder Anpassung der Datenbank durch ein neues Image | 3 |
| `hand-…` | „Jetzt sichern“ in der App (Admins) oder `kellersthenic sichern` | 3 |
| `vor-wiederherstellen-…` | vor jedem Zurückspielen (jetziger Stand) | 3 |

War der Rechner zur geplanten Zeit aus, holt der Container die nächtliche Sicherung nach dem Start nach. Scheitert eine, versucht er es jede Stunde wieder.

Die Arten verdrängen sich nicht gegenseitig: Viele Handsicherungen löschen keine nächtliche. Der Name einer Sicherung `vor-update-…` nennt die Nummer der letzten Datenbankanpassung vor dem Update und die des Ziels (`vor-update-0009-0011-…`). Bricht eine Anpassung mittendrin ab, startet Docker den Container immer wieder; diese Neustarts schreiben keine neue `vor-update`-Sicherung, die vom ersten Versuch bleibt der Rückweg. Admins sehen alle Sicherungen in der App unter **Mehr → Sicherungen** und laden sie dort herunter (jeder Download steht im Protokoll).

**Sicherung außer Haus:** Das Volume liegt auf demselben Rechner wie die Datenbank. Kopiere es regelmäßig an einen zweiten Ort, zum Beispiel mit der Sicherung deines NAS, mit `restic` oder `rsync`. Ohne Kopie schützt die Sicherung vor Fehlbedienung und missglückten Updates, nicht vor dem Ausfall des Rechners.

Wo liegt das Volume? `docker volume inspect kellersthenic_sicherung` zeigt den Pfad (`Mountpoint`).

## Wiederherstellen

Eine Sicherung ersetzt den ganzen Inhalt der Datenbank durch ihren Stand. Alles, was danach eingetragen wurde, ist weg; der jetzige Stand wird vorher noch einmal gesichert (`vor-wiederherstellen-…`).

1. Vorhandene Sicherungen ansehen:

   ```sh
   docker compose exec kellersthenic kellersthenic sicherungen
   ```

2. Den Dienst stoppen (die Datenbank läuft weiter):

   ```sh
   docker compose stop kellersthenic
   ```

3. Zurückspielen, mit dem Namen aus der Liste:

   ```sh
   docker compose run --rm kellersthenic kellersthenic wiederherstellen <name aus der Liste>
   ```

   Der Befehl bricht ab, solange noch ein Server mit der Datenbank verbunden ist. Er spielt alles in einer einzigen Transaktion zurück: Scheitert etwas, bleibt die Datenbank unverändert.

4. Wieder starten:

   ```sh
   docker compose up -d kellersthenic
   ```

   Stammt die Sicherung von einer älteren Version, passt der Start die Datenbank wieder an.

**Danach melden sich alle neu an.** Passwörter, zweite Faktoren, Wiederherstellungscodes und die Tokens der Verbindungen haben den Stand der Sicherung. Handys und Rechner laden beim nächsten Abgleich alles neu; was dort noch auf die Übertragung wartet, kommt danach dazu.

**Eine heruntergeladene Sicherung einspielen** (z. B. auf einem neuen Rechner): Die Datei in das Volume `sicherung` kopieren, dann wie oben mit ihrem Namen. Beispiel:

```sh
docker compose cp sicherung-….dump kellersthenic:/sicherung/   # Dienst muss dafür laufen
```

**Zurück zu einer älteren Version** (Rückweg nach einem Update): Datenbank aus der Sicherung `vor-update-…` dieses Updates zurückspielen und in der Compose-Datei den alten Image-Tag eintragen. Ein älteres Image startet nicht mit einer neueren Datenbank; es bricht mit einem Hinweis ab, statt Daten zu beschädigen.

## Update

1. Neue Version im Changelog bzw. in den Releases auf GitHub ansehen.
2. In der Compose-Datei den Tag ändern (oder bei `latest` bleiben) und das Image holen:

   ```sh
   docker compose pull
   docker compose up -d
   ```

3. Beim Start sichert der Container die Datenbank (`vor-update-…`), passt sie an und liest den neuen Übungskatalog ein. Im Log stehen die Schritte.

Was ein Update mit dem Katalog macht: Neue und geänderte Übungen kommen dazu, gestrichene verschwinden aus der App. Was mit ihnen trainiert wurde, bleibt erhalten. Übungen, die ein Admin ausgeblendet oder angepasst hat, behalten seine Änderungen. Hat sich eine angepasste Übung im Update ebenfalls geändert, zeigt die App dem Admin beide Fassungen zur Wahl ([Administration](administration.md#katalog)). Eigene Übungen fasst ein Update nie an.

Die Datenbank (`postgres:18-alpine`) aktualisiert sich mit `docker compose pull` innerhalb der Hauptversion 18. Einen Wechsel der Hauptversion (z. B. auf 19) nennt das Projekt in den Release-Hinweisen samt Anleitung; die Compose-Datei bleibt bis dahin bei 18. Die Linie 18 bekommt bis November 2030 Fehler- und Sicherheitsbehebungen.

**Compose-Datei nachziehen:** Neue Installationen starten die Datenbank mit `command: ["postgres", "-c", "log_error_verbosity=terse"]` (Dienst `db`). Damit stehen bei Fehlern keine Datenzeilen im Log der Datenbank. In einer älteren Compose-Datei die Zeile von Hand ergänzen und `docker compose up -d` ausführen.

## Firewall vor der App (WAF, CrowdSec)

Steht vor der App eine Web Application Firewall oder ein Dienst wie CrowdSec, kann er zwei harmlose Dinge für einen Angriff halten:

- **Ein Eintrag bleibt liegen:** Enthält zum Beispiel eine Notiz eine ungewöhnliche Zeichenfolge, weist eine Regel die Übertragung ab (`403` oder `400`). Verloren geht nichts: Die App findet den einen Eintrag heraus, behält ihn auf dem Gerät, gleicht alles andere ab und zeigt ihn unter **Mehr → Abgleich** als „Bleibt vorerst auf diesem Gerät“. Sie versucht es wieder, wenn der Text geändert ist oder nach einem Tag. Kommt das öfter vor, trag für `POST /api/v1/abgleich` eine Ausnahme von der auslösenden Regel ein; der Server prüft jede Angabe selbst nach einem festen Schema.
- **Viele kleine Dateien auf einmal:** Die erste 3D-Ansicht holt in wenigen Sekunden rund 35 Dateien unter `/3d/`, und beim ersten Start lädt die App im Hintergrund alle Anleitungen in knapp 30 Blöcken unter `/api/v1/offline/`. Eine Regel gegen Abrufserien (Scanner, Crawler) kann die Adresse deshalb sperren. Nimm diese beiden Pfade davon aus oder setz die Grenze höher; unter `/3d/` liegen nur Dateien der 3D-Ansicht, keine persönlichen Daten.

## Befehle im Container

| Befehl | Wirkung |
|---|---|
| `kellersthenic sicherungen` | Sicherungen auflisten |
| `kellersthenic sichern` | jetzt sichern |
| `kellersthenic wiederherstellen <name>` | Sicherung zurückspielen (Dienst vorher stoppen, siehe oben) |
| `kellersthenic migrieren` | Datenbank anpassen (macht auch der Start) |
| `kellersthenic admin-passwort <name>` | neues Einmalpasswort für ein lokales Konto; beendet seine Sitzungen und hebt eine Sperre auf; der zweite Faktor bleibt |
| `kellersthenic totp-zuruecksetzen <name>` | zweiten Faktor zurücksetzen (Handy und Wiederherstellungscodes verloren, auch für den ersten Admin); beendet alle Sitzungen, bei der nächsten Anmeldung neu einrichten |

Aufruf: `docker compose exec kellersthenic kellersthenic <befehl>` bei laufendem Dienst, sonst `docker compose run --rm kellersthenic kellersthenic <befehl>`.

## Überwachung

- `GET /api/v1/gesundheit` antwortet mit `200` und `{"ok":true}`, wenn Server und Datenbank laufen, sonst mit `503`. Docker nutzt das als Healthcheck.
- Das Log (`docker compose logs kellersthenic`) enthält Start, Anpassungen der Datenbank, Sicherungen und Fehler; Cookies und Tokens werden darin geschwärzt. Docker behält es in höchstens 5 Dateien zu 10 MB je Dienst (`logging` in der Compose-Datei).
- Die letzte nächtliche Sicherung steht in der App unter **Mehr → Sicherungen**.
