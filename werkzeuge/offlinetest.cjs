// Browserprüfung „Training ohne Netz“: eigene Einheit anlegen und starten, ihre Anleitungen und Animationen kommen dabei von selbst
// aufs Gerät; dann ohne Netz neu laden (die App startet aus dem Service Worker mitten in der Einheit), Anleitung mit Atmung und
// 3D-Ansicht, Sätze, „Noch ein Satz“, Antworten, Messwert und Ende eintragen; wieder online gehen und abgleichen; ein zweites Gerät
// sieht die Einheit. Dazu: Ausgangskorb und seine Anzeige, „Neue Fassung ist da“ erst nach der Einheit, CSP, Fehler der Seite.
// Aufruf: [ENGINE=webkit] [GPU=1] node offlinetest.cjs http://127.0.0.1:18080 <ergebnis.json oder Ordner>
//   Playwright aus einem node_modules oder KS_PLAYWRIGHT=<Pfad>; GPU=1 nur mit Chromium auf einem Rechner mit Grafikkarte.
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog samt Modell-Paket haben.
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const engine = process.env.ENGINE || 'chromium'
const [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = /\.json$/.test(ziel) ? ziel : path.join(ziel, 'offlinetest.json')
const LATZUG = 'UEB-000296', FRONTHEBEN = 'UEB-000429'
const erg = { engine, gpu: !!process.env.GPU, schritte: [], csp: [], fehler: [], konsole: [] }
/** So meldet der Browser gescheiterte Anfragen; ohne Netz gehören sie dazu (die 3D-Ansicht holt z. B. die anderen Griffe vorab, der Service
 * Worker sucht nach einer neuen Fassung), sonst nicht. */
const GESCHEITERT = /Failed to load resource|respondWith received an error|Fetch API cannot load|error occurred when fetching the script/
let netzWeg = false // „Context is stopped“: WebKit zu einem Cache-Zugriff, der beim Neuladen noch lief
const pruefe = (b, text) => { if (!b) throw Error('Prüfung fehlgeschlagen: ' + text) }
let knipst = 0, t0 = Date.now()
const schritt = (s, extra = {}) => { const n = +((Date.now() - t0) / 1e3).toFixed(1); erg.schritte.push({ schritt: s, s: n, ...extra }); console.log('✓', s, n + ' s', JSON.stringify(extra)); t0 = Date.now() }
/** Wartet, bis fn etwas Wahres liefert (Server oder Gerät). */
const bis = async (fn, was, ms = 30000) => {
  for (const ende = Date.now() + ms; ;) {
    const x = await fn()
    if (x) return x
    if (Date.now() > ende) throw Error('Zeit abgelaufen: ' + was)
    await new Promise(r => setTimeout(r, 200))
  }
}

;(async () => {
  const browser = await pw[engine].launch(engine === 'chromium' && process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const neuesGeraet = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'dark', serviceWorkers: 'allow' })
    const page = await ctx.newPage()
    page.on('console', m => {
      const t = m.text()
      if (/Content.Security.Policy|Refused to/i.test(t)) { if (!(knipst && /apply a stylesheet/.test(t))) erg.csp.push(t.slice(0, 300)) } // in WebKit legt Playwright je Bild ein leeres <style> an
      else if (m.type() === 'error' && !(netzWeg && GESCHEITERT.test(t)) && !/Context is stopped/.test(t)) erg.konsole.push(t.slice(0, 200))
    })
    page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
    return { ctx, page }
  }
  const { ctx, page } = await neuesGeraet()
  const api = huelle(async (c, methode, pfad, daten) => {
    const r = await c.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  const bild = async (n, p = page) => { knipst++; try { await p.screenshot({ path: ausgabe.replace(/\.json$/, '-' + n + '.png') }) } finally { knipst-- } }
  /** Sichtbarer Text in einer Zeile, geschützte Leerzeichen als gewöhnliche. */
  const text = async (sel, p = page) => (await p.locator(sel).innerText()).replace(/\s+/g, ' ')
  const zu = (hash) => page.evaluate(h => { location.hash = h }, hash)
  const blattZu = async () => { await page.locator('dialog[open] .blatt-kopf button').click(); await page.waitForFunction(() => !document.querySelector('dialog[open]')) }
  const stufe = (s) => page.waitForSelector(`[data-stufe=${s}]`)
  // Nach jedem Schritt nimmt die Einheit 600 ms lang keinen Tipp an (Schutz vor dem Doppeltipp).
  const tipp = async (sel, danach) => { await page.waitForTimeout(650); await page.locator(sel).click(); if (danach) await stufe(danach) }
  /** Was auf dem Gerät noch fehlt, um diese Übungen ohne Netz zu zeigen: Textblöcke, dazu mit Animation die Dateien der 3D-Ansicht. */
  const fehltAmGeraet = (ids) => page.evaluate(async (ids) => {
    const db = await new Promise((ok, f) => { const r = indexedDB.open('kellersthenic-' + JSON.parse(localStorage.getItem('ks.ich')).id); r.onsuccess = () => ok(r.result); r.onerror = () => f(r.error) })
    const meta = (k) => new Promise((ok, f) => { const r = db.transaction('meta').objectStore('meta').get(k); r.onsuccess = () => ok(r.result?.w); r.onerror = () => f(r.error) })
    const [ix, u] = [await meta('offline'), await meta('uebersicht')]
    db.close()
    const zeilen = ids.map(id => u.uebungen.find(x => x.id === id)), anim = zeilen.map(z => z.animation?.id).filter(Boolean)
    const urls = new Set([...zeilen.map(z => '/api/v1/offline/katalog/' + u.bloecke[z.block]), ...(anim.length ? ix.dreid.kern : []), ...anim.flatMap(a => ix.dreid.animationen[a])])
    const da = await Promise.all([...urls].map(x => caches.match(x)))
    return { von: urls.size, animationen: anim.length, fehlt: [...urls].filter((_, i) => !da[i]) }
  }, ids)
  /** 3D-Ansicht im Rahmen: Modell geladen und bedienbar, Rahmen auf die Höhe des Inhalts gestellt. */
  const dreiFertig = async (sel) => {
    const frame = await (await page.waitForSelector(sel)).contentFrame()
    await frame.waitForFunction(() => { const c = document.querySelector('canvas'), z = document.querySelector('#zeit'); return c?.dataset.modell === 'latzug_maennlich' && z && !z.disabled }, null, { timeout: 120000, polling: 200 })
    await page.waitForSelector(sel + '.bereit')
  }
  /** Stellt ein Update nach: Der Service Worker hat eine Startseite mit anderem Dateinamen abgelegt und übernimmt die Seite. */
  const neueFassung = () => page.evaluate(async () => {
    for (const n of await caches.keys()) {
      const c = await caches.open(n), r = await c.match('/')
      if (!r) continue
      const h = new Headers(r.headers); h.delete('content-encoding'); h.delete('content-length')
      await c.put('/', new Response((await r.text()).replace('src="/app.', 'src="/%61pp.'), { headers: h }))
    }
    navigator.serviceWorker.dispatchEvent(new Event('controllerchange'))
  })
  try {
    await api(ctx, 'POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api(ctx, 'POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const keller = (await api(ctx, 'POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    await api(ctx, 'POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
    await api(ctx, 'POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })

    t0 = Date.now()
    await page.goto(basis + '/#geraete')
    await page.locator('[data-alle]').click()
    await bis(async () => (await api(ctx, 'GET', '/geraete')).orte[0].geraete.flatMap(g => g.funktionen).filter(f => f.gewaehlt).length >= 9, 'Geräteauswahl auf dem Server')
    await zu('#training')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    schritt('Geräte gewählt, Service Worker aktiv')

    // Eigene Einheit mit Latzug (mittlerer Griff, mit 3D) und Frontheben, dann starten: Was sie braucht, lädt von selbst.
    await page.locator('[data-vorlage-neu]').click()
    await page.locator('[data-name]').fill('Kellerrunde')
    for (const [suche, id] of [['Latzug sitzend', LATZUG], ['Frontheben', FRONTHEBEN]]) {
      await page.locator('[data-dazu]').click()
      await page.locator('dialog[open] input[type=search]').fill(suche)
      await page.locator(`[data-waehlen="${id}"]`).click()
      const pause = page.locator('dialog[open] label', { hasText: 'Pause (s)' }).locator('input') // nach der Wahl steht gleich ihr Umfang da
      await pause.fill('60'); await pause.press('Tab')
      await blattZu()
    }
    await page.locator('[data-sichern]').click()
    await page.locator('[data-pruefung]:not([data-pruefung=laeuft]) [data-block]').first().waitFor()
    await page.locator('[data-starten]').click()
    await stufe('satz')
    const einheit = page.url().split('#')[1]
    const da = await bis(async () => { const x = await fehltAmGeraet([LATZUG, FRONTHEBEN]); return !x.fehlt.length && x }, 'Anleitungen und Animation auf dem Gerät', 300000)
    pruefe(da.animationen === 2 && da.von > 5, 'Dateien der 3D-Ansicht gehören dazu: ' + JSON.stringify(da))
    await page.waitForFunction(() => document.documentElement.dataset.offen === '0')
    schritt('Einheit angelegt, gestartet und von selbst für offline geladen', { dateien: da.von })

    // Ohne Netz neu laden: Die App steht wieder mitten in der Einheit und sagt, dass kein Netz da ist.
    await ctx.setOffline(netzWeg = true)
    await page.reload()
    await stufe('satz')
    schritt('App ohne Netz gestartet')
    await page.locator('header .stand[title="Ohne Netz"]').waitFor()
    pruefe(await text('[data-stufe=satz] h1') === 'Latzug sitzend · MOST GRIP mittel', 'dieselbe Übung ist dran')

    // Anleitung über der Einheit, vom Gerät: Ablauf mit Atmung, 3D-Ansicht auf Tipp
    await page.locator('[data-anleitung]').click()
    await page.locator('dialog[open] .schritte small', { hasText: /^Atmung: \S/ }).first().waitFor()
    pruefe(/\S{3,}/.test(await text('dialog[open] [data-hinweis-dosis]')), 'Hinweis zur Dosierung unter „Im Satz“')
    await page.locator('dialog[open] [data-drei]').click()
    await dreiFertig('dialog[open] .drei iframe')
    await bild('anleitung-offline')
    schritt('Anleitung mit Atmung und 3D-Ansicht ohne Netz')
    await page.locator('dialog[open] a[href^="#uebung/"]').click()
    await page.waitForSelector(`[data-uebung-seite="${LATZUG}"]`)
    await dreiFertig('main .drei iframe')
    await bild('uebung-offline')
    await page.goBack()
    await stufe('satz')
    schritt('Übungsseite ohne Netz und zurück in die Einheit')

    // Zwei geplante Sätze, einer dazu, „Zu einfach“; bei der zweiten Übung nach einem Satz gleich „Erledigt“
    await page.locator('input[name=wdh]').fill('11')
    await tipp('[data-satz-ok]', 'pause')
    await bild('pause-offline')
    await tipp('[data-weiter]', 'satz')
    await tipp('[data-satz-ok]', 'antwort')
    await tipp('[data-noch-ein-satz]', 'pause')
    await tipp('[data-weiter]', 'satz')
    await tipp('[data-satz-ok]', 'antwort')
    await tipp('.antworten [data-antwort=zu_einfach]', 'satz')
    await tipp('[data-satz-ok]', 'pause')
    await tipp('.antworten-klein [data-antwort=erledigt]', 'fertig')

    // Messwert auf einer anderen Seite (Körperdaten sind ab Werk verborgen), über den Streifen zurück und beenden.
    // Dabei ist eine neue Fassung der App da: Das sagt sie erst, wenn keine Einheit mehr läuft.
    await neueFassung()
    await zu('#fortschritt/koerper')
    await page.locator('[data-messgruppe=gewicht]').click()
    await page.locator('[data-messwert-neu]').first().click()
    await page.locator('input[name=messwert]').fill('78,4')
    await page.locator('[data-messwert-sichern]').click()
    await page.locator('[data-messwert]', { hasText: '78,4 kg' }).waitFor()
    pruefe(await page.locator('[data-fassung]').count() === 0, '„Neue Fassung ist da“ nicht während der Einheit')
    await page.locator('.streifen-lauf').click()
    await tipp('.daumen [data-beenden]')
    await page.waitForSelector('[data-ende]')
    pruefe(await text('.vorab') === '2 Übungen und 4 Sätze bestätigt', 'Bilanz: ' + await text('.vorab'))
    await bild('ende-offline')
    await zu('#mehr')
    erg.offenOhneNetz = Number(await page.evaluate(() => document.documentElement.dataset.offen))
    const anzeige = await text('[data-abgleich-zeile] .angabe')
    pruefe(erg.offenOhneNetz > 0 && anzeige === `Ohne Netz · ${erg.offenOhneNetz} offen`, 'Anzeige unter „Mehr“: ' + anzeige)
    await page.locator('[data-fassung]').waitFor()
    schritt('Sätze, Antworten, Messwert und Ende ohne Netz', { offen: erg.offenOhneNetz })

    // Wieder online: Der Abgleich läuft von selbst an.
    await ctx.setOffline(false)
    await page.waitForFunction(() => document.documentElement.dataset.offen === '0' && document.documentElement.dataset.abgleich === 'aktuell', null, { timeout: 60000 })
    pruefe(await page.locator('header .stand').count() === 0, 'kein Zeichen „Ohne Netz“ mehr')
    netzWeg = false
    schritt('Abgleich nach Netz')
    await page.locator('[data-fassung]').click()
    await page.waitForFunction(() => !document.querySelector('[data-fassung]') && document.querySelector('[data-abgleich-zeile]'))
    schritt('Neue Fassung geladen')
    const alle = (await api(ctx, 'POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen.filter(a => !a.geloescht), daten = (t) => alle.filter(a => a.tabelle === t).map(a => a.daten)
    const s = erg.server = { einheit: daten('einheit').length, einheit_uebung: daten('einheit_uebung').length, satz: daten('satz').length, vorlage: daten('vorlage').length, beendet: !!daten('einheit')[0]?.beendet_am,
      wdh: daten('satz').map(x => x.wiederholungen).sort((a, b) => b - a), antworten: daten('rueckmeldung').map(x => x.wert).sort(), messwerte: daten('messwert').map(x => x.wert + ' ' + x.einheit) }
    pruefe(s.einheit === 1 && s.einheit_uebung === 2 && s.satz === 4 && s.vorlage === 1 && s.beendet && s.wdh[0] === 11 && s.antworten.join() === 'erledigt,zu_einfach' && s.messwerte.join() === '78.4 kg', 'Stand auf dem Server: ' + JSON.stringify(s))
    schritt('Alles auf dem Server', s)

    // Zweites Gerät sieht die Einheit
    const zwei = await neuesGeraet()
    await api(zwei.ctx, 'POST', '/anmeldung', { name: 'chef', passwort: 'Browser-Test-Passwort-9' })
    t0 = Date.now()
    await zwei.page.goto(basis + '/#training')
    await zwei.page.locator(`.tagebuch a[href="#${einheit}"]`, { hasText: '4 Sätze' }).click()
    await zwei.page.waitForSelector('[data-ende]')
    const zweites = await text('[data-ende] ~ .weiteres .route', zwei.page)
    pruefe(/\b11, /.test(zweites) && zweites.includes('Zu einfach') && zweites.includes('Erledigt'), 'Zweites Gerät: ' + zweites)
    await bild('zweites-geraet', zwei.page)
    schritt('Zweites Gerät', { zeigt: zweites })
  } catch (e) {
    erg.abbruch = String(e.stack || e).slice(0, 1500)
    console.log('FEHLER', erg.abbruch)
    await bild('fehler').catch(() => {})
  }
  erg.ok = !erg.abbruch && !erg.csp.length && !erg.fehler.length && !erg.konsole.length
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(erg.ok ? 'BESTANDEN' : 'NICHT BESTANDEN', JSON.stringify({ csp: erg.csp, fehler: erg.fehler, konsole: erg.konsole.slice(0, 10) }))
  await browser.close()
  process.exit(erg.ok ? 0 : 1)
})()
