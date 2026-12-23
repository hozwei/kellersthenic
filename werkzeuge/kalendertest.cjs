// Browserprüfung des Kalenders unter „Training“: Tipp auf einen Tag, Schnelleintrag (Bouldertermin, Bouldern, Training), Rückgängig, Ändern,
// Nachtragen mit dem richtigen Tag, Blättern in kommende Monate, Größe der Ziele.
// Aufruf: ENGINE=webkit node kalendertest.cjs http://127.0.0.1:18080 <ordner oder ergebnis.json>   (frischer Server mit echtem Katalog und dem
// ersten Admin chef / Start-Passwort-1; ohne ENGINE Chromium)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = 'kalendertest-erg'] = process.argv.slice(2)
const aus = ziel.endsWith('.json') ? path.dirname(ziel) : ziel; fs.mkdirSync(aus, { recursive: true })
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }
const plus = (tag, n) => { const d = new Date(tag + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

;(async () => {
  const browser = await pw[engine].launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  let bildLaeuft = false
  page.on('pageerror', e => erg.fehler.push(e.message))
  page.on('console', m => { const s = m.text(); if (/Content.Security.Policy|Refused to/i.test(s) ? !bildLaeuft : m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(s)) erg.fehler.push('Konsole: ' + s.slice(0, 300)) })
  const bild = async (n) => { bildLaeuft = true; await page.waitForTimeout(350); await page.screenshot({ path: `${aus}/kalender-${n}.png` }); bildLaeuft = false }
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  const gesendet = () => page.waitForFunction(() => document.documentElement.dataset.offen === '0', null, { timeout: 15000 })
  const termine = async () => { await gesendet(); return (await api('POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen.filter(z => z.tabelle === 'sporttag' && !z.geloescht).map(z => z.daten) }
  const heute = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
  /** Tag öffnen, dafür nötigenfalls blättern. */
  const oeffnen = async (tag) => {
    await page.waitForSelector('.monat')
    for (let i = 0; i < 3 && !await page.locator(`[data-tag="${tag}"]`).count(); i++) await page.locator('.monat-knoepfe button').nth(tag > heute ? 1 : 0).click()
    await page.click(`[data-tag="${tag}"]`); await page.waitForSelector('dialog[open]')
  }
  const kacheln = () => page.$$eval('dialog[open] .schnelleintrag [data-schnell]', l => l.map(b => b.dataset.schnell).join())
  const zu = () => page.waitForSelector('dialog[open]', { state: 'detached' })
  const marke = (tag) => page.evaluate(t => document.querySelector(`[data-tag="${t}"]`)?.getAttribute('aria-label'), tag)
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Kalender-Test-Passwort-9' })
    await page.goto(basis + '/#training'); await page.waitForSelector('.monat')
    const klein = await page.$$eval('.monat-tage button', l => l.map(b => b.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length)
    pruefe('Jeder Tag ist ein Ziel von mindestens 44 px', !klein, klein)

    // Heute: alle drei
    await oeffnen(heute); await bild('heute')
    pruefe('Heute: Bouldertermin, Bouldern und Training', await kacheln() === 'termin,bouldern,training', await kacheln())
    await page.click('[data-schnell=bouldern]'); await zu()
    let l = await termine(); for (let i = 0; i < 20 && !l.length; i++) { await page.waitForTimeout(150); l = await termine() }
    pruefe('Bouldern heute ist mit einem Tipp eingetragen', l.length === 1 && l[0].art === 'bouldern' && l[0].datum === heute && l[0].status === 'stattgefunden', l)
    pruefe('Der Kalender zeigt es', /gebouldert/.test(await marke(heute)), await marke(heute))
    await oeffnen(heute); await bild('heute-eingetragen')
    pruefe('Danach steht es am Tag, und Bouldern wird nicht noch einmal angeboten', await page.locator('dialog[open] [data-tag-termin]').count() === 1 && await kacheln() === 'training', await kacheln())
    await page.click('dialog[open] [data-tag-termin]'); await page.waitForSelector('dialog[open] input[name=intensitaet]')
    await page.click('dialog[open] label:has(input[value=leicht])'); await page.click('dialog[open] [data-fertig]'); await zu()
    l = await termine(); pruefe('Die Anstrengung lässt sich danach ergänzen', l[0].intensitaet === 'leicht', l)

    // Kommender Tag: planen, zurücknehmen, noch einmal, Uhrzeit ergänzen
    const spaeter = plus(heute, 3)
    await oeffnen(spaeter); await bild('kommt')
    pruefe('Kommender Tag: Bouldertermin und Training planen', await kacheln() === 'termin,training-termin', await kacheln())
    await page.click('[data-schnell=termin]'); await zu()
    pruefe('Bouldertermin steht im Kalender', /Bouldertermin/.test(await marke(spaeter)), await marke(spaeter))
    await page.click('.streifen button:has-text("Rückgängig")'); await page.waitForFunction(t => !/Bouldertermin/.test(document.querySelector(`[data-tag="${t}"]`).getAttribute('aria-label')), spaeter)
    pruefe('Rückgängig nimmt ihn wieder weg', (await termine()).length === 1, await termine())
    await oeffnen(spaeter); await page.click('[data-schnell=termin]'); await zu()
    await oeffnen(spaeter); await page.click('dialog[open] [data-tag-termin]'); await page.waitForSelector('dialog[open] [data-termin-sichern]')
    await page.fill('dialog[open] input[type=time]', '19:30'); await page.click('dialog[open] [data-termin-sichern]'); await zu()
    l = await termine(); pruefe('Die Uhrzeit lässt sich ergänzen, es bleibt ein Termin', l.filter(d => d.datum === spaeter).length === 1 && !!l.find(d => d.datum === spaeter).beginn, l)
    const plan = plus(heute, 5); await oeffnen(plan); await page.click('[data-schnell=training-termin]'); await zu()
    pruefe('Geplantes Training steht im Kalender', /geplant/.test(await marke(plan)), await marke(plan)); await bild('monat')

    // Vergangener Tag: Bouldern nachtragen, Training mit diesem Tag nachtragen, andere Aktivität
    const frueher = plus(heute, -4)
    await oeffnen(frueher); await bild('war')
    pruefe('Vergangener Tag: Bouldern und Training', await kacheln() === 'bouldern,training', await kacheln())
    await page.click('[data-schnell=bouldern]'); await zu()
    l = await termine(); pruefe('Vergangenes Bouldern zählt als gemacht', l.some(d => d.datum === frueher && d.art === 'bouldern' && d.status === 'stattgefunden'), l)
    await oeffnen(frueher); await page.click('[data-schnell=andere]'); await page.waitForSelector('dialog[open] [data-termin-sichern]')
    pruefe('Andere Aktivität übernimmt den Tag', await page.inputValue('dialog[open] input[type=date]') === frueher && await page.isChecked('dialog[open] input[name=art][value=andere]'), await page.inputValue('dialog[open] input[type=date]'))
    await page.click('dialog[open] .blatt-kopf button'); await zu()
    await oeffnen(frueher); await page.click('[data-schnell=training]'); await page.waitForSelector('dialog[open] [data-nachtragen]')
    pruefe('Training nachtragen übernimmt den Tag', await page.inputValue('dialog[open] input[type=date]') === frueher, await page.inputValue('dialog[open] input[type=date]'))
    await page.click('dialog[open] [data-nachtragen]'); await page.waitForFunction(() => location.hash.startsWith('#einheit/'))
    pruefe('Danach öffnet sich die Einheit zum Ausfüllen', true)
    await page.goto(basis + '/#training'); await page.waitForSelector('.monat')
    // Heute nachtragen: Der vorgeschlagene Beginn liegt nicht in der Zukunft
    await oeffnen(heute); await page.click('[data-schnell=training]'); await page.waitForSelector('dialog[open] [data-nachtragen]')
    const uhr = await page.inputValue('dialog[open] input[type=time]'), jetzt = await page.evaluate(() => new Date().toTimeString().slice(0, 5))
    pruefe('Vorgeschlagener Beginn heute liegt nicht in der Zukunft', uhr <= jetzt || jetzt < '00:30', [uhr, jetzt])
    await page.click('dialog[open] .blatt-kopf button'); await zu()
    // Blättern: auch in kommende Monate ohne Eintrag
    const vor = page.locator('.monat-knoepfe button').nth(1); await vor.click(); await vor.click()
    pruefe('Kommende Monate sind erreichbar', await page.locator('.monat h2').textContent() !== '', null)
  } catch (e) { erg.fehler.push(e.message); await bild('fehler').catch(() => {}) }
  await browser.close()
  const ab = erg.pruefungen.filter(p => !p.ok).length
  if (ziel.endsWith('.json')) fs.writeFileSync(ziel, JSON.stringify(erg, null, 1))
  for (const f of erg.fehler) console.log('FEHLER', f)
  console.log(`Prüfungen ${erg.pruefungen.length} Abweichungen ${ab} Fehler ${erg.fehler.length}`); process.exit(ab || erg.fehler.length ? 1 : 0)
})()
