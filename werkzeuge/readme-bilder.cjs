// Bildschirmfotos für die README (docs/bilder/): ein Konto mit sieben Wochen Training, Bouldern und einem Unterziel, davon acht
// Seiten im Handyformat und eine am Rechner. Alle Daten sind erfunden. Datum und Uhrzeit stehen fest, und den Vorschlag plant die
// App auf dem Gerät: Ein späterer Lauf gibt dieselben Bilder, solange sich App und Katalog nicht ändern.
// Aufruf: node readme-bilder.cjs http://127.0.0.1:18080 <ordner>   (frischer Server mit echtem Katalog, Modell-Paket und dem ersten
//   Admin chef / Start-Passwort-1; ohne ENGINE WebKit, sonst ENGINE=chromium, GPU=1 mit Grafikkarte)
// Danach verkleinern: python3 werkzeuge/bilder-verkleinern.py <ordner> docs/bilder   und jedes Bild ansehen.
const pw = require('playwright')
const fs = require('fs')
const { huelle } = require('./zweiter-faktor.cjs')
const [basis, ordner = 'readme-bilder'] = process.argv.slice(2)
const ZONE = 'Europe/Berlin', TAG = '2026-12-18' // ein Freitag; alle Tage liegen in der Winterzeit
const zeit = (tag, uhr) => new Date(`${tag}T${uhr}+01:00`)
let nummer = 0
const neueId = () => '00000000-0000-4000-8000-' + (++nummer).toString(16).padStart(12, '0')

// ---- Beispieldaten ----
const U = { goblet: 'UEB-000502', split: 'UEB-000508', bank: 'UEB-000370', liegestuetz: 'UEB-000003', kreuzheben: 'UEB-000531', bruecke: 'UEB-000216',
  latzug: 'UEB-000296', negativ: 'UEB-000343', planke: 'UEB-000110', pallof: 'UEB-001044-A01', dehnen: 'UEB-001047' }
