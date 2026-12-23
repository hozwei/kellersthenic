// Browserprüfung Coach im Alltag: Ziel mit Kriterium und Ausgangswert, Weg zu einer Zielübung (ein Schritt je Vorschlag), Wunschtage und
// Zeitfenster, andere Aktivität mit Anstrengung und Bereichen (Erholung unter „Warum diese Einheit?“), „Heute ist etwas anders“ (Geräte
// nicht da, lieber ruhig, Notiz; mit und ohne Netz gleich; etwas tut weh), „Heute frei“ setzen und aufheben, Rückfrage zu einem
// offenen Bouldertag, Bouldereintrag bearbeiten, die Tage im Rückblick, Ziel erreicht, laufende Einheit hält den Vorschlag auf, „Stopp,
// etwas tut weh“ bis „Geklärt“, „Nur mit dem eigenen Körper“.
// Aufruf: [ENGINE=webkit] node alltagtest.cjs http://127.0.0.1:18080 <ergebnis.json oder Ordner>   (frischer Server, echter Katalog)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const engine = process.env.ENGINE || 'chromium'
const [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = ziel.endsWith('.json') ? ziel : path.join(ziel, 'alltagtest.json')
const erg = { engine, schritte: [], pruefungen: [], csp: [], fehler: [], konsole: [] }
let t0 = Date.now()
const schritt = (name, mehr = {}) => { const s = +((Date.now() - t0) / 1e3).toFixed(1); erg.schritte.push({ schritt: name, s, ...mehr }); console.log('--', name, s + ' s', JSON.stringify(mehr)); t0 = Date.now() }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'OK  ' : 'FEHL', name, ok || wert === undefined ? '' : JSON.stringify(wert)) }
const ZIELUEBUNG = 'UEB-000043' // Klimmzug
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
  const text = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ')
  const blatt = page.locator('dialog[open]')
  const feld = (name) => blatt.locator('label.feld', { hasText: name }).locator('input, select, textarea')
  const meldung = (t) => da('.streifen', { hasText: t })
  const tag = (n) => new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE }).format(new Date(Date.now() + n * 86400e3)), heute = tag(0), wochentag = new Date(heute + 'T12:00:00Z').getUTCDay()
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const ich = await api('GET', '/ich')
    const keller = (await api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    await api('POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
    await api('POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
    await api('POST', '/geraete', { ort_id: keller, typ: 'sprossenwand', name: 'Sprossenwand' })
    const daten = () => api('GET', `/benutzer/${ich.id}/daten`)
    /** Wartet, bis die Daten auf dem Server die Bedingung erfüllen (alles übertragen); sonst der letzte Stand. */
    const server = async (gilt) => { for (let i = 0; ; i++) { const d = await daten(); if (gilt(d) || i > 100) return d; await page.waitForTimeout(200) } }
    const zustand = (d, k) => d.coach_zustand.find(z => z.daten.schluessel === k)?.daten.daten
    const entscheidung = (d) => d.entscheidung.map(e => e.daten).sort((a, b) => (a.zeit < b.zeit ? 1 : -1))[0]?.daten
    /** Zeilen, die ein anderes Gerät abgeglichen hat. */
    const anderswo = async (...aenderungen) => { const r = await api('POST', '/abgleich', { seit: 0, aenderungen }); pruefe('Zeilen vom anderen Gerät angenommen', r.ergebnisse.every(x => x.status === 'ok'), r.ergebnisse) }
    t0 = Date.now()

    // Geräte: alle wählen; die Auswahl geht von selbst an den Server
    await page.goto(basis + '/#geraete')
    await page.click('[data-alle]')
    await da('.buehne-fuss', { hasText: 'Gespeichert' })
    pruefe('Drei Geräte gewählt', /^3 ?von 3 Geräten$/.test(await text('.riesig')) && (await api('GET', '/geraete')).orte[0].geraete.flatMap(g => g.funktionen).filter(f => f.gewaehlt).length >= 10, await text('.riesig'))
    await page.evaluate(() => navigator.serviceWorker.ready)
    schritt('Geräte gewählt')

    // Ziel mit persönlichem Kriterium und Ausgangswert; dazu ein Unterziel mit seinem Weg
    await zu('ziele')
    await page.click('[data-ziel-neu]')
    await feld('Ziel').selectOption('kraft')
    await feld('In deinen Worten').fill('Stärker werden')
    await feld('Woran merkst du').fill('Zehn Klimmzüge am Stück')
    await feld('Ausgangswert').fill('Drei Klimmzüge')
    await blatt.locator('[data-ziel-sichern]').click()
    await da('.buehne', { hasText: 'Erreicht, wenn: Zehn Klimmzüge am Stück' })
    await page.click('[data-ziel]')
    pruefe('Ziel mit Kriterium und Ausgangswert', /Kraft aufbauen.*Zehn Klimmzüge am Stück.*Am Anfang Drei Klimmzüge/.test(await text('dialog[open] .kennzeilen')), await text('dialog[open] .kennzeilen'))
    await page.keyboard.press('Escape')
    await page.click('[data-unterziel-neu]')
    await page.locator('input[type=search]').fill('klimmzug')
    await page.locator(`[data-waehlen="${ZIELUEBUNG}"]`).click()
    await page.click('[data-unterziel-sichern]')
    await page.click('[data-unterziel-aktiv] .berg-link')
    await da('[data-schritt]')
    const weg = await page.locator('[data-schritt]').evaluateAll(l => l.map(e => e.dataset.schritt))
    pruefe('Weg zum Unterziel: genau ein Schritt des Strangs ist dran', weg.length > 1 && weg.filter(x => x === 'jetzt').length === 1, weg)
    await bild('weg')
    // Wer weitergeht, während der Vorschlag entsteht, bleibt auf seiner Seite; unter „Heute“ wartet er, mit einem Schritt zum Ziel
    await zu('start')
    const antwort = page.waitForResponse(/\/coach\/vorschlag$/)
    await page.click('[data-vorschlagen]')
    await zu('ziele/zeiten')
    await antwort
    await page.waitForTimeout(500)
    pruefe('Kein Sprung zurück zu „Heute“', await page.evaluate(() => location.hash) === '#ziele/zeiten')
    await zu('start')
    await da('[data-vorschlag]')
    pruefe('Vorschlag mit genau einem Schritt zum Unterziel', await page.locator('[data-vorschlag] [data-unterziel-block]').count() === 1 && /Klimmzug ·/.test(await text('[data-unterziel-block]')), await page.locator('[data-unterziel-block]').allInnerTexts())
    schritt('Ziel und Weg dorthin', { schritte: weg.length })

    // Wunschtag, Zeitfenster (falsche Zeiten werden abgelehnt), Häufigkeit
    await zu('ziele/zeiten')
    await page.locator(`label:has([data-wunschtag="${wochentag}"])`).click()
    await page.click('[data-fenster-neu]')
    await feld('Tag').selectOption(String(wochentag))
    await feld('Von').fill('23:59')
    await feld('Bis').fill('00:00')
    await blatt.locator('[data-fenster-sichern]').click()
    await blatt.locator('.meldung', { hasText: 'Das Ende muss nach dem Beginn liegen.' }).waitFor()
    await feld('Von').fill('00:00')
    await feld('Bis').fill('23:59')
    await blatt.locator('[data-fenster-sichern]').click()
    await da('[data-fenster]', { hasText: '00:00 – 23:59' })
    await page.locator('label.feld', { hasText: 'Gewünschte Trainingstage' }).locator('select').selectOption('3')
    const w = zustand(await server(d => zustand(d, 'wunsch')?.haeufigkeit === 3), 'wunsch')
    pruefe('Wunschtag, Zeitfenster, Häufigkeit gespeichert', String(w.tage) === String(wochentag) && w.fenster.map(f => [f.tag, f.von, f.bis].join(' ')).join() === wochentag + ' 00:00 23:59' && w.haeufigkeit === 3, w)
    schritt('Wunschtag, Zeitfenster, Häufigkeit')

    // Andere Aktivität heute: erledigt, normal, Zug
    await zu('ziele/sporttage')
    await page.click('[data-termin-neu]')
    await blatt.locator('label', { hasText: 'Andere Aktivität' }).click()
    await feld('Welche Aktivität?').fill('Rudern')
    await feld('Tag').fill(heute)
    await blatt.locator('label.schalter', { hasText: 'Schon erledigt' }).click()
    await blatt.locator('label', { hasText: /^normal$/ }).click()
    await blatt.locator('label:has([data-sport-bereich="zug"])').click()
    await bild('aktivitaet')
    await blatt.locator('[data-termin-sichern]').click()
    await da('[data-sporttag]', { hasText: 'Rudern' })
    const rudern = (await server(d => d.sporttag.length)).sporttag[0]?.daten
    pruefe('Andere Aktivität gespeichert', rudern?.status === 'stattgefunden' && rudern.intensitaet === 'regulaer' && rudern.bereiche.join() === 'zug', rudern)
    schritt('andere Aktivität mit Anstrengung und Bereich')

    // Heute: Zeitfenster und Wunsch der Woche; der Vorschlag kommt ohne den Schritt zur Zielübung, solange der Zug sich erholt
    await zu('start/neu')
    await da('.buehne', { hasText: 'Dein Zeitfenster geht bis 23:59 Uhr' })
    await da('main', { hasText: 'Diese Woche 0 von 3 gewünschten Trainingstagen' })
    await page.locator('.schnellwahl label', { hasText: /^30$/ }).click()
    await page.click('[data-vorschlagen]')
    await da('[data-vorschlag]')
    pruefe('Kein Schritt zur Zielübung, solange der Zug sich erholt', !(await page.locator('[data-vorschlag] .folge').count()))
    await page.click('[data-warum]')
    pruefe('Warum: Zug noch in Erholung, mit Zeitpunkt', /Noch in Erholung Zugmuskulatur frühestens \S+, \d\d\.\d\d\., \d\d:\d\d/.test(await text('dialog[open] .blatt-inhalt')), await text('dialog[open] .blatt-inhalt'))
    await bild('warum')
    await page.keyboard.press('Escape')
    const ohneGeraet = (d) => entscheidung(d)?.ausgeschlossen?.geraet?.anzahl || 0
    const vorher = ohneGeraet(await server(d => entscheidung(d)))
    schritt('Vorschlag mit Zeitfenster und Erholung', { ohne_geraet: vorher })

    // Heute ist etwas anders: zwei Geräte nicht da, lieber ruhig, Notiz
    await page.click('a.eingabe-zeile')
    await page.click('[data-anders]')
    await blatt.locator('summary', { hasText: 'Ein Gerät ist heute nicht da' }).click()
    pruefe('Alle Geräte des Orts zur Wahl', String(await blatt.locator('details .zeilenwahl label').allInnerTexts()) === 'Kraftstation,Kurzhanteln,Sprossenwand', await blatt.locator('details .zeilenwahl label').allInnerTexts())
    for (const g of ['Kraftstation', 'Sprossenwand', 'Heute lieber ruhig']) await blatt.locator('.zeilenwahl label', { hasText: g }).click()
    await feld('Sonst noch etwas').fill('Wenig Schlaf')
    await bild('anders')
    await blatt.locator('.hauptknopf').click()
    await da('[data-anders]', { hasText: 'lieber ruhig · 2 Geräte fehlen · mit Notiz' })
    await page.click('[data-vorschlagen]')
    await da('[data-vorschlag], [data-art]')
    let d = await server(x => entscheidung(x)?.anfrage.heute.notiz)
    const nachher = ohneGeraet(d), h = zustand(d, 'heute')
    pruefe('Angaben für heute wirken im Server', nachher > vorher && h.geraete.length === 2 && h.ruhig && entscheidung(d).anfrage.heute.ruhig && entscheidung(d).anfrage.heute.notiz === 'Wenig Schlaf', { vorher, nachher, h, anfrage: entscheidung(d).anfrage })
    // Ohne Netz plant das Gerät mit denselben Angaben
    await ctx.setOffline(true)
    await page.click('a.eingabe-zeile')
    await page.click('[data-vorschlagen]')
    await da('[data-vorschlag], [data-art]')
    await ctx.setOffline(false)
    d = await server(x => entscheidung(x)?.offline)
    pruefe('Ohne Netz dieselbe Gerätewahl', entscheidung(d).offline && ohneGeraet(d) === nachher, { nachher, ohne_netz: ohneGeraet(d) })
    // Etwas tut weh: kein Vorschlag, bis die Person es zurücknimmt
    await page.click('a.eingabe-zeile')
    await page.click('[data-anders]')
    await blatt.locator('.zeilenwahl label', { hasText: 'Etwas tut weh' }).click()
    await da('h1', { hasText: 'Heute kein Training' })
    pruefe('Etwas tut weh: Notruf statt Vorschlag', /112/.test(await text('main')) && !(await page.locator('dialog[open], [data-vorschlagen], [data-starten]').count()), await text('main'))
    await page.click('[data-geklaert]')
    await da('[data-vorschlagen]')
    schritt('Heute ist etwas anders, mit und ohne Netz', { ohne_geraet: nachher })

    // Heute frei: kein Vorschlag; Rückgängig holt den offenen zurück; „Doch trainieren“ führt zur Frage
    await page.click('[data-vorschlagen]')
    await page.click('a.eingabe-zeile')
    await page.click('[data-frei]')
    await da('h1', { hasText: 'Heute frei' })
    pruefe('Kein Vorschlagsknopf an einem freien Tag', !(await page.locator('[data-vorschlagen], [data-starten]').count()))
    await bild('frei')
    await page.locator('.streifen button').click()
    await da('[data-vorschlagen]')
    await zu('start')
    await da('[data-vorschlag], [data-art]')
    await zu('start/neu')
    await page.click('[data-frei]')
    await page.click('[data-frei-zurueck]')
    await da('[data-vorschlagen]')
    schritt('Heute frei gesetzt und aufgehoben')

    // Ungeklärter Bouldertag von gestern: Der Coach fragt einmal, „Nein“ gilt sofort
    const gestern = crypto.randomUUID()
    await anderswo({ tabelle: 'sporttag', id: gestern, daten: { art: 'bouldern', name: null, datum: tag(-1), beginn: null, ende: null, status: 'geplant', intensitaet: null, gemeldet_am: null, notiz: null, bereiche: [] } })
    await page.reload()
    await page.click('[data-vorschlagen]')
    await da('[data-rueckfrage]', { hasText: 'Warst du gestern wie geplant bouldern?' })
    await bild('rueckfrage')
    await page.locator('[data-rueckfrage] button', { hasText: 'Nein' }).click()
    await page.locator('[data-rueckfrage]').waitFor({ state: 'detached' })
    const status = (d) => d.sporttag.find(s => s.id === gestern)?.daten.status
    pruefe('Nein: der Termin fiel aus', status(await server(d => status(d) !== 'geplant')) === 'ausgefallen')
    await page.click('a.eingabe-zeile')
    schritt('Rückfrage zum offenen Bouldertag')

    // Heute gebouldert, erneuter Tipp öffnet den Eintrag; „Doch nicht gebouldert“ nimmt ihn heraus
    await page.click('[data-gebouldert="nein"]')
    await page.click('[data-gebouldert="ja"]')
    await blatt.locator('label', { hasText: /^leicht$/ }).click()
    await blatt.locator('[data-fertig]').click()
    const boulder = (x) => x.sporttag.find(s => s.daten.art === 'bouldern' && s.daten.datum === heute)?.daten
    pruefe('Anstrengung am Bouldereintrag', boulder(await server(x => boulder(x)?.intensitaet))?.intensitaet === 'leicht')
    await page.click('[data-gebouldert="ja"]')
    await blatt.locator('[data-doch-nicht]').click()
    await da('[data-gebouldert="nein"]')
    await page.locator('.streifen button').click()
    await da('[data-gebouldert="ja"]')
    schritt('Bouldereintrag bearbeitet')

    // Was war: Tagesband auf „Heute“, Tagebuch unter „Training“, Woche unter „Fortschritt“
    pruefe('Heute: der Tag im Band', (await page.locator('.tagesband li[aria-current="date"] .nur-vorleser').textContent()).includes('gebouldert'))
    await zu('training')
    await da('.tagebuch')
    pruefe('Training: Rudern und Bouldern im Tagebuch', /Rudern normal/.test(await text('.tagebuch')) && /Bouldern leicht/.test(await text('.tagebuch')), await text('.tagebuch'))
    await zu('fortschritt')
    await da('.buehne', { hasText: 'Diese Woche hast du gebouldert' })
    schritt('Rückblick auf die Tage')

    // Ziel erreicht und beibehalten; „Klappt noch nicht“ ohne Trainingserfolge; persönliche Abstände
    await zu('ziele')
    await page.click('[data-ziel]')
    await blatt.locator('[data-erreicht]').click()
    await blatt.locator('[data-wahl="beibehalten"]').click()
    await da('section:has(h2:text-is("Erreicht")) li', { hasText: 'Stärker werden' })
    await page.click('[data-ziel]')
    await blatt.locator('.kennzeilen', { hasText: 'Zuletzt erreicht' }).waitFor()
    await blatt.locator('[data-klappt]').click()
    await blatt.locator('p', { hasText: 'Für eine andere Wahl fehlen noch bestätigte passende Übungen' }).waitFor()
    pruefe('Ohne Trainingserfolge keine andere Vorbereitung', !(await blatt.locator('[data-vorbereitung]').count()))
    await page.keyboard.press('Escape')
    const z = (await server(x => x.ziel[0]?.daten.erfolge?.length)).ziel[0].daten
    pruefe('Erfolg gespeichert, Ziel bleibt aktiv', z.erfolge.length === 1 && z.aktiv && !z.abschluss && !z.uebung_id, z)
    await zu('ziele/abstaende')
    await da('main', { hasText: 'Einen Abstand kannst du für Übungen wählen, die du schon gemacht hast.' })
    schritt('Ziel erreicht und beibehalten')

    // Eine laufende Einheit (von einem anderen Gerät) hält den Vorschlag auf; wegen Beschwerden beendet plant der Coach erst nach „Geklärt“
    const eid = crypto.randomUUID()
    await anderswo(
      { tabelle: 'einheit', id: eid, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: 'Frei', ort_id: null, begonnen_am: new Date().toISOString(), beendet_am: null, regelversion: null, katalogstand: null, notiz: null } },
      { tabelle: 'einheit_uebung', id: crypto.randomUUID(), daten: { einheit_id: eid, reihenfolge: 0, uebung_quelle: 'frei', uebung_id: null, uebung_version: null, name: 'Seilspringen', soll: { saetze: 1, wiederholungen: 20 }, heute: {}, notiz: null } })
    await page.reload()
    await zu('start/neu')
    await da('[data-laufend]', { hasText: 'Seilspringen' })
    pruefe('Laufende Einheit: kein Vorschlagsknopf', !(await page.locator('[data-vorschlagen]').count()))
    await bild('laufend')
    await zu('uebungen')
    await page.locator('.streifen-lauf').click()
    await page.click('[data-mehr]')
    await blatt.locator('[data-stopp]').click()
    await blatt.locator('[data-beschwerden]').click()
    await da('[data-ende]')
    await zu('start')
    await da('h1', { hasText: 'Sind deine Beschwerden geklärt?' })
    pruefe('Offene Beschwerden: kein Vorschlagsknopf', !(await page.locator('[data-vorschlagen], [data-starten]').count()))
    await bild('beschwerden')
    await page.click('[data-geklaert]')
    await da('[data-vorschlagen]')
    schritt('laufende Einheit, Stopp wegen Beschwerden, geklärt')

    // „Nur mit dem eigenen Körper und Alltagshilfen“: keine Wand im Bestand, also alles abgewählt
    await zu('geraete')
    await page.click('[data-nur-koerper]')
    await blatt.locator('[data-ja]').click()
    await da('.buehne-fuss', { hasText: 'Gespeichert' })
    pruefe('Nur eigener Körper', /^0 ?von 3 Geräten$/.test(await text('.riesig')) && !(await page.locator('[data-funktion]:checked').count()), await text('.riesig'))
    schritt('nur eigener Körper')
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
