// Browserprüfung Coach. Einstieg ohne Ziel (der Coach fragt danach), Vorschlag mit Netz („Warum diese Einheit?“, „Andere Einheit“,
// „Kenne ich schon“), als Einheit mit Quelle „coach“ starten und vorab laden; ohne Netz neu laden, erfassen, beenden und auf dem
// Gerät weiterplanen; wieder online abgleichen. „Heute gebouldert“ zieht den Vorschlag zurück (umkehrbar) und hält den Tag frei;
// Grundtest am Bouldertag nur auf ausdrückliche Anfrage, mit gesperrter Aufgabe und Seitenvergleich.
// Aufruf: [ENGINE=webkit] node coachtest.cjs http://127.0.0.1:18080 <ergebnis.json oder Ordner>
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog samt Modell-Paket haben.
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const engine = process.env.ENGINE || 'chromium'
const [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = ziel.endsWith('.json') ? ziel : path.join(ziel, 'coachtest.json')
const erg = { engine, schritte: [], pruefungen: [], csp: [], fehler: [], konsole: [] }
let t0 = Date.now()
const schritt = (name, mehr = {}) => { const s = +((Date.now() - t0) / 1e3).toFixed(1); erg.schritte.push({ schritt: name, s, ...mehr }); console.log('--', name, s + ' s', JSON.stringify(mehr)); t0 = Date.now() }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'OK  ' : 'FEHL', name, ok || wert === undefined ? '' : JSON.stringify(wert)) }
// Von 0 bis 4 Uhr meint „Heute gebouldert“ den Abend davor: nachts deshalb in einer Zeitzone prüfen, in der es Tag ist
const utc = new Date().getUTCHours(), ZONE = utc >= 3 && utc < 21 ? 'Europe/Berlin' : 'Asia/Tokyo'

