// Browserprüfung Grifftraining mit Timer (Steuerung Nr. 4a): Vorlage „Grifftraining“ im Editor anlegen und starten, Timer mit
// gesteuerter Uhr (Playwright page.clock): Signaltest vor dem Einstieg, Vorlauf mit Zählen, Halten, Entlasten, Bildschirm wach
// (Screen Wake Lock), Unterbrechung durch Hintergrund und durch eine Zeitlücke ohne nachgespielte Signale, Fortsetzen mit
// neuem Vorlauf, Ende, Rückmeldung schreibt erst dann Sätze, Abgleich mit dem Server, Neuladen hält an, zweiter Tab
// bekommt keinen zweiten Timer, ohne Netz. Keine Grafikkarte nötig.
// Aufruf wie verbindungtest.cjs:  node grifftest.cjs http://127.0.0.1:18080 <ergebnis.json>   (SKALA=2 für Bilder in doppelter Auflösung)
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1).
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'grifftest.json'] = process.argv.slice(2)
const erg = { schritte: [], csp: [], fehler: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const schritt = (s, extra = {}) => { erg.schritte.push({ schritt: s, ...extra }); console.log('✓', s, JSON.stringify(extra)) }
const pruefe = (b, text) => { if (!b) throw Error('Prüfung fehlgeschlagen: ' + text) }

// Screen Wake Lock als Attrappe mit Zähler (headless Chromium hat keinen Bildschirm); dieselbe Schnittstelle wie im Browser.
const WACH = () => {
  window.__wach = { an: 0, aus: 0 }
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
    const s = new EventTarget(); s.released = false; window.__wach.an++
    s.release = async () => { if (!s.released) { s.released = true; window.__wach.aus++; s.dispatchEvent(new Event('release')) } }
    return s
  } } })
  // Sichtbarkeit steuerbar (Hintergrund ohne echten Tab-Wechsel)
  let sichtbar = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => sichtbar })
  window.__sichtbar = (v) => { sichtbar = v; document.dispatchEvent(new Event('visibilitychange')) }
}

