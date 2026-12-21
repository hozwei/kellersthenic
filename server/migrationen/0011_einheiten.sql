-- Paket A der Fertigstellung (Steuerung 4b, 06_Eigene_Einheiten, 06_Einheit §5):
-- Fassung je Vorlage (steigt mit jeder Änderung der Blöcke; einheit.vorlage_version ist die Fassung beim Start), Ziel einer
-- Vorlage (optional, weicher Bezug), Zuordnung der Übungen einer Einheit zu den Blöcken der Vorlage für „Heute tauschen“,
-- „Heute auslassen“ und „Wiederholen mit meinen bestätigten Änderungen“ (einheit_uebung.heute) und das Ausblenden einer
-- ganzen Familie (coach_zustand ausblenden:GRU-…).

ALTER TABLE vorlage ADD COLUMN fassung int NOT NULL DEFAULT 1 CHECK (fassung BETWEEN 1 AND 1000000);
ALTER TABLE vorlage ADD COLUMN ziel_id uuid REFERENCES ziel (id) ON DELETE SET NULL;

-- Bisher war einheit.vorlage_version die Zeilenversion der Vorlage; seit 0011 ist es ihre Fassung. Ältere Einheiten behalten
-- ihren Wert; die App zeigt eine Fassung nur bei Einheiten, deren Übungen einen Block kennen (heute.block, ab 0011).
ALTER TABLE einheit_uebung ADD COLUMN heute jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(heute) = 'object');

-- Größe der Text- und JSON-Felder (0010) mit dem neuen Feld.
ALTER TABLE einheit_uebung DROP COLUMN groesse;
ALTER TABLE einheit_uebung ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(uebung_quelle) + coalesce(octet_length(uebung_id), 0) + coalesce(octet_length(uebung_version), 0)
  + octet_length(name) + octet_length(soll::text) + coalesce(octet_length(notiz), 0) + octet_length(heute::text)) STORED;

-- Schlüssel des Coach-Zustands: dazu ausblenden einer Grundübung (Familie, nur auf ausdrückliche Wahl).
ALTER TABLE coach_zustand DROP CONSTRAINT coach_zustand_schluessel_check;
ALTER TABLE coach_zustand ADD CONSTRAINT coach_zustand_schluessel_check CHECK (
  schluessel ~ '^(ausblenden:UEB-[0-9]{6}(-A[0-9]+)?|ausblenden:GRU-[0-9]{3}|abstand:UEB-[0-9]{6}(-A[0-9]+)?|abschnitt|test_hinweis)$');
