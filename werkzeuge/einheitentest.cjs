// Browserprüfung „Eigene Einheiten“: Editor (mehrere Übungen auf einmal, Umfang je Übung, Widerspruch, fehlendes Gerät, Dauer und
// Bereiche, Ziel, Entwurf überlebt das Verlassen, Fassung), Grifftraining mit Aufbau am Board, freie Übung mit Wiederholungen oder
// Zeit; „Heute verwenden“ mit Tagesprüfung und kürzerer Fassung; in der Einheit tauschen ohne Kreis, auslassen und zurücknehmen,
// ausblenden, „Zu schwer“ mit Rückfrage; Bilanz; „wie zuletzt“ mit bestätigten Änderungen; dieselbe Bestätigung auf zwei Geräten
// (eine Zeile); Änderungen in die eigene Einheit übernehmen, Erfolgssatz; Ausgeblendetes; noch einmal, behalten, nachtragen;
// Bouldertag sperrt wie beim Vorschlag.
// Aufruf: [ENGINE=webkit] [SKALA=2] node einheitentest.cjs http://127.0.0.1:18081 <ergebnis.json oder Ordner>
//   Playwright aus einem node_modules oder KS_PLAYWRIGHT=<Pfad>. Keine Grafikkarte nötig.
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog haben.
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const crypto = require('crypto'), fs = require('fs'), path = require('path')
const engine = process.env.ENGINE || 'chromium'
const [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = /\.json$/.test(ziel) ? ziel : path.join(ziel, 'einheitentest.json')
const erg = { engine, schritte: [], csp: [], fehler: [], konsole: [] }
const uuid = () => crypto.randomUUID()
const pruefe = (b, text) => { if (!b) throw Error('Prüfung fehlgeschlagen: ' + text) }
const schritt = (s, extra = {}) => { erg.schritte.push({ schritt: s, ...extra }); console.log('✓', s, JSON.stringify(extra)) }
/** Wartet, bis der Server liefert, was fn erwartet. Abgleiche nimmt er 120 je Minute an, die App braucht davon selbst einige. */
const bis = async (fn, was, ms = 20000) => {
  for (const ende = Date.now() + ms; ;) {
    const x = await fn()
    if (x) return x
    if (Date.now() > ende) throw Error('Zeit abgelaufen: ' + was)
    await new Promise(r => setTimeout(r, 900))
  }
}
let knipst = 0

;(async () => {
  const browser = await pw[engine].launch()
  const opt = { viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.SKALA || 1), isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'dark', serviceWorkers: 'allow' }
  const neueSeite = async (c) => {
    const p = await c.newPage()
    p.setDefaultTimeout(15000)
    p.on('console', m => {
      const t = m.text()
      if (/Content.Security.Policy|Refused to/i.test(t)) { if (!(knipst && /apply a stylesheet/.test(t))) erg.csp.push(t.slice(0, 300)) } // in WebKit legt Playwright je Bild ein leeres <style> an
      else if (m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(t)) erg.konsole.push(t.slice(0, 200))
    })
    p.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
    return p
  }
  const ctx = await browser.newContext(opt), page = await neueSeite(ctx)
  const api = huelle(async (c, methode, pfad, daten) => {
    const r = await c.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  let ich
  const senden = async (aenderungen) => { const r = await api(ctx, 'POST', '/abgleich', { seit: 0, benutzer_id: ich.id, aenderungen }); pruefe(r.ergebnisse.every(e => e.status === 'ok'), 'Abgleich: ' + JSON.stringify(r.ergebnisse)) }
  const zeilen = async (tabelle) => (await api(ctx, 'POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen.filter(z => z.tabelle === tabelle && !z.geloescht)
  const vorlage = async (id) => (await zeilen('vorlage')).find(z => z.id === id)
  const uebungen = async (eid) => (await zeilen('einheit_uebung')).filter(z => z.daten.einheit_id === eid).sort((a, b) => a.daten.reihenfolge - b.daten.reihenfolge)

  const bild = async (n) => { knipst++; try { await page.screenshot({ path: ausgabe.replace(/\.json$/, '-' + n + '.png') }) } finally { knipst-- } }
  const zu = (hash, p = page) => p.evaluate(h => { location.hash = h }, hash)
  const klick = (sel, p = page) => p.locator(sel).click()
  /** Sichtbarer Text in einer Zeile, geschützte Leerzeichen als gewöhnliche. */
  const text = async (sel) => (await page.locator(sel).innerText()).replace(/\s+/g, ' ')
  const feld = (label) => page.locator('dialog[open] label', { hasText: label }).locator('input, select, textarea')
  const eintragen = async (label, wert) => { await feld(label).fill(String(wert)); await feld(label).press('Tab') }
  const blattFertig = async () => { await klick('dialog[open] .blatt-fuss .hauptknopf'); await page.waitForFunction(() => !document.querySelector('dialog[open]')) }
  const blattZu = async () => { await klick('dialog[open] .blatt-kopf button'); await page.waitForFunction(() => !document.querySelector('dialog[open]')) }
  const suchen = (s) => page.locator('dialog[open] input[type=search]').fill(s)
  const geprueft = () => page.waitForSelector('[data-pruefung]:not([data-pruefung=laeuft])')
  const starten = async () => { await geprueft(); await klick('[data-starten]'); await page.waitForSelector('[data-stufe]'); return page.url().split('#einheit/')[1] }
  // Nach jedem Schritt nimmt die Einheit 600 ms lang keinen Tipp an (Schutz vor dem Doppeltipp).
  const tipp = async (sel, p = page) => { await p.waitForTimeout(650); await klick(sel, p) }
  /** Übung nr (ab 1) zur aktuellen machen, über „Alle Übungen“. */
  const gehe = async (nr) => { await klick('[data-alle]'); await page.locator('dialog[open] [data-uebung]').nth(nr - 1).click() }
  const mehr = async (knopf) => { await klick('[data-mehr]'); await klick(`dialog[open] ${knopf}`) }
  const kandidaten = async () => { await page.waitForSelector('dialog[open] [data-tausch-andere]'); await page.waitForFunction(() => !document.querySelector('dialog[open] .laden')); return page.locator('[data-kandidat]').evaluateAll(l => l.map(x => x.dataset.kandidat)) }
  const abgleichen = (p = page) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  try {
    await api(ctx, 'POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api(ctx, 'POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    ich = await api(ctx, 'GET', '/ich')
    const keller = (await api(ctx, 'POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    await api(ctx, 'POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
    await api(ctx, 'POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
    const zielId = uuid()
    await senden([{ tabelle: 'ziel', id: zielId, daten: { art: 'kraft', text: 'Kräftiger ziehen', beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } }])
    await page.goto(basis + '/#geraete')
    await klick('[data-alle]')
    await bis(async () => (await api(ctx, 'GET', '/geraete')).orte[0].geraete.flatMap(g => g.funktionen).filter(f => f.gewaehlt).length >= 9, 'Geräteauswahl')
    await zu('#training')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)

    // 1. Editor
    await klick('[data-vorlage-neu]')
    pruefe(await text('[data-sichern]') === 'Erst eine Übung hinzufügen', 'der Hauptknopf sagt, was fehlt')
    await page.locator('[data-name]').fill('Zugrunde')
    await klick('[data-dazu]'); await suchen('Latzug sitzend'); await klick('[data-waehlen="UEB-000296"]')
    await eintragen('Pause (s)', 60); await blattFertig()
    await klick('[data-hinweis-dazu]'); await feld('Hinweis').fill('Griff umstecken'); await blattFertig()
    await klick('[data-dazu]'); await klick('[data-mehrere]')
    await suchen('Latzug sitzend'); await klick('[data-waehlen="UEB-000298"]')
    await suchen('Frontheben'); await klick('[data-waehlen="UEB-000429"]')
    pruefe(await text('[data-mehrere-sichern]') === '2 Übungen hinzufügen', 'mehrere auf einmal, auch über zwei Suchen')
    await klick('[data-mehrere-sichern]')
    // Widerspruch im Blatt und in der Liste; direkt nach dem Übernehmen weitertippen darf nichts verlieren (teile.jsx, Eingabe)
    await klick('[data-block="2"]'); await eintragen('Wiederholungen', 0)
    await page.locator('dialog[open] .meldung', { hasText: 'keine Arbeitsaufgabe' }).waitFor()
    await blattFertig()
    pruefe((await text('[data-block="2"]')).includes('keine Arbeitsaufgabe'), 'Widerspruch in der Liste')
    await klick('[data-block="2"]'); await eintragen('Wiederholungen', 7); await eintragen('Wiederholungen', 8)
    await page.waitForFunction(() => !document.querySelector('dialog[open] .meldung'))
    pruefe(await feld('Wiederholungen').inputValue() === '8', 'die zweite Eingabe gilt')
    await blattFertig()
    // Eine Übung, für die ein Gerät fehlt: Die Liste sagt es
    await klick('[data-dazu]'); await klick('dialog[open] .textknopf:has-text("In allen Übungen suchen")'); await suchen('Crosstrainer'); await klick('[data-waehlen="UEB-000268"]'); await blattFertig()
    pruefe(/ein Gerät dafür fehlt/.test(await text('[data-block="4"]')), 'fehlendes Gerät: ' + await text('[data-block="4"]'))
    await klick('[data-block="4"]'); await klick('[data-block-weg]')
    const vorschau = await text('.buehne-fuss')
    pruefe(/^etwa \d+ min · /.test(vorschau) && /Zug/.test(vorschau) && /Schulter/.test(vorschau), 'Dauer und Bereiche: ' + vorschau)
    await page.locator('label', { hasText: 'Ziel (freiwillig)' }).locator('select').selectOption(zielId)
    // Verlassen, ohne zu speichern: Der Entwurf bleibt (abgelegt wird er mit dem nächsten Bild)
    await page.waitForFunction(id => localStorage.getItem('ks.entwurf.vorlage.neu')?.includes(id), zielId)
    await zu('#mehr'); await page.waitForSelector('[data-abgleich-zeile]'); await page.goBack()
    await page.waitForSelector('[data-verwerfen]')
    pruefe(await page.locator('[data-name]').inputValue() === 'Zugrunde' && await page.locator('[data-block]').count() === 4, 'Entwurf nach dem Verlassen')
    await bild('editor')
    await klick('[data-sichern]')
    await geprueft()
    const vid = page.url().split('#vorlage/')[1].split('/')[0]
    let v = await bis(() => vorlage(vid), 'Vorlage auf dem Server')
    pruefe(v.daten.fassung === 1 && v.daten.ziel_id === zielId, 'Fassung 1 und Ziel: ' + JSON.stringify([v.daten.fassung, v.daten.ziel_id]))
    await klick('[data-mehr]'); await klick('[data-bearbeiten]')
    await klick('[data-block="0"]'); await eintragen('Wiederholungen', 10); await blattFertig()
    await klick('[data-sichern]')
    v = await bis(async () => { const x = await vorlage(vid); return x.daten.fassung === 2 && x }, 'Fassung 2 nach einer Änderung')
    pruefe(v.daten.bloecke[0].soll.wiederholungen === 10 && v.daten.bloecke[1].text === 'Griff umstecken' && v.daten.bloecke[2].soll.wiederholungen === 8, 'Blöcke: ' + JSON.stringify(v.daten.bloecke))
    schritt('Editor: Übungen, Widerspruch, Gerät, Vorschau, Ziel, Entwurf, Fassung', { vorschau })

    // 2. Grifftraining mit Aufbau am Board
    await zu('#vorlage/neu')
    await page.locator('[data-name]').fill('Board kurz')
    await page.locator('label', { hasText: /^Art/ }).locator('select').selectOption('grifftraining')
    await klick('[data-dazu]'); await suchen('Hängen an der Leiste'); await klick('[data-frei-uebung]')
    await eintragen('Haltezeit', 7); await eintragen('Hänge je Satz', 2); await eintragen('Entlastung', 5)
    pruefe(await page.locator('dialog[open] label', { hasText: /^Griff/ }).count() === 0, 'Griff erst mit Seite')
    await feld('Seite des Boards').selectOption('4'); await feld(/^Griff/).selectOption('lb_m_27')
    await eintragen('Neigung', 0); await blattFertig()
    await klick('[data-sichern]')
    const AUFBAU = 'Board Seite 4 · Linebreaker M · 27 mm · ohne Neigung'
    pruefe((await text('[data-block="0"]')).includes(AUFBAU), 'Aufbau beim Start: ' + await text('[data-block="0"]'))
    const gid = await starten()
    pruefe((await text('[data-stufe=satz]')).includes(AUFBAU), 'Aufbau in der Einheit: ' + await text('[data-stufe=satz]'))
    await bild('griff')
    await klick('[data-timer]')
    pruefe((await text('dialog.timer')).includes(AUFBAU), 'Aufbau im Timer beim Vorbereiten')
    await klick('dialog.timer header button')
    // Ohne eine Eintragung bleibt nichts zurück: Das Menü oben nennt es „abbrechen“
    await klick('[data-mehr]')
    pruefe(/^Einheit abbrechen/.test(await text('dialog[open] [data-einheit-beenden]')) && !await page.locator('dialog[open] [data-einheit-loeschen]').count(), 'leere Einheit abbrechen: ' + await text('dialog[open] [data-einheit-beenden]'))
    await bild('menue-abbrechen')
    await klick('dialog[open] [data-einheit-beenden]')
    await page.waitForFunction(() => location.hash === '#training')
    await bis(async () => !(await zeilen('einheit')).some(z => z.id === gid), 'verworfene Einheit ist weg')
    schritt('Grifftraining mit Seite, Griff und Neigung')

    // Freie Übung im freien Training: Wiederholungen oder Zeit, der Knopf nennt jeweils das andere
    await klick('[data-frei]'); await klick('.daumen [data-dazu]'); await suchen('Wandsitz frei'); await klick('[data-frei-uebung]')
    for (const [name, knopf] of [['wdh', 'Zeit statt Wiederholungen'], ['dauer-beide', 'Wiederholungen statt Zeit']]) {
      await page.waitForSelector(`input[name=${name}]`)
      const steht = await text('.daumen .stillknopf:last-child')
      pruefe(steht === knopf, `bei ${name} steht „${steht}“ statt „${knopf}“`)
      await klick('.daumen .stillknopf:last-child')
    }
    await page.waitForSelector('input[name=wdh]')
    await tipp('.posten [data-beenden]')
    await page.waitForFunction(() => location.hash === '#training')
    schritt('Freie Übung: Wiederholungen oder Zeit')

    // 3. „Heute verwenden“: Tagesprüfung, Zeit, kürzere Fassung nur auf eigenen Tipp
    await klick(`[data-vorlage="${vid}"]`)
    await geprueft()
    pruefe(await page.locator('[data-pruefung=PRUEFUNG]').count() === 1 && await page.locator('[data-status=gesperrt]').count() === 0, 'Prüfung wie beim Vorschlag, nichts gesperrt')
    const dauer = Number(/(\d+) min/.exec(await text('.buehne-fuss'))[1]), bloecke = page.locator('[data-block]')
    const zeit = async (n) => { await klick('[data-zeit]'); await page.locator('input[name=minuten]').fill(String(n)); await klick('dialog[open] .hauptknopf') }
    await zeit(dauer - 3)
    await page.waitForSelector('[data-kurz]')
    pruefe(await bloecke.count() === 3, 'vor dem Tipp unverändert')
    await klick('[data-kurz]')
    await page.waitForFunction(() => document.querySelectorAll('[data-block]').length < 3)
    const kurz = await text('[data-pruefung] > p:last-child')
    pruefe(/^Weggelassen: .*Frontheben im Sitz/.test(kurz), 'was wegfällt: ' + kurz)
    await bild('start-kurz')
    await klick('.textknopf:has-text("Doch ganz")')
    await page.waitForFunction(() => document.querySelectorAll('[data-block]').length === 3)
    await zeit(60)
    const eid = await starten()
    schritt('Heute verwenden mit kürzerer Fassung und zurück', { dauer, kurz })

    // 4. In der Einheit: Satz, tauschen ohne Kreis, auslassen, ausblenden, „Zu schwer“
    await tipp('[data-satz-ok]')
    await page.waitForSelector('[data-stufe=pause]')
    await gehe(2); await mehr('[data-tauschen]')
    const erste = await kandidaten()
    pruefe(erste.length > 0 && !erste.includes('UEB-000298'), 'Kandidaten ohne die aktuelle: ' + erste)
    const neueId = erste[0]
    await klick(`[data-kandidat="${neueId}"]`)
    await page.waitForFunction(() => !document.querySelector('dialog[open]') && !document.querySelector('.buehne h1').textContent.includes('enger Parallelgriff'))
    const neuerName = await text('.buehne h1')
    await mehr('[data-tauschen]')
    const zweite = await kandidaten()
    pruefe(!zweite.includes('UEB-000298') && !zweite.includes(neueId), 'kein Kreis: ' + zweite)
    await blattZu()
    const ausgelassen = (ja) => bis(async () => { const u = (await uebungen(eid))[2]; return u && !!u.daten.heute.ausgelassen === ja }, 'ausgelassen ' + ja)
    await gehe(3); await mehr('[data-auslassen]'); await ausgelassen(true)
    await klick('.streifen .textknopf:has-text("Rückgängig")'); await ausgelassen(false)
    await gehe(3); await mehr('[data-auslassen]'); await ausgelassen(true)
    await gehe(3); await ausgelassen(false); await blattZu() // „ausgelassen, antippen zum Weitermachen“
    await gehe(3); await mehr('[data-auslassen]'); await ausgelassen(true)
    await gehe(2); await mehr('[data-ausblenden]'); await klick('[data-nur-diese]')
    await page.locator('.streifen', { hasText: 'Ausgeblendet: ' + neuerName }).waitFor()
    // „Zu schwer“ beim Latzug: Die App fragt, ob die Übung mit denselben Bereichen heute auch entfällt
    await gehe(1); await tipp('[data-antwort=zu_schwer]')
    pruefe((await text('dialog.blatt-frage')).includes(neuerName + ' belastet denselben Bereich'), 'Rückfrage nach „Zu schwer“: ' + await text('dialog.blatt-frage'))
    await bild('zu-schwer')
    await klick('[data-nein]')
    await page.waitForFunction(n => document.querySelector('.buehne h1')?.textContent === n, neuerName)
    const zahl = Number(await page.locator('input[name=wdh]').inputValue())
    await tipp('[data-satz-ok]'); await tipp('[data-antwort=erledigt]')
    await tipp('.daumen [data-beenden]')
    const us = await bis(async () => { const l = await uebungen(eid); return (await zeilen('einheit')).find(z => z.id === eid)?.daten.beendet_am && l }, 'Einheit beendet auf dem Server')
    pruefe(JSON.stringify(us.map(z => z.daten.heute.block)) === '[0,2,3]', 'Block je Übung: ' + JSON.stringify(us.map(z => z.daten.heute)))
    pruefe(us[1].daten.uebung_id === neueId && us[1].daten.heute.verworfen.includes('UEB-000298') && us[2].daten.heute.ausgelassen, 'getauscht, verworfen und ausgelassen gemerkt')
    pruefe((await zeilen('coach_zustand')).some(z => z.daten.schluessel === 'ausblenden:' + neueId && z.daten.daten.aus), 'ausgeblendet im Zustand des Coachs')
    schritt('Tauschen, Auslassen, Ausblenden, Zu schwer', { getauscht: [neueId, neuerName], kandidaten: erste.length })

    // 5. Bilanz
    const bilanz = await text('[data-ende] ~ .weiteres')
    pruefe(bilanz.startsWith('2 Übungen und 2 Sätze bestätigt') && bilanz.includes('Zu schwer Beim nächsten Mal leichter.') && bilanz.includes('1 Übung ausgelassen'), 'Bilanz: ' + bilanz)
    await bild('bilanz')
    await klick('[data-fertig]')
    await page.waitForFunction(() => location.hash === '#fortschritt')
    schritt('Bilanz', { bilanz })

    // Die Einheit drei Tage zurücklegen: Sonst sperrt die eben belastete Muskulatur jede Wiederholung (Erholung wie beim Vorschlag).
    const vorher = (iso) => new Date(new Date(iso).getTime() - 3 * 86400000).toISOString(), jetzt = new Date().toISOString()
    const e1 = (await zeilen('einheit')).find(z => z.id === eid), s1 = (await zeilen('satz')).filter(z => us.some(u => u.id === z.daten.einheit_uebung_id))
    await senden([{ tabelle: 'einheit', id: eid, version_basis: e1.version, geaendert_geraet: jetzt, daten: { ...e1.daten, begonnen_am: vorher(e1.daten.begonnen_am), beendet_am: vorher(e1.daten.beendet_am) } },
      ...s1.map(z => ({ tabelle: 'satz', id: z.id, version_basis: z.version, geaendert_geraet: jetzt, daten: { ...z.daten, erledigt_am: vorher(z.daten.erledigt_am) } }))])
    await zu(`#vorlage/${vid}/starten`)
    await abgleichen()
    await page.waitForFunction(() => document.querySelector('[data-pruefung=PRUEFUNG]') && !document.querySelector('[data-status=gesperrt]'))

    // 6. „wie zuletzt“: mit den bestätigten Änderungen, ohne „Zu schwer“ und Ausgelassenes
    await page.locator('label', { has: page.locator('input[name=variante][value=zuletzt]') }).click()
    const aenderungen = await text('[data-pruefung] ul.punkte')
    pruefe(aenderungen.includes('Latzug sitzend · enger Parallelgriff → ' + neuerName) && await page.locator('[data-pruefung] ul.punkte li').count() === 1, 'Änderungen: ' + aenderungen)
    const titel = (await page.locator('[data-block] h2').allInnerTexts()).map(x => x.replace(/\s+/g, ' '))
    pruefe(titel.length === 3 && titel[1] === neuerName, 'getauschte statt der alten: ' + titel)
    await bild('wie-zuletzt')
    const eid2 = await starten()
    schritt('Wie zuletzt mit bestätigten Änderungen', { aenderungen })

    // 7. Derselbe Satz auf zwei Geräten, eines ohne Netz: eine Zeile (feste Satzkennung)
    const eu1 = (await bis(async () => { const l = await uebungen(eid2); return l.length === 3 && l }, 'neue Einheit auf dem Server'))[0].id
    const ctx2 = await browser.newContext(opt)
    await ctx2.addCookies(await ctx.cookies())
    const page2 = await neueSeite(ctx2)
    await page2.goto(basis + '/#einheit/' + eid2)
    await page2.waitForSelector('[data-stufe=satz]')
    await page2.waitForFunction(() => !document.querySelector('[data-satz-ok]').hasAttribute('aria-busy'))
    await ctx2.setOffline(true)
    await tipp('[data-satz-ok]', page2); await page2.waitForSelector('[data-stufe=pause]')
    await tipp('[data-satz-ok]'); await page.waitForSelector('[data-stufe=pause]')
    const satzZeilen = async () => (await zeilen('satz')).filter(z => z.daten.einheit_uebung_id === eu1)
    const vor = await bis(async () => { const l = await satzZeilen(); return l.length && l }, 'Satz des ersten Geräts')
    await ctx2.setOffline(false)
    await page2.waitForFunction(() => document.documentElement.dataset.offen === '0' && document.documentElement.dataset.abgleich === 'aktuell')
    const nach = await satzZeilen()
    pruefe(nach.length === 1 && nach[0].id === vor[0].id && await page2.locator('[data-aendern="1"]').count() === 1, 'eine Zeile für denselben Satz: ' + nach.length)
    await ctx2.close()
    schritt('Zweites Gerät: dieselbe Bestätigung wird eine Zeile')

    // 8. Änderungen in die eigene Einheit übernehmen (nur der offene Rest); der Erfolgssatz nennt das Mehr gegenüber dem letzten Mal
    await gehe(3); await mehr('[data-auslassen]')
    await klick('[data-alle]')
    erg.uebernehmen = await text('[data-neue-fassung]')
    await bild('uebernehmen')
    pruefe(/Änderungen/.test(erg.uebernehmen) && erg.uebernehmen.includes('„Zugrunde“'), 'der Knopf sagt, was er tut: ' + erg.uebernehmen)
    await klick('[data-neue-fassung]')
    v = await bis(async () => { const x = await vorlage(vid); return x.daten.fassung === 3 && x }, 'Fassung 3')
    const ids = v.daten.bloecke.filter(b => b.art === 'uebung').map(b => b.uebung_id)
    pruefe(JSON.stringify(ids) === JSON.stringify(['UEB-000296', neueId]) && v.daten.bloecke.some(b => b.art === 'hinweis'), 'neue Fassung: ' + JSON.stringify(ids))
    await gehe(2)
    await page.locator('input[name=wdh]').fill(String(zahl + 2))
    await tipp('[data-satz-ok]'); await tipp('[data-antwort=erledigt]')
    // Beenden geht auch von „Heute“ und aus dem Menü oben, dort steht dann auch das Löschen
    const laufend = await page.evaluate(() => location.hash)
    await zu('#start'); pruefe(await text('.daumen [data-einheit-beenden]') === 'Einheit beenden', '„Heute“ bietet das Beenden an: ' + await text('.daumen [data-einheit-beenden]')); await bild('heute-laufend')
    await zu(laufend); await klick('[data-mehr]'); pruefe(await page.locator('dialog[open] [data-einheit-loeschen]').count() === 1, 'mit Einträgen auch „Einheit löschen“'); await bild('menue-beenden')
    await klick('dialog[open] [data-einheit-beenden]')
    const erfolg = await text('[data-erfolg]')
    pruefe(erfolg.startsWith(neuerName + ': 2 Wiederholungen mehr als am '), 'Erfolgssatz: ' + erfolg)
    schritt('Änderungen übernommen, Erfolgssatz', { fassung: v.daten.fassung, uebungen: ids, erfolg })

    // 9. Ausgeblendet: Liste, wieder einblenden; ganze Grundübung von der Übungsseite
    await zu('#ausgeblendet')
    await klick(`[data-ausgeblendet="${neueId}"] button`)
    await page.locator('h1', { hasText: 'Nichts ausgeblendet' }).waitFor()
    await zu('#uebung/UEB-000296')
    await klick('[data-fuer-mich]'); await klick('[data-familie]')
    await page.locator('[data-uebung-seite] .meldung', { hasText: 'Alle Ausführungen von' }).waitFor()
    await zu('#ausgeblendet')
    await klick('[data-ausgeblendet="GRU-026"] button')
    await page.locator('h1', { hasText: 'Nichts ausgeblendet' }).waitFor()
    schritt('Ausgeblendet: Liste, wieder einblenden, Grundübung von der Übungsseite')

    // 10. Frühere Einheit: noch einmal (mit den Werten von damals, ohne Ausgelassenes) und als eigene Einheit behalten
    await zu('#einheit/' + eid)
    await klick('[data-nochmal]')
    await geprueft()
    pruefe(/^wie am /.test(await text('.buehne .frage')) && await bloecke.count() === 2, 'noch einmal: ' + await text('.buehne'))
    await zu('#einheit/' + eid)
    await klick('button[data-aendern]'); await klick('[data-behalten]')
    await page.waitForSelector('[data-block]')
    const behalten = page.url().split('#vorlage/')[1]
    pruefe(behalten !== vid && /^Zugrunde /.test(await page.locator('[data-name]').inputValue()), 'eigene Einheit aus dem Verlauf')
    await bis(async () => (await vorlage(behalten))?.daten.bloecke.filter(b => b.art === 'uebung').length === 2, 'behaltene Einheit auf dem Server')
    schritt('Noch einmal und als eigene Einheit behalten')

    // 11. Ein Training von gestern nachtragen und ausfüllen
    const tagLokal = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
    await zu('#training'); await klick('[data-nachtrag]')
    await feld('Tag').fill(tagLokal(-1)); await feld('Beginn').fill('07:30')
    await klick('[data-nachtragen]')
    await page.waitForSelector('[data-ende]')
    const nid = page.url().split('#einheit/')[1]
    await klick('button[data-aendern]'); await klick('dialog[open] [data-dazu]'); await suchen('Liegestütz frei'); await klick('[data-frei-uebung]')
    await klick('[data-satz-dazu]'); await page.locator('dialog[open] input[aria-label="Satz 1, Wiederholungen"]').fill('15'); await page.keyboard.press('Tab')
    await klick('dialog[open] [data-antwort=erledigt]')
    await bis(async () => {
      const e = (await zeilen('einheit')).find(z => z.id === nid)?.daten, u = (await uebungen(nid))[0]
      return e?.beendet_am && new Date(e.begonnen_am).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }) === tagLokal(-1) && u?.daten.name === 'Liegestütz frei' && (await zeilen('satz')).some(s => s.daten.einheit_uebung_id === u.id && s.daten.wiederholungen === 15) && (await zeilen('rueckmeldung')).some(r => r.id === u.id && r.daten.wert === 'erledigt')
    }, 'nachgetragenes Training auf dem Server')
    await blattFertig().catch(() => {}); schritt('Training von gestern nachgetragen')

    // 12. Der Bouldertag sperrt wie beim Vorschlag; Training nur mit ausdrücklicher Ausnahme
    await senden([{ tabelle: 'sporttag', id: uuid(), daten: { art: 'bouldern', name: null, datum: tagLokal(0), beginn: null, ende: null, status: 'stattgefunden', intensitaet: null, gemeldet_am: new Date().toISOString(), notiz: null } }])
    await page.goto(basis + `/#vorlage/${vid}/starten`); await page.reload()
    await page.waitForSelector('[data-pruefung=BOULDERFREIHALTEN]')
    pruefe(await page.locator('[data-starten]').count() === 0, 'kein „Starten“ am Bouldertag')
    await bild('bouldertag')
    await klick('[data-ausnahme]')
    await page.waitForSelector('[data-pruefung=PRUEFUNG]')
    schritt('Bouldertag sperrt, Ausnahme nur ausdrücklich', { gesperrt: await page.locator('[data-status=gesperrt]').count() })
  } catch (e) {
    erg.abbruch = String(e.stack || e).slice(0, 2000)
    console.log('FEHLER', erg.abbruch)
    await bild('fehler').catch(() => {})
  }
  erg.ok = !erg.abbruch && !erg.fehler.length && !erg.csp.length && !erg.konsole.length
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(erg.ok ? 'BESTANDEN' : 'NICHT BESTANDEN', JSON.stringify({ fehler: erg.fehler, csp: erg.csp, konsole: erg.konsole.slice(0, 5) }))
  await browser.close()
  process.exit(erg.ok ? 0 : 1)
})()
