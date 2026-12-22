# Installation

[Übersicht](../../README.md) · Installation · [Betrieb](betrieb.md) · [Administration](administration.md) · [Handbuch](handbuch.md) · [Schnittstelle](schnittstelle.md) · [Entwickeln](entwickeln.md)

Kellersthenic läuft als zwei Container aus **einer** Compose-Datei: `kellersthenic` (Webapp und Server, Node.js) und `db` (PostgreSQL 18). Die Datenbank ist nur im internen Netz der beiden Container erreichbar; nach außen geht nur der Port der App.

## Voraussetzungen

- Docker Engine mit Docker Compose ab Version 2.23.1 (Linux, amd64 oder arm64; `docker compose version` zeigt die Fassung). Ältere Fassungen kennen das in die Compose-Datei eingebettete Einrichtungsskript der Datenbank nicht (`configs` mit `content`). Auf einem NAS mit Container-Verwaltung (z. B. TrueNAS SCALE, Synology, QNAP) genügt es, die Compose-Datei als eine App einzutragen.
- Eine eigene Adresse ohne Pfad, z. B. `https://sport.example.org` (Subdomain oder eigene Domain; ein Unterordner wie `https://example.org/sport` geht nicht).
- Ein Reverse Proxy mit HTTPS vor der App (z. B. Caddy, Traefik, nginx, BunkerWeb). Ohne HTTPS laufen Anmeldung und Training am Handy nicht: Sitzungs-Cookies und der Service Worker für das Training ohne Netz verlangen eine sichere Verbindung.
- Rund 1 GB Speicher für Image und Datenbank zu Beginn, dazu Platz für die nächtlichen Sicherungen.

## Schritt für Schritt

1. **Ordner anlegen und Compose-Datei holen**

   ```sh
   mkdir kellersthenic && cd kellersthenic
   curl -fsSLO https://raw.githubusercontent.com/hozwei/kellersthenic/main/compose.yaml
   ```

2. **Passwort der Datenbank und Schlüssel für den zweiten Faktor erzeugen.** Beide liegen als Dateien neben der Compose-Datei und werden als Docker-Secrets gereicht, nicht als Umgebungsvariablen in der Compose-Datei. `totp_schluessel.txt` verschlüsselt die Schlüssel der Authenticator-Apps in der Datenbank. Bewahre eine Kopie getrennt von den Sicherungen auf (z. B. im Passwortmanager); ohne sie richtet jedes Konto den zweiten Faktor neu ein.

   ```sh
   openssl rand -base64 32 > db_passwort.txt
   openssl rand -base64 32 > totp_schluessel.txt
   chmod 400 db_passwort.txt totp_schluessel.txt
   sudo chown 1000:1000 db_passwort.txt totp_schluessel.txt
   ```

   Docker Compose hängt die Dateien unverändert mit Besitzer und Rechten vom Rechner in die Container ein. Der Dienst `kellersthenic` läuft als UID 1000 und muss sie lesen können; die Datenbank liest `db_passwort.txt` beim Start als root. Mit rootless Docker oder `userns-remap` gilt statt 1000 die UID, auf die Docker die UID 1000 des Containers abbildet.

