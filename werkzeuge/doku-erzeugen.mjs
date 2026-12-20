// Erzeugt die Teile der Doku, die aus Daten entstehen:
//   docs/de/quellen-und-dank.md und docs/en/sources-and-thanks.md aus dem Quellenverzeichnis des Katalogs (Quellen.json;
//     Bücher nur mit Titel, Urheber und Ausgabe, nie mit Datei; Webquellen nach Anbieter mit Link)
//   die Liste der Abhängigkeiten in NENNUNGEN.md aus package-lock.json (Pakete, die im Image laufen)
// Aufruf: node werkzeuge/doku-erzeugen.mjs --quellen=<Quellen.json> [--ziel=<ordner mit docs/, NENNUNGEN.md, package-lock.json>]
// repo-bauen.mjs ruft es für das Repo auf; im Projektordner einmal von Hand, damit die Links der Doku stimmen.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split(/=(.*)/s).slice(0, 2)))
const ziel = resolve(arg.ziel || fileURLToPath(new URL('../', import.meta.url)))
if (!arg.quellen) { console.error('--quellen=<Quellen.json> fehlt'); process.exit(2) }
const q = JSON.parse(readFileSync(arg.quellen, 'utf8'))

const md = (s) => String(s ?? '').replace(/([\\`*_[\]<>|])/g, '\\$1').replace(/\s+/g, ' ').trim()
/** Nur öffentliche https-Adressen, ohne Klammern, die den Markdown-Link brechen. */
const link = (u) => (typeof u === 'string' && /^https:\/\/[^\s()<>]+$/.test(u) ? u : null)
/** Anker wie GitHub: Kleinbuchstaben, Satzzeichen weg, Leerzeichen zu Bindestrichen, Doppelte mit -1, -2 … */
function ankerMacher() {
  const gesehen = new Map()
  return (s) => {
    const a = s.replace(/\\(.)/g, '$1').toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')
    const n = gesehen.get(a) || 0
    gesehen.set(a, n + 1)
    return n ? `${a}-${n}` : a
  }
}

function quellenSeite(sprache) {
  const de = sprache === 'de'
  const z = []
  z.push(de ? '# Quellen und Dank' : '# Sources and thanks', '')
  z.push(de ? '[Übersicht](../../README.md) · [Nennungen und Lizenzen](../../NENNUNGEN.md) · [Geräte](geraete.md)'
    : '[Overview](../../README.en.md) · [Credits and licences](../../NENNUNGEN.md) · [Equipment](equipment.md)', '')
  z.push(de
    ? 'Kellersthenic ist eine eigene Sammlung von Übungen. Beim Zusammenstellen haben uns Bücher, Übungskarten, Anleitungen von Herstellern, Fachartikel und Studien geholfen. Wir nennen sie hier als Dank, nicht als Pflicht. Bei einer einzelnen Übung steht eine Quelle nur, wenn sie etwas Eigenes beigetragen hat (eine besondere Variante, Progression oder Methode); allgemein bekannte Grundübungen wie Liegestütz, Kniebeuge oder Klimmzug haben keine. Dateien der Quellen sind nicht Teil des Repos.'
    : 'Kellersthenic is our own collection of exercises. Books, exercise cards, manufacturer manuals, articles and studies helped us put it together. We list them here as a thank-you, not as an obligation. A single exercise only names a source if that source contributed something of its own (a particular variant, progression or method); well-known basics like push-ups, squats or pull-ups have none. Files of the sources are not part of the repository.', '')
  z.push(de ? '## Bücher und Übungshefte' : '## Books and exercise booklets', '')
  for (const b of Object.values(q.pdf || {})) z.push(`- **${md(b.titel)}** · ${md(b.urheber)} · ${md(b.ausgabe)}`)
  z.push('')
  const web = Object.values(q.web || {}).filter(w => link(w.url))
  const gruppen = new Map()
  for (const w of web) { const a = md(w.anbieter || (de ? 'Weitere' : 'Other')); if (!gruppen.has(a)) gruppen.set(a, []); gruppen.get(a).push(w) }
  const namen = [...gruppen.keys()].sort((a, b) => a.localeCompare(b, 'de', { sensitivity: 'base' }))
  z.push(de ? `## Webseiten, Anleitungen und Studien (${web.length} von ${namen.length} Anbietern)` : `## Websites, manuals and studies (${web.length} from ${namen.length} providers)`, '')
  z.push(de ? 'Stand der Abrufe: Dezember 2026. Die Links führen zu den Seiten der Anbieter; Inhalte und Rechte liegen dort.' : 'Retrieved in December 2026. The links lead to the providers’ pages; content and rights remain with them.', '')
  const anker = ankerMacher()
  z.push(namen.map(n => `[${n}](#${anker(n)})`).join(' · '), '')
  for (const n of namen) {
    z.push(`### ${n}`, '')
    const liste = gruppen.get(n).sort((a, b) => String(a.thema).localeCompare(String(b.thema), 'de'))
    for (const w of liste) z.push(`- [${md(w.thema || w.url)}](${link(w.url)})`)
    z.push('')
  }
  return z.join('\n')
}

function abhaengigkeiten() {
  const lock = JSON.parse(readFileSync(join(ziel, 'package-lock.json'), 'utf8'))
  const zeilen = Object.entries(lock.packages).filter(([k, v]) => k && !v.dev && !v.devOptional)
    .map(([k, v]) => [k.replace(/^.*node_modules\//, ''), v.version, v.license || '?'])
    .sort((a, b) => a[0].localeCompare(b[0]))
  const doppelt = new Set()
  const tabelle = ['| Paket | Version | Lizenz |', '|---|---|---|']
  for (const [n, ver, lic] of zeilen) { const k = n + '@' + ver; if (doppelt.has(k)) continue; doppelt.add(k); tabelle.push(`| [${n}](https://www.npmjs.com/package/${n}) | ${ver} | ${lic} |`) }
  const lizenzen = [...new Set(zeilen.map(z => z[2]))].sort()
  return { text: tabelle.join('\n'), anzahl: doppelt.size, lizenzen }
}

mkdirSync(join(ziel, 'docs/de'), { recursive: true }); mkdirSync(join(ziel, 'docs/en'), { recursive: true })
writeFileSync(join(ziel, 'docs/de/quellen-und-dank.md'), quellenSeite('de'))
writeFileSync(join(ziel, 'docs/en/sources-and-thanks.md'), quellenSeite('en'))
const a = abhaengigkeiten()
const erlaubt = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'BlueOak-1.0.0', '0BSD']
const fremd = a.lizenzen.filter(l => !erlaubt.includes(l))
if (fremd.length) { console.error(`Unerwartete Lizenzen: ${fremd.join(', ')} – prüfen und in erlaubt aufnehmen oder Paket ersetzen`); process.exit(1) }
const nPfad = join(ziel, 'NENNUNGEN.md')
const n = readFileSync(nPfad, 'utf8')
const neu = n.replace(/(<!-- ABHAENGIGKEITEN:ANFANG[^>]*-->)[\s\S]*?(<!-- ABHAENGIGKEITEN:ENDE -->)/, `$1\n${a.text}\n$2`)
if (neu === n && !n.includes(a.text)) { console.error('NENNUNGEN.md: Marken ABHAENGIGKEITEN fehlen'); process.exit(1) }
writeFileSync(nPfad, neu)
console.log(`Quellen und Dank: ${Object.keys(q.pdf || {}).length} Bücher, ${Object.keys(q.web || {}).length} Webquellen; NENNUNGEN.md: ${a.anzahl} Pakete (${a.lizenzen.join(', ')})`)
