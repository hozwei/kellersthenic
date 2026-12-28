// Browserprüfung der Oberfläche mit eingebetteter 3D-Ansicht in drei Fenstergrößen (Handy, Tablet, Rechner). Prüft: die Seiten passen
// ins Fenster, die Leiste nennt den Bereich, ein Tipp neben ein Blatt schließt es; 3D-Ansicht randlos auf der Bühne und so hoch wie ihr
// Inhalt (kein inneres Scrollen), auch mit aufgeklappter Muskelkarte; Phase im Ablauf (ks-phase), Sprung aus dem Ablauf mit Blick auf
// die Szene (ks-springen), Menü „⋯“ unter dem Knopf, Esc schließt es und gibt den Fokus zurück; ein anderer Griff wechselt die Seite
// ohne Scrollen (ks-uebung), „Zurück“ führt zur Seite davor; in der laufenden Einheit bleiben Sprung und Griffwechsel im Blatt „Anleitung“;
// Hell oder Dunkel fest gewählt, auch in der 3D-Ansicht. CSP-Verstöße und Fehler der Seite. Schreibt Bilder.
// Aufruf: ENGINE=webkit node uitest.cjs http://127.0.0.1:18080 <ordner oder ergebnis.json>   (frischer Server mit Modell-Paket und dem
// ersten Admin chef / Start-Passwort-1; ohne ENGINE Chromium, GPU=1 mit Grafikkarte; NUR=handy, SKALA=2 für doppelte Auflösung)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path'), crypto = require('crypto')
const [basis, ziel = 'uitest-erg'] = process.argv.slice(2)
const aus = ziel.endsWith('.json') ? path.dirname(ziel) : ziel; fs.mkdirSync(aus, { recursive: true })
const GR = { handy: [390, 844, true], tablet: [820, 1180, true], rechner: [1440, 900, false] }
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }
const api = huelle(async (sitzung, methode, pfad, daten) => {
  const r = await sitzung.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
  if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
  return r.status() === 204 ? null : r.json()
})

