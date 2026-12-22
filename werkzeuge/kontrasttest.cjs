// Browserprüfung von Kontrast und Bildern der Seiten (21.12.2026, Befund aus dem Test: im Dunkelmodus Lila auf Lila ohne Kontrast,
// Abstände zu klein oder uneinheitlich). Prüft hell und dunkel (prefers-color-scheme) auf den Hauptseiten nach WCAG 2.2:
// Text gegen seinen Hintergrund mindestens 4,5:1 (große Schrift 3:1, 1.4.3), Rand oder Fläche von Eingaben und Auswahlen gegen die
// Umgebung mindestens 3:1 (1.4.11; Knöpfe sind an ihrem Text erkennbar, wie im Konzept gefüllt ohne Rand); gesperrte Elemente sind ausgenommen.
// Hintergründe mit Verlauf brauchen eine Hintergrundfarbe als Grundton (die Messung liest backgroundColor). Schreibt ganze Seiten als Bilder.
// Aufruf: node kontrasttest.cjs http://127.0.0.1:18080 <ordner>/kontrasttest.json   (frischer Server; NUR=handy, FARBE=dark, SKALA=2)
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const [basis, ziel = 'kontrast-erg/kontrasttest.json'] = process.argv.slice(2)
const fs = require('fs'), path = require('path'); const aus = path.dirname(ziel); fs.mkdirSync(aus, { recursive: true })
const GR = { handy: [390, 844, true], desktop: [1440, 900, false] }
const SEITEN = ['start', 'training', 'ziele', 'uebungen', 'uebung/UEB-000429', 'geraete', 'profil', 'auswertung', 'konto', 'eigene/neu']
const erg = { pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok, wert }); if (!ok) console.log('ABWEICHUNG', name, JSON.stringify(wert)) }
async function apiRoh(ctx, m, p, d) { const r = await ctx.request.fetch(basis + '/api/v1' + p, { method: m, headers: { origin: basis, 'content-type': 'application/json' }, data: d }); if (!r.ok()) throw Error(m + p + r.status() + await r.text()); return r.status() === 204 ? null : r.json() }
const api = huelle(apiRoh)

