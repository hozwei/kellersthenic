// Browserprüfung Grifftraining mit Timer: eigene Einheit „Grifftraining“ anlegen (keine vorgegebene Haltezeit), am Tag vor dem Bouldern
// gesperrt, starten; Signaltest vor jedem Lauf. Timer mit gesteuerter Uhr (page.clock): Vorlauf mit Zählen, Halten, Entlasten,
// Bildschirm wach (Screen Wake Lock), Unterbrechung durch Hintergrund und Zeitlücke ohne nachgespielte Signale, Fortsetzen mit neuem
// Vorlauf, Pause verlängern, Ende; erst die Antwort schreibt Sätze, ein Doppeltipp nichts doppelt. Ohne Netz: Neuladen hält an,
// Verwerfen schreibt nichts. Ein zweiter Tab bekommt keinen zweiten Timer. Keine Grafikkarte nötig.
// Aufruf: [ENGINE=webkit] node grifftest.cjs http://127.0.0.1:18080 <ergebnis.json oder Ordner>   (SKALA=2 für schärfere Bilder)
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1).
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const engine = process.env.ENGINE || 'chromium'
const [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = ziel.endsWith('.json') ? ziel : path.join(ziel, 'grifftest.json')
const erg = { engine, schritte: [], pruefungen: [], csp: [], fehler: [], konsole: [] }
let t0 = Date.now()
const schritt = (name, mehr = {}) => { const s = +((Date.now() - t0) / 1e3).toFixed(1); erg.schritte.push({ schritt: name, s, ...mehr }); console.log('--', name, s + ' s', JSON.stringify(mehr)); t0 = Date.now() }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'OK  ' : 'FEHL', name, ok || wert === undefined ? '' : JSON.stringify(wert)) }

// Screen Wake Lock als Attrappe mit Zähler (ein Browser ohne Bildschirm hat keinen); dieselbe Schnittstelle wie im Browser.
const WACH = () => {
  window.__wach = { an: 0, aus: 0 }
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
    const s = new EventTarget(); s.released = false; window.__wach.an++
    s.release = async () => { if (!s.released) { s.released = true; window.__wach.aus++; s.dispatchEvent(new Event('release')) } }
    return s
  } } })
  // Sichtbarkeit steuerbar (Hintergrund ohne echten Tab-Wechsel)
  let sichtbar = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => sichtbar })
  window.__sichtbar = (v) => { sichtbar = v; document.dispatchEvent(new Event('visibilitychange')) }
}

