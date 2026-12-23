// Browserprüfung der Übungsliste und des Standardbestands (Handytest, Befunde 5, 7 und 8): frische Installation mit allen Geräten
// zur Auswahl, Geräteseiten, „Gerät heute nicht da“, Übungen auf dem ersten Bildschirm, Filterblatt (Umfang, Schwierigkeit, Gerät,
// Muskel, Technik, Animation, Reihenfolge), Marken, Zurücksetzen, Tastatur und Fokusring, Merken in der Sitzung und dieselben
// Ergebnisse ohne Netz; dazu Suche, Treffer mit weiteren Geräten, Favoriten, „Zurück“ an dieselbe Stelle, Aufbau und eigene Notiz auf
// der Seite einer Übung. Handy, 320 px, quer und Rechner, hell und dunkel, mit Bildern. Braucht keine Grafikkarte.
// Aufruf: ENGINE=webkit node listetest.cjs http://127.0.0.1:18080 <ordner oder ergebnis.json>   (frischer Server mit dem ersten
// Admin chef / Start-Passwort-1; ohne ENGINE Chromium; SKALA=2 für doppelte Auflösung, NUR=handy,quer für einzelne Größen)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path'), crypto = require('crypto')
const [basis, ziel = 'listetest-erg'] = process.argv.slice(2)
const aus = ziel.endsWith('.json') ? path.dirname(ziel) : ziel; fs.mkdirSync(aus, { recursive: true })
// Breite, Höhe, Handy, ganze Übungen auf dem ersten Bildschirm (mindestens)
const GR = { handy: [402, 670, true, 5], schmal: [320, 568, true, 4], quer: [844, 390, true, 1], rechner: [1440, 900, false, 10] }
const NUR = process.env.NUR?.split(',')
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }
const api = huelle(async (ctx, methode, pfad, daten) => {
  const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
  if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
  return r.status() === 204 ? null : r.json()
})

