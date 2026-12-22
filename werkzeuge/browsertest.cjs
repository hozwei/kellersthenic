// Browserprüfung des Grundwegs auf dem Handy, alles über die Oberfläche: anmelden mit dem Einmalpasswort, eigenes Passwort, zweiter
// Faktor, Einstieg (Ziel, Ort mit den Geräten aus dem Bestand, Erfahrung) bis zum ersten Vorschlag; Geräte unter „Mehr“, Übungsliste mit
// Filter „Muskel“; Übungsseite mit eingebetteter 3D-Ansicht: richtige Übung und richtiger Griff, ohne Kopf der Ansicht, ein anderer Griff,
// Beispiel einer Grundübung. Misst Ladezeiten (Chromium mit gedrosseltem Netz). CSP-Verstöße und Fehler der Seite.
// Aufruf: ENGINE=webkit node browsertest.cjs http://127.0.0.1:18080 <ordner oder ergebnis.json> [mbit=1.6] [ms=150]   (frischer Server
// mit Modell-Paket und dem ersten Admin chef / Start-Passwort-1; ohne ENGINE Chromium, GPU=1 mit Grafikkarte)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle, merken, code } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = 'browsertest-erg', mbit = '1.6', ms = '150'] = process.argv.slice(2)
const aus = ziel.endsWith('.json') ? path.dirname(ziel) : ziel; fs.mkdirSync(aus, { recursive: true })
const erg = { engine, netz: engine === 'chromium' ? { mbit: +mbit, ms: +ms } : 'ungedrosselt', zeiten: {}, pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }
const zeit = (was, t0) => { erg.zeiten[was] = +((Date.now() - t0) / 1e3).toFixed(1); console.log('--', was, erg.zeiten[was], 's') }

