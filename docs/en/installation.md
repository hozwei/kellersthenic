# Installation

[Overview](../../README.en.md) · Installation · [Operations](operations.md) · [Administration](administration.md) · [User guide](user-guide.md) · [API](api.md) · [Development](development.md)

Kellersthenic runs as two containers from **one** Compose file: `kellersthenic` (web app and server, Node.js) and `db` (PostgreSQL 18). The database is reachable only on the internal network of the two containers; only the app's port is exposed.

## Requirements

- Docker Engine with Docker Compose 2.23.1 or later (Linux, amd64 or arm64; `docker compose version` shows the version). Older versions do not know the database setup script embedded in the Compose file (`configs` with `content`). On a NAS with container management (e.g. TrueNAS SCALE, Synology, QNAP) it is enough to enter the Compose file as an app.
- An address of its own without a path, e.g. `https://sport.example.org` (a subdomain or a domain of its own; a subfolder such as `https://example.org/sport` does not work).
- A reverse proxy with HTTPS in front of the app (e.g. Caddy, Traefik, nginx, BunkerWeb). Without HTTPS, sign-in and training on the phone do not work: session cookies and the service worker for training without a network require a secure connection.
- About 1 GB of storage for the image and database at the start, plus space for the nightly backups.

## Step by step

1. **Create a folder and fetch the Compose file**

   ```sh
   mkdir kellersthenic && cd kellersthenic
   curl -fsSLO https://raw.githubusercontent.com/hozwei/kellersthenic/main/compose.yaml
   ```

2. **Generate the database password and the key for the second factor.** Both live as files next to the Compose file and are passed as Docker secrets, not as environment variables in the Compose file. `totp_schluessel.txt` encrypts the keys of the authenticator apps in the database. Keep a copy separate from the backups (e.g. in a password manager); without it every account has to set up the second factor again.

   ```sh
   openssl rand -base64 32 > db_passwort.txt
   openssl rand -base64 32 > totp_schluessel.txt
   chmod 400 db_passwort.txt totp_schluessel.txt
   sudo chown 1000:1000 db_passwort.txt totp_schluessel.txt
   ```

   Docker Compose mounts the files into the containers unchanged, with owner and permissions from the host. The `kellersthenic` service runs as UID 1000 and has to be able to read them; the database reads `db_passwort.txt` as root at start. With rootless Docker or `userns-remap`, use the UID that Docker maps the container's UID 1000 to instead of 1000.

3. **Adjust the Compose file:** `KS_URL` (your public address), `KS_ADMIN_NAME` (your name as the first admin; common default names such as `admin` or `root` are rejected at start) and `KS_PROXY` (address of the reverse proxy). If the proxy runs on the same machine, keep the port local only as preset (`"127.0.0.1:8080:8080"`) and `KS_PROXY` on the network of the Docker bridges (`172.16.0.0/12`). If it runs on another machine: port `"8080:8080"`, the proxy's address in `KS_PROXY` and a firewall that lets only the proxy reach port 8080. If the proxy itself runs as a container on the same machine, it cannot reach `127.0.0.1:8080`; then see [Proxy as a container](#proxy-as-a-container). With `KS_PROXY` the app accepts requests only from the proxy (and from `127.0.0.1` for the health check); a rejected request is logged with its address.

