-- Grundgerüst: Benutzer, Rollen, Anmeldung, Sitzungen, Protokoll, Einstellungen.
-- uuidv7() ist ab PostgreSQL 18 eingebaut.

CREATE SEQUENCE aenderung_nr_folge;

CREATE TABLE benutzer (
  id                uuid PRIMARY KEY DEFAULT uuidv7(),
  name              text NOT NULL CHECK (name ~ '^[a-z0-9][a-z0-9._-]{1,39}$'),
  anzeigename       text NOT NULL CHECK (length(anzeigename) BETWEEN 1 AND 80),
  email             text CHECK (email IS NULL OR length(email) <= 254),
  rolle             text NOT NULL DEFAULT 'benutzer' CHECK (rolle IN ('admin', 'benutzer')),
  erster_admin      boolean NOT NULL DEFAULT false,
  aktiv             boolean NOT NULL DEFAULT true,
  passwort_hash     text,
  passwort_aendern  boolean NOT NULL DEFAULT false,
  erstellt_am       timestamptz NOT NULL DEFAULT now(),
  letzte_anmeldung  timestamptz,
  CONSTRAINT erster_admin_bleibt_admin CHECK (NOT erster_admin OR (rolle = 'admin' AND aktiv))
);
CREATE UNIQUE INDEX benutzer_name ON benutzer (name);
CREATE UNIQUE INDEX benutzer_nur_ein_erster ON benutzer (erster_admin) WHERE erster_admin;

-- Der erste Admin lässt sich weder löschen noch die Markierung entfernen.
CREATE FUNCTION erster_admin_schuetzen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.erster_admin THEN
    RAISE EXCEPTION 'Der erste Admin kann nicht gelöscht werden' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.erster_admin AND NOT NEW.erster_admin THEN
    RAISE EXCEPTION 'Der erste Admin bleibt der erste Admin' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER erster_admin_schutz BEFORE UPDATE OR DELETE ON benutzer
  FOR EACH ROW EXECUTE FUNCTION erster_admin_schuetzen();

CREATE TABLE oidc_identitaet (
  aussteller   text NOT NULL,
  subjekt      text NOT NULL,
  benutzer_id  uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  erstellt_am  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (aussteller, subjekt)
);
CREATE INDEX oidc_identitaet_benutzer ON oidc_identitaet (benutzer_id);

CREATE TABLE sitzung (
  token_hash   bytea PRIMARY KEY,
  benutzer_id  uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  erstellt_am  timestamptz NOT NULL DEFAULT now(),
  zuletzt_am   timestamptz NOT NULL DEFAULT now(),
  laeuft_ab    timestamptz NOT NULL,
  geraet       text CHECK (geraet IS NULL OR length(geraet) <= 200)
);
CREATE INDEX sitzung_benutzer ON sitzung (benutzer_id);

CREATE TABLE anmeldeversuch (
  name        text NOT NULL,
  adresse     text NOT NULL,
  zeit        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX anmeldeversuch_name ON anmeldeversuch (name, zeit);
CREATE INDEX anmeldeversuch_zeit ON anmeldeversuch (zeit);

CREATE TABLE protokoll (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zeit        timestamptz NOT NULL DEFAULT now(),
  wer         uuid REFERENCES benutzer (id) ON DELETE SET NULL,
  aktion      text NOT NULL,
  ziel        uuid,
  angaben     jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX protokoll_zeit ON protokoll (zeit);

CREATE TABLE einstellung (
  schluessel  text PRIMARY KEY,
  wert        jsonb NOT NULL,
  geaendert_am timestamptz NOT NULL DEFAULT now()
);
