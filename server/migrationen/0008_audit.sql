-- Sicherheitsaudit (Etappe 7, 20.12.2026): Gerätekennung gegen böswillige Sperren, Ablauf der Einmalpasswörter,
-- harte Grenze und Art je Sitzung (OIDC-Sitzungen kürzer).

CREATE TABLE anmeldegeraet (
  token_hash   bytea PRIMARY KEY,
  benutzer_id  uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  erstellt_am  timestamptz NOT NULL DEFAULT now(),
  laeuft_ab    timestamptz NOT NULL
);
CREATE INDEX anmeldegeraet_benutzer ON anmeldegeraet (benutzer_id);

ALTER TABLE anmeldeversuch ADD COLUMN geraet bytea;
CREATE INDEX anmeldeversuch_geraet ON anmeldeversuch (geraet, zeit) WHERE geraet IS NOT NULL;

-- Einmalpasswort (vom System erzeugt) gilt bis zu dieser Zeit; NULL: kein Einmalpasswort.
ALTER TABLE benutzer ADD COLUMN einmal_bis timestamptz;

ALTER TABLE sitzung ADD COLUMN art text NOT NULL DEFAULT 'lokal' CHECK (art IN ('lokal', 'oidc'));
ALTER TABLE sitzung ADD COLUMN hart_bis timestamptz;
UPDATE sitzung SET hart_bis = erstellt_am + interval '90 days';
ALTER TABLE sitzung ALTER COLUMN hart_bis SET NOT NULL;
CREATE INDEX sitzung_ablauf ON sitzung (laeuft_ab);

-- Gelöschte Zeilen (Grabsteine) werden nach einer Frist entfernt (aufbewahrung.js). Bis zu dieser Änderungsnummer fehlen
-- dann Grabsteine: Ein Gerät mit älterem Stand lädt alles neu (Antwort „voll“).
CREATE TABLE abgleich_bereinigt (
  benutzer_id  uuid PRIMARY KEY REFERENCES benutzer (id) ON DELETE CASCADE,
  bis_nr       bigint NOT NULL
);
