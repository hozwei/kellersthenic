# Sicherheit

[Übersicht](README.md) · English below

## Lücken melden

Bitte melde Sicherheitslücken **vertraulich** über die Funktion „Report a vulnerability“ im Reiter **Security** dieses Repos (GitHub Private Vulnerability Reporting). Issues und Pull Requests sind geschlossen; öffentliche Meldungen anderswo bitte erst nach einer Lösung.

Hilfreich sind: betroffene Version, Schritte zum Nachstellen, Auswirkung. Du bekommst eine Antwort über dieselbe Meldung. Behobene Lücken stehen in den Release-Hinweisen und als Security Advisory im Repo.

Unterstützt wird jeweils die neueste Version. Wer einen Fork betreibt, ist für dessen Sicherheit selbst verantwortlich.

## Wie Kellersthenic geschützt ist

- **Anmeldung:** Passwörter mit scrypt (OWASP-Empfehlung), Mindestlänge 10, Abgleich mit 10.000 häufigen Passwörtern und Kontextwörtern, wachsende Sperre nach Fehlversuchen mit Gerätekennung gegen böswillige Sperren, gleiche Antwortzeit für unbekannte Namen, Einmalpasswörter 72 Stunden. Sitzungen als zufälliges Cookie `__Host-ks` (`HttpOnly`, `Secure`, `SameSite=Lax`), in der Datenbank nur als SHA-256. OpenID Connect mit PKCE, `state` und `nonce`, Gruppenprüfung bei jeder Anmeldung.
- **Rechte:** Jede Route hat ein festes Recht; geprüft wird vor den Eingaben. Persönliche Daten gehören einer Person; nur Admins sehen fremde Daten, und jeder solche Zugriff steht im Protokoll. Der erste Admin ist in der Datenbank gegen Herabstufen und Löschen geschützt.
- **Eingaben:** Jede Anfrage wird gegen ein JSON-Schema geprüft (keine zusätzlichen Felder, Längen- und Wertgrenzen). Datenbankzugriffe nur mit Parametern. CSV-Export gegen Formel-Einschleusung geschützt.
- **Browser:** strenge Content-Security-Policy ohne Inline-Skripte, `frame-ancestors 'none'` (die 3D-Ansicht nur im eigenen Rahmen), HSTS, Prüfung der Herkunft (`Origin`) bei jeder schreibenden Anfrage.
- **Verbindungen:** ab Werk aus; Token nur einmal sichtbar, gespeichert als SHA-256; je Verbindung nur zugeordnete Personen und freigegebene Felder; Ratenbegrenzung; Protokoll ohne Inhalte.
- **Container:** schreibgeschütztes Dateisystem, Benutzer ohne Rechte, keine Capabilities, `no-new-privileges`, Grenzen für Speicher und Prozesse; Datenbank im internen Netz ohne Weg nach außen, App mit eigener Datenbankrolle ohne Superuser-Rechte; Anfragen nur über den Reverse Proxy (`KS_PROXY`); Geheimnisse als Docker-Secrets.
- **Lieferkette:** wenige Abhängigkeiten mit festen Versionen; Basis-Images, Bauwerkzeuge und GitHub-Actions über Digest bzw. Commit festgehalten; CI mit Tests, `npm audit`, CodeQL, Image-Scan (Trivy, hohe und kritische Lücken brechen ab) und Probestart mit `compose.yaml`; ein Image bekommt erst nach Scan, Probestart und Signatur (cosign, Index und jede Plattform) einen Tag; Images mit SBOM und Herkunftsnachweis; nächtlicher Scan des veröffentlichten Image.

Geprüft ist Kellersthenic gegen OWASP ASVS 5.0, Stufe 2. Einzelheiten zu Anmeldung, Sitzungen, Schutzstufen, Aufbewahrung, Grenzen und Kryptografie: [Sicherheit im Betrieb](docs/de/sicherheit.md).

---

# Security (English)

Please report vulnerabilities **privately** via “Report a vulnerability” in the **Security** tab of this repository (GitHub Private Vulnerability Reporting). Issues and pull requests are closed. Include the affected version, steps to reproduce and the impact. Only the latest version is supported. The protections, limits, retention and cryptography are described in [Security in operation](docs/en/security.md); the application was checked against OWASP ASVS 5.0, level 2.
