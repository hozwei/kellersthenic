# Kellersthenic

**An open platform for training at home.** · Deutsche Fassung: [README.md](README.md)

Kellersthenic is a web app for training with the equipment you have at home: in the basement, in the garden, or with no equipment at all. You say how much time you have. The coach puts together a session, and the app takes you through it set by set. You install it yourself with a Compose file; all data stays on your server.

<p align="center">
  <img src="docs/bilder/heute.png" width="24%" alt="Page „Heute“ (today): How much time do you have? 30 minutes in the basement are selected, below are the last 14 days.">
  <img src="docs/bilder/vorschlag.png" width="24%" alt="The coach's suggestion: 30 minutes with four exercises, the first for the sub-goal pull-up, one of them with an optional next step.">
  <img src="docs/bilder/einheit.png" width="24%" alt="Session in progress: Romanian deadlift, set 2 of 2 with 9 repetitions and 16 kg.">
  <img src="docs/bilder/uebung-3d.png" width="24%" alt="Exercise page for the seated lat pulldown: a 3D figure seen from behind with handle and bench, the latissimus is marked red.">
</p>

## What the app does

- **Suggestion for today:** the coach goes by your goals, equipment and dates and by what you managed last. It gives reasons for its choice; more weight or repetitions are always an offer.
- **Session step by step:** one set after the other, rest with a clock, holds with a signal. Exercises can be swapped, skipped and moved.
- **Sub-goals:** next to your main goal, pick something specific, for example ten pull-ups in a row or a human flag, and the coach practises the steps to it with you.
- **Catalog with over 1,100 variants,** filtered by your equipment. Each has instructions and a technical review with evidence, dosage and safety notes.
- **3D view** for 1072 exercises, with the equipment at the same scale, breathing cues and the muscles involved.
- **Bouldering and other activities:** you enter them, and the coach keeps free before and after what you need.
- **Custom sessions and exercises,** and **grip training** with timer and signal tones.
- **Progress:** body areas, development of each exercise, tests and a yearly look back; export as CSV and PDF.
- **Without a network:** suggestion, session and catalog also work in a basement without reception. The app syncs as soon as there is a network again.
- **Several people:** local accounts with a second factor, or sign-in through Nextcloud or any other OpenID Connect provider. The admin creates the accounts.
- **Interface** for other apps, for example for nutrition and health (off by default).

<p align="center">
  <img src="docs/bilder/fortschritt.png" width="24%" alt="Page „Fortschritt“ (progress): 87 minutes this week, trained body areas and the development of each exercise.">
  <img src="docs/bilder/training.png" width="24%" alt="Page „Training“: a custom session and the month with training and bouldering days.">
  <img src="docs/bilder/unterziel-neu.png" width="24%" alt="New sub-goal: hold a human flag for 5 seconds per side, below are the number to set and well-known skills.">
  <img src="docs/bilder/unterziel.png" width="24%" alt="Sub-goal of ten pull-ups: a mountain with three routes to the summit, 2 of 6 steps are done.">
</p>
<p align="center">
  <img src="docs/bilder/rechner.png" width="98%" alt="The same app on the computer: the question about your time on the left, the week, the last sessions and the sub-goal on the right.">
</p>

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

Then open `https://sport.example.org`, sign in as the admin, set a password of your own and set up the second factor. Everything else is in the [installation guide](docs/en/installation.md).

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