;(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.SKALA || 1), isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'allow' })
  await ctx.addInitScript(WACH)
  const page = await ctx.newPage()
  const beobachten = (p) => {
    p.on('console', m => { const t = m.text(); if (/Content.Security.Policy|Refused to/i.test(t)) erg.csp.push(t.slice(0, 300)); else if (m.type() === 'error') erg.konsole.push(t.slice(0, 200)) })
    p.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
    p.on('dialog', d => d.accept())
  }
  beobachten(page)
  const apiRoh = async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  }
  const api = huelle(apiRoh)
  const abgeglichen = () => page.waitForFunction(() => document.querySelector('.abgleich')?.dataset.offen === '0', null, { timeout: 30000 })
  const timer = () => page.locator('.griff-timer')
  const phase = () => timer().getAttribute('data-phase')
  const signale = async () => ((await timer().getAttribute('data-signale')) || '').split(',').filter(Boolean)
  const wort = () => timer().locator('.griff-timer-gross-wort').innerText()
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const ich = await api('GET', '/ich')
    await page.clock.install()
    await page.goto(basis + '/#vorlage/neu')
    await page.evaluate(() => navigator.serviceWorker.ready)

    // 1. Vorlage „Grifftraining“: Art wählen, freie Aktivität ohne vorgegebene Zahlen, Zeiten eintragen, Dauer, speichern
    await page.fill('label:has-text("Name") input', 'Hängen 35 mm')
    await page.selectOption('label:has-text("Art") select', 'grifftraining')
    // Hinweis vor der Übung: kommt beim Start als Aufbau zur Übung und steht im Timer beim Vorbereiten
    await page.click('button:has-text("Hinweis hinzufügen")')
    await page.fill('.bloecke li:first-child label:has-text("Hinweis") input', 'MonkeyTail Seite 4, verriegelt')
    await page.click('button:has-text("Übung hinzufügen")')
    await page.fill('label:has-text("Oder freie Aktivität") input', 'Linebreaker 35 mm, beidarmig')
    await page.click('.waehlen button:has-text("Hinzufügen")')
    const block = page.locator('.bloecke li').nth(1)
    pruefe(await block.locator('label:has-text("Haltezeit") input').inputValue() === '', 'keine vorgegebene Haltezeit')
    pruefe(await block.innerText().then(t => t.includes('Dauer offen')), 'ohne Haltezeit „Dauer offen“')
    pruefe(await block.locator('label:has-text("Entlastung") input').isDisabled(), 'Entlastung erst mit Hängen')
    const setzen = async (label, wert) => { await block.locator(`label:has-text("${label}") input`).fill(String(wert)); await block.locator(`label:has-text("${label}") input`).press('Tab') }
    await setzen('Sätze', 2); await setzen('Haltezeit', 7); await setzen('Hänge je Satz', 3); await setzen('Entlastung', 3); await setzen('Satzpause', 20)
    const dauerText = await block.locator('.breit-spalte').innerText()
    pruefe(/Mit Timer: ≈ 1 min/.test(dauerText), 'Dauer des Blocks: ' + dauerText)
    await page.click('button:has-text("Speichern")')
    await page.waitForSelector('text=Gespeichert.')
    await page.screenshot({ path: bild('vorlage'), fullPage: true })
    await page.evaluate(() => { location.hash = '#training' })
    const karte = page.locator('.karte', { hasText: 'Hängen 35 mm' })
    await karte.waitFor()
    pruefe((await karte.innerText()).includes('Grifftraining'), 'Marke Grifftraining in der Liste')
    schritt('Vorlage Grifftraining angelegt', { liste: (await karte.innerText()).replace(/\s+/g, ' ').slice(0, 120) })

    // 2. Starten (Wiederholen = Vorlage starten), Timer öffnen, Signaltest vor dem Einstieg
    // Seit Paket A: „Heute verwenden“ mit Tagesprüfung, dann Starten
    await karte.getByRole('link', { name: 'Heute verwenden' }).click()
    await page.waitForSelector('.vorlage-start [data-pruefung]:not([data-pruefung="laeuft"])')
    await page.locator('.vorlage-start').getByRole('button', { name: 'Starten', exact: true }).click()
    await page.waitForSelector('.einheit-uebung')
    pruefe((await page.locator('.einheit-uebung th').nth(1).innerText()) === 'Hänge', 'Spalte Hänge bei Intervallen')
    await page.locator('.einheit-uebung').getByRole('button', { name: 'Timer' }).click()
    await timer().waitFor()
    pruefe(await phase() === 'vorbereiten', 'Vorbereiten')
    pruefe(await page.getByRole('button', { name: 'Starten' }).isDisabled(), 'Starten erst nach dem Signaltest')
    // Zweiter Tab: kein zweiter Timer (Web Locks)
    const page2 = await ctx.newPage(); beobachten(page2)
    await page2.goto(page.url())
    await page2.locator('.einheit-uebung').getByRole('button', { name: 'Timer' }).click()
    await page2.waitForSelector('text=schon ein Timer offen')
    await page2.close()
    schritt('zweiter Tab ohne zweiten Timer')
    pruefe((await timer().innerText()).includes('Aufbau: MonkeyTail Seite 4, verriegelt'), 'Hinweis als Aufbau beim Vorbereiten')
    await page.screenshot({ path: bild('vorbereiten') })
    await page.click('button:has-text("Ton prüfen")')
    await page.waitForSelector('text=alle vier Tonfolgen', { timeout: 15000 })
    await page.click('.griff-timer button:has-text("Nein")')
    pruefe(await page.getByRole('button', { name: 'Starten' }).isDisabled() && (await timer().innerText()).includes('startet der Timer nicht'), '„Nein“ im Signaltest sperrt den Start')
    await page.click('button:has-text("Ton prüfen")')
    await page.waitForSelector('text=alle vier Tonfolgen', { timeout: 15000 })
    await page.click('button:has-text("Ja, gehört")')
    pruefe(!(await page.getByRole('button', { name: 'Starten' }).isDisabled()), 'Starten nach bestätigtem Test')
    const test = await signale()
    pruefe(JSON.stringify(test.slice(-4)) === JSON.stringify(['test:halten', 'test:entlasten', 'test:pause', 'test:ende']), 'Signaltest: ' + test)
    schritt('Signaltest', { test })

    // 3. Ablauf mit angehaltener Uhr: Vorlauf mit Zählen, Startton, Halten, Doppelzeichen beim Entlasten, Bildschirm wach
    await page.clock.pauseAt(Date.now() + 2000)
    await page.click('button:has-text("Starten")')
    await page.waitForFunction(() => document.querySelector('.griff-timer')?.dataset.phase === 'vorlauf')
    pruefe(await wort() === 'Bereit', 'Vorlauf „Bereit“')
    pruefe(await timer().locator('.griff-timer-zeit').innerText() === '10', 'Restzeit 10')
    // Preact führt Effekte nach dem Zeichnen aus (Animation Frame): der Takt beginnt knapp nach dem Start, daher 300 ms Spielraum.
    await page.clock.runFor(10300)
    pruefe(await phase() === 'halten' && await wort() === 'Halten', 'Halten nach 10 s')
    const stand = await timer().locator('.griff-timer-stand').innerText()
    pruefe(stand.includes('Satz 1 von 2') && stand.includes('Hang 1 von 3'), 'Stand: ' + stand)
    let s = await signale()
    pruefe(JSON.stringify(s.slice(8)) === JSON.stringify(['zaehlen', 'zaehlen', 'zaehlen', 'halten']), 'Zählen und Startton: ' + s)
    const wach = await page.evaluate(() => window.__wach)
    pruefe(wach.an === 1 && wach.aus === 0, 'Wake Lock angefordert: ' + JSON.stringify(wach))
    await page.screenshot({ path: bild('halten') })
    await page.clock.runFor(7000)
    pruefe(await phase() === 'entlasten' && (await signale()).at(-1) === 'entlasten', 'Entlasten nach 7 s')
    await page.screenshot({ path: bild('entlasten') })
    schritt('Vorlauf, Halten, Entlasten', { signale: await signale(), wach })

    // 4. Hintergrund im zweiten Hang: anhalten, Hang unterbrochen, keine Signale nachspielen, Wake Lock frei
    await page.clock.runFor(4000) // Hang 2 seit 1 s
    pruefe(await phase() === 'halten', 'Hang 2')
    const vorher = (await signale()).length
    await page.evaluate(() => window.__sichtbar('hidden'))
    await page.clock.runFor(60000)
    await page.evaluate(() => window.__sichtbar('visible'))
    await page.clock.runFor(1000)
    pruefe(await phase() === 'unterbrochen', 'unterbrochen nach Hintergrund')
    pruefe(await wort() === 'Unterbrochen · sicher entlasten', 'Text „Unterbrochen · sicher entlasten“')
    pruefe((await signale()).length === vorher, 'keine nachgespielten Signale')
    pruefe((await page.evaluate(() => window.__wach)).aus === 1, 'Wake Lock beim Anhalten freigegeben')
    await page.screenshot({ path: bild('unterbrochen') })
    schritt('Unterbrechung durch Hintergrund')

    // 5. Fortsetzen: die Entlastung nach dem Hang bleibt, dann neuer Vorlauf (5 s) vor Hang 3; Hang 2 wird nicht nachgeholt
    await page.click('button:has-text("Aus sicherer Position fortsetzen")')
    await page.waitForFunction(() => document.querySelector('.griff-timer')?.dataset.phase === 'entlasten')
    await page.clock.runFor(3300)
    pruefe(await phase() === 'vorlauf' && await timer().locator('.griff-timer-zeit').innerText() === '5', 'neuer Vorlauf 5 s nach der Entlastung')
    await page.clock.runFor(5300)
    pruefe((await timer().locator('.griff-timer-stand').innerText()).includes('Hang 3 von 3'), 'weiter mit Hang 3')
    pruefe((await page.evaluate(() => window.__wach)).an === 2, 'Wake Lock neu angefordert')

    // 6. Zeitlücke (Bildschirm gesperrt, Tab eingefroren): ein Takt erst nach 30 s
    await page.clock.runFor(2000)
    const vorLuecke = (await signale()).length
    await page.clock.fastForward(30000)
    await page.clock.runFor(300)
    pruefe(await phase() === 'unterbrochen', 'unterbrochen nach Zeitlücke')
    pruefe((await timer().innerText()).includes('lief eine Weile nicht'), 'Grund Zeitlücke')
    pruefe((await signale()).length === vorLuecke, 'nach der Lücke nichts nachgespielt')
    schritt('Unterbrechung durch Zeitlücke')

    // 7. Fortsetzen: die Satzpause (20 s) bleibt, dann neuer Vorlauf mit „Bereit“ vor Satz 2; Satz 2 läuft durch bis „Fertig“
    await page.click('button:has-text("Aus sicherer Position fortsetzen")')
    await page.waitForFunction(() => document.querySelector('.griff-timer')?.dataset.phase === 'satzpause')
    pruefe(await wort() === 'Pause', 'Satzpause bleibt nach der Unterbrechung')
    await page.clock.runFor(20300)
    pruefe(await phase() === 'vorlauf' && (await signale()).at(-1) === 'bereit', 'Vorlauf nach der Satzpause mit „Bereit“')
    await page.clock.runFor(5300)
    pruefe((await timer().locator('.griff-timer-stand').innerText()).includes('Satz 2 von 2'), 'weiter mit Satz 2')
    await page.clock.runFor(7000 + 3000 + 7000 + 3000 + 7000 + 500)
    pruefe(await phase() === 'ergebnis', 'Ergebnis nach dem letzten Hang')
    pruefe((await signale()).at(-1) === 'ende', 'Abschlusszeichen')
    const text = await timer().innerText()
    pruefe(text.includes('Abgespielt: 4 von 6 Hängen') && text.includes('2 unterbrochen'), 'Ergebnis: ' + text.slice(0, 200))
    await page.screenshot({ path: bild('ergebnis') })
    // Vor der Bestätigung steht nichts im Verlauf
    pruefe(await page.locator('.einheit-uebung tr:not(.geplant) input').count() === 0, 'vor der Rückmeldung keine Sätze')
    schritt('Ende und Ergebnis', { signale: (await signale()).length })

    // 8. Rückmeldung „Erledigt“ schreibt die bestätigten Hänge als Sätze; Abgleich mit dem Server
    // Doppeltipp schreibt nichts doppelt
    await timer().getByRole('button', { name: 'Erledigt' }).dblclick()
    await timer().waitFor({ state: 'detached' })
    await page.clock.resume()
    const werte = await page.locator('.einheit-uebung tbody tr:not(.geplant) td:nth-child(2) input').evaluateAll(l => l.map(x => x.value))
    pruefe(JSON.stringify(werte) === JSON.stringify(['1', '3']), 'Sätze mit Hängen: ' + werte)
    pruefe(await page.locator('.einheit-uebung .rueckmeldung button[aria-pressed="true"]').innerText() === 'Erledigt', 'Rückmeldung Erledigt')
    await abgeglichen()
    const d = await api('GET', `/benutzer/${ich.id}/daten`)
    const saetzeServer = d.satz.map(x => [x.daten.nr, x.daten.wiederholungen, x.daten.dauer_s]).sort()
    pruefe(JSON.stringify(saetzeServer) === JSON.stringify([[1, 1, 7], [2, 3, 7]]), 'Server: ' + JSON.stringify(saetzeServer))
    pruefe(d.rueckmeldung.length === 1 && d.rueckmeldung[0].daten.wert === 'erledigt', 'Server: Rückmeldung')
    pruefe(d.vorlage.length === 1 && d.vorlage[0].daten.art === 'grifftraining' && d.vorlage[0].daten.bloecke.find(b => b.art === 'uebung').soll.intervall.haenge === 3, 'Server: Vorlage Grifftraining')
    schritt('Rückmeldung und Abgleich', { saetze: saetzeServer })

    // 9. Ohne Netz: Timer starten, im Hang neu laden → angehalten; Beenden und ohne Rückmeldung schließen schreibt nichts
    await ctx.setOffline(true)
    await page.locator('.einheit-uebung').getByRole('button', { name: 'Timer' }).click()
    await page.click('button:has-text("Ton prüfen")')
    await page.waitForSelector('text=alle vier Tonfolgen', { timeout: 15000 })
    await page.click('button:has-text("Ja, gehört")')
    await page.click('button:has-text("Starten")')
    await page.waitForFunction(() => document.querySelector('.griff-timer')?.dataset.phase === 'halten', null, { timeout: 20000 })
    await page.reload()
    await page.waitForSelector('.griff-timer[data-phase="unterbrochen"]', { timeout: 20000 })
    pruefe((await timer().innerText()).includes('neu geladen'), 'Grund Neuladen')
    pruefe(await page.getByRole('button', { name: 'Aus sicherer Position fortsetzen' }).isDisabled(), 'nach Neuladen erst neuer Signaltest')
    await page.click('.griff-timer button:has-text("Beenden")')
    await page.waitForSelector('.griff-timer[data-phase="ergebnis"]')
    pruefe((await timer().innerText()).includes('Gestoppt'), 'gestoppt')
    await page.click('button:has-text("Ohne Rückmeldung schließen")')
    await timer().waitFor({ state: 'detached' })
    pruefe(await page.locator('.einheit-uebung tbody tr:not(.geplant)').count() === 2, 'keine neuen Sätze')
    await page.reload()
    await page.waitForSelector('.einheit-uebung')
    pruefe(await timer().count() === 0, 'nach dem Schließen kein gemerkter Timer')
    await ctx.setOffline(false)
    schritt('ohne Netz, Neuladen hält an, Verwerfen schreibt nichts')

    // 10. Grundtest: sein Kästchen mit 30 s ist kein Vollbild (eigene Klassen des Timers)
    await page.evaluate(() => { location.hash = '#test/lauf/aufstehen_30s' })
    await page.click('button:has-text("Bereit")')
    await page.waitForSelector('.testuhr[role="timer"]')
    const pos = await page.$eval('.testuhr[role="timer"]', el => getComputedStyle(el).position)
    pruefe(pos !== 'fixed', 'Grundtest-Kästchen nicht als Vollbild: ' + pos)
    schritt('Grundtest unberührt', { position: pos })

    pruefe(!erg.fehler.length, 'Seitenfehler: ' + erg.fehler.join(' | '))
    pruefe(!erg.csp.length, 'CSP: ' + erg.csp.join(' | '))
    erg.ok = true
  } catch (e) {
    erg.ok = false; erg.abbruch = String(e).slice(0, 1000)
    console.log('ABBRUCH', e)
    await page.screenshot({ path: bild('abbruch'), fullPage: true }).catch(() => {})
  }
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  await browser.close()
  process.exit(erg.ok ? 0 : 1)
})()
