# Sign-in through Nextcloud (OpenID Connect) step by step

[Overview](../../README.en.md) · [Installation](installation.md) · [Administration](administration.md)

With this setup, all members of a Nextcloud group sign in to Kellersthenic with their Nextcloud account. On first sign-in, an account with the user role is created automatically. This way you manage the people centrally in Nextcloud. Local accounts keep working.

Kellersthenic speaks OpenID Connect (authorization code with PKCE). This guide uses Nextcloud; other providers such as Authentik, Keycloak or Zitadel work the same way, as long as they deliver groups in a claim.

## 1. Install the app in Nextcloud

1. In Nextcloud as admin: **Apps** → search "OpenID Connect Provider" (app `oidc`) → download and enable.
2. Afterwards, under **Administration settings → Security** there is the section **OpenID Connect clients**.

## 2. Create a group

1. **Users** → "Add group", e.g. `sport`.
2. Add all people who should use Kellersthenic to this group.

## 3. Create a client

Under **Administration settings → Security → OpenID Connect clients**:

| Field | Value |
|---|---|
| Name | `Kellersthenic` |
| Redirection URI | `https://sport.example.org/api/v1/oidc/rueckruf` (your `KS_URL` + `/api/v1/oidc/rueckruf`) |
| Client Type | `confidential` |
| Flow | `Code Authorization Flow` (not "Implicit") |
| Signing Algorithm | `RS256` (Kellersthenic verifies the ID token signature with Nextcloud's keys; `HS256` does not work, otherwise set `KS_OIDC_ALG` accordingly) |
| Groups / scopes | If the app asks: deliver groups in the token (claim `groups`) |

After saving, Nextcloud shows the **Client Identifier** and the **Secret**. Write the secret into a file next to the Compose file; like the other secret files it belongs to UID 1000, which the service runs as ([Installation](installation.md#volumes-and-permissions)):

```sh
printf '%s' 'THE-SECRET-HERE' > oidc_secret.txt
chmod 400 oidc_secret.txt
sudo chown 1000:1000 oidc_secret.txt
```

## 4. Configure Kellersthenic

In `compose.yaml`, uncomment and fill in the OIDC lines of the `kellersthenic` service, and likewise the lines for `oidc_secret` (under `secrets:` of the service and at the end of the file). Only these lines are added; everything else stays, including the secrets `db_passwort` and `totp_schluessel`:

```yaml
services:
  kellersthenic:
    environment:
      KS_OIDC_AUSSTELLER: https://cloud.example.org      # address of your Nextcloud, without /index.php
      KS_OIDC_CLIENT_ID: <Client Identifier>
      KS_OIDC_CLIENT_SECRET_DATEI: /run/secrets/oidc_secret
      KS_OIDC_GRUPPE: sport
      KS_OIDC_NAME: Nextcloud                            # label of the button
    secrets:
      - oidc_secret                                      # below db_passwort and totp_schluessel

secrets:
  oidc_secret:                                           # below db_passwort and totp_schluessel
    file: ./oidc_secret.txt
```

Then restart: `docker compose up -d`. Kellersthenic reads the provider's settings from the discovery address `https://cloud.example.org/.well-known/openid-configuration`; it must be reachable from the container.

> If Nextcloud lives under a path (e.g. `https://example.org/nextcloud`) or without "pretty URLs", the issuer is whatever the discovery response gives under `issuer`. Open the discovery address in the browser and copy the value of `issuer` exactly.

## 5. Try it out

1. Open `https://sport.example.org`. The sign-in page now has the button **Mit Nextcloud anmelden** ("Sign in with Nextcloud").
2. Sign in with an account from the `sport` group and confirm access. Kellersthenic creates the account (name from the Nextcloud user name) and signs in.
3. With an account **outside** the group, you get the message „Dein Konto ist für Kellersthenic nicht freigegeben“ ("Your account is not approved for Kellersthenic").

## If it does not work

| Symptom | Cause and remedy |
|---|---|
| Start aborts: „OIDC eingeschaltet …, es fehlt: …“ ("OIDC switched on …, missing: …") | Client ID, secret or group is missing. |
| After signing in at Nextcloud: "not approved", although the person is in the group | The groups do not arrive in the expected claim. In Nextcloud's client settings, have groups delivered. Kellersthenic looks in the ID token and in the user info for the claim `groups`; another name can be set with `KS_OIDC_GRUPPEN_CLAIM`. Some providers deliver groups only with the scope `groups` (the default of `KS_OIDC_SCOPE`). |
| Error message from Nextcloud about the redirect address | The redirection URI in the client differs from `KS_URL` + `/api/v1/oidc/rueckruf` (scheme, subdomain, trailing slash). |
| Sign-in aborts without a message | The discovery address is not reachable from the container (DNS, firewall, certificate). The reason is in the `kellersthenic` log. |

OIDC accounts get admin rights only in Kellersthenic itself ([Administration](administration.md#roles)).
