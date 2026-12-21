// Browserprüfung Schritt 3e: Der Coach liest die fachliche Prüfung des Katalogs. Vorschlag mit
// Frage nach fehlenden Auflagen, Bestätigung im Profil, neuer Vorschlag ohne diese Frage; Profil mit Beschwerden
// und bestätigten Auflagen; nicht freigegebene Ausführung nur Vorschau; geprüfte Ausführung mit Belegen und Verfahren;
// Vorschlag ohne Netz mit dem Profil auf dem Gerät.
// Aufruf wie coachtest.cjs (Playwright mit Chromium, Server lokal oder über ssh -R):  GPU=1 node pruefungtest.cjs http://127.0.0.1:18080 <ergebnis.json>
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog 1.33 samt Belege.json haben.
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'pruefungtest.json'] = process.argv.slice(2)
const erg = { gpu: !!process.env.GPU, schritte: [], pruefungen: [], csp: [], fehler: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const schritt = (s, t0, extra = {}) => { erg.schritte.push({ schritt: s, s: +((Date.now() - t0) / 1e3).toFixed(1), ...extra }); console.log(s, ((Date.now() - t0) / 1e3).toFixed(1) + ' s', JSON.stringify(extra)) }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'OK  ' : 'FEHL', name, wert === undefined ? '' : JSON.stringify(wert)) }
const NICHT_FREIGEGEBEN = 'UEB-000016'
const GEPRUEFT = 'UEB-000296'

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
  const neueEntscheidung = async (vorher) => page.waitForFunction((v) => { const e = document.querySelector('.vorschlag'); return e && e.outerHTML !== v }, vorher, { timeout: 30000 })
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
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
    await page.selectOption('label:has-text("Ziel") select', 'kraft')
    await page.fill('label:has-text("In deinen Worten") input', 'Stärker werden')
    await page.click('button:has-text("Ziel hinzufügen")')
    await page.waitForSelector('text=Hauptziel: Kraft aufbauen')
    schritt('Geräte gewählt, Ziel angelegt', t0)

    // Profil: „Das soll ich berücksichtigen“ mit den Beschwerdebegriffen des Katalogs
    t0 = Date.now()
    await zu('profil')
    await page.waitForSelector('h3:has-text("Das soll ich berücksichtigen")')
    await page.click('details.beschwerden summary')
    await page.waitForSelector('input[data-beschwerde="B-G"]')
    pruefe('Profil: elf Beschwerdebegriffe', (await page.locator('input[data-beschwerde]').count()) === 11, await page.locator('input[data-beschwerde]').count())
    await page.check('input[data-beschwerde="B-K"]')
    await page.click('button:has-text("Profil speichern")')
    await page.waitForSelector('text=Gespeichert.')
    schritt('Profil mit Beschwerde Knie gespeichert', t0)

    // Vorschlag mit Netz: Frage nach Auflagen
    t0 = Date.now()
    await zu('start')
    await page.click('button:has-text("Training vorschlagen")')
    await page.waitForSelector('.vorschlag[data-art="VORSCHLAG"], .vorschlag[data-art="KEIN_BAUSTEIN"]')
    const art1 = await page.getAttribute('.vorschlag', 'data-art')
    pruefe('Vorschlag mit Netz', art1 === 'VORSCHLAG', art1)
    pruefe('Kein Prüfhinweis im Vorschlag', (await page.locator('.vorschlag .meldung', { hasText: 'Fachperson' }).count()) === 0)
    await page.waitForSelector('.auflagen-frage input[data-auflage]')
    const auflagen1 = await page.$$eval('.auflagen-frage input[data-auflage]', l => l.map(x => x.dataset.auflage))
    pruefe('Frage nach Auflagen mit Texten', auflagen1.length > 0 && !auflagen1.includes('A-HILFE') && (await page.locator('.auflagen-frage label').first().innerText()).length > 20, auflagen1)
    // L17: A-HILFE ist nur Sicherheitshinweis, ohne Bestätigung (Hinweis am Block, falls ein solcher Block vorgeschlagen wird)
    pruefe('A-HILFE ohne Bestätigungsfrage', !auflagen1.includes('A-HILFE'))
    await page.locator('.vorschlag').screenshot({ path: bild('1-vorschlag') })
    schritt('Vorschlag mit Auflagenfrage', t0, { auflagen: auflagen1 })

    // Eine Auflage bestätigen: neuer Vorschlag, diese Auflage wird nicht mehr gefragt
    t0 = Date.now()
    const wahl = auflagen1[0]
    await page.check(`.auflagen-frage input[data-auflage="${wahl}"]`)
    await page.click('button:has-text("Bestätigen und neu vorschlagen")')
    // Neue Fassung abwarten: die Frage nach genau dieser Auflage verschwindet (höchstens 20 s), danach steht die Anzeige still
    await page.waitForFunction((k) => !document.querySelector(`.auflagen-frage input[data-auflage="${k}"]`), wahl, { timeout: 20000 }).catch(() => {})
    await page.waitForFunction(() => !document.querySelector('button.los[disabled]'), null, { timeout: 20000 }).catch(() => {})
    await page.waitForSelector('.vorschlag[data-art]')
    const auflagen2 = await page.$$eval('.auflagen-frage input[data-auflage]', l => l.map(x => x.dataset.auflage))
    pruefe('Bestätigte Auflage nicht mehr gefragt', !auflagen2.includes(wahl), { wahl, danach: auflagen2 })
    await abgeglichen()
    schritt('Auflage bestätigt, neuer Vorschlag', t0, { wahl })

    // Profil zeigt die bestätigte Auflage (zurücknehmbar) und die Beschwerde
    await zu('profil')
    await page.click('details.auflagen summary')
    pruefe('Profil: bestätigte Auflage', await page.locator(`details.auflagen input[data-auflage="${wahl}"]:checked`).count() === 1)
    await page.click('details.beschwerden summary')
    pruefe('Profil: Beschwerde gespeichert', await page.locator('input[data-beschwerde="B-K"]:checked').count() === 1)
    await page.screenshot({ path: bild('2-profil'), fullPage: true })
    // Auf dem Server angekommen (Abgleich)
    const ab = await api('POST', '/abgleich', { seit: 0, aenderungen: [] })
    const prof = ab.aenderungen.find(a => a.tabelle === 'profil')?.daten
    pruefe('Server: Profil mit Auflage und Beschwerde', prof?.auflagen?.includes(wahl) && prof?.beschwerden?.includes('B-K'), prof && { auflagen: prof.auflagen, beschwerden: prof.beschwerden })

    // Nicht freigegebene Ausführung: nur Vorschau, mit Grund
    t0 = Date.now()
    await zu('uebung/' + NICHT_FREIGEGEBEN)
    await page.waitForSelector('section.pruefung')
    pruefe('Nicht freigegeben: Kasten', await page.getAttribute('section.pruefung', 'data-pruefung') === 'NICHT_FREIGEGEBEN')
    pruefe('Nicht freigegeben: nur Vorschau', await page.locator('section.pruefung', { hasText: 'nicht automatisch vor' }).count() > 0)
    pruefe('Nicht freigegeben: Anleitung sichtbar', await page.locator('section.ablauf').count() === 1)
    await page.locator('section.pruefung').screenshot({ path: bild('3-nicht-freigegeben') })
    schritt('Nicht freigegebene Ausführung', t0)

    // Geprüfte Ausführung: Ergebnis, Dosierung je Stufe, Belege, Link aufs Verfahren
    t0 = Date.now()
    await zu('uebung/' + GEPRUEFT)
    await page.waitForSelector('section.pruefung[data-pruefung^="GEPRUEFT"]')
    pruefe('Geprüft: „Geprüft, mit Belegen“', await page.locator('section.pruefung', { hasText: 'Geprüft, mit Belegen' }).count() > 0)
    pruefe('Geprüft: keine Freigabe durch eine Fachperson', await page.locator('section.pruefung', { hasText: 'keine Freigabe durch eine Fachperson' }).count() > 0)
    pruefe('Geprüft: Dosierung je Stufe', await page.locator('section.pruefung', { hasText: 'Stufe leicht:' }).count() > 0)
    await page.click('section.pruefung details summary')
    const belege = await page.locator('section.pruefung ul.belege a[href^="https://"]').count()
    pruefe('Geprüft: Belege mit Link', belege > 0, belege)
    await page.locator('section.pruefung').screenshot({ path: bild('4-geprueft') })
    await page.click('section.pruefung a[href="#fachpruefung"]')
    await page.waitForSelector('.fachpruefung ul.belege a')
    pruefe('Seite zum Verfahren mit Belegen', await page.locator('.fachpruefung ul.belege li').count() >= 10, await page.locator('.fachpruefung ul.belege li').count())
    schritt('Geprüfte Ausführung und Verfahren', t0)

    // Ohne Netz: Vorschlag auf dem Gerät mit dem Profil auf dem Gerät (Auflage bestätigt, Beschwerde Knie)
    t0 = Date.now()
    await zu('start')
    await ctx.setOffline(true)
    const vorher2 = await page.$eval('.vorschlag', e => e.outerHTML).catch(() => '')
    await page.click('button:has-text("Training vorschlagen")')
    await neueEntscheidung(vorher2)
    await page.waitForSelector('text=Ohne Netz auf dem Gerät geplant', { timeout: 30000 })
    const art2 = await page.getAttribute('.vorschlag', 'data-art')
    const auflagen3 = await page.$$eval('.auflagen-frage input[data-auflage]', l => l.map(x => x.dataset.auflage))
    pruefe('Ohne Netz: Vorschlag', art2 === 'VORSCHLAG', art2)
    pruefe('Ohne Netz: bestätigte Auflage nicht gefragt', !auflagen3.includes(wahl), auflagen3)
    await ctx.setOffline(false)
    schritt('Vorschlag ohne Netz', t0)
  } catch (e) {
    erg.fehler.push('Ablauf: ' + String(e).slice(0, 400))
    await page.screenshot({ path: bild('fehler'), fullPage: true }).catch(() => {})
  }
  erg.bestanden = !erg.fehler.length && !erg.csp.length && erg.pruefungen.every(p => p.ok)
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 2))
  console.log(erg.bestanden ? 'BESTANDEN' : 'NICHT BESTANDEN', erg.fehler, erg.csp)
  await browser.close()
})()
