// Baut das Modell-Paket der 3D-Ansicht aus einer Webfassung (Modellbau/webfassung.mjs) und schreibt modelle.lock.
// Aufruf: node werkzeuge/modelle-paket.mjs <webfassung> <ausgabeordner> --uebungen=<Ansichten/uebungen.js> [--url=<Basis-URL des Release>] [--katalog=<Katalog.json>]
// Ergebnis: <ausgabe>/kellersthenic-modelle-<JJJJMMTT>.tar (Inhalt 3d/…) und Plattform/modelle.lock (Datei, SHA-256, Größe, URL).
// Anpassungen für die Plattform (die Webfassung selbst bleibt unverändert):
//  - Inline-Skripte der index.html werden eigene Dateien mit Prüfsumme im Namen (CSP ohne 'unsafe-inline').
//  - einbettung.js wählt die Übung aus #uebung=<id> und blendet im Rahmen der App Kopf und Reiter aus. Sie meldet der App
//    die Höhe des Inhalts (ks-hoehe: der Rahmen wächst mit, kein inneres Scrollen), die laufende Phase (ks-phase: Ablauf
//    hervorheben), Stellen zum Hinscrollen (ks-zeigen) und den Griffwechsel (ks-uebung); ks-springen der App setzt die
//    Animation auf eine Phase, ks-fenster nennt die Fensterhöhe der App (begrenzt die Szene). Mit
//    &katalog=<UEB-…> nimmt sie von der App (postMessage, nur gleicher Ursprung) die Phasen dieser Katalog-ID
//    an, damit der Atemhinweis den Text der Installation zeigt (angepasste Übungen, offline aus dem Block).
//    Kennt das Paket die gewählte Animation nicht, zeigt der Rahmen einen Hinweis statt einer fremden Übung.
//  - sw.js holt die Startseite beim Einrichten frisch vom Server und lässt sie danach bei ihren Dateien (dienst-3d.mjs).
//  - animationen.json ordnet jede Animation einer Katalog-ID zu (UEB genau, GRU als Beispiel der Grundübung)
//    und nennt die Ausführung, deren Phasen die Atmung zeigt (atmung, bezug; Modellbau/atmung.mjs).
//  - offline.json nennt die Dateien der Ansicht und je Animation, damit die App sie vor dem Training ohne Netz lädt.
// Ausgabe nie in den Projektordner (große Dateien gehören in /data/test bzw. als Release-Paket nach GitHub).
import { createHash } from 'node:crypto'
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { brotliCompressSync, constants, gunzipSync, gzipSync } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { dienstAnpassen } from './dienst-3d.mjs'

const hier = fileURLToPath(new URL('..', import.meta.url))
const [quelle, ausgabe] = process.argv.slice(2).filter(a => !a.startsWith('--'))
const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')))
// --katalog ist Pflicht: ohne ihn lassen sich Zuordnung und Atmung nicht gegen den Katalog prüfen.
if (!quelle || !ausgabe || !opt.uebungen || !opt.katalog) throw Error('Aufruf: node werkzeuge/modelle-paket.mjs <webfassung> <ausgabeordner> --uebungen=<Ansichten/uebungen.js> --katalog=<Katalog.json> [--url=…]')
if (!existsSync(join(quelle, 'index.html'))) throw Error('Keine Webfassung: index.html fehlt in ' + quelle)
if (resolve(ausgabe).startsWith(resolve(hier))) throw Error('Ausgabe liegt im Code der Plattform: ' + ausgabe)

