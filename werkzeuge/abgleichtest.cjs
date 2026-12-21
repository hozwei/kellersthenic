// Browserprüfung der Befunde zum Offline-Abgleich (Code-Review, A1–A12 ohne A4): je Befund ein Ablauf, der den Fehler zeigt,
// solange er besteht. A1 Eingaben überleben Abgleich und Neuzeichnen (Satz, Notiz, Soll der Vorlage, Profil, Liste und Zahl
// der eigenen Übung); A2 Notiz und „Einheit beenden“ direkt hintereinander; A3 veraltetes Formular gibt einen Konflikt, eine
// vom Server gewonnene Fassung bleibt Basis; A5 Abmelden bei Fehler des Servers (Menü, Pflichtseite, 429 beim Nachholen);
// A6 Kontowechsel ohne Neuladen (Index, späte Antwort, Daten nach 401, 409 lädt neu); A7 Speicherfehler sichtbar, Navigation
// erst nach Erfolg, persist(), Service Worker bei vollem Cache; A8 abgelehnte Zeilen bei „voll“ und beim Abmelden;
// A9 zwei Tabs; A10 Änderung während eines Abgleichs; A11 OIDC nach Abmelden ohne Netz; A12 großer Korb hinter einem Proxy
// mit kleiner Grenze; Export: Ablehnung des Servers (400, 429) als Meldung statt als Datei. Keine Meldung der CSP, keine
// unerwarteten Fehler der Seite.
// Braucht keine Grafikkarte. Aufruf: node abgleichtest.cjs http://127.0.0.1:18080 <ergebnis.json>   (NUR=A1,A2 … wählt aus)
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog haben.
const { chromium } = require('playwright')
const { huelle, code } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'abgleichtest.json'] = process.argv.slice(2)
const NUR = process.env.NUR ? new Set(process.env.NUR.split(',')) : null
const erg = { befunde: {}, csp: [], fehler: [], erwartet: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const warten = (ms) => new Promise(r => setTimeout(r, ms))
const PW = 'Abgleich-Test-Passwort-9'
let erwarteFehler = false
const befund = (id, ok, angaben = {}) => {
  const alt = erg.befunde[id]
  erg.befunde[id] = { ok: (alt ? alt.ok : true) && !!ok, pruefungen: [...(alt?.pruefungen || []), { ok: !!ok, ...angaben }] }
  console.log(ok ? '✓' : '✗', id, JSON.stringify(angaben))
}

;(async () => {
  const browser = await chromium.launch()
  const kontext = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'allow' })
    const apiRoh = async (m, p, d) => {
      const r = await ctx.request.fetch(basis + '/api/v1' + p, { method: m, headers: { origin: basis, 'content-type': 'application/json' }, data: d })
      if (!r.ok()) throw Error(`${m} ${p}: ${r.status()} ${await r.text()}`)
      return r.status() === 204 ? null : r.json()
    }
    const k = { ctx, api: huelle(apiRoh), dialoge: [] }
    k.status = async (p) => (await ctx.request.fetch(basis + '/api/v1' + p)).status()
    k.seite = async () => {
      const page = await ctx.newPage()
      page.on('console', m => {
        const t = m.text()
        if (/Content.Security.Policy|Refused to/i.test(t)) erg.csp.push(t.slice(0, 300))
        else if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(t)) (erwarteFehler ? erg.erwartet : erg.konsole).push(t.slice(0, 200))
      })
      page.on('pageerror', e => (erwarteFehler ? erg.erwartet : erg.fehler).push(String(e).slice(0, 300)))
      page.on('dialog', d => { k.dialoge.push(d.message()); d.accept() })
      return page
    }
    return k
  }
  /** Neues Konto über den Admin; meldet es in einem eigenen Kontext an (Passwort, zweiter Faktor). */
  const konto = async (chef, name) => {
    const r = await chef.api('POST', '/benutzer', { name, anzeigename: name[0].toUpperCase() + name.slice(1) })
    const k = await kontext()
    await k.api('POST', '/anmeldung', { name, passwort: r.passwort })
    await k.api('POST', '/ich/passwort', { alt: r.passwort, neu: PW })
    k.ich = await k.api('GET', '/ich')
    k.name = name
    return k
  }
  // Datenbank des Kontos auf dem Gerät lesen (null, wenn es sie nicht gibt; legt nie eine neue an)
  const dbLesen = (page, id) => page.evaluate(async (id) => {
    const name = 'kellersthenic-' + id
    if (!(await indexedDB.databases()).some(d => d.name === name)) return null
    const db = await new Promise((ok, f) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => f(r.error) })
    try {
      const alle = (s) => new Promise((ok, f) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => f(r.error) })
      return { zeilen: await alle('zeilen'), korb: await alle('korb'), meta: Object.fromEntries((await alle('meta')).map(m => [m.k, m.w])) }
    } finally { db.close() }
  }, id)
  /** Wartet, bis die Datenbank des Kontos pruefen(inhalt) erfüllt. */
  const bisDb = async (page, id, pruefen, ms = 30000) => {
    for (const ende = Date.now() + ms; ;) {
      const d = await dbLesen(page, id)
      if (d && pruefen(d)) return d
      if (Date.now() > ende) throw Error('Zeit abgelaufen: Datenbank von ' + id + ': ' + JSON.stringify(d && { zeilen: d.zeilen.map(z => z.tabelle), korb: d.korb.length, meta: Object.keys(d.meta) }))
      await warten(500)
    }
  }
  // Zeilen samt Korbeinträgen direkt ablegen (nur für Fälle, die die Oberfläche nicht erzeugen kann)
  const dbAblegen = (page, id, zeilen) => page.evaluate(async ({ id, zeilen }) => {
    const db = await new Promise((ok, f) => { const r = indexedDB.open('kellersthenic-' + id); r.onsuccess = () => ok(r.result); r.onerror = () => f(r.error) })
    await new Promise((ok, f) => {
      const t = db.transaction(['zeilen', 'korb'], 'readwrite')
      for (const z of zeilen) { t.objectStore('zeilen').put(z); t.objectStore('korb').put({ tabelle: z.tabelle, id: z.id, zeit: z.geaendert_geraet }) }
      t.oncomplete = ok; t.onerror = () => f(t.error)
    })
    db.close()
  }, { id, zeilen })
  // Route-Handler: ein Fehler (z. B. Route schon erledigt, weil die Seite weiter ist) beendet nicht die ganze Prüfung
  const route = (page, muster, fn) => page.route(muster, async r => { try { await fn(r) } catch (e) { if (!/already handled|closed/i.test(String(e))) erg.fehler.push('Route ' + muster + ': ' + String(e).slice(0, 200)) } })
  const roh = (ctx, m, pfad, d) => ctx.request.fetch(basis + '/api/v1' + pfad, { method: m, headers: { origin: basis, 'content-type': 'application/json' }, data: d })
  const zu = async (page, h) => { await page.evaluate((x) => { location.hash = x }, '#' + h); await page.waitForFunction((x) => location.hash === x, '#' + h) }
  const abgeglichen = (page, ms = 30000) => page.waitForFunction(() => { const a = document.querySelector('.abgleich'); return a && a.dataset.offen === '0' && /Abgeglichen/.test(a.textContent) }, null, { timeout: ms })
  const antwortAbgleich = (page, ms = 30000) => page.waitForResponse(r => r.url().endsWith('/api/v1/abgleich') && r.request().method() === 'POST', { timeout: ms })
  /** Abgleich anstoßen (wie beim Zurückkehren zur Seite) und warten, bis er durch ist. */
  const abgleichen = async (page) => {
    const a = antwortAbgleich(page)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await a; await abgeglichen(page); await warten(400)
  }
  /** Nach einer Änderung: Abgleich (1,5 s später) abwarten. */
  const nachAenderung = async (page) => { await warten(2300); await abgeglichen(page) }
  const serverZeilen = async (k, tabelle) => (await k.api('POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen.filter(a => a.tabelle === tabelle)
  const serverAendern = (k, z, daten, zeit = new Date()) => k.api('POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: z.tabelle, id: z.id, version_basis: z.version, daten, geaendert_geraet: zeit.toISOString(), geloescht: false }] })
  const abmeldenImMenue = async (page) => { await page.click('details.menue summary'); await page.click('.menue-liste button:has-text("Abmelden")') }
  const einheitMitAktivitaet = async (page, name) => {
    await zu(page, 'training')
    await page.click('button:has-text("Freies Training starten")')
    await page.waitForSelector('button:has-text("Übung hinzufügen")')
    await page.click('button:has-text("Übung hinzufügen")')
    await page.fill('label:has-text("Oder freie Aktivität") input', name)
    await page.click('.waehlen button:has-text("Hinzufügen")')
    await page.waitForSelector('.einheit-uebung')
    return page.url().split('#einheit/')[1]
  }
  const lauf = async (ids, name, fn) => {
    if (NUR && !ids.some(i => NUR.has(i))) return
    console.log('—', name)
    try { await fn() } catch (e) {
      for (const i of ids) befund(i, false, { abbruch: name + ': ' + String(e.stack || e).slice(0, 600) })
    }
    erwarteFehler = false
  }

  const chef = await kontext()
  await chef.api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
  await chef.api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: PW })
  chef.ich = await chef.api('GET', '/ich')
  const keller = (await chef.api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
  await chef.api('POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
  await chef.api('POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
  const p = await chef.seite()
  await p.goto(basis + '/#training')
  await p.waitForSelector('button:has-text("Freies Training starten")')
  await abgeglichen(p)

  await lauf(['A1', 'A2', 'A7'], 'Einheit: Satz, Notiz, Beenden', async () => {
    await einheitMitAktivitaet(p, 'Klimmzug frei')
    await nachAenderung(p)
    // A1: Satz anlegen, sofort Last tippen; der Abgleich danach (Server bestätigt den Satz) darf die Eingabe nicht verwerfen
    let a = antwortAbgleich(p)
    await p.click('button:has-text("+ Satz")')
    const kg = p.locator('input[aria-label="kg 1"]')
    await kg.waitFor()
    await kg.fill('12')
    await a; await abgeglichen(p); await warten(500)
    befund('A1', (await kg.inputValue()) === '12', { fall: 'Last nach Abgleich', wert: await kg.inputValue() })
    await kg.press('Tab')
    await warten(2500); await abgeglichen(p)
    const db = await dbLesen(p, chef.ich.id)
    const satz = db.zeilen.find(z => z.tabelle === 'satz')
    befund('A1', satz?.daten.last_kg === 12, { fall: 'Last gespeichert', last_kg: satz?.daten.last_kg })
    // A1: Notiz tippen, Abgleich ohne Änderung (zurück zur Seite)
    const notiz = p.locator('label:has-text("Notiz") textarea')
    await notiz.fill('Gute Einheit')
    await abgleichen(p)
    befund('A1', (await notiz.inputValue()) === 'Gute Einheit', { fall: 'Notiz nach Abgleich', wert: await notiz.inputValue() })
    // A2: Notiz tippen und sofort „Einheit beenden“
    const id = p.url().split('#einheit/')[1]
    await notiz.fill('Gute Einheit 2')
    await p.click('button:has-text("Einheit beenden")')
    await p.waitForFunction(() => location.hash === '#training')
    await warten(800)
    const e = (await dbLesen(p, chef.ich.id)).zeilen.find(z => z.tabelle === 'einheit' && z.id === id)
    befund('A2', e?.daten.notiz === 'Gute Einheit 2' && !!e?.daten.beendet_am, { notiz: e?.daten.notiz, beendet: e?.daten.beendet_am })
    await abgeglichen(p)
    // A7: Schreiben scheitert (Speicher voll): Meldung, keine Navigation
    await einheitMitAktivitaet(p, 'Rudern frei')
    await nachAenderung(p)
    erwarteFehler = true
    await p.evaluate(() => { window.__put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('Prüfung: Speicher voll', 'QuotaExceededError') } })
    await p.click('button:has-text("Einheit beenden")')
    await warten(1500)
    const hash = await p.evaluate(() => location.hash)
    const meldung = await p.locator('.meldung.fehler[role="alert"]').allInnerTexts()
    await p.screenshot({ path: bild('a7-speicherfehler'), fullPage: true })
    await p.evaluate(() => { IDBObjectStore.prototype.put = window.__put })
    erwarteFehler = false
    befund('A7', hash.startsWith('#einheit/') && meldung.some(m => /speicher/i.test(m)), { fall: 'Speichern scheitert', hash, meldung })
    await p.click('.meldung.fehler[role="alert"] button:has-text("Gesehen")', { timeout: 3000 }).catch(() => {})
  })

  await lauf(['A10'], 'Änderung während eines laufenden Abgleichs', async () => {
    await einheitMitAktivitaet(p, 'Liegestütz frei')
    await nachAenderung(p)
    let erste = true
    await route(p, '**/api/v1/abgleich', async r => { if (erste) { erste = false; await warten(4000) } await r.continue() })
    await p.click('button:has-text("+ Satz")')
    await warten(2500)
    await p.click('button:has-text("+ Satz")')
    const ok = await abgeglichen(p, 12000).then(() => true, () => false)
    befund('A10', ok, { offen: await p.getAttribute('.abgleich', 'data-offen') })
    await p.unroute('**/api/v1/abgleich')
    if (!ok) await abgleichen(p)
  })

  await lauf(['A1'], 'Profil: Eingabe nach dem Speichern', async () => {
    await zu(p, 'profil')
    await p.fill('label:has-text("Geburtsjahr") input', '1990')
    const a = antwortAbgleich(p)
    await p.click('button:has-text("Profil speichern")')
    await p.waitForSelector('text=Gespeichert.')
    const notiz = p.locator('label:has-text("Notiz") textarea')
    await notiz.fill('Nach dem Speichern')
    await a; await abgeglichen(p); await warten(600)
    befund('A1', (await notiz.inputValue()) === 'Nach dem Speichern', { fall: 'Profil nach Bestätigung', wert: await notiz.inputValue() })
  })

  await lauf(['A1', 'A3'], 'Vorlage: Soll-Felder und veraltetes Formular', async () => {
    await zu(p, 'vorlage/neu')
    await p.fill('label:has-text("Name") input', 'Runde A')
    await p.click('button:has-text("Übung hinzufügen")')
    await p.fill('label:has-text("Oder freie Aktivität") input', 'Hängen frei')
    await p.click('.waehlen button:has-text("Hinzufügen")')
    await p.click('button.los:has-text("Speichern")')
    await p.waitForFunction(() => /^#vorlage\/[0-9a-f-]{36}$/.test(location.hash))
    await p.waitForSelector('text=Gespeichert.')
    const id = p.url().split('#vorlage/')[1]
    await warten(2000); await abgeglichen(p)
    // A1: Soll tippen, Abgleich ohne Änderung
    const wdh = p.locator('.bloecke label:has-text("Wiederholungen") input')
    await wdh.fill('12')
    await abgleichen(p)
    befund('A1', (await wdh.inputValue()) === '12', { fall: 'Soll der Vorlage nach Abgleich', wert: await wdh.inputValue() })
    await wdh.press('Tab')
    // A3: anderes Gerät ändert den Namen; dieses Gerät gleicht ab und speichert danach sein altes Formular
    const v = (await serverZeilen(chef, 'vorlage')).find(z => z.id === id)
    await serverAendern(chef, v, { ...v.daten, name: 'Runde B (Tablet)' })
    await abgleichen(p)
    const lokal = (await dbLesen(p, chef.ich.id)).zeilen.find(z => z.tabelle === 'vorlage' && z.id === id)
    await p.click('label:has-text("Entwurf") input')
    const a = antwortAbgleich(p)
    await p.click('button.los:has-text("Speichern")')
    await a; await abgeglichen(p); await warten(500)
    const konflikte = (await chef.api('GET', '/ich/konflikte')).filter(k => k.tabelle === 'vorlage' && k.zeile_id === id)
    const server = (await serverZeilen(chef, 'vorlage')).find(z => z.id === id)
    befund('A3', konflikte.length === 1 && konflikte[0].unterlegen?.name === 'Runde B (Tablet)',
      { fall: 'Formular veraltet', lokalName: lokal?.daten.name, konflikte: konflikte.map(k => k.unterlegen?.name), server: server?.daten.name, entwurf: server?.daten.entwurf })
  })

  await lauf(['A3'], 'Vom Server gewonnener Konflikt, Zeile inzwischen erneut geändert', async () => {
    await einheitMitAktivitaet(p, 'Dips frei')
    await p.click('button:has-text("+ Satz")')
    const wdh = p.locator('input[aria-label="Wdh. 1"]')
    await wdh.waitFor()
    await wdh.fill('10'); await wdh.press('Tab')
    await nachAenderung(p)
    const db = await dbLesen(p, chef.ich.id)
    const eu = db.zeilen.find(z => z.tabelle === 'einheit_uebung' && z.daten.name === 'Dips frei')
    const s = (await serverZeilen(chef, 'satz')).find(z => z.daten.einheit_uebung_id === eu.id)
    // Anderes Gerät mit späterer Uhr: seine Fassung gewinnt jeden Konflikt
    await serverAendern(chef, s, { ...s.daten, wiederholungen: 20 }, new Date(Date.now() + 3600_000))
    let erste = true
    await route(p, '**/api/v1/abgleich', async r => { if (erste) { erste = false; await warten(3000) } await r.continue() })
    const a = antwortAbgleich(p)
    await wdh.fill('11'); await wdh.press('Tab')
    await warten(2500)
    await wdh.fill('12'); await wdh.press('Tab')
    await a
    await warten(4000)
    await p.unroute('**/api/v1/abgleich')
    await abgleichen(p)
    await warten(500)
    const server = (await serverZeilen(chef, 'satz')).find(z => z.id === s.id)
    const konflikte = (await chef.api('GET', '/ich/konflikte')).filter(k => k.zeile_id === s.id)
    befund('A3', server?.daten.wiederholungen === 20 && konflikte.length === 2,
      { fall: 'Version nach verlorenem Konflikt', server: server?.daten.wiederholungen, konflikte: konflikte.map(k => k.unterlegen?.wiederholungen) })
  })

  await lauf(['A1'], 'Eigene Übung: Liste und Zahl', async () => {
    await zu(p, 'eigene/neu')
    await p.fill('.eigene-formular label:has-text("Name") input', 'Brett hängen')
    await p.click('button.los:has-text("Speichern")')
    await p.waitForFunction(() => /^#eigene\/[0-9a-f-]{36}$/.test(location.hash))
    const id = p.url().split('#eigene/')[1]
    await zu(p, 'eigene/' + id + '/bearbeiten')
    await p.waitForSelector('.eigene-formular')
    await warten(2500); await abgeglichen(p)
    const dos = p.locator('label:has-text("Darauf achten") textarea')
    await dos.fill('Schultern aktiv\nNicht schwingen')
    await abgleichen(p)
    befund('A1', (await dos.inputValue()) === 'Schultern aktiv\nNicht schwingen', { fall: 'Liste der eigenen Übung nach Abgleich', wert: await dos.inputValue() })
    await dos.press('Tab')
    const saetze = p.locator('.eigene-formular label:has-text("Sätze") input')
    await saetze.fill('4')
    await abgleichen(p)
    befund('A1', (await saetze.inputValue()) === '4', { fall: 'Zahl der eigenen Übung nach Abgleich', wert: await saetze.inputValue() })
    await saetze.press('Tab')
  })

  await lauf(['A5'], 'Abmelden bei Fehler des Servers', async () => {
    const emil = await konto(chef, 'emil')
    const pe = await emil.seite()
    await pe.goto(basis + '/#start')
    await pe.waitForSelector('nav')
    await route(pe, '**/api/v1/abmeldung', r => r.fulfill({ status: 503, contentType: 'text/plain', body: 'Wartung' }))
    await abmeldenImMenue(pe)
    await pe.waitForSelector('text=Benutzername')
    await pe.unroute('**/api/v1/abmeldung')
    await pe.reload()
    await pe.waitForSelector('text=Benutzername', { timeout: 15000 }).catch(() => {})
    const s1 = await emil.status('/ich')
    befund('A5', s1 === 401 && await pe.isVisible('text=Benutzername'), { fall: 'Menü, 503', ich: s1 })
    // Vorgemerkte Abmeldung (ohne Netz), beim Nachholen 429: bleibt vorgemerkt, Konto nicht wieder aktiv
    const gustl = await konto(chef, 'gustl')
    const pg = await gustl.seite()
    await pg.goto(basis + '/#start')
    await pg.waitForSelector('nav')
    await gustl.ctx.setOffline(true)
    await abmeldenImMenue(pg)
    await pg.waitForSelector('text=Benutzername')
    await gustl.ctx.setOffline(false)
    await route(pg, '**/api/v1/abmeldung', r => r.fulfill({ status: 429, contentType: 'application/json', body: '{"fehler":"fehler.zu_viele"}' }))
    await pg.reload()
    await pg.waitForSelector('nav, label:has-text("Benutzername")', { timeout: 15000 }).catch(() => {})
    await warten(1000)
    const angemeldet = await pg.isVisible('nav')
    const merker = await pg.evaluate(() => localStorage.getItem('ks.abmelden'))
    await pg.unroute('**/api/v1/abmeldung')
    await pg.reload()
    await pg.waitForSelector('text=Benutzername', { timeout: 15000 }).catch(() => {})
    const s2 = await gustl.status('/ich')
    befund('A5', !angemeldet && merker === '1' && s2 === 401, { fall: 'Nachholen mit 429', angemeldet, merker, ich: s2 })
    // Pflichtseite (Einmalpasswort) mit 503
    const r = await chef.api('POST', '/benutzer', { name: 'frida', anzeigename: 'Frida' })
    const frida = await kontext()
    await frida.api('POST', '/anmeldung', { name: 'frida', passwort: r.passwort })
    const pf = await frida.seite()
    await pf.goto(basis + '/')
    await pf.waitForSelector('text=Eigenes Passwort festlegen')
    await route(pf, '**/api/v1/abmeldung', rt => rt.fulfill({ status: 503, contentType: 'text/plain', body: 'Wartung' }))
    await pf.getByRole('button', { name: 'Abmelden' }).click()
    await pf.waitForSelector('text=Benutzername')
    await pf.unroute('**/api/v1/abmeldung')
    await pf.reload()
    await pf.waitForSelector('label:has-text("Benutzername"), h2:has-text("Eigenes Passwort festlegen")', { timeout: 15000 }).catch(() => {})
    await warten(800)
    const s3 = await frida.status('/ich')
    befund('A5', s3 === 401 && !(await pf.isVisible('text=Eigenes Passwort festlegen')), { fall: 'Pflichtseite, 503', ich: s3 })
  })

  await lauf(['A11'], 'OIDC nach Abmelden ohne Netz', async () => {
    const hugo = await konto(chef, 'hugo')
    const ph = await hugo.seite()
    const cHugo = await code('hugo')
    // Anmeldedienst nachgestellt: Optionen zeigen ihn, der Start meldet hugo neu an und kehrt zur App zurück
    let zurueck
    const fertig = new Promise(r => { zurueck = r })
    await route(ph, '**/api/v1/anmeldung/optionen', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"oidc":{"name":"Prüfdienst"}}' }))
    await route(ph, '**/api/v1/oidc/start', async r => {
      await roh(hugo.ctx, 'POST', '/anmeldung', { name: 'hugo', passwort: PW })
      await roh(hugo.ctx, 'POST', '/anmeldung/code', { code: cHugo })
      await r.fulfill({ status: 302, headers: { location: basis + '/?zurueck=1#start' } })
      zurueck()
    })
    await ph.goto(basis + '/#start')
    await ph.waitForSelector('nav')
    // Abmelden erreicht den Server nicht (Netz kurz weg): vorgemerkt; die Anmeldeseite zeigt den Anmeldedienst
    await route(ph, '**/api/v1/abmeldung', r => r.abort('internetdisconnected'))
    await abmeldenImMenue(ph)
    await ph.waitForSelector('a:has-text("Mit Prüfdienst anmelden")')
    await ph.unroute('**/api/v1/abmeldung')
    await ph.click('a:has-text("Mit Prüfdienst anmelden")')
    await Promise.race([fertig, warten(30000)])
    await ph.waitForURL(u => String(u).includes('zurueck=1'), { timeout: 30000 })
    await ph.waitForSelector('nav, label:has-text("Benutzername")', { timeout: 15000 }).catch(() => {})
    await warten(2500)
    const s = await hugo.status('/ich')
    befund('A11', s === 200 && await ph.isVisible('nav'), { ich: s })
    await ph.unroute('**/api/v1/anmeldung/optionen'); await ph.unroute('**/api/v1/oidc/start')
  })

  await lauf(['A6'], 'Kontowechsel ohne Neuladen', async () => {
    const alma = await konto(chef, 'alma')
    const bruno = await konto(chef, 'bruno')
    const dora = await konto(chef, 'dora')
    const carl = await konto(chef, 'carl')
    const alleGeraete = async (k) => {
      const s = await k.seite()
      await s.goto(basis + '/#geraete')
      await s.getByRole('button', { name: 'Alle hier wählen' }).first().click()
      await s.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 9)
      await warten(1000)
      return s
    }
    await (await alleGeraete(dora)).close()
    // Formular der Anmeldung mit vorab geholtem Code (kein Warten auf den nächsten Zeitschritt mitten im Ablauf)
    const anmelden = async (page, name, c) => {
      await page.fill('label:has-text("Benutzername") input', name)
      await page.fill('label:has-text("Passwort") input', PW)
      await page.click('button:has-text("Anmelden")')
      await page.waitForSelector('text=Code eingeben')
      await page.fill('label:has-text("6-stelliger Code") input', c)
      await page.click('button:has-text("Anmelden")')
      await page.waitForSelector('nav', { timeout: 20000 })
    }
    // Wechsel 1: alma (alle Geräte) hat eine offene Änderung; der Admin beendet ihre Sitzungen (401); bruno meldet sich im selben Tab an
    const pa = await alleGeraete(alma)
    await pa.goto(basis + '/#training')
    await pa.waitForSelector('button:has-text("Freies Training starten")')
    await abgleichen(pa) // die Auswahl kommt mit dem nächsten Abgleich aufs Gerät (nur der Hash hat gewechselt)
    await bisDb(pa, alma.ich.id, d => d.meta.offline?.verfuegbar?.length > 0 && d.zeilen.filter(z => z.tabelle === 'geraeteauswahl').length >= 9)
    // Körperdaten sind ab Werk verborgen (Paket E2): Gruppe vorher mit Netz einschalten, damit nur der Messwert offen bleibt
    await zu(pa, 'profil')
    await pa.check('input[data-messgruppe=gewicht]')
    await abgleichen(pa)
    await route(pa, '**/api/v1/abgleich', r => r.abort('internetdisconnected'))
    await pa.fill('label:has-text("Wert") input', '70')
    await pa.click('button:has-text("Eintragen")')
    await pa.waitForSelector('text=70 kg')
    await warten(2500)
    await chef.api('POST', `/benutzer/${alma.ich.id}/abmelden`, {})
    await pa.unroute('**/api/v1/abgleich')
    await pa.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await pa.waitForSelector('text=Benutzername', { timeout: 20000 })
    await warten(1500)
    const dbA = await dbLesen(pa, alma.ich.id)
    befund('A6', !!dbA && dbA.korb.length === 1 && dbA.zeilen.length === 1 && !dbA.meta.offline,
      { fall: 'nach 401 nur offene Änderungen', zeilen: dbA?.zeilen.map(z => z.tabelle), korb: dbA?.korb.length, index: !!dbA?.meta.offline })
    // brunos Index kommt verzögert: bis dahin darf die App nicht mit dem von alma arbeiten
    await route(pa, '**/api/v1/offline', async r => { await warten(12000); await r.continue() })
    await anmelden(pa, 'bruno', await code('bruno'))
    await zu(pa, 'training')
    await pa.click('button:has-text("Freies Training starten")')
    await pa.waitForSelector('button:has-text("Übung hinzufügen")')
    await pa.click('button:has-text("Übung hinzufügen")')
    await pa.waitForSelector('.waehlen')
    await warten(1500)
    const treffer = await pa.locator('.waehlen .zeile-knopf').count()
    await pa.screenshot({ path: bild('a6-wechsel'), fullPage: true })
    befund('A6', treffer === 0, { fall: 'Index des vorigen Kontos', treffer })
    await pa.click('.waehlen button:has-text("Abbrechen")')
    const brunoIndex = (await bisDb(pa, bruno.ich.id, d => !!d.meta.offline, 40000)).meta.offline.verfuegbar
    await pa.unroute('**/api/v1/offline')
    // Wechsel 2: brunos Index wird gerade frisch geholt (Antwort kommt spät), bruno meldet sich ab, dora (alle Geräte) an
    const cDora = await code('dora')
    let freigeben, gehalten = false, n = 0
    const halt = new Promise(r => { freigeben = r })
    await route(pa, '**/api/v1/katalog/begriffe', async r => {
      if (n++ === 0) { const a = await r.fetch(); gehalten = true; await halt; await r.fulfill({ response: a }); return }
      await r.continue()
    })
    await pa.evaluate(() => dispatchEvent(new Event('online')))
    for (let i = 0; i < 50 && !gehalten; i++) await warten(100)
    await abmeldenImMenue(pa)
    await pa.waitForSelector('text=Benutzername')
    await anmelden(pa, 'dora', cDora)
    const doraIndex = JSON.stringify((await bisDb(pa, dora.ich.id, d => !!d.meta.offline, 10000)).meta.offline.verfuegbar)
    freigeben()
    await warten(2500)
    const dbD = await dbLesen(pa, dora.ich.id)
    befund('A6', gehalten && JSON.stringify(dbD?.meta.offline?.verfuegbar) === doraIndex,
      { fall: 'späte Antwort für das vorige Konto', gehalten, dora: JSON.parse(doraIndex).length, nachher: dbD?.meta.offline?.verfuegbar?.length, bruno: brunoIndex.length })
    await pa.unroute('**/api/v1/katalog/begriffe')
    // Wechsel 3: ein anderer Tab meldet carl an (gemeinsames Cookie): der nächste Abgleich (409) lädt das Konto neu
    await carl.ctx.close()
    const cCarl = await code('carl')
    await roh(pa.context(), 'POST', '/anmeldung', { name: 'carl', passwort: PW })
    await roh(pa.context(), 'POST', '/anmeldung/code', { code: cCarl })
    await zu(pa, 'start')
    await pa.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    const gewechselt = await pa.waitForSelector('text=Hallo Carl', { timeout: 15000 }).then(() => true, () => false)
    befund('A6', gewechselt, { fall: '409 lädt das Konto neu', h1: await pa.textContent('h1').catch(() => null) })
  })

  await lauf(['A7'], 'Speicher nicht verfügbar, persist(), Service Worker', async () => {
    const ida = await konto(chef, 'ida')
    await ida.ctx.addInitScript(() => {
      if (navigator.storage?.persist) { const o = navigator.storage.persist.bind(navigator.storage); navigator.storage.persist = () => { window.__persist = (window.__persist || 0) + 1; return o() } }
      if (navigator.storage?.persisted) { const o = navigator.storage.persisted.bind(navigator.storage); navigator.storage.persisted = async () => (window.__persisted = await o()) }
      if (sessionStorage.getItem('kaputt')) {
        const o = indexedDB.open.bind(indexedDB)
        indexedDB.open = (name, v) => { if (String(name).startsWith('kellersthenic-')) throw new DOMException('Prüfung: nicht verfügbar', 'InvalidStateError'); return o(name, v) }
      }
    })
    const pi = await ida.seite()
    await pi.goto(basis + '/#training')
    await pi.waitForSelector('button:has-text("Freies Training starten")')
    await warten(1500)
    const persist = await pi.evaluate(() => ({ aufrufe: window.__persist || 0, schon: window.__persisted === true }))
    befund('A7', persist.aufrufe >= 1 || persist.schon, { fall: 'persist() angefragt', ...persist })
    await pi.evaluate(() => sessionStorage.setItem('kaputt', '1'))
    await pi.reload()
    await pi.waitForSelector('nav')
    await warten(2000)
    const fehler = await pi.locator('main .meldung.fehler').allInnerTexts()
    const seite = await pi.isVisible('button:has-text("Freies Training starten")')
    await pi.screenshot({ path: bild('a7-ohne-speicher'), fullPage: true })
    befund('A7', fehler.some(m => /speicher/i.test(m)) && !seite, { fall: 'Speicher nicht verfügbar', fehler, seite })
    await pi.evaluate(() => sessionStorage.removeItem('kaputt'))
    // Service Worker: Ablage im Cache scheitert, die gute Antwort aus dem Netz kommt trotzdem an
    await pi.reload()
    await pi.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 })
    const sw = ida.ctx.serviceWorkers()[0]
    await sw.evaluate(() => { Cache.prototype.put = () => Promise.reject(new DOMException('Prüfung: Cache voll', 'QuotaExceededError')) })
    const status = await pi.evaluate(() => fetch('/schrift/Manrope-Lizenz.txt?' + Date.now()).then(r => r.status, () => 'fehler'))
    befund('A7', status === 200, { fall: 'Service Worker bei vollem Cache', status })
  })

  await lauf(['A8'], 'Abgelehnte Zeilen bei „voll“ und beim Abmelden', async () => {
    const jana = await konto(chef, 'jana')
    const pj = await jana.seite()
    await pj.goto(basis + '/#profil')
    await pj.check('input[data-messgruppe=gewicht]') // Körperdaten sind ab Werk verborgen (Paket E2)
    await pj.fill('label:has-text("Wert") input', '64')
    await pj.click('button:has-text("Eintragen")')
    await pj.waitForSelector('text=64 kg')
    await warten(2500); await abgeglichen(pj)
    // Eine Zeile, die der Server ablehnt (Einheit passt nicht zur Messart), bleibt nur auf dem Gerät
    const zeit = new Date().toISOString()
    const id = await pj.evaluate(() => crypto.randomUUID())
    await dbAblegen(pj, jana.ich.id, [{ tabelle: 'messwert', id, daten: { art: 'gewicht', wert: 65, einheit: 'cm', gemessen_am: zeit, notiz: null }, version: 0, geaendert_geraet: zeit, geloescht: false, rev: 1 }])
    await abgleichen(pj)
    const vorher = (await dbLesen(pj, jana.ich.id)).zeilen.find(z => z.id === id)
    // Server meldet „voll“ (alte Grabsteine entfernt): Gerät lädt neu auf
    let einmal = true
    await route(pj, '**/api/v1/abgleich', async r => {
      if (!einmal) return r.continue()
      einmal = false
      const antwort = await r.fetch()
      const j = await antwort.json()
      await r.fulfill({ response: antwort, json: { ...j, aenderungen: [], stand: 0, mehr: false, voll: true, bereinigt: 1 } })
    })
    await abgleichen(pj)
    await warten(1000)
    await pj.unroute('**/api/v1/abgleich')
    const nachher = (await dbLesen(pj, jana.ich.id)).zeilen.find(z => z.id === id)
    befund('A8', !!vorher?.abgelehnt && !!nachher, { fall: 'voll', abgelehnt: vorher?.abgelehnt, nachVoll: !!nachher })
    jana.dialoge.length = 0
    await abmeldenImMenue(pj)
    await pj.waitForSelector('text=Benutzername')
    befund('A8', jana.dialoge.some(d => /1 Änderungen/.test(d)), { fall: 'Abmelden zählt abgelehnte', dialoge: jana.dialoge })
  })

  await lauf(['A9'], 'Zwei Tabs', async () => {
    const kim = await konto(chef, 'kim')
    const t1 = await kim.seite(), t2 = await kim.seite()
    await t1.goto(basis + '/#training'); await t2.goto(basis + '/#training')
    await t1.waitForSelector('button:has-text("Freies Training starten")'); await t2.waitForSelector('button:has-text("Freies Training starten")')
    await abgeglichen(t1); await abgeglichen(t2)
    const mid = await t1.evaluate(() => crypto.randomUUID())
    const z0 = { tabelle: 'messwert', id: mid, version: null }
    await serverAendern(kim, z0, { art: 'gewicht', wert: 70, einheit: 'kg', gemessen_am: new Date().toISOString(), notiz: null })
    await abgleichen(t1)
    const holenX = async () => (await serverZeilen(kim, 'messwert')).find(z => z.id === mid)
    await serverAendern(kim, await holenX(), { ...(await holenX()).daten, wert: 71 })
    // Tab 1: Antwort vom Server geholt, aber spät zugestellt
    let freigeben, geholt = false
    const halt = new Promise(r => { freigeben = r })
    await route(t1, '**/api/v1/abgleich', async r => { const a = await r.fetch(); geholt = true; await halt; await r.fulfill({ response: a }) })
    await t1.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    for (let i = 0; i < 50 && !geholt; i++) await warten(200)
    await serverAendern(kim, await holenX(), { ...(await holenX()).daten, wert: 72 })
    await t2.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await warten(3000)
    freigeben()
    await warten(3000)
    await t1.unroute('**/api/v1/abgleich')
    const db = await dbLesen(t1, kim.ich.id)
    const x = db.zeilen.find(z => z.id === mid)
    const server = await holenX()
    befund('A9', x?.daten.wert === 72 && db.meta.stand >= server.aenderung_nr, { wert: x?.daten.wert, stand: db.meta.stand, serverNr: server.aenderung_nr })
  })

  await lauf(['A12'], 'Großer Korb hinter einem Proxy mit kleiner Grenze', async () => {
    const lena = await konto(chef, 'lena')
    const pl = await lena.seite()
    await pl.goto(basis + '/#training')
    await pl.waitForSelector('button:has-text("Freies Training starten")')
    await abgeglichen(pl)
    // 60 eigene Übungen zu je etwa 50 KB (zusammen 3 MB, unter der Grenze je Bereich von 4 MB)
    const zeit = new Date().toISOString()
    const ids = await pl.evaluate(() => Array.from({ length: 60 }, () => crypto.randomUUID()))
    const text = (n, i) => ('Übung ' + i + ' ').repeat(Math.ceil(n / 9)).slice(0, n)
    const liste = (i) => Array.from({ length: 20 }, (_, j) => text(480, i + j))
    const daten = (i) => ({ art: 'kraft', seite: 'beidseitig', voraussetzung: text(1000, i), start: text(2000, i), dos: liste(i), donts: liste(i + 1), stufen: liste(i + 2), wechselkriterium: text(2000, i), abbruch: text(1000, i), platz: text(500, i),
      phasen: Array.from({ length: 12 }, (_, j) => ({ nr: j + 1, phase: 'Phase ' + (j + 1), bewegung: text(500, j), atmung: text(200, j), tempo: text(80, j) })) })
    await dbAblegen(pl, lena.ich.id, ids.map((id, i) => ({ tabelle: 'eigene_uebung', id, version: 0, geaendert_geraet: zeit, geloescht: false, rev: 1,
      daten: { name: 'Groß ' + i, status: 'privat', muskeln_primaer: [], muskeln_sekundaer: [], funktionen: [], orte: [], daten: daten(i) } })))
    // Proxy davor mit 1 MB Grenze
    let groesste = 0, abgewiesen = 0
    await route(pl, '**/api/v1/abgleich', async r => {
      const n = Buffer.byteLength(r.request().postData() || '')
      if (n > 1_000_000) { abgewiesen++; return r.fulfill({ status: 413, contentType: 'text/html', body: '<h1>413 Request Entity Too Large</h1>' }) }
      groesste = Math.max(groesste, n); return r.continue()
    })
    await pl.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    const ok = await abgeglichen(pl, 120000).then(() => true, () => false)
    await pl.unroute('**/api/v1/abgleich')
    const server = (await serverZeilen(lena, 'eigene_uebung')).length
    befund('A12', ok && server === 60, { offen: await pl.getAttribute('.abgleich', 'data-offen'), server, abgewiesen, groesste })
  })

  await lauf(['Export'], 'Export: Fehler des Servers als Meldung, nicht als Datei', async () => {
    let geladen = []
    const merken = (d) => geladen.push(d.suggestedFilename())
    p.on('download', merken)
    await zu(p, 'auswertung')
    const csv = p.locator('a:has-text("CSV herunterladen")'), pdf = p.locator('a:has-text("PDF-Bericht herunterladen")')
    const meldungen = () => p.locator('section.karte:has(h2:has-text("Daten exportieren")) .meldung.fehler').allInnerTexts()
    await csv.waitFor()
    // Erfolg: Datei kommt an
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), csv.click()])
    const kopf = await new Promise(async ok => { const s = await dl.createReadStream(); s.once('data', d => { ok(d.subarray(0, 2).toString('latin1')); s.destroy() }) })
    befund('Export', kopf === 'PK' && /\.zip$/.test(dl.suggestedFilename()) && !(await meldungen()).length, { fall: 'CSV', name: dl.suggestedFilename(), kopf })
    // Zu viele Exporte (429 fehler.zu_viele vom Server: Ratengrenze 10 je Minute und Route)
    let s429 = 0
    for (let i = 0; i < 12 && s429 !== 429; i++) s429 = (await chef.ctx.request.fetch(basis + '/api/v1/export/csv?zone=Europe%2FBerlin&bereiche=profil')).status()
    geladen = []
    await csv.click()
    await warten(2500)
    let meldung = await meldungen()
    befund('Export', s429 === 429 && !geladen.length && meldung.some(m => /Zu viele/.test(m)), { fall: '429 fehler.zu_viele', vorher: s429, dateien: geladen, meldung })
    // Zu große Menge (400 export.zu_gross; Antwort wie vom Server, echt erst ab 50.000 Zeilen)
    await route(p, '**/api/v1/export/pdf?*', r => r.fulfill({ status: 400, contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({ fehler: 'export.zu_gross', meldung: 'Für diesen Zeitraum sind es zu viele Daten auf einmal. Bitte einen kürzeren Zeitraum wählen (bei allen Personen auch einzeln).' }) }))
    geladen = []
    await pdf.click()
    await warten(2500)
    meldung = await meldungen()
    await p.screenshot({ path: bild('export-fehler'), fullPage: true })
    befund('Export', !geladen.length && meldung.some(m => /zu viele Daten/.test(m)), { fall: '400 export.zu_gross', dateien: geladen, meldung })
    await p.unroute('**/api/v1/export/pdf?*')
    p.off('download', merken)
  })

  await browser.close()
  erg.ok = Object.values(erg.befunde).every(b => b.ok) && !erg.fehler.length && !erg.csp.length && !erg.konsole.length
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 2))
  console.log(erg.ok ? 'BESTANDEN' : 'FEHLER', JSON.stringify({ befunde: Object.fromEntries(Object.entries(erg.befunde).map(([k, v]) => [k, v.ok])), fehler: erg.fehler, csp: erg.csp, konsole: erg.konsole }))
  process.exit(erg.ok ? 0 : 1)
})()
