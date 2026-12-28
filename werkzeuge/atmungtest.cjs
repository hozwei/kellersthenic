// Browserprüfung der Atmung in der 3D-Ansicht: Der Hinweis „Einatmen/Ausatmen“ wechselt zur richtigen Zeit (Regler und laufende
// Wiedergabe), bei beiden Figuren und allen Griffen, eingebettet mit dem Text der Installation (#uebung=…&katalog=…, postMessage), beim
// Beispiel einer Grundübung mit den Phasen der gezeigten Ausführung, abschaltbar und ohne Netz aus dem Block auf dem Gerät (den holt die
// laufende Einheit von selbst). CSP-Verstöße und Fehler der Seite.
// Aufruf: ENGINE=webkit node atmungtest.cjs http://127.0.0.1:18080 <ordner oder ergebnis.json>   (frischer Server mit echtem Katalog,
// Modell-Paket und dem ersten Admin chef / Start-Passwort-1; ohne ENGINE Chromium, GPU=1 mit Grafikkarte)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = 'atmungtest-erg'] = process.argv.slice(2)
const aus = ziel.endsWith('.json') ? path.dirname(ziel) : ziel; fs.mkdirSync(aus, { recursive: true })
const erg = { proben: 0, pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'ok' : 'ABWEICHUNG', name, ok ? '' : JSON.stringify(wert)) }
const LATZUG = 'UEB-000296', BEISPIEL = 'UEB-000431', QUELLE = 'UEB-000422' // Armheben in der Schulterblattebene hat keine eigene Animation und zeigt die vom Seitheben im Stand
const TITEL = { ein: 'Einatmen', aus: 'Ausatmen', neutral: 'Atmen' }

/** Art der Atmung aus dem Katalogtext: gleiche Regel wie Modellbau/atmung.mjs (atemArt), hier als Gegenprobe nachgeschrieben. */
function artVon(text) {
  const t = String(text || '').toLowerCase(), ein = s => /einatm|\bein\b/.test(s), ab = s => /ausatm|\baus\b/.test(s)
  if (ein(t) && ab(t) && !/\bdann\b/.test(t)) return 'neutral'
  const erst = t.split(/,|\bdann\b/)[0]
  return ein(erst) && !ab(erst) ? 'ein' : ab(erst) && !ein(erst) ? 'aus' : 'neutral'
}
/** Erwartete Phase unabhängig von ansicht.js: Abschnitte [von, bis), der letzte schließt bis ein; die Ausgangsstellung (von = bis = 0) nur angehalten bei 0. */
function erwartet(a, t, angehalten) {
  const ende = Math.max(...a.phasen.map(p => p.bis)), start = a.phasen.find(p => p.abschnitt === 'start')
  if (angehalten && t < 5e-4 && start) return start
  return a.phasen.find(p => p.bis > p.von && t >= p.von && (t < p.bis || (p.bis === ende && t <= ende + 1e-6))) || null
}
/** Text einer Phase, wie die Ansicht ihn zeigen muss: die Vorgabe der App vor dem mitgelieferten Text, wenn Kennung und Phasen passen. */
function soll(p, a, vorgabe) {
  const passt = vorgabe && vorgabe.katalog === a.katalog && a.phasen.every(q => vorgabe.phasen.some(x => x.nr === q.nr && x.phase.trim() === q.phase))
  const v = passt ? vorgabe.phasen.find(x => x.nr === p.nr) : null, atmung = (v?.atmung || p.atmung).trim()
  return { text: (v?.phase || p.phase).trim() + ' · ' + atmung, atmung }
}
const zeiten = (a) => [...new Set([0, ...a.phasen.filter(p => p.bis > p.von).flatMap(p => [p.von + 0.01, (p.von + p.bis) / 2, p.bis - 0.01])].map(t => +t.toFixed(3)))].sort((x, y) => x - y)
const wortgleich = (x, y) => x.toLocaleLowerCase('de').replace(/[^a-zäöüß]/g, '') === y.toLocaleLowerCase('de').replace(/[^a-zäöüß]/g, '')

