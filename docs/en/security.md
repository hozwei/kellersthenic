# Security in operation

[Overview](../../README.en.md) · [Deutsch](../de/sicherheit.md)

This page describes how Kellersthenic protects accounts, sessions and data, which limits apply and what the operator has to contribute. Report vulnerabilities privately as described in [SICHERHEIT.md](../../SICHERHEIT.md). Kellersthenic has been checked against OWASP ASVS 5.0, level 2 (see [Review](#review)).

## Ways to sign in

| Way | Who | Strength and protection |
|---|---|---|
| Name, password and second factor | accounts created by an admin | password of at least 10 characters and a code from an authenticator app (TOTP, mandatory); protection against guessing (below); session 30 days from last use, at most 90 days |
| OpenID Connect (e.g. Nextcloud) | members of a configured group at the provider | as strong as the sign-in at the provider (including a second factor there); group checked at every sign-in; session at most `KS_OIDC_SITZUNG_TAGE` (default 14 days) |
| Connection token | another app (only if an admin creates a connection) | 256 random bits, stored as SHA-256; only assigned people and released fields; rate limit |
| Commands in the container | whoever administers the host | `kellersthenic admin-passwort <name>` sets a one-time password, `kellersthenic totp-zuruecksetzen <name>` resets the second factor; anyone who can run Docker has access to all data anyway |

## Second factor

Every account that signs in with name and password needs a second factor: a code from an authenticator app (TOTP per RFC 6238: HMAC-SHA-1, 6 digits, 30 seconds). Accounts that sign in only through OpenID Connect do not need it; the provider's second factor applies there (Nextcloud offers one; the operator should require it there).

- **Setup:** after the first password (and after changing a one-time password) the app shows a mandatory page with a QR code and the key for typing in. It is confirmed with a code from the app. Without entering the password again this works only in the first 10 minutes of the session; an older session (e.g. from before the update) asks for the password, so that a stolen session cookie alone cannot bind a foreign factor to the account. Until then the session allows only the setup, the own account, the signed-in devices and signing out. Setting it up ends all sessions of the account; the device gets a new one.
- **Sign-in:** a correct password does not create a session yet, only an intermediate step (own cookie `__Host-ksz`, 256 random bits, stored as SHA-256, bound to the account, 5 minutes, usable once). Only the code opens the session.
- **A code is valid once:** the code of the current time step and of one step before and after is accepted (clock drift of the phone, RFC 6238 section 5.2). A code is therefore valid for up to about 90 seconds instead of 30 (ASVS 6.5.5); this is deliberate, because phone clocks often drift by a few seconds, and offset by every code being valid only once. The last accepted step is stored; the same or an older code is rejected afterwards, also with concurrent requests.
- **Guessing:** wrong codes count towards the same lockout as wrong passwords (below). After 5 wrong codes the intermediate step ends. A correct password alone does not reset the counter, only a complete sign-in does. In addition, every account counts wrong TOTP codes without expiry; after 50 without a complete sign-in only a recovery code works until an admin resets the second factor (NIST SP 800-63B: at most 100).
- **Recovery codes:** during setup the app shows 10 codes once (25 characters each, 125 bits). Each can be used once instead of the TOTP code. Only their SHA-256 is stored. New codes (the old ones expire) and setting up again require the password under **Konto** ("Account").
- **Phone and codes lost:** an admin resets the second factor under **Benutzer** ("Users") after making sure the person is asking themselves (in person or by phone, not just by e-mail). All sessions of the person end; at the next sign-in they set it up again. The first admin is reset only by `kellersthenic totp-zuruecksetzen <name>` in the container. A password reset leaves the second factor in place.
- **Storage of the key:** a TOTP key must be readable for checking and cannot be hashed. It is stored encrypted with AES-256-GCM in the database, with the account ID as additional data (a key cannot be copied to another account). The encryption key comes from `KS_TOTP_SCHLUESSEL_DATEI` as a Docker secret, separate from database and backups: a dump of the database or a backup alone does not reveal any TOTP key. Without the variable the server creates a key in the database (notice in the log); that does not protect against a dump of the database.
- **Log:** setup, new codes, resets and sign-ins with the kind of second factor are logged; a sign-in with a recovery code is also logged as a warning.

## Protection against guessing and malicious lockout

- **Lockout per name:** after 5, 10 and 15 failed attempts within one hour the name is locked for 1, 5 and 15 minutes. Failed attempts are wrong passwords, wrong second-factor codes and a wrong password when changing the password or the second factor.
- **Device cookie:** after a successful sign-in the browser receives a random cookie (`__Host-ksg`, 365 days, stored only as SHA-256). If a sign-in carries a valid cookie of the same account, only the failures of that cookie count. Whoever tries to lock a name from outside only locks browsers without the cookie; known devices keep signing in (OWASP "device cookies"). A browser remembers the cookie of up to five accounts, so on a shared device nobody pushes out the others.
- **One check per name at a time:** concurrent attempts for the same name wait for each other; more than 10 waiting are rejected. At most two password checks run at the same time (each needs 128 MiB). When several are waiting, known devices and password changes go first.
- **Rate limit per address:** 20 sign-ins, 20 second-factor codes and 10 password changes per minute; IPv6 counts per /64. Behind a reverse proxy the address from `X-Forwarded-For` is used only with `KS_PROXY`.
- **Same response and timing** for unknown names and wrong passwords.

## Password rules

- 10 to 200 characters, no required special characters or digits, no expiry (NIST SP 800-63B).
- Rejected: the 10,000 most common passwords of 10 characters or more from collections of published passwords (SecLists, MIT), and passwords containing one of these **context words**: `kellersthenic`, the user name, the display name, the email address and its parts of 4 characters or more.
- System-generated passwords (new account, reset, first admin, command) are valid for 72 hours and must be changed at the first sign-in.
- Only a scrypt hash is stored; if the parameters change, the password is re-hashed at the next sign-in.

## Sessions

- Session cookie `__Host-ks` (`HttpOnly`, `Secure`, `SameSite=Lax`), 256 random bits, stored only as SHA-256.
- **Lifetime:** 30 days from last use, at most 90 days (OIDC: at most `KS_OIDC_SITZUNG_TAGE`). This is longer than NIST SP 800-63B foresees for AAL2 (24 hours) and matches AAL1 (30 days). Reason: training on the phone, often in a basement without signal; a session that expires in the middle of the week would leave data on the device. Compensation: everyone sees all their sessions under **Mehr → Konto → Angemeldete Geräte** ("More → Account → Signed-in devices") and can sign out single ones or all others; admins sign a person out with **Überall abmelden** ("Sign out everywhere").
- **Several sessions** (phone, computer) are allowed. All others end on a password change, when the second factor is set up, on a role change, deactivation and a reset of the password or the second factor; a new sign-in in the same browser ends the old session.
- **OIDC:** after sign-in a session no longer depends on the provider. Whoever is blocked at the provider or leaves the group cannot get in once `KS_OIDC_SITZUNG_TAGE` has passed; **Überall abmelden** or **Deaktivieren** ("Deactivate") in Kellersthenic take effect immediately. After signing out, the next sign-in in this browser asks the provider for fresh authentication (`prompt=login`); whether it is honoured is up to the provider. On a shared device therefore also sign out at the provider.
- **CSRF:** every write request must carry the app's origin (`Origin`).

## Data and protection levels

| Level | Data | Protection |
|---|---|---|
| high (health) | profile (height, year of birth, complaints, restrictions), measurements (weight, circumferences, resting pulse …) | only the person and admins; every admin view of someone else's data and every export of someone else's data is logged; connections only receive height and year of birth from the profile |
| medium | training data (sessions, sets, goals, sport days, coach), own exercises, account (name, display name, email) | only the person and admins; others see own exercises only after an admin has approved them |
| public | exercise catalog, equipment, 3D view, API description | without sign-in the app files, the 3D view and the API description (they contain no personal data); catalog and equipment only after sign-in |

- **On the server:** in PostgreSQL, in an internal Docker network without a route to the outside. Backups are not encrypted; if you store them off-site, encrypt them (e.g. with `age` or an encrypted disk).
- **On the device:** for training without network the person's data is kept in IndexedDB, name, display name and role in `localStorage`. Signing out deletes all of it, including filters, unfinished input and running timers, and does the same in other open windows; only the choice of light or dark is kept. If the session ends on the server (expired, signed out, deactivated), the app deletes the data the next time it opens, provided no changes are still waiting to be sent. Sign out on shared devices after training.
- **Browser cache:** API responses carry `Cache-Control: no-store`.

## Retention

| What | How long |
|---|---|
| Deleted entries (measurements, sessions …) | 30 days with content (sync of the deletion to other devices, restore), then removed; a device with an older state then reloads everything |
| Deleted custom exercises | 30 days with content, then removed, unless a session of the last 401 days or a template names them: then only what the coach needs remains (type, side, level, technique), at most 2,000 per person; they no longer count against the limit of 500 custom exercises |
| Losing versions of concurrent changes | 90 days, at most 1,000 per person |
| Log table (sign-ins, administration, access to other people's data) | 365 days |
| Failed sign-ins | 1 day |
| Expired sessions and device cookies | removed nightly |
| Nightly backups | `KS_SICHERUNG_ANZAHL` days (default 14); deleted data is still contained for that long |
| Account | until an admin deletes it; then all of the person's data |

## Limits

| Limit | Value |
|---|---|
| Request size | 256 KB; sync 4 MB with at most 300 changes; connections 1 MB |
| Entries per person | per area a number of entries and an amount of text (counted in bytes, deleted entries count too): sets, feedback and exercises of sessions 100,000 each (exercises of sessions 16 MB), sessions 20,000 (4 MB), measurements and sport days 20,000 each (2 MB), test results 10,000, coach decisions 20,000 (32 MB), own exercises and templates 500 each (4 MB), goals 500 (2 MB). Once a limit is reached, the sync accepts nothing new there and does not let entries grow further; changing, shortening and deleting still work. Deleted own exercises are kept (they appear in other people's history) and keep counting |
| Responses | at most 1,000 rows and 4 MB of content per sync request, continue with `stand`; superseded versions 1 MB per request |
| At the same time per person | sync, coach suggestion, equipment selection and connections run one after another for a person; if 10 requests are already waiting, the answer is 429 |
| Export | at most 50,000 rows and 24 MB per export (all people together), otherwise choose a shorter period; one export at a time |
| Coach suggestion on the server | at most 20,000 exercises and 80,000 sets in the last 400 days |
| Rate limits per address and minute | sign-in 20, second-factor code 20, password change 10, sync 120, export 10, connections 120, equipment selection 60, superseded versions 120, OIDC 30 |

Resource-intensive are the password check (scrypt, 128 MiB), the PDF export and the ZIP export for all people, the backup and loading the catalog at start-up. The compose file limits the container to 1 GB of memory and 256 processes.

## Who may change what

- **Users:** only their own data and own exercises; an admin decides whether an own exercise becomes visible to everyone.
- **Admins:** users, roles, equipment inventory, catalog adjustments, approval of own exercises, connections, backups; other people's training data read-only (logged). Nobody can demote, deactivate or delete the first admin.
- **Connections:** read only the released areas (measurements, sport days, sessions without note and location, height and year of birth from the profile) of the assigned people and write only measurements and sport days.
- **Set only by the server:** the person's identifiers, change number, version, origin, review status of own exercises, deletion timestamp.

## Cryptography and keys

| Purpose | Method | Key and rotation |
|---|---|---|
| Passwords | scrypt (N=2^17, r=8, p=1, salt 16 bytes, hash 64 bytes) | no key; new parameters apply at the next sign-in |
| Session, intermediate sign-in step, device cookie, connection tokens | 32 random bytes (`crypto.randomBytes`), stored as SHA-256 | sessions end after their lifetime; an admin rotates tokens under **Verbindungen** ("Connections") |
| Second factor | TOTP (RFC 6238, HMAC-SHA-1, 160-bit key from `crypto.randomBytes`); key encrypted with AES-256-GCM, encryption key via HKDF-SHA-256 from `KS_TOTP_SCHLUESSEL`; recovery codes 125 bits, stored as SHA-256 | keep `totp_schluessel.txt` as a Docker secret, separate from the backups. If it is lost or changed, the second factors set up no longer work (sign-in fails with an error in the log); then `kellersthenic totp-zuruecksetzen <name>` per account |
| Intermediate cookie of the OIDC sign-in | HMAC-SHA-256 (signed cookie, 10 minutes) | the secret is created at first start in table `einstellung` (`cookie_geheimnis`); rotate by deleting the row and restarting (affects only sign-ins in progress) |
| OIDC | authorization code with PKCE (S256), `state`, `nonce`; ID token signature checked with the provider's keys (`KS_OIDC_ALG`, default RS256) | client secret as Docker secret; rotate at the provider and in the secret file |
| Transport | TLS at the reverse proxy; HTTP between proxy and app in your own network, with `KS_PROXY` only from the proxy | the proxy manages the certificate |
| Database | password as Docker secret, role `kellersthenic` without superuser rights | rotate: `ALTER ROLE kellersthenic PASSWORD '…'` in service `db` (`docker compose exec db psql -U postgres -d kellersthenic`), then replace `db_passwort.txt` and run `docker compose up -d` |

## Outgoing connections

In operation Kellersthenic only connects to the OIDC provider (discovery, token, keys, user info), and only if OIDC is enabled. There is no telemetry and no update check. The database sits in an internal network without a route to the outside. When the image is built, the build downloads the 3D model package from this repository's releases and verifies its checksum.

## Logging

- **Container log** (`docker compose logs kellersthenic`): JSON lines with method, path, status, duration, address and user ID per request. Security events carry the field `sicherheit` (e.g. `anmeldung.erfolg`, `anmeldung.fehlschlag`, `anmeldung.gesperrt`, `fehler.herkunft`, `nicht_vom_proxy`, `verbindung.token`); rejected access is logged as a warning. Never logged: passwords, typed names without an account, cookies, tokens, request bodies, data rows from database errors, and the query of the OIDC callback (`code`, `state`). The only exception is the first admin's one-time password if none was given (valid for 72 hours). Only those who can run Docker read the log. The Compose file limits it to 5 files of 10 MB per service (`logging`); when they are full, the oldest entries drop out, in time also the one-time password.
- **Table `protokoll`:** sign-ins, sign-outs, administration (users, roles, passwords, connections), access to and exports of other people's data, with time, actor and target, for sign-ins with address; 365 days. After a person is deleted, their entries remain without a name until they expire. The table lives in the same database as the data; to keep it separately, forward the container log to a system of your own.

## Updates and vulnerabilities

- Every build checks the dependencies including those built into the app (`npm audit`), the code (CodeQL) and the image (Trivy; high and critical vulnerabilities with an available fix fail the build). The published image is checked again every night.
- **Time frames:** critical vulnerabilities within 7 days, high within 14 days, all others with the next version. Vulnerabilities without a fix from the vendor (`ignore-unfixed`) are watched and taken over with the fix.
- Base images are pinned by digest and refreshed before every version, as are the images of the build tools (BuildKit, the SBOM generator; `werkzeuge/basis-digests.mjs` refreshes Dockerfile and workflows); dependencies have fixed versions (`package-lock.json` with checksums), GitHub Actions fixed commits.
- **How a version is released:** the CI first stores the image only under its digest, without a tag. amd64 and arm64 are built natively on runners of their own (no emulator) and merged into one index. Only when the scan of both platforms and a test start with `compose.yaml` (start, backup, restore) on both platforms have passed does it sign the index and every platform image and then set the tags on exactly this digest. Scan and test start run in jobs of their own that may only read the image; only the last step may sign and tag. A tag `v1.4.2` has to match the version in `package.json`.
- **Verify the image:** every image is signed (cosign, keyless via GitHub) and has a software bill of materials (SBOM) and provenance:

  ```sh
  cosign verify ghcr.io/hozwei/kellersthenic:<version> \
    --certificate-identity-regexp '^https://github\.com/hozwei/kellersthenic/\.github/workflows/ci\.yml@refs/(tags/v.*|heads/main)$' \
    --certificate-oidc-issuer https://token.actions.githubusercontent.com
  ```

## What the operator has to do

- HTTPS at the reverse proxy, `KS_PROXY` set to its address, port 8080 not open to the network ([Installation](installation.md)).
- `db_passwort.txt` and `totp_schluessel.txt` with a long random value, owner UID 1000, permissions 400 ([Installation](installation.md)); keep `totp_schluessel.txt` separate from the backups.
- Require a second factor at the OIDC provider.
- Encrypt disks and off-site backups.
- Apply updates ([Operations](operations.md#update)).
- Create the first admin with your own name and change the one-time password right away.

## Review

Before the first version, Kellersthenic was checked against all level 1 and level 2 requirements of OWASP ASVS 5.0.0 (chapters V1 to V16; V17 WebRTC is not used), each with evidence in the code. The findings are fixed or described here with their reasons (session lifetime, log table in the same database, unencrypted backups, HTTP between proxy and app in your own network).