// Im Browser: Kontraste aller sichtbaren Texte und bedienbaren Elemente (Farben aus getComputedStyle, Hintergründe über die Vorfahren gemischt).
function messen() {
  const rgba = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const t = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [t[0], t[1], t[2], t.length > 3 ? t[3] : 1] }
  const mischen = (oben, unten) => { const a = oben[3]; return [0, 1, 2].map(i => oben[i] * a + unten[i] * (1 - a)).concat(1) }
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
  const verh = (a, b) => { const x = lum(a), y = lum(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100 }
  const seite = rgba(getComputedStyle(document.documentElement).backgroundColor)[3] ? rgba(getComputedStyle(document.documentElement).backgroundColor) : (matchMedia('(prefers-color-scheme: dark)').matches ? [18, 18, 18, 1] : [255, 255, 255, 1])
  const hg = (el) => { const st = []; for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) st.push(c); if (c[3] >= 1) break } let f = st.length && st.at(-1)[3] >= 1 ? st.pop() : rgba(getComputedStyle(document.body).backgroundColor); if (f[3] < 1) f = seite; for (let i = st.length - 1; i >= 0; i--) f = mischen(st[i], f); return f }
  const sichtbar = (el) => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.1 && !el.closest('[hidden], .nur-vorleser, iframe') }
  const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.placeholder || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40)
  const texte = [], teile = []
  for (const el of document.querySelectorAll('body *')) {
    if (!sichtbar(el) || el.closest('svg') || el.disabled || el.closest('[disabled], [aria-disabled=true]')) continue
    const s = getComputedStyle(el)
    const eigen = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
    if (eigen) {
      const groesse = parseFloat(s.fontSize), fett = +s.fontWeight >= 700
      const gross = groesse >= 24 || (fett && groesse >= 18.66)
      const v = verh(mischen(rgba(s.color), hg(el)), hg(el))
      texte.push({ el: name(el), v, soll: gross ? 3 : 4.5 })
    }
    if (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]), select, textarea') && el.placeholder && !el.value) {
      const p = getComputedStyle(el, '::placeholder'); const v = verh(mischen(rgba(p.color), hg(el)), hg(el))
      texte.push({ el: 'Platzhalter ' + name(el), v, soll: 4.5 })
    }
    if (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]), select, textarea')) {
      const umgebung = hg(el.parentElement), eigenHg = mischen(rgba(s.backgroundColor), umgebung)
      const rand = parseFloat(s.borderTopWidth) >= 1 ? verh(mischen(rgba(s.borderTopColor), umgebung), umgebung) : 1
      teile.push({ el: name(el), flaeche: verh(eigenHg, umgebung), rand })
    }
  }
  const karten = [...document.querySelectorAll('.karte')].filter(sichtbar).map(k => ({ flaeche: verh(hg(k), hg(k.parentElement)), rand: verh(mischen(rgba(getComputedStyle(k).borderTopColor), hg(k.parentElement)), hg(k.parentElement)) }))
  return { texte, teile, karten }
}
;(async () => {
  const browser = await chromium.launch()
  const c0 = await browser.newContext()
  const pw = 'Kontrast-Pruefung-4'
  await api(c0, 'POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
  await api(c0, 'POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: pw })
  const k = (await api(c0, 'POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
  await api(c0, 'POST', '/geraete', { ort_id: k, typ: 'kurzhanteln', name: 'Kurzhanteln' })
  await api(c0, 'POST', '/geraete', { ort_id: k, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
  let angelegt = false
  for (const farbe of (process.env.FARBE || 'light,dark').split(',')) for (const gr of (process.env.NUR || Object.keys(GR).join(',')).split(',')) {
    const [w, h, mob] = GR[gr]; const name = `${gr}-${farbe === 'dark' ? 'dunkel' : 'hell'}`
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.SKALA || 1), isMobile: mob, hasTouch: mob, locale: 'de-DE', colorScheme: farbe })
    await api(ctx, 'POST', '/anmeldung', { name: 'chef', passwort: pw })
    const page = await ctx.newPage()
    page.on('pageerror', e => erg.fehler.push(name + ': ' + e.message))
    if (!angelegt) {
      // Beispieldaten über die Oberfläche: Geräte gewählt, ein Ziel, ein Termin, ein Vorschlag
      await page.goto(basis + '/#geraete'); await page.waitForTimeout(1000)
      const alle = page.getByRole('button', { name: 'Alle hier wählen' }); if (await alle.count()) { await alle.first().click(); await page.waitForTimeout(800) }
      await page.goto(basis + '/#ziele'); await page.waitForTimeout(1000)
      await page.getByLabel('In deinen Worten (freiwillig)').fill('Länger an kleinen Leisten halten'); await page.getByRole('button', { name: 'Ziel hinzufügen' }).click(); await page.waitForTimeout(600)
      const tag = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10)
      await page.getByLabel('Tag', { exact: true }).fill(tag); await page.getByRole('button', { name: 'Termin hinzufügen' }).click(); await page.waitForTimeout(600)
      await page.goto(basis + '/#start'); await page.waitForTimeout(1000)
      const v = page.getByRole('button', { name: 'Training vorschlagen' }); if (await v.count()) { await v.first().click(); await page.waitForTimeout(2500) }
      angelegt = true
    }
    for (const s of SEITEN) {
      await page.goto(basis + '/#' + s); await page.waitForTimeout(1300)
      const m = await page.evaluate(messen)
      const t = m.texte.filter(x => x.v < x.soll), b = m.teile.filter(x => Math.max(x.flaeche, x.rand) < 3)
      pruefe(`${name} #${s}: Text mindestens 4,5:1 (groß 3:1)`, t.length === 0, { geprueft: m.texte.length, zu_wenig: t.slice(0, 8) })
      pruefe(`${name} #${s}: Eingaben und Auswahlen mit Rand oder Fläche mindestens 3:1`, b.length === 0, { geprueft: m.teile.length, zu_wenig: b.slice(0, 8) })
      erg.pruefungen.push({ name: `${name} #${s}: Karten gegen die Seite (nur Angabe)`, ok: true, wert: m.karten.slice(0, 3) })
      // ganze Seite ohne die feste Leiste; auf dem Handy scrollt nur der Inhalt, für das Bild wieder die Seite
      await page.evaluate(() => { if (innerWidth >= 900) return; document.querySelector('.hauptnav').style.visibility = 'hidden'; for (const e of [document.documentElement, document.body]) { e.style.overflow = 'visible'; e.style.height = 'auto' } document.querySelector('main.inhalt').style.position = 'static' })
      await page.screenshot({ path: `${aus}/${s.replace('/', '-')}-${name}.png`, fullPage: true })
      await page.evaluate(() => { document.querySelector('.hauptnav').style.visibility = ''; for (const e of [document.documentElement, document.body]) { e.style.overflow = ''; e.style.height = '' } document.querySelector('main.inhalt').style.position = '' })
    }
    await ctx.close(); console.log(name, 'fertig')
  }
  await browser.close()
  fs.writeFileSync(ziel, JSON.stringify(erg, null, 1))
  console.log('Prüfungen', erg.pruefungen.length, 'Abweichungen', erg.pruefungen.filter(p => !p.ok).length, 'Fehler', erg.fehler.length)
  if (erg.fehler.length) console.log(JSON.stringify(erg.fehler, null, 1))
})().catch(e => { console.error(e); process.exit(1) })