;(async () => {
  let browser = null
  try {
    const chef = await pw.request.newContext(), zeitpunkt = new Date().toISOString()
    await api(chef, 'POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api(chef, 'POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'UI-Test-Passwort-9' })
    const geraete = (await api(chef, 'GET', '/geraete')).orte.flatMap(o => o.geraete.flatMap(g => g.funktionen))
    await api(chef, 'PUT', '/ich/geraeteauswahl', { auswahl: geraete.map(f => ({ ausfuehrung_id: f.id, gewaehlt: true, geaendert_geraet: zeitpunkt })) })
    // Ein Ziel, damit „Heute“ nicht mit dem Einstieg beginnt
    await api(chef, 'POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: 'ziel', id: crypto.randomUUID(), geaendert_geraet: zeitpunkt, daten: { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } }] })
    const zustand = await chef.storageState()
    for (const [name, [w, h, mob]] of Object.entries(GR)) {
      if (process.env.NUR && !process.env.NUR.split(',').includes(name)) continue
      // Je Größe ein frischer Browser: Ohne Grafikkarte braucht jede 3D-Ansicht viele Fäden, und die sind im Container begrenzt
      browser = await pw[engine].launch(engine === 'chromium' && process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.SKALA || 1), isMobile: mob, hasTouch: mob, locale: 'de-DE', timezoneId: 'Europe/Berlin', storageState: zustand })
      const page = await ctx.newPage(); page.setDefaultTimeout(20000)
      let bildLaeuft = false // Für ein Bild setzt Playwright kurz ein eigenes Stilelement ein, das WebKit als Verstoß meldet
      page.on('pageerror', e => erg.fehler.push(`${name}: ${e.message}`))
      page.on('console', m => { const t = m.text(); if (/Content.Security.Policy|Refused to/i.test(t) ? !bildLaeuft : m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(t)) erg.fehler.push(`${name}, Konsole: ${t.slice(0, 300)}`) })
      const bild = async (n) => { bildLaeuft = true; await page.screenshot({ path: `${aus}/${n}-${name}.png` }); bildLaeuft = false }
      const eintritt = (fn, wert, frist = 8000) => page.waitForFunction(fn, wert, { timeout: frist }).then(() => true, () => false)

      for (const s of ['start', 'training', 'uebungen', 'fortschritt', 'mehr', 'ziele', 'geraete']) {
        await page.goto(basis + '/#' + s); await page.waitForFunction(() => document.querySelector('main.seite') && document.querySelector('h1') && !document.querySelector('.laden'))
        const m = await page.evaluate(() => ({ breiter: Math.max(...['html', 'main.seite', 'main .weiteres'].map(q => document.querySelector(q)).filter(Boolean).map(e => e.scrollWidth - e.clientWidth)), leiste: document.querySelector('.fussleiste [aria-current=page]')?.getAttribute('href') }))
        pruefe(`${name}: „${s}“ passt ins Fenster, die Leiste nennt den Bereich`, m.breiter <= 0 && m.leiste === '#' + (['ziele', 'geraete'].includes(s) ? 'mehr' : s), m)
        await bild('app-' + s)
      }
      await page.goto(basis + '/#start'); await page.click('[data-anders]'); await page.waitForSelector('dialog.blatt[open]'); await page.mouse.click(10, 10)
      pruefe(name + ': ein Tipp neben das Blatt schließt es', await eintritt(() => !document.querySelector('dialog[open]')))

      // ---- 3D-Ansicht auf der Seite einer Übung ----
      let f = null
      const bereit = () => f.waitForFunction(() => { const z = document.querySelector('#zeit'); return document.querySelector('canvas')?.dataset.modell && z && !z.disabled }, null, { timeout: 240000 })
      const rahmen = async (sel = 'iframe') => { f = await (await page.waitForSelector(sel, { timeout: 60000 })).contentFrame(); await bereit() }
      const stelle = (ms) => f.evaluate(x => { const z = document.querySelector('#zeit'); z.value = String(x); z.dispatchEvent(new Event('input', { bubbles: true })) }, ms)
      const ablauf = (nr, art) => eintritt(([n, a]) => { const li = document.querySelector('.schritte li.jetzt'); return li?.querySelector('.nr').textContent === n && li.dataset.art === a }, [String(nr), art])
      const imAblauf = () => page.evaluate(() => { const li = document.querySelector('.schritte li.jetzt'); return li && [li.innerText.slice(0, 40), li.dataset.art] })
      /** Rollstand dessen, was den Rahmen umschließt (Seite, Spalte, Blatt), und Lage des Rahmens im Fenster. */
      const lage = () => page.evaluate(() => { let s = document.querySelector('iframe').parentElement; while (s && !(/auto|scroll/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight + 1)) s = s.parentElement; return { rolle: Math.round(s?.scrollTop || 0), rahmen: Math.round(document.querySelector('iframe').getBoundingClientRect().top) } })
      const hoehe = async (n) => {
        const ok = await eintritt(() => { const i = document.querySelector('iframe'), d = i.contentDocument; return Math.abs(i.getBoundingClientRect().height - Math.ceil(d.body.getBoundingClientRect().height)) <= 2 && d.documentElement.scrollHeight <= d.documentElement.clientHeight + 2 })
        pruefe(`${name}: Rahmen so hoch wie der Inhalt: ${n}`, ok, await page.evaluate(() => { const i = document.querySelector('iframe'), d = i.contentDocument; return [i.getBoundingClientRect().height, d.body.getBoundingClientRect().height, d.documentElement.scrollHeight, d.documentElement.clientHeight] }))
      }
      /** Im Ablauf auf Phase 4 tippen: Die Animation hält dort, der Ablauf folgt, die Szene ist zu sehen. */
      const springen = async (wo) => {
        const li = page.locator('.schritte li').nth(3)
        await li.evaluate(e => e.scrollIntoView({ block: 'end' })); await li.locator('button').click()
        const folgt = await ablauf(4, 'ein'), blick = await eintritt(() => { const o = document.querySelector('iframe').getBoundingClientRect().top; return o >= 0 && o <= innerHeight / 2 })
        const s = await f.evaluate(() => ({ zeit, spielt }))
        pruefe(`${name}: Tipp auf Phase 4 hält die Animation dort an und zeigt sie${wo}`, folgt && blick && Math.abs(s.zeit - 2.29) < 0.02 && !s.spielt, [s, await imAblauf(), await lage()])
      }

      await page.goto(basis + '/#uebung/UEB-000296'); await rahmen()
      const rand = await page.evaluate(() => { const i = document.querySelector('iframe').getBoundingClientRect(), b = document.querySelector('.buehne').getBoundingClientRect(); return [i.left - b.left, b.right - i.right].map(Math.round) })
      pruefe(name + ': 3D-Ansicht randlos auf der Bühne', rand.every(x => x === 0), rand)
      await stelle(1000); await hoehe('Latzug')
      pruefe(name + ': Ablauf hebt Phase 2 hervor (Ausatmen)', await ablauf(2, 'aus'), await imAblauf())
      await bild('eingebettet')
      await springen('')
      await f.click('#mehr'); await f.waitForSelector('#mehrDialog[open]')
      const m = await f.evaluate(() => { const d = document.querySelector('#mehrDialog').getBoundingClientRect(); return { oben: d.top, unten: d.bottom, knopf: document.querySelector('#mehr').getBoundingClientRect().bottom, hoehe: innerHeight } })
      pruefe(name + ': Menü unter dem Knopf, ganz im Rahmen', m.oben >= m.knopf && m.unten <= m.hoehe, m)
      await bild('eingebettet-menue')
      await page.keyboard.press('Escape')
      const zu = await f.waitForFunction(() => !document.querySelector('#mehrDialog').open && document.activeElement?.id === 'mehr', null, { timeout: 5000 }).then(() => true, () => false)
      pruefe(name + ': Esc schließt das Menü, Fokus zurück auf „⋯“', zu, await f.evaluate(() => document.activeElement?.id))
      // Muskelkarte: auf dem Handy und in der schmalen Spalte am Rechner zugeklappt, auf dem Tablet immer offen
      if (await f.getAttribute('#muskelTitel', 'aria-expanded') === 'false') await f.click('#muskelTitel')
      pruefe(name + ': Muskelkarte ist zu sehen', await f.locator('#abbildung svg').first().isVisible())
      await hoehe('Muskelkarte offen')
      await bild('eingebettet-karte')

      // Finger: Wischen über die Szene scrollt die Seite, erst ein Doppeltipp gibt das Drehen frei, „Fertig“ beendet es. Echte Wischgesten
      // gibt es nur in Chromium (CDP); in WebKit zählen Doppeltipp und die Vorgabe an den Browser (touch-action).
      if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
        await page.evaluate(() => document.querySelector('iframe').scrollIntoView({ block: 'start' }))
        const ort = async (sel) => { const r = await page.evaluate(() => { const i = document.querySelector('iframe').getBoundingClientRect(); return [i.left, i.top] }), b = await f.evaluate(s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2] }, sel); return [r[0] + b[0], r[1] + b[1]] }
        const stand = () => f.evaluate(() => ({ frei: freigegeben, finger: document.querySelector('canvas').style.touchAction, fertig: !document.querySelector('#freiEnde').hidden, blick: kamera.position.toArray().map(x => x.toFixed(3)).join() }))
        const doppel = async () => { const [x, y] = await ort('canvas'); await page.touchscreen.tap(x, y); await page.waitForTimeout(90); await page.touchscreen.tap(x, y); await page.waitForTimeout(120) }
        const cdp = engine === 'chromium' ? await ctx.newCDPSession(page) : null
        const wischen = async () => { const [x, y] = await ort('canvas'); await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(x), y: Math.round(y), yDistance: -160, gestureSourceType: 'touch', speed: 700 }); await page.waitForTimeout(250) }
        const [a, la] = [await stand(), await lage()]
        if (cdp) await wischen()
        const [b, lb] = [await stand(), await lage()]
        pruefe(name + ': Wischen über die Szene scrollt die Seite und dreht nicht', !a.frei && a.finger === 'pan-y' && a.blick === b.blick && (!cdp || lb.rolle > la.rolle + 80), [a, b, la, lb])
        await page.evaluate(() => document.querySelector('iframe').scrollIntoView({ block: 'start' }))
        const [x, y] = await ort('canvas'); await page.touchscreen.tap(x, y); await page.waitForTimeout(600)
        const einzeln = await stand(); await doppel(); const c = await stand(), lc = await lage(); await bild('freigegeben')
        if (cdp) await wischen()
        const [d, ld] = [await stand(), await lage()]
        pruefe(name + ': Doppeltipp gibt das Drehen frei, ein einzelner Tipp nicht', !einzeln.frei && c.frei && c.fertig && c.finger === 'none' && (!cdp || (d.blick !== c.blick && ld.rolle === lc.rolle)), [einzeln, c, d, lc, ld])
        const [fx, fy] = await ort('#freiEnde'); await page.touchscreen.tap(fx, fy); await page.waitForTimeout(150); const e = await stand()
        await doppel(); await doppel(); const g = await stand()
        pruefe(name + ': „Fertig“ oder ein zweiter Doppeltipp beendet es, der Blick bleibt', !e.frei && !e.fertig && e.blick === d.blick && !g.frei, [e, g])
      }

      // Ein anderer Griff in der Ansicht wechselt auf die Seite seiner Ausführung (UEB-000295), ohne zu scrollen
      const seite = (kennung, griff) => eintritt(([k, g]) => location.hash === '#uebung/' + k && document.querySelector('main h1').textContent.includes(g), [kennung, griff], 30000)
      await page.evaluate(() => document.querySelector('main.seite').scrollTo(0, 80))
      const vorher = await lage()
      await f.click('[data-griff=eng]')
      const gewechselt = await seite('UEB-000295', 'eng'); await bereit(); await stelle(3000)
      const folgt = await ablauf(4, 'ein'), nachher = await lage()
      pruefe(name + ': Griff „Eng“ wechselt die Seite ohne Scrollen, der Ablauf folgt', gewechselt && folgt && Math.abs(nachher.rolle - vorher.rolle) < 40 && Math.abs(nachher.rahmen - vorher.rahmen) < 40, [vorher, nachher, await imAblauf(), page.url()])
      await hoehe('nach dem Griffwechsel')
      // Der Griffwechsel ist kein eigener Schritt im Verlauf: „Zurück“ führt gleich zur Seite vor der Übung
      await page.goBack()
      pruefe(name + ': „Zurück“ führt nach dem Griffwechsel zur Seite vor der Übung', await eintritt(() => location.hash === '#start'), page.url())

      // Beispiel einer Grundübung (Kurzhantel): ohne Griffwahl. Die Übung darf keine eigene Animation haben
      await page.goto(basis + '/#uebung/UEB-000456'); await rahmen()
      pruefe(name + ': Beispiel aus derselben Grundübung, mit Hinweis und ohne Griffwahl', /Beispiel aus derselben Grundübung/.test(await page.innerText('.drei')) && !await f.locator('[data-griff]:visible').count(), await page.innerText('.drei'))
      await hoehe('Kurzhantel')
      await bild('eingebettet-kurzhantel')

      // ---- Laufende Einheit: Anleitung mit 3D-Ansicht im Blatt ----
      await page.goto(basis + '/#uebung/UEB-000296'); await page.click('[data-trainieren]'); await page.waitForSelector('dialog[open] [data-ja], [data-anleitung]')
      if (await page.locator('dialog[open] [data-ja]').count()) await page.click('dialog[open] [data-ja]')
      await page.click('[data-anleitung]'); await page.click('dialog[open] [data-drei]'); await rahmen('dialog[open] iframe')
      await springen(', auch im Blatt der Einheit')
      await bild('anleitung')
      const einheit = await page.evaluate(() => location.hash)
      await f.click('[data-griff=eng]')
      const imBlatt = await eintritt(() => /eng/.test(document.querySelector('dialog[open] h2')?.textContent))
      if (imBlatt) await page.click('dialog[open] .blatt-kopf button'); else await page.goto(basis + '/' + einheit)
      pruefe(name + ': ein anderer Griff im Blatt zeigt seine Anleitung, die Einheit bleibt, wie sie ist', imBlatt && await page.evaluate(() => location.hash) === einheit && await eintritt(() => /mittel/.test(document.querySelector('[data-stufe=satz] h1')?.textContent)), [imBlatt, await page.innerText('main h1')])
      // Für die nächste Größe: Die leere Einheit bleibt nicht liegen
      await page.click('[data-mehr]'); await page.click('dialog[open] [data-einheit-beenden]')
      await page.waitForFunction(() => location.hash === '#training' && document.documentElement.dataset.offen === '0')

      // ---- Hell oder dunkel fest wählen; das Gerät steht hier auf hell ----
      const farben = () => page.evaluate(() => { const s = getComputedStyle(document.documentElement); return { grund: s.getPropertyValue('--grund').trim(), schema: s.colorScheme } })
      const dunkel = (x) => parseInt(x.grund.slice(1, 3), 16) < 64 && x.schema === 'dark'
      const waehlen = async (w) => { await page.goto(basis + '/#mehr'); await page.click('[data-farben]'); await page.check(`dialog[open] input[value=${w}]`); return farben() }
      const gleich = await waehlen('dunkel')
      await bild('farben-blatt')
      await page.reload(); await page.waitForSelector('[data-farben]')
      const danach = await farben()
      await page.goto(basis + '/#uebung/UEB-000296'); await rahmen()
      const ansicht = await f.evaluate(() => ({ schema: getComputedStyle(document.documentElement).colorScheme, regeln: [...document.styleSheets].flatMap(b => [...b.cssRules]).map(r => r.media?.mediaText).filter(m => /color-scheme|0\.01px/.test(m)) }))
      pruefe(name + ': „Dunkel“ gilt sofort, nach dem Neuladen und in der 3D-Ansicht', dunkel(gleich) && dunkel(danach) && ansicht.schema === 'dark' && ansicht.regeln.length > 1 && ansicht.regeln.every(m => m === '(min-width: 0.01px)'), [gleich, danach, ansicht])
      await bild('eingebettet-dunkel')
      const zurueck = await waehlen('geraet')
      pruefe(name + ': „Wie das Gerät“ stellt zurück', !dunkel(zurueck) && zurueck.schema === 'light dark' && await page.evaluate(() => localStorage.getItem('ks.farben')) === null, zurueck)
      await browser.close()
    }
  } catch (e) { erg.fehler.push('Abbruch: ' + (e.stack || String(e)).slice(0, 900)); await browser?.contexts()[0]?.pages()[0]?.screenshot({ path: `${aus}/abbruch.png`, timeout: 10000 }).catch(() => {}) }
  await browser?.close()
  fs.writeFileSync(path.join(aus, 'uitest.json'), JSON.stringify(erg, null, 1))
  const ab = erg.pruefungen.filter(p => !p.ok).length
  console.log('Prüfungen', erg.pruefungen.length, 'Abweichungen', ab, 'Fehler', erg.fehler.length, erg.fehler.join('\n'))
  process.exit(ab || erg.fehler.length ? 1 : 0)
})()