// Nur normale Dateien und Ordner: ein Link im Paket würde unter /3d/ Dateien des Containers ausliefern.
// Das Paket ist öffentlich (Release-Anhang): keine Punktdateien, nur bekannte Endungen, keine Schlüsselblöcke (Audit N22).
const ENDUNGEN = /\.(html|js|mjs|css|json|glb|gltf|bin|png|jpg|jpeg|webp|svg|wasm|woff2?|ttf|txt|md|webmanifest|ico|gz)$/i
const ohneLinks = (o) => { for (const d of readdirSync(o)) {
  const s = lstatSync(join(o, d))
  if (d.startsWith('.')) throw Error('Punktdatei im Paket: ' + join(o, d))
  if (s.isDirectory()) ohneLinks(join(o, d))
  else if (!s.isFile()) throw Error('Kein normale Datei: ' + join(o, d))
  else if (!ENDUNGEN.test(d)) throw Error('Unbekannte Endung im Paket: ' + join(o, d))
  else if (/\.(html|js|mjs|css|json|txt|md|svg)$/i.test(d) && /-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50,}|AKIA[0-9A-Z]{16}/.test(readFileSync(join(o, d), 'utf8'))) throw Error('Geheimnis im Paket: ' + join(o, d))
} }
ohneLinks(quelle)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const kurz = (b) => sha(b).slice(0, 12)
const stufe = join(ausgabe, 'stufe')
rmSync(stufe, { recursive: true, force: true })
mkdirSync(join(stufe, '3d'), { recursive: true })
cpSync(quelle, join(stufe, '3d'), { recursive: true })
const ziel = join(stufe, '3d')
// Herkunftsangaben in Kommentaren neutralisieren und prüfen (werkzeuge/neutral.mjs liegt nur im Projektordner, nicht im Repo)
const neutral = await import('./neutral.mjs').catch(() => null)
if (neutral) {
  neutral.ordner(ziel)
  // Die gepackten Fassungen stammen noch aus der Webfassung: neu packen, wo der Text jetzt anders ist
  for (const d of readdirSync(ziel, { recursive: true })) {
    if (!/\.(m?js|json|css|html|svg|txt|webmanifest)\.gz$/.test(d)) continue
    const klar = readFileSync(join(ziel, d.slice(0, -3)))
    if (!gunzipSync(readFileSync(join(ziel, d))).equals(klar)) writeFileSync(join(ziel, d), gzipSync(klar, { level: 9 }))
  }
  const funde = neutral.pruefen(ziel)
  if (funde.length) throw Error('Herkunftsangabe im Paket: ' + funde.map(f => `${f.datei}:${f.zeile}`).join(', '))
}
const ablegen = (name, inhalt) => {
  const punkt = name.lastIndexOf('.')
  const datei = `${name.slice(0, punkt)}.${kurz(inhalt)}${name.slice(punkt)}`
  writeFileSync(join(ziel, datei), inhalt)
  writeFileSync(join(ziel, datei + '.gz'), gzipSync(inhalt, { level: 9 }))
  return datei
}

// 1. Inline-Skripte auslagern
let html = readFileSync(join(ziel, 'index.html'), 'utf8')
let n = 0
html = html.replace(/<script>([\s\S]*?)<\/script>/g, (_, js) => `<script src="${ablegen(`inline-${n++}.js`, Buffer.from(js.trim() + '\n'))}"></script>`)
if (/<script>|\son[a-z]+="|\sstyle="/i.test(html)) throw Error('index.html enthält noch Inline-Skripte, Ereignis- oder Stilattribute (CSP)')

