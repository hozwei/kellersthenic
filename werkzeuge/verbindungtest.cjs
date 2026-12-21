// Browserprüfung der Etappe 6: Verbindungen. Der Admin legt in der App eine Verbindung für Anna an, sieht das Token genau
// einmal, schaltet sie ein; eine andere App (hier: fetch aus Node) liest und schreibt mit dem Token einen Messwert und einen
// Sporttag. Anna sieht im Profil, welche Verbindung ihre Daten abgleicht, und den Messwert der Verbindung. Der Admin sieht das
// Protokoll, erneuert das Token (das alte gilt nicht mehr), schaltet aus und löscht. Keine Meldung der CSP, keine Fehler.
// Braucht keine Grafikkarte. Aufruf: node verbindungtest.cjs http://127.0.0.1:18080 <ergebnis.json>
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1).
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'verbindungtest.json'] = process.argv.slice(2)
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
      return r.status() === 204 ? null : r.json()
    }
    const api = huelle(apiRoh)
    return { ctx, page, api }
  }
  /** Die andere App: ohne Cookie, ohne Origin, nur mit Token. */
  const fremd = async (methode, pfad, token, daten) => {
    const r = await fetch(basis + '/api/v1' + pfad, { method: methode, headers: { authorization: 'Bearer ' + token, ...(daten ? { 'content-type': 'application/json' } : {}) }, body: daten ? JSON.stringify(daten) : undefined })
    return { status: r.status, json: await r.json().catch(() => null) }
  }
  const chef = await neuerKontext(1280)
  const p = chef.page
  try {
    await chef.api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await chef.api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const neu = await chef.api('POST', '/benutzer', { name: 'anna', anzeigename: 'Anna' })
    const anna = await neuerKontext(390)
    await anna.api('POST', '/anmeldung', { name: 'anna', passwort: neu.passwort })
    await anna.api('POST', '/ich/passwort', { alt: neu.passwort, neu: 'Gruene-Wiese-Test-9' })
    schritt('Konten')

    // Admin: Menü „Mehr“ → Verbindungen; ab Werk keine
    await p.goto(basis + '/#start')
    await p.click('details.menue summary')
    await p.click('details.menue a[href="#verbindungen"]')
    await p.waitForSelector('text=Noch keine Verbindung.')
    pruefen(await p.locator('h1', { hasText: 'Verbindungen' }).count() === 1, 'Überschrift')
    schritt('Seite Verbindungen, ab Werk leer')

    // Anlegen für Anna
    await p.fill('form.karte input[maxlength="80"]', 'Ernährung')
    await p.check('form.karte input[data-person="anna"]')
    await p.click('form.karte button.los')
    await p.waitForSelector('[data-token] code.token')
    const token = (await p.textContent('[data-token] code.token')).trim()
    pruefen(/^ksv_[A-Za-z0-9_-]{43}$/.test(token), 'Token sichtbar')
    await p.screenshot({ path: bild('token'), fullPage: true })
    const karte = p.locator('li[data-verbindung="Ernährung"]')
    pruefen((await karte.textContent()).includes('ausgeschaltet'), 'neu ist aus')
    pruefen((await fremd('GET', '/verbindung/ich', token)).status === 401, 'aus: Token gilt nicht')
    schritt('angelegt, Token einmal gezeigt, ausgeschaltet')

    // Token ausblenden: nach Neuladen nie wieder sichtbar
    await p.click('[data-token] button:has-text("Ausblenden")')
    await p.reload(); await p.waitForSelector('li[data-verbindung="Ernährung"]')
    pruefen(!(await p.content()).includes(token), 'Token nach Neuladen weg')
    await karte.locator('button', { hasText: 'Einschalten' }).click()
    await p.waitForFunction(() => document.querySelector('li[data-verbindung="Ernährung"]')?.textContent.includes('eingeschaltet'))
    schritt('eingeschaltet, Token nicht mehr in der Seite')

    // Andere App liest und schreibt
    const ich = await fremd('GET', '/verbindung/ich', token)
    pruefen(ich.status === 200 && ich.json.benutzer.length === 1, 'verbindung/ich')
    const id = ich.json.benutzer[0].id
    const mw = crypto.randomUUID(), st = crypto.randomUUID()
    const heute = new Date().toISOString()
    const w = await fremd('POST', `/verbindung/benutzer/${id}/aenderungen`, token, { seit: 0, aenderungen: [
      { tabelle: 'messwert', id: mw, version_basis: null, geaendert_geraet: heute, daten: { art: 'gewicht', wert: 71.4, einheit: 'kg', gemessen_am: heute, notiz: null } },
      { tabelle: 'sporttag', id: st, version_basis: null, geaendert_geraet: heute, daten: { art: 'andere', name: 'Laufen', datum: heute.slice(0, 10), beginn: null, ende: null, status: 'stattgefunden', intensitaet: 'leicht', gemeldet_am: heute, notiz: null } }] })
    pruefen(w.status === 200 && w.json.ergebnisse.every(e => e.status === 'ok'), 'schreiben: ' + JSON.stringify(w.json))
    schritt('andere App schreibt Messwert und Sporttag', { stand: w.json.stand })

    // Anna sieht die Verbindung im Profil und den Messwert
    const a = anna.page
    await a.goto(basis + '/#profil')
    await a.waitForSelector('[data-meine-verbindungen]')
    pruefen((await a.textContent('[data-meine-verbindungen]')).includes('Ernährung'), 'Hinweis im Profil')
    // Körperdaten sind ab Werk verborgen (Paket E2): erst der Hinweis, nach dem Einschalten der Wert
    await a.waitForFunction(() => /gespeicherte Einträge sind verborgen/.test(document.body.textContent), null, { timeout: 30000 })
    await a.check('input[data-messgruppe=gewicht]')
    await a.waitForFunction(() => document.body.textContent.includes('71,4'), null, { timeout: 30000 })
    await a.screenshot({ path: bild('profil'), fullPage: false })
    schritt('Anna sieht Verbindung und Messwert 71,4 kg')

    // Protokoll beim Admin
    await karte.locator('summary', { hasText: 'Protokoll' }).click()
    await p.waitForFunction(() => /geschrieben/.test(document.querySelector('li[data-verbindung="Ernährung"] details')?.textContent || ''))
    const prot = await karte.locator('details').textContent()
    pruefen(prot.includes('angelegt') && prot.includes('anna'), 'Protokoll: ' + prot.slice(0, 200))
    pruefen(!prot.includes('71'), 'Protokoll ohne Inhalte')
    schritt('Protokoll mit Einträgen, ohne Inhalte')

    // Personen und Richtung ändern: nur lesen → Schreiben verboten
    await karte.locator('button', { hasText: 'Personen und Richtung' }).click()
    await karte.locator('select').selectOption('lesen')
    await karte.locator('button', { hasText: 'Speichern' }).click()
    await p.waitForFunction(() => document.querySelector('li[data-verbindung="Ernährung"] .marken')?.textContent.includes('nur lesen'))
    pruefen((await fremd('POST', `/verbindung/benutzer/${id}/aenderungen`, token, { aenderungen: [] })).status === 403, 'nur lesen')
    schritt('Richtung nur lesen greift')

    // Neues Token: altes ungültig, neues einmal sichtbar
    await p.locator('li[data-verbindung="Ernährung"] button', { hasText: 'Neues Token' }).click()
    await p.waitForSelector('[data-token] code.token')
    const token2 = (await p.textContent('[data-token] code.token')).trim()
    pruefen(token2 !== token, 'neues Token')
    pruefen((await fremd('GET', '/verbindung/ich', token)).status === 401, 'altes Token ungültig')
    pruefen((await fremd('GET', '/verbindung/ich', token2)).status === 200, 'neues Token gilt')
    schritt('Token erneuert')

    // Ausschalten, löschen
    await p.locator('li[data-verbindung="Ernährung"] button', { hasText: 'Ausschalten' }).click()
    await p.waitForFunction(() => document.querySelector('li[data-verbindung="Ernährung"]')?.textContent.includes('ausgeschaltet'))
    pruefen((await fremd('GET', '/verbindung/ich', token2)).status === 401, 'aus')
    await p.locator('li[data-verbindung="Ernährung"] button', { hasText: 'Löschen' }).click()
    await p.waitForSelector('text=Noch keine Verbindung.')
    await a.reload(); await a.waitForSelector('h1')
    await a.waitForTimeout(1000)
    pruefen(await a.locator('[data-meine-verbindungen]').count() === 0, 'Hinweis im Profil weg')
    schritt('ausgeschaltet und gelöscht, Hinweis bei Anna weg')

    // Benutzer ohne Admin-Rolle sieht die Seite nicht
    await a.goto(basis + '/#verbindungen'); await a.waitForSelector('h1')
    pruefen(await a.locator('li[data-verbindung], form.karte input[data-person]').count() === 0, 'nicht für Benutzer')
    schritt('Seite nur für Admins')
    await p.goto(basis + '/#verbindungen'); await p.waitForSelector('text=Noch keine Verbindung.')
    await p.setViewportSize({ width: 390, height: 844 }); await p.screenshot({ path: bild('handy'), fullPage: true })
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
