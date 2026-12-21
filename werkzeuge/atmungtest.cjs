// Browserprüfung Atmung in der 3D-Ansicht (Steuerung Nr. 3c, 20.12.2026): Der Hinweis „Einatmen/Ausatmen“ wechselt zur
// richtigen Zeit (Regler und laufende Wiedergabe), bei beiden Figuren und allen Griffen, eingebettet mit dem Text der
// Installation (#uebung=…&katalog=…, postMessage), beim Beispiel einer Grundübung mit den Phasen der gezeigten Ausführung,
// abschaltbar und ohne Netz aus dem Block auf dem Gerät. Prüft CSP-Verstöße und Fehler der Seite.
// Aufruf (Playwright aus einem vorhandenen node_modules, z. B. auf einem Rechner mit Grafikkarte):
//   GPU=1 node atmungtest.cjs http://127.0.0.1:18080 <ergebnis.json>
// Der Server muss frisch sein (erster Admin chef / Start-Passwort-1) und den echten Katalog samt Modell-Paket haben.
const { chromium } = require('playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs')
const [basis, ausgabe = 'atmungtest.json'] = process.argv.slice(2)
const erg = { gpu: !!process.env.GPU, schritte: [], pruefungen: 0, abweichungen: [], csp: [], fehler: [], konsole: [] }
const bild = (n) => ausgabe.replace(/\.json$/, '-' + n + '.png')
const schritt = (s, t0, extra = {}) => { erg.schritte.push({ schritt: s, s: +((Date.now() - t0) / 1e3).toFixed(1), ...extra }); console.log(s, ((Date.now() - t0) / 1e3).toFixed(1) + ' s', JSON.stringify(extra)) }
const TITEL = { ein: 'Einatmen', aus: 'Ausatmen', neutral: 'Atmen' }