;(async () => {
  const browser = await pw[engine].launch(engine === 'chromium' && process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  let bildLaeuft = false // Für ein Bild setzt Playwright kurz ein eigenes Stilelement ein, das WebKit als Verstoß meldet
  const geraet = async (mehr = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', ...mehr })
    const page = await ctx.newPage(); page.setDefaultTimeout(20000)
    page.on('pageerror', e => erg.fehler.push(e.message))
    page.on('console', m => { const t = m.text(); if (/Content.Security.Policy|Refused to/i.test(t) ? !bildLaeuft : m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(t)) erg.fehler.push('Konsole: ' + t.slice(0, 300)) })
    return { ctx, page }
  }
  let { ctx, page } = await geraet()
  const bild = async (n) => { bildLaeuft = true; await page.screenshot({ path: `${aus}/grundweg-${n}.png` }); bildLaeuft = false }
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  const weiter = () => page.click('.daumen .hauptknopf')
  const waehlen = (name, wert) => page.click(`label:has(input[name="${name}"][value="${wert}"])`)
  const titel = () => page.innerText('main h1')
  try {
    // Anmelden und die beiden Pflichtseiten
    await page.goto(basis); await page.waitForSelector('#anmelden'); await bild('anmelden')
    await page.fill('input[autocomplete=username]', 'chef'); await page.fill('input[autocomplete=current-password]', 'Start-Passwort-1'); await weiter()
    await page.waitForSelector('#passwort')
    const felder = page.locator('#passwort input[type=password]')
    pruefe('Nach dem Einmalpasswort fragt die Pflichtseite nur nach dem neuen', await felder.count() === 2, await page.innerText('main'))
    for (const i of [0, 1]) await felder.nth(i).fill('Browser-Test-Passwort-9')
    await weiter()
    merken('chef', await page.innerText('.schluessel'))
    await page.fill('input[autocomplete=one-time-code]', await code('chef')); await weiter()
    await page.waitForSelector('.codes li')
    pruefe('Zweiter Faktor eingerichtet, zehn Wiederherstellungscodes', await page.locator('.codes li').count() === 10)

    // Der Bestand kommt von einem Admin über die API: zwei Orte, drei Geräte
    const keller = (await api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    const garten = (await api('POST', '/orte', { name: 'Garten', art: 'draussen', katalog_ort: 'garten', reihenfolge: 1 })).id
    await api('POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln', hersteller: 'ATIVAFIT', link: 'https://example.org/kh' })
    await api('POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
    await api('POST', '/geraete', { ort_id: garten, typ: 'tolymp', name: 'TOLYMP Cross' })

    // Einstieg: drei Fragen, dann der erste Vorschlag
    await weiter(); await page.waitForSelector('input[name=ziel]', { state: 'attached' })
    const ersteFrage = await titel(); await page.click('.daumen .hauptknopf', { force: true }); await page.waitForTimeout(200) // force: aria-disabled, Playwright wartete sonst
    pruefe('Einstieg: ohne Wahl sagt der Hauptknopf, was fehlt, und es geht nicht weiter', /^Erst /.test(await page.innerText('.daumen .hauptknopf')) && await titel() === ersteFrage, await page.innerText('.daumen'))
    await waehlen('ziel', 'kraft'); await bild('einstieg'); await weiter()
    await waehlen('ort', keller)
    const orte = await page.$$eval('label:has(input[name=ort])', l => l.map(x => [x.innerText.replace(/\s+/g, ' ').trim(), x.querySelector('input').checked]))
    pruefe('Einstieg: ein Tipp auf den Ort wählt alle seine Geräte', /^Keller .* alle 2 Geräte$/.test(orte[0][0]) && orte[0][1] && !orte[1][1], orte)
    await weiter(); await waehlen('erfahrung', 'etwas')
    let t0 = Date.now(); await weiter(); await page.waitForSelector('[data-vorschlag]'); zeit('Erster Vorschlag', t0)
    const vorschlag = await page.$$eval('[data-vorschlag] [data-uebung]', l => l.map(x => x.dataset.uebung))
    const moeglich = new Set((await api('GET', '/katalog/uebungen?status=verfuegbar')).uebungen.map(u => u.id))
    pruefe('Erster Vorschlag nur mit gewählten Geräten', vorschlag.length > 1 && vorschlag.every(id => moeglich.has(id)), vorschlag)
    await bild('vorschlag')

    // Geräte und Übungsliste
    await page.click('.fussleiste a[href="#mehr"]')
    const zahl = (ort) => page.waitForSelector(`main a[href="#geraete/${ort}"] .angabe`).then(e => e.innerText())
    pruefe('„Mehr“ nennt die gewählten Geräte je Ort', await zahl(keller) === '2 von 2' && await zahl(garten) === '0 von 1', [await zahl(keller), await zahl(garten)])
    t0 = Date.now(); await page.click('.fussleiste a[href="#uebungen"]'); await page.waitForSelector('li.uebung-zeile'); zeit('Übungsliste', t0)
    const anzahl = async () => +(await page.innerText('main h2.kapitel')).replace(/\D/g, ''), alle = await anzahl()
    await page.click('[data-filter]'); await page.click('dialog[open] summary'); await page.selectOption('select[name=muskel]', 'latissimus')
    const knopf = await page.innerText('.blatt-fuss .hauptknopf'); await page.click('.blatt-fuss .hauptknopf'); await page.waitForSelector('[data-gesetzt=muskel]')
    const mitLat = (await api('GET', '/katalog/uebungen?status=verfuegbar&muskel=latissimus')).uebungen, haupt = new Set(mitLat.filter(u => u.muskeln_primaer.includes('latissimus')).map(u => u.id))
    const gezeigt = await page.$$eval('li.uebung-zeile', l => l.slice(0, 20).map(x => x.dataset.uebung))
    pruefe('Filter „Muskel“: so viele wie auf dem Server, zuerst die mit ihm als Hauptmuskel', mitLat.length < alle && knopf === `${mitLat.length} Übungen zeigen` && await anzahl() === mitLat.length && gezeigt.every(id => haupt.has(id)), [alle, mitLat.length, knopf, await anzahl(), gezeigt.filter(id => !haupt.has(id))])
    await bild('liste')

    // Übungsseite mit 3D-Ansicht, wie beim ersten Aufruf auf einem neuen Gerät: ohne Service Worker, dessen Abrufe Chromium nicht drosselt
    ;({ ctx, page } = await geraet({ serviceWorkers: 'block', storageState: await ctx.storageState() })); page.setDefaultTimeout(120000)
    if (engine === 'chromium') {
      const cdp = await ctx.newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: +ms, downloadThroughput: mbit * 125000, uploadThroughput: mbit * 125000 / 2 })
    }
    t0 = Date.now(); await page.goto(basis); await page.waitForSelector('main h1'); zeit('App öffnen', t0)
    const ansicht = async (id, modell) => {
      const von = Date.now(); await page.goto(basis + '/#uebung/' + id); await page.waitForSelector(`[data-uebung-seite="${id}"]`)
      const f = await (await page.waitForSelector('iframe', { timeout: 120000 })).contentFrame()
      await f.waitForFunction(m => document.querySelector('canvas')?.dataset.modell === m && !document.querySelector('#zeit').disabled, modell, { timeout: 300000, polling: 100 })
      zeit(`3D ${id} (${modell})`, von)
      return f
    }
    const latzug = await ansicht('UEB-000296', 'latzug_maennlich')
    const wahl = await latzug.evaluate(() => [document.querySelector('#uebungwahl')?.value, document.querySelector('[data-griff][aria-pressed=true]')?.dataset.griff, getComputedStyle(document.querySelector('header')).display])
    pruefe('Latzug mittel: richtige Übung, richtiger Griff, ohne Kopf der Ansicht', String(wahl) === 'familie:latzug,mittel,none', wahl)
    erg.grafik = await latzug.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g?.getExtension('WEBGL_debug_renderer_info'); return g && g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) })
    await bild('latzug')
    await ansicht('UEB-000295', 'latzug_eng_maennlich')
    pruefe('Latzug eng: Titel und Griff passen zusammen', /eng/.test(await titel()) && await page.frameLocator('iframe').locator('[data-griff=eng]').getAttribute('aria-pressed') === 'true', await titel())
    const beispiel = (await api('GET', '/katalog/uebungen?status=alle&q=Bizepscurl')).uebungen.find(u => u.animation?.id === 'kh_curl' && !u.animation.genau)
    await ansicht(beispiel.id, 'kh_curl_maennlich')
    pruefe('Beispiel aus derselben Grundübung, mit Hinweis', /Beispiel aus derselben Grundübung/.test(await page.innerText('.drei')), [beispiel.id, await page.innerText('.drei')])
    await bild('beispiel')
  } catch (e) {
    erg.fehler.push('Abbruch: ' + (e.stack || String(e)).slice(0, 900)); bildLaeuft = true
    console.log('Stelle', JSON.stringify(await page.evaluate(() => [location.hash, (document.querySelector('dialog[open]') || document.querySelector('main'))?.innerText.slice(0, 400)]).catch(() => null)))
    await page.screenshot({ path: `${aus}/abbruch.png`, timeout: 10000 }).catch(() => {})
  }
  await browser.close()
  fs.writeFileSync(path.join(aus, 'browsertest.json'), JSON.stringify(erg, null, 1))
  const ab = erg.pruefungen.filter(p => !p.ok).length
  console.log('Prüfungen', erg.pruefungen.length, 'Abweichungen', ab, 'Fehler', erg.fehler.length, erg.fehler.join('\n'))
  process.exit(ab || erg.fehler.length ? 1 : 0)
})()
