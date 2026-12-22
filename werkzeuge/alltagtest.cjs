// Browserprüfung Paket E1 (Coach im Alltag): Ziel mit Kriterium und Ausgangswert, Wunschtage und Zeitfenster, andere Aktivität
// mit Intensität und Bereichen, „Heute ist etwas anders“ mit heute nicht verfügbaren Geräten, „Heute frei“ setzen und aufheben,
// Bouldereintrag bearbeiten (erneuter Tipp), Rückblick sieben Tage, Ziel erreicht, Einstieg „Nur eigener Körper“, laufende
// Einheit hält „Training vorschlagen“ auf. Aufruf wie coachtest.cjs:  GPU=1 node alltagtest.cjs http://127.0.0.1:18082 <ergebnis.json>
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'alltagtest.json'] = process.argv.slice(2)
const erg = { gpu: !!process.env.GPU, schritte: [], csp: [], fehler: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const schritt = (s, t0, extra = {}) => { erg.schritte.push({ schritt: s, s: +((Date.now() - t0) / 1e3).toFixed(1), ...extra }); console.log(s, ((Date.now() - t0) / 1e3).toFixed(1) + ' s', JSON.stringify(extra)) }
const pruefe = (b, text) => { if (!b) throw Error('Prüfung: ' + text) }

;(async () => {
  const browser = await chromium.launch(process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'allow' })
  const page = await ctx.newPage()
  page.on('console', m => {
    const t = m.text()
    if (/Content.Security.Policy|Refused to/i.test(t)) erg.csp.push(t.slice(0, 300))
    else if (m.type() === 'error') erg.konsole.push(t.slice(0, 200))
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
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
  const wochentag = new Date(heute + 'T12:00:00Z').getUTCDay()
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const ich = await api('GET', '/ich')
    const keller = (await api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    await api('POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
    await api('POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
    await api('POST', '/geraete', { ort_id: keller, typ: 'sprossenwand', name: 'Sprossenwand' })
    const daten = () => api('GET', `/benutzer/${ich.id}/daten`)

    let t0 = Date.now()
    await page.goto(basis + '/#geraete')
    await page.getByRole('button', { name: 'Alle hier wählen' }).first().click()
    await page.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 10)
    await page.locator('details.heute-nicht summary').first().click()
    await page.locator('[data-heute-geraet]').first().waitFor({ state: 'attached' })
    await page.screenshot({ path: bild('geraete'), fullPage: true })
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    schritt('Geräte gewählt, „Heute nicht verfügbar“ mit allen Geräten des Orts', t0)

    // Ziel mit persönlichem Kriterium und Ausgangswert
    t0 = Date.now()
    await zu('ziele')
    await page.selectOption('label:has-text("Ziel") select', 'kraft')
    await page.fill('label:has-text("In deinen Worten") input', 'Stärker werden')
    await page.fill('label:has-text("Woran merkst du") input', 'Zehn Klimmzüge am Stück')
    await page.fill('label:has-text("Ausgangswert") input', 'Drei Klimmzüge')
    await page.click('button:has-text("Ziel hinzufügen")')
    await page.waitForSelector('text=Erreicht, wenn: Zehn Klimmzüge am Stück')
    await page.waitForSelector('text=Ausgang: Drei Klimmzüge')
    schritt('Ziel mit Kriterium und Ausgangswert', t0)

    // Wunschtage, Zeitfenster für heute, Häufigkeit
    t0 = Date.now()
    await page.locator(`input[data-wunschtag="${wochentag}"]`).check()
    await page.selectOption('.wunsch label:has-text("Tag") select', String(wochentag))
    await page.fill('.wunsch label:has-text("Von") input', '00:00')
    await page.fill('.wunsch label:has-text("Bis") input', '23:59')
    await page.click('button:has-text("Zeitfenster hinzufügen")')
    await page.selectOption('.wunsch label:has-text("Gewünschte Trainingstage") select', '3')
    await page.waitForSelector('.wunsch li:has-text("00:00–23:59")')
    schritt('Wunschtag, Zeitfenster, Häufigkeit', t0)

    // Andere Aktivität heute, erledigt, regulär, Zug
    t0 = Date.now()
    const form = page.locator('form:has(button:has-text("Termin hinzufügen"))')
    await form.locator('label:has-text("Tag") input').fill(heute)
    await form.locator('label:has-text("Aktivität") select').selectOption('andere')
    await form.locator('label:has-text("Was hast du gemacht?") input').fill('Rudern')
    await form.locator('label:has-text("Intensität") select').selectOption('regulaer')
    await form.locator('input[data-sport-bereich="zug"]').check()
    await form.locator('label:has-text("Schon erledigt") input').check()
    await form.locator('button:has-text("Termin hinzufügen")').click()
    await page.waitForSelector('text=Rudern')
    await abgeglichen()
    let d = await daten()
    const rudern = d.sporttag.find(s => s.daten.name === 'Rudern')
    pruefe(rudern && rudern.daten.status === 'stattgefunden' && rudern.daten.intensitaet === 'regulaer' && rudern.daten.bereiche.join() === 'zug', 'andere Aktivität gespeichert: ' + JSON.stringify(rudern?.daten))
    await page.screenshot({ path: bild('ziele'), fullPage: true })
    schritt('andere Aktivität mit Intensität und Bereich', t0)

    // Coach: Zeitfenster und Häufigkeit, Vorschlag, dann beide Stangen heute nicht verfügbar
    t0 = Date.now()
    await zu('start')
    await page.waitForSelector('text=Dein Zeitfenster heute 00:00–23:59')
    await page.waitForSelector('text=Diese Woche 0 von 3 gewünschten Trainingstagen')
    await page.fill('label:has-text("Zeit jetzt") input', '30')
    await page.click('button:has-text("Training vorschlagen")')
    await page.waitForSelector('.vorschlag')
    await abgeglichen()
    const geraetVorher = (await daten()).entscheidung.at(-1).daten.daten.ausgeschlossen?.geraet?.anzahl || 0
    await page.click('summary:has-text("Heute ist etwas anders")')
    await page.locator('.heute-anders label:has-text("Kraftstation") input').check()
    await page.locator('.heute-anders label:has-text("Sprossenwand") input').check()
    await page.fill('label:has-text("Sonst noch etwas") input', 'Wenig Schlaf')
    await page.waitForTimeout(500)
    await abgeglichen()
    await page.click('button:has-text("Training vorschlagen")')
    await page.waitForSelector('text=Deine Angabe für heute: Wenig Schlaf')
    await abgeglichen()
    d = await daten()
    const letzte = d.entscheidung.sort((a, b) => (a.daten.zeit < b.daten.zeit ? -1 : 1)).at(-1).daten.daten
    const geraetNachher = letzte.ausgeschlossen?.geraet?.anzahl || 0
    pruefe(geraetNachher > geraetVorher, `heute nicht verfügbar wirkt im Server: ${geraetVorher} → ${geraetNachher}`)
    pruefe(d.coach_zustand.some(z => z.daten.schluessel === 'heute' && z.daten.daten.geraete.length === 2), 'Zustand heute mit zwei Geräten')
    await page.screenshot({ path: bild('coach'), fullPage: true })
    schritt('Vorschlag, Zeitfenster, Häufigkeit, Geräte heute nicht verfügbar', t0, { geraet_vorher: geraetVorher, geraet_nachher: geraetNachher, art: letzte.art })

    // Ohne Netz plant das Gerät mit denselben Geräten
    t0 = Date.now()
    await ctx.setOffline(true)
    await page.click('button:has-text("Training vorschlagen")')
    await page.waitForSelector('text=Ohne Netz auf dem Gerät geplant')
    await ctx.setOffline(false)
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await abgeglichen()
    d = await daten()
    const offline = d.entscheidung.filter(e => e.daten.daten.offline).at(-1)?.daten.daten
    pruefe(offline && (offline.ausgeschlossen?.geraet?.anzahl || 0) === geraetNachher, `ohne Netz gleich viele ohne Gerät: ${offline?.ausgeschlossen?.geraet?.anzahl} / ${geraetNachher}`)
    schritt('ohne Netz dieselbe Gerätewahl', t0, { geraet: offline?.ausgeschlossen?.geraet?.anzahl })

    // Heute frei: setzen, Vorschlag verschwindet; aufheben
    t0 = Date.now()
    await page.click('button.heute-frei-knopf')
    await page.waitForSelector('text=Heute frei aufheben')
    pruefe(!(await page.locator('button:has-text("Training vorschlagen")').count()), 'kein Vorschlagsknopf an einem freien Tag')
    await page.screenshot({ path: bild('frei'), fullPage: true })
    await page.click('button:has-text("Heute frei aufheben")')
    await page.waitForSelector('button:has-text("Training vorschlagen")')
    schritt('Heute frei gesetzt und aufgehoben', t0)

    // Heute gebouldert, erneuter Tipp öffnet den Eintrag: Intensität
    t0 = Date.now()
    await page.click('button:has-text("Heute gebouldert")')
    await page.waitForSelector('text=Bouldern für heute erfasst')
    await page.click('button:has-text("Bouldern heute erfasst")')
    await page.waitForSelector('.boulder-bearbeiten')
    await page.selectOption('.boulder-bearbeiten select', 'leicht')
    await page.click('.boulder-bearbeiten button:has-text("Fertig")')
    await abgeglichen()
    d = await daten()
    pruefe(d.sporttag.some(s => s.daten.art === 'bouldern' && s.daten.datum === heute && s.daten.intensitaet === 'leicht'), 'Intensität am Bouldereintrag')
    schritt('Bouldereintrag bearbeitet', t0)

    // Rückblick sieben Tage
    t0 = Date.now()
    await page.click('summary:has-text("Rückblick: letzte 7 Tage")')
    await page.waitForSelector('text=Andere Aktivitäten: Rudern')
    await page.waitForSelector('text=Bouldern an 1 Tagen')
    schritt('Rückblick sieben Tage', t0)

    // Ziel erreicht: Beibehalten
    t0 = Date.now()
    await zu('ziele')
    await page.click('.ziel button:has-text("Ziel erreicht")')
    await page.click('.ziel-erreicht button:has-text("Beibehalten")')
    await page.waitForSelector('text=Zuletzt erreicht am')
    await page.click('.ziel button:has-text("Klappt noch nicht")')
    await page.waitForSelector('text=Für eine andere Wahl fehlen noch bestätigte passende Übungen')
    await page.waitForSelector('text=Persönliche Abstände')
    await abgeglichen()
    d = await daten()
    pruefe(d.ziel[0].daten.erfolge.length === 1 && d.ziel[0].daten.aktiv, 'Erfolg beibehalten gespeichert')
    schritt('Ziel erreicht und beibehalten', t0)

    // Laufende Einheit von heute hält „Training vorschlagen“ auf
    t0 = Date.now()
    const eid = crypto.randomUUID()
    await api('POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: 'einheit', id: eid, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: 'Frei', ort_id: null, begonnen_am: new Date().toISOString(), beendet_am: null, regelversion: null, katalogstand: null, notiz: null } }] })
    await page.reload()
    await zu('start')
    await page.waitForSelector('text=Deine Einheit von heute läuft noch.', { timeout: 30000 })
    pruefe(await page.locator('button:has-text("Training vorschlagen")').isDisabled(), 'Vorschlagen gesperrt')
    await page.screenshot({ path: bild('laufend'), fullPage: true })
    schritt('laufende Einheit hält den Vorschlag auf', t0)

    // Einstieg „Nur mit dem eigenen Körper und Alltagshilfen“
    t0 = Date.now()
    await zu('geraete')
    await page.click('button:has-text("Nur mit dem eigenen Körper und Alltagshilfen")')
    await page.waitForFunction(() => document.querySelectorAll('.geraet input[type=checkbox]:not([data-heute-geraet]):checked').length === 0)
    schritt('nur eigener Körper (keine Wand im Bestand: alles abgewählt)', t0)
    erg.ok = !erg.csp.length && !erg.fehler.length
  } catch (e) {
    erg.abbruch = String(e).slice(0, 500)
    erg.stelle = await page.evaluate(() => ({ hash: location.hash, text: document.querySelector('main')?.innerText.slice(0, 400) })).catch(() => null)
    await page.screenshot({ path: bild('fehler'), fullPage: true }).catch(() => {})
  }
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(JSON.stringify({ ok: erg.ok, abbruch: erg.abbruch, stelle: erg.stelle, csp: erg.csp.length, fehler: erg.fehler, konsole: erg.konsole.slice(0, 5) }))
  await browser.close()
})()
