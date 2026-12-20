-- Etappe 4: Coach nach Fachkonzept 1.7 (gemeinsam/coach/). Ziele mit Rang, eigene Sporttage (Voreinstellung Bouldern),
-- Grund- und Zusatztests, Zustand des Coachs je Schlüssel (Ausblendungen, persönliche Abstände, Vergleichsabschnitt) und
-- jede Entscheidung mit Regelversion, Grund und Katalogstand. Alle Tabellen tragen die Abgleich-Spalten und den Auslöser
-- abgleich_setzen; IDs entstehen auf dem Gerät oder im Server (UUIDv7).

CREATE TABLE ziel (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  art               text NOT NULL CHECK (art IN ('kraft', 'gewicht', 'schwaeche', 'ausdauer', 'beweglichkeit', 'gleichgewicht', 'bouldern', 'eigenes')),
  text              text CHECK (text IS NULL OR length(text) <= 500),        -- persönlicher Wortlaut
  beobachtung       text CHECK (beobachtung IS NULL OR length(beobachtung) <= 500), -- woran Fortschritt erkennbar ist
  fokus             text[] NOT NULL DEFAULT '{}' CHECK (cardinality(fokus) <= 20), -- Muskelschlüssel aus den Begriffen
  rang              int NOT NULL CHECK (rang BETWEEN 1 AND 100),            -- 1 = Hauptziel
  aktiv             boolean NOT NULL DEFAULT true,
  abschluss         timestamptz,
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1
);

-- Eigene Aktivität an einem lokalen Tag. Ein geplanter Termin und seine Bestätigung („Heute gebouldert“) sind dieselbe Zeile.
CREATE TABLE sporttag (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  art               text NOT NULL DEFAULT 'bouldern' CHECK (art IN ('bouldern', 'andere')),
  name              text CHECK (name IS NULL OR length(name) <= 80),
  datum             date NOT NULL,
  beginn            timestamptz,
  ende              timestamptz CHECK (ende IS NULL OR beginn IS NULL OR ende >= beginn),
  status            text NOT NULL DEFAULT 'geplant' CHECK (status IN ('geplant', 'stattgefunden', 'ausgefallen')),
  intensitaet       text CHECK (intensitaet IN ('leicht', 'regulaer', 'sehr_fordernd')),
  gemeldet_am       timestamptz,                                              -- Zeit des Abschlusstipps (obere Grenze des Endes)
  notiz             text CHECK (notiz IS NULL OR length(notiz) <= 500),
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1
);
CREATE INDEX sporttag_tag ON sporttag (benutzer_id, datum);

-- Ergebnis einer Testaufgabe (Grundtest: knie_wand, wandliegestuetz, aufstehen_30s; Zusatztests: zusatz_<Karte>).
-- Messung und Training getrennt; eine Messung aus einem vorhandenen Satz verweist auf die Übung der Einheit.
CREATE TABLE test_ergebnis (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  durchgang_id      uuid,
  test              text NOT NULL CHECK (test ~ '^(knie_wand|wandliegestuetz|aufstehen_30s|zusatz_[AB][0-9])$'),
  seite             text CHECK (seite IN ('links', 'rechts')),
  wert              numeric(8,2) CHECK (wert >= 0 AND wert < 100000),
  einheit           text CHECK (einheit ~ '^[a-z%/]{1,10}$'),
  status            text NOT NULL CHECK (status IN ('abgeschlossen', 'teilweise', 'unsicher', 'ausgelassen', 'abgebrochen')),
  bedingungen       jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(bedingungen) = 'object'),
  gemessen_am       timestamptz NOT NULL,
  einheit_uebung_id uuid REFERENCES einheit_uebung (id) ON DELETE SET NULL,
  notiz             text CHECK (notiz IS NULL OR length(notiz) <= 500),
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1
);
CREATE INDEX test_ergebnis_verlauf ON test_ergebnis (benutzer_id, test, gemessen_am);

-- Zustand des Coachs je Schlüssel: ausblenden:<UEB>, abstand:<UEB>, abschnitt, test_hinweis. Eine Zeile je Schlüssel
-- (eine zweite ID für denselben Schlüssel trifft die vorhandene Zeile, wie bei der Geräteauswahl).
CREATE TABLE coach_zustand (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  schluessel        text NOT NULL CHECK (schluessel ~ '^(ausblenden:UEB-[0-9]{6}(-A[0-9]+)?|abstand:UEB-[0-9]{6}(-A[0-9]+)?|abschnitt|test_hinweis)$'),
  daten             jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(daten) = 'object'),
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1,
  UNIQUE (benutzer_id, schluessel)
);

-- Entscheidung des Coachs: Art, Regelversion, Katalogstand, Grund und der ganze Vorschlag (daten). Beim Start bekommt sie
-- die Einheit; eine Bouldermeldung zieht einen offenen Vorschlag zurück. Eine neue Katalogfassung schreibt sie nicht um.
CREATE TABLE entscheidung (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  zeit              timestamptz NOT NULL,
  art               text NOT NULL CHECK (art ~ '^[A-Z_]{2,40}$'),
  regelversion      text NOT NULL CHECK (length(regelversion) <= 20),
  katalogstand      text CHECK (katalogstand IS NULL OR length(katalogstand) <= 20),
  grund             text NOT NULL CHECK (grund ~ '^[a-z_.]{3,80}$'),
  daten             jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(daten) = 'object' AND octet_length(daten::text) <= 65536),
  einheit_id        uuid REFERENCES einheit (id) ON DELETE SET NULL,
  zurueckgezogen_am timestamptz,
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1
);
CREATE INDEX entscheidung_verlauf ON entscheidung (benutzer_id, zeit);

-- Einheiten des Coachs: Quelle 'coach' gab es schon im Schema; die App darf sie jetzt anlegen.

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ziel', 'sporttag', 'test_ergebnis', 'coach_zustand', 'entscheidung'] LOOP
    EXECUTE format('CREATE INDEX %I ON %I (benutzer_id, aenderung_nr)', t || '_aenderung', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION abgleich_setzen()', t || '_abgleich', t);
  END LOOP;
END $$;
