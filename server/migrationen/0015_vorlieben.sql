-- Vorlieben je Person und Übung: Favorit und bleibende Notiz (Katalog-Kennung, Grundübung oder eigene Übung). Dazu „beschwerden“:
-- Beschwerden beim Training oder etwas noch ärztlich zu Klärendes; der Coach schlägt nichts vor, bis die Person es aufhebt.
-- „bekannt:“ überspringt den Einstieg einer Übung, „abgeklaert:“ nennt eine Beschwerde, die mit einer Fachperson besprochen ist.
-- Ältere App-Stände überspringen diese Schlüssel.
ALTER TABLE coach_zustand DROP CONSTRAINT IF EXISTS coach_zustand_schluessel_check;
ALTER TABLE coach_zustand ADD CONSTRAINT coach_zustand_schluessel_check CHECK (schluessel ~ ('^(ausblenden:UEB-[0-9]{6}(-A[0-9]+)?|ausblenden:GRU-[0-9]{3,6}'
  || '|abstand:UEB-[0-9]{6}(-A[0-9]+)?|neubewertung:UEB-[0-9]{6}(-A[0-9]+)?'
  || '|favorit:UEB-[0-9]{6}(-A[0-9]+)?|notiz:UEB-[0-9]{6}(-A[0-9]+)?|bekannt:UEB-[0-9]{6}(-A[0-9]+)?|abgeklaert:B-[A-Z]{1,3}'
  || '|(favorit|notiz|rueckfrage):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|abschnitt|test_hinweis|heute|wunsch|beschwerden)$'));

-- Zielübung: Der Coach plant den Weg dorthin (gemeinsam/coach/zielweg.js). Nur Übungen aus dem Katalog.
ALTER TABLE ziel ADD COLUMN IF NOT EXISTS uebung_id text CHECK (uebung_id IS NULL OR uebung_id ~ '^UEB-[0-9]{6}(-A[0-9]+)?$');
