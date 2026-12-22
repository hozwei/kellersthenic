# Sicherheit im Betrieb

[Übersicht](../../README.md) · [English](../en/security.md)

Diese Seite beschreibt, wie Kellersthenic Konten, Sitzungen und Daten schützt, welche Grenzen gelten und was der Betreiber beitragen muss. Lücken meldest du vertraulich nach [SICHERHEIT.md](../../SICHERHEIT.md). Geprüft ist Kellersthenic gegen OWASP ASVS 5.0, Stufe 2 (Abschnitt [Prüfung](#prüfung)).

## Anmeldewege

| Weg | Wer | Stärke und Schutz |
|---|---|---|
| Name, Passwort und zweiter Faktor | Konten, die ein Admin anlegt | Passwort ab 10 Zeichen und Code aus einer Authenticator-App (TOTP, Pflicht); Schutz gegen Erraten (unten); Sitzung 30 Tage ab der letzten Nutzung, höchstens 90 Tage |
| OpenID Connect (z. B. Nextcloud) | Mitglieder einer festgelegten Gruppe beim Anbieter | so stark wie die Anmeldung beim Anbieter (dort auch ein zweiter Faktor); Gruppe bei jeder Anmeldung geprüft; Sitzung höchstens `KS_OIDC_SITZUNG_TAGE` (Vorgabe 14 Tage) |
| Token einer Verbindung | andere App (nur wenn ein Admin eine Verbindung anlegt) | 256 Bit zufällig, gespeichert als SHA-256; nur zugeordnete Personen und freigegebene Felder; Ratengrenze |
| Befehle im Container | wer den Rechner verwaltet | `kellersthenic admin-passwort <name>` setzt ein Einmalpasswort, `kellersthenic totp-zuruecksetzen <name>` den zweiten Faktor; wer Docker bedienen darf, hat ohnehin Zugriff auf alle Daten |

## Zweiter Faktor

Jedes Konto, das sich mit Name und Passwort anmeldet, braucht einen zweiten Faktor: einen Code aus einer Authenticator-App (TOTP nach RFC 6238: HMAC-SHA-1, 6 Stellen, 30 Sekunden). Konten, die sich nur über OpenID Connect anmelden, brauchen ihn nicht; dort gilt der zweite Faktor des Anbieters (Nextcloud bietet ihn an, der Betreiber sollte ihn dort verlangen).

- **Einrichten:** Nach dem ersten Passwort (und nach dem Wechsel eines Einmalpassworts) zeigt die App eine Pflichtseite mit QR-Code und Schlüssel zum Abtippen. Bestätigt wird mit einem Code aus der App. Ohne erneutes Passwort geht das nur in den ersten 10 Minuten der Sitzung; eine ältere Sitzung (z. B. von vor dem Update) fragt nach dem Passwort, damit ein entwendetes Sitzungscookie allein keinen fremden Faktor an das Konto bindet. Bis dahin erlaubt die Sitzung nur das Einrichten, das eigene Konto, die angemeldeten Geräte und das Abmelden. Mit dem Einrichten enden alle Sitzungen des Kontos, das Gerät bekommt eine neue.
- **Anmelden:** Stimmt das Passwort, entsteht noch keine Sitzung, nur ein Zwischenschritt (eigenes Cookie `__Host-ksz`, 256 Bit zufällig, in der Datenbank als SHA-256, an das Konto gebunden, 5 Minuten, einmal verwendbar). Erst der Code öffnet die Sitzung.
- **Ein Code gilt einmal:** Angenommen wird der Code des aktuellen Zeitschritts und je eines Schritts davor und danach (Abweichung der Uhr am Handy, RFC 6238 Abschnitt 5.2). Ein Code ist dadurch bis zu rund 90 Sekunden gültig statt 30 (ASVS 6.5.5); bewusst so, weil Uhren am Handy oft einige Sekunden abweichen, und ausgeglichen dadurch, dass jeder Code nur einmal gilt. Der zuletzt angenommene Schritt wird gespeichert; derselbe oder ein älterer Code gilt danach nicht mehr, auch nicht bei gleichzeitigen Anfragen.
- **Raten:** Falsche Codes zählen in dieselbe Sperre wie falsche Passwörter (unten). Nach 5 falschen Codes endet der Zwischenschritt. Ein richtiges Passwort allein leert den Zähler nicht, erst die vollständige Anmeldung. Zusätzlich zählt jedes Konto falsche TOTP-Codes ohne Ablauf; nach 50 ohne vollständige Anmeldung gilt nur noch ein Wiederherstellungscode, bis ein Admin den zweiten Faktor zurücksetzt (NIST SP 800-63B: höchstens 100).
- **Wiederherstellungscodes:** Beim Einrichten zeigt die App 10 Codes einmal an (je 25 Zeichen, 125 Bit). Jeder gilt einmal anstelle des TOTP-Codes. Gespeichert wird nur ihr SHA-256. Neue Codes (die alten verfallen) und ein neues Einrichten gehen unter **Konto** nur mit dem Passwort.
- **Handy und Codes verloren:** Ein Admin setzt den zweiten Faktor unter **Benutzer** zurück, nachdem er sich vergewissert hat, dass die Person selbst fragt (persönlich oder am Telefon, nicht nur per Mail). Alle Sitzungen der Person enden, bei der nächsten Anmeldung richtet sie ihn neu ein. Den ersten Admin setzt nur `kellersthenic totp-zuruecksetzen <name>` im Container zurück. Ein zurückgesetztes Passwort lässt den zweiten Faktor stehen.
- **Speicherung des Schlüssels:** Ein TOTP-Schlüssel muss für die Prüfung lesbar sein und lässt sich nicht hashen. Er liegt mit AES-256-GCM verschlüsselt in der Datenbank, die Konto-ID ist als zusätzliche Daten eingebunden (ein Schlüssel lässt sich nicht in ein anderes Konto kopieren). Den Schlüssel dafür liefert `KS_TOTP_SCHLUESSEL_DATEI` als Docker-Secret, getrennt von Datenbank und Sicherungen: Ein Abzug der Datenbank oder eine Sicherung allein verrät keinen TOTP-Schlüssel. Fehlt die Variable, erzeugt der Server einen Schlüssel in der Datenbank (Hinweis im Log); das schützt dann nicht gegen einen Abzug der Datenbank.
- **Protokoll:** Einrichten, neue Codes, Zurücksetzen und Anmeldungen mit Art des zweiten Faktors stehen im Protokoll; eine Anmeldung mit Wiederherstellungscode steht zusätzlich als Warnung im Log.

## Schutz gegen Erraten und gegen böswillige Sperren

- **Sperre je Name:** Nach 5, 10 und 15 Fehlversuchen in einer Stunde ist der Name 1, 5 und 15 Minuten gesperrt. Fehlversuche sind falsche Passwörter, falsche Codes des zweiten Faktors und ein falsches Passwort beim Passwortwechsel oder vor einer Änderung des zweiten Faktors.
- **Gerätekennung:** Nach einer erfolgreichen Anmeldung bekommt der Browser ein zufälliges Cookie (`__Host-ksg`, 365 Tage, in der Datenbank nur als SHA-256). Kommt eine Anmeldung mit gültiger Kennung desselben Kontos, zählen nur die Fehlversuche dieser Kennung. Wer einen Namen von außen sperren will, sperrt damit nur Browser ohne Kennung; bekannte Geräte melden sich weiter an (Verfahren nach OWASP „Device Cookies“). Ein Browser merkt sich die Kennung von bis zu fünf Konten, damit auf einem gemeinsamen Gerät niemand die Kennung der anderen verdrängt.
- **Eine Prüfung je Name zur Zeit:** Gleichzeitige Versuche für denselben Namen warten aufeinander, mehr als 10 wartende werden abgewiesen. Höchstens zwei Passwortprüfungen laufen gleichzeitig (jede braucht 128 MiB). Warten mehrere, kommen bekannte Geräte und Passwortwechsel zuerst an die Reihe.
- **Ratengrenze je Adresse:** 20 Anmeldungen, 20 Codes des zweiten Faktors und 10 Passwortwechsel je Minute; IPv6 zählt je /64. Hinter einem Reverse Proxy gilt die Adresse aus `X-Forwarded-For` nur mit `KS_PROXY`.
- **Gleiche Antwort und Antwortzeit** für unbekannte Namen und falsche Passwörter.

## Passwortregeln

- 10 bis 200 Zeichen, keine Pflicht zu Sonderzeichen oder Ziffern, kein Ablaufdatum (NIST SP 800-63B).
- Abgelehnt werden die 10.000 häufigsten Passwörter ab 10 Zeichen aus Sammlungen veröffentlichter Passwörter (SecLists, MIT) und Passwörter, die eines dieser **Kontextwörter** enthalten: `kellersthenic`, den Benutzernamen, den Anzeigenamen, die E-Mail-Adresse und ihre Teile ab 4 Zeichen.
- Vom System erzeugte Passwörter (neues Konto, Zurücksetzen, erster Admin, Befehl) gelten 72 Stunden und müssen beim ersten Anmelden geändert werden.
- Gespeichert wird nur ein scrypt-Hash; ändern sich die Parameter, wird beim nächsten Anmelden neu gehasht.

## Sitzungen

- Sitzungs-Cookie `__Host-ks` (`HttpOnly`, `Secure`, `SameSite=Lax`), 256 Bit zufällig, in der Datenbank nur als SHA-256.
- **Dauer:** 30 Tage ab der letzten Nutzung, höchstens 90 Tage (OIDC: höchstens `KS_OIDC_SITZUNG_TAGE`). Das ist länger als NIST SP 800-63B für Stufe 2 vorsieht (24 Stunden); es entspricht Stufe 1 (30 Tage). Grund: Training am Handy, oft im Keller ohne Netz; eine Sitzung, die mitten in der Woche abläuft, ließe Daten auf dem Gerät liegen. Ausgleich: Jede Person sieht unter **Mehr → Konto → Angemeldete Geräte** alle ihre Sitzungen und meldet einzelne oder alle anderen ab; Admins melden eine Person mit **Überall abmelden** ab.
- **Mehrere Sitzungen** (Handy, Rechner) sind erlaubt. Alle anderen enden beim Passwortwechsel, beim Einrichten des zweiten Faktors, bei einem Rollenwechsel, beim Deaktivieren und beim Zurücksetzen des Passworts oder des zweiten Faktors; eine neue Anmeldung im selben Browser beendet die alte Sitzung.
- **OIDC:** Eine Sitzung hängt nach der Anmeldung nicht mehr am Anbieter. Wer beim Anbieter gesperrt wird oder die Gruppe verlässt, kommt nach Ablauf von `KS_OIDC_SITZUNG_TAGE` nicht mehr hinein; sofort wirkt **Überall abmelden** oder **Deaktivieren** in Kellersthenic. Nach dem Abmelden verlangt die nächste Anmeldung in diesem Browser beim Anbieter ein neues Ausweisen (`prompt=login`); ob er das beachtet, entscheidet der Anbieter. Auf einem geteilten Gerät deshalb auch beim Anbieter abmelden.
- **CSRF:** Jede schreibende Anfrage muss die Herkunft (`Origin`) der App tragen.

## Daten und Schutzstufen

| Stufe | Daten | Schutz |
|---|---|---|
| hoch (Gesundheit) | Profil (Größe, Geburtsjahr, Beschwerden, Einschränkungen), Messwerte (Gewicht, Umfänge, Ruhepuls …) | nur die Person selbst und Admins; jeder Blick eines Admins auf fremde Daten und jeder Export fremder Daten steht im Protokoll; an Verbindungen nur Größe und Geburtsjahr aus dem Profil |
| mittel | Trainingsdaten (Einheiten, Sätze, Ziele, Sporttage, Coach), eigene Übungen, Konto (Name, Anzeigename, E-Mail) | nur die Person und Admins; eigene Übungen sehen andere erst nach Freigabe durch einen Admin |
| öffentlich | Übungskatalog, Geräte, 3D-Ansicht, Beschreibung der Schnittstelle | ohne Anmeldung die Dateien der App, die 3D-Ansicht und die Beschreibung der Schnittstelle (sie enthalten keine persönlichen Daten); Katalog und Geräte erst nach der Anmeldung |

- **Auf dem Server:** in PostgreSQL, im internen Docker-Netz ohne Weg nach außen. Die Sicherungen sind nicht verschlüsselt; wer sie außer Haus lagert, verschlüsselt sie (z. B. mit `age` oder einem verschlüsselten Datenträger).
- **Auf dem Gerät:** Für das Training ohne Netz liegen die eigenen Daten in IndexedDB, Name, Anzeigename und Rolle in `localStorage`. Beim Abmelden löscht die App alles, auch Filter, angefangene Eingaben und laufende Timer, ebenso in anderen offenen Fenstern; nur die Wahl von Hell oder Dunkel bleibt. Endet die Sitzung auf dem Server (abgelaufen, abgemeldet, deaktiviert), löscht sie die Daten beim nächsten Öffnen, wenn keine Änderungen mehr auf die Übertragung warten. Auf einem geteilten Gerät deshalb nach dem Training abmelden.
- **Im Browser-Cache:** Antworten der API tragen `Cache-Control: no-store`.

## Aufbewahrung

| Was | Wie lange |
|---|---|
| Gelöschte Einträge (Messwerte, Einheiten …) | 30 Tage mit Inhalt (Abgleich der Löschung auf anderen Geräten, Wiederherstellen), danach entfernt; ein Gerät mit älterem Stand lädt dann alles neu |
| Gelöschte eigene Übungen | 30 Tage mit Inhalt, danach entfernt, außer eine Einheit der letzten 401 Tage oder eine Vorlage nennt sie: dann bleibt nur, was der Coach braucht (Art, Seite, Stufe, Technik), höchstens 2.000 je Person; sie zählen nicht mehr gegen die Grenze von 500 eigenen Übungen |
| Unterlegene Fassungen aus gleichzeitigen Änderungen | 90 Tage, höchstens 1.000 je Person |
| Protokoll (Anmeldungen, Verwaltung, Zugriffe auf fremde Daten) | 365 Tage |
| Fehlversuche der Anmeldung | 1 Tag |
| Abgelaufene Sitzungen und Gerätekennungen | werden nachts entfernt |
| Nächtliche Sicherungen | `KS_SICHERUNG_ANZAHL` Tage (Vorgabe 14); gelöschte Daten stecken so lange noch darin |
| Konto | bis ein Admin es löscht; dann alle Daten der Person |

## Grenzen

| Grenze | Wert |
|---|---|
| Größe einer Anfrage | 256 KB; Abgleich 4 MB mit höchstens 300 Änderungen; Verbindungen 1 MB |
| Einträge je Person | je Bereich eine Zahl von Einträgen und eine Menge Text (gezählt in Byte, gelöschte Einträge zählen mit): Sätze, Rückmeldungen und Übungen der Einheiten je 100.000 (Übungen der Einheiten 16 MB), Einheiten 20.000 (4 MB), Messwerte und Sporttage je 20.000 (2 MB), Testergebnisse 10.000, Entscheidungen des Coachs 20.000 (32 MB), eigene Übungen und Vorlagen je 500 (4 MB), Ziele 500 (2 MB). Ist eine Grenze erreicht, nimmt der Abgleich dort nichts Neues an und lässt Einträge nicht weiter wachsen; ändern, kürzen und löschen gehen weiter. Gelöschte eigene Übungen bleiben (sie stehen im Verlauf anderer) und zählen dauerhaft mit |
| Antworten | höchstens 1.000 Zeilen und 4 MB Inhalt je Abruf des Abgleichs, danach weiter mit `stand`; unterlegene Fassungen 1 MB je Abruf |
| Gleichzeitig je Person | Abgleich, Vorschlag des Coachs, Geräteauswahl und Verbindungen laufen für eine Person nacheinander; warten schon 10 Anfragen, kommt 429 |
| Export | höchstens 50.000 Zeilen und 24 MB je Export (für alle Personen zusammen), sonst einen kürzeren Zeitraum wählen; ein Export zur Zeit |
| Vorschlag des Coachs im Server | höchstens 20.000 Übungen und 80.000 Sätze in den letzten 400 Tagen |
| Ratengrenzen je Adresse und Minute | Anmeldung 20, Code des zweiten Faktors 20, Passwortwechsel 10, Abgleich 120, Export 10, Verbindungen 120, Geräteauswahl 60, unterlegene Fassungen 120, OIDC 30 |

Aufwändig sind die Passwortprüfung (scrypt, 128 MiB), der Export als PDF und als ZIP für alle Personen, die Sicherung und das Einlesen des Katalogs beim Start. Für den Container gelten in der Compose-Datei 1 GB Speicher und 256 Prozesse.

## Wer was ändern darf

- **Benutzer:** nur die eigenen Daten und eigenen Übungen; ob eine eigene Übung für alle sichtbar wird, entscheidet ein Admin.
- **Admins:** Benutzer, Rollen, Gerätebestand, Anpassungen am Katalog, Freigabe eigener Übungen, Verbindungen, Sicherungen; fremde Trainingsdaten nur lesen (Protokoll). Den ersten Admin kann niemand herabstufen, deaktivieren oder löschen.
- **Verbindungen:** lesen nur die freigegebenen Bereiche (Messwerte, Sporttage, Einheiten ohne Notiz und Ort, aus dem Profil Größe und Geburtsjahr) der zugeordneten Personen und schreiben nur Messwerte und Sporttage.
- **Nur der Server setzt:** Kennungen der Person, Änderungsnummer, Version, Herkunft, Prüfstatus eigener Übungen, Zeitstempel der Löschung.

## Kryptografie und Schlüssel

| Zweck | Verfahren | Schlüssel und Wechsel |
|---|---|---|
| Passwörter | scrypt (N=2^17, r=8, p=1, Salz 16 Byte, Hash 64 Byte) | kein Schlüssel; neue Parameter wirken beim nächsten Anmelden |
| Sitzung, Zwischenschritt der Anmeldung, Gerätekennung, Token der Verbindungen | 32 zufällige Byte (`crypto.randomBytes`), gespeichert als SHA-256 | Sitzungen enden nach ihrer Dauer; Tokens wechselt ein Admin unter **Verbindungen** |
| Zweiter Faktor | TOTP (RFC 6238, HMAC-SHA-1, 160-Bit-Schlüssel aus `crypto.randomBytes`); Schlüssel mit AES-256-GCM verschlüsselt, Schlüssel dafür per HKDF-SHA-256 aus `KS_TOTP_SCHLUESSEL`; Wiederherstellungscodes 125 Bit, gespeichert als SHA-256 | `totp_schluessel.txt` als Docker-Secret, getrennt von den Sicherungen aufbewahren. Geht sie verloren oder ändert sie sich, gelten die eingerichteten zweiten Faktoren nicht mehr (Anmeldung mit Fehler im Log); dann `kellersthenic totp-zuruecksetzen <name>` je Konto |
| Zwischencookie der OIDC-Anmeldung | HMAC-SHA-256 (signiertes Cookie, 10 Minuten) | Geheimnis entsteht beim ersten Start in der Tabelle `einstellung` (`cookie_geheimnis`); Wechsel: Zeile löschen und neu starten (betrifft nur laufende Anmeldungen) |
| OIDC | Autorisierungscode mit PKCE (S256), `state`, `nonce`; Signatur des ID-Tokens mit den Schlüsseln des Anbieters (`KS_OIDC_ALG`, Vorgabe RS256) | Client-Secret als Docker-Secret; Wechsel beim Anbieter und in der Secret-Datei |
| Transport | TLS am Reverse Proxy; zwischen Proxy und App HTTP im eigenen Netz, mit `KS_PROXY` nur vom Proxy | Zertifikat verwaltet der Proxy |
| Datenbank | Passwort als Docker-Secret, Rolle `kellersthenic` ohne Superuser-Rechte | Wechsel: `ALTER ROLE kellersthenic PASSWORD '…'` im Dienst `db` (`docker compose exec db psql -U postgres -d kellersthenic`), dann `db_passwort.txt` ersetzen und `docker compose up -d` |

## Ausgehende Verbindungen

Im Betrieb baut Kellersthenic nur Verbindungen zum OIDC-Anbieter auf (Discovery, Token, Schlüssel, Benutzerinfos), und nur wenn OIDC eingeschaltet ist. Es gibt keine Telemetrie und keine Abfrage von Updates. Die Datenbank hängt in einem internen Netz ohne Weg nach außen. Beim Bau des Image lädt der Bau das Modell-Paket der 3D-Ansicht aus den Releases dieses Repos und prüft seine Prüfsumme.

## Protokoll

- **Log des Containers** (`docker compose logs kellersthenic`): JSON-Zeilen, je Anfrage Methode, Pfad, Status, Dauer, Adresse und Benutzer-ID. Sicherheitsereignisse tragen das Feld `sicherheit` (z. B. `anmeldung.erfolg`, `anmeldung.fehlschlag`, `anmeldung.gesperrt`, `fehler.herkunft`, `nicht_vom_proxy`, `verbindung.token`); abgelehnte Zugriffe stehen als Warnung darin. Nie im Log: Passwörter, eingegebene Namen ohne Konto, Cookies, Tokens, der Inhalt von Anfragen und Datenzeilen aus Fehlern der Datenbank und beim OIDC-Rückruf die Abfrage (`code`, `state`). Einzige Ausnahme ist das einmalige Passwort des ersten Admins, wenn keines vorgegeben ist (gilt 72 Stunden). Das Log lesen nur, wer Docker bedienen darf. Die Compose-Datei begrenzt es auf 5 Dateien zu 10 MB je Dienst (`logging`); sind sie voll, fallen die ältesten Einträge heraus, mit der Zeit auch das einmalige Passwort.
- **Tabelle `protokoll`:** Anmeldungen, Abmeldungen, Verwaltung (Benutzer, Rollen, Passwörter, Verbindungen), Zugriffe und Exporte fremder Daten, mit Zeit, wer und Ziel, bei Anmeldungen mit Adresse; 365 Tage. Nach dem Löschen einer Person bleiben ihre Einträge ohne Namen bis zum Ablauf stehen. Die Tabelle liegt in derselben Datenbank wie die Daten; wer sie getrennt aufbewahren will, leitet das Log des Containers an ein eigenes System weiter.

## Updates und Lücken

- Jeder Bau prüft die Abhängigkeiten, auch die in der App verbauten (`npm audit`), den Code (CodeQL) und das Image (Trivy; hohe und kritische Lücken mit verfügbarer Behebung brechen ab). Jede Nacht wird das veröffentlichte Image erneut geprüft.
- **Fristen:** kritische Lücken innerhalb von 7 Tagen, hohe innerhalb von 14 Tagen, alle anderen mit der nächsten Version. Lücken ohne Behebung beim Hersteller (`ignore-unfixed`) werden beobachtet und mit der Behebung übernommen.
- Basis-Images sind über ihren Digest festgehalten und werden vor jeder Version aufgefrischt, ebenso die Images der Bauwerkzeuge (BuildKit, Erzeuger der SBOM; `werkzeuge/basis-digests.mjs` frischt Dockerfile und Workflows auf); Abhängigkeiten haben feste Versionen (`package-lock.json` mit Prüfsummen), GitHub-Actions feste Commits.
- **Ablauf einer Version:** Die CI legt das Image zuerst nur unter seinem Digest ab, ohne Tag. amd64 und arm64 werden nativ auf eigenen Runnern gebaut (kein Emulator) und zu einem Index zusammengeführt. Erst wenn der Scan beider Plattformen und ein Probestart mit `compose.yaml` (Start, Sicherung, Wiederherstellung) auf beiden Plattformen bestanden sind, signiert sie den Index und jedes Plattform-Image und setzt danach die Tags auf genau diesen Digest. Scan und Probestart laufen in eigenen Jobs, die das Image nur lesen dürfen; signieren und taggen darf nur der letzte Schritt. Ein Tag `v1.4.2` muss zur Version in `package.json` passen.
- **Image prüfen:** Jedes Image ist signiert (cosign, ohne Schlüssel über GitHub) und hat eine Stückliste (SBOM) und einen Herkunftsnachweis:

  ```sh
  cosign verify ghcr.io/hozwei/kellersthenic:<version> \
    --certificate-identity-regexp '^https://github\.com/hozwei/kellersthenic/\.github/workflows/ci\.yml@refs/(tags/v.*|heads/main)$' \
    --certificate-oidc-issuer https://token.actions.githubusercontent.com
  ```

## Was der Betreiber tun muss

- HTTPS am Reverse Proxy, `KS_PROXY` auf dessen Adresse, Port 8080 nicht offen ins Netz ([Installation](installation.md)).
- `db_passwort.txt` und `totp_schluessel.txt` mit langem Zufallswert, Besitzer UID 1000, Rechte 400 ([Installation](installation.md)); `totp_schluessel.txt` getrennt von den Sicherungen aufbewahren.
- Beim OIDC-Anbieter einen zweiten Faktor verlangen.
- Datenträger und Sicherungen außer Haus verschlüsseln.
- Updates einspielen ([Betrieb](betrieb.md#update)).
- Den ersten Admin mit einem eigenen Namen anlegen und das Einmalpasswort sofort ändern.

## Prüfung

Vor der ersten Version wurde Kellersthenic gegen alle Anforderungen der Stufen 1 und 2 von OWASP ASVS 5.0.0 geprüft (Kapitel V1 bis V16; V17 WebRTC nicht verwendet), je Anforderung mit Beleg im Code. Die Befunde sind behoben oder hier mit Begründung beschrieben (Länge der Sitzungen, Protokoll in derselben Datenbank, unverschlüsselte Sicherungen, HTTP zwischen Proxy und App im eigenen Netz).