// ---- Die Ansicht im Rahmen ----
/** Wartet auf das Modell; endet der Name mit „_“, gilt jede Figur (die Ansicht behält die zuletzt gewählte). Ergebnis: Name mit Figur. */
async function bereit(f, modell) {
  await f.waitForFunction(m => { const c = document.querySelector('canvas')?.dataset.modell, z = document.querySelector('#zeit'); return c && (m.endsWith('_') ? c.startsWith(m) : c === m) && z && !z.disabled }, modell, { timeout: 180000 })
  return f.evaluate(() => document.querySelector('canvas').dataset.modell)
}
const stelle = (f, ms) => f.evaluate(x => { const z = document.querySelector('#zeit'); z.value = String(x); z.dispatchEvent(new Event('input', { bubbles: true })) }, ms)
/** Zeit und Hinweis im selben Bild. text: „Phase · Atmung“; sichtbarText ist leer, wenn er nur die Überschrift wiederholt. */
const anzeige = (f) => f.evaluate(() => {
  const el = document.querySelector('#atem'), text = (k) => el.querySelector(k).textContent
  return { sichtbar: !el.hidden, art: text('.atemart'), text: text('.atemphase').replace(/^\d+ · /, '') + ' · ' + (el.dataset.atmung || ''), sichtbarText: text('.atemtext'), quelle: text('.atemquelle'), zeit, spielt, atmung: uebung.atmung, vorgabe: window.ATEM_VORGABE || null }
})
/** Figur und Atemschalter liegen im Menü „⋯“: öffnen, wählen, schließen. */
async function menue(f, sel) { await f.click('#mehr'); await f.click('#mehrDialog ' + sel); await f.evaluate(() => document.querySelector('#mehrDialog').close()) }
/** Hinweis an jeder Phasengrenze (Regler) und in der laufenden Wiedergabe. */
async function zeitreihe(f, name) {
  const a = (await anzeige(f)).atmung, falsch = []
  const vergleiche = (s, wo) => {
    const p = erwartet(a, s.zeit, !s.spielt)
    erg.proben++
    if (!p) { if (s.sichtbar) falsch.push(`${wo}: Hinweis ohne Phase`); return }
    const w = soll(p, a, s.vorgabe), art = TITEL[artVon(w.atmung)], sichtbar = wortgleich(w.atmung, art) ? '' : w.atmung
    if (!s.sichtbar || s.text !== w.text || s.art !== art || s.sichtbarText !== sichtbar) falsch.push(`${wo}: „${s.art} · ${s.text}“ (${s.sichtbarText}) statt „${art} · ${w.text}“ (${sichtbar})`)
  }
  for (const t of a ? zeiten(a) : []) { await stelle(f, Math.round(t * 1000)); vergleiche(await anzeige(f), 't=' + t) }
  await f.click('#start')
  for (let i = 0; a && i < 25; i++) { await f.waitForTimeout(173); const s = await anzeige(f); vergleiche(s, 'läuft, t=' + s.zeit.toFixed(3)) }
  await f.click('#start')
  pruefe(name + ': Hinweis wechselt zur richtigen Zeit', a && !falsch.length, a ? falsch.slice(0, 5) : 'keine Atmung in den Daten')
}