const KLIMMZUG = 'UEB-000043'
const AUFLAGEN = ['A-ABLAGE', 'A-ANLEITUNG', 'A-FINGER', 'A-FIXPUNKT', 'A-SCHNELL', 'A-SPRUNG', 'A-VORSTUFE'] // bestätigt, sonst fragt der Vorschlag danach
const LEICHT = 'zu_einfach'
/** Einheiten: [Tag, Beginn, Minuten, [Übung, Sätze, Wiederholungen oder Sekunden, kg, Antwort] …]; ohne Antwort „erledigt“. */
const EINHEITEN = [
  ['2026-11-02', '17:45', 34, ['goblet', 2, 10, 10], ['bank', 2, 8, 10], ['kreuzheben', 2, 10, 12], ['planke', 2, 20]],
  ['2026-11-04', '18:10', 31, ['latzug', 2, 8, 30], ['split', 2, 8, 6], ['liegestuetz', 2, 8], ['pallof', 2, 6]],
  ['2026-11-06', '17:30', 38, ['latzug', 2, 10, 30], ['goblet', 2, 10, 10, LEICHT], ['bank', 2, 9, 10], ['dehnen', 2, 20]],
  ['2026-11-09', '18:00', 41, ['kreuzheben', 2, 10, 12, LEICHT], ['bank', 2, 10, 10, LEICHT], ['split', 2, 9, 6], ['planke', 2, 20]],
  ['2026-11-11', '17:50', 36, ['latzug', 2, 10, 30, LEICHT], ['goblet', 2, 8, 12], ['liegestuetz', 2, 9], ['dehnen', 2, 20]],
  ['2026-11-13', '17:45', 43, ['latzug', 3, 10, 30, LEICHT], ['kreuzheben', 2, 8, 14], ['bank', 2, 8, 12], ['pallof', 2, 7]],
  ['2026-11-16', '18:10', 40, ['goblet', 3, 10, 12], ['liegestuetz', 2, 10], ['bruecke', 2, 8], ['planke', 2, 25]],
  ['2026-11-18', '17:30', 37, ['latzug', 2, 8, 35], ['split', 2, 10, 6], ['bank', 2, 9, 12], ['dehnen', 2, 25]],
  ['2026-11-20', '18:00', 44, ['latzug', 3, 8, 35], ['kreuzheben', 3, 10, 14], ['liegestuetz', 2, 10], ['pallof', 2, 8]],
  ['2026-11-23', '17:50', 42, ['goblet', 3, 10, 12, LEICHT], ['bank', 3, 9, 12], ['bruecke', 2, 9], ['planke', 3, 25]],
  ['2026-11-27', '17:45', 45, ['latzug', 3, 9, 35], ['split', 2, 8, 8], ['kreuzheben', 3, 10, 14, LEICHT], ['dehnen', 2, 25]],
  ['2026-11-30', '18:10', 39, ['goblet', 2, 8, 14], ['bank', 3, 10, 12, LEICHT], ['bruecke', 2, 10], ['pallof', 2, 8]],
  ['2026-12-02', '17:30', 41, ['latzug', 3, 10, 35, LEICHT], ['split', 3, 8, 8], ['liegestuetz', 3, 10], ['planke', 3, 30]],
  ['2026-12-04', '18:00', 44, ['latzug', 2, 8, 40], ['kreuzheben', 2, 8, 16], ['bank', 2, 8, 14], ['dehnen', 2, 30]],
  ['2026-12-07', '17:50', 43, ['goblet', 3, 9, 14], ['liegestuetz', 3, 10, null, LEICHT], ['bruecke', 3, 10], ['pallof', 3, 8]],
  ['2026-12-11', '17:45', 46, ['negativ', 1, 2], ['kreuzheben', 3, 9, 16], ['bank', 3, 8, 14], ['planke', 3, 30]],
  ['2026-12-14', '18:10', 42, ['goblet', 3, 10, 14, LEICHT], ['bruecke', 3, 10], ['pallof', 3, 8], ['dehnen', 2, 30]],
  ['2026-12-16', '17:30', 45, ['negativ', 2, 3], ['split', 3, 9, 8], ['bank', 3, 9, 14], ['planke', 3, 30]]
]
/** Bouldertage am Sonntag: [Tag, Anstrengung], der letzte ist erst geplant. */
const BOULDERN = [['2026-11-08', 'regulaer'], ['2026-11-15', 'regulaer'], ['2026-11-29', 'leicht'], ['2026-12-06', 'regulaer'], ['2026-12-13', 'regulaer'], ['2026-12-20', null]]
/** Zwei Durchgänge des Grundtests: [Tag, Knie zur Wand links und rechts (cm), Wandliegestütze, Aufstehen in 30 Sekunden]. */
const TESTS = [['2026-11-03', 6.5, 7, 5, 13], ['2026-12-10', 8, 8.5, 5, 16]]

