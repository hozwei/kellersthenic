# Add a language

[Overview](../../README.en.md) · [Development](development.md) · Add a language

The project ships German only. The code is built so that an additional language is **one extra file per area**, with no change to the code. You do this in your fork.

## The app's interface

1. Copy `web/sprachen/de.json`, e.g. to `web/sprachen/en.json` (name: language code according to ISO 639-1, optionally with a country, e.g. `pt-BR.json`).
2. Translate the values, do not change the keys. Leave placeholders in curly braces (`{name}`, `{n}`) as they are; they are replaced on display. If a key ends in `_1` and the same key exists with `_n`, they are singular and plural.
3. `npm run web` builds the app; `web/bau.mjs` picks up all files in `web/sprachen/` automatically and lists them in its output.

The app chooses the first language of the browser for which a file exists, otherwise German. Missing keys fall back to German individually, so a partial translation works.

## Server messages

Copy `server/sprachen/de.json` likewise to `server/sprachen/en.json` and translate it. The server answers in the first language from the request's `Accept-Language` header for which a file exists, otherwise in German.

## Exercises

Every exercise in the catalog carries a field `sprache` (today always `de`). A translated version is a catalog state of its own: `katalog/Katalog.json` with translated texts (name, instructions, phases, breathing, dos and don'ts …) and `sprache: "en"`; the IDs stay the same so that histories and adjustments fit. `katalog/Begriffe.json` contains the names of the muscles, equipment and complaints.

## What else you should check

- **Date and number format:** The interface currently formats days, times and decimals fixed to German (`'de-DE'`), most of it in `web/src/worte.js`, some places in other files of `web/src/`. For another language, switch them to the chosen one (`import { sprache } from './sprache.js'`).
- **Search and equipment names:** Common words and word endings for the search are in `gemeinsam/suche.js`, the names of the equipment types and their functions in `gemeinsam/coach/geraete.js`.
- **Export:** CSV uses a semicolon and a decimal comma (German Excel); the PDF report uses German headings from `server/sprachen/`.
- **3D view:** The breathing cues come from the catalog text of the respective phase. The buttons of the view itself belong to the model package and are German ([Development](development.md#model-package)).
- **Test:** `test/sprache.test.js` checks that every key used in the code is in `de.json`.