;(async () => {
  const browser = await pw[engine].launch(engine === 'chromium' ? { args: ['--autoplay-policy=no-user-gesture-required'] } : {})
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.SKALA || 1), isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'dark' })
  await ctx.addInitScript(WACH)
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  // In WebKit legt Playwright für ein Bild selbst ein Style-Element an; die CSP weist es ab, das ist kein Fehler der App
  let foto = false, nr = 0
  const bild = async (name) => { foto = true; await page.screenshot({ path: ausgabe.replace(/\.json$/, `-${++nr}-${name}.png`) }); foto = false }
  const beobachten = (p) => {
    p.on('console', m => { const t = m.text(); if (/Content.Security.Policy|Refused to/i.test(t)) { if (!foto) erg.csp.push(t.slice(0, 300)) } else if (m.type() === 'error') erg.konsole.push(t.slice(0, 200)) })
    p.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
    p.on('crash', () => erg.fehler.push('Seite abgestürzt'))
    p.on('dialog', d => { erg.fehler.push('Dialog des Browsers: ' + d.message()); d.dismiss() })
  }
  beobachten(page)
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  const da = (sel, optionen) => page.locator(sel, optionen).first().waitFor()
  const text = async (loc) => (await (typeof loc === 'string' ? page.locator(loc).first() : loc).innerText()).replace(/\s+/g, ' ')
  const blatt = page.locator('dialog.blatt[open]'), timer = page.locator('dialog.timer[open]')
  const phase = () => timer.getAttribute('data-phase')
  const inPhase = (p) => da(`dialog.timer[data-phase="${p}"]`)
  const signale = async () => ((await timer.getAttribute('data-signale')) || '').split(',').filter(Boolean)
  const wort = () => text(timer.locator('.timer-wort')), uhr = () => text(timer.locator('.uhr')), stand = () => text(timer.locator('.timer-stand'))
  const wach = () => page.evaluate(() => window.__wach)
  /** Tippt, bis die Folge eintritt: Die Einheit übergeht Tipps kurz nach einem Wechsel (Schutz vor dem Doppeltipp). */
  const tippen = async (p, sel, folge) => {
    for (let i = 0; i < 12; i++) {
      await p.locator(sel).first().click()
      if (await p.locator(folge).first().waitFor({ timeout: 700 }).then(() => true, () => false)) return
    }
    throw Error(`Tipp ohne Folge: ${sel} → ${folge}`)
  }
  /** Signaltest mit dieser Antwort; ohne ihn gibt es keinen Knopf zum Starten. */
  const ton = async (antwort) => { await timer.locator('[data-ton="pruefen"]').click(); await timer.locator(`[data-ton="${antwort}"]`).click() }
  const anhalten = async () => page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const ich = await api('GET', '/ich')
    const daten = () => api('GET', `/benutzer/${ich.id}/daten`)
    const server = async (gilt) => { for (let i = 0; ; i++) { const d = await daten(); if (gilt(d) || i > 100) return d; await page.waitForTimeout(200) } }
    await page.clock.install()
    t0 = Date.now()

    // Eigene Einheit „Grifftraining“: freie Übung ohne vorgegebene Zeiten, Hinweis davor, Dauer sofort sichtbar
    await page.goto(basis + '/#vorlage/neu')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.fill('[data-name]', 'Hängen 35 mm')
    await page.locator('label.feld', { hasText: 'Art' }).locator('select').selectOption('grifftraining')
    await page.click('[data-hinweis-dazu]')
    await blatt.locator('textarea').fill('MonkeyTail Seite 4, verriegelt')
    await blatt.locator('.hauptknopf').click()
    await page.click('[data-dazu]')
    await blatt.locator('input[type=search]').fill('Linebreaker 35 mm, beidarmig')
    await blatt.locator('[data-frei-uebung]').click()
    const feld = (name) => blatt.locator('label.feld', { hasText: name }).locator('input')
    await feld('Haltezeit').waitFor()
    pruefe('Keine vorgegebene Haltezeit, Dauer offen', await feld('Haltezeit').inputValue() === '' && (await text(blatt)).includes('Dauer offen'), await text(blatt))
    pruefe('Entlastung erst mit Hängen', await feld('Entlastung').isDisabled())
    for (const [name, wert] of [['Sätze', 2], ['Haltezeit', 7], ['Hänge je Satz', 3], ['Entlastung', 3], ['Satzpause', 20]]) { await feld(name).fill(String(wert)); await feld(name).press('Tab') }
    await blatt.locator('p', { hasText: /^Mit Timer: ≈ 1 min$/ }).waitFor()
    await bild('block')
    await blatt.locator('.hauptknopf').click()
    await page.click('[data-sichern]')
    await da('[data-pruefung="PRUEFUNG"]')
    pruefe('Als Grifftraining gespeichert', (await text('.buehne')).includes('Grifftraining Hängen 35 mm'), await text('.buehne'))
    const vorlage = (await server(d => d.vorlage.length)).vorlage[0]
    pruefe('Vorlage auf dem Server', vorlage.daten.art === 'grifftraining' && vorlage.daten.bloecke.find(b => b.art === 'uebung').soll.intervall.haenge === 3, vorlage.daten)

    // Am Tag vor dem Bouldern bleiben die Finger frei: Die Einheit startet nicht
    const morgen = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date(Date.now() + 86400e3)), termin = crypto.randomUUID()
    const sporttag = (geloescht) => api('POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: 'sporttag', id: termin, geloescht, geaendert_geraet: new Date().toISOString(), daten: geloescht ? null : { art: 'bouldern', name: null, datum: morgen, beginn: null, ende: null, status: 'geplant', intensitaet: null, gemeldet_am: null, notiz: null, bereiche: [] } }] })
    await sporttag(false)
    await page.reload()
    await da('[data-pruefung="PRUEFUNG"] [data-status="gesperrt"]', { hasText: 'Morgen ist ein Bouldertermin' })
    pruefe('Vor dem Bouldertag: kein Start', await page.locator('.daumen .hauptknopf').getAttribute('aria-disabled') === 'true', await text('.daumen'))
    await sporttag(true)
    await page.reload()
    await da('[data-pruefung="PRUEFUNG"] [data-status="ok"]')
    await page.click('[data-starten]')
    await da('[data-stufe="satz"]')
    pruefe('Einheit: geplante Hänge', (await text('.satz-titel')) === 'Satz 1 von 2 · geplant 3 Hänge je 7 s', await text('.satz-titel'))
    schritt('Grifftraining angelegt und gestartet')

    // Ein Timer je Gerät: Der zweite Tab sagt, warum er keinen öffnet
    await tippen(page, '[data-timer]', 'dialog.timer[open]')
    pruefe('Vorbereiten: Aufbau, Ton prüfen statt Starten', await phase() === 'vorbereiten' && (await text(timer)).includes('MonkeyTail Seite 4, verriegelt') && !(await page.locator('[data-los]').count()), await text(timer))
    const page2 = await ctx.newPage(); beobachten(page2)
    await page2.goto(page.url())
    await page2.locator('[data-stufe="satz"]').waitFor()
    await tippen(page2, '[data-timer]', 'dialog.timer[open]')
    await page2.locator('dialog.timer', { hasText: 'Auf diesem Gerät ist schon ein Timer offen' }).waitFor()
    pruefe('Zweiter Tab: kein zweiter Timer', !(await page2.locator('[data-ton], [data-los]').count()))
    await page2.close()

    // Signaltest: „Nein“ sperrt den Start, „Ja, gehört“ gibt ihn frei
    await ton('nein')
    await timer.locator('.meldung', { hasText: 'Ohne hörbare Signale startet der Timer nicht.' }).waitFor()
    pruefe('„Nein“ im Signaltest: kein Start', !(await page.locator('[data-los]').count()))
    await ton('ja')
    await page.locator('[data-los]').waitFor()
    pruefe('Signaltest: vier Tonfolgen', String((await signale()).slice(-4)) === 'test:halten,test:entlasten,test:pause,test:ende', await signale())
    schritt('zweiter Tab, Signaltest')

    // Ohne Netz: Neuladen im Hang hält an, der Ton ist neu zu prüfen; Verwerfen schreibt nichts, danach gilt der Signaltest wieder von vorn
    await ctx.setOffline(true)
    await anhalten()
    await page.click('[data-los]')
    await inPhase('vorlauf')
    await page.clock.runFor(10300)
    await inPhase('halten')
    await page.clock.resume()
    await page.reload()
    await inPhase('unterbrochen')
    pruefe('Neu geladen: angehalten, erst Ton prüfen', (await text(timer)).includes('Die Seite wurde neu geladen.') && !(await page.locator('[data-fortsetzen]').count()) && await page.locator('[data-ton="pruefen"]').count() === 1, await text(timer))
    await timer.locator('[data-beenden]').click()
    await inPhase('ergebnis')
    pruefe('Gestoppt', await wort() === 'Gestoppt')
    await timer.locator('[data-verwerfen]').click()
    await blatt.locator('[data-ja]').click()
    await timer.waitFor({ state: 'detached' })
    pruefe('Verworfen: kein Satz', await page.locator('[data-stufe="satz"]').count() === 1 && !(await page.locator('[data-aendern]').count()))
    await page.reload()
    await da('[data-stufe="satz"]')
    pruefe('Verworfen: kein gemerkter Timer', !(await timer.count()))
    await ctx.setOffline(false)
    await tippen(page, '[data-timer]', 'dialog.timer[open]')
    pruefe('Der Signaltest gilt nur für einen Lauf', !(await page.locator('[data-los]').count()))
    await ton('ja')
    await page.locator('[data-los]').waitFor()
    schritt('ohne Netz: Neuladen hält an, Verwerfen schreibt nichts')

    // Ablauf mit angehaltener Uhr: Vorlauf mit Zählen, Startton, Halten, Doppelzeichen beim Entlasten, Bildschirm wach
    await anhalten()
    const vorStart = (await signale()).length
    await page.click('[data-los]')
    await inPhase('vorlauf')
    pruefe('Vorlauf „Bereit“, 10 s', await wort() === 'Bereit' && await uhr() === '10', [await wort(), await uhr()])
    // Preact führt Effekte nach dem Zeichnen aus (Animation Frame): Der Takt beginnt knapp nach dem Start, daher 300 ms Spielraum
    await page.clock.runFor(10300)
    pruefe('Halten nach 10 s, Hang 1 von 3', await phase() === 'halten' && await wort() === 'Halten' && await stand() === 'Satz 1 von 2 · Hang 1 von 3', [await phase(), await stand()])
    pruefe('Zählen und Startton', String((await signale()).slice(vorStart)) === 'zaehlen,zaehlen,zaehlen,halten', await signale())
    pruefe('Bildschirm wach', JSON.stringify(await wach()) === '{"an":1,"aus":0}', await wach())
    await bild('halten')
    await page.clock.runFor(7000)
    pruefe('Entlasten nach 7 s', await phase() === 'entlasten' && (await signale()).at(-1) === 'entlasten', [await phase(), await signale()])
    await bild('entlasten')

    // Hintergrund im zweiten Hang: anhalten, nichts nachspielen, Bildschirmsperre frei
    await page.clock.runFor(4000)
    const vorher = (await signale()).length
    await page.evaluate(() => window.__sichtbar('hidden'))
    await page.clock.runFor(60000)
    await page.evaluate(() => window.__sichtbar('visible'))
    await page.clock.runFor(1000)
    pruefe('Hintergrund: unterbrochen, sicher entlasten', await phase() === 'unterbrochen' && await wort() === 'Unterbrochen · sicher entlasten' && (await signale()).length === vorher, [await phase(), await signale()])
    pruefe('Bildschirmsperre freigegeben', (await wach()).aus === 1, await wach())
    await bild('unterbrochen')

    // Fortsetzen: Die Entlastung bleibt, dann neuer Vorlauf (5 s) vor Hang 3; Hang 2 wird nicht nachgeholt
    await page.click('[data-fortsetzen]')
    await inPhase('entlasten')
    await page.clock.runFor(3300)
    pruefe('Neuer Vorlauf 5 s nach der Entlastung', await phase() === 'vorlauf' && await uhr() === '5', [await phase(), await uhr().catch(() => null)])
    await page.clock.runFor(5300)
    pruefe('Weiter mit Hang 3, Bildschirm wieder wach', (await stand()).includes('Hang 3 von 3') && (await wach()).an === 2, [await stand(), await wach()])

    // Zeitlücke (Bildschirm gesperrt, Tab eingefroren): ein Takt erst nach 30 s
    await page.clock.runFor(2000)
    const vorLuecke = (await signale()).length
    await page.clock.fastForward(30000)
    await page.clock.runFor(300)
    pruefe('Zeitlücke: unterbrochen, nichts nachgespielt', await phase() === 'unterbrochen' && (await text(timer)).includes('lief eine Weile nicht') && (await signale()).length === vorLuecke, [await phase(), await signale()])

    // Fortsetzen: Die Satzpause bleibt und lässt sich verlängern, dann Vorlauf mit „Bereit“ vor Satz 2, der bis „Fertig“ durchläuft
    await page.click('[data-fortsetzen]')
    await inPhase('satzpause')
    await page.click('[data-plus]')
    pruefe('Satzpause 20 s, um 15 s verlängert', await wort() === 'Pause' && await uhr() === '35', [await wort(), await uhr()])
    await page.clock.runFor(35300)
    pruefe('Vorlauf nach der Satzpause mit „Bereit“', await phase() === 'vorlauf' && (await signale()).at(-1) === 'bereit', [await phase(), await signale()])
    await page.clock.runFor(5300)
    pruefe('Weiter mit Satz 2', (await stand()).includes('Satz 2 von 2'), await stand())
    await page.clock.runFor(7000 + 3000 + 7000 + 3000 + 7000 + 500)
    const ergebnis = await text(timer)
    pruefe('Ergebnis: abgespielt und unterbrochen', await phase() === 'ergebnis' && (await signale()).at(-1) === 'ende' && ergebnis.includes('Abgespielt: 4 von 6 Hängen') && ergebnis.includes('2 unterbrochen'), ergebnis.slice(0, 300))
    await bild('ergebnis')
    pruefe('Vor der Antwort steht nichts im Verlauf', !(await page.locator('main [data-aendern]').count()) && !(await daten()).satz.length)
    schritt('Ablauf mit Unterbrechungen', { signale: (await signale()).length })

    // „Erledigt“ schreibt die Hänge als Sätze; der Doppeltipp schreibt nichts doppelt und beendet nicht die Einheit dahinter
    await timer.locator('[data-antwort="erledigt"]').dblclick()
    await timer.waitFor({ state: 'detached' })
    await page.clock.resume()
    await da('[data-stufe="fertig"]')
    const d = await server(x => x.satz.length >= 2 && x.rueckmeldung.length)
    const saetze = d.satz.map(x => [x.daten.nr, x.daten.wiederholungen, x.daten.dauer_s].join(' ')).sort()
    pruefe('Server: Sätze mit Hängen, eine Antwort', String(saetze) === '1 1 7,2 3 7' && d.rueckmeldung.map(r => r.daten.wert).join() === 'erledigt' && !d.einheit[0].daten.beendet_am, { saetze, antworten: d.rueckmeldung.length, ende: d.einheit[0].daten.beendet_am })
    await tippen(page, '[data-beenden]', '[data-ende]')
    pruefe('Ende: Hänge je Satz', /1 × 7 s, 3 × 7 s · Erledigt/.test(await text('[data-eu]')), await text('[data-eu]'))
    await bild('ende')
    schritt('Antwort und Abgleich', { saetze })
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
