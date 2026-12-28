// Browserprüfung von Kontrast und Farben (21.12.2026, Befund aus dem Test: im Dunkelmodus Lila auf Lila ohne Kontrast). Hell und dunkel
// (prefers-color-scheme), Handy und Rechner: alle Hauptseiten, die Blätter mit Eingaben und jeder Zustand einer laufenden Einheit, nach
// WCAG 2.2: Text und Platzhalter gegen das, was wirklich dahinter gezeichnet ist, mindestens 4,5:1 (große Schrift 3:1; 1.4.3); Rand oder
// Fläche von Eingaben, Wahlfeldern, Nebenknöpfen, dazu Symbole und Pfeile mindestens 3:1 (1.4.11; der Hauptknopf ist an seinem Text erkennbar).
// Ausgenommen ist nur wirklich Gesperrtes (disabled); der Hauptknopf mit aria-disabled sagt, was fehlt, und muss lesbar sein. Gemessen wird
// am Bild ohne Text: So zählen Verläufe, die Landschaft und die linke Spalte am Rechner mit. Dazu: je Bereich eine eigene Farbe.
// Schreibt jede Seite in voller Länge als Bild.
// Aufruf: node kontrasttest.cjs http://127.0.0.1:18080 <ordner>/kontrasttest.json   (frischer Server mit dem ersten Admin
// chef / Start-Passwort-1; ohne Grafikkarte; ENGINE=webkit; NUR=handy oder rechner, FARBE=dark, SEITEN=ziele,termin, SKALA=2)
const pw = require(process.env.KS_PLAYWRIGHT || 'playwright')
const engine = process.env.ENGINE || 'chromium'
const { huelle } = require('./zweiter-faktor.cjs')
const fs = require('fs'), path = require('path')
const [basis, ziel = 'kontrast-erg'] = process.argv.slice(2)
const ausgabe = ziel.endsWith('.json') ? ziel : path.join(ziel, 'kontrasttest.json'), aus = path.dirname(ausgabe)
fs.mkdirSync(aus, { recursive: true })
const GR = { handy: [390, 844, true], rechner: [1440, 900, false] }
const erg = { engine, pruefungen: [], fehler: [] }
const pruefe = (name, ok, wert) => { erg.pruefungen.push({ name, ok, wert }); if (!ok) console.log('ABWEICHUNG', name, JSON.stringify(wert)) }
const id = () => crypto.randomUUID(), vor = (tage) => new Date(Date.now() - tage * 864e5).toISOString()