;(async () => {
  const browser = await pw[engine].launch()
  try {
    const c0 = await browser.newContext()
    await api(c0, 'POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api(c0, 'POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Listen-Pruefung-7' })
    // Ein Ziel, damit „Heute“ nicht mit dem Einstieg beginnt
    await api(c0, 'POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: 'ziel', id: crypto.randomUUID(), geaendert_geraet: new Date().toISOString(), daten: { art: 'kraft', text: 'Kräftiger werden', beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } }] })
    const zustand = await c0.storageState()
    const orte = (await api(c0, 'GET', '/geraete')).orte
    pruefe('Neue Installation: zwei Orte mit allen Geräten, nichts gewählt', orte.length === 2 && orte.every(o => o.geraete.length > 15 && o.geraete.every(g => g.funktionen.every(f => !f.gewaehlt))), orte.map(o => [o.name, o.geraete.length]))
    let gewaehlt = false
    for (const [name, [w, h, mob, ganze]] of Object.entries(GR)) for (const farbe of ['light', 'dark']) {
      if ((NUR && !NUR.includes(name)) || (farbe === 'dark' && !['handy', 'rechner'].includes(name))) continue
      const id = `${name}-${farbe === 'dark' ? 'dunkel' : 'hell'}`
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.SKALA || 1), isMobile: mob, hasTouch: mob, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: farbe, storageState: zustand })
      const page = await ctx.newPage()
      page.setDefaultTimeout(15000)
      page.on('pageerror', e => erg.fehler.push(id + ': ' + e.message))
      const bild = (n) => page.screenshot({ path: `${aus}/${n}-${id}.png` })
      // Die App rechnet Filter und Suche beim Zeichnen: Zwei Bilder später steht das Ergebnis da.
      const ruhe = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
      const auf = async (hash, sel) => { await page.goto(basis + '/#' + hash); await page.waitForSelector(sel); await ruhe() }
      const anzahl = async () => { await ruhe(); return +(await page.locator('main .weiteres h2.kapitel').first().innerText()).replace(/\D/g, '') }
      const nach = async (tun) => { await tun; return anzahl() }
      const stufen = () => page.$$eval('li.uebung-zeile', l => l.map(x => x.querySelectorAll('.stufe-punkte .an').length))
      const namen = () => page.$$eval('li.uebung-zeile a > span', l => l.map(x => x.firstChild.textContent))
      const breiter = () => page.evaluate(() => Math.max(...['html', 'main.seite', 'main .weiteres', 'dialog[open]', 'dialog[open] .blatt-inhalt'].map(s => document.querySelector(s)).filter(Boolean).map(e => e.scrollWidth - e.clientWidth)))
      const feld = (n, wert) => page.locator(`dialog[open] label:has(input[name="${n}"]${wert === undefined ? '' : `[value="${wert}"]`})`)
      const filterAuf = async () => { await page.click('[data-filter]'); await page.waitForSelector('dialog.blatt[open]'); await ruhe() }
      const weitere = async () => { if (!await page.locator('dialog[open] details').evaluate(d => d.open)) await page.click('dialog[open] summary') }
      const zu = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('dialog[open]')); await ruhe() }
      const marken = () => page.$$eval('.gesetzt, input[name=schnell]:checked', l => l.map(x => x.dataset.gesetzt || x.value.split(':')[0]))
      const ring = () => page.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return { wer: e.tagName + ' ' + e.className, ring: s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth) } })
      // Platzhalter, gewählter Text einer Auswahl und Wörter der Umschalter: was nicht ganz zu lesen ist
      const knapp = () => page.evaluate(() => {
        const stift = document.createElement('canvas').getContext('2d'), wo = document.querySelector('dialog[open]') || document
        const breite = (e, text) => { const s = getComputedStyle(e); stift.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; return stift.measureText(text).width - (e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)) }
        return [...[...wo.querySelectorAll('input[placeholder], select')].map(e => [e.placeholder || e.selectedOptions[0].text, breite(e, e.placeholder || e.selectedOptions[0].text) + (e.type === 'search' ? 14 : 0)]), // 14: Platz für das Löschkreuz
          ...[...wo.querySelectorAll('.umschalter span, .gesetzt span, .chips span')].map(e => [e.textContent, e.scrollWidth - e.clientWidth])].filter(x => x[1] > 0.5)
      })

      // Meine Geräte
      if (!gewaehlt) {
        await auf('geraete', 'main a[href^="#geraete/"]')
        pruefe('Meine Geräte: je Ort eine Zeile mit der Zahl', JSON.stringify(await page.$$eval('main .angabe', l => l.map(x => x.textContent))) === JSON.stringify(orte.map(o => `0 von ${o.geraete.length}`)), await page.locator('main .posten').innerText())
        await page.click(`main a[href="#geraete/${orte[0].id}"]`)
        const zahl = (n) => page.waitForFunction(x => document.querySelector('.riesig')?.firstChild.textContent === String(x) && /Gespeichert/.test(document.querySelector('.buehne-fuss').textContent), n).then(() => true, () => false)
        await page.click('label:has([data-funktion=kurzhanteln])')
        const eins = await zahl(1)
        await page.click('[data-alle]')
        pruefe('Geräte einzeln und alle ankreuzen, die Zahl folgt, gespeichert', eins && await zahl(orte[0].geraete.length) && (await api(c0, 'GET', '/geraete')).orte[0].geraete.every(g => g.funktionen.every(f => f.gewaehlt)), await page.locator('.buehne').innerText())
        gewaehlt = true
      }
      await auf('geraete/' + orte[0].id, '[data-funktion]')
      pruefe(id + ': Meine Geräte nicht breiter als das Fenster', await breiter() <= 0, await breiter())
      await bild('geraete')

      // Heute: „Ein Gerät ist heute nicht da“
      await auf('start', '[data-anders]')
      const anders = page.locator('[data-anders]'), geraete = page.locator('dialog[open] details'), erstes = geraete.locator('label').first()
      await anders.click(); await geraete.locator('summary').click(); await erstes.click(); await ruhe()
      await bild('heute-geraet'); await zu()
      pruefe(id + ': „Gerät heute nicht da“ steht auf „Heute“', /ein Gerät fehlt/.test(await anders.innerText()), await anders.innerText())
      await anders.click()
      pruefe(id + ': beim nächsten Öffnen ist die Geräteliste schon offen', await geraete.evaluate(d => d.open && d.querySelectorAll('input:checked').length === 1))
      await erstes.click(); await page.waitForFunction(() => !document.querySelector('dialog[open] details input:checked')); await ruhe()
      pruefe(id + ': beim Zurücknehmen bleibt sie offen', await geraete.evaluate(d => d.open))
      await zu()
      pruefe(id + ': „Gerät heute nicht da“ zurückgenommen', !/Gerät/.test(await anders.innerText()), await anders.innerText())

      // Gerätebestand (Verwaltung)
      await auf('bestand', '[data-geraet]')
      const gruppe = page.locator('dialog[open] details:has(input:checked)').first()
      await bild('bestand'); const bestandBreit = await breiter()
      await page.locator('[data-geraet]').first().click(); await gruppe.waitFor(); await ruhe()
      pruefe(id + ': Gerätebestand und Blatt nicht breiter als das Fenster', bestandBreit <= 0 && await breiter() <= 0, [bestandBreit, await breiter()])
      const titel = await gruppe.locator('summary').innerText(), dieselbe = page.locator('dialog[open] details', { hasText: titel }).first()
      for (const x of await gruppe.locator('label:has(input:checked)').all()) await x.click()
      await ruhe()
      pruefe(id + ': Gruppe bleibt offen, wenn die letzte Funktion abgewählt ist', await dieselbe.evaluate(d => d.open), titel)
      await zu()

      // Liste
      await auf('uebungen', 'li.uebung-zeile')
      const alle = await anzahl()
      const platz = await page.evaluate(() => {
        const z = [...document.querySelectorAll('li.uebung-zeile')].map(x => x.getBoundingClientRect()), leiste = document.querySelector('.fussleiste').getBoundingClientRect().top
        return { erste: Math.round(z[0].top), hoehe: innerHeight, ganze: z.filter(x => x.top >= 0 && x.bottom <= (leiste > 100 ? leiste : innerHeight)).length }
      })
      pruefe(`${id}: mindestens ${ganze} ganze Übungen auf dem ersten Bildschirm`, platz.ganze >= ganze, platz)
      if (name === 'handy') pruefe(id + ': erste Übung in der oberen Hälfte', platz.erste < platz.hoehe / 2, platz)
      const klein = await page.$$eval('.sucher input, [data-filter], .wahl-zeile input, li.uebung-zeile > a, .stern', l => l.map(x => Math.round(x.getBoundingClientRect().height)).filter(x => x < 44))
      pruefe(id + ': Bedienelemente mindestens 44 px hoch', !klein.length, klein)
      pruefe(id + ': Vorgabetext und Umschalter ganz lesbar', !(await knapp()).length, await knapp())
      pruefe(id + ': Liste nicht breiter als das Fenster', await breiter() <= 0, await breiter())
      await bild('liste')
      const lage = () => page.evaluate(() => ['.sucher', '[data-filter]', '.weiteres ul.posten'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.right, r.top].map(Math.round) }))
      const vorher = await lage()
      const daneben = vorher[2][0] >= vorher[0][1] // zwei Spalten: links die Bühne, rechts die Liste
      pruefe(id + ': Kopf an einer rechten Kante' + (daneben ? '' : ' mit der Liste'), Math.abs(vorher[0][1] - vorher[1][1]) <= 1 && (daneben || Math.abs(vorher[0][1] - vorher[2][1]) <= 1), vorher)
      // Darunter scrollt die Liste durch: Das Feld darf nicht an der Unterkante der Kopfzeile kleben. Die haftende Kopfzeile färbt am iPhone die Statusleiste (webapptest).
      const luft = await page.evaluate(() => { const k = document.querySelector('.kopfzeile'), a = k.getBoundingClientRect(), b = k.querySelector('.sucher').getBoundingClientRect(), s = getComputedStyle(k); return { oben: b.top - a.top, unten: a.bottom - b.bottom, haftet: [s.position, s.top] } })
      if (!daneben) pruefe(id + ': unter dem Suchfeld so viel Luft wie darüber', luft.unten >= 8 && Math.abs(luft.oben - luft.unten) <= 1 && luft.haftet.join() === 'sticky,0px', luft)
      // Der Ring um das Suchfeld ragt in die Bühne: Der Streifen darunter muss mit ihm anders aussehen als ohne
      const unten = await page.evaluate(() => { const r = document.querySelector('.sucher').getBoundingClientRect(); return { x: r.left + 24, y: r.bottom + 2, width: r.width - 48, height: 3 } })
      const ohneRing = await page.screenshot({ clip: unten })
      await page.click('.sucher input'); await ruhe()
      pruefe(id + ': Ring um das Suchfeld auch unten zu sehen', !ohneRing.equals(await page.screenshot({ clip: unten })))

      // Filterblatt
      await filterAuf()
      pruefe(id + ': kein Ring nach dem Öffnen mit Klick', (await ring()).ring === 0, await ring())
      const blatt = await page.evaluate(() => { const d = document.querySelector('dialog.blatt').getBoundingClientRect(), f = document.querySelector('.blatt-fuss').getBoundingClientRect(); return [d.left, innerWidth - d.right, d.top, innerHeight - f.bottom] })
      pruefe(id + ': Blatt ganz im Fenster, Knöpfe sichtbar', blatt.every(x => x >= 0) && await breiter() <= 0, [blatt, await breiter()])
      await feld('stufe', 2).click(); await feld('stufe', 4).click()
      const n24 = await anzahl(), knopf = await page.locator('.blatt-fuss .hauptknopf').innerText()
      pruefe(id + ': Knopf im Blatt nennt die Treffer', knopf === `${n24} Übungen zeigen` && n24 < alle && n24 > 0, { knopf, n24, alle })
      await page.selectOption('select[name=folge]', 'technik_ab'); await ruhe()
      pruefe(id + ': Auswahl und Marken im Blatt ganz lesbar', !(await knapp()).length, await knapp())
      await bild('blatt')
      const folge = async (wert) => { if (!await page.locator('dialog[open]').count()) await filterAuf(); await page.selectOption('select[name=folge]', wert); await page.click('.blatt-fuss .hauptknopf'); await page.waitForFunction(() => !document.querySelector('dialog[open]')); await ruhe(); return stufen() }
      const ab = await folge('stufe_ab')
      pruefe(id + ': nur Stufe 2 und 4, schwerste zuerst', ab.every(x => x === 2 || x === 4) && ab[0] === 4 && ab.every((x, i) => !i || x <= ab[i - 1]), ab)
      const rauf = await folge('stufe_auf')
      pruefe(id + ': leichteste zuerst', rauf[0] === 2 && rauf.every((x, i) => !i || x >= rauf[i - 1]), rauf)
      const jetzt = await lage()
      pruefe(id + ': Suche und Filterknopf bleiben mit Filter an ihrem Platz', JSON.stringify(jetzt.slice(0, 2)) === JSON.stringify(vorher.slice(0, 2)), [vorher, jetzt])
      await bild('liste-gefiltert')
      await page.reload(); await page.waitForSelector('li.uebung-zeile')
      pruefe(id + ': Filter und Reihenfolge nach dem Neuladen noch gesetzt', await anzahl() === n24 && (await stufen())[0] === 2 && String(await marken()) === 'stufe', [await anzahl(), await marken()])
      await filterAuf(); await weitere(); await feld('animation').click(); await ruhe(); await zu()
      const mitAnimation = await page.evaluate(async () => (await (await fetch('/api/v1/katalog/uebungen?animation=true&status=alle')).json()).uebungen.map(u => u.id))
      const gezeigt = await page.$$eval('li.uebung-zeile', l => l.map(x => x.dataset.uebung))
      pruefe(id + ': nur mit Animation', gezeigt.length > 0 && gezeigt.every(x => mitAnimation.includes(x)), gezeigt.filter(x => !mitAnimation.includes(x)))
      pruefe(id + ': zwei Marken', String(await marken()) === 'stufe,animation', await marken())
      await page.click('[data-gesetzt=stufe]'); await page.click('[data-gesetzt=animation], label:has(input[value="animation:true"])')
      pruefe(id + ': Marken entfernt, alle Übungen wieder da', await anzahl() === alle && !(await marken()).length, [await anzahl(), await marken()])
      await filterAuf(); await weitere()
      const kabel = await nach(page.selectOption('select[name=funktion]', 'kabel_oben')), lat = await nach(page.selectOption('select[name=muskel]', 'latissimus'))
      pruefe(id + ': Gerät und Muskel grenzen ein', kabel > 0 && kabel < alle && lat > 0 && lat < kabel, [alle, kabel, lat])
      await page.selectOption('select[name=muskel]', ''); await ruhe()
      pruefe(id + ': „Weitere Filter“ bleibt offen, wenn der letzte Filter darin wegfällt', await page.locator('dialog[open] details').evaluate(d => d.open))
      pruefe(id + ': Zurücksetzen', await nach(page.click('[data-filter-zurueck]')) === alle && await page.locator('select[name=folge]').inputValue() === 'katalog_auf', await anzahl())
      await page.click('.blatt-kopf button'); await page.waitForFunction(() => !document.querySelector('dialog[open]')); await ruhe()
      pruefe(id + ': Fokus nach dem Schließen auf dem Filterknopf, ohne Ring', await page.evaluate(() => document.activeElement.matches('[data-filter]')) && (await ring()).ring === 0, await ring())
      await page.keyboard.press('Enter'); await page.waitForSelector('dialog.blatt[open]'); await page.keyboard.press('Tab'); await ruhe()
      const imBlatt = [await page.evaluate(() => !!document.activeElement.closest('dialog[open]')), await ring()]
      await zu()
      pruefe(id + ': Ring bei Bedienung mit der Tastatur, im Blatt und danach am Filterknopf', imBlatt[0] && imBlatt[1].ring >= 3 && (await ring()).ring >= 3, [imBlatt, await ring()])

      // Suche ohne Treffer: Zurücksetzen räumt auch die Suche
      await page.fill('.sucher input', 'xyzxyz')
      const leer = await anzahl()
      await bild('liste-leer')
      await page.getByRole('button', { name: 'Filter zurücksetzen' }).click()
      pruefe(id + ': ohne Treffer leert „Filter zurücksetzen“ die Suche', leer === 0 && await anzahl() === alle && await page.inputValue('.sucher input') === '', [leer, await anzahl()])

      if (id === 'handy-hell') {
        // Beim Wechsel in die Liste stehen die Namen gleich im ersten Bild da, nicht erst Kennungen („quadrizeps“)
        await auf('mehr', 'main h1')
        const bilder = await page.evaluate(() => new Promise(fertig => {
          const l = new Set(), ende = performance.now() + 1000; location.hash = '#uebungen'
          ;(function jeBild() { const x = [...document.querySelectorAll('li.uebung-zeile small')].slice(0, 8).map(e => e.textContent).join(' | '); if (x) l.add(x); if (performance.now() < ende) requestAnimationFrame(jeBild); else fertig([...l]) })()
        }))
        pruefe('Beim Wechsel in die Liste stehen gleich die Namen da', bilder.length === 1, bilder)
        // Suche: das Nächstliegende zuerst, auch in der Mehrzahl und ohne Umlaut; die Eingabetaste schließt die Tastatur
        const erste = []
        for (const q of ['Klimmzug', 'Klimmzüge', 'klimmzuege']) { await page.fill('.sucher input', q); await ruhe(); erste.push((await namen())[0]) }
        await page.keyboard.press('Enter'); await ruhe()
        pruefe('Suche „Klimmzug“ beginnt mit dem Klimmzug, auch als „klimmzuege“; Enter verlässt das Feld', erste.every(x => x === 'Klimmzug') && await page.evaluate(() => document.activeElement === document.body), erste)
        // Treffer nur mit Geräten, die nicht gewählt sind
        const fremd = await page.evaluate(async () => (await (await fetch('/api/v1/katalog/uebungen?status=nicht_gewaehlt')).json()).uebungen[0])
        await page.fill('.sucher input', fremd.id)
        const ohne = await anzahl(), text = await page.locator('main .weiteres').innerText()
        await page.click('[data-ohne-geraete]')
        pruefe('Ohne Treffer nennt die Liste, was mit weiteren Geräten geht, und zeigt es', ohne === 0 && /mit weiteren Geräten 1\b/.test(text) && await anzahl() === 1 && (await namen())[0] === fremd.name && String(await marken()) === 'status', [ohne, text, await namen()])
        await page.click('[data-gesetzt=status]'); await page.fill('.sucher input', '')
        // Favoriten: Stern, eigene Liste, bleibt nach dem Neuladen, leer mit Hinweis
        const stern = page.locator('li.uebung-zeile .stern'), dritte = await page.locator('li.uebung-zeile').nth(2).getAttribute('data-uebung')
        const liste = async (k) => { await page.click(`label:has(input[name=liste][value=${k}])`); await ruhe() }
        await stern.nth(2).click(); await page.waitForSelector('.stern[aria-pressed=true]'); await liste('favoriten')
        const fav = await page.$$eval('li.uebung-zeile', l => l.map(x => x.dataset.uebung))
        await page.reload(); await page.waitForSelector('li.uebung-zeile')
        pruefe('Favorit steht in „Favoriten“, auch nach dem Neuladen', fav.length === 1 && fav[0] === dritte && await page.locator(`li[data-uebung="${dritte}"] .stern[aria-pressed=true]`).count() === 1 && await anzahl() === 1, [dritte, fav])
        await stern.first().click(); await page.waitForFunction(() => !document.querySelector('li.uebung-zeile'))
        pruefe('Ohne Favoriten sagt die Liste, wie es geht', /Noch keine Favoriten\. Tippe .* Stern/.test(await page.locator('main .weiteres').innerText()), await page.locator('main .weiteres').innerText())
        await liste('alle')
        // Weit unten eine Übung ansehen: „Zurück“ und der Pfeil landen an derselben Stelle
        const wo = (u) => page.evaluate(x => { const m = document.querySelector('main.seite'), z = document.querySelector(`li[data-uebung="${x}"]`); return z && [Math.round(m.scrollTop), Math.round(z.getBoundingClientRect().top)] }, u)
        for (let i = 0; i < 3; i++) { const n = await page.locator('li.uebung-zeile').count(); await page.evaluate(() => { const m = document.querySelector('main.seite'); m.scrollTo(0, m.scrollHeight) }); await page.waitForFunction(x => document.querySelectorAll('li.uebung-zeile').length > x, n) }
        const ziel = await page.locator('li.uebung-zeile').nth(150).getAttribute('data-uebung')
        await page.locator(`li[data-uebung="${ziel}"]`).evaluate(x => x.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400) // Rollstand wird nach 300 ms gemerkt
        const davor = await wo(ziel)
        for (const [weg, zurueck] of [['„Zurück“', () => page.goBack()], ['Der Pfeil im Kopf', () => page.click('.kopfzeile a')]]) {
          await page.click(`li[data-uebung="${ziel}"] a`); await page.waitForSelector('[data-uebung-seite]')
          const oben = await page.evaluate(() => document.querySelector('main.seite').scrollTop)
          await zurueck()
          const da = await page.waitForFunction(([u, y]) => { const m = document.querySelector('main.seite'); return document.querySelector(`li[data-uebung="${u}"]`) && Math.abs(m.scrollTop - y) <= 2 }, [ziel, davor[0]], { timeout: 5000 }).then(() => true, () => false)
          pruefe(weg + ' landet an derselben Stelle der Liste, die Übung beginnt oben', da && oben === 0, [davor, await wo(ziel), oben])
        }

        // Seite einer Übung: was sie braucht, und die eigene Notiz
        await auf('uebung/UEB-000296', '[data-aufbau]')
        const aufbau = await page.$$eval('[data-aufbau] dt', l => l.map(x => x.textContent))
        await page.click('[data-notiz]'); await page.fill('[name=uebung-notiz]', 'Sitz auf Loch 3'); await page.click('dialog[open] .hauptknopf'); await page.waitForSelector('[data-notiz] small') // steht da, sobald sie gespeichert ist
        await page.reload(); await page.waitForSelector('[data-notiz] small').catch(() => {})
        pruefe('Übungsseite: Bank, Station und Griff stehen da, die Notiz bleibt nach dem Neuladen', ['Bank', 'Station', 'Griff'].every(x => aufbau.includes(x)) && /Sitz auf Loch 3/.test(await page.innerText('[data-notiz]')), [aufbau, await page.innerText('[data-notiz]')])

        // Ohne Netz dieselben Treffer in derselben Reihenfolge
        await auf('mehr', '.posten-ruhig .angabe') // Index und Übersicht liegen auf dem Gerät
        await page.waitForFunction(() => !!navigator.serviceWorker.controller)
        const setzen = async () => {
          await filterAuf(); await weitere(); await feld('technik', 2).click(); await feld('stufe', 3).click(); await page.selectOption('select[name=folge]', 'name_auf'); await zu()
          return { n: await anzahl(), namen: (await namen()).slice(0, 40), offline: /Ohne Netz: Liste aus dem Stand/.test(await page.locator('main .weiteres').innerText()) }
        }
        await auf('uebungen', 'li.uebung-zeile')
        const online = await setzen()
        await filterAuf(); await page.click('[data-filter-zurueck]'); await zu()
        await ctx.setOffline(true)
        await page.reload()
        const gemeldet = await page.waitForSelector('text=Ohne Netz: Liste aus dem Stand', { timeout: 20000 }).then(() => true, () => false)
        const offline = await setzen()
        await bild('liste-ohne-netz')
        pruefe('Ohne Netz gemeldet, in der Liste und im Kopf', gemeldet && !online.offline && offline.offline && /Ohne Netz/.test(await page.locator('.kopfzeile .stand').getAttribute('aria-label')))
        pruefe('Ohne Netz dieselben Treffer in derselben Reihenfolge', online.n > 0 && online.n === offline.n && JSON.stringify(online.namen) === JSON.stringify(offline.namen), { online: online.n, offline: offline.n })
        await ctx.setOffline(false)
      }
      await ctx.close()
    }
  } catch (e) { erg.fehler.push('Abbruch: ' + (e.stack || String(e)).slice(0, 900)); for (const p of browser.contexts().flatMap(c => c.pages())) await p.screenshot({ path: `${aus}/abbruch.png` }).catch(() => {}) }
  await browser.close()
  fs.writeFileSync(path.join(aus, 'listetest.json'), JSON.stringify(erg, null, 1))
  const ab = erg.pruefungen.filter(p => !p.ok).length
  console.log('Prüfungen', erg.pruefungen.length, 'Abweichungen', ab, 'Fehler', erg.fehler.length, erg.fehler.join('\n'))
  process.exit(ab || erg.fehler.length ? 1 : 0)
})()
