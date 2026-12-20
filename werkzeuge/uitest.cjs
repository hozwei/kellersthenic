// Browserprüfung des UI (Steuerung Nr. 3c2, 20.12.2026): App mit eingebetteter 3D-Ansicht in drei Fenstergrößen (Handy,
// Tablet, Desktop). Prüft: Rahmen so hoch wie der Inhalt (kein inneres Scrollen), Phase im Ablauf (ks-phase), Sprung aus dem
// Ablauf (ks-springen), Griffwechsel wechselt die Seite ohne Scrollen (ks-uebung), Menü „⋯“ unter dem Knopf, Esc schließt und
// gibt den Fokus zurück, „Muskelkarte“ (ks-zeigen), Menü „Mehr“ der App, CSP-Verstöße und Fehler der Seite. Schreibt Bilder.
// Aufruf (Playwright aus einem vorhandenen node_modules, z. B. auf einem Rechner mit Grafikkarte):
//   GPU=1 node uitest.cjs http://127.0.0.1:18080 <ordner>   (frischer Server; PW=1, wenn Passwort und Geräte schon angelegt sind)
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const [basis, aus = 'app-bilder'] = process.argv.slice(2)
const fs = require('fs'); fs.mkdirSync(aus, { recursive: true })
const GR = { handy: [390, 844, true], tablet: [820, 1180, true], desktop: [1440, 900, false] }
const erg = { pruefungen: [], fehler: [], csp: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok, wert }); if (!ok) console.log('ABWEICHUNG', name, JSON.stringify(wert)) }
async function apiRoh(ctx, m, p, d) { const r = await ctx.request.fetch(basis + '/api/v1' + p, { method: m, headers: { origin: basis, 'content-type': 'application/json' }, data: d }); if (!r.ok()) throw Error(m + p + r.status() + await r.text()); return r.status() === 204 ? null : r.json() }
const api = huelle(apiRoh)
async function bereit(f) { await f.waitForFunction(() => { const z = document.querySelector('#zeit'); return document.querySelector('canvas')?.dataset.modell && z && !z.disabled }, null, { timeout: 240000 }) }
async function rahmen(page) { const f = await (await page.waitForSelector('iframe')).contentFrame(); await bereit(f); return f }
async function hoeheOk(page, f, name) {
  await page.waitForTimeout(700)
  const r = await page.evaluate(() => { const i = document.querySelector('iframe'); return { aussen: i.getBoundingClientRect().height } })
  const innen = await f.evaluate(() => ({ body: Math.ceil(document.body.getBoundingClientRect().height), scroll: document.documentElement.scrollHeight, client: document.documentElement.clientHeight }))
  pruefe(name + ': Rahmen so hoch wie der Inhalt', Math.abs(r.aussen - innen.body) <= 2 && innen.scroll <= innen.client + 2, { ...r, ...innen })
}
;(async () => {
  const browser = await chromium.launch(process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const c0 = await browser.newContext()
  const pw = 'UI-Test-Passwort-9'
  if (!process.env.PW) {
    await api(c0, 'POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api(c0, 'POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: pw })
    const k = (await api(c0, 'POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    await api(c0, 'POST', '/geraete', { ort_id: k, typ: 'kurzhanteln', name: 'Kurzhanteln' })
    await api(c0, 'POST', '/geraete', { ort_id: k, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
  }
  for (const name of (process.env.NUR || 'handy,tablet,desktop').split(',')) {
    const [w, h, mob] = GR[name]
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.SKALA || 1), isMobile: mob, hasTouch: mob, locale: 'de-DE' })
    await api(ctx, 'POST', '/anmeldung', { name: 'chef', passwort: pw })
    const page = await ctx.newPage()
    page.on('pageerror', e => erg.fehler.push(name + ': ' + e.message))
    page.on('console', m => { const t = m.text(); if (/Content Security Policy|Refused to/i.test(t)) erg.csp.push(name + ': ' + t); else if (m.type() === 'error' && !/Failed to load resource/.test(t)) erg.fehler.push(name + ' konsole: ' + t) })
    if (name === 'handy') { await page.goto(basis + '/#geraete'); await page.getByRole('button', { name: 'Alle hier wählen' }).first().click(); await page.waitForTimeout(800) }
    for (const s of ['start', 'training', 'uebungen', 'geraete', 'ziele']) { await page.goto(basis + '/#' + s); await page.waitForTimeout(1200); await page.screenshot({ path: `${aus}/app-${s}-${name}.png` }) }
    if (name === 'handy') {
      await page.click('.menue summary'); await page.waitForTimeout(300)
      await page.screenshot({ path: `${aus}/app-mehr-${name}.png` })
      await page.mouse.click(30, 200); await page.waitForTimeout(200)
      pruefe(name + ': Menü schließt beim Tippen daneben', !(await page.evaluate(() => document.querySelector('.menue').open)))
    }
    // Latzug (genau): Rahmenhöhe, Phase im Ablauf, Sprung
    await page.goto(basis + '/#uebung/UEB-000296')
    let f = await rahmen(page)
    await f.evaluate(() => { const z = document.querySelector('#zeit'); z.value = '1000'; z.dispatchEvent(new Event('input', { bubbles: true })) })
    await hoeheOk(page, f, name + ' Latzug')
    await page.waitForTimeout(300)
    const jetzt = await page.evaluate(() => { const li = document.querySelector('.schritte li.jetzt'); return li ? { text: li.innerText.split('\n')[0], art: li.dataset.art } : null })
    pruefe(name + ': Ablauf hebt Phase 2 hervor', jetzt && /^2/.test(jetzt.text) && jetzt.art === 'aus', jetzt)
    await page.screenshot({ path: `${aus}/eingebettet-${name}.png` })
    await page.screenshot({ path: `${aus}/eingebettet-${name}-ganz.png`, fullPage: true })
    await page.locator('.schritte li').nth(3).locator('button').click()
    await page.waitForTimeout(500)
    const sprung = await f.evaluate(() => ({ zeit, spielt }))
    pruefe(name + ': Sprung auf Phase 4 setzt die Zeit', Math.abs(sprung.zeit - 2.29) < 0.02 && !sprung.spielt, sprung)
    const jetzt4 = await page.evaluate(() => document.querySelector('.schritte li.jetzt')?.dataset.art)
    pruefe(name + ': Ablauf folgt dem Sprung (Einatmen)', jetzt4 === 'ein', jetzt4)
    // Menü eingebettet: unter dem Knopf und vollständig im Rahmen
    await f.click('#mehr'); await page.waitForTimeout(300)
    const m = await f.evaluate(() => { const d = document.querySelector('#mehrDialog'), k = document.querySelector('#mehr'); const r = d.getBoundingClientRect(), b = k.getBoundingClientRect(); return { oben: r.top, unten: r.bottom, knopf: b.bottom, hoehe: innerHeight, offen: d.open } })
    pruefe(name + ': Menü unter dem Knopf, ganz im Rahmen', m.offen && m.oben >= m.knopf && m.unten <= m.hoehe, m)
    await page.evaluate(() => { const i = document.querySelector('iframe'); scrollTo(0, i.getBoundingClientRect().top + scrollY - 10) })
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${aus}/eingebettet-menue-${name}.png` })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    const zu = await f.evaluate(() => ({ offen: document.querySelector('#mehrDialog').open, fokus: document.activeElement?.id }))
    pruefe(name + ': Esc schließt das Menü, Fokus zurück auf „⋯“', !zu.offen && zu.fokus === 'mehr', zu)
    // Muskelkarte (Handy): aufklappen und hinscrollen
    if (name === 'handy') {
      await f.click('#zurKarte'); await page.waitForTimeout(900)
      const karte = await page.evaluate(() => { const i = document.querySelector('iframe'); return i.contentDocument.querySelector('#anatomie').getBoundingClientRect().top + i.getBoundingClientRect().top })
      pruefe(name + ': „Muskelkarte“ scrollt zur Karte', karte > -5 && karte < 120, karte)
      await hoeheOk(page, f, name + ' Karte offen')
      await page.screenshot({ path: `${aus}/eingebettet-karte-${name}.png` })
    }
    // Griffwechsel in der Ansicht: App wechselt auf die Seite der Ausführung (UEB-000295), ohne nach oben zu scrollen
    await page.goto(basis + '/#uebung/UEB-000296')
    f = await rahmen(page)
    await page.evaluate(() => { const i = document.querySelector('iframe'); scrollTo(0, i.getBoundingClientRect().top + scrollY - 10) })
    await page.waitForTimeout(300)
    const yVor = await page.evaluate(() => scrollY)
    await f.click('[data-griff=eng]')
    await page.waitForFunction(() => location.hash === '#uebung/UEB-000295' && /eng/i.test(document.querySelector('h2.titel')?.textContent || ''), null, { timeout: 30000 }).catch(() => {})
    await bereit(f)
    await f.evaluate(() => { const z = document.querySelector('#zeit'); z.value = '3000'; z.dispatchEvent(new Event('input', { bubbles: true })) })
    await page.waitForTimeout(600)
    const g = await page.evaluate(() => ({ hash: location.hash, titel: document.querySelector('h2.titel')?.textContent, y: scrollY, jetzt: document.querySelector('.schritte li.jetzt')?.dataset.art || null }))
    pruefe(name + ': Griff „Eng“ wechselt auf UEB-000295 ohne Scrollen, Ablauf folgt', g.hash === '#uebung/UEB-000295' && /eng/i.test(g.titel) && Math.abs(g.y - yVor) < 40 && g.jetzt === 'ein', { ...g, yVor })
    await hoeheOk(page, f, name + ' nach Griffwechsel')
    // Beispiel einer Grundübung (Kurzhantel): ohne Griffwahl
    await page.goto(basis + '/#uebung/UEB-000429')
    f = await rahmen(page)
    await hoeheOk(page, f, name + ' Kurzhantel')
    await page.screenshot({ path: `${aus}/eingebettet-kh-${name}.png` })
    await ctx.close(); console.log(name, 'fertig')
  }
  await browser.close()
  fs.writeFileSync(aus + '/ergebnis.json', JSON.stringify(erg, null, 1))
  console.log('Prüfungen', erg.pruefungen.length, 'Abweichungen', erg.pruefungen.filter(p => !p.ok).length, 'CSP', erg.csp.length, 'Fehler', erg.fehler.length)
  console.log(JSON.stringify({ csp: erg.csp, fehler: erg.fehler }, null, 1))
})().catch(e => { console.error(e); process.exit(1) })
