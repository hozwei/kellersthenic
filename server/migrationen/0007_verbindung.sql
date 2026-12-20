-- Etappe 6: Verbindung zu einer anderen App, z. B. der Ernährungs- und Gesundheits-App (Anforderung A8). Nur vorbereitet,
-- ab Werk aus: Es gibt keine Verbindung, und eine neue ist zuerst ausgeschaltet. Ein Admin legt sie an, gibt ihr die
-- Benutzer, deren Daten sie lesen oder schreiben darf, und schaltet sie ein. Die andere App meldet sich mit einem Token
-- (Bearer) an; gespeichert ist nur dessen SHA-256. Was sie schreibt, trägt die Herkunft verbindung:<id>.

CREATE TABLE verbindung (
  id                uuid PRIMARY KEY DEFAULT uuidv7(),
  name              text NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 80),
  token_hash        bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  token_anfang      text NOT NULL CHECK (length(token_anfang) BETWEEN 4 AND 16),   -- zum Wiedererkennen in der Oberfläche
  aktiv             boolean NOT NULL DEFAULT false,
  -- lesen: Messwerte, Sporttage, Einheiten und Größe/Geburtsjahr lesen; schreiben: Messwerte und Sporttage schreiben
  richtung          text NOT NULL DEFAULT 'beide' CHECK (richtung IN ('lesen', 'schreiben', 'beide')),
  erstellt_am       timestamptz NOT NULL DEFAULT now(),
  erstellt_von      uuid REFERENCES benutzer (id) ON DELETE SET NULL,
  letzter_abgleich  timestamptz
);

-- Benutzer, deren Daten die Verbindung sieht. Fehlt die Zeile, gibt es für diese Person nichts.
CREATE TABLE verbindung_benutzer (
  verbindung_id     uuid NOT NULL REFERENCES verbindung (id) ON DELETE CASCADE,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  PRIMARY KEY (verbindung_id, benutzer_id)
);
CREATE INDEX verbindung_benutzer_benutzer ON verbindung_benutzer (benutzer_id);

-- Protokoll einer Verbindung (Lesen, Schreiben, Änderungen durch Admins) schnell finden.
CREATE INDEX protokoll_verbindung ON protokoll ((angaben ->> 'verbindung')) WHERE angaben ? 'verbindung';
