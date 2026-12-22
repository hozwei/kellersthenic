// Browserprüfung der Plattform (Etappe 2): Anmeldung, Bestand per API, Geräteauswahl, Übungsliste mit Filter,
// Einzelansicht mit eingebetteter 3D-Ansicht im Handyfenster, CSP-Verstöße und Fehler der Seite.
// Aufruf (Playwright aus einem vorhandenen node_modules, z. B. auf einem Rechner mit Grafikkarte):
//   GPU=1 node browsertest.cjs http://127.0.0.1:18080 <ergebnis.json> [mbit=1.6] [ms=150]
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1), z. B. über einen SSH-Tunnel aus dem Container.
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'browsertest.json', mbit = '1.6', ms = '150'] = process.argv.slice(2)
const erg = { gpu: !!process.env.GPU, netz: { mbit: +mbit, ms: +ms }, schritte: [], csp: [], fehler: [], konsole: [] }
const schritt = (s, t0, extra = {}) => { erg.schritte.push({ schritt: s, s: +((Date.now() - t0) / 1e3).toFixed(1), ...extra }); console.log(s, ((Date.now() - t0) / 1e3).toFixed(1) + ' s') }

;(async () => {
  const browser = await chromium.launch(process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'de-DE' })
  const page = await ctx.newPage()
  page.on('console', m => {
    const t = m.text()
    if (/Content.Security.Policy|Refused to/i.test(t)) erg.csp.push(t.slice(0, 300))
    else if (m.type() === 'error' || m.type() === 'warning') erg.konsole.push(m.type() + ': ' + t.slice(0, 200))
  })
  page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
  const apiRoh = async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  }
  const api = huelle(apiRoh)
  try {
    // Einrichtung über die API (wie ein Admin): Passwort, zwei Orte, Geräte
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const keller = (await api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    const garten = (await api('POST', '/orte', { name: 'Garten', art: 'draussen', katalog_ort: 'garten', reihenfolge: 1 })).id
    await api('POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln', hersteller: 'ATIVAFIT', link: 'https://example.org/kh' })
    await api('POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
    await api('POST', '/geraete', { ort_id: garten, typ: 'tolymp', name: 'TOLYMP Cross' })

    // Geräteauswahl über die Oberfläche
    let t0 = Date.now()
    await page.goto(basis + '/#geraete')
    await page.getByRole('button', { name: 'Alle hier wählen' }).first().click()
    await page.waitForFunction(() => [...document.querySelectorAll('section.karte')][0]?.querySelectorAll('input[type=checkbox]:checked').length >= 9)
    schritt('Geräte im Keller gewählt', t0)
    await page.screenshot({ path: ausgabe.replace(/\.json$/, '-geraete.png'), fullPage: true })

    // Übungsliste: mit meinen Geräten, dann Filter Muskel
    t0 = Date.now()
    await page.goto(basis + '/#uebungen')
    await page.waitForSelector('li.uebung')
    const anzahl = await page.textContent('p[aria-live]')
    schritt('Übungsliste', t0, { anzeige: anzahl })
    await page.click('button.filter-knopf')
    await page.selectOption('dialog.blatt label:has-text("Muskel") select', 'latissimus')
    await page.click('dialog.blatt .blatt-fuss button.los')
    await page.waitForFunction(() => /\d+ Übungen/.test(document.querySelector('p[aria-live]')?.textContent || '') && document.querySelector('li.uebung'))
    await page.waitForTimeout(300)
    erg.latissimus = await page.textContent('p[aria-live]')
    await page.screenshot({ path: ausgabe.replace(/\.json$/, '-liste.png') })

    // Einzelansicht Latzug mittel mit 3D, Netz gedrosselt
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: +ms, downloadThroughput: mbit * 125000, uploadThroughput: mbit * 125000 / 2 })
    t0 = Date.now()
    await page.goto(basis + '/#uebung/UEB-000296')
    await page.waitForSelector('iframe')
    const frame = await (await page.$('iframe')).contentFrame()
    await frame.waitForFunction(() => {
      const c = document.querySelector('canvas'); const z = document.querySelector('#zeit')
      return c && c.dataset.modell === 'latzug_maennlich' && z && !z.disabled
    }, null, { timeout: 300000, polling: 100 })
    schritt('3D Latzug mittel (eingebettet, gedrosselt)', t0)
    erg.wahl = await frame.evaluate(() => ({ uebung: document.querySelector('#uebungwahl')?.value, griff: document.querySelector('[data-griff][aria-pressed=true]')?.dataset.griff, kopf: getComputedStyle(document.querySelector('header')).display }))
    erg.renderer = await frame.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER) })
    await page.waitForTimeout(1500)
    await page.screenshot({ path: ausgabe.replace(/\.json$/, '-latzug.png') })

    // anderer Griff (UEB-000295 → latzug_eng) und Kurzhantel-Beispiel (Grundübung)
    for (const [id, modell] of [['UEB-000295', 'latzug_eng_maennlich']]) {
      t0 = Date.now()
      await page.goto(basis + '/#uebung/' + id)
      const f = await (await page.waitForSelector('iframe')).contentFrame()
      await f.waitForFunction((m) => document.querySelector('canvas')?.dataset.modell === m && !document.querySelector('#zeit').disabled, modell, { timeout: 300000, polling: 100 })
      schritt('3D ' + id + ' (' + modell + ')', t0)
    }
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    const kh = await api('GET', '/katalog/uebungen?status=alle&q=Bizepscurl')
    const beispiel = kh.uebungen.find(u => u.animation && u.animation.id === 'kh_curl')
    if (beispiel) {
      t0 = Date.now()
      await page.goto(basis + '/#uebung/' + beispiel.id)
      const f = await (await page.waitForSelector('iframe')).contentFrame()
      await f.waitForFunction(() => document.querySelector('canvas')?.dataset.modell === 'kh_curl_maennlich' && !document.querySelector('#zeit').disabled, null, { timeout: 300000, polling: 100 })
      schritt('3D Beispiel der Grundübung ' + beispiel.id + ' (kh_curl)', t0)
      erg.beispielHinweis = await page.isVisible('text=Beispiel aus derselben Grundübung')
    }
    erg.ok = !erg.csp.length && !erg.fehler.length && erg.wahl?.uebung === 'familie:latzug' && erg.wahl?.griff === 'mittel' && erg.wahl?.kopf === 'none'
  } catch (e) {
    erg.fehler.push('Abbruch: ' + String(e).slice(0, 500)); erg.ok = false
    await page.screenshot({ path: ausgabe.replace(/\.json$/, '-fehler.png') }).catch(() => {})
  }
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(JSON.stringify(erg, null, 1))
  await browser.close()
})()
