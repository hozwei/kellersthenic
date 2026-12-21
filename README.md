# Kellersthenic

**Offene Plattform für den Sport zuhause.** · [English version](README.en.md)

Kellersthenic ist eine Webapp für das Training mit den Geräten, die du zuhause hast: im Keller, im Garten oder ganz ohne Gerät. Du installierst sie selbst mit einer Compose-Datei. Jede Installation hat ihre eigene Benutzerverwaltung, und alle Daten bleiben auf deinem Server.

- **Übungskatalog mit über 1.200 Ausführungen**, gefiltert nach den Geräten, die du wählst. Jede Ausführung trägt eine fachliche Prüfung mit Belegen, Dosierung je Stufe und Sicherheitshinweise.
- **3D-Ansicht** für ausgewählte Übungen mit zwei Figuren, Geräten im gleichen Maßstab und Hinweisen zum Ein- und Ausatmen in jeder Phase.
- **Coach**, der aus deinen Zielen, Sporttagen (Voreinstellung: Bouldern), Geräten und deinem Verlauf die Einheit für heute vorschlägt. „Heute frei“, „Heute ist etwas anders“, Wunschtage, persönliche Erholungsabstände und freiwillige nächste Schritte gehören dazu.
- **Eigene Einheiten** mit Vorschau (Geräte, Bereiche, Dauer), Fassungen und derselben Prüfung wie beim Vorschlag des Coachs; in der Einheit heute tauschen, auslassen oder ausblenden.
- **Tests:** Grundtest, Zusatztests nach Zielen und Geräten, geführter Zugkrafttest und eine Auswertung über Termine.
- **Training ohne Netz** am Handy: Einheit vorher laden, im Keller ohne Empfang erfassen, später abgleichen.
- **Grifftraining mit Timer:** eigene Halte- und Intervallfolgen fürs Fingerboard, große Anzeige, unterscheidbare Signaltöne, hält bei Unterbrechungen sicher an; erst deine Rückmeldung schreibt in den Verlauf.
- **Freiwilliges Profil** mit Messwerten (ab Werk verborgen), Verlaufskurven und Jahresrückblick.
- **Eigene Übungen** anlegen und einem Admin zur Freigabe für alle schicken.
- **Export** deiner Daten als CSV (öffnet direkt in Excel) und als PDF-Bericht.
- **Anmeldung** mit lokalen Konten oder über Nextcloud bzw. jeden anderen OpenID-Connect-Anbieter. Es gibt kein Registrierungsformular; Konten legt der Admin an.
- **Schnittstelle** für eine Verbindung mit anderen Apps, zum Beispiel einer Ernährungs- und Gesundheits-App (ab Werk aus).

Die Oberfläche ist auf Deutsch. Weitere Sprachen lassen sich ohne Änderung am Code ergänzen ([Anleitung](docs/de/sprache.md)).

## Schnellstart

Voraussetzung: ein Rechner mit Docker und Docker Compose (ab 2.23.1), eine eigene Adresse (z. B. `sport.example.org`) und ein Reverse Proxy mit HTTPS davor.

```sh
mkdir kellersthenic && cd kellersthenic
curl -fsSLO https://raw.githubusercontent.com/hozwei/kellersthenic/main/compose.yaml
openssl rand -base64 32 > db_passwort.txt
openssl rand -base64 32 > totp_schluessel.txt
chmod 400 db_passwort.txt totp_schluessel.txt
sudo chown 1000:1000 db_passwort.txt totp_schluessel.txt   # der Dienst liest sie als UID 1000
# In compose.yaml KS_URL und KS_ADMIN_NAME anpassen, dann:
docker compose up -d
docker compose logs kellersthenic | grep -i passwort   # einmaliges Passwort des ersten Admins
```

Danach `https://sport.example.org` öffnen, mit dem Admin anmelden und ein eigenes Passwort festlegen. Alles Weitere steht in der [Installation](docs/de/installation.md).

## Dokumentation

| Für | Seite |
|---|---|
| Installieren | [Installation](docs/de/installation.md) · [Umgebungsvariablen](docs/de/installation.md#umgebungsvariablen) |
| Betreiben | [Sicherung, Wiederherstellung und Update](docs/de/betrieb.md) |
| Admins | [Administration](docs/de/administration.md) · [Anmeldung über Nextcloud Schritt für Schritt](docs/de/oidc-nextcloud.md) |
| Trainierende | [Benutzerhandbuch](docs/de/handbuch.md) · [Wie die Übungen geprüft sind](docs/de/fachliche-pruefung.md) · [Geräte](docs/de/geraete.md) |
| Andere Apps anbinden | [Schnittstelle](docs/de/schnittstelle.md) · [OpenAPI](docs/openapi.json) |
| Selbst weiterentwickeln | [Entwickeln](docs/de/entwickeln.md) · [Sprache ergänzen](docs/de/sprache.md) |
| Sicherheit | [Sicherheit im Betrieb](docs/de/sicherheit.md) · [Lücken melden](SICHERHEIT.md) |
| Lizenzen und Dank | [LICENSE](LICENSE) · [NENNUNGEN.md](NENNUNGEN.md) · [Quellen und Dank](docs/de/quellen-und-dank.md) |

## Keine Issues und keine Pull Requests

Dieses Repo ist eine **Quelle zum Nutzen und Forken**. Issues und Pull Requests sind geschlossen, und Beiträge werden nicht übernommen. Jede Installation bleibt für sich; aus der App geht nichts an das Projekt zurück. Wer etwas ändern oder erweitern möchte, forkt das Repo und macht daraus sein eigenes Projekt. Die Seite [Entwickeln](docs/de/entwickeln.md) erklärt, wie das geht.

Sicherheitslücken meldest du vertraulich, wie in [SICHERHEIT.md](SICHERHEIT.md) beschrieben.

## Hinweis zur Gesundheit

Kellersthenic ersetzt keine ärztliche, physiotherapeutische oder trainerische Beratung. Die Prüfung der Übungen ist keine Freigabe durch eine Fachperson und keine medizinische Freigabe. Trainiere nur, wenn du dich gesund fühlst, und brich bei Schmerzen ab.

## Lizenz

Code, Daten und Texte des Projekts stehen unter der [MIT-Lizenz](LICENSE). Fremde Teile behalten ihre eigene Lizenz (unter anderem Figuren und Atlanten unter CC BY 4.0, die Schrift Manrope unter der SIL Open Font License); alle Nennungen stehen in [NENNUNGEN.md](NENNUNGEN.md).
