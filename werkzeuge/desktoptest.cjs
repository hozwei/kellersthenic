// Browserprüfung der Ansicht am Rechner: Landschaft je Bereich, Woche mit Schnelleintrag und Weg auf „Heute“, Schnellwahl und Vorschläge auf
// „Übungen“, Jahr auf „Fortschritt“, zweite Menüleiste auf der Übungsseite; jeweils ohne und mit Trainingsdaten, hell und dunkel, bis 900 px.
// Aufruf: ENGINE=webkit node desktoptest.cjs http://127.0.0.1:18080 <ordner oder ergebnis.json>   (frischer Server mit echtem Katalog und dem
// ersten Admin chef / Start-Passwort-1; ohne ENGINE Chromium)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = 'desktoptest-erg'] = process.argv.slice(2)
const aus = ziel.endsWith('.json') ? path.dirname(ziel) : ziel; fs.mkdirSync(aus, { recursive: true })
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }
const plus = (tag, n) => { const d = new Date(tag + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

;(async () => {
  const browser = await pw[engine].launch()
  const ctx = await browser.newContext({ viewport: { width: 1770, height: 1110 }, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'light' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  let bildLaeuft = false
  page.on('pageerror', e => erg.fehler.push(e.message))
  page.on('console', m => { const s = m.text(); if (/Content.Security.Policy|Refused to/i.test(s) ? !bildLaeuft : m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(s)) erg.fehler.push('Konsole: ' + s.slice(0, 300)) })
  const bild = async (n) => { bildLaeuft = true; await page.waitForTimeout(350); await page.screenshot({ path: `${aus}/desktop-${n}.png` }); bildLaeuft = false }
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  const uuid = () => crypto.randomUUID(), jetzt = () => new Date().toISOString()
  const senden = async (aenderungen) => { const r = await api('POST', '/abgleich', { seit: 0, aenderungen: aenderungen.map(a => ({ geaendert_geraet: jetzt(), ...a })) }), ab = JSON.stringify(r).match(/"tabelle":"[a-z_]+","id":"[^"]+","status":"abgelehnt","fehler":"[^"]*"/g); if (ab) erg.fehler.push('Testdaten abgelehnt: ' + ab.slice(0, 3).join(' ')); return r }
  const gehe = async (h, sel) => { await page.goto(basis + '/#' + h); await page.waitForSelector(sel); await page.waitForTimeout(500) }
  const heute = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
  /** Landschaft: sichtbar, unten bündig, nichts von der linken Spalte liegt darüber. */
  const landschaft = () => page.evaluate(() => {
    const p = document.querySelector('.panorama'); if (!p) return null
    const r = p.getBoundingClientRect(), teile = [...document.querySelectorAll('.buehne > :not(svg), .eingabe > *, .daumen > *')].map(x => x.getBoundingClientRect()).filter(x => x.width && x.left < r.right)
    return { art: p.dataset.panorama, hoch: Math.round(r.height), unten: Math.round(document.querySelector('.seite').getBoundingClientRect().bottom - r.bottom), ueberdeckt: teile.filter(x => x.bottom > r.top + 1).length }
  })
  const quer = () => page.evaluate(() => [...document.querySelectorAll('.weiteres')].map(e => e.scrollWidth - e.clientWidth).reduce((a, b) => Math.max(a, b), document.documentElement.scrollWidth - innerWidth))
  /** Anteil der rechten Spalte, bis zu dem etwas steht. */
  const fuellung = () => page.evaluate(() => { const w = document.querySelector('.weiteres'), r = w.getBoundingClientRect(), u = Math.max(...[...w.querySelectorAll('*')].map(x => x.getBoundingClientRect()).filter(x => x.height > 0 && x.height < 900).map(x => x.bottom)); return Math.round((Math.min(u, r.bottom) - r.top) / r.height * 100) })
  /** Formular am Rechner: Der Knopf steht direkt unter dem letzten Feld, an derselben Kante und gleich breit. */
  const formular = (q, form) => q.evaluate(f => { const l = [...document.querySelectorAll(f + ' input:not([hidden])')].map(x => x.getBoundingClientRect()).filter(x => x.width), k = document.querySelector('.hauptknopf').getBoundingClientRect(), u = l.at(-1); return { darunter: Math.round(k.top - u.bottom), kante: Math.round(k.left - u.left), breite: Math.round(k.width - u.width) } }, form)
  const passt = (m) => m.darunter >= 12 && m.darunter <= 60 && Math.abs(m.kante) <= 1 && Math.abs(m.breite) <= 1
  const fremd = async (w, h) => { const c = await browser.newContext({ viewport: { width: w, height: h }, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'light' }), q = await c.newPage(); q.setDefaultTimeout(15000); await q.goto(basis + '/'); await q.waitForSelector('#anmelden'); return q }
  const fremdBild = async (q, n) => { bildLaeuft = true; await q.waitForTimeout(400); await q.screenshot({ path: `${aus}/desktop-${n}.png` }); bildLaeuft = false }
  const anmelden = async (q, name, passwort) => { await q.fill('#anmelden input[autocomplete=username]', name); await q.fill('#anmelden input[type=password]', passwort); await q.keyboard.press('Enter'); await q.waitForSelector('#passwort') }
  try {
    // ---- Anmeldung und neues Passwort ----
    const g = await fremd(1770, 1110); let fm
    for (const [w, h] of [[900, 700], [1280, 800], [1770, 1110]]) { await g.setViewportSize({ width: w, height: h }); fm = await formular(g, '#anmelden'); pruefe(`Anmeldung bei ${w} px: Knopf direkt unter den Feldern`, passt(fm), fm) }
    await fremdBild(g, 'anmelden'); await anmelden(g, 'chef', 'Start-Passwort-1')
    fm = await formular(g, '#passwort'); pruefe('Neues Passwort: Knopf direkt unter den Feldern', passt(fm), fm); await fremdBild(g, 'passwort'); await g.context().close()
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Desktop-Test-Passwort-9' })
    const ich = await api('GET', '/ich'), geraete = (await api('GET', '/geraete')).orte.flatMap(o => o.geraete.flatMap(g => g.funktionen))
    await api('PUT', '/ich/geraeteauswahl', { auswahl: geraete.map(f => ({ ausfuehrung_id: f.id, gewaehlt: true, geaendert_geraet: jetzt() })) })
    await senden([{ tabelle: 'ziel', id: uuid(), daten: { art: 'bouldern', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } }])

    // ---- Ganz am Anfang ----
    await gehe('start', '[data-woche]'); await page.waitForSelector('[data-kennenlernen]')
    pruefe('Heute, Anfang: sieben Tage, Weg und Kennenlernen', await page.locator('[data-woche-tag]').count() === 7 && /erste/.test(await page.innerText('[data-weg]')) && await page.locator('[data-kennenlernen] li').count() >= 3)
    pruefe('Heute, Anfang: rechts mindestens halb gefüllt', await fuellung() >= 50, await fuellung()); await bild('heute-anfang')
    await page.click(`[data-woche-tag="${heute}"]`); await page.waitForSelector('dialog[open] [data-schnell]'); await bild('heute-tag')
    await page.click('dialog[open] [data-schnell=termin]'); await page.waitForSelector('dialog[open]', { state: 'detached' }); await page.waitForSelector('.wo-termin')
    pruefe('Ein Tipp auf den Tag trägt einen Bouldertermin ein; er steht auch als nächster Termin da', await page.locator('[data-naechster-termin]').count() === 1)
    for (const [h, sel, art] of [['training', '[data-vorlage-neu]', 'training'], ['uebungen', 'li.uebung-zeile', 'uebungen'], ['fortschritt', '[data-jahr]', 'fortschritt'], ['mehr', '[data-abmelden]', 'profil'], ['ziele', '.weiteres', 'profil'], ['konto', '.weiteres', 'profil']]) {
      await gehe(h, sel); const l = await landschaft(); pruefe(h + ': Landschaft im freien Rest, unten bündig, nichts verdeckt', l && l.art === art && l.hoch >= 120 && Math.abs(l.unten) <= 1 && !l.ueberdeckt, l)
      pruefe(h + ': nichts ragt hinaus', await quer() <= 0, await quer()); await bild(h + '-anfang')
    }
    await gehe('fortschritt', '[data-jahr]'); pruefe('Fortschritt, Anfang: Jahr, Bereiche und Entwicklung stehen da', await page.locator('.jahr-felder i').count() >= 365 && await page.locator('[data-bereiche-leer] li').count() >= 6 && await page.locator('.entwicklung-leer li').count() === 3 && await fuellung() >= 50, await fuellung())
    await gehe('uebungen', '[data-vorschlaege]')
    pruefe('Übungen, Anfang: Vorschläge zum Anfangen', /Zum Anfangen/.test(await page.innerText('[data-vorschlaege]')) && await page.locator('[data-vorschlaege] li').count() >= 3)
    const zahl = async () => Number((await page.innerText('.weiteres h2')).replace(/\D/g, '')), alle = await zahl()
    await page.click('label:has(input[value="funktion:drehboard"])'); await page.waitForTimeout(500)
    pruefe('Schnellwahl „Hangboard“ filtert, ohne doppelte Marke', await zahl() === 19 && !await page.locator('[data-gesetzt=funktion]').count(), await zahl()); await bild('uebungen-hangboard')
    await page.click('label:has(input[value="funktion:drehboard"])'); await page.waitForTimeout(500); pruefe('Noch einmal hebt den Filter auf', await zahl() === alle)

    // ---- Übungsseite ----
    for (const id of ['UEB-000510', 'UEB-001053']) {
      await gehe('uebung/' + id, '.reiter')
      pruefe(id + ': Ausführung ist offen, mit Ablauf und Sicherheit', await page.getAttribute('[data-reiter=ausfuehrung]', 'aria-selected') === 'true' && /Ablauf/.test(await page.innerText('.reiter-inhalt')) && /Sicherheit|Darauf achten/.test(await page.innerText('.reiter-inhalt'))); await bild(id)
      for (const r of await page.$$eval('[data-reiter]', l => l.map(x => x.dataset.reiter))) { await page.click(`[data-reiter=${r}]`); await page.waitForTimeout(200); const t = (await page.innerText('.reiter-inhalt')).length; pruefe(`${id}: „${r}“ hat Inhalt und passt`, t > 40 && await quer() <= 0, [t, await quer()]); await bild(id + '-' + r) }
    }
    await page.focus('[data-reiter][aria-selected=true]'); await page.keyboard.press('Home'); pruefe('Pos1 führt zum ersten Reiter, der Fokus geht mit', await page.evaluate(() => document.activeElement?.dataset.reiter) === 'ausfuehrung')
    await page.keyboard.press('ArrowRight'); await page.click('[data-reiter=aehnlich]'); const ziel_ = await page.getAttribute('[data-verwandte] a', 'href'); await page.click('[data-verwandte] a'); await page.waitForFunction(h => location.hash === h, ziel_); await page.waitForSelector(`[data-uebung-seite="${ziel_.split('/')[1]}"]`)
    pruefe('Eine ähnliche Übung beginnt wieder mit der Ausführung', await page.getAttribute('[data-reiter=ausfuehrung]', 'aria-selected') === 'true')
    await page.goBack(); await page.waitForSelector('[data-verwandte]'); pruefe('Zurück steht man wieder bei „Ähnliche Übungen“', await page.getAttribute('[data-reiter=aehnlich]', 'aria-selected') === 'true')

    // ---- Nach vier Wochen ----
    const zeilen = [], UEB = ['UEB-000001', 'UEB-000510', 'UEB-001053', 'UEB-000395']
    for (let w = 0; w < 4; w++) for (const [t, n] of [[2, 0], [5, 1]]) {
      const tag = plus(heute, -(w * 7 + t)), e = uuid(), ab = tag + 'T17:00:00.000Z', bis = tag + 'T17:35:00.000Z'
      zeilen.push({ tabelle: 'einheit', id: e, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: null, begonnen_am: ab, beendet_am: bis, regelversion: null, katalogstand: null, notiz: null } })
      for (const [k, u] of [UEB[n], UEB[n + 2]].entries()) {
        const x = uuid(); zeilen.push({ tabelle: 'einheit_uebung', id: x, daten: { einheit_id: e, reihenfolge: k, uebung_id: u, uebung_version: null, uebung_quelle: 'katalog', name: u, heute: {}, soll: { saetze: 2, wiederholungen: 8 }, notiz: null } })
        for (const nr of [1, 2]) zeilen.push({ tabelle: 'satz', id: uuid(), daten: { einheit_uebung_id: x, nr, seite: null, wiederholungen: 12 - w, last_kg: 10 + (4 - w) * 2, dauer_s: null, strecke_m: null, erledigt_am: tag + 'T17:1' + nr + ':00.000Z' } })
        zeilen.push({ tabelle: 'rueckmeldung', id: x, daten: { wert: 'erledigt', notiz: null } })
      }
      if (n) zeilen.push({ tabelle: 'sporttag', id: uuid(), daten: { art: 'bouldern', name: null, datum: plus(tag, 1), beginn: null, ende: null, status: 'stattgefunden', intensitaet: 'regulaer', gemeldet_am: null, notiz: null, bereiche: [] } })
    }
    await senden(zeilen)
    await gehe('start', '[data-woche]'); await page.evaluate(() => dispatchEvent(new Event('online'))); await page.waitForFunction(() => Number(document.querySelector('[data-weg]')?.dataset.weg) >= 8, null, { timeout: 15000 })
    pruefe('Heute, nach vier Wochen: Weg zählt acht Einheiten, noch zwei bis zehn', /8 Einheiten, noch 2 bis 10/.test(await page.innerText('[data-weg]')), await page.innerText('[data-weg]')); await bild('heute-spaeter')
    pruefe('Heute, nach vier Wochen: gut gefüllt', await fuellung() >= 55, await fuellung())
    await gehe('fortschritt', '[data-jahr]'); pruefe('Fortschritt: das Jahr zeigt die Trainingstage', await page.locator('.ja-t, .ja-tb').count() >= 1 && Number(await page.getAttribute('[data-jahr]', 'data-jahr')) >= 1); await bild('fortschritt-spaeter')
    await gehe('uebungen', '[data-vorschlaege]'); pruefe('Übungen: zuletzt Trainiertes', /Zuletzt trainiert/.test(await page.innerText('[data-vorschlaege]'))); await bild('uebungen-spaeter')
    await gehe('uebung/UEB-000001', '.reiter'); pruefe('Mit Terminen gibt es „Dein Verlauf“', await page.locator('[data-reiter=verlauf]').count() === 1); await page.click('[data-reiter=verlauf]'); await bild('verlauf')

    // ---- Befunde der Durchsicht vor 0.13.0 ----
    const kachel = (tag) => page.evaluate(t => { const b = document.querySelector(`[data-woche-tag="${t}"]`); return { art: b.className, text: b.getAttribute('aria-label'), zeichen: [...b.querySelectorAll('.tm')].map(x => x.className).join() } }, tag)
    const montag = plus(heute, -((new Date(heute + 'T12:00:00').getDay() + 6) % 7)), sonntag = plus(montag, 6), laden = async (h, sel) => { await gehe(h, sel); await page.evaluate(() => dispatchEvent(new Event('online'))); await page.waitForTimeout(1500) }
    const sport = (datum, mehr) => ({ tabelle: 'sporttag', id: uuid(), daten: { art: 'andere', name: null, datum, beginn: null, ende: null, status: 'geplant', intensitaet: null, gemeldet_am: null, notiz: null, bereiche: [], ...mehr } })
    await senden([sport(sonntag, { name: 'Training' })]); await laden('start', '[data-woche]')
    let k = await kachel(sonntag); pruefe('Geplantes Training trägt das Zeichen „geplant“, nicht das des Bouldertermins', k.zeichen === 'tm tm-geplant' && /Training/.test(k.text), k)
    await senden([sport(sonntag, { art: 'bouldern' })]); await laden('start', '[data-woche]')
    k = await kachel(sonntag); pruefe('Steht am selben Tag ein Bouldertermin, zeigt die Woche ihn', k.zeichen === 'tm tm-termin' && /Bouldern/.test(k.text), k)
    if (heute !== montag) {
      const offen = uuid(), x = uuid(); await senden([{ tabelle: 'einheit', id: offen, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: null, begonnen_am: montag + 'T08:00:00.000Z', beendet_am: null, regelversion: null, katalogstand: null, notiz: null } },
        { tabelle: 'einheit_uebung', id: x, daten: { einheit_id: offen, reihenfolge: 0, uebung_id: 'UEB-000001', uebung_version: null, uebung_quelle: 'katalog', name: 'x', heute: {}, soll: { saetze: 2 }, notiz: null } }, { tabelle: 'rueckmeldung', id: x, daten: { wert: 'erledigt', notiz: null } }, sport(montag, { art: 'bouldern', status: 'stattgefunden' })])
      await laden('start', '[data-woche]'); k = await kachel(montag); pruefe('Vergessene Einheit und Bouldern am selben Tag stehen beide da', /wo-training/.test(k.art) && /gebouldert/.test(k.text) && k.zeichen === 'tm tm-training,tm tm-bouldern', k)
    }
    // Eigene Übung unter „Zuletzt trainiert“
    const eigen = uuid(), ee = uuid(), eu = uuid(); await senden([{ tabelle: 'eigene_uebung', id: eigen, daten: { name: 'Mein Handtuchzug', daten: { art: 'kraft', seite: 'beidseitig', phasen: [] }, muskeln_primaer: ['latissimus'], muskeln_sekundaer: [], funktionen: [], orte: [], status: 'privat' } }])
    await senden([{ tabelle: 'einheit', id: ee, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: null, begonnen_am: new Date(Date.now() - 72e5).toISOString(), beendet_am: new Date(Date.now() - 6e6).toISOString(), regelversion: null, katalogstand: null, notiz: null } },
      { tabelle: 'einheit_uebung', id: eu, daten: { einheit_id: ee, reihenfolge: 0, uebung_id: eigen, uebung_version: null, uebung_quelle: 'eigene', name: 'Mein Handtuchzug', heute: {}, soll: { saetze: 1 }, notiz: null } }, { tabelle: 'rueckmeldung', id: eu, daten: { wert: 'erledigt', notiz: null } }])
    await laden('uebungen', '[data-vorschlaege]'); const link = page.locator('[data-vorschlaege] a', { hasText: 'Mein Handtuchzug' })
    pruefe('Eigene Übung unter „Zuletzt trainiert“ führt zu ihrer Seite', await link.count() === 1 && await link.getAttribute('href') === '#eigene/' + eigen, await page.$$eval('[data-vorschlaege] a', l => l.map(a => a.getAttribute('href') + ' ' + a.innerText.split('\n')[0])))
    // Anderer Griff in der 3D-Ansicht: derselbe Reiter bleibt offen
    await gehe('uebung/UEB-000296', '.reiter'); await page.click('[data-reiter=aufbau]'); const rahmen = page.frameLocator('.drei iframe'); await rahmen.getByText('Eng', { exact: true }).click(); await page.waitForFunction(() => !location.hash.endsWith('UEB-000296')); await page.waitForTimeout(700)
    pruefe('Ein anderer Griff lässt den Reiter offen', await page.getAttribute('[data-reiter=aufbau]', 'aria-selected') === 'true', await page.evaluate(() => [location.hash, document.querySelector('[data-reiter][aria-selected=true]')?.dataset.reiter]))
    // Blatt übersteht das Schmalwerden des Fensters
    await gehe('start', '[data-woche]'); await page.click(`[data-woche-tag="${plus(sonntag, -1)}"]`); await page.click('dialog[open] [data-schnell=andere]'); await page.waitForSelector('dialog[open] input'); await page.setViewportSize({ width: 600, height: 900 }); await page.waitForTimeout(400)
    pruefe('Ein offenes Blatt bleibt, wenn das Fenster schmal wird', await page.locator('dialog[open]').count() === 1); await page.keyboard.press('Escape'); await page.setViewportSize({ width: 1770, height: 1110 })
    // Ohne aktives Ziel und ohne Bouldern
    const alles = (await api('POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen, z0 = alles.find(z => z.tabelle === 'ziel'), pr = alles.find(z => z.tabelle === 'profil')
    await senden([{ tabelle: 'ziel', id: z0.id, daten: { ...z0.daten, aktiv: false } }, { tabelle: 'profil', id: ich.id, daten: { geburtsjahr: null, groesse_cm: null, erfahrung: null, einschraenkungen: [], beschwerden: [], auflagen: [], notiz: null, messwerte: [], hoehepunkte: {}, ...(pr?.daten || {}), bouldern: false } }]); await laden('start', '[data-woche]')
    pruefe('Ohne Ziel sagt die Wegkarte es, ohne Bouldern spricht die Woche nicht davon', /Noch kein Ziel gewählt/.test(await page.innerText('[data-weg]')) && !/Bouldern/.test(await page.innerText('[data-woche] .leise')), [await page.innerText('[data-weg]'), await page.innerText('[data-woche] .leise')])

    // ---- Zweiter Faktor einrichten, mit einem frischen Konto ----
    await api('POST', '/benutzer', { name: 'mia', anzeigename: 'Mia', passwort: 'Start-Passwort-2', rolle: 'benutzer' })
    const m2 = await fremd(1280, 800); await anmelden(m2, 'mia', 'Start-Passwort-2')
    for (const x of await m2.$$('#passwort input[autocomplete=new-password]')) await x.fill('Mia-Test-Passwort-77')
    await m2.click('.hauptknopf'); await m2.waitForSelector('#totp .qr-link'); fm = await formular(m2, '#totp')
    pruefe('Zweiter Faktor: Knopf direkt unter dem Code', passt(fm), fm); await fremdBild(m2, 'totp'); await m2.context().close()

    // ---- Andere Größen und dunkel ----
    for (const [w, h] of [[900, 700], [1200, 800], [1440, 900], [2560, 1300]]) { await page.setViewportSize({ width: w, height: h }); for (const s of ['start', 'uebungen', 'fortschritt', 'mehr', 'uebung/UEB-000510']) { await gehe(s, '.weiteres'); const l = await landschaft(); pruefe(`${w} px, ${s}: passt`, await quer() <= 0 && !(l?.hoch > 60 && l.ueberdeckt), [await quer(), l]); await bild(`${w}-${s.split('/')[0]}`)
      if (s === 'start') { const g = await page.$$eval('.woche span', l => l.filter(x => x.offsetWidth).flatMap(x => { const n = x.firstChild, a = []; for (const m of n.data.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); if (r.getClientRects().length > 1) a.push(m[0]) } return a })); pruefe(w + ' px: in der Woche bricht kein Wort', !g.length, g) } } }
    await page.emulateMedia({ colorScheme: 'dark' }); await page.setViewportSize({ width: 1440, height: 900 }); for (const s of ['start', 'training', 'fortschritt', 'mehr']) { await gehe(s, '.weiteres'); await bild('dunkel-' + s) }
    await page.setViewportSize({ width: 390, height: 844 }); await gehe('start', '.weiteres'); pruefe('Am Handy bleibt „Heute“, wie es war', !await page.locator('[data-woche], [data-weg], .spalten').count()); await gehe('uebung/UEB-000510', '.weiteres'); pruefe('Am Handy bleibt die Übungsseite ohne Reiter', !await page.locator('.reiter').count() && await page.locator('[data-verwandte]').count() === 1)
  } catch (e) { erg.fehler.push(String(e.stack || e).slice(0, 600)); await bild('abbruch').catch(() => {}) }
  await browser.close()
  const ab = erg.pruefungen.filter(p => !p.ok).length
  fs.writeFileSync(ziel.endsWith('.json') ? ziel : path.join(aus, 'ergebnis.json'), JSON.stringify(erg, null, 1))
  for (const f of erg.fehler) console.log('FEHLER', f)
  console.log(`Prüfungen ${erg.pruefungen.length} Abweichungen ${ab} Fehler ${erg.fehler.length}${erg.hinweis ? ' ' + JSON.stringify(erg.hinweis).slice(0, 300) : ''}`); process.exit(ab || erg.fehler.length ? 1 : 0)
})()
