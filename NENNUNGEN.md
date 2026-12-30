# Nennungen und Lizenzen

[Übersicht](README.md) · [Quellen und Dank](docs/de/quellen-und-dank.md) · English: see the tables below, they are bilingual where it matters.

Code, Daten und Texte von Kellersthenic stehen unter der [MIT-Lizenz](LICENSE). Fremde Teile behalten ihre eigene Lizenz. Alle hier genannten Lizenzen erlauben die Nutzung in einem Projekt unter MIT, auch kommerziell; sie verlangen, dass die Nennung erhalten bleibt. Wer Kellersthenic weitergibt oder Teile übernimmt, gibt diese Datei mit.

## 3D-Figuren, Knochen und Gewebe

| Teil | Urheber und Quelle | Lizenz | Bearbeitung |
|---|---|---|---|
| Grundfiguren (Körperbasis, Formdaten, Gewichtungen) | [MakeHuman-Kernressourcen](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data), MakeHuman Community | [CC0 1.0](https://static.makehumancommunity.org/about/license.html) | Kopfform, Gestaltung, Haltung und Schuhe für dieses Projekt modelliert |
| Knochen | S. H. Alavi und M. Asseln (2026), [Visible Human 3D Models](https://doi.org/10.57967/hf/10464), vereinfachte Vorlagen des [BoneHub Educational Atlas](https://bonehub.github.io/Educational-Atlas/); T. E. Andreassen, D. R. Hume, L. D. Hamilton, K. E. Walker, S. E. Higinbotham und K. B. Shelburne (2023), [Three Dimensional Lower Extremity Musculoskeletal Geometry of the Visible Human Female and Male](https://doi.org/10.1038/s41597-022-01905-2), Scientific Data 10, 34 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | vereinfacht, teils gespiegelt, gegliedert, an Proportionen und Gelenkflächen der Figuren angepasst, eingefärbt und bewegt |
| Ober- und Unterarmknochen | Eric Bauer and the donor-based undergraduate human anatomy lab at Elon University: [Human humerus 1](https://commons.wikimedia.org/wiki/File:Human_humerus_1.stl), [Human ulna](https://commons.wikimedia.org/wiki/File:Human_ulna.stl), [Human radius](https://commons.wikimedia.org/wiki/File:Human_radius.stl), via Wikimedia Commons | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | vereinfacht, ausgerichtet, gespiegelt, angepasst und animiert |
| Muskeln und weitere Weichgewebe | BodyParts3D, © The Database Center for Life Science, [Daten](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html), [Nutzungshinweise](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | ausgewählte Formen neu vernetzt, getrennt oder gekürzt, geschlossen, gespiegelt, eingefärbt, angepasst und animiert |
| Muskelkarte (SVG) | eigene schematische Zeichnung; Orientierung an [OpenStax, Abbildung 25.5](https://med.libretexts.org/Bookshelves/Nursing/Clinical_Nursing_Skills_%28OpenStax%29/25%3A_Assessment_of_the_Musculoskeletal_System/25.01%3A_Structure_and_Function) | MIT (Projekt) | – |
| Geräte | eigene Modelle nach Herstellermaßen, Anleitungen und Fotos ([Geräte](docs/de/geraete.md)) | MIT (Projekt) | – |

Die App zeigt nur die Oberfläche der Figuren; Knochen und Gewebe nutzen die Werkzeuge in `modellbau/`, die die Vorlagen mit Prüfsumme aus ihren Quellen laden (`modellbau/atlas-quellen.json`). Die Figuren zeigen eine plausible Annäherung an ausgewählte Bewegungen, keine medizinisch kalibrierten Körper.

## Schrift und Bibliotheken in der App

| Teil | Urheber | Lizenz | Wo |
|---|---|---|---|
| [Manrope](https://github.com/sharanda/manrope) | Mikhail Sharanda | [SIL Open Font License 1.1](web/schrift/Manrope-Lizenz.txt) | Oberfläche und PDF-Bericht |
| [three.js](https://threejs.org/) | three.js authors | MIT | 3D-Ansicht (Modell-Paket) |
| [Preact](https://preactjs.com/) | Jason Miller und Mitwirkende | MIT | Oberfläche der App (gebündelt) |
| [QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator) (`qrcode-generator`) | Kazuhiko Arase | MIT | QR-Code beim Einrichten des zweiten Faktors (gebündelt). „QR Code“ ist eine eingetragene Marke der DENSO WAVE INCORPORATED. |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) (Decoder) | Arseny Kapoulkine | MIT | 3D-Ansicht (Modell-Paket) |
| Liste häufiger Passwörter (`server/daten/haeufige-passwoerter.txt`, Auszug aus `xato-net-10-million-passwords-1000000.txt`) | [SecLists](https://github.com/danielmiessler/SecLists), Daniel Miessler und Mitwirkende | MIT | Passwortregeln des Servers |

## Abhängigkeiten des Servers

Diese Pakete laufen im Image (aus `package-lock.json`, ohne Entwicklungswerkzeuge). Die vollständige Stückliste mit Versionen liegt jedem Image als SBOM bei. `BlueOak-1.0.0` ist eine freizügige Lizenz wie MIT.

<!-- ABHAENGIGKEITEN:ANFANG (erzeugt von werkzeuge/doku-erzeugen.mjs, nicht von Hand ändern) -->
| Paket | Version | Lizenz |
|---|---|---|
| [@fastify/accept-negotiator](https://www.npmjs.com/package/@fastify/accept-negotiator) | 2.1.3 | MIT |
| [@fastify/ajv-compiler](https://www.npmjs.com/package/@fastify/ajv-compiler) | 4.0.9 | MIT |
| [@fastify/cookie](https://www.npmjs.com/package/@fastify/cookie) | 11.1.6 | MIT |
| [@fastify/deepmerge](https://www.npmjs.com/package/@fastify/deepmerge) | 3.2.4 | MIT |
| [@fastify/error](https://www.npmjs.com/package/@fastify/error) | 4.3.0 | MIT |
| [@fastify/fast-json-stringify-compiler](https://www.npmjs.com/package/@fastify/fast-json-stringify-compiler) | 5.2.0 | MIT |
| [@fastify/forwarded](https://www.npmjs.com/package/@fastify/forwarded) | 3.1.2 | MIT |
| [@fastify/helmet](https://www.npmjs.com/package/@fastify/helmet) | 13.2.1 | MIT |
| [@fastify/merge-json-schemas](https://www.npmjs.com/package/@fastify/merge-json-schemas) | 0.2.2 | MIT |
| [@fastify/proxy-addr](https://www.npmjs.com/package/@fastify/proxy-addr) | 5.1.3 | MIT |
| [@fastify/rate-limit](https://www.npmjs.com/package/@fastify/rate-limit) | 11.3.1 | MIT |
| [@fastify/send](https://www.npmjs.com/package/@fastify/send) | 4.2.1 | MIT |
| [@fastify/static](https://www.npmjs.com/package/@fastify/static) | 11.0.0 | MIT |
| [@isaacs/nonrecursive-glob-match](https://www.npmjs.com/package/@isaacs/nonrecursive-glob-match) | 1.1.14 | BlueOak-1.0.0 |
| [@lukeed/ms](https://www.npmjs.com/package/@lukeed/ms) | 2.0.2 | MIT |
| [@noble/ciphers](https://www.npmjs.com/package/@noble/ciphers) | 2.5.0 | MIT |
| [@noble/hashes](https://www.npmjs.com/package/@noble/hashes) | 2.5.1 | MIT |
| [@pinojs/redact](https://www.npmjs.com/package/@pinojs/redact) | 0.4.0 | MIT |
| [abstract-logging](https://www.npmjs.com/package/abstract-logging) | 2.0.1 | MIT |
| [ajv](https://www.npmjs.com/package/ajv) | 8.20.0 | MIT |
| [ajv-formats](https://www.npmjs.com/package/ajv-formats) | 3.0.1 | MIT |
| [atomic-sleep](https://www.npmjs.com/package/atomic-sleep) | 1.0.0 | MIT |
| [avvio](https://www.npmjs.com/package/avvio) | 9.3.1 | MIT |
| [balanced-match](https://www.npmjs.com/package/balanced-match) | 4.0.4 | MIT |
| [brace-expansion](https://www.npmjs.com/package/brace-expansion) | 5.1.6 | MIT |
| [brotli](https://www.npmjs.com/package/brotli) | 2.2.0 | MIT |
| [content-disposition](https://www.npmjs.com/package/content-disposition) | 3.1.0 | MIT |
| [cookie](https://www.npmjs.com/package/cookie) | 2.0.2 | MIT |
| [depd](https://www.npmjs.com/package/depd) | 2.0.0 | MIT |
| [dequal](https://www.npmjs.com/package/dequal) | 2.0.3 | MIT |
| [dfa](https://www.npmjs.com/package/dfa) | 2.0.0 | MIT |
| [escape-html](https://www.npmjs.com/package/escape-html) | 1.0.3 | MIT |
| [fast-decode-uri-component](https://www.npmjs.com/package/fast-decode-uri-component) | 1.0.1 | MIT |
| [fast-deep-equal](https://www.npmjs.com/package/fast-deep-equal) | 3.1.3 | MIT |
| [fast-json-stringify](https://www.npmjs.com/package/fast-json-stringify) | 7.4.2 | MIT |
| [fast-querystring](https://www.npmjs.com/package/fast-querystring) | 1.1.2 | MIT |
| [fast-uri](https://www.npmjs.com/package/fast-uri) | 3.1.9 | BSD-3-Clause |
| [fast-uri](https://www.npmjs.com/package/fast-uri) | 4.2.4 | BSD-3-Clause |
| [fastify](https://www.npmjs.com/package/fastify) | 5.12.10 | MIT |
| [fastify-plugin](https://www.npmjs.com/package/fastify-plugin) | 6.0.1 | MIT |
| [fastq](https://www.npmjs.com/package/fastq) | 1.20.5 | ISC |
| [fflate](https://www.npmjs.com/package/fflate) | 0.8.4 | MIT |
| [find-my-way](https://www.npmjs.com/package/find-my-way) | 9.10.2 | MIT |
| [fontkit](https://www.npmjs.com/package/fontkit) | 3.1.1 | MIT |
| [glob](https://www.npmjs.com/package/glob) | 14.0.9 | BlueOak-1.0.0 |
| [helmet](https://www.npmjs.com/package/helmet) | 8.3.1 | MIT |
| [http-errors](https://www.npmjs.com/package/http-errors) | 2.0.1 | MIT |
| [inherits](https://www.npmjs.com/package/inherits) | 2.0.4 | ISC |
| [ip-address](https://www.npmjs.com/package/ip-address) | 10.7.7 | MIT |
| [ipaddr.js](https://www.npmjs.com/package/ipaddr.js) | 2.5.0 | MIT |
| [jose](https://www.npmjs.com/package/jose) | 6.3.1 | MIT |
| [json-schema-ref-resolver](https://www.npmjs.com/package/json-schema-ref-resolver) | 3.0.1 | MIT |
| [json-schema-traverse](https://www.npmjs.com/package/json-schema-traverse) | 1.0.0 | MIT |
| [light-my-request](https://www.npmjs.com/package/light-my-request) | 6.8.4 | BSD-3-Clause |
| [linebreak](https://www.npmjs.com/package/linebreak) | 2.2.0 | MIT |
| [lru-cache](https://www.npmjs.com/package/lru-cache) | 11.6.3 | BlueOak-1.0.0 |
| [mime](https://www.npmjs.com/package/mime) | 3.0.0 | MIT |
| [minimatch](https://www.npmjs.com/package/minimatch) | 11.0.31 | BlueOak-1.0.0 |
| [minipass](https://www.npmjs.com/package/minipass) | 7.1.3 | BlueOak-1.0.0 |
| [oauth4webapi](https://www.npmjs.com/package/oauth4webapi) | 3.8.9 | MIT |
| [on-exit-leak-free](https://www.npmjs.com/package/on-exit-leak-free) | 2.1.2 | MIT |
| [openid-client](https://www.npmjs.com/package/openid-client) | 6.9.1 | MIT |
| [path-scurry](https://www.npmjs.com/package/path-scurry) | 3.0.3 | BlueOak-1.0.0 |
| [pdfkit](https://www.npmjs.com/package/pdfkit) | 0.21.0 | MIT |
| [pg](https://www.npmjs.com/package/pg) | 8.23.1 | MIT |
| [pg-cloudflare](https://www.npmjs.com/package/pg-cloudflare) | 1.4.1 | MIT |
| [pg-connection-string](https://www.npmjs.com/package/pg-connection-string) | 2.14.1 | MIT |
| [pg-int8](https://www.npmjs.com/package/pg-int8) | 1.0.1 | ISC |
| [pg-pool](https://www.npmjs.com/package/pg-pool) | 3.14.0 | MIT |
| [pg-protocol](https://www.npmjs.com/package/pg-protocol) | 1.16.1 | MIT |
| [pg-types](https://www.npmjs.com/package/pg-types) | 2.2.0 | MIT |
| [pgpass](https://www.npmjs.com/package/pgpass) | 1.0.5 | MIT |
| [pino](https://www.npmjs.com/package/pino) | 10.4.0 | MIT |
| [pino-abstract-transport](https://www.npmjs.com/package/pino-abstract-transport) | 3.0.0 | MIT |
| [pino-std-serializers](https://www.npmjs.com/package/pino-std-serializers) | 7.1.0 | MIT |
| [png-js](https://www.npmjs.com/package/png-js) | 3.0.0 | MIT |
| [postgres-array](https://www.npmjs.com/package/postgres-array) | 2.0.0 | MIT |
| [postgres-bytea](https://www.npmjs.com/package/postgres-bytea) | 1.0.1 | MIT |
| [postgres-date](https://www.npmjs.com/package/postgres-date) | 1.0.7 | MIT |
| [postgres-interval](https://www.npmjs.com/package/postgres-interval) | 1.2.0 | MIT |
| [preact](https://www.npmjs.com/package/preact) | 11.3.0 | MIT |
| [process-warning](https://www.npmjs.com/package/process-warning) | 5.1.1 | MIT |
| [qrcode-generator](https://www.npmjs.com/package/qrcode-generator) | 2.0.4 | MIT |
| [quick-format-unescaped](https://www.npmjs.com/package/quick-format-unescaped) | 4.0.4 | MIT |
| [real-require](https://www.npmjs.com/package/real-require) | 1.0.0 | MIT |
| [require-from-string](https://www.npmjs.com/package/require-from-string) | 2.0.2 | MIT |
| [restructure](https://www.npmjs.com/package/restructure) | 3.0.2 | MIT |
| [ret](https://www.npmjs.com/package/ret) | 0.5.1 | MIT |
| [reusify](https://www.npmjs.com/package/reusify) | 1.1.0 | MIT |
| [rfdc](https://www.npmjs.com/package/rfdc) | 1.4.1 | MIT |
| [safe-regex2](https://www.npmjs.com/package/safe-regex2) | 5.1.2 | MIT |
| [safe-stable-stringify](https://www.npmjs.com/package/safe-stable-stringify) | 2.5.0 | MIT |
| [secure-json-parse](https://www.npmjs.com/package/secure-json-parse) | 4.1.1 | BSD-3-Clause |
| [semver](https://www.npmjs.com/package/semver) | 7.8.6 | ISC |
| [set-cookie-parser](https://www.npmjs.com/package/set-cookie-parser) | 4.1.1 | MIT |
| [setprototypeof](https://www.npmjs.com/package/setprototypeof) | 1.2.0 | ISC |
| [sonic-boom](https://www.npmjs.com/package/sonic-boom) | 4.2.1 | MIT |
| [split2](https://www.npmjs.com/package/split2) | 4.2.0 | ISC |
| [statuses](https://www.npmjs.com/package/statuses) | 2.0.2 | MIT |
| [thread-stream](https://www.npmjs.com/package/thread-stream) | 4.2.1 | MIT |
| [toad-cache](https://www.npmjs.com/package/toad-cache) | 3.7.4 | MIT |
| [toidentifier](https://www.npmjs.com/package/toidentifier) | 1.0.1 | MIT |
| [unicode-properties](https://www.npmjs.com/package/unicode-properties) | 2.0.2 | MIT |
| [unicode-trie](https://www.npmjs.com/package/unicode-trie) | 3.0.0 | MIT |
| [xtend](https://www.npmjs.com/package/xtend) | 4.0.2 | MIT |
<!-- ABHAENGIGKEITEN:ENDE -->

## Quellen des Übungskatalogs

Die Bücher, Übungskarten und Webseiten, aus denen der Katalog entstanden ist, nennen wir als Dank auf der Seite [Quellen und Dank](docs/de/quellen-und-dank.md). Dateien dieser Quellen sind nicht Teil des Repos.
