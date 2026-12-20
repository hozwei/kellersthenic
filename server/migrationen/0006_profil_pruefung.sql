-- Schritt 3e: Der Coach liest die fachliche Prüfung des Katalogs (geprüft, mit Belegen; keine Freigabe durch
-- eine Fachperson). Das Profil bekommt dazu zwei Listen, die offline geändert und abgeglichen werden wie alle Felder:
-- beschwerden: Begriffe aus Begriffe.json „beschwerden“ (B-S, B-E …), Teil von „Das soll ich berücksichtigen“. Eine
--   Ausführung mit dem Begriff als Ausschluss- oder Klärungsfilter schlägt der Coach dann nicht automatisch vor.
-- auflagen: Kennungen der Auflagen (A-HILFE, A-ANLEITUNG, A-VORSTUFE, A-FINGER, A-SPRUNG, A-SCHNELL, A-ABLAGE), die die
--   Person einmal bestätigt hat. Ausführungen mit Auflage schlägt der Coach erst danach automatisch vor.
ALTER TABLE profil
  ADD COLUMN beschwerden text[] NOT NULL DEFAULT '{}' CHECK (cardinality(beschwerden) <= 40),
  ADD COLUMN auflagen    text[] NOT NULL DEFAULT '{}' CHECK (cardinality(auflagen) <= 20);