/** Zeilen für POST /abgleich. katalog: Kennung → Übung aus der Übersicht (Name und Dosierung). */
function zeilen(ich, keller, katalog) {
  const aus = [], dazu = (tabelle, id, daten, am) => { aus.push({ tabelle, id, daten, geaendert_geraet: am.toISOString() }); return id }
  const anfang = zeit('2026-11-01', '10:00')
  dazu('profil', ich.id, { geburtsjahr: null, groesse_cm: null, erfahrung: 'regelmaessig', bouldern: true, einschraenkungen: [], beschwerden: [], auflagen: AUFLAGEN, notiz: null, messwerte: [], hoehepunkte: {} }, anfang)
  dazu('ziel', neueId(), { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null, uebung_id: null }, anfang)
  const unterziel = dazu('unterziel', neueId(), { uebung_id: KLIMMZUG, name: 'Klimmzug', wiederholungen: 10, dauer_s: null, last_kg: null, rang: 1, aktiviert_am: anfang, geschafft_am: null, koennen: { 'UEB-000341': zeit('2026-12-14', '19:00') } }, anfang)
  dazu('vorlage', neueId(), { name: 'Kurz und kräftig', art: 'einheit', ort_id: keller, entwurf: false, notiz: null, fassung: 1, ziel_id: null,
    bloecke: ['goblet', 'liegestuetz', 'latzug', 'planke'].map(kurz => ({ art: 'uebung', uebung_quelle: 'katalog', uebung_id: U[kurz], name: katalog.get(U[kurz]).name, soll: { saetze: 2, ...(kurz === 'planke' ? { dauer_s: 30 } : { wiederholungen: 8 }), pause_s: 90 } })) }, anfang)
  for (const [tag, beginn, minuten, ...uebungen] of EINHEITEN) {
    const ab = zeit(tag, beginn).getTime(), nach = (teil) => new Date(ab + Math.round(minuten * teil) * 60000)
    const einheit = dazu('einheit', neueId(), { quelle: 'coach', vorlage_id: null, vorlage_version: null, name: 'Vorschlag des Coachs', ort_id: keller, begonnen_am: nach(0), beendet_am: nach(1), regelversion: null, katalogstand: null, notiz: null }, nach(1))
    uebungen.forEach(([kurz, saetze, wert, kg = null, antwort = 'erledigt'], i) => {
      const u = katalog.get(U[kurz]), d = u.merkmale.dosierung, zeitlich = d.messgroesse !== 'wiederholungen', { regulaer } = d.stufen
      const stufe = saetze >= regulaer.saetze[0] && wert >= regulaer.bereich[0] ? 'regulaer' : 'leicht'
      const soll = { stufe, saetze, [zeitlich ? 'dauer_s' : 'wiederholungen']: wert, ...(saetze > 1 && { pause_s: d.stufen[stufe].pause_s }), ...(d.je_seite && { seitenweise: true }), ...(kg !== null && { last_kg: kg }) }
      const fertig = (n) => nach((i + n / saetze) / uebungen.length)
      const id = dazu('einheit_uebung', neueId(), { einheit_id: einheit, reihenfolge: i, uebung_quelle: 'katalog', uebung_id: u.id, uebung_version: null, name: u.name, soll, notiz: null, heute: {} }, fertig(saetze))
      for (let n = 1; n <= saetze; n++) for (const seite of d.je_seite ? ['links', 'rechts'] : [null]) {
        dazu('satz', neueId(), { einheit_uebung_id: id, nr: n, seite, wiederholungen: zeitlich ? null : wert, last_kg: kg, dauer_s: zeitlich ? wert : null, strecke_m: null, erledigt_am: fertig(n) }, fertig(n))
      }
      dazu('rueckmeldung', id, { wert: antwort, notiz: null }, fertig(saetze))
    })
  }
  for (const [tag, intensitaet] of BOULDERN) {
    const war = intensitaet !== null
    dazu('sporttag', neueId(), { art: 'bouldern', name: null, datum: tag, beginn: zeit(tag, '16:00'), ende: war ? zeit(tag, '18:15') : null, status: war ? 'stattgefunden' : 'geplant', intensitaet, gemeldet_am: null, notiz: null, bereiche: [] }, war ? zeit(tag, '18:20') : anfang)
  }
  for (const [tag, links, rechts, wand, stuhl] of TESTS) {
    const am = zeit(tag, '18:30'), durchgang_id = neueId()
    for (const [test, seite, wert, einheit, bedingungen] of [['knie_wand', 'links', links, 'cm', {}], ['knie_wand', 'rechts', rechts, 'cm', {}],
      ['wandliegestuetz', null, wand, 'wdh', { fussabstand_cm: 60, anstrengung: 'mittel' }], ['aufstehen_30s', null, stuhl, 'wdh', { sitzhoehe_cm: 44, zaehlweise: 'selbst', anstrengung: 'mittel' }]]) {
      dazu('test_ergebnis', neueId(), { durchgang_id, test, seite, wert, einheit, status: 'abgeschlossen', bedingungen, gemessen_am: am, einheit_uebung_id: null, notiz: null }, am)
    }
  }
  return { aus, unterziel }
}

