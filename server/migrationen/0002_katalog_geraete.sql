-- Etappe 2: Gerätebestand der Installation, Geräteauswahl je Benutzer, mitgelieferter Katalog mit Anpassungen und Konflikten.

-- Abgleich-Spalten (Konzept Abschnitt 4): Auslöser setzt Änderungsnummer, Zeit des Servers und Version bei jedem Schreiben.
CREATE FUNCTION abgleich_setzen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.aenderung_nr := nextval('aenderung_nr_folge');
  NEW.geaendert_am := now();
  IF TG_OP = 'UPDATE' THEN NEW.version := OLD.version + 1; ELSE NEW.version := 1; END IF;
  RETURN NEW;
END $$;

CREATE TABLE ort (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  name         text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  art          text NOT NULL DEFAULT 'drinnen' CHECK (art IN ('drinnen', 'draussen')),
  -- Ortsstatus des Katalogs (umgebung.keller / umgebung.garten) übernehmen; leer = nur nach Geräten und drinnen/draußen
  katalog_ort  text CHECK (katalog_ort IN ('keller', 'garten')),
  reihenfolge  int NOT NULL DEFAULT 0,
  erstellt_am  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ort_name ON ort (lower(name));

CREATE TABLE geraet (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  ort_id       uuid NOT NULL REFERENCES ort (id) ON DELETE CASCADE,
  typ          text NOT NULL CHECK (typ ~ '^[a-z0-9_]{1,40}$'),
  name         text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  hersteller   text CHECK (hersteller IS NULL OR length(hersteller) <= 80),
  modell       text CHECK (modell IS NULL OR length(modell) <= 80),
  link         text CHECK (link IS NULL OR (link ~ '^https://' AND length(link) <= 500)),
  beschreibung text CHECK (beschreibung IS NULL OR length(beschreibung) <= 2000),
  -- gemeinsame Sperre: gilt für alle; andere sehen nur „derzeit nicht verfügbar“, den Grund nur Admins
  gesperrt     boolean NOT NULL DEFAULT false,
  sperrgrund   text CHECK (sperrgrund IS NULL OR length(sperrgrund) <= 200),
  reihenfolge  int NOT NULL DEFAULT 0,
  erstellt_am  timestamptz NOT NULL DEFAULT now(),
  geaendert_am timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX geraet_ort ON geraet (ort_id);

-- Funktion eines Geräts (z. B. oberer Kabelzug der Kraftstation). Schlüssel aus server/katalog/regeln.js (FUNKTIONEN).
CREATE TABLE geraet_ausfuehrung (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  geraet_id  uuid NOT NULL REFERENCES geraet (id) ON DELETE CASCADE,
  funktion   text NOT NULL CHECK (funktion ~ '^[a-z0-9_]{1,40}$'),
  name       text CHECK (name IS NULL OR length(name) <= 80),
  UNIQUE (geraet_id, funktion)
);

-- Persönliche Auswahl: womit jemand trainieren will. Fehlt eine Zeile, ist die Funktion nicht gewählt
-- (neue Geräte bleiben zunächst ungewählt, Geräteprofil des Fachkonzepts).
CREATE TABLE geraeteauswahl (
  id                uuid PRIMARY KEY DEFAULT uuidv7(),
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  ausfuehrung_id    uuid NOT NULL REFERENCES geraet_ausfuehrung (id) ON DELETE CASCADE,
  gewaehlt          boolean NOT NULL,
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1,
  UNIQUE (benutzer_id, ausfuehrung_id)
);
CREATE INDEX geraeteauswahl_aenderung ON geraeteauswahl (benutzer_id, aenderung_nr);
CREATE TRIGGER geraeteauswahl_abgleich BEFORE INSERT OR UPDATE ON geraeteauswahl
  FOR EACH ROW EXECUTE FUNCTION abgleich_setzen();

-- Mitgelieferter Katalog (aus dem Image). Gelöscht wird nie: Fehlt eine Ausführung im neuen Image, wird im_image falsch.
CREATE TABLE katalog_uebung (
  id                  text PRIMARY KEY CHECK (id ~ '^UEB-[0-9]{6}(-A[0-9]+)?$'),
  sprache             text NOT NULL DEFAULT 'de',
  version_aufgenommen text,
  version_geaendert   text,
  daten               jsonb NOT NULL,
  pruefsumme          text NOT NULL CHECK (pruefsumme ~ '^[0-9a-f]{64}$'),
  im_image            boolean NOT NULL DEFAULT true,
  aktualisiert_am     timestamptz NOT NULL DEFAULT now()
);

-- Anpassung des Admins: nur geänderte Felder, auf dem Stand basis_pruefsumme.
CREATE TABLE katalog_anpassung (
  uebung_id         text PRIMARY KEY REFERENCES katalog_uebung (id) ON DELETE CASCADE,
  ausgeblendet      boolean NOT NULL DEFAULT false,
  daten             jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(daten) = 'object'),
  basis_pruefsumme  text NOT NULL,
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_von     uuid REFERENCES benutzer (id) ON DELETE SET NULL
);

-- Konflikt: angepasste Übung hat sich im Image geändert. Der Admin wählt seine Anpassung oder die neue Fassung.
CREATE TABLE katalog_konflikt (
  id               uuid PRIMARY KEY DEFAULT uuidv7(),
  uebung_id        text NOT NULL REFERENCES katalog_uebung (id) ON DELETE CASCADE,
  alt_pruefsumme   text NOT NULL,
  alt_daten        jsonb NOT NULL,
  neu_pruefsumme   text NOT NULL,
  katalog_version  text,
  erstellt_am      timestamptz NOT NULL DEFAULT now(),
  entschieden_am   timestamptz,
  entscheidung     text CHECK (entscheidung IN ('anpassung', 'neu')),
  entschieden_von  uuid REFERENCES benutzer (id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX katalog_konflikt_offen ON katalog_konflikt (uebung_id) WHERE entschieden_am IS NULL;

CREATE TABLE grunduebung (
  id          text PRIMARY KEY CHECK (id ~ '^GRU-[0-9]{3}$'),
  name        text NOT NULL,
  bereich     text,
  archiv      boolean NOT NULL DEFAULT false,
  daten       jsonb NOT NULL,
  pruefsumme  text NOT NULL
);

-- Gültige Begriffe aus Begriffe.json (Muskeln, Geräte, Griffe …): art = oberster Schlüssel, schluessel = Eintrag.
CREATE TABLE begriff (
  art         text NOT NULL,
  schluessel  text NOT NULL,
  wert        jsonb NOT NULL,
  PRIMARY KEY (art, schluessel)
);

-- Stand des Katalogs der Installation: zählt in derselben Transaktion hoch wie jede Änderung an Katalog, Anpassungen und
-- Konflikten. Jeder Container vergleicht ihn vor dem Lesen seiner Übersicht im Speicher (auch mehrere Container).
INSERT INTO einstellung (schluessel, wert) VALUES ('katalog_stand', '0');
CREATE FUNCTION katalog_stand_erhoehen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE einstellung SET wert = to_jsonb((wert #>> '{}')::bigint + 1), geaendert_am = now() WHERE schluessel = 'katalog_stand';
  RETURN NULL;
END $$;
CREATE TRIGGER katalog_uebung_stand AFTER INSERT OR UPDATE OR DELETE ON katalog_uebung FOR EACH STATEMENT EXECUTE FUNCTION katalog_stand_erhoehen();
CREATE TRIGGER katalog_anpassung_stand AFTER INSERT OR UPDATE OR DELETE ON katalog_anpassung FOR EACH STATEMENT EXECUTE FUNCTION katalog_stand_erhoehen();
CREATE TRIGGER katalog_konflikt_stand AFTER INSERT OR UPDATE OR DELETE ON katalog_konflikt FOR EACH STATEMENT EXECUTE FUNCTION katalog_stand_erhoehen();
