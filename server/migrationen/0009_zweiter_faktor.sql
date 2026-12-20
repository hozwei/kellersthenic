-- Zweiter Faktor (TOTP, RFC 6238) Pflicht für jedes Konto, das sich mit lokalem Passwort anmeldet (Etappe 7, Audit M4,
-- 20.12.2026). Konten nur über OIDC brauchen ihn nicht (der Anbieter hat seinen eigenen zweiten Faktor).

-- Schlüssel verschlüsselt (AES-256-GCM, server/totp.js); totp_seit gesetzt = eingerichtet. totp_schritt: zuletzt
-- angenommener Zeitschritt (ein Code gilt nur einmal). totp_neu: Schlüssel während der Einrichtung, bis zur Bestätigung.
ALTER TABLE benutzer ADD COLUMN totp_schluessel bytea;
ALTER TABLE benutzer ADD COLUMN totp_seit timestamptz;
ALTER TABLE benutzer ADD COLUMN totp_schritt bigint;
-- totp_fehler: falsche TOTP-Codes seit der letzten vollständigen Anmeldung (vergisst nicht nach einer Stunde wie die
-- Sperre). Ab 50 nimmt die Anmeldung nur noch Wiederherstellungscodes an, bis ein Admin zurücksetzt (Audit M4, B2).
ALTER TABLE benutzer ADD COLUMN totp_fehler int NOT NULL DEFAULT 0;
ALTER TABLE benutzer ADD COLUMN totp_neu bytea;
ALTER TABLE benutzer ADD COLUMN totp_neu_bis timestamptz;
ALTER TABLE benutzer ADD CONSTRAINT totp_vollstaendig CHECK ((totp_seit IS NULL) = (totp_schluessel IS NULL));

-- Wiederherstellungscodes: 125 Bit Zufall je Code, gespeichert nur als SHA-256 (ASVS 6.5.2), jeder Code einmal.
CREATE TABLE totp_wiederherstellung (
  benutzer_id  uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  hash         bytea NOT NULL,
  PRIMARY KEY (benutzer_id, hash)
);

-- Zwischenschritt der Anmeldung: Passwort war richtig, der Code fehlt noch. Gilt 5 Minuten, endet nach dem Erfolg oder
-- nach 5 falschen Codes. geraet: Gerätekennung aus dem ersten Schritt (Fehlversuche zählen wie dort).
CREATE TABLE anmeldeschritt (
  token_hash   bytea PRIMARY KEY,
  benutzer_id  uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  geraet       bytea,
  fehler       int NOT NULL DEFAULT 0,
  laeuft_ab    timestamptz NOT NULL
);
CREATE INDEX anmeldeschritt_ablauf ON anmeldeschritt (laeuft_ab);
