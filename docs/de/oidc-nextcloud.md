# Anmeldung über Nextcloud (OpenID Connect) Schritt für Schritt

[Übersicht](../../README.md) · [Installation](installation.md) · [Administration](administration.md)

Mit dieser Einrichtung melden sich alle Mitglieder einer Nextcloud-Gruppe mit ihrem Nextcloud-Konto bei Kellersthenic an. Beim ersten Anmelden entsteht automatisch ein Konto mit der Rolle Benutzer. So pflegst du die Personen zentral in Nextcloud. Lokale Konten gehen weiterhin.

Kellersthenic spricht OpenID Connect (Autorisierungscode mit PKCE). Die Anleitung nutzt Nextcloud; andere Anbieter wie Authentik, Keycloak oder Zitadel gehen genauso, solange sie Gruppen in einem Claim mitliefern.

## 1. App in Nextcloud installieren

1. In Nextcloud als Admin: **Apps** → Suche „OpenID Connect Provider“ (App `oidc`) → herunterladen und aktivieren.
2. Danach gibt es unter **Verwaltungseinstellungen → Sicherheit** den Abschnitt **OpenID Connect clients**.

## 2. Gruppe anlegen

1. **Benutzer** → „Gruppe hinzufügen“, z. B. `sport`.
2. Alle Personen, die Kellersthenic nutzen sollen, in diese Gruppe aufnehmen.

## 3. Client anlegen

Unter **Verwaltungseinstellungen → Sicherheit → OpenID Connect clients**:

| Feld | Wert |
|---|---|
| Name | `Kellersthenic` |
| Redirection URI | `https://sport.example.org/api/v1/oidc/rueckruf` (deine `KS_URL` + `/api/v1/oidc/rueckruf`) |
| Client Type | `confidential` |
| Flow | `Code Authorization Flow` (nicht „Implicit“) |
| Signing Algorithm | `RS256` (Kellersthenic prüft die Signatur des ID-Tokens mit den Schlüsseln von Nextcloud; `HS256` geht nicht, sonst `KS_OIDC_ALG` passend setzen) |
| Gruppen / Scopes | Falls die App danach fragt: Gruppen im Token mitliefern (Claim `groups`) |

Nach dem Speichern zeigt Nextcloud **Client Identifier** und **Secret**. Das Secret in eine Datei neben der Compose-Datei schreiben; wie die anderen Secret-Dateien gehört sie der UID 1000, unter der der Dienst läuft ([Installation](installation.md#volumes-und-rechte)):

```sh
printf '%s' 'HIER-DAS-SECRET' > oidc_secret.txt
chmod 400 oidc_secret.txt
sudo chown 1000:1000 oidc_secret.txt
```

## 4. Kellersthenic einstellen

In der `compose.yaml` beim Dienst `kellersthenic` die OIDC-Zeilen einkommentieren und ausfüllen, ebenso die Zeilen zu `oidc_secret` (beim Dienst unter `secrets:` und am Ende der Datei). Dazu kommen nur diese Zeilen; alles andere bleibt, auch die Secrets `db_passwort` und `totp_schluessel`:

```yaml
services:
  kellersthenic:
    environment:
      KS_OIDC_AUSSTELLER: https://cloud.example.org      # Adresse deiner Nextcloud, ohne /index.php
      KS_OIDC_CLIENT_ID: <Client Identifier>
      KS_OIDC_CLIENT_SECRET_DATEI: /run/secrets/oidc_secret
      KS_OIDC_GRUPPE: sport
      KS_OIDC_NAME: Nextcloud                            # Beschriftung des Knopfs
    secrets:
      - oidc_secret                                      # unter db_passwort und totp_schluessel

secrets:
  oidc_secret:                                           # unter db_passwort und totp_schluessel
    file: ./oidc_secret.txt
```

Dann neu starten: `docker compose up -d`. Kellersthenic liest die Einstellungen des Anbieters über die Discovery-Adresse `https://cloud.example.org/.well-known/openid-configuration`; die muss vom Container aus erreichbar sein.

> Liegt Nextcloud unter einem Pfad (z. B. `https://example.org/nextcloud`) oder ohne „schöne Adressen“, lautet der Aussteller so, wie er in der Discovery-Antwort unter `issuer` steht. Ruf die Discovery-Adresse im Browser auf und übernimm den Wert von `issuer` genau.

## 5. Ausprobieren

1. `https://sport.example.org` öffnen. Auf der Anmeldeseite gibt es jetzt den Knopf **Mit Nextcloud anmelden**.
2. Mit einem Konto aus der Gruppe `sport` anmelden und den Zugriff bestätigen. Kellersthenic legt das Konto an (Name aus dem Nextcloud-Benutzernamen) und meldet an.
3. Mit einem Konto **außerhalb** der Gruppe kommt die Meldung „Dein Konto ist für Kellersthenic nicht freigegeben“.

## Wenn es nicht klappt

| Zeichen | Ursache und Abhilfe |
|---|---|
| Start bricht ab: „OIDC eingeschaltet …, es fehlt: …“ | Client-ID, Secret oder Gruppe fehlen. |
| Nach der Anmeldung bei Nextcloud: „nicht freigegeben“, obwohl die Person in der Gruppe ist | Die Gruppen kommen nicht im erwarteten Claim an. In der Client-Einstellung von Nextcloud Gruppen mitliefern lassen. Kellersthenic schaut im ID-Token und in den Benutzerinfos im Claim `groups`; ein anderer Name lässt sich mit `KS_OIDC_GRUPPEN_CLAIM` einstellen. Manche Anbieter liefern Gruppen nur mit dem Scope `groups` (Voreinstellung von `KS_OIDC_SCOPE`). |
| Fehlermeldung von Nextcloud zur Redirect-Adresse | Die Redirection URI im Client weicht von `KS_URL` + `/api/v1/oidc/rueckruf` ab (Schema, Subdomain, Schrägstrich am Ende). |
| Anmeldung bricht ohne Meldung ab | Discovery-Adresse vom Container aus nicht erreichbar (DNS, Firewall, Zertifikat). Im Log von `kellersthenic` steht der Grund. |

Admin-Rechte bekommen OIDC-Konten nur in Kellersthenic selbst ([Administration](administration.md#rollen)).