/** Im Fenster der App: sichtbare Texte, Ränder und Zeichen des obersten Blatts oder der Seite, mit Farbe und Lage. */
function sammeln() {
  const wurzel = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body, liste = []
  const da = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('.nur-vorleser, iframe') && !e.closest(':disabled')
  const deckung = (e) => { let d = 1; for (; e; e = e.parentElement) d *= +getComputedStyle(e).opacity; return d }
  /** Ganz im Fenster und von nichts verdeckt (Leiste unten, Verlauf über dem Hauptknopf). */
  const frei = (e, r) => {
    if (r.width <= 1 || r.height <= 1 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) return false
    const o = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !!o && (o.contains(e) || e.contains(o) || !!o.closest('label')?.contains(e))
  }
  const name = (e) => (e.getAttribute('aria-label') || e.textContent || e.name || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 40)
  const text = (e, farbe, rechtecke, was, d = 1) => {
    const s = getComputedStyle(e), gross = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700)
    for (const r of rechtecke) if (frei(e, r)) liste.push({ art: 'text', was, farbe, deckung: deckung(e) * d, soll: gross ? 3 : 4.5, lage: [r.left, r.top, r.width, r.height] })
  }
  const lauf = document.createTreeWalker(wurzel, NodeFilter.SHOW_TEXT), bereich = document.createRange()
  while (lauf.nextNode()) {
    const e = lauf.currentNode.parentElement
    if (!lauf.currentNode.data.trim() || !da(e)) continue
    bereich.selectNodeContents(lauf.currentNode)
    text(e, e.closest('svg') ? getComputedStyle(e).fill : getComputedStyle(e).color, bereich.getClientRects(), lauf.currentNode.data.trim().slice(0, 40))
  }
  for (const e of wurzel.querySelectorAll('input:not([type=checkbox], [type=radio]), select, textarea')) {
    if (!da(e)) continue
    const s = getComputedStyle(e), p = getComputedStyle(e, '::placeholder'), r = e.getBoundingClientRect(), innen = new DOMRect(r.left + 4, r.top + 4, r.width - 8, r.height - 8)
    if (e.value) text(e, s.color, [innen], 'Wert ' + e.value.slice(0, 30))
    // Die blasse Zahl im großen Zahlenfeld ist keine Angabe, sondern zeigt, dass noch keine da ist; der letzte Wert steht als Text darunter
    else if (e.placeholder && !e.closest('.stellwert')) text(e, p.color, [innen], 'Platzhalter ' + e.placeholder.slice(0, 30), +p.opacity)
  }
  // Im Suchfeld trägt die Hülle den Rand, im großen Zahlenfeld stehen Zahl und die Knöpfe darunter für sich
  const TEILE = '.woche button, .feld :is(input, select, textarea), .titel-eingabe input, .satz-feld input, .sucher, .schalter input, .umschalter, .schnellwahl span, .chips span, .zw-marke, .steller button, .nebenknopf, .antworten button, .antworten-klein button, .codetext, [aria-disabled=true]'
  for (const e of wurzel.querySelectorAll(TEILE + ', .halt-marke, .nr, .stufe-punkte i, .tm:not(.tm-bouldern, .tm-termin)')) {
    const s = getComputedStyle(e), r = e.getBoundingClientRect()
    if (!da(e) || !frei(e, r)) continue
    const seite = ['Top', 'Bottom'].find(x => parseFloat(s['border' + x + 'Width']) >= 1)
    liste.push({ art: 'rand', was: (e.className?.baseVal ?? e.className ?? e.tagName) + ' ' + name(e), farbe: seite ? s['border' + seite + 'Color'] : 'transparent', flaeche: s.backgroundColor, deckung: deckung(e), soll: 3, lage: [r.left, r.top, r.width, r.height] })
  }
  for (const e of wurzel.querySelectorAll('.symbol')) {
    const s = getComputedStyle(e), r = e.getBoundingClientRect() // durchsichtig ist das Häkchen einer nicht gewählten Zeile
    if (da(e) && frei(e, r) && !/, 0\)$/.test(s.stroke)) liste.push({ art: 'zeichen', was: 'Symbol in ' + name(e.closest('button, a, li, label, p') || e.parentElement), farbe: s.stroke, deckung: deckung(e), soll: 3, lage: [r.left, r.top, r.width, r.height] })
  }
  // Pfeile von Auswahlfeldern und Aufklappzeilen sind Hintergrundbilder: der Ausschnitt am rechten Ende
  for (const e of wurzel.querySelectorAll('.feld select, summary')) {
    const r = e.getBoundingClientRect(), rechts = r.right - (e.matches('select') ? 13 : 0)
    if (da(e) && frei(e, r)) liste.push({ art: 'pfeil', was: 'Pfeil ' + name(e), soll: 3, lage: [rechts - 20, r.top + r.height / 2 - 10, 20, 20] })
  }
  return liste
}
/** Im Hilfsfenster: je Eintrag das schlechteste Verhältnis seiner Farbe zu den Bildpunkten dahinter (Randpunkte bis 3 % zählen nicht, bei Symbolen im Kreis die Ecken). */
async function rechnen({ png, liste, skala }) {
  const bild = new Image(); bild.src = 'data:image/png;base64,' + png; await bild.decode()
  const flaeche = (b, h) => Object.assign(document.createElement('canvas'), { width: b, height: h }).getContext('2d', { willReadFrequently: true })
  const c = flaeche(bild.width, bild.height), eins = flaeche(1, 1), farben = new Map(); c.drawImage(bild, 0, 0)
  const lesen = (f) => { if (!farben.has(f)) { eins.clearRect(0, 0, 1, 1); eins.fillStyle = f; eins.fillRect(0, 0, 1, 1); farben.set(f, [...eins.getImageData(0, 0, 1, 1).data]) } return farben.get(f) }
  const lum = (p) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]) }
  const verhaeltnis = (f, deckung, grund) => { const o = lesen(f), a = o[3] / 255 * deckung, x = lum([0, 1, 2].map(i => o[i] * a + grund[i] * (1 - a))), y = lum(grund); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const punkte = (x, y, b, h) => { const l = Math.max(0, Math.round(x * skala)), o = Math.max(0, Math.round(y * skala)); return c.getImageData(l, o, Math.max(1, Math.min(bild.width - l, Math.round(b * skala))), Math.max(1, Math.min(bild.height - o, Math.round(h * skala)))).data }
  return liste.map(e => {
    const [x, y, b, h] = e.lage, zahl = new Map(), rgb = (k) => [k >> 16, k >> 8 & 255, k & 255]; let n = 0
    // Text, Symbol und Pfeil: die Fläche selbst; Rand: ein Streifen drei Punkte außerhalb
    for (const d of e.art !== 'rand' ? [punkte(x, y, b, h)] : [punkte(x, y - 3, b, 1), punkte(x, y + h + 2, b, 1), punkte(x - 3, y, 1, h), punkte(x + b + 2, y, 1, h)])
      for (let i = 0; i < d.length; i += 4) { const k = d[i] << 16 | d[i + 1] << 8 | d[i + 2]; zahl.set(k, (zahl.get(k) || 0) + 1); n++ }
    // Pfeil: die kräftigste Farbe des Bilds gegen die häufigste
    if (e.art === 'pfeil') { const g = lum(rgb([...zahl].sort((p, q) => q[1] - p[1])[0][0])); return { ...e, v: Math.round(Math.max(...[...zahl.keys()].map(k => { const f = lum(rgb(k)); return (Math.max(f, g) + 0.05) / (Math.min(f, g) + 0.05) })) * 100) / 100 } }
    const werte = [...zahl].map(([k, m]) => { const g = rgb(k); return [Math.max(verhaeltnis(e.farbe, e.deckung, g), e.flaeche ? verhaeltnis(e.flaeche, e.deckung, g) : 0), m] }).sort((p, q) => p[0] - q[0])
    let bis = 0
    return { was: e.was, art: e.art, soll: e.soll, v: Math.round(werte.find(([, m]) => (bis += m) >= n * (e.art === 'zeichen' ? 0.2 : 0.03))[0] * 100) / 100 }
  })
}

