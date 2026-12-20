// Browserprüfung der Behebungen aus dem Sicherheitsaudit (Etappe 7): Angemeldete Geräte im Konto (sehen, einzeln und alle
// anderen abmelden), Abmelden auf der Pflichtseite „Passwort ändern“, „Überall abmelden“ durch einen Admin löscht die Daten
// auf dem Gerät beim nächsten Öffnen, API-Antworten mit no-store; zweiter Faktor in der Oberfläche (Pflichtseite mit
// QR-Code, Wiederherstellungscodes, Anmeldung mit Code und mit Wiederherstellungscode, Konto, Zurücksetzen durch den
// Admin). Keine Meldung der CSP, keine Fehler.
// Braucht keine Grafikkarte. Aufruf: node sicherheittest.cjs http://127.0.0.1:18080 <ergebnis.json>
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1).
const { chromium } = require('playwright')
const { huelle, code, merken } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'sicherheittest.json'] = process.argv.slice(2)
const erg = { schritte: [], csp: [], fehler: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const schritt = (s, extra = {}) => { erg.schritte.push({ schritt: s, ...extra }); console.log('✓', s, JSON.stringify(extra)) }
const pruefen = (b, text) => { if (!b) throw Error('Prüfung fehlgeschlagen: ' + text) }

;(async () => {
  const browser = await chromium.launch()
  const neuerKontext = async (breite = 390) => {
    const ctx = await browser.newContext({ viewport: { width: breite, height: 844 }, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'allow' })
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
      return { status: r.status(), kopf: r.headers(), json: r.status() === 204 ? null : await r.json() }
    }
    const api = huelle(apiRoh)
    return { ctx, page, api }
  }
  const chef = await neuerKontext(1280)
  const p = chef.page
  try {
    await chef.api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await chef.api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    pruefen((await chef.api('GET', '/ich')).kopf['cache-control'] === 'no-store', 'no-store an /ich')
    schritt('API-Antwort mit Cache-Control: no-store')

    // Pflichtseite mit Abmelden
    const neu = (await chef.api('POST', '/benutzer', { name: 'bert', anzeigename: 'Bert' })).json
    const bert = await neuerKontext(390)
    await bert.api('POST', '/anmeldung', { name: 'bert', passwort: neu.passwort })
    await bert.page.goto(basis + '/')
    await bert.page.waitForSelector('text=Eigenes Passwort festlegen')
    await bert.page.getByRole('button', { name: 'Abmelden' }).click()
    await bert.page.waitForSelector('text=Anmelden')
    pruefen((await bert.ctx.request.fetch(basis + '/api/v1/ich')).status() === 401, 'nach Abmelden 401')
    schritt('Pflichtseite „Passwort ändern“: Abmelden beendet die Sitzung')

    // Angemeldete Geräte: zweites Gerät sehen und einzeln abmelden, dann alle anderen
    await bert.api('POST', '/anmeldung', { name: 'bert', passwort: neu.passwort })
    await bert.api('POST', '/ich/passwort', { alt: neu.passwort, neu: 'Sonne-und-Regen-9' })
    const zwei = await neuerKontext(390), drei = await neuerKontext(390)
    await zwei.api('POST', '/anmeldung', { name: 'bert', passwort: 'Sonne-und-Regen-9' })
    await drei.api('POST', '/anmeldung', { name: 'bert', passwort: 'Sonne-und-Regen-9' })
    await bert.page.goto(basis + '/#konto')
    await bert.page.reload() // nur der Hash ändert sich: neu laden, damit die App die neue Sitzung liest
    await bert.page.waitForSelector('text=Angemeldete Geräte')
    await bert.page.waitForFunction(() => document.querySelectorAll('section.karte ul.liste li.zeile').length === 3)
    pruefen(await bert.page.locator('text=dieses Gerät').count() === 1, 'genau ein „dieses Gerät“')
    await bert.page.screenshot({ path: bild('geraete'), fullPage: true })
    await bert.page.locator('section.karte ul.liste li button', { hasText: 'Abmelden' }).first().click()
    await bert.page.waitForFunction(() => document.querySelectorAll('section.karte ul.liste li.zeile').length === 2)
    await bert.page.getByRole('button', { name: 'Alle anderen Geräte abmelden' }).click()
    await bert.page.waitForFunction(() => document.querySelectorAll('section.karte ul.liste li.zeile').length === 1)
    const status = [(await zwei.ctx.request.fetch(basis + '/api/v1/ich')).status(), (await drei.ctx.request.fetch(basis + '/api/v1/ich')).status()]
    pruefen(status.every(s => s === 401), 'andere Geräte abgemeldet: ' + status)
    schritt('Angemeldete Geräte: drei sichtbar, eines einzeln, dann alle anderen abgemeldet', { status })

    // Überall abmelden durch den Admin: Daten auf Berts Gerät verschwinden beim nächsten Öffnen (Korb leer)
    await bert.page.goto(basis + '/#start')
    await bert.page.waitForSelector('h1')
    await bert.page.waitForFunction(async () => (await indexedDB.databases()).some(d => d.name?.startsWith('kellersthenic-')), null, { timeout: 15000 })
    await p.goto(basis + '/#benutzer')
    await p.waitForSelector('text=Bert')
    await p.locator('li', { hasText: 'bert' }).getByRole('button', { name: 'Überall abmelden' }).click()
    await p.waitForSelector('text=Bert ist auf allen Geräten abgemeldet.')
    await bert.page.reload()
    await bert.page.waitForSelector('text=Anmelden')
    await bert.page.waitForFunction(async () => !(await indexedDB.databases()).some(d => d.name?.startsWith('kellersthenic-')), null, { timeout: 15000 })
    pruefen(await bert.page.evaluate(() => localStorage.getItem('ks.ich')) === null, 'ks.ich entfernt')
    schritt('Überall abmelden: Sitzung beendet, Daten auf dem Gerät gelöscht')
    await p.screenshot({ path: bild('benutzer'), fullPage: true })

    // Zweiter Faktor in der Oberfläche: Anmeldung über das Formular, Pflichtseiten Passwort und TOTP
    const cpw = (await chef.api('POST', '/benutzer', { name: 'cora', anzeigename: 'Cora' })).json.passwort
    const cora = await neuerKontext(390)
    const cp = cora.page
    const formular = async (pg, pw) => {
      await pg.goto(basis + '/')
      await pg.getByLabel('Benutzername').fill('cora')
      await pg.getByLabel('Passwort', { exact: true }).fill(pw)
      await pg.getByRole('button', { name: 'Anmelden' }).click()
    }
    await formular(cp, cpw)
    await cp.waitForSelector('text=Eigenes Passwort festlegen')
    await cp.getByLabel('Bisheriges Passwort').fill(cpw)
    await cp.getByLabel('Neues Passwort', { exact: true }).fill('Wolken-im-Tal-77')
    await cp.getByLabel('Neues Passwort wiederholen').fill('Wolken-im-Tal-77')
    await cp.getByRole('button', { name: 'Passwort speichern' }).click()
    await cp.waitForSelector('text=Zweiten Faktor einrichten')
    await cp.waitForSelector('svg.qr path')
    pruefen((await cp.locator('a.qr-link').getAttribute('href')).startsWith('otpauth://totp/'), 'QR-Code verlinkt otpauth')
    merken('cora', await cp.locator('code.schluessel').innerText())
    pruefen((await cora.ctx.request.fetch(basis + '/api/v1/katalog/stand')).status() === 403, 'ohne zweiten Faktor nur die Pflichtseite')
    await cp.screenshot({ path: bild('totp-einrichten'), fullPage: true })
    await cp.getByLabel('6-stelliger Code').fill(await code('cora'))
    await cp.getByRole('button', { name: 'Bestätigen' }).click()
    await cp.waitForSelector('text=Wiederherstellungscodes')
    const codes = await cp.locator('ol.codes code').allInnerTexts()
    pruefen(codes.length === 10 && codes.every(c => /^[a-z2-9]{5}(-[a-z2-9]{5}){4}$/.test(c)), '10 Wiederherstellungscodes')
    await cp.screenshot({ path: bild('totp-codes'), fullPage: true })
    await cp.getByRole('button', { name: 'Ich habe die Codes gesichert' }).click()
    await cp.waitForSelector('nav')
    pruefen((await cora.ctx.request.fetch(basis + '/api/v1/katalog/stand')).status() === 200, 'nach dem Einrichten voller Zugriff')
    schritt('Pflichtseite: Passwort, dann zweiter Faktor mit QR-Code, 10 Wiederherstellungscodes')

    // Anmeldung mit Code: falscher Code zeigt Fehler, richtiger meldet an
    const cora2 = await neuerKontext(390)
    await formular(cora2.page, 'Wolken-im-Tal-77')
    await cora2.page.waitForSelector('text=Code eingeben')
    pruefen((await cora2.ctx.request.fetch(basis + '/api/v1/ich')).status() === 401, 'nach dem Passwort noch keine Sitzung')
    await cora2.page.getByLabel('6-stelliger Code').fill('000000')
    await cora2.page.getByRole('button', { name: 'Anmelden' }).click()
    await cora2.page.waitForSelector('text=Der Code stimmt nicht.')
    await cora2.page.screenshot({ path: bild('totp-anmelden'), fullPage: true })
    await cora2.page.getByLabel('6-stelliger Code').fill(await code('cora'))
    await cora2.page.getByRole('button', { name: 'Anmelden' }).click()
    await cora2.page.waitForSelector('nav')
    schritt('Anmeldung: Passwort, falscher Code abgelehnt, richtiger Code meldet an')

    // Anmeldung mit Wiederherstellungscode, Konto zeigt den Stand
    const cora3 = await neuerKontext(390)
    await formular(cora3.page, 'Wolken-im-Tal-77')
    await cora3.page.waitForSelector('text=Code eingeben')
    await cora3.page.getByRole('button', { name: 'Handy nicht da? Wiederherstellungscode' }).click()
    await cora3.page.getByLabel('Wiederherstellungscode').fill(codes[0].toUpperCase())
    await cora3.page.getByRole('button', { name: 'Anmelden' }).click()
    await cora3.page.waitForSelector('nav')
    await cora3.page.goto(basis + '/#konto')
    await cora3.page.reload()
    await cora3.page.waitForSelector('text=Noch 9 Wiederherstellungscodes.')
    await cora3.page.screenshot({ path: bild('totp-konto'), fullPage: true })
    schritt('Anmeldung mit Wiederherstellungscode; Konto: noch 9 Codes')

    // Admin setzt den zweiten Faktor zurück: Cora überall abgemeldet, bei der nächsten Anmeldung neu einrichten
    await p.goto(basis + '/#benutzer')
    await p.reload()
    await p.locator('li', { hasText: 'cora' }).getByRole('button', { name: 'Zweiten Faktor zurücksetzen' }).click()
    await p.waitForSelector('text=Zweiter Faktor von cora zurückgesetzt.')
    pruefen((await cora3.ctx.request.fetch(basis + '/api/v1/ich')).status() === 401, 'nach dem Zurücksetzen abgemeldet')
    await formular(cora3.page, 'Wolken-im-Tal-77')
    await cora3.page.waitForSelector('text=Zweiten Faktor einrichten')
    schritt('Admin setzt den zweiten Faktor zurück: abgemeldet, Pflichtseite bei der nächsten Anmeldung')
  } catch (e) {
    erg.fehler.push(String(e.stack || e).slice(0, 800))
    await p.screenshot({ path: bild('fehler'), fullPage: true }).catch(() => {})
  }
  await browser.close()
  erg.ok = !erg.fehler.length && !erg.csp.length && !erg.konsole.length
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 2))
  console.log(erg.ok ? 'BESTANDEN' : 'FEHLER', JSON.stringify({ fehler: erg.fehler, csp: erg.csp, konsole: erg.konsole }))
  process.exit(erg.ok ? 0 : 1)
})()
