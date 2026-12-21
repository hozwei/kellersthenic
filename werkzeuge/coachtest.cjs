// Browserprüfung der Etappe 4: Coach. Ziel anlegen, mit Netz einen Vorschlag holen („Warum diese Einheit?“), als Einheit mit
// Quelle „coach“ starten und für offline laden, ohne Netz neu laden, erfassen, beenden, ohne Netz einen weiteren Vorschlag
// auf dem Gerät planen, wieder online abgleichen; „Heute gebouldert“ hält den Tag frei; Grundtest mit Bericht.
// Aufruf wie offlinetest.cjs (Playwright mit Chromium, Server lokal oder über ssh -R):  GPU=1 node coachtest.cjs http://127.0.0.1:18080 <ergebnis.json>
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog samt Modell-Paket haben.
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'coachtest.json'] = process.argv.slice(2)
const erg = { gpu: !!process.env.GPU, schritte: [], csp: [], fehler: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const schritt = (s, t0, extra = {}) => { erg.schritte.push({ schritt: s, s: +((Date.now() - t0) / 1e3).toFixed(1), ...extra }); console.log(s, ((Date.now() - t0) / 1e3).toFixed(1) + ' s', JSON.stringify(extra)) }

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
  // Wechsel der Seite über den Hash (dieselbe Seite, wie ein Tipp auf die Navigation)
  const zu = async (h) => { await page.evaluate((x) => { location.hash = x }, '#' + h); await page.waitForFunction((x) => location.hash === x, '#' + h) }
  const abgeglichen = () => page.waitForFunction(() => document.querySelector('.abgleich')?.dataset.offen === '0', null, { timeout: 30000 })
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const ich = await api('GET', '/ich')
    const keller = (await api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    await api('POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
    await api('POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })

    let t0 = Date.now()
    await page.goto(basis + '/#geraete')
    await page.getByRole('button', { name: 'Alle hier wählen' }).first().click()
    await page.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 9)
    await page.goto(basis + '/#ziele')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    // Ohne Ziel fragt der Coach nach dem Ziel
    await zu('start')
    await page.click('button:has-text("Training vorschlagen")')
    await page.waitForSelector('.vorschlag[data-art="ZIEL_ERFRAGEN"]')
    await page.click('a:has-text("Ziel wählen")')
    await page.selectOption('label:has-text("Ziel") select', 'kraft')
    await page.fill('label:has-text("In deinen Worten") input', 'Stärker werden')
    await page.click('button:has-text("Ziel hinzufügen")')
    await page.waitForSelector('text=Hauptziel: Kraft aufbauen')
    schritt('Geräte gewählt, Ziel angelegt', t0)

    // Vorschlag mit Netz
    t0 = Date.now()
    await zu('start')
    await page.fill('label:has-text("Zeit jetzt") input', '25')
    await page.click('button:has-text("Training vorschlagen")')
    await page.waitForSelector('.vorschlag[data-art="VORSCHLAG"]')
    await page.click('summary:has-text("Warum diese Einheit?")')
    erg.vorschlag = await page.locator('.vorschlag').innerText()
    await page.screenshot({ path: bild('vorschlag'), fullPage: true })
    schritt('Vorschlag mit Netz', t0, { uebungen: await page.locator('.vorschlag ol li').count() })

    // Starten und für offline laden
    t0 = Date.now()
    await page.click('button:has-text("Einheit starten")')
    await page.waitForSelector('.einheit-uebung')
    await page.click('text=Für Training ohne Netz laden')
    await page.waitForSelector('text=Übungen und Animationen liegen auf dem Gerät.', { timeout: 300000 })
    await abgeglichen()
    schritt('Einheit „coach“ gestartet und für offline geladen', t0)

    // Ohne Netz: neu laden, Satz und Rückmeldung, beenden
    t0 = Date.now()
    await ctx.setOffline(true)
    await page.reload()
    await page.waitForSelector('text=Ohne Verbindung gestartet')
    await page.waitForSelector('.einheit-uebung')
    await page.locator('.einheit-uebung').first().locator('tr.geplant button').first().click()
    await page.locator('.einheit-uebung').first().getByRole('button', { name: 'Erledigt' }).click()
    await page.click('button:has-text("Einheit beenden")')
    await page.waitForSelector('text=Meine Einheiten')
    schritt('ohne Netz erfasst und beendet', t0)

    // Ohne Netz: weiterer Vorschlag auf dem Gerät (derselbe Code wie im Server)
    t0 = Date.now()
    await zu('start')
    await page.fill('label:has-text("Zeit jetzt") input', '20')
    await page.click('button:has-text("Training vorschlagen")')
    await page.waitForSelector('text=Ohne Netz auf dem Gerät geplant')
    erg.vorschlag_offline = await page.locator('.vorschlag').innerText()
    await page.screenshot({ path: bild('offline'), fullPage: true })
    schritt('Vorschlag ohne Netz auf dem Gerät', t0, { art: await page.getAttribute('.vorschlag', 'data-art') })

    // Wieder online: abgleichen und auf dem Server prüfen
    t0 = Date.now()
    await ctx.setOffline(false)
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await abgeglichen()
    const d = await api('GET', `/benutzer/${ich.id}/daten`)
    erg.server = { entscheidungen: d.entscheidung.length, einheiten_coach: d.einheit.filter(e => e.daten.quelle === 'coach').length, rueckmeldungen: d.rueckmeldung.length,
      gestartet: d.entscheidung.filter(e => e.daten.einheit_id).length, offline_geplant: d.entscheidung.filter(e => e.daten.daten.offline).length, ziele: d.ziel.length }
    if (erg.server.einheiten_coach !== 1 || erg.server.gestartet !== 1 || erg.server.offline_geplant !== 1 || erg.server.rueckmeldungen < 1) throw Error('Abgleich unvollständig: ' + JSON.stringify(erg.server))
    schritt('abgeglichen', t0, erg.server)

    // Heute gebouldert: offener Vorschlag zieht sich zurück, ein neuer Vorschlag hält den Tag frei
    t0 = Date.now()
    await zu('start')
    await page.click('button:has-text("Heute gebouldert")')
    await page.waitForSelector('text=Bouldern für heute erfasst')
    await page.click('button:has-text("Training vorschlagen")')
    await page.waitForSelector('.vorschlag[data-art="BOULDERFREIHALTEN"]')
    schritt('Heute gebouldert, Tag frei', t0)

    // Grundtest: eine Aufgabe speichern, Bericht
    t0 = Date.now()
    await page.evaluate(() => { location.hash = '#test/lauf/grund' }) // der Durchgang ergänzt seine ID im Hash
    // Am Bouldertag hält der Test die Schutzregeln ein; erst die ausdrückliche Anfrage öffnet ihn, Wandliegestütze bleiben gesperrt
    await page.click('button:has-text("Bereit")')
    await page.click('button:has-text("Heute trotzdem testen")')
    await page.waitForSelector('text=Heute nicht: Am Bouldertag oder davor bleiben Finger, Zug und Schultern frei.')
    await page.fill('label:has-text("Links (cm)") input', '6')
    await page.fill('label:has-text("Rechts (cm)") input', '8')
    await page.locator('section:has-text("Knie zur Wand") button:has-text("Speichern")').click()
    await page.waitForSelector('text=Heute lagen 2 cm zwischen beiden Seiten.')
    await page.screenshot({ path: bild('test'), fullPage: true })
    await abgeglichen()
    schritt('Grundtest gespeichert', t0)
    erg.ok = !erg.csp.length && !erg.fehler.length
  } catch (e) {
    erg.abbruch = String(e).slice(0, 500)
    erg.stelle = await page.evaluate(() => ({ hash: location.hash, text: document.querySelector('main')?.innerText.slice(0, 300) })).catch(() => null)
    await page.screenshot({ path: bild('fehler'), fullPage: true }).catch(() => {})
  }
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(JSON.stringify({ ok: erg.ok, abbruch: erg.abbruch, stelle: erg.stelle, csp: erg.csp.length, fehler: erg.fehler, konsole: erg.konsole.slice(0, 5) }))
  await browser.close()
})()
