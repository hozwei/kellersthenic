-- Etappe 5: eigene Übungen (Anforderung A9) mit Freigabe durch Admins (Qualitätskontrolle). Eine eigene Übung gehört
-- zuerst nur ihrem Benutzer (privat). Er kann sie einreichen; ein Admin prüft, ändert, gibt frei (dann sieht sie jede Person
-- der Installation, ohne Animation) oder lehnt mit Begründung ab. Die Zeile wird offline geändert und abgeglichen wie alle
-- persönlichen Daten; den Status freigegeben/abgelehnt, die Begründung und den Prüfer setzt nur der Server (Admin-Route).

CREATE TABLE eigene_uebung (
  id                uuid PRIMARY KEY,
  benutzer_id       uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  name              text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  -- Felder wie im Katalog (Art, Seite, Stufe, Technik, Voraussetzung, Start, Phasen mit Atmung, Dos, Don'ts, Stufen,
  -- Wechselkriterium, Abbruch, Platz, Training); Schema im Code (server/module/abgleich.js)
  daten             jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(daten) = 'object' AND octet_length(daten::text) <= 65536),
  muskeln_primaer   text[] NOT NULL DEFAULT '{}' CHECK (cardinality(muskeln_primaer) <= 20),
  muskeln_sekundaer text[] NOT NULL DEFAULT '{}' CHECK (cardinality(muskeln_sekundaer) <= 20),
  -- Gerätefunktionen (gemeinsam/coach/geraete.js, FUNKTIONEN), alle nötig; leer = ohne Gerät
  funktionen        text[] NOT NULL DEFAULT '{}' CHECK (cardinality(funktionen) <= 10),
  -- drinnen, draussen; leer = überall
  orte              text[] NOT NULL DEFAULT '{}' CHECK (orte <@ ARRAY['drinnen', 'draussen']::text[]),
  status            text NOT NULL DEFAULT 'privat' CHECK (status IN ('privat', 'eingereicht', 'freigegeben', 'abgelehnt')),
  eingereicht_am    timestamptz,
  begruendung       text CHECK (begruendung IS NULL OR length(begruendung) <= 1000),
  geprueft_von      uuid REFERENCES benutzer (id) ON DELETE SET NULL,
  geprueft_am       timestamptz,
  geaendert_am      timestamptz NOT NULL DEFAULT now(),
  geaendert_geraet  timestamptz,
  herkunft          text NOT NULL DEFAULT 'app' CHECK (herkunft ~ '^(app|admin|import|verbindung:[0-9a-f-]{36})$'),
  aenderung_nr      bigint NOT NULL DEFAULT nextval('aenderung_nr_folge'),
  geloescht_am      timestamptz,
  version           int NOT NULL DEFAULT 1,
  -- Abgelehnt immer mit Begründung; freigegeben und abgelehnt immer mit Zeit der Prüfung
  CHECK (status <> 'abgelehnt' OR length(coalesce(begruendung, '')) >= 3),
  CHECK (status NOT IN ('freigegeben', 'abgelehnt') OR geprueft_am IS NOT NULL)
);
CREATE INDEX eigene_uebung_aenderung ON eigene_uebung (benutzer_id, aenderung_nr);
CREATE INDEX eigene_uebung_status ON eigene_uebung (status) WHERE geloescht_am IS NULL;
CREATE TRIGGER eigene_uebung_abgleich BEFORE INSERT OR UPDATE ON eigene_uebung FOR EACH ROW EXECUTE FUNCTION abgleich_setzen();

