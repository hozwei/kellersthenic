// Browserprüfung der Befunde zum Offline-Abgleich (Code-Review, A1–A12 ohne A4): je Befund ein Ablauf, der den Fehler zeigt,
// solange er besteht. A1 Eingaben überleben Abgleich und Neuzeichnen (Satz auf der Bühne und im Blatt, Notiz, Profil, Umfang der eigenen
// Einheit, Liste und Zahl der eigenen Übung); A2 Notiz und „Einheit beenden“ direkt hintereinander, Notiz mit Escape verlassen; A3
// veraltetes Formular sagt es, gibt beim Speichern einen Konflikt und lässt sich neu laden, eine vom Server gewonnene Fassung bleibt
// Basis; A5 Abmelden bei Fehler des Servers („Mehr“, Pflichtseite, 429 beim Nachholen); A6 Kontowechsel ohne Neuladen (Index, späte
// Antwort, Daten nach 401, 409 lädt neu); A7 Speicherfehler sichtbar, Navigation erst nach Erfolg, persist(); A8 abgelehnte Zeilen bei
// „voll“, unter „Mehr“ und beim Abmelden; A9 zwei Tabs; A10 Änderung während eines Abgleichs; A11 OIDC nach Abmelden ohne Netz; A12
// großer Korb hinter einem Proxy mit kleiner Grenze; A13 Schutzregel hält einen Eintrag auf: Er bleibt sichtbar auf dem Gerät und geht
// nach einer Änderung hinaus; Export: Ablehnung des Servers (400, 429) als Meldung statt als Datei. Dazu CSP und Fehler der Seite.
// Der Service Worker ist aus, sonst ließen sich in WebKit keine Anfragen abfangen (er selbst: offlinetest.cjs, test/sw.test.js).
// Aufruf: [ENGINE=webkit] [NUR=A1,A2] node abgleichtest.cjs http://127.0.0.1:18080 <ergebnis.json oder Ordner>
//   Playwright aus einem node_modules oder KS_PLAYWRIGHT=<Pfad>. Keine Grafikkarte nötig.
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog haben.
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const { huelle, code } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const engine = process.env.ENGINE || 'chromium'
const [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = /\.json$/.test(ziel) ? ziel : path.join(ziel, 'abgleichtest.json')
const NUR = process.env.NUR ? new Set(process.env.NUR.split(',')) : null
const erg = { engine, befunde: {}, csp: [], fehler: [], erwartet: [], konsole: [] }
const warten = (ms) => new Promise(r => setTimeout(r, ms))
const PW = 'Abgleich-Test-Passwort-9'
/** Abgefangene und abgewiesene Anfragen; „Context is stopped“: WebKit zu einem Cache-Zugriff, der beim Verlassen der Seite noch lief. */
const HARMLOS = /Failed to load resource|net::ERR|Context is stopped/
let erwarteFehler = false, knipst = 0
const befund = (id, ok, angaben = {}) => {
  const alt = erg.befunde[id]
  erg.befunde[id] = { ok: (alt ? alt.ok : true) && !!ok, pruefungen: [...(alt?.pruefungen || []), { ok: !!ok, ...angaben }] }
  console.log(ok ? '✓' : '✗', id, JSON.stringify(angaben))
}
/** Wartet, bis fn etwas Wahres liefert. */
const bis = async (fn, was, ms = 30000) => {
  for (const ende = Date.now() + ms; ;) {
    const x = await fn()
    if (x) return x
    if (Date.now() > ende) throw Error('Zeit abgelaufen: ' + was)
    await warten(250)
  }
}

;(async () => {
  const browser = await pw[engine].launch()
  const kontext = async (mehr = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'dark', serviceWorkers: 'block', ...mehr })
    const k = { ctx, api: huelle(async (m, p, d) => {
      const r = await ctx.request.fetch(basis + '/api/v1' + p, { method: m, headers: { origin: basis, 'content-type': 'application/json' }, data: d })
      if (!r.ok()) throw Error(`${m} ${p}: ${r.status()} ${await r.text()}`)
      return r.status() === 204 ? null : r.json()
    }) }
    k.status = async (p) => (await ctx.request.fetch(basis + '/api/v1' + p)).status()
    k.seite = async () => {
      const page = await ctx.newPage()
      page.setDefaultTimeout(15000)
      page.on('console', m => {
        const t = m.text()
        if (/Content.Security.Policy|Refused to/i.test(t)) { if (!(knipst && /apply a stylesheet/.test(t))) erg.csp.push(t.slice(0, 300)) } // in WebKit legt Playwright je Bild ein leeres <style> an
        else if (m.type() === 'error' && !HARMLOS.test(t)) (erwarteFehler ? erg.erwartet : erg.konsole).push(t.slice(0, 200))
      })
      page.on('pageerror', e => (erwarteFehler ? erg.erwartet : erg.fehler).push(String(e).slice(0, 300)))
      return page
    }
    return k
  }
  /** Neues Konto über den Admin; meldet es in einem eigenen Kontext an (Passwort, zweiter Faktor). */
  const konto = async (name) => {
    const r = await chef.api('POST', '/benutzer', { name, anzeigename: name[0].toUpperCase() + name.slice(1) })
    const k = await kontext()
    await k.api('POST', '/anmeldung', { name, passwort: r.passwort })
    await k.api('POST', '/ich/passwort', { alt: r.passwort, neu: PW })
    k.ich = await k.api('GET', '/ich')
    return k
  }

  // ---- Gerät: Datenbank des Kontos ----
  /** Inhalt der Datenbank (null, wenn es sie nicht gibt; legt nie eine neue an). */
  const dbLesen = (page, id) => page.evaluate(async (id) => {
    const name = 'kellersthenic-' + id
    if (!(await indexedDB.databases()).some(d => d.name === name)) return null
    const db = await new Promise((ok, f) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => f(r.error) })
    try {
      const alle = (s) => new Promise((ok, f) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => f(r.error) })
      return { zeilen: await alle('zeilen'), korb: await alle('korb'), meta: Object.fromEntries((await alle('meta')).map(m => [m.k, m.w])) }
    } finally { db.close() }
  }, id)
  const bisDb = (page, id, passt, was, ms) => bis(async () => { const d = await dbLesen(page, id); return d && passt(d) && d }, was, ms)
  /** Alles übertragen: Der Korb auf dem Gerät ist leer. */
  const gesendet = (page, id, ms) => bisDb(page, id, d => !d.korb.length, 'Korb leer', ms)
  /** Zeilen samt Korbeinträgen direkt ablegen (nur für Fälle, die die Oberfläche nicht erzeugen kann). */
  const dbAblegen = (page, id, zeilen) => page.evaluate(async ({ id, zeilen }) => {
    const db = await new Promise((ok, f) => { const r = indexedDB.open('kellersthenic-' + id); r.onsuccess = () => ok(r.result); r.onerror = () => f(r.error) })
    await new Promise((ok, f) => {
      const t = db.transaction(['zeilen', 'korb'], 'readwrite')
      for (const z of zeilen) { t.objectStore('zeilen').put(z); t.objectStore('korb').put({ tabelle: z.tabelle, id: z.id, zeit: z.geaendert_geraet }) }
      t.oncomplete = ok; t.onerror = () => f(t.error)
    })
    db.close()
  }, { id, zeilen })

  // ---- Seite bedienen ----
  const bild = async (page, n) => { knipst++; try { await page.screenshot({ path: ausgabe.replace(/\.json$/, '-' + n + '.png') }) } finally { knipst-- } }
  const text = async (page, sel) => (await page.locator(sel).innerText()).replace(/\s+/g, ' ')
  const zu = async (page, h) => { await page.evaluate((x) => { location.hash = x }, '#' + h); await page.waitForFunction((x) => location.hash === x, '#' + h) }
  // Route-Handler: ein Fehler (z. B. Route schon erledigt, weil die Seite weiter ist) beendet nicht die ganze Prüfung
  const route = (page, muster, fn) => page.route(muster, async r => { try { await fn(r) } catch (e) { if (!/already handled|closed/i.test(String(e))) erg.fehler.push('Route ' + muster + ': ' + String(e).slice(0, 200)) } })
  const ABGLEICH = '**/api/v1/abgleich'
  const abgeglichen = (page, ms = 30000) => page.waitForFunction(() => { const d = document.documentElement.dataset; return d.offen === '0' && d.abgleich === 'aktuell' }, null, { timeout: ms })
  const antwortAbgleich = (page) => page.waitForResponse(r => r.url().endsWith('/api/v1/abgleich') && r.request().method() === 'POST', { timeout: 30000 })
  /** Zwei Bilder und die Effekte danach abwarten: Was der Abgleich neu zeichnet, steht dann da. */
  const gezeichnet = (page) => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))))
  const sichtbarWerden = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  /** Abgleich anstoßen (wie beim Zurückkehren zur Seite) und warten, bis er durch ist. */
  const abgleichen = async (page) => { const a = antwortAbgleich(page); await sichtbarWerden(page); await a; await abgeglichen(page); await gezeichnet(page) }
  const serverZeilen = async (k, tabelle) => (await k.api('POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen.filter(a => a.tabelle === tabelle)
  const serverAendern = (k, z, daten, zeit = new Date()) => k.api('POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: z.tabelle, id: z.id, version_basis: z.version, daten, geaendert_geraet: zeit.toISOString(), geloescht: false }] })
  const konflikte = async (tabelle, id) => (await chef.api('GET', '/ich/konflikte')).filter(k => k.tabelle === tabelle && k.zeile_id === id)
  /** Angemeldet: Die Fußleiste gehört zur App (im Einstieg eines neuen Kontos ist sie da, aber nicht zu sehen). */
  const drinnen = (page) => page.waitForSelector('nav.fussleiste', { state: 'attached' })
  const anmeldeseite = (page, ms = 15000) => page.waitForSelector('#anmelden, form#code', { timeout: ms })
  /** Abmelden unter „Mehr“; Ergebnis: Text der Rückfrage oder null, wenn nichts offen war. */
  const abmelden = async (page) => {
    await zu(page, 'mehr'); await page.locator('[data-abmelden]').click()
    await page.waitForSelector('dialog.blatt-frage, #anmelden')
    const frage = await page.locator('dialog.blatt-frage').count() ? await text(page, 'dialog.blatt-frage') : null
    if (frage) await page.locator('[data-ja]').click()
    await anmeldeseite(page)
    return frage
  }
  const anmelden = async (page, name, c) => {
    await page.locator('label', { hasText: 'Benutzername' }).locator('input').fill(name)
    await page.locator('label', { hasText: 'Passwort' }).locator('input').fill(PW)
    await page.locator('.hauptknopf').click()
    await page.locator('form#code input').fill(c)
    await page.locator('.hauptknopf').click()
    await drinnen(page)
  }
  const blattFertig = async (page) => { await page.locator('dialog[open] .blatt-fuss .hauptknopf').click(); await page.waitForFunction(() => !document.querySelector('dialog[open]')) }
  const feld = (page, label) => page.locator('dialog[open] label', { hasText: label }).locator('input, textarea')
  // Nach jedem Schritt nimmt die Einheit 600 ms lang keinen Tipp an (Schutz vor dem Doppeltipp).
  const tipp = async (page, sel) => { await page.waitForTimeout(650); await page.locator(sel).click() }
  /** Freies Training mit einer freien Übung; Ergebnis: Kennung der Einheit. */
  const freiesTraining = async (page, name) => {
    await zu(page, 'training'); await page.locator('[data-frei]').click()
    await page.locator('.daumen [data-dazu]').click()
    await page.locator('dialog[open] input[type=search]').fill(name); await page.locator('[data-frei-uebung]').click()
    await page.waitForSelector('[data-stufe=satz]')
    return page.url().split('#einheit/')[1]
  }
  /** Ein Satz und „Erledigt“; danach steht das Blatt mit den Sätzen offen. */
  const satzUndBlatt = async (page, wdh) => {
    await page.locator('input[name=wdh]').fill(String(wdh)); await tipp(page, '[data-satz-ok]'); await tipp(page, '[data-antwort=erledigt]')
    await page.waitForSelector('[data-stufe=fertig]')
    await page.locator('[data-alle]').click(); await page.locator('dialog[open] [data-uebung]').click()
    await page.waitForSelector('dialog[open] [data-saetze]')
  }
  const beenden = async (page) => { await tipp(page, '[data-beenden]'); await page.waitForSelector('[data-ende]') }
  const alleGeraete = async (k, page) => {
    await zu(page, 'geraete'); await page.locator('[data-alle]').click()
    await bis(async () => (await k.api('GET', '/geraete')).orte[0].geraete.flatMap(g => g.funktionen).filter(f => f.gewaehlt).length >= 9, 'Geräteauswahl')
  }
  // Ohne Profilzeile gleicht die App vor dem Speichern erst ab; so lange kann der Schalter zurückspringen. Fertig ist er mit „Wert eintragen“.
  const gewichtEinschalten = async (page) => { await zu(page, 'fortschritt/koerper'); await page.locator('[data-messgruppe=gewicht]').click(); await page.locator('[data-messwert-neu]').first().waitFor() }
  const gewicht = async (page, wert) => { await page.locator('[data-messwert-neu]').first().click(); await page.locator('input[name=messwert]').fill(wert); await page.locator('[data-messwert-sichern]').click(); await page.locator('[data-messwert]', { hasText: wert + ' kg' }).waitFor() }

  const lauf = async (ids, name, fn) => {
    if (NUR && !ids.some(i => NUR.has(i))) return
    console.log('—', name)
    try { await fn() } catch (e) {
      for (const i of ids) befund(i, false, { abbruch: name + ': ' + String(e.stack || e).slice(0, 700) })
      const offen = browser.contexts().flatMap(c => c.pages())
      for (const [i, s] of offen.entries()) await bild(s, 'abbruch-' + ids[0] + '-' + i).catch(() => {})
      await p.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close() }).catch(() => {})
    }
    erwarteFehler = false
    for (const c of browser.contexts()) if (c !== chef.ctx) await c.close()
  }

  const chef = await kontext()
  await chef.api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
  await chef.api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: PW })
  chef.ich = await chef.api('GET', '/ich')
  const keller = (await chef.api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
  await chef.api('POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
  await chef.api('POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
  const p = await chef.seite(), ich = chef.ich.id
  await p.goto(basis + '/#training')
  await p.waitForSelector('[data-frei]')
  await abgeglichen(p)

  await lauf(['A1', 'A2', 'A7'], 'Einheit: Satz, Notiz, Beenden', async () => {
    const id = await freiesTraining(p, 'Klimmzug frei')
    // Zahl auf der Bühne, noch nicht bestätigt
    await p.locator('input[name=wdh]').fill('8')
    await abgleichen(p)
    befund('A1', await p.locator('input[name=wdh]').inputValue() === '8', { fall: 'Zahl auf der Bühne nach Abgleich', wert: await p.locator('input[name=wdh]').inputValue() })
    // Satz im Blatt ändern, während der Server ihn gerade bestätigt
    await satzUndBlatt(p, 8)
    const kg = p.locator('dialog[open] input[aria-label="Satz 1, Gewicht in Kilogramm"]'), a = antwortAbgleich(p)
    await kg.fill('12')
    await a; await abgeglichen(p); await gezeichnet(p)
    befund('A1', await kg.inputValue() === '12', { fall: 'Last nach der Bestätigung des Servers', wert: await kg.inputValue() })
    await kg.press('Tab')
    const satz = (await bisDb(p, ich, d => d.zeilen.some(z => z.tabelle === 'satz' && z.daten.last_kg !== null), 'Last gespeichert')).zeilen.find(z => z.tabelle === 'satz')
    befund('A1', satz.daten.last_kg === 12 && satz.daten.wiederholungen === 8, { fall: 'Last gespeichert', last_kg: satz.daten.last_kg })
    await blattFertig(p)
    // Notiz: Abgleich beim Tippen, dann mit Escape hinaus
    const notiz = p.locator('dialog[open] textarea'), einheit = async (passt, was) => (await bisDb(p, ich, d => d.zeilen.some(z => z.id === id && passt(z.daten)), was)).zeilen.find(z => z.id === id).daten
    await p.locator('[data-notiz]').click()
    await notiz.fill('Gute Einheit')
    await abgleichen(p)
    befund('A1', await notiz.inputValue() === 'Gute Einheit', { fall: 'Notiz nach Abgleich', wert: await notiz.inputValue() })
    await notiz.press('Escape')
    befund('A2', !!await einheit(d => d.notiz === 'Gute Einheit', 'Notiz nach Escape'), { fall: 'Notiz mit Escape verlassen' })
    // Notiz tippen, „Fertig“ und sofort „Einheit beenden“
    await p.locator('[data-notiz]').click()
    await notiz.fill('Gute Einheit 2')
    await p.locator('dialog[open] .blatt-fuss .hauptknopf').click()
    await p.locator('[data-beenden]').click()
    await p.waitForSelector('[data-ende]')
    const e = await einheit(d => d.beendet_am, 'Einheit beendet')
    befund('A2', e.notiz === 'Gute Einheit 2', { fall: 'Notiz, dann gleich beenden', notiz: e.notiz, beendet: !!e.beendet_am })
    // A7: Schreiben scheitert (Speicher voll): Meldung, die Einheit bleibt offen stehen
    await freiesTraining(p, 'Rudern frei')
    await gesendet(p, ich)
    erwarteFehler = true
    await p.evaluate(() => { window.__put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('Prüfung: Speicher voll', 'QuotaExceededError') } })
    await tipp(p, '[data-beenden]')
    const meldung = await text(p, '.streifen[role=alert]')
    await gezeichnet(p)
    befund('A7', /Speicher voll/.test(meldung) && await p.locator('[data-stufe=satz]').isVisible(), { fall: 'Speichern scheitert', meldung })
    await bild(p, 'a7-speicherfehler')
    await p.evaluate(() => { IDBObjectStore.prototype.put = window.__put })
    erwarteFehler = false
    await p.locator('.streifen[role=alert] button').click()
    await p.waitForSelector('.streifen[role=alert]', { state: 'detached' })
    await tipp(p, '[data-beenden]'); await p.waitForFunction(() => location.hash === '#training')
  })

  await lauf(['A10'], 'Änderung während eines laufenden Abgleichs', async () => {
    await freiesTraining(p, 'Liegestütz frei')
    await gesendet(p, ich)
    let weiter, unterwegs = false
    const halt = new Promise(r => { weiter = r })
    await route(p, ABGLEICH, async r => { if (!unterwegs) { unterwegs = true; await halt } await r.continue() })
    await p.locator('input[name=wdh]').fill('10'); await tipp(p, '[data-satz-ok]')
    await bis(() => unterwegs, 'erster Abgleich unterwegs')
    await tipp(p, '[data-antwort=erledigt]')
    await p.waitForSelector('[data-stufe=fertig]')
    await warten(2000) // 1,5 s nach der Änderung meldet die App sie zum Abgleich an: Das soll fallen, solange der erste noch läuft
    weiter()
    const ok = await gesendet(p, ich, 12000).then(() => true, () => false)
    befund('A10', ok, { offen: (await dbLesen(p, ich)).korb.map(k => k.tabelle) })
    await p.unroute(ABGLEICH)
    await beenden(p)
  })

  await lauf(['A1'], 'Profil: Eingabe nach dem Speichern', async () => {
    await zu(p, 'profil')
    await p.locator('[data-profil=geburtsjahr]').click()
    await p.locator('dialog[open] .stellwert input').fill('1990')
    const a = antwortAbgleich(p)
    await p.locator('[data-uebernehmen]').click()
    await p.locator('[data-profil=notiz]').click()
    const notiz = p.locator('textarea[name=notiz]')
    await notiz.fill('Nach dem Speichern')
    await a; await abgeglichen(p); await gezeichnet(p)
    befund('A1', await notiz.inputValue() === 'Nach dem Speichern', { fall: 'Profil nach Bestätigung', wert: await notiz.inputValue() })
    await blattFertig(p)
    const d = (await bisDb(p, ich, x => x.zeilen.some(z => z.tabelle === 'profil' && z.daten.notiz), 'Profil gespeichert')).zeilen.find(z => z.tabelle === 'profil').daten
    befund('A1', d.notiz === 'Nach dem Speichern' && d.geburtsjahr === 1990, { fall: 'Profil gespeichert', notiz: d.notiz, geburtsjahr: d.geburtsjahr })
  })

  await lauf(['A1', 'A3'], 'Eigene Einheit: Umfang und veraltetes Formular', async () => {
    await zu(p, 'vorlage/neu')
    await p.locator('[data-name]').fill('Runde A')
    await p.locator('[data-dazu]').click(); await p.locator('dialog[open] input[type=search]').fill('Hängen frei'); await p.locator('[data-frei-uebung]').click()
    await blattFertig(p)
    await p.locator('[data-sichern]').click()
    await p.waitForSelector('[data-pruefung]')
    const id = p.url().split('#vorlage/')[1].split('/')[0], vorlage = async () => (await serverZeilen(chef, 'vorlage')).find(z => z.id === id)
    // A1: Umfang tippen, Abgleich ohne Änderung
    await gesendet(p, ich)
    await zu(p, 'vorlage/' + id)
    await p.locator('[data-block="0"]').click()
    const wdh = feld(p, 'Wiederholungen')
    await wdh.fill('12')
    await abgleichen(p)
    befund('A1', await wdh.inputValue() === '12', { fall: 'Umfang der eigenen Einheit nach Abgleich', wert: await wdh.inputValue() })
    await wdh.press('Tab'); await blattFertig(p)
    // A3: Das Tablet ändert den Namen, während hier etwas Ungesichertes steht: Die Seite sagt es, und beim Speichern bleibt seine Fassung
    let v = await vorlage()
    await serverAendern(chef, v, { ...v.daten, name: 'Runde B (Tablet)' })
    await abgleichen(p)
    befund('A3', await p.locator('[data-neu-laden]').isVisible() && await p.locator('[data-name]').inputValue() === 'Runde A', { fall: 'Formular veraltet: Die Seite sagt es' })
    await bild(p, 'a3-anderswo')
    await p.locator('[data-sichern]').click()
    await gesendet(p, ich)
    const l = await konflikte('vorlage', id)
    v = await vorlage()
    befund('A3', l.length === 1 && l[0].unterlegen?.name === 'Runde B (Tablet)' && v.daten.name === 'Runde A' && v.daten.bloecke[0].soll.wiederholungen === 12, { fall: 'Speichern mit altem Formular', konflikte: l.map(k => k.unterlegen?.name), server: v.daten.name })
    // Die unterlegene Fassung steht unter „Mehr“, bis man sie gesehen hat
    await zu(p, 'mehr')
    await p.locator('[data-abgleich-zeile]', { hasText: '1 Hinweis' }).click()
    const blatt = await text(p, 'dialog[open]')
    await p.locator('[data-gesehen]').click()
    await p.waitForSelector('[data-gesehen]', { state: 'detached' })
    befund('A3', blatt.includes('Runde B (Tablet)'), { fall: 'unterlegene Fassung unter „Mehr“' })
    await p.locator('dialog[open] .blatt-kopf button').click()
    // Statt zu speichern: „Neu laden“ übernimmt die andere Fassung, ohne Konflikt
    await zu(p, 'vorlage/' + id)
    await p.locator('[data-name]').fill('Runde D')
    await serverAendern(chef, v, { ...v.daten, name: 'Runde C (Tablet)' })
    await abgleichen(p)
    await p.locator('[data-neu-laden]').click()
    await p.waitForSelector('[data-verwerfen]', { state: 'detached' })
    befund('A3', await p.locator('[data-name]').inputValue() === 'Runde C (Tablet)' && (await konflikte('vorlage', id)).length <= 1, { fall: '„Neu laden“ nimmt die andere Fassung', name: await p.locator('[data-name]').inputValue() })
  })

  await lauf(['A3'], 'Vom Server gewonnener Konflikt, Zeile inzwischen erneut geändert', async () => {
    const eid = await freiesTraining(p, 'Dips frei')
    await satzUndBlatt(p, 10)
    await gesendet(p, ich)
    const eu = (await dbLesen(p, ich)).zeilen.find(z => z.tabelle === 'einheit_uebung' && z.daten.einheit_id === eid), satz = async () => (await serverZeilen(chef, 'satz')).find(z => z.daten.einheit_uebung_id === eu.id)
    const s = await satz()
    // Anderes Gerät mit späterer Uhr: seine Fassung gewinnt jeden Konflikt
    await serverAendern(chef, s, { ...s.daten, wiederholungen: 20 }, new Date(Date.now() + 3600_000))
    let weiter, unterwegs = false
    const halt = new Promise(r => { weiter = r })
    await route(p, ABGLEICH, async r => { if (!unterwegs) { unterwegs = true; await halt } await r.continue() })
    const wdh = p.locator('dialog[open] input[aria-label="Satz 1, Wiederholungen"]')
    await wdh.fill('11'); await wdh.press('Tab')
    await bis(() => unterwegs, 'erste Fassung unterwegs')
    await wdh.fill('12'); await wdh.press('Tab')
    await bisDb(p, ich, d => d.zeilen.some(z => z.id === s.id && z.daten.wiederholungen === 12), 'zweite Fassung auf dem Gerät')
    weiter()
    await gesendet(p, ich)
    await p.unroute(ABGLEICH)
    const l = await konflikte('satz', s.id)
    befund('A3', (await satz()).daten.wiederholungen === 20 && l.length === 2, { fall: 'Version nach verlorenem Konflikt', server: (await satz()).daten.wiederholungen, konflikte: l.map(k => k.unterlegen?.wiederholungen) })
    await gezeichnet(p)
    befund('A3', await wdh.inputValue() === '20', { fall: 'das Gerät zeigt die gewonnene Fassung', wert: await wdh.inputValue() })
    await blattFertig(p); await beenden(p)
  })

  await lauf(['A1'], 'Eigene Übung: Liste und Zahl', async () => {
    await zu(p, 'eigene/neu')
    await p.locator('[data-name]').fill('Brett hängen')
    await p.locator('[data-sichern]').click()
    await p.waitForFunction(() => /^#eigene\/[0-9a-f-]{36}$/.test(location.hash))
    const id = p.url().split('#eigene/')[1]
    await gesendet(p, ich)
    await zu(p, 'eigene/' + id + '/bearbeiten')
    for (const [thema, name, wert, fall] of [['hinweise', 'dos', 'Schultern aktiv\nNicht schwingen', 'Liste'], ['umfang', 'saetze', '4', 'Zahl']]) {
      await p.locator(`[data-thema=${thema}]`).click()
      const f = p.locator(`dialog[open] [name=${name}]`)
      await f.fill(wert)
      await abgleichen(p)
      befund('A1', await f.inputValue() === wert, { fall: fall + ' der eigenen Übung nach Abgleich', wert: await f.inputValue() })
      await blattFertig(p)
    }
    await p.locator('[data-sichern]').click()
    const d = (await bisDb(p, ich, x => x.zeilen.some(z => z.id === id && z.daten.daten.dos), 'eigene Übung gespeichert')).zeilen.find(z => z.id === id).daten.daten
    befund('A1', d.dos.length === 2 && d.training?.saetze === 4, { fall: 'eigene Übung gespeichert', dos: d.dos, saetze: d.training?.saetze })
  })

  await lauf(['A5'], 'Abmelden bei Fehler des Servers', async () => {
    const wartung = r => r.fulfill({ status: 503, contentType: 'text/plain', body: 'Wartung' }), ABMELDUNG = '**/api/v1/abmeldung'
    const emil = await konto('emil'), pe = await emil.seite()
    await pe.goto(basis + '/#start'); await drinnen(pe)
    await route(pe, ABMELDUNG, wartung)
    await abmelden(pe)
    await pe.unroute(ABMELDUNG)
    await pe.reload(); await anmeldeseite(pe)
    const s1 = await bis(async () => { const s = await emil.status('/ich'); return s === 401 && s }, 'Abmeldung nachgeholt').catch(() => emil.status('/ich'))
    befund('A5', s1 === 401, { fall: '„Mehr“, 503', ich: s1 })
    // Vorgemerkte Abmeldung (ohne Netz), beim Nachholen 429: bleibt vorgemerkt, das Konto ist nicht wieder aktiv
    const gustl = await konto('gustl'), pg = await gustl.seite()
    await pg.goto(basis + '/#start'); await drinnen(pg)
    await gustl.ctx.setOffline(true)
    await abmelden(pg)
    await gustl.ctx.setOffline(false)
    let versucht = 0
    await route(pg, ABMELDUNG, r => { versucht++; return r.fulfill({ status: 429, contentType: 'application/json', body: '{"fehler":"fehler.zu_viele"}' }) })
    await pg.reload()
    await bis(() => versucht, 'Nachholen versucht')
    await anmeldeseite(pg)
    const merker = await pg.evaluate(() => localStorage.getItem('ks.abmelden')), hinweis = await text(pg, '.daumen .meldung')
    await pg.unroute(ABMELDUNG)
    await pg.reload(); await anmeldeseite(pg)
    const s2 = await bis(async () => { const s = await gustl.status('/ich'); return s === 401 && s }, 'Abmeldung nachgeholt').catch(() => gustl.status('/ich'))
    befund('A5', merker === '1' && /wird nachgeholt/.test(hinweis) && s2 === 401, { fall: 'Nachholen mit 429', merker, hinweis, ich: s2 })
    // Pflichtseite (Einmalpasswort) mit 503
    const r = await chef.api('POST', '/benutzer', { name: 'frida', anzeigename: 'Frida' }), frida = await kontext()
    await frida.api('POST', '/anmeldung', { name: 'frida', passwort: r.passwort })
    const pf = await frida.seite()
    await pf.goto(basis + '/')
    await pf.locator('h1', { hasText: 'Eigenes Passwort festlegen' }).waitFor()
    await route(pf, ABMELDUNG, wartung)
    await pf.locator('.stillknopf', { hasText: 'Abmelden' }).click()
    await anmeldeseite(pf)
    await pf.unroute(ABMELDUNG)
    await pf.reload(); await anmeldeseite(pf)
    const s3 = await bis(async () => { const s = await frida.status('/ich'); return s === 401 && s }, 'Abmeldung nachgeholt').catch(() => frida.status('/ich'))
    befund('A5', s3 === 401, { fall: 'Pflichtseite, 503', ich: s3 })
  })

  await lauf(['A11'], 'OIDC nach Abmelden ohne Netz', async () => {
    const hugo = await konto('hugo'), ph = await hugo.seite(), cHugo = await code('hugo')
    // Anmeldedienst nachgestellt: Optionen zeigen ihn, der Start meldet hugo neu an und kehrt zur App zurück
    const roh = (pfad, d) => hugo.ctx.request.fetch(basis + '/api/v1' + pfad, { method: 'POST', headers: { origin: basis, 'content-type': 'application/json' }, data: d })
    await route(ph, '**/api/v1/anmeldung/optionen', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"oidc":{"name":"Prüfdienst"}}' }))
    await route(ph, '**/api/v1/oidc/start', async r => {
      await roh('/anmeldung', { name: 'hugo', passwort: PW }); await roh('/anmeldung/code', { code: cHugo })
      await r.fulfill({ status: 200, contentType: 'text/html', body: '<script>location.replace("/?zurueck=1#start")</script>' }) // eine 302 lässt sich in WebKit nicht nachstellen
    })
    await ph.goto(basis + '/#start'); await drinnen(ph)
    // Abmelden erreicht den Server nicht (Netz kurz weg): vorgemerkt; die Anmeldeseite zeigt den Anmeldedienst
    await route(ph, '**/api/v1/abmeldung', r => r.abort('internetdisconnected'))
    await abmelden(ph)
    const dienst = ph.locator('a', { hasText: 'Mit Prüfdienst anmelden' })
    await dienst.waitFor()
    await ph.unroute('**/api/v1/abmeldung')
    await dienst.click()
    await ph.waitForURL(u => String(u).includes('zurueck=1'))
    const drin = await drinnen(ph).then(() => true, () => false)
    await ph.waitForLoadState('networkidle')
    befund('A11', drin && await hugo.status('/ich') === 200 && await ph.locator('nav.fussleiste').count() === 1, { drin, ich: await hugo.status('/ich') })
  })

  await lauf(['A6'], 'Kontowechsel ohne Neuladen', async () => {
    const alma = await konto('alma'), bruno = await konto('bruno'), dora = await konto('dora'), carl = await konto('carl')
    const pd = await dora.seite(); await pd.goto(basis + '/#start'); await drinnen(pd); await alleGeraete(dora, pd); await dora.ctx.close()
    // Wechsel 1: alma (alle Geräte) hat eine offene Änderung; der Admin beendet ihre Sitzungen (401); bruno meldet sich im selben Tab an
    const pa = await alma.seite()
    await pa.goto(basis + '/#start'); await drinnen(pa)
    await alleGeraete(alma, pa)
    await gewichtEinschalten(pa) // Körperdaten sind ab Werk verborgen; mit Netz, damit nur der Messwert offen bleibt
    await gesendet(pa, alma.ich.id)
    await abgleichen(pa) // die Geräteauswahl kommt mit dem nächsten Abgleich aufs Gerät
    await bisDb(pa, alma.ich.id, d => d.meta.offline?.verfuegbar?.length > 0 && d.zeilen.filter(z => z.tabelle === 'geraeteauswahl').length >= 9, 'Auswahl und Index von alma')
    await route(pa, ABGLEICH, r => r.abort('internetdisconnected'))
    await gewicht(pa, '70')
    await pa.waitForFunction(() => document.documentElement.dataset.abgleich === 'fehler')
    await chef.api('POST', `/benutzer/${alma.ich.id}/abmelden`, {})
    await pa.unroute(ABGLEICH)
    await sichtbarWerden(pa)
    await anmeldeseite(pa, 20000)
    const dbA = await dbLesen(pa, alma.ich.id)
    befund('A6', dbA?.korb.length === 1 && dbA.zeilen.length === 1 && !dbA.meta.offline, { fall: 'nach 401 nur offene Änderungen', zeilen: dbA?.zeilen.map(z => z.tabelle), korb: dbA?.korb.length, index: !!dbA?.meta.offline })
    // brunos Index kommt verzögert: Bis dahin darf die App nicht mit dem von alma arbeiten
    let indexLos
    const indexHalt = new Promise(r => { indexLos = r })
    await route(pa, '**/api/v1/offline', async r => { await indexHalt; await r.continue() })
    await anmelden(pa, 'bruno', await code('bruno'))
    await zu(pa, 'training'); await pa.locator('[data-frei]').click(); await pa.locator('.daumen [data-dazu]').click()
    // Der Hinweis steht beim Öffnen immer kurz da, bis der Speicher gelesen ist: Erst wenn er bleibt, ist wirklich kein Katalog da
    await pa.waitForSelector('dialog[open]')
    await warten(1500)
    const treffer = await pa.locator('[data-waehlen]').count(), leer = await pa.locator('dialog[open] .meldung', { hasText: 'Katalog ist auf diesem Gerät noch nicht geladen' }).isVisible()
    await bild(pa, 'a6-wechsel')
    befund('A6', treffer === 0 && leer, { fall: 'Index des vorigen Kontos', treffer, leer })
    await pa.locator('dialog[open] .blatt-kopf button').click(); await pa.locator('[data-verwerfen]').click()
    indexLos()
    const brunoIndex = (await bisDb(pa, bruno.ich.id, d => !!d.meta.offline, 'Index von bruno')).meta.offline.verfuegbar
    await pa.unroute('**/api/v1/offline')
    await gesendet(pa, bruno.ich.id)
    // Wechsel 2: brunos Index wird gerade frisch geholt (Antwort kommt spät), bruno meldet sich ab, dora (alle Geräte) an
    const cDora = await code('dora')
    let freigeben, gehalten = false
    const halt = new Promise(r => { freigeben = r })
    await route(pa, '**/api/v1/katalog/begriffe', async r => {
      if (gehalten) return r.continue()
      gehalten = true
      const a = await r.fetch(); await halt; await r.fulfill({ response: a })
    })
    await pa.evaluate(() => dispatchEvent(new Event('online')))
    await bis(() => gehalten, 'Index von bruno unterwegs')
    await abmelden(pa)
    await anmelden(pa, 'dora', cDora)
    const doraIndex = JSON.stringify((await bisDb(pa, dora.ich.id, d => !!d.meta.offline, 'Index von dora')).meta.offline.verfuegbar)
    freigeben()
    await pa.waitForLoadState('networkidle'); await gezeichnet(pa)
    const dbD = await dbLesen(pa, dora.ich.id)
    befund('A6', JSON.stringify(dbD?.meta.offline?.verfuegbar) === doraIndex && JSON.parse(doraIndex).length > brunoIndex.length, { fall: 'späte Antwort für das vorige Konto', dora: JSON.parse(doraIndex).length, nachher: dbD?.meta.offline?.verfuegbar?.length, bruno: brunoIndex.length })
    await pa.unroute('**/api/v1/katalog/begriffe')
    // Wechsel 3: Ein anderer Tab meldet carl an (gemeinsames Cookie): Der nächste Abgleich (409) lädt das Konto neu
    await carl.ctx.close()
    const cCarl = await code('carl'), tab = (pfad, d) => pa.context().request.fetch(basis + '/api/v1' + pfad, { method: 'POST', headers: { origin: basis, 'content-type': 'application/json' }, data: d })
    await tab('/anmeldung', { name: 'carl', passwort: PW }); await tab('/anmeldung/code', { code: cCarl })
    await zu(pa, 'mehr')
    await sichtbarWerden(pa)
    const gewechselt = await pa.locator('.kopf-rechts', { hasText: 'carl' }).waitFor().then(() => true, () => false)
    befund('A6', gewechselt, { fall: '409 lädt das Konto neu', kopf: await text(pa, '.kopf-rechts').catch(() => null) })
  })

  await lauf(['A7'], 'Speicher nicht verfügbar, persist()', async () => {
    const ida = await konto('ida')
    // Ersetzt wird am Prototyp: Die Objekte selbst (indexedDB, navigator.storage) legt WebKit nach dem Aufräumen neu an.
    await ida.ctx.addInitScript(() => {
      const { persist, persisted } = StorageManager.prototype
      StorageManager.prototype.persist = function () { window.__persist = true; return persist.call(this) }
      StorageManager.prototype.persisted = async function () { return (window.__persisted = await persisted.call(this)) }
    })
    const pi = await ida.seite()
    await pi.goto(basis + '/#training'); await pi.waitForSelector('[data-frei]')
    const gefragt = await pi.waitForFunction(() => window.__persist || window.__persisted, null, { timeout: 5000 }).then(() => true, () => false)
    befund('A7', gefragt, { fall: 'dauerhafter Speicher angefragt' })
    await ida.ctx.addInitScript(() => {
      const { open } = IDBFactory.prototype
      IDBFactory.prototype.open = function (name, v) { if (String(name).startsWith('kellersthenic-')) { window.__kaputt = true; throw new DOMException('Prüfung: nicht verfügbar', 'InvalidStateError') } return open.call(this, name, v) }
    })
    await pi.reload()
    await pi.waitForFunction(() => window.__kaputt)
    const fehler = await text(pi, 'main .meldung-fehler')
    await bild(pi, 'a7-ohne-speicher')
    befund('A7', /Speicher dieses Geräts ist nicht verfügbar/.test(fehler) && await pi.locator('[data-frei]').count() === 0, { fall: 'Speicher nicht verfügbar', fehler })
  })

  await lauf(['A8'], 'Abgelehnte Zeilen bei „voll“, unter „Mehr“ und beim Abmelden', async () => {
    const jana = await konto('jana'), pj = await jana.seite()
    await pj.goto(basis + '/#start'); await drinnen(pj)
    await gewichtEinschalten(pj); await gewicht(pj, '64')
    await gesendet(pj, jana.ich.id)
    // Eine Zeile, die der Server ablehnt (Einheit passt nicht zur Messart), bleibt nur auf dem Gerät
    const zeit = new Date().toISOString(), id = await pj.evaluate(() => crypto.randomUUID())
    await dbAblegen(pj, jana.ich.id, [{ tabelle: 'messwert', id, daten: { art: 'gewicht', wert: 65, einheit: 'cm', gemessen_am: zeit, notiz: null }, version: 0, geaendert_geraet: zeit, geloescht: false, rev: 1 }])
    await abgleichen(pj)
    const zeile = async () => (await dbLesen(pj, jana.ich.id)).zeilen.find(z => z.id === id), vorher = await zeile()
    // Der Server meldet „voll“ (alte Grabsteine entfernt): Das Gerät lädt alles neu
    let einmal = true
    await route(pj, ABGLEICH, async r => {
      if (!einmal) return r.continue()
      einmal = false
      const antwort = await r.fetch()
      await r.fulfill({ response: antwort, json: { ...(await antwort.json()), aenderungen: [], stand: 0, mehr: false, voll: true, bereinigt: 1 } })
    })
    await abgleichen(pj)
    await bisDb(pj, jana.ich.id, d => d.meta.bereinigt === 1, 'neu geladen')
    await pj.unroute(ABGLEICH)
    befund('A8', !!vorher?.abgelehnt && !!await zeile(), { fall: 'voll', abgelehnt: vorher?.abgelehnt, nachVoll: !!await zeile() })
    await zu(pj, 'mehr')
    await pj.locator('[data-abgleich-zeile]', { hasText: '1 Hinweis' }).click()
    const blatt = await text(pj, 'dialog[open]')
    befund('A8', /Nicht übernommen .*Gewicht und Umfänge.*Angaben unvollständig oder ungültig/.test(blatt), { fall: 'unter „Mehr“ mit Grund' })
    await bild(pj, 'a8-abgelehnt')
    await pj.locator('dialog[open] .blatt-kopf button').click()
    const frage = await abmelden(pj)
    befund('A8', /^Abmelden, obwohl noch etwas offen ist\?.* 1 Änderung/.test(frage || ''), { fall: 'Abmelden zählt abgelehnte', frage })
  })

  await lauf(['A9'], 'Zwei Tabs', async () => {
    const kim = await konto('kim'), t1 = await kim.seite(), t2 = await kim.seite()
    for (const t of [t1, t2]) { await t.goto(basis + '/#training'); await t.waitForSelector('[data-frei]'); await abgeglichen(t) }
    const mid = await t1.evaluate(() => crypto.randomUUID()), holen = async () => (await serverZeilen(kim, 'messwert')).find(z => z.id === mid)
    await serverAendern(kim, { tabelle: 'messwert', id: mid, version: null }, { art: 'gewicht', wert: 70, einheit: 'kg', gemessen_am: new Date().toISOString(), notiz: null })
    await abgleichen(t1)
    const aendern = async (wert) => { const z = await holen(); await serverAendern(kim, z, { ...z.daten, wert }) }
    await aendern(71)
    // Tab 1: Antwort vom Server geholt, aber spät zugestellt; Tab 2 gleicht währenddessen ab
    let freigeben, geholt = false
    const halt = new Promise(r => { freigeben = r })
    await route(t1, ABGLEICH, async r => { const a = await r.fetch(); geholt = true; await halt; await r.fulfill({ response: a }) })
    await sichtbarWerden(t1)
    await bis(() => geholt, 'Antwort für Tab 1')
    await aendern(72)
    await sichtbarWerden(t2)
    await warten(1500) // Zeit, in der Tab 2 ohne die gemeinsame Sperre vorbeizöge
    freigeben()
    const server = await holen(), db = await bisDb(t1, kim.ich.id, d => d.meta.stand >= server.aenderung_nr, 'neuester Stand').catch(() => dbLesen(t1, kim.ich.id))
    await t1.unroute(ABGLEICH)
    await abgeglichen(t1); await abgeglichen(t2)
    const x = (await dbLesen(t1, kim.ich.id)).zeilen.find(z => z.id === mid)
    befund('A9', x?.daten.wert === 72 && db.meta.stand >= server.aenderung_nr, { wert: x?.daten.wert, stand: db.meta.stand, serverNr: server.aenderung_nr })
  })

  await lauf(['A12'], 'Großer Korb hinter einem Proxy mit kleiner Grenze', async () => {
    const lena = await konto('lena'), pl = await lena.seite()
    await pl.goto(basis + '/#training'); await pl.waitForSelector('[data-frei]'); await abgeglichen(pl)
    // 60 eigene Übungen zu je etwa 50 KB (zusammen 3 MB, unter der Grenze je Bereich von 4 MB)
    const zeit = new Date().toISOString(), ids = await pl.evaluate(() => Array.from({ length: 60 }, () => crypto.randomUUID()))
    const fuell = (n, i) => ('Übung ' + i + ' ').repeat(Math.ceil(n / 9)).slice(0, n), liste = (i) => Array.from({ length: 20 }, (_, j) => fuell(480, i + j))
    const daten = (i) => ({ art: 'kraft', seite: 'beidseitig', voraussetzung: fuell(1000, i), start: fuell(2000, i), dos: liste(i), donts: liste(i + 1), stufen: liste(i + 2), wechselkriterium: fuell(2000, i), abbruch: fuell(1000, i), platz: fuell(500, i),
      phasen: Array.from({ length: 12 }, (_, j) => ({ nr: j + 1, phase: 'Phase ' + (j + 1), bewegung: fuell(500, j), atmung: fuell(200, j), tempo: fuell(80, j) })) })
    await dbAblegen(pl, lena.ich.id, ids.map((id, i) => ({ tabelle: 'eigene_uebung', id, version: 0, geaendert_geraet: zeit, geloescht: false, rev: 1,
      daten: { name: 'Groß ' + i, status: 'privat', muskeln_primaer: [], muskeln_sekundaer: [], funktionen: [], orte: [], daten: daten(i) } })))
    let groesste = 0, abgewiesen = 0
    await route(pl, ABGLEICH, async r => {
      const n = Buffer.byteLength(r.request().postData() || '')
      if (n > 1_000_000) { abgewiesen++; return r.fulfill({ status: 413, contentType: 'text/html', body: '<h1>413 Request Entity Too Large</h1>' }) }
      groesste = Math.max(groesste, n); return r.continue()
    })
    await sichtbarWerden(pl)
    const ok = await gesendet(pl, lena.ich.id, 120000).then(() => true, () => false)
    await pl.unroute(ABGLEICH)
    const server = (await serverZeilen(lena, 'eigene_uebung')).length
    befund('A12', ok && server === 60 && abgewiesen > 0, { server, abgewiesen, groesste })
  })

  await lauf(['A13'], 'Eine Schutzregel hält einen Eintrag auf', async () => {
    const mia = await konto('mia'), pm = await mia.seite()
    await pm.goto(basis + '/#training'); await pm.waitForSelector('[data-frei]'); await abgeglichen(pm)
    // Proxy, der Anfragen mit dieser Zeichenfolge abweist (403 als HTML-Seite, ohne Kennung des Servers)
    await route(pm, ABGLEICH, r => (/; sleep \d/.test(r.request().postData() || '') ? r.fulfill({ status: 403, contentType: 'text/html', body: '<h1>403 Forbidden</h1>' }) : r.continue()))
    const notieren = async (n) => { await pm.locator('[data-notiz]').click(); await pm.locator('dialog[open] textarea').fill(n); await blattFertig(pm) }
    const eid = await freiesTraining(pm, 'Dips frei')
    await gesendet(pm, mia.ich.id)
    await notieren('Pause; sleep 60')
    await gewichtEinschalten(pm); await gewicht(pm, '58')
    // Der Messwert kommt an, die Einheit wartet und steht mit Grund unter „Mehr“
    await bisDb(pm, mia.ich.id, d => d.korb.length === 1 && d.korb[0].id === eid, 'nur die Einheit wartet')
    const messwerte = (await serverZeilen(mia, 'messwert')).length
    await zu(pm, 'mehr')
    await pm.locator('[data-abgleich-zeile]', { hasText: '1 Hinweis' }).click()
    const haengt = await text(pm, '[data-haengen]')
    await bild(pm, 'a13-haengt')
    befund('A13', messwerte === 1 && haengt.includes('Bleibt vorerst auf diesem Gerät') && haengt.includes('Pause; sleep 60'), { fall: 'übriges kommt an, der Eintrag steht da', messwerte, haengt })
    await pm.locator('dialog[open] .blatt-kopf button').click()
    await zu(pm, 'einheit/' + eid)
    await notieren('60 s Pause')
    await gesendet(pm, mia.ich.id)
    const server = (await serverZeilen(mia, 'einheit')).find(z => z.id === eid)
    befund('A13', server.daten.notiz === '60 s Pause', { fall: 'nach der Änderung übertragen', notiz: server.daten.notiz })
  })

  await lauf(['Export'], 'Export: Fehler des Servers als Meldung, nicht als Datei', async () => {
    // Am Rechner lädt die Datei herunter; am Handy (Teilen möglich) erst holen, dann „Datei sichern“
    const rechner = await kontext({ isMobile: false, hasTouch: false, viewport: { width: 1180, height: 760 }, storageState: await chef.ctx.storageState() }), pr = await rechner.seite()
    const geladen = []
    pr.on('download', d => geladen.push(d.suggestedFilename()))
    await pr.goto(basis + '/#fortschritt')
    const los = pr.locator('[data-export-los]'), meldung = () => pr.locator('dialog[open] .meldung').innerText()
    const oeffnen = async (art) => { await pr.locator(`[data-export=${art}]`).click(); await los.waitFor() }
    await oeffnen('csv')
    const [dl] = await Promise.all([pr.waitForEvent('download', { timeout: 30000 }), los.click()])
    const kopf = fs.readFileSync(await dl.path()).subarray(0, 2).toString('latin1')
    befund('Export', kopf === 'PK' && /\.zip$/.test(dl.suggestedFilename()), { fall: 'CSV', name: dl.suggestedFilename().replace(/\d{4}-\d\d-\d\d/, '…'), kopf })
    await p.evaluate(() => { navigator.canShare = () => true; navigator.share = async (x) => { window.__geteilt = [x.files[0].name, x.files[0].size] } })
    await zu(p, 'fortschritt'); await p.locator('[data-export=csv]').click(); await p.locator('[data-export-los]').click()
    await p.locator('[data-export-los]', { hasText: 'Datei sichern' }).click()
    const geteilt = await p.waitForFunction(() => window.__geteilt).then(h => h.jsonValue())
    befund('Export', /\.zip$/.test(geteilt[0]) && geteilt[1] > 500, { fall: 'Handy: erst holen, dann sichern', groesse: geteilt[1] })
    // Zu viele Exporte (429 fehler.zu_viele vom Server: Ratengrenze 10 je Minute und Route)
    let s429 = 0
    for (let i = 0; i < 12 && s429 !== 429; i++) s429 = await chef.status('/export/csv?zone=Europe%2FBerlin&bereiche=profil')
    geladen.length = 0
    await oeffnen('csv'); await los.click()
    let m = await meldung()
    befund('Export', s429 === 429 && !geladen.length && /Zu viele/.test(m), { fall: '429 fehler.zu_viele', vorher: s429, dateien: geladen, meldung: m })
    await pr.locator('dialog[open] .blatt-kopf button').click()
    // Zu große Menge (400 export.zu_gross; Antwort wie vom Server, echt erst ab 50.000 Zeilen)
    await route(pr, '**/api/v1/export/pdf?*', r => r.fulfill({ status: 400, contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({ fehler: 'export.zu_gross', meldung: 'Für diesen Zeitraum sind es zu viele Daten auf einmal. Bitte einen kürzeren Zeitraum wählen (bei allen Personen auch einzeln).' }) }))
    await oeffnen('pdf'); await los.click()
    m = await meldung()
    await bild(pr, 'export-fehler')
    befund('Export', !geladen.length && /zu viele Daten/.test(m), { fall: '400 export.zu_gross', dateien: geladen, meldung: m })
  })

  await browser.close()
  erg.ok = Object.values(erg.befunde).every(b => b.ok) && !erg.fehler.length && !erg.csp.length && !erg.konsole.length
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 2))
  console.log(erg.ok ? 'BESTANDEN' : 'NICHT BESTANDEN', JSON.stringify({ befunde: Object.fromEntries(Object.entries(erg.befunde).map(([k, v]) => [k, v.ok])), fehler: erg.fehler, csp: erg.csp, konsole: erg.konsole }))
  process.exit(erg.ok ? 0 : 1)
})().catch(e => { console.error('ABBRUCH', e); process.exit(1) })