/** Konto, Orte, Geräte und Beispieldaten über die Schnittstelle anlegen. Ergebnis: Kennung des Ziels. */
async function einrichten(ctx) {
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + (pfad.startsWith('/api/') ? '' : '/api/v1') + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${(await r.text()).slice(0, 400)}`)
    return r.status() === 204 ? null : r.json()
  })
  await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
  await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Bilder-Fuer-Die-Seite-9' })
  await api('POST', '/orte', { name: 'Keller', art: 'drinnen', katalog_ort: 'keller', standardgeraete: true })
  await api('POST', '/orte', { name: 'Garten', art: 'draussen', katalog_ort: 'garten', standardgeraete: true })
  const { orte } = await api('GET', '/geraete')
  await api('PUT', '/ich/geraeteauswahl', { auswahl: orte.flatMap(o => o.geraete.flatMap(g => g.funktionen)).map(f => ({ ausfuehrung_id: f.id, gewaehlt: true, geaendert_geraet: zeit('2026-11-01', '09:00').toISOString() })) })
  const { katalog } = await api('GET', '/offline')
  const uebersicht = await api('GET', katalog.uebersicht)
  const { aus, unterziel } = zeilen(await api('GET', '/ich'), orte.find(o => o.name === 'Keller').id, new Map([...uebersicht.uebungen, ...uebersicht.weitere].map(u => [u.id, u])))
  for (let i = 0; i < aus.length; i += 200) {
    const { ergebnisse } = await api('POST', '/abgleich', { seit: 0, aenderungen: aus.slice(i, i + 200) })
    const schlecht = ergebnisse.findIndex(x => x.status !== 'ok')
    if (schlecht >= 0) throw Error('nicht übernommen: ' + JSON.stringify([aus[i + schlecht], ergebnisse[schlecht]]))
  }
  return unterziel
}

// ---- Aufnehmen ----
const GERAET = { locale: 'de-DE', timezoneId: ZONE, colorScheme: 'dark', serviceWorkers: 'block' }
/** Neue Seite mit fester Uhr; der Coach auf dem Server bleibt außen vor, er plante nach seiner eigenen Uhr. */
async function oeffnen(ctx) {
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  page.on('pageerror', e => { console.error('Fehler in der Seite:', e.message); process.exitCode = 1 })
  await page.route('**/api/v1/coach/vorschlag', r => r.abort())
  await page.clock.setFixedTime(zeit(TAG, '17:40'))
  await page.goto(basis + '/')
  await page.waitForFunction(() => document.documentElement.dataset.offen === '0')
  return page
}
const uhr = (page, um) => page.clock.setFixedTime(zeit(TAG, um))
const zeitWaehlen = (page) => page.locator('.schnellwahl label', { hasText: '30' }).click()
/** Ein Tipp und warten, bis die Seite danach steht. Gleich nach einem Wechsel nimmt der Hauptknopf keinen an: dann noch einmal. */
async function tippen(page, wahl, danach) {
  for (let n = 1; ; n++) {
    await page.waitForTimeout(800)
    await page.locator(wahl).first().click()
    try { return await page.locator(danach).first().waitFor({ timeout: 10000 }) } catch (e) { if (n === 3) throw e }
  }
}
async function zeigen(page, hash) { await page.goto(basis + '/#' + hash); await page.waitForTimeout(1200) }
async function bild(page, name) {
  await page.mouse.move(0, 0)
  await page.waitForTimeout(800)
  const stoerer = await page.locator('.streifen:visible, .stand:visible, .laden:visible, dialog[open]').allInnerTexts()
  if (stoerer.length) throw Error(`${name}: im Bild steht noch „${stoerer.join('“, „')}“`)
  await page.screenshot({ path: `${ordner}/${name}.png` })
  console.log('ok', name)
}
/** Die 3D-Ansicht anhalten, in die Zugphase stellen und schräg von hinten zeigen (Rücken, Griff, Bank und Boden). */
async function figurStellen(page) {
  const f = page.frameLocator('.drei iframe')
  await f.locator('#zeit:not([disabled])').waitFor({ timeout: 180000 })
  await f.locator('#status').waitFor({ state: 'hidden', timeout: 180000 })
  await f.locator('#start').click()
  await f.locator('#zeit').evaluate(z => { z.value = 1000; for (const art of ['input', 'change']) z.dispatchEvent(new Event(art, { bubbles: true })) })
  await f.locator('#mehr').click()
  await f.locator('#perspektive button', { hasText: 'Bewegung' }).click()
  await f.locator('#mehrDialog [data-zu]').first().click()
  await page.waitForTimeout(1500)
  const { x, y, width, height } = await f.locator('canvas').first().boundingBox(), mitte = [x + width / 2 - 75, y + height / 2]
  await page.mouse.move(...mitte); await page.mouse.down()
  for (let i = 1; i <= 15; i++) { await page.mouse.move(mitte[0] + i * 10, mitte[1]); await page.waitForTimeout(40) }
  await page.mouse.up()
  await f.locator('body').evaluate(() => document.activeElement?.blur())
  await page.locator('main.seite').evaluate(s => { s.scrollTop = 0 })
  await page.waitForTimeout(3000)
}

;(async () => {
  fs.mkdirSync(ordner, { recursive: true })
  const browser = await pw[process.env.ENGINE || 'webkit'].launch(process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  try {
    const handy = await browser.newContext({ ...GERAET, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const unterziel = await einrichten(handy)
    const page = await oeffnen(handy)
    await zeitWaehlen(page); await bild(page, 'heute')
    await zeigen(page, 'fortschritt'); await bild(page, 'fortschritt')
    await zeigen(page, 'training'); await bild(page, 'training')
    await zeigen(page, 'ziele/u-' + unterziel); await bild(page, 'unterziel')
    await zeigen(page, 'ziele/neu'); await page.locator('[data-waehlen="UEB-001033-A01"]').click(); await page.locator('main.seite, main').first().evaluate(s => { s.scrollTop = 0 }); await bild(page, 'unterziel-neu')

    const rechner = await browser.newContext({ ...GERAET, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, storageState: await handy.storageState() })
    const breit = await oeffnen(rechner)
    await zeitWaehlen(breit); await bild(breit, 'rechner')
    await rechner.close()

    await zeigen(page, 'uebung/' + U.latzug); await figurStellen(page); await bild(page, 'uebung-3d')

    // Vorschlag holen, starten und in der zweiten Übung bis zum zweiten Satz trainieren
    await zeigen(page, 'start'); await zeitWaehlen(page)
    await tippen(page, '[data-vorschlagen]', '[data-starten]'); await bild(page, 'vorschlag')
    await uhr(page, '17:42'); await tippen(page, '[data-starten]', '[data-aufgewaermt]')
    await uhr(page, '17:48'); await tippen(page, '[data-aufgewaermt]', '[data-satz-ok]')
    await uhr(page, '17:53'); await tippen(page, '[data-satz-ok]', '.antworten [data-antwort=erledigt]') // zum Kennenlernen ein Satz
    await tippen(page, '.antworten [data-antwort=erledigt]', '[data-satz-ok]')
    await uhr(page, '17:56'); await tippen(page, '[data-satz-ok]', '[data-weiter]')
    await uhr(page, '17:59'); await tippen(page, '[data-weiter]', '[data-satz-ok]'); await bild(page, 'einheit')
  } finally { await browser.close() }
})().catch(e => { console.error(e.message); process.exit(1) })
