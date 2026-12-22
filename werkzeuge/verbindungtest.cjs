// Browserprüfung Verbindungen (Etappe 6): Der Admin legt unter Mehr → Verbindungen eine Verbindung für Anna an, sieht das Token genau
// einmal und schaltet sie ein; eine andere App (hier: fetch aus Node) liest und schreibt mit dem Token einen Messwert und einen Sporttag.
// Anna sieht im Profil, welche Verbindung ihre Daten abgleicht, und den Messwert und den Sporttag bei ihren eigenen. Der Admin sieht das
// Protokoll (ohne Inhalte), stellt auf „nur lesen“, erneuert das Token (das alte gilt nicht mehr), schaltet aus und löscht; vor Token und
// Löschen fragt die App, „Abbrechen“ ändert nichts. Keine Meldung der CSP, keine Fehler, kein Dialog des Browsers.
// Aufruf: node verbindungtest.cjs http://127.0.0.1:18080 <ordner>/verbindungtest.json   (frischer Server mit dem ersten Admin
// chef / Start-Passwort-1; ohne Grafikkarte; ENGINE=webkit für die Engine des iPhones)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = ziel.endsWith('.json') ? ziel : path.join(ziel, 'verbindungtest.json')
fs.mkdirSync(path.dirname(ausgabe), { recursive: true })
const erg = { engine, schritte: [], csp: [], fehler: [], konsole: [] }
const schritt = (s) => { erg.schritte.push(s); console.log('✓', s) }
const pruefen = (b, text) => { if (!b) throw Error('Prüfung fehlgeschlagen: ' + text) }