3. **Compose-Datei anpassen:** `KS_URL` (deine öffentliche Adresse), `KS_ADMIN_NAME` (dein Name als erster Admin; übliche Standardnamen wie `admin` oder `root` lehnt der Start ab) und `KS_PROXY` (Adresse des Reverse Proxys). Läuft der Proxy auf demselben Rechner, bleibt der Port wie vorgegeben nur lokal (`"127.0.0.1:8080:8080"`) und `KS_PROXY` auf dem Netz der Docker-Bridges (`172.16.0.0/12`). Läuft er auf einem anderen Rechner: Port `"8080:8080"`, in `KS_PROXY` die Adresse des Proxys und eine Firewall, die nur den Proxy an Port 8080 lässt. Läuft der Proxy selbst als Container auf demselben Rechner, erreicht er `127.0.0.1:8080` nicht; dann gilt [Proxy als Container](#proxy-als-container). Mit `KS_PROXY` nimmt die App Anfragen nur vom Proxy an (und von `127.0.0.1` für den Healthcheck); eine abgelehnte Anfrage steht mit ihrer Adresse im Log.

4. **Starten**

   ```sh
   docker compose up -d
   docker compose logs -f kellersthenic
   ```

   Beim ersten Start legt der Container die Tabellen an, liest den mitgelieferten Übungskatalog ein und legt den ersten Admin an. Ohne vorgegebenes Passwort steht im Log einmal: `Erster Admin „vorname“ angelegt. Einmaliges Passwort: …`. Es gilt 72 Stunden; danach gibt `docker compose exec kellersthenic kellersthenic admin-passwort <name>` ein neues.

5. **Reverse Proxy einrichten:** alle Anfragen an `https://sport.example.org` an `http://<rechner>:8080` weiterleiten, mit den üblichen Kopfzeilen `Host`, `X-Forwarded-For` und `X-Forwarded-Proto`. Beispiel für Caddy:

   ```
   sport.example.org {
       reverse_proxy 127.0.0.1:8080
   }
   ```

   Antworten nicht zwischenspeichern und keine eigene Content-Security-Policy setzen; die App bringt ihre eigenen Sicherheitskopfzeilen mit. Uploads sind höchstens 4 MB groß (Abgleich der App).

6. **Anmelden:** `https://sport.example.org` öffnen, mit dem ersten Admin und dem Passwort aus dem Log anmelden, ein eigenes Passwort festlegen (mindestens 10 Zeichen) und den zweiten Faktor einrichten: QR-Code mit einer Authenticator-App scannen (z. B. die Passwort-App des Handys, Aegis, 2FAS), mit einem Code bestätigen und die 10 Wiederherstellungscodes sicher aufbewahren. Danach fragt die App nach Ziel, Geräten (alle stehen schon zur Auswahl) und Erfahrung. Benutzer legst du unter **Mehr → Benutzer** an ([Administration](administration.md)).

Zustand prüfen: `curl https://sport.example.org/api/v1/gesundheit` antwortet mit `{"ok":true,"version":"…"}`. Der Container meldet denselben Zustand an Docker (`docker compose ps` zeigt `healthy`).

### Proxy als Container

Läuft der Reverse Proxy (z. B. Caddy, Traefik, nginx) als Container auf demselben Rechner, verbinden ihn ein gemeinsames Docker-Netz und der Name des Dienstes statt eines Ports. Das Netz einmal mit festem Adressbereich anlegen:

```sh
docker network create --subnet 172.30.0.0/24 proxy
```

In der Compose-Datei von Kellersthenic beim Dienst `kellersthenic` die Zeilen unter `ports:` samt `ports:` löschen, `KS_PROXY` auf diesen Bereich setzen und das Netz ergänzen:

```yaml
services:
  kellersthenic:
    environment:
      KS_PROXY: 172.30.0.0/24
    networks:
      - intern
      - aussen
      - proxy

networks:
  proxy:
    external: true
```

Der Proxy hängt ebenfalls am Netz `proxy` und leitet an `http://kellersthenic:8080` weiter (Caddy: `reverse_proxy kellersthenic:8080`). An diesem Netz hängt nur der Proxy: Was dort angeschlossen ist, gilt für die App als Proxy und darf `X-Forwarded-For` setzen.

## Umgebungsvariablen

Alle Einstellungen sind Umgebungsvariablen des Dienstes `kellersthenic`. Werte mit Geheimnissen gibt es zusätzlich als `…_DATEI`: Dann liest der Container den Wert aus der Datei (Docker-Secret). Ein Fehler in den Einstellungen bricht den Start mit einer klaren Meldung im Log ab.

| Variable | Pflicht | Voreinstellung | Bedeutung |
|---|---|---|---|
| `KS_URL` | ja | – | Öffentliche Adresse ohne Pfad, z. B. `https://sport.example.org`. Bestimmt Cookies, die Prüfung der Herkunft und die Rücksprungadresse bei OpenID Connect. |
| `KS_ADMIN_NAME` | beim ersten Start | – | Name des ersten Admins (2–40 Zeichen: `a–z`, `0–9`, `.`, `_`, `-`; nicht `admin`, `root` und ähnliche Standardnamen). Er kann nie herabgestuft oder gelöscht werden. |
| `KS_ADMIN_PASSWORT` / `KS_ADMIN_PASSWORT_DATEI` | nein | erzeugt | Startpasswort des ersten Admins. Ohne Angabe erzeugt der Container eines, schreibt es einmal ins Log, und es gilt 72 Stunden. Es muss beim ersten Anmelden geändert werden. |
| `KS_DB_PASSWORT` / `KS_DB_PASSWORT_DATEI` | ja | – | Passwort der Datenbank (in der Compose-Datei als Secret). |
| `KS_TOTP_SCHLUESSEL` / `KS_TOTP_SCHLUESSEL_DATEI` | empfohlen | Schlüssel in der Datenbank | Verschlüsselt die Schlüssel des zweiten Faktors in der Datenbank (mindestens 32 Zeichen, z. B. `openssl rand -base64 32`). Nicht nachträglich ändern: Danach gelten die eingerichteten zweiten Faktoren nicht mehr. Ohne Angabe liegt ein Schlüssel in der Datenbank (Hinweis im Log); dann verrät eine Sicherung auch die TOTP-Schlüssel. |
| `KS_DB_HOST`, `KS_DB_PORT`, `KS_DB_NAME`, `KS_DB_BENUTZER` | nein | `db`, `5432`, `kellersthenic`, `kellersthenic` | Verbindung zur Datenbank. |
| `KS_PROXY` | hinter einem Proxy ja | – | Adressen des Reverse Proxys (IP oder Netz in CIDR, mehrere durch Komma). Die App nimmt dann nur Anfragen von diesen Adressen und von `127.0.0.1` an und wertet `X-Forwarded-For` für Ratenbegrenzung und Protokoll aus. Ohne Angabe nimmt sie Anfragen von überall an; kommt dann `X-Forwarded-For` an, steht ein Hinweis im Log (ohne `KS_PROXY` teilen sich hinter einem Proxy alle Benutzer eine Adresse und damit eine Ratengrenze). |
| `KS_PORT` | nein | `8080` | Port im Container. |
| `TZ` | nein | `Europe/Berlin` | Zeitzone für die nächtliche Sicherung und die Protokolle. |
| `KS_SICHERUNG_UHRZEIT` | nein | `03:15` | Uhrzeit der nächtlichen Sicherung (HH:MM, Zeitzone `TZ`). |
| `KS_SICHERUNG_ANZAHL` | nein | `14` | So viele nächtliche Sicherungen bleiben (1–365). |
| `KS_OIDC_AUSSTELLER` | nein | – | Adresse des OpenID-Connect-Anbieters, z. B. `https://cloud.example.org`. Ohne diese Angabe ist die Anmeldung über OIDC aus. |
| `KS_OIDC_CLIENT_ID` | mit OIDC | – | Client-ID beim Anbieter. |
| `KS_OIDC_CLIENT_SECRET` / `KS_OIDC_CLIENT_SECRET_DATEI` | mit OIDC | – | Client-Secret beim Anbieter. |
| `KS_OIDC_GRUPPE` | mit OIDC | – | Nur Mitglieder dieser Gruppe beim Anbieter dürfen sich anmelden und bekommen beim ersten Mal ein Konto. |
| `KS_OIDC_GRUPPEN_CLAIM` | nein | `groups` | Name des Claims mit den Gruppen im ID-Token oder in den Benutzerinfos (Liste, oder Text mit Kommas). |
| `KS_OIDC_ALG` | nein | `RS256` | Signaturverfahren des ID-Tokens; die App prüft die Signatur mit den Schlüsseln des Anbieters. Nur asymmetrische Verfahren (`RS256`, `PS256`, `ES256`, `EdDSA` …). |
| `KS_OIDC_SITZUNG_TAGE` | nein | `14` | Nach so vielen Tagen endet eine Sitzung, die über OIDC begann, und die App schickt zur Anmeldung beim Anbieter (1–90). So wirkt ein gesperrtes Konto oder eine verlassene Gruppe spätestens dann. |
| `KS_OIDC_SCOPE` | nein | `openid profile email groups` | Angeforderte Scopes. |
| `KS_OIDC_NAME` | nein | `Nextcloud` | Name auf dem Knopf „Mit … anmelden“. |

Nur für Entwicklung und Tests: `KS_KATALOG_ORDNER`, `KS_MODELLE_ORDNER`, `KS_SICHERUNG_ORDNER`, `KS_PG_BIN`, `KS_OIDC_UNSICHER_HTTP`. Im Image sind Katalog, 3D-Dateien und Sicherungsordner fest eingestellt.

## Volumes und Rechte

| Volume | Inhalt |
|---|---|
| `db-daten` | Datenbank (Dienst `db`) |
| `sicherung` | Sicherungen der Datenbank (`/sicherung` im Dienst `kellersthenic`) |

Der Dienst `kellersthenic` läuft als Benutzer `node` (UID 1000) mit schreibgeschütztem Dateisystem, ohne Linux-Capabilities und mit `no-new-privileges`. Schreiben darf er nur in `/sicherung` und `/tmp`. Wer die Sicherungen auf einen eigenen Ordner legt (Bind-Mount statt Volume), gibt diesen Ordner der UID 1000. Dasselbe gilt für die Secret-Dateien (`db_passwort.txt`, `totp_schluessel.txt`, mit OIDC `oidc_secret.txt`): Besitzer UID 1000, Rechte 400.

Das Log beider Dienste behält Docker in höchstens 5 Dateien zu 10 MB (`logging` in der Compose-Datei). Wer die Logs zentral sammelt (z. B. mit `journald` oder `syslog`), ersetzt diese Angabe durch seinen eigenen Treiber.

## Image und Versionen

Das Image liegt in der GitHub Container Registry: `ghcr.io/hozwei/kellersthenic`. Jede Version hat einen festen Tag (z. B. `1.4.2`), dazu `1.4` für die neueste Fassung dieser Reihe und `latest` für die neueste Version. Vorabversionen (z. B. `1.5.0-rc.1`) bekommen nur ihren eigenen Tag. Für einen ruhigen Betrieb einen festen Tag eintragen und bewusst aktualisieren ([Update](betrieb.md#update)). Images gibt es für amd64 und arm64. Jedes Image ist signiert (cosign, ohne Schlüssel über GitHub; der Index und jede Plattform) und hat eine Stückliste (SBOM) und einen Herkunftsnachweis. Einen Tag bekommt ein Image erst nach Scan, Probestart und Signatur ([Prüfung des Image](sicherheit.md#updates-und-lücken)).

Die 3D-Ansicht kommt als eigenes Paket beim Bau ins Image ([Entwickeln](entwickeln.md#modell-paket)). Du musst dafür nichts tun.

## Häufige Probleme

| Meldung oder Zeichen | Ursache und Abhilfe |
|---|---|
| `Start abgebrochen: KS_URL …` | Adresse fehlt, hat einen Pfad oder ist keine `https://`-Adresse (`http://` nur zum Ausprobieren im eigenen Netz, dann ohne Training am Handy). |
| `Datenbank nicht erreichbar` | Dienst `db` läuft nicht (`docker compose logs db`) oder, mit `password authentication failed`, das Passwort in `db_passwort.txt` passt nicht zur Rolle `kellersthenic`. Die Rolle bekommt ihr Passwort nur beim allerersten Start von `db` mit leerem Volume; danach die alte Datei zurückholen oder das Passwort wechseln wie unter [Kryptografie und Schlüssel](sicherheit.md#kryptografie-und-schlüssel) beschrieben. |
| `…_DATEI: Datei /run/secrets/… nicht lesbar (EACCES; der Dienst läuft als UID 1000 …)` | Compose hängt Secret-Dateien mit Besitzer und Rechten vom Rechner ein. `sudo chown 1000:1000 db_passwort.txt totp_schluessel.txt` (mit OIDC auch `oidc_secret.txt`), dann `docker compose up -d`. |
| `Additional property content is not allowed` (oder ähnlich zu `configs`) | Docker Compose ist älter als 2.23.1. Docker Compose aktualisieren. |
| Anmeldung klappt, aber jede Aktion meldet „Anfrage von fremder Adresse abgelehnt“ | `KS_URL` stimmt nicht genau mit der Adresse im Browser überein (Schema, Subdomain, Port). |
| Alle Anfragen gelten als „zu viele“ | Hinter einem Proxy ohne `KS_PROXY` teilen sich alle dieselbe Adresse. `KS_PROXY` setzen. |
| Jede Anfrage meldet „Anfrage nur über den Reverse Proxy erlaubt“ | Der Proxy kommt von einer Adresse außerhalb von `KS_PROXY`. Die tatsächliche Adresse steht im Log (`Anfrage von … abgelehnt: nicht in KS_PROXY`); diese in `KS_PROXY` eintragen. |
| „Das Einmalpasswort ist abgelaufen“ | Erzeugte Startpasswörter gelten 72 Stunden. Ein Admin setzt in der Benutzerverwaltung ein neues; für den ersten Admin `docker compose exec kellersthenic kellersthenic admin-passwort <name>`. |
| Erstes Admin-Passwort verloren | `docker compose exec kellersthenic kellersthenic admin-passwort <name>` ([Betrieb](betrieb.md#befehle-im-container)). |
| Handy mit der Authenticator-App und Wiederherstellungscodes verloren | Ein Admin setzt den zweiten Faktor unter **Benutzer** zurück; für den ersten Admin `docker compose exec kellersthenic kellersthenic totp-zuruecksetzen <name>`. |
| Codes werden nicht angenommen | Uhrzeit am Handy und am Server prüfen (automatische Zeit); ein Code gilt 30 Sekunden und nur einmal. Steht im Log „TOTP-Schlüssel nicht lesbar“, hat sich `totp_schluessel.txt` geändert: alte Datei zurück oder den zweiten Faktor der Konten zurücksetzen. |
