# Operations: backup, restore, update

[Overview](../../README.en.md) · [Installation](installation.md) · Operations · [Administration](administration.md) · [User guide](user-guide.md) · [API](api.md) · [Development](development.md)

## Backup

The container backs up the database itself with `pg_dump` (format "custom") into the `sicherung` volume:

| Type | When | How many are kept |
|---|---|---|
| `sicherung-…` | every night at `KS_SICHERUNG_UHRZEIT` (default 03:15) | `KS_SICHERUNG_ANZAHL` (default 14) |
| `vor-update-…` | before every database migration by a new image | 3 |
| `hand-…` | "Jetzt sichern" ("Back up now") in the app (admins) or `kellersthenic sichern` | 3 |
| `vor-wiederherstellen-…` | before every restore (the current state) | 3 |

If the machine was off at the scheduled time, the container makes up for the nightly backup after the start. If one fails, it tries again every hour.

The types do not displace each other: many manual backups do not delete a nightly one. The name of a `vor-update-…` backup gives the number of the last database migration before the update and that of the target (`vor-update-0009-0011-…`). If a migration aborts halfway, Docker restarts the container again and again; these restarts write no new `vor-update` backup, the one from the first attempt stays the way back. Admins see all backups in the app under **Mehr → Sicherungen** ("More → Backups") and download them there (every download is logged).

**Off-site backup:** The volume sits on the same machine as the database. Copy it regularly to a second place, for example with your NAS backup, with `restic` or `rsync`. Without a copy, the backup protects against operating mistakes and failed updates, not against the failure of the machine.

Where is the volume? `docker volume inspect kellersthenic_sicherung` shows the path (`Mountpoint`).

## Restore

A backup replaces the entire contents of the database with its state. Everything entered afterwards is gone; the current state is backed up once more beforehand (`vor-wiederherstellen-…`).

1. List the existing backups:

   ```sh
   docker compose exec kellersthenic kellersthenic sicherungen
   ```

2. Stop the service (the database keeps running):

   ```sh
   docker compose stop kellersthenic
   ```

3. Restore, using the name from the list:

   ```sh
   docker compose run --rm kellersthenic kellersthenic wiederherstellen <name from the list>
   ```

   The command aborts as long as a server is still connected to the database. It restores everything in a single transaction: if anything fails, the database stays unchanged.

4. Start again:

   ```sh
   docker compose up -d kellersthenic
   ```

   If the backup comes from an older version, the start migrates the database again.

**Afterwards everyone signs in again.** Passwords, second factors, recovery codes and connection tokens have the state of the backup. Phones and computers reload everything at the next sync; changes still waiting there are added afterwards.

**Restoring a downloaded backup** (e.g. on a new machine): copy the file into the `sicherung` volume, then proceed as above using its name. Example:

```sh
docker compose cp sicherung-….dump kellersthenic:/sicherung/   # the service must be running for this
```

**Going back to an older version** (way back after an update): restore the database from the `vor-update-…` backup of this update and enter the old image tag in the Compose file. An older image does not start with a newer database; it aborts with a notice instead of damaging data.

## Update

1. Look at the new version in the changelog or the releases on GitHub.
2. Change the tag in the Compose file (or stay on `latest`) and pull the image:

   ```sh
   docker compose pull
   docker compose up -d
   ```

3. On start, the container backs up the database (`vor-update-…`), migrates it and imports the new exercise catalog. The log shows the steps.

What an update does with the catalog: new and changed exercises are added, dropped ones disappear from the app. What was trained with them is kept. Exercises that an admin hid or adjusted keep that admin's changes. If an adjusted exercise has also changed in the update, the app shows the admin both versions to choose from ([Administration](administration.md#catalog)). An update never touches custom exercises.

The database (`postgres:18-alpine`) updates itself with `docker compose pull` within major version 18. A change of major version (e.g. to 19) is announced by the project in the release notes together with instructions; until then the Compose file stays on 18. Version 18 receives bug and security fixes until November 2030.

**Updating your Compose file:** New installations start the database with `command: ["postgres", "-c", "log_error_verbosity=terse"]` (service `db`), so errors leave no data rows in the database log. In an older Compose file add the line by hand and run `docker compose up -d`.

## Firewall in front of the app (WAF, CrowdSec)

If a web application firewall or a service such as CrowdSec sits in front of the app, it can mistake two harmless things for an attack:

- **An entry stays behind:** if a note, for example, contains an unusual character sequence, a rule rejects the transfer (`403` or `400`). Nothing is lost: the app singles out that one entry, keeps it on the device, syncs everything else and shows it under **Mehr → Abgleich** ("More → Sync") as „Bleibt vorerst auf diesem Gerät“ ("Stays on this device for now"). It tries again once the text is changed, or after a day. If this happens often, add an exception from the triggering rule for `POST /api/v1/abgleich`; the server checks every value itself against a fixed schema.
- **Many small files at once:** the first 3D view fetches around 35 files under `/3d/` within a few seconds, and on the first start the app loads all instructions in the background in just under 30 blocks under `/api/v1/offline/`. A rule against request bursts (scanners, crawlers) can block the address because of this. Exclude these two paths from it or raise the limit; `/3d/` holds only files of the 3D view, no personal data.

## Commands in the container

| Command | Effect |
|---|---|
| `kellersthenic sicherungen` | List backups |
| `kellersthenic sichern` | Back up now |
| `kellersthenic wiederherstellen <name>` | Restore a backup (stop the service first, see above) |
| `kellersthenic migrieren` | Migrate the database (the start does this too) |
| `kellersthenic admin-passwort <name>` | New one-time password for a local account; ends its sessions and lifts a lockout; the second factor stays |
| `kellersthenic totp-zuruecksetzen <name>` | Reset the second factor (phone and recovery codes lost, also for the first admin); ends all sessions; set it up again at the next sign-in |

Call: `docker compose exec kellersthenic kellersthenic <command>` while the service is running, otherwise `docker compose run --rm kellersthenic kellersthenic <command>`.

## Monitoring

- `GET /api/v1/gesundheit` answers `200` and `{"ok":true}` when server and database are running, otherwise `503`. Docker uses this as its health check.
- The log (`docker compose logs kellersthenic`) contains start, database migrations, backups and errors; cookies and tokens are redacted in it. Docker keeps it in at most 5 files of 10 MB per service (`logging` in the Compose file).
- The latest nightly backup is shown in the app under **Mehr → Sicherungen** ("More → Backups").
