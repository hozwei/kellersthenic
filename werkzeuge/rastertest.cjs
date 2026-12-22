// Browserprüfung der Formularraster (.raster, 21.12.2026, Befund aus dem Test der Seite „Ziele“: Felder nicht auf einer Höhe,
// Knöpfe über die ganze Zeilenhöhe gezogen). Prüft auf allen Seiten in vier Fenstergrößen: Eingaben und Knöpfe einer Rasterzeile
// enden auf derselben Linie, Felder einer Zeile sind gleich hoch (auch Datum und Uhrzeit), ein Knopf ist so hoch wie die Eingaben seiner Zeile, kein Knopf im Raster ist höher als 56 px.
// Auf „Ziele“ zusätzlich mit „Andere Sportart“ (Bereiche über die ganze Breite). Auf dem Handy: nur der Inhalt scrollt, die Leiste bleibt unten. Schreibt Bilder der beiden Formulare auf „Ziele“.
// Aufruf: node rastertest.cjs http://127.0.0.1:18080 <ordner>   (frischer Server; SKALA=2 für Bilder in doppelter Auflösung)
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const [basis, ziel = 'raster-erg/rastertest.json'] = process.argv.slice(2)
const fs = require('fs'), path = require('path'); const aus = path.dirname(ziel); fs.mkdirSync(aus, { recursive: true })
const GR = { handy: [390, 844, true], fenster: [780, 900, false], tablet: [820, 1180, true], desktop: [1440, 900, false] }
const SEITEN = ['start', 'training', 'ziele', 'uebungen', 'geraete', 'profil', 'auswertung', 'konto', 'eigene/neu', 'vorlage/neu', 'benutzer', 'verbindungen', 'bestand', 'katalog', 'sicherungen']
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok, wert }); if (!ok) console.log('ABWEICHUNG', name, JSON.stringify(wert)) }
async function apiRoh(ctx, m, p, d) { const r = await ctx.request.fetch(basis + '/api/v1' + p, { method: m, headers: { origin: basis, 'content-type': 'application/json' }, data: d }); if (!r.ok()) throw Error(m + p + r.status() + await r.text()); return r.status() === 204 ? null : r.json() }
const api = huelle(apiRoh)

