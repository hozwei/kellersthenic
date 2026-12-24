// Browserprüfung eines Updates, das Übungen streicht: Mit der alten Fassung trainiert, vorgemerkt und geplant, dann wechselt der Server auf die
// neue. Danach darf keine gestrichene Übung mehr auffindbar sein (Liste, Suche, Direktlink, Favoriten, zuletzt, Auswahl, eigene Einheiten,
// Ziele, Unterziele, Abstände, Coach, ohne Netz), der aufgezeichnete Verlauf bleibt.
// Aufruf: [ENGINE=webkit] node gestrichentest.cjs <Ordner alte Fassung> <Ordner neue Fassung> <ergebnis.json>
//   Beide Ordner mit npm ci und node web/bau.mjs. Startet die Server selbst (PORT, KS_DB_HOST, KS_DB_PORT, KS_DB_BENUTZER) auf der leeren
//   Datenbank KS_DB_NAME. Gestrichen ist, was im Katalog der alten Fassung in der Auswahl steht und in dem der neuen auf „Ausgeschlossen“.
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path')
const { huelle } = require('./zweiter-faktor.cjs')
const [alt, neu, ausgabe] = process.argv.slice(2), engine = process.env.ENGINE || 'webkit', PORT = Number(process.env.PORT || 18420), basis = `http://127.0.0.1:${PORT}`
const erg = { engine, pruefungen: [], fehler: [], konsole: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'OK  ' : 'FEHL', name, ok || wert === undefined ? '' : JSON.stringify(wert)?.slice(0, 600)) }
const katalog = (o) => JSON.parse(fs.readFileSync(path.join(o, 'katalog/Katalog.json'), 'utf8')), uuid = () => crypto.randomUUID()
const K0 = new Map(katalog(alt).map(e => [e.id, e])), K1 = katalog(neu), alleWeg = new Set(K1.filter(e => e.ordnung.liste === 'Ausgeschlossen').map(e => e.id)), WEG = [...alleWeg].filter(id => K0.get(id)?.ordnung.liste === 'Auswahl')
const sauber = { ...process.env }; for (const k of Object.keys(sauber)) if (/^(LD_LIB|GST_|LIBGL|GBM|__EGL)/.test(k)) delete sauber[k]
const start = async (ordner) => {
  const ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-weg-')), log = fs.openSync(ausgabe.replace(/\.json$/, '-server.log'), 'a')
  const p = spawn('node', ['server/start.js'], { cwd: ordner, stdio: ['ignore', log, 'inherit'], env: { ...sauber, KS_URL: basis, KS_PORT: String(PORT), KS_DB_HOST: process.env.KS_DB_HOST || '127.0.0.1', KS_DB_PORT: process.env.KS_DB_PORT || '54318',
    KS_DB_NAME: process.env.KS_DB_NAME || 'ks_ui_gestrichen', KS_DB_BENUTZER: process.env.KS_DB_BENUTZER || 'postgres', KS_ADMIN_NAME: 'chef', KS_ADMIN_PASSWORT: 'Start-Passwort-1', KS_KATALOG_ORDNER: path.join(ordner, 'katalog'),
    KS_MODELLE_ORDNER: process.env.KS_MODELLE || '', KS_SICHERUNG_ORDNER: ablage, KS_PG_BIN: process.env.KS_PG_BIN || '', ...(process.env.KS_LD ? { LD_LIBRARY_PATH: process.env.KS_LD } : {}) } })
  for (let i = 0; i < 120; i++) { try { if ((await fetch(basis + '/api/v1/gesundheit')).ok) return p } catch {} await new Promise(r => setTimeout(r, 1000)) }
  throw Error('Server startet nicht')
}
const stop = (p) => new Promise(r => { p.on('exit', r); p.kill() })

