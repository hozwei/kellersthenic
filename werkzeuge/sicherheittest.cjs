// Browserprüfung Konto und Sicherheit (Audit, Etappe 7): Konto anlegen mit Einmalpasswort (genau einmal zu sehen), Pflichtseiten für
// Passwort (mit „Abmelden“) und zweiten Faktor (QR-Code, zehn Wiederherstellungscodes), Anmeldung mit Code und mit
// Wiederherstellungscode, Konto (angemeldete Geräte einzeln und alle anderen abmelden, neue Codes, zweiten Faktor neu einrichten,
// Passwort ändern beendet alle anderen Sitzungen), „Überall abmelden“, „Zweiten Faktor zurücksetzen“ und Löschen durch einen Admin; nach
// jedem Abmelden sind die Daten auf dem Gerät gelöscht. API-Antworten mit no-store. Keine Meldung der CSP, keine Fehler, kein Dialog des Browsers.
// Aufruf: node sicherheittest.cjs http://127.0.0.1:18080 <ordner>/sicherheittest.json   (frischer Server mit dem ersten Admin
// chef / Start-Passwort-1; ohne Grafikkarte; ENGINE=webkit für die Engine des iPhones)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle, code, merken } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = ziel.endsWith('.json') ? ziel : path.join(ziel, 'sicherheittest.json')
fs.mkdirSync(path.dirname(ausgabe), { recursive: true })
const erg = { engine, schritte: [], csp: [], fehler: [], konsole: [] }
const schritt = (s) => { erg.schritte.push(s); console.log('✓', s) }
const pruefen = (b, text) => { if (!b) throw Error('Prüfung fehlgeschlagen: ' + text) }
const ERSTES = 'Wolken-im-Tal-77', ZWEITES = 'Sonne-und-Regen-9'

