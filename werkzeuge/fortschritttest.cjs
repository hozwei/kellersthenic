// Browserprüfung Fortschritt und Körperwerte (Paket E2). Körperdaten sind ab Werk verborgen; je Gruppe einschalten, Umfang mit eigener
// Messstelle, Seite und Bedingung eintragen (fehlt etwas, sagt es der Hauptknopf), nur gleiche Stelle vergleichen, ändern mit Rückfrage
// bei einem Sprung, ausblenden und einblenden, löschen mit „Rückgängig“, Gruppe ausschalten (Werte verborgen, nicht gelöscht).
// Übersicht (Gewicht, Körperbereiche, Sätze je Bereich, Entwicklung einer Übung, Tests mit Verlauf) und Rückblick auf ein Jahr ohne Boulderangaben:
// Fortschritt in Worten, Test seit dem Start, Wiedereinstieg, aktives Ziel mit Stand, eigener Höhepunkt. Daten mitnehmen: Tabellen als
// Download, Bericht über „Teilen“ (Handy). Einzelquelle auf der Übungsseite (Lernschritt mit Buchquelle ja, Variante und Grundform
// Klimmzug nein); Sprachfeld einer eigenen Übung. Der Rückblick prüft das vorige Kalenderjahr, damit er an jedem Tag gilt.
// Aufruf: node fortschritttest.cjs http://127.0.0.1:18080 <ordner>/fortschritttest.json   (frischer Server mit dem echten Katalog,
// erster Admin chef / Start-Passwort-1; ohne Grafikkarte; ENGINE=webkit für die Engine des iPhones)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = ziel.endsWith('.json') ? ziel : path.join(ziel, 'fortschritttest.json')
fs.mkdirSync(path.dirname(ausgabe), { recursive: true })
const erg = { engine, pruefungen: [], csp: [], fehler: [], konsole: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok  ' : 'FEHL', name, ok || wert === undefined ? '' : JSON.stringify(wert)) }
const id = () => crypto.randomUUID(), glatt = (t) => t.replace(/\s+/g, ' ').trim()
/** Kalendertag vor n Tagen und derselbe Tag, wie die App ihn schreibt („12. November“, in einem anderen Jahr mit Jahr). */
const vor = (n) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(Date.now() - n * 864e5)
const inWorten = (tag) => new Date(tag).toLocaleDateString('de-DE', { timeZone: 'UTC', day: 'numeric', month: 'long', ...(tag.slice(0, 4) === vor(0).slice(0, 4) ? {} : { year: 'numeric' }) })
const J = Number(vor(0).slice(0, 4)) - 1

;(async () => {
  const browser = await pw[engine].launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'allow', acceptDownloads: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(15000)
  let foto = false // Für ein Bild legt Playwright ein eigenes Style-Element an; das weist die CSP der App zu Recht ab
  page.on('console', m => {
    const t = m.text()
    if (/Content.Security.Policy|Refused to/i.test(t)) { if (!foto) erg.csp.push(t.slice(0, 300)) }
    else if (m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(t)) erg.konsole.push(t.slice(0, 200))
  })
  page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
  page.on('dialog', d => { erg.fehler.push('Dialog des Browsers: ' + d.message().slice(0, 200)); d.dismiss() })
  // „Teilen“ des Handys als Attrappe (window.teilbar schaltet sie ein): In beiden Engines gleich, ohne Fenster des Systems
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => !!window.teilbar })
    Object.defineProperty(navigator, 'share', { value: async ({ files: [f] }) => { window.geteilt = f.name + ' ' + (await f.slice(0, 4).text()) + ' ' + f.size } })
  })
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.json()
  })
  const $ = (sel, wahl) => page.locator(sel, wahl), blatt = $('dialog.blatt[open]').last()
  const bild = async (n) => { foto = true; await page.screenshot({ path: ausgabe.replace(/\.json$/, '-' + n + '.png') }); foto = false }
  const auf = async (hash, da) => { await page.goto(basis + '/#' + hash); await $(da).first().waitFor() }
  const text = async (sel) => glatt(await $(sel).first().innerText({ timeout: 5000 }).catch(() => ''))
  const blattZu = () => page.waitForFunction(() => !document.querySelector('dialog[open]'))
  const reihe = (r, rest = '') => `[data-reihe="${r}"] ${rest}`
  /** Wartet, bis auf dem Server steht, was die App eingetragen hat (sie schickt es mit etwas Abstand). */
  const amServer = async (passt) => {
    for (let i = 0; i < 40; i++) { const l = (await api('POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen.filter(z => !z.geloescht); if (passt(l)) return l; await page.waitForTimeout(500) }
    throw Error('kommt nicht am Server an: ' + passt)
  }
  const FELD = { stelle: 'Messstelle', tag: 'Tag', bedingung: 'Messbedingung (freiwillig)' }
  const ausfuellen = async (w) => { for (const [k, v] of Object.entries(w)) {
    if (k === 'seite') await blatt.locator(`input[name=messseite][value=${v}]`).check()
    else await (k === 'wert' ? blatt.locator('input[name=messwert]') : blatt.getByLabel(FELD[k], { exact: true })).fill(v)
  } }
  const sichern = async () => { await page.click('[data-messwert-sichern]'); await blattZu() }
  const eintragen = async (w) => { await page.click('.daumen [data-messwert-neu]'); await ausfuellen(w); await sichern() }
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })

    // 1. Ab Werk verborgen
    await auf('fortschritt/koerper', '[data-messgruppe=gewicht]')
    pruefe('Körperdaten ab Werk verborgen: drei Gruppen, alle aus, nichts einzutragen', await $('[data-messgruppe]').count() === 3 && await $('[data-messgruppe]:checked').count() === 0 && await $('[data-messwert-neu]').count() === 0)

    // 2. Umfänge: Taille zweimal (andere Schreibweise), Oberarm rechts einmal
    const T1 = vor(40), T2 = vor(10), T3 = vor(20)
    await page.check('[data-messgruppe=umfang]')
    await page.click('.daumen [data-messwert-neu]')
    pruefe('nur eingeschaltete Arten: Umfang ohne Wahl', await blatt.locator('input[name=messart]').count() === 0 && await text('dialog[open] h2') === 'Umfänge')
    pruefe('Hauptknopf sagt, was fehlt', await text('[data-messwert-sichern][aria-disabled=true]') === 'Erst einen Wert eintragen')
    await ausfuellen({ wert: '80' }); await page.click('[data-messwert-sichern]')
    await blatt.getByText('Bitte die Messstelle angeben.').waitFor()
    await ausfuellen({ stelle: 'Taille', tag: T1 }); await sichern()
    await eintragen({ wert: '78,5', stelle: ' taille', bedingung: 'morgens', tag: T2 })
    await eintragen({ wert: '31', stelle: 'Oberarm', seite: 'rechts', tag: T3 })
    const TAILLE = 'umfang:taille:', ARM = 'umfang:oberarm:rechts', weniger = `Seit dem ${inWorten(T1)} 1,5 cm weniger`
    await $(reihe(ARM, '[data-messwert]')).waitFor()
    pruefe('Taille: eine Reihe trotz anderer Schreibweise, Veränderung seit dem ersten Wert', await $(reihe(TAILLE, '[data-messwert]')).count() === 2 && (await text('.buehne')).includes(weniger), await text('main'))
    pruefe('Taille: verschiedene Messbedingungen genannt', (await text(reihe(TAILLE))).includes('verschiedene Messbedingungen'))
    pruefe('Oberarm rechts: eigene Reihe mit erstem Wert', (await text(reihe(ARM))).startsWith(`Oberarm, rechts Erster Wert am ${inWorten(T3)} 31 cm`), await text(reihe(ARM)))
    pruefe('Linie erst ab zwei Werten', await $(reihe(TAILLE, '.linie')).count() === 1 && await $(reihe(ARM, '.linie')).count() === 0)
    await bild('koerper')

    // 3. Ändern; ein Sprung von mehr als einem Zehntel wird nachgefragt, die Eingabe bleibt
    await $(reihe(ARM, '[data-messwert]')).click(); await ausfuellen({ wert: '32' }); await sichern()
    await $(reihe(ARM, '[data-messwert]'), { hasText: '32 cm' }).waitFor()
    await $(reihe(TAILLE, '[data-messwert]')).filter({ hasText: '78,5 cm' }).click(); await ausfuellen({ wert: '178,5' })
    await page.click('[data-messwert-sichern]')
    await blatt.getByText('178,5 cm statt zuletzt 80 cm?').waitFor(); await bild('sprung')
    await blatt.getByRole('button', { name: 'Noch einmal ansehen' }).click(); await $('.blatt-frage').waitFor({ state: 'detached' })
    pruefe('Sprung: zurück im Blatt mit der Eingabe', await blatt.locator('input[name=messwert]').inputValue() === '178,5')
    await ausfuellen({ wert: '78,5' }); await sichern()
    pruefe('geändert: Oberarm 32 cm, Taille wie vorher', (await text(reihe(ARM))).includes('32 cm') && (await text('.buehne')).includes(weniger))

    // 4. Ausblenden (kein Vergleich mehr), einblenden, löschen mit „Rückgängig“
    const zeile = (r, wert) => $(reihe(r, '[data-messwert]')).filter({ hasText: wert })
    await zeile(TAILLE, '80 cm').click(); await blatt.getByRole('button', { name: 'Ausblenden' }).click(); await blattZu()
    await $(reihe(TAILLE, 'summary')).waitFor()
    pruefe('ausgeblendet: Vergleich nur mit sichtbaren Werten', (await text('.buehne')).includes('Erster Wert am ' + inWorten(T2)) && await text(reihe(TAILLE, 'summary')) === 'Ausgeblendet (1)', await text('.buehne'))
    await page.click(reihe(TAILLE, 'summary')); await zeile(TAILLE, '80 cm').click(); await blatt.getByRole('button', { name: 'Einblenden' }).click(); await blattZu()
    await $('.buehne', { hasText: weniger }).waitFor()
    pruefe('eingeblendet: wieder beide Werte', await $(reihe(TAILLE, 'summary')).count() === 0)
    await zeile(ARM, '32 cm').click(); await page.click('[data-messwert-loeschen]')
    await $(reihe(ARM)).waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Rückgängig' }).click(); await zeile(ARM, '32 cm').waitFor()
    pruefe('gelöscht und mit „Rückgängig“ zurückgeholt', true)

    // 5. Gewicht in der Übersicht eintragen; Gruppe aus: Werte verborgen, nicht gelöscht
    await page.check('[data-messgruppe=gewicht]'); await auf('fortschritt', '[data-gewicht]')
    await page.click('[data-gewicht] [data-messwert-neu]')
    pruefe('Gewicht ohne Messstelle und Seite', await blatt.getByLabel('Messstelle').count() === 0 && await text('dialog[open] h2') === 'Körpergewicht')
    await ausfuellen({ wert: '82,4' }); await sichern(); await $('[data-gewicht]', { hasText: '82,4 kg' }).waitFor()
    pruefe('Übersicht: Gewicht mit erstem Wert von heute', /Erster Wert heute/.test(await text('[data-gewicht]')), await text('[data-gewicht]'))
    await auf('fortschritt/koerper', reihe('gewicht::'))
    await page.uncheck('[data-messgruppe=gewicht]'); await page.getByText('1 gespeicherter Eintrag ist verborgen').waitFor()
    pruefe('Gruppe aus: Reihe verborgen, Hinweis', await $(reihe('gewicht::')).count() === 0)
    const server = await amServer(l => l.some(z => z.tabelle === 'profil' && JSON.stringify(z.daten.messwerte) === '["umfang"]'))
    pruefe('Server: Gewicht bleibt gespeichert', server.some(z => z.tabelle === 'messwert' && z.daten.art === 'gewicht'), server.filter(z => z.tabelle === 'messwert').length)

    // 6. Verlauf anlegen: voriges Jahr Klimmzug (vergleichbar, eine Wiederholung mehr), Pause und Wiedereinstieg, Ziel mit Kriterium, Test seit dem Start; heute beides noch einmal
    const aend = [], dazu = (tabelle, zid, daten, zeit) => aend.push({ tabelle, id: zid, daten, geaendert_geraet: zeit })
    const termin = (t, wdh) => {
      const e = id(), u = id()
      dazu('einheit', e, { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: null, begonnen_am: t, beendet_am: new Date(Date.parse(t) + 24e5).toISOString(), regelversion: null, katalogstand: null, notiz: null }, t)
      dazu('einheit_uebung', u, { einheit_id: e, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: 'UEB-000043', uebung_version: null, name: 'Klimmzug', soll: { saetze: 2 }, notiz: null }, t)
      wdh.forEach((w, i) => dazu('satz', id(), { einheit_uebung_id: u, nr: i + 1, seite: null, wiederholungen: w, last_kg: null, dauer_s: null, strecke_m: null, erledigt_am: t }, t))
      dazu('rueckmeldung', u, { wert: 'erledigt', notiz: null }, t)
    }
    termin(`${J}-05-04T17:00:00.000Z`, [6, 6]); termin(`${J}-10-06T17:00:00.000Z`, [7, 6]); termin(new Date(Date.now() - 27e5).toISOString(), [8, 6])
    const stuhl = (zeit, wert) => dazu('test_ergebnis', id(), { durchgang_id: id(), test: 'aufstehen_30s', seite: null, wert, einheit: 'wdh', status: 'abgeschlossen', bedingungen: { sitzhoehe_cm: 44, zaehlweise: 'selbst', anstrengung: 'mittel' }, gemessen_am: zeit, einheit_uebung_id: null, notiz: null }, zeit)
    for (const [tag, wert] of [[`${J - 1}-11-20`, 10], [`${J}-03-10`, 12], [`${J}-11-12`, 14]]) stuhl(tag + 'T10:00:00.000Z', wert)
    stuhl(new Date().toISOString(), 15)
    dazu('coach_zustand', id(), { schluessel: 'abschnitt', daten: { ab: `${J}-09-01T08:00:00.000Z` } }, `${J}-09-01T08:00:00.000Z`)
    dazu('ziel', id(), { art: 'kraft', text: 'Zehn Klimmzüge', beobachtung: 'zehn saubere', fokus: [], rang: 1, aktiv: true, abschluss: null }, `${J}-10-06T19:00:00.000Z`)
    const r = await api('POST', '/abgleich', { seit: 0, aenderungen: aend })
    pruefe('Verlauf angelegt', r.ergebnisse.every(x => x.status === 'ok'), r.ergebnisse.filter(x => x.status !== 'ok').slice(0, 3))

    // 7. Übersicht: Körperbereiche der letzten vier Wochen, Sätze je Bereich, Entwicklung mit Verlauf, Tests
    await page.goto('about:blank'); await auf('fortschritt', '[data-bereichstage]')
    pruefe('Körperbereiche: Zug an einem Tag', await text('[data-bereichstage=zug]') === 'Zug 1 Tag', await text('.anteile'))
    await page.getByRole('button', { name: 'Sätze je Bereich' }).click()
    pruefe('Sätze je Bereich als Tabelle', /Zug.* 2 2 0/.test(await text('dialog[open] tbody')), await text('dialog[open] tbody')); await bild('saetze')
    await page.keyboard.press('Escape'); await blattZu()
    pruefe('Entwicklung: Bestwert 8 Wdh., angefangen mit 6', new RegExp(`Klimmzug im Mai ${J} 6 Wdh\\. 8 Wdh\\.`).test(await text('.entwicklung')), await text('.entwicklung'))
    await page.click('.entwicklung [data-reihe]')
    // Die Zeichenfläche nimmt die echte Breite an; sonst schrumpfte die Schrift der Achsen am Handy mit
    await page.waitForFunction(() => { const s = document.querySelector('dialog[open] .kurve svg'); return s && Math.abs(s.getBoundingClientRect().width / s.viewBox.baseVal.width - 1) < 0.02 })
    pruefe('Verlauf der Übung: Kurve, bester Satz, letzte Termine', await blatt.locator('.kurve').count() === 1 && /Dein bester Satz.*8 Wdh\..*Letzte Termine/.test(await text('dialog[open] .blatt-inhalt')), await text('dialog[open] .blatt-inhalt')); await bild('verlauf')
    await blatt.getByRole('link', { name: 'Zur Übung' }).click(); await $('[data-uebung-seite=UEB-000043]').waitFor()
    await auf('fortschritt', '.vergleich')
    pruefe('Tests: vom ersten zum letzten Wert, zuletzt heute', new RegExp(`^Tests 20\\. November ${J - 1} und heute Aufstehen in 30 Sekunden von ?10 → auf ?15 Wdh\\.`).test(await text('section:has(> .vergleich)')), await text('section:has(> .vergleich)'))
    await page.getByRole('link', { name: 'Verlauf der Tests' }).click(); await $('main .kurve').waitFor()
    pruefe('Verlauf der Tests: Kurve und jeder Wert mit Tag', (await text('main .kennzeilen')) === `heute 15 Wdh. 12. November ${J} 14 Wdh. 10. März ${J} 12 Wdh. 20. November ${J - 1} 10 Wdh.`, await text('main .kennzeilen'))
    await auf('fortschritt', '.vergleich')

    // 8. Rückblick auf das vorige Jahr, ohne Bouldern keine Boulderangabe
    await page.getByRole('link', { name: 'Dein Jahr ' + (J + 1) }).click()
    await page.locator('input[name=zeitraum][value=vorjahr]').check(); await $('[data-fortschritt]').waitFor()
    pruefe('Zahlen ohne Bouldern', /^2 ?Einheiten$/.test(await text('[data-kachel=einheiten]')) && await text('[data-zahlen]') === '2 Trainingstage · 2 bestätigte Übungen · 4 Sätze', await text('.buehne'))
    pruefe('Fortschritt in Worten mit Werten und Daten', (await text('[data-fortschritt]')).startsWith(`Klimmzug (2 Sätze): eine Wiederholung mehr (12 Wdh. am 04.05.${J}, 13 Wdh. am 06.10.${J})`), await text('[data-fortschritt]'))
    pruefe('Wiedereinstieg als Meilenstein', await text('[data-wiedereinstieg]') === `Wiedereinstieg am 06.10.${J} nach einer Pause`, await text('[data-wiedereinstieg]'))
    pruefe('Test im Jahr und seit dem Start', new RegExp(`von 12 auf 14 Wdh\\. \\(\\+2\\) · seit dem Start am 20\\.11\\.${J - 1} \\(10 Wdh\\.\\): \\+4`).test(await text('[data-tests]')), await text('[data-tests]'))
    pruefe('aktives Ziel: Kriterium getrennt, Stand offen ohne Erfolg', /Zehn Klimmzüge erreicht, wenn: zehn saubere · Stand offen/.test(await text('[data-ziele]')), await text('[data-ziele]'))

    // 9. Eigener Höhepunkt: aus den Erfolgen wählen, dann selbst beschreiben
    await page.click('[data-hoehepunkt-waehlen]')
    pruefe('Höhepunkt: Hauptknopf sagt, was fehlt', await text('[data-hoehepunkt-sichern][aria-disabled=true]') === 'Erst etwas auswählen')
    await blatt.getByLabel(/^Klimmzug .*eine Wiederholung mehr/).check(); await page.click('[data-hoehepunkt-sichern]'); await blattZu()
    pruefe('Höhepunkt aus den Erfolgen', (await text('[data-hoehepunkt]')).startsWith('Klimmzug (2 Sätze): eine Wiederholung mehr') && await page.getByText('Dein Höhepunkt ' + J).count() === 1, await text('[data-hoehepunkt]'))
    await page.click('[data-hoehepunkt-waehlen]'); await blatt.getByLabel('Etwas anderes, selbst beschrieben').check()
    await blatt.locator('textarea').fill('Zum ersten Mal den Überhang durchgestiegen'); await page.click('[data-hoehepunkt-sichern]'); await blattZu()
    await $('[data-hoehepunkt]', { hasText: 'Überhang' }).waitFor(); await bild('rueckblick')
    await amServer(l => l.some(z => z.tabelle === 'profil' && z.daten.hoehepunkte?.[J]?.art === 'eigener'))
    pruefe('eigener Höhepunkt am Server', true)

    // 10. Daten mitnehmen: Tabellen als Download, Bericht für einen eigenen Zeitraum über „Teilen“
    await auf('fortschritt', '[data-export=csv]'); await page.click('[data-export=csv]')
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-export-los]')])
    const zip = path.join(path.dirname(ausgabe), dl.suggestedFilename()); await dl.saveAs(zip); await blattZu()
    const inhalt = fs.readFileSync(zip).toString('latin1')
    pruefe('Tabellen: ZIP mit Zielen, Favoriten und Notizen', /^kellersthenic.*\.zip$/.test(dl.suggestedFilename()) && inhalt.startsWith('PK') && ['ziele.csv', 'favoriten_notizen.csv', 'messwerte.csv'].every(n => inhalt.includes(n)), dl.suggestedFilename())
    await page.evaluate(() => { window.teilbar = true })
    await page.click('[data-export=pdf]'); await blatt.locator('input[name=raum][value=eigener]').check()
    await blatt.getByLabel('Von').fill(`${J}-12-31`); await blatt.getByLabel('Bis').fill(`${J}-01-01`)
    pruefe('Bericht: Hauptknopf nennt den falschen Zeitraum', await text('[data-export-los][aria-disabled=true]') === 'Der Beginn liegt nach dem Ende.', await text('[data-export-los]'))
    await blatt.getByLabel('Von').fill(`${J}-01-01`); await blatt.getByLabel('Bis').fill(`${J}-12-31`); await blatt.locator('input[name=koerper]').check()
    await page.click('[data-export-los]'); await $('[data-export-los]', { hasText: 'Datei sichern' }).click(); await blattZu()
    const geteilt = await page.evaluate(() => window.geteilt)
    pruefe('Bericht als PDF geteilt', /^kellersthenic.*\.pdf %PDF \d{4,}$/.test(geteilt), geteilt)

    // 11. Einzelquelle: Lernschritt aus dem Buch ja, Variante und Grundform nein
    for (const [ueb, name, quelle] of [['UEB-000013', 'Halber Sturzflug', true], ['UEB-000001', 'Schaukelstuhl', false], ['UEB-000043', 'Klimmzug', false]]) {
      await auf('uebung/' + ueb, `[data-uebung-seite=${ueb}]`); await page.locator('summary', { hasText: 'Muskeln' }).click()
      const q = await $('[data-einzelquelle]').count() ? await text('[data-einzelquelle]') : null
      pruefe(`${name}: ${quelle ? 'Einzelquelle mit Stelle' : 'keine Einzelquelle'}`, quelle ? /Fit ohne Geräte.*Seite 62 der PDF-Fassung/.test(q) : q === null && (await text('h1')).includes(name), q)
      if (quelle) { await $('[data-einzelquelle]').scrollIntoViewIfNeeded(); await bild('quelle') }
    }

    // 12. Sprachfeld einer eigenen Übung
    await auf('eigene/neu', '[data-name]'); await page.fill('[data-name]', 'Handtuchrudern'); await page.click('[data-thema=art]')
    const sprache = blatt.getByLabel('Sprache der Texte')
    pruefe('Sprache der Texte: Voreinstellung Deutsch', await sprache.inputValue() === 'de' && (await sprache.locator('option').allInnerTexts()).join() === 'Deutsch')
    await blatt.getByRole('button', { name: 'Fertig' }).click(); await blattZu(); await page.click('[data-sichern]')
    await page.waitForFunction(() => /^#eigene\/[0-9a-f-]{36}$/.test(location.hash))
    await page.locator('details:has([data-textsprache]) > summary').click()
    pruefe('Ansicht zeigt die Sprache', await text('[data-textsprache=de]') === 'Sprache der Texte Deutsch', await text('[data-textsprache]'))
    await amServer(l => l.some(z => z.tabelle === 'eigene_uebung' && z.daten.name === 'Handtuchrudern' && z.daten.daten.sprache === 'de'))
    pruefe('Server: Sprache de', true)
  } catch (e) {
    erg.fehler.push('Ablauf: ' + String(e.stack || e).slice(0, 700))
    await bild('fehler').catch(() => {})
  }
  await browser.close()
  erg.ok = !erg.fehler.length && !erg.csp.length && !erg.konsole.length && erg.pruefungen.every(p => p.ok)
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 2))
  console.log(erg.ok ? 'BESTANDEN' : 'FEHLER', JSON.stringify({ fehler: erg.fehler, csp: erg.csp, konsole: erg.konsole }))
  process.exit(erg.ok ? 0 : 1)
})()
