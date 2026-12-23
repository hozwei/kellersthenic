// Browserprüfung der Unterziele: anlegen mit dem Satz (Vorgabe, Suche, Zahl, Gewicht), Reihenfolge und höchstens zehn, eines aktiv, der Berg mit
// Strängen, „Kann ich schon“, fehlende Bestätigung, Block und Neuplanung unter „Heute“, Prüfung nach der Einheit mit Abhaken, das nächste wird
// von selbst aktiv, Rückgängig, zweites Gerät, ohne Netz, Zielübung eines alten Ziels als Unterziel.
// Aufruf: [ENGINE=webkit] node unterzieltest.cjs http://127.0.0.1:18080 <ergebnis.json oder Ordner>   (frischer Server, echter Katalog)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const { huelle } = require('./zweiter-faktor.cjs')
const path = require('path'), fs = require('fs')
const engine = process.env.ENGINE || 'chromium', [basis, ziel = '.'] = process.argv.slice(2)
const ausgabe = ziel.endsWith('.json') ? ziel : path.join(ziel, 'unterzieltest.json')
const erg = { engine, pruefungen: [], csp: [], fehler: [], konsole: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok: !!ok, wert }); console.log(ok ? 'OK  ' : 'FEHL', name, ok || wert === undefined ? '' : JSON.stringify(wert)) }
const FLAGGE = 'UEB-001033-A01', KLIMMZUG = 'UEB-000043', uuid = () => crypto.randomUUID()
const utc = new Date().getUTCHours(), ZONE = utc >= 3 && utc < 21 ? 'Europe/Berlin' : 'Asia/Tokyo'