// 2. Einbettung: Übung aus dem Anker wählen; im Rahmen der App Kopf und Reiter ausblenden
const einbettungJs = `// Kellersthenic: Einbettung der 3D-Ansicht in die App (Plattform/werkzeuge/modelle-paket.mjs).
(() => {
  const wurzel = document.documentElement
  if (window.top !== window) wurzel.classList.add('eingebettet')
  // Farben und Seitenrand der App (gleicher Ursprung): Die Ansicht sieht damit aus wie die Seite um sie herum, hell und dunkel und in
  // jedem Bereich (Ansichten/stil.css, .in-app). --drei-ort am Rahmen sagt, worauf sie steht: grund, blatt oder buehne. Fehlt ein Wert
  // (ältere App), bleibt ihr eigenes Aussehen.
  const FARBEN = ['grund', 'flaeche', 'feld', 'rand', 'rand-stark', 'text', 'leise', 'akzent', 'auf-akzent', 'sanft', 'held1', 'held2', 'held-text', 'held-leise', 'kontrast', 'kontrast2', 'auf-kontrast']
  const angleichen = () => {
    let rahmen = null
    try { rahmen = window.frameElement } catch { /* fremder Ursprung */ }
    if (!rahmen) return
    const s = parent.getComputedStyle(parent.document.documentElement), werte = FARBEN.map(k => [k, s.getPropertyValue('--' + k).trim()])
    const ort = parent.getComputedStyle(rahmen).getPropertyValue('--drei-ort').trim(), da = !!ort && werte.every(([, v]) => /^#[0-9a-f]{3,8}$/i.test(v))
    wurzel.classList.toggle('in-app', da)
    wurzel.dataset.ort = ort
    for (const [k, v] of werte) if (da) wurzel.style.setProperty('--app-' + k, v); else wurzel.style.removeProperty('--app-' + k)
    // Seitenrand: So weit ragt der Rahmen links über den Inhalt der Fläche hinaus, in der er liegt.
    let e = rahmen.parentElement, innen = 0
    while (e && !(innen = parseFloat(parent.getComputedStyle(e).paddingLeft) || 0)) e = e.parentElement
    const rand = e ? e.getBoundingClientRect().left + innen - rahmen.getBoundingClientRect().left : 0
    if (rand > 0) wurzel.style.setProperty('--rand-seite', Math.min(600, Math.round(rand * 10) / 10) + 'px')
    dispatchEvent(new Event('ks-farben'))
  }
  angleichen()
  for (const frage of ['(prefers-color-scheme: dark)', '(prefers-contrast: more)']) matchMedia(frage).addEventListener('change', angleichen)
  addEventListener('resize', angleichen)
  const waehlen = () => {
    const id = new URLSearchParams(location.hash.slice(1)).get('uebung')
    if (!id || typeof UEBUNGEN === 'undefined') return
    // Die App kennt eine Animation, die in dieser abgelegten Fassung noch fehlt: Hinweis statt einer fremden Übung.
    const fehlt = !Object.hasOwn(UEBUNGEN, id)
    document.documentElement.classList.toggle('fehlt', fehlt)
    if (fehlt) return
    const wahl = document.getElementById('uebungwahl')
    if (!wahl) return
    const u = UEBUNGEN[id]
    const familie = wahl.querySelector('option[value="familie:' + CSS.escape(u.familie) + '"]')
    const wert = familie ? familie.value : id
    if (wahl.value !== wert) { wahl.value = wert; wahl.dispatchEvent(new Event('change')) }
    const griff = familie && u.griff && document.querySelector('[data-griff="' + CSS.escape(u.griff.position) + '"]')
    if (griff && griff.getAttribute('aria-pressed') !== 'true') griff.click()
  }
  // Atmung: Text der Installation für die Katalog-ID aus dem Anker. Nur Nachrichten der eigenen App
  // (gleicher Ursprung, Elternfenster); ansicht.js nutzt ihn nur, wenn die ID zur Animation passt.
  let katalog = null
  const KATALOG = /^UEB-\\d{6}(-A\\d{2})?$/
  const melden = () => { if (katalog && window.top !== window) parent.postMessage({ art: 'ks-bereit', katalog }, location.origin) }
  const anker = () => {
    const k = new URLSearchParams(location.hash.slice(1)).get('katalog')
    const neu = k && KATALOG.test(k) ? k : null
    if (neu !== katalog) { katalog = neu; window.ATEM_VORGABE = null; dispatchEvent(new Event('atemvorgabe')) }
    melden()
  }
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== window.parent) return
    const d = e.data
    if (d && d.art === 'ks-springen' && katalog && d.katalog === katalog && Number.isInteger(d.nr)) { dispatchEvent(new CustomEvent('springen', { detail: { katalog, nr: d.nr } })); return }
    // Höhe des Fensters der App: begrenzt die Szene, damit Zeitleiste und Hinweis im Blick bleiben (Ansichten/stil.css, --fenster).
    if (d && d.art === 'ks-fenster' && Number.isFinite(d.hoehe)) { document.documentElement.style.setProperty('--fenster', Math.min(10000, Math.max(300, Math.round(d.hoehe))) + 'px'); hoehe = 0; requestAnimationFrame(messen); return }
    if (!d || d.art !== 'ks-atmung' || !katalog || d.katalog !== katalog || !Array.isArray(d.phasen)) return
    const text = (x) => typeof x === 'string' ? x.slice(0, 300) : ''
    window.ATEM_VORGABE = { katalog, phasen: d.phasen.slice(0, 30).map(p => ({ nr: Number(p?.nr), phase: text(p?.phase), atmung: text(p?.atmung) })) }
    dispatchEvent(new Event('atemvorgabe'))
  })
  // Nachrichten an die App: nur ins Elternfenster gleichen Ursprungs.
  const an = (nachricht) => { if (window.top !== window) parent.postMessage(nachricht, location.origin) }
  // Höhe des Inhalts (nicht des Rahmens): Der Rahmen wird so hoch wie die Ansicht, es gibt kein inneres Scrollen.
  let hoehe = 0
  const messen = () => { const h = Math.ceil(document.body.getBoundingClientRect().height); if (h > 0 && h !== hoehe) { hoehe = h; an({ art: 'ks-hoehe', hoehe: h }) } }
  new ResizeObserver(messen).observe(document.body)
  addEventListener('load', messen)
  document.addEventListener('phasewechsel', (e) => an({ art: 'ks-phase', katalog: e.detail.katalog, nr: e.detail.nr, art_atmung: e.detail.art }))
  document.addEventListener('zeigen', (e) => an({ art: 'ks-zeigen', y: Math.round(e.detail.y) }))
  // Griffwechsel: die App wechselt auf die Seite der gezeigten Ausführung (nur, wenn sie genau diese Übung zeigt).
  document.addEventListener('uebungwechsel', (e) => { if (KATALOG.test(e.detail.katalog || '')) an({ art: 'ks-uebung', katalog: e.detail.katalog }) })
  waehlen()
  anker()
  // Die App wechselt die Übung im selben Rahmen über den Anker (ohne neu zu laden).
  addEventListener('hashchange', () => { waehlen(); anker() })
})()
`
const einbettungCss = `/* Kellersthenic: in der App eingebettet ohne Kopf, Reiter, Hilfe und Download (Aufbau in Ansichten/stil.css, .eingebettet) */
.eingebettet header, .eingebettet #hilfeDialog, .eingebettet #glb { display: none !important; }
.eingebettet.fehlt main > * { display: none !important; }
.eingebettet.fehlt main::before { content: 'Diese Animation liegt noch nicht auf dem Gerät. Bitte mit Verbindung öffnen.'; display: block; padding: 24px; text-align: center; font: 16px/1.5 system-ui, sans-serif; }
`
const ansicht = html.match(/<script src="(ansicht\.[0-9a-f]{12}\.js)"><\/script>/)
if (!ansicht) throw Error('ansicht.<h>.js nicht in index.html gefunden')
html = html.replace(ansicht[0], `${ansicht[0]}\n<script src="${ablegen('einbettung.js', Buffer.from(einbettungJs))}"></script>`)
html = html.replace('</head>', `  <link rel="stylesheet" href="${ablegen('einbettung.css', Buffer.from(einbettungCss))}">\n</head>`)
writeFileSync(join(ziel, 'index.html'), html)
writeFileSync(join(ziel, 'index.html.gz'), gzipSync(html, { level: 9 }))

