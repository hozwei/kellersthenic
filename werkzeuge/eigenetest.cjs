// Browserprüfung der Etappe 5: eigene Übungen und Export. Anna legt eine eigene Übung an (Entwurf übersteht das Neuladen, eine
// zweite entsteht ohne Netz), reicht sie ein; der Admin lehnt sie mit Begründung ab, Anna sieht die Begründung und reicht neu ein;
// der Admin ändert den Namen und gibt frei. Er findet sie in der Übungsliste, die Seite fragt nach, weil sie nicht geprüft ist; er nutzt
// sie im freien Training, danach gilt ihre Erholung, sie steht unter „Zuletzt“, und „Mein Verlauf“ zeigt die Kurve (Hinweis beim Zeigen,
// Tabelle). Gewicht als Linie. CSV (ZIP) und PDF: am Rechner als Download, am Handy über „Teilen“. Löschen lässt sich zurücknehmen.
// Keine Meldung der CSP, keine Fehler, keine Rückfrage des Browsers.
// Aufruf: ENGINE=webkit node eigenetest.cjs http://127.0.0.1:18080 <ordner oder ergebnis.json>   (frischer Server mit echtem Katalog
// und dem ersten Admin chef / Start-Passwort-1; ohne ENGINE Chromium). Braucht keine Grafikkarte.
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib')
const [basis, ziel = 'eigenetest-erg'] = process.argv.slice(2)
const aus = ziel.endsWith('.json') ? path.dirname(ziel) : ziel; fs.mkdirSync(aus, { recursive: true })
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }
/** Dateien eines ZIP-Archivs: Map Name → Text (aus dem Verzeichnis am Ende). */
function zipLesen(b) {
  const aus = new Map()
  for (let ende = b.lastIndexOf('PK\x05\x06', undefined, 'latin1'), i = b.readUInt32LE(ende + 16), n = b.readUInt16LE(ende + 10); n > 0; n--) {
    const [art, groesse, name, extra, notiz, ab] = [b.readUInt16LE(i + 10), b.readUInt32LE(i + 20), b.readUInt16LE(i + 28), b.readUInt16LE(i + 30), b.readUInt16LE(i + 32), b.readUInt32LE(i + 42)]
    const von = ab + 30 + b.readUInt16LE(ab + 26) + b.readUInt16LE(ab + 28), roh = b.subarray(von, von + groesse)
    aus.set(b.toString('utf8', i + 46, i + 46 + name), (art ? zlib.inflateRawSync(roh) : roh).toString('utf8'))
    i += 46 + name + extra + notiz
  }
  return aus
}

