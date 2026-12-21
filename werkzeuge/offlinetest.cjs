// Browserprüfung der Etappe 3: Training ohne Netz. Eigene Einheit anlegen, starten und für offline laden, dann ohne Netz
// neu laden (App startet aus dem Service Worker), Sätze, Rückmeldung, Übung mit 3D-Ansicht und Messwert erfassen, wieder
// online gehen und abgleichen; zweites Gerät sieht die Einheit. Prüft Ausgangskorb, CSP und Fehler der Seite.
// Aufruf (Playwright aus einem vorhandenen node_modules, z. B. auf einem Rechner mit Grafikkarte):
//   GPU=1 node offlinetest.cjs http://127.0.0.1:18080 <ergebnis.json>
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog samt Modell-Paket haben.
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'offlinetest.json'] = process.argv.slice(2)
const erg = { gpu: !!process.env.GPU, schritte: [], csp: [], fehler: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const schritt = (s, t0, extra = {}) => { erg.schritte.push({ schritt: s, s: +((Date.now() - t0) / 1e3).toFixed(1), ...extra }); console.log(s, ((Date.now() - t0) / 1e3).toFixed(1) + ' s', JSON.stringify(extra)) }

;(async () => {
  const browser = await chromium.launch(process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const neuesGeraet = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'de-DE', serviceWorkers: 'allow' })
    const page = await ctx.newPage()
    page.on('console', m => {
      const t = m.text()
      if (/Content.Security.Policy|Refused to/i.test(t)) erg.csp.push(t.slice(0, 300))
      else if (m.type() === 'error') erg.konsole.push(t.slice(0, 200))
    })
    page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
    page.on('dialog', d => d.accept())
    return { ctx, page }
  }
  const { ctx, page } = await neuesGeraet()
  const apiRoh = async (c, methode, pfad, daten) => {
    const r = await c.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  }
  const api = huelle(apiRoh)
  const offen = () => page.getAttribute('.abgleich', 'data-offen').then(Number)
  try {
    await api(ctx, 'POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api(ctx, 'POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const keller = (await api(ctx, 'POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    await api(ctx, 'POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
    await api(ctx, 'POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })

    let t0 = Date.now()
    await page.goto(basis + '/#geraete')
    await page.getByRole('button', { name: 'Alle hier wählen' }).first().click()
    await page.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 9)
    // neu laden: Offline-Index mit der neuen Auswahl, Service Worker übernimmt die Seite
    await page.goto(basis + '/#training')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    schritt('Geräte gewählt, Service Worker aktiv', t0)

    // Eigene Einheit mit Latzug (mittlerer Griff, mit 3D) und Frontheben anlegen
    t0 = Date.now()
    await page.click('text=Neue eigene Einheit')
    await page.fill('label:has-text("Name") input', 'Kellerrunde')
    for (const suche of ['UEB-000296', 'Frontheben']) {
      await page.click('text=Übung hinzufügen')
      await page.fill('.waehlen input[type=search]', suche)
      await page.locator('.waehlen .zeile-knopf').first().click()
    }
    await page.click('button:has-text("Speichern")')
    await page.waitForSelector('text=Gespeichert.')
    await page.click('text=← Training')
    await page.click('li.karte:has-text("Kellerrunde") a:has-text("Heute verwenden")')
    await page.waitForSelector('.vorlage-start [data-pruefung]:not([data-pruefung="laeuft"])')
    await page.click('.vorlage-start button.los:has-text("Starten")')
    await page.waitForSelector('.einheit-uebung')
    erg.einheitUrl = page.url()
    await page.click('text=Für Training ohne Netz laden')
    await page.waitForSelector('text=Übungen und Animationen liegen auf dem Gerät.', { timeout: 300000 })
    schritt('Einheit angelegt, gestartet und für offline geladen', t0)
    await page.waitForFunction(() => document.querySelector('.abgleich')?.dataset.offen === '0', null, { timeout: 30000 })

    // Ohne Netz: neu laden, erfassen, Übung mit 3D öffnen, Messwert
    t0 = Date.now()
    await ctx.setOffline(true)
    await page.reload()
    await page.waitForSelector('text=Ohne Verbindung gestartet')
    await page.waitForSelector('.einheit-uebung')
    schritt('App ohne Netz gestartet', t0)
    t0 = Date.now()
    const erste = page.locator('.einheit-uebung').first()
    await erste.locator('tr.geplant button').first().click()
    await erste.locator('tr.geplant button').first().click()
    await erste.locator('button:has-text("+ Satz")').click()
    await page.waitForFunction(() => document.querySelector('.einheit-uebung').querySelectorAll('tbody tr:not(.geplant)').length === 3)
    const wdh = erste.locator('tbody tr:not(.geplant) input').first()
    await wdh.fill('11'); await wdh.press('Tab')
    await erste.locator('button:has-text("Zu einfach")').click()
    const zweite = page.locator('.einheit-uebung').nth(1)
    await zweite.locator('tr.geplant button').first().click()
    await zweite.locator('button:has-text("Erledigt")').click()
    erg.offenOffline = await offen()
    erg.anzeigeOffline = await page.textContent('.abgleich')
    await page.screenshot({ path: bild('einheit-offline'), fullPage: true })
    schritt('Sätze und Rückmeldungen ohne Netz', t0, { offen: erg.offenOffline, anzeige: erg.anzeigeOffline })

    t0 = Date.now()
    await erste.locator('h3 a').click()
    await page.waitForSelector('text=Ohne Netz geladen')
    erg.atmung = await page.isVisible('.atmung')
    const frame = await (await page.waitForSelector('iframe')).contentFrame()
    await frame.waitForFunction(() => { const c = document.querySelector('canvas'); const z = document.querySelector('#zeit'); return c && c.dataset.modell === 'latzug_maennlich' && z && !z.disabled }, null, { timeout: 120000, polling: 200 })
    await page.waitForTimeout(1000)
    await page.screenshot({ path: bild('uebung-offline') })
    schritt('Übung mit 3D-Ansicht ohne Netz', t0, { atmung: erg.atmung })
    await page.goBack()

    t0 = Date.now()
    await page.goto(basis + '/#profil')
    await page.check('input[data-messgruppe=gewicht]') // Körperdaten sind ab Werk verborgen (Paket E2), auch ohne Netz einschaltbar
    await page.fill('label:has-text("Wert") input', '78,4')
    await page.click('button:has-text("Eintragen")')
    await page.waitForSelector('text=78,4 kg')
    await page.goto(erg.einheitUrl)
    await page.click('button:has-text("Einheit beenden")')
    await page.waitForSelector('text=Verlauf')
    erg.offenVorOnline = await offen()
    schritt('Messwert und Ende ohne Netz', t0, { offen: erg.offenVorOnline })

    // Wieder online: Abgleich
    t0 = Date.now()
    await ctx.setOffline(false)
    await page.waitForFunction(() => document.querySelector('.abgleich')?.dataset.offen === '0' && /Abgeglichen/.test(document.querySelector('.abgleich').textContent), null, { timeout: 60000 })
    schritt('Abgleich nach Netz', t0)
    const r = await api(ctx, 'POST', '/abgleich', { seit: 0, aenderungen: [] })
    const zahl = (t) => r.aenderungen.filter(a => a.tabelle === t && !a.geloescht).length
    erg.server = { einheit: zahl('einheit'), einheit_uebung: zahl('einheit_uebung'), satz: zahl('satz'), rueckmeldung: zahl('rueckmeldung'), messwert: zahl('messwert'), vorlage: zahl('vorlage') }
    const einheit = r.aenderungen.find(a => a.tabelle === 'einheit')
    erg.server.beendet = !!einheit?.daten.beendet_am
    erg.server.wdh = r.aenderungen.filter(a => a.tabelle === 'satz').map(a => a.daten.wiederholungen)
    console.log('Server', JSON.stringify(erg.server))

    // Zweites Gerät sieht die Einheit
    t0 = Date.now()
    const zwei = await neuesGeraet()
    await api(zwei.ctx, 'POST', '/anmeldung', { name: 'chef', passwort: 'Browser-Test-Passwort-9' })
    await zwei.page.goto(basis + '/#training')
    await zwei.page.waitForSelector('li.karte:has-text("Kellerrunde") >> text=4 Sätze', { timeout: 30000 }).catch(() => {})
    erg.zweitesGeraet = await zwei.page.textContent('main')
    await zwei.page.screenshot({ path: bild('zweites-geraet'), fullPage: true })
    schritt('Zweites Gerät', t0)

    const s = erg.server
    erg.ok = !erg.csp.length && !erg.fehler.length && erg.offenOffline > 0 && s.einheit === 1 && s.einheit_uebung === 2 && s.satz === 4 &&
      s.rueckmeldung === 2 && s.messwert === 1 && s.vorlage === 1 && s.beendet && s.wdh.includes(11) && erg.atmung && /4 Sätze/.test(erg.zweitesGeraet)
  } catch (e) {
    erg.fehler.push('Abbruch: ' + String(e).slice(0, 500)); erg.ok = false
    await page.screenshot({ path: bild('fehler'), fullPage: true }).catch(() => {})
  }
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(JSON.stringify({ ok: erg.ok, csp: erg.csp, fehler: erg.fehler, konsole: erg.konsole.slice(0, 10) }, null, 1))
  await browser.close()
})()
