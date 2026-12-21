-- Steuerung 4b, Paket E2 (Fortschritt): freiwillige Körperdaten nach Fachkonzept 07_Entwicklung §4, eigener Höhepunkt im
-- Jahresrückblick (07_Jahresrueckblick) und Sprachfeld eigener Übungen (Anforderung „Sprache der App“).
--
-- profil.messwerte: Gruppen der Körperdaten, die die Person sehen und erfassen will (gewicht, umfang, weitere = Körperfett
--   und Ruhepuls). Ab Werk leer = alles verborgen. Wer schon Werte hat, bekommt die Gruppen seiner Werte eingeschaltet,
--   damit nach dem Update nichts verschwindet.
-- profil.hoehepunkte: je Kalenderjahr der selbst gewählte Höhepunkt {"2026": {art, ref, text}}; Schema im Code.
-- messwert.stelle/seite/bedingung: eigene Messstelle (Umfang, Pflicht bei art umfang), Seite und Messbedingung;
--   verglichen wird nur dieselbe Stelle und Seite. ausgeblendet: Wert bleibt gespeichert, erscheint aber in keinem Verlauf.
--   Die festen Umfangsarten (umfang_taille …) werden zu art umfang mit Stelle; der Server nimmt sie von verbundenen Apps
--   weiter an und wandelt sie genauso.
-- eigene_uebung.daten.sprache: Sprache der Texte (Voreinstellung de), wie katalog_uebung.sprache. Bestehende Zeilen bleiben
--   unverändert (fehlt das Feld, gilt de; sonst bekämen alle Geräte neue Versionen und offene Bearbeitungen Konflikte).

ALTER TABLE profil
  ADD COLUMN messwerte   text[] NOT NULL DEFAULT '{}' CHECK (messwerte <@ ARRAY['gewicht', 'umfang', 'weitere']::text[]),
  ADD COLUMN hoehepunkte jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(hoehepunkte) = 'object' AND octet_length(hoehepunkte::text) <= 16384);

ALTER TABLE profil DROP COLUMN groesse;
ALTER TABLE profil ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  coalesce(octet_length(erfahrung), 0) + coalesce(octet_length(notiz), 0) + octet_length(hoehepunkte::text)) STORED;

ALTER TABLE messwert
  ADD COLUMN stelle       text CHECK (stelle IS NULL OR length(stelle) BETWEEN 1 AND 60),
  ADD COLUMN seite        text CHECK (seite IN ('links', 'rechts')),
  ADD COLUMN bedingung    text CHECK (bedingung IS NULL OR length(bedingung) <= 120),
  ADD COLUMN ausgeblendet boolean NOT NULL DEFAULT false;

UPDATE messwert SET art = 'umfang', stelle = CASE art
    WHEN 'umfang_taille' THEN 'Taille' WHEN 'umfang_huefte' THEN 'Hüfte' WHEN 'umfang_brust' THEN 'Brust'
    WHEN 'umfang_oberarm' THEN 'Oberarm' WHEN 'umfang_oberschenkel' THEN 'Oberschenkel' END
  WHERE art IN ('umfang_taille', 'umfang_huefte', 'umfang_brust', 'umfang_oberarm', 'umfang_oberschenkel');

ALTER TABLE messwert ADD CONSTRAINT messwert_stelle CHECK ((art = 'umfang') = (stelle IS NOT NULL) AND (seite IS NULL OR art = 'umfang'));

ALTER TABLE messwert DROP COLUMN groesse;
ALTER TABLE messwert ADD COLUMN groesse int NOT NULL GENERATED ALWAYS AS (
  octet_length(art) + octet_length(einheit) + coalesce(octet_length(notiz), 0) + coalesce(octet_length(stelle), 0)
  + coalesce(octet_length(bedingung), 0)) STORED;

-- Gruppen einschalten, in denen die Person schon Werte hat (auch ausgeblendete, gelöschte nicht); fehlt das Profil, entsteht es
INSERT INTO profil (id, benutzer_id, messwerte)
SELECT benutzer_id, benutzer_id, array_agg(DISTINCT gruppe ORDER BY gruppe)
  FROM (SELECT benutzer_id, CASE WHEN art = 'gewicht' THEN 'gewicht' WHEN art = 'umfang' THEN 'umfang' ELSE 'weitere' END AS gruppe
          FROM messwert WHERE geloescht_am IS NULL) m GROUP BY benutzer_id
ON CONFLICT (id) DO UPDATE SET messwerte = EXCLUDED.messwerte;