// Erwartete Phase unabhängig von ansicht.js: Abschnitte [von, bis), der letzte schließt bis ein; die Ausgangsstellung
// (von = bis = 0) nur angehalten bei 0.
function erwartet(a, t, angehalten) {
  const ende = Math.max(...a.phasen.map(p => p.bis))
  const start = a.phasen.find(p => p.abschnitt === 'start')
  if (angehalten && t < 5e-4 && start) return start
  return a.phasen.find(p => p.bis > p.von && t >= p.von && (t < p.bis || (p.bis === ende && t <= ende + 1e-6))) || null
}
function zeiten(a) {
  const z = new Set([0])
  for (const p of a.phasen) if (p.bis > p.von) for (const t of [p.von + 0.01, (p.von + p.bis) / 2, p.bis - 0.01]) z.add(+t.toFixed(3))
  return [...z].sort((x, y) => x - y)
}
async function apiRoh(ctx, methode, pfad, daten) {
  const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
  if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
  return r.status() === 204 ? null : r.json()
}
const api = huelle(apiRoh)
async function bereit(frame, modell) {
  // modell mit „_“ am Ende: Figur egal (die Ansicht behält die zuletzt gewählte Figur)
  await frame.waitForFunction((m) => { const c = document.querySelector('canvas'), z = document.querySelector('#zeit'); return c && (m.endsWith('_') ? c.dataset.modell?.startsWith(m) : c.dataset.modell === m) && z && !z.disabled }, modell, { timeout: 180000, polling: 200 })
  return frame.evaluate(() => document.querySelector('canvas').dataset.modell)
}
const anzeige = (frame) => frame.evaluate(() => {
  const el = document.querySelector('#atem')
  // Neues UI (Nr. 3c2): Phase mit Nummer in .atemphase, Katalogtext in data-atmung (sichtbar in .atemtext, außer er wiederholt
  // nur die Überschrift); verglichen wird weiter „Phase · Atmung“.
  const phase = el.querySelector('.atemphase').textContent.replace(/^\d+ · /, '')
  return { sichtbar: !el.hidden, art: el.querySelector('.atemart').textContent, text: phase + ' · ' + (el.dataset.atmung || ''), sichtbarText: el.querySelector('.atemtext').textContent, quelle: el.querySelector('.atemquelle').textContent,
    zeit: zeit, spielt: spielt, uebung: uebung.id, atmung: uebung.atmung, vorgabe: window.ATEM_VORGABE || null }
})
// Text einer Phase, wie die Ansicht ihn zeigen muss (Vorgabe der App vor dem mitgelieferten Text).
function soll(p, a, vorgabe) {
  const passt = vorgabe && vorgabe.katalog === a.katalog && vorgabe.phasen.length === a.phasen.length &&
    a.phasen.every((q, i) => vorgabe.phasen[i].nr === q.nr && vorgabe.phasen[i].phase.trim() === q.phase)
  const v = passt ? vorgabe.phasen.find(x => x.nr === p.nr) : null
  const atmung = (v?.atmung || p.atmung).trim(), phase = (v?.phase || p.phase).trim()
  return { text: phase + ' · ' + atmung, atmung }
}
const wortgleich = (x, y) => x.toLocaleLowerCase('de').replace(/[^a-zäöüß]/g, '') === y.toLocaleLowerCase('de').replace(/[^a-zäöüß]/g, '')
// Figur und Atemschalter liegen im Menü „⋯“ (Nr. 3c2): öffnen, wählen, schließen.
async function menue(frame, sel) {
  await frame.click('#mehr')
  await frame.click('#mehrDialog ' + sel)
  await frame.evaluate(() => document.querySelector('#mehrDialog').close())
}
async function zeitreihe(frame, name, artVon) {
  const a = (await anzeige(frame)).atmung
  if (!a) { erg.abweichungen.push(name + ': keine Atmung in den Daten'); return }
  for (const t of zeiten(a)) {
    await frame.evaluate((ms) => { const z = document.querySelector('#zeit'); z.value = String(ms); z.dispatchEvent(new Event('input', { bubbles: true })) }, Math.round(t * 1000))
    const s = await anzeige(frame)
    const p = erwartet(a, s.zeit, !s.spielt)
    erg.pruefungen++
    if (!p) { if (s.sichtbar) erg.abweichungen.push(`${name} t=${t}: Hinweis sichtbar ohne Phase`); continue }
    const w = soll(p, a, s.vorgabe)
    if (!s.sichtbar || s.text !== w.text || s.art !== TITEL[artVon(w.atmung)]) erg.abweichungen.push(`${name} t=${t}: „${s.art} · ${s.text}“ statt „${TITEL[artVon(w.atmung)]} · ${w.text}“`)
    // Sichtbarer Katalogtext: leer nur, wenn er die Überschrift wörtlich wiederholt (ansicht.js, wortgleich)
    const sichtbarSoll = wortgleich(w.atmung, s.art) ? '' : w.atmung
    if (s.sichtbar && s.sichtbarText !== sichtbarSoll) erg.abweichungen.push(`${name} t=${t}: sichtbarer Text „${s.sichtbarText}“ statt „${sichtbarSoll}“`)
  }
  // laufende Wiedergabe: Zeit und Hinweis im selben Bild lesen
  await frame.click('#start')
  for (let i = 0; i < 25; i++) {
    await frame.waitForTimeout(173)
    const s = await anzeige(frame)
    const p = erwartet(a, s.zeit, !s.spielt)
    erg.pruefungen++
    if (!p) { if (s.sichtbar) erg.abweichungen.push(`${name} läuft t=${s.zeit.toFixed(3)}: Hinweis ohne Phase`); continue }
    const w = soll(p, a, s.vorgabe)
    if (!s.sichtbar || s.text !== w.text) erg.abweichungen.push(`${name} läuft t=${s.zeit.toFixed(3)}: „${s.text}“ statt „${w.text}“`)
  }
  await frame.click('#start')
}