// Misst jedes sichtbare Raster: Zeile über die Spuren von grid-template-rows, je Zeile die Unterkanten der Eingaben und Knöpfe.
function messen() {
  const zeilen = []
  document.querySelectorAll('.raster').forEach((r, ri) => {
    if (!r.offsetParent) return
    const st = getComputedStyle(r), gap = parseFloat(st.rowGap) || 0
    let y = r.getBoundingClientRect().top + parseFloat(st.paddingTop) + parseFloat(st.borderTopWidth)
    const spuren = st.gridTemplateRows.split(' ').map(parseFloat).map(h => { const s = [y, y + h]; y += h + gap; return s })
    const je = new Map()
    for (const k of r.children) {
      let ctl = null, art
      if (k.matches('.feld')) { ctl = k.querySelector('input:not([type=checkbox]):not([type=radio]), select, textarea'); art = ctl?.tagName.toLowerCase() }
      else if (k.matches('button, .knopf')) { ctl = k; art = 'knopf' }
      if (!ctl || !ctl.offsetParent) continue
      const b = k.getBoundingClientRect(), mitte = (b.top + b.bottom) / 2, c = ctl.getBoundingClientRect()
      const i = spuren.findIndex(([a, e]) => mitte >= a - 1 && mitte <= e + 1)
      if (!je.has(i)) je.set(i, [])
      je.get(i).push({ art, unten: Math.round(c.bottom * 10) / 10, hoehe: Math.round(c.height * 10) / 10, text: (k.textContent || '').trim().slice(0, 30) })
    }
    const karte = r.closest('section, .karte, fieldset')?.querySelector('h2, h3, legend')?.textContent?.trim().slice(0, 40) || ''
    for (const [i, el] of je) zeilen.push({ raster: ri, karte, zeile: i, el })
  })
  return zeilen
}
async function pruefeSeite(page, name) {
  const zeilen = await page.evaluate(messen)
  for (const z of zeilen) {
    const id = `${name} · ${z.karte || 'Raster ' + z.raster} · Zeile ${z.zeile + 1}`
    for (const k of z.el.filter(e => e.art === 'knopf')) pruefe(id + ': Knopf „' + k.text + '“ nicht über die Zeile gezogen', k.hoehe <= 56, k)
    if (z.el.length < 2) continue
    const u = z.el.map(e => e.unten)
    pruefe(id + ': Eingaben und Knöpfe auf einer Linie', Math.max(...u) - Math.min(...u) <= 1.5, z.el)
    const felder = z.el.filter(e => e.art === 'input' || e.art === 'select').map(e => e.hoehe)
    if (felder.length > 1) pruefe(id + ': Felder gleich hoch', Math.max(...felder) - Math.min(...felder) <= 1, z.el)
    if (felder.length) for (const k of z.el.filter(e => e.art === 'knopf')) pruefe(id + ': Knopf „' + k.text + '“ so hoch wie die Felder', Math.abs(k.hoehe - Math.max(...felder)) <= 2, { knopf: k.hoehe, felder })
  }
  return zeilen.length
}
;(async () => {
  const browser = await chromium.launch()
  const c0 = await browser.newContext()
  const pw = 'Raster-Pruefung-7'
  await api(c0, 'POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
  await api(c0, 'POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: pw })
  const k = (await api(c0, 'POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
  await api(c0, 'POST', '/geraete', { ort_id: k, typ: 'kurzhanteln', name: 'Kurzhanteln' })
  for (const name of (process.env.NUR || Object.keys(GR).join(',')).split(',')) {
    const [w, h, mob] = GR[name]
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.SKALA || 1), isMobile: mob, hasTouch: mob, locale: 'de-DE' })
    await api(ctx, 'POST', '/anmeldung', { name: 'chef', passwort: pw })
    const page = await ctx.newPage()
    page.on('pageerror', e => erg.fehler.push(name + ': ' + e.message))
    let gemessen = 0
    for (const s of SEITEN) { await page.goto(basis + '/#' + s); await page.waitForTimeout(1200); gemessen += await pruefeSeite(page, name + ' #' + s) }
    await page.goto(basis + '/#ziele'); await page.waitForTimeout(1200)
    // Bilder der Formulare ohne die feste Leiste unten (Handy); über das Element, weil die CSP eingeschobene Stile sperrt
    await page.evaluate(() => { const n = document.querySelector('.hauptnav'); if (n) n.style.visibility = 'hidden' })
    const karte = (titel) => page.locator('section.karte', { has: page.locator('h2', { hasText: titel }) })
    const ziele = karte('Meine Ziele'), sport = karte('Meine Sporttage')
    await ziele.screenshot({ path: `${aus}/ziele-${name}.png` })
    await sport.screenshot({ path: `${aus}/sporttage-${name}.png` })
    // Andere Sportart: Name, Bereiche (über die ganze Breite) und Knopf
    await sport.locator('form select').first().selectOption('andere'); await page.waitForTimeout(400)
    gemessen += await pruefeSeite(page, name + ' #ziele (andere Sportart)')
    const fb = await page.evaluate(() => { const f = document.querySelector('.raster > .bereiche-wahl'), r = f?.parentElement; if (!f) return null; const a = f.getBoundingClientRect(), b = r.getBoundingClientRect(); return { feld: Math.round(a.width), raster: Math.round(b.width) } })
    pruefe(name + ': Bereiche der anderen Sportart über die ganze Breite', fb && Math.abs(fb.feld - fb.raster) <= 2, fb)
    await sport.screenshot({ path: `${aus}/sporttage-andere-${name}.png` })
    pruefe(name + ': Raster gemessen', gemessen > 5, gemessen)
    // Suche ohne Treffer mit den eigenen Geräten (nur Kurzhanteln): Hinweis mit Anzahl und Knopf zu allen Treffern (Befund 5)
    if (name === 'handy') {
      await page.goto(basis + '/#uebungen'); await page.waitForTimeout(1000)
      await page.getByLabel('Suche').fill('Latzug'); await page.waitForSelector('.leer-andere', { timeout: 8000 }).catch(() => {})
      const text = await page.locator('.leer-andere').innerText().catch(() => '')
      pruefe(name + ': Suche „Latzug“ ohne eigene Treffer nennt die Treffer mit weiteren Geräten', /Latzug.*mit weiteren Geräten \d+/s.test(text), text)
      await page.locator('.leer-andere button').click().catch(() => {}); await page.waitForTimeout(1200)
      const n = await page.locator('li.uebung').count()
      pruefe(name + ': Knopf zeigt die Treffer', n > 0, n)
      await page.getByLabel('Suche').fill(''); await page.click('button.filter-knopf'); await page.locator('dialog.blatt label.chip:has-text("Mit meinen Geräten")').click(); await page.click('dialog.blatt .blatt-fuss button.los')
    }
    // Handy: die Seite steht still, nur der Inhalt scrollt; die Leiste bleibt am unteren Rand (Firefox und Safari auf dem iPhone)
    if (w < 900) {
      await page.goto(basis + '/#uebungen'); await page.waitForTimeout(1500)
      const r = await page.evaluate(async () => {
        const m = document.querySelector('main.inhalt'); m.scrollTo(0, 3000); await new Promise(f => setTimeout(f, 300))
        const n = document.querySelector('.hauptnav').getBoundingClientRect()
        return { seite: document.scrollingElement.scrollHeight - innerHeight, inhalt: m.scrollTop, leisteUnten: Math.round(n.bottom), hoehe: innerHeight }
      })
      pruefe(name + ': Seite scrollt nicht, Inhalt scrollt, Leiste am unteren Rand', r.seite <= 1 && r.inhalt > 1000 && Math.abs(r.leisteUnten - r.hoehe) <= 1, r)
    }
    await ctx.close(); console.log(name, 'fertig, Rasterzeilen', gemessen)
  }
  await browser.close()
  fs.writeFileSync(ziel, JSON.stringify(erg, null, 1))
  console.log('Prüfungen', erg.pruefungen.length, 'Abweichungen', erg.pruefungen.filter(p => !p.ok).length, 'Fehler', erg.fehler.length)
  if (erg.fehler.length) console.log(JSON.stringify(erg.fehler, null, 1))
})().catch(e => { console.error(e); process.exit(1) })