// Inline-Stile in SVG-Dateien (die Muskelkarte bringt ein <style> mit): Prüfsummen für style-src der 3D-Ansicht.
const stile = new Set()
for (const d of readdirSync(ziel).filter(d => d.endsWith('.svg'))) {
  for (const m of readFileSync(join(ziel, d), 'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) stile.add('sha256-' + createHash('sha256').update(m[1]).digest('base64'))
}
writeFileSync(join(ziel, 'csp.json'), JSON.stringify({ stil: [...stile].sort() }, null, 1) + '\n')

// 3. Animationen → Katalog-IDs. Die Latzugszenen tragen keine Katalog-ID; die drei MOST-GRIP-Griffe sind UEB-000295 bis -297
//    (Modellbibliothek.md, „Modellbau und Prüfung“; Abgleich mit dem Katalog über --katalog).
const LATZUG = { eng: 'UEB-000295', mittel: 'UEB-000296', neutral: 'UEB-000297' }
const uebersichtDatei = readdirSync(ziel).find(d => /^uebersicht\.[0-9a-f]{12}\.js$/.test(d))
if (!uebersichtDatei) throw Error('uebersicht.<h>.js fehlt')
// Werte aus den eigenen Skripten des Projekts in einem leeren Kontext lesen (keine Sicherheitsgrenze, nur keine globalen Namen von Node).
const wert = (datei, name) => runInNewContext(readFileSync(datei, 'utf8') + `;${name}`, Object.create(null), { timeout: 2000 })
const UEBUNGEN = wert(join(ziel, uebersichtDatei), 'UEBUNGEN')
const QUELLE = wert(opt.uebungen, 'UEBUNGEN')
const animationen = []
for (const u of Object.values(UEBUNGEN)) {
  const katalog = u.familie === 'latzug' ? LATZUG[u.griff?.position] : QUELLE[u.id]?.katalog
  const atmung = QUELLE[u.id]?.atmung
  if (!katalog) { console.warn(`Animation ${u.id} ohne Katalog-ID, nicht zugeordnet`); continue }
  if (!atmung?.katalog || !['genau', 'ausfuehrung', 'aehnlich'].includes(atmung.bezug)) throw Error(`Animation ${u.id} ohne Atmung (Modellbau: node atmung.mjs)`)
  if (atmung.bezug === 'genau' && atmung.katalog !== katalog) throw Error(`Animation ${u.id}: Atmung ${atmung.katalog} ist nicht die Katalog-ID ${katalog}`)
  animationen.push({ id: u.id, name: u.name, katalog, atmung: atmung.katalog, bezug: atmung.bezug })
}
{
  const ids = new Map(JSON.parse(readFileSync(opt.katalog, 'utf8')).map(e => [e.id, e]))
  for (const a of animationen.filter(a => a.katalog.startsWith('UEB-'))) {
    const e = ids.get(a.katalog)
    if (!e || !/latzug/i.test(e.name) !== !/latzug/i.test(a.name)) throw Error(`Zuordnung ${a.id} → ${a.katalog} passt nicht zum Katalog (${e?.name})`)
  }
  // Atmung: Ausführung vorhanden, gehört zur Grundübung der Animation, jede Phase ist zugeordnet. Zeigt die Animation genau diese
  // Übung, dürfen Phasen offen bleiben, die sie nicht zeigt (etwa ein zweiter Durchgang); die übrigen müssen nach Nummer und Name passen.
  for (const a of animationen) {
    const e = ids.get(a.atmung), phasen = QUELLE[a.id].atmung.phasen
    if (!e) throw Error(`Atmung ${a.id} → ${a.atmung} fehlt im Katalog`)
    if (a.bezug !== 'genau' && e.ordnung?.grund_id !== a.katalog) throw Error(`Atmung ${a.id} → ${a.atmung} gehört nicht zu ${a.katalog}`)
    const soll = (e.phasen || []).filter(p => a.bezug !== 'genau' || phasen.some(q => q.nr === p.nr))
    // In Durchgängen (21er-Methode) kommt eine Phase mehrfach vor: jede einmal vergleichen.
    const ist = [...new Map(phasen.map(p => [p.nr, p.phase]))].sort((x, y) => x[0] - y[0])
    if (JSON.stringify(soll.map(p => [p.nr, p.phase])) !== JSON.stringify(ist)) throw Error(`Atmung ${a.id}: Phasen von ${a.atmung} passen nicht (Modellbau: node atmung.mjs)`)
  }
}
writeFileSync(join(ziel, 'animationen.json'), JSON.stringify(animationen, null, 1) + '\n')

// 3a. offline.json: Dateien, die die App vor einem Training ohne Netz lädt (Konzept Abschnitt 6). kern = Seite der Ansicht
//     samt Figuren, animationen = je Animation Datenblock, Bewegung, Formen, Körper/Bindung und Geräte beider Figuren.
const APP = wert(join(ziel, uebersichtDatei), 'APP')
const swKern = JSON.parse(readFileSync(join(ziel, 'sw.js'), 'utf8').match(/const KERN=(\[[^\]]*\])/)?.[1] ?? '[]').filter(p => p !== './')
const htmlRefs = [...html.matchAll(/\s(?:src|href)="([^"#:]+)"/g)].map(m => m[1])
const figuren = Object.values(APP.figuren || {}).flatMap(f => Object.values(f))
const kern = [...new Set(['index.html', ...htmlRefs, ...swKern, ...figuren])]
const offlineAnim = {}
for (const a of animationen) {
  const u = UEBUNGEN[a.id]
  const block = APP.bloecke?.[u.block]
  if (!block) throw Error(`Datenblock der Animation ${a.id} fehlt`)
  const daten = JSON.parse(readFileSync(join(ziel, block), 'utf8'))[a.id]
  // Die Ansicht liest die Atmung aus dem Block; sie muss zu animationen.json (aus --uebungen) passen.
  if (JSON.stringify(daten?.atmung) !== JSON.stringify(QUELLE[a.id].atmung)) throw Error(`Atmung ${a.id}: Webfassung und --uebungen verschieden alt`)
  const szenen = daten?.szenen || {}
  const dateienSzene = Object.values(szenen).flatMap(s => [s.bew, s.form, s.koerper, s.bindung, ...Object.values(s.geraete || {})]).filter(Boolean)
  offlineAnim[a.id] = [...new Set([block, ...dateienSzene])]
}
for (const p of [...kern, ...Object.values(offlineAnim).flat()]) if (!existsSync(join(ziel, p))) throw Error('offline.json nennt eine fehlende Datei: ' + p)
writeFileSync(join(ziel, 'offline.json'), JSON.stringify({ kern, animationen: offlineAnim }, null, 1) + '\n')

// 3b. Service Worker der Ansicht: Startseite und Dateien immer aus derselben Fassung
const dienst = dienstAnpassen(readFileSync(join(ziel, 'sw.js'), 'utf8'))
writeFileSync(join(ziel, 'sw.js'), dienst)
if (existsSync(join(ziel, 'sw.js.gz'))) writeFileSync(join(ziel, 'sw.js.gz'), gzipSync(dienst, { level: 9 }))

// 3c. Zu jeder gepackten Datei auch Brotli (rund 15 % kleiner als gzip); der Server gibt aus, was der Browser versteht.
//     Übungsdateien (Uebungen/, je Figur Bewegung und Formen) nur als .gz: Ungepackt wären es bei einigen hundert Übungen mehrere GB.
//     Der Server packt sie für einen Abruf ohne gzip selbst aus (server/app.js).
for (const d of readdirSync(ziel, { recursive: true }).filter(d => d.endsWith('.gz'))) {
  if (d.startsWith('Uebungen/')) { rmSync(join(ziel, d.slice(0, -3)), { force: true }); continue }
  const roh = readFileSync(join(ziel, d.slice(0, -3)))
  writeFileSync(join(ziel, d.slice(0, -3) + '.br'), brotliCompressSync(roh, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: roh.length } }))
}

// 4. Paket: feste Reihenfolge, Zeit und Besitzer, damit derselbe Inhalt dieselbe Prüfsumme ergibt
const tag = new Date().toISOString().slice(0, 10).replaceAll('-', '')
const name = `kellersthenic-modelle-${tag}.tar`
const tarPfad = join(ausgabe, name)
execFileSync('tar', ['--sort=name', '--mtime=2026-01-01 00:00Z', '--owner=0', '--group=0', '--numeric-owner', '--mode=a+rX,u+w,go-w', '-C', stufe, '-cf', tarPfad, '3d'])
const inhalt = readFileSync(tarPfad)
const lock = {
  datei: name, sha256: sha(inhalt), groesse: inhalt.length,
  url: opt.url ? opt.url.replace(/\/$/, '') + '/' + name : null,
  animationen: animationen.length, erstellt: new Date().toISOString().slice(0, 10),
  hinweis: 'Modell-Paket der 3D-Ansicht. Der Bau des Image lädt es von url und bricht bei abweichender Prüfsumme ab; ohne url entsteht das Image ohne 3D-Ansicht.'
}
writeFileSync(join(hier, 'modelle.lock'), JSON.stringify(lock, null, 2) + '\n')
const dateien = (o) => readdirSync(o).reduce((s, d) => s + (statSync(join(o, d)).isDirectory() ? dateien(join(o, d)) : 1), 0)
console.log(`${basename(tarPfad)}: ${(inhalt.length / 1e6).toFixed(1)} MB, ${dateien(ziel)} Dateien, ${animationen.length} Animationen, SHA-256 ${lock.sha256}`)
