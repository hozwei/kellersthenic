// Browserprüfung von Raster und Abständen (21.12.2026, Befund aus dem Test der Seite „Ziele“: Felder nicht auf einer Höhe, Knöpfe über
// die ganze Zeilenhöhe gezogen, Knöpfe kleben am Feld darüber). Alle Seiten und die Blätter mit Eingaben in acht Fenstergrößen:
// - Formularzeilen (.felder, .paar, .wahl-zeile, .stellwerte, .saetze): Eingaben und Knöpfe einer Zeile enden auf derselben Linie, Felder
//   sind gleich hoch (auch Datum und Uhrzeit), ein Knopf ist so hoch wie die Felder seiner Zeile und nie höher als 56 px.
// - Zwischen zwei Feldern oder Knöpfen liegen mindestens 8 px; Knöpfe, Eingaben und Zeilen sind mindestens 44 px hoch; nichts ragt hinaus.
// - Höchstens ein Hauptknopf, und er ist immer zu sehen, ganz gleich, wie weit gerollt ist.
// - Nur der Inhalt rollt: Kopfzeile und Leiste bleiben stehen (Firefox und Safari auf dem iPhone).
// Dazu „Andere Aktivität“ mit den Bereichen über die ganze Breite und die Suche, die mit den eigenen Geräten nichts findet (Befund 5).
// Aufruf: node rastertest.cjs http://127.0.0.1:18080 <ordner>/rastertest.json   (frischer Server mit dem ersten Admin
// chef / Start-Passwort-1; ohne Grafikkarte; ENGINE=webkit; NUR=handy,quer; SKALA=2 für Bilder der Formulare in doppelter Auflösung)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = 'raster-erg'] = process.argv.slice(2)
const ausgabe = ziel.endsWith('.json') ? ziel : path.join(ziel, 'rastertest.json'), aus = path.dirname(ausgabe)
fs.mkdirSync(aus, { recursive: true })
const GR = { handy: [390, 844, true], schmal: [320, 568, true], quer: [812, 375, true], 'quer-schmal': [667, 375, true], fenster: [780, 900, false], tablet: [820, 1180, true], laptop: [1280, 640, false], rechner: [1440, 900, false] }
const erg = { engine, pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); if (!ok) console.log('ABWEICHUNG', name, JSON.stringify(wert)) }
const id = () => crypto.randomUUID(), vor = (tage) => new Date(Date.now() - tage * 864e5).toISOString()

/** Im Browser: Maße der obersten Ebene, also des offenen Blatts oder der Seite. */
function messen() {
  const wurzel = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body, rund = (x) => Math.round(x * 10) / 10
  const lage = (e) => e.getBoundingClientRect(), da = (e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('.nur-vorleser') && lage(e).width > 1
  const alle = (sel) => [...wurzel.querySelectorAll(sel)].filter(da), name = (e) => (e.getAttribute('aria-label') || e.closest('label')?.textContent || e.textContent || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 40)
  // Formularzeilen: Kinder, deren Kästen sich in der Höhe überschneiden, stehen in einer Zeile
  const zeilen = []
  for (const r of alle('.felder, .paar, .wahl-zeile, .stellwerte, .daumen-paar, .saetze > li')) {
    const reihen = []
    for (const k of [...r.children].filter(da)) {
      const e = k.matches('button, a, fieldset') ? k : k.querySelector('input, select, textarea, .steller'), b = lage(k)
      if (!e) continue
      const teil = { art: e.matches('button, a') ? 'knopf' : e.matches('input, select') ? 'feld' : 'sonst', text: name(k), unten: rund(lage(e.matches('.stellwert input') ? k : e).bottom), hoehe: rund(lage(e).height) }
      const reihe = reihen.find(z => b.top < z.unten - 1 && b.bottom > z.oben + 1)
      if (reihe) { reihe.teile.push(teil); reihe.oben = Math.min(reihe.oben, b.top); reihe.unten = Math.max(reihe.unten, b.bottom) } else reihen.push({ oben: b.top, unten: b.bottom, teile: [teil] })
    }
    zeilen.push(...reihen.map(z => z.teile))
  }
  // Nachbarn: der Abstand zweier Kästen mit Rand im selben Teil der Seite. Die sieben Wochentage rücken am Handy zusammen, damit jeder 44 px behält
  const teil = (e) => e.closest('.blatt-inhalt, .blatt-fuss, .kopfzeile, .buehne, .eingabe, .daumen, .weiteres'), eng = []
  const kaesten = alle('.feld :is(input, select, textarea), .hauptknopf, .nebenknopf, .umschalter, .schnellwahl label, .chips:not(.chips-woche) label, .steller button, .antworten button, .sucher').map(e => [e, lage(e)])
  kaesten.forEach(([a, x], i) => kaesten.slice(i + 1).forEach(([b, y]) => {
    const d = Math.max(y.left - x.right, x.left - y.right, y.top - x.bottom, x.top - y.bottom)
    if (d < 7.5 && teil(a) === teil(b) && !a.contains(b) && !b.contains(a)) eng.push(`${name(a)} | ${name(b)}: ${rund(d)} px`)
  }))
  // Ziele: bei Häkchen und Wahlen zählt die Beschriftung mit; Verweise im Satz sind ausgenommen
  const klein = alle('button, input, select, summary, .posten a, .fussleiste a, .nebenknopf, .hauptknopf').filter(e => !e.closest('p')).map(e => [name(e), Math.max(lage(e).height, e.matches('input') && e.closest('label') ? lage(e.closest('label')).height : 0)]).filter(([, h]) => h < 43.5).map(([n, h]) => n + ': ' + rund(h) + ' px')
  const rollt = [...wurzel.querySelectorAll('.seite, .weiteres, .eingabe, .blatt-inhalt')], raus = [document.scrollingElement, ...rollt].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => `${e.className || e.tagName}: ${e.scrollWidth} > ${e.clientWidth}`)
  const haupt = alle('.hauptknopf'), frei = () => haupt.every(e => { const r = lage(e), o = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight + 0.5 && !!o && e.contains(o) })
  const anfang = frei(); for (const e of rollt) e.scrollTop = 1e6
  const ende = frei(); for (const e of rollt) e.scrollTop = 0
  return { zeilen, eng, klein, raus, haupt: haupt.map(name), anfang, ende }
}

