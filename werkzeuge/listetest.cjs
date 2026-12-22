// Browserprüfung der Übungsliste und des Standardbestands (Handytest, Befunde 7 und 8): frische Installation mit allen Geräten zur
// Auswahl, Platz über der ersten Übung, Filterblatt (Schwierigkeit, Technik, Animation, Bereich, Gerät, Muskel), Reihenfolge, Marken,
// Zurücksetzen, Tastatur, Merken in der Sitzung und dieselben Ergebnisse ohne Netz. Bilder hell und dunkel, Handy und Desktop.
// Aufruf: node listetest.cjs http://127.0.0.1:18080 <ordner>/listetest.json   (frischer Server; ENGINE=webkit; SKALA=2)
const pw = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const [basis, ziel = 'liste-erg/listetest.json'] = process.argv.slice(2)
const fs = require('fs'), path = require('path'); const aus = path.dirname(ziel); fs.mkdirSync(aus, { recursive: true })
const GR = { handy: [402, 670, true], schmal: [320, 568, true], quer: [844, 390, true], desktop: [1440, 900, false] }
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }
async function apiRoh(ctx, m, p, d) { const r = await ctx.request.fetch(basis + '/api/v1' + p, { method: m, headers: { origin: basis, 'content-type': 'application/json' }, data: d }); if (!r.ok()) throw Error(m + p + r.status() + await r.text()); return r.status() === 204 ? null : r.json() }
const api = huelle(apiRoh)
const PASS = 'Listen-Pruefung-7'
;(async () => {
  const browser = await pw[process.env.ENGINE || 'chromium'].launch()
  try {
    const c0 = await browser.newContext()
    await api(c0, 'POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api(c0, 'POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: PASS })
    const zustand = await c0.storageState()
    const orte = (await api(c0, 'GET', '/geraete')).orte
    pruefe('Neue Installation: zwei Orte mit allen Geräten, nichts gewählt', orte.length === 2 && orte.every(o => o.geraete.length > 15 && o.geraete.every(g => g.funktionen.every(f => !f.gewaehlt))), orte.map(o => [o.name, o.geraete.length]))
    let gewaehlt = false
    for (const [name, [w, h, mob]] of Object.entries(GR)) for (const farbe of ['light', 'dark']) {
      if (farbe === 'dark' && name !== 'handy' && name !== 'desktop') continue
      const id = `${name}-${farbe === 'dark' ? 'dunkel' : 'hell'}`
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.SKALA || 2), isMobile: mob, hasTouch: mob, locale: 'de-DE', colorScheme: farbe, storageState: zustand })
      const page = await ctx.newPage()
      page.on('pageerror', e => erg.fehler.push(id + ': ' + e.message))
      const bild = (n, o = {}) => page.screenshot({ path: `${aus}/${n}-${id}.png`, ...o })
      const anzahl = async () => +(await page.locator('.listenkopf .anzahl').innerText()).replace(/\D/g, '')
      // Wartet, bis die Antwort zum Filter da ist
      const nach = async (tun) => { const r = page.waitForResponse(x => x.url().includes('/katalog/uebungen?'), { timeout: 15000 }); await tun(); await r; await page.waitForTimeout(250) }
      const stufen = () => page.$$eval('li.uebung .stufe', l => l.map(x => +x.dataset.stufe))
      const breit = () => page.evaluate(() => { const m = document.querySelector('main.inhalt'); return Math.max(document.scrollingElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth) })

      if (!gewaehlt) {
        await page.goto(basis + '/#geraete'); await page.waitForSelector('.geraete-gruppe'); await page.waitForTimeout(400)
        await bild('geraete-leer', { fullPage: true })
        await page.locator('label.schalter:has-text("Kurzhanteln")').first().click()
        await page.waitForFunction(() => /^1 von/.test(document.querySelector('.gewaehlt-zahl')?.textContent || ''))
        await page.getByRole('button', { name: 'Alle hier wählen' }).first().click()
        await page.waitForFunction(() => { const m = /^(\d+) von (\d+)/.exec(document.querySelector('.gewaehlt-zahl')?.textContent || ''); return m && m[1] === m[2] })
        pruefe('Geräte einzeln und alle ankreuzen', true); gewaehlt = true
      }
      await page.goto(basis + '/#geraete'); await page.waitForSelector('.geraete-gruppe'); await page.waitForTimeout(400)
      pruefe(id + ': Meine Geräte nicht breiter als das Fenster', await breit() <= 0, await breit())
      await bild('geraete')
      const heute = page.locator('details.heute-nicht').first()
      await heute.locator('summary').click(); await heute.locator('label.chip').first().click(); await page.waitForTimeout(300)
      pruefe(id + ': „Heute nicht verfügbar“ zählt', await heute.locator('.zahl').innerText() === '1', await heute.innerText())
      await heute.scrollIntoViewIfNeeded(); await bild('geraete-heute')
      await heute.locator('label.chip').first().click(); await page.waitForTimeout(300)
      pruefe(id + ': „Heute nicht verfügbar“ zurückgenommen', await heute.locator('.zahl').count() === 0)
      pruefe(id + ': „Heute nicht verfügbar“ bleibt dabei offen', await heute.evaluate(x => x.open))
      await page.goto(basis + '/#bestand'); await page.waitForSelector('details.geraet-mehr'); await page.waitForTimeout(300)
      await page.locator('details.geraet-mehr > summary').first().click(); await page.waitForTimeout(200)
      pruefe(id + ': Bestand nicht breiter als das Fenster', await breit() <= 0, await breit())
      await bild('bestand')

      await page.goto(basis + '/#uebungen'); await page.waitForSelector('li.uebung'); await page.waitForTimeout(400)
      const alle = await anzahl()
      const platz = await page.evaluate(() => ({ erste: Math.round(document.querySelector('li.uebung').getBoundingClientRect().top), kopf: Math.round(document.querySelector('.suchleiste').getBoundingClientRect().top), hoehe: innerHeight }))
      pruefe(id + ': Übungen beginnen höchstens 130 px unter dem Suchfeld', platz.erste - platz.kopf <= 130, platz)
      if (name === 'handy') pruefe(id + ': erste Übung in der oberen Hälfte', platz.erste < platz.hoehe / 2, platz)
      const klein = await page.$$eval('.suchleiste input, .suchleiste button, .listenkopf select, a.eigene-link', l => l.map(x => Math.round(x.getBoundingClientRect().height)).filter(x => x < 44))
      pruefe(id + ': Bedienelemente mindestens 44 px hoch', !klein.length, klein)
      const vorgabe = await page.evaluate(() => { const i = document.querySelector('.suchfeld input'), s = getComputedStyle(i), c = document.createElement('canvas').getContext('2d'); c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; return { text: Math.ceil(c.measureText(i.placeholder).width), platz: Math.floor(i.getBoundingClientRect().width - 3 - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 14) } }) // 14: Platz für das Löschkreuz
      pruefe(id + ': Vorgabetext im Suchfeld ganz lesbar', vorgabe.text <= vorgabe.platz, vorgabe)
      pruefe(id + ': Liste nicht breiter als das Fenster', await breit() <= 0, await breit())
      await bild('liste')

      // Filterblatt
      await page.click('button.filter-knopf'); await page.waitForSelector('dialog.blatt[open]'); await page.waitForTimeout(350)
      const ring = () => page.evaluate(() => { const s = getComputedStyle(document.activeElement); return { wer: document.activeElement.className, ring: s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth) } })
      pruefe(id + ': kein Ring nach dem Öffnen mit Klick', (await ring()).ring === 0, await ring())
      await bild('blatt')
      const lage = await page.evaluate(() => { const d = document.querySelector('dialog.blatt').getBoundingClientRect(), f = document.querySelector('.blatt-fuss').getBoundingClientRect(); return { l: d.left, r: innerWidth - d.right, o: d.top, u: innerHeight - f.bottom, breit: document.querySelector('.blatt-inhalt').scrollWidth - document.querySelector('.blatt-inhalt').clientWidth } })
      pruefe(id + ': Blatt ganz im Fenster, Knöpfe sichtbar', lage.l >= 0 && lage.r >= 0 && lage.o >= 0 && lage.u >= 0 && lage.breit <= 0, lage)
      await nach(() => page.locator('dialog.blatt fieldset:has(legend:has-text("Schwierigkeit")) label.chip').nth(1).click())
      await nach(() => page.locator('dialog.blatt fieldset:has(legend:has-text("Schwierigkeit")) label.chip').nth(3).click())
      const knopf = await page.locator('.blatt-fuss button.los').innerText()
      const n24 = await anzahl()
      pruefe(id + ': Knopf im Blatt nennt die Treffer', knopf === `${n24} Übungen zeigen` && n24 < alle && n24 > 0, { knopf, n24, alle })
      await bild('blatt-gewaehlt')
      await page.click('.blatt-fuss button.los'); await page.waitForFunction(() => !document.querySelector('dialog.blatt'))
      pruefe(id + ': nur Stufe 2 und 4', (await stufen()).every(x => x === 2 || x === 4), await stufen())
      // Reihenfolge
      await nach(() => page.selectOption('.sortierung select', 'stufe_auf'))
      const auf = await stufen(); pruefe(id + ': aufsteigend', auf[0] === 2 && auf.every((x, i) => !i || x >= auf[i - 1]), auf)
      await nach(() => page.selectOption('.sortierung select', 'stufe_ab'))
      const ab = await stufen(); pruefe(id + ': absteigend', ab[0] === 4 && ab.every((x, i) => !i || x <= ab[i - 1]), ab)
      await bild('liste-gefiltert')
      // Ruhiger Kopf: alles endet an derselben rechten Kante, der Filterknopf bleibt gleich breit, der Text der Reihenfolge ist ganz lesbar
      const kante = await page.evaluate(() => { const re = (q) => Math.round(document.querySelector(q).getBoundingClientRect().right), w = document.querySelector('.sortierung .wahl'); return { link: re('a.eigene-link'), filter: re('.filter-knopf'), sort: re('.sortierung'), liste: re('ul.liste'), breite: Math.round(document.querySelector('.filter-knopf').getBoundingClientRect().width), abgeschnitten: w.scrollWidth - w.clientWidth, text: w.textContent } })
      pruefe(id + ': Kopf an einer rechten Kante', Math.max(kante.link, kante.filter, kante.sort, kante.liste) - Math.min(kante.link, kante.filter, kante.sort, kante.liste) <= 1 && kante.breite === (name === 'schmal' ? 92 : 104) && kante.abgeschnitten <= 0 && kante.text === 'Schwerste zuerst', kante)
      // Neu laden: Filter bleiben in der Sitzung
      await page.reload(); await page.waitForSelector('li.uebung'); await page.waitForTimeout(400)
      pruefe(id + ': Filter und Reihenfolge nach dem Neuladen noch gesetzt', await anzahl() === n24 && (await stufen())[0] === 4, await anzahl())
      // Animation dazu, dann Marken einzeln entfernen
      await page.click('button.filter-knopf'); await page.waitForSelector('dialog.blatt[open]')
      await nach(() => page.locator('dialog.blatt label.chip:has-text("Nur mit 3D-Animation")').click())
      await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('dialog.blatt'))
      const mitAnim = await page.$$eval('li.uebung', l => [l.length, l.filter(x => x.querySelector('.drei-marke')).length])
      pruefe(id + ': nur mit Animation', mitAnim[0] === mitAnim[1], mitAnim)
      pruefe(id + ': zwei Marken', await page.locator('.filter-aktiv button').count() === 2, await page.locator('.filter-aktiv').innerText())
      await nach(() => page.locator('.filter-aktiv button').first().click())
      await nach(() => page.locator('.filter-aktiv button').first().click())
      pruefe(id + ': Marken entfernt, alle Übungen wieder da', await anzahl() === alle && await page.locator('.filter-aktiv').count() === 0, await anzahl())
      const mitA = await page.evaluate(async () => (await (await fetch('/api/v1/katalog/uebungen?animation=true')).json()).anzahl)
      pruefe(id + ': es gibt Übungen mit Animation', mitA > 0, mitA)
      // Gerät und Muskel über das Blatt, Zurücksetzen
      await page.click('button.filter-knopf'); await page.waitForSelector('dialog.blatt[open]')
      await nach(() => page.locator('dialog.blatt label:has-text("Gerät") select').last().selectOption('kabel_oben'))
      const kabel = await anzahl()
      await nach(() => page.locator('dialog.blatt label:has-text("Muskel") select').selectOption('latissimus'))
      pruefe(id + ': Gerät und Muskel grenzen ein', kabel > 0 && await anzahl() < kabel, [kabel, await anzahl()])
      await nach(() => page.click('.blatt-fuss button.zweit'))
      pruefe(id + ': Zurücksetzen', await anzahl() === alle, await anzahl())
      await page.click('.blatt-kopf button'); await page.waitForFunction(() => !document.querySelector('dialog.blatt'))
      pruefe(id + ': Fokus nach dem Schließen auf dem Filterknopf', await page.evaluate(() => document.activeElement?.classList.contains('filter-knopf')), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)))
      pruefe(id + ': kein Ring nach dem Schließen mit Klick', (await ring()).ring === 0, await ring())
      await page.keyboard.press('Enter'); await page.waitForSelector('dialog.blatt[open]'); await page.waitForTimeout(350)
      const tasten = await ring(); pruefe(id + ': Ring bei Bedienung mit der Tastatur', tasten.ring >= 3 && /rund/.test(tasten.wer), tasten)
      await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('dialog.blatt'))
      // Suche ohne Treffer: Zurücksetzen räumt auch die Suche
      await nach(() => page.fill('.suchleiste input', 'xyzxyz')); await page.waitForSelector('.leer-filter')
      await bild('liste-leer')
      await nach(() => page.click('.leer-filter button'))
      pruefe(id + ': „Filter zurücksetzen“ leert die Suche', await anzahl() === alle && await page.inputValue('.suchleiste input') === '', await anzahl())

      // Ohne Netz dieselben Treffer in derselben Reihenfolge
      if (id === 'handy-hell') {
        await page.goto(basis + '/#start'); await page.reload(); await page.waitForTimeout(12000)
        await page.goto(basis + '/#uebungen'); await page.waitForSelector('li.uebung')
        const setzen = async () => {
          await page.click('button.filter-knopf'); await page.waitForSelector('dialog.blatt[open]')
          await page.locator('dialog.blatt fieldset:has(legend:has-text("Technik")) label.chip').nth(1).click(); await page.locator('dialog.blatt fieldset:has(legend:has-text("Schwierigkeit")) label.chip').nth(2).click()
          await page.keyboard.press('Escape'); await page.selectOption('.sortierung select', 'name_auf'); await page.waitForTimeout(1500)
          return { n: await anzahl(), namen: await page.$$eval('li.uebung strong', l => l.slice(0, 40).map(x => x.textContent)) }
        }
        const online = await setzen()
        await page.click('.filter-aktiv button >> nth=0'); await page.click('.filter-aktiv button >> nth=0'); await page.selectOption('.sortierung select', 'katalog_auf'); await page.waitForTimeout(800)
        await ctx.setOffline(true)
        const offline = await setzen()
        pruefe(id + ': ohne Netz gemeldet', await page.locator('text=Ohne Netz: Liste aus dem Stand').count() === 1)
        pruefe(id + ': ohne Netz dieselben Treffer in derselben Reihenfolge', JSON.stringify(online) === JSON.stringify(offline) && online.n > 0, { online: online.n, offline: offline.n })
        await ctx.setOffline(false)
      }
      await ctx.close()
    }
  } catch (e) { erg.fehler.push(e.stack || String(e)); console.log('FEHLER', e.message) }
  await browser.close()
  fs.writeFileSync(ziel, JSON.stringify(erg, null, 1))
  const ab = erg.pruefungen.filter(p => !p.ok).length
  console.log('Prüfungen', erg.pruefungen.length, 'Abweichungen', ab, 'Fehler', erg.fehler.length, erg.fehler.join('\n'))
  process.exit(ab || erg.fehler.length ? 1 : 0)
})()