;(async () => {
  const browser = await pw[engine].launch()
  /** Ein Gerät: eigene Cookies, eigener Speicher und die API mit seiner Sitzung. */
  const geraet = async (breite = 390) => {
    const ctx = await browser.newContext({ viewport: { width: breite, height: 844 }, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'allow' })
    const page = await ctx.newPage()
    page.setDefaultTimeout(15000)
    let foto = false // Für ein Bild legt Playwright ein eigenes Style-Element an; das weist die CSP der App zu Recht ab
    page.on('console', m => {
      const t = m.text()
      if (/Content.Security.Policy|Refused to/i.test(t)) { if (!foto) erg.csp.push(t.slice(0, 300)) }
      else if (m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(t)) erg.konsole.push(t.slice(0, 200))
    })
    page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
    page.on('dialog', d => { erg.fehler.push('Dialog des Browsers: ' + d.message().slice(0, 200)); d.dismiss() })
    const roh = (methode, pfad, daten) => ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    const api = huelle(async (methode, pfad, daten) => {
      const r = await roh(methode, pfad, daten)
      if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
      return { status: r.status(), kopf: r.headers(), json: await r.json() }
    })
    return { page, api,
      status: async (pfad = '/ich') => (await roh('GET', pfad)).status(),
      bild: async (n) => { foto = true; await page.screenshot({ path: ausgabe.replace(/\.json$/, '-' + n + '.png') }); foto = false },
      /** Wirklich neu laden: Ein Wechsel nur des Hash täte es nicht. */
      oeffnen: async (hash = 'start') => { await page.goto('about:blank'); await page.goto(basis + '/#' + hash) },
      knopf: (name) => page.getByRole('button', { name, exact: true }),
      feld: (name) => page.getByLabel(name, { exact: true }),
      titel: (text) => page.getByRole('heading', { name: text, exact: true }).waitFor(),
      text: (t) => page.getByText(t).first().waitFor(),
      blattZu: () => page.waitForFunction(() => !document.querySelector('dialog[open]')),
      /** Angemeldet: Ein leeres Konto beginnt mit dem Einstieg (die Leiste wäre kein Merkmal, beim Laden ist sie nur kurz da). */
      inApp: () => page.getByRole('heading', { name: 'Was möchtest du zuerst erreichen?', exact: true }).waitFor(),
      /** Was auf dem Gerät liegt: Datenbank des Kontos und Gemerktes. */
      gemerkt: () => page.evaluate(async () => [...(await indexedDB.databases()).map(d => d.name).filter(n => n.startsWith('kellersthenic-')), ...Object.keys(localStorage).filter(k => k.startsWith('ks.'))]) }
  }
  const anmelden = async (g, name, passwort) => {
    await g.oeffnen()
    await g.feld('Benutzername').fill(name); await g.feld('Passwort').fill(passwort)
    await g.knopf('Anmelden').click()
  }
  const mitWiederherstellung = async (g, passwort, wieder) => {
    await anmelden(g, 'bert', passwort)
    await g.knopf('Handy nicht da? Wiederherstellungscode').click()
    await g.titel('Wie lautet dein Wiederherstellungscode?')
    await g.feld('Wiederherstellungscode').fill(wieder); await g.knopf('Anmelden').click()
  }
  /** Anmeldeseite da und das Gerät leer. */
  const leer = async (g) => {
    await g.titel('Wer trainiert heute?')
    await g.page.waitForFunction(async () => !(await indexedDB.databases()).some(d => d.name.startsWith('kellersthenic-')) && !Object.keys(localStorage).some(k => k.startsWith('ks.')))
      .catch(async () => { throw Error('noch auf dem Gerät: ' + await g.gemerkt()) })
  }
  /** Liste „Angemeldete Geräte“ mit n Einträgen, davon genau einer „dieses Gerät“. */
  const sitzungen = (g, n) => g.page.waitForFunction((n) => {
    const l = [...document.querySelectorAll('h2')].find(h => h.textContent === 'Angemeldete Geräte')?.closest('section').querySelectorAll('ul.eintraege > li')
    return l?.length === n && [...l].filter(x => /dieses Gerät/.test(x.textContent)).length === 1
  }, n)
  const uebertragen = (g) => g.page.waitForFunction(() => document.documentElement.dataset.offen === '0')
  const [chef, a, b, c] = [await geraet(1280), await geraet(), await geraet(), await geraet()]
  try {
    await chef.api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await chef.api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    pruefen((await chef.api('GET', '/ich')).kopf['cache-control'] === 'no-store', 'no-store an /ich')
    schritt('API-Antwort mit Cache-Control: no-store')

    await chef.oeffnen('benutzer')
    await chef.knopf('Neuer Benutzer').click()
    await chef.feld('Benutzername').fill('bert'); await chef.feld('Anzeigename').fill('Bert')
    await chef.knopf('Anlegen').click()
    const einmal = (await chef.page.locator('[data-einmalpasswort]').innerText()).trim()
    await chef.bild('einmalpasswort')
    await chef.knopf('Fertig').click(); await chef.blattZu()
    await chef.page.locator('[data-benutzer=bert]').click(); await chef.text('ohne zweiten Faktor')
    pruefen(einmal.length >= 10 && !(await chef.page.content()).includes(einmal), 'Einmalpasswort nach „Fertig“ weg')
    schritt('Konto angelegt, Einmalpasswort nur einmal zu sehen')

    // Das eben getippte Einmalpasswort fragt die Pflichtseite nicht noch einmal ab, nach dem Neuladen schon (es steht nur im Speicher)
    await anmelden(a, 'bert', einmal)
    await a.titel('Eigenes Passwort festlegen')
    pruefen(await a.feld('Bisheriges Passwort').count() === 0, 'eben getipptes Einmalpasswort nicht noch einmal')
    await a.oeffnen(); await a.titel('Eigenes Passwort festlegen')
    pruefen(await a.feld('Bisheriges Passwort').count() === 1, 'nach dem Neuladen gefragt')
    await a.knopf('Abmelden').click(); await leer(a)
    pruefen(await a.status() === 401, 'nach Abmelden 401')
    schritt('Pflichtseite „Eigenes Passwort“: Abmelden beendet die Sitzung')

    await anmelden(a, 'bert', einmal)
    await a.feld('Neues Passwort').fill(ERSTES); await a.feld('Neues Passwort wiederholen').fill(ERSTES + 'x')
    await a.knopf('Passwort speichern').click()
    await a.text('Die beiden neuen Passwörter stimmen nicht überein.')
    await a.feld('Neues Passwort wiederholen').fill(ERSTES)
    await a.knopf('Passwort speichern').click()
    await a.titel('Zweiten Faktor einrichten')
    await a.page.waitForSelector('svg.qr path')
    pruefen((await a.page.locator('a.qr-link').getAttribute('href')).startsWith('otpauth://totp/'), 'QR-Code verlinkt otpauth')
    merken('bert', await a.page.locator('code.schluessel').innerText())
    pruefen(await a.status('/katalog/stand') === 403, 'ohne zweiten Faktor nur die Pflichtseite')
    await a.bild('totp-einrichten')
    await a.feld('6-stelliger Code').fill(await code('bert'))
    await a.knopf('Bestätigen').click()
    await a.titel('Wiederherstellungscodes')
    const codes = await a.page.locator('ol.codes code').allInnerTexts()
    pruefen(new Set(codes).size === 10 && codes.every(x => /^[a-z2-9]{5}(-[a-z2-9]{5}){4}$/.test(x)), '10 Wiederherstellungscodes')
    await a.bild('totp-codes')
    await a.knopf('Ich habe die Codes gesichert').click(); await a.inApp()
    pruefen(await a.status('/katalog/stand') === 200, 'nach dem Einrichten voller Zugriff')
    schritt('Pflichtseiten: Passwort, dann zweiter Faktor mit QR-Code, 10 Wiederherstellungscodes; danach beginnt der Einstieg')

    await anmelden(b, 'bert', ERSTES)
    await b.titel('Wie lautet der Code aus deiner App?')
    pruefen(await b.status() === 401, 'nach dem Passwort noch keine Sitzung')
    await b.feld('6-stelliger Code').fill('000000'); await b.knopf('Anmelden').click()
    await b.text('Der Code stimmt nicht.')
    await b.bild('totp-anmelden')
    await b.feld('6-stelliger Code').fill(await code('bert')); await b.knopf('Anmelden').click(); await b.inApp()
    schritt('Anmeldung: Passwort, falscher Code abgelehnt, richtiger Code meldet an')

    const d = await geraet()
    await mitWiederherstellung(c, ERSTES, codes[0].toUpperCase()); await c.inApp()
    await mitWiederherstellung(d, ERSTES, codes[0]); await d.text('Der Code stimmt nicht.')
    await c.oeffnen('konto')
    await c.page.locator('[data-totp=ja]', { hasText: 'Noch 9 Wiederherstellungscodes.' }).waitFor()
    schritt('Anmeldung mit Wiederherstellungscode, jeder gilt einmal; Konto: noch 9 Codes')

    await a.oeffnen('konto'); await sitzungen(a, 3)
    await a.bild('konto')
    await a.page.locator('ul.eintraege').getByRole('button', { name: 'Abmelden' }).first().click(); await sitzungen(a, 2)
    const einzeln = [await b.status(), await c.status()].sort().join()
    pruefen(einzeln === '200,401', 'genau ein Gerät abgemeldet: ' + einzeln)
    await a.knopf('Alle anderen Geräte abmelden').click(); await sitzungen(a, 1)
    const danach = [await a.status(), await b.status(), await c.status()].join()
    pruefen(danach === '200,401,401', 'alle anderen Geräte abgemeldet: ' + danach)
    schritt('Angemeldete Geräte: drei sichtbar, eines einzeln, dann alle anderen abgemeldet')

    await a.page.locator('[data-totp]').click(); await a.knopf('Neue Wiederherstellungscodes').click()
    await a.feld('Passwort').fill('falsches-Passwort-1'); await a.knopf('Neue Wiederherstellungscodes').click()
    await a.text('Das Passwort stimmt nicht.')
    await a.feld('Passwort').fill(ERSTES); await a.knopf('Neue Wiederherstellungscodes').click()
    await a.titel('Wiederherstellungscodes')
    const neue = await a.page.locator('ol.codes code').allInnerTexts()
    await a.knopf('Ich habe die Codes gesichert').click(); await a.blattZu()
    await a.page.locator('[data-totp=ja]', { hasText: 'Noch 10 Wiederherstellungscodes.' }).waitFor()
    await mitWiederherstellung(d, ERSTES, codes[1]); await d.text('Der Code stimmt nicht.')
    await mitWiederherstellung(d, ERSTES, neue[0]); await d.inApp()
    schritt('Neue Wiederherstellungscodes: nur mit Passwort, die alten gelten nicht mehr')

    // Neues Handy: Bis zur Bestätigung gilt der bisherige zweite Faktor weiter, danach nur noch der neue
    await a.page.locator('[data-totp]').click(); await a.knopf('Neu einrichten').click()
    await a.feld('Passwort').fill(ERSTES); await a.knopf('Weiter').click()
    await a.page.waitForSelector('svg.qr path'); merken('bert', await a.page.locator('code.schluessel').innerText())
    pruefen(await d.status() === 200, 'vor der Bestätigung unverändert')
    await a.feld('6-stelliger Code').fill(await code('bert')); await a.knopf('Bestätigen').click()
    await a.titel('Wiederherstellungscodes')
    const letzte = await a.page.locator('ol.codes code').allInnerTexts()
    await a.knopf('Ich habe die Codes gesichert').click(); await a.blattZu()
    pruefen(await a.status() === 200 && await d.status() === 401, 'andere Geräte abgemeldet')
    await mitWiederherstellung(d, ERSTES, neue[1]); await d.text('Der Code stimmt nicht.')
    await mitWiederherstellung(d, ERSTES, letzte[0]); await d.inApp()
    schritt('Zweiten Faktor im Konto neu eingerichtet: andere Geräte abgemeldet, bisherige Codes ungültig')

    await a.knopf('Passwort ändern').click()
    await a.feld('Bisheriges Passwort').fill('falsches-Passwort-1'); await a.feld('Neues Passwort').fill(ZWEITES); await a.feld('Neues Passwort wiederholen').fill(ZWEITES)
    await a.knopf('Passwort speichern').click(); await a.text('Das bisherige Passwort stimmt nicht.')
    await a.bild('passwort-falsch')
    await a.feld('Bisheriges Passwort').fill(ERSTES) // die beiden anderen Eingaben stehen noch da
    await a.knopf('Passwort speichern').click(); await a.blattZu(); await a.text('Passwort gespeichert.')
    pruefen(await a.status() === 200 && await d.status() === 401, 'nur dieses Gerät bleibt angemeldet')
    schritt('Passwort im Konto geändert, andere Sitzungen beendet')

    // „Überall abmelden“ durch den Admin: Die Daten auf Berts Gerät verschwinden beim nächsten Öffnen (alles übertragen)
    const amKonto = async (was) => { await chef.oeffnen('benutzer'); await chef.page.locator('[data-benutzer=bert]').click(); await chef.knopf(was).click() }
    await a.oeffnen(); await a.inApp(); await uebertragen(a)
    pruefen((await a.gemerkt()).length >= 2, 'vorher Datenbank und Konto auf dem Gerät')
    await amKonto('Überall abmelden'); await chef.text('bert ist auf allen Geräten abgemeldet.')
    await a.oeffnen(); await leer(a)
    schritt('Überall abmelden: Sitzung beendet, Daten auf dem Gerät gelöscht')

    await mitWiederherstellung(a, ZWEITES, letzte[1]); await a.inApp()
    await amKonto('Zweiten Faktor zurücksetzen')
    const frage = chef.page.locator('dialog.blatt-frage'), ja = frage.locator('[data-ja]')
    await frage.waitFor(); await chef.bild('frage-zweiter-faktor')
    pruefen(/Zweiten Faktor von bert zurücksetzen\?/.test(await frage.innerText()) && !/Passwort/.test(await ja.innerText()), 'Der Knopf nennt, was die Rückfrage sagt: ' + await ja.innerText())
    await frage.getByRole('button', { name: 'Abbrechen' }).click(); await frage.waitFor({ state: 'detached' })
    pruefen(await a.status() === 200, 'Abbrechen ändert nichts')
    await chef.knopf('Zweiten Faktor zurücksetzen').click(); await ja.click()
    await chef.text('Zweiter Faktor von bert zurückgesetzt.')
    pruefen(await a.status() === 401, 'nach dem Zurücksetzen abgemeldet')
    await anmelden(a, 'bert', ZWEITES); await a.titel('Zweiten Faktor einrichten')
    schritt('Admin setzt den zweiten Faktor nach einer Rückfrage zurück: abgemeldet, Pflichtseite bei der nächsten Anmeldung')

    await amKonto('Löschen'); await frage.waitFor(); await chef.bild('frage-loeschen')
    pruefen(/^bert löschen\?/.test(await frage.innerText()), 'Rückfrage mit Namen')
    await frage.getByRole('button', { name: 'Abbrechen' }).click(); await frage.waitFor({ state: 'detached' })
    await chef.knopf('Löschen').click(); await ja.click()
    await chef.page.locator('[data-benutzer=bert]').waitFor({ state: 'detached' })
    await anmelden(a, 'bert', ZWEITES); await a.text('Name oder Passwort stimmt nicht.')
    schritt('Konto nach einer Rückfrage gelöscht: abgemeldet, keine Anmeldung mehr')

    await chef.oeffnen('konto'); await sitzungen(chef, 1); await uebertragen(chef)
    await chef.knopf('Abmelden').click(); await leer(chef)
    pruefen(await chef.status() === 401, 'Sitzung des Admins beendet')
    schritt('Abmelden im Konto: ohne Rückfrage, wenn alles übertragen ist; Daten auf dem Gerät gelöscht')
  } catch (e) {
    erg.fehler.push(String(e.stack || e).slice(0, 800))
    for (const [n, g] of Object.entries({ chef, a, b, c })) await g.bild('fehler-' + n).catch(() => {})
  }
  await browser.close()
  erg.ok = !erg.fehler.length && !erg.csp.length && !erg.konsole.length
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 2))
  console.log(erg.ok ? 'BESTANDEN' : 'FEHLER', JSON.stringify({ fehler: erg.fehler, csp: erg.csp, konsole: erg.konsole }))
  process.exit(erg.ok ? 0 : 1)
})()
