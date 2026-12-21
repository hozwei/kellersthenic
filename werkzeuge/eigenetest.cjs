// Browserprüfung der Etappe 5: eigene Übungen und Export. Anna legt eine eigene Übung an (eine zweite ohne Netz), reicht sie
// ein; der Admin lehnt sie mit Begründung ab, Anna sieht die Begründung und reicht neu ein; der Admin ändert den Namen und gibt
// frei. Der Admin findet sie in der Übungsliste, nutzt sie im freien Training, sieht „Mein Verlauf“ und Verlaufskurven der
// Messwerte (Hinweis beim Zeigen, Tabelle) und lädt CSV (ZIP) und PDF herunter.
// Aufruf wie coachtest.cjs (Playwright mit Chromium, Server lokal oder über ssh -R):  GPU=1 node eigenetest.cjs http://127.0.0.1:18080 <ergebnis.json>
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog haben.
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'eigenetest.json'] = process.argv.slice(2)
const erg = { gpu: !!process.env.GPU, schritte: [], csp: [], fehler: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const schritt = (s, t0, extra = {}) => { erg.schritte.push({ schritt: s, s: +((Date.now() - t0) / 1e3).toFixed(1), ...extra }); console.log(s, ((Date.now() - t0) / 1e3).toFixed(1) + ' s', JSON.stringify(extra)) }

;(async () => {
  const browser = await chromium.launch(process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const neuerKontext = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'allow', acceptDownloads: true })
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
      return r.status() === 204 ? null : r.json()
    }
    const api = huelle(apiRoh)
    const zu = async (h) => { await page.evaluate((x) => { location.hash = x }, '#' + h); await page.waitForFunction((x) => location.hash === x, '#' + h) }
    const abgeglichen = () => page.waitForFunction(() => document.querySelector('.abgleich')?.dataset.offen === '0', null, { timeout: 30000 })
    return { ctx, page, api, zu, abgeglichen }
  }
  const chef = await neuerKontext()
  const { page } = chef
  let annaSeite = null
  try {
    let t0 = Date.now()
    await chef.api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await chef.api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const keller = (await chef.api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    await chef.api('POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
    const neu = await chef.api('POST', '/benutzer', { name: 'anna', anzeigename: 'Anna' })
    const anna = await neuerKontext()
    annaSeite = anna.page
    await anna.api('POST', '/anmeldung', { name: 'anna', passwort: neu.passwort })
    await anna.api('POST', '/ich/passwort', { alt: neu.passwort, neu: 'Gruene-Wiese-Test-9' })
    for (const x of [chef, anna]) {
      await x.page.goto(basis + '/#geraete')
      await x.page.getByRole('button', { name: 'Alle hier wählen' }).first().click()
      await x.page.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 1)
    }
    schritt('Konten und Geräte', t0)

    // Anna legt eine eigene Übung an und reicht sie ein
    t0 = Date.now()
    const a = anna.page
    await anna.zu('uebungen')
    await a.click('a.eigene-link')
    await a.click('a:has-text("Neue eigene Übung")')
    await a.fill('label:has-text("Name") input', 'Handtuchrudern an der Tür')
    await a.selectOption('label:has-text("Stufe (1–5)") select', '2')
    await a.click('summary:has-text("Hauptmuskeln")')
    await a.locator('details.wahl').first().locator('label:has-text("Latissimus") input').check()
    await a.fill('label:has-text("Ausgangsposition") textarea', 'Handtuch um die Türklinke, Füße an der Tür.')
    await a.click('button:has-text("Phase hinzufügen")')
    await a.fill('.bloecke li >> nth=0 >> label:has-text("Phase") input', 'Ziehen')
    await a.fill('.bloecke li >> nth=0 >> label:has-text("Atmung") input', 'Ausatmen beim Ziehen')
    await a.click('button:has-text("Phase hinzufügen")')
    await a.fill('.bloecke li >> nth=1 >> label:has-text("Phase") input', 'Lösen')
    await a.screenshot({ path: bild('formular'), fullPage: true })
    await a.click('button:has-text("Zur Freigabe einreichen")')
    await a.waitForSelector('text=Eingereicht. Ein Admin prüft die Übung.')
    await anna.abgeglichen()
    schritt('Anna hat eingereicht', t0)

    // Ohne Netz: zweite eigene Übung, danach abgleichen
    t0 = Date.now()
    await anna.zu('eigene')
    await anna.ctx.setOffline(true)
    await a.click('a:has-text("Neue eigene Übung")')
    await a.fill('label:has-text("Name") input', 'Wandsitz am Türrahmen')
    await a.selectOption('label:has-text("Art der Übung") select', 'halten')
    await a.click('button.los:has-text("Speichern")')
    await a.waitForSelector('text=Gespeichert.')
    await anna.ctx.setOffline(false)
    await a.evaluate(() => dispatchEvent(new Event('online')))
    await anna.abgeglichen()
    schritt('ohne Netz angelegt, abgeglichen', t0)

    // Admin lehnt mit Begründung ab
    t0 = Date.now()
    await page.goto(basis + '/#pruefung')
    await page.waitForSelector('text=Handtuchrudern an der Tür')
    await page.click('a:has-text("Handtuchrudern an der Tür")')
    await page.waitForSelector('.pruefung')
    await page.click('.pruefung button:has-text("Ablehnen")')
    await page.waitForSelector('text=Eine Ablehnung braucht eine Begründung')
    await page.fill('label:has-text("Begründung") textarea', 'Bitte die Bewegung beim Lösen beschreiben.')
    await page.click('.pruefung button:has-text("Ablehnen")')
    await page.waitForSelector('text=Nichts in dieser Liste.')
    schritt('abgelehnt mit Begründung', t0)

    // Anna sieht die Begründung, ergänzt und reicht neu ein
    t0 = Date.now()
    await anna.zu('start'); await a.reload(); await anna.abgeglichen()
    await anna.zu('eigene')
    await a.waitForSelector('text=Abgelehnt: Bitte die Bewegung beim Lösen beschreiben.')
    await a.click('a:has-text("Handtuchrudern an der Tür")')
    await a.click('a:has-text("Eigene Übung bearbeiten")')
    await a.fill('.bloecke li >> nth=1 >> label:has-text("Bewegung") input', 'Arme langsam strecken, Körper zurücklehnen')
    await a.click('button:has-text("Zur Freigabe einreichen")')
    await a.waitForSelector('text=Eingereicht. Ein Admin prüft die Übung.')
    await anna.abgeglichen()
    schritt('Anna hat neu eingereicht', t0)

    // Admin ändert den Namen und gibt frei; Protokoll
    t0 = Date.now()
    await page.reload()
    await page.click('a:has-text("Handtuchrudern an der Tür")')
    await page.waitForSelector('.pruefung')
    await page.fill('.pruefung label:has-text("Name") input', 'Rudern mit Handtuch')
    await page.screenshot({ path: bild('pruefung'), fullPage: true })
    await page.click('.pruefung button:has-text("Freigeben")')
    await page.waitForSelector('text=Nichts in dieser Liste.')
    await page.selectOption('label:has-text("Zeigen") select', 'freigegeben')
    await page.click('a:has-text("Rudern mit Handtuch")')
    await page.click('summary:has-text("Protokoll (2)")')
    erg.protokoll = await page.locator('.pruefung details ul').innerText()
    schritt('freigegeben mit Änderung', t0, { protokoll: erg.protokoll })

    // Admin findet sie in der Übungsliste und nutzt sie im Training
    t0 = Date.now()
    await page.goto(basis + '/#uebungen')
    await page.fill('input[type=search]', 'Rudern mit')
    await page.waitForSelector('li.uebung:has-text("Rudern mit Handtuch") >> text=Eigene Übung')
    await page.click('li.uebung a:has-text("Rudern mit Handtuch")')
    await page.waitForSelector('text=ohne Animation')
    await page.waitForSelector('text=Ausatmen beim Ziehen')
    await page.screenshot({ path: bild('ansicht'), fullPage: true })
    await chef.zu('training')
    await page.click('button:has-text("Freies Training starten")')
    await page.waitForSelector('text=Übung hinzufügen')
    await page.click('button:has-text("Übung hinzufügen")')
    await page.fill('.waehlen input[type=search]', 'Rudern mit')
    await page.click('.waehlen button:has-text("Rudern mit Handtuch")')
    await page.waitForSelector('.einheit-uebung:has-text("Rudern mit Handtuch")')
    await page.click('.einheit-uebung button:has-text("+ Satz")')
    await page.locator('.einheit-uebung').getByRole('button', { name: 'Erledigt' }).click()
    await page.click('button:has-text("Einheit beenden")')
    await chef.abgeglichen()
    const d = await chef.api('GET', '/benutzer/' + (await chef.api('GET', '/ich')).id + '/daten')
    erg.server = { eigene_im_training: d.einheit_uebung.filter(u => u.daten.uebung_quelle === 'eigene').length, saetze: d.satz.length }
    if (!erg.server.eigene_im_training) throw Error('eigene Übung nicht im Training: ' + JSON.stringify(erg.server))
    schritt('im freien Training genutzt', t0, erg.server)

    // Verlaufskurve der Messwerte (zwei Werte), Hinweis beim Zeigen, Tabelle
    t0 = Date.now()
    await chef.zu('profil')
    await page.check('input[data-messgruppe=gewicht]') // Körperdaten sind ab Werk verborgen (Paket E2)
    for (const [w, tag] of [['74,5', '2026-11-01'], ['73,2', '2026-12-01']]) {
      await page.fill('label:has-text("Wert") input', w)
      await page.fill('label:has-text("Tag") input[type=date]', tag)
      await page.click('button:has-text("Eintragen")')
      await page.waitForSelector(`li.zeile:has-text("${w} kg")`)
    }
    await page.waitForSelector('.kurve svg polyline')
    const svg = page.locator('.kurve svg').first()
    const box = await svg.boundingBox()
    await svg.tap({ position: { x: box.width * 0.9, y: box.height / 2 } }) // Handy: Tippen zeigt den Hinweis
    await page.waitForSelector('.kurve-hinweis')
    erg.hinweis = await page.locator('.kurve-hinweis').innerText()
    await page.locator('.kurve').first().screenshot({ path: bild('kurve') })
    await page.click('summary:has-text("Als Tabelle")')
    schritt('Messwertkurve', t0, { hinweis: erg.hinweis })

    // Auswertung und Export
    t0 = Date.now()
    await chef.zu('auswertung')
    await page.waitForSelector('.kachel')
    await page.click('label:has-text("Körperdaten zeigen") input')
    await page.waitForSelector('.kurve')
    await page.screenshot({ path: bild('auswertung'), fullPage: true })
    const laden = async (text) => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`a:has-text("${text}")`)])
      const pfad = ausgabe.replace(/\.json$/, '-' + dl.suggestedFilename())
      await dl.saveAs(pfad)
      return { name: dl.suggestedFilename(), kopf: fs.readFileSync(pfad).subarray(0, 5).toString('latin1'), groesse: fs.statSync(pfad).size }
    }
    erg.csv = await laden('CSV herunterladen')
    erg.pdf = await laden('PDF-Bericht herunterladen')
    if (!erg.csv.kopf.startsWith('PK') || !erg.pdf.kopf.startsWith('%PDF')) throw Error('Export: ' + JSON.stringify([erg.csv, erg.pdf]))
    await page.selectOption('label:has-text("Person") select', 'alle')
    erg.csv_alle = await laden('CSV herunterladen')
    schritt('Export', t0, { csv: erg.csv, pdf: erg.pdf, alle: erg.csv_alle })

    // Desktop: Auswertung breit
    await page.setViewportSize({ width: 1280, height: 900 })
    await chef.zu('eigene')
    await page.screenshot({ path: bild('eigene-breit'), fullPage: true })
    erg.ok = !erg.csp.length && !erg.fehler.length
  } catch (e) {
    erg.abbruch = String(e).slice(0, 500)
    for (const [n, p] of [['chef', page], ['anna', annaSeite]].filter(x => x[1])) {
      erg['stelle_' + n] = await p.evaluate(() => ({ hash: location.hash, text: document.querySelector('main')?.innerText.slice(0, 400) })).catch(() => null)
      await p.screenshot({ path: bild('fehler-' + n), fullPage: true }).catch(() => {})
    }
  }
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(JSON.stringify({ ok: erg.ok, abbruch: erg.abbruch, stelle: erg.stelle_chef, anna: erg.stelle_anna, csp: erg.csp.length, fehler: erg.fehler, konsole: erg.konsole.slice(0, 5) }))
  await browser.close()
})()
