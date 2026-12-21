# Kellersthenic

**An open platform for training at home.** · Deutsche Fassung: [README.md](README.md)

Kellersthenic is a web app for training with the equipment you have at home: in the basement, in the garden, or with no equipment at all. You install it yourself with a Compose file. Every installation has its own user management, and all data stays on your server.

- **Exercise catalog with over 1,200 variants**, filtered by the equipment you choose. Every variant carries a technical review with evidence, dosage per level and safety notes.
- **3D view** for selected exercises with two figures, equipment at the same scale and breathing cues (in or out) for every phase.
- **Coach** that proposes today's session from your goals, sport days (default: bouldering), equipment and history. „Heute frei“ ("Free today"), „Heute ist etwas anders“ ("Today is different"), preferred days, personal recovery intervals and optional next steps are part of it.
- **Own sessions** with preview (equipment, areas, duration), versions and the same check as for the coach's suggestion; in the session you can swap, skip or hide exercises for today.
- **Tests:** baseline test, additional tests by goals and equipment, a guided pulling-strength test and an evaluation across dates.
- **Training without a network** on your phone: load the session beforehand, record it in the basement without reception, sync later.
- **Grip training with timer:** your own hang and interval sequences for the fingerboard, large display, distinct signal tones, stops safely on interruptions; only your feedback writes to the history.
- **Optional profile** with measurements (hidden by default), progress curves and a yearly look back.
- **Custom exercises:** create your own and send them to an admin for approval for everyone.
- **Export** of your data as CSV (opens directly in Excel) and as a PDF report.
- **Sign-in** with local accounts or through Nextcloud or any other OpenID Connect provider. There is no registration form; the admin creates accounts.
- **Interface** for connecting to other apps, for example a nutrition and health app (off by default).

The user interface is in German. More languages can be added without changing the code ([guide](docs/en/add-a-language.md)).

## Quick start

Requirements: a machine with Docker and Docker Compose (2.23.1 or later), an address of its own (e.g. `sport.example.org`) and a reverse proxy with HTTPS in front of it.

```sh
mkdir kellersthenic && cd kellersthenic
curl -fsSLO https://raw.githubusercontent.com/hozwei/kellersthenic/main/compose.yaml
openssl rand -base64 32 > db_passwort.txt
openssl rand -base64 32 > totp_schluessel.txt
chmod 400 db_passwort.txt totp_schluessel.txt
sudo chown 1000:1000 db_passwort.txt totp_schluessel.txt   # the service reads them as UID 1000
# Adjust KS_URL and KS_ADMIN_NAME in compose.yaml, then:
docker compose up -d
docker compose logs kellersthenic | grep -i passwort   # one-time password of the first admin
```

Then open `https://sport.example.org`, sign in as the admin and set a password of your own. Everything else is in the [installation guide](docs/en/installation.md).

## Documentation

| For | Page |
|---|---|
| Installing | [Installation](docs/en/installation.md) · [Environment variables](docs/en/installation.md#environment-variables) |
| Operating | [Backup, restore and update](docs/en/operations.md) |
| Admins | [Administration](docs/en/administration.md) · [Sign-in through Nextcloud step by step](docs/en/oidc-nextcloud.md) |
| People who train | [User guide](docs/en/user-guide.md) · [How the exercises are reviewed](docs/en/exercise-review.md) · [Equipment](docs/en/equipment.md) |
| Connecting other apps | [API](docs/en/api.md) · [OpenAPI](docs/openapi.json) |
| Developing it further | [Development](docs/en/development.md) · [Add a language](docs/en/add-a-language.md) |
| Security | [Security in operation](docs/en/security.md) · [Reporting vulnerabilities](SICHERHEIT.md) |
| Licenses and credits | [LICENSE](LICENSE) · [NENNUNGEN.md](NENNUNGEN.md) · [Sources and thanks](docs/en/sources-and-thanks.md) |

## No issues and no pull requests

This repo is a **source to use and fork**. Issues and pull requests are closed, and contributions are not accepted. Every installation stands on its own; nothing from the app flows back to the project. If you want to change or extend something, fork the repo and make it your own project. The [Development](docs/en/development.md) page explains how.

Report security vulnerabilities confidentially, as described in [SICHERHEIT.md](SICHERHEIT.md).

## Health notice

Kellersthenic does not replace medical, physiotherapy or coaching advice. The review of the exercises is not an approval by a qualified professional and not a medical clearance. Train only when you feel healthy, and stop if you feel pain.

## License

Code, data and texts of the project are under the [MIT License](LICENSE). Third-party parts keep their own licenses (among others figures and atlases under CC BY 4.0, the Manrope typeface under the SIL Open Font License); all credits are listed in [NENNUNGEN.md](NENNUNGEN.md).
