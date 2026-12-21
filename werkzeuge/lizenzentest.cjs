// Browserprüfung der Seite „Lizenzen und Nennungen“ (Paket C, Abgleich L10): erreichbar unter „Mehr“ auf dem Handy und
// am Rechner, alle Abschnitte und Tabellen aus NENNUNGEN.md, MIT-Lizenz und OFL der Schrift, Links ins Netz öffnen ein
// neues Fenster, Pfade im Repo sind kein Link; ohne Netz nach Neuladen weiter da. Keine Meldung der CSP, keine Fehler.
// Braucht keine Grafikkarte. Aufruf: node lizenzentest.cjs http://127.0.0.1:18080 <ergebnis.json>; frischer Server
// (erster Admin chef / Start-Passwort-1).
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'lizenzentest.json'] = process.argv.slice(2)
const erg = { schritte: [], csp: [], fehler: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const schritt = (s, extra = {}) => { erg.schritte.push({ schritt: s, ...extra }); console.log('✓', s, JSON.stringify(extra)) }
const pruefen = (b, text) => { if (!b) throw Error('Prüfung fehlgeschlagen: ' + text) }

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'de-DE', serviceWorkers: 'allow' })
  const page = await ctx.newPage()
  page.on('console', m => {
    const t = m.text()
    if (/Content.Security.Policy|Refused to/i.test(t)) erg.csp.push(t.slice(0, 300))
    else if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(t)) erg.konsole.push(t.slice(0, 200))
  })
  page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
  const apiRoh = async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  }
  const api = huelle(apiRoh)
  const seitePruefen = async (wo) => {
    await page.waitForSelector('.lizenzen h2')
    const d = await page.evaluate(() => {
      const l = document.querySelector('.lizenzen')
      return {
        titel: document.querySelector('main h1')?.textContent,
        h2: [...l.querySelectorAll('h2')].map(h => h.textContent),
        tabellen: l.querySelectorAll('table').length,
        zeilen: l.querySelectorAll('tbody tr').length,
        text: l.textContent,
        links: [...l.querySelectorAll('a')].map(a => ({ href: a.getAttribute('href'), ziel: a.target, rel: a.rel })),
        breit: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1
      }
    })
    pruefen(d.titel === 'Lizenzen und Nennungen', 'Titel: ' + d.titel)
    for (const h of ['3D-Figuren', 'Schrift und Bibliotheken', 'Abhängigkeiten des Servers', 'MIT-Lizenz']) pruefen(d.h2.some(x => x.includes(h)), 'Abschnitt ' + h + ' in ' + d.h2.join(' | '))
    pruefen(d.tabellen >= 3 && d.zeilen > 60, `Tabellen ${d.tabellen}, Zeilen ${d.zeilen}`)
    for (const muss of ['CC BY 4.0', 'BodyParts3D', 'SIL Open Font License 1.1', 'Permission is hereby granted', 'Preact', 'qrcode-generator', 'Jason Miller', 'Kazuhiko Arase'])
      pruefen(d.text.includes(muss), 'Text fehlt: ' + muss)
    pruefen(!d.text.includes('<!--') && !d.text.includes('ABHAENGIGKEITEN'), 'Kommentare sichtbar')
    pruefen(d.links.length > 20 && d.links.every(a => /^https:\/\//.test(a.href) && a.ziel === '_blank' && /noopener/.test(a.rel)), 'nur Links ins Netz, neues Fenster, noopener')
    pruefen(!d.links.some(a => /README|docs\//.test(a.href)), 'Pfade im Repo sind kein Link')
    pruefen(d.breit, 'nichts ragt über den Rand (Tabellen scrollen)')
    schritt('Seite vollständig: ' + wo, { abschnitte: d.h2.length, tabellen: d.tabellen, zeilen: d.zeilen, links: d.links.length })
  }
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    await page.goto(basis + '/#start')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    // Handy: über „Mehr“
    await page.locator('summary', { hasText: 'Mehr' }).click()
    await page.getByRole('link', { name: 'Lizenzen und Nennungen' }).click()
    await seitePruefen('Handy über „Mehr“')
    await page.screenshot({ path: bild('handy'), fullPage: false })
    // OFL aufklappen
    await page.locator('.lizenzen summary', { hasText: 'Open Font License' }).click()
    pruefen(await page.locator('.lizenzen details', { hasText: 'Open Font License' }).locator('pre').isVisible(), 'OFL sichtbar nach Aufklappen')
    await page.locator('.lizenzen summary', { hasText: 'Preact' }).click()
    pruefen(await page.locator('.lizenzen details', { hasText: 'Preact' }).locator('pre').isVisible(), 'Preact sichtbar nach Aufklappen')
    schritt('OFL der Schrift und Lizenzen der Bibliotheken aufklappbar')
    // Ohne Netz neu laden
    await ctx.setOffline(true)
    await page.reload()
    await seitePruefen('ohne Netz nach Neuladen')
    await ctx.setOffline(false)
    // Rechner
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(basis + '/#start')
    await page.locator('summary', { hasText: 'Mehr' }).click()
    await page.getByRole('link', { name: 'Lizenzen und Nennungen' }).click()
    await seitePruefen('Rechner über „Mehr“')
    await page.screenshot({ path: bild('rechner'), fullPage: false })
    pruefen(!erg.csp.length, 'CSP: ' + erg.csp.join(' | '))
    pruefen(!erg.fehler.length, 'Fehler: ' + erg.fehler.join(' | '))
    pruefen(!erg.konsole.length, 'Konsole: ' + erg.konsole.join(' | '))
    erg.ok = true
  } catch (err) {
    erg.ok = false; erg.abbruch = String(err.stack || err).slice(0, 800)
    await page.screenshot({ path: bild('fehler') }).catch(() => {})
    console.log('✗', erg.abbruch)
  } finally {
    fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 2))
    await browser.close()
    process.exit(erg.ok ? 0 : 1)
  }
})()