;(async () => {
  const browser = await pw[engine].launch()
  const seiten = {}
  let bildLaeuft = false // Für ein Bild setzt Playwright kurz ein eigenes Stilelement ein, das WebKit als Verstoß meldet
  const person = async (wer) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', acceptDownloads: true })
    const page = seiten[wer] = await ctx.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror', e => erg.fehler.push(`${wer}: ${e.message}`))
    page.on('dialog', d => { erg.fehler.push(`${wer}: Rückfrage des Browsers: ${d.message()}`); d.dismiss() })
    page.on('console', m => { const t = m.text(); if (/Content.Security.Policy|Refused to/i.test(t) ? !bildLaeuft : m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(t)) erg.fehler.push(`${wer}, Konsole: ${t.slice(0, 300)}`) })
    const api = huelle(async (methode, pfad, daten) => {
      const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
      if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
      return r.status() === 204 ? null : r.json()
    })
    const text = (sel) => page.locator(sel).first().innerText()
    return {
      ctx, page, api, text,
      bild: async (n) => { bildLaeuft = true; await page.screenshot({ path: `${aus}/eigene-${n}.png` }); bildLaeuft = false },
      zu: async (h, sel) => { await page.evaluate(x => { location.hash = x }, '#' + h); await page.waitForSelector(sel) },
      abgeglichen: () => page.waitForFunction(() => document.documentElement.dataset.offen === '0' && document.documentElement.dataset.abgleich === 'aktuell', null, { timeout: 30000 }),
      gemeldet: (t) => page.waitForFunction(x => document.querySelector('.streifen')?.innerText.includes(x), t).then(() => true, () => false),
      /** Ein Thema des Formulars öffnen, darin etwas tun, mit „Fertig“ schließen. */
      thema: async (k, tun) => { await page.click(`[data-thema=${k}]`); await page.waitForSelector('dialog[open]'); await tun(); await page.click('dialog[open] .hauptknopf'); await page.waitForFunction(() => !document.querySelector('dialog[open]')) }
    }
  }
  try {
    const chef = await person('chef'), { page } = chef
    await chef.api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await chef.api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const neu = await chef.api('POST', '/benutzer', { name: 'anna', anzeigename: 'Anna' })
    const anna = await person('anna'), a = anna.page
    await anna.api('POST', '/anmeldung', { name: 'anna', passwort: neu.passwort })
    await anna.api('POST', '/ich/passwort', { alt: neu.passwort, neu: 'Gruene-Wiese-Test-9' })
    const ich = await chef.api('GET', '/ich')

    // Anna legt eine eigene Übung an und reicht sie ein
    await a.goto(basis + '/#mehr'); await a.click('main a[href="#eigene"]'); await a.waitForSelector('[data-neu]')
    pruefe('Ohne eigene Übung sagt die Seite das', /Noch keine\s+eigene Übung/.test(await anna.text('.buehne h1')), await anna.text('.buehne'))
    await a.click('[data-neu]'); await a.click('[data-sichern]')
    pruefe('Ohne Namen wird nichts gespeichert', /einen Namen/.test(await anna.text('.daumen .meldung')) && await a.evaluate(() => location.hash) === '#eigene/neu', await anna.text('.daumen'))
    await a.fill('[data-name]', 'Handtuchrudern an der Tür')
    await a.click('[data-einreichen]')
    pruefe('Einreichen verlangt einen Hauptmuskel', /Hauptmuskel/.test(await anna.text('.daumen .meldung')) && await a.evaluate(() => location.hash) === '#eigene/neu', await anna.text('.daumen'))
    await anna.thema('muskeln', () => a.click('[data-muskeln=muskeln_primaer] label:has(input[value=latissimus])'))
    await anna.thema('art', () => a.selectOption('dialog[open] select[name=level]', '2'))
    await anna.thema('ablauf', async () => {
      await a.fill('dialog[open] textarea[name=start]', 'Handtuch um die Türklinke, Füße an der Tür.')
      await a.click('[data-phase-neu]'); await a.waitForSelector('[data-phase="0"]')
      const cursor = await a.waitForFunction(() => document.activeElement.closest('[data-phase="0"]') && document.activeElement.name === 'phase').then(() => true, () => false)
      pruefe('Eine neue Phase bekommt den Cursor', cursor)
      await a.fill('[data-phase="0"] input[name=phase]', 'Ziehen')
      await a.fill('[data-phase="0"] input[name=atmung]', 'Ausatmen beim Ziehen')
      await a.click('[data-phase-neu]'); await a.fill('[data-phase="1"] input[name=phase]', 'Lösen')
      await anna.bild('ablauf')
    })
    const zeilen = () => a.$$eval('[data-thema]', l => Object.fromEntries(l.map(x => [x.dataset.thema, x.querySelector('small').textContent])))
    const z1 = await zeilen()
    pruefe('Die Zeilen nennen, was eingetragen ist', z1.muskeln === 'Latissimus' && / 2$/.test(z1.art) && /2\s+Phasen/.test(z1.ablauf) && z1.umfang === 'noch leer', z1)
    await a.waitForFunction(() => localStorage.getItem('ks.entwurf.eigene.neu')?.includes('Lösen')) // der Entwurf wird nach dem Zeichnen abgelegt
    await a.reload(); await a.waitForSelector('[data-thema]')
    pruefe('Der Entwurf übersteht das Neuladen', await a.inputValue('[data-name]') === 'Handtuchrudern an der Tür' && JSON.stringify(await zeilen()) === JSON.stringify(z1), await zeilen())
    await anna.bild('formular')
    await a.click('[data-einreichen]')
    pruefe('Eingereicht: Meldung und Ansicht der Übung', await anna.gemeldet('Eingereicht. Ein Admin prüft die Übung.') && await a.waitForSelector('[data-eigene]').then(() => true) && /Ausatmen beim Ziehen/.test(await anna.text('.schritte')), await a.evaluate(() => location.hash))
    await anna.abgeglichen()

    // Ohne Netz: zweite eigene Übung, danach abgleichen
    await a.waitForFunction(() => !!navigator.serviceWorker.controller)
    await anna.zu('eigene', '[data-neu]')
    await anna.ctx.setOffline(true)
    await a.click('[data-neu]')
    await a.fill('[data-name]', 'Wandsitz am Türrahmen')
    await anna.thema('art', () => a.selectOption('dialog[open] select[name=art]', 'halten'))
    await a.click('[data-sichern]')
    const ohneNetz = await anna.gemeldet('Gespeichert.')
    await a.reload(); await a.waitForSelector('[data-eigene]')
    const liste = async (h) => { await anna.zu(h, '[data-neu]'); return a.$$eval('a[data-eigene]', l => l.map(x => x.innerText.replace(/\s+/g, ' ').trim())) }
    pruefe('Ohne Netz angelegt, auch nach dem Neuladen da', ohneNetz && /Wandsitz am Türrahmen/.test(await anna.text('.buehne h1')) && (await liste('eigene')).length === 2, await liste('eigene'))
    await anna.ctx.setOffline(false)
    await a.evaluate(() => dispatchEvent(new Event('online')))
    await anna.abgeglichen()
    const privat = await chef.api('GET', '/eigene/pruefung?status=privat')
    pruefe('Danach abgeglichen: beim Server mit Art „halten“', privat.length === 1 && privat[0].name === 'Wandsitz am Türrahmen' && privat[0].daten.art === 'halten', privat.map(x => [x.name, x.daten.art]))

    // Admin lehnt mit Begründung ab
    await page.goto(basis + '/#mehr')
    await page.waitForFunction(() => document.querySelector('main a[href="#pruefung"] .angabe')?.textContent === '1')
    await page.click('main a[href="#pruefung"]'); await page.waitForSelector('a[data-pruefung]')
    const inListe = await chef.text('a[data-pruefung] small')
    // Die Übung steht sofort da und bleibt stehen, wenn danach die Antwort des Servers kommt: Sonst ginge verloren, was man schon tippt
    await page.evaluate(() => { window.weg = 0; new MutationObserver(l => { for (const n of l.flatMap(m => [...m.removedNodes])) if (n.querySelector?.('[data-pruefung-seite]')) window.weg++ }).observe(document.body, { childList: true, subtree: true }) })
    await Promise.all([page.waitForResponse(r => r.url().endsWith('/eigene/pruefung?status=alle')), page.click('a[data-pruefung]')])
    await page.waitForSelector('[data-pruefung-seite]')
    pruefe('Prüfung zeigt Person und Übung und bleibt dabei stehen', /Anna|anna/.test(await chef.text('.buehne .frage')) && /Handtuchrudern an der Tür/.test(await chef.text('.buehne h1')) && await page.evaluate(() => new Promise(r => setTimeout(() => r(window.weg), 100))) === 0, [await chef.text('.buehne'), await page.evaluate(() => window.weg)])
    pruefe('Der Stand steht in Liste und Kopf nur einmal: „eingereicht“ mit Tag und Uhrzeit', [inListe, await chef.text('.buehne-fuss')].every(x => x.match(/eingereicht/g)?.length === 1 && /eingereicht \S+\s\S+\s\d\d:\d\d$/.test(x)), [inListe, await chef.text('.buehne-fuss')])
    await page.click('[data-ablehnen]')
    pruefe('Ablehnen verlangt eine Begründung', /warum du die Übung ablehnst/.test(await chef.text('.daumen .meldung')) && await page.locator('[data-pruefung-seite]').count() === 1, await chef.text('.daumen'))
    await page.fill('textarea[name=begruendung]', 'Bitte die Bewegung beim Lösen beschreiben.')
    await page.click('[data-ablehnen]')
    pruefe('Abgelehnt, danach ist nichts mehr zu prüfen', await chef.gemeldet('Abgelehnt.') && await page.waitForFunction(() => document.querySelector('.buehne h1')?.textContent === 'Nichts zu prüfen').then(() => true, () => false), await chef.text('.buehne h1'))

    // Anna sieht die Begründung, ergänzt und reicht neu ein
    await a.reload(); await anna.abgeglichen()
    const l = await liste('eigene')
    pruefe('Anna sieht „abgelehnt“ in ihrer Liste', l.some(x => /Handtuchrudern .* abgelehnt/.test(x)), l)
    await a.click('a[data-eigene]:has-text("Handtuchrudern")')
    pruefe('… und in der Übung die Begründung', /Abgelehnt: Bitte die Bewegung beim Lösen beschreiben\./.test(await anna.text('[data-eigene] .meldung')))
    await anna.bild('abgelehnt')
    await a.click('[data-bearbeiten]')
    await anna.thema('ablauf', () => a.fill('[data-phase="1"] textarea[name=bewegung]', 'Arme langsam strecken, Körper zurücklehnen'))
    await a.click('[data-einreichen]')
    pruefe('Neu eingereicht', await anna.gemeldet('Eingereicht. Ein Admin prüft die Übung.') && await a.waitForSelector('[data-zurueckziehen]').then(() => true), await anna.text('main'))
    await anna.abgeglichen()

    // Admin ändert den Namen und gibt frei; Protokoll
    await chef.zu('mehr', 'main a[href="#pruefung"]'); await page.click('main a[href="#pruefung"]'); await page.click('a[data-pruefung]')
    await page.fill('[data-pruefung-seite] input[name=name]', 'Rudern mit Handtuch')
    await chef.bild('pruefung')
    await page.click('[data-freigeben]')
    const frei = await chef.gemeldet('Freigegeben.')
    await page.selectOption('main select', 'freigegeben')
    await page.click('a[data-pruefung]:has-text("Rudern mit Handtuch")')
    await page.click('[data-pruefung-seite] summary')
    const protokoll = await chef.text('[data-pruefung-seite] details')
    pruefe('Freigegeben mit Änderung, beide Entscheidungen im Protokoll', frei && /\(2\)[\s\S]*freigegeben[\s\S]*geändert: name[\s\S]*abgelehnt[\s\S]*„Bitte die Bewegung beim Lösen beschreiben\.“/.test(protokoll), protokoll)

    // Admin findet sie in der Übungsliste und nutzt sie im freien Training
    await chef.zu('uebungen', 'li.uebung-zeile')
    await page.fill('.sucher input', 'Rudern mit Handtuch')
    const fund = page.locator('li.uebung-zeile', { hasText: 'Rudern mit Handtuch' })
    pruefe('In der Übungsliste mit „Freigegeben in der Installation“', /Freigegeben in der Installation/.test(await fund.innerText()), await fund.innerText())
    await fund.locator('a').click(); await page.waitForSelector('[data-eigene]')
    pruefe('Ansicht: Ablauf mit Atmung, keine 3D-Ansicht', /Ausatmen beim Ziehen[\s\S]*Arme langsam strecken/.test(await chef.text('.schritte')) && await page.locator('iframe').count() === 0, await chef.text('main'))
    await chef.bild('ansicht')
    const eigeneSeite = await page.evaluate(() => location.hash.slice(1)), uid = eigeneSeite.split('/')[1]
    // Sie ist nicht fachlich geprüft: „Jetzt trainieren“ fragt vorher, „Abbrechen“ beginnt nichts
    await page.click('[data-trainieren]')
    const nachfrage = await chef.text('dialog[open]'); await page.click('dialog[open] [data-nein]')
    pruefe('„Jetzt trainieren“ fragt bei einer ungeprüften Übung im Blatt nach, „Abbrechen“ beginnt nichts', /Fachlich noch nicht geprüft/.test(nachfrage) && await page.waitForFunction(() => !document.querySelector('dialog[open]')).then(() => true) && await page.evaluate(() => location.hash.slice(1)) === eigeneSeite && await page.locator('.streifen-lauf').count() === 0, nachfrage)

    // Freies Training. Vor einer Woche war sie schon einmal dran (vom zweiten Gerät), damit „Mein Verlauf“ zwei Termine hat.
    const woche = (min) => new Date(Date.now() - 7 * 864e5 + min * 6e4).toISOString(), [eid, euid] = [crypto.randomUUID(), crypto.randomUUID()]
    const zeile = (tabelle, id, daten) => ({ tabelle, id, daten, geaendert_geraet: woche(30) })
    await chef.api('POST', '/abgleich', { seit: 0, aenderungen: [
      zeile('einheit', eid, { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: 'Freies Training', ort_id: null, begonnen_am: woche(0), beendet_am: woche(20), regelversion: null, katalogstand: null, notiz: null }),
      zeile('einheit_uebung', euid, { einheit_id: eid, reihenfolge: 0, uebung_quelle: 'eigene', uebung_id: uid, uebung_version: null, name: 'Rudern mit Handtuch', soll: {}, notiz: null, heute: {} }),
      zeile('satz', crypto.randomUUID(), { einheit_uebung_id: euid, nr: 1, seite: null, strecke_m: null, erledigt_am: woche(10), wiederholungen: 8, last_kg: null, dauer_s: null })] })
    await page.reload(); await chef.abgeglichen()
    /** Der nächste Schritt der Einheit; in den ersten 600 ms nimmt er keinen Tipp an (Schutz vor Doppeltipp). */
    const stufe = async (n) => { await page.waitForSelector(`[data-stufe=${n}]`); await page.waitForTimeout(700) }
    await chef.zu('training', '[data-frei]'); await page.click('.daumen [data-frei]')
    await page.waitForSelector('[data-stufe=leer]'); await page.click('.daumen [data-dazu]')
    await page.fill('dialog[open] input[type=search]', 'Rudern mit Handtuch')
    await page.click('dialog[open] [data-waehlen]:has-text("Rudern mit Handtuch")')
    await stufe('satz')
    const umschalten = async () => [await page.locator('.stellwert input').first().getAttribute('name'), (await page.locator('.daumen .stillknopf').allInnerTexts()).at(-1)]
    const wdhZuerst = await umschalten(); await page.locator('.daumen .stillknopf').last().click(); await page.waitForSelector('input[name=dauer-beide]')
    const dannZeit = await umschalten(); await page.locator('.daumen .stillknopf').last().click(); await page.waitForSelector('input[name=wdh]')
    pruefe('Der Umschalter bietet an, was gerade nicht gezeigt wird', String([wdhZuerst, dannZeit]) === String([['wdh', 'Zeit statt Wiederholungen'], ['dauer-beide', 'Wiederholungen statt Zeit']]), [wdhZuerst, dannZeit])
    pruefe('Der Satz zeigt, was vor einer Woche war', /zuletzt 1\s×\s8/.test(await chef.text('.zuletzt')) && await page.inputValue('input[name=wdh]') === '8', await chef.text('.buehne'))
    await page.fill('input[name=wdh]', '10'); await page.click('[data-satz-ok]')
    await stufe('antwort'); await page.click('[data-antwort=erledigt]')
    await stufe('fertig'); await page.click('.daumen [data-beenden]'); await page.waitForSelector('[data-ende]')
    await chef.abgeglichen()
    const d = await chef.api('GET', `/benutzer/${ich.id}/daten`)
    pruefe('Beim Server: eigene Übung im Training, mit Satz und Antwort', d.einheit_uebung.length === 2 && d.einheit_uebung.every(u => u.daten.uebung_quelle === 'eigene' && u.daten.uebung_id === uid) && String(d.satz.map(s => s.daten.wiederholungen).sort()) === '10,8' && String(d.rueckmeldung.map(r => r.daten.wert)) === 'erledigt', [d.einheit_uebung.map(u => u.daten.uebung_quelle), d.satz.map(s => s.daten.wiederholungen), d.rueckmeldung.map(r => r.daten.wert)])
    // Auch für eigene Übungen gilt die Erholung: Am selben Tag sagt die Seite, warum nicht und ab wann wieder
    await chef.zu(eigeneSeite, '[data-trainieren]'); await page.click('[data-trainieren]')
    const ruht = await page.waitForSelector('.daumen .meldung').then(m => m.innerText())
    pruefe('Danach sagt „Jetzt trainieren“, warum heute nicht und ab wann wieder', /^Heute nicht: Zugmuskulatur.* erst ab \S+ \d/.test(ruht) && await page.evaluate(() => location.hash.slice(1)) === eigeneSeite, ruht)

    await chef.zu('uebungen', 'li.uebung-zeile'); await page.click('label:has(input[name=liste][value=zuletzt])')
    pruefe('In der Liste „Zuletzt“ mit dem Tag', await page.waitForFunction(() => document.querySelectorAll('li.uebung-zeile').length === 1).then(() => true, () => false) && /Rudern mit Handtuch[\s\S]*zuletzt heute/.test(await page.innerText('li.uebung-zeile')), await page.innerText('main'))
    await page.click('label:has(input[name=liste][value=alle])')

    // „Mein Verlauf“: Kurve, Hinweis beim Zeigen, Tabelle
    await chef.zu(eigeneSeite, '[data-verlauf]')
    await page.click('[data-verlauf] > summary')
    const kurve = page.locator('[data-verlauf] .kurve svg'), box = await kurve.boundingBox()
    await kurve.tap({ position: { x: box.width * 0.9, y: box.height / 2 } }) // Handy: Tippen zeigt den Hinweis
    pruefe('Verlaufskurve mit zwei Terminen, Tippen zeigt den Wert', /2 Termine/.test(await chef.text('[data-verlauf] > summary')) && await kurve.locator('circle').count() === 2 && /10 Wdh\./.test(await chef.text('.kurve-hinweis')), await chef.text('[data-verlauf]'))
    await chef.bild('verlauf')
    await page.click('.kurve-tabelle summary'); await page.waitForSelector('.kurve-tabelle td')
    pruefe('… und dieselben Werte als Tabelle', String(await page.locator('.kurve-tabelle td:nth-child(2)').allInnerTexts()) === '8 Wdh.,10 Wdh.', await chef.text('.kurve-tabelle'))

    // Gewicht: ab Werk verborgen (Paket E2), eingeschaltet, zwei Werte, Linie
    await chef.zu('fortschritt/koerper', '[data-messgruppe]')
    pruefe('Körperdaten sind ab Werk aus', await page.locator('[data-messgruppe]:checked').count() === 0 && await page.locator('[data-messwert-neu]').count() === 0)
    await page.click('label:has([data-messgruppe=gewicht])')
    for (const [w, tag] of [['74,5', '2026-11-01'], ['73,2', '2026-12-01']]) {
      await page.click('.daumen [data-messwert-neu]')
      await page.fill('dialog[open] input[name=messwert]', w); await page.fill('dialog[open] input[type=date]', tag)
      await page.click('[data-messwert-sichern]'); await page.waitForSelector(`[data-messwert]:has-text("${w} kg")`)
    }
    pruefe('Gewicht: letzter Wert groß, Unterschied, Linie, beide Werte darunter', /73,2\s*kg/.test(await chef.text('.buehne')) && /1,3\s*kg weniger/.test(await chef.text('.buehne')) && await page.locator('.linie polyline').count() === 1 && await page.locator('[data-messwert]').count() === 2, await chef.text('main'))
    await chef.bild('gewicht')
    await chef.abgeglichen()

    // Mitnehmen am Rechner: Download von CSV (ZIP) und PDF, auch für alle Personen
    const mitnehmen = async (p, art, wahl = async () => {}) => { await p.click(`[data-export=${art}]`); await p.waitForSelector('dialog[open]'); await wahl(); await p.click('[data-export-los]') }
    const rechner = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'de-DE', timezoneId: 'Europe/Berlin', acceptDownloads: true, storageState: await chef.ctx.storageState() })
    const r = seiten.rechner = await rechner.newPage()
    r.setDefaultTimeout(20000); r.on('pageerror', e => erg.fehler.push('Rechner: ' + e.message))
    await r.goto(basis + '/#fortschritt'); await r.waitForSelector('[data-export]')
    const laden = async (art, wahl) => { const [dl] = await Promise.all([r.waitForEvent('download'), mitnehmen(r, art, wahl)]); const p = path.join(aus, dl.suggestedFilename()); await dl.saveAs(p); await r.waitForFunction(() => !document.querySelector('dialog[open]')); return { name: dl.suggestedFilename(), inhalt: fs.readFileSync(p) } }
    const csv = await laden('csv'), pdf = await laden('pdf')
    const tabellen = zipLesen(csv.inhalt)
    pruefe('CSV: eine Tabelle je Bereich mit den eigenen Werten', /^kellersthenic-chef-.*\.zip$/.test(csv.name) && tabellen.size >= 12 && /Rudern mit Handtuch/.test(tabellen.get('uebungen.csv')) && /74,5|74\.5/.test(tabellen.get('messwerte.csv')), [csv.name, [...tabellen.keys()]])
    pruefe('PDF-Bericht', /^kellersthenic-chef-.*\.pdf$/.test(pdf.name) && pdf.inhalt.subarray(0, 4).toString() === '%PDF' && pdf.inhalt.length > 5000, [pdf.name, pdf.inhalt.length])
    const alle = await laden('csv', () => r.selectOption('dialog[open] select', 'alle')), je = zipLesen(alle.inhalt)
    pruefe('CSV für alle Personen: je Person ein Ordner, Annas Übungen dabei', /-alle-/.test(alle.name) && je.has('chef/profil.csv') && /Rudern mit Handtuch[\s\S]*Wandsitz|Wandsitz[\s\S]*Rudern mit Handtuch/.test(je.get('anna/eigene_uebungen.csv') || ''), [alle.name, [...je.keys()].slice(0, 30)])
    await rechner.close()

    // Mitnehmen am Handy: erst erstellen, dann „Datei sichern“ über das Teilen-Blatt des Geräts
    await page.evaluate(() => { navigator.canShare = () => true; navigator.share = async (x) => { window.geteilt = x.files.map(f => [f.name, f.size]) } })
    await chef.zu('fortschritt', '[data-export]'); await mitnehmen(page, 'csv')
    await page.waitForFunction(() => document.querySelector('[data-export-los]')?.textContent === 'Datei sichern')
    await page.click('[data-export-los]')
    const geteilt = await page.waitForFunction(() => window.geteilt).then(x => x.jsonValue(), () => null)
    pruefe('Handy: „Datei sichern“ teilt dieselbe Datei', geteilt?.length === 1 && geteilt[0][0] === csv.name && geteilt[0][1] > 500, geteilt)

    // Löschen mit „Rückgängig“
    await a.reload(); await anna.abgeglichen(); await liste('eigene'); await a.click('a[data-eigene]:has-text("Wandsitz")')
    await a.click('[data-loeschen]')
    const frage = await anna.text('dialog[open]')
    await a.click('dialog[open] [data-ja]'); await anna.gemeldet('Gelöscht: Wandsitz am Türrahmen')
    const danach = await liste('eigene')
    await a.click('.streifen button')
    const wieder = await a.waitForSelector('a[data-eigene]:has-text("Wandsitz")').then(() => true, () => false)
    pruefe('Löschen fragt im Blatt nach und lässt sich zurücknehmen', /„Wandsitz am Türrahmen“ löschen\?/.test(frage) && danach.length === 1 && wieder, [frage, danach])
    await anna.abgeglichen()
    const beimServer = (await chef.api('GET', '/eigene/pruefung?status=alle')).map(x => x.name).sort()
    pruefe('Auch beim Server wieder da, die freigegebene mit neuem Namen', String(beimServer) === 'Rudern mit Handtuch,Wandsitz am Türrahmen', beimServer)
    await a.setViewportSize({ width: 1280, height: 900 })
    await anna.bild('liste-breit')
  } catch (e) {
    erg.fehler.push('Abbruch: ' + (e.stack || String(e)).slice(0, 900)); bildLaeuft = true
    for (const [n, p] of Object.entries(seiten)) {
      console.log('Stelle', n, JSON.stringify(await p.evaluate(() => ({ hash: location.hash, text: (document.querySelector('dialog[open]') || document.querySelector('main'))?.innerText.slice(0, 500) })).catch(() => null)))
      await p.screenshot({ path: `${aus}/abbruch-${n}.png` }).catch(() => {})
    }
  }
  await browser.close()
  fs.writeFileSync(path.join(aus, 'eigenetest.json'), JSON.stringify(erg, null, 1))
  const ab = erg.pruefungen.filter(p => !p.ok).length
  console.log('Prüfungen', erg.pruefungen.length, 'Abweichungen', ab, 'Fehler', erg.fehler.length, erg.fehler.join('\n'))
  process.exit(ab || erg.fehler.length ? 1 : 0)
})()