;(async () => {
  let srv = await start(alt), nr = 0
  const browser = await pw[engine].launch(engine === 'chromium' && process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.SKALA || 1), isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'light' }), page = await ctx.newPage()
  page.setDefaultTimeout(20000); page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
  let foto = false // Das Bild legt selbst einen Stil an, den die CSP der App ablehnt
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' && !(foto && /Content.Security.Policy/i.test(t)) && !/Failed to load resource|network connection|offline|Service Worker|due to access control/i.test(t)) erg.konsole.push(t.slice(0, 200)) })
  const bild = async (name) => { foto = true; await page.screenshot({ path: ausgabe.replace(/\.json$/, `-${String(++nr).padStart(2, '0')}-${name}.png`) }); await page.waitForTimeout(100); foto = false }
  const api = huelle(async (methode, pfad, daten) => { const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten }); if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`); return r.status() === 204 ? null : r.json() })
  const seite = async (h) => { await page.evaluate((x) => { location.hash = x }, '#' + h); await page.waitForTimeout(150); await page.locator('h1').first().waitFor({ state: 'attached' }); await page.waitForTimeout(450) }
  const kopf = async () => (await page.locator('.buehne h1').first().innerText()).replace(/\s+/g, ' ').trim()
  /** Kennungen gestrichener Übungen (Verweise, data-Attribute) und rohe Lücken im sichtbaren Text. */
  const reste = () => page.evaluate((weg) => { const h = document.body.innerHTML, text = document.body.innerText; return { ids: [...new Set(h.match(/UEB-\d{6}(-A\d+)?/g) || [])].filter(x => weg.includes(x)), roh: (text.match(/UEB-\d{6}(-A\d+)?|undefined|\bnull\b|\[object/g) || []).slice(0, 5) } }, [...alleWeg])
  const leer = async (name) => { const r = await reste(); pruefe(name + ': keine gestrichene, keine Lücke im Text', !r.ids.length && !r.roh.length, r) }
  const zu = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(400) }
  try {
    pruefe('Es gibt neu gestrichene Übungen', WEG.length > 0, WEG.length); console.log(`     ${WEG.length} neu gestrichen, ${alleWeg.size} insgesamt`)
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' }); await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const ich = await api('GET', '/ich'), name = (id) => K0.get(id).name, iso = (tage, min = 0) => new Date(Date.now() - tage * 864e5 + min * 6e4).toISOString()
    // Bestand mit der alten Fassung: drei gestrichene Übungen trainiert (eine zweimal zu schwer), Favorit, Notiz, ausgeblendet, eigener Abstand,
    // Zielübung, aktives Unterziel und zwei eigene Einheiten
    const [A, B, C] = [WEG[0], WEG[Math.floor(WEG.length / 2)], WEG.at(-1)], BLEIBT = 'UEB-000003', ziel = uuid(), uz = uuid(), vorlage = uuid(), nurWeg = uuid()
    const zustand = (schluessel, daten) => ({ tabelle: 'coach_zustand', id: uuid(), daten: { schluessel, daten } })
    const einheiten = [9, 6, 3].flatMap((tage, i) => {
      const e = uuid()
      return [{ tabelle: 'einheit', id: e, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: 'Einheit ' + (i + 1), ort_id: null, begonnen_am: iso(tage), beendet_am: iso(tage, 30), regelversion: null, katalogstand: '1.42', notiz: null } },
        ...[A, B, C, BLEIBT].flatMap((id, j) => { const eu = uuid(); return [
          { tabelle: 'einheit_uebung', id: eu, daten: { einheit_id: e, reihenfolge: j, uebung_quelle: 'katalog', uebung_id: id, uebung_version: null, name: name(id), soll: { stufe: i ? 'regulaer' : 'leicht', saetze: 1, wiederholungen: 8 }, notiz: null, heute: {} } },
          { tabelle: 'satz', id: uuid(), daten: { einheit_uebung_id: eu, nr: 1, seite: null, wiederholungen: 6 + i, last_kg: null, dauer_s: null, strecke_m: null, erledigt_am: iso(tage, 5 + j) } },
          { tabelle: 'rueckmeldung', id: eu, daten: { wert: id === B && i ? 'zu_schwer' : 'erledigt', notiz: null } }] })]
    })
    const block = (id) => ({ art: 'uebung', uebung_id: id, uebung_quelle: 'katalog', name: name(id), soll: { saetze: 2, wiederholungen: 8 } }), eigene = (n, bloecke) => ({ name: n, art: 'einheit', ort_id: null, bloecke, entwurf: false, notiz: null, fassung: 1, ziel_id: null })
    const r = await api('POST', '/abgleich', { seit: 0, aenderungen: [
      { tabelle: 'profil', id: ich.id, daten: { geburtsjahr: 1990, groesse_cm: null, erfahrung: 'etwas', bouldern: false, einschraenkungen: [], beschwerden: [], auflagen: ['A-ABLAGE', 'A-VORSTUFE'], notiz: null } },
      { tabelle: 'ziel', id: ziel, daten: { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null, uebung_id: A } },
      { tabelle: 'unterziel', id: uz, daten: { uebung_id: C, name: name(C), wiederholungen: 5, dauer_s: null, last_kg: null, rang: 1, aktiviert_am: iso(1), geschafft_am: null, koennen: {} } },
      ...einheiten, zustand('favorit:' + A, { ab: iso(2) }), zustand('favorit:' + BLEIBT, { ab: iso(2) }), zustand('notiz:' + A, { text: 'Ablage hoch stellen', ab: iso(2) }), zustand('ausblenden:' + B, { aus: true }),
      zustand('abstand:' + C, { angenommen: true, vorbelastung: 'training', grenze_h: 72 }),
      { tabelle: 'vorlage', id: vorlage, daten: eigene('Meine Gemischte', [block(A), block(BLEIBT)]) }, { tabelle: 'vorlage', id: nurWeg, daten: eigene('Nur Gestrichenes', [block(C)]) }] })
    pruefe('Bestand angelegt', r.ergebnisse.every(x => x.status === 'ok'), r.ergebnisse.filter(x => x.status !== 'ok'))
    const geraete = (await api('GET', '/geraete')).orte.flatMap(o => o.geraete).flatMap(g => g.funktionen)
    await api('PUT', '/ich/geraeteauswahl', { auswahl: geraete.map(f => ({ ausfuehrung_id: f.id, gewaehlt: true, geaendert_geraet: new Date().toISOString() })) })
    await page.goto(basis + '/#uebungen'); await page.evaluate(() => navigator.serviceWorker.ready); await page.locator('.uebung-zeile').first().waitFor(); await page.waitForTimeout(2500)
    await seite('uebung/' + A); await page.waitForTimeout(800); pruefe('Vorher: Die Übung ist da (Gegenprobe)', (await kopf()).includes(name(A).slice(0, 10)), await kopf())
    await seite('ziele/u-' + uz); await page.waitForTimeout(1500); pruefe('Vorher: Weg zum Unterziel (Gegenprobe)', await page.locator('[data-schritt]').count() > 0)

    // Update: derselbe Bestand, neue Fassung; die App wird wieder geöffnet
    await stop(srv); srv = await start(neu)
    await page.goto('about:blank'); await page.goto(basis + '/#start'); await page.waitForTimeout(6000); await page.reload(); await page.waitForTimeout(5000)
    const stand = await api('GET', '/katalog/stand'); pruefe('Neuer Katalog eingelesen', stand.im_image === K1.length - alleWeg.size && stand.konflikte === 0, stand)
    const abrufbar = []; for (const id of alleWeg) if ((await ctx.request.get(basis + '/api/v1/katalog/uebungen/' + id)).status() !== 404) abrufbar.push(id)
    pruefe(`Server: alle ${alleWeg.size} gestrichenen nicht mehr abrufbar`, !abrufbar.length, abrufbar)
    const ganze = (await api('GET', '/katalog/uebungen?status=alle')).uebungen; pruefe('Server: keine in der ganzen Liste', !ganze.some(x => alleWeg.has(x.id)), ganze.length)

    const uebungen = async (wo) => {
      await seite('uebungen'); await page.locator('.uebung-zeile').first().waitFor()
      const gefunden = []
      for (const id of WEG) {
        await page.fill('.sucher input', name(id)); await page.waitForTimeout(150)
        const mehr = page.locator('[data-ohne-geraete]'); if (await mehr.count()) { await mehr.click(); await page.waitForTimeout(150) } // auch ohne die eigenen Geräte
        if ((await reste()).ids.length) gefunden.push(id)
      }
      pruefe(`${wo}: Suche nach jedem der ${WEG.length} Namen findet keine gestrichene`, !gefunden.length, gefunden); await page.fill('.sucher input', '')
      for (const l of ['favoriten', 'zuletzt']) {
        await page.locator(`label:has(input[name=liste][value=${l}])`).click(); await page.waitForTimeout(500)
        await leer(`${wo}, ${l}`); const n = await page.locator('.uebung-zeile').count(); pruefe(`${wo}: ${l} zeigt nur die bleibende`, n === 1, n)
      }
      await bild(wo.replace(/\W+/g, '-').toLowerCase() + '-zuletzt'); await page.locator('label:has(input[name=liste][value=alle])').click()
    }
    await uebungen('Mit Netz')
    const da = []; for (const id of WEG) { await seite('uebung/' + id); if (!/gibt es nicht mehr/.test(await kopf())) da.push(id) }
    pruefe(`Direktlink zu jeder der ${WEG.length}: „Diese Übung gibt es nicht mehr“`, !da.length, da); await bild('direktlink')

    // Ziele und Unterziele
    await seite('ziele'); await page.locator('[data-unterziel-aktiv]').waitFor(); await page.waitForTimeout(1500); await leer('Meine Ziele')
    const aktiv = await page.locator('[data-unterziel-aktiv]').innerText(); pruefe('Aktives Unterziel sagt, dass es die Übung nicht mehr gibt', /gibt es im Katalog nicht mehr/.test(aktiv), aktiv); await bild('ziele')
    await seite('ziele/u-' + uz); await page.waitForTimeout(1200); await leer('Seite des Unterziels'); pruefe('Unterziel: kein Weg mehr, Entfernen geht', await page.locator('[data-schritt]').count() === 0 && await page.locator('[data-entfernen]').count() === 1); await bild('unterziel')
    await seite('ziele/' + ziel); await page.locator('[data-weg-entfallen]').waitFor(); await leer('Seite der Zielübung'); pruefe('Zielübung: nur noch entfernen', await page.locator('[data-weg-umziehen]').count() === 0 && await page.locator('[data-weg-entfernen]').count() === 1); await bild('zieluebung')
    await seite('ziele/neu'); await page.fill('.sucher input', 'muscle'); await page.waitForTimeout(500); await leer('Neues Unterziel, Suche'); await bild('unterziel-neu')
    await seite('ziele/abstaende'); await page.waitForTimeout(800); pruefe('Eigene Abstände: Seite steht', await page.locator('.buehne h1').count() === 1); await leer('Eigene Abstände')
    if (await page.locator('[data-abstand-neu]').count()) { await page.click('[data-abstand-neu]'); await page.waitForTimeout(400); await leer('Neuer Abstand, Auswahl'); await zu() }
    for (const [h, n] of [['ziele/zurueckgestellt', 'Zurückgestellte'], ['ausgeblendet', 'Ausgeblendete'], ['mehr', 'Mehr'], ['hangboard', 'Hangboard']]) { await seite(h); await leer(n) }

    // Eigene Einheiten und die Auswahl einer Übung
    await seite('training'); await page.waitForTimeout(800); pruefe('Training: Die eigene Einheit sagt, was fehlt', /nicht mehr im Katalog/.test(await page.locator('body').innerText())); await bild('training')
    await seite(`vorlage/${vorlage}/starten`); await page.locator('[data-pruefung=PRUEFUNG]').waitFor(); await leer('Eigene Einheit starten')
    const starten = await page.locator('[data-starten]').innerText(); pruefe('Der Block ist gesperrt, die andere Übung startet', await page.locator('[data-status=gesperrt]').count() === 1 && await page.locator('[data-starten][aria-disabled=true]').count() === 0, starten); await bild('vorlage')
    await seite(`vorlage/${nurWeg}/starten`); await page.locator('[data-pruefung=PRUEFUNG]').waitFor(); pruefe('Nur Gestrichenes: startet nicht', await page.locator('[data-starten][aria-disabled=true]').count() === 1)
    await seite('vorlage/' + vorlage); await page.waitForTimeout(600); const zeile = await page.locator('[data-block="0"]').innerText(); pruefe('Editor warnt am Block', /nicht mehr im Katalog/.test(zeile), zeile)
    await page.click('[data-dazu]'); await page.locator('.blatt[open] input[type=search]').waitFor(); const da2 = []
    for (const id of [A, B, C]) { await page.fill('.blatt[open] input[type=search]', name(id)); await page.waitForTimeout(250); da2.push(...await page.locator('[data-waehlen]').evaluateAll(l => l.map(x => x.dataset.waehlen))) }
    pruefe('Übung wählen: keine gestrichene', !da2.some(x => alleWeg.has(x)), da2); await zu()

    // Coach: Vorschlag ohne gestrichene. Verlauf: alles noch da
    await seite('start'); await page.locator('label:has(input[name=zeit][value="45"])').click(); await page.click('[data-vorschlagen]'); await page.locator('[data-vorschlag]').waitFor(); await leer('Vorschlag des Coachs'); await bild('vorschlag')
    const d = await api('GET', `/benutzer/${ich.id}/daten`)
    pruefe('Verlauf: alle Einheiten, Übungen und Sätze sind noch da', d.einheit.length === 3 && d.einheit_uebung.length === 12 && d.satz.length === 12 && d.einheit_uebung.filter(x => x.daten.uebung_id === A && x.daten.name === name(A)).length === 3, [d.einheit.length, d.einheit_uebung.length, d.satz.length])
    await seite('einheit/' + d.einheit[0].id); await page.waitForTimeout(800); pruefe('Vergangene Einheit nennt die Übung', (await page.locator('body').innerText()).includes(name(A))); await bild('einheit')
    await seite('fortschritt'); await page.waitForTimeout(1200); const luecken = (await reste()).roh, links = await page.locator('a[href^="#uebung/"]').evaluateAll(l => l.map(a => a.hash.slice(8)))
    pruefe('Fortschritt: keine Lücke im Text, kein Verweis auf eine gestrichene', !luecken.length && !links.some(x => alleWeg.has(x)), [luecken, links]); await bild('fortschritt')

    // Ohne Netz: dieselbe Prüfung mit dem Stand auf dem Gerät
    await ctx.setOffline(true); await uebungen('Ohne Netz')
    await seite('uebung/' + A); await page.waitForTimeout(800); pruefe('Ohne Netz: Der Direktlink zeigt keine Übung', !(await page.locator('body').innerText()).includes(name(A)), await kopf()); await ctx.setOffline(false)
  } catch (e) { erg.fehler.push('Abbruch: ' + String(e.stack || e).slice(0, 900)); console.log('ABBRUCH', e.message); await bild('abbruch').catch(() => {}) }
  await browser.close(); await stop(srv)
  pruefe('Keine Fehler auf der Seite', !erg.fehler.length, erg.fehler); pruefe('Keine Fehler in der Konsole', !erg.konsole.length, erg.konsole)
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1)); const f = erg.pruefungen.filter(p => !p.ok).length
  console.log(`${erg.pruefungen.length} Prüfungen, ${f} Abweichungen`); process.exit(f ? 1 : 0)
})().catch(e => { console.log(e); process.exit(1) })
