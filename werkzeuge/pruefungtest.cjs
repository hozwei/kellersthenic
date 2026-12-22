// Browserprüfung: Der Coach hält sich an die fachliche Prüfung des Katalogs und an das Profil. Beschwerden und geschonte Bereiche
// nehmen Übungen heraus, „Schon abgeklärt?“ holt sie zurück; Auflagen: Frage im Vorschlag, bestätigt nicht noch einmal gefragt, im
// Profil zurücknehmbar; nicht freigegebene Ausführung nur Vorschau, ohne Start; geprüfte Ausführung mit Dosierung, Belegen und
// Verfahren; ohne Netz gilt dasselbe Profil auf dem Gerät.
// Aufruf: [ENGINE=webkit] node pruefungtest.cjs http://127.0.0.1:18080 <ergebnis.json oder Ordner>
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog samt Belege.json haben.
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const engine = process.env.ENGINE || 'chromium'
const [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = ziel.endsWith('.json') ? ziel : path.join(ziel, 'pruefungtest.json')
const erg = { engine, schritte: [], pruefungen: [], csp: [], fehler: [], konsole: [] }
let t0 = Date.now()
const schritt = (name, mehr = {}) => { const s = +((Date.now() - t0) / 1e3).toFixed(1); erg.schritte.push({ schritt: name, s, ...mehr }); console.log('--', name, s + ' s', JSON.stringify(mehr)); t0 = Date.now() }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'OK  ' : 'FEHL', name, ok || wert === undefined ? '' : JSON.stringify(wert)) }
const NICHT_FREIGEGEBEN = 'UEB-000016', GEPRUEFT = 'UEB-000296'