;(async () => {
  const browser = await pw[engine].launch(), c0 = await browser.newContext()
  const api = huelle(async (m, p, d) => { const r = await c0.request.fetch(basis + '/api/v1' + p, { method: m, headers: { origin: basis, 'content-type': 'application/json' }, data: d }); if (!r.ok()) throw Error(`${m} ${p}: ${r.status()} ${await r.text()}`); return r.status() === 204 ? null : r.json() })
  await api('POST', '/anmeldung', { name: 'chef', passwort: 'Start-Passwort-1' })
  await api('POST', '/ich/passwort', { alt: 'Start-Passwort-1', neu: 'Kontrast-Pruefung-4' })
  // Beispieldaten: Keller mit allen Geräten, Ziele, Termine, Körperwerte, ein Training, eine eigene Einheit mit kurzer Pause
  const ich = await api('GET', '/ich'), keller = (await api('POST', '/orte', { name: 'Keller', katalog_ort: 'keller', standardgeraete: true })).id
  const funktionen = (await api('GET', '/geraete')).orte.flatMap(o => o.geraete.flatMap(g => g.funktionen))
  await api('PUT', '/ich/geraeteauswahl', { auswahl: funktionen.map(f => ({ ausfuehrung_id: f.id, gewaehlt: true, geaendert_geraet: vor(0) })) })
  const aend = [], dazu = (tabelle, daten, zid = id()) => { aend.push({ tabelle, id: zid, daten, geaendert_geraet: vor(0) }); return zid }
  dazu('profil', { geburtsjahr: 1990, groesse_cm: 178, erfahrung: 'etwas', bouldern: true, einschraenkungen: ['waden'], beschwerden: [], auflagen: ['A-ANLEITUNG'], notiz: null, messwerte: ['gewicht', 'umfang'], hoehepunkte: {} }, ich.id)
  for (const [rang, art, text] of [[1, 'kraft', 'Länger an kleinen Leisten halten'], [2, 'beweglichkeit', null]]) dazu('ziel', { art, text, beobachtung: null, fokus: [], rang, aktiv: true, abschluss: null })
  for (const [tage, status, intensitaet] of [[-9, 'geplant', null], [6, 'stattgefunden', 'regulaer']]) dazu('sporttag', { art: 'bouldern', name: null, datum: vor(tage).slice(0, 10), beginn: null, ende: null, status, intensitaet, gemeldet_am: null, notiz: null, bereiche: [] })
  for (const [tage, wert] of [[40, 82.4], [20, 81.6], [5, 81]]) dazu('messwert', { art: 'gewicht', wert, einheit: 'kg', gemessen_am: vor(tage), notiz: null })
  const uebung = { uebung_quelle: 'katalog', uebung_id: 'UEB-000429', name: 'Frontheben im Sitz' }
  for (const [tage, wdh] of [[12, 8], [8, 9]]) {
    const e = dazu('einheit', { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: keller, begonnen_am: vor(tage), beendet_am: new Date(Date.parse(vor(tage)) + 18e5).toISOString(), regelversion: null, katalogstand: null, notiz: null })
    const u = dazu('einheit_uebung', { einheit_id: e, reihenfolge: 0, ...uebung, uebung_version: null, soll: { saetze: 1 }, notiz: null })
    dazu('satz', { einheit_uebung_id: u, nr: 1, seite: null, wiederholungen: wdh, last_kg: 6, dauer_s: null, strecke_m: null, erledigt_am: vor(tage) }); dazu('rueckmeldung', { wert: 'erledigt', notiz: null }, u)
  }
  const vorlage = dazu('vorlage', { name: 'Schultern kurz', art: 'einheit', ort_id: keller, entwurf: false, notiz: null, fassung: 1, ziel_id: null, bloecke: [{ art: 'uebung', ...uebung, soll: { saetze: 2, wiederholungen: 8, last_kg: 6, pause_s: 5 } }, { art: 'hinweis', text: 'Matte wegräumen' }] })
  const flagge = dazu('unterziel', { uebung_id: 'UEB-001033-A01', name: 'Human Flag', wiederholungen: null, dauer_s: 5, last_kg: null, rang: 1, aktiviert_am: vor(2), geschafft_am: null, koennen: { 'UEB-001330': vor(1) } })
  dazu('unterziel', { uebung_id: 'UEB-000043', name: 'Klimmzug', wiederholungen: 10, dauer_s: null, last_kg: null, rang: 2, aktiviert_am: null, geschafft_am: null, koennen: {} }); dazu('unterziel', { uebung_id: 'UEB-000084', name: 'Pistole', wiederholungen: 1, dauer_s: null, last_kg: null, rang: 3, aktiviert_am: null, geschafft_am: vor(6), koennen: {} })
  const nicht = (await api('POST', '/abgleich', { seit: 0, aenderungen: aend })).ergebnisse.filter(e => e.status !== 'ok')
  pruefe('Beispieldaten übernommen', !nicht.length, nicht)

  const zustand = await c0.storageState(), NUR = process.env.SEITEN?.split(','), skala = +(process.env.SKALA || 1)
  /** Name, Adresse, woran die Stelle zu erkennen ist (null: ein offenes Blatt) und was dafür angetippt wird. */
  const SEITEN = [
    ['start', 'start/neu', '[data-vorschlagen]'], ['anders', 'start/neu', null, '[data-anders]'], ['vorschlag', 'start/neu', '[data-starten]', '[data-vorschlagen]'], ['warum', 'start', null, '[data-warum]'],
    ['hangboard', 'hangboard', 'svg.board'],
    ['training', 'training', '[data-vorlage]'], ['nachtrag', 'training', null, '[data-nachtrag]'], ['vorlage', `vorlage/${vorlage}/starten`, '[data-pruefung=PRUEFUNG]'], ['block', 'vorlage/' + vorlage, null, '[data-block]'],
    ['uebungen', 'uebungen', '[data-uebung]'], ['filter', 'uebungen', null, '[data-filter]'], ['uebung', 'uebung/UEB-000429', '[data-uebung-seite]'],
    ['fortschritt', 'fortschritt', '[data-gewicht]'], ['verlauf', 'fortschritt', null, '.entwicklung [data-reihe]'], ['export', 'fortschritt', 'input[name=von]', '[data-export=pdf]', 'input[name=raum][value=eigener]'], ['jahr', 'fortschritt/jahr', '[data-kachel]'], ['koerper', 'fortschritt/koerper', '[data-reihe]'], ['messwert', 'fortschritt/koerper', 'input[name=messseite]', '.daumen [data-messwert-neu]', 'input[name=messart][value=umfang]'],
    ['mehr', 'mehr', '[data-abmelden]'], ['ziele', 'ziele', '[data-ziel]'], ['ziel', 'ziele', null, '[data-ziel-neu]'], ['unterziel-neu', 'ziele/neu', '[data-waehlen]'], ['unterziel-weg', 'ziele/u-' + flagge, '[data-schritt]'], ['unterziel-haltung', 'ziele/u-' + flagge, '[data-strang=haltung]', '.umschalter label:last-child input'], ['unterziel-wert', 'ziele/u-' + flagge, null, '[data-zielwert]'], ['sporttage', 'ziele/sporttage', '[data-termin]'], ['termin', 'ziele/sporttage', '[data-sport-bereich]', '[data-termin-neu]', 'input[name=art][value=andere]'], ['zeiten', 'ziele/zeiten', '[data-wunschtag]'], ['test', 'test', '.zeilenwahl'],
    ['profil', 'profil', '[data-profil-seite=da]'], ['schonen', 'profil', null, '[data-profil=schonen]'], ['geraete', 'geraete/' + keller, '[data-funktion]'], ['konto', 'konto', '[data-totp=ja]'], ['passwort', 'konto', null, '.posten button'],
    ['eigene', 'eigene/neu', '[data-thema]'], ['muskeln', 'eigene/neu', null, '[data-thema=muskeln]'], ['benutzer', 'benutzer', '[data-benutzer]'], ['verbindung', 'verbindungen', null, '[data-neu]']
  ].filter(s => !NUR || NUR.includes(s[0]))
  const pruefer = await c0.newPage(), buehnen = new Map()
  for (const farbe of (process.env.FARBE || 'light,dark').split(',')) for (const gr of (process.env.NUR || Object.keys(GR).join(',')).split(',')) {
    const [w, h, mob] = GR[gr], welt = `${gr}-${farbe === 'dark' ? 'dunkel' : 'hell'}`
    // Ohne CSP: Das Ausblenden der Texte braucht ein eigenes Stylesheet (die CSP prüfen die übrigen Browserprüfungen)
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: skala, isMobile: mob, hasTouch: mob, locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: farbe, storageState: zustand, serviceWorkers: 'block', bypassCSP: true })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    page.on('pageerror', e => erg.fehler.push(welt + ': ' + e.message))
    const ruhig = () => page.evaluate(() => new Promise(f => { let u = setTimeout(f, 120); new MutationObserver(() => { clearTimeout(u); u = setTimeout(f, 120) }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true }); setTimeout(f, 2000) }))
    const messen = async (name) => {
      await ruhig()
      // So hoch wie der Inhalt: Dann ist alles auf einmal zu sehen, auch im Bild
      const mehr = await page.evaluate(() => { const b = [...document.querySelectorAll('dialog[open]')].at(-1); return Math.max(0, ...[...(b || document).querySelectorAll('.blatt-inhalt, .seite, .weiteres, .eingabe')].map(e => e.scrollHeight - e.clientHeight)) })
      if (mehr) { await page.setViewportSize({ width: w, height: Math.min(h + mehr, 5000) }); await ruhig() }
      await page.screenshot({ path: `${aus}/${name}-${welt}.png` })
      const liste = await page.evaluate(sammeln), stil = await page.addStyleTag({ content: '*, *::before, *::after, ::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important; caret-color: transparent !important } svg text { fill: transparent !important }' })
      const png = (await page.screenshot()).toString('base64')
      await stil.evaluate(e => e.remove()); if (mehr) await page.setViewportSize({ width: w, height: h })
      const r = await pruefer.evaluate(rechnen, { png, liste, skala }), n = (...art) => r.filter(x => art.includes(x.art)).length
      const schlecht = (...art) => r.filter(x => art.includes(x.art) && x.v < x.soll).sort((p, q) => p.v - q.v).map(x => `${x.was}: ${x.v}`)
      pruefe(`${welt} ${name}: Text mindestens 4,5:1 (groß 3:1)`, n('text') > 3 && !schlecht('text').length, { geprueft: n('text'), zu_wenig: schlecht('text').slice(0, 8) })
      pruefe(`${welt} ${name}: Ränder, Flächen und Zeichen mindestens 3:1`, !schlecht('rand', 'zeichen', 'pfeil').length, { geprueft: n('rand', 'zeichen', 'pfeil'), zu_wenig: schlecht('rand', 'zeichen', 'pfeil').slice(0, 8) })
    }
    const auf = async (hash) => {
      if (await page.locator('dialog[open]').count()) { await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('dialog[open]')) }
      if (page.url().startsWith(basis)) await page.evaluate((h) => { location.hash = h }, hash); else await page.goto(basis + '/#' + hash)
    }
    let wo = 'anmelden'
    try {
      if (!NUR) { await ctx.clearCookies(); await page.goto(basis + '/'); await page.waitForSelector('#anmelden'); await messen('anmelden'); await ctx.addCookies(zustand.cookies); await page.goto('about:blank') }
      for (const [name, hash, da, ...klicks] of SEITEN) {
        wo = name; await auf(hash)
        for (const k of klicks) await page.locator(k).first().click()
        await page.locator(da || 'dialog[open]').first().waitFor()
        // Die Animation anhalten: Läuft sie weiter, wechselt die hervorgehobene Phase zwischen dem Sammeln und dem Bild
        if (name === 'uebung') { const f = await (await page.waitForSelector('iframe')).contentFrame(); await f.waitForFunction(() => document.querySelector('canvas')?.dataset.modell && document.querySelector('#zeit')?.disabled === false, null, { timeout: 60000 }); await f.evaluate(() => { const z = document.querySelector('#zeit'); z.value = '1800'; z.dispatchEvent(new Event('input', { bubbles: true })) }); await page.waitForSelector('.schritte .jetzt') }
        await messen(name)
        if (['start', 'training', 'uebungen', 'fortschritt', 'mehr'].includes(name)) buehnen.set(`${welt} ${name}`, await page.evaluate(() => getComputedStyle(document.querySelector('.kopfzeile')).backgroundColor))
      }
      if (!NUR || NUR.includes('einheit')) {
        // Jeder Zustand einer Einheit hat eigene Farben: Satz, Pause, „Pause vorbei“ in der Gegenfarbe, Antwort, fertig, Zusammenfassung
        // Nach jedem Schritt nimmt die App 0,6 s lang keinen Tipp an (Schutz vor dem Doppeltipp)
        const stufe = async (s, name = s) => { wo = 'einheit ' + name; await page.waitForSelector(`[data-stufe=${s}]`); const ab = Date.now(); await messen('einheit-' + name); await page.waitForTimeout(Math.max(0, 700 + ab - Date.now())) }
        await auf(`vorlage/${vorlage}/starten`); await page.waitForSelector('[data-pruefung=PRUEFUNG]'); await page.click('[data-starten]'); await stufe('satz')
        const einheit = await page.evaluate(() => location.hash.split('/')[1])
        await page.click('[data-satz-ok]'); await stufe('pause'); await stufe('bereit')
        await auf('mehr'); await page.waitForSelector('.streifen-lauf'); await messen('einheit-streifen'); await auf('einheit/' + einheit)
        await page.click('[data-weiter]'); await stufe('satz', 'satz-2')
        await page.click('[data-satz-ok]'); await stufe('antwort')
        await page.click('[data-antwort=erledigt]'); await stufe('fertig')
        await page.click('[data-beenden]'); wo = 'einheit ende'; await page.waitForSelector('[data-ende]'); await messen('einheit-ende')
        // Für den nächsten Durchgang wieder weg: Der Vorschlag soll überall derselbe sein
        await page.waitForFunction(() => document.documentElement.dataset.offen === '0')
        const z = (await api('POST', '/abgleich', { seit: 0, aenderungen: [] })).aenderungen.find(x => x.id === einheit)
        await api('POST', '/abgleich', { seit: 0, aenderungen: [{ tabelle: 'einheit', id: einheit, version_basis: z.version, daten: null, geloescht: true, geaendert_geraet: vor(0) }] })
      }
    } catch (e) { erg.fehler.push(`${welt} ${wo}: ${String(e.stack || e).slice(0, 500)}`); await page.screenshot({ path: `${aus}/fehler-${welt}.png` }).catch(() => {}) }
    await ctx.close(); console.log(welt, 'fertig')
  }
  await browser.close()
  // Befund „alles Lila“: Jeder der fünf Bereiche hat seine eigene Farbe
  for (const welt of new Set([...buehnen.keys()].map(k => k.split(' ')[0]))) { const f = [...buehnen].filter(([k]) => k.startsWith(welt + ' ')).map(([, v]) => v); if (!NUR) pruefe(`${welt}: fünf Bereiche, fünf Farben`, new Set(f).size === 5, f) }
  const ab = erg.pruefungen.filter(p => !p.ok).length
  erg.ok = !ab && !erg.fehler.length
  fs.writeFileSync(ausgabe, JSON.stringify(erg, null, 1))
  console.log(erg.ok ? 'BESTANDEN' : 'FEHLER', JSON.stringify({ pruefungen: erg.pruefungen.length, abweichungen: ab, fehler: erg.fehler }))
  process.exit(erg.ok ? 0 : 1)
})().catch(e => { console.error(e); process.exit(1) })
