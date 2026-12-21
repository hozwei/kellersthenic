-- Paket E1 (Steuerung Nr. 4b, Coach): Ziele mit Ausgangswert, Erfolgen und Wahl „Andere Vorbereitung“; andere Aktivitäten
-- mit Körperbereichen; neue Schlüssel des Coach-Zustands (heute, wunsch, rueckfrage:<uuid>, neubewertung:<UEB>).
-- Die Schlüssel `ausblenden:GRU-…` aus Paket A (0011) stehen hier mit drin, weil diese Migration die Prüfung neu setzt.

-- Ziel: persönliches Kriterium steht schon in `beobachtung`; dazu der Ausgangswert, die Liste der erreichten Erfolge
-- (Datum, Kriterium, Ausgangswert; höchstens 20) und der Zeitpunkt von „Andere Vorbereitung versuchen“ (07 §3).
ALTER TABLE ziel ADD COLUMN ausgangswert text CHECK (ausgangswert IS NULL OR length(ausgangswert) <= 500);
ALTER TABLE ziel ADD COLUMN erfolge jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(erfolge) = 'array' AND jsonb_array_length(erfolge) <= 20);
ALTER TABLE ziel ADD COLUMN vorbereitung_ab timestamptz;
ALTER TABLE ziel DROP COLUMN groesse;
ALTER TABLE ziel ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(art) + coalesce(octet_length(text), 0) + coalesce(octet_length(beobachtung), 0)
  + coalesce(octet_length(ausgangswert), 0) + octet_length(erfolge::text)) STORED;

-- Sporttag: Körperbereiche einer anderen Aktivität (05 §3); kurze feste Liste, zählt nicht zur Größe.
ALTER TABLE sporttag ADD COLUMN bereiche text[] NOT NULL DEFAULT '{}'
  CHECK (cardinality(bereiche) <= 8 AND bereiche <@ ARRAY['finger_griff', 'zug', 'schulter', 'druck', 'beine', 'rumpf', 'nacken']::text[]);

ALTER TABLE coach_zustand DROP CONSTRAINT IF EXISTS coach_zustand_schluessel_check;
ALTER TABLE coach_zustand ADD CONSTRAINT coach_zustand_schluessel_check CHECK (schluessel ~ ('^(ausblenden:UEB-[0-9]{6}(-A[0-9]+)?|ausblenden:GRU-[0-9]{3,6}'
  || '|abstand:UEB-[0-9]{6}(-A[0-9]+)?|neubewertung:UEB-[0-9]{6}(-A[0-9]+)?'
  || '|rueckfrage:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|abschnitt|test_hinweis|heute|wunsch)$'));
