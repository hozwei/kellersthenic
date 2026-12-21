-- Paket F (Steuerung 4b, Fachkonzept 03): Selbsteinschätzung beim Start ohne Test (03_Ausgangslage „Ohne Test anfangen“)
-- als eigene Zeile „einschaetzung“ neben den Testergebnissen. Sie ist kein Messwert: der Coach und die Auswertung zählen
-- sie nie als Test (gemeinsam/coach/tests.js: gueltig, testHinweis); sie merkt sich nur die Wahl „Direkt starten“.
-- Zusatzkarten A1–B7 nutzen das Muster zusatz_[AB][0-9] schon seit 0004 (bleibt weit, damit vorhandene Zeilen bestehen);
-- den Kartenbestand A1–B7 und die Bedingungen prüft der Abgleich (Schema in server/module/abgleich.js).
ALTER TABLE test_ergebnis DROP CONSTRAINT test_ergebnis_test_check;
ALTER TABLE test_ergebnis ADD CONSTRAINT test_ergebnis_test_check
  CHECK (test ~ '^(knie_wand|wandliegestuetz|aufstehen_30s|zusatz_[AB][0-9]|einschaetzung)$');
