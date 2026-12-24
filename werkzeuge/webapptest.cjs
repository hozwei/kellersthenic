// Browserprüfung der App vom Home-Bildschirm des iPhones: Kopfzeile und Fußleiste stehen ganz im Bild, das Dokument lässt sich nicht verschieben,
// nichts federt über das Ende hinaus, und oben haftet ein Element, von dem iOS die Farbe der Statusleiste nimmt. Kein Browser hier stellt die iOS-Hülle
// nach; geprüft wird die Regel für display-mode: standalone mit den Höhen, die iOS dort meldet (100lvh, 100dvh und Rand oben je Einbau, in Punkten eines iPhones mit 402 × 874).
// Aufruf: ENGINE=webkit node webapptest.cjs http://127.0.0.1:18080 <ordner oder ergebnis.json>   (frischer Server, erster Admin chef / Start-Passwort-1)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = 'webapptest-erg'] = process.argv.slice(2)
const aus = ziel.endsWith('.json') ? path.dirname(ziel) : ziel; fs.mkdirSync(aus, { recursive: true })
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }

;(async () => {
  const browser = await pw[engine].launch()
  const ctx = await browser.newContext({ viewport: { width: 402, height: 812 }, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  let bildLaeuft = false
  page.on('pageerror', e => erg.fehler.push(e.message))
  page.on('console', m => { const s = m.text(); if (/Content.Security.Policy|Refused to/i.test(s) ? !bildLaeuft : m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(s)) erg.fehler.push('Konsole: ' + s.slice(0, 300)) })
  const bild = async (n) => { bildLaeuft = true; await page.waitForTimeout(350); await page.screenshot({ path: `${aus}/webapp-${n}.png` }); bildLaeuft = false }
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  /** Einbau: Fenster (Bereich, den die Seite bekommt), lvh, dvh, Rand oben. */
  const EINBAU = [['unter der Statusleiste', 812, 874, 812, 0], ['hinter der Statusleiste', 874, 874, 874, 62], ['dahinter, 100dvh zu niedrig', 874, 874, 812, 62], ['ohne Leiste, quer', 402, 402, 402, 0]]
  const SEITEN = ['start', 'training', 'uebungen', 'fortschritt', 'mehr', 'hangboard']
  /** Die Regel der App für standalone gilt jetzt immer, mit festen Werten statt der Einheiten; ersatz: eine andere Regel zum Vergleich. */
  const stellen = (l, d, r, ersatz) => page.evaluate(([l, d, r, ersatz]) => {
    const blatt = [...document.styleSheets].find(s => s.href), regeln = [...blatt.cssRules]
    const alt = regeln.findIndex(x => x.cssText.includes('--geprueft')); if (alt >= 0) blatt.deleteRule(alt)
    const regel = [...blatt.cssRules].find(x => /display-mode:\s*standalone/.test(x.media?.mediaText || ''))
    const text = (ersatz || [...regel.cssRules].map(x => x.cssText).join(' ')).replaceAll('100lvh', l + 'px').replaceAll('100vh', l + 'px').replaceAll('100dvh', d + 'px').replaceAll(/env\(safe-area-inset-top[^)]*\)/g, r + 'px')
    blatt.insertRule('@media all { :root { --geprueft: 1 } ' + text + ' }', blatt.cssRules.length)
    return text
  }, [l, d, r, ersatz])
  const lage = () => page.evaluate(() => {
    const e = document.scrollingElement; e.scrollTop = 9999; const schub = Math.round(e.scrollTop); e.scrollTop = 0
    const k = document.querySelector('.kopfzeile').getBoundingClientRect(), f = document.querySelector('.fussleiste').getBoundingClientRect()
    return { schub, kopf: Math.round(k.top), fuss: Math.round(Math.max(f.bottom, k.bottom) - innerHeight), leiste: f.width > 0 && f.top < innerHeight }
  })
  /** Was am Handy federn würde: das Dokument und jeder senkrechte Rollbereich ohne overscroll-behavior none. iOS schaltet das Federn nur damit ab
      (WebKit, ScrollingTreeScrollingNodeDelegateIOS::updateScrollViewForOverscrollBehavior); das Dokument federt dort auch, wenn es nicht scrollt. */
  const federt = () => page.evaluate(() => {
    const probe = ['timer-seite', 'blatt-inhalt'].map(k => { const e = document.createElement('div'); e.className = k; document.body.append(e); return e })
    const wer = [document.documentElement, ...document.querySelectorAll('body *')].filter((e, i) => { const g = getComputedStyle(e); return (!i || /auto|scroll/.test(g.overflowY) && g.overflowX !== 'auto') && g.overscrollBehaviorY !== 'none' }).map(e => e.tagName.toLowerCase() + '.' + e.className)
    probe.forEach(e => e.remove()); return wer
  })
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Webapp-Test-Passwort-9' })
    // Ein Ziel, damit „Heute“ nicht mit dem Einstieg (ohne Fußleiste) beginnt
    await api('POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: 'ziel', id: crypto.randomUUID(), geaendert_geraet: new Date().toISOString(), daten: { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } }] })
    await page.goto(basis + '/#start'); await page.waitForSelector('.fussleiste')
    pruefe('Keine abgekündigte Angabe zur Statusleiste', !await page.locator('meta[name=apple-mobile-web-app-status-bar-style]').count())
    for (const [name, hoehe, l, d, r] of EINBAU) {
      await page.setViewportSize({ width: hoehe < 500 ? 874 : 402, height: hoehe }); const regel = await stellen(l, d, r)
      for (const s of SEITEN) {
        await page.evaluate(s => { location.hash = '#' + s }, s); await page.waitForFunction(s => document.querySelector('.fussleiste [aria-current]')?.getAttribute('href') === '#' + (s === 'hangboard' ? 'training' : s), s); await page.waitForTimeout(150)
        const m = await lage(); pruefe(`${name}, ${s}: Kopf und Navigation ganz im Bild, nichts verschiebbar`, !m.schub && !m.kopf && Math.abs(m.fuss) <= (hoehe < 500 ? hoehe : 0) && m.leiste, [m, regel])
        if (hoehe > 500) { const w = await federt(); pruefe(`${name}, ${s}: nichts federt über das Ende hinaus`, !w.length, w) }
        // Die Liste rollt innen, das Suchfeld bleibt.
        if (s === 'uebungen') { await page.waitForSelector('li.uebung-zeile'); const o = await page.evaluate(() => { const i = document.querySelector('.seite'); i.scrollTop = 900; (i.querySelector('.weiteres') || i).scrollTop += 900; return Math.round(document.querySelector('.sucher').getBoundingClientRect().top) }); pruefe(name + ', uebungen: das Suchfeld bleibt beim Rollen stehen', o >= 0, o) }
        if (hoehe > 500) {
          const st = await page.evaluate(() => { let e = document.elementFromPoint(innerWidth / 2, 4); while (e && !['fixed', 'sticky'].includes(getComputedStyle(e).position)) e = e.parentElement; if (!e) return null; const b = e.getBoundingClientRect(), g = getComputedStyle(e); return { breit: b.width >= .9 * innerWidth, hoch: b.height > 10, farbe: g.backgroundColor, soll: g.getPropertyValue('--held1').trim() } })
          const hex = st && '#' + (st.farbe.match(/\d+/g) || []).slice(0, 3).map(x => Number(x).toString(16).padStart(2, '0')).join('')
          pruefe(`${name}, ${s}: oben haftet ein breites, deckendes Element in der Farbe der Kopfzeile`, st?.breit && st.hoch && hex === st.soll.toLowerCase() && !/rgba/.test(st.farbe), st)
        }
      }
      await bild(name.replace(/[^a-z]+/gi, '-'))
    }
    // Gegenprobe: Die frühere Regel zeigt genau den Fehler vom iPhone (62 px zu hoch, verschiebbar)
    await page.setViewportSize({ width: 402, height: 812 }); await stellen(874, 812, 0, 'body { height: 100vh }'); await page.evaluate(() => { location.hash = '#start' }); await page.waitForTimeout(300)
    const m = await lage(); pruefe('Gegenprobe: 100vh schneidet die Navigation um die Statusleiste ab', m.schub === 62 && m.fuss === 62, m); await bild('gegenprobe')
  } catch (e) { erg.fehler.push(String(e.stack || e).slice(0, 600)); await bild('abbruch').catch(() => {}) }
  await browser.close()
  const ab = erg.pruefungen.filter(p => !p.ok).length
  fs.writeFileSync(ziel.endsWith('.json') ? ziel : path.join(aus, 'ergebnis.json'), JSON.stringify(erg, null, 1))
  for (const f of erg.fehler) console.log('FEHLER', f)
  console.log(`Prüfungen ${erg.pruefungen.length} Abweichungen ${ab} Fehler ${erg.fehler.length}`); process.exit(ab || erg.fehler.length ? 1 : 0)
})()