;(async () => {
  const browser = await pw[engine].launch()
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
      return r.json()
    })
    return { page, api,
      status: async (pfad) => (await roh('GET', pfad)).status(),
      bild: async (n) => { foto = true; await page.screenshot({ path: ausgabe.replace(/\.json$/, '-' + n + '.png') }); foto = false },
      auf: (hash) => page.goto(basis + '/#' + hash),
      titel: (text) => page.getByRole('heading', { name: text, exact: true }).waitFor(),
      text: (t) => page.getByText(t).first().waitFor(),
      blattZu: () => page.waitForFunction(() => !document.querySelector('dialog[open]')) }
  }
  /** Die andere App: ohne Cookie, ohne Origin, nur mit Token. */
  const fremd = async (methode, pfad, token, daten) => {
    const r = await fetch(basis + '/api/v1/verbindung' + pfad, { method: methode, headers: { authorization: 'Bearer ' + token, ...(daten ? { 'content-type': 'application/json' } : {}) }, body: daten ? JSON.stringify(daten) : undefined })
    return { status: r.status, json: await r.json().catch(() => null) }
  }
  const chef = await geraet(1280), anna = await geraet(), p = chef.page, a = anna.page
  const zeile = p.locator('[data-verbindung="Ernährung"]'), blatt = p.locator('dialog.blatt[open]').first(), frage = p.locator('dialog.blatt-frage')
  /** Token aus dem Blatt lesen, das es einmal zeigt, und das Blatt schließen. */
  const tokenLesen = async () => {
    const t = (await p.locator('[data-token]').innerText()).trim(), text = await blatt.innerText()
    pruefen(/^ksv_[A-Za-z0-9_-]{43}$/.test(t), 'Token sichtbar')
    pruefen(text.includes('Ernährung') && !/[{}]/.test(text), 'Blatt nennt die Verbindung, kein offener Platzhalter: ' + text)
    return t
  }
  try {
    await chef.api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await chef.api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const neu = await chef.api('POST', '/benutzer', { name: 'anna', anzeigename: 'Anna' })
    await anna.api('POST', '/anmeldung', { name: 'anna', passwort: neu.passwort })
    await anna.api('POST', '/ich/passwort', { alt: neu.passwort, neu: 'Gruene-Wiese-Test-9' })
    schritt('Konten')

    await chef.auf('mehr'); await p.click('a[href="#verbindungen"]')
    await chef.titel('Noch keine Verbindung')
    pruefen(await zeile.count() === 0 && (await p.locator('header').innerText()).includes('Verbindungen'), 'ab Werk keine Verbindung')
    schritt('Mehr → Verbindungen, ab Werk leer')

    await p.click('[data-neu]')
    await p.getByLabel('Name', { exact: true }).fill('Ernährung')
    await p.check('input[data-person=anna]')
    await chef.bild('neu')
    await p.getByRole('button', { name: 'Verbindung anlegen' }).click()
    await p.waitForSelector('[data-token]'); await chef.bild('token')
    const token = await tokenLesen()
    await blatt.getByRole('button', { name: 'Fertig' }).click(); await chef.blattZu()
    pruefen(/ausgeschaltet.*lesen und schreiben.*für Anna/.test(await zeile.innerText().then(t => t.replace(/\s+/g, ' '))), 'neu ist aus: ' + await zeile.innerText())
    pruefen((await fremd('GET', '/ich', token)).status === 401, 'aus: Token gilt nicht')
    await p.reload(); await zeile.waitFor()
    await zeile.click(); await blatt.waitFor()
    pruefen(!(await p.content()).includes(token), 'Token nach dem Schließen nie wieder in der Seite')
    schritt('angelegt, Token einmal gezeigt, ausgeschaltet')

    await p.click('[data-aktiv]'); await chef.titel('1 aktive Verbindung')
    const ich = await fremd('GET', '/ich', token)
    pruefen(ich.status === 200 && ich.json.benutzer.length === 1, 'verbindung/ich')
    const id = ich.json.benutzer[0].id, jetzt = new Date().toISOString()
    const w = await fremd('POST', `/benutzer/${id}/aenderungen`, token, { seit: 0, aenderungen: [
      { tabelle: 'messwert', id: crypto.randomUUID(), version_basis: null, geaendert_geraet: jetzt, daten: { art: 'gewicht', wert: 71.4, einheit: 'kg', gemessen_am: jetzt, notiz: null } },
      { tabelle: 'sporttag', id: crypto.randomUUID(), version_basis: null, geaendert_geraet: jetzt, daten: { art: 'andere', name: 'Laufen', datum: jetzt.slice(0, 10), beginn: null, ende: null, status: 'stattgefunden', intensitaet: 'leicht', gemeldet_am: jetzt, notiz: null } }] })
    pruefen(w.status === 200 && w.json.ergebnisse.every(e => e.status === 'ok'), 'schreiben: ' + JSON.stringify(w.json))
    schritt('eingeschaltet; andere App schreibt Messwert und Sporttag')

    await anna.auf('profil')
    pruefen((await a.locator('[data-meine-verbindungen]').innerText()).includes('Ernährung (lesen und schreiben)'), 'Hinweis im Profil')
    // Körperdaten sind ab Werk verborgen: erst der Hinweis, nach dem Einschalten der Wert
    await anna.auf('fortschritt/koerper'); await anna.text('1 gespeicherter Eintrag ist verborgen')
    await a.check('input[data-messgruppe=gewicht]')
    await a.locator('[data-reihe="gewicht::"] [data-messwert]', { hasText: '71,4 kg' }).waitFor(); await anna.bild('messwert')
    await anna.auf('ziele/sporttage'); await a.locator('[data-sporttag]', { hasText: 'Laufen' }).waitFor()
    schritt('Anna sieht die Verbindung, den Messwert 71,4 kg und „Laufen“')

    const protokoll = blatt.locator('details')
    await protokoll.locator('summary').click(); await protokoll.getByText('geschrieben').first().waitFor()
    const prot = await protokoll.innerText()
    pruefen(['angelegt', 'geändert', 'anna'].every(x => prot.includes(x)), 'Protokoll: ' + prot.slice(0, 300))
    pruefen(!/71|Laufen/.test(prot), 'Protokoll ohne Inhalte')
    await chef.bild('protokoll')
    schritt('Protokoll mit Einträgen, ohne Inhalte')

    // Richtung gilt erst mit „Speichern“, dann sofort
    await p.getByLabel('Richtung').selectOption('lesen')
    pruefen((await fremd('POST', `/benutzer/${id}/aenderungen`, token, { aenderungen: [] })).status === 200, 'vor dem Speichern unverändert')
    await p.click('[data-sichern]'); await chef.blattZu()
    pruefen((await zeile.innerText()).includes('nur lesen'), 'Zeile nennt die Richtung')
    pruefen((await fremd('POST', `/benutzer/${id}/aenderungen`, token, { aenderungen: [] })).status === 403, 'nur lesen')
    schritt('Richtung nur lesen greift')

    await zeile.click(); await p.click('[data-token-neu]')
    await frage.locator('[data-nein]').click(); await frage.waitFor({ state: 'detached' })
    pruefen((await fremd('GET', '/ich', token)).status === 200, 'Abbrechen: Token gilt weiter')
    await p.click('[data-token-neu]'); await frage.locator('[data-ja]').click()
    await p.waitForSelector('[data-token]')
    const token2 = await tokenLesen()
    pruefen(token2 !== token && (await fremd('GET', '/ich', token)).status === 401 && (await fremd('GET', '/ich', token2)).status === 200, 'altes Token ungültig, neues gilt')
    await blatt.getByRole('button', { name: 'Fertig' }).click(); await chef.blattZu()
    schritt('Token nach Rückfrage erneuert')

    await zeile.click(); await p.click('[data-aktiv]'); await chef.titel('0 aktive Verbindungen')
    pruefen((await fremd('GET', '/ich', token2)).status === 401, 'aus')
    await p.click('[data-loeschen]'); await frage.waitFor(); await chef.bild('loeschen')
    await frage.locator('[data-nein]').click(); await frage.waitFor({ state: 'detached' })
    pruefen(await zeile.count() === 1, 'Abbrechen: Verbindung noch da')
    await p.click('[data-loeschen]'); await frage.locator('[data-ja]').click()
    await chef.titel('Noch keine Verbindung'); await chef.blattZu()
    const antwort = a.waitForResponse(r => r.url().endsWith('/ich/verbindungen'))
    await anna.auf('profil'); pruefen((await (await antwort).json()).length === 0, 'keine Verbindung mehr für Anna')
    await a.waitForSelector('[data-profil-seite=da]')
    pruefen(await a.locator('[data-meine-verbindungen]').count() === 0, 'Hinweis im Profil weg')
    schritt('ausgeschaltet und nach Rückfrage gelöscht, Hinweis bei Anna weg')

    // Ohne Admin-Rolle: keine Zeile unter „Mehr“, die Adresse führt zu „Heute“, die API lehnt ab
    await anna.auf('mehr'); await a.waitForSelector('a[href="#konto"]')
    pruefen(await a.locator('a[href="#verbindungen"]').count() === 0, 'keine Verwaltung unter „Mehr“')
    await anna.auf('verbindungen'); await a.waitForFunction(() => document.documentElement.dataset.bereich === 'heute')
    pruefen(await a.locator('[data-neu]').count() === 0 && await anna.status('/verbindungen') === 403, 'nicht für Benutzer')
    schritt('Seite nur für Admins')
  } catch (e) {
    erg.fehler.push(String(e.stack || e).slice(0, 800))
    for (const [n, g] of Object.entries({ chef, anna })) await g.bild('fehler-' + n).catch(() => {})
  }
  await browser.close()
  erg.ok = !erg.fehler.length && !erg.csp.length && !erg.konsole.length
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 2))
  console.log(erg.ok ? 'BESTANDEN' : 'FEHLER', JSON.stringify({ fehler: erg.fehler, csp: erg.csp, konsole: erg.konsole }))
  process.exit(erg.ok ? 0 : 1)
})()
