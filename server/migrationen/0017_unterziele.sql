-- Unterziele (Fachkonzept 17_Unterziel): eine Fertigkeit oder ein Zielwert neben dem Hauptziel, bis zu zehn offene je Person (Grenze der App).
-- Aktiv ist höchstens eines, das zuletzt aktivierte (gemeinsam/coach/unterziel.js): Aktivieren zwei Geräte ohne Netz verschiedene, stehen nach
-- dem Abgleich beide Zeiten da, und die spätere gilt. koennen: Schritte des Wegs, die die Person selbst abgehakt hat (Kennung → Zeit).
CREATE TABLE unterziel (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  uebung_id         text NOT NULL CHECK (uebung_id ~ '^UEB-[0-9]{6}(-A[0-9]+)?$'),
  name              text NOT NULL CHECK (name ~ '\S' AND length(name) <= 120), -- Fertigkeit oder Übung, wie beim Anlegen gezeigt
  wiederholungen    int CHECK (wiederholungen BETWEEN 1 AND 1000),
  dauer_s           int CHECK (dauer_s BETWEEN 1 AND 86400),
  last_kg           numeric(6,2) CHECK (last_kg > 0 AND last_kg <= 1000),
  rang              int NOT NULL CHECK (rang BETWEEN 1 AND 1000),
  aktiviert_am      timestamptz,
  geschafft_am      timestamptz,
  koennen           jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(koennen) = 'object' AND octet_length(koennen::text) <= 8192),
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1,
  groesse           int NOT NULL GENERATED ALWAYS AS (octet_length(uebung_id) + octet_length(name) + octet_length(koennen::text)) STORED,
  CHECK ((wiederholungen IS NULL) <> (dauer_s IS NULL))
);
CREATE INDEX unterziel_aenderung ON unterziel (benutzer_id, aenderung_nr);
CREATE TRIGGER unterziel_abgleich BEFORE INSERT OR UPDATE ON unterziel FOR EACH ROW EXECUTE FUNCTION abgleich_setzen();
