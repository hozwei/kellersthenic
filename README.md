# Kellersthenic

**Offene Plattform für den Sport zuhause.** · [English version](README.en.md)

Kellersthenic ist eine Webapp für das Training mit den Geräten, die du zuhause hast: im Keller, im Garten oder ganz ohne Gerät. Du sagst, wie viel Zeit du hast. Der Coach stellt daraus eine Einheit zusammen, und die App führt dich Satz für Satz hindurch. Du installierst sie selbst mit einer Compose-Datei; alle Daten bleiben auf deinem Server.

<p align="center">
  <img src="docs/bilder/heute.png" width="24%" alt="Seite „Heute“: Wie viel Zeit hast du? Gewählt sind 30 Minuten im Keller, darunter die letzten 14 Tage.">
  <img src="docs/bilder/vorschlag.png" width="24%" alt="Vorschlag des Coachs: 30 Minuten mit vier Übungen, die erste für das Unterziel Klimmzug, bei einer ein freiwilliger nächster Schritt.">
  <img src="docs/bilder/einheit.png" width="24%" alt="Laufende Einheit: Rumänisches Kreuzheben, Satz 2 von 2 mit 9 Wiederholungen und 16 kg.">
  <img src="docs/bilder/uebung-3d.png" width="24%" alt="Übungsseite Latzug sitzend: 3D-Figur von schräg hinten an Griff und Bank, der Latissimus ist rot markiert.">
</p>

## Was die App kann

- **Vorschlag für heute:** Der Coach richtet sich nach deinen Zielen, Geräten und Terminen und nach dem, was du zuletzt geschafft hast. Er begründet seine Wahl; mehr Gewicht oder Wiederholungen sind immer ein Angebot.
- **Einheit Schritt für Schritt:** ein Satz nach dem anderen, Pause mit Uhr, Halteübungen mit Signal. Übungen lassen sich tauschen, auslassen und verschieben.
- **Unterziele:** Nimm dir neben dem Hauptziel etwas Bestimmtes vor, zum Beispiel zehn Klimmzüge am Stück oder eine Human Flag, und der Coach übt die Schritte dorthin mit dir.
- **Katalog mit über 1.100 Ausführungen,** gefiltert nach deinen Geräten. Jede hat eine Anleitung und eine fachliche Prüfung mit Belegen, Dosierung und Sicherheitshinweisen.
- **3D-Ansicht** für 1072 Übungen, mit den Geräten im gleichen Maßstab, Atemhinweisen und den beteiligten Muskeln.
- **Bouldern und andere Aktivitäten:** Du trägst sie ein, der Coach hält davor und danach frei, was du brauchst.
- **Eigene Einheiten, eigene Übungen** und **Grifftraining** mit Timer und Signaltönen.
- **Fortschritt:** Körperbereiche, Entwicklung je Übung, Tests und Jahresrückblick; Export als CSV und PDF.
- **Ohne Netz:** Vorschlag, Einheit und Katalog gehen auch im Keller ohne Empfang. Abgeglichen wird, sobald wieder Netz da ist.
- **Mehrere Personen:** lokale Konten mit zweitem Faktor oder Anmeldung über Nextcloud und jeden anderen OpenID-Connect-Anbieter. Konten legt der Admin an.
- **Schnittstelle** für andere Apps, zum Beispiel für Ernährung und Gesundheit (ab Werk aus).

<p align="center">
  <img src="docs/bilder/fortschritt.png" width="24%" alt="Seite „Fortschritt“: 87 Minuten in dieser Woche, trainierte Körperbereiche und Entwicklung je Übung.">
  <img src="docs/bilder/training.png" width="24%" alt="Seite „Training“: eine eigene Einheit und der Monat mit Trainings- und Bouldertagen.">
  <img src="docs/bilder/unterziel-neu.png" width="24%" alt="Neues Unterziel: „Ich will 5 s Human Flag je Seite halten“, darunter die Zahl zum Einstellen und bekannte Fertigkeiten.">
  <img src="docs/bilder/unterziel.png" width="24%" alt="Unterziel „10 × Klimmzug“: ein Berg mit drei Routen zum Gipfel, 2 von 6 Schritten sind geschafft.">
</p>
<p align="center">
  <img src="docs/bilder/rechner.png" width="98%" alt="Dieselbe App am Rechner: links die Frage nach der Zeit, rechts die Woche, die letzten Einheiten und das Unterziel.">
</p>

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

Danach `https://sport.example.org` öffnen, mit dem Admin anmelden, ein eigenes Passwort und den zweiten Faktor einrichten. Alles Weitere steht in der [Installation](docs/de/installation.md).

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
