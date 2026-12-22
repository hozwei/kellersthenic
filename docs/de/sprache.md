# Eine Sprache ergänzen

[Übersicht](../../README.md) · [Entwickeln](entwickeln.md) · Sprache ergänzen

Das Projekt liefert nur Deutsch aus. Der Code ist so gebaut, dass eine weitere Sprache **eine zusätzliche Datei je Bereich** ist, ohne Änderung am Code. Das machst du in deinem Fork.

## Oberfläche der App

1. `web/sprachen/de.json` kopieren, z. B. nach `web/sprachen/en.json` (Name: Sprachcode nach ISO 639-1, optional mit Land, z. B. `pt-BR.json`).
2. Die Werte übersetzen, die Schlüssel nicht ändern. Platzhalter in geschweiften Klammern (`{name}`, `{n}`) stehen lassen; sie werden beim Anzeigen ersetzt. Endet ein Schlüssel auf `_1` und gibt es denselben mit `_n`, sind es Einzahl und Mehrzahl.
3. `npm run web` baut die App; `web/bau.mjs` nimmt alle Dateien in `web/sprachen/` automatisch auf und nennt sie in der Ausgabe.

Die App wählt die erste Sprache des Browsers, für die es eine Datei gibt, sonst Deutsch. Fehlende Schlüssel fallen einzeln auf Deutsch zurück; eine halbe Übersetzung geht also.

## Meldungen des Servers

`server/sprachen/de.json` genauso nach `server/sprachen/en.json` kopieren und übersetzen. Der Server antwortet in der ersten Sprache aus dem Kopf `Accept-Language` der Anfrage, für die es eine Datei gibt, sonst auf Deutsch.

## Übungen

Jede Übung im Katalog trägt ein Feld `sprache` (heute immer `de`). Eine übersetzte Fassung ist ein eigener Katalogstand: `katalog/Katalog.json` mit übersetzten Texten (Name, Anleitung, Phasen, Atmung, Dos und Don'ts …) und `sprache: "en"`; die IDs bleiben gleich, damit Verläufe und Anpassungen passen. `katalog/Begriffe.json` enthält die Namen der Muskeln, Geräte und Beschwerden.

## Was du sonst prüfen solltest

- **Datums- und Zahlenformat:** Die Oberfläche formatiert Tage, Uhrzeiten und Kommazahlen heute fest deutsch (`'de-DE'`), das meiste davon in `web/src/worte.js`, einzelne Stellen in anderen Dateien von `web/src/`. Für eine andere Sprache auf die gewählte umstellen (`import { sprache } from './sprache.js'`).
- **Suche und Gerätenamen:** Geläufige Wörter und Wortendungen für die Suche stehen in `gemeinsam/suche.js`, die Namen der Gerätearten und ihrer Funktionen in `gemeinsam/coach/geraete.js`.
- **Export:** CSV nutzt Semikolon und Dezimalkomma (deutsches Excel), der PDF-Bericht deutsche Überschriften aus `server/sprachen/`.
- **3D-Ansicht:** Die Hinweise zur Atmung kommen aus dem Katalogtext der jeweiligen Phase. Die Knöpfe der Ansicht selbst gehören zum Modell-Paket und sind deutsch ([Entwickeln](entwickeln.md#modell-paket)).
- **Test:** `test/sprache.test.js` prüft, dass jeder im Code benutzte Schlüssel in `de.json` steht.