;(async () => {
  const browser = await chromium.launch(process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'de-DE' })
  const page = await ctx.newPage()
  page.on('console', m => {
    const t = m.text()
    if (/Content.Security.Policy|Refused to/i.test(t)) erg.csp.push(t.slice(0, 300))
    else if (m.type() === 'error' || m.type() === 'warning') erg.konsole.push(m.type() + ': ' + t.slice(0, 200))
  })
  page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
  try {
    await api(ctx, 'POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api(ctx, 'POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Atmung-Test-Passwort-9' })
    const keller = (await api(ctx, 'POST', '/orte', { name: 'Keller', katalog_ort: 'keller' })).id
    await api(ctx, 'POST', '/geraete', { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln' })
    await api(ctx, 'POST', '/geraete', { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation', hersteller: 'MAXXUS', modell: '8.1' })
    const artVon = (text) => {
      // gleiche Regel wie Modellbau/atmung.mjs (atemArt), hier als Gegenprobe nachgeschrieben
      const t = String(text || '').toLowerCase(), ein = s => /einatm|\bein\b/.test(s), aus = s => /ausatm|\baus\b/.test(s)
      if (ein(t) && aus(t) && !/\bdann\b/.test(t)) return 'neutral'
      const erst = t.split(/,|\bdann\b/)[0]
      return ein(erst) && !aus(erst) ? 'ein' : aus(erst) && !ein(erst) ? 'aus' : 'neutral'
    }

    let t0 = Date.now()
    await page.goto(basis + '/#geraete')
    await page.getByRole('button', { name: 'Alle hier wählen' }).first().click()
    await page.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 9)
    await page.goto(basis + '/#training')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    schritt('Geräte gewählt, Service Worker aktiv', t0)

    // 1. Latzug eingebettet: alle Griffe, beide Figuren, Text der Installation
    t0 = Date.now()
    const installation = (await api(ctx, 'GET', '/katalog/uebungen/UEB-000296')).uebung.phasen
    await page.goto(basis + '/#uebung/UEB-000296')
    let frame = await (await page.waitForSelector('iframe')).contentFrame()
    await bereit(frame, 'latzug_maennlich')
    await frame.waitForFunction(() => window.ATEM_VORGABE?.katalog === 'UEB-000296', null, { timeout: 20000 })
    const v = (await anzeige(frame)).vorgabe
    erg.vorgabeLatzug = JSON.stringify(v.phasen.map(p => [p.nr, p.atmung])) === JSON.stringify(installation.map(p => [p.nr, p.atmung]))
    erg.anker = await frame.evaluate(() => location.hash)
    for (const figur of ['maennlich', 'weiblich']) {
      if (figur === 'weiblich') await menue(frame, '[data-figur=weiblich]')
      for (const [griff, szene] of [['mittel', 'latzug'], ['eng', 'latzug_eng'], ['neutral', 'latzug_neutral']]) {
        await frame.click(`[data-griff=${griff}]`)
        await bereit(frame, szene + '_' + figur)
        await zeitreihe(frame, `${szene}_${figur}`, artVon)
      }
    }
    await frame.evaluate((ms) => { const z = document.querySelector('#zeit'); z.value = String(ms); z.dispatchEvent(new Event('input', { bubbles: true })) }, 1000)
    await page.screenshot({ path: bild('latzug') })
    schritt('Latzug eingebettet, 3 Griffe × 2 Figuren', t0, { vorgabe: erg.vorgabeLatzug, anker: erg.anker, pruefungen: erg.pruefungen, abweichungen: erg.abweichungen.length })

    // 2. Griffwechsel mitten in der Phase: Zeit bleibt, Hinweis bleibt richtig
    t0 = Date.now()
    await frame.evaluate((ms) => { const z = document.querySelector('#zeit'); z.value = String(ms); z.dispatchEvent(new Event('input', { bubbles: true })) }, 3300)
    await frame.click('[data-griff=eng]')
    await bereit(frame, 'latzug_eng_weiblich')
    const g = await anzeige(frame)
    erg.griffwechsel = { zeit: g.zeit, text: g.text }
    if (Math.abs(g.zeit - 3.3) > 0.01 || !/Rückführung/.test(g.text)) erg.abweichungen.push('Griffwechsel: ' + JSON.stringify(erg.griffwechsel))
    schritt('Griffwechsel in der Rückführung', t0, erg.griffwechsel)

    // 3. Abschaltbar
    await menue(frame, '#atemschalter')
    erg.aus = !(await anzeige(frame)).sichtbar
    await menue(frame, '#atemschalter')
    erg.wiederAn = (await anzeige(frame)).sichtbar
    if (!erg.aus || !erg.wiederAn) erg.abweichungen.push('Schalter: aus ' + erg.aus + ', wieder an ' + erg.wiederAn)

    // 4. Beispiel einer Grundübung: Frontheben im Sitz (UEB-000429) zeigt kh_frontheben mit den Phasen von UEB-000428
    t0 = Date.now()
    await page.goto(basis + '/#uebung/UEB-000429')
    frame = await (await page.waitForSelector('iframe')).contentFrame()
    const erst = await bereit(frame, 'kh_frontheben_')
    await frame.waitForFunction(() => window.ATEM_VORGABE?.katalog === 'UEB-000428', null, { timeout: 20000 })
    erg.beispielQuelle = (await anzeige(frame)).quelle
    await zeitreihe(frame, erst + ' (Beispiel)', artVon)
    const andere = erst.endsWith('_weiblich') ? 'maennlich' : 'weiblich'
    await menue(frame, `[data-figur=${andere}]`)
    await bereit(frame, 'kh_frontheben_' + andere)
    await zeitreihe(frame, 'kh_frontheben_' + andere + ' (Beispiel)', artVon)
    // Vorgabe der Seite wirkt nur für dieselbe Katalog-ID und dieselben Phasen (Nummern und Namen)
    const mitText = async (phasen, katalog = 'UEB-000428') => {
      await page.evaluate(([k, p]) => document.querySelector('iframe').contentWindow.postMessage({ art: 'ks-atmung', katalog: k, phasen: p }, location.origin), [katalog, phasen])
      await frame.waitForTimeout(300)
      await frame.evaluate(() => { const z = document.querySelector('#zeit'); z.value = '1000'; z.dispatchEvent(new Event('input', { bubbles: true })) })
      const an = await anzeige(frame)
      return an.art + ' · ' + an.text
    }
    const echt = (await anzeige(frame)).atmung.phasen.map(p => ({ nr: p.nr, phase: p.phase, atmung: p.atmung }))
    const angepasst = echt.map(p => p.nr === 2 ? { ...p, atmung: 'Atme hier angepasst aus' } : p)
    erg.angepasst = await mitText(angepasst)
    if (erg.angepasst !== 'Ausatmen · Anheben · Atme hier angepasst aus') erg.abweichungen.push('Vorgabe der Installation: ' + erg.angepasst)
    erg.fremdeId = await mitText([{ nr: 2, phase: 'Anheben', atmung: 'Falscher Text' }], 'UEB-000999')
    if (/Falscher/.test(erg.fremdeId)) erg.abweichungen.push('Vorgabe einer fremden ID angenommen')
    erg.anderePhasen = await mitText([{ nr: 1, phase: 'Neu eingefügt', atmung: 'Atme aus' }, ...angepasst.map(p => ({ ...p, nr: p.nr + 1 }))])
    if (erg.anderePhasen !== 'Ausatmen · Anheben · Ausatmen, ohne zu pressen') erg.abweichungen.push('Vorgabe mit anderer Phasenfolge: ' + erg.anderePhasen)
    await page.screenshot({ path: bild('beispiel') })
    schritt('Beispiel Frontheben (GRU-021) mit Phasen von UEB-000428', t0, { quelle: erg.beispielQuelle, angepasst: erg.angepasst, anderePhasen: erg.anderePhasen })

    // 5. Ohne Netz: Einheit mit Latzug und dem Beispiel, offline laden, ohne Netz öffnen
    t0 = Date.now()
    await page.goto(basis + '/#training')
    await page.click('text=Neue eigene Einheit')
    await page.fill('label:has-text("Name") input', 'Atemrunde')
    for (const suche of ['UEB-000296', 'UEB-000429']) {
      await page.click('text=Übung hinzufügen')
      await page.fill('.waehlen input[type=search]', suche)
      await page.locator('.waehlen .zeile-knopf').first().click()
    }
    await page.click('button:has-text("Speichern")')
    await page.waitForSelector('text=Gespeichert.')
    await page.click('text=← Training')
    await page.click('li.karte:has-text("Atemrunde") a:has-text("Heute verwenden")')
    await page.waitForSelector('.vorlage-start [data-pruefung]:not([data-pruefung="laeuft"])')
    await page.click('.vorlage-start button.los:has-text("Starten")')
    await page.waitForSelector('.einheit-uebung')
    await page.click('text=Für Training ohne Netz laden')
    await page.waitForSelector('text=Übungen und Animationen liegen auf dem Gerät.', { timeout: 300000 })
    await ctx.setOffline(true)
    await page.reload()
    await page.waitForSelector('text=Ohne Verbindung gestartet')
    for (const [nr, modell, katalog] of [[0, 'latzug_', 'UEB-000296'], [1, 'kh_frontheben_', 'UEB-000428']]) {
      await page.locator('.einheit-uebung').nth(nr).locator('h3 a').click()
      await page.waitForSelector('text=Ohne Netz geladen')
      frame = await (await page.waitForSelector('iframe')).contentFrame()
      const m = await bereit(frame, modell)
      await frame.waitForFunction((k) => window.ATEM_VORGABE?.katalog === k, katalog, { timeout: 20000 })
      await zeitreihe(frame, m + ' offline', artVon)
      await page.screenshot({ path: bild('offline-' + nr) })
      await page.goBack()
      await page.waitForSelector('.einheit-uebung')
    }
    await ctx.setOffline(false)
    schritt('Ohne Netz: Vorgabe aus dem Block, Wechsel zur richtigen Zeit', t0)
  } catch (e) {
    erg.fehler.push('Abbruch: ' + String(e.stack || e).slice(0, 600))
    await page.screenshot({ path: bild('abbruch') }).catch(() => {})
  }
  erg.bestanden = !erg.fehler.length && !erg.csp.length && !erg.abweichungen.length && erg.pruefungen > 300 &&
    erg.vorgabeLatzug && /Frontheben im Stand mit zwei Kurzhanteln/.test(erg.beispielQuelle || '') && erg.aus && erg.wiederAn
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(erg.bestanden ? 'BESTANDEN' : 'NICHT BESTANDEN', erg.pruefungen, 'Prüfungen', erg.abweichungen.slice(0, 10), erg.csp.slice(0, 3), erg.fehler)
  await browser.close()
  process.exit(erg.bestanden ? 0 : 1)
})()