;(async () => {
  const browser = await pw[engine].launch(engine === 'chromium' && process.env.GPU ? { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] } : {})
  const fenster = async (mehr = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.SKALA || 1), isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: ZONE, colorScheme: 'light', ...mehr })
    const page = await ctx.newPage(); page.setDefaultTimeout(20000)
    page.on('console', m => { const t = m.text(); if (/Content.Security.Policy|Refused to/i.test(t)) { if (!foto) erg.csp.push(t.slice(0, 300)) } else if (m.type() === 'error' && !/Failed to load resource|network connection|offline/i.test(t)) erg.konsole.push(t.slice(0, 200)) })
    page.on('pageerror', e => erg.fehler.push(String(e).slice(0, 300)))
    return { ctx, page }
  }
  let foto = false, nr = 0
  const { ctx, page } = await fenster()
  const bild = async (name, p = page) => { foto = true; await p.screenshot({ path: ausgabe.replace(/\.json$/, `-${String(++nr).padStart(2, '0')}-${name}.png`) }); foto = false }
  const api = huelle(async (methode, pfad, daten) => { const r = await ctx.request.fetch(basis + '/api/v1' + pfad, { method: methode, headers: { origin: basis, 'content-type': 'application/json' }, data: daten }); if (!r.ok()) throw Error(`${methode} ${pfad}: ${r.status()} ${await r.text()}`); return r.status() === 204 ? null : r.json() })
  const zu = (h, p = page) => p.evaluate((x) => { location.hash = x }, '#' + h), text = async (sel, p = page) => (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim()
  const meldung = (t) => page.locator('.streifen', { hasText: t }).first().waitFor()
  try {
    await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' }); await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Browser-Test-Passwort-9' })
    const ich = await api('GET', '/ich')
    const daten = () => api('GET', `/benutzer/${ich.id}/daten`)
    const server = async (gilt) => { for (let i = 0; ; i++) { const d = await daten(); if (gilt(d) || i > 100) return d; await page.waitForTimeout(200) } }
    const liste = (d) => d.unterziel.map(x => ({ id: x.id, ...x.daten })), aktiv = (d) => liste(d).filter(u => !u.geschafft_am && u.aktiviert_am).sort((a, b) => (a.aktiviert_am < b.aktiviert_am ? 1 : -1))[0]
    const jetzt = Date.now(), iso = (tage, min = 0) => new Date(jetzt - tage * 864e5 + min * 6e4).toISOString(), alt = uuid()
    // Ein älteres Ziel mit Zielübung, dazu Profil; alle Geräte sind ab Werk da
    await api('POST', '/abgleich', { seit: 0, aenderungen: [
      { tabelle: 'profil', id: ich.id, daten: { geburtsjahr: null, groesse_cm: null, erfahrung: 'etwas', bouldern: true, einschraenkungen: [], beschwerden: [], auflagen: [], notiz: null } },
      { tabelle: 'ziel', id: alt, daten: { art: 'bouldern', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null, uebung_id: 'UEB-000028' } }] })
    const geraete = (await api('GET', '/geraete')).orte.flatMap(o => o.geraete).flatMap(g => g.funktionen)
    await api('PUT', '/ich/geraeteauswahl', { auswahl: geraete.map(f => ({ ausfuehrung_id: f.id, gewaehlt: true, geaendert_geraet: new Date().toISOString() })) })
    await page.goto(basis + '/#ziele'); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(1500)

    // Anlegen: Vorgabe Klimmzug mit 10, ein Tipp
    await zu('ziele'); await page.click('[data-unterziel-neu]'); await page.locator('.satz-ziel').waitFor()
    pruefe('Vorgabe: 10 × Klimmzug am Stück', /^Ich will 10 × Klimmzug am Stück schaffen$/.test(await text('.satz-ziel')), await text('.satz-ziel'))
    pruefe('Bekannte Fertigkeiten stehen darunter', await page.locator('[data-waehlen]').count() >= 14, await page.locator('[data-waehlen]').count())
    await bild('anlegen')
    await page.locator('.stellwert button').first().click(); pruefe('Zahl stellen ändert den Satz', /9 × Klimmzug/.test(await text('.satz-ziel'))); await page.locator('.stellwert button').nth(1).click()
    await page.fill('input[type=search]', 'human flag'); await page.locator(`[data-waehlen="${FLAGGE}"]`).click()
    pruefe('Fertigkeit gesucht und angetippt', /^Ich will 5 s Human Flag je Seite halten$/.test(await text('.satz-ziel')), await text('.satz-ziel')); await bild('anlegen-fahne')
    await page.click('[data-unterziel-sichern]'); await meldung('„Human Flag“ ist jetzt dein Unterziel.')
    await page.locator('[data-unterziel-aktiv] .berg-route').nth(3).waitFor({ state: 'attached' })
    pruefe('Zurück auf „Meine Ziele“ mit dem Berg', await page.evaluate(() => location.hash) === '#ziele' && await page.locator('[data-unterziel-aktiv] .berg-route').count() === 4)
    let d = await server(x => x.unterziel?.length === 1); pruefe('Das erste ist gleich aktiv', aktiv(d)?.uebung_id === FLAGGE, liste(d))
    const flagge = liste(d)[0].id
    // Zweites (ruht) und eines mit Gewicht über die Suche
    await page.click('[data-unterziel-neu]'); await page.locator('.satz-ziel').waitFor(); await page.click('[data-unterziel-sichern]'); await meldung('„10 × Klimmzug“ ist dabei.')
    await page.click('[data-unterziel-neu]'); await page.fill('input[type=search]', 'bankdrücken kurzhantel'); await page.locator('[data-waehlen]').first().click()
    pruefe('Übung mit Gewicht: zwei Zahlen', await page.locator('.stellwert').count() === 2); await page.fill('input[name=gewicht]', '22,5'); await bild('anlegen-gewicht'); await page.click('[data-unterziel-sichern]')
    d = await server(x => x.unterziel?.length === 3); pruefe('Gewicht gespeichert, aktiv bleibt die Human Flag', liste(d).some(u => u.last_kg === 22.5) && aktiv(d).id === flagge, liste(d))
    await page.locator('[data-naechste-gipfel] [data-unterziel]').first().waitFor(); await page.waitForTimeout(400); await bild('liste')
    pruefe('Zwei ruhende in ihrer Reihenfolge', /10 × Klimmzug/.test(await text('[data-naechste-gipfel] [data-unterziel]')) && await page.locator('[data-naechste-gipfel] [data-unterziel]').count() === 2)
    const klimm = liste(d).find(u => u.uebung_id === KLIMMZUG).id

    // Weg: Stränge, „Kann ich schon“, gesperrtes Ziel, Quellen
    await zu('ziele/u-' + flagge); await page.locator('[data-schritt]').first().waitFor(); await bild('weg')
    pruefe('Weg: 0 von 11 Schritten, vier Stränge', /0 von 11 Schritten/.test(await text('.buehne h1')) && await page.locator('.umschalter label').count() === 4, await text('.buehne h1'))
    await page.locator('[data-schritt-id="UEB-000043"] [data-kann-ich]').click(); await page.locator('[data-doch-nicht]').waitFor()
    pruefe('Klimmzug abgehakt: der ganze Strang ist geschafft', /3 von 11/.test(await text('.buehne h1')) && await page.locator('[data-schritt=geschafft]').count() === 3, await text('.buehne h1'))
    pruefe('Abhaken steht als Zeile, solange der Weg noch offen ist', await page.locator('.daumen').count() === 0 && await page.locator('[data-abhaken]').count() === 1)
    await page.locator('.umschalter label', { hasText: 'Haltung' }).click()
    pruefe('Haltung beginnt später, das Ziel sagt offen, dass der Coach es nicht vorschlägt', /Der Coach schlägt es nicht vor/.test(await text('[data-strang=haltung]')) && /Beginnt, sobald/.test(await text('[data-strang=haltung]')), await text('[data-strang=haltung]')); await bild('weg-haltung')
    await page.locator('.umschalter label', { hasText: 'Rumpf' }).click(); await page.locator('[data-schritt-id="UEB-001183"] [data-kann-ich]').click()
    const frage = page.locator('[data-schritt-id="UEB-000228"] [data-weg-bestaetigen]'); await frage.waitFor(); await bild('weg-bestaetigen'); await frage.click(); await frage.waitFor({ state: 'detached' })
    pruefe('Bestätigung steht im Profil', (await server(x => x.profil[0].daten.auflagen.length)).profil[0].daten.auflagen.includes('A-VORSTUFE'))
    // Zehn im V-Stütz: Ob die Hände dabei am Boden waren, weiß nur die Person
    const e0 = uuid(), eu0 = uuid(); await api('POST', '/abgleich', { seit: 0, aenderungen: [
      { tabelle: 'einheit', id: e0, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: null, begonnen_am: iso(6), beendet_am: iso(6, 20), regelversion: null, katalogstand: null, notiz: null } },
      { tabelle: 'einheit_uebung', id: eu0, daten: { einheit_id: e0, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: 'UEB-000031', uebung_version: null, name: 'Military Press im V-Stütz', soll: { saetze: 1, wiederholungen: 8 }, notiz: null, heute: {} } },
      { tabelle: 'satz', id: uuid(), daten: { einheit_uebung_id: eu0, nr: 1, seite: null, wiederholungen: 10, last_kg: null, dauer_s: null, strecke_m: null, erledigt_am: iso(6, 5) } }, { tabelle: 'rueckmeldung', id: eu0, daten: { wert: 'erledigt', notiz: null } }] })
    await page.evaluate(() => dispatchEvent(new Event('online'))); await page.locator('.umschalter label', { hasText: 'Druck' }).click(); const v = page.locator('[data-schritt-id="UEB-000031"]')
    await v.locator('.nebenknopf[data-kann-ich]').waitFor(); pruefe('Marke erreicht: Die App fragt nach der Ausführung, statt selbst abzuhaken', /War es so: mit den Händen am Boden\?/.test(await v.innerText()) && await v.getAttribute('data-schritt') !== 'geschafft', await v.innerText())
    await v.scrollIntoViewIfNeeded(); await bild('weg-frage'); await v.locator('[data-kann-ich]').click(); await page.locator('[data-schritt-id="UEB-000031"][data-schritt=geschafft]').waitFor()
    await page.locator('summary', { hasText: 'Woher die Marken' }).click(); pruefe('Quellen mit Adresse', await page.locator('details a[href^="https://"]').count() >= 3)

    // Heute: ein Block fürs Unterziel; anderes aktivieren plant sofort neu
    await zu('start'); await page.locator('label:has(input[name=zeit][value="45"])').click(); await page.click('[data-vorschlagen]'); await page.locator('[data-vorschlag]').waitFor()
    pruefe('Vorschlag mit genau einem Block für die Human Flag', await page.locator('[data-unterziel-block]').count() === 1 && /^Human Flag ·/.test(await text('[data-unterziel-block]')), await page.locator('[data-unterziel-block]').allInnerTexts()); await page.locator('[data-unterziel-block]').scrollIntoViewIfNeeded(); await bild('vorschlag')
    await zu('ziele/u-' + klimm); await page.click('[data-aktivieren]'); await meldung('ist aktiv. Dein Vorschlag für heute ist neu geplant.')
    await zu('start'); await page.locator('[data-vorschlag]').waitFor(); pruefe('Der offene Vorschlag dient jetzt dem Klimmzug', /Klimmzug ·/.test(await text('[data-unterziel-block]')), await page.locator('[data-unterziel-block]').allInnerTexts())
    // Starten und mit elf Klimmzügen beenden: Die Übung kommt hier von Hand dazu, ihr Schritt wäre noch ein leichterer
    await page.click('[data-starten]'); await page.waitForURL(/#einheit\//); const einheit = (await page.evaluate(() => location.hash)).split('/')[1], eu = uuid()
    d = await server(x => x.einheit_uebung?.some(u => u.daten.einheit_id === einheit)); pruefe('Die Übung merkt sich ihr Unterziel', d.einheit_uebung.filter(u => u.daten.heute?.unterziel === klimm).length === 1, d.einheit_uebung.map(u => u.daten.heute))
    const e = d.einheit.find(x => x.id === einheit)
    await api('POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: 'einheit_uebung', id: eu, daten: { einheit_id: einheit, reihenfolge: 90, uebung_quelle: 'katalog', uebung_id: KLIMMZUG, uebung_version: null, name: 'Klimmzug', soll: { saetze: 1, wiederholungen: 10 }, notiz: null, heute: {} } },
      { tabelle: 'satz', id: uuid(), daten: { einheit_uebung_id: eu, nr: 1, seite: null, wiederholungen: 11, last_kg: null, dauer_s: null, strecke_m: null, erledigt_am: new Date().toISOString() } }, { tabelle: 'rueckmeldung', id: eu, daten: { wert: 'erledigt', notiz: null } },
      { tabelle: 'einheit', id: einheit, version_basis: e.version, daten: { ...e.daten, beendet_am: new Date(Date.now() + 1000).toISOString() } }] })
    await page.evaluate(() => dispatchEvent(new Event('online'))); await page.locator('[data-unterziel-erreicht]').waitFor()
    pruefe('Nach der Einheit: geschafft, Abhaken angeboten', /10 × Klimmzug: Du hast es geschafft!/.test(await text('[data-unterziel-erreicht]'))); await bild('einheit-geschafft')
    await page.click('[data-unterziel-erreicht] [data-geschafft]'); await meldung('Geschafft! Jetzt dran:')
    d = await server(x => liste(x).find(u => u.id === klimm)?.geschafft_am); const neu = aktiv(d); pruefe('Das nächste der Liste ist von selbst aktiv', neu && neu.id !== klimm && neu.last_kg === 22.5, liste(d))
    await page.locator('.streifen button').click(); d = await server(x => !liste(x).find(u => u.id === klimm)?.geschafft_am); pruefe('Rückgängig: wieder offen und aktiv', aktiv(d)?.id === klimm, liste(d))
    await page.click('[data-unterziel-erreicht] [data-geschafft]'); await server(x => liste(x).find(u => u.id === klimm)?.geschafft_am)
    await zu('ziele'); await page.locator('[data-geschaffte]').waitFor(); pruefe('Geschafftes mit Datum', /10 × Klimmzug am /.test(await text('[data-geschaffte]')), await text('[data-geschaffte]')); await page.locator('[data-geschaffte]').scrollIntoViewIfNeeded(); await bild('erreicht')

    // Ohne Netz aktivieren, inzwischen aktiviert ein anderes Gerät etwas anderes: Am Ende gilt auf beiden dasselbe
    await zu('ziele/u-' + flagge); await page.locator('[data-aktivieren]').waitFor(); await ctx.setOffline(true); await page.click('[data-aktivieren]'); await page.locator('[data-ruhen]').waitFor()
    d = await daten().catch(() => null) || d; await ctx.setOffline(false); await page.evaluate(() => dispatchEvent(new Event('online')))
    d = await server(x => aktiv(x)?.id === flagge); pruefe('Ohne Netz aktiviert, danach auf dem Server', aktiv(d)?.id === flagge)
    const anderes = liste(d).find(u => u.last_kg === 22.5), z = d.unterziel.find(x => x.id === anderes.id)
    await api('POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: 'unterziel', id: z.id, version_basis: z.version, daten: { ...z.daten, aktiviert_am: new Date(Date.now() + 2000).toISOString() } }] })
    await page.evaluate(() => dispatchEvent(new Event('online'))); await page.locator('[data-aktivieren]').waitFor(); pruefe('Das andere Gerät hat gewechselt: hier ruht die Human Flag', true)

    // Höchstens zehn offene
    d = await daten(); await api('POST', '/abgleich', { seit: 0, aenderungen: Array.from({ length: 10 - liste(d).filter(u => !u.geschafft_am).length }, (_, i) => ({ tabelle: 'unterziel', id: uuid(), daten: { uebung_id: 'UEB-000084', name: 'Pistole ' + (i + 1), wiederholungen: i + 2, dauer_s: null, last_kg: null, rang: 20 + i, aktiviert_am: null, geschafft_am: null, koennen: {} } })) })
    await zu('ziele/neu'); await page.evaluate(() => dispatchEvent(new Event('online'))); await page.locator('.daumen .meldung', { hasText: '10 offene Unterziele sind das Maximum' }).waitFor(); pruefe('Bei zehn offenen kommt keines dazu', await page.locator('[data-unterziel-sichern][aria-disabled=true]').count() === 1); await bild('voll')
    // Weiter nach vorn und entfernen
    await zu('ziele'); const letzte = page.locator('[data-naechste-gipfel] [data-unterziel]').last(), name = await letzte.innerText(); await letzte.click(); await page.click('[data-vor]'); await page.waitForTimeout(500)
    await page.click('[data-entfernen]'); await page.locator('dialog[open] [data-ja]').click(); await meldung('Unterziel entfernt.'); pruefe('Entfernt', !(await page.locator('[data-naechste-gipfel]').innerText()).includes(name.split('\n')[0]))
    // Die Zielübung eines alten Ziels bleibt und lässt sich als Unterziel weiterführen
    await page.locator(`[data-ziel="${alt}"]`).click(); await page.locator('dialog[open] [data-zieluebung]').click(); await page.locator('[data-weg-umziehen]').click(); await page.locator('[data-strang]').waitFor()
    d = await server(x => !x.ziel[0].daten.uebung_id); pruefe('Alte Zielübung ist jetzt ein Unterziel, das Ziel bleibt', d.ziel[0].daten.uebung_id === null && d.ziel[0].daten.aktiv && liste(d).some(u => u.uebung_id === 'UEB-000028'))

    // Prüfsatz einer Halteübung: Hinweis mit der Marke, und die Uhr läuft bis dorthin, nicht nur bis zur geplanten Zeit
    await zu('ziele/u-' + flagge); await page.locator('[data-aktivieren]').click(); await page.locator('[data-ruhen]').waitFor()
    const e1 = uuid(); await api('POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: 'einheit', id: e1, daten: { quelle: 'coach', vorlage_id: null, vorlage_version: null, name: 'Vorschlag', ort_id: null, begonnen_am: new Date().toISOString(), beendet_am: null, regelversion: null, katalogstand: null, notiz: null } },
      { tabelle: 'einheit_uebung', id: uuid(), daten: { einheit_id: e1, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: 'UEB-000228', uebung_version: null, name: 'Seitstütz', soll: { stufe: 'regulaer', saetze: 2, dauer_s: 15, pause_s: 60, seitenweise: true }, notiz: null, heute: { block: 0, unterziel: flagge, probe: { wert: 45, saetze: 1 } } } }] })
    await page.evaluate(() => dispatchEvent(new Event('online'))); await page.waitForTimeout(1500); await zu('einheit/' + e1); await page.locator('[data-aufgewaermt], [data-satz-start]').first().waitFor(); if (await page.locator('[data-aufgewaermt]').count()) await page.click('[data-aufgewaermt]')
    await page.locator('[data-probe]').waitFor(); pruefe('Prüfsatz: Hinweis mit der Marke und dem leichten Satz davor', /leichten Satz und versuche dann 45 s je Seite/.test(await text('[data-probe]')), await text('[data-probe]')); await bild('pruefsatz')
    await page.click('[data-satz-start]'); await page.locator('.buehne-uhr', { hasText: 'Bereit machen' }).waitFor(); await page.locator('.buehne-uhr', { hasText: 'Bereit machen' }).waitFor({ state: 'detached' }).catch(() => {}); await page.waitForTimeout(1200); const uhrText = await text('.buehne-uhr'), [, m, sek] = uhrText.match(/(\d):(\d\d)/) || []; pruefe('Die Uhr läuft bis zur Marke, nicht nur bis zur geplanten Zeit', Number(m) * 60 + Number(sek) > 15, uhrText); await bild('pruefsatz-uhr')

    // Am Rechner: Berg links, Schritte rechts
    const breit = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: Number(process.env.SKALA || 1), locale: 'de-DE', timezoneId: ZONE, storageState: await ctx.storageState() }), p2 = await breit.newPage()
    await p2.goto(basis + '/#ziele'); await p2.locator('[data-unterziel-aktiv]').waitFor(); await p2.waitForTimeout(1500); await bild('rechner-liste', p2); await zu('ziele/u-' + flagge, p2); await p2.locator('[data-schritt]').first().waitFor(); await p2.waitForTimeout(400); await bild('rechner-weg', p2); await zu('ziele/neu', p2); await p2.locator('.satz-ziel, .ansage').first().waitFor(); await p2.waitForTimeout(400); await bild('rechner-anlegen', p2); await zu('start', p2); await p2.locator('[data-woche]').waitFor(); await p2.waitForTimeout(600); await bild('rechner-heute', p2)
  } catch (e) { erg.fehler.push('Abbruch: ' + String(e?.stack || e).slice(0, 700)); await bild('abbruch').catch(() => {}) }
  await browser.close()
  const schlecht = erg.pruefungen.filter(p => !p.ok), ok = !schlecht.length && !erg.csp.length && !erg.fehler.length && !erg.konsole.length
  fs.writeFileSync(ausgabe, JSON.stringify({ ...erg, ok }, null, 1)); console.log(ok ? 'BESTANDEN' : 'ABWEICHUNGEN', JSON.stringify({ pruefungen: erg.pruefungen.length, schlecht: schlecht.map(p => p.name), csp: erg.csp, fehler: erg.fehler, konsole: erg.konsole }))
  process.exit(ok ? 0 : 1)
})()