;(async () => {
  const browser = await pw[engine].launch(), c0 = await browser.newContext()
  const api = huelle(async (m, p, d) => { const r = await c0.request.fetch(basis + '/api/v1' + p, { method: m, headers: { origin: basis, 'content-type': 'application/json' }, data: d }); if (!r.ok()) throw Error(`${m} ${p}: ${r.status()} ${await r.text()}`); return r.status() === 204 ? null : r.json() })
  await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
  await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Raster-Pruefung-7' })
  // Beispieldaten: ein Ort nur mit Kurzhanteln, ein Ziel, ein Termin, ein Körperwert, ein Training und eine eigene Einheit
  const ich = await api('GET', '/ich'), keller = (await api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
  await api('POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
  const funktionen = (await api('GET', '/geraete')).orte.flatMap(o => o.geraete.flatMap(g => g.funktionen))
  await api('PUT', '/ich/geraeteauswahl', { auswahl: funktionen.map(f => ({ ausfuehrung_id: f.id, gewaehlt: true, geaendert_geraet: vor(0) })) })
  const aend = [], dazu = (tabelle, daten, zid = id()) => { aend.push({ tabelle, id: zid, daten, geaendert_geraet: vor(0) }); return zid }
  dazu('profil', { geburtsjahr: 1990, groesse_cm: 178, erfahrung: 'etwas', bouldern: true, einschraenkungen: [], beschwerden: [], auflagen: [], notiz: null, messwerte: ['gewicht', 'umfang'], hoehepunkte: {} }, ich.id)
  dazu('ziel', { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null })
  dazu('sporttag', { art: 'bouldern', name: null, datum: vor(-9).slice(0, 10), beginn: null, ende: null, status: 'geplant', intensitaet: null, gemeldet_am: null, notiz: null, bereiche: [] })
  dazu('messwert', { art: 'gewicht', wert: 82.4, einheit: 'kg', gemessen_am: vor(5), notiz: null })
  const uebung = { uebung_quelle: 'katalog', uebung_id: 'UEB-000500', name: 'Kniebeuge mit zwei Kurzhanteln' }
  const einheit = dazu('einheit', { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: keller, begonnen_am: vor(8), beendet_am: new Date(Date.parse(vor(8)) + 18e5).toISOString(), regelversion: null, katalogstand: null, notiz: null })
  const eu = dazu('einheit_uebung', { einheit_id: einheit, reihenfolge: 0, ...uebung, uebung_version: null, soll: { saetze: 2 }, notiz: null })
  for (const nr of [1, 2]) dazu('satz', { einheit_uebung_id: eu, nr, seite: null, wiederholungen: 8, last_kg: 6, dauer_s: null, strecke_m: null, erledigt_am: vor(8) })
  dazu('rueckmeldung', { wert: 'erledigt', notiz: null }, eu)
  const vorlage = dazu('vorlage', { name: 'Beine kurz', art: 'einheit', ort_id: keller, entwurf: false, notiz: null, fassung: 1, ziel_id: null, bloecke: [{ art: 'uebung', ...uebung, soll: { saetze: 2, wiederholungen: 8, last_kg: 6, pause_s: 90 } }, { art: 'pause', dauer_s: 120 }] })
  const flagge = dazu('unterziel', { uebung_id: 'UEB-001033-A01', name: 'Human Flag', wiederholungen: null, dauer_s: 5, last_kg: null, rang: 1, aktiviert_am: vor(2), geschafft_am: null, koennen: { 'UEB-001330': vor(1) } })
  dazu('unterziel', { uebung_id: 'UEB-000043', name: 'Klimmzug', wiederholungen: 10, dauer_s: null, last_kg: null, rang: 2, aktiviert_am: null, geschafft_am: null, koennen: {} }); dazu('unterziel', { uebung_id: 'UEB-000084', name: 'Pistole', wiederholungen: 1, dauer_s: null, last_kg: null, rang: 3, aktiviert_am: null, geschafft_am: vor(6), koennen: {} })
  const nicht = (await api('POST', '/abgleich', { seit: 0, aenderungen: aend })).ergebnisse.filter(e => e.status !== 'ok')
  pruefe('Beispieldaten übernommen', !nicht.length, nicht)

  /** Name, Adresse, woran die Stelle zu erkennen ist (null: ein offenes Blatt) und was dafür angetippt wird. */
  const SEITEN = [
    ['start', 'start/neu', '[data-vorschlagen]'], ['zeit', 'start/neu', null, '.schnellwahl label:last-child input'], ['anders', 'start/neu', null, '[data-anders]'],
    ['hangboard', 'hangboard', 'svg.board'],
    ['training', 'training', '[data-vorlage]'], ['nachtrag', 'training', null, '[data-nachtrag]'], ['vorlage', `vorlage/${vorlage}/starten`, '[data-pruefung=PRUEFUNG]'], ['vorlage-neu', 'vorlage/neu', '[data-dazu]'], ['vorlage-bearbeiten', 'vorlage/' + vorlage, '[data-block]'], ['block', 'vorlage/' + vorlage, null, '[data-block]'],
    ['einheit', 'einheit/' + einheit, '[data-ende]'], ['einheit-zeiten', 'einheit/' + einheit, 'dialog[open] input[type=time]', '[data-aendern]', '[data-zeiten]'],
    ['uebungen', 'uebungen', '[data-uebung]'], ['filter', 'uebungen', null, '[data-filter]'], ['uebung', 'uebung/UEB-000429', '[data-uebung-seite]'], ['anpassen', 'uebung/UEB-000429', null, '[data-anpassen]'],
    ['fortschritt', 'fortschritt', '[data-gewicht]'], ['export', 'fortschritt', 'input[name=von]', '[data-export=pdf]', 'input[name=raum][value=eigener]'], ['koerper', 'fortschritt/koerper', '[data-reihe]'], ['messwert', 'fortschritt/koerper', 'input[name=messseite]', '.daumen [data-messwert-neu]', 'input[name=messart][value=umfang]'],
    ['mehr', 'mehr', '[data-abmelden]'], ['ziele', 'ziele', '[data-ziel]'], ['ziel', 'ziele', null, '[data-ziel-neu]'], ['unterziel-neu', 'ziele/neu', '[data-waehlen]'], ['unterziel-weg', 'ziele/u-' + flagge, '[data-schritt]'], ['unterziel-haltung', 'ziele/u-' + flagge, '[data-strang=haltung]', '.umschalter label:last-child input'], ['unterziel-wert', 'ziele/u-' + flagge, null, '[data-zielwert]'], ['sporttage', 'ziele/sporttage', '[data-termin]'], ['termin', 'ziele/sporttage', null, '[data-termin-neu]'], ['termin-andere', 'ziele/sporttage', '[data-sport-bereich]', '[data-termin-neu]', 'input[name=art][value=andere]'],
    ['zeiten', 'ziele/zeiten', '[data-wunschtag]'], ['fenster', 'ziele/zeiten', null, '[data-fenster-neu]'], ['abstaende', 'ziele/abstaende', '[data-abstand-neu]'], ['abstand', 'ziele/abstaende', null, '[data-abstand-neu]'], ['test', 'test', '.zeilenwahl'],
    ['profil', 'profil', '[data-profil-seite=da]'], ['groesse', 'profil', null, '[data-profil=groesse]'], ['geraete', 'geraete/' + keller, '[data-funktion]'], ['konto', 'konto', '[data-totp=ja]'], ['passwort', 'konto', null, '.posten button'],
    ['eigene', 'eigene/neu', '[data-thema]'], ['eigene-art', 'eigene/neu', null, '[data-thema=art]'], ['eigene-ablauf', 'eigene/neu', '[data-phase]', '[data-thema=ablauf]', '[data-phase-neu]'], ['eigene-umfang', 'eigene/neu', null, '[data-thema=umfang]'],
    ['benutzer', 'benutzer', '[data-benutzer]'], ['benutzer-neu', 'benutzer', null, '.daumen .hauptknopf'], ['verbindungen', 'verbindungen', '[data-neu]'], ['verbindung', 'verbindungen', null, '[data-neu]'], ['bestand', 'bestand', '[data-geraet-neu]'], ['bestand-geraet', 'bestand', null, '[data-geraet-neu]'], ['bestand-ort', 'bestand', null, '[data-ort-neu]'], ['katalog', 'katalog', 'main h1'], ['sicherungen', 'sicherungen', 'main h1']
  ]
  const zustand = await c0.storageState()
  for (const gr of (process.env.NUR || Object.keys(GR).join(',')).split(',')) {
    const [w, h, mob] = GR[gr]
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.SKALA || 1), isMobile: mob, hasTouch: mob, locale: 'de-DE', timezoneId: 'Europe/Berlin', storageState: zustand, serviceWorkers: 'block' })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    page.on('pageerror', e => erg.fehler.push(gr + ': ' + e.message))
    const ruhig = () => page.evaluate(() => new Promise(f => { let u = setTimeout(f, 100); new MutationObserver(() => { clearTimeout(u); u = setTimeout(f, 100) }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true }); setTimeout(f, 2000) }))
    const auf = async (hash) => {
      for (let n; (n = await page.locator('dialog[open]').count());) { await page.keyboard.press('Escape'); await page.waitForFunction((n) => document.querySelectorAll('dialog[open]').length < n, n) }
      if (page.url().startsWith(basis)) await page.evaluate((h) => { location.hash = h }, hash); else await page.goto(basis + '/#' + hash)
    }
    let wo, zeilen = 0
    const stelle = async (name) => {
      await ruhig()
      const m = await page.evaluate(messen), id = `${gr} ${name}`
      for (const z of m.zeilen) {
        const u = z.map(t => t.unten), felder = z.filter(t => t.art === 'feld').map(t => t.hoehe), knoepfe = z.filter(t => t.art === 'knopf').map(t => t.hoehe), wert = z.map(t => `${t.text}: unten ${t.unten}, hoch ${t.hoehe}`)
        pruefe(`${id}: Zeile auf einer Linie`, Math.max(...u) - Math.min(...u) <= 1.5, wert)
        if (felder.length > 1) pruefe(`${id}: Felder gleich hoch`, Math.max(...felder) - Math.min(...felder) <= 1, wert)
        if (felder.length && knoepfe.length) pruefe(`${id}: Knopf so hoch wie die Felder`, knoepfe.every(k => Math.abs(k - Math.max(...felder)) <= 2), wert)
        if (knoepfe.length) pruefe(`${id}: Knopf nicht über die Zeile gezogen`, Math.max(...knoepfe) <= 56, wert)
      }
      zeilen += m.zeilen.length
      pruefe(`${id}: Abstand zu Nachbarn mindestens 8 px`, !m.eng.length, m.eng.slice(0, 6))
      pruefe(`${id}: Ziele mindestens 44 px hoch`, !m.klein.length, m.klein.slice(0, 6))
      pruefe(`${id}: nichts ragt hinaus`, !m.raus.length, m.raus)
      pruefe(`${id}: höchstens ein Hauptknopf, immer zu sehen`, m.haupt.length <= 1 && m.anfang && m.ende, { knoepfe: m.haupt, am_anfang: m.anfang, am_ende: m.ende })
      if (['ziel', 'termin-andere', 'block', 'messwert', 'eigene-ablauf', 'laufend-saetze'].includes(name)) await page.screenshot({ path: `${aus}/${name}-${gr}.png` })
    }
    try {
      for (const [name, hash, da, ...klicks] of SEITEN) {
        wo = name; await auf(hash)
        for (const k of klicks) await page.locator(k).first().click()
        await page.locator(da || 'dialog[open]').first().waitFor(); await stelle(name)
        if (name === 'termin-andere') {
          const b = await page.evaluate(() => { const i = document.querySelector('dialog[open] .blatt-inhalt'), s = getComputedStyle(i), f = i.querySelector('fieldset.chips'); return { bereiche: Math.round(f.getBoundingClientRect().width), breite: Math.round(i.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)) } })
          pruefe(`${gr} ${name}: Bereiche über die ganze Breite`, Math.abs(b.bereiche - b.breite) <= 2, b)
        }
      }
      // Die laufende Einheit: zwei Zahlen nebeneinander, die Knöpfe der Pause, Sätze ändern; danach wieder weg, damit jede Größe gleich beginnt
      wo = 'laufende Einheit'; await auf(`vorlage/${vorlage}/starten`); await page.waitForSelector('[data-pruefung=PRUEFUNG]')
      await page.click('[data-starten]'); await page.waitForSelector('[data-stufe=satz]'); await stelle('laufend-satz')
      const laufend = await page.evaluate(() => location.hash.split('/')[1])
      await page.click('[data-satz-ok]'); await page.waitForSelector('[data-stufe=pause]'); await stelle('laufend-pause')
      await page.locator('main [data-aendern]').click(); await page.waitForSelector('dialog[open] [data-saetze]'); await stelle('laufend-saetze')
      await page.waitForFunction(() => document.documentElement.dataset.offen === '0')
      const z = (await api('POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen.find(x => x.id === laufend)
      await api('POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: 'einheit', id: laufend, version_basis: z.version, daten: null, geloescht: true, geaendert_geraet: vor(0) }] })
      pruefe(`${gr}: Formularzeilen gemessen`, zeilen >= 30, zeilen)

      wo = 'Suche'; await auf('uebungen'); await page.locator('[data-uebung]').first().waitFor()
      await page.locator('.sucher input').fill('Latzug')
      const mehr = page.locator('[data-ohne-geraete]'); await mehr.waitFor()
      const text = await page.locator('main').innerText(), n = +(/mit weiteren Geräten (\d+)\./.exec(text)?.[1] || 0)
      pruefe(`${gr}: „Latzug“ ohne eigene Treffer nennt die Treffer mit weiteren Geräten`, n > 0 && /Zu „Latzug“ passt mit deinen Geräten keine Übung/.test(text) && (await mehr.innerText()).startsWith(n + ' Übungen'), text.slice(0, 300))
      await mehr.click(); await page.locator('[data-uebung]').first().waitFor()
      pruefe(`${gr}: Knopf zeigt genau diese Treffer`, (await page.locator('main .weiteres h2.kapitel').first().innerText()) === n + ' Übungen', await page.locator('main .weiteres h2.kapitel').first().innerText())
      await page.locator('[data-gesetzt=status]').click(); await mehr.waitFor(); await page.locator('.sucher input').fill('')

      // Der Inhalt rollt, das Dokument nicht; Kopfzeile und Leiste bleiben, wo sie sind
      wo = 'Rollen'; await page.locator('[data-uebung]').nth(30).waitFor({ state: 'attached' })
      const r = await page.evaluate(() => {
        const fest = () => ['.kopfzeile', '.fussleiste'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)] }), vorher = fest()
        const inhalt = [...document.querySelectorAll('.seite, .weiteres')].find(e => e.scrollHeight > e.clientHeight + 100); inhalt.scrollTo(0, 1500)
        return { dokument: document.scrollingElement.scrollHeight - innerHeight, inhalt: inhalt.scrollTop, vorher, nachher: fest(), hoehe: innerHeight }
      })
      pruefe(`${gr}: nur der Inhalt rollt, Kopfzeile und Leiste bleiben im Bild`, r.dokument <= 1 && r.inhalt === 1500 && String(r.vorher) === String(r.nachher) && r.nachher.flat().every(y => y >= 0 && y <= r.hoehe), r)
    } catch (e) { erg.fehler.push(`${gr} ${wo}: ${String(e.stack || e).slice(0, 500)}`); await page.screenshot({ path: `${aus}/fehler-${gr}.png` }).catch(() => {}) }
    await ctx.close(); console.log(gr, 'fertig, Formularzeilen', zeilen)
  }
  await browser.close()
  const ab = erg.pruefungen.filter(p => !p.ok).length
  erg.ok = !ab && !erg.fehler.length
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(erg.ok ? 'BESTANDEN' : 'FEHLER', JSON.stringify({ pruefungen: erg.pruefungen.length, abweichungen: ab, fehler: erg.fehler }))
  process.exit(erg.ok ? 0 : 1)
})().catch(e => { console.error(e); process.exit(1) })
