-- Etappe 3: freiwilliges Profil, Messwerte, Einheiten mit Übungen, Sätzen und Rückmeldungen, Vorlagen („Meine Einheiten“),
-- Konflikte des Offline-Abgleichs. Alle Tabellen tragen die Abgleich-Spalten (Konzept Abschnitt 4) und den Auslöser
-- abgleich_setzen aus 0002. IDs entstehen auf dem Gerät (UUIDv7), damit Offline-Einträge ihre ID behalten.
-- Profil und Rückmeldung haben feste IDs (Profil = Benutzer, Rückmeldung = Übung der Einheit), damit zwei Geräte ohne Netz
-- nicht zwei Zeilen für dasselbe anlegen.

CREATE TABLE profil (
  id                uuid PRIMARY KEY REFERENCES benutzer (id) ON DELETE CASCADE,
  benutzer_id       uuid NOT NULL UNIQUE REFERENCES benutzer (id) ON DELETE CASCADE CHECK (benutzer_id = id),
  geburtsjahr       int CHECK (geburtsjahr BETWEEN 1900 AND 2100),
  groesse_cm        numeric(4,1) CHECK (groesse_cm BETWEEN 50 AND 250),
  erfahrung         text CHECK (erfahrung IN ('neu', 'etwas', 'regelmaessig', 'erfahren')),
  bouldern          boolean,
  -- Körperbereiche, die der Coach schonen soll (Muskelschlüssel aus den Begriffen des Katalogs)
  einschraenkungen  text[] NOT NULL DEFAULT '{}' CHECK (cardinality(einschraenkungen) <= 40),
  notiz             text CHECK (notiz IS NULL OR length(notiz) <= 2000),
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1
);

CREATE TABLE messwert (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  art               text NOT NULL CHECK (art ~ '^[a-z_]{1,40}$'),
  wert              numeric(8,2) NOT NULL CHECK (wert >= 0 AND wert < 100000),
  einheit           text NOT NULL CHECK (einheit ~ '^[a-z%/]{1,10}$'),
  gemessen_am       timestamptz NOT NULL,
  notiz             text CHECK (notiz IS NULL OR length(notiz) <= 500),
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1
);
CREATE INDEX messwert_verlauf ON messwert (benutzer_id, art, gemessen_am);

-- Vorlage („Meine Einheiten“, Grifftraining): Blöcke als JSON mit Schema im Code (server/module/abgleich.js).
CREATE TABLE vorlage (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  name              text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  art               text NOT NULL DEFAULT 'einheit' CHECK (art IN ('einheit', 'grifftraining')),
  ort_id            uuid REFERENCES ort (id) ON DELETE SET NULL,
  bloecke           jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(bloecke) = 'array'),
  entwurf           boolean NOT NULL DEFAULT false,
  notiz             text CHECK (notiz IS NULL OR length(notiz) <= 2000),
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1
);

-- Einheit: frei, aus einer Vorlage oder (Etappe 4) vom Coach. Die Übungen der Einheit sind die Kopie des Plans beim Start.
CREATE TABLE einheit (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  quelle            text NOT NULL CHECK (quelle IN ('frei', 'vorlage', 'coach')),
  vorlage_id        uuid REFERENCES vorlage (id) ON DELETE SET NULL,
  vorlage_version   int,
  name              text CHECK (name IS NULL OR length(name) <= 80),
  ort_id            uuid REFERENCES ort (id) ON DELETE SET NULL,
  begonnen_am       timestamptz NOT NULL,
  beendet_am        timestamptz CHECK (beendet_am IS NULL OR beendet_am >= begonnen_am),
  regelversion      text CHECK (regelversion IS NULL OR length(regelversion) <= 20),
  katalogstand      text CHECK (katalogstand IS NULL OR length(katalogstand) <= 20),
  notiz             text CHECK (notiz IS NULL OR length(notiz) <= 2000),
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1
);
CREATE INDEX einheit_verlauf ON einheit (benutzer_id, begonnen_am);

-- Übung der Einheit: Katalog-ID samt Version, später eigene Übung (Etappe 5), oder freie Aktivität nur mit Namen.
CREATE TABLE einheit_uebung (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  einheit_id        uuid NOT NULL REFERENCES einheit (id) ON DELETE CASCADE,
  reihenfolge       int NOT NULL DEFAULT 0 CHECK (reihenfolge BETWEEN 0 AND 1000),
  uebung_quelle     text NOT NULL CHECK (uebung_quelle IN ('katalog', 'eigene', 'frei')),
  uebung_id         text CHECK (uebung_id IS NULL OR uebung_id ~ '^(UEB-[0-9]{6}(-A[0-9]+)?|[0-9a-f-]{36})$'),
  uebung_version    text CHECK (uebung_version IS NULL OR length(uebung_version) <= 20),
  name              text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  soll              jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(soll) = 'object'),
  notiz             text CHECK (notiz IS NULL OR length(notiz) <= 1000),
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1,
  CHECK ((uebung_quelle = 'frei') = (uebung_id IS NULL))
);
CREATE INDEX einheit_uebung_einheit ON einheit_uebung (einheit_id);

CREATE TABLE satz (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  einheit_uebung_id uuid NOT NULL REFERENCES einheit_uebung (id) ON DELETE CASCADE,
  nr                int NOT NULL CHECK (nr BETWEEN 1 AND 100),
  seite             text CHECK (seite IN ('links', 'rechts')),
  wiederholungen    int CHECK (wiederholungen BETWEEN 0 AND 1000),
  last_kg           numeric(6,2) CHECK (last_kg BETWEEN -500 AND 1000),
  dauer_s           int CHECK (dauer_s BETWEEN 0 AND 86400),
  strecke_m         numeric(9,1) CHECK (strecke_m BETWEEN 0 AND 1000000),
  erledigt_am       timestamptz,
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1
);
CREATE INDEX satz_uebung ON satz (einheit_uebung_id);

-- Genau eine Rückmeldung je Übung der Einheit, für alle Sätze zusammen (Fachkonzept 06_Einheit).
CREATE TABLE rueckmeldung (
  id                uuid PRIMARY KEY REFERENCES einheit_uebung (id) ON DELETE CASCADE,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  wert              text NOT NULL CHECK (wert IN ('erledigt', 'zu_einfach', 'zu_schwer')),
  notiz             text CHECK (notiz IS NULL OR length(notiz) <= 500),
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1
);

-- Unterlegene Fassung bei gleichzeitiger Änderung: nichts geht verloren, die App zeigt sie im Verlauf.
CREATE TABLE abgleich_konflikt (
  id                uuid PRIMARY KEY DEFAULT uuidv7(),
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  tabelle           text NOT NULL,
  zeile_id          uuid NOT NULL,
  gewinner          text NOT NULL CHECK (gewinner IN ('server', 'geraet')),
  unterlegen        jsonb NOT NULL,
  unterlegen_geloescht boolean NOT NULL DEFAULT false,
  unterlegen_geraet timestamptz,
  erstellt_am       timestamptz NOT NULL DEFAULT now(),
  gesehen_am        timestamptz
);
CREATE INDEX abgleich_konflikt_offen ON abgleich_konflikt (benutzer_id, erstellt_am) WHERE gesehen_am IS NULL;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profil', 'messwert', 'vorlage', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung'] LOOP
    EXECUTE format('CREATE INDEX %I ON %I (benutzer_id, aenderung_nr)', t || '_aenderung', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION abgleich_setzen()', t || '_abgleich', t);
  END LOOP;
END $$;