;(async () => {
  const browser = await pw[engine].launch(engine === 'chromium' && process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.SKALA || 1), isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: ZONE, colorScheme: 'dark' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  // In WebKit legt Playwright für ein Bild selbst ein Style-Element an; die CSP weist es ab, das ist kein Fehler der App
  let foto = false, nr = 0
  const bild = async (name) => { foto = true; await page.screenshot({ path: ausgabe.replace(/\.json$/, `-${++nr}-${name}.png`) }); foto = false }
  page.on('console', m => { const t = m.text(); if (/Content.Security.Policy|Refused to/i.test(t)) { if (!foto) erg.csp.push(t.slice(0, 300)) } else if (m.type() === 'error') erg.konsole.push(t.slice(0, 200)) })
  page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
  page.on('crash', () => erg.fehler.push('Seite abgestürzt'))
  page.on('dialog', d => { erg.fehler.push('Dialog des Browsers: ' + d.message()); d.dismiss() })
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  const zu = (h) => page.evaluate((x) => { location.hash = x }, '#' + h)
  const da = (sel, optionen) => page.locator(sel, optionen).first().waitFor()
  const text = (sel) => page.locator(sel).first().innerText()
  const haupt = page.locator('.daumen .hauptknopf')
  const blatt = page.locator('dialog[open]')
  const plan = () => page.locator('[data-vorschlag] [data-uebung]').evaluateAll(l => l.map(e => e.dataset.uebung))
  const meldung = (t) => da('.streifen', { hasText: t })
  /** Tippt, bis die Folge eintritt: Die Einheit übergeht Tipps kurz nach einem Wechsel (Schutz vor dem Doppeltipp). */
  const tippen = async (sel, folge) => {
    for (let i = 0; i < 12; i++) {
      await page.locator(sel).first().click()
      if (await page.locator(folge).first().waitFor({ timeout: 700 }).then(() => true, () => false)) return
    }
    throw Error(`Tipp ohne Folge: ${sel} → ${folge}`)
  }
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const ich = await api('GET', '/ich')
    const keller = (await api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    await api('POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
    await api('POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
    const daten = () => api('GET', `/benutzer/${ich.id}/daten`)
    /** Wartet, bis die Daten auf dem Server die Bedingung erfüllen (alles übertragen); sonst der letzte Stand. */
    const server = async (gilt) => { for (let i = 0; ; i++) { const d = await daten(); if (gilt(d) || i > 100) return d; await page.waitForTimeout(200) } }
    t0 = Date.now()

    // Einstieg ohne Ziel: danach fragt der Coach nach dem Ziel, statt etwas vorzuschlagen
    await page.goto(basis + '/')
    await da('h1', { hasText: 'Was möchtest du zuerst erreichen?' })
    pruefe('Einstieg: der Hauptknopf sagt, was fehlt', await haupt.innerText() === 'Erst ein Ziel wählen' && await haupt.getAttribute('aria-disabled') === 'true')
    await page.click('a:has-text("Überspringen")')
    await page.locator('.zeilenwahl label', { hasText: 'Keller' }).click()
    await haupt.click()
    await page.locator('.zeilenwahl label', { hasText: 'Etwas Erfahrung' }).click()
    await page.locator('.zeilenwahl label', { hasText: 'Ich bouldere auch' }).click()
    await haupt.click()
    await da('[data-art="ZIEL_ERFRAGEN"]')
    pruefe('Einstieg: alle Funktionen der Geräte gewählt', (await api('GET', '/geraete')).orte[0].geraete.flatMap(g => g.funktionen).filter(f => f.gewaehlt).length >= 9)
    await page.locator('.zeilenwahl label', { hasText: 'Kraft aufbauen' }).click()
    await haupt.click()
    await da('[data-vorschlag]')
    // Neu laden: Der Service Worker übernimmt die Seite, der offene Vorschlag steht wieder da
    const erster = await plan()
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await da('[data-vorschlag]')
    pruefe('Der Vorschlag steht nach dem Neuladen wieder da', String(await plan()) === String(erster), [erster, await plan()])
    schritt('Einstieg ohne Ziel, Ziel erfragt', { uebungen: erster.length })

    // Vorschlag mit Netz, eigene Zeit, Gründe
    await page.click('a.eingabe-zeile')
    await page.locator('.schnellwahl label').last().click()
    await blatt.locator('input[name=minuten]').fill('25')
    await blatt.locator('.hauptknopf').click()
    pruefe('Eigene Zeit steht in der Bühne', (await text('.riesig')).replace(/\s+/g, '') === '25min', await text('.riesig'))
    await page.click('[data-vorschlagen]')
    await da('[data-vorschlag]')
    const mit25 = await plan(), dauer = parseInt((await text('h1.riesig')).replace(/\D+/, ''))
    pruefe('Vorschlag für 25 Minuten', mit25.length > 0 && dauer > 0 && dauer <= 25 && (await text('a.eingabe-zeile')).includes('25'), { dauer, mit25 })
    await page.click('[data-warum]')
    const warum = await blatt.innerText(), namen = await page.locator('[data-vorschlag] [data-uebung] h2').allInnerTexts()
    pruefe('„Warum diese Einheit?“ nennt Ziel und jede Übung', warum.includes('„Kraft aufbauen“') && namen.every(n => warum.includes(n)), warum.slice(0, 300))
    await bild('warum')
    await blatt.getByRole('button', { name: 'Schließen' }).click()
    schritt('Vorschlag mit Netz und Gründen', { dauer, uebungen: mit25.length })

    // „Andere Einheit“: keine Übung von eben. „Kenne ich schon“ ändert nur die Vorgabe dieser Übung und lässt sich zurücknehmen
    await page.click('[data-andere]')
    await page.waitForFunction((alt) => { const l = [...document.querySelectorAll('[data-vorschlag] [data-uebung]')].map(e => e.dataset.uebung); return l.length && String(l) !== alt }, String(mit25))
    const andere = await plan()
    pruefe('„Andere Einheit“ bringt andere Übungen', !andere.some(x => mit25.includes(x)), { mit25, andere })
    const neue = await page.locator('[data-kenne]').first().getAttribute('data-kenne')
    await page.click(`[data-kenne="${neue}"]`)
    await meldung('startet jetzt mit der normalen Vorgabe')
    pruefe('„Kenne ich schon“: dieselben Übungen', String(await plan()) === String(andere), { andere, jetzt: await plan() })
    pruefe('„Kenne ich schon“: die Übung ist bekannt', (await text(`[data-uebung="${neue}"] .kennung`).catch(() => '')) === 'bekannt')
    await bild('vorschlag')
    await page.click('.streifen button')
    await da(`[data-kenne="${neue}"]`)
    pruefe('„Kenne ich schon“ zurückgenommen', (await text(`[data-uebung="${neue}"] .kennung`)) === 'neu')
    schritt('Andere Einheit, Kenne ich schon')

    // Starten: Anleitungen und Bewegungen der Übungen kommen von selbst auf das Gerät
    const geplant = await plan(), ix = await api('GET', '/offline')
    const u = await (await ctx.request.get(basis + ix.katalog.uebersicht)).json(), zeilen = geplant.map(id => u.uebungen.find(x => x.id === id))
    const dateien = [...new Set(zeilen.flatMap(z => ['/api/v1/offline/katalog/' + u.bloecke[z.block], ...(z.animation ? ix.dreid.animationen[z.animation.id] || [] : [])]))]
    await page.click('[data-starten]')
    await da('[data-aufgewaermt], [data-stufe]')
    await page.waitForFunction(async (l) => { for (const x of l) if (!(await caches.match(x))) return false; return true }, dateien, { timeout: 120000 })
    await server(d => d.einheit.length === 1 && d.einheit_uebung.length === geplant.length)
    schritt('Einheit „coach“ gestartet und vorab geladen', { dateien: dateien.length })

    // Ohne Netz: neu laden, Anleitung lesen, ein Satz, Antwort, beenden
    await ctx.setOffline(true)
    await page.reload()
    await da('[data-aufgewaermt], [data-stufe]')
    pruefe('Neu geladen: gleich beim Aufwärmen, ohne Sprung vom ersten Satz', await page.locator('[data-aufgewaermt]').count() === 1)
    await da('.kopf-rechts a.stand[aria-label^="Ohne Netz"]')
    await tippen('[data-aufgewaermt]', '[data-stufe="satz"]')
    await page.click('[data-anleitung]')
    await blatt.locator('ol.schritte li').first().waitFor()
    await bild('anleitung-ohne-netz')
    await blatt.getByRole('button', { name: 'Schließen' }).click()
    await tippen(await page.locator('[data-ohne-uhr]').count() ? '[data-ohne-uhr]' : '[data-satz-ok]', '[data-aendern], [data-stufe="antwort"]')
    await tippen('[data-antwort="erledigt"]', geplant.length > 1 ? '[data-stufe="satz"]' : '[data-stufe="fertig"]')
    await tippen('[data-beenden]', '[data-ende]')
    pruefe('Ohne Netz beendet: Bilanz stimmt', (await text('.vorab')).replace(/\s+/g, ' ').startsWith('1 Übung und 1 Satz'), await text('.vorab'))
    await bild('ende-ohne-netz')
    schritt('ohne Netz erfasst und beendet')

    // Ohne Netz: weiterer Vorschlag auf dem Gerät (derselbe Code wie im Server)
    await zu('start')
    await page.locator('.schnellwahl label', { hasText: /^20$/ }).click()
    await page.click('[data-vorschlagen]')
    await da('[data-vorschlag], [data-art]')
    const ohneNetz = await page.locator('[data-vorschlag]').count() ? 'VORSCHLAG' : await page.locator('[data-art]').getAttribute('data-art')
    pruefe('Vorschlag ohne Netz auf dem Gerät', ohneNetz === 'VORSCHLAG', ohneNetz)
    schritt('Vorschlag ohne Netz')

    // Wieder online: alles kommt auf dem Server an
    await ctx.setOffline(false)
    const d = await server(x => x.rueckmeldung.length && x.entscheidung.some(e => e.daten.daten.offline) && x.einheit[0]?.daten.beendet_am)
    const stand = { entscheidungen: d.entscheidung.length, coach: d.einheit.filter(e => e.daten.quelle === 'coach').length, gestartet: d.entscheidung.filter(e => e.daten.einheit_id).length,
      ohne_netz: d.entscheidung.filter(e => e.daten.daten.offline).length, saetze: d.satz.length, antworten: d.rueckmeldung.map(r => r.daten.wert), ziele: d.ziel.length }
    pruefe('Abgleich vollständig', JSON.stringify(stand) === JSON.stringify({ entscheidungen: 2, coach: 1, gestartet: 1, ohne_netz: 1, saetze: 1, antworten: ['erledigt'], ziele: 1 }), stand)
    await page.locator('.kopf-rechts a.stand').waitFor({ state: 'detached' })
    schritt('abgeglichen', stand)

    // „Heute gebouldert“: der offene Vorschlag geht zurück; Rückgängig holt beides zurück; danach hält der Coach den Tag frei
    const offen = await plan()
    await page.click('a.eingabe-zeile')
    await page.click('[data-gebouldert="nein"]')
    await meldung('Bouldern für heute erfasst. Ein offener Vorschlag für heute ist zurückgezogen.')
    await da('[data-gebouldert="ja"]')
    await page.click('.streifen button')
    await da('[data-gebouldert="nein"]')
    await zu('start')
    await da('[data-vorschlag]')
    pruefe('Rückgängig: der Vorschlag ist wieder da', String(await plan()) === String(offen), [offen, await plan()])
    await page.click('a.eingabe-zeile')
    await page.click('[data-gebouldert="nein"]')
    await da('[data-gebouldert="ja"]')
    await page.click('[data-vorschlagen]')
    await da('[data-art="BOULDERFREIHALTEN"]')
    await bild('bouldertag')
    schritt('Heute gebouldert, Tag frei')

    // Grundtest am Bouldertag: erst auf ausdrückliche Anfrage, Wandliegestütze bleiben gesperrt
    await zu('test')
    await page.click('[data-test-start]')
    await page.click('[data-befinden="bereit"]')
    await da('[data-test-stufe="gesperrt"]')
    await page.click('[data-trotzdem]')
    await da('[data-test-stufe="hilfsmittel"]')
    await page.click('[data-weiter]')
    await page.fill('input[name=links]', '6')
    await page.fill('input[name=rechts]', '8')
    await page.click('[data-weiter]')
    await da('[data-test-stufe="wandliegestuetz"] .buehne-text', { hasText: 'Am Bouldertag und am Tag davor bleiben Finger, Zug und Schultern frei.' })
    pruefe('Wandliegestütze ohne Eingabe', !(await page.locator('main input').count()))
    await page.click('[data-weiter]')
    await page.click('[data-nicht-geschafft]')
    await blatt.locator('label', { hasText: 'Ausgelassen' }).click()
    await blatt.locator('[data-stand-ok]').click()
    await da('[data-ergebnis="knie_wand"]', { hasText: 'Heute lagen 2 cm zwischen beiden Seiten.' })
    await bild('test')
    const t = (await server(x => x.test_ergebnis.length >= 3)).test_ergebnis.map(x => [x.daten.test, x.daten.seite, x.daten.wert, x.daten.status].join(' ')).sort()
    pruefe('Test auf dem Server', String(t) === 'aufstehen_30s   ausgelassen,knie_wand links 6 abgeschlossen,knie_wand rechts 8 abgeschlossen', t)
    schritt('Grundtest am Bouldertag')
  } catch (e) {
    erg.abbruch = String(e).slice(0, 600)
    erg.stelle = await page.evaluate(() => ({ hash: location.hash, text: document.querySelector('dialog[open], main')?.innerText.slice(0, 400) })).catch(() => null)
    await bild('abbruch').catch(() => {})
  }
  erg.ok = !erg.abbruch && !erg.csp.length && !erg.fehler.length && erg.pruefungen.every(p => p.ok)
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(erg.ok ? 'BESTANDEN' : 'NICHT BESTANDEN', JSON.stringify({ abbruch: erg.abbruch, stelle: erg.stelle, csp: erg.csp, fehler: erg.fehler, konsole: erg.konsole.slice(0, 5) }))
  await browser.close()
  process.exit(erg.ok ? 0 : 1)
})()
