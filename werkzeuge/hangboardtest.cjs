// Browserprüfung des Hangboards: Eintrag unter „Training“, Zeichnung aller vier Seiten, Griff per Tipp, Liste und Tastatur wählen, Übungen am
// Griff, Grifftraining daraus anlegen, Zeichnung am Satz, im Timer, auf der Übungsseite und in der Anleitung, Suche nach „Fingertraining“.
// Aufruf: ENGINE=webkit node hangboardtest.cjs http://127.0.0.1:18080 <ordner oder ergebnis.json>   (frischer Server mit echtem Katalog und dem
// ersten Admin chef / Start-Passwort-1; ohne ENGINE Chromium)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = 'hangboardtest-erg'] = process.argv.slice(2)
const aus = ziel.endsWith('.json') ? path.dirname(ziel) : ziel; fs.mkdirSync(aus, { recursive: true })
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }

;(async () => {
  const browser = await pw[engine].launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  let bildLaeuft = false
  page.on('pageerror', e => erg.fehler.push(e.message))
  page.on('console', m => { const s = m.text(); if (/Content.Security.Policy|Refused to/i.test(s) ? !bildLaeuft : m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(s)) erg.fehler.push('Konsole: ' + s.slice(0, 300)) })
  const bild = async (n) => { bildLaeuft = true; await page.waitForTimeout(350); await page.screenshot({ path: `${aus}/hangboard-${n}.png` }); bildLaeuft = false }
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  const brett = (wo = '') => page.$eval(wo + ' svg.board', s => ({ seite: s.dataset.board, griffe: s.dataset.griffe, haende: s.dataset.haende, breit: Math.round(s.getBoundingClientRect().width) }))
  /** Tipp auf eine Stelle des Boards in Millimetern (Mitte 0/0). */
  const tippe = async (x, y, wo = '') => { const p = await page.$eval(wo + ' svg.board', (s, [x, y]) => { s.scrollIntoView({ block: 'center' }); const q = new DOMPoint(x, y).matrixTransform(s.getScreenCTM()); return [q.x, q.y] }, [x, y]); await page.mouse.click(...p) }
  const quer = () => page.evaluate(() => { const e = document.querySelector('.seite') || document.documentElement; return e.scrollWidth - e.clientWidth })
  const tippen = async (sel, folge) => { for (let i = 0; i < 12; i++) { await page.locator(sel).first().click(); if (await page.locator(folge).first().waitFor({ timeout: 700 }).then(() => true, () => false)) return } throw Error(sel + ' ohne Folge ' + folge) }
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Hangboard-Test-Passwort-9' })
    await page.goto(basis + '/#training'); await page.waitForSelector('[data-hangboard]')
    pruefe('„Fingertraining am Hangboard“ steht unter Training', /Fingertraining am Hangboard/.test(await page.innerText('[data-hangboard]')))
    await bild('training')
    await page.click('[data-hangboard]'); await page.waitForSelector('svg.board'); await page.waitForSelector('[data-board-uebung]')
    let b = await brett()
    pruefe('Zuerst der Beastmaker mit der Leiste 32 mm und beiden Händen', b.seite === '1' && b.griffe === 'bm_leiste_32' && b.haende === 'links4,rechts4', b)
    const uebungen = () => page.$$eval('[data-board-uebung]', l => l.map(x => x.dataset.boardUebung.slice(-4)).join())
    pruefe('Die Übungen an diesem Griff stehen zuerst', (await uebungen()).startsWith('1053,1054,1063'), await uebungen())
    await bild('seite1')
    // Tippen: genau auf einen Griff, knapp daneben und auf eine Hand
    await tippe(-180, 4); b = await brett(); pruefe('Tipp auf den Mono wählt ihn, ein Finger je Hand', b.griffe === 'bm_mono' && b.haende === 'links1,rechts1', b); await bild('mono')
    await tippe(-137, 18); b = await brett(); pruefe('Knapp daneben zählt der nächste Griff', b.griffe === 'bm_pocket2' && b.haende === 'links2,rechts2', b)
    pruefe('Die Liste nennt denselben Griff', await page.$eval('select[name=board-griff]', s => s.value) === 'bm_pocket2')
    pruefe('Ohne Übung im Katalog sagt die Seite es', /keine Übung im Katalog/.test(await page.innerText('.weiteres')))
    await page.selectOption('select[name=board-griff]', 'bm_sloper_20'); b = await brett(); pruefe('Die Liste wählt auch', b.griffe === 'bm_sloper_20', b); await bild('sloper')
    await page.focus('[data-griff=bm_mitte_25]'); await page.keyboard.press('Enter'); b = await brett(); pruefe('Mit der Tastatur geht es auch', b.griffe === 'bm_mitte_25' && await page.evaluate(() => document.activeElement?.dataset.griff) === 'bm_mitte_25', b)
    for (const s of [2, 3, 4]) { await page.click(`label:has(input[name=board-seite][value="${s}"])`); b = await brett(); pruefe('Seite ' + s + ' ist gezeichnet, ein Griff gewählt', b.seite === String(s) && b.griffe && b.haende, b); await bild('seite' + s) }
    await tippe(0, 75); b = await brett(); pruefe('Leiste S antippen', b.griffe === 'lb_s_19', b); await bild('leiste-s')
    // Zurück von einer Übung: derselbe Griff
    await tippe(0, 0); await page.click('[data-board-uebung="UEB-001059"]'); await page.waitForSelector('.weiteres[data-uebung-seite="UEB-001059"]')
    b = await brett(); pruefe('Die Übungsseite zeigt die Leiste M', b.griffe === 'lb_m_27' && b.haende === 'links4,rechts4', b); await bild('uebung')
    await page.goBack(); await page.waitForSelector('[data-griff-neu]'); b = await brett(); pruefe('Zurück steht man wieder am selben Griff', b.seite === '4' && b.griffe === 'lb_m_27', b)
    // Grifftraining anlegen: Blatt ist offen, Griff steht, Zahlen fehlen
    await page.click('[data-griff-neu]'); await page.waitForSelector('dialog[open] svg.board')
    const feld = (n) => page.locator('dialog[open] label.feld', { hasText: n }).locator('input')
    b = await brett('dialog[open]'); pruefe('Der Editor öffnet das Blatt mit diesem Griff, ohne vorgegebene Haltezeit', b.griffe === 'lb_m_27' && await feld('Haltezeit').inputValue() === '', b)
    await bild('editor')
    await tippe(0, -75, 'dialog[open]'); b = await brett('dialog[open]'); pruefe('Auch dort wählt ein Tipp den Griff', b.griffe === 'lb_l_35', b); await bild('editor-board')
    for (const [n, w] of [['Sätze', '2'], ['Haltezeit', '7'], ['Hänge', '3'], ['Entlastung', '3']]) { await feld(n).fill(w); await feld(n).blur() }
    await page.click('dialog[open] .hauptknopf'); await page.waitForSelector('dialog[open]', { state: 'detached' })
    await page.click('[data-sichern]'); await page.waitForFunction(() => /starten$/.test(location.hash)); await page.waitForTimeout(600); await bild('vorlage')
    await page.goto(basis + '/#hangboard'); await page.waitForSelector('.weiteres [data-vorlage]'); pruefe('Danach steht es unter „Deine Grifftrainings“', /Fingertraining/.test(await page.innerText('.weiteres [data-vorlage]')))
    await page.click('.weiteres [data-vorlage]'); await tippen('.daumen .hauptknopf', '[data-stufe], [data-timer], dialog[open]')
    if (await page.locator('dialog[open]').count()) { const ja = page.locator('dialog[open] .hauptknopf'); if (await ja.count()) await ja.first().click() }
    for (let i = 0; i < 6 && !await page.locator('[data-timer]').count(); i++) { await page.locator('.daumen .hauptknopf').first().click(); await page.waitForTimeout(700) }
    await page.waitForSelector('[data-stufe=satz] svg.board'); b = await brett('[data-stufe=satz]'); pruefe('Am Satz steht die Zeichnung', b.griffe === 'lb_l_35' && b.haende === 'links4,rechts4', b); await bild('satz')
    await tippen('[data-timer]', 'dialog.timer[open]'); b = await brett('dialog.timer'); pruefe('Der Timer zeigt sie beim Vorbereiten', b.griffe === 'lb_l_35', b); await bild('timer')
    await page.keyboard.press('Escape'); await page.waitForSelector('dialog.timer', { state: 'detached' })
    // Übungsseiten: drei Finger, Zangengriff ohne Hand
    for (const [id, h] of [['UEB-001056', 'links3,rechts3'], ['UEB-001057', 'rechts4'], ['UEB-001069', ''], ['UEB-001066', 'links2,rechts2'], ['UEB-001051', 'links4,rechts4']]) {
      await page.goto(basis + '/#uebung/' + id); await page.waitForSelector(`.weiteres[data-uebung-seite="${id}"]`); b = await brett(); pruefe(id + ': Hände wie im Katalog', b.haende === h, b); await bild(id) }
    // Suche und Gerätename
    for (const q of ['Fingertraining', 'Hangboard', 'Griffkraft']) { await page.goto(basis + '/#uebungen'); await page.waitForSelector('input[type=search]'); await page.fill('input[type=search]', q); await page.waitForTimeout(900); if (await page.locator('[data-ohne-geraete]').count()) { await page.click('[data-ohne-geraete]'); await page.waitForTimeout(500) } const n = await page.locator('a[href^="#uebung/UEB-0010"]').count(); pruefe('Suche „' + q + '“ findet Übungen am Hangboard', n >= 8, n) }
    await page.goto(basis + '/#geraete'); await page.waitForTimeout(900)
    const orte = await page.$$eval('a[href^="#geraete/"]', l => l.map(a => a.getAttribute('href'))); let da = false
    for (const o of orte.length ? orte : ['#geraete']) { await page.goto(basis + '/' + o); await page.waitForTimeout(700); da ||= /Hangboard/.test(await page.innerText('.seite')) }
    pruefe('Das Gerät heißt „Hangboard“', da)
    // Schmal, breit, hell
    await page.setViewportSize({ width: 320, height: 640 }); await page.goto(basis + '/#hangboard'); await page.waitForSelector('svg.board'); pruefe('320 px: nichts ragt hinaus', await quer() <= 0, await quer()); await bild('320')
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400); await bild('quer')
    await page.emulateMedia({ colorScheme: 'light' }); await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(400); pruefe('Rechner: nichts ragt hinaus', await quer() <= 0, await quer()); await bild('rechner-hell')
    await page.setViewportSize({ width: 390, height: 844 }); await page.click('[data-griff-neu]'); await page.waitForSelector('dialog[open] svg.board'); await page.$eval('dialog[open] svg.board', s => s.scrollIntoView({ block: 'center' })); await bild('editor-hell')
  } catch (e) { erg.fehler.push(String(e.stack || e).slice(0, 600)); await bild('abbruch').catch(() => {}) }
  const fehl = erg.pruefungen.filter(p => !p.ok).length
  fs.writeFileSync(ziel.endsWith('.json') ? ziel : path.join(aus, 'ergebnis.json'), JSON.stringify(erg, null, 1))
  console.log(`${erg.pruefungen.length - fehl}/${erg.pruefungen.length} OK, Fehler: ${JSON.stringify(erg.fehler)}`)
  await browser.close(); process.exit(fehl || erg.fehler.length ? 1 : 0)
})()
