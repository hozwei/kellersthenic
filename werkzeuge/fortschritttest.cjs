// Browserprüfung Paket E2 (Steuerung 4b, Fortschritt): Körperdaten ab Werk verborgen, Gruppen einschalten, Umfang mit eigener
// Messstelle, Seite und Bedingung, nur gleiche Stelle vergleichen, Ausgangswert, Korrigieren, Ausblenden und Einblenden,
// Gruppe ausschalten (Werte verborgen, nicht gelöscht); Jahresrückblick ohne Boulderkachel, mit Fortschritt in Worten, Test
// seit dem Start, Wiedereinstieg, aktiven Zielen mit Stand und eigenem Höhepunkt; PDF; Einzelquelle auf der Übungsseite
// (Lernschritt mit Buchquelle ja, Variante und Grundform Klimmzug nein); Sprachfeld einer eigenen Übung. Ohne GPU.
// Aufruf wie eigenetest.cjs:  node fortschritttest.cjs http://127.0.0.1:18083 <ergebnis.json>   (frischer Server, echter Katalog)
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'fortschritttest.json'] = process.argv.slice(2)
const erg = { pruefungen: [], csp: [], fehler: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok  ' : 'FEHL', name, wert === undefined ? '' : JSON.stringify(wert)) }

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'allow', acceptDownloads: true })
  const page = await ctx.newPage()
  page.on('console', m => {
    const t = m.text()
    if (/Content.Security.Policy|Refused to/i.test(t)) erg.csp.push(t.slice(0, 300))
    else if (m.type() === 'error' && !/Failed to load resource/.test(t)) erg.konsole.push(t.slice(0, 200))
  })
  page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
  page.on('dialog', d => d.accept())
  const apiRoh = async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  }
  const api = huelle(apiRoh)
  const zu = async (h) => { await page.evaluate((x) => { location.hash = x }, '#' + h); await page.waitForFunction((x) => location.hash === x, '#' + h) }
  const abgeglichen = () => page.waitForFunction(() => document.querySelector('.abgleich')?.dataset.offen === '0', null, { timeout: 30000 })
  const text = async (sel) => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ')
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const ich = await api('GET', '/ich')
    await page.goto(basis + '/#profil')
    await page.waitForSelector('input[data-messgruppe=gewicht]')

    // 1. Ab Werk verborgen
    pruefe('Körperdaten ab Werk verborgen: kein Eingabeformular', (await page.locator('button:has-text("Eintragen")').count()) === 0)
    pruefe('drei Gruppen, keine eingeschaltet', (await page.locator('input[data-messgruppe]:checked').count()) === 0 && (await page.locator('input[data-messgruppe]').count()) === 3)

    // 2. Umfänge einschalten, Taille zweimal (andere Schreibweise), Oberarm rechts einmal
    await page.check('input[data-messgruppe=umfang]')
    await page.waitForSelector('button:has-text("Eintragen")')
    pruefe('Auswahl nur eingeschaltete Arten', JSON.stringify(await page.locator('form:has(button:has-text("Eintragen")) label:has-text("Was") select option').allInnerTexts()), undefined)
    const eintragen = async (wert, tag, stelle, seite = '', bedingung = '') => {
      await page.fill('form:has(button:has-text("Eintragen")) label:has-text("Wert") input', wert)
      await page.fill('form:has(button:has-text("Eintragen")) label:has-text("Tag") input', tag)
      await page.fill('form:has(button:has-text("Eintragen")) label:has-text("Messstelle") input', stelle)
      await page.selectOption('form:has(button:has-text("Eintragen")) label:has-text("Seite") select', seite)
      await page.fill('form:has(button:has-text("Eintragen")) label:has-text("Messbedingung") input', bedingung)
      await page.click('button:has-text("Eintragen")')
    }
    await eintragen('80', '2026-11-01', 'Taille')
    await page.waitForSelector('[data-reihe="umfang:taille:"]')
    await eintragen('78,5', '2026-12-01', ' taille', '', 'morgens')
    await page.waitForFunction(() => document.querySelectorAll('[data-reihe="umfang:taille:"] li.zeile').length === 2)
    await eintragen('31', '2026-12-01', 'Oberarm', 'rechts')
    await page.waitForSelector('[data-reihe="umfang:oberarm:rechts"]')
    await page.waitForFunction(() => document.querySelectorAll('[data-reihe="umfang:taille:"] li.zeile').length === 2)
    pruefe('Taille: eine Reihe trotz Schreibweise, Veränderung seit dem ersten Wert', /-1,5 cm seit dem ersten Wert am 1\.11\.2026/.test(await text('[data-reihe="umfang:taille:"]')), await text('[data-reihe="umfang:taille:"] p.leise'))
    pruefe('Taille: verschiedene Messbedingungen markiert', /verschiedene Messbedingungen/.test(await text('[data-reihe="umfang:taille:"]')))
    pruefe('Oberarm rechts: eigene Reihe, Ausgangswert', /Ausgangswert: 31 cm/.test(await text('[data-reihe="umfang:oberarm:rechts"]')))
    pruefe('Kurve nur bei zwei Werten', (await page.locator('[data-reihe="umfang:taille:"] .kurve').count()) === 1 && (await page.locator('[data-reihe="umfang:oberarm:rechts"] .kurve').count()) === 0)
    await page.screenshot({ path: bild('messwerte'), fullPage: true })

    // 3. Korrigieren
    await page.click('[data-reihe="umfang:oberarm:rechts"] button:has-text("Korrigieren")')
    await page.fill('[data-reihe="umfang:oberarm:rechts"] form[data-korrektur] label:has-text("Wert") input', '32')
    await page.click('[data-reihe="umfang:oberarm:rechts"] button:has-text("Korrektur speichern")')
    await page.waitForSelector('[data-reihe="umfang:oberarm:rechts"] li.zeile:has-text("32 cm")')
    pruefe('Korrigieren ändert den Wert', /Ausgangswert: 32 cm/.test(await text('[data-reihe="umfang:oberarm:rechts"]')))

    // 4. Ausblenden und Einblenden
    await page.click('[data-reihe="umfang:taille:"] li.zeile:has-text("80 cm") button:has-text("Ausblenden")')
    await page.waitForSelector('[data-reihe="umfang:taille:"] summary:has-text("Ausgeblendet (1)")')
    pruefe('ausgeblendet: Vergleich nur mit sichtbaren Werten (Ausgangswert)', /Ausgangswert: 78,5 cm/.test(await text('[data-reihe="umfang:taille:"]')))
    await page.click('[data-reihe="umfang:taille:"] summary:has-text("Ausgeblendet")')
    await page.click('[data-reihe="umfang:taille:"] details li.zeile button:has-text("Einblenden")')
    await page.waitForFunction(() => !document.querySelector('[data-reihe="umfang:taille:"] details.ausgeblendet'))
    pruefe('eingeblendet: wieder zwei Werte', /-1,5 cm/.test(await text('[data-reihe="umfang:taille:"]')))

    // 5. Gewicht ein, eintragen, wieder aus: Werte verborgen, nicht gelöscht
    await page.check('input[data-messgruppe=gewicht]')
    await page.selectOption('form:has(button:has-text("Eintragen")) label:has-text("Was") select', 'gewicht')
    pruefe('Gewicht ohne Messstelle und Seite', (await page.locator('form:has(button:has-text("Eintragen")) label:has-text("Messstelle")').count()) === 0)
    await page.fill('form:has(button:has-text("Eintragen")) label:has-text("Wert") input', '82,4')
    await page.click('button:has-text("Eintragen")')
    await page.waitForSelector('[data-reihe="gewicht::"]')
    await page.uncheck('input[data-messgruppe=gewicht]')
    await page.waitForSelector('text=gespeicherte Einträge sind verborgen')
    pruefe('Gruppe aus: Reihe verborgen, Hinweis', (await page.locator('[data-reihe="gewicht::"]').count()) === 0)
    await abgeglichen()
    const server = (await api('POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen
    pruefe('Server: Gewicht bleibt gespeichert, Profil mit Gruppe umfang', server.some(z => z.tabelle === 'messwert' && z.daten.art === 'gewicht' && !z.geloescht) &&
      JSON.stringify(server.find(z => z.tabelle === 'profil')?.daten.messwerte) === '["umfang"]', server.find(z => z.tabelle === 'profil')?.daten.messwerte)

    // 6. Rückblick: Verlauf mit Latzug (vergleichbar, eine Wiederholung mehr), Pause und Wiedereinstieg, Ziel mit Stand, Test
    const id = () => crypto.randomUUID()
    const aend = []
    const termin = (tag, wdh, rm) => {
      const e = id(), u = id(), t = tag + 'T17:00:00.000Z'
      aend.push({ tabelle: 'einheit', id: e, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: null, begonnen_am: t, beendet_am: tag + 'T18:00:00.000Z', regelversion: null, katalogstand: null, notiz: null }, geaendert_geraet: t })
      aend.push({ tabelle: 'einheit_uebung', id: u, daten: { einheit_id: e, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: 'UEB-000043', uebung_version: null, name: 'Klimmzug', soll: { saetze: 2 }, notiz: null }, geaendert_geraet: t })
      wdh.forEach((w, i) => aend.push({ tabelle: 'satz', id: id(), daten: { einheit_uebung_id: u, nr: i + 1, seite: null, wiederholungen: w, last_kg: null, dauer_s: null, strecke_m: null, erledigt_am: t }, geaendert_geraet: t }))
      aend.push({ tabelle: 'rueckmeldung', id: u, daten: { wert: rm, notiz: null }, geaendert_geraet: t })
    }
    termin('2026-05-04', [6, 6], 'erledigt')
    termin('2026-10-06', [7, 6], 'erledigt')
    aend.push({ tabelle: 'coach_zustand', id: id(), daten: { schluessel: 'abschnitt', daten: { ab: '2026-09-01T08:00:00.000Z' } }, geaendert_geraet: '2026-09-01T08:00:00.000Z' })
    aend.push({ tabelle: 'ziel', id: id(), daten: { art: 'kraft', text: 'Zehn Klimmzüge', beobachtung: 'zehn saubere', fokus: [], rang: 1, aktiv: true, abschluss: null }, geaendert_geraet: '2026-10-06T19:00:00.000Z' })
    const r = await api('POST', '/abgleich', { seit: 0, aenderungen: aend })
    pruefe('Verlauf angelegt', r.ergebnisse.every(x => x.status === 'ok'), r.ergebnisse.filter(x => x.status !== 'ok').slice(0, 3))
    await page.reload()
    await abgeglichen()
    await zu('auswertung')
    await page.waitForSelector('.kachel')
    pruefe('ohne Bouldern keine Boulderkachel', (await page.locator('[data-kachel=bouldertage]').count()) === 0 && (await page.locator('[data-kachel=einheiten]').count()) === 1)
    pruefe('Fortschritt in Worten', /Klimmzug \(2 Sätze\): eine Wiederholung mehr/.test(await text('[data-fortschritt]')), await text('[data-fortschritt]'))
    pruefe('Wiedereinstieg als Meilenstein', /Wiedereinstieg am 06\.10\.2026 nach einer Pause/.test(await text('[data-wiedereinstieg]')), await text('[data-wiedereinstieg]'))
    pruefe('aktive Ziele: Kriterium getrennt, Stand offen ohne Erfolg', /Zehn Klimmzüge · erreicht, wenn: zehn saubere · Stand offen/.test(await text('[data-ziele]')), await text('[data-ziele]'))
    pruefe('Fortschritt mit Werten und Daten', /12 Wdh\. am 04\.05\.2026, 13 Wdh\. am 06\.10\.2026/.test(await text('[data-fortschritt]')))

    // 7. Eigener Höhepunkt: aus den Erfolgen wählen, dann selbst beschreiben
    await page.click('button:has-text("Höhepunkt wählen")')
    await page.locator('.hoehepunkt label:has-text("eine Wiederholung mehr") input').check()
    await page.click('.hoehepunkt button:has-text("Speichern")')
    await page.waitForSelector('[data-hoehepunkt]')
    pruefe('Höhepunkt aus den Erfolgen', /Dein Höhepunkt 2026: Klimmzug \(2 Sätze\): eine Wiederholung mehr/.test(await text('[data-hoehepunkt]')), await text('[data-hoehepunkt]'))
    await page.click('button:has-text("Höhepunkt ändern")')
    await page.locator('.hoehepunkt label:has-text("Etwas anderes") input').check()
    await page.fill('.hoehepunkt textarea', 'Zum ersten Mal den Überhang durchgestiegen')
    await page.click('.hoehepunkt button:has-text("Speichern")')
    await page.waitForSelector('[data-hoehepunkt]:has-text("Überhang")')
    pruefe('eigener Höhepunkt', true)
    await page.screenshot({ path: bild('rueckblick'), fullPage: true })
    await abgeglichen()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('a:has-text("PDF")')])
    const pfad = ausgabe.replace(/\.json$/, '-' + dl.suggestedFilename())
    await dl.saveAs(pfad)
    pruefe('PDF mit Rückblick', fs.readFileSync(pfad).subarray(0, 4).toString('latin1') === '%PDF', fs.statSync(pfad).size)

    // 8. Einzelquelle: Lernschritt aus dem Buch ja, Variante und Grundform Klimmzug nein
    await zu('uebung/UEB-000013')
    await page.waitForSelector('.uebung-seite h2')
    await page.waitForSelector('[data-einzelquelle]')
    pruefe('Einzelquelle beim Lernschritt', /Fit ohne Geräte/.test(await text('[data-einzelquelle]')) && /Seite 62 der PDF-Fassung/.test(await text('[data-einzelquelle]')), await text('[data-einzelquelle]'))
    await page.locator('[data-einzelquelle]').screenshot({ path: bild('quelle') })
    await zu('uebung/UEB-000001')
    await page.waitForSelector('.uebung-seite h2:has-text("Schaukelstuhl")')
    await page.waitForTimeout(500)
    pruefe('keine Quelle bei der Variante', (await page.locator('[data-einzelquelle]').count()) === 0)
    await zu('uebung/UEB-000043')
    await page.waitForSelector('.uebung-seite h2:has-text("Klimmzug")')
    await page.waitForTimeout(500)
    pruefe('keine Quelle bei der Grundübung Klimmzug', (await page.locator('[data-einzelquelle]').count()) === 0)

    // 9. Sprachfeld eigener Übung
    await zu('eigene/neu')
    await page.waitForSelector('select[data-sprache]')
    pruefe('Sprache der Texte: Voreinstellung Deutsch', (await page.locator('select[data-sprache]').inputValue()) === 'de' && (await page.locator('select[data-sprache] option').allInnerTexts()).join() === 'Deutsch')
    await page.fill('label:has-text("Name") input', 'Handtuchrudern')
    await page.click('button.los:has-text("Speichern")')
    await page.waitForSelector('[data-textsprache=de]')
    pruefe('Ansicht zeigt die Sprache', /Sprache der Texte: Deutsch/.test(await text('[data-textsprache]')))
    await abgeglichen()
    const eigene = (await api('POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen.find(z => z.tabelle === 'eigene_uebung')
    pruefe('Server: sprache de', eigene?.daten.daten.sprache === 'de')
    void ich
  } catch (e) {
    erg.fehler.push('Ablauf: ' + String(e.stack || e).slice(0, 600))
    await page.screenshot({ path: bild('fehler'), fullPage: true }).catch(() => {})
  }
  erg.ok = !erg.fehler.length && !erg.csp.length && erg.pruefungen.every(p => p.ok)
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 2))
  console.log(erg.ok ? 'BESTANDEN' : 'NICHT BESTANDEN', JSON.stringify({ fehler: erg.fehler, csp: erg.csp, konsole: erg.konsole }))
  await browser.close()
  process.exit(erg.ok ? 0 : 1)
})()