;(async () => {
  const browser = await pw[engine].launch(engine === 'chromium' && process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.SKALA || 1), isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'dark' })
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
  const text = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ')
  const blatt = page.locator('dialog[open]')
  const schliessen = async () => { await blatt.locator('.hauptknopf').click(); await blatt.waitFor({ state: 'detached' }) }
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
    const profil = async (gilt) => (await server(d => gilt(d.profil[0]?.daten || {}))).profil[0].daten
    /** Neuer Vorschlag aus der Eingabe; Ergebnis: seine Entscheidung auf dem Server. */
    const vorschlagen = async () => {
      const seit = new Date().toISOString()
      await zu('start/neu')
      await page.click('[data-vorschlagen]')
      await da('[data-vorschlag], [data-art]')
      return (await server(d => d.entscheidung.some(e => e.daten.zeit > seit))).entscheidung.map(e => e.daten).sort((a, b) => (a.zeit < b.zeit ? 1 : -1))[0].daten
    }
    const weg = (e, grund) => e.ausgeschlossen[grund]?.anzahl || 0
    t0 = Date.now()

    await page.goto(basis + '/#geraete')
    await page.click('[data-alle]')
    await da('.buehne-fuss', { hasText: 'Gespeichert' })
    await page.evaluate(() => navigator.serviceWorker.ready)
    await zu('ziele')
    await page.click('[data-ziel-neu]')
    await blatt.locator('[data-ziel-sichern]').click()
    await da('.buehne', { hasText: 'Kraft aufbauen' })
    schritt('Geräte gewählt, Ziel angelegt')

    // Beschwerden: elf Begriffe des Katalogs; „vorher klären“ gilt, bis die Person es als abgeklärt einträgt
    await zu('profil')
    await page.click('[data-profil="beschwerden"]')
    await blatt.locator('[data-beschwerde="B-K"]').waitFor({ state: 'attached' })
    pruefe('Profil: elf Beschwerden zur Wahl', await blatt.locator('[data-beschwerde]').count() === 11, await blatt.locator('[data-beschwerde]').count())
    await blatt.locator('label:has([data-beschwerde="B-K"])').click()
    await blatt.locator('[data-abgeklaert="B-K"]').waitFor({ state: 'attached' })
    await schliessen()
    await profil(p => p.beschwerden?.includes('B-K'))
    const mitKnie = await vorschlagen()
    pruefe('Knie: Übungen ausgeschlossen und zu klären', mitKnie.art === 'VORSCHLAG' && weg(mitKnie, 'beschwerde') > 0 && weg(mitKnie, 'klaeren') > 0, mitKnie.ausgeschlossen)
    await zu('profil/koerper')
    await blatt.locator('label:has([data-abgeklaert="B-K"])').click()
    await bild('beschwerden')
    await schliessen()
    await da('[data-profil="beschwerden"]', { hasText: 'abgeklärt' })
    await server(d => d.coach_zustand.some(z => z.daten.schluessel === 'abgeklaert:B-K'))
    const geklaert = await vorschlagen()
    pruefe('Knie abgeklärt: nichts mehr zu klären, der Ausschluss bleibt', !weg(geklaert, 'klaeren') && weg(geklaert, 'beschwerde') > 0, geklaert.ausgeschlossen)

    // Einen ganzen Bereich schonen
    await zu('profil')
    await page.click('[data-profil="schonen"]')
    await blatt.locator('label:has(input[value="beine"])').click()
    await schliessen()
    await da('[data-profil="schonen"]', { hasText: 'Beine (ganz)' })
    await profil(p => p.einschraenkungen?.includes('beine'))
    const ohneBeine = await vorschlagen()
    pruefe('Beine geschont: keine Übung mit Beinen', ohneBeine.art === 'VORSCHLAG' && weg(ohneBeine, 'einschraenkung') > 0 && ohneBeine.einheit.uebungen.every(u => !u.bereiche.includes('beine')), ohneBeine.einheit?.uebungen.map(u => [u.name, u.bereiche]))
    schritt('Beschwerden, abgeklärt, Bereich geschont')

    // Auflagen: der Vorschlag fragt danach, mit Text und Zahl der betroffenen Übungen; A-HILFE ist nur ein Sicherheitshinweis
    pruefe('Kein Hinweis zur Prüfung im Vorschlag', !/Fachperson|medizinisch/.test(await text('main')))
    await page.click('[data-auflagen-offen]')
    await blatt.locator('[data-auflage]').first().waitFor({ state: 'attached' })
    const auflagen = await blatt.locator('[data-auflage]').evaluateAll(l => l.map(x => ({ k: x.dataset.auflage, text: x.closest('label').innerText })))
    pruefe('Frage nach Auflagen in Worten, ohne A-HILFE', auflagen.length > 0 && auflagen.every(a => a.k !== 'A-HILFE' && a.text.length > 30 && !a.text.includes('A-') && /betrifft \d+ Übung/.test(a.text)), auflagen)
    pruefe('Geführte Stange als fester Punkt nur nach Bestätigung', auflagen.some(a => a.k === 'A-FIXPUNKT'))
    pruefe('Hauptknopf sagt, was fehlt', await blatt.locator('.hauptknopf').innerText() === 'Erst eine Auflage wählen')
    const wahl = auflagen[0].k
    await blatt.locator(`label:has([data-auflage="${wahl}"])`).click()
    await bild('auflagen')
    await blatt.locator('.hauptknopf').click()
    await blatt.waitFor({ state: 'detached' })
    await profil(p => p.auflagen?.includes(wahl))
    const fragtNoch = async () => { const e = (await server(d => !(wahl in (d.entscheidung[0]?.daten.daten.fehlende_auflagen || {})))).entscheidung[0].daten.daten; return wahl in e.fehlende_auflagen }
    pruefe('Bestätigte Auflage nicht mehr gefragt', !(await fragtNoch()), wahl)
    // Im Profil steht sie und lässt sich zurücknehmen; dann fragt der Coach wieder
    await zu('profil')
    await page.click('[data-profil="auflagen"]')
    pruefe('Profil: genau diese Auflage bestätigt', String(await blatt.locator('[data-auflage]:checked').evaluateAll(l => l.map(x => x.dataset.auflage))) === wahl)
    await blatt.locator(`label:has([data-auflage="${wahl}"])`).click()
    await schliessen()
    await profil(p => !p.auflagen?.length)
    pruefe('Zurückgenommen: Der Coach fragt wieder', wahl in (await vorschlagen()).fehlende_auflagen)
    await page.click('[data-auflagen-offen]')
    await blatt.locator(`label:has([data-auflage="${wahl}"])`).click()
    await blatt.locator('.hauptknopf').click()
    await blatt.waitFor({ state: 'detached' })
    await profil(p => p.auflagen?.includes(wahl))
    schritt('Auflage bestätigt, zurückgenommen, bestätigt', { auflagen: auflagen.map(a => a.k) })

    // Nicht freigegebene Ausführung: Grund und Anleitung, aber kein Start
    await zu('uebung/' + NICHT_FREIGEGEBEN)
    await da('[data-pruefung="NICHT_FREIGEGEBEN"]', { hasText: 'Der Coach schlägt sie nicht automatisch vor' })
    pruefe('Nicht freigegeben: Anleitung sichtbar', await page.locator('ol.schritte li').count() > 0)
    await page.click('[data-trainieren]')
    await da('.daumen .meldung', { hasText: 'Nicht freigegeben' })
    pruefe('Nicht freigegeben: startet nicht', (await page.evaluate(() => location.hash)) === '#uebung/' + NICHT_FREIGEGEBEN && !(await daten()).einheit.length)
    await bild('nicht-freigegeben')

    // Geprüfte Ausführung: Ergebnis, Sätze und Pausen je Belastung, Belege, Verfahren
    await zu('uebung/' + GEPRUEFT)
    await page.locator('[data-pruefangaben] summary').click()
    const angaben = await text('[data-pruefangaben]')
    pruefe('Geprüft, mit Belegen, ohne Freigabe durch eine Fachperson', angaben.includes('Geprüft, mit Belegen') && angaben.includes('keine Freigabe durch eine Fachperson'), angaben.slice(0, 300))
    pruefe('Sätze und Pausen je Belastung', ['leicht', 'regulär', 'hoch'].every(s => new RegExp(`Belastung ${s} \\d.*×.*Wiederholungen`).test(angaben)), angaben.slice(0, 500))
    pruefe('Belege mit Link', await page.locator('[data-pruefangaben] [data-belege] a[href^="https://"]').count() > 0)
    await page.locator('[data-pruefangaben]').scrollIntoViewIfNeeded()
    await bild('geprueft')
    await page.click('[data-pruefangaben] a[href="#fachpruefung"]')
    await da('h1', { hasText: 'Wie die Übungen geprüft sind' })
    await da('main [data-belege] li')
    pruefe('Seite zum Verfahren mit Belegen', await page.locator('main [data-belege] li').count() >= 10, await page.locator('main [data-belege] li').count())
    schritt('Ausführungen und Verfahren')

    // Ohne Netz: Vorschlag auf dem Gerät mit demselben Profil
    await ctx.setOffline(true)
    await zu('start/neu')
    await page.click('[data-vorschlagen]')
    await da('[data-vorschlag], [data-art]')
    await ctx.setOffline(false)
    const ohneNetz = (await server(d => d.entscheidung[0]?.daten.daten.offline)).entscheidung[0].daten.daten
    pruefe('Ohne Netz: Vorschlag nach demselben Profil', ohneNetz.offline && ohneNetz.art === 'VORSCHLAG' && !(wahl in ohneNetz.fehlende_auflagen) && !weg(ohneNetz, 'klaeren') && weg(ohneNetz, 'beschwerde') === weg(geklaert, 'beschwerde') && ohneNetz.einheit.uebungen.every(u => !u.bereiche.includes('beine')), { art: ohneNetz.art, aus: ohneNetz.ausgeschlossen, fehlt: ohneNetz.fehlende_auflagen })
    schritt('Vorschlag ohne Netz')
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
