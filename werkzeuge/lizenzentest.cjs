// Browserprüfung der Seite „Lizenzen und Nennungen“ (Paket C, Abgleich L10): erreichbar unter „Mehr“ auf dem Handy und am
// Rechner, alle Abschnitte und Tabellen aus NENNUNGEN.md, MIT-Lizenz, OFL der Schrift und Lizenzen der Bibliotheken zum
// Aufklappen, Links ins Netz öffnen ein neues Fenster, Pfade im Repo sind kein Link; ohne Netz nach Neuladen weiter da.
// Keine Meldung der CSP, keine Fehler. Braucht keine Grafikkarte.
// Aufruf: ENGINE=webkit node lizenzentest.cjs http://127.0.0.1:18080 <ordner oder ergebnis.json>   (frischer Server mit dem
// ersten Admin chef / Start-Passwort-1; ohne ENGINE Chromium)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = 'lizenzentest-erg'] = process.argv.slice(2)
const aus = ziel.endsWith('.json') ? path.dirname(ziel) : ziel; fs.mkdirSync(aus, { recursive: true })
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }

;(async () => {
  const browser = await pw[engine].launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(15000)
  let bildLaeuft = false // Für ein Bild setzt Playwright kurz ein eigenes Stilelement ein, das WebKit als Verstoß meldet
  page.on('pageerror', e => erg.fehler.push(e.message))
  page.on('console', m => { const t = m.text(); if (/Content.Security.Policy|Refused to/i.test(t) ? !bildLaeuft : m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(t)) erg.fehler.push('Konsole: ' + t.slice(0, 300)) })
  const bild = async (n) => { bildLaeuft = true; await page.screenshot({ path: `${aus}/lizenzen-${n}.png` }); bildLaeuft = false }
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  const da = () => page.waitForSelector('.lizenzen h2')
  const ueberMehr = async () => { await page.goto(basis + '/#mehr'); await page.click('main a[href="#lizenzen"]'); await da() }
  const seitePruefen = async (wo) => {
    await da()
    const d = await page.evaluate(() => {
      const l = document.querySelector('.lizenzen')
      return {
        kopf: document.querySelector('.kopfzeile').innerText.trim(), fenster: document.title, h1: document.querySelector('main h1').textContent,
        h2: [...l.querySelectorAll('h2')].map(h => h.textContent), tabellen: l.querySelectorAll('table').length, zeilen: l.querySelectorAll('tbody tr').length, text: l.textContent,
        links: [...l.querySelectorAll('a')].map(a => ({ href: a.getAttribute('href'), ziel: a.target, rel: a.rel })),
        breiter: [document.scrollingElement, document.querySelector('main.seite'), l].map(e => e.scrollWidth - e.clientWidth)
      }
    })
    pruefe(wo + ': Name im Kopf und im Fenster, eine Überschrift', d.kopf === 'Lizenzen und Nennungen' && d.fenster.startsWith(d.kopf) && d.h1.length > 5, [d.kopf, d.fenster, d.h1])
    const abschnitte = ['3D-Figuren', 'Schrift und Bibliotheken', 'Abhängigkeiten des Servers', 'Übungskatalog', 'MIT-Lizenz', 'Lizenzen der Bibliotheken'].filter(x => !d.h2.some(h => h.includes(x)))
    pruefe(wo + ': alle Abschnitte', !abschnitte.length, [abschnitte, d.h2])
    pruefe(wo + ': alle Tabellen', d.tabellen >= 3 && d.zeilen > 60, [d.tabellen, d.zeilen])
    const fehlt = ['CC BY 4.0', 'BodyParts3D', 'SIL Open Font License 1.1', 'Permission is hereby granted', 'Preact', 'qrcode-generator', 'Jason Miller', 'Kazuhiko Arase'].filter(x => !d.text.includes(x))
    pruefe(wo + ': alle verlangten Nennungen', !fehlt.length, fehlt)
    pruefe(wo + ': keine Kommentare aus NENNUNGEN.md, kein rohes Markdown', !/<!--|ABHAENGIGKEITEN|\]\(|\*\*/.test(d.text), d.text.match(/.{0,30}(<!--|ABHAENGIGKEITEN|\]\(|\*\*).{0,30}/)?.[0])
    const falsch = d.links.filter(a => !/^https:\/\//.test(a.href) || /README|docs\//.test(a.href) || a.ziel !== '_blank' || !/noopener/.test(a.rel))
    pruefe(wo + ': nur Links ins Netz, im neuen Fenster, mit noopener; Pfade im Repo sind keine', d.links.length > 20 && !falsch.length, falsch.slice(0, 3))
    pruefe(wo + ': nichts ragt über den Rand', d.breiter.every(x => x <= 1), d.breiter)
  }
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    await page.goto(basis + '/#start')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await ueberMehr()
    await seitePruefen('Handy über „Mehr“')
    await bild('handy')
    const zu = page.locator('.lizenzen details')
    for (const [i, name] of ['Open Font License', 'Preact', 'qrcode-generator'].entries()) {
      const vorher = await zu.nth(i).locator('pre').isVisible()
      await zu.nth(i).locator('summary', { hasText: name }).click()
      pruefe('Lizenztext zum Aufklappen: ' + name, !vorher && await zu.nth(i).locator('pre').isVisible() && (await zu.nth(i).locator('pre').innerText()).length > 900, vorher)
    }
    await page.click('.kopfzeile a')
    await page.waitForSelector('main a[href="#lizenzen"]')
    pruefe('Der Pfeil im Kopf führt zurück zu „Mehr“', await page.evaluate(() => location.hash) === '#mehr')

    await ueberMehr()
    await ctx.setOffline(true)
    await page.reload()
    await seitePruefen('Ohne Netz nach Neuladen')
    await ctx.setOffline(false)

    await page.setViewportSize({ width: 1280, height: 900 })
    await ueberMehr()
    await seitePruefen('Rechner über „Mehr“')
    await bild('rechner')
  } catch (e) { erg.fehler.push('Abbruch: ' + String(e.stack || e).slice(0, 800)); await bild('abbruch').catch(() => {}) }
  await browser.close()
  fs.writeFileSync(path.join(aus, 'lizenzentest.json'), JSON.stringify(erg, null, 1))
  const ab = erg.pruefungen.filter(p => !p.ok).length
  console.log('Prüfungen', erg.pruefungen.length, 'Abweichungen', ab, 'Fehler', erg.fehler.length, erg.fehler.join('\n'))
  process.exit(ab || erg.fehler.length ? 1 : 0)
})()