;(async () => {
  const browser = await pw[engine].launch(engine === 'chromium' && process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE' })
  const page = await ctx.newPage(); page.setDefaultTimeout(20000)
  let bildLaeuft = false, ohneNetz = false // Für ein Bild setzt Playwright kurz ein eigenes Stilelement ein, das WebKit als Verstoß meldet
  page.on('pageerror', e => erg.fehler.push(e.message))
  // „Context is stopped“: So meldet WebKit eine Ablage auf dem Gerät, die beim Verlassen der Seite noch lief; die App holt sie später nach.
  page.on('console', m => { const t = m.text(); if (/Content.Security.Policy|Refused to/i.test(t) ? !bildLaeuft : m.type() === 'error' && !/Failed to load resource|Context is stopped/.test(t) && !(ohneNetz && /respondWith|Fetch API cannot load/.test(t))) erg.fehler.push('Konsole: ' + t.slice(0, 300)) })
  const bild = async (n) => { bildLaeuft = true; await page.screenshot({ path: `${aus}/atmung-${n}.png` }); bildLaeuft = false }
  const api = huelle(async (methode, pfad, daten) => {
    const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten })
    if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`)
    return r.status() === 204 ? null : r.json()
  })
  /** Seite einer Übung öffnen; Ergebnis: Rahmen mit geladenem Modell und dem Text der App zu dieser Ausführung. */
  const ansicht = async (id, modell, quelle = id) => {
    await page.goto(basis + '/#uebung/' + id); await page.waitForSelector(`[data-uebung-seite="${id}"]`)
    const f = await (await page.waitForSelector('iframe', { timeout: 60000 })).contentFrame(), m = await bereit(f, modell)
    await f.waitForFunction(k => window.ATEM_VORGABE?.katalog === k, quelle, { timeout: 20000 })
    return [f, m]
  }
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
    await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Atmung-Test-Passwort-9' })
    const geraete = (await api('GET', '/geraete')).orte.flatMap(o => o.geraete.flatMap(g => g.funktionen))
    await api('PUT', '/ich/geraeteauswahl', { auswahl: geraete.map(x => ({ ausfuehrung_id: x.id, gewaehlt: true, geaendert_geraet: new Date().toISOString() })) })
    await page.goto(basis + '/#uebungen'); await page.waitForFunction(() => !!navigator.serviceWorker.controller)

    // 1. Latzug: alle Griffe, beide Figuren, Text der Installation
    let [f] = await ansicht(LATZUG, 'latzug_maennlich')
    const kurz = (l) => JSON.stringify(l.map(p => [p.nr, p.atmung])), installation = (await api('GET', '/katalog/uebungen/' + LATZUG)).uebung.phasen, vorgabe = (await anzeige(f)).vorgabe.phasen
    pruefe('Die App gibt der Ansicht den Text der Installation mit', kurz(vorgabe) === kurz(installation), [vorgabe, installation])
    for (const figur of ['maennlich', 'weiblich']) {
      if (figur === 'weiblich') await menue(f, '[data-figur=weiblich]')
      for (const [griff, szene] of [['mittel', 'latzug'], ['eng', 'latzug_eng'], ['neutral', 'latzug_neutral']]) {
        await f.click(`[data-griff=${griff}]`)
        await zeitreihe(f, await bereit(f, szene + '_' + figur))
      }
    }
    await stelle(f, 1000); await bild('latzug')

    // 2. Griffwechsel mitten in der Rückführung: Die Zeit bleibt, der Hinweis bleibt richtig
    await stelle(f, 3300); await f.click('[data-griff=eng]'); await bereit(f, 'latzug_eng_weiblich')
    const g = await anzeige(f)
    pruefe('Griffwechsel in der Rückführung: Zeit und Hinweis bleiben', Math.abs(g.zeit - 3.3) < 0.01 && /Rückführung/.test(g.text), [g.zeit, g.text])

    // 3. Abschaltbar
    await menue(f, '#atemschalter'); const weg = !(await anzeige(f)).sichtbar
    await menue(f, '#atemschalter')
    pruefe('Atemhinweis lässt sich ausschalten und wieder zeigen', weg && (await anzeige(f)).sichtbar, weg)

    // 4. Beispiel einer Grundübung: Armheben in der Schulterblattebene zeigt die Animation vom Seitheben im Stand mit deren Phasen
    let erst
    ;[f, erst] = await ansicht(BEISPIEL, 'kh_seitheben_', QUELLE)
    pruefe('Beispiel nennt, woher die Atmung stammt', /Seitheben im Stand mit Kurzhanteln/.test((await anzeige(f)).quelle), (await anzeige(f)).quelle)
    await zeitreihe(f, erst + ' als Beispiel')
    const andere = erst.endsWith('_weiblich') ? 'maennlich' : 'weiblich'
    await menue(f, `[data-figur=${andere}]`); await zeitreihe(f, await bereit(f, 'kh_seitheben_' + andere) + ' als Beispiel')
    /** Text der Seite an die Ansicht geben und die Anzeige bei 1 s lesen, sobald die Nachricht verarbeitet ist. */
    const mitText = async (phasen, katalog = QUELLE) => {
      await page.evaluate(([k, p]) => document.querySelector('iframe').contentWindow.postMessage({ art: 'ks-atmung', katalog: k, phasen: p }, location.origin), [katalog, phasen])
      await f.evaluate(() => new Promise(r => { const h = (e) => { if (e.data === 'durch') { removeEventListener('message', h); r() } }; addEventListener('message', h); postMessage('durch', location.origin) }))
      await stelle(f, 1000)
      const s = await anzeige(f)
      return s.art + ' · ' + s.text
    }
    const angepasst = (await anzeige(f)).atmung.phasen.map(p => ({ nr: p.nr, phase: p.phase, atmung: p.nr === 2 ? 'Atme hier angepasst aus' : p.atmung }))
    const mit = await mitText(angepasst); await bild('beispiel')
    pruefe('Angepasster Text der Installation gilt', mit === 'Ausatmen · Anheben · Atme hier angepasst aus', mit)
    const fremd = await mitText([{ nr: 2, phase: 'Anheben', atmung: 'Falscher Text' }], 'UEB-000999')
    pruefe('Text zu einer anderen Kennung gilt nicht', fremd === mit, fremd)
    const verschoben = await mitText([{ nr: 1, phase: 'Neu eingefügt', atmung: 'Atme aus' }, ...angepasst.map(p => ({ ...p, nr: p.nr + 1 }))])
    pruefe('Text mit anderen Phasen gilt nicht, es bleibt der mitgelieferte', verschoben === 'Ausatmen · Anheben · Ausatmen, ohne zu pressen', verschoben)

    // 4b. Übungen mit eigener Animation: vier Phasen mit eigenen Zeiten am Gerät, und eine, die nur einen Teil des Ablaufs zeigt
    for (const [id, modell, name] of [['UEB-000790', 'p2_schiene_744_', 'Geführtes Kreuzheben mit fast gestreckten Beinen'], ['UEB-001202-A02', 'sw_955_', 'Hüftkreisen im Stand mit Sprossengriff']]) {
      ;[f] = await ansicht(id, modell); await zeitreihe(f, name)
    }

    // 5. Ohne Netz: Beide Übungen in einer Einheit; Anleitungen und Animationen kommen dabei von selbst aufs Gerät
    for (const id of [LATZUG, BEISPIEL]) {
      await page.goto(basis + '/#uebung/' + id); await page.waitForSelector(`[data-uebung-seite="${id}"]`); await page.click('[data-trainieren]')
      await page.waitForFunction(() => document.querySelector('dialog[open] [data-ja]') || location.hash.startsWith('#einheit/'))
      if (await page.locator('dialog[open] [data-ja]').count()) await page.click('dialog[open] [data-ja]')
      await page.waitForFunction(() => location.hash.startsWith('#einheit/'))
    }
    /** Was fehlt noch: Textblöcke (auch der Ausführung, deren Atmung gezeigt wird) und Dateien der Ansicht. */
    const fehlt = () => page.evaluate(async ids => {
      const ix = await (await fetch('/api/v1/offline')).json(), u = await (await fetch(ix.katalog.uebersicht)).json(), je = new Map(u.uebungen.map(x => [x.id, x])), l = ids.map(id => je.get(id))
      const urls = [...new Set([...[...l, ...l.map(x => je.get(x.animation.atmung))].map(x => '/api/v1/offline/katalog/' + u.bloecke[x.block]), ...ix.dreid.kern, ...l.flatMap(x => ix.dreid.animationen[x.animation.id])])]
      const da = await Promise.all(urls.map(x => caches.match(x)))
      return urls.filter((_, i) => !da[i])
    }, [LATZUG, BEISPIEL])
    const bis = Date.now() + 300000; let rest
    while ((rest = await fehlt()).length && Date.now() < bis) await page.waitForTimeout(500)
    pruefe('Die laufende Einheit holt Anleitungen und Animationen von selbst', !rest.length, rest.slice(0, 5))
    await ctx.setOffline(true); ohneNetz = true
    await page.reload(); await page.waitForSelector('header .stand')
    for (const [id, modell, quelle] of [[LATZUG, 'latzug_', LATZUG], [BEISPIEL, 'kh_seitheben_', QUELLE]]) {
      let m
      ;[f, m] = await ansicht(id, modell, quelle)
      await zeitreihe(f, m + ' ohne Netz')
      await bild('ohne-netz-' + id)
    }
    await ctx.setOffline(false)
    pruefe('Genug Zeitpunkte verglichen', erg.proben > 300, erg.proben)
  } catch (e) {
    erg.fehler.push('Abbruch: ' + (e.stack || String(e)).slice(0, 900)); bildLaeuft = true
    await page.screenshot({ path: `${aus}/abbruch.png`, timeout: 10000 }).catch(() => {})
  }
  await browser.close()
  fs.writeFileSync(path.join(aus, 'atmungtest.json'), JSON.stringify(erg, null, 1))
  const ab = erg.pruefungen.filter(p => !p.ok).length
  console.log('Prüfungen', erg.pruefungen.length, 'Zeitpunkte', erg.proben, 'Abweichungen', ab, 'Fehler', erg.fehler.length, erg.fehler.join('\n'))
  process.exit(ab || erg.fehler.length ? 1 : 0)
})()