4. **Start**

   ```sh
   docker compose up -d
   docker compose logs -f kellersthenic
   ```

   On the first start the container creates the tables, imports the bundled exercise catalog and creates the first admin. Without a preset password, the log shows once: `Erster Admin „vorname“ angelegt. Einmaliges Passwort: …` ("First admin "vorname" created. One-time password: …). It is valid for 72 hours; after that `docker compose exec kellersthenic kellersthenic admin-passwort <name>` creates a new one.

5. **Set up the reverse proxy:** forward all requests to `https://sport.example.org` to `http://<machine>:8080`, with the usual headers `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`. Example for Caddy:

   ```
   sport.example.org {
       reverse_proxy 127.0.0.1:8080
   }
   ```

   Do not cache responses and do not set a Content-Security-Policy of your own; the app brings its own security headers. Uploads are at most 4 MB (the app's sync).

6. **Sign in:** open `https://sport.example.org`, sign in with the first admin and the password from the log, set a password of your own (at least 10 characters) and set up the second factor: scan the QR code with an authenticator app (e.g. the phone's password app, Aegis, 2FAS), confirm with a code and keep the 10 recovery codes in a safe place. The app then asks for your goal, equipment (all of it is already there to choose from) and experience. You create users under **Mehr → Benutzer** ("More → Users", [Administration](administration.md)).

Check the state: `curl https://sport.example.org/api/v1/gesundheit` answers `{"ok":true,"version":"…"}`. The container reports the same state to Docker (`docker compose ps` shows `healthy`).

### Proxy as a container

If the reverse proxy (e.g. Caddy, Traefik, nginx) runs as a container on the same machine, a shared Docker network and the service name connect it instead of a port. Create the network once with a fixed address range:

```sh
docker network create --subnet 172.30.0.0/24 proxy
```

In Kellersthenic's Compose file, delete the lines under `ports:` together with `ports:` in the `kellersthenic` service, set `KS_PROXY` to this range and add the network:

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

The proxy is attached to the `proxy` network as well and forwards to `http://kellersthenic:8080` (Caddy: `reverse_proxy kellersthenic:8080`). Attach only the proxy to this network: whatever is connected there counts as the proxy for the app and may set `X-Forwarded-For`.

## Environment variables

All settings are environment variables of the `kellersthenic` service. Values containing secrets also exist as `…_DATEI`: the container then reads the value from the file (Docker secret). An error in the settings aborts the start with a clear message in the log.

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `KS_URL` | yes | – | Public address without a path, e.g. `https://sport.example.org`. Determines cookies, the origin check and the return address for OpenID Connect. |
| `KS_ADMIN_NAME` | on first start | – | Name of the first admin (2–40 characters: `a–z`, `0–9`, `.`, `_`, `-`; not `admin`, `root` or similar default names). It can never be demoted or deleted. |
| `KS_ADMIN_PASSWORT` / `KS_ADMIN_PASSWORT_DATEI` | no | generated | Initial password of the first admin. Without a value the container generates one, writes it to the log once, and it is valid for 72 hours. It must be changed on first sign-in. |
| `KS_DB_PASSWORT` / `KS_DB_PASSWORT_DATEI` | yes | – | Database password (a secret in the Compose file). |
| `KS_TOTP_SCHLUESSEL` / `KS_TOTP_SCHLUESSEL_DATEI` | recommended | key in the database | Encrypts the second-factor keys in the database (at least 32 characters, e.g. `openssl rand -base64 32`). Do not change it later: the second factors set up would no longer work. Without it a key is kept in the database (notice in the log); a backup then also reveals the TOTP keys. |
| `KS_DB_HOST`, `KS_DB_PORT`, `KS_DB_NAME`, `KS_DB_BENUTZER` | no | `db`, `5432`, `kellersthenic`, `kellersthenic` | Connection to the database. |
| `KS_PROXY` | behind a proxy yes | – | Addresses of the reverse proxy (IP or network in CIDR, several separated by commas). The app then accepts requests only from these addresses and from `127.0.0.1`, and evaluates `X-Forwarded-For` for rate limiting and the log. Without a value it accepts requests from anywhere; if `X-Forwarded-For` arrives, the log shows a hint (without `KS_PROXY` all users behind a proxy share one address and thus one rate limit). |
| `KS_PORT` | no | `8080` | Port inside the container. |
| `TZ` | no | `Europe/Berlin` | Time zone for the nightly backup and the logs. |
| `KS_SICHERUNG_UHRZEIT` | no | `03:15` | Time of the nightly backup (HH:MM, time zone `TZ`). |
| `KS_SICHERUNG_ANZAHL` | no | `14` | This many nightly backups are kept (1–365). |
| `KS_OIDC_AUSSTELLER` | no | – | Address of the OpenID Connect provider, e.g. `https://cloud.example.org`. Without it, sign-in through OIDC is off. |
| `KS_OIDC_CLIENT_ID` | with OIDC | – | Client ID at the provider. |
| `KS_OIDC_CLIENT_SECRET` / `KS_OIDC_CLIENT_SECRET_DATEI` | with OIDC | – | Client secret at the provider. |
| `KS_OIDC_GRUPPE` | with OIDC | – | Only members of this group at the provider may sign in and get an account the first time. |
| `KS_OIDC_GRUPPEN_CLAIM` | no | `groups` | Name of the claim with the groups in the ID token or in the user info (list, or text with commas). |
| `KS_OIDC_ALG` | no | `RS256` | Signature algorithm of the ID token; the app verifies the signature with the provider's keys. Asymmetric algorithms only (`RS256`, `PS256`, `ES256`, `EdDSA` …). |
| `KS_OIDC_SITZUNG_TAGE` | no | `14` | After this many days a session that started via OIDC ends and the app sends the person to sign in at the provider (1–90). A blocked account or a group left takes effect at the latest then. |
| `KS_OIDC_SCOPE` | no | `openid profile email groups` | Requested scopes. |
| `KS_OIDC_NAME` | no | `Nextcloud` | Name on the button „Mit … anmelden“ ("Sign in with …"). |

For development and tests only: `KS_KATALOG_ORDNER`, `KS_MODELLE_ORDNER`, `KS_SICHERUNG_ORDNER`, `KS_PG_BIN`, `KS_OIDC_UNSICHER_HTTP`. In the image, the catalog, 3D files and backup folder are fixed.

## Volumes and permissions

| Volume | Contents |
|---|---|
| `db-daten` | Database (service `db`) |
| `sicherung` | Database backups (`/sicherung` in the `kellersthenic` service) |

The `kellersthenic` service runs as user `node` (UID 1000) with a read-only file system, without Linux capabilities and with `no-new-privileges`. It may write only to `/sicherung` and `/tmp`. If you put the backups in a folder of your own (bind mount instead of a volume), give that folder to UID 1000. The same applies to the secret files (`db_passwort.txt`, `totp_schluessel.txt`, with OIDC `oidc_secret.txt`): owner UID 1000, permissions 400.

Docker keeps the log of both services in at most 5 files of 10 MB (`logging` in the Compose file). If you collect logs centrally (e.g. with `journald` or `syslog`), replace this setting with your own driver.

## Image and versions

The image is in the GitHub Container Registry: `ghcr.io/hozwei/kellersthenic`. Every version has a fixed tag (e.g. `1.4.2`), plus `1.4` for the latest build of that series and `latest` for the newest version. Pre-releases (e.g. `1.5.0-rc.1`) get only their own tag. For calm operation, enter a fixed tag and update deliberately ([Update](operations.md#update)). Images exist for amd64 and arm64. Every image is signed (cosign, keyless through GitHub; the index and every platform) and has a bill of materials (SBOM) and a provenance attestation. An image gets a tag only after the scan, a test start and the signature ([checking the image](security.md#updates-and-vulnerabilities)).

The 3D view is built into the image as a separate package ([Development](development.md#model-package)). You do not need to do anything for it.

## Common problems

| Message or symptom | Cause and remedy |
|---|---|
| `Start abgebrochen: KS_URL …` (start aborted) | The address is missing, has a path or is not an `https://` address (`http://` only for trying things out on your own network, then without training on the phone). |
| `Datenbank nicht erreichbar` (database not reachable) | The `db` service is not running (`docker compose logs db`) or, with `password authentication failed`, the password in `db_passwort.txt` does not match the `kellersthenic` role. The role gets its password only at the very first start of `db` with an empty volume; afterwards restore the old file or change the password as described under [Cryptography and keys](security.md#cryptography-and-keys). |
| `…_DATEI: Datei /run/secrets/… nicht lesbar (EACCES; der Dienst läuft als UID 1000 …)` (file not readable) | Compose mounts secret files with owner and permissions from the host. `sudo chown 1000:1000 db_passwort.txt totp_schluessel.txt` (with OIDC also `oidc_secret.txt`), then `docker compose up -d`. |
| `Additional property content is not allowed` (or similar about `configs`) | Docker Compose is older than 2.23.1. Update Docker Compose. |
| Sign-in works, but every action reports „Anfrage von fremder Adresse abgelehnt“ ("Request from foreign address rejected") | `KS_URL` does not exactly match the address in the browser (scheme, subdomain, port). |
| All requests count as "too many" | Behind a proxy without `KS_PROXY`, everyone shares the same address. Set `KS_PROXY`. |
| Every request reports „Anfrage nur über den Reverse Proxy erlaubt“ ("only via the reverse proxy") | The proxy connects from an address outside `KS_PROXY`. The actual address is in the log (`Anfrage von … abgelehnt: nicht in KS_PROXY`); add it to `KS_PROXY`. |
| „Das Einmalpasswort ist abgelaufen“ ("one-time password expired") | Generated initial passwords are valid for 72 hours. An admin sets a new one under user management; for the first admin use `docker compose exec kellersthenic kellersthenic admin-passwort <name>`. |
| First admin password lost | `docker compose exec kellersthenic kellersthenic admin-passwort <name>` ([Operations](operations.md#commands-in-the-container)). |
| Phone with the authenticator app and recovery codes lost | An admin resets the second factor under **Benutzer** ("Users"); for the first admin `docker compose exec kellersthenic kellersthenic totp-zuruecksetzen <name>`. |
| Codes are not accepted | Check the time on phone and server (automatic time); a code is valid for 30 seconds and only once. If the log says „TOTP-Schlüssel nicht lesbar“ ("TOTP key not readable"), `totp_schluessel.txt` has changed: restore the old file or reset the second factor of the accounts. |
