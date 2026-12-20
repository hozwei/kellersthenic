# Eine Sprache ergänzen

[Übersicht](../../README.md) · [Entwickeln](entwickeln.md) · Sprache ergänzen

Das Projekt liefert nur Deutsch aus. Der Code ist so gebaut, dass eine weitere Sprache **eine zusätzliche Datei je Bereich** ist, ohne Änderung am Code. Das machst du in deinem Fork.

## Oberfläche der App

1. `web/sprachen/de.json` kopieren, z. B. nach `web/sprachen/en.json` (Name: Sprachcode nach ISO 639-1, optional mit Land, z. B. `pt-BR.json`).
2. Die Werte übersetzen, die Schlüssel nicht ändern. Platzhalter in geschweiften Klammern (`{name}`, `{n}`) stehen lassen; sie werden beim Anzeigen ersetzt.
3. `npm run web` baut die App; `web/bau.mjs` nimmt alle Dateien in `web/sprachen/` automatisch auf und nennt sie in der Ausgabe.

Die App wählt die erste Sprache des Browsers, für die es eine Datei gibt, sonst Deutsch. Fehlende Schlüssel fallen einzeln auf Deutsch zurück; eine halbe Übersetzung geht also.

## Meldungen des Servers

`server/sprachen/de.json` genauso nach `server/sprachen/en.json` kopieren und übersetzen. Der Server antwortet in der ersten Sprache aus dem Kopf `Accept-Language` der Anfrage, für die es eine Datei gibt, sonst auf Deutsch.

## Übungen

Jede Übung im Katalog trägt ein Feld `sprache` (heute immer `de`). Eine übersetzte Fassung ist ein eigener Katalogstand: `katalog/Katalog.json` mit übersetzten Texten (Name, Anleitung, Phasen, Atmung, Dos und Don'ts …) und `sprache: "en"`; die IDs bleiben gleich, damit Verläufe und Anpassungen passen. `katalog/Begriffe.json` enthält die Namen der Muskeln, Geräte und Beschwerden.

## Was du sonst prüfen solltest

- **Datums- und Zahlenformat:** Die Oberfläche formatiert Daten heute fest deutsch (`toLocaleDateString('de-DE')`). Für eine andere Sprache diese Stellen in `web/src/` auf die gewählte Sprache umstellen (`import { sprache } from './sprache.js'`).
- **Export:** CSV nutzt Semikolon und Dezimalkomma (deutsches Excel), der PDF-Bericht deutsche Überschriften aus `server/sprachen/`.
- **3D-Ansicht:** Die Hinweise zur Atmung kommen aus dem Katalogtext der jeweiligen Phase.
- **Test:** `test/sprache.test.js` prüft, dass jeder im Code benutzte Schlüssel in `de.json` steht.
