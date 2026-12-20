-- Prüfbericht S3 (Code-Review, 20.12.2026): Die Grenze je Person zählte nur Zeilen, nicht ihre Größe (eine eigene Übung
-- bis 60 KB, eine Vorlage bis rund 180 KB, eine Entscheidung bis 64 KB). Jede Tabelle des Abgleichs bekommt deshalb die
-- Größe ihrer Text- und JSON-Felder in Byte, berechnet beim Schreiben (ohne die kurzen Listen fester Begriffe, höchstens
-- 40 Einträge zu 40 Zeichen). server/module/abgleich.js begrenzt damit Zeilen und Byte je Person und Tabelle (GRENZEN)
-- und liest je Seite des Abgleichs nur eine feste Menge Byte; der Export prüft die Menge vor dem Lesen.

ALTER TABLE profil ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  coalesce(octet_length(erfahrung), 0) + coalesce(octet_length(notiz), 0)) STORED;

ALTER TABLE messwert ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(art) + octet_length(einheit) + coalesce(octet_length(notiz), 0)) STORED;

ALTER TABLE eigene_uebung ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(name) + octet_length(daten::text) + octet_length(status) + coalesce(octet_length(begruendung), 0)) STORED;

ALTER TABLE vorlage ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(name) + octet_length(art) + octet_length(bloecke::text) + coalesce(octet_length(notiz), 0)) STORED;

ALTER TABLE einheit ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(quelle) + coalesce(octet_length(name), 0) + coalesce(octet_length(regelversion), 0)
  + coalesce(octet_length(katalogstand), 0) + coalesce(octet_length(notiz), 0)) STORED;

ALTER TABLE einheit_uebung ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(uebung_quelle) + coalesce(octet_length(uebung_id), 0) + coalesce(octet_length(uebung_version), 0)
  + octet_length(name) + octet_length(soll::text) + coalesce(octet_length(notiz), 0)) STORED;

ALTER TABLE satz ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (coalesce(octet_length(seite), 0)) STORED;

ALTER TABLE rueckmeldung ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(wert) + coalesce(octet_length(notiz), 0)) STORED;

-- Geräteauswahl hat keine Text- oder JSON-Felder (eine Zeile je Gerätefunktion der Installation).
ALTER TABLE geraeteauswahl ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (0) STORED;

ALTER TABLE ziel ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(art) + coalesce(octet_length(text), 0) + coalesce(octet_length(beobachtung), 0)) STORED;

ALTER TABLE sporttag ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(art) + coalesce(octet_length(name), 0) + octet_length(status) + coalesce(octet_length(intensitaet), 0)
  + coalesce(octet_length(notiz), 0)) STORED;

ALTER TABLE test_ergebnis ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(test) + coalesce(octet_length(seite), 0) + coalesce(octet_length(einheit), 0) + octet_length(status)
  + octet_length(bedingungen::text) + coalesce(octet_length(notiz), 0)) STORED;

ALTER TABLE coach_zustand ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(schluessel) + octet_length(daten::text)) STORED;

ALTER TABLE entscheidung ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(art) + octet_length(regelversion) + coalesce(octet_length(katalogstand), 0) + octet_length(grund)
  + octet_length(daten::text)) STORED;
